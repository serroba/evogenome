// web/src/align.ts (browser) must align exactly as rust/evo/src/protein.rs (`evo align`), which matched the genes.
// Needs the release binary: cargo build --release --manifest-path rust/Cargo.toml (scripts/check does this).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { align, pairScore } from '../../web/src/align.ts';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const EVO = path.join(ROOT, 'rust/target/release/evo');
const evo = (a: string, b: string): unknown => JSON.parse(execFileSync(EVO, ['align', a, b], { encoding: 'utf8' }));

// human, bonobo-like and yeast-like cytochrome c, plus made-up pairs with gaps at both ends
const HUMAN_CYCS = 'MGDVEKGKKIFIMKCSQCHTVEKGGKHKTGPNLHGLFGRKTGQAPGYSYTAANKNKGIIWGEDTLMEYLENPKKYIPGTKMIFVGIKKKEERADLIAYLKKATNE';
const YEAST_CYC1 = 'MTEFKAGSAKKGATLFKTRCLQCHTVEKGGPHKVGPNLHGIFGRHSGQAEGYSYTDANIKKNVLWDENNMSEYLTNPKKYIPGTKMAFGGLKKEKDRNDLITYLKKACE';
const rng = (seed: number) => (): number => { seed = (seed * 1103515245 + 12345) % 2 ** 31; return seed / 2 ** 31; };

test('the browser table is BLOSUM62', () => {
  assert.equal(pairScore('W', 'W'), 11);
  assert.equal(pairScore('L', 'I'), 2);
  assert.equal(pairScore('C', 'E'), -4);
  assert.equal(pairScore('X', 'A'), -1);
  for (const a of 'ARNDCQEGHILKMFPSTWYV') for (const b of 'ARNDCQEGHILKMFPSTWYV') assert.equal(pairScore(a, b), pairScore(b, a));
});

test('same alignment as evo, on real and made-up proteins', () => {
  assert.ok(fs.existsSync(EVO), `missing ${EVO}: build it first`);
  const r = rng(42), letters = 'ARNDCQEGHILKMFPSTWYV';
  const pairs: [string, string][] = [[HUMAN_CYCS, YEAST_CYC1], [HUMAN_CYCS, HUMAN_CYCS], [YEAST_CYC1, HUMAN_CYCS.slice(20, 90)], ['WWWWWWWW', 'WWWWAAWWWW'], ['MKV', 'PPP']];
  for (let k = 0; k < 25; k++) {
    const a = Array.from({ length: 30 + Math.floor(r() * 150) }, () => letters.charAt(Math.floor(r() * 20))).join('');
    let b = '';
    for (const c of a) { const x = r(); b += x < 0.05 ? '' : x < 0.1 ? c + letters.charAt(Math.floor(r() * 20)) : x < 0.3 ? letters.charAt(Math.floor(r() * 20)) : c; }
    pairs.push([a, b]);
  }
  for (const [a, b] of pairs) assert.deepEqual(align(a, b), evo(a, b), `${a} / ${b}`);
});

test('cytochrome c: human and yeast', () => {
  const al = align(HUMAN_CYCS, YEAST_CYC1);
  assert.ok(al.identical / al.columns > 0.55 && al.identical / al.columns < 0.7, `${al.identical}/${al.columns}`);
  assert.equal(al.rows[0].replace(/-/g, ''), HUMAN_CYCS.slice(al.a[0], al.a[1]));
  assert.equal(al.rows[1].replace(/-/g, ''), YEAST_CYC1.slice(al.b[0], al.b[1]));
});
