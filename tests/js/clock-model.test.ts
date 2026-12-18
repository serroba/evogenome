import { test } from 'node:test';
import assert from 'node:assert/strict';
import { duration, estimate, historyOfCopies, interval, positions } from '../../web/src/clock-model.ts';

test('the clock accounts for both branches and cannot assign a useful date to zero differences', () => {
  assert.equal(estimate(0, interval), null);
  assert.equal(estimate(6, interval), 300);
  assert.equal(estimate(6, interval / 2), 150);
  assert.equal(estimate(6, interval * 2), 600);
});

test('simulated changes are ordered, use fresh positions and repeat for a given seed', () => {
  const events = historyOfCopies(34);
  assert.deepEqual(events, historyOfCopies(34));
  assert.notDeepEqual(events, historyOfCopies(36));
  assert.equal(new Set(events.map(e => e.position)).size, events.length);
  let last = 0;
  for (const e of events) {
    assert.ok(e.generation >= last && e.generation > 0 && e.generation <= duration);
    assert.ok(e.position > 0 && e.position <= positions);
    assert.match(e.before + e.after, /^[ACGT]{2}$/);
    assert.notEqual(e.before, e.after);
    last = e.generation;
  }
});

test('many simulated histories recover the expected mean per copy, with variation between histories', () => {
  const sums = [0, 0], counts = new Set<number>();
  for (let seed = 1; seed <= 1000; seed++) {
    const events = historyOfCopies(seed);
    counts.add(events.length);
    for (const d of events) sums[d.copy] = (sums[d.copy] ?? 0) + 1;
  }
  for (const total of sums) assert.ok(Math.abs(total / 1000 - duration / interval) < .5);
  assert.ok(counts.size > 10);
});
