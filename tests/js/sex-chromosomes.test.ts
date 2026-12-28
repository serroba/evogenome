// The X and Y tab: who is in the public file, who must not be, and what the page says about the numbers.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parse } from '../../web/src/check.ts';
import { sexChromosomesSchema, type SexChromosomes, type SexPair } from '../../web/src/schemas.ts';
import { apart, closest, finding, LIVING, peopleIn, rowsFor, sexEvidence, type Person, type Which } from '../../web/src/sex-chromosomes.ts';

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
const says = (id: string, which: Which): ReturnType<typeof finding> => finding(data, which, someone(id));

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
  assert.ok(apart(pair('X', 'altai', 'denisova3')) < apart(pair('X', 'altai', LIVING)));
  assert.ok(apart(pair('X', 'altai', 'vindija')) < apart(pair('X', 'altai', 'denisova3')));
  // Y: a Neandertal's is closer to ours, and the Denisovans' stand apart (Petr et al. 2020)
  const near = apart(pair('Y', 'mezmaiskaya2', LIVING)), far = apart(pair('Y', 'mezmaiskaya2', 'denisova8'));
  assert.ok(near < 0.75 * far, `${String(near)} and ${String(far)}`);
  assert.ok(apart(pair('Y', 'ustishim', LIVING)) < near);
  // every trio, however few letters it rests on, agrees by a wide margin
  assert.equal(data.chromosomes.Y.shared.length, 6);
  for (const s of data.chromosomes.Y.shared) {
    assert.ok(s.living_neandertal > 1.5 * Math.max(s.neandertal_denisovan, s.living_denisovan), JSON.stringify(s));
  }
  for (const s of data.chromosomes.X.shared) {
    assert.ok(s.neandertal_denisovan > 2 * Math.max(s.living_neandertal, s.living_denisovan), JSON.stringify(s));
  }
});

test('a badly damaged Y still lands among its own group', () => {
  // Counting every different letter puts Spy 94a far from everyone; leaving out what damage can fake does not.
  assert.equal(rowsFor(data, 'Y', 'spy94a')[0]?.person.id, 'mezmaiskaya2');
  assert.ok(pair('Y', 'spy94a', 'mezmaiskaya2').per_1000 > 2 * pair('Y', 'mezmaiskaya2', LIVING).per_1000);
  for (const [a, b] of [['denisova4', 'denisova8'], ['denisova8', 'denisova4'], ['sidron1253', 'mezmaiskaya2']] as const) {
    assert.equal(rowsFor(data, 'Y', a)[0]?.person.id, b);
  }
});

test('the page says what the numbers say', () => {
  assert.equal(says('altai', 'X').title, 'Her X is closer to a Denisovan’s than to ours');
  assert.equal(says('denisova3', 'X').title, 'Her X is closer to a Neandertal’s than to ours');
  assert.match(says('denisova3', 'X').evidence ?? '', /^The clue: she and a Neandertal share about 14,\d{3} changes that people today lack\. No other two share more than 5,\d{3}\.$/);
  assert.equal(says('ustishim', 'X').title, 'His X is about as far from a Neandertal’s as from a Denisovan’s');
  assert.equal(says(LIVING, 'Y').title, 'Our Y is closer to a Neandertal’s than to a Denisovan’s');
  for (const man of ['mezmaiskaya2', 'spy94a', 'sidron1253']) assert.equal(says(man, 'Y').title, 'His Y is closer to ours than to a Denisovan’s');
  assert.equal(says('mezmaiskaya2', 'Y').evidence, 'The clue: he and men today share about 620 changes that a Denisovan lacks. No other two share more than 26.');
  assert.match(says('mezmaiskaya2', 'Y').text, /passed a Y to Neandertals/);
  for (const man of ['denisova4', 'denisova8']) assert.equal(says(man, 'Y').title, 'His Y is about as far from ours as from a Neandertal’s');
  assert.match(says('denisova8', 'Y').evidence ?? '', /^The clue: men today and a Neandertal share about 620 changes that he lacks\./);
  assert.equal(says('altai', 'Y').title, 'She had no Y');
  assert.equal(says('mezmaiskaya2', 'X').title, 'His X is not read here');
});

test('few letters are marked, and too few or an unclear result make no claim', () => {
  const rows = rowsFor(data, 'Y', 'sidron1253');
  assert.deepEqual(rows.map((r) => r.apart), rows.map((r) => r.apart).sort((x, y) => x - y));
  assert.deepEqual(rows.filter((r) => r.few).map((r) => r.person.id).sort(), ['denisova4', 'spy94a']);
  assert.deepEqual(rowsFor(data, 'Y', 'nobody'), []);
  const p = someone('mezmaiskaya2');
  const withY = (change: Partial<SexChromosomes['chromosomes']['Y']>): SexChromosomes => ({ ...data, chromosomes: { ...data.chromosomes, Y: { ...data.chromosomes.Y, ...change } } });
  const trio = data.chromosomes.Y.shared.find((s) => s.neandertal === p.id);
  assert.ok(trio);
  const thin = withY({ shared: [{ ...trio, compared: 10 }] }), unclear = withY({ shared: [{ ...trio, living_neandertal: 1.5 * trio.living_denisovan }] });
  for (const d of [thin, unclear]) {
    assert.equal(closest(d, 'Y', p), null);
    assert.equal(finding(d, 'Y', p).title, 'His Y, letter by letter');
  }
  assert.equal(finding(withY({ pairs: [] }), 'Y', p).title, 'His Y is not read here');
});
