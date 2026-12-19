import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readModels } from '../../web/src/ribosome-model.ts';
import { sharedProtein } from '../../web/src/shared-protein.ts';
import { following, reading, trail } from '../../web/src/trail-model.ts';
import { species } from '../../web/src/tree-model.ts';

const load = (name: string): unknown => JSON.parse(readFileSync(new URL('../../web/' + name + '.json', import.meta.url), 'utf8'));
const data = sharedProtein(load('life'), load('tree-examples'));
const models = readModels(load('proteins/ribosome'), data);

test('the first two examples explain identical letters and two spellings of valine', () => {
  const path = trail(models, data.shared, 'yeast');
  assert.equal(path.fork.age, 1080);
  assert.equal(path.matches.length, 55);
  assert.equal(path.sites.length, 223);
  assert.deepEqual(
    path.pair.map(m => reading(m, path.opening.column).codon),
    ['GGT', 'GGT']
  );
  const next = following(path.spellings, path.opening);
  assert.equal(next.column, path.opening.column + 1);
  assert.deepEqual(
    path.pair.map(m => reading(m, next.column)),
    [
      { start: 541, codon: 'GTG', block: 'valine', position: 181 },
      { start: 541, codon: 'GTT', block: 'valine', position: 181 },
    ]
  );
});

test('each journey preserves each species’ own DNA coordinates, even after alignment gaps', () => {
  for (const other of species) {
    if (other === 'human') continue;
    const path = trail(models, data.shared, other);
    assert.ok(path.matches.includes(path.opening));
    assert.ok(path.spellings.length > 0);
    assert.equal(path.matches.length + path.spellings.length + path.changes.length, path.sites.length);
    for (const site of path.sites) {
      const [a, b] = path.pair.map(m => {
        const result = reading(m, site.column);
        assert.equal(result.codon, m.row.gene.dna.slice(result.start - 1, result.start + 2));
        assert.equal(m.row.sequence[result.position - 1], m.row.aligned[site.column]?.bb);
        return result;
      });
      assert.equal(a?.block === b?.block, site.same);
      assert.equal(a?.codon === b?.codon, path.matches.includes(site));
    }
  }
});

test('the new vertebrate journeys use their own structures and independent dates', () => {
  for (const [id, age, length, changes] of [
    ['mouse', 89, 209, 1],
    ['zebrafish', 427, 218, 6],
  ] as const) {
    const path = trail(models, data.shared, id);
    assert.equal(path.fork.age, age);
    assert.equal(path.pair[1].evidence, 'measured');
    assert.equal(path.sites.length, length);
    assert.equal(path.changes.length, changes);
    assert.equal(path.opening.column, 179);
  }
});
