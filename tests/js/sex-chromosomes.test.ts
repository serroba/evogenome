// The X and Y tab: who is in the public file, who must not be, and what the page says about the numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parse } from '../../web/src/check.ts';
import { sexChromosomesSchema, type SexPair } from '../../web/src/schemas.ts';
import { finding, LIVING, peopleIn, rowsFor, sexEvidence, toGroups, type Person, type Which } from '../../web/src/sex-chromosomes.ts';

const text = fs.readFileSync(new URL('../../web/sex-chromosomes.json', import.meta.url), 'utf8');
const data = parse(sexChromosomesSchema, JSON.parse(text), 'web/sex-chromosomes.json');
const people = peopleIn(data);
const someone = (id: string): Person => {
  const p = people.find((x) => x.id === id);
  assert.ok(p, `${id} is missing`);
  return p;
};
const pair = (which: Which, a: string, b: string): SexPair => {
  const p = data.chromosomes[which].pairs.find((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a));
  assert.ok(p, `no ${a} and ${b} on the ${which}`);
  return p;
};
const says = (id: string, which: Which): { title: string; text: string } => {
  const p = someone(id);
  return finding(p, which, rowsFor(data, which, id).filter((r) => r.person.id !== id || id === LIVING));
};

test('the public file holds nothing from Denisova 25, whose data asks others to wait', () => {
  assert.doesNotMatch(text, /denisova[ _]?25|den25/i);
});

test('living people appear only as an average, without sample names', () => {
  assert.doesNotMatch(text, /full_S_|\bS_[A-Z]|\b(?:HG|NA)\d{5}\b/);
  assert.ok((data.chromosomes.Y.living_men ?? 0) >= 10);
  assert.deepEqual(people.filter((p) => p.male === null).map((p) => p.id), [LIVING]);
});

test('both sexes are there, in every group that has them', () => {
  const sexes = (group: string): string => people.filter((p) => p.group === group && p.male !== null).map((p) => `${p.id} ${p.male === true ? 'XY' : 'XX'}`).join(', ');
  assert.equal(sexes('human'), 'ustishim XY');
  assert.equal(sexes('neandertal'), 'altai XX, vindija XX, mezmaiskaya2 XY, spy94a XY, sidron1253 XY');
  assert.equal(sexes('denisovan'), 'denisova3 XX, denisova4 XY, denisova8 XY');
  for (const p of people) assert.ok(p.name !== p.id && p.place !== '', `${p.id} has no name or place`);
});

test('on the X, a woman’s two copies differ at many letters and a man’s hardly ever', () => {
  const share = (id: string): number => {
    const r = data.chromosomes.X.read[id];
    assert.ok(r?.two_letters !== undefined, `${id}: no X`);
    return r.two_letters / r.letters;
  };
  for (const woman of ['altai', 'vindija', 'denisova3']) assert.ok(share(woman) > 2 * share('ustishim'), `${woman}: ${String(share(woman))}, Ust’-Ishim ${String(share('ustishim'))}`);
});

test('the page shows the evidence for each person’s sex, where the X was read', () => {
  assert.match(sexEvidence(data, someone('altai')) ?? '', /she was a woman.*differ at [78],\d{3} letters/);
  assert.match(sexEvidence(data, someone('ustishim')) ?? '', /he was a man.*Only \d{3} do/);
  assert.equal(sexEvidence(data, someone(LIVING)), null);
  assert.equal(sexEvidence(data, someone('mezmaiskaya2')), null);
});

test('the X and the Y tell different stories, as published', () => {
  // X: Neandertals and Denisovans are the closest pair
  assert.ok(pair('X', 'altai', 'denisova3').per_1000 < pair('X', 'altai', LIVING).per_1000);
  assert.ok(pair('X', 'altai', 'vindija').per_1000 < pair('X', 'altai', 'denisova3').per_1000);
  // Y: a Neandertal's is closer to ours, and the Denisovans' stand apart (Petr et al. 2020)
  const near = pair('Y', 'mezmaiskaya2', LIVING).per_1000, far = pair('Y', 'mezmaiskaya2', 'denisova8').per_1000;
  assert.ok(near < 0.75 * far, `${String(near)} and ${String(far)}`);
  assert.ok(pair('Y', 'ustishim', LIVING).per_1000 < near);
  for (const s of data.chromosomes.Y.shared.filter((x) => x.compared > 100_000)) {
    assert.ok(s.living_neandertal > s.neandertal_denisovan && s.living_neandertal > s.living_denisovan, JSON.stringify(s));
  }
});

test('the page says what the numbers say', () => {
  assert.equal(says('altai', 'X').title, 'Her X is closer to a Denisovan’s than to ours');
  assert.equal(says('denisova3', 'X').title, 'Her X is closer to a Neandertal’s than to ours');
  assert.equal(says('mezmaiskaya2', 'Y').title, 'His Y is closer to ours than to a Denisovan’s');
  assert.match(says('mezmaiskaya2', 'Y').text, /passed a Y to Neandertals/);
  assert.equal(says('altai', 'Y').title, 'She had no Y');
  assert.equal(says('mezmaiskaya2', 'X').title, 'His X is not read here');
  assert.match(says('denisova8', 'Y').title, /about as far from both|closer to/);
});

test('few letters are marked, sorted nearest first, and left out of the averages', () => {
  const rows = rowsFor(data, 'Y', 'mezmaiskaya2');
  assert.deepEqual(rows.map((r) => r.per1000), rows.map((r) => r.per1000).sort((x, y) => x - y));
  for (const r of rows) assert.equal(r.few, r.compared < 100_000);
  const p = someone('mezmaiskaya2');
  const row = { person: someone('denisova8'), per1000: 9, compared: 10, few: true };
  assert.deepEqual(toGroups([row], p.group), []);
  assert.equal(finding(p, 'Y', [row]).title, 'His Y, letter by letter');
  assert.equal(finding(p, 'Y', []).title, 'His Y is not read here');
  assert.deepEqual(rowsFor(data, 'Y', 'nobody'), []);
});
