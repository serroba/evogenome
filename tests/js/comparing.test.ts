// The logic of the "Compare two" chapter: cell models, chromosome layouts, and the matched genes of two organisms.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  KINDS, PARTS, PART_ORDER, THREADS, kindOf, partsCompared, buildCell, shapeLevel, surface, standing, lying, along, between,
  orient, pairFile, median, pickMatch, columns, type KindId, type V3,
} from '../../web/src/comparing.ts';
import type { ComparePair, Match } from '../../web/src/schemas.ts';

const KIND_IDS = Object.keys(KINDS) as KindId[];

test('every organism gets a cell model, by slug or by the kind in the catalog', () => {
  assert.deepEqual(['ecoli', 'yeast', 'arabidopsis', 'fly', 'bonobo', 'human'].map((s) => kindOf(s, '')), ['bacterium', 'yeast', 'plant', 'insect', 'ape', 'ape']);
  assert.deepEqual(['fireant', 'honeybee', 'monarch', 'housespider'].map((s) => kindOf(s, '')), ['insect', 'insect', 'insect', 'spider']);
  assert.equal(kindOf('tarantula', 'Spider'), 'spider');   // by the kind in the catalog
  assert.equal(kindOf('newt', 'Plant'), 'plant');
  assert.equal(kindOf('newt', 'Amphibian'), 'ape', 'anything else is drawn as an animal cell');
  for (const s of ['ecoli', 'yeast', 'arabidopsis', 'fly', 'bonobo', 'human']) assert.ok((THREADS[s] ?? 0) > 0, s);
});

test('shared and unique parts', () => {
  const c = partsCompared('bacterium', 'plant');
  assert.deepEqual(c.both, ['membrane', 'ribosomes', 'dna', 'wall'], 'a bacterium and a plant cell both have walls');
  assert.deepEqual(c.onlyA, []);
  assert.deepEqual(c.onlyB, ['nucleus', 'mito', 'chloro', 'vacuole']);
  const d = partsCompared('ape', 'yeast');
  assert.deepEqual(d.onlyB, ['wall', 'vacuole']);
  for (const k of KIND_IDS) for (const p of ['membrane', 'ribosomes', 'dna'] as const) assert.ok(KINDS[k].parts.includes(p), `every cell has ${p}: ${k}`);
  for (const p of PART_ORDER) assert.match(PARTS[p].colour, /^#[0-9a-f]{6}$/);
});

test('the rounded-box shape: its surface is at level 1, its centre inside', () => {
  for (const n of [2, 2.6, 5]) {
    const r: V3 = [3, 2, 1];
    for (const d of [[1, 0, 0], [0.6, 0.8, 0], [0.3, -0.4, 0.866]] as V3[]) assert.ok(Math.abs(shapeLevel(surface(d, r, n), r, n) - 1) < 1e-9);
    assert.equal(shapeLevel([0, 0, 0], r, n), 0);
  }
});

test('each cell model has every part its kind lists, inside the cell, the same on every visit', () => {
  for (const k of KIND_IDS) {
    const m = buildCell(k, 6, 3), kind = KINDS[k];
    assert.deepEqual(Object.keys(m.parts).sort(), [...kind.parts].sort(), k);
    for (const p of kind.parts) {
      const items = m.parts[p];
      assert.ok(items && items.beads.length + items.rods.length > 0, `${k} ${p}: nothing drawn`);
      assert.equal((items.beads.length + items.rods.length) % 10, 0);
      assert.ok(m.anchors[p], `${k} ${p}: no place for its name`);
      if (p === 'membrane' || p === 'wall') continue;
      for (let i = 0; i < items.beads.length; i += 10) {
        const at: V3 = [items.beads[i] ?? 0, items.beads[i + 1] ?? 0, items.beads[i + 2] ?? 0];
        assert.ok(shapeLevel(at, kind.radii, kind.round) <= 1.0001, `${k} ${p} sticks out of the cell`);
      }
    }
    assert.deepEqual(buildCell(k, 6, 3), m, `${k}: not repeatable`);
  }
  const dna = (k: KindId, n: number): number => (buildCell(k, n, 1).parts.dna?.rods.length ?? 0) / 10;
  assert.equal(dna('ape', 46), 2 * dna('ape', 23), 'one thread per chromosome');
});

test('chromosomes standing to one scale, and lying end to end', () => {
  const st = standing([100, 50], [200], 1.6, 3);
  assert.deepEqual(st.b[0], { a: [0, -0.08, 0], b: [0, -0.08 - 1.6, 0] }, 'the longest is the full height');
  assert.ok(Math.abs((st.a[0]?.b[1] ?? 0) - 0.08 - 0.8) < 1e-12, 'half as long, half as tall');
  assert.equal(st.a[1]?.b[1], 0.08 + 0.4);
  const ly = lying([100, 50], [200], 3, 0.7);
  assert.equal(ly.a[0]?.a[0], -1.5);
  assert.ok(Math.abs((ly.a[1]?.b[0] ?? 0) - 1.5) < 1e-12, 'each row fills the width');
  assert.deepEqual(ly.b[0], { a: [-1.5, -0.7, 0], b: [1.5, -0.7, 0] });
  const p = ly.b[0];
  assert.deepEqual(along(p, 0.5), [0, -0.7, 0]);
  assert.deepEqual(along(p, 2), p.b, 'clamped to the chromosome');
  assert.deepEqual(between(p, { a: [1, 1, 1], b: [3, 3, 3] }, 1), { a: [1, 1, 1], b: [3, 3, 3] });
});

const M1: Match = ['CYC1', 'X', 100, 400, 'CYCS', '7', 5000, 5400, 63, 140];
const M2: Match = ['ACT1', 'VI', 50, 1500, 'ACTB', '7', 9000, 12000, 89, 700];
const M3: Match = ['YFG1', 'II', 10, 90, 'NOVEL', '1', 10, 90, 31, 55];

test('matches are turned round to put the chosen organism first, and found in the right file', () => {
  const pair: ComparePair = { a: 'yeast', b: 'human', proteins: { yeast: 3, human: 4 }, matches: [M1] };
  assert.deepEqual(orient(pair, 'yeast'), [M1]);
  assert.deepEqual(orient(pair, 'human'), [['CYCS', '7', 5000, 5400, 'CYC1', 'X', 100, 400, 63, 140]]);
  const yeast = { slug: 'yeast', order: 2 }, human = { slug: 'human', order: 6 };
  assert.equal(pairFile(yeast, human), 'compare/yeast__human.json');
  assert.equal(pairFile(human, yeast), 'compare/yeast__human.json');
});

test('the first gene shown: the one asked for, else a well-known one, else the strongest', () => {
  assert.equal(pickMatch([M3, M2, M1], 'cycs'), M1, 'by either name, any case');
  assert.equal(pickMatch([M3, M2, M1], 'ACT1'), M2);
  assert.equal(pickMatch([M3, M2, M1], 'nope'), M1, 'CYCS is the first well-known gene');
  assert.equal(pickMatch([M3, M2]), M2);
  assert.equal(pickMatch([M3]), M3, 'the strongest match');
  assert.equal(pickMatch([]), null);
});

test('alignment columns: same, alike, different, gap', () => {
  assert.deepEqual(columns('MKV-LX', 'MRIAWX'), ['same', 'alike', 'alike', 'gap', 'diff', 'diff']);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
  assert.equal(median([]), 0);
});
