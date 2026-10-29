// Editable links with scan counts, the other half of a "dynamic QR" service.
//
// Print a code that points at  http://your-host/r/<key>  and change where <key> leads
// at any time. No dependencies; links are kept in links.json next to this file.
// This is a sketch: add authentication before exposing the /api routes.
//
//   node examples/short-links.js
//   curl -X POST localhost:8080/api/links -d '{"url":"https://example.com/menu"}'
//   curl -X PUT  localhost:8080/api/links/<key> -d '{"url":"https://example.com/autumn"}'
//   curl localhost:8080/api/links/<key>

import http from 'node:http';
import { readFileSync, writeFileSync } from 'node:fs';
import { randomBytes, createHash } from 'node:crypto';

const FILE = new URL('./links.json', import.meta.url);
const PORT = Number(process.env.PORT || 8080);
const BASE = process.env.BASE_URL || `http://localhost:${PORT}`;

let links = {};
try { links = JSON.parse(readFileSync(FILE, 'utf8')); } catch { /* first run */ }
const save = () => writeFileSync(FILE, JSON.stringify(links, null, 2));

const body = (req) => new Promise((resolve) => {
  let s = '';
  req.on('data', (c) => { s += c; });
  req.on('end', () => { try { resolve(JSON.parse(s || '{}')); } catch { resolve({}); } });
});
const json = (res, code, data) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(data));
const validUrl = (u) => typeof u === 'string' && /^https?:\/\//.test(u);

http.createServer(async (req, res) => {
  const { pathname } = new URL(req.url, BASE);
  const [, a, key] = pathname.split('/');

  if (a === 'r' && links[key]) {
    const link = links[key];
    // A visitor = one phone (address + user agent) per code per day, stored only as a hash.
    const day = new Date().toISOString().slice(0, 10);
    const who = createHash('sha256').update(`${req.socket.remoteAddress}|${req.headers['user-agent']}|${key}|${day}`).digest('hex').slice(0, 16);
    link.scans++;
    link.lastScan = new Date().toISOString();
    if (link.seen?.day !== day) link.seen = { day, ids: [] };
    if (!link.seen.ids.includes(who)) { link.seen.ids.push(who); link.visitors++; }
    save();
    res.writeHead(302, { location: link.url, 'cache-control': 'no-store' }).end();
    return;
  }

  if (a === 'api' && key === 'links') {
    const id = pathname.split('/')[3];
    if (req.method === 'POST' && !id) {
      const { url } = await body(req);
      if (!validUrl(url)) return json(res, 400, { error: 'url must start with http:// or https://' });
      const k = randomBytes(6).toString('base64url');
      links[k] = { url, scans: 0, visitors: 0, created: new Date().toISOString() };
      save();
      return json(res, 201, { key: k, short: `${BASE}/r/${k}`, ...links[k] });
    }
    if (id && links[id]) {
      if (req.method === 'PUT') {
        const { url } = await body(req);
        if (!validUrl(url)) return json(res, 400, { error: 'url must start with http:// or https://' });
        links[id].url = url;
        save();
      }
      const { seen, ...stats } = links[id];
      return json(res, 200, { key: id, short: `${BASE}/r/${id}`, ...stats });
    }
  }
  res.writeHead(404).end('Not found');
}).listen(PORT, () => console.log(`short links on ${BASE}`));
