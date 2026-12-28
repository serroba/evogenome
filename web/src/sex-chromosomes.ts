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
const FEW = 200_000;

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
export interface Row { person: Person; apart: number; compared: number; few: boolean }

/** Different letters in every 100,000, counting only the kinds of change that damage to old DNA cannot imitate. */
export const apart = (p: SexPair): number => 100_000 * p.transversions / p.compared;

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
    return person ? [{ person, apart: apart(p), compared: p.compared, few: p.compared < FEW }] : [];
  };
  return d.chromosomes[which].pairs.flatMap(row).sort((x, y) => x.apart - y.apart);
}

export interface Closest { pair: readonly [Human, Human]; third: Human; shared: number; next: number }

/**
 * Which two of the three groups share the most changes, in the best-read trio that `p` belongs to.
 * This holds up better than the distances: damage hits one old bone at a time, so it hardly ever makes two agree.
 */
export function closest(d: SexChromosomes, which: Which, p: Person): Closest | null {
  const [trio] = d.chromosomes[which].shared
    .filter((s) => s.compared >= FEW && (p.group === 'human' || s[p.group] === p.id)).sort((x, y) => y.compared - x.compared);
  if (!trio) return null;
  const pairs: Omit<Closest, 'next'>[] = [
    { pair: ['human', 'neandertal'], third: 'denisovan', shared: trio.living_neandertal },
    { pair: ['human', 'denisovan'], third: 'neandertal', shared: trio.living_denisovan },
    { pair: ['neandertal', 'denisovan'], third: 'human', shared: trio.neandertal_denisovan },
  ];
  const [first, second] = pairs.sort((x, y) => y.shared - x.shared);
  return first && second && first.shared >= 2 * second.shared ? { ...first, next: second.shared } : null;
}

const whose = { human: 'ours', neandertal: 'a Neandertal’s', denisovan: 'a Denisovan’s' };

/** What the comparison says, worked out from the numbers in the file. */
export function finding(d: SexChromosomes, which: Which, p: Person): { title: string; text: string; evidence: string | null } {
  const his = p.male === null ? 'Our' : p.male ? 'His' : 'Her';
  if (which === 'Y' && p.male === false) {
    return { title: 'She had no Y', text: 'Women usually have two X chromosomes, and men an X and a Y. A Y passes from father to son, so her bones cannot tell us about it. Pick someone marked XY.', evidence: null };
  }
  if (rowsFor(d, which, p.id).length === 0) {
    return { title: `${his} ${which} is not read here`, text: which === 'X' ? 'Little DNA survives in most old bones. Researchers fished out pieces of his Y, and that is the part we compare. Try the Y.' : 'Too few letters of this Y could be read to compare it with anybody.', evidence: null };
  }
  const c = closest(d, which, p);
  if (!c) return { title: `${his} ${which}, letter by letter`, text: 'A shorter bar means fewer different letters, so a more recent shared ancestor.', evidence: null };
  const [one, two] = c.pair[1] === p.group ? [c.pair[1], c.pair[0]] : c.pair;
  const title = c.third === p.group
    ? `${his} ${which} is about as far from ${whose[one]} as from ${whose[two]}`
    : `${his} ${which} is closer to ${whose[two]} than to ${whose[c.third]}`;
  const name = (g: Human): string => (g === 'human' ? (which === 'Y' ? 'men today' : 'people today')
    : g !== p.group ? (g === 'neandertal' ? 'a Neandertal' : 'a Denisovan') : p.male === true ? 'he' : 'she');
  return {
    title,
    text: c.third === 'human'
      ? 'That fits the rest of the genome. Neandertals and Denisovans are sister lineages, and share a more recent ancestor with each other than either does with us.'
      : 'The rest of the genome says something else: there, Neandertals and Denisovans are the closest pair.'
        + (which === 'Y' && c.third === 'denisovan' ? ' Researchers think early relatives of ours passed a Y to Neandertals, and it replaced the older one.' : ''),
    evidence: `The clue: ${name(one)} and ${name(two)} share about ${fmt(Math.round(c.shared))} changes that ${name(c.third)} ${c.third === 'human' ? 'lack' : 'lacks'}. No other two share more than ${fmt(Math.round(c.next))}.`,
  };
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
    const longest = Math.max(0.001, ...d.chromosomes[chromosome].pairs.filter((x) => x.compared >= FEW).map(apart));
    chips.forEach((chip, i) => { chip.setAttribute('aria-pressed', String(people[i] === p)); });
    which.forEach((w) => { w.button.setAttribute('aria-pressed', String(w.c === chromosome)); });
    put(chart, others.length === 0 ? null : el('p', {}, `Different letters in every 100,000 on the ${chromosome}, leaving out changes that damage can fake`), others.map((r) =>
      el('div', { class: 'sex-row ' + r.person.group + (r.few ? ' few' : '') },
        el('span', {}, r.person.id === LIVING && p.id === LIVING ? 'Two people today' : r.person.name),
        el('strong', {}, r.apart.toFixed(r.apart < 10 ? 1 : 0)),
        el('i', { style: `width:${String(Math.min(100, 100 * r.apart / longest))}%` }),
        el('small', {}, (r.few ? 'Only ' : '') + fmt(r.compared) + ' letters compared'))));
    const f = finding(d, chromosome, p), read = d.chromosomes[chromosome].read[p.id], evidence = sexEvidence(d, p);
    put(caption, el('h2', {}, f.title), f.evidence === null ? null : el('p', {}, f.evidence), el('p', {}, f.text),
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
    caption, el('p', { class: 'fine' }, 'XX marks a woman, XY a man, read from their DNA. A shorter bar means more alike. Ancient DNA is damaged and patchy, so small gaps between bars mean little. The Ys of Spy 94a, Denisova 4 and Denisova 8 rest on very little DNA: read their bars as rough.'));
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
