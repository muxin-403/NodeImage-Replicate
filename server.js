import express from 'express';
import session from 'express-session';
import multer from 'multer';
import sharp from 'sharp';
import { nanoid } from 'nanoid';
import fs from 'fs-extra';
import path from 'path';
import bcrypt from 'bcryptjs';
import sqlite3 from 'sqlite3';
import { open } from 'sqlite';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { OperationGate, Mutex, Admission, LoginGuard, httpError, text, scheduleLongDelay } from './lib/safety.js';
import { proxySetting, baseUrl, requestContext, ReleaseUpdates, installedVersion } from './lib/network.js';
import { BackupManager, safeRelative, createS3Client, deliverBackup, rotateLocalBackups } from './lib/backup.js';
import { acquireStorageLocks, normalizeLegacyThumbnailPaths, imageFormat, migrateApplicationSchema } from './lib/storage.js';
import {
  createBlobStorage, normalizeStorageSettings, resolveStorageSettings, publicStorageSettings,
  normalizeWebDavUrl, normalizeWebDavRoot, encryptStorageSecret
} from './lib/blob-storage.js';
import { ListObjectsV2Command } from '@aws-sdk/client-s3';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const currentVersion = installedVersion((await fs.readJson(path.join(__dirname, 'package.json'))).version, process.env.APP_VERSION);
const storageRoot = path.resolve(process.env.STORAGE_ROOT || __dirname);
const app = express();

const PORT = process.env.PORT || 7878;
const CONFIG_BASE_URL = baseUrl(process.env.BASE_URL);

// --- 自动备份配置 ---
let _backupTimer = null;
let backupTimerGeneration = 0;
function clearBackupTimers() { backupTimerGeneration++; _backupTimer?.(); _backupTimer = null; }
function startBackupTimers(intervalHours) {
  clearBackupTimers();
  const generation = backupTimerGeneration;
  const schedule = delay => {
    _backupTimer = scheduleLongDelay(async () => {
      try { const result = await runAutoBackup(); if (!result.success) console.error(result.message); }
      catch (err) { console.error('Auto-backup failed:', err.message); }
      finally { if (generation === backupTimerGeneration) schedule(intervalHours * 3600000); }
    }, delay);
  };
  schedule(300000);
}

const uploadDir = path.join(storageRoot, 'uploads');
const dataFile = path.join(storageRoot, 'data', 'db.sqlite');
const publicDir = path.join(__dirname, 'public');
const bundledWebDir = path.join(__dirname, 'web', 'dist');
const maxFileMiB = Number(process.env.UPLOAD_MAX_FILE_MIB || 100);
if (!Number.isInteger(maxFileMiB) || maxFileMiB < 1 || maxFileMiB > 100) throw new Error('UPLOAD_MAX_FILE_MIB must be an integer from 1 to 100');
const MAX_FILE_SIZE = maxFileMiB * 1024 * 1024; // retain the original 100 MiB default
const DAILY_UPLOAD_LIMIT = 200;
const CLIENT_OPTIMIZED_MAX_EDGE = 1920;
const IMAGE_MAX_PIXELS = 40_000_000;

const loginGuard = new LoginGuard();
const dummyPasswordHash = bcrypt.hashSync(nanoid(32), 10);

const gate = new OperationGate();
const writes = new Mutex();
const admission = new Admission(3, 2);
const restoreAdmission = new Admission(1, 1);
const maintenanceHandlers = new WeakSet();
function maintenance(fn) { maintenanceHandlers.add(fn); return fn; }
function guarded(fn) {
  if (fn.constructor.name !== 'AsyncFunction' || maintenanceHandlers.has(fn)) {
    return (req, res, next) => { try { Promise.resolve(fn(req, res, next)).catch(next); } catch (e) { next(e); } };
  }
  return (req, res, next) => {
    let release;
    try { release = gate.enter(!!req.operationLeases); req.operationLeases = (req.operationLeases || 0) + 1; } catch (e) { return next(e); }
    Promise.resolve(fn(req, res, next)).catch(next).finally(() => { req.operationLeases--; release(); });
  };
}
function route(method, url, ...handlers) { app[method](url, ...handlers.map(guarded)); }
async function transaction(fn) {
  return writes.run(async () => {
    const db = await getSqlite();
    await db.exec('BEGIN IMMEDIATE');
    try { const result = await fn(db); await db.exec('COMMIT'); return result; }
    catch (e) { await db.exec('ROLLBACK'); throw e; }
  });
}
async function liveUser(req, db) {
  db ||= await getSqlite();
  const user = await db.get('SELECT * FROM users WHERE id = ?', req.user.id);
  if (!user || (req.authType === 'apiKey' ? user.apiKey !== req.authValue :
    (user.sessionVersion || 1) !== req.authVersion)) throw httpError(401, 'AUTH_EXPIRED');
  return user;
}
async function writeAs(req, fn, admin = false) {
  return transaction(async db => {
    const user = await liveUser(req, db);
    if (admin && !(user.id === 'admin' || user.level >= 9)) throw httpError(403, 'ADMIN_REQUIRED');
    return fn(db, user);
  });
}
const releaseStorageLocks = await acquireStorageLocks([path.dirname(dataFile), uploadDir]);
// This listener also retains the native handles for the lifetime of the process.
process.once('beforeExit', () => releaseStorageLocks().catch(err => console.error('Storage lock close failed:', err.message)));
const stagingRoot = path.join(storageRoot, 'data', '.incoming');
await fs.ensureDir(stagingRoot);
// Only this process owns this isolated staging directory; stale inputs are never indexed.
await fs.emptyDir(stagingRoot);
async function cleanIncomingDirectory(dir) {
  for (let attempt = 0; attempt < 4; attempt++) {
    try { await fs.remove(dir); return; }
    catch (err) {
      if (!['EBUSY', 'EPERM', 'ENOTEMPTY', 'EACCES'].includes(err.code) || attempt === 3) throw err;
      await new Promise(resolve => setTimeout(resolve, 50 * (attempt + 1)));
    }
  }
}
const deferredIncomingDirectories = new Set();
let incomingCleanupTimer;
function scheduleIncomingCleanup(dir) {
  deferredIncomingDirectories.add(dir);
  if (incomingCleanupTimer) return;
  incomingCleanupTimer = setInterval(async () => {
    for (const pending of [...deferredIncomingDirectories]) {
      try {
        await cleanIncomingDirectory(pending);
        deferredIncomingDirectories.delete(pending);
      } catch {}
    }
    if (!deferredIncomingDirectories.size) {
      clearInterval(incomingCleanupTimer);
      incomingCleanupTimer = null;
    }
  }, 30000);
  incomingCleanupTimer.unref();
}
async function cleanIncomingOrDefer(dir) {
  try { await cleanIncomingDirectory(dir); }
  catch (err) {
    console.warn('Temporary upload cleanup scheduled:', err.code || err.message);
    scheduleIncomingCleanup(dir);
  }
}
function multipart(field, limits, slots) {
  return async (req, res, next) => {
    const release = slots.enter(req.user.id);
    let dir;
    req.uploadAbortController = new AbortController();
    const disconnected = () => {
      req.uploadAborted = true;
      req.uploadAbortController.abort();
    };
    const closed = () => { if (!res.writableFinished) disconnected(); };
    req.once('aborted', disconnected);
    res.once('close', closed);
    try {
      dir = await fs.mkdtemp(path.join(stagingRoot, 'request-'));
      req.inputDir = dir;
      const parser = multer({ dest: dir, limits });
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          req.uploadAborted = true;
          req.destroy(httpError(408, 'UPLOAD_TIMEOUT'));
        }, 60000);
        parser.single(field)(req, res, err => {
          clearTimeout(timer);
          if (err) reject(err instanceof multer.MulterError || err.code ? err : httpError(400, 'INVALID_MULTIPART'));
          else resolve();
        });
      });
      if (req.uploadAborted) throw httpError(400, 'UPLOAD_ABORTED');
      // The downstream async handler owns cleanup and the slot until processing finishes.
      req.releaseInput = async () => {
        try { await cleanIncomingOrDefer(dir); }
        finally {
          req.removeListener('aborted', disconnected); res.removeListener('close', closed); release();
        }
      };
      next();
    } catch (e) {
      try { if (dir) await cleanIncomingOrDefer(dir); }
      finally {
        req.removeListener('aborted', disconnected); res.removeListener('close', closed); release();
      }
      throw e;
    }
  };
}
const receiveImage = multipart('image', { fileSize: MAX_FILE_SIZE, files: 1, fields: 8, fieldSize: 4096, parts: 9 }, admission);
const receiveBackup = multipart('backup', { fileSize: 1024 ** 3, files: 1, fields: 0, parts: 1 }, restoreAdmission);

function parseBool(value, defaultValue = true) {
  if (value === undefined) return defaultValue;
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === 'false') return value === 'true';
  throw httpError(400, 'INVALID_BOOLEAN');
}
function newPassword(body, key, required = true) {
  const value = text(body, key, { required, max: 4096, trim: false });
  if (Buffer.byteLength(value, 'utf8') > 72) throw httpError(400, 'PASSWORD_EXCEEDS_72_BYTES');
  return value;
}

await fs.ensureDir(uploadDir);
await fs.ensureDir(path.dirname(dataFile));

const proxy = proxySetting(process.env.TRUST_PROXY);
app.set('trust proxy', proxy.trust);
app.use(requestContext({ compatibility: proxy.compatibility, trustPeer: app.get('trust proxy fn'), configuredBase: CONFIG_BASE_URL }));

app.use((req, res, next) => (gate.maintenance || gate.failed) ? next(httpError(503, 'MAINTENANCE')) : next());
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: false, limit: '64kb', parameterLimit: 30 }));
app.use((req, res, next) => {
  if (gate.maintenance || gate.failed) return next(httpError(503, 'MAINTENANCE'));
  if (req.body && (typeof req.body !== 'object' || Array.isArray(req.body))) return next(httpError(400, 'INVALID_BODY'));
  req.body ||= {};
  next();
});
app.use(
  session({
    secret: process.env.SESSION_SECRET || 'nodeimage-clone-secret',
    resave: false,
    saveUninitialized: false,
    proxy: true, // requestContext has already sanitized X-Forwarded-Proto
    cookie: { maxAge: 1000 * 60 * 60 * 24 * 7, httpOnly: true, secure: 'auto', sameSite: 'lax' }
  })
);

// 兼容旧链接：尝试从数据库找到新的子目录路径并重定向
route('get', '/uploads/:file', async (req, res, next) => {
  const file = req.params.file;
  if (!file || file.includes('/')) return next();
  try {
    const db = await getSqlite();
    // 优先匹配缩略图，再匹配原图
    const thumbRow = await db.get('SELECT thumbName FROM images WHERE thumbName LIKE ?', `%/${file}`);
    if (thumbRow?.thumbName) {
      return res.redirect(`/uploads/${thumbRow.thumbName}`);
    }
    const imgRow = await db.get('SELECT filename FROM images WHERE filename LIKE ?', `%/${file}`);
    if (imgRow?.filename) {
      return res.redirect(`/uploads/${imgRow.filename}`);
    }
  } catch (err) {
    console.error('兼容旧链接查询失败', err.message);
  }
  return next();
});

function imageContentType(relative, mime) {
  if (mime && /^image\/[a-z0-9.+-]+$/i.test(mime)) return mime;
  const extension = path.extname(relative).toLowerCase();
  return ({ '.png': 'image/png', '.apng': 'image/apng', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.heif': 'image/avif' })[extension];
}

async function findImageObject(relative) {
  const db = await getSqlite();
  const image = await db.get('SELECT * FROM images WHERE filename = ? OR thumbName = ? LIMIT 1', relative, relative);
  if (!image || (image.filename !== relative && image.thumbName !== relative) || !safeRelative(relative)) return null;
  const pending = await db.get('SELECT 1 AS found FROM pending_deletions WHERE storage = ? AND filePath = ?',
    image.storage || 'local', relative);
  return pending ? null : image;
}

async function regenerateThumbnail(relative, image) {
  const release = thumbnailAdmission.enter(image.userId);
  try {
    const runtime = await getStorageRuntime();
    const storage = storageFor(image.storage || 'local', runtime);
    if ((await storage.head(relative)).status !== 404) return;
    if (!safeRelative(image.filename)) return;
    const source = await storage.readAll(image.filename, { maxBytes: MAX_FILE_SIZE });
    if (!source) return;
    const thumb = await sharp(source, { limitInputPixels: IMAGE_MAX_PIXELS }).rotate()
      .resize({ width: 400, height: 400, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 }).toBuffer();
    try { await storage.put(relative, thumb, { contentType: 'image/webp' }); }
    catch (err) { if (err.status !== 409) throw err; }
    const db = await getSqlite();
    const live = await db.get('SELECT id FROM images WHERE id = ? AND filename = ? AND thumbName = ?',
      image.id, image.filename, relative);
    if (!live) await storage.delete(relative).catch(() => {});
  } catch (err) {
    if (![404, 503].includes(err.status)) console.warn('Thumbnail regeneration skipped:', err.message);
  } finally { release(); }
}

// Regenerate only an indexed thumbnail, with bounded decoding and a live-row
// check after publication so deletion cannot race a thumbnail back into existence.
const thumbnailAdmission = new Admission(2, 1);
app.use('/uploads/thumbs', guarded(async (req, res, next) => {
  const relative = `thumbs/${req.path.replace(/^\/+/, '')}`;
  if (!safeRelative(relative)) throw httpError(400, 'INVALID_PATH');
  const db = await getSqlite();
  const image = await db.get('SELECT * FROM images WHERE thumbName = ?', relative);
  if (!image) return next();
  await regenerateThumbnail(relative, image);
  next();
}));

app.use('/uploads', guarded(async (req, res) => {
  if (!['GET', 'HEAD'].includes(req.method)) return res.status(405).set('Allow', 'GET, HEAD').end();
  let relative;
  try { relative = decodeURIComponent(req.path).replace(/^\/+/, ''); }
  catch { throw httpError(400, 'INVALID_PATH'); }
  if (!safeRelative(relative)) return res.status(404).end();
  const image = await findImageObject(relative);
  if (!image) return res.status(404).end();

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'");
  res.setHeader('Cache-Control', 'public, max-age=86400');
  const contentType = relative === image.thumbName ? 'image/webp' : imageContentType(relative, image.mime);
  if (contentType) res.type(contentType);

  if ((image.storage || 'local') === 'local') {
    await new Promise((resolve, reject) => {
      res.sendFile(relative, {
        root: uploadDir,
        dotfiles: 'deny',
        acceptRanges: true,
        cacheControl: false,
        headers: { 'Cache-Control': 'public, max-age=86400' }
      }, err => {
        if (!err) return resolve();
        if (err.code === 'ENOENT' || err.status === 404) return resolve(res.status(404).end());
        reject(err);
      });
    });
    return;
  }

  const controller = new AbortController();
  const aborted = () => controller.abort();
  res.once('close', aborted);
  try {
    const runtime = await getStorageRuntime();
    const result = await storageFor(image.storage, runtime).get(relative, {
      range: typeof req.headers.range === 'string' ? req.headers.range.slice(0, 256) : '',
      signal: controller.signal
    });
    if (result.status === 404) return res.status(404).end();
    if (result.status === 416) {
      if (result.headers['content-range']) res.setHeader('Content-Range', result.headers['content-range']);
      return res.status(416).end();
    }
    res.status(result.status);
    for (const name of ['content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag']) {
      if (result.headers[name]) res.setHeader(name.replace(/(^|-)\w/g, c => c.toUpperCase()), result.headers[name]);
    }
    if (!result.body) return res.end();
    try { await pipeline(result.body, res); }
    catch (err) { if (!res.destroyed && err.code !== 'ERR_STREAM_PREMATURE_CLOSE') throw err; }
  } finally {
    res.removeListener('close', aborted);
  }
}));
app.use('/uploads', (req, res) => res.status(404).end());
const webDistSetting = process.env.WEB_DIST ? path.resolve(process.env.WEB_DIST) : '';
const webRoot = webDistSetting || (await fs.pathExists(path.join(bundledWebDir, 'index.html')) ? bundledWebDir : publicDir);
if (webDistSetting && !await fs.pathExists(path.join(webRoot, 'index.html'))) {
  throw new Error('WEB_DIST must contain index.html');
}
app.use(express.static(webRoot));

const allowedMime = new Set([
  'image/apng',
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/gif',
  'image/webp',
  'image/avif'
]);

let sqliteDb;
let sqliteOpening;
async function getSqlite() {
  if (sqliteDb) return sqliteDb;
  if (sqliteOpening) return sqliteOpening;
  sqliteOpening = (async () => {
    await fs.ensureDir(path.dirname(dataFile));
    const db = await open({
      filename: dataFile,
      driver: sqlite3.Database
    });
    try {
    await migrateApplicationSchema(db);
    // 补齐缺失的 sessionVersion 列（历史数据库）
    const cols = await db.all(`PRAGMA table_info(users)`);
    const hasSessionVersion = cols.some((c) => c.name === 'sessionVersion');
    if (!hasSessionVersion) {
      await db.exec(`ALTER TABLE users ADD COLUMN sessionVersion INTEGER DEFAULT 1`);
    }
    sqliteDb = db;
    return db;
    } catch (err) { await db.close().catch(() => {}); throw err; }
  })();
  try { return await sqliteOpening; } finally { sqliteOpening = null; }
}

async function getStorageSettings() {
  const db = await getSqlite();
  const row = await db.get("SELECT value FROM settings WHERE key = 'storage'");
  if (!row) return normalizeStorageSettings();
  try { return normalizeStorageSettings(JSON.parse(row.value)); }
  catch { return normalizeStorageSettings(); }
}

async function getStorageRuntime() {
  return resolveStorageSettings(await getStorageSettings());
}

function storageFor(provider, runtime) {
  return createBlobStorage(provider, {
    uploadDir,
    webdav: provider === 'webdav' ? runtime.webdav : undefined
  });
}

async function getActiveImageStorage() {
  const runtime = await getStorageRuntime();
  if (runtime.active === 'webdav' && !runtime.configured) throw httpError(503, 'WEBDAV_NOT_CONFIGURED');
  return { runtime, provider: runtime.active, storage: storageFor(runtime.active, runtime) };
}

async function resetSqlite() {
  if (sqliteOpening) await sqliteOpening;
  if (sqliteDb) {
    const checkpoint = await sqliteDb.get('PRAGMA wal_checkpoint(TRUNCATE)');
    if (checkpoint.busy) throw httpError(503, 'DATABASE_BUSY');
    await sqliteDb.close();
  }
  sqliteDb = null;
}

async function ensureDefaultUserSql() {
  const db = await getSqlite();
  const admin = await db.get('SELECT * FROM users WHERE id = ?', 'admin');
  if (!admin) {
    const passwordHash = bcrypt.hashSync('admin', 10);
    await db.run(
      'INSERT INTO users (id, username, passwordHash, apiKey, level, sessionVersion, createdAt) VALUES (?,?,?,?,?,?,?)',
      'admin',
      'admin',
      passwordHash,
      generateApiKey(),
      1,
      1,
      Date.now()
    );
  }
}

// Reads have no migration or default-user side effects. Legacy file paths remain valid.
async function getBranding() {
  const db = await getSqlite();
  const row = await db.get('SELECT value FROM settings WHERE key = ?', 'branding');
  return row ? JSON.parse(row.value) : { name: 'Nodeimage', subtitle: '轻量、可靠的图片上传与分享', icon: '', registrationEnabled: false };
}
const imageColumns = ['id', 'userId', 'filename', 'thumbName', 'mime', 'size', 'width', 'height', 'createdAt', 'autoDelete', 'deleteAfterDays', 'storage'];
async function insertImage(db, record) {
  return db.run(`INSERT INTO images (${imageColumns.join(',')}) VALUES (${imageColumns.map(() => '?').join(',')})`,
    ...imageColumns.map(k => k === 'autoDelete' ? Number(!!record[k]) : record[k] ?? null));
}
async function queueFileRemoval(db, images) {
  for (const image of images) for (const relative of [image.filename, image.thumbName].filter(Boolean)) {
    if (!safeRelative(relative)) throw new Error('Unsafe stored image path');
    await db.run('INSERT OR IGNORE INTO pending_deletions (storage, filePath, createdAt) VALUES (?,?,?)',
      image.storage || 'local', relative, Date.now());
  }
}

async function queueStorageOrphan(provider, filePath, error) {
  await (await getSqlite()).run(`INSERT INTO storage_orphans
    (storage, filePath, attempts, nextAttemptAt, lastError, createdAt)
    VALUES (?,?,0,?,?,?)
    ON CONFLICT(storage, filePath) DO UPDATE SET lastError = excluded.lastError`,
    provider, filePath, Date.now(), String(error?.message || error || '').slice(0, 256), Date.now());
}

let removalRunning = false;
async function removeFiles() {
  if (removalRunning) return;
  removalRunning = true;
  try {
    const db = await getSqlite();
    const items = await db.all('SELECT * FROM pending_deletions WHERE nextAttemptAt <= ? ORDER BY createdAt LIMIT 100', Date.now());
    let runtime;
    for (const item of items) {
      try {
        if (!safeRelative(item.filePath)) throw new Error('Unsafe pending image path');
        if (item.storage === 'webdav') runtime ||= await getStorageRuntime();
        await storageFor(item.storage || 'local', runtime).delete(item.filePath);
        await db.run('DELETE FROM pending_deletions WHERE storage = ? AND filePath = ?', item.storage, item.filePath);
      } catch (err) {
        const attempts = Number(item.attempts || 0) + 1;
        const delay = Math.min(60 * 60 * 1000, 5000 * 2 ** Math.min(attempts, 8));
        await db.run(`UPDATE pending_deletions SET attempts = ?, nextAttemptAt = ?, lastError = ?
          WHERE storage = ? AND filePath = ?`, attempts, Date.now() + delay,
          String(err.message || err).slice(0, 256), item.storage, item.filePath);
        console.warn('Deferred file cleanup:', err.code || err.message);
      }
    }
    await removeStorageOrphans();
  } finally { removalRunning = false; }
}

async function removeStorageOrphans() {
  const db = await getSqlite();
  const items = await db.all('SELECT * FROM storage_orphans WHERE nextAttemptAt <= ? LIMIT 100', Date.now());
  if (!items.length) return;
  let runtime;
  for (const item of items) {
    try {
      if (item.storage === 'webdav') runtime ||= await getStorageRuntime();
      await storageFor(item.storage, runtime).delete(item.filePath);
      await db.run('DELETE FROM storage_orphans WHERE storage = ? AND filePath = ?', item.storage, item.filePath);
    } catch (err) {
      const attempts = Number(item.attempts || 0) + 1;
      await db.run('UPDATE storage_orphans SET attempts = ?, nextAttemptAt = ?, lastError = ? WHERE storage = ? AND filePath = ?',
        attempts, Date.now() + Math.min(60 * 60 * 1000, 5000 * 2 ** Math.min(attempts, 8)),
        String(err.message || err).slice(0, 256), item.storage, item.filePath);
    }
  }
}

function getBaseUrl(req) { return req.publicContext.baseUrl; }

function generateApiKey() {
  return nanoid(48);
}

function getTodayRange() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  return { start: start.getTime(), end: end.getTime() };
}

async function getUser(req) {
  const db = await getSqlite();
  // An explicitly supplied API key is an independent credential. Password changes
  // revoke cookie sessions; key rotation/account deletion revoke API keys.
  const apiKey = req.get('x-api-key');
  if (apiKey) {
    req.authType = 'apiKey'; req.authValue = apiKey;
    return db.get('SELECT * FROM users WHERE apiKey = ?', apiKey);
  }
  req.authType = 'session';
  req.authVersion = req.session?.sessionVersion || 1;
  if (!req.session?.userId) return null;
  const user = await db.get('SELECT * FROM users WHERE id = ?', req.session.userId);
  if (user && (user.sessionVersion || 1) === req.authVersion) return user;
  req.session.destroy(() => {});
  return null;
}
async function requireAuth(req, res, next) {
  req.user = await getUser(req);
  if (!req.user) throw httpError(401, 'AUTH_REQUIRED');
  next();
}
async function attachUser(req, res, next) { req.user = await getUser(req); next(); }

function createWatermarkSvg(text, width = 800, height = 2400) {
  const fontSize = Math.max(1, Math.min(Math.max(16, Math.round(width / 25)), Math.floor(height / 3) || 1));
  const padding = Math.round(fontSize * 0.6);
  return `\n    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${Math.max(1, Math.min(height, fontSize * 3))}">\n      <style>\n        .watermark {\n          fill: rgba(255,255,255,0.7);\n          font-size: ${fontSize}px;\n          font-family: 'Helvetica Neue', Arial, sans-serif;\n          font-weight: 600;\n          paint-order: stroke;\n          stroke: rgba(0,0,0,0.35);\n          stroke-width: 2px;\n        }\n      </style>\n      <text x="${width - padding}" y="${fontSize + padding}" text-anchor="end" class="watermark">${text.replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&apos;'}[c]))}</text>\n    </svg>\n  `;
}

async function processImage(buffer, options) {
  const { compressToWebp, webpQuality, watermarkText } = options;
  const base = sharp(buffer, { animated: true, limitInputPixels: IMAGE_MAX_PIXELS }).rotate();
  const meta = await base.metadata();
  const decodedFormat = imageFormat(meta);

  let pipeline = base;
  if (watermarkText) {
    const svg = createWatermarkSvg(watermarkText, meta.autoOrient?.width || meta.width || 800, meta.pageHeight || meta.autoOrient?.height || meta.height || 2400);
    pipeline = pipeline.composite([{ input: Buffer.from(svg), gravity: 'southeast' }]);
  }

  let outputMime = decodedFormat.mime;
  let ext = decodedFormat.ext;
  if (ext === 'avif') pipeline = pipeline.avif();
  if (compressToWebp && meta.format !== 'gif' && meta.format !== 'svg') {
    pipeline = pipeline.webp({ quality: webpQuality || 90 });
    outputMime = 'image/webp';
    ext = 'webp';
  }

  const { data: outputBuffer, info } = await pipeline.toBuffer({ resolveWithObject: true });
  return {
    buffer: outputBuffer,
    mime: outputMime,
    ext,
    width: info.width,
    height: info.pageHeight || info.height,
    size: outputBuffer.length
  };
}

async function prepareImage(filePath, options) {
  if (options.watermarkText) return processImage(filePath, options);
  try {
    const buffer = await fs.readFile(filePath);
    const meta = await sharp(buffer, { limitInputPixels: IMAGE_MAX_PIXELS }).metadata();
    const format = imageFormat(meta);
    const width = meta.autoOrient?.width || meta.width;
    const height = meta.pageHeight || meta.autoOrient?.height || meta.height;
    const pages = Math.max(1, Number(meta.pages) || 1);
    if (!width || !height || width * height * pages > IMAGE_MAX_PIXELS) {
      return processImage(filePath, options);
    }
    if (options.clientOptimized) {
      if (format.mime !== 'image/webp' || pages !== 1 ||
          Math.max(width, height) > CLIENT_OPTIMIZED_MAX_EDGE) {
        return processImage(filePath, options);
      }
      return { buffer, mime: 'image/webp', ext: 'webp', width, height, size: buffer.length };
    }
    if (!options.compressToWebp) {
      return { buffer, mime: format.mime, ext: format.ext, width, height, size: buffer.length };
    }
  } catch {
    return processImage(filePath, options);
  }
  return processImage(filePath, options);
}

route('get', '/api/user/status', attachUser, async (req, res) => {
  const user = req.user;
  if (!user) return res.json({ authenticated: false });
  const { start, end } = getTodayRange();
  const db = await getSqlite();
  const { count } = await db.get('SELECT count(*) AS count FROM images WHERE userId = ? AND createdAt BETWEEN ? AND ?', user.id, start, end);
  res.json({ authenticated: true, id: user.id, username: user.username, level: user.level,
    dailyUploads: count, dailyUploadLimit: DAILY_UPLOAD_LIMIT, apiKey: user.apiKey });
});

route('post', '/api/auth/login', async (req, res) => {
  const username = text(req.body, 'username', { required: true, max: 30 });
  const password = text(req.body, 'password', { required: true, max: 4096, trim: false });
  let release;
  try { release = loginGuard.enter(); }
  catch (err) { res.set('Retry-After', '1'); throw err; }
  try {
    const db = await getSqlite();
    let user = await db.get('SELECT * FROM users WHERE username = ?', username);
    const originalHash = user?.passwordHash;
    const matches = await bcrypt.compare(password, originalHash || dummyPasswordHash);
    if (!user || (originalHash && !matches)) {
      const failure = loginGuard.failed(username);
      if (failure.retryAfter) res.set('Retry-After', String(failure.retryAfter));
      // Retain the permit through disconnect and backoff; never queue verification.
      if (failure.delayMs) await new Promise(resolve => setTimeout(resolve, failure.delayMs));
      throw httpError(failure.status, failure.status === 429 ? '登录失败较多，请稍后重试' : '用户名或密码错误');
    }
    const initialHash = !originalHash ? await bcrypt.hash(newPassword(req.body, 'password'), 10) : null;
    user = await transaction(async conn => {
      const current = await conn.get('SELECT * FROM users WHERE id = ?', user.id);
      if (!current || current.passwordHash !== originalHash || current.username !== username) throw httpError(401, 'AUTH_EXPIRED');
      if (initialHash) await conn.run('UPDATE users SET passwordHash = ? WHERE id = ?', initialHash, user.id);
      return current;
    });
    loginGuard.succeeded(username);
    await new Promise((resolve, reject) => req.session.regenerate(err => err ? reject(err) : resolve()));
    req.session.userId = user.id;
    req.session.sessionVersion = user.sessionVersion || 1;
    // Also upgrade the policy when an existing HTTP session logs in via HTTPS.
    req.session.cookie.secure = req.publicContext.protocol === 'https';
    res.json({ message: '登录成功', user: { username: user.username, level: user.level }, defaultCreds: username === 'admin' && password === 'admin' });
  } finally { release(); }
});
route('post', '/api/auth/logout', async (req, res) => {
  await new Promise((resolve, reject) => req.session.destroy(err => err ? reject(err) : resolve()));
  res.json({ message: '已注销' });
});
route('post', '/api/auth/register', async (req, res) => {
  const username = text(req.body, 'username', { required: true, max: 30 });
  const password = newPassword(req.body, 'password');
  if (!(await getBranding()).registrationEnabled) throw httpError(403, '注册已关闭');
  const passwordHash = await bcrypt.hash(password, 10);
  const user = { id: nanoid(12), apiKey: generateApiKey() };
  await transaction(async db => {
    if (!(await getBranding()).registrationEnabled) throw httpError(403, '注册已关闭');
    await db.run('INSERT INTO users (id, username, passwordHash, apiKey, level, sessionVersion, createdAt) VALUES (?,?,?,?,1,1,?)',
      user.id, username, passwordHash, user.apiKey, Date.now());
  });
  await new Promise((resolve, reject) => req.session.regenerate(err => err ? reject(err) : resolve()));
  req.session.userId = user.id; req.session.sessionVersion = 1;
  req.session.cookie.secure = req.publicContext.protocol === 'https';
  res.json({ message: '注册成功', user: { username, level: 1 } });
});
function requireAdmin(req, res, next) {
  if (req.user && (req.user.id === 'admin' || req.user.level >= 9)) return next();
  throw httpError(403, '仅管理员可操作');
}
const updates = new ReleaseUpdates({
  version: currentVersion, revision: process.env.APP_REVISION,
  read: async () => {
    const row = await (await getSqlite()).get("SELECT value FROM settings WHERE key = 'releaseUpdates'");
    try { return row ? JSON.parse(row.value) : {}; } catch { return {}; }
  },
  change: fn => transaction(async db => {
    const row = await db.get("SELECT value FROM settings WHERE key = 'releaseUpdates'");
    let state; try { state = row ? JSON.parse(row.value) : {}; } catch { state = {}; }
    state = await fn(state, db);
    await db.run("INSERT INTO settings (key,value) VALUES ('releaseUpdates',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", JSON.stringify(state));
    return state;
  }),
  run: async fn => { const release = gate.enter(); try { return await fn(); } finally { release(); } }
});
route('get', '/api/app/version', requireAuth, async (req, res) => {
  const admin = req.user.id === 'admin' || req.user.level >= 9;
  let info = await updates.snapshot();
  if (admin && Date.now() >= info.nextCheckAt) {
    void updates.check().catch(() => {});
    info = { ...info, checking: true };
  }
  res.set('Cache-Control', 'no-store');
  res.json(admin ? info : { projectUrl: info.projectUrl, currentVersion: info.currentVersion, revision: info.revision });
});
route('post', '/api/app/update-check', requireAuth, requireAdmin, async (req, res) => {
  const info = await updates.snapshot();
  if (Date.now() < info.manualAvailableAt) {
    res.set('Retry-After', String(Math.ceil((info.manualAvailableAt - Date.now()) / 1000)));
    return res.status(429).json(info);
  }
  void updates.check(true).catch(() => {});
  res.status(202).json({ ...info, checking: true });
});
route('post', '/api/app/update-notice', requireAuth, requireAdmin, async (req, res) => {
  // Revalidate credentials/role before changing this instance's notice preference.
  res.json(await updates.notice(text(req.body, 'action', { required: true, max: 10 }), text(req.body, 'version', { required: true, max: 100 }), async db => {
    req.user = await liveUser(req, db); requireAdmin(req, res, () => {});
  }));
});
setTimeout(() => { void updates.check().catch(() => {}); }, 30000).unref();
setInterval(() => { void updates.check().catch(() => {}); }, 3600000).unref();

route('get', '/api/admin/users', requireAuth, requireAdmin, async (req, res) => {
  const db = await getSqlite();
  res.json({ users: await db.all('SELECT id, username, level, createdAt FROM users') });
});
route('post', '/api/admin/users/:id', requireAuth, requireAdmin, async (req, res) => {
  const username = text(req.body, 'username', { required: true, max: 30 });
  const password = newPassword(req.body, 'password', false);
  const hash = password ? await bcrypt.hash(password, 10) : null;
  await writeAs(req, async db => {
    const target = await db.get('SELECT * FROM users WHERE id = ?', req.params.id);
    if (!target) throw httpError(404, '用户不存在');
    if (username !== target.username || hash) await db.run(
      'UPDATE users SET username = ?, passwordHash = ?, sessionVersion = COALESCE(sessionVersion,1) + 1 WHERE id = ?',
      username, hash || target.passwordHash, target.id);
  }, true);
  res.json({ message: '已更新用户' });
});
route('delete', '/api/admin/users/:id', requireAuth, requireAdmin, async (req, res) => {
  const id = req.params.id;
  if (id === 'admin') throw httpError(400, '不可删除管理员');
  const removedImages = await writeAs(req, async db => {
    if (!await db.get('SELECT id FROM users WHERE id = ?', id)) throw httpError(404, '用户不存在');
    const images = await db.all('SELECT * FROM images WHERE userId = ?', id);
    await queueFileRemoval(db, images);
    await db.run('DELETE FROM images WHERE userId = ?', id);
    await db.run('DELETE FROM users WHERE id = ?', id);
    return images;
  }, true);
  await removeFiles(removedImages);
  res.json({ message: '已删除用户' });
});
async function handleCredentialUpdate(req, res) {
  const oldPassword = text(req.body, 'oldPassword', { required: true, max: 4096, trim: false });
  const nextPassword = newPassword(req.body, 'newPassword');
  const username = text(req.body, 'newUsername', { required: true, max: 30 });
  const originalHash = req.user.passwordHash;
  if (!originalHash || !await bcrypt.compare(oldPassword, originalHash)) throw httpError(401, '原密码错误');
  const hash = await bcrypt.hash(nextPassword, 10);
  await writeAs(req, async (db, user) => {
    if (user.passwordHash !== originalHash) throw httpError(409, 'CREDENTIALS_CHANGED');
    await db.run('UPDATE users SET username = ?, passwordHash = ?, sessionVersion = COALESCE(sessionVersion,1) + 1 WHERE id = ?', username, hash, user.id);
  });
  req.session.destroy(() => {});
  res.json({ message: '账号密码已更新，请重新登录', username });
}
route('post', '/api/user/password', requireAuth, handleCredentialUpdate);
route('post', '/api/user/credentials', requireAuth, handleCredentialUpdate);
route('get', '/api/user/api-key', requireAuth, async (req, res) => { res.json({ apiKey: req.user.apiKey }); });
route('get', '/api/settings/branding', async (req, res) => { res.json({ ...await getBranding(), uploadMaxFileBytes: MAX_FILE_SIZE }); });
route('post', '/api/settings/branding', requireAuth, requireAdmin, async (req, res) => {
  const branding = { name: text(req.body, 'name') || 'Nodeimage', subtitle: text(req.body, 'subtitle'),
    icon: text(req.body, 'icon', { max: 4096 }), registrationEnabled: parseBool(req.body.registrationEnabled, false) };
  await writeAs(req, db => db.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?,?)', 'branding', JSON.stringify(branding)), true);
  res.json({ message: '已更新图床设置', branding });
});

async function storageOverview() {
  const saved = await getStorageSettings();
  const db = await getSqlite();
  const { count } = await db.get("SELECT count(*) AS count FROM images WHERE storage = 'webdav'");
  try { return publicStorageSettings(saved, { remoteImages: count }); }
  catch (err) {
    if (err.message !== 'WEBDAV_SECRET_INVALID' && err.message !== 'CONFIG_ENCRYPTION_KEY_REQUIRED') throw err;
    return { active: saved.active, webdav: {
      url: saved.webdav.url, rootPath: saved.webdav.rootPath, username: saved.webdav.username,
      passwordSet: true, passwordSource: 'unavailable', configured: false,
      allowPrivateNetwork: process.env.WEBDAV_ALLOW_PRIVATE_NETWORK === 'true'
    }, remoteImages: count, environmentLocked: !!(process.env.STORAGE_DRIVER || process.env.WEBDAV_URL) };
  }
}

route('get', '/api/settings/storage', requireAuth, requireAdmin, async (req, res) => {
  res.json(await storageOverview());
});

route('post', '/api/settings/storage', requireAuth, requireAdmin, async (req, res) => {
  const current = await getStorageSettings();
  const next = normalizeStorageSettings(current);
  const input = req.body.webdav && typeof req.body.webdav === 'object' && !Array.isArray(req.body.webdav) ? req.body.webdav : {};
  next.active = req.body.active === undefined ? current.active : req.body.active;
  if (!['local', 'webdav'].includes(next.active)) throw httpError(400, 'INVALID_STORAGE_DRIVER');
  if (input.url !== undefined) {
    const value = String(input.url).trim();
    next.webdav.url = value ? normalizeWebDavUrl(value) : '';
  }
  if (input.rootPath !== undefined) next.webdav.rootPath = normalizeWebDavRoot(String(input.rootPath));
  if (input.username !== undefined) {
    if (typeof input.username !== 'string' || input.username.length > 256) throw httpError(400, 'INVALID_WEBDAV_USERNAME');
    next.webdav.username = input.username.trim();
  }
  if (input.allowPrivateNetwork !== undefined) {
    next.webdav.allowPrivateNetwork = parseBool(input.allowPrivateNetwork, false);
  }
  if (input.clearPassword === true) next.webdav.passwordCiphertext = '';
  if (input.password !== undefined && input.password !== '') {
    if (typeof input.password !== 'string') throw httpError(400, 'INVALID_WEBDAV_PASSWORD');
    next.webdav.passwordCiphertext = encryptStorageSecret(input.password);
  }
  next.webdav.updatedAt = Date.now();

  const db = await getSqlite();
  const { count } = await db.get(`SELECT
    (SELECT count(*) FROM images WHERE storage = 'webdav') +
    (SELECT count(*) FROM pending_deletions WHERE storage = 'webdav') +
    (SELECT count(*) FROM storage_orphans WHERE storage = 'webdav') AS count`);
  if (count && (next.webdav.url !== current.webdav.url || next.webdav.rootPath !== current.webdav.rootPath)) {
    throw httpError(409, 'WEBDAV_TARGET_LOCKED');
  }
  if (next.active === 'webdav') {
    const runtime = resolveStorageSettings(next);
    if (!runtime.configured) throw httpError(400, 'WEBDAV_NOT_CONFIGURED');
  }
  await writeAs(req, conn => conn.run(
    "INSERT OR REPLACE INTO settings (key, value) VALUES ('storage', ?)",
    JSON.stringify(next)
  ), true);
  res.json({ message: '存储设置已更新', storage: await storageOverview() });
});

async function testStorageConfiguration(req) {
  const current = await getStorageSettings();
  const input = req.body.webdav && typeof req.body.webdav === 'object' && !Array.isArray(req.body.webdav) ? req.body.webdav : {};
  const candidate = normalizeStorageSettings(current);
  if (input.url !== undefined) candidate.webdav.url = input.url ? normalizeWebDavUrl(String(input.url).trim()) : '';
  if (input.rootPath !== undefined) candidate.webdav.rootPath = normalizeWebDavRoot(String(input.rootPath));
  if (input.username !== undefined) candidate.webdav.username = String(input.username).trim();
  if (input.allowPrivateNetwork !== undefined) {
    candidate.webdav.allowPrivateNetwork = parseBool(input.allowPrivateNetwork, false);
  }
  if (input.password) candidate.webdav.passwordCiphertext = '';
  const runtime = resolveStorageSettings(candidate);
  if (input.password) {
    runtime.webdav.password = String(input.password);
    runtime.webdav.passwordSource = 'request';
    runtime.configured = !!(runtime.webdav.url && runtime.webdav.username && runtime.webdav.password);
  }
  if (!runtime.configured) throw httpError(400, 'WEBDAV_NOT_CONFIGURED');
  try { await storageFor('webdav', runtime).probe(); }
  catch (err) {
    if (err.status && err.status < 500) throw err;
    throw httpError(400, err.message || 'WEBDAV_TEST_FAILED');
  }
  return { message: 'WebDAV 连接成功', driver: 'webdav' };
}

route('post', '/api/settings/storage/test', requireAuth, requireAdmin, async (req, res) => {
  res.json(await testStorageConfiguration(req));
});
route('post', '/api/settings/storage/test-webdav', requireAuth, requireAdmin, async (req, res) => {
  res.json(await testStorageConfiguration(req));
});
route('post', '/api/user/regenerate-api-key', requireAuth, async (req, res) => {
  const apiKey = generateApiKey();
  await writeAs(req, (db, user) => db.run('UPDATE users SET apiKey = ? WHERE id = ?', apiKey, user.id));
  res.json({ apiKey });
});

// --- 备份设置 ---
const BACKUP_DEFAULTS = {
  intervalHours: 24,
  keepCount: 7,
  s3Endpoint: '',
  s3Region: 'auto',
  s3Bucket: '',
  s3AccessKey: '',
  s3SecretKey: '',
  webhookUrl: ''
};

function backupNumber(value, fallback, max, integer = false) {
  const number = value === undefined || value === '' ? fallback : Number(value);
  if (!Number.isFinite(number) || number < 1 || number > max || (integer && !Number.isInteger(number))) throw httpError(400, 'INVALID_BACKUP_SCHEDULE');
  return number;
}
async function getBackupConfig() {
  const db = await getSqlite();
  const row = await db.get('SELECT value FROM settings WHERE key = ?', 'backup');
  const saved = row ? JSON.parse(row.value) : {};
  const config = {};
  for (const key of Object.keys(BACKUP_DEFAULTS)) config[key] = saved[key] ?? BACKUP_DEFAULTS[key];
  const envNames = { s3Endpoint: 'S3_ENDPOINT', s3Region: 'S3_REGION', s3Bucket: 'S3_BUCKET', s3AccessKey: 'S3_ACCESS_KEY', s3SecretKey: 'S3_SECRET_KEY', webhookUrl: 'BACKUP_WEBHOOK_URL' };
  for (const [key, name] of Object.entries(envNames)) if (process.env[name]) config[key] = process.env[name];
  config.intervalHours = backupNumber(process.env.BACKUP_INTERVAL_HOURS || config.intervalHours, 24, 720);
  config.keepCount = backupNumber(process.env.BACKUP_KEEP_COUNT || config.keepCount, 7, 365, true);
  return config;
}

route('get', '/api/settings/backup', requireAuth, requireAdmin, async (req, res) => {
  const config = await getBackupConfig();
  // 密钥脱敏
  config.s3AccessKey = config.s3AccessKey ? '***' + config.s3AccessKey.slice(-4) : '';
  config.s3SecretKey = config.s3SecretKey ? '***' : '';
  res.json(config);
});

route('post', '/api/settings/backup', requireAuth, requireAdmin, async (req, res) => {
  const updated = await writeAs(req, async db => {
    const current = await getBackupConfig();
    const updated = {
      intervalHours: backupNumber(req.body.intervalHours, current.intervalHours, 720),
      keepCount: backupNumber(req.body.keepCount, current.keepCount, 365, true),
      s3Endpoint: req.body.s3Endpoint !== undefined ? String(req.body.s3Endpoint).trim() : current.s3Endpoint,
      s3Region: req.body.s3Region !== undefined ? String(req.body.s3Region).trim() : current.s3Region,
      s3Bucket: req.body.s3Bucket !== undefined ? String(req.body.s3Bucket).trim() : current.s3Bucket,
      s3AccessKey: req.body.s3AccessKey !== undefined ? String(req.body.s3AccessKey).trim() : current.s3AccessKey,
      s3SecretKey: req.body.s3SecretKey !== undefined ? String(req.body.s3SecretKey).trim() : current.s3SecretKey,
      webhookUrl: req.body.webhookUrl !== undefined ? String(req.body.webhookUrl).trim() : current.webhookUrl
    };
    for (const key of ['s3AccessKey', 's3SecretKey']) {
      if (!updated[key] || updated[key].startsWith('***')) updated[key] = current[key];
    }
    await db.run('INSERT OR REPLACE INTO settings (key, value) VALUES (?,?)', 'backup', JSON.stringify(updated));
    return updated;
  }, true);
  // 重置 S3 连接缓存
  // 重置备份定时器
  clearBackupTimers();
  startBackupTimers((await getBackupConfig()).intervalHours);
  // 脱敏返回
  const result = { ...updated };
  result.s3AccessKey = result.s3AccessKey ? '***' + result.s3AccessKey.slice(-4) : '';
  result.s3SecretKey = result.s3SecretKey ? '***' : '';
  res.json({ message: '备份设置已更新', config: result });
});

// 测试 S3 连接
route('post', '/api/settings/backup/test-s3', requireAuth, requireAdmin, async (req, res) => {
  const config = await getBackupConfig();
  if (!config.s3Endpoint || !config.s3Bucket || !config.s3AccessKey || !config.s3SecretKey) {
    return res.status(400).json({ message: 'S3 配置不完整' });
  }
  try {
    const testClient = createS3Client(config);
    try { await testClient.send(new ListObjectsV2Command({ Bucket: config.s3Bucket, MaxKeys: 1 })); }
    finally { testClient.destroy(); }
    res.json({ message: 'S3 连接成功' });
  } catch (err) {
    res.status(400).json({ message: 'S3 连接失败', error: err.message });
  }
});

// 测试 Webhook
route('post', '/api/settings/backup/test-webhook', requireAuth, requireAdmin, async (req, res) => {
  const config = await getBackupConfig();
  if (!config.webhookUrl) return res.status(400).json({ message: 'Webhook URL 未配置' });
  try {
    const res2 = await fetch(config.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain', 'X-Backup-Test': 'true' },
      signal: AbortSignal.timeout(10000),
      body: 'nodeimage backup test ping'
    });
    await res2.body?.cancel();
    if (!res2.ok) throw new Error(`HTTP ${res2.status}`);
    res.json({ message: 'Webhook 连接成功' });
  } catch (err) {
    res.status(400).json({ message: 'Webhook 连接失败', error: err.message });
  }
});

const backups = new BackupManager({
  storageRoot, uploadDir, dataFile, getSqlite, resetSqlite, gate,
  getBlobStorage: async provider => storageFor(provider, await getStorageRuntime())
});
// Recovery runs before opening the database or accepting requests.
await backups.recover();
for (const entry of await fs.readdir(path.dirname(dataFile))) {
  if (entry.startsWith('.snapshot-') || entry.startsWith('.restore-stage-')) await fs.remove(path.join(path.dirname(dataFile), entry));
}
for (const entry of await fs.readdir(uploadDir)) {
  if (entry.startsWith('.restore-stage-')) await fs.remove(path.join(uploadDir, entry));
}
await ensureDefaultUserSql();
await normalizeLegacyThumbnailPaths(await getSqlite(), uploadDir);
// Historical AVIF records used sharp's 'heif' format and octet-stream MIME.
// Confirm the actual codec before correcting metadata; keep existing URLs intact.
for (const image of await (await getSqlite()).all("SELECT id, filename FROM images WHERE lower(filename) LIKE '%.heif' AND storage = 'local'")) {
  if (!safeRelative(image.filename)) continue;
  try {
    const format = imageFormat(await sharp(path.join(uploadDir, image.filename), { limitInputPixels: false }).metadata());
    if (format.ext === 'avif') await (await getSqlite()).run('UPDATE images SET mime = ? WHERE id = ?', format.mime, image.id);
  } catch (err) { console.warn('Legacy HEIF inspection skipped:', err.code || err.message); }
}
await removeFiles();

route('get', '/api/backup', requireAuth, requireAdmin, maintenance(async (req, res) => {
  const outPath = await backups.create(async () => { await liveUser(req); });
  res.download(outPath, path.basename(outPath), err => {
    fs.remove(outPath).catch(() => {});
    if (err && !res.headersSent) res.status(500).end();
  });
}));
route('post', '/api/backup/restore', requireAuth, requireAdmin, receiveBackup, maintenance(async (req, res) => {
  try {
    if (!req.file) throw httpError(400, '缺少备份文件');
    await backups.restore(req.file.path, async () => {
      if (req.uploadAborted) throw httpError(400, 'UPLOAD_ABORTED');
      await liveUser(req);
    }, async () => {
      await new Promise((resolve, reject) => req.sessionStore.clear(err => err ? reject(err) : resolve()));
      req.session.destroy(() => {});
    });
    startBackupTimers((await getBackupConfig()).intervalHours);
    res.json({ message: '备份已恢复，原数据已保留在回滚目录' });
  } finally { await req.releaseInput?.(); }
}));

route('get', '/api/stats', async (req, res) => {
  const db = await getSqlite();
  const { start, end } = getTodayRange();
  const row = await db.get('SELECT count(*) AS total, COALESCE(sum(size),0) AS totalSize, COALESCE(sum(createdAt BETWEEN ? AND ?),0) AS today FROM images', start, end);
  res.json(row);
});

route('post', '/api/upload', requireAuth, receiveImage, async (req, res) => {
  const attemptedObjects = new Set();
  let publishedProvider = 'local';
  let publishedStorage;
  let committed = false;
  let response;
  try {
    if (!req.file) throw httpError(400, '缺少图片文件');
    if (!allowedMime.has(req.file.mimetype)) throw httpError(400, '不支持的文件类型');
    const compressToWebp = String(req.body.compressToWebp ?? 'true') !== 'false';
    const webpQuality = Math.min(100, Math.max(10, Number(req.body.webpQuality) || 90));
    const clientOptimized = parseBool(req.body.clientOptimized, false);
    const watermarkContent = text(req.body, 'watermarkContent', { max: 256 });
    const watermarkText = String(req.body.autoWatermark) === 'true' ? (watermarkContent || 'nodeimage.com clone') : '';
    const autoDelete = String(req.body.autoDelete) === 'true';
    const deleteDays = Math.min(365, Math.max(1, Number(req.body.deleteDays) || 30));
    let processed;
    try { processed = await prepareImage(req.file.path, {
      compressToWebp, webpQuality, watermarkText, clientOptimized
    }); }
    catch (err) { throw err.code ? err : httpError(400, 'INVALID_IMAGE'); }
    if (req.uploadAborted) throw httpError(400, 'UPLOAD_ABORTED');
    const now = new Date();
    const rel = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, '0')}`;
    const id = nanoid(12);
    const filename = `${rel}/${id}.${processed.ext}`;
    const thumbName = `thumbs/${rel}/${id}_thumb.webp`;
    const { runtime, provider, storage } = await getActiveImageStorage();
    publishedProvider = provider;
    publishedStorage = storage;
    const db = await getSqlite();
    const { start, end } = getTodayRange();
    const { count } = await db.get('SELECT count(*) AS count FROM images WHERE userId = ? AND createdAt BETWEEN ? AND ?',
      req.user.id, start, end);
    if (count >= DAILY_UPLOAD_LIMIT) throw httpError(429, '已达到今日上传上限');
    const thumbPromise = sharp(processed.buffer, { limitInputPixels: IMAGE_MAX_PIXELS }).rotate()
      .resize({ width: 400, height: 400, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 }).toBuffer();
    const record = { id, userId: req.user.id, filename, thumbName, mime: processed.mime, size: processed.size,
      width: processed.width, height: processed.height, createdAt: Date.now(), autoDelete,
      deleteAfterDays: autoDelete ? deleteDays : null, storage: provider };
    const writes = await Promise.allSettled([
      (async () => {
        if (req.uploadAborted) throw httpError(400, 'UPLOAD_ABORTED');
        attemptedObjects.add(filename);
        try {
          await storage.put(filename, processed.buffer, {
            contentType: processed.mime,
            signal: req.uploadAbortController?.signal
          });
        }
        catch (err) {
          if (err.code === 'EEXIST' || err.status === 409) attemptedObjects.delete(filename);
          throw err;
        }
        return filename;
      })(),
      (async () => {
        const thumbBuffer = await thumbPromise;
        if (req.uploadAborted) throw httpError(400, 'UPLOAD_ABORTED');
        attemptedObjects.add(thumbName);
        try {
          await storage.put(thumbName, thumbBuffer, {
            contentType: 'image/webp',
            signal: req.uploadAbortController?.signal
          });
        }
        catch (err) {
          if (err.code === 'EEXIST' || err.status === 409) attemptedObjects.delete(thumbName);
          throw err;
        }
        return thumbName;
      })()
    ]);
    const failedWrite = writes.find(write => write.status === 'rejected');
    if (failedWrite) throw failedWrite.reason;
    if (req.uploadAborted) throw httpError(400, 'UPLOAD_ABORTED');
    await writeAs(req, async (db, user) => {
      if (req.uploadAborted) throw httpError(400, 'UPLOAD_ABORTED');
      if (provider === 'webdav') {
        const currentRuntime = resolveStorageSettings(await getStorageSettings());
        if (currentRuntime.webdav.url !== runtime.webdav.url ||
            currentRuntime.webdav.rootPath !== runtime.webdav.rootPath) {
          throw httpError(409, 'STORAGE_TARGET_CHANGED');
        }
      }
      const today = getTodayRange();
      const latest = await db.get('SELECT count(*) AS count FROM images WHERE userId = ? AND createdAt BETWEEN ? AND ?',
        user.id, today.start, today.end);
      if (latest.count >= DAILY_UPLOAD_LIMIT) throw httpError(429, '已达到今日上传上限');
      await insertImage(db, record);
    });
    committed = true;
    const fileUrl = `${getBaseUrl(req)}/uploads/${filename}`;
    response = { id, url: fileUrl, thumbUrl: `${getBaseUrl(req)}/uploads/${thumbName}`, size: processed.size,
      width: processed.width, height: processed.height, format: processed.ext,
      markdown: `![image](${fileUrl})`, html: `<img src="${fileUrl}" alt="image" />`, bbcode: `[img]${fileUrl}[/img]` };
  } finally {
    try {
      if (!committed && attemptedObjects.size) {
        const cleanup = publishedStorage || storageFor('local', {});
        for (const filename of attemptedObjects) {
          try { await cleanup.delete(filename); }
          catch (err) { await queueStorageOrphan(publishedProvider, filename, err).catch(() => {}); }
        }
      }
    }
    finally { await req.releaseInput?.(); }
  }
  res.json(response);
});
async function listImages(req, res, v1 = false) {
  const requestedPage = Number(req.query.page ?? 1);
  const requestedLimit = Number(req.query.limit ?? (v1 ? 50 : 20));
  if (!Number.isFinite(requestedPage) || !Number.isFinite(requestedLimit)) throw httpError(400, 'INVALID_PAGINATION');
  const page = Math.min(1_000_000, Math.max(1, Math.floor(requestedPage) || 1));
  const limit = Math.min(v1 ? 100 : 60, Math.max(1, Math.floor(requestedLimit) || (v1 ? 50 : 20)));
  const db = await getSqlite();
  const { total } = await db.get('SELECT count(*) AS total FROM images WHERE userId = ?', req.user.id);
  const images = await db.all('SELECT * FROM images WHERE userId = ? ORDER BY createdAt DESC LIMIT ? OFFSET ?', req.user.id, limit, (page - 1) * limit);
  const items = images.map(img => ({ ...img, url: `${getBaseUrl(req)}/uploads/${img.filename}`, thumbUrl: `${getBaseUrl(req)}/uploads/${img.thumbName || img.filename}` }));
  res.json({ items, total, totalPages: Math.max(v1 ? 0 : 1, Math.ceil(total / limit)), currentPage: page });
}
route('get', '/api/images', requireAuth, async (req, res) => { await listImages(req, res); });
route('get', '/api/v1/list', requireAuth, async (req, res) => { await listImages(req, res, true); });
async function deleteImages(req, ids) {
  const removed = await writeAs(req, async (db, user) => {
    const images = await db.all(`SELECT * FROM images WHERE userId = ? AND id IN (${ids.map(() => '?').join(',')})`, user.id, ...ids);
    await queueFileRemoval(db, images);
    for (const img of images) await db.run('DELETE FROM images WHERE id = ? AND userId = ?', img.id, user.id);
    return images;
  });
  await removeFiles(removed);
  return removed.length;
}
route('post', '/api/images/delete', requireAuth, async (req, res) => {
  const ids = req.body.ids;
  if (!Array.isArray(ids) || !ids.length || ids.length > 200 || ids.some(x => typeof x !== 'string')) throw httpError(400, 'INVALID_IDS');
  await deleteImages(req, ids);
  res.json({ message: '删除完成' });
});
route('delete', '/api/v1/delete/:id', requireAuth, async (req, res) => {
  if (!await deleteImages(req, [req.params.id])) throw httpError(404, '未找到图片');
  res.json({ message: '删除成功' });
});

// --- 备份 API ---
route('post', '/api/backup/auto', requireAuth, requireAdmin, maintenance(async (req, res) => {
  const result = await runAutoBackup(req);
  res.status(result.success ? 200 : 502).json(result);
}));

route('get', '/api/backup/status', requireAuth, requireAdmin, async (req, res) => {
  const config = await getBackupConfig();
  res.json({
    s3: { configured: !!(config.s3Endpoint && config.s3Bucket && config.s3AccessKey && config.s3SecretKey), endpoint: config.s3Endpoint || null, bucket: config.s3Bucket || null },
    webhook: { configured: !!config.webhookUrl, url: config.webhookUrl || null },
    intervalHours: config.intervalHours,
    keepCount: config.keepCount
  });
});

app.get('/api', (req, res, next) => {
  if (!req.headers.accept?.includes('text/html')) return next();
  res.redirect(302, '/?view=api');
});
app.use('/api', (req, res) => res.status(404).json({ message: 'NOT_FOUND' }));
app.use((req, res) => {
  res.sendFile(path.join(webRoot, 'index.html'));
});

// --- 自动删除过期图片 ---
async function cleanupExpiredImages() {
  let release;
  try {
    release = gate.enter();
    const removed = await transaction(async db => {
      const images = await db.all('SELECT * FROM images WHERE autoDelete = 1 AND deleteAfterDays IS NOT NULL AND createdAt + deleteAfterDays * 86400000 <= ?', Date.now());
      await queueFileRemoval(db, images);
      for (const img of images) await db.run('DELETE FROM images WHERE id = ?', img.id);
      return images;
    });
    await removeFiles(removed);
  } catch (err) { if (err.status !== 503) console.error('Auto-delete cleanup error:', err.message); }
  finally { release?.(); }
}
setInterval(cleanupExpiredImages, 3600000).unref();
setInterval(() => { void removeFiles().catch(err => console.error('Deferred cleanup retry failed:', err.message)); }, 60000).unref();

// --- 自动备份：S3 与 Webhook ---
function backupStamp() {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}-${d.getTime()}`;
}

let autoBackupRunning = false;
async function runAutoBackup(req) {
  if (autoBackupRunning) throw httpError(409, 'BACKUP_BUSY');
  autoBackupRunning = true;
  let release;
  try { return await performAutoBackup(req, () => { release = gate.enter(); }); }
  finally { release?.(); autoBackupRunning = false; }
}
async function performAutoBackup(req, holdData) {
  const filePath = await backups.create(req ? async () => { await liveUser(req); } : undefined);
  holdData();
  // One effective configuration per run: client, bucket, delivery and rotation agree.
  const config = await getBackupConfig();
  const results = await deliverBackup(filePath, backupStamp(), config);
  await rotateLocalBackups(path.dirname(dataFile), config.keepCount);
  const failed = results.some(result => result.success === false);
  const configured = results.some(result => !result.skipped);
  return { success: !failed, message: failed ? '本地备份已生成，部分远端备份失败' :
    configured ? '本地及已配置远端备份完成' : '本地备份完成（未配置远端目标）', results };
}

// 定时自动备份
const config = await getBackupConfig();
startBackupTimers(config.intervalHours);

app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err instanceof multer.MulterError ? (err.code === 'LIMIT_FILE_SIZE' ? 413 : 400) :
    err.code === 'SQLITE_CONSTRAINT' ? 409 : (err.status || 500);
  if (status >= 500 && status !== 503) console.error('Request failed:', err.message);
  if (!res.destroyed) res.status(status).json({ message: status >= 500 && status !== 503 ? 'INTERNAL_ERROR' : err.message });
});

const server = app.listen(PORT, process.env.HOST || '0.0.0.0', () => {
  console.log(`Nodeimage clone running at http://localhost:${server.address().port}`);
});
