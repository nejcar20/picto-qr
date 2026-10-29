// Serves the web UI. Everything runs in the browser; this only hands out static files.

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import path from 'node:path';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
};

function jsQRPath() {
  const require = createRequire(import.meta.url);
  return require.resolve('jsqr/dist/jsQR.js');
}

export function startServer({ port = 5173, host = '127.0.0.1' } = {}) {
  const vendor = { '/vendor/jsQR.js': jsQRPath() };
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      let file;
      if (url.pathname === '/' || url.pathname === '/index.html') file = path.join(ROOT, 'web', 'index.html');
      else if (vendor[url.pathname]) file = vendor[url.pathname];
      else {
        file = path.resolve(ROOT, '.' + decodeURIComponent(url.pathname));
        const top = path.relative(ROOT, file).split(path.sep)[0];
        if (!['web', 'src'].includes(top) || file.endsWith(path.join('src', 'node.js')) || file.endsWith(path.join('src', 'server.js'))) {
          res.writeHead(404).end('Not found');
          return;
        }
      }
      const body = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
      res.end(body);
    } catch {
      res.writeHead(404).end('Not found');
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve({ server, url: `http://${host === '0.0.0.0' ? 'localhost' : host}:${server.address().port}/` }));
  });
}
