import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sites, version } from '../../web/src/trait-sites.ts';

const asset = (name: string): unknown =>
  JSON.parse(readFileSync(new URL('../../web/proteins/' + name + '.json', import.meta.url), 'utf8'));
const sequences = asset('sequences') as Record<string, string>;
test('trait windows encode the correct substitutions and leave switches untranslated', () => {
  assert.deepEqual(
    sites.map((s) => [s.gene, version(s, s.dna.charAt(16)).amino, version(s, s.letter).amino]),
    [
      ['SCN9A', 'M', 'L'],
      ['TAS2R38', 'A', 'P'],
      ['MC1R', 'R', 'G'],
      ['HERC2', '', ''],
      ['SLC24A5', 'T', 'A'],
      ['SLC45A2', 'L', 'F'],
      ['LCT', '', ''],
    ],
  );
  for (const s of sites) {
    assert.match(s.dna, /^[ACGT]{33}$/);
    assert.notEqual(s.dna.charAt(16), s.letter);
    for (const call of [s.altai, s.denisova]) {
      assert.equal(call.length, 2);
      assert.equal(call[0], call[1]);
      assert.ok([s.dna.charAt(16), s.letter].includes(call.charAt(0)));
    }
    const seq = sequences[s.accession];
    assert.ok(seq);
    if (s.residue > 0) assert.equal(seq[s.residue - 1], version(s, s.dna.charAt(16)).amino);
    if (s.pdb) {
      const atoms = asset(s.pdb) as number[][];
      assert.equal(atoms.filter((a) => a[0] === s.residue).length, 1);
      assert.ok(atoms.every((a) => a.length === 4 && a.every(Number.isFinite)));
    }
  }
});

import { compareCoding } from '../../web/src/ancient-proteins.ts';

test('ancient coding DNA distinguishes observed substitutions from unread positions', () => {
  for (const [gene, shared, changes] of [
    ['SCN9A', 1464, ['R598H', 'L943M', 'L1002V']],
    ['MC1R', 317, ['I265V']],
  ] as const) {
    const data = asset(gene) as { Altai: string; Denisova: string; side: { site: number } };
    const site = sites.find((s) => s.gene === gene);
    assert.ok(site?.pdb);
    const { differences, left, right, shared: count } = compareCoding(data.Altai, data.Denisova);
    assert.equal(count, shared);
    assert.equal(left.length, sequences[site.accession]?.length);
    assert.deepEqual(
      differences.map((n) => left.charAt(n - 1) + String(n) + right.charAt(n - 1)),
      changes,
    );
    const trace = asset(site.pdb) as number[][];
    assert.deepEqual(
      differences.filter((n) => trace.some((a) => a[0] === n)),
      [data.side.site],
    );
  }
  assert.deepEqual(compareCoding('NNNATGTAA', 'ATGATGTAA').differences, []);
  assert.throws(() => compareCoding('ATG', 'ATGATG'));
});
