// The contract between the pipeline and the site: every file the pipeline writes must be one the browser code
// can read. tests/contract/fixtures.ts runs every pipeline step on tiny made-up inputs into one data
// folder; this test then checks each file against its schema in web/src/schemas.ts, the links between files
// (every chromosome named has its genes and letters, every gene listed has its file), and reads them back
// through the app's own loaders. A file of a kind with no schema here fails, so new outputs get one.
// Needs the release binary of rust/ (scripts/check builds it first).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { obj, parse } from '../../web/src/check.ts';
import { JSON_FILES, SEQ, ZARR, checkFiles, walk } from './data-files.ts';
import { chain, coding, steps } from '../../web/src/simulating.ts';
import { BONOBO_PIECES, buildFixtures } from '../contract/fixtures.ts';
import * as s from '../../web/src/schemas.ts';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
type Data = typeof import('../../web/src/data.ts');
type Zarr = typeof import('../../web/src/zarr.ts');
let dir = '', built = '', files: string[] = [], data: Data, zarr: Zarr;


const readJson = (rel: string): unknown => JSON.parse(fs.readFileSync(path.join(built, rel), 'utf8'));

before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'evo-contract-'));
  buildFixtures(dir);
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
  checkFiles(built, files);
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
      assert.ok(fs.existsSync(path.join(built, o.slug, 'seq', `${c.name}.seq2`)), `${o.slug} ${c.name}: no .seq2`);
      assert.equal(await data.seq(o.slug, c.name, 0, c.length + 10), letters, `${o.slug} ${c.name}: the two-bit letters`);
      assert.equal(await data.seq(o.slug, c.name, 1, 6), letters.slice(1, 6));
      for (const g of genes) {
        const found = await data.findGene(o.slug, g.n);
        assert.ok(found, `${o.slug}: search does not find ${g.n}`);
      }
    }
  }
});

test('a chromosome known only in pieces is laid end to end, its genes moved along with them', async () => {
  const two = (await data.meta('bonobo')).chromosomes.find((c) => c.name === '2');
  assert.deepEqual([two?.length, two?.pieces, two?.acc], [BONOBO_PIECES.length, 2, 'NW_B2A+NW_B2B']);
  assert.equal(await data.seq('bonobo', '2', 0, BONOBO_PIECES.length), 'ACGTAC' + 'N'.repeat(100) + 'GGCC');
  const [gene] = await data.genesOn('bonobo', '2');
  assert.deepEqual([gene?.n, gene?.s, gene?.e], ['PIECED', BONOBO_PIECES.second + 1, BONOBO_PIECES.second + 3]);
});

test('every archaic individual lists genes that each have a file', () => {
  const people = files.filter((f) => /^archaic\/[^/.]+\/index\.json$/.test(f) && f !== 'archaic/letters/index.json');   // letters: its own test
  assert.ok(people.length > 0);
  for (const f of people) {
    const idx = parse(s.archaicIndexSchema, readJson(f), f);
    assert.equal(f, `archaic/${idx.id}/index.json`);
    for (const g of idx.genes) parse(s.archaicGeneSchema, readJson(`archaic/${idx.id}/${g}.json`), g);
  }
  const genome = parse(s.genomeSchema, readJson('archaic/genome.json'), 'genome.json');
  assert.ok(Object.keys(genome.individuals).length > 0);
});

test('the archaic genomes letter by letter on GRCh38, read back as the site reads them', async () => {
  const idx = parse(s.archaicLettersSchema, readJson('archaic/letters/index.json'), 'letters index');
  assert.deepEqual(idx.chromosomes, ['1']);
  parse(s.archaicWindowsSchema, readJson('archaic/letters/windows.json'), 'windows');
  const orgs = await data.compareCatalog();
  assert.deepEqual(orgs.filter((o) => data.isArchaic(o.slug)).map((o) => o.slug), ['neandertal', 'denisovan']);
  assert.equal(await data.seq('neandertal', '1', 0, 8), '--GGTTGG', 'two letters not read, then both copies T');
  assert.equal(await data.seq('denisovan', '1', 0, 12), 'ATGGCTGGGGTa', 'one copy A');
  assert.equal(await data.seq('neandertal', 'MT', 0, 3), '---', 'a chromosome not built: not read, and not asked for');
  assert.equal(data.arcBlockNow('neandertal', 'MT', 0, () => undefined)?.sites.size, 0);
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

test('the traits step finds a site by its id, reads every genome there, and gives how common the trait letter is', () => {
  const t = parse(s.traitsSchema, readJson('three/traits.json'), 'traits');
  const [x, y] = t.sites;
  assert.deepEqual([x?.pos, x?.ref, x?.letter, x?.chimp, x?.archaic['Altai']?.letters, x?.archaic['Denisova']?.letters], [100, 'A', 'A', 'A', 'GG', 'AA']);
  assert.deepEqual(x?.people, { ALL: 0.75, AFR: 0.7, AMR: 0.8, EAS: 0.9, EUR: 0.6, SAS: 0.5 });
  assert.deepEqual([y?.pos, y?.ref, y?.people['ALL'], y?.archaic['Altai']?.letters, y?.archaic['Denisova']], [200, 'C', 0, 'CC', { letters: 'CT', dp: 8, gq: 20, sure: false }]);
});

test('the reading step hands the browser letters, and the browser reads them into the right proteins', () => {
  const r = parse(s.readingSchema, readJson('reading/GENEA.json'), 'reading');
  assert.deepEqual([r.gene.name, r.gene.chrom, r.gene.strand, r.gene.table], ['GENEA', '1', 1, 1]);
  assert.deepEqual(r.gene.exons, [[0, 6], [10, 16]], 'two pieces, counted from the gene\u2019s own start');
  assert.equal(r.genomes.length, 3, 'the human reference and both archaic genomes');
  const read = (id: string): string => {
    const g = r.genomes.find((x) => x.id === id);
    assert.ok(g, `no genome ${id}`);
    return chain(steps(coding(g.dna, r.gene), r.gene.table));
  };
  // the fixture's chromosome spells ATG GCT TGG TAA; the Neandertal carries T for the reference's C at letter 5
  assert.equal(read('human'), 'MAW', 'the reference protein, worked out in the browser from the letters alone');
  assert.equal(read('neandertal'), 'XVW', 'its own letter changes the second block; the first is unread, so X, not a guess');
  assert.equal(read('denisovan'), 'MAX', 'a letter whose two copies differ cannot be read into a building block');
  const altai = r.genomes.find((x) => x.id === 'neandertal');
  assert.equal(altai?.unread, 2, 'the two letters it was not read at');
  assert.deepEqual(r.genomes.find((x) => x.id === 'denisovan')?.two, [{ at: 11, copies: 'A/G' }],
    'a position with two different copies is reported, not dropped');
});

// The files that describe a build, each of which must say which inputs and which code made it.
const METADATA = /^([a-z]+\/meta\.json|archaic\/[^/.]+\/index\.json|archaic\/genome\.json|chimp\/synteny\.json|structures\/[^/]+\.json|compare\/index\.json|three\/(genome|traits)\.json|reading\/(?!index\.)[^/]+\.json)$/;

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
    // a Rust step names its command ("evo build three"), and the code is the evo binary that ran it
    const script = p.code.script.startsWith('evo ') ? path.join(ROOT, 'rust', 'target', 'release', 'evo') : path.join(ROOT, p.code.script);
    assert.ok(fs.existsSync(script), `${f}: no script ${p.code.script}`);
    assert.equal(p.code.sha256, createHash('sha256').update(fs.readFileSync(script)).digest('hex'), `${f}: script hash`);
  }
});
