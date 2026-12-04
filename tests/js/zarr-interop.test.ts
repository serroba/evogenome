// Our Zarr stores must be readable by an independent Zarr v3 implementation, not just by our own reader
// (web/src/zarr.ts): here zarrita, the JavaScript one, reads a store `evo zarr archaic` writes, through its own
// sharding, bytes and gzip codecs. Needs the release `evo` binary (scripts/check builds it first).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as zarr from 'zarrita';
import { evo, random } from '../contract/fixtures.ts';

type Row = [number, number, number];
let dir = '', store: zarr.AsyncReadable, root: zarr.Group<zarr.AsyncReadable>;
const counts = new Map<string, Row[]>();   // "who/chrom" -> rows as written

/** A read-only store over a folder, with ranged reads (the way the site reads shards over HTTP). */
function folder(base: string): zarr.AsyncReadable {
  const file = (key: string): string => path.join(base, ...key.split('/').filter((p) => p !== ''));
  return {
    get(key) {
      const f = file(key);
      return Promise.resolve(fs.existsSync(f) ? new Uint8Array(fs.readFileSync(f)) : undefined);
    },
    getRange(key, range) {
      const f = file(key);
      if (!fs.existsSync(f)) return Promise.resolve(undefined);
      const size = fs.statSync(f).size;
      const [start, length] = 'suffixLength' in range ? [size - range.suffixLength, range.suffixLength] : [range.offset, range.length];
      const out = new Uint8Array(length), fd = fs.openSync(f, 'r');
      try { fs.readSync(fd, out, 0, length, start); } finally { fs.closeSync(fd); }
      return Promise.resolve(out);
    },
  };
}

async function level(chrom: string, n: number): Promise<{ data: Uint32Array; shape: number[] }> {
  const a = await zarr.open(root.resolve(`${chrom}/${String(n)}`), { kind: 'array' });
  assert.ok(a.is('uint32'));
  const got = await zarr.get(a);
  return { data: got.data, shape: got.shape };
}

before(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'evo-zarr-interop-'));
  const r = random(7);
  for (const [who, chroms] of [['A', { '21': 4813, X: 1500 }], ['B', { '21': 4700 }]] as const) {
    fs.mkdirSync(path.join(dir, 'counts', who), { recursive: true });
    for (const [c, n] of Object.entries(chroms)) {
      const rows = Array.from({ length: n }, (): Row => [r.below(10000), r.below(9), r.below(15)]);
      counts.set(`${who}/${c}`, rows);
      fs.writeFileSync(path.join(dir, 'counts', who, `${c}.tsv`), rows.map((v, k) => `${c}\t${String(k)}\t${v.join('\t')}\n`).join(''));
    }
  }
  evo(dir, 'zarr', 'archaic', path.join(dir, 'counts'), path.join(dir, 's.zarr'), '--individuals', 'A,B', '--window', '10000');
  store = folder(path.join(dir, 's.zarr'));
});

after(() => { fs.rmSync(dir, { recursive: true, force: true }); });

test('zarrita opens the store and finds its metadata', async () => {
  root = await zarr.open(store, { kind: 'group' });
  const g = root.attrs['evogenome'] as { individuals: string[]; levels: { window: number }[] };
  assert.deepEqual(g.individuals, ['A', 'B']);
  assert.deepEqual(g.levels.map((lv) => lv.window), [10_000, 100_000, 1_000_000, 10_000_000]);
  const a = await zarr.open(root.resolve('21/0'), { kind: 'array' });
  assert.equal(a.dtype, 'uint32');
  assert.deepEqual(a.shape, [2, 4813, 3]);
  assert.deepEqual(a.chunks, [1, 1024, 3]);   // the inner chunks; the shards hold 2 x 5120 x 3
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 's.zarr', '21', '0', 'zarr.json'), 'utf8')) as { chunk_grid: { configuration: { chunk_shape: number[] } } };
  assert.deepEqual(meta.chunk_grid.configuration.chunk_shape, [2, 5120, 3]);
});

test('every value at every level is what was counted, summed over the coarser windows', async () => {
  for (const c of ['21', 'X']) {
    for (const [n, factor] of [1, 10, 100, 1000].entries()) {
      const { data, shape } = await level(c, n);
      const [, windows = 0] = shape;
      ['A', 'B'].forEach((who, i) => {
        const rows = counts.get(`${who}/${c}`) ?? [];
        for (let w = 0; w < windows; w++) {
          const want = rows.slice(w * factor, (w + 1) * factor).reduce<Row>((s, v) => [s[0] + v[0], s[1] + v[1], s[2] + v[2]], [0, 0, 0]);
          const at = (i * windows + w) * 3;
          assert.deepEqual(Array.from(data.subarray(at, at + 3)), want, `${who} chr${c} level ${String(n)} window ${String(w)}`);
        }
      });
    }
  }
});

test('a read across two inner chunks returns just those values', async () => {
  const a = await zarr.open(root.resolve('21/0'), { kind: 'array' });
  assert.ok(a.is('uint32'));
  const got = await zarr.get(a, [1, zarr.slice(1020, 1030), zarr.slice(1, null)]);
  const rows = (counts.get('B/21') ?? []).slice(1020, 1030).flatMap((v) => [v[1], v[2]]);
  assert.deepEqual(got.shape, [10, 2]);
  assert.deepEqual(Array.from(got.data), rows);
});
