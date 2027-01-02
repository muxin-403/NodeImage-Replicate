import fs from 'fs-extra';
import path from 'node:path';
import dns from 'node:dns/promises';
import net from 'node:net';
import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { httpError } from './safety.js';

const DAV_TIMEOUT = 120_000;
const MAX_PROXY_HEADER = 8192;

export const storageDefaults = () => ({
  active: 'local',
  webdav: {
    url: '',
    rootPath: '',
    username: '',
    passwordCiphertext: '',
    allowPrivateNetwork: false,
    updatedAt: 0
  }
});

export function safeObjectKey(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 1024 &&
    !value.includes('\\') && !value.includes(':') && !value.includes('\0') &&
    !path.posix.isAbsolute(value) &&
    value.split('/').every(part => part && part !== '.' && part !== '..' && !part.startsWith('.'));
}

export function normalizeWebDavUrl(value) {
  if (typeof value !== 'string' || !value || value.length > 4096 ||
      /[\s\u0000-\u001f\u007f-\u009f\\]/.test(value)) {
    throw httpError(400, 'INVALID_WEBDAV_URL');
  }
  let url;
  try { url = new URL(value); } catch { throw httpError(400, 'INVALID_WEBDAV_URL'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password ||
      url.search || url.hash || !url.hostname) {
    throw httpError(400, 'INVALID_WEBDAV_URL');
  }
  // Encoded separators can bypass WebDAV path validation on some servers.
  if (/%2f|%5c/i.test(url.pathname) || url.pathname.split('/').some(part => part === '.' || part === '..')) {
    throw httpError(400, 'INVALID_WEBDAV_URL');
  }
  const pathname = url.pathname.replace(/\/+$/, '');
  return `${url.origin}${pathname}`;
}

export function normalizeWebDavRoot(value) {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string' || value.length > 1024 || /[\u0000-\u001f\u007f\\:]/.test(value)) {
    throw httpError(400, 'INVALID_WEBDAV_ROOT');
  }
  const root = value.trim().replace(/^\/+|\/+$/g, '');
  if (!root) return '';
  if (!safeObjectKey(root)) throw httpError(400, 'INVALID_WEBDAV_ROOT');
  return root;
}

function privateIpv4(ip) {
  const octets = ip.split('.').map(Number);
  if (octets.length !== 4 || octets.some(part => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const [a, b] = octets;
  return a === 0 || a === 10 || a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224;
}

export function isPrivateAddress(address) {
  const ip = String(address || '').replace(/^\[|\]$/g, '').toLowerCase();
  const family = net.isIP(ip);
  if (family === 4) return privateIpv4(ip);
  if (family !== 6) return true;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
  if (mapped) return privateIpv4(mapped[1]);
  return ip === '::' || ip === '::1' || ip.startsWith('fc') || ip.startsWith('fd') ||
    /^fe[89ab]/.test(ip) || ip.startsWith('ff');
}

async function assertHostAllowed(url, allowPrivate) {
  if (allowPrivate) return;
  const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (hostname === 'localhost' || hostname.endsWith('.localhost') || hostname.endsWith('.local')) {
    throw httpError(400, 'WEBDAV_PRIVATE_HOST_BLOCKED');
  }
  if (net.isIP(hostname)) {
    if (isPrivateAddress(hostname)) throw httpError(400, 'WEBDAV_PRIVATE_HOST_BLOCKED');
    return;
  }
  let addresses;
  try { addresses = await dns.lookup(hostname, { all: true, verbatim: true }); }
  catch { throw httpError(502, 'WEBDAV_HOST_UNRESOLVABLE'); }
  if (!addresses.length || addresses.some(item => isPrivateAddress(item.address))) {
    throw httpError(400, 'WEBDAV_PRIVATE_HOST_BLOCKED');
  }
}

export async function assertSafeWebDavHost(urlValue, { allowPrivate = false } = {}) {
  const url = new URL(normalizeWebDavUrl(urlValue));
  await assertHostAllowed(url, allowPrivate);
}

export async function assertSafeRedirectUrl(urlValue, { allowPrivate = false } = {}) {
  if (typeof urlValue !== 'string' || !urlValue || urlValue.length > 8192 ||
      /[\u0000-\u001f\u007f-\u009f\\]/.test(urlValue)) {
    throw httpError(502, 'WEBDAV_INVALID_REDIRECT');
  }
  let url;
  try { url = new URL(urlValue); }
  catch { throw httpError(502, 'WEBDAV_INVALID_REDIRECT'); }
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) {
    throw httpError(502, 'WEBDAV_INVALID_REDIRECT');
  }
  url.hash = '';
  await assertHostAllowed(url, allowPrivate);
  return url;
}

function allowPrivateWebDav() {
  return process.env.WEBDAV_ALLOW_PRIVATE_NETWORK === 'true';
}

function configEncryptionKey(required = false) {
  const raw = process.env.CONFIG_ENCRYPTION_KEY;
  if (!raw) {
    if (required) throw httpError(400, 'CONFIG_ENCRYPTION_KEY_REQUIRED');
    return null;
  }
  // Hashing lets operators supply a strong passphrase without imposing a
  // particular base64/hex representation. The derived key remains stable.
  return createHash('sha256').update(raw, 'utf8').digest();
}

export function encryptStorageSecret(secret) {
  if (typeof secret !== 'string' || !secret || Buffer.byteLength(secret, 'utf8') > 4096) {
    throw httpError(400, 'INVALID_WEBDAV_PASSWORD');
  }
  const key = configEncryptionKey(true);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptStorageSecret(value) {
  if (!value) return '';
  const parts = String(value).split('.');
  if (parts.length !== 4 || parts[0] !== 'v1') throw httpError(500, 'WEBDAV_SECRET_INVALID');
  const key = configEncryptionKey(true);
  try {
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const encrypted = Buffer.from(parts[3], 'base64url');
    if (iv.length !== 12 || tag.length !== 16 || !encrypted.length) throw new Error('invalid payload');
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
  } catch {
    throw httpError(500, 'WEBDAV_SECRET_INVALID');
  }
}

export function normalizeStorageSettings(saved = {}) {
  const defaults = storageDefaults();
  const source = saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {};
  const webdav = source.webdav && typeof source.webdav === 'object' && !Array.isArray(source.webdav) ? source.webdav : {};
  return {
    active: source.active === 'webdav' ? 'webdav' : 'local',
    webdav: {
      url: typeof webdav.url === 'string' ? webdav.url : defaults.webdav.url,
      rootPath: typeof webdav.rootPath === 'string' ? webdav.rootPath : defaults.webdav.rootPath,
      username: typeof webdav.username === 'string' ? webdav.username : defaults.webdav.username,
      passwordCiphertext: typeof webdav.passwordCiphertext === 'string' ? webdav.passwordCiphertext : '',
      allowPrivateNetwork: webdav.allowPrivateNetwork === true,
      updatedAt: Number.isFinite(webdav.updatedAt) ? webdav.updatedAt : 0
    }
  };
}

export function resolveStorageSettings(saved = {}) {
  const normalized = normalizeStorageSettings(saved);
  const envUrl = process.env.WEBDAV_URL || '';
  const envRoot = process.env.WEBDAV_ROOT;
  const envUsername = process.env.WEBDAV_USERNAME;
  const envPassword = process.env.WEBDAV_PASSWORD;
  const target = {
    url: envUrl ? normalizeWebDavUrl(envUrl) : (normalized.webdav.url ? normalizeWebDavUrl(normalized.webdav.url) : ''),
    rootPath: envRoot !== undefined ? normalizeWebDavRoot(envRoot) : normalizeWebDavRoot(normalized.webdav.rootPath),
    username: envUsername !== undefined ? String(envUsername) : normalized.webdav.username,
    password: '',
    passwordSource: 'none',
    allowPrivate: allowPrivateWebDav() || normalized.webdav.allowPrivateNetwork
  };
  if (envPassword) {
    target.password = envPassword;
    target.passwordSource = 'environment';
  } else if (normalized.webdav.passwordCiphertext) {
    try {
      target.password = decryptStorageSecret(normalized.webdav.passwordCiphertext);
      target.passwordSource = 'encrypted';
    } catch (err) {
      if (normalized.active === 'webdav') throw err;
      target.passwordSource = 'unavailable';
    }
  }
  const active = process.env.STORAGE_DRIVER === 'webdav' ? 'webdav' :
    process.env.STORAGE_DRIVER === 'local' ? 'local' : normalized.active;
  return {
    raw: normalized,
    active,
    webdav: target,
    configured: !!(target.url && target.username && target.password)
  };
}

export function publicStorageSettings(saved, { remoteImages = 0 } = {}) {
  const runtime = resolveStorageSettings(saved);
  return {
    active: runtime.active,
    webdav: {
      url: runtime.webdav.url,
      rootPath: runtime.webdav.rootPath,
      username: runtime.webdav.username,
      passwordSet: !!runtime.webdav.password,
      passwordSource: runtime.webdav.passwordSource,
      allowPrivateNetwork: runtime.webdav.allowPrivate,
      configured: runtime.configured
    },
    remoteImages,
    environmentLocked: !!(process.env.STORAGE_DRIVER || process.env.WEBDAV_URL)
  };
}

function encodePathSegments(value) {
  return value.split('/').map(segment => encodeURIComponent(segment)).join('/');
}

function storageFailure(status, operation) {
  if (status === 401 || status === 403) return httpError(502, 'WEBDAV_AUTH_FAILED');
  if (status === 507) return httpError(502, 'WEBDAV_INSUFFICIENT_STORAGE');
  return httpError(502, `WEBDAV_${operation}_FAILED`);
}

function combineSignals(external, timeoutMs) {
  const timeout = AbortSignal.timeout(timeoutMs);
  return external ? AbortSignal.any([external, timeout]) : timeout;
}

function safeHeader(value) {
  if (typeof value !== 'string' || value.length > MAX_PROXY_HEADER || /[\r\n\0]/.test(value)) return '';
  return value;
}

export class LocalBlobStorage {
  constructor(root) {
    this.id = 'local';
    this.root = root;
  }

  absolute(key) {
    if (!safeObjectKey(key)) throw httpError(400, 'INVALID_STORAGE_KEY');
    return path.join(this.root, key);
  }

  async put(key, buffer, { contentType = 'application/octet-stream' } = {}) {
    const destination = this.absolute(key);
    await fs.ensureDir(path.dirname(destination));
    await fs.writeFile(destination, buffer, { flag: 'wx' });
    return { key, size: buffer.length, contentType };
  }

  async head(key) {
    try {
      const stat = await fs.stat(this.absolute(key));
      if (!stat.isFile()) return { status: 404, headers: {} };
      return { status: 200, headers: { 'content-length': String(stat.size), 'last-modified': stat.mtime.toUTCString() } };
    } catch (err) {
      if (err.code === 'ENOENT') return { status: 404, headers: {} };
      throw err;
    }
  }

  async get(key, { range = '', signal } = {}) {
    const filename = this.absolute(key);
    let stat;
    try { stat = await fs.stat(filename); }
    catch (err) {
      if (err.code === 'ENOENT') return { status: 404, headers: {}, body: null };
      throw err;
    }
    if (!stat.isFile()) return { status: 404, headers: {}, body: null };
    let start = 0;
    let end = stat.size - 1;
    let status = 200;
    const headers = {
      'content-length': String(stat.size),
      'last-modified': stat.mtime.toUTCString(),
      'accept-ranges': 'bytes'
    };
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match || (!match[1] && !match[2])) {
        return { status: 416, headers: { 'content-range': `bytes */${stat.size}` }, body: null };
      }
      if (match[1]) {
        start = Number(match[1]);
        end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
      } else {
        const suffix = Number(match[2]);
        start = Math.max(0, stat.size - suffix);
      }
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= stat.size) {
        return { status: 416, headers: { 'content-range': `bytes */${stat.size}` }, body: null };
      }
      status = 206;
      headers['content-length'] = String(end - start + 1);
      headers['content-range'] = `bytes ${start}-${end}/${stat.size}`;
    }
    const body = fs.createReadStream(filename, { start, end, signal });
    return { status, headers, body };
  }

  async readAll(key, { maxBytes = 100 * 1024 * 1024, signal } = {}) {
    const result = await this.get(key, { signal });
    if (result.status !== 200 || !result.body) return null;
    const chunks = [];
    let bytes = 0;
    try {
      for await (const chunk of result.body) {
        bytes += chunk.length;
        if (bytes > maxBytes) throw httpError(413, 'STORAGE_OBJECT_TOO_LARGE');
        chunks.push(Buffer.from(chunk));
      }
    } finally { result.body.destroy(); }
    return Buffer.concat(chunks);
  }

  async delete(key) {
    try { await fs.remove(this.absolute(key)); }
    catch (err) { throw err; }
    return { deleted: true };
  }

  async probe() {
    const key = `storage-test/${randomUUID()}.txt`;
    await this.put(key, Buffer.from('nodeimage'), { contentType: 'text/plain' });
    try {
      const value = await this.readAll(key, { maxBytes: 64 });
      if (value?.toString() !== 'nodeimage') throw httpError(502, 'STORAGE_PROBE_FAILED');
    } finally { await this.delete(key).catch(() => {}); }
    return { ok: true, driver: 'local' };
  }
}

export class WebDavBlobStorage {
  constructor({ url, rootPath = '', username = '', password = '', allowPrivate = false, timeoutMs = DAV_TIMEOUT }) {
    this.id = 'webdav';
    this.url = normalizeWebDavUrl(url);
    this.rootPath = normalizeWebDavRoot(rootPath);
    this.username = String(username || '');
    this.password = String(password || '');
    this.allowPrivate = !!allowPrivate;
    this.timeoutMs = timeoutMs;
  }

  authorization() {
    if (!this.username) return null;
    return `Basic ${Buffer.from(`${this.username}:${this.password}`, 'utf8').toString('base64')}`;
  }

  requestUrl(key = '', includeRoot = true) {
    if (key && !safeObjectKey(key)) throw httpError(400, 'INVALID_STORAGE_KEY');
    const url = new URL(this.url);
    const pathParts = [includeRoot ? this.rootPath : '', key].filter(Boolean);
    const prefix = url.pathname.replace(/\/+$/, '');
    url.pathname = `${prefix}${pathParts.length ? `/${pathParts.map(encodePathSegments).join('/')}` : ''}` || '/';
    return url;
  }

  async fetchWithTimeout(url, { method, headers, body, signal }) {
    try {
      return await fetch(url, {
        method,
        headers,
        body,
        redirect: 'manual',
        signal: combineSignals(signal, this.timeoutMs)
      });
    } catch (err) {
      if (err?.name === 'TimeoutError') throw httpError(504, 'WEBDAV_TIMEOUT');
      if (signal?.aborted) throw httpError(499, 'REQUEST_ABORTED');
      throw httpError(502, 'WEBDAV_UNREACHABLE');
    }
  }

  async followReadRedirects(response, { method, headers, signal, initialUrl }) {
    for (let hops = 0; response.status >= 300 && response.status < 400; hops++) {
      if (hops >= 3 || !['GET', 'HEAD'].includes(method)) {
        await response.body?.cancel().catch(() => {});
        throw httpError(502, 'WEBDAV_REDIRECT_BLOCKED');
      }
      const location = response.headers.get('location');
      await response.body?.cancel().catch(() => {});
      if (!location) throw httpError(502, 'WEBDAV_INVALID_REDIRECT');
      let target;
      try { target = await assertSafeRedirectUrl(new URL(location, response.url).href, { allowPrivate: this.allowPrivate }); }
      catch (err) {
        if (err.status) throw err;
        throw httpError(502, 'WEBDAV_INVALID_REDIRECT');
      }
      if (initialUrl.protocol === 'https:' && target.protocol !== 'https:') {
        throw httpError(502, 'WEBDAV_REDIRECT_BLOCKED');
      }
      const redirectHeaders = { ...headers };
      if (target.origin !== initialUrl.origin) {
        for (const name of Object.keys(redirectHeaders)) {
          if (name.toLowerCase() === 'authorization') delete redirectHeaders[name];
        }
      }
      response = await this.fetchWithTimeout(target, {
        method,
        headers: redirectHeaders,
        body: undefined,
        signal
      });
    }
    return response;
  }

  async request(method, key, { headers = {}, body, signal, includeRoot = true, followReadRedirects = false } = {}) {
    await assertSafeWebDavHost(this.url, { allowPrivate: this.allowPrivate });
    const auth = this.authorization();
    const requestHeaders = { ...headers };
    if (auth) requestHeaders.Authorization = auth;
    const initialUrl = this.requestUrl(key, includeRoot);
    let response = await this.fetchWithTimeout(initialUrl, { method, headers: requestHeaders, body, signal });
    if (response.status >= 300 && response.status < 400) {
      if (!followReadRedirects) {
        await response.body?.cancel().catch(() => {});
        throw httpError(502, 'WEBDAV_REDIRECT_BLOCKED');
      }
      response = await this.followReadRedirects(response, {
        method, headers: requestHeaders, signal, initialUrl
      });
      if (response.status >= 300 && response.status < 400) {
        await response.body?.cancel().catch(() => {});
        throw httpError(502, 'WEBDAV_REDIRECT_BLOCKED');
      }
    }
    return response;
  }

  async ensureParents(key) {
    const current = [];
    for (const part of this.rootPath ? this.rootPath.split('/') : []) {
      current.push(part);
      const response = await this.request('MKCOL', current.join('/'), { includeRoot: false });
      await response.body?.cancel().catch(() => {});
      if (![201, 204, 405].includes(response.status)) throw storageFailure(response.status, 'MKCOL');
    }
    for (const part of key.split('/').slice(0, -1)) {
      current.push(part);
      const response = await this.request('MKCOL', current.join('/'), { includeRoot: false });
      await response.body?.cancel().catch(() => {});
      if (![201, 204, 405].includes(response.status)) throw storageFailure(response.status, 'MKCOL');
    }
  }

  async put(key, buffer, { contentType = 'application/octet-stream', signal } = {}) {
    if (!safeObjectKey(key)) throw httpError(400, 'INVALID_STORAGE_KEY');
    await this.ensureParents(key);
    const response = await this.request('PUT', key, {
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(buffer.length),
        'If-None-Match': '*'
      },
      body: buffer,
      signal
    });
    await response.body?.cancel().catch(() => {});
    if (response.status === 412 || response.status === 409) throw httpError(409, 'STORAGE_OBJECT_CONFLICT');
    if (![200, 201, 204].includes(response.status)) throw storageFailure(response.status, 'PUT');
    return { key, size: buffer.length, contentType };
  }

  async get(key, { range = '', signal } = {}) {
    const headers = {};
    if (range) headers.Range = range;
    const response = await this.request('GET', key, { headers, signal, followReadRedirects: true });
    if (response.status === 404) {
      await response.body?.cancel().catch(() => {});
      return { status: 404, headers: {}, body: null };
    }
    if (![200, 206, 416].includes(response.status)) {
      await response.body?.cancel().catch(() => {});
      throw storageFailure(response.status, 'GET');
    }
    return {
      status: response.status,
      headers: {
        'content-type': safeHeader(response.headers.get('content-type') || ''),
        'content-length': safeHeader(response.headers.get('content-length') || ''),
        'content-range': safeHeader(response.headers.get('content-range') || ''),
        'accept-ranges': safeHeader(response.headers.get('accept-ranges') || ''),
        'last-modified': safeHeader(response.headers.get('last-modified') || ''),
        etag: safeHeader(response.headers.get('etag') || '')
      },
      body: response.body ? Readable.fromWeb(response.body) : null
    };
  }

  async head(key, { signal } = {}) {
    const response = await this.request('HEAD', key, { signal, followReadRedirects: true });
    await response.body?.cancel().catch(() => {});
    if (response.status === 404) return { status: 404, headers: {} };
    if (response.status !== 200) throw storageFailure(response.status, 'HEAD');
    return {
      status: 200,
      headers: {
        'content-length': safeHeader(response.headers.get('content-length') || ''),
        'last-modified': safeHeader(response.headers.get('last-modified') || ''),
        etag: safeHeader(response.headers.get('etag') || '')
      }
    };
  }

  async readAll(key, { maxBytes = 100 * 1024 * 1024, signal } = {}) {
    const result = await this.get(key, { signal });
    if (result.status !== 200 || !result.body) return null;
    const chunks = [];
    let bytes = 0;
    const limiter = new Transform({
      transform(chunk, encoding, callback) {
        bytes += chunk.length;
        callback(bytes > maxBytes ? httpError(413, 'STORAGE_OBJECT_TOO_LARGE') : null, chunk);
      }
    });
    const output = [];
    limiter.on('data', chunk => output.push(Buffer.from(chunk)));
    try { await pipeline(result.body, limiter); }
    finally { result.body.destroy(); }
    chunks.push(...output);
    return Buffer.concat(chunks);
  }

  async delete(key, { signal } = {}) {
    const response = await this.request('DELETE', key, { signal });
    await response.body?.cancel().catch(() => {});
    if (response.status === 404) return { deleted: true, missing: true };
    if (![200, 202, 204].includes(response.status)) throw storageFailure(response.status, 'DELETE');
    return { deleted: true };
  }

  async probe() {
    if (!this.username || !this.password) throw httpError(400, 'WEBDAV_CREDENTIALS_REQUIRED');
    const key = `storage-test/${randomUUID()}.txt`;
    await this.put(key, Buffer.from('nodeimage'), { contentType: 'text/plain' });
    try {
      const value = await this.readAll(key, { maxBytes: 64 });
      if (value?.toString() !== 'nodeimage') throw httpError(502, 'STORAGE_PROBE_FAILED');
    } finally { await this.delete(key).catch(() => {}); }
    return { ok: true, driver: 'webdav' };
  }
}

export function createBlobStorage(provider, { uploadDir, webdav }) {
  if (provider === 'local') return new LocalBlobStorage(uploadDir);
  if (provider === 'webdav') {
    if (!webdav?.url) throw httpError(503, 'WEBDAV_NOT_CONFIGURED');
    return new WebDavBlobStorage(webdav);
  }
  throw httpError(500, 'UNKNOWN_STORAGE_DRIVER');
}
