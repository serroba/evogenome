import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DataError, parse } from '../../web/src/check.ts';
import { chromosomeName, chromosomeReferences, locationURL, scaleLimits } from '../../web/src/chromosome-model.ts';
import { lifeSchema } from '../../web/src/life-model.ts';
import { species } from '../../web/src/tree-model.ts';

const read = (file: string): unknown => JSON.parse(readFileSync(new URL('../../web/' + file, import.meta.url), 'utf8'));
const life = read('life.json'),
  extra = read('tree-examples.json');
const refs = chromosomeReferences(life, extra);

test('reference maps cover every living example, keeping nuclear and organelle lengths separate', () => {
  assert.deepEqual(Object.keys(refs), species);
  assert.deepEqual(
    refs.human.chromosomes.map(c => c.name),
    [...Array.from({ length: 22 }, (_, i) => String(i + 1)), 'X', 'Y']
  );
  assert.equal(refs.human.length, 3088269832);
  assert.equal(refs.bonobo.chromosomes.length, 25);
  assert.equal(refs.mouse.chromosomes.length, 21);
  assert.equal(refs.zebrafish.chromosomes.length, 25);
  assert.equal(refs.yeast.chromosomes.length, 16);
  assert.equal(refs.arabidopsis.chromosomes.length, 5);
  assert.equal(refs.pine.kind, 'chloroplast');
  assert.equal(refs.pine.length, 121746);
  for (const g of [refs.archaeon, refs.ecoli]) {
    assert.equal(g.kind, 'circular');
    assert.equal(g.chromosomes.length, 1);
  }
  assert.equal(refs.archaeon.length, 1664970);
  for (const g of Object.values(refs)) {
    assert.ok(g.chromosomes.every(c => c.name !== 'MT' && c.name !== 'Pltd'));
    assert.equal(
      g.length,
      g.chromosomes.reduce((sum, c) => sum + c.length, 0)
    );
  }
});

test('all 38 gene spans are on the matching accession version and cover the coding sequence', () => {
  let visited = 0;
  for (const g of Object.values(refs)) {
    assert.ok(g.genes.RPS3);
    assert.equal(Object.keys(g.genes).length, ['pine', 'archaeon'].includes(g.id) ? 1 : 3);
    for (const address of Object.values(g.genes)) {
      const { gene, chromosome, accession, start, end, fraction } = address;
      const part = chromosome.parts.find(p => p.acc === accession);
      assert.ok(part);
      assert.equal(part.name, gene.chrom);
      assert.ok(g.chromosomes.includes(chromosome));
      assert.ok(1 <= start && end <= part.length && end - start + 1 >= gene.dna.length);
      assert.ok(fraction > 0 && fraction < 1);
      visited++;
    }
  }
  assert.equal(visited, 38);
  const fish = refs.zebrafish.genes.RPS3;
  assert.ok(fish);
  assert.equal(locationURL(fish), 'https://www.ncbi.nlm.nih.gov/nuccore/NC_007129.7?from=3038173&to=3049799');
  assert.equal(fish.fraction, (3038172 + 3049799) / 2 / fish.chromosome.length);
  const bee = refs.honeybee.genes.RPS3;
  assert.ok(bee);
  assert.equal(chromosomeName(refs.honeybee, bee.chromosome), 'Linkage group 2');
});

test('the fly pin includes the left arm length, while source coordinates stay on the right arm', () => {
  const fly = refs.fly;
  assert.deepEqual(
    fly.chromosomes.map(c => c.name),
    ['X', '2', '3', '4', 'Y']
  );
  const gene = fly.genes.RPS3;
  assert.ok(gene);
  const [left, right] = gene.chromosome.parts;
  assert.ok(left && right);
  assert.equal(left.name, '3L');
  assert.equal(right.name, '3R');
  assert.equal(gene.chromosome.length, left.length + right.length);
  assert.equal(gene.fraction, (left.length + (23358811 + 23360207) / 2) / gene.chromosome.length);
  assert.match(locationURL(gene), /NT_033777.3\?from=23358812&to=23360207/);
});

test('normalizing independently and sharing a ruler preserve true length ratios even below one pixel', () => {
  const sets = [refs.human.chromosomes, refs.yeast.chromosomes] as const;
  assert.deepEqual(scaleLimits(sets, false), [248956422, 1531933]);
  assert.deepEqual(scaleLimits(sets, true), [248956422, 248956422]);
  const chromosome = refs.human.genes.RPS3?.chromosome;
  assert.ok(chromosome);
  assert.deepEqual(scaleLimits([refs.pine.chromosomes, [chromosome]], true), [135086622, 135086622]);
});

test('a changed assembly or an out-of-bounds gene fails validation before any markers are placed', () => {
  const library = parse(lifeSchema, life, 'life');
  const chr = library['zebrafish']?.chromosomes.find(c => c.name === '18');
  assert.ok(chr);
  chr.acc = 'NC_007129.8';
  assert.throws(() => chromosomeReferences(library, extra), DataError);
  chr.acc = 'NC_007129.7';
  chr.length = 3049798;
  assert.throws(() => chromosomeReferences(library, extra), DataError);
});
