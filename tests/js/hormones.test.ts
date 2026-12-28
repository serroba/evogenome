// The chapter's argument rests on a few splits in the tree and a few percentages. If the data file ever changes so
// that one of them no longer holds, the text would be wrong, so each claim is checked against the shipped file.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parse } from '../../web/src/check.ts';
import { LOCKS, alike, around, familySchema, leaves, place, sideBySide, type Joint } from '../../web/src/hormones-model.ts';

const read = (file: string): string => fs.readFileSync(new URL('../../web/' + file, import.meta.url), 'utf8');
const family = parse(familySchema, JSON.parse(read('receptors.json')), 'receptors.json');
const kind = (id: string): string | undefined => LOCKS[id]?.kind;
const all = Object.keys(LOCKS);

test('the data file holds exactly the proteins the page names, as cut in the sequence file', () => {
  assert.deepEqual(Object.keys(family.proteins).sort(), [...all, family.root].sort());
  assert.deepEqual(leaves(family.tree).sort(), [...all].sort());
  const records = read('receptors.fa').split('>').slice(1).map((r) => r.split('\n'));
  assert.equal(records.length, Object.keys(family.proteins).length);
  const note = read('hormone-sources.md');
  for (const [head = '', ...lines] of records) {
    const [id = '', accession = '', range = ''] = head.split(' '), letters = lines.join('');
    const [from = 0, to = 0] = range.split('-').map(Number);
    assert.equal(letters.length, to - from + 1, `${id}: the range and the letters disagree`);
    assert.equal(letters.length, family.proteins[id]?.letters, id);
    assert.match(letters, /^C..C.{13}C..C/, `${id}: not cut at the part that grips DNA`);
    assert.ok(note.includes(accession), `${accession} is not in the methods note`);
  }
});

test('every pair is compared once, and never over a sliver', () => {
  const n = all.length + 1;
  assert.equal(family.pairs.length, n * (n - 1) / 2);
  for (const [a, b, same, of] of family.pairs) assert.ok(same > 0 && same < of && of >= 200, `${a} and ${b}: ${String(same)} of ${String(of)}`);
  assert.deepEqual(alike(family, 'human-oestrogen', 'human-cortisol'), alike(family, 'human-cortisol', 'human-oestrogen'));
  assert.throws(() => alike(family, 'human-oestrogen', 'nobody'), /does not compare/);
});

test('clue 1: far more blocks match than chance allows, and progesterone is the closer relative', () => {
  const oestrogen = sideBySide(family, 'human-testosterone', 'human-oestrogen');
  const progesterone = sideBySide(family, 'human-testosterone', 'human-progesterone');
  assert.equal(oestrogen.rows.length, 66);
  assert.ok(oestrogen.same > 6 * oestrogen.chance, `${String(oestrogen.same)} against ${String(oestrogen.chance)} by chance`);
  assert.ok(progesterone.same > oestrogen.same);
  assert.ok(alike(family, 'human-testosterone', 'human-progesterone').percent > alike(family, 'human-testosterone', 'human-oestrogen').percent + 15);
  assert.throws(() => sideBySide(family, 'human-testosterone', 'nobody'), /do not line up/);
});

test('clue 2: the lancelet’s second lock is no closer to testosterone’s than to the others', () => {
  const [p, c, t] = ['progesterone', 'cortisol', 'testosterone'].map((h) => alike(family, 'lancelet-second', 'human-' + h).percent);
  assert.ok(p !== undefined && c !== undefined && t !== undefined);
  assert.ok(Math.max(p, c, t) - Math.min(p, c, t) <= 5 && t <= Math.min(p, c), `${String(p)}, ${String(c)}, ${String(t)}`);
  // The lamprey protein filed under "Androgen receptor" is closest to the hagfish's cortisol lock.
  const best = all.filter((id) => id !== 'lamprey-cortisol').sort((a, b) => alike(family, 'lamprey-cortisol', b).percent - alike(family, 'lamprey-cortisol', a).percent)[0];
  assert.equal(best, 'hagfish-cortisol');
  assert.deepEqual(leaves(around(family.tree, ['lamprey-cortisol', 'hagfish-cortisol'])).length, 2);
});

test('clue 3: the tree has the three splits the text relies on', () => {
  const oestrogen = all.filter((id) => kind(id) === 'oestrogen');
  assert.deepEqual(leaves(around(family.tree, oestrogen)).sort(), oestrogen.sort(), 'the oestrogen locks form one side');
  const later = all.filter((id) => kind(id) === 'middle' || kind(id) === 'testosterone');
  assert.deepEqual(leaves(around(family.tree, later)).sort(), later.sort(), 'the lancelet’s second lock is outside the later ones');
  assert.deepEqual(leaves(around(family.tree, ['human-testosterone', 'shark-testosterone'])).length, 2);
});

test('a placed tree keeps every leaf on its own row, joints to the left, and testosterone lowest', () => {
  const root = place(family.tree, 'human-testosterone'), ends: Joint[] = [];
  (function walk(j: Joint): void {
    if (j.id !== null) { ends.push(j); assert.equal(j.x, 1); }
    for (const k of j.kids) { assert.ok(k.x > j.x); walk(k); }
  })(root);
  assert.equal(root.x, 0);
  assert.deepEqual(ends.map((e) => e.y), all.map((_, i) => i));
  assert.ok(ends.slice(-2).every((e) => kind(e.id ?? '') === 'testosterone'));
  assert.equal(place('alone', 'alone').id, 'alone');
});
