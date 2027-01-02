import fs from 'fs-extra';
import path from 'node:path';
import sqlite3 from 'sqlite3';
import { open } from 'sqlite';

// Keep a separate SQLite EXCLUSIVE transaction open on each storage volume.
// Kernel-backed SQLite locks release on process death; there is no stale PID file
// to delete, and a second instance must fail before any cleanup or recovery.
export async function acquireStorageLocks(roots) {
  const connections = [];
  const close = async () => {
    while (connections.length) await connections.pop().close();
  };
  try {
    const realRoots = [];
    for (const root of roots) {
      await fs.ensureDir(root);
      realRoots.push(await fs.realpath(root));
    }
    for (const root of [...new Set(realRoots)].sort()) {
      const db = await open({ filename: path.join(root, '.nodeimage-instance.sqlite'), driver: sqlite3.Database });
      connections.push(db);
      await db.exec('PRAGMA busy_timeout=0; BEGIN EXCLUSIVE;');
    }
    return close;
  } catch (err) {
    await close();
    throw new Error(['SQLITE_BUSY', 'SQLITE_LOCKED'].includes(err.code) ? 'STORAGE_IN_USE: another instance owns data or uploads' : 'STORAGE_LOCK_FAILED', { cause: err });
  }
}

// Older records stored a basename while the thumbnail already lived in thumbs/.
// Preserve an existing exact path, and repair only a missing basename reference.
export async function normalizeLegacyThumbnailPaths(db, uploadRoot) {
  for (const image of await db.all("SELECT id, thumbName FROM images WHERE thumbName IS NOT NULL AND storage = 'local'")) {
    const name = image.thumbName;
    if (typeof name !== 'string' || !name || name.length > 1024 || name.startsWith('thumbs/') || /[\\:\0]/.test(name) || name.split('/').some(part => !part || part.startsWith('.'))) continue;
    if (!await fs.pathExists(path.join(uploadRoot, name)) && await fs.pathExists(path.join(uploadRoot, 'thumbs', name))) {
      await db.run('UPDATE images SET thumbName = ? WHERE id = ?', `thumbs/${name}`, image.id);
    }
  }
}

export const APPLICATION_SCHEMA = `
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, username TEXT UNIQUE, passwordHash TEXT, apiKey TEXT,
    level INTEGER, sessionVersion INTEGER DEFAULT 1, createdAt INTEGER
  );
  CREATE TABLE IF NOT EXISTS images (
    id TEXT PRIMARY KEY, userId TEXT, filename TEXT, thumbName TEXT, mime TEXT,
    size INTEGER, width INTEGER, height INTEGER, createdAt INTEGER,
    autoDelete INTEGER, deleteAfterDays INTEGER, storage TEXT NOT NULL DEFAULT 'local'
  );
  CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
  CREATE TABLE IF NOT EXISTS pending_deletions (
    storage TEXT NOT NULL DEFAULT 'local', filePath TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0, nextAttemptAt INTEGER NOT NULL DEFAULT 0,
    lastError TEXT, createdAt INTEGER NOT NULL, PRIMARY KEY (storage, filePath)
  );
  CREATE TABLE IF NOT EXISTS storage_orphans (
    storage TEXT NOT NULL, filePath TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
    nextAttemptAt INTEGER NOT NULL DEFAULT 0, lastError TEXT, createdAt INTEGER NOT NULL,
    PRIMARY KEY (storage, filePath)
  );
`;

export async function migrateApplicationSchema(db) {
  await db.exec(`PRAGMA journal_mode=WAL; ${APPLICATION_SCHEMA}`);

  const imageColumns = await db.all('PRAGMA table_info(images)');
  if (!imageColumns.some(column => column.name === 'storage')) {
    await db.exec("ALTER TABLE images ADD COLUMN storage TEXT NOT NULL DEFAULT 'local'");
  }
  await db.exec("UPDATE images SET storage = 'local' WHERE storage IS NULL OR storage = ''");

  let deletionColumns = await db.all('PRAGMA table_info(pending_deletions)');
  if (!deletionColumns.some(column => column.name === 'storage')) {
    await db.exec('BEGIN IMMEDIATE');
    try {
      await db.exec('ALTER TABLE pending_deletions RENAME TO pending_deletions_legacy');
      await db.exec(`CREATE TABLE pending_deletions (
        storage TEXT NOT NULL DEFAULT 'local', filePath TEXT NOT NULL,
        attempts INTEGER NOT NULL DEFAULT 0, nextAttemptAt INTEGER NOT NULL DEFAULT 0,
        lastError TEXT, createdAt INTEGER NOT NULL, PRIMARY KEY (storage, filePath)
      )`);
      await db.exec(`INSERT OR IGNORE INTO pending_deletions
        (storage, filePath, attempts, nextAttemptAt, lastError, createdAt)
        SELECT 'local', filePath, 0, 0, NULL, createdAt FROM pending_deletions_legacy`);
      await db.exec('DROP TABLE pending_deletions_legacy');
      await db.exec('COMMIT');
    } catch (err) {
      await db.exec('ROLLBACK');
      throw err;
    }
    deletionColumns = await db.all('PRAGMA table_info(pending_deletions)');
  }
  for (const [name, definition] of [
    ['attempts', 'INTEGER NOT NULL DEFAULT 0'],
    ['nextAttemptAt', 'INTEGER NOT NULL DEFAULT 0'],
    ['lastError', 'TEXT']
  ]) {
    if (!deletionColumns.some(column => column.name === name)) {
      await db.exec(`ALTER TABLE pending_deletions ADD COLUMN ${name} ${definition}`);
    }
  }
  return db;
}

export function imageFormat(metadata) {
  if (metadata.format === 'heif' && (metadata.compression === 'av1' || metadata.mediaType === 'image/avif')) return { ext: 'avif', mime: 'image/avif' };
  const formats = { png: 'image/png', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif' };
  if (!formats[metadata.format]) throw Object.assign(new Error('UNSUPPORTED_IMAGE_FORMAT'), { status: 400 });
  return { ext: metadata.format, mime: formats[metadata.format] };
}
export const canonicalPath = value => value.normalize('NFKC').toLowerCase();
