// The logic behind zooming through two genomes at once: layouts, views, levels of detail, following, flying, letter pairs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  other, layout, toG, fromG, MIN_W, clampView, zoomAt, level, links, within, nearest, follow, smooth, lerp, fly, around,
  letterPairs, tooLong, likeness,
} from '../../web/src/zooming.ts';
import { align } from '../../web/src/align.ts';
import type { Match } from '../../web/src/schemas.ts';

const A = layout([{ name: '1', length: 1000 }, { name: '2', length: 500 }]);
const B = layout([{ name: 'X', length: 3000 }]);

test('a genome along one line: whole-letter gaps between chromosomes', () => {
  assert.equal(other('a'), 'b');
  assert.equal(other('b'), 'a');
  assert.deepEqual(A.starts, [0, 1009], 'a gap of 0.6% of the genome, rounded to whole letters');
  assert.equal(A.total, 1509);
  assert.deepEqual(B.starts, [0], 'one chromosome, no gap');
  assert.equal(B.total, 3000);
  assert.equal(toG(A, '2', 10), 1019);
  assert.equal(toG(A, 'Y', 10), null);
  assert.deepEqual(fromG(A, 1019), { i: 1, pos: 10 });
  assert.deepEqual(fromG(A, 1002), { i: 0, pos: 1000 }, 'in a gap, the nearer end');
  assert.deepEqual(fromG(A, 1008), { i: 1, pos: 0 });
  assert.deepEqual(fromG(A, -5), { i: 0, pos: 0 });
  assert.equal(layout([]).total, 1);
});

test('views: clamped to the genome, zoomed about a point, at a level of detail', () => {
  assert.equal(MIN_W(800), 20);
  assert.equal(MIN_W(100), 8);
  assert.deepEqual(clampView({ c: 0, w: 1 }, 1000, 800), { c: 10, w: 20 }, 'no closer than 40 pixels a letter, no past the start');
  assert.deepEqual(clampView({ c: 5000, w: 100 }, 1000, 800), { c: 950, w: 100 });
  assert.deepEqual(clampView({ c: 5000, w: 1e6 }, 1000, 800), { c: 500, w: 1040 }, 'zoomed out: centred');
  assert.deepEqual(zoomAt({ c: 100, w: 200 }, 0.5, 0), { c: 50, w: 100 }, 'the point under the pointer stays put');
  assert.equal(level(1e9, 1000), 'genomes');
  assert.equal(level(1e6, 1000), 'genes');
  assert.equal(level(1e4, 1000), 'parts');
  assert.equal(level(500, 1000), 'stripes');
  assert.equal(level(50, 1000), 'letters');
});

// Three genes in a row on A chromosome 1 matched, in order, to three on B; one on A chromosome 2 matched far along B.
const ROWS: Match[] = [
  ['g1', '1', 100, 200, 'h1', 'X', 1000, 1200, 99, 100],
  ['g2', '1', 400, 500, 'h2', 'X', 1400, 1600, 80, 100],
  ['g3', '1', 700, 900, 'h3', 'X', 1800, 2000, 40, 100],
  ['g4', '2', 0, 100, 'h4', 'X', 100, 300, 90, 100],
  ['g5', 'Z', 0, 100, 'h5', 'X', 0, 50, 90, 100],
];
const L = links(ROWS, A, B);

test('matched genes on both lines; which overlap a stretch; the nearest', () => {
  assert.equal(L.all.length, 4, 'a gene on a chromosome not drawn is left out');
  assert.deepEqual(L.byA.map((l) => l.m[0]), ['g1', 'g2', 'g3', 'g4']);
  assert.deepEqual(L.byB.map((l) => l.m[0]), ['g4', 'g1', 'g2', 'g3']);
  assert.deepEqual(L.longest, { a: 200, b: 200 });
  assert.deepEqual(within(L, 'a', 0, 450).map((l) => l.m[0]), ['g1', 'g2']);
  assert.deepEqual(within(L, 'a', 780, 790).map((l) => l.m[0]), ['g3'], 'zoomed inside a gene, far from its middle');
  assert.deepEqual(within(L, 'a', 250, 350), [], 'between genes');
  assert.deepEqual(within(L, 'b', 1150, 1450).map((l) => l.m[0]), ['g1', 'g2']);
  assert.equal(nearest(L, 'a', 0)?.m[0], 'g1');
  assert.equal(nearest(L, 'a', 330)?.m[0], 'g2');
  assert.equal(nearest(L, 'a', 5000)?.m[0], 'g4');
  assert.equal(nearest(links([], A, B), 'a', 0), null);
});

test('the other row follows: between neighbouring matches, at a gene, or letter by letter', () => {
  const none = follow(links([], A, B), 'a', { c: 100, w: 50 }, A, B);
  assert.deepEqual(none, { c: 100 * B.total / A.total, w: 50 * B.total / A.total }, 'no matches: the same share of the genome');
  // halfway between g1 (middle 150) and g2 (450) lands halfway between h1 (1100) and h2 (1500)
  assert.equal(follow(L, 'a', { c: 300, w: 100 }, A, B).c, 1300);
  // at a gene's middle, close in: the counterpart drawn as wide as the gene (h3 and g3 are the same length)
  const at3 = follow(L, 'a', { c: 800, w: 200 }, A, B);
  assert.ok(Math.abs(at3.c - 1900) < 1e-9);
  assert.ok(Math.abs(at3.w - 200) < 1, 'as wide as the gene');
  // letter by letter where pairs cover the middle letter
  const pairs = new Map([[800, 1950]]);
  assert.deepEqual(follow(L, 'a', { c: 800.5, w: 40 }, A, B, pairs), { c: 1950.5, w: 40 });
  assert.notEqual(follow(L, 'a', { c: 800.5, w: 5000 }, A, B, pairs).c, 1950.5, 'too far out to follow letters');
  // following from B back to A
  assert.equal(follow(L, 'b', { c: 1300, w: 100 }, B, A).c, 300);
});

test('a flight goes out and comes back in, ending where it should', () => {
  assert.equal(smooth(0, 1, -1), 0);
  assert.equal(smooth(0, 1, 2), 1);
  assert.equal(smooth(0, 1, 0.5), 0.5);
  assert.equal(lerp(2, 4, 0.25), 2.5);
  const from = { c: 0, w: 10 }, to = { c: 1e6, w: 10 };
  const start = fly(from, to, 0);
  assert.equal(start.c, from.c);
  assert.ok(Math.abs(start.w - from.w) < 1e-9);
  const end = fly(from, to, 1);
  assert.equal(end.c, to.c);
  assert.ok(Math.abs(end.w - to.w) < 1e-9);
  assert.ok(fly(from, to, 0.5).w > 1e5, 'out high enough to see both ends');
  const near = fly({ c: 0, w: 100 }, { c: 0, w: 10 }, 0.5);
  assert.ok(near.w < 100 && near.w > 10, 'zooming in on the spot: no bump');
  assert.deepEqual(around(100, 200), { c: 150, w: 160 });
  assert.deepEqual(around(100, 101), { c: 100.5, w: 30 });
});

test('coding letters paired codon by codon through the protein alignment', () => {
  // proteins MKV and MRV: same, different, same. One extra building block in B is a gap.
  const cdsA = 'ATGAAAGTT', cdsB = 'ATGCGAGGTGTT';
  const posA = [10, 11, 12, 13, 14, 15, 16, 17, 18], posB = [100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111];
  const aln = { ...align('MKV', 'MRGV'), rows: ['MK-V', 'MRGV'] as [string, string], a: [0, 3] as [number, number], b: [0, 4] as [number, number] };
  const p = letterPairs(aln, cdsA, posA, cdsB, posB);
  assert.equal(p.length, 9, 'three codons paired, the gap skipped');
  assert.deepEqual(p.slice(0, 3).map((x) => x.same), [true, true, true]);
  assert.deepEqual(p[3], { a: 13, b: 103, same: false }, 'AAA against CGA');
  assert.deepEqual(p[6], { a: 16, b: 109, same: true }, 'V after the gap pairs with the fourth codon of B');
  const unread = letterPairs(aln, 'AT-AAaGTT', posA, cdsB, posB);
  assert.equal(unread.length, 7, 'a letter not read, and one with only one copy different, are left out');
  assert.equal(tooLong(1000, 1000), false);
  assert.equal(tooLong(3000, 3000), true);
  assert.equal(tooLong(3000, 3000, 1e7), false);
});

test('likeness runs from red through amber to green', () => {
  assert.deepEqual(likeness(0), [0.84, 0.23, 0.23]);
  assert.deepEqual(likeness(60), [0.79, 0.54, 0]);
  assert.deepEqual(likeness(100), [0.12, 0.62, 0.33]);
});
