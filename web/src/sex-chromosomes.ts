// Who had two X chromosomes and who had an X and a Y, and how far apart two people's copies are.
// The numbers come from `evo build sex-chromosomes`. The site carries the public file; the full one, when the
// genome store is there, may also hold people whose data asks others to wait before publishing.
import { parse } from './check.ts';
import { optionalJson } from './data.ts';
import type { Human } from './human-atlas.ts';
import { sexChromosomesSchema, type SexChromosomes, type SexPair } from './schemas.ts';
import { asset, el, fmt, publicPreview, put } from './ui.ts';

export type Which = 'X' | 'Y';
export const LIVING = 'living';
const groups: readonly Human[] = ['human', 'neandertal', 'denisovan'];
const groupNames = { human: 'Homo sapiens', neandertal: 'Neandertals', denisovan: 'Denisovans' };
/** Under this many letters, a handful of changes moves the result. */
const FEW = 100_000;

const places: Readonly<Record<string, readonly [name: string, place: string]>> = {
  living: ['People today', 'Averages only, never one person'],
  ustishim: ['Ust’-Ishim', 'Western Siberia, about 45,000 years ago'],
  altai: ['Altai', 'Denisova Cave, Siberia'],
  vindija: ['Vindija 33.19', 'Vindija Cave, Croatia'],
  mezmaiskaya2: ['Mezmaiskaya 2', 'Mezmaiskaya Cave, Russia'],
  spy94a: ['Spy 94a', 'Spy Cave, Belgium'],
  sidron1253: ['El Sidrón 1253', 'El Sidrón Cave, Spain'],
  denisova3: ['Denisova 3', 'Denisova Cave, Siberia'],
  denisova4: ['Denisova 4', 'Denisova Cave, Siberia'],
  denisova8: ['Denisova 8', 'Denisova Cave, Siberia'],
  denisova25: ['Denisova 25', 'Denisova Cave, Siberia · not on the public site'],
};

export interface Person { id: string; group: Human; male: boolean | null; name: string; place: string }
export interface Row { person: Person; per1000: number; compared: number; few: boolean }

const isHuman = (g: string): g is Human => (groups as readonly string[]).includes(g);

/** Everyone in the file, living people first, in the order of the groups. */
export function peopleIn(d: SexChromosomes): Person[] {
  const named = (id: string): { name: string; place: string } => ({ name: places[id]?.[0] ?? id, place: places[id]?.[1] ?? '' });
  const all = d.people.flatMap((p): Person[] => (isHuman(p.group) ? [{ id: p.id, group: p.group, male: p.sex === 'male', ...named(p.id) }] : []));
  return groups.flatMap((g) => [...(g === 'human' ? [{ id: LIVING, group: g, male: null, ...named(LIVING) }] : []), ...all.filter((p) => p.group === g)]);
}

/** Everyone `id` can be compared with on one chromosome, the most alike first. */
export function rowsFor(d: SexChromosomes, which: Which, id: string): Row[] {
  const people = new Map(peopleIn(d).map((p) => [p.id, p]));
  const row = (p: SexPair): Row[] => {
    const other = p.a === id ? p.b : p.b === id ? p.a : null, person = other === null ? undefined : people.get(other);
    return person ? [{ person, per1000: p.per_1000, compared: p.compared, few: p.compared < FEW }] : [];
  };
  return d.chromosomes[which].pairs.flatMap(row).sort((x, y) => x.per1000 - y.per1000);
}

/** The average distance to each of the other groups, leaving out comparisons that rest on few letters. */
export function toGroups(rows: readonly Row[], own: Human): { group: Human; per1000: number }[] {
  return groups.filter((g) => g !== own).flatMap((group) => {
    const r = rows.filter((x) => x.person.group === group && !x.few);
    return r.length === 0 ? [] : [{ group, per1000: r.reduce((s, x) => s + x.per1000, 0) / r.length }];
  }).sort((x, y) => x.per1000 - y.per1000);
}

const whose = { human: 'ours', neandertal: 'a Neandertal’s', denisovan: 'a Denisovan’s' };

/** What the comparison says, worked out from the numbers on screen. */
export function finding(p: Person, which: Which, rows: readonly Row[]): { title: string; text: string } {
  const his = p.male === null ? 'Our' : p.male ? 'His' : 'Her';
  if (which === 'Y' && p.male === false) {
    return { title: 'She had no Y', text: 'Women usually have two X chromosomes, and men an X and a Y. A Y passes from father to son, so her bones cannot tell us about it. Pick someone marked XY.' };
  }
  if (rows.length === 0) {
    return { title: `${his} ${which} is not read here`, text: which === 'X' ? 'Little DNA survives in most old bones. Researchers fished out pieces of his Y, and that is the part we compare. Try the Y.' : 'Too few letters of this Y could be read to compare it with anybody.' };
  }
  const [near, far] = toGroups(rows, p.group);
  if (!near || !far) return { title: `${his} ${which}, letter by letter`, text: 'A shorter bar means fewer different letters, so a more recent shared ancestor.' };
  if (far.per1000 < near.per1000 * 1.1) {
    return { title: `${his} ${which} is about as far from both`, text: `The two other groups differ from it by nearly the same amount, as expected when they share a more recent ancestor with each other.` };
  }
  const title = `${his} ${which} is closer to ${whose[near.group]} than to ${whose[far.group]}`;
  const sisters = p.group !== 'human' && near.group !== 'human';
  const text = sisters
    ? 'That fits the rest of the genome. Neandertals and Denisovans are sister lineages, and share a more recent ancestor with each other than either does with us.'
    : which === 'Y' && p.group !== 'denisovan'
      ? 'The rest of the genome says something else: there, Neandertals and Denisovans are the closest pair. Researchers think early relatives of ours passed a Y to Neandertals, and it replaced the older one.'
      : 'The rest of the genome says something else: there, Neandertals and Denisovans are the closest pair.';
  return { title, text };
}

/** How the X itself shows a person's sex: two copies differ at thousands of letters, one copy at almost none. */
export function sexEvidence(d: SexChromosomes, p: Person): string | null {
  const two = d.chromosomes.X.read[p.id]?.two_letters;
  if (two === undefined || p.male === null) return null;
  return p.male
    ? `How we know he was a man: he had one X, so almost no letter should look double. Only ${fmt(two)} do, and those are reading errors.`
    : `How we know she was a woman: she had two X copies, and they differ at ${fmt(two)} letters. A man has only one.`;
}

async function load(): Promise<SexChromosomes> {
  const all = publicPreview ? null : await optionalJson('sex-chromosomes.json', sexChromosomesSchema);
  if (all !== null) return all;
  const response = await fetch(asset('sex-chromosomes.json'));
  if (!response.ok) throw new Error('Missing sex-chromosomes.json');
  return parse(sexChromosomesSchema, await response.json(), 'sex-chromosomes.json');
}

const sexOf = (p: Person): string => (p.male === null ? 'XX, XY' : p.male ? 'XY' : 'XX');

function explore(d: SexChromosomes, start: Human, q: URLSearchParams, save: () => void): HTMLElement {
  const people = peopleIn(d);
  const chart = el('div', { class: 'sex-rows' }), caption = el('div', { class: 'atlas-caption', 'aria-live': 'polite' });
  const chips = people.map((p) => el('button', { type: 'button', class: p.group, onclick: () => { person = p; draw(); } },
    el('span', {}, p.name), el('b', { 'aria-label': p.male === null ? 'women and men' : p.male ? 'a man' : 'a woman' }, sexOf(p))));
  const which = (['X', 'Y'] as const).map((c) => ({ c, button: el('button', { type: 'button', onclick: () => { chromosome = c; draw(); } }, `Compare the ${c}`) }));
  // Start on a man of the group being looked at, so that both chromosomes have something to say.
  const first = people.find((p) => p.male === true && p.group === start && rowsFor(d, 'Y', p.id).some((r) => !r.few));
  let person = people.find((p) => p.id === q.get('person')) ?? first ?? people[0];
  let chromosome: Which = q.get('chr') === 'X' ? 'X' : 'Y';

  function draw(): void {
    if (!person) return;
    const p = person, rows = rowsFor(d, chromosome, p.id), others = rows.filter((r) => r.person.id !== p.id || p.id === LIVING);
    // One scale for the whole chromosome, so bars keep their length from person to person.
    const longest = Math.max(0.001, ...d.chromosomes[chromosome].pairs.filter((x) => x.compared >= FEW).map((x) => x.per_1000));
    chips.forEach((chip, i) => { chip.setAttribute('aria-pressed', String(people[i] === p)); });
    which.forEach((w) => { w.button.setAttribute('aria-pressed', String(w.c === chromosome)); });
    put(chart, others.length === 0 ? null : el('p', {}, `Different letters in every 1,000 on the ${chromosome}`), others.map((r) =>
      el('div', { class: 'sex-row ' + r.person.group + (r.few ? ' few' : '') },
        el('span', {}, r.person.id === LIVING && p.id === LIVING ? 'Two people today' : r.person.name),
        el('strong', {}, r.per1000.toFixed(2)),
        el('i', { style: `width:${String(Math.min(100, 100 * r.per1000 / longest))}%` }),
        el('small', {}, (r.few ? 'Only ' : '') + fmt(r.compared) + ' letters compared'))));
    const f = finding(p, chromosome, others), read = d.chromosomes[chromosome].read[p.id], evidence = sexEvidence(d, p);
    put(caption, el('h2', {}, f.title), el('p', {}, f.text),
      el('p', { class: 'sex-who' }, el('strong', {}, p.name), ' · ' + p.place, read && read.letters > 0 ? ` · ${fmt(read.letters)} letters of the ${chromosome} read` : ''),
      chromosome === 'X' && evidence !== null ? el('p', { class: 'sex-who' }, evidence) : null,
      chromosome === 'Y' ? el('a', { href: 'https://doi.org/10.1126/science.abb6460' }, 'The Y study ↗') : null,
      el('a', { href: asset('sex-chromosome-sources.md') }, 'How we compared them ↗'));
    q.set('person', p.id); q.set('chr', chromosome); save();
  }
  const panel = el('div', { class: 'atlas-panel sex-view' },
    el('div', { class: 'atlas-night' }, el('strong', {}, 'Who had an X and a Y?'),
      groups.map((g) => el('div', { class: 'sex-group', role: 'group', 'aria-label': groupNames[g] }, el('span', { class: g }, groupNames[g]),
        el('div', {}, chips.filter((_, i) => people[i]?.group === g)))),
      el('div', { class: 'orbit-tools', role: 'group', 'aria-label': 'Chromosome' }, which.map((w) => w.button)), chart),
    caption, el('p', { class: 'fine' }, 'XX marks a woman, XY a man, read from their DNA. A shorter bar means more alike. Ancient DNA is damaged and patchy, so small gaps between bars mean little.'));
  draw();
  return panel;
}

/** The tab "X and Y" of the human family. */
export function sexChromosomes(a: Human, b: Human, q: URLSearchParams, save: () => void): HTMLElement {
  const host = el('div', {}, el('p', { role: 'status' }, 'Loading the X and the Y…'));
  q.set('view', 'xy');
  void load().then((d) => { put(host, explore(d, a === 'human' ? b : a, q, save)); },
    () => { put(host, el('p', { role: 'status' }, 'The X and Y comparison could not be loaded. The other tabs still work.')); });
  return host;
}
