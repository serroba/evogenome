import { test } from 'node:test';
import assert from 'node:assert/strict';
import { relatives } from '../../web/src/life-model.ts';
import { childrenOf, descendants, label, parentOf, type NodeId, ageAt, dateAt, forks, lineages, meeting, species, type Species } from '../../web/src/tree-model.ts';

const apes = ['human', 'bonobo'] as const;
const plants = ['pine', 'arabidopsis'] as const;
const insects = ['fireant', 'honeybee', 'fly', 'monarch'] as const;
const arthropods = [...insects, 'housespider'] as const;
const mammals = [...apes, 'mouse'] as const;
const vertebrates = [...mammals, 'zebrafish'] as const;
const animals = [...vertebrates, ...arthropods] as const;
const eukaryotes = [...animals, 'yeast', ...plants] as const;
const groups: readonly (readonly Species[])[] = [
  apes, mammals, ['fireant', 'honeybee'], ['fly', 'monarch'], plants, insects, vertebrates, arthropods, animals,
  [...animals, 'yeast'], eukaryotes, [...eukaryotes, 'archaeon'], [...eukaryotes, 'archaeon', 'ecoli'],
];

test('fourteen species meet at thirteen dated forks, from youngest to oldest', () => {
  assert.deepEqual([...species].sort(), ['human', ...relatives, 'pine', 'archaeon'].sort());
  assert.equal(forks.length, groups.length);
  for (const [i, fork] of forks.entries()) {
    const group = groups[i];
    assert.ok(group);
    assert.deepEqual([...fork.members].sort(), [...group].sort());
    assert.ok(fork.age > ageAt(i));
    assert.ok(fork.title && fork.story && fork.study);
    assert.match(fork.url, /^https:\/\//);
  }
  assert.deepEqual([1, 2, 7, 9, 10, 11, 13].map(step => ageAt(step)), [6, 89, 427, 634, 1080, 1610, 4200]);
});

test('all 91 pairs meet at their first shared fork in either order', () => {
  let pairs = 0;
  for (const [i, a] of species.entries()) {
    assert.equal(meeting(a, a), 0);
    for (const b of species.slice(i + 1)) {
      const step = groups.findIndex(group => group.includes(a) && group.includes(b)) + 1;
      assert.ok(step > 0);
      assert.equal(meeting(a, b), step, a + ' and ' + b);
      assert.equal(meeting(b, a), step, b + ' and ' + a);
      pairs++;
    }
  }
  assert.equal(pairs, 91);
});

test('time advances between stops but a lineage disappears only at a fork', () => {
  assert.equal(ageAt(-1), 0);
  assert.equal(ageAt(0), 0);
  assert.equal(lineages(-1), 14);
  assert.equal(lineages(0), 14);
  for (const [i, fork] of forks.entries()) {
    const start = ageAt(i);
    assert.ok(Math.abs(ageAt(i + .25) - (start + (fork.age - start) / 4)) < 1e-8);
    assert.equal(lineages(i + .99), 14 - i);
    assert.equal(ageAt(i + 1), fork.age);
    assert.equal(lineages(i + 1), 13 - i);
  }
  assert.equal(ageAt(14), 4200);
  assert.equal(lineages(14), 1);
});

test('the clock labels today, partial steps and deep time in everyday units', () => {
  assert.equal(dateAt(0), 'Today');
  assert.equal(dateAt(.05), '300 thousand years ago');
  assert.equal(dateAt(.5), '3 million years ago');
  assert.equal(dateAt(10), '1.08 billion years ago');
  assert.equal(dateAt(13), '4.2 billion years ago');
});

test('visitors can follow both branches down from the root and return by the same path', () => {
  const reached = new Set<NodeId>();
  function visit(node: NodeId): void {
    assert.ok(!reached.has(node));
    reached.add(node);
    assert.ok(label(node));
    if (typeof node === 'string') return;
    const branches = childrenOf(node);
    assert.equal(branches.length, 2);
    assert.deepEqual(branches.flatMap(descendants).sort(), [...descendants(node)].sort());
    for (const child of branches) {
      assert.equal(parentOf(child), node);
      visit(child);
    }
  }
  assert.equal(parentOf(forks.length), undefined);
  visit(forks.length);
  assert.equal(reached.size, 27);
});
