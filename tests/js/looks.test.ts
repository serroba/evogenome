import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copies, share, verdict, TRAIT_TEXT } from '../../web/src/looks.ts';
import type { TraitSite } from '../../web/src/schemas.ts';

const site = (over: Partial<TraitSite> = {}): TraitSite => ({
  id: 'eyes', gene: 'HERC2', rsid: 'rs12913832', chrom: '15', pos: 28365618, ref: 'A', letter: 'G', chimp: 'A',
  people: { ALL: 0.18, EUR: 0.64 },
  archaic: { Altai: { letters: 'AA', dp: 62, gq: 230, sure: true }, Denisova: { letters: 'AG', dp: 9, gq: 20, sure: false } },
  ...over,
});

test('counts the copies of a letter', () => {
  assert.equal(copies('AA', 'G'), 0);
  assert.equal(copies('AG', 'G'), 1);
  assert.equal(copies('GG', 'G'), 2);
});

test('says how common a letter is in words', () => {
  assert.equal(share(0), 'none');
  assert.equal(share(0.002), 'under 1%');
  assert.equal(share(0.6362), '64%');
});

test('says who carries the letter, how sure, and whether it is older or newer', () => {
  assert.equal(verdict(site()), 'The Neandertal: no copy. The Denisovan: one copy (an unsure reading). G is the newer letter: the chimpanzee has A.');
  assert.equal(verdict(site({ letter: 'A', archaic: { Altai: null } })), 'The Neandertal: could not be read here. The Denisovan: could not be read here. A is the older letter: the chimpanzee has it too.');
  assert.equal(verdict(site({ chimp: null, archaic: { Altai: { letters: 'GG', dp: 1, gq: 99, sure: true } } })), 'The Neandertal: two copies. The Denisovan: could not be read here.');
});

test('every site the build makes has its text', () => {
  for (const id of ['eyes', 'skin1', 'skin2', 'red', 'milk', 'bitter']) assert.ok(TRAIT_TEXT[id]?.source, id);
});
