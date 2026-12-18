import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cells, explainCell } from '../../web/src/cell-model.ts';
import { featureAt, type Spot } from '../../web/src/cell-scene.ts';
import { sharedProtein } from '../../web/src/shared-protein.ts';
import { species } from '../../web/src/tree-model.ts';

test('tapping the cell rim on a phone can reach past a nearby ribosome', () => {
  const spots: Spot[] = [
    { x: 60, y: 15, radius: 9, feature: 'ribosomes' },
    { x: 67, y: 14, radius: 9, feature: 'boundary' },
  ];
  assert.equal(featureAt(spots, 66, 15), 'boundary');
  assert.equal(featureAt(spots, 60, 16), 'ribosomes');
  assert.equal(featureAt(spots, 95, 30), undefined);
});

test('each tree species has a representative cell with all four features', () => {
  assert.deepEqual(new Set(Object.keys(cells)), new Set(species));
  assert.equal(new Set(species.map(id => cells[id].detail)).size, species.length);
  for (const id of species) {
    assert.ok(cells[id].example && cells[id].detail);
    assert.match(explainCell(id, 'boundary'), /membrane/);
    assert.match(explainCell(id, 'energy'), /mitochondria/i);
    assert.match(explainCell(id, 'ribosomes'), /uS3/);
    assert.match(explainCell(id, 'dna'), id === 'ecoli' || id === 'archaeon' ? /nucleoid/ : /in(side)? a nucleus/);
  }
});

test('bacteria and archaea share a nucleoid but have different coverings and energy sources', () => {
  assert.equal(cells.ecoli.kind, 'bacterium');
  assert.equal(cells.archaeon.kind, 'archaeon');
  assert.match(explainCell('ecoli', 'boundary'), /peptidoglycan.*two membranes/);
  assert.match(explainCell('archaeon', 'boundary'), /layer of proteins/);
  assert.match(explainCell('ecoli', 'energy'), /inner membrane/);
  assert.match(explainCell('archaeon', 'energy'), /methane/);
});

test('animal, plant and yeast cells illustrate three different boundaries', () => {
  assert.equal(cells.human.kind, 'animal');
  assert.equal(cells.yeast.kind, 'yeast');
  assert.match(explainCell('human', 'boundary'), /no rigid cell wall/);
  assert.match(explainCell('yeast', 'boundary'), /wall.*bud/);
  for (const id of ['pine', 'arabidopsis'] as const) {
    assert.equal(cells[id].kind, 'plant');
    assert.match(explainCell(id, 'boundary'), /cellulose/);
    assert.match(explainCell(id, 'energy'), /chloroplasts/i);
  }
});

test('cell stories agree with the uS3 records shown on the tree', () => {
  const read = (name: string): unknown => JSON.parse(readFileSync(new URL('../../web/' + name, import.meta.url), 'utf8'));
  const { rows } = sharedProtein(read('life.json'), read('tree-examples.json'));
  assert.notEqual(rows.bonobo.gene.dna, rows.human.gene.dna);
  assert.equal(rows.arabidopsis.gene.chrom, '2');
  assert.match(explainCell('arabidopsis', 'ribosomes'), /nucleus/);
  assert.equal(rows.pine.gene.chrom, 'chloroplast');
  assert.match(explainCell('pine', 'ribosomes'), /chloroplast DNA/);
});
