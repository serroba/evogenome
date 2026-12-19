import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DataError } from '../../web/src/check.ts';
import { sharedProtein } from '../../web/src/shared-protein.ts';
import { species } from '../../web/src/tree-model.ts';

const read = (name: string): unknown => JSON.parse(readFileSync(new URL('../../web/' + name, import.meta.url), 'utf8'));
const life = read('life.json'), extra = read('tree-examples.json');
const { rows, positions, shared } = sharedProtein(life, extra);

test('the curated coding sequences translate to their NCBI proteins', () => {
  // SHA-256 of the corresponding NCBI protein FASTA letters, excluding headers and whitespace.
  for (const [id, accession, length, digest] of [
    ['mouse', 'NP_036182.1', 243, '34d7630d4ea6ceb7d14be6fadd7a18d655c6d5cb5db6bc1d9d18adf776da6780'],
    ['zebrafish', 'NP_957447.1', 245, '0ffd31f9e100c607ec3cbcc29ab7a85085d9c616459b7a473d6c64c76286fcfa'],
    ['pine', 'YP_010449266.1', 217, 'f7ded21f664269fd3205e90875ae37ae1d4af9196d43c7fff237fa4913ecf938'],
    ['archaeon', 'WP_010869961.1', 208, '41c56b1bf91ec7f2949a86d160fc742eb8da937d278d33c246a25bbd44e8ed5b'],
  ] as const) {
    const { gene, sequence } = rows[id];
    assert.equal(gene.protein, accession);
    assert.equal(sequence.length, length);
    assert.equal(createHash('sha256').update(sequence).digest('hex'), digest);
  }
  assert.equal(rows.pine.gene.chrom, 'chloroplast');
});

test('the shared columns exclude unaligned ends, gaps and species-specific insertions', () => {
  assert.equal(Object.keys(rows).length, 14);
  assert.equal(rows.human.sequence.length, 243);
  assert.equal(rows.pine.aligned[0], null);
  assert.equal(rows.honeybee.aligned[231]?.b, null);
  assert.equal(positions.length, 119);
  assert.deepEqual(shared, [62, 68, 90, 108, 115, 132, 139, 141, 154, 179, 180, 182]);
  for (const id of species) {
    const row = rows[id];
    assert.equal(row.sequence.length * 3 + 3, row.gene.dna.length);
    assert.equal(row.aligned.length, rows.human.sequence.length);
    for (const i of positions) {
      const col = row.aligned[i];
      assert.ok(col && col.b !== null);
      assert.equal(col.a, 3 * i + 1);
      assert.equal(col.bb, row.sequence[(col.b - 1) / 3]);
      assert.equal(col.right, row.gene.dna.slice(col.b - 1, col.b + 2));
    }
  }
});

test('eight DNA spellings make the same consecutive glycine and valine in all fourteen examples', () => {
  const spellings = new Set<string>(), valine = new Set<string>();
  for (const id of species) {
    const gly = rows[id].aligned[179], val = rows[id].aligned[180];
    assert.ok(gly && val && gly.b !== null);
    assert.equal(gly.bb + val.bb, 'GV');
    assert.equal(val.b, gly.b + 3);
    spellings.add(gly.right + val.right);
    valine.add(val.right);
  }
  assert.equal(spellings.size, 8);
  assert.deepEqual(valine, new Set(['GTA', 'GTC', 'GTG', 'GTT']));
});

test('a missing example prevents an apparent match across fewer species', () => {
  assert.throws(() => sharedProtein(life, {}), DataError);
  assert.throws(() => sharedProtein({}, extra), DataError);
});
