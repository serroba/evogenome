// The archaic genomes' .arc files: reading them, how their letters are shown, and where two genomes differ.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAGIC, headBytes, parseHead, parseBlock, isRead, copiesOf, shown, copiesShown, rung, apply, firstDifference, differences,
  type ArcBlock,
} from '../../web/src/arc.ts';

const u32 = (xs: number[]): number[] => xs.flatMap((x) => [x & 255, (x >> 8) & 255, (x >> 16) & 255, (x >>> 24) & 255]);
const head = (length: number, block: number, offsets: number[]): Uint8Array =>
  new Uint8Array([...Array.from(MAGIC, (c) => c.charCodeAt(0)), ...u32([length, block, offsets.length - 1, ...offsets])]);
// copies byte = 4 * first + second, A=0 C=1 G=2 T=3
const blockBytes = (gaps: [number, number][], sites: [number, number][]): Uint8Array =>
  new Uint8Array([...u32([gaps.length, sites.length, ...gaps.flat()]), ...sites.flatMap(([p, c]) => [...u32([p]), c])]);

test('a head and its blocks are read, and bad ones refused', () => {
  const h = head(25, 10, [0, 1, 2, 3]);
  assert.equal(headBytes(h.subarray(0, 20)), 20 + 4 * 4);
  const parsed = parseHead(h);
  assert.deepEqual(parsed, { length: 25, block: 10, offsets: [0, 1, 2, 3] });
  assert.throws(() => headBytes(new Uint8Array(20)), /not an \.arc/);
  assert.throws(() => parseHead(h.subarray(0, 24)), /cut short/);
  assert.throws(() => parseHead(head(25, 10, [0, 1, 2])), /bad head/);
  const b = parseBlock(parsed, 2, blockBytes([[20, 22]], [[23, 4 * 0 + 2], [24, 3 * 5]]));
  assert.equal(b.from, 20);
  assert.equal(b.to, 25, 'the last block ends with the chromosome');
  assert.deepEqual(b.gaps, [[20, 22]]);
  assert.equal(b.sites.get(23), 2);
  assert.throws(() => parseBlock(parsed, 0, blockBytes([], [[1, 0]]).subarray(0, 12)), /wrong size/);
  assert.equal(isRead(b, 20), false);
  assert.equal(isRead(b, 21), false);
  assert.equal(isRead(b, 22), true);
  assert.equal(isRead({ ...b, gaps: [] }, 20), true);
});

test('letters as shown: both copies upper case, one copy lower case, not read a dash', () => {
  assert.deepEqual(copiesOf(4 * 1 + 3), ['C', 'T']);
  assert.equal(shown(['G', 'G'], 'A'), 'G');
  assert.equal(shown(['A', 'G'], 'A'), 'g', 'one copy is the reference letter');
  assert.equal(shown(['G', 'A'], 'A'), 'g');
  assert.equal(shown(['C', 'G'], 'A'), 'c', 'neither is the reference: the first is shown');
  assert.deepEqual(copiesShown('G', 'A'), ['G', 'G']);
  assert.deepEqual(copiesShown('g', 'A'), ['A', 'G']);
  assert.equal(copiesShown('g', 'N'), null);
  assert.equal(copiesShown('-', 'A'), null);
  assert.equal(rung(['A', 'G'], ['G', 'A']), 'same');
  assert.equal(rung(['A', 'G'], ['A', 'A']), 'one');
  assert.equal(rung(['C', 'C'], ['A', 'A']), 'differ');
  assert.equal(rung(null, ['A', 'A']), null);
});

const blk = (from: number, to: number, gaps: [number, number][], sites: [number, number][]): ArcBlock => ({ from, to, gaps, sites: new Map(sites) });

test('a genome\'s letters are the reference with its kept letters and gaps', () => {
  const b = blk(10, 20, [[12, 14]], [[15, 4 * 2 + 2], [16, 4 * 0 + 3]]);
  assert.equal(apply('ACGTACGT', 10, [b]), 'AC--AGaT', 'neither copy is the reference letter G: the first, A, is shown');
  assert.equal(apply('ACGT', 18, [b]), 'AC--', 'past the blocks given: not read');
});

test('differences between two genomes, or one and the reference', () => {
  const a = blk(0, 100, [[50, 60]], [[5, 0], [10, 1], [55, 3], [70, 2]]);
  const b = blk(0, 100, [], [[5, 0], [10, 2], [55, 0], [80, 1]]);
  assert.deepEqual(differences(a, b, 0, 100), [10, 70, 80], 'the same copies at 5; 55 is not read in a');
  assert.deepEqual(differences(a, b, 11, 100, 1), [70]);
  assert.equal(firstDifference(a, b, 71), 80);
  assert.equal(firstDifference(a, b, 81), null);
  assert.deepEqual(differences(a, null, 0, 100), [5, 10, 70], 'against the reference, every kept letter read');
});
