// The contract between the pipeline and the site: every file the pipeline writes must be one the browser code
// can read. tests/contract/build_fixtures.py runs every pipeline step on tiny made-up inputs into one data
// folder; this test then checks each file against its schema in web/src/schemas.ts, the links between files
// (every chromosome named has its genes and letters, every gene listed has its file), and reads them back
// through the app's own loaders. A file of a kind with no schema here fails, so new outputs get one.
// Needs python3 and the release binary of rust/ (scripts/check builds it first).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { arr, obj, parse, type Schema } from '../../web/src/check.ts';
import * as s from '../../web/src/schemas.ts';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
type Data = typeof import('../../web/src/data.ts');
type Zarr = typeof import('../../web/src/zarr.ts');
let dir = '', built = '', files: string[] = [], data: Data, zarr: Zarr;

// Which schema each JSON file must match, by its path under data/. Zarr metadata is checked by opening the store.
const JSON_FILES: [RegExp, Schema<unknown>][] = [
  [/^catalog\.json$/, arr(s.organismSchema)],
  [/^[a-z]+\/meta\.json$/, s.metaSchema],
  [/^[a-z]+\/genes\/[^/]+\.json$/, arr(s.geneSchema)],
  [/^[a-z]+\/search\/index\.json$/, s.searchIndexSchema],
  [/^[a-z]+\/search\/n\/\d+\.json$/, s.searchNameFileSchema],
  [/^[a-z]+\/search\/w\/\d+\.json$/, s.searchWordFileSchema],
  [/^archaic\/genome\.json$/, s.genomeSchema],
  [/^archaic\/[^/.]+\/index\.json$/, s.archaicIndexSchema],
  [/^archaic\/[^/.]+\/[^/]+\.json$/, s.archaicGeneSchema],
  [/^chimp\/synteny\.json$/, s.syntenySchema],
  [/^structures\/[^/]+\.json$/, s.structureSchema],
  [/^compare\/index\.json$/, s.compareIndexSchema],
  [/^compare\/[a-z]+__[a-z]+\.json$/, s.comparePairSchema],
];
const SEQ = /^[a-z]+\/seq\/[^/]+\.seq$/;
// Working files of build_matches.py, kept so a rerun only redoes what changed. The site does not read them.
const WORK = /^compare\/(raw\/[a-z]+__[a-z]+\.tsv|proteins\/[a-z]+\.fa)$/;
const ZARR = /^archaic\/archaic\.zarr\/(.+\/)?(zarr\.json|c\/[\d/]+)$/;

function walk(d: string, rel = ''): string[] {
  return fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
    const r = rel ? `${rel}/${e.name}` : e.name;
    return e.isDirectory() ? walk(path.join(d, e.name), r) : [r];
  });
}
const readJson = (rel: string): unknown => JSON.parse(fs.readFileSync(path.join(built, rel), 'utf8'));

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'evo-contract-'));
  execFileSync('python3', ['-I', path.join(ROOT, 'tests/contract/build_fixtures.py'), dir], { stdio: 'pipe' });
  built = path.join(dir, 'build', 'v0');
  files = walk(built).sort();
  // serve data/ from the built folder, honouring Range like a static file host
  globalThis.fetch = (url: string | URL | Request, opts: RequestInit = {}): Promise<Response> => {
    const u = typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
    const p = path.join(built, decodeURIComponent(u.replace(/^data\//, '')));
    if (!fs.existsSync(p)) return Promise.resolve(new Response('not found', { status: 404 }));
    const buf = fs.readFileSync(p), m = /^bytes=(\d+)-(\d+)$/.exec(new Headers(opts.headers).get('Range') ?? '');
    return Promise.resolve(m ? new Response(buf.subarray(Number(m[1]), Number(m[2]) + 1), { status: 206 }) : new Response(buf));
  };
  data = await import('../../web/src/data.ts');
  zarr = await import('../../web/src/zarr.ts');
});
after(() => { if (dir) fs.rmSync(dir, { recursive: true, force: true }); });

test('every kind of output was built', () => {
  for (const [re] of JSON_FILES) assert.ok(files.some((f) => re.test(f)), `no file matches ${String(re)}`);
  assert.ok(files.some((f) => SEQ.test(f)) && files.some((f) => ZARR.test(f)));
});

test('every file is of a kind the site reads, and has the shape it expects', () => {
  for (const f of files) {
    if (SEQ.test(f) || ZARR.test(f) || WORK.test(f)) continue;
    const rule = JSON_FILES.find(([re]) => re.test(f));
    assert.ok(rule, `${f}: no schema for this file; add one to web/src/schemas.ts and to this test`);
    parse(rule[1], readJson(f), f);
  }
});

test('every organism in the catalog has its chromosomes, genes, letters and search', async () => {
  const cat = await data.catalog();
  assert.ok(cat.length > 0);
  for (const o of cat) {
    const m = await data.meta(o.slug);
    assert.equal(m.slug, o.slug);
    assert.ok(m.chromosomes.length > 0, `${o.slug}: no chromosomes`);
    for (const c of m.chromosomes) {
      const genes = await data.genesOn(o.slug, c.name);
      assert.equal(genes.length, c.genes, `${o.slug} ${c.name}: gene count`);
      const letters = fs.readFileSync(path.join(built, o.slug, 'seq', `${c.name}.seq`), 'latin1');
      assert.equal(letters.length, c.length, `${o.slug} ${c.name}: length`);
      assert.match(letters, /^[A-Z]*$/, `${o.slug} ${c.name}: letters are upper case, nothing else`);
      assert.equal(await data.seq(o.slug, c.name, 0, 5), letters.slice(0, 5));
      for (const g of genes) {
        const found = await data.findGene(o.slug, g.n);
        assert.ok(found, `${o.slug}: search does not find ${g.n}`);
      }
    }
  }
});

test('every archaic individual lists genes that each have a file', () => {
  const people = files.filter((f) => /^archaic\/[^/.]+\/index\.json$/.test(f));
  assert.ok(people.length > 0);
  for (const f of people) {
    const idx = parse(s.archaicIndexSchema, readJson(f), f);
    assert.equal(f, `archaic/${idx.id}/index.json`);
    for (const g of idx.genes) parse(s.archaicGeneSchema, readJson(`archaic/${idx.id}/${g}.json`), g);
  }
  const genome = parse(s.genomeSchema, readJson('archaic/genome.json'), 'genome.json');
  assert.ok(Object.keys(genome.individuals).length > 0);
});

test('the archaic store opens and reads with the site\'s own Zarr reader', async () => {
  const STORE = 'data/archaic/archaic.zarr';
  const a = parse(s.storeSchema, (await zarr.attributes(STORE))['evogenome'], 'store attributes');
  for (const [who, chroms] of Object.entries(a.present)) {
    const i = a.individuals.indexOf(who);
    assert.ok(i >= 0, `${who} is present but not an individual`);
    for (const c of chroms) {
      for (const level of a.levels) {
        const arr3 = await zarr.open(`${STORE}/${c}/${level.path}`);
        assert.equal(arr3.shape[0], a.individuals.length);
        const { data: v } = await zarr.read(arr3, [i, 0, 0], [i + 1, arr3.shape[1] ?? 0, 3]);
        assert.ok(v.some((x) => x > 0), `${who} ${c} level ${level.path}: all zero`);
      }
    }
  }
});

test('every pair of organisms compared names genes that are there, at those places', async () => {
  const idx = parse(s.compareIndexSchema, readJson('compare/index.json'), 'compare/index.json');
  assert.ok(idx.pairs.length > 0);
  let checked = 0;
  for (const p of idx.pairs) {
    const pair = parse(s.comparePairSchema, readJson(`compare/${p.a}__${p.b}.json`), `${p.a}__${p.b}`);
    assert.deepEqual([pair.a, pair.b, pair.matches.length], [p.a, p.b, p.matches]);
    for (const m of pair.matches) {
      for (const [slug, [name, chrom, start, end]] of [[pair.a, m.slice(0, 4)], [pair.b, m.slice(4, 8)]] as const) {
        const genes = await data.genesOn(slug, String(chrom));
        assert.ok(genes.some((g) => g.n === name && g.s === start && g.e === end), `${slug}: no gene ${String(name)} at ${String(chrom)}:${String(start)}`);
        checked++;
      }
    }
  }
  assert.ok(checked > 0, 'no matches to check');
});

// The files that describe a build, each of which must say which inputs and which code made it.
const METADATA = /^([a-z]+\/meta\.json|archaic\/[^/.]+\/index\.json|archaic\/genome\.json|chimp\/synteny\.json|structures\/[^/]+\.json|compare\/index\.json)$/;

test('every metadata file names the exact inputs and code it was built from', () => {
  const described = files.filter((f) => METADATA.test(f));
  assert.ok(described.length >= 8, `only ${String(described.length)} metadata files`);
  for (const f of described) {
    const { provenance: p } = parse(obj({ provenance: s.provenanceSchema }), readJson(f), f);
    assert.ok(p.inputs.length > 0, `${f}: no inputs`);
    for (const i of p.inputs) {
      assert.match(i.md5, /^[0-9a-f]{32}$/, `${f}: ${i.file}`);
      assert.ok(!path.isAbsolute(i.file) && !i.file.startsWith('..'), `${f}: ${i.file} is not inside the data folder`);
    }
    const script = path.join(ROOT, p.code.script);
    assert.ok(fs.existsSync(script), `${f}: no script ${p.code.script}`);
    assert.equal(p.code.sha256, createHash('sha256').update(fs.readFileSync(script)).digest('hex'), `${f}: script hash`);
  }
});
