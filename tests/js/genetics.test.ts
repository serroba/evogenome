// node --test tests/js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { complement, revcomp, codonTable, translate, AMINO, mutationEffect, align } from '../../web/src/genetics.ts';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
// The start of human HBB, as used by the "Inside a cell" chapter.
const HBB = 'ATGGTGCATCTGACTCCTGAGGAGAAGTCTGCCGTTACTGCCCTGTGGGGCAAGGTGAACGTGGATGAAGTTGGTGGTGAGGCCCTGGGCAGG';

test('strands', () => {
  assert.equal(complement('ACGTN'), 'TGCAN');
  assert.equal(revcomp('AACG'), 'CGTT');
  assert.equal(revcomp(revcomp(HBB)), HBB);
  assert.equal(complement('AXZ'), 'TNN', 'unknown letters become N');
});

test('standard code has 64 codons, 3 stops, and a name for every amino acid', () => {
  const t = codonTable(1);
  assert.equal(Object.keys(t).length, 64);
  assert.deepEqual(Object.keys(t).filter((c) => t[c] === '*').sort(), ['TAA', 'TAG', 'TGA']);
  for (const a of new Set(Object.values(t))) assert.ok(AMINO[a], `no name for ${a}`);
});

test('HBB translates, and the sickle-cell change swaps Glu for Val at block 7', () => {
  assert.equal(translate(HBB).slice(0, 9), 'MVHLTPEEK');
  const sickle = HBB.slice(0, 19) + 'T' + HBB.slice(20);       // GAG -> GTG in codon 7
  assert.equal(translate(sickle)[6], 'V');
  const e = mutationEffect(7, 'GAG', 'GTG', 'E', 'V', 147);
  assert.equal(e.kind, 'swap');
  assert.match(e.text, /valine where it had glutamic acid/);
  assert.equal(mutationEffect(7, 'GAG', 'GAA', 'E', 'E', 147).kind, 'silent');
  assert.equal(mutationEffect(7, 'GAG', 'TAG', 'E', '*', 147).kind, 'stop');
});

test('mitochondrial code differs where it should', () => {
  assert.equal(codonTable(2)['TGA'], 'W');
  assert.equal(codonTable(2)['AGA'], '*');
  assert.equal(codonTable(1)['TGA'], '*');
});

test('alignment pads with gaps and keeps the letters', () => {
  const pair = align('MVHLTPEEK', 'MVHLPEEK');
  assert.ok(pair);
  const [a, b] = pair;
  assert.equal(a.length, b.length);
  assert.equal(a.replaceAll('-', ''), 'MVHLTPEEK');
  assert.equal(b.replaceAll('-', ''), 'MVHLPEEK');
  const back = align('MVHLPEEK', 'MVHLTPEEK');   // the gap on the other side
  assert.deepEqual(back, ['MVHL-PEEK', 'MVHLTPEEK']);
  assert.equal(align('A'.repeat(6000), 'A'.repeat(6000)), null, 'too large is refused');
});

test('the browser and the Python pipeline use the same genetic codes', () => {
  const py = execFileSync('python3', ['-I', '-c', `
import json, sys
sys.path.insert(0, ${JSON.stringify(ROOT + 'pipeline')})
import build_genome as g
print(json.dumps({t: dict(g.STANDARD, **g.TABLE_DIFFS.get(t, {})) for t in (1, 2, 3, 4, 5)}))
`], { encoding: 'utf8' });
  const tables = JSON.parse(py) as Record<string, Record<string, string>>;   // checked by the deepEqual below
  for (const tt of [1, 2, 3, 4, 5]) assert.deepEqual({ ...codonTable(tt) }, tables[String(tt)], `table ${String(tt)}`);
});
