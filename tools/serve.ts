// Local development server for the explorer.
//
//   /            -> web/                            (the app)
//   /data/...    -> $EVOGENOME_DATA_DIR/build/v0/   (the built genome files)
//
// It honours HTTP Range requests, which is how the app reads a few hundred letters out of a chromosome file: the
// same mechanism the hosted version uses against object storage. The browser test serves its made-up data with the
// same handler.
//
// Listens on 127.0.0.1 only, unless --lan is given; read-only, and refuses any path that resolves outside its two
// roots (.., %2e%2e, symbolic links).
// Usage: npm run serve -- [port] [--lan] [--preview] [-v]      (--preview allows a missing genome store)
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from './site.ts';

const TYPES: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.map': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/vnd.microsoft.icon',
  '.mp4': 'video/mp4', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.txt': 'text/plain', '.md': 'text/markdown',
};

/** The file a URL path names under one of the two roots, or null: missing, a folder without index.html, or outside. */
export function resolve(web: string, data: string, url: string): string | null {
  let p: string;
  try {
    p = decodeURIComponent((url.split(/[?#]/)[0]) ?? '/');
  } catch {
    return null;   // a malformed %-escape
  }
  const [base, rel] = p.startsWith('/data/') ? [data, p.slice('/data/'.length)] : [web, p.replace(/^\/+/, '')];
  try {
    const root = fs.realpathSync(base);
    let full = fs.realpathSync(path.join(root, rel === '' ? 'index.html' : rel));
    if (fs.statSync(full).isDirectory()) full = fs.realpathSync(path.join(full, 'index.html'));
    const inside = full.startsWith(root + path.sep);
    return inside && fs.statSync(full).isFile() ? full : null;
  } catch {
    return null;   // does not exist
  }
}

/** A request handler serving `web` at / and `data` at /data/, with Range support. */
export function handler(web: string, data: string, log = false): http.RequestListener {
  return (req, res) => {
    const method = req.method ?? 'GET', url = req.url ?? '/';
    const done = (status: number): void => { if (log) console.error(`"${method} ${url} HTTP/${req.httpVersion}" ${String(status)}`); };
    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD', 'Content-Length': '0' }).end();
      done(405);
      return;
    }
    const full = resolve(web, data, url);
    if (full === null) {
      const body = 'Not found';
      res.writeHead(404, { 'Content-Type': 'text/plain', 'Content-Length': String(body.length) });
      res.end(method === 'HEAD' ? undefined : body);
      done(404);
      return;
    }
    const size = fs.statSync(full).size;
    let start = 0, end = size - 1, status = 200;
    const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
    if (m) {
      start = Number(m[1]);
      end = Math.min(m[2] ? Number(m[2]) : size - 1, size - 1);
      if (start > end) {
        res.writeHead(416, { 'Content-Range': `bytes */${String(size)}`, 'Content-Length': '0' }).end();
        done(416);
        return;
      }
      status = 206;
    }
    const headers: Record<string, string> = {
      'Content-Type': TYPES[path.extname(full).toLowerCase()] ?? 'application/octet-stream',
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-cache',
    };
    if (status === 206) headers['Content-Range'] = `bytes ${String(start)}-${String(end)}/${String(size)}`;
    res.writeHead(status, headers);
    done(status);
    if (method === 'HEAD' || end < start) res.end();
    else fs.createReadStream(full, { start, end }).on('error', () => res.destroy()).pipe(res);
  };
}

/** The command line: port (the first number), --lan to answer other devices too, -v to log requests. */
export function options(argv: readonly string[]): { port: number; host: string; log: boolean } {
  const port = argv.find((a) => /^\d+$/.test(a));
  return { port: port === undefined ? 8737 : Number(port), host: argv.includes('--lan') ? '0.0.0.0' : '127.0.0.1', log: argv.includes('-v') };
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  let web = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web');
  let data = path.join(process.env['EVOGENOME_DATA_DIR'] ?? '/Volumes/home/evogenome-data', 'build', 'v0');
  if (process.argv.includes('--preview')) {
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'evogenome-preview-'));
    process.on('exit', () => { fs.rmSync(temp, { recursive: true, force: true }); });
    const out = path.join(temp, 'web');
    build(web, out, '000000000000');
    web = out;
    data = path.join(temp, 'no-data');
  } else if (!fs.existsSync(data)) {
    console.error(`Data folder ${data} not found. Mount the genome store or use npm run serve -- --preview for the local stories.`);
    process.exit(1);
  }
  const o = options(process.argv.slice(2));
  // --lan: also answer other devices on the local network (a phone, say). Read-only, no login: only use it on a
  // network you trust.
  http.createServer(handler(web, data, o.log)).listen(o.port, o.host, () => {
    process.stdout.write(`Explorer at http://${o.host}:${String(o.port)}/   (data from ${data})\n`);
  });
}
