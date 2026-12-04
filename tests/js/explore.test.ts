// The cell you can explore freely (web/src/explore.ts): its parts, where they sit, and their close-ups.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCell, buildDetailOf, skinNear, strength, KINDS, type Thing } from '../../web/src/explore.ts';
import { CELL, NUCLEUS, len, sub, type Colours } from '../../web/src/journey.ts';

const grey: [number, number, number] = [0.5, 0.5, 0.5];
const col: Colours = { ink: grey, stain: grey, A: grey, C: grey, G: grey, T: grey, skin: grey, mito: grey, spool: grey, hidden: grey, threads: [grey] };
const cell = buildCell(col);
const inside = (t: Thing): number => { const q = sub(t.c, CELL.c); return (q[0] / CELL.r[0]) ** 2 + (q[1] / CELL.r[1]) ** 2 + (q[2] / CELL.r[2]) ** 2; };

test('every kind of part is in the cell, numbered from 0, and owns its own stretch of the plain shapes', () => {
  for (const k of KINDS) {
    const mine = cell.things.filter((t) => t.kind === k);
    assert.ok(mine.length > 0, `no ${k}`);
    assert.deepEqual(mine.map((t) => t.n), mine.map((_, i) => i), `${k} is not numbered in order`);
    const g = cell.groups[k];
    for (const t of mine) {
      assert.ok(t.beads[0] <= t.beads[1] && t.beads[1] * 10 <= g.beads.length, `${k} ${String(t.n)}: beads out of range`);
      assert.ok(t.rods[0] <= t.rods[1] && t.rods[1] * 10 <= g.rods.length, `${k} ${String(t.n)}: rods out of range`);
    }
  }
  assert.equal(cell.things.filter((t) => t.kind === 'mito').length, 160);
});

test('the parts sit inside the cell, the skin spots on it, and nothing but the nucleolus inside the nucleus', () => {
  for (const t of cell.things) {
    if (t.kind === 'membrane') { assert.ok(Math.abs(inside(t) - 1) < 1e-9); continue; }
    assert.ok(inside(t) < 1, `${t.kind} ${String(t.n)} is outside the cell`);
    if (t.kind !== 'nucleus' && t.kind !== 'nucleolus') assert.ok(len(t.c) > NUCLEUS, `${t.kind} ${String(t.n)} is inside the nucleus`);
  }
  const mitos = cell.things.filter((t) => t.kind === 'mito');
  for (const a of mitos) for (const b of mitos) if (a !== b) assert.ok(len(sub(a.c, b.c)) > a.r + b.r, 'two mitochondria overlap');
});

test('the parts with a close-up have one, the rest have none', () => {
  const some = new Set(['mito', 'nucleus', 'rer', 'lyso', 'perox', 'vesicle', 'centrosome', 'ribosome', 'membrane']);
  for (const k of KINDS) {
    const t = cell.things.find((x) => x.kind === k);
    assert.ok(t);
    const d = buildDetailOf(t, col), n = d.beads.length + d.rods.length;
    assert.equal(n > 0, some.has(k), `${k}: ${String(n)} numbers in its close-up`);
    assert.equal((d.beads.length % 10) + (d.rods.length % 10), 0);
  }
  // a patch of skin with no direction of its own still gets one
  const bare = buildDetailOf({ kind: 'membrane', n: -1, c: [0, 0, 0], r: 40, beads: [0, 0], rods: [0, 0] }, col);
  assert.ok(bare.beads.length > 0);
});

test('the skin is found from inside and outside, and fades when the view is deep inside', () => {
  const edge = skinNear([CELL.c[0] + CELL.r[0] * 0.5, CELL.c[1], CELL.c[2]]);
  assert.ok(Math.abs(edge.gap - CELL.r[0] * 0.5) < 1e-6);
  assert.deepEqual(edge.out.map((x) => Math.round(x)), [1, 0, 0]);
  assert.equal(skinNear(CELL.c).gap, 0);    // the very middle: no way out to choose, but no failure either
  assert.equal(strength('membrane', 3000, 20000), 0);
  assert.equal(strength('membrane', 3000, 0), 1);
  assert.equal(strength('membrane', 100000, 20000), 1);
  assert.equal(strength('ribosome', 100000), 0);
  assert.equal(strength('golgi', 10), 1);
});
