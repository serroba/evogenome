// The logic of "How DNA changes": a copy passed on as a mosaic, and pieces cut shorter over the generations.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { random, crossOver, passOn, shareOf, piecesLeft } from '../../web/src/changing.ts';

test('the same seed, the same numbers, all between 0 and 1', () => {
  const a = random(5), b = random(5), xs = Array.from({ length: 200 }, () => a());
  assert.deepEqual(Array.from({ length: 200 }, () => b()), xs);
  assert.ok(xs.every((x) => x >= 0 && x < 1));
  assert.notDeepEqual(Array.from({ length: 5 }, random(6)), xs.slice(0, 5));
  assert.ok(random(0)() >= 0, 'a seed of 0 still works');
});

test('a copy passed on: the two copies, swapped at each crossing', () => {
  assert.deepEqual(crossOver('gran', 'grandad', [0.5]), [{ from: 0, to: 0.5, who: 'gran' }, { from: 0.5, to: 1, who: 'grandad' }]);
  assert.deepEqual(crossOver('a', 'b', [0.7, 0.2]), [{ from: 0, to: 0.2, who: 'a' }, { from: 0.2, to: 0.7, who: 'b' }, { from: 0.7, to: 1, who: 'a' }], 'in order along the chromosome');
  assert.deepEqual(crossOver('a', 'b', []), [{ from: 0, to: 1, who: 'a' }], 'no crossing: one whole copy');
  assert.deepEqual(crossOver('a', 'b', [0, 1.2]), [{ from: 0, to: 1, who: 'a' }], 'points off the ends are ignored');
  for (let seed = 1; seed < 40; seed++) {
    const c = passOn('a', 'b', seed);
    assert.ok(Math.abs(shareOf(c, 'a') + shareOf(c, 'b') - 1) < 1e-9, 'covers the chromosome exactly once');
    assert.ok(c.length >= 2 && c.length <= 4, 'one to three crossings');
    assert.deepEqual(passOn('a', 'b', seed), c, 'the same child for the same seed');
  }
  assert.notDeepEqual(passOn('a', 'b', 1), passOn('a', 'b', 2), 'siblings differ');
});

test('pieces from one ancestor: the whole copy at first, then fewer, shorter pieces', () => {
  assert.deepEqual(piecesLeft(1, 3), [{ from: 0, to: 1, who: 'them' }]);
  const avg = (g: number): number => {
    let total = 0, n = 0;
    for (let s = 1; s <= 60; s++) for (const p of piecesLeft(g, s)) { total += p.to - p.from; n++; }
    return total / n;
  };
  assert.ok(avg(3) > avg(80) && avg(80) > avg(1700), 'pieces get shorter with every generation');
  for (const g of [2, 3, 80, 1700]) {
    const ps = piecesLeft(g, 9);
    assert.ok(ps.length > 0);
    ps.forEach((p, i) => { assert.ok(p.from >= 0 && p.to <= 1 && p.to > p.from); if (i > 0) assert.ok(p.from > (ps[i - 1]?.to ?? 0), 'in order, not touching'); });
  }
  const share = (g: number): number => { let t = 0; for (let s = 1; s <= 60; s++) t += shareOf(piecesLeft(g, s), 'them'); return t / 60; };
  assert.ok(share(2) > 0.25 && share(2) < 0.75, 'a grandchild: about half of one copy');
  assert.ok(share(1700) < 0.06, 'after many generations: a few percent');
});
