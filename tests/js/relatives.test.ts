import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boneRows, generations } from '../../web/src/relatives.ts';

test('generations: years at 25 a generation, to two figures', () => {
  assert.equal(generations(45000), 1800);
  assert.equal(generations(90000), 3600);
  assert.equal(generations(650000), 26000);
  assert.equal(generations(6.5e6), 260000);
  assert.equal(generations(100), 4);
});

test('the bone pieces: placed without overlapping, with worn ends', () => {
  const ref = 'ACGTACGTCC';
  const rows = boneRows(ref, [[4, 4], [0, 5], [5, 5], [2, 2]]);
  for (const row of rows) for (let k = 1; k < row.length; k++) {
    const a = row[k - 1], b = row[k];
    assert.ok(a && b && a.at + a.letters.length <= b.at, 'pieces in one row do not overlap');
  }
  assert.equal(rows.flat().length, 4);
  const all = rows.flat();
  assert.deepEqual(all.find((p) => p.at === 5), { at: 5, letters: 'TGTCC', worn: [0] });     // a C at the start reads T
  assert.deepEqual(all.find((p) => p.at === 2), { at: 2, letters: 'GT', worn: [] });
  assert.deepEqual(all.find((p) => p.at === 0), { at: 0, letters: 'ACGTA', worn: [] });
  assert.deepEqual(boneRows('ACGG', [[0, 4]])[0], [{ at: 0, letters: 'ACGA', worn: [3] }]);   // a G at the end reads A
});
