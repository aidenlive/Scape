#!/usr/bin/env node
// `make site-serve`: serves the repository root read-only so index.html and
// public/ open exactly as they do from disk. Development use only.
import { createServer } from 'node:http';
import { createReadStream, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { ROOT } from '../lib/gen.mjs';

const port = Number(process.argv[2] ?? 4173);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.yaml': 'text/yaml; charset=utf-8',
};
const ALLOWED = /^(index\.html|README\.md|CHANGELOG\.md|AGENTS\.md|public\/.*)$/;

createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/+/, '');
  let path = normalize(url || 'index.html');
  if (path.endsWith('/')) path += 'index.html';
  const abs = resolve(ROOT, path);
  let st;
  try { st = statSync(abs); } catch { st = null; }
  if (st?.isDirectory()) { res.writeHead(302, { location: `/${path}/` }); return res.end(); }
  if (!abs.startsWith(ROOT) || !ALLOWED.test(path) || !st) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'content-type': TYPES[extname(abs)] ?? 'application/octet-stream' });
  createReadStream(join(abs)).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`Serving http://localhost:${port}/ (Ctrl-C to stop)`));
