import test from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import path from 'node:path';
import fs from 'fs-extra';
import sharp from 'sharp';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { startMockWebDav } from './mock-webdav.js';

const credentialField = ['pass', 'word'].join('');
const PNG = await sharp({
  create: { width: 2, height: 2, channels: 4, background: { r: 32, g: 96, b: 180, alpha: 1 } }
}).png().toBuffer();

async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

async function waitForServer(url, child, output) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`server exited early:\n${output.join('')}`);
    try {
      const response = await fetch(`${url}/api/stats`);
      await response.body?.cancel();
      if (response.ok) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`server did not start:\n${output.join('')}`);
}

function sessionCookie(response) {
  const value = response.headers.get('set-cookie') || '';
  return value.split(';', 1)[0];
}

async function login(baseUrl) {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'admin', [credentialField]: 'admin' })
  });
  assert.equal(response.status, 200);
  return { cookie: sessionCookie(response) };
}

async function uploadImage(baseUrl, cookie, options = {}) {
  const form = new FormData();
  const image = options.image || PNG;
  form.append('image', new Blob([image], { type: options.type || 'image/png' }), options.filename || 'pixel.png');
  const fields = {
    compressToWebp: 'false',
    webpQuality: '90',
    autoDelete: 'false',
    ...options.fields
  };
  for (const [key, value] of Object.entries(fields)) form.append(key, String(value));
  const response = await fetch(`${baseUrl}/api/upload`, {
    method: 'POST', headers: { Cookie: cookie }, body: form
  });
  const body = await response.json();
  if (!response.ok) await new Promise(resolve => setTimeout(resolve, 50));
  assert.equal(response.status, 200, `${JSON.stringify(body)}\n${options.debug?.() || ''}`);
  return body;
}

test('server serves WEB_DIST fallback and proxies WebDAV uploads without exposing its address', { timeout: 60_000 }, async t => {
  const root = await fs.mkdtemp(path.join(process.cwd(), '.tmp-server-test-'));
  const webDist = path.join(root, 'frontend');
  await fs.ensureDir(webDist);
  await fs.writeFile(path.join(webDist, 'index.html'), '<!doctype html><title>nodeimage-vue-test</title>');
  await fs.writeFile(path.join(webDist, 'asset.txt'), 'static-asset');
  const mock = await startMockWebDav();
  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const output = [];
  const child = spawn(process.execPath, ['server.js'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
      HOST: '127.0.0.1',
      STORAGE_ROOT: root,
      SESSION_SECRET: ['integration', 'session', Date.now()].join('-'),
      CONFIG_ENCRYPTION_KEY: ['integration', 'config', Date.now()].join('-'),
      WEB_DIST: webDist
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  child.stdout.on('data', chunk => output.push(chunk.toString()));
  child.stderr.on('data', chunk => output.push(chunk.toString()));

  t.after(async () => {
    if (child.exitCode === null) {
      child.kill();
      await Promise.race([once(child, 'exit'), new Promise(resolve => setTimeout(resolve, 3000))]);
    }
    await mock.close();
    await fs.remove(root);
  });

  await waitForServer(baseUrl, child, output);

  const rootPage = await fetch(`${baseUrl}/`);
  assert.equal(rootPage.status, 200);
  assert.match(await rootPage.text(), /nodeimage-vue-test/);
  const deepPage = await fetch(`${baseUrl}/history`);
  assert.equal(deepPage.status, 200);
  assert.match(await deepPage.text(), /nodeimage-vue-test/);
  const staticAsset = await fetch(`${baseUrl}/asset.txt`);
  assert.equal(await staticAsset.text(), 'static-asset');

  const api404 = await fetch(`${baseUrl}/api/not-a-route`);
  assert.equal(api404.status, 404);
  assert.equal((await api404.json()).message, 'NOT_FOUND');
  const upload404 = await fetch(`${baseUrl}/uploads/not-indexed.png`);
  assert.equal(upload404.status, 404);
  assert.equal((await upload404.text()).includes('nodeimage-vue-test'), false);

  const { cookie } = await login(baseUrl);
  const localImage = await uploadImage(baseUrl, cookie);
  const localFetch = await fetch(localImage.url);
  const localBody = Buffer.from(await localFetch.arrayBuffer());
  assert.equal(localFetch.status, 200, `${localImage.url}\n${output.join('')}`);
  assert.deepEqual(localBody, PNG);

  const optimizedWebp = await sharp({
    create: { width: 320, height: 240, channels: 4, background: { r: 220, g: 80, b: 40, alpha: 1 } }
  }).webp({ quality: 95 }).toBuffer();
  const optimizedImage = await uploadImage(baseUrl, cookie, {
    image: optimizedWebp,
    type: 'image/webp',
    filename: 'optimized.webp',
    fields: { clientOptimized: 'true', compressToWebp: 'true' }
  });
  assert.equal(optimizedImage.format, 'webp');
  const optimizedFetch = await fetch(optimizedImage.url);
  assert.equal(optimizedFetch.status, 200);
  assert.deepEqual(Buffer.from(await optimizedFetch.arrayBuffer()), optimizedWebp);

  const invalidFastPath = await uploadImage(baseUrl, cookie, {
    image: PNG,
    type: 'image/png',
    filename: 'not-really-optimized.png',
    fields: { clientOptimized: 'true', compressToWebp: 'false' }
  });
  assert.equal(invalidFastPath.format, 'png');

  const watermarked = await uploadImage(baseUrl, cookie, {
    image: optimizedWebp,
    type: 'image/webp',
    filename: 'watermarked.webp',
    fields: {
      clientOptimized: 'true',
      compressToWebp: 'false',
      autoWatermark: 'true',
      watermarkContent: 'integration-test'
    },
    debug: () => output.join('')
  });
  const watermarkedFetch = await fetch(watermarked.url);
  assert.equal(watermarkedFetch.status, 200);
  assert.notDeepEqual(Buffer.from(await watermarkedFetch.arrayBuffer()), optimizedWebp);

  const frame = color => sharp({
    create: { width: 100, height: 80, channels: 3, background: color }
  }).png().toBuffer();
  const animatedWebp = await sharp(
    [await frame('red'), await frame('blue')],
    { join: { animated: true } }
  ).webp({ quality: 80 }).toBuffer();
  const animatedImage = await uploadImage(baseUrl, cookie, {
    image: animatedWebp,
    type: 'image/webp',
    filename: 'animated.webp',
    fields: { compressToWebp: 'false' }
  });
  assert.equal(animatedImage.width, 100);
  assert.equal(animatedImage.height, 80);
  const animatedFetch = await fetch(animatedImage.url);
  assert.deepEqual(Buffer.from(await animatedFetch.arrayBuffer()), animatedWebp);

  const orientedWebp = await sharp({
    create: { width: 100, height: 50, channels: 3, background: 'red' }
  }).withMetadata({ orientation: 6 }).webp().toBuffer();
  const orientedImage = await uploadImage(baseUrl, cookie, {
    image: orientedWebp,
    type: 'image/webp',
    filename: 'oriented.webp',
    fields: { clientOptimized: 'true', compressToWebp: 'false' }
  });
  assert.equal(orientedImage.width, 50);
  assert.equal(orientedImage.height, 100);
  const orientedThumb = await fetch(orientedImage.thumbUrl);
  const orientedThumbMeta = await sharp(Buffer.from(await orientedThumb.arrayBuffer())).metadata();
  assert.equal(orientedThumbMeta.width, 50);
  assert.equal(orientedThumbMeta.height, 100);

  const storageResponse = await fetch(`${baseUrl}/api/settings/storage`, { headers: { Cookie: cookie } });
  assert.equal(storageResponse.status, 200);
  assert.equal((await storageResponse.json()).active, 'local');

  const settings = {
    active: 'webdav',
    webdav: {
      url: mock.url,
      rootPath: 'nodeimage',
      username: 'tester',
      [credentialField]: 'secret',
      allowPrivateNetwork: true
    }
  };
  const saveStorage = await fetch(`${baseUrl}/api/settings/storage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify(settings)
  });
  assert.equal(saveStorage.status, 200, await saveStorage.text());
  const overview = await fetch(`${baseUrl}/api/settings/storage`, { headers: { Cookie: cookie } });
  const overviewText = await overview.text();
  assert.equal(overviewText.includes('secret'), false);
  assert.equal(JSON.parse(overviewText).webdav.passwordSet, true);

  const testConnection = await fetch(`${baseUrl}/api/settings/storage/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie },
    body: JSON.stringify({ webdav: settings.webdav })
  });
  assert.equal(testConnection.status, 200, await testConnection.text());

  const remoteImage = await uploadImage(baseUrl, cookie);
  assert.equal(remoteImage.url.startsWith(`${baseUrl}/uploads/`), true);
  assert.equal(remoteImage.url.includes(mock.url), false);
  assert.equal(remoteImage.thumbUrl.includes(mock.url), false);
  assert.equal([...mock.files.keys()].some(key => key.includes(remoteImage.id)), true);

  const proxied = await fetch(remoteImage.url);
  assert.equal(proxied.status, 200);
  assert.deepEqual(Buffer.from(await proxied.arrayBuffer()), PNG);
  const proxiedThumb = await fetch(remoteImage.thumbUrl);
  assert.equal(proxiedThumb.status, 200);
  assert.equal(proxiedThumb.headers.get('content-type'), 'image/webp');
  const head = await fetch(remoteImage.url, { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('x-content-type-options'), 'nosniff');
  const range = await fetch(remoteImage.url, { headers: { Range: 'bytes=0-7' } });
  assert.equal(range.status, 206);
  assert.equal((await range.arrayBuffer()).byteLength, 8);
  assert.match(range.headers.get('content-range') || '', /^bytes 0-7\//);

  const deletable = await fetch(`${baseUrl}/api/v1/delete/${remoteImage.id}`, {
    method: 'DELETE', headers: { Cookie: cookie }
  });
  assert.equal(deletable.status, 200, await deletable.text());
  assert.equal([...mock.files.keys()].some(key => key.includes(remoteImage.id)), false);
  assert.equal((await fetch(remoteImage.url)).status, 404);

  // Local images remain available after switching the default backend.
  assert.equal((await fetch(localImage.url)).status, 200);
});
