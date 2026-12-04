// tools/serve.ts, the local server: it must serve both roots, honour Range, and never leave its roots.
// Runs the real handler on a free localhost port; requests go out byte for byte as written (no client clean-up).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { handler, options } from '../../tools/serve.ts';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const SEQ = Buffer.from('ACGT'.repeat(2500));   // 10,000 letters
let tmp = '', port = 0, server: http.Server | null = null, logged = '';

before(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'evo-serve-'));
  const web = path.join(tmp, 'web'), data = path.join(tmp, 'data', 'build', 'v0');
  for (const d of [path.join(web, 'js'), path.join(web, 'empty'), path.join(data, 'human', 'seq')]) fs.mkdirSync(d, { recursive: true });
  const files: Record<string, string | Buffer> = {
    [path.join(web, 'index.html')]: '<!doctype html><title>home</title>',
    [path.join(web, 'js', 'app.js')]: 'export {};',
    [path.join(web, 'js', 'index.html')]: 'js index',
    [path.join(web, 'style.css')]: 'body{}',
    [path.join(web, 'blob.zzqq')]: '?',
    [path.join(web, 'nothing.txt')]: '',
    [path.join(data, 'catalog.json')]: '[]',
    [path.join(data, 'human', 'seq', '1.seq2')]: SEQ,
    [path.join(tmp, 'secret.txt')]: 'outside both roots',
  };
  for (const [p, body] of Object.entries(files)) fs.writeFileSync(p, body);
  fs.symlinkSync(path.join(tmp, 'secret.txt'), path.join(web, 'leak.txt'));   // points outside the root
  fs.symlinkSync(path.join(web, 'style.css'), path.join(web, 'alias.css'));   // stays inside: fine
  fs.mkdirSync(path.join(web, 'sneaky'));
  fs.symlinkSync(path.join(tmp, 'secret.txt'), path.join(web, 'sneaky', 'index.html'));   // a folder's index that leaves
  const serve = handler(web, data, true);
  server = http.createServer((req, res) => {
    const real = console.error;
    console.error = (...a: unknown[]): void => { logged += `${a.join(' ')}\n`; };
    try { serve(req, res); } finally { console.error = real; }
  });
  await new Promise<void>((ok) => server?.listen(0, '127.0.0.1', ok));
  port = (server.address() as net.AddressInfo).port;   // listening on TCP, so an address object
});

after(() => {
  server?.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

interface Reply { status: number; headers: http.IncomingHttpHeaders; body: Buffer }

/** Sends the request line exactly as given. */
function get(target: string, method = 'GET', headers: Record<string, string> = {}): Promise<Reply> {
  return new Promise((ok, fail) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: target, headers, agent: false }, (res) => {
      const parts: Buffer[] = [];
      res.on('data', (b: Buffer) => parts.push(b));
      res.on('end', () => { ok({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(parts) }); });
    });
    req.on('error', fail);
    req.end();
  });
}

test('app and data files, with their types', async () => {
  const cases: [string, string | Buffer, string][] = [
    ['/', '<!doctype html><title>home</title>', 'text/html'],
    ['/js/app.js', 'export {};', 'text/javascript'],
    ['/style.css', 'body{}', 'text/css'],
    ['/data/catalog.json', '[]', 'application/json'],
    ['/data/human/seq/1.seq2', SEQ, 'application/octet-stream'],
    ['/blob.zzqq', '?', 'application/octet-stream'],
    ['/js/app.js?v=3#top', 'export {};', 'text/javascript'],
    ['/alias.css', 'body{}', 'text/css'],
  ];
  for (const [target, body, kind] of cases) {
    const r = await get(target);
    assert.equal(r.status, 200, target);
    assert.deepEqual(r.body, Buffer.from(body), target);
    assert.equal(r.headers['content-type'], kind, target);
    assert.equal(r.headers['content-length'], String(Buffer.from(body).length), target);
    assert.equal(r.headers['accept-ranges'], 'bytes');
    assert.equal(r.headers['cache-control'], 'no-cache');
  }
});

test('a folder serves its index', async () => {
  assert.equal((await get('/js/')).body.toString(), 'js index');
  assert.equal((await get('/js')).body.toString(), 'js index');
  assert.equal((await get('/empty/')).status, 404, 'a folder without index.html');
});

test('an empty file', async () => {
  const r = await get('/nothing.txt');
  assert.deepEqual([r.status, r.headers['content-length'], r.body.length], [200, '0', 0]);
});

test('HEAD sends headers only, and other methods are refused', async () => {
  let r = await get('/data/human/seq/1.seq2', 'HEAD');
  assert.deepEqual([r.status, r.headers['content-length'], r.body.length], [200, '10000', 0]);
  r = await get('/data/human/seq/1.seq2', 'HEAD', { Range: 'bytes=10-19' });
  assert.deepEqual([r.status, r.headers['content-range'], r.body.length], [206, 'bytes 10-19/10000', 0]);
  r = await get('/missing', 'HEAD');
  assert.deepEqual([r.status, r.body.length], [404, 0]);
  r = await get('/style.css', 'POST');
  assert.deepEqual([r.status, r.headers.allow], [405, 'GET, HEAD']);
});

test('ranges', async () => {
  const cases: [string, Buffer, string][] = [
    ['bytes=0-3', SEQ.subarray(0, 4), 'bytes 0-3/10000'],
    ['bytes=4097-4200', SEQ.subarray(4097, 4201), 'bytes 4097-4200/10000'],
    ['bytes=9990-', SEQ.subarray(9990), 'bytes 9990-9999/10000'],
    ['bytes=9990-20000', SEQ.subarray(9990), 'bytes 9990-9999/10000'],   // an end past the file: cut to it
  ];
  for (const [range, body, contentRange] of cases) {
    const r = await get('/data/human/seq/1.seq2', 'GET', { Range: range });
    assert.deepEqual([r.status, r.body, r.headers['content-range']], [206, body, contentRange], range);
    assert.equal(r.headers['content-length'], String(body.length), range);
  }
});

test('ranges it cannot satisfy, or does not understand', async () => {
  for (const range of ['bytes=10000-', 'bytes=50-10']) {
    const r = await get('/data/human/seq/1.seq2', 'GET', { Range: range });
    assert.deepEqual([r.status, r.headers['content-range'], r.headers['content-length'], r.body.length], [416, 'bytes */10000', '0', 0], range);
  }
  for (const range of ['bytes=-5', 'items=0-3', 'bytes=0-3,8-9', 'nonsense']) {   // not supported: the whole file
    const r = await get('/data/human/seq/1.seq2', 'GET', { Range: range });
    assert.deepEqual([r.status, r.body.length], [200, 10000], range);
    assert.equal(r.headers['content-range'], undefined);
  }
});

test('missing files', async () => {
  for (const target of ['/nope.html', '/data/nope.json', '/data/', '/data', '/%zz']) {
    const r = await get(target);
    assert.deepEqual([r.status, r.body.toString()], [404, 'Not found'], target);
  }
});

test('never leaves its two roots', async () => {
  const attempts = [
    '/../secret.txt', '/js/../../secret.txt', '/%2e%2e/secret.txt', '/%2E%2E%2Fsecret.txt', '/..%2fsecret.txt',
    '/data/../../../secret.txt', '/data/%2e%2e/%2e%2e/%2e%2e/secret.txt', '/data/..%2f..%2f..%2fsecret.txt',
    '//etc/passwd', '/%2Fetc%2Fpasswd', '/data//etc/passwd',
    '/leak.txt',   // a symbolic link inside the root that points outside it
    '/sneaky/',    // a folder whose index.html is such a link
    `/${tmp}/secret.txt`,
    '/data/../index.html',   // from the data root into the web root is still refused
  ];
  for (const target of attempts) {
    const r = await get(target);
    assert.equal(r.status, 404, target);
    assert.ok(!r.body.includes('outside both roots') && !r.body.includes('root:'), target);
  }
});

test('requests are logged when asked', async () => {
  logged = '';
  await get('/style.css');
  assert.match(logged, /"GET \/style\.css HTTP\/1\.1" 200/);
});

test('the command line: localhost unless --lan, and the data folder must exist', () => {
  assert.deepEqual(options([]), { port: 8737, host: '127.0.0.1', log: false });
  assert.deepEqual(options(['9001', '-v']), { port: 9001, host: '127.0.0.1', log: true });
  assert.deepEqual(options(['--lan', '9002']), { port: 9002, host: '0.0.0.0', log: false });
  const r = spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', path.join(ROOT, 'tools', 'serve.ts')], {
    env: { ...process.env, EVOGENOME_DATA_DIR: path.join(tmp, 'missing') }, encoding: 'utf8',
  });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /not found/);
});
