// How the pieces of an assembly are grouped into the chromosomes drawn in 3D (web/src/karyotype.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bodies } from '../../web/src/karyotype.ts';
import type { Chromosome } from '../../web/src/schemas.ts';

const piece = (name: string, length: number, extra: Partial<Chromosome> = {}): Chromosome =>
  ({ name, acc: `NC_${name}`, type: 'Chromosome', length, genes: 1, coding: 1, density: [1, 2], ...extra });

test("the fly's arms are joined into one chromosome, with the centromere between them", () => {
  const got = bodies([piece('X', 23), piece('2L', 23), piece('2R', 25), piece('3R', 32), piece('3L', 28), piece('4', 1),
    piece('MT', 2, { type: 'Mitochondrion', circular: true })]);
  assert.deepEqual(got.map((b) => [b.label, b.parts.map((p) => p.name), b.length, b.cen, b.circular]), [
    ['X', ['X'], 23, null, false],
    ['2', ['2L', '2R'], 48, 23, false],
    ['3', ['3L', '3R'], 60, 28, false],   // the left arm comes first, whichever was listed first
    ['4', ['4'], 1, null, false],
    ['MT', ['MT'], 2, null, true],
  ]);
});

test('a recorded centromere is placed at its middle; nothing is invented where none is recorded', () => {
  const got = bodies([piece('1', 1000, { cen: [400, 500] }), piece('2A', 900), piece('2L', 10, { type: 'Plasmid' }), piece('2R', 10)]);
  assert.deepEqual(got.map((b) => [b.label, b.cen, b.parts.length]), [['1', 450, 1], ['2A', null, 1], ['2L', null, 1], ['2R', null, 1]]);
});
