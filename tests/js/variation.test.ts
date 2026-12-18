import { test } from 'node:test';
import assert from 'node:assert/strict';
import { driftHistories } from '../../web/src/variation.ts';

test('two populations begin half A, with repeatable and distinct simulation runs', () => {
  const first = driftHistories(1);
  assert.deepEqual(first, driftHistories(1));
  assert.notDeepEqual(first, driftHistories(2));
  assert.deepEqual(first.map(values => values[0]), [10, 100]);
});

test('neutral drift cannot restore a lost letter and typically varies more in the small population', () => {
  const deviations = [0, 0];
  let lost = false;
  for (let run = 1; run <= 100; run++) {
    for (const [group, values] of driftHistories(run).entries()) {
      const size = group === 0 ? 20 : 200;
      assert.equal(values.length, 41);
      for (const [i, count] of values.entries()) {
        assert.ok(Number.isInteger(count) && count >= 0 && count <= size);
        deviations[group] = (deviations[group] ?? 0) + Math.abs(count / size - .5);
        if (count === 0 || count === size) {
          lost = true;
          assert.ok(values.slice(i).every(n => n === count));
        }
      }
    }
  }
  assert.ok(lost);
  assert.ok((deviations[0] ?? 0) > (deviations[1] ?? 0));
});
