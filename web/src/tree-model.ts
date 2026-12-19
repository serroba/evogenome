// Times in millions of years. A step is a fork, not a fixed number of years.
import { relatives } from './life-model.ts';
import { branches } from './lineages.ts';

export const species = ['human', ...relatives, 'pine', 'archaeon'] as const;
export type Species = typeof species[number];
export const names: Record<Species, string> = {
  mouse: 'House mouse', zebrafish: 'Zebrafish', pine: 'Shortleaf pine', archaeon: 'Vent archaeon',
  human: 'Human', bonobo: 'Bonobo', honeybee: 'Honey bee', fireant: 'Fire ant', fly: 'Fruit fly',
  monarch: 'Monarch butterfly', housespider: 'House spider', yeast: 'Baker’s yeast', arabidopsis: 'Thale cress', ecoli: 'E. coli',
};

interface Fork {
  age: number; members: readonly Species[]; title: string; story: string;
  url: string; study: string; range: string;
}
const apes = ['human', 'bonobo'] as const;
const stingers = ['honeybee', 'fireant'] as const;
const mecopterida = ['fly', 'monarch'] as const;
const insects = [...stingers, ...mecopterida] as const;
const arthropods = [...insects, 'housespider'] as const;
const mammals = [...apes, 'mouse'] as const;
const vertebrates = [...mammals, 'zebrafish'] as const;
const animals = [...vertebrates, ...arthropods] as const;
const plants = ['pine', 'arabidopsis'] as const;
const eukaryotes = [...plants, ...animals, 'yeast'] as const;
// Formicidae–Apoidea, Supplementary Data 6, node 31 on topology C.
const antStudy = { age: 109, range: '98.5–120.9 million', study: 'Blaimer and colleagues, 2023',
  url: 'https://doi.org/10.1038/s41467-023-36868-4' };
const insectStudy = { study: 'Wang and colleagues, 2016', url: 'https://doi.org/10.1038/srep38939' };

export const forks: readonly Fork[] = [
  { ...branches.bonobo, age: 6, members: apes, title: 'Humans and bonobos meet' },
  { ...branches.mouse, age: 89, members: mammals, title: 'The mouse joins our branch' },
  { ...antStudy, members: stingers, title: 'Ants and bees share a branch',
    story: 'A fire ant is closer to a honey bee than a honey bee is to a butterfly. Follow their two lines back to a wasp-like ancestor.' },
  { ...insectStudy, age: 313, range: '292–344 million', members: mecopterida, title: 'The fly meets the butterfly',
    story: 'A monarch visits flowers alongside bees. Yet if you trace its family tree backwards, it meets the branch of the tiny fruit fly first.' },
  { age: 327, range: '296–356 million', members: plants, title: 'Two ways to make seeds',
    study: 'Smith and colleagues, 2010', url: 'https://doi.org/10.1073/pnas.1001225107',
    story: 'The pine carries seeds on cone scales. Thale cress makes seeds inside a fruit. Their shared ancestor already belonged to the family of seed plants.' },
  { ...insectStudy, age: 354, range: '329–378 million', members: insects, title: 'All four insect paths meet',
    story: 'These four insects all go through a complete transformation. Each starts as an egg, hatches as a larva and changes into an adult inside a pupa.' },
  { ...branches.zebrafish, age: 427, members: vertebrates, title: 'We meet the zebrafish in water' },
  { age: 546, range: '536–551 million', study: 'Lozano-Fernandez and colleagues, 2020',
    url: 'https://doi.org/10.3389/fgene.2020.00182', members: arthropods, title: 'The spider joins the insects',
    story: 'Eight legs or six? Both designs have joints and a hard outer covering. The spider’s branch parted from the one leading to insects long before the four insects here went separate ways.' },
  { ...branches.fly, age: 634, members: animals, title: 'Nine animal paths become one' },
  { ...branches.yeast, age: 1080, members: [...animals, 'yeast'], title: 'Our branch meets baker’s yeast' },
  { ...branches.arabidopsis, age: 1610, members: eukaryotes, title: 'The plants join our branch',
    story: 'Plants, fungi and animals all have cells with a nucleus. Trace these branches back and they meet in a microscopic ancestor.' },
  { age: 3770, range: '3.50–4.08 billion', members: [...eukaryotes, 'archaeon'], title: 'A deep link to archaea',
    study: 'Zhang and colleagues, 2025', url: 'https://doi.org/10.1038/s41586-025-08955-7',
    story: 'The cell that gave rise to our branch was related to archaea. Our mitochondria came from bacteria. This very uncertain date uses relatives of the vent microbe as a guide (Supplementary Fig. 17, node 3).' },
  { ...branches.ecoli, age: 4200, members: species, title: 'One ancestor for all fourteen' },
];

export function meeting(a: Species, b: Species): number {
  return a === b ? 0 : 1 + forks.findIndex(f => f.members.includes(a) && f.members.includes(b));
}

export function ageAt(step: number): number {
  const value = Math.min(forks.length, Math.max(0, step)), i = Math.floor(value);
  const from = forks[i - 1]?.age ?? 0, to = forks[i]?.age ?? from;
  return from + (to - from) * (value - i);
}

export function lineages(step: number): number {
  return species.length - Math.floor(Math.min(forks.length, Math.max(0, step)));
}

export function dateAt(step: number): string {
  const age = ageAt(step);
  if (age === 0) return 'Today';
  const measure = age >= 1000 ? String(Math.round(age / 10) / 100) + ' billion'
    : (age < 1 ? String(Math.max(1, Math.round(age * 1000))) + ' thousand' : String(Math.round(age)) + ' million');
  return measure + ' years ago';
}

// Species are leaves. Numbers identify shared ancestors by their slider stop.
export type NodeId = Species | number;
export const forkNames = ['Apes', 'Mammals', 'Ants & bees', 'Flies & butterflies', 'Seed plants', 'Four insects',
  'Vertebrates', 'Arthropods', 'Animals', 'Animals & fungi', 'Cells with a nucleus', 'Archaeal relatives', 'All fourteen'];
export function label(id: NodeId): string {
  return typeof id === 'string' ? names[id] : forkNames[id - 1] ?? '';
}
export function descendants(id: NodeId): readonly Species[] {
  return typeof id === 'string' ? [id] : forks[id - 1]?.members ?? [];
}
export function parentOf(id: NodeId): number | undefined {
  const start = typeof id === 'string' ? 0 : id;
  const group = descendants(id);
  const i = forks.findIndex((f, n) => n >= start && group.every(s => f.members.includes(s)));
  return i < 0 ? undefined : i + 1;
}
export const treeNodes: NodeId[] = [...species, ...forks.map((_, i) => i + 1)];
export function childrenOf(id: number): NodeId[] {
  return treeNodes.filter(node => parentOf(node) === id);
}
