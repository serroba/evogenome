// End to end: `evo zarr archaic` (Rust) writes a store, web/js/zarr.js (browser code) reads it back.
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
let dir, requests = 0, z;

// counts at 10 kb: [individual][chrom] -> rows of [confident, one copy differs, both differ]
function fakeCounts(seed, n) {
  let x = seed;
  const r = () => { x = (x * 1103515245 + 12345) % 2 ** 31; return x; };
  return Array.from({ length: n }, (_, k) => (k % 37 === 5 ? [0, 0, 0] : [5000 + (r() % 5000), r() % 9, r() % 15]));
}
const INPUT = { A: { 21: fakeCounts(1, 4813), X: fakeCounts(2, 1500) }, B: { 21: fakeCounts(3, 4700) } };   // B has no X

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
  globalThis.fetch = async (url, opts = {}) => {
    requests++;
    const p = path.join(dir, url);
    if (!fs.existsSync(p)) return new Response('not found', { status: 404 });
    const buf = fs.readFileSync(p), m = /^bytes=(\d+)-(\d+)$/.exec(opts.headers?.Range || '');
    return m ? new Response(buf.subarray(+m[1], +m[2] + 1), { status: 206 }) : new Response(buf);
  };
  z = await import('../../web/js/zarr.js');
});
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

const sumTo = (rows, factor) => {
  const out = [];
  rows.forEach((v, k) => { const o = (out[Math.floor(k / factor)] ||= [0, 0, 0]); v.forEach((x, j) => { o[j] += x; }); });
  return out;
};

test('the group says what is in the store', async () => {
  const g = (await z.attributes('s.zarr')).evogenome;
  assert.deepEqual(g.individuals, ['A', 'B']);
  assert.deepEqual(g.chromosomes, ['21', 'X']);
  assert.deepEqual(g.levels.map((l) => l.window), [10000, 100000, 1000000, 10000000]);
  assert.deepEqual(g.present, { A: ['21', 'X'], B: ['21'] });
});

test('every level holds the sums of the level below', async () => {
  for (const [li, factor] of [[0, 1], [1, 10], [2, 100], [3, 1000]]) {
    for (const c of ['21', 'X']) {
      const a = await z.open(`s.zarr/${c}/${li}`);
      const { data, shape } = await z.read(a, [0, 0, 0], a.shape);
      ['A', 'B'].forEach((who, i) => {
        const want = INPUT[who][c] ? sumTo(INPUT[who][c], factor) : [];
        for (let k = 0; k < shape[1]; k++) {
          for (let j = 0; j < 3; j++) assert.equal(data[(i * shape[1] + k) * 3 + j], want[k]?.[j] ?? 0, `${who} chr${c} level ${li} window ${k}`);
        }
      });
    }
  }
});

test('a small box fetches only the blocks it needs', async () => {
  const z = await import('../../web/js/zarr.js?fresh');   // its own module instance, so nothing is cached yet
  const a = await z.open('s.zarr/21/0');
  await z.read(a, [0, 0, 0], [1, 1, 3]);              // warm the shard index
  const before = requests;
  const { data, shape } = await z.read(a, [1, 1020, 1], [2, 1030, 3]);   // crosses the 1024-window block edge
  assert.deepEqual(shape, [1, 10, 2]);
  assert.equal(requests - before, 2, 'two inner chunks, no index refetch');
  for (let k = 0; k < 10; k++) for (let j = 0; j < 2; j++) assert.equal(data[k * 2 + j], INPUT.B['21'][1020 + k][1 + j]);
});

test('a missing individual reads as zeros without fetching anything', async () => {
  const a = await z.open('s.zarr/X/0');
  await z.read(a, [0, 0, 0], [1, 1, 3]);
  const before = requests;
  const { data } = await z.read(a, [1, 0, 0], [2, a.shape[1], 3]);
  assert.ok(data.every((v) => v === 0));
  assert.equal(requests - before, 0);
});

test('layouts the reader does not support are refused', async () => {
  const meta = path.join(dir, 's.zarr/21/0/zarr.json'), m = JSON.parse(fs.readFileSync(meta, 'utf8'));
  m.data_type = 'float64';
  fs.mkdirSync(path.join(dir, 'bad'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'bad/zarr.json'), JSON.stringify(m));
  await assert.rejects(z.open('bad'), /not a layout this reader supports/);
});
