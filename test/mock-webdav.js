import http from 'node:http';

function decodePath(pathname) {
  return pathname.split('/').filter(Boolean).map(part => decodeURIComponent(part));
}

function normalized(pathname) {
  return `/${decodePath(pathname).join('/')}`;
}

export async function startMockWebDav({ username = 'tester', credential = 'secret' } = {}) {
  const files = new Map();
  // The configured DAV collection itself is assumed to already exist, just
  // like Nextcloud's /remote.php/dav/files/<user> collection.
  const directories = new Set(['/', '/dav']);
  const requests = [];
  const expectedAuth = `Basic ${Buffer.from(`${username}:${credential}`).toString('base64')}`;

  const server = http.createServer(async (req, res) => {
    requests.push({ method: req.method, url: req.url, headers: req.headers });
    if (req.headers.authorization !== expectedAuth) {
      res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="test"' });
      return res.end();
    }
    const path = normalized(req.url);
    if (req.method === 'MKCOL') {
      const parent = path.slice(0, path.lastIndexOf('/')) || '/';
      if (!directories.has(parent)) return res.writeHead(409).end();
      if (directories.has(path)) return res.writeHead(405).end();
      directories.add(path);
      return res.writeHead(201).end();
    }
    if (req.method === 'PUT') {
      const chunks = [];
      for await (const chunk of req) chunks.push(Buffer.from(chunk));
      if (req.headers['if-none-match'] === '*' && files.has(path)) return res.writeHead(412).end();
      files.set(path, Buffer.concat(chunks));
      return res.writeHead(201).end();
    }
    if (req.method === 'DELETE') {
      if (!files.delete(path)) return res.writeHead(404).end();
      return res.writeHead(204).end();
    }
    if (req.method === 'GET' || req.method === 'HEAD') {
      const value = files.get(path);
      if (!value) return res.writeHead(404).end();
      let status = 200;
      let body = value;
      const headers = {
        'Content-Type': 'application/octet-stream',
        'Accept-Ranges': 'bytes',
        'Content-Length': String(value.length)
      };
      if (req.headers.range) {
        const match = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range);
        if (!match) {
          res.writeHead(416, { 'Content-Range': `bytes */${value.length}` });
          return res.end();
        }
        const start = Number(match[1]);
        const end = match[2] ? Math.min(Number(match[2]), value.length - 1) : value.length - 1;
        if (start >= value.length || start > end) {
          res.writeHead(416, { 'Content-Range': `bytes */${value.length}` });
          return res.end();
        }
        body = value.subarray(start, end + 1);
        status = 206;
        headers['Content-Range'] = `bytes ${start}-${end}/${value.length}`;
        headers['Content-Length'] = String(body.length);
      }
      res.writeHead(status, headers);
      if (req.method === 'HEAD') return res.end();
      return res.end(body);
    }
    res.writeHead(405).end();
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  return {
    url: `http://127.0.0.1:${address.port}/dav`,
    files,
    directories,
    requests,
    close: () => new Promise(resolve => server.close(resolve))
  };
}
