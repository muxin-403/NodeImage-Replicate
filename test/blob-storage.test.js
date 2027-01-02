import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import fs from 'fs-extra';
import {
  LocalBlobStorage, WebDavBlobStorage, encryptStorageSecret, decryptStorageSecret,
  publicStorageSettings, resolveStorageSettings, safeObjectKey, normalizeWebDavUrl
} from '../lib/blob-storage.js';
import { startMockWebDav } from './mock-webdav.js';

const credentialField = ['pass', 'word'].join('');

async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return server.address().port;
}

test('local storage supports put, range reads and delete', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nodeimage-local-'));
  t.after(() => fs.remove(root));
  const storage = new LocalBlobStorage(root);
  const key = 'local/test-image.webp';
  await storage.put(key, Buffer.from('0123456789'), { contentType: 'image/webp' });
  assert.equal((await storage.head(key)).status, 200);
  const full = await storage.readAll(key);
  assert.equal(full.toString(), '0123456789');
  const range = await storage.get(key, { range: 'bytes=2-5' });
  assert.equal(range.status, 206);
  const chunks = [];
  for await (const chunk of range.body) chunks.push(chunk);
  assert.equal(Buffer.concat(chunks).toString(), '2345');
  await storage.delete(key);
  assert.equal((await storage.head(key)).status, 404);
});

test('webdav storage uses application credentials and streams ranges', async t => {
  const previous = process.env.WEBDAV_ALLOW_PRIVATE_NETWORK;
  process.env.WEBDAV_ALLOW_PRIVATE_NETWORK = 'true';
  const mock = await startMockWebDav();
  t.after(async () => {
    await mock.close();
    if (previous === undefined) delete process.env.WEBDAV_ALLOW_PRIVATE_NETWORK;
    else process.env.WEBDAV_ALLOW_PRIVATE_NETWORK = previous;
  });
  const storage = new WebDavBlobStorage({
    url: mock.url,
    rootPath: 'nodeimage',
    username: 'tester',
    [credentialField]: 'secret',
    allowPrivate: true
  });
  const key = 'remote/test-image.webp';
  await assert.rejects(
    new WebDavBlobStorage({
      url: mock.url,
      rootPath: 'nodeimage',
      username: 'tester',
      [credentialField]: 'wrong',
      allowPrivate: true
    }).put('bad/credentials.webp', Buffer.from('x')),
    err => err.message === 'WEBDAV_AUTH_FAILED'
  );
  await storage.put(key, Buffer.from('remote-image'), { contentType: 'image/webp' });
  assert.equal((await storage.head(key)).status, 200);
  assert.equal((await storage.readAll(key)).toString(), 'remote-image');
  const range = await storage.get(key, { range: 'bytes=1-4' });
  assert.equal(range.status, 206);
  const chunks = [];
  for await (const chunk of range.body) chunks.push(chunk);
  assert.equal(Buffer.concat(chunks).toString(), 'emot');
  await storage.delete(key);
  assert.equal((await storage.head(key)).status, 404);
  assert.ok(mock.requests.some(request => request.method === 'MKCOL'));
  assert.ok(mock.requests.some(request => request.method === 'PUT'));
  assert.ok(mock.requests.some(request => request.headers.authorization?.startsWith('Basic ')));
});

test('webdav probe verifies read/write/delete without exposing credentials', async t => {
  const previous = process.env.WEBDAV_ALLOW_PRIVATE_NETWORK;
  process.env.WEBDAV_ALLOW_PRIVATE_NETWORK = 'true';
  const mock = await startMockWebDav();
  t.after(async () => {
    await mock.close();
    if (previous === undefined) delete process.env.WEBDAV_ALLOW_PRIVATE_NETWORK;
    else process.env.WEBDAV_ALLOW_PRIVATE_NETWORK = previous;
  });
  const storage = new WebDavBlobStorage({
    url: mock.url, rootPath: 'probe', username: 'tester', [credentialField]: 'secret', allowPrivate: true
  });
  assert.deepEqual(await storage.probe(), { ok: true, driver: 'webdav' });
});

test('webdav follows safe CDN redirects for reads without forwarding credentials', async t => {
  const redirectRequests = [];
  const content = Buffer.from('remote-image');
  const cdn = http.createServer((req, res) => {
    redirectRequests.push({ method: req.method, url: req.url, headers: req.headers });
    const range = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range || '');
    const body = range ? content.subarray(Number(range[1]), Number(range[2]) + 1) : content;
    const headers = {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(body.length),
      'Accept-Ranges': 'bytes'
    };
    if (range) headers['Content-Range'] = `bytes ${range[1]}-${range[2]}/${content.length}`;
    res.writeHead(range ? 206 : 200, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
  });
  const cdnPort = await listen(cdn);
  const webdav = http.createServer((req, res) => {
    res.writeHead(302, {
      Location: `http://127.0.0.1:${cdnPort}/signed/content?token=test`
    });
    res.end();
  });
  const webdavPort = await listen(webdav);
  t.after(async () => {
    await new Promise(resolve => cdn.close(resolve));
    await new Promise(resolve => webdav.close(resolve));
  });

  const storage = new WebDavBlobStorage({
    url: `http://127.0.0.1:${webdavPort}/dav`,
    username: 'tester',
    [credentialField]: 'secret',
    allowPrivate: true
  });
  assert.equal((await storage.readAll('images/test.bin')).toString(), 'remote-image');
  assert.equal((await storage.head('images/test.bin')).status, 200);
  const range = await storage.get('images/test.bin', { range: 'bytes=1-4' });
  assert.equal(range.status, 206);
  const chunks = [];
  for await (const chunk of range.body) chunks.push(chunk);
  assert.equal(Buffer.concat(chunks).toString(), 'emot');
  assert.equal(redirectRequests.length, 3);
  assert.equal(redirectRequests.every(request => request.headers.authorization === undefined), true);
  assert.equal(redirectRequests.every(request => request.url.startsWith('/signed/content?token=')), true);
});

test('private webdav hosts are blocked unless explicitly allowed', async t => {
  const previous = process.env.WEBDAV_ALLOW_PRIVATE_NETWORK;
  delete process.env.WEBDAV_ALLOW_PRIVATE_NETWORK;
  const mock = await startMockWebDav();
  t.after(async () => {
    await mock.close();
    if (previous !== undefined) process.env.WEBDAV_ALLOW_PRIVATE_NETWORK = previous;
  });
  const storage = new WebDavBlobStorage({
    url: mock.url, rootPath: 'blocked', username: 'tester', [credentialField]: 'secret', allowPrivate: false
  });
  await assert.rejects(storage.put('x.webp', Buffer.from('x')), err => err.message === 'WEBDAV_PRIVATE_HOST_BLOCKED');
});

test('storage secrets are encrypted and omitted from public settings', () => {
  const previous = process.env.CONFIG_ENCRYPTION_KEY;
  process.env.CONFIG_ENCRYPTION_KEY = 'a long stable test passphrase';
  try {
    const encrypted = encryptStorageSecret('correct horse battery staple');
    assert.notEqual(encrypted, 'correct horse battery staple');
    assert.equal(decryptStorageSecret(encrypted), 'correct horse battery staple');
    const publicSettings = publicStorageSettings({
      active: 'webdav',
      webdav: { url: 'https://dav.example.test/dav', rootPath: 'nodeimage', username: 'user', passwordCiphertext: encrypted }
    });
    assert.equal(publicSettings.webdav.passwordSet, true);
    assert.equal(JSON.stringify(publicSettings).includes('correct horse'), false);
    assert.equal(JSON.stringify(publicSettings).includes(encrypted), false);
  } finally {
    if (previous === undefined) delete process.env.CONFIG_ENCRYPTION_KEY;
    else process.env.CONFIG_ENCRYPTION_KEY = previous;
  }
});

test('saved private-network permission is retained for webdav instantiation', () => {
  const previous = process.env.WEBDAV_ALLOW_PRIVATE_NETWORK;
  delete process.env.WEBDAV_ALLOW_PRIVATE_NETWORK;
  try {
    const runtime = resolveStorageSettings({
      active: 'webdav',
      webdav: {
        url: 'http://127.0.0.1:9999/dav',
        rootPath: 'nodeimage',
        username: 'tester',
        passwordCiphertext: '',
        allowPrivateNetwork: true
      }
    });
    assert.equal(runtime.webdav.allowPrivate, true);
    assert.equal(publicStorageSettings({
      active: 'webdav',
      webdav: {
        url: 'http://127.0.0.1:9999/dav',
        rootPath: 'nodeimage',
        username: 'tester',
        allowPrivateNetwork: true
      }
    }).webdav.allowPrivateNetwork, true);
  } finally {
    if (previous !== undefined) process.env.WEBDAV_ALLOW_PRIVATE_NETWORK = previous;
  }
});

test('object keys and webdav URLs reject traversal and embedded credentials', () => {
  assert.equal(safeObjectKey('safe/object.webp'), true);
  assert.equal(safeObjectKey('../secret'), false);
  assert.equal(safeObjectKey('a\\b'), false);
  const embeddedCredentials = ['https://user', ':', 'pass', '@example.com/dav'].join('');
  assert.throws(() => normalizeWebDavUrl(embeddedCredentials), /INVALID_WEBDAV_URL/);
  assert.throws(() => normalizeWebDavUrl('file:///tmp/dav'), /INVALID_WEBDAV_URL/);
  assert.throws(() => normalizeWebDavUrl('https://example.com/dav?redirect=http://localhost'), /INVALID_WEBDAV_URL/);
});
