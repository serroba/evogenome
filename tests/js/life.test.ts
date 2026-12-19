import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from '../../web/src/check.ts';
import { translate } from '../../web/src/genetics.ts';
import { compareLetters, families, lifeSchema, relatives, type Family, type Relative } from '../../web/src/life-model.ts';
import { branches } from '../../web/src/lineages.ts';

const library = parse(lifeSchema, JSON.parse(readFileSync(new URL('../../web/life.json', import.meta.url), 'utf8')), 'life.json');
const assemblies = {
  mouse: 'GCF_000001635.27', zebrafish: 'GCF_000002035.6',
  human: 'GCF_000001405.40', bonobo: 'GCF_029289425.2', fly: 'GCF_000001215.4', fireant: 'GCF_016802725.1',
  honeybee: 'GCF_003254395.2', monarch: 'GCF_018135715.1', housespider: 'GCF_982258835.1',
  yeast: 'GCF_000146045.2', arabidopsis: 'GCF_000001735.4', ecoli: 'GCF_000005845.2',
};

function example(slug: Relative | 'human', family: Family) {
  const gene = library[slug]?.genes[family];
  assert.ok(gene, slug + '/' + family);
  return gene;
}

test('all twelve references have three complete coding sequences and versioned NCBI records', () => {
  assert.deepEqual(['human', ...relatives].sort(), Object.keys(assemblies).sort());
  assert.deepEqual(Object.keys(library).sort(), Object.keys(assemblies).sort());
  assert.deepEqual(families, ['ATP5F1B', 'GAPDH', 'RPS3']);
  for (const slug of ['human', ...relatives] as const) {
    const sample = library[slug];
    assert.ok(sample);
    assert.equal(sample.accession, assemblies[slug]);
    assert.equal(sample.chromosomes.reduce((sum, c) => sum + c.length, 0), sample.length);
    for (const c of sample.chromosomes) {
      assert.ok(c.length > 0);
      // Some monarch chromosomes link to several component records.
      for (const acc of c.acc.split('+')) assert.match(acc, /^(?:N[CWTZ]_|OZ)\d+\.\d+$/);
    }
    assert.deepEqual(Object.keys(sample.genes).sort(), [...families].sort());
    assert.equal(new Set(Object.values(sample.genes).map(g => g.id)).size, families.length);
    for (const family of families) {
      const gene = example(slug, family);
      assert.ok(sample.chromosomes.some(c => c.name === gene.chrom));
      assert.match(gene.id, /^\d+$/);
      assert.match(gene.protein, /^[NX]P_\d+\.\d+$/);
      if (slug === 'ecoli') assert.equal(gene.transcript, '');
      else assert.match(gene.transcript, /^[NX]M_\d+\.\d+$/);
      assert.equal(gene.code, slug === 'ecoli' ? 11 : 1);
      assert.match(gene.dna, /^ATG[ACGT]+$/);
      assert.equal(gene.dna.length % 3, 0);
      assert.match(translate(gene.dna, gene.code), /^M[A-Z]+\*$/);
    }
  }
});

test('every alignment preserves coding positions and counts only paired letters', () => {
  for (const slug of relatives) for (const family of families) {
    const human = example('human', family), other = example(slug, family);
    const result = compareLetters(human, other);
    assert.ok(result.compared > 0);
    for (const [gene, pos, row, aa] of [[human, 'a', 'left', 'aa'], [other, 'b', 'right', 'bb']] as const) {
      const protein = translate(gene.dna, gene.code);
      let previous: number | undefined;
      for (const column of result.columns) {
        const start = column[pos];
        if (start === null) {
          assert.equal(column[row], '---');
          assert.equal(column[aa], '-');
          continue;
        }
        assert.equal((start - 1) % 3, 0);
        assert.ok(start >= 1 && start + 2 <= gene.dna.length - 3, 'exclude the terminal stop');
        if (previous !== undefined) assert.equal(start, previous + 3);
        assert.equal(column[row], gene.dna.slice(start - 1, start + 2));
        assert.equal(column[aa], protein[(start - 1) / 3]);
        previous = start;
      }
    }
    const paired = result.columns.filter(c => c.a !== null && c.b !== null);
    assert.equal(result.compared, paired.length * 3);
    let differences = 0;
    const changes: number[] = [];
    for (const [i, c] of result.columns.entries()) {
      assert.ok(c.a !== null || c.b !== null);
      const count = c.a === null || c.b === null ? 0 : Array.from(c.left).filter((base, n) => base !== c.right[n]).length;
      assert.equal(c.mismatch, count);
      differences += count;
      if (count > 0) changes.push(i);
    }
    assert.equal(result.differences, differences);
    assert.deepEqual(result.changes, changes);
  }
});

test('bonobo GAPDH has four changed groups, and an unread letter contributes to neither count', () => {
  const human = example('human', 'GAPDH'), bonobo = example('bonobo', 'GAPDH');
  const match = compareLetters(human, bonobo);
  assert.deepEqual([match.compared, match.differences], [1005, 4]);
  assert.deepEqual(match.changes, [126, 167, 176, 294]);
  assert.deepEqual(match.columns[126], { a: 379, b: 379, left: 'GAT', right: 'GAC', aa: 'D', bb: 'D', mismatch: 1 });
  const unread = compareLetters(human, { ...bonobo, dna: bonobo.dna.slice(0, 380) + 'N' + bonobo.dna.slice(381) });
  assert.deepEqual([unread.compared, unread.differences], [1004, 3]);
  assert.deepEqual(unread.changes, [167, 176, 294]);
  assert.deepEqual(compareLetters(human, human).changes, []);
});

test('a local protein match can start at different offsets and have gaps on both sides', () => {
  const match = compareLetters(example('human', 'RPS3'), example('honeybee', 'RPS3'));
  assert.deepEqual([match.columns.length, match.compared, match.differences, match.changes.length], [240, 705, 235, 173]);
  assert.deepEqual([match.columns[0]?.a, match.columns[0]?.b], [13, 16]);
  assert.deepEqual([match.columns[77]?.a, match.columns[77]?.b], [null, 247]);
  assert.deepEqual([match.columns[228]?.a, match.columns[228]?.b], [694, null]);
  assert.deepEqual([match.columns.at(-1)?.a, match.columns.at(-1)?.b], [727, 721]);
});

test('eleven comparisons resolve to seven dated forks, with a study and a range for each', () => {
  assert.deepEqual(Object.keys(branches).sort(), [...relatives].sort());
  for (const id of ['fireant', 'honeybee', 'monarch', 'housespider'] as const) {
    assert.equal(branches[id].when, branches.fly.when);
    assert.equal(branches[id].range, branches.fly.range);
    assert.equal(branches[id].url, branches.fly.url);
  }
  let last = 0;
  for (const branch of [branches.bonobo, branches.mouse, branches.zebrafish, branches.fly, branches.yeast, branches.arabidopsis, branches.ecoli]) {
    assert.match(branch.url, /^https:\/\/(?:doi\.org\/10\.\d+\/\S+|www\.bx\.psu\.edu\/miller_lab\/dist\/flying_lemur_suppl\.pdf#page=13|pubmed\.ncbi\.nlm\.nih\.gov\/\d+\/)$/);
    assert.ok(branch.study && branch.evidence);
    const range = /^(\d+(?:\.\d+)?)–(\d+(?:\.\d+)?) (million|billion)$/.exec(branch.range);
    assert.ok(range);
    const [when, unit] = branch.when.split(' ');
    assert.equal(unit, range[3]);
    assert.ok(Number(range[1]) <= Number(when) && Number(when) <= Number(range[2]));
    const age = Number(when) * (unit === 'billion' ? 1000 : 1);
    assert.ok(age > last);
    last = age;
  }
});
