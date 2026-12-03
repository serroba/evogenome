// End to end: `evo zarr archaic` (Rust) writes a store, web/src/zarr.ts (browser code) reads it back.
// Needs the release binary: cargo build --release --manifest-path rust/Cargo.toml (scripts/check does this).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const EVO = path.join(ROOT, 'rust/target/release/evo');
type Zarr = typeof import('../../web/src/zarr.ts');
type Counts = [number, number, number][];
let dir = '', requests = 0, z: Zarr;

// counts at 10 kb: [individual][chrom] -> rows of [confident, one copy differs, both differ]
function fakeCounts(seed: number, n: number): Counts {
  let x = seed;
  const r = () => { x = (x * 1103515245 + 12345) % 2 ** 31; return x; };
  return Array.from({ length: n }, (_, k): [number, number, number] => (k % 37 === 5 ? [0, 0, 0] : [5000 + (r() % 5000), r() % 9, r() % 15]));
}
const INPUT: Record<string, Record<string, Counts>> = { A: { 21: fakeCounts(1, 4813), X: fakeCounts(2, 1500) }, B: { 21: fakeCounts(3, 4700) } };   // B has no X

before(async () => {
  assert.ok(fs.existsSync(EVO), `missing ${EVO}: build it first`);
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'evo-zarr-'));
  for (const [who, chroms] of Object.entries(INPUT)) {
    fs.mkdirSync(path.join(dir, 'counts', who), { recursive: true });
    for (const [c, rows] of Object.entries(chroms)) {
      fs.writeFileSync(path.join(dir, 'counts', who, `${c}.tsv`), rows.map((v, k) => `${c}\t${k}\t${v.join('\t')}\n`).join(''));
    }
  }
  execFileSync(EVO, ['zarr', 'archaic', path.join(dir, 'counts'), path.join(dir, 's.zarr'), '--individuals', 'A,B', '--window', '10000'], { stdio: 'pipe' });
  // fetch from the temporary folder, honouring Range like a static file host
  globalThis.fetch = (url: string | URL | Request, opts: RequestInit = {}): Promise<Response> => {
    requests++;
    const p = path.join(dir, typeof url === 'string' ? url : url instanceof URL ? url.href : url.url);
    if (!fs.existsSync(p)) return Promise.resolve(new Response('not found', { status: 404 }));
    const buf = fs.readFileSync(p), m = /^bytes=(\d+)-(\d+)$/.exec(new Headers(opts.headers).get('Range') ?? '');
    return Promise.resolve(m ? new Response(buf.subarray(Number(m[1]), Number(m[2]) + 1), { status: 206 }) : new Response(buf));
  };
  z = await import('../../web/src/zarr.ts');
});
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });
const at = <T>(x: readonly T[], i: number): T => { const v = x[i]; assert.ok(v !== undefined, `no item ${String(i)}`); return v; };

const sumTo = (rows: Counts, factor: number): Counts => {
  const out: Counts = [];
  rows.forEach((v, k) => { const o = (out[Math.floor(k / factor)] ??= [0, 0, 0]); v.forEach((x, j) => { o[j] = (o[j] ?? 0) + x; }); });
  return out;
};

test('the group says what is in the store', async () => {
  const g = (await z.attributes('s.zarr'))['evogenome'] as { individuals: unknown; chromosomes: unknown; levels: { window: number }[]; present: unknown };   // checked below
  assert.deepEqual(g.individuals, ['A', 'B']);
  assert.deepEqual(g.chromosomes, ['21', 'X']);
  assert.deepEqual(g.levels.map((l) => l.window), [10000, 100000, 1000000, 10000000]);
  assert.deepEqual(g.present, { A: ['21', 'X'], B: ['21'] });
});

test('every level holds the sums of the level below', async () => {
  for (const [li, factor] of [[0, 1], [1, 10], [2, 100], [3, 1000]] as const) {
    for (const c of ['21', 'X']) {
      const a = await z.open(`s.zarr/${c}/${li}`);
      const { data, shape } = await z.read(a, [0, 0, 0], a.shape);
      ['A', 'B'].forEach((who, i) => {
        const rows = INPUT[who]?.[c], want = rows ? sumTo(rows, factor) : [], n = at(shape, 1);
        for (let k = 0; k < n; k++) {
          for (let j = 0; j < 3; j++) assert.equal(data[(i * n + k) * 3 + j], want[k]?.[j] ?? 0, `${who} chr${c} level ${String(li)} window ${String(k)}`);
        }
      });
    }
  }
});

test('a small box fetches only the blocks it needs', async () => {
  // its own module instance, so nothing is cached yet
  const url = new URL('../../web/src/zarr.ts?fresh', import.meta.url).href;   // the query string only defeats the module cache
  const fresh = (await import(url)) as Zarr;
  const a = await fresh.open('s.zarr/21/0');
  await fresh.read(a, [0, 0, 0], [1, 1, 3]);              // warm the shard index
  const start = requests;
  const { data, shape } = await fresh.read(a, [1, 1020, 1], [2, 1030, 3]);   // crosses the 1024-window block edge
  assert.deepEqual(shape, [1, 10, 2]);
  assert.equal(requests - start, 2, 'two inner chunks, no index refetch');
  for (let k = 0; k < 10; k++) for (let j = 0; j < 2; j++) assert.equal(data[k * 2 + j], at(at(INPUT['B']?.['21'] ?? [], 1020 + k), 1 + j));
});

test('a missing individual reads as zeros without fetching anything', async () => {
  const a = await z.open('s.zarr/X/0');
  await z.read(a, [0, 0, 0], [1, 1, 3]);
  const start = requests;
  const { data } = await z.read(a, [1, 0, 0], [2, at(a.shape, 1), 3]);
  assert.ok(data.every((v) => v === 0));
  assert.equal(requests - start, 0);
});

test('layouts the reader does not support are refused', async () => {
  const meta = path.join(dir, 's.zarr/21/0/zarr.json'), m = JSON.parse(fs.readFileSync(meta, 'utf8')) as Record<string, unknown>;
  m['data_type'] = 'float64';
  fs.mkdirSync(path.join(dir, 'bad'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'bad/zarr.json'), JSON.stringify(m));
  await assert.rejects(z.open('bad'), /not a layout this reader supports/);
});
