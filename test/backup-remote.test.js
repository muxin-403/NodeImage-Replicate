import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'fs-extra';
import sqlite3 from 'sqlite3';
import { Readable } from 'node:stream';
import { open } from 'sqlite';
import * as tar from 'tar';
import { BackupManager } from '../lib/backup.js';
import { APPLICATION_SCHEMA } from '../lib/storage.js';

test('backup snapshot streams indexed WebDAV objects into the archive', async t => {
  const root = await fs.mkdtemp(path.join(process.cwd(), '.tmp-backup-test-'));
  const uploadDir = path.join(root, 'uploads');
  const dataFile = path.join(root, 'data', 'db.sqlite');
  await fs.ensureDir(uploadDir);
  await fs.ensureDir(path.dirname(dataFile));
  const remoteKey = ['2027', '01', 'remote.webp'].join('/');

  const db = await open({ filename: dataFile, driver: sqlite3.Database });
  await db.exec(APPLICATION_SCHEMA);
  await db.run('INSERT INTO users (id,username,passwordHash,apiKey,level,sessionVersion,createdAt) VALUES (?,?,?,?,?,?,?)',
    'admin', 'admin', 'hash', 'api-key', 1, 1, Date.now());
  await db.run(`INSERT INTO images
    (id,userId,filename,thumbName,mime,size,width,height,createdAt,autoDelete,deleteAfterDays,storage)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    'remote-id', 'admin', remoteKey, 'thumbs/2027/01/remote_thumb.webp',
    'image/webp', 6, 1, 1, Date.now(), 0, null, 'webdav');
  t.after(async () => {
    await db.close();
    await fs.remove(root);
  });

  const requested = [];
  const manager = new BackupManager({
    storageRoot: root,
    uploadDir,
    dataFile,
    getSqlite: async () => db,
    resetSqlite: async () => {},
    gate: { exclusive: fn => fn() },
    getBlobStorage: async provider => ({
      get: async key => {
        requested.push(`${provider}:${key}`);
        return { status: 200, body: Readable.from([Buffer.from(key.endsWith('.webp') ? 'remote' : '')]), headers: {} };
      }
    })
  });

  const archive = await manager.create();
  const entries = [];
  await tar.t({
    file: archive,
    onReadEntry: entry => entries.push(entry.path)
  });
  assert.ok(entries.includes(`uploads/${remoteKey}`));
  assert.ok(entries.includes('uploads/thumbs/2027/01/remote_thumb.webp'));
  assert.equal(requested.length, 2);
  assert.ok(requested.every(value => value.startsWith('webdav:')));
});
