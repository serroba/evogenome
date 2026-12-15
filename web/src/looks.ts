// "What did she look like?": the last step of Three kinds of human. A few letters linked to how people look or live
// today, read in the chimpanzee, the Altai Neandertal, the Denisovan and 2,504 living people (three/traits.json,
// `evo build traits`, issue #58). Hand-written teaching text: NOT yet reviewed by a biologist.
import type { TraitSite, Traits } from './schemas.ts';
import { guess } from './teach.ts';
import { el } from './ui.ts';

/** What a site's letter is about, in plain words, and where that comes from. */
export interface TraitText { title: string; about: string; source: string }

export const TRAIT_TEXT: Readonly<Record<string, TraitText>> = {
  eyes: {
    title: 'Blue eyes',
    about: 'A G here turns down a nearby colour gene, OCA2, in the iris. It is the main reason for blue eyes today, though other letters add to it.',
    source: 'Eiberg et al. 2008; Sturm et al. 2008',
  },
  skin1: {
    title: 'Lighter skin (1)',
    about: 'An A here changes one building block of a protein in the cells that make skin colour, and makes skin lighter. It became common in Europe only in roughly the last 10,000 years.',
    source: 'Lamason et al. 2005',
  },
  skin2: {
    title: 'Lighter skin (2)',
    about: 'A G here changes one building block of another pigment protein, and makes skin and hair lighter. It too is common mainly in Europe.',
    source: 'Graf et al. 2005',
  },
  red: {
    title: 'Red hair',
    about: 'A G here changes building block 307 of MC1R, the red-hair gene. It was found in two Neandertals from Spain and Italy, and in the lab their version of the protein worked less well, as the red-hair versions of today do. It has never been seen in a living person.',
    source: 'Lalueza-Fox et al. 2007',
  },
  milk: {
    title: 'Milk as an adult',
    about: 'An A here keeps the lactase gene switched on after childhood, so adults can digest milk. It spread with dairy farming, in the last 10,000 years or so.',
    source: 'Enattah et al. 2002',
  },
  bitter: {
    title: 'Tasting bitterness',
    about: 'A G here is one of three letters that together make the tasting form of a bitter-taste receptor. People with it find some greens, such as broccoli, more bitter.',
    source: 'Kim et al. 2003; in Neandertals from Spain, Lalueza-Fox et al. 2009',
  },
};

export const CONTINENT_NAMES: readonly (readonly [string, string])[] = [
  ['AFR', 'Africa'], ['AMR', 'the Americas'], ['EAS', 'East Asia'], ['EUR', 'Europe'], ['SAS', 'South Asia'],
];

/** The letters of a short run of DNA letters, one by one (plain ASCII, so code units are letters). */
const chars = (s: string): string[] => Array.from({ length: s.length }, (_, i) => s.charAt(i));

/** How many of the two letters are `letter`. */
export function copies(letters: string, letter: string): number {
  return chars(letters).filter((c) => c === letter).length;
}

/** A share of living people's copies, in words: none, under 1%, or a whole percentage. */
export function share(x: number): string {
  if (x <= 0) return 'none';
  if (x < 0.01) return 'under 1%';
  return `${String(Math.round(x * 100))}%`;
}

/** One genome's letters at a site, in words. */
function said(name: string, call: TraitSite['archaic'][string] | undefined, letter: string): string {
  if (!call) return `${name}: could not be read here.`;
  const n = copies(call.letters, letter), unsure = call.sure ? '' : ' (an unsure reading)';
  return `${name}: ${n === 0 ? 'no copy' : n === 1 ? 'one copy' : 'two copies'}${unsure}.`;
}

/** What the letters at a site say: who carries the trait's letter, and whether it is the older or the newer one. */
export function verdict(s: TraitSite): string {
  const age = s.chimp === null ? '' : s.chimp === s.letter
    ? ` ${s.letter} is the older letter: the chimpanzee has it too.`
    : ` ${s.letter} is the newer letter: the chimpanzee has ${s.chimp}.`;
  return `${said('The Neandertal', s.archaic['Altai'], s.letter)} ${said('The Denisovan', s.archaic['Denisova'], s.letter)}${age}`;
}

/** The question before the letters, with what each answer gets back. */
export function eyeQuestion(picked: () => void = () => undefined): HTMLElement {
  return guess('What colour were the Altai Neandertal\'s eyes, do you think?', [
    { label: 'Blue', reply: 'Not likely. She does not carry the letter behind most blue eyes today; that letter appeared in our own ancestors, probably long after the Neandertals were gone.' },
    { label: 'Most likely brown', right: true, reply: 'That is the best guess. She carries the older letter at the main blue-eye spot, as the chimpanzee does. But eye colour depends on many letters, so DNA cannot say for sure.' },
    { label: 'Green', reply: 'There is no clue for green. Green eyes come from a mix of letters that are hard to read even in living people.' },
  ], picked);
}

/** One card per site: what the letter does, who carries it, how common it is today. */
export function traitCards(t: Traits): HTMLElement {
  return el('div', { class: 'traits' }, t.sites.map((s) => {
    const text = TRAIT_TEXT[s.id] ?? { title: s.gene, about: '', source: '' };
    const call = (who: string): string => s.archaic[who]?.letters ?? '··';
    const letters = (name: string, ls: string): HTMLElement => el('span', { class: 'who' }, el('b', {}, name),
      chars(ls).map((c) => el('span', { class: c === s.letter ? `base ${c} mut` : `base ${c}` }, c)));
    return el('section', { class: 'trait genecard' },
      el('h3', {}, text.title, ' ', el('span', { class: 'fine' }, `${s.gene}${s.rsid === null ? '' : `, ${s.rsid}`}`)),
      el('p', {}, text.about),
      el('p', { class: 'letters' },
        letters('Chimpanzee', s.chimp ?? '·'), letters('Neandertal', call('Altai')), letters('Denisovan', call('Denisova'))),
      el('p', {}, verdict(s)),
      el('div', { class: 'today' },
        el('p', {}, `Living people's copies with ${s.letter}: ${share(s.people['ALL'] ?? 0)} of all.`),
        el('ul', { class: 'bars' }, CONTINENT_NAMES.map(([k, name]) => {
          const x = s.people[k] ?? 0;
          return el('li', {}, el('span', { class: 'name' }, name),
            el('span', { class: 'bar' }, el('span', { style: `width:${(x * 100).toFixed(1)}%` })), el('span', { class: 'num' }, share(x)));
        }))),
      el('p', { class: 'fine' }, `Source: ${text.source}.`));
  }));
}
