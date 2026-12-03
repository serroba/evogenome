// Gene search: web/src/search.ts (browser code) reading an index written by pipeline/build_genome.py.
// Every search over the chunked index must give what a plain scan of the whole gene list gives.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { makeSearch, words, type Row, type Search } from '../../web/src/search.ts';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const KINDS = ['kinase', 'receptor', 'olfactory receptor', 'zinc finger protein', 'hemoglobin subunit', 'uncharacterized', 'ribosomal protein', 'pseudogene'];
// 3,000 made-up genes: enough for several name files and word files, with repeated names and shared prefixes
const GENES: Row[] = Array.from({ length: 3000 }, (_, k): Row => {
  const family = ['HB', 'OR', 'LOC', 'ZNF', 'Mir', 'rpl'][k % 6] ?? '';
  return [`${family}${k % 7 === 0 ? 'X' : ''}${Math.floor(k / 6) % 450}`, String(1 + (k % 5)), k * 1000, k * 1000 + 500, `${KINDS[k % KINDS.length] ?? ''} ${k % 40} family member ${k % 11}`, 'protein_coding'];
});
interface Index { genes: number; names: string[]; words: string[] }
let files: Record<string, unknown> = {}, loads: string[] = [], search: Search;

before(() => {
  const py = 'import json, sys; sys.path.insert(0, sys.argv[1]); import build_genome as g; '
    + 'g.SEARCH_ROWS, g.SEARCH_POSTINGS = 100, 700; print(json.dumps(g.search_index(json.load(sys.stdin))))';
  files = JSON.parse(execFileSync('python3', ['-I', '-c', py, `${ROOT}pipeline`], { input: JSON.stringify(GENES), maxBuffer: 1 << 28, encoding: 'utf8' })) as Record<string, unknown>;
  search = makeSearch((path) => { loads.push(path); assert.ok(path in files, `no file ${path}`); return Promise.resolve(files[path]); });
});

const key = (r: Row): string => `${r[0]}@${r[1]}:${String(r[2])}`;
const sorted = [...GENES].sort((a, b) => (a[0].toLowerCase() < b[0].toLowerCase() ? -1 : a[0].toLowerCase() > b[0].toLowerCase() ? 1 : 0));

test('the index is split into several files of each kind', () => {
  const idx = files['index.json'] as Index;   // its shape is what this test checks
  assert.equal(idx.genes, GENES.length);
  assert.equal(idx.names.length, 30);
  assert.ok(idx.words.length > 5);
  assert.deepEqual(Object.keys(files).filter((p) => p.startsWith('n/')).flatMap((p) => files[p] as unknown[]).length, GENES.length);
});

test('names: same genes as scanning the whole list, in the same order', async () => {
  for (const term of ['hb', 'hb1', 'hbx', 'or44', 'loc', 'mir3', 'rpl449', 'znf9', 'zz', 'a', 'hb449']) {
    const want = sorted.filter((r) => r[0].toLowerCase().startsWith(term)).slice(0, 8);
    assert.deepEqual((await search.byName(term, 8)).map(key), want.map(key), term);
  }
});

test('a name search reads the index and at most two name files', async () => {
  for (const term of ['hb1', 'or44', 'loc', 'znf9']) {
    loads = [];
    await search.byName(term, 8);
    assert.ok(loads.filter((p) => p.startsWith('n/')).length <= 2, `${term}: ${loads.join(', ')}`);
    assert.ok(!loads.some((p) => p.startsWith('w/')));
  }
});

test('exact: every gene of that name, whatever the case typed', async () => {
  for (const name of ['HB12', 'hb12', 'Mir3', 'MIR3', 'LOCX0', 'NOPE']) {
    const want = GENES.filter((r) => r[0].toLowerCase() === name.toLowerCase());
    assert.deepEqual((await search.exact(name)).map(key).sort(), want.map(key).sort(), name);
  }
  assert.equal((await search.exact('Mir3'))[0]?.[0], 'Mir3');
});

test('descriptions: every typed word must be there, the last may be unfinished', async () => {
  const has = (r: Row, typed: string[]): boolean => { const w = words(r[4]); return typed.every((t, k) => (k < typed.length - 1 ? w.includes(t) : w.some((x) => x.startsWith(t)))); };
  for (const text of ['hemoglobin', 'hemo', 'olfactory receptor', 'zinc fing', 'receptor 39', 'family 10', 'member unch', 'nothing', 'kinase nothing']) {
    const typed = words(text), got = await search.byWords(typed, 8);
    const all = GENES.filter((r) => has(r, typed));
    assert.equal(got.length, Math.min(8, all.length), text);
    for (const r of got) assert.ok(has(r, typed), `${text}: ${key(r)}`);
    assert.equal(new Set(got.map(key)).size, got.length, text);
  }
});

test('query: names first, then descriptions, never the same gene twice', async () => {
  const got = await search.query('  Hbx44 ');
  assert.deepEqual(got.map((r) => r[0].toLowerCase().startsWith('hbx44')), got.map(() => true));
  const mixed = await search.query('kinase');
  assert.equal(mixed.length, 8);
  assert.equal(new Set(mixed.map(key)).size, 8);
  assert.deepEqual(await search.query('h'), []);
});
