// Running the read in the browser: cutting the introns out, turning the gene the way the cell reads it, copying it
// into RNA, and stepping through the genetic code three letters at a time (web/src/simulating.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chain, coding, differences, exonMask, readable, splice, steps, transcribe } from '../../web/src/simulating.ts';

// a made-up gene: two pieces, with an intron between them, spelling ATG AAA TGG TAA (start, Lys, Trp, stop)
const EXONS: [number, number][] = [[0, 6], [10, 16]];
const DNA = 'ATGAAA' + 'CCCC' + 'TGGTAA';

test('the introns are cut out and the exons joined', () => {
  assert.equal(splice(DNA, EXONS), 'ATGAAATGGTAA');
  assert.equal(splice(DNA, []), '', 'a gene with no pieces leaves nothing');
  assert.equal(splice('ACGT', [[0, 99]]), 'ACGT', 'a piece past the end stops at the end');
});

test('a gene read right to left is turned round first', () => {
  const plus = coding(DNA, { cds: EXONS, strand: 1 });
  assert.equal(plus, 'ATGAAATGGTAA');
  // the same letters on the other strand, read in their own direction, spell the same thing
  const other = 'TTACCA' + 'GGGG' + 'TTTCAT';
  assert.equal(coding(other, { cds: EXONS, strand: -1 }), 'ATGAAATGGTAA');
});

test('copying into RNA changes T to U and nothing else', () => {
  assert.equal(transcribe('ATGAAATGGTAA'), 'AUGAAAUGGUAA');
  assert.equal(transcribe('ACGN'), 'ACGN');
});

test('the read steps three at a time and stops at a stop codon', () => {
  const run = steps('ATGAAATGGTAA');
  assert.deepEqual(run.map((s) => [s.n, s.codon, s.rna, s.amino, s.stop]), [
    [1, 'ATG', 'AUG', 'M', false],
    [2, 'AAA', 'AAA', 'K', false],
    [3, 'TGG', 'UGG', 'W', false],
    [4, 'TAA', 'UAA', '*', true],
  ]);
  assert.equal(chain(run), 'MKW', 'the protein is what the read spells, without the stop');
});

test('the read ends at the first stop, and a leftover letter or two is not read', () => {
  assert.equal(chain(steps('ATGTAAAAATGG')), 'M', 'nothing after the stop is read');
  assert.equal(steps('ATGAAATG').length, 2, 'two letters left over are not a three');
  assert.equal(steps('').length, 0);
});

test('a three holding a letter that was not read gives X, never a guess', () => {
  const run = steps('ATGANATGGTAA');
  assert.equal(chain(run), 'MXW');
  assert.equal(readable('MXW'), 2, 'X is not a building block we know');
  assert.equal(readable('MKW'), 3);
});

test('a different translation table is obeyed', () => {
  assert.equal(chain(steps('ATGTGATAA', 1)), 'M', 'TGA is a stop in the standard code');
  assert.equal(chain(steps('ATGTGATAA', 2)), 'MW', 'in the mitochondrion’s code it spells tryptophan');
});

test('two proteins differ only where both could be read', () => {
  assert.deepEqual(differences('MKWA', 'MRWA'), [{ at: 2, a: 'K', b: 'R' }]);
  assert.deepEqual(differences('MKWA', 'MXWA'), [], 'a gap in one of them is not a difference');
  assert.deepEqual(differences('MKW', 'MKWAAA'), [], 'only the part both have is compared');
  assert.deepEqual(differences('MKWA', 'MRWC').map((d) => d.at), [2, 4]);
});

test('which letters of the gene sit in a piece', () => {
  assert.deepEqual(exonMask(8, [[1, 3], [6, 7]]), [false, true, true, false, false, false, true, false]);
  assert.deepEqual(exonMask(3, [[-5, 99]]), [true, true, true], 'pieces reaching past either end are clipped');
  assert.deepEqual(exonMask(0, [[0, 2]]), []);
});
