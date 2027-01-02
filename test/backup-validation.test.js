import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'fs-extra';
import sharp from 'sharp';
import sqlite3 from 'sqlite3';
import { open } from 'sqlite';
import { BackupManager } from '../lib/backup.js';

function manager(root) {
  return new BackupManager({
    storageRoot: root,
    uploadDir: path.join(root, 'uploads'),
    dataFile: path.join(root, 'data', 'db.sqlite'),
    getSqlite: async () => { throw new Error('unused'); },
    resetSqlite: async () => {},
    gate: {}
  });
}

const oldSchema = `
  CREATE TABLE users (
    id TEXT PRIMARY KEY, username TEXT UNIQUE, passwordHash TEXT, apiKey TEXT,
    level INTEGER, createdAt INTEGER
  );
  CREATE UNIQUE INDEX users_username_unique ON users(username);
  CREATE TABLE images (
    id TEXT PRIMARY KEY, userId TEXT, filename TEXT, thumbName TEXT, mime TEXT,
    size INTEGER, width INTEGER, height INTEGER, createdAt INTEGER,
    autoDelete INTEGER, deleteAfterDays INTEGER
  );
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);
  CREATE TABLE pending_deletions (filePath TEXT PRIMARY KEY, createdAt INTEGER);
`;

test('backup validation rejects unknown schema without applying migrations', async t => {
  const root = await fs.mkdtemp(path.join(process.cwd(), '.tmp-backup-test-'));
  const stage = path.join(root, 'stage');
  await fs.ensureDir(path.join(stage, 'data'));
  await fs.ensureDir(path.join(stage, 'uploads'));
  t.after(() => fs.remove(root));
  const db = await open({ filename: path.join(stage, 'data', 'db.sqlite'), driver: sqlite3.Database });
  await db.exec('CREATE TABLE evil (id TEXT PRIMARY KEY)');
  await db.close();
  await assert.rejects(manager(root).validate(stage), err => err.message === 'INVALID_SCHEMA');
  const verify = await open({ filename: path.join(stage, 'data', 'db.sqlite'), driver: sqlite3.Database });
  const objects = await verify.all("SELECT name FROM sqlite_master WHERE type = 'table'");
  await verify.close();
  assert.equal(objects.some(row => row.name === 'storage_orphans'), false);
});

test('backup validation reads old local image schema without mutating it first', async t => {
  const root = await fs.mkdtemp(path.join(process.cwd(), '.tmp-backup-test-'));
  const stage = path.join(root, 'stage');
  const uploads = path.join(stage, 'uploads');
  await fs.ensureDir(path.join(stage, 'data'));
  await fs.ensureDir(path.join(uploads, '2020', '01'));
  t.after(() => fs.remove(root));
  const imagePath = path.join(uploads, '2020', '01', 'legacy.png');
  await fs.writeFile(imagePath, await sharp({
    create: { width: 2, height: 2, channels: 4, background: { r: 1, g: 2, b: 3, alpha: 1 } }
  }).png().toBuffer());
  const stat = await fs.stat(imagePath);
  const db = await open({ filename: path.join(stage, 'data', 'db.sqlite'), driver: sqlite3.Database });
  await db.exec(oldSchema);
  await db.run('INSERT INTO users (id,username,passwordHash,apiKey,level,createdAt) VALUES (?,?,?,?,?,?)',
    'admin', 'admin', 'hash', 'api-key', 1, Date.now());
  await db.run(`INSERT INTO images
    (id,userId,filename,thumbName,mime,size,width,height,createdAt,autoDelete,deleteAfterDays)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    'legacy-id', 'admin', '2020/01/legacy.png', null, 'image/png', stat.size, 2, 2, Date.now(), 0, null);
  await db.close();

  const result = await manager(root).validate(stage);
  assert.deepEqual(result, { remoteImages: 0 });
  const verify = await open({ filename: path.join(stage, 'data', 'db.sqlite'), driver: sqlite3.Database });
  const image = await verify.get('SELECT storage FROM images WHERE id = ?', 'legacy-id');
  const user = await verify.get('SELECT sessionVersion FROM users WHERE id = ?', 'admin');
  await verify.close();
  assert.equal(image.storage, 'local');
  assert.equal(user.sessionVersion, 1);
});
