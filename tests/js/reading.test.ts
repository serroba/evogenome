// The logic of "How a genome is read": pieces of DNA as rods and rings, reading in threes, a gene's pieces, the examples.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { piecesOf, ringRadius, frames, openRuns, noStopChance, oneIn, pickOpenGene, around, pickPiecesGene, partsOf, cutStarts, muddle } from '../../web/src/reading.ts';
import type { Chromosome, Gene } from '../../web/src/schemas.ts';

const chrom = (name: string, length: number, more: Partial<Chromosome> = {}): Chromosome =>
  ({ name, acc: name, type: 'Chromosome', length, genes: 0, coding: 0, density: [], ...more });
const gene = (n: string, s: number, e: number, st: number, ex: [number, number][], cds: [number, number][]): Gene =>
  ({ id: n, n, lt: '', d: '', b: 'protein_coding', s, e, st, ntx: 1, tx: { id: '', ex, cds, pid: '' } });

test('pieces of DNA: rods and rings, arms joined, organelles last, centromeres kept', () => {
  const ps = piecesOf([
    chrom('MT', 16_000, { type: 'Mitochondrion', circular: true }), chrom('2L', 23), chrom('X', 20), chrom('2R', 25), chrom('1', 100, { cen: [40, 50] }),
    chrom('Pltd', 150, { type: 'Chloroplast', circular: true }),
  ]);
  assert.deepEqual(ps.map((p) => [p.name, p.length, p.ring, p.kind, p.arms]), [
    ['2', 48, false, 'nuclear', true], ['X', 20, false, 'nuclear', false], ['1', 100, false, 'nuclear', false],
    ['MT', 16_000, true, 'mito', false], ['Pltd', 150, true, 'chloro', false]]);
  assert.equal(ps[0]?.link, '2L', 'a joined chromosome links to its first arm');
  assert.deepEqual(ps.map((p) => p.cen), [23, null, 45, null, null], 'two arms meet where the first ends; a recorded centromere, its middle');
  assert.equal(piecesOf([chrom('chromosome', 4_600_000, { circular: true })])[0]?.ring, true, 'a bacterium: one ring');
  assert.ok(Math.abs(ringRadius(2 * Math.PI * 10, 1) - 10) < 1e-9);
  assert.equal(ringRadius(10, 0.001), 2, 'never smaller than the least');
});

test('reading in threes, three ways: starts, stops, and runs from a start to a stop', () => {
  //          0   3   6   9   12  15  18
  const s = 'ATGAAACCCTAAGATGTTTTGA';
  const fs = frames(s);
  assert.deepEqual(fs[0], { starts: [0], stops: [9] });
  assert.deepEqual(fs[1], { starts: [13], stops: [1, 19] });
  assert.deepEqual(fs[2], { starts: [], stops: [] });
  assert.deepEqual(openRuns(fs, 6), [{ frame: 0, from: 0, to: 12 }, { frame: 1, from: 13, to: 22 }], 'longest first');
  assert.deepEqual(openRuns(fs, 13), [], 'too short');
  assert.deepEqual(openRuns(frames('ATGAAAAAA'), 3), [], 'a run still open at the end is left out');
  // two starts before one stop: the run starts at the first; after the stop, a new run needs a new start
  const t = frames('ATGATGAAATAAAAATAG');
  assert.deepEqual(openRuns(t, 3), [{ frame: 0, from: 0, to: 12 }]);
  assert.deepEqual(frames('TGA', 4)[0]?.stops, [], 'in table 4, TGA is not a stop');
});

test('the chance of no stop by accident', () => {
  assert.equal(noStopChance(0), 1);
  assert.ok(Math.abs(noStopChance(1) - 61 / 64) < 1e-12);
  assert.equal(oneIn(1 / 21), '1 in 21');
  assert.equal(oneIn(1 / 1234), '1 in 1,200');
  assert.equal(oneIn(1 / 3.4e6), '1 in 3.4 million');
  assert.equal(oneIn(1 / 2.5e10), '1 in 25 billion');
  assert.equal(oneIn(noStopChance(637)), 'less than 1 in a million million');
});

test('the examples: a gene in one piece, read left to right, and the stretch around it', () => {
  const genes = [gene('a', 0, 90, 1, [[0, 90]], [[0, 90]]), gene('long', 100, 400, -1, [[100, 400]], [[100, 400]]),
    gene('dnaK', 500, 650, 1, [[500, 650]], [[500, 650]]), gene('split', 700, 1000, 1, [[700, 750], [900, 1000]], [[700, 750], [900, 1000]])];
  assert.equal(pickOpenGene(genes, 'dnaK')?.n, 'dnaK');
  assert.equal(pickOpenGene(genes, 'nosuch')?.n, 'dnaK', 'else the longest unbroken one on the forward strand');
  assert.equal(pickOpenGene([], 'dnaK'), null);
  assert.deepEqual(around({ s: 500, e: 650 }, 2000, 100, 4000), [400, 750]);
  assert.deepEqual(around({ s: 50, e: 650 }, 700, 100, 4000), [0, 700], 'inside the chromosome');
  assert.deepEqual(around({ s: 500, e: 9000 }, 20000, 100, 4000), [400, 4400], 'at most so many letters');
  assert.equal(pickPiecesGene(genes, 'split')?.n, 'split');
  assert.equal(pickPiecesGene(genes, 'dnaK')?.n, 'split', 'one piece is not "in pieces": the gene with the most');
  assert.equal(pickPiecesGene([], 'HBB'), null);
});

test('a gene\'s pieces, in the order its own strand reads them', () => {
  // forward: exon 0-10 (coding 4-10), intron, exon 20-30 (coding 20-25)
  const fwd = gene('f', 0, 30, 1, [[20, 30], [0, 10]], [[4, 10], [20, 25]]);
  assert.deepEqual(partsOf(fwd), [
    { from: 0, to: 10, kind: 'exon', coding: [4, 10] }, { from: 10, to: 20, kind: 'intron', coding: null }, { from: 20, to: 30, kind: 'exon', coding: [20, 25] }]);
  // the same on the reverse strand: read from the right end
  const rev = gene('r', 0, 30, -1, [[0, 10], [20, 30]], [[4, 10], [20, 25]]);
  assert.deepEqual(partsOf(rev), [
    { from: 0, to: 10, kind: 'exon', coding: [5, 10] }, { from: 10, to: 20, kind: 'intron', coding: null }, { from: 20, to: 30, kind: 'exon', coding: [20, 26] }]);
  const none = gene('x', 0, 10, 1, [[0, 10]], []);
  delete none.tx;
  assert.deepEqual(partsOf(none), []);
  assert.deepEqual(partsOf(gene('n', 0, 10, 1, [[0, 10]], [])), [{ from: 0, to: 10, kind: 'exon', coding: null }], 'a gene that spells no protein');
});

test('reading the letters: short pieces that overlap, in a muddled order', () => {
  const starts = cutStarts(120, 30, 9);
  assert.equal(starts[0], 0);
  assert.equal((starts.at(-1) ?? 0) + 30, 120, 'the last piece ends at the last letter');
  for (let i = 1; i < starts.length; i++) assert.ok((starts[i] ?? 0) - (starts[i - 1] ?? 0) < 30, 'each overlaps the one before');
  assert.deepEqual(cutStarts(20, 30, 9), [0], 'shorter than one piece: one piece');
  assert.deepEqual(cutStarts(32, 30, 9), [0, 1, 2], 'never more pieces than places to start');
  const m = muddle(9);
  assert.deepEqual([...m].sort((a, b) => a - b), [0, 1, 2, 3, 4, 5, 6, 7, 8], 'every piece once');
  assert.notDeepEqual(m, [0, 1, 2, 3, 4, 5, 6, 7, 8], 'not already in order');
  assert.deepEqual(muddle(9), m, 'the same each time');
  assert.deepEqual(muddle(1), [0]);
  assert.deepEqual(muddle(2, 3).sort(), [0, 1]);
});
