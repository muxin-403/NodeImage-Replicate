import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'fs-extra';
import sqlite3 from 'sqlite3';
import { open } from 'sqlite';
import { migrateApplicationSchema } from '../lib/storage.js';

test('application schema migration preserves legacy local images and deletion jobs', async t => {
  const root = await fs.mkdtemp(path.join(process.cwd(), '.tmp-backup-test-'));
  const filename = path.join(root, 'db.sqlite');
  const db = await open({ filename, driver: sqlite3.Database });
  t.after(async () => {
    await db.close();
    await fs.remove(root);
  });
  await db.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY, username TEXT UNIQUE, passwordHash TEXT, apiKey TEXT,
      level INTEGER, sessionVersion INTEGER DEFAULT 1, createdAt INTEGER
    );
    CREATE TABLE images (
      id TEXT PRIMARY KEY, userId TEXT, filename TEXT, thumbName TEXT, mime TEXT,
      size INTEGER, width INTEGER, height INTEGER, createdAt INTEGER,
      autoDelete INTEGER, deleteAfterDays INTEGER
    );
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE pending_deletions (filePath TEXT PRIMARY KEY, createdAt INTEGER);
  `);
  await db.run('INSERT INTO images VALUES (?,?,?,?,?,?,?,?,?,?,?)',
    'legacy', 'admin', '2020/01/a.png', null, 'image/png', 1, 1, 1, Date.now(), 0, null);
  await db.run('INSERT INTO pending_deletions VALUES (?,?)', '2020/01/old.png', Date.now());

  await migrateApplicationSchema(db);
  const image = await db.get('SELECT storage FROM images WHERE id = ?', 'legacy');
  const deletion = await db.get('SELECT storage, attempts, nextAttemptAt FROM pending_deletions WHERE filePath = ?', '2020/01/old.png');
  assert.equal(image.storage, 'local');
  assert.equal(deletion.storage, 'local');
  assert.equal(deletion.attempts, 0);
  assert.equal(deletion.nextAttemptAt, 0);
});
