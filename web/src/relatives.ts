// Meet the relatives: Neandertals and Denisovans, from the family tree down to single letters.
// Measured numbers come from the archaic genomes themselves (build/v0/archaic). Published numbers are labelled as such.
// Hand-written teaching text: NOT yet reviewed by a teacher or a biologist.
import { el, put, fmt, remember, hex, type Child } from './ui.ts';
import * as data from './data.ts';
import type { ArchaicGene, Coding } from './data.ts';
import * as zarr from './zarr.ts';
import { createStage, perspective, type Stage } from './gl.ts';
import { codonTable, AMINO, complement, type Group } from './genetics.ts';
import { arr, int, num, obj, parse, record, str, tuple, type Infer } from './check.ts';

type V3 = [number, number, number];
type RGB = [number, number, number];

const FOV = (30 * Math.PI) / 180;
const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const css = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
function rng(seed: number): () => number {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** How many letters of `t`, starting at `k`, differ from the word `w`. */
function mismatches(t: string, k: number, w: string): number {
  let d = 0;
  for (let j = 0; j < w.length; j++) if (t.charAt(k + j) !== w.charAt(j)) d++;
  return d;
}
/** xs[i], for indexes the code knows are in range; a wrong index is a bug, so it throws. */
function nth<T>(xs: readonly T[], i: number): T {
  const x = xs[i];
  if (x === undefined) throw new RangeError(`no item ${String(i)} of ${String(xs.length)}`);
  return x;
}

// ----- the family, as a flight back through time -----
// Time is depth: today is at z = 0 and the past runs away from the viewer, squeezed so that recent events fit.
const D = (years: number): number => 6 * Math.log10(1 + years / 10000);
// Each population is a tube through time: points [x, y, years ago], oldest first.
// Dates are published estimates with wide margins (sources by each step's text below).
type LineId = 'deep' | 'chimp' | 'early' | 'sapiens' | 'archaic' | 'nean' | 'deni';
interface Line { pts: readonly (readonly [number, number, number])[]; name?: string; fadeOld?: boolean; fadeNew?: boolean }
const LINES: Readonly<Record<LineId, Line>> = {
  deep: { pts: [[1.0, -0.6, 9e6], [1.0, -0.6, 6.5e6]], fadeOld: true },
  chimp: { pts: [[1.0, -0.6, 6.5e6], [3.0, -2.0, 3e6], [3.0, -2.0, 0]], name: 'chimpanzees' },
  early: { pts: [[1.0, -0.6, 6.5e6], [-0.8, 0.8, 650000]] },                  // our line, before the split
  sapiens: { pts: [[-0.8, 0.8, 650000], [0, 0, 300000], [0, 0, 0]], name: 'us' },
  archaic: { pts: [[-0.8, 0.8, 650000], [-2.2, 2.0, 450000]] },
  nean: { pts: [[-2.2, 2.0, 450000], [-1.5, 2.2, 250000], [-1.5, 2.2, 35000]], name: 'Neandertals', fadeNew: true },
  deni: { pts: [[-2.2, 2.0, 450000], [-3.1, 3.0, 250000], [-3.1, 3.0, 35000]], name: 'Denisovans', fadeNew: true },
};
const LINE_IDS: readonly LineId[] = ['deep', 'chimp', 'early', 'sapiens', 'archaic', 'nean', 'deni'];   // drawing order
// Interbreeding: DNA flowing from one tube into another.
interface Strand { from: LineId; fy: number; to: LineId; ty: number; lift: number; id?: string }
const STRANDS: readonly Strand[] = [
  { from: 'nean', fy: 52000, to: 'sapiens', ty: 45000, lift: 0.5 },
  { from: 'deni', fy: 50000, to: 'sapiens', ty: 44000, lift: -0.5 },
  { from: 'nean', fy: 92000, to: 'deni', ty: 88000, lift: 0.5, id: 'denny' },
];
// Remains whose DNA has been read. `at` is a line id or 'denny' (the middle of that strand).
interface Remains { at: LineId | 'denny'; years: number; text: string; stop: number }
const REMAINS: readonly Remains[] = [
  { at: 'sapiens', years: 45000, text: 'Ranis and Zlatý kůň', stop: 1 },
  { at: 'denny', years: 90000, text: 'Denny', stop: 2 },
  { at: 'nean', years: 120000, text: 'the Altai woman', stop: 3 },
  { at: 'deni', years: 65000, text: 'the finger bone', stop: 3 },
  { at: 'nean', years: 430000, text: 'Sima de los Huesos', stop: 4 },
];
const RING = { x: -0.4, y: 0.6, r: 3.3 };

interface StepText { name: string; sub: string; see: string; whyTitle?: string; why: string; try: string }
type TimeStep = StepText & { kind: 'time'; years: number };
type Step = TimeStep | (StepText & { kind: 'side'; years: number }) | (StepText & { kind: 'count' | 'align' | 'fusion' | 'wall' | 'gene' | 'map' });
type Kind = Step['kind'];
/** How far each kind of step rocks from side to side, in radians. */
const SWAY: Record<Kind, number> = { gene: 0, fusion: 0, time: 0.12, side: 0.12, count: 0.12, align: 0.12, wall: 0.35, map: 0.35 };

const STEPS: readonly Step[] = [
  { kind: 'time', years: 0, name: 'Today', sub: 'one kind of human',
    see: 'You are standing in the present, looking back in time. Each tube is a population: parents passing their DNA to children, generation after generation. The further away, the longer ago. '
      + 'Today there is only one tube of humans left, ours, holding every person alive. The orange tube is the chimpanzees, our closest living relatives.',
    why: 'Every living person belongs to one species, Homo sapiens: we can all have children together, and any two of us differ at only about 1 DNA letter in 1,000. '
      + 'For most of the human story, though, we were not alone. Each ring ahead marks a stop on the way back.',
    try: 'Drag to look around, then fly back 45,000 years.' },
  { kind: 'time', years: 45000, name: '45,000 years ago', sub: 'we meet them',
    see: 'Two more tubes run beside ours: the Neandertals (purple) and the Denisovans (blue). Neither survives today: no Neandertal remains are younger than about 40,000 years. '
      + 'The strands that cross into our tube are interbreeding: their DNA flowing into our ancestors.',
    why: 'The oldest modern human genomes from Europe, from Ranis in Germany and Zlatý kůň in Czechia, are about 45,000 years old, and already carry Neandertal DNA from mixing a few thousand years earlier (Sümer et al. 2024). '
      + 'People whose ancestors left Africa still carry it: about 2% of their DNA. People in Papua New Guinea and Australia also carry a few percent of Denisovan DNA. '
      + 'That our ancestors had children with them, whose descendants are alive today, is one of the strongest signs that they were human too.',
    try: 'Follow the strands from the purple and blue tubes into ours.' },
  { kind: 'time', years: 90000, name: '90,000 years ago', sub: 'a child of both',
    see: 'The short strand between the purple and the blue tube is one person: Denny, a girl who lived about 90,000 years ago. Her mother was a Neandertal and her father a Denisovan.',
    why: 'She is known from a single fragment of bone from Denisova Cave in Siberia, too broken to tell what kind of human it came from. Its DNA told: for almost every chromosome, one copy is Neandertal and the other Denisovan, '
      + 'which only happens in a first-generation child (Slon et al. 2018).',
    try: 'Drag sideways to see the strand cross from one tube to the other.' },
  { kind: 'time', years: 120000, name: '120,000 years ago', sub: 'the Altai woman',
    see: 'On the purple tube: the Neandertal woman whose genome you will read in this chapter. On the blue tube, a little nearer to today, the finger bone of a Denisovan girl.',
    why: 'Both were found in Denisova Cave in the Altai Mountains of Siberia, where the cold helped their DNA survive. The finger bone, smaller than a fingernail, held so much DNA that a genome was read from it in 2010. '
      + 'It revealed the Denisovans: a group of humans no one had known from their bones.',
    try: 'Next, fly back to where the purple and blue tubes meet.' },
  { kind: 'time', years: 450000, name: '450,000 years ago', sub: 'two groups part',
    see: 'Here the purple and blue tubes come together. Before this, Neandertals and Denisovans were one population.',
    why: 'In Sima de los Huesos, a pit deep in a cave in Spain, lie the bones of people who lived about 430,000 years ago. Their DNA, among the oldest human DNA ever read, already puts them on the Neandertal side (Meyer et al. 2016). '
      + 'So the two groups had parted by then: genome comparisons put the split at roughly 380,000 to 470,000 years ago (Prüfer et al. 2014).',
    try: 'Find the Sima de los Huesos people just after the split.' },
  { kind: 'time', years: 650000, name: '650,000 years ago', sub: 'our line parts from theirs',
    see: 'Further back, their shared tube joins ours. Before this point, one population was the ancestor of the Neandertals, the Denisovans and us.',
    why: 'So how do we know they were human? Neandertal skeletons have everything that defines the genus Homo: they walked upright, made tools, and had brains as large as ours. Denisovans are known mostly from their DNA. '
      + 'And both genomes sit inside the human family: they differ from ours far less than a chimpanzee\'s does, and the tree drawn from the DNA splits them from our line only about 550,000 to 765,000 years ago (Prüfer et al. 2014). '
      + 'The chimpanzees split off about ten times longer ago.',
    try: 'Keep going: the chimpanzees are much further back.' },
  { kind: 'time', years: 6.5e6, name: '6.5 million years ago', sub: 'chimpanzees',
    see: 'At the far end, the chimpanzee tube joins ours. This shared ancestor lived about 6 to 7 million years ago, and was neither a chimpanzee nor a human.',
    why: 'This date is a published estimate with wide margins, from fossils and from counting differences between genomes. Everything human, from walking upright to Neandertals, Denisovans and us, happened on our side of this split.',
    try: 'Now turn the whole family sideways.' },
  { kind: 'side', years: 0, name: 'The whole family', sub: 'seen from the side',
    see: 'The same tubes, turned sideways. Time now runs from long ago on the left to today on the right, and the whole family fits in one view.',
    why: 'Time is squeezed so that recent events fit: each ring to the left is further back than the last, and the jumps grow. Seen this way, the tubes become a family tree, worked out from genomes. '
      + 'The dates are published estimates with wide margins.',
    try: 'Drag to turn the tree back towards you, and watch it become tubes again.' },
  { kind: 'count', name: 'One pair short', sub: 'guess first',
    see: 'Your chromosomes: 23 pairs, drawn to scale from the human reference genome. They are numbered roughly from longest to shortest, with the X last. Chimpanzees, gorillas and orangutans each have 24 pairs. The empty place on the right is their extra pair.',
    whyTitle: 'Make a guess',
    why: 'If chimpanzees and humans come from one ancestor, the number of pairs must have changed on one side. You do not have to believe that to test it. '
      + 'Each explanation predicts something different that we can look for in the DNA. Before you look, pick the one you expect.',
    try: 'Pick a guess, then go on to check it.' },
  { kind: 'align', name: 'Line them up', sub: 'chimpanzee DNA on ours',
    see: 'The same chromosomes, now coloured by which chimpanzee chromosome matches each stretch of a million letters. Grey means the chimpanzee chromosome with the same number. Chimpanzee chromosomes 2A and 2B have their own colours.',
    why: 'The colours come from a published alignment of the whole chimpanzee genome to the human one (UCSC Genome Browser, hg19 to panTro6), in which a computer slid every stretch of chimpanzee DNA along ours to find where it fits best. Nothing was arranged by hand to fit a story. '
      + 'White gaps are stretches that could not be matched, mostly the repetitive middles and ends of chromosomes.',
    try: 'Find the one chromosome with two colours. Where the colour changes is where a join would have to be.' },
  { kind: 'fusion', name: 'The join', sub: 'tips in the middle',
    see: 'The real letters of your chromosome 2, read from the human reference genome where the colour changed, about 113.6 million letters along. The top half comes before the join, the bottom half after it. '
      + 'Every chromosome ends in a tip made of the same six letters repeated: TTAGGG, which reads CCCTAA from the other side. Those words are coloured here; a paler colour means one letter is different.',
    whyTitle: 'What it means',
    why: 'Two tips, facing each other, in the middle of a chromosome. This is what two chromosomes joined end to end should leave behind. It was predicted, and then found, in 1991 (IJdo et al.). The repeats are worn, with many letters changed, as old copies are. '
      + 'Later work found a second, silenced chromosome centre further along chromosome 2, where the centre of chimpanzee 2B lines up (Avarello et al. 1992). '
      + 'What else could explain it? A chromosome 2 made on its own would have no reason to carry tips in its middle, or to match two chimpanzee chromosomes end to end. A shared ancestor predicted both before anyone looked.',
    try: 'Read across the join: TTAGGG on one side, CCCTAA on the other, like two tips pressed together. Then count them yourself below.' },
  { kind: 'wall', name: 'Ten thousand letters', sub: 'how close',
    see: 'Ten thousand DNA letters, compared between your genome and someone else\'s. Each bar is one letter. The tall coloured ones are where the two differ.',
    why: 'Most of the genome is the same in everyone, so counting differences is the clearest way to measure how close two genomes are. '
      + 'The Neandertal and Denisovan numbers are measured here, from their own genomes, over every letter that could be read with confidence. A difference on only one of their two copies counts as a half. '
      + 'The numbers for another person and for a chimpanzee are published averages for now. Where each bar stands is random; only how many there are is real.',
    try: 'Compare a Neandertal with another living person, then with a chimpanzee.' },
  { kind: 'gene', name: 'Gene by gene', sub: 'the same gene in her',
    see: 'One gene, read in you and in your ancient relatives: a Neandertal woman who lived in the Altai mountains roughly 120,000 years ago and, wherever her DNA has finished downloading, a Denisovan girl from the same cave. Three letters name each building block, as in the first chapter. A raised letter is a difference; a grey letter could not be read.',
    why: '',
    try: 'Switch between the genes. Which result would you have guessed?' },
  { kind: 'map', name: 'Where she differs', sub: 'her whole genome',
    see: 'All of her chromosomes, side by side, each cut into stretches of a million letters. The taller the bar, the more she differs from the human reference genome in that stretch. Pick one chromosome to see it ten times closer, in stretches of 100,000 letters.',
    why: 'The differences are not spread evenly. Some of that is chance, some is that DNA changes faster in some places than others, and some is history: where living people inherited DNA from Neandertals, the reference genome itself looks Neandertal and the bar drops. '
      + 'Gaps are stretches that cannot be read reliably from ancient DNA, such as the repetitive middles of chromosomes.',
    try: 'Drag to look along the chromosomes, and find the tallest bar. Then pick a chromosome, and switch between the Neandertal and the Denisovan.' },
];

// The genes for step 3, each with the building block worth looking at (counted from the start of the chain the gene spells).
interface GeneStop { name: string; codon: number; title: string; text: string }
const GENES: readonly GeneStop[] = [
  { name: 'FOXP2', codon: 303, title: 'FOXP2, needed to learn speech',
    text: 'People with a broken copy of FOXP2 struggle to make the fast mouth movements of speech. Two of its building blocks, number 303 and number 325, differ between humans and chimpanzees, '
      + 'and were once thought to be part of what made language ours alone. The Neandertal has the human version of both. Here is block 303.' },
  { name: 'APOE', codon: 130, title: 'APOE, which carries fats in the blood and brain',
    text: 'This spot has two common versions in people today. Arg here makes APOE4, the strongest known inherited risk for Alzheimer\'s disease; the reference genome has Cys, the commoner APOE3. '
      + 'The Neandertal and the Denisovan both have Arg, the older version, also found in chimpanzees. Doctors call this block 112, because the first 18 blocks are cut off the finished protein.' },
  { name: 'SLC24A5', codon: 111, title: 'SLC24A5, which helps colour the skin',
    text: 'At block 111 most people in Europe carry Thr, which makes skin lighter, while most people in Africa and East Asia carry Ala. The reference genome has Thr. '
      + 'The Neandertal and the Denisovan both have Ala: the lighter-skin version spread later, among modern humans, and did not come from either of them.' },
  { name: 'MC1R', codon: 265, title: 'MC1R, which helps set hair and skin colour',
    text: 'The Neandertal differs from the reference genome at block 265, with Ile in place of Val; the Denisovan does not. '
      + 'Whether that changed her hair or skin is not known. Genes do not come with labels: most differences have no known effect, and finding out takes experiments.' },
  { name: 'HBB', codon: 7, title: 'HBB, the sickle-cell gene from the first chapter',
    text: 'Most of these letters cannot be read with confidence in her genome. HBB looks so like its neighbouring genes that short fragments of ancient DNA cannot be placed on it for certain, so they were left out. '
      + 'Grey means unknown, not missing. Knowing what you do not know is part of the science.' },
];

// The chromosome story: what each guess predicts.
const GUESSES: readonly { label: string; reply: string }[] = [
  { label: 'One pair was lost', reply: 'Then a whole chimpanzee chromosome would have nothing to match in us: its genes would be missing from our DNA. Line them up and look for a chimpanzee chromosome left over.' },
  { label: 'Two joined into one', reply: 'Then one of our chromosomes would match two of theirs, end to end, and the place where they joined would still carry chromosome tips in its middle. Line them up and look for one chromosome with two colours.' },
  { label: 'One split in two in the apes', reply: 'That also turns 23 into 24, and it predicts the same first thing: one of ours matching two of theirs. The tips tell the two apart: a join leaves old tips inside our chromosome; a split does not. Line them up, then look at the middle.' },
  { label: 'They were made separately', reply: 'Then there is no reason for our chromosomes to match a chimpanzee\'s piece for piece at all, and no reason for chromosome tips in the middle of one of ours. Line them up and see.' },
];
const CHROMS: readonly string[] = [...Array.from({ length: 22 }, (_, i) => String(i + 1)), 'X'];
const JOIN = 113602928;     // GRCh38 chromosome 2: the first letter after the join (counting from 0); found by scanning for the facing repeats
const CHR2_LENGTH = 242193529;

// Published figures used until our own present-day and chimpanzee data are processed.
const PUBLISHED = { person: 1.0, chimp: 12 };

// ----- the files this chapter reads -----
const genomeSchema = obj({
  individuals: record(obj({ chromosomes_done: int, confident_letters: int, per_1000_vs_reference: num, own_copies_differ_per_1000: num })),
});
type Genome = Infer<typeof genomeSchema>;
const syntenySchema = obj({
  chromosomes: record(obj({ windows: int, bins: arr(arr(tuple(str, int))), totals: record(int) })),
});
type Synteny = Infer<typeof syntenySchema>;
// The `evogenome` attributes of the archaic Zarr store (rust/evo/src/archaic.rs).
const storeSchema = obj({ individuals: arr(str), present: record(arr(str)), levels: arr(obj({ path: str, window: int })) });
type Store = Infer<typeof storeSchema>;

type Who = 'person' | 'Altai' | 'Denisova' | 'chimp';
const WHOS: readonly Who[] = ['person', 'Altai', 'Denisova', 'chimp'];
type Archaic = 'Altai' | 'Denisova';
type Side = 'up' | 'down' | 'left' | 'right' | 'leftalign' | 'centre';
type Label = [V3, string, Side];
type Letter = [V3, string, string, number];
interface Scene { beads: number[]; rods: number[] }
interface Cam { W: number; cx: number; cy: number; cz: number; yaw: number; pitch: number; front: number }
const CAM_KEYS: readonly (keyof Cam)[] = ['W', 'cx', 'cy', 'cz', 'yaw', 'pitch', 'front'];
interface GeneView { coding: Coding; rows: [string, ArchaicGene][]; strand: number }

export function showRelatives(view: HTMLElement, params: URLSearchParams): (() => void) | null {
  const canvas = el('canvas', { class: 'helix', tabindex: '0', role: 'img' });
  const over = el('canvas', { class: 'helixover', 'aria-hidden': 'true' });
  const where = el('p', { class: 'where', 'aria-live': 'polite' });
  const panel = el('section', { class: 'step', 'aria-live': 'polite' });
  const rail = el('div', { class: 'rail' }), nav = el('span', { class: 'stepnav' });
  const btn = (label: string, title: string, fn: () => void, cls: string | null = null): HTMLButtonElement =>
    el('button', { type: 'button', title, class: cls, onclick: fn }, label);
  put(view,
    el('section', { class: 'intro tight' },
      el('h1', {}, 'Meet the relatives'),
      el('p', {}, 'Neandertals and Denisovans were human too, and some of their DNA lives on in people today. How do we know, how close were they, and what was different?')),
    el('div', { class: 'stage long' }, rail,
      el('div', { class: 'trackwrap' },
        el('div', { class: 'controls' }, where, nav),
        el('div', { class: 'helixwrap journey' }, canvas, over))),
    panel);

  const stage = ((): Stage | null => { try { return createStage(canvas); } catch (e: unknown) { console.warn(e); return null; } })();
  const g2 = over.getContext('2d');
  if (!stage || !g2) { put(panel, el('p', { class: 'warn' }, 'This chapter needs WebGL2, which this browser does not offer.')); return null; }
  const gl3: Stage = stage, ctx: CanvasRenderingContext2D = g2;     // checked above; named again so functions declared below see the narrowed types

  const ink = css('--ink'), INK = hex(ink), STAIN = hex(css('--stain')), MUTED = hex('#c9d3cc');
  const BASE: Readonly<Record<string, RGB>> = { A: hex(css('--A')), C: hex(css('--C')), G: hex(css('--G')), T: hex(css('--T')), '?': MUTED };
  const AA_COL: Readonly<Partial<Record<Group, RGB>>> = { oily: hex('#c98a00'), watery: hex('#1f9d55'), plus: hex('#2466d6'), minus: hex('#d63a3a'), special: hex('#5c6f66') };
  const WHO: Readonly<Record<Who, { label: string; colour: RGB }>> = {
    person: { label: 'Another person', colour: hex('#5c6f66') },
    Altai: { label: 'A Neandertal', colour: STAIN },
    Denisova: { label: 'A Denisovan', colour: hex(css('--C')) },
    chimp: { label: 'A chimpanzee', colour: hex('#c98a00') },
  };
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const asked = Number(params.get('step'));
  let step = Math.min(STEPS.length - 1, Math.max(0, (Number.isFinite(asked) && asked !== 0 ? asked : 1) - 1));
  let who: Who = 'Altai', rise = 1, geneIx = 0, enter = 1;
  let guess: number | null = null;
  const chromParam = params.get('chrom');
  let mapWho: Archaic = params.get('who') === 'Denisova' ? 'Denisova' : 'Altai', mapChrom = chromParam !== null && chromParam !== '' ? chromParam : null;
  const still = params.has('still');
  if (params.has('gene')) geneIx = Math.max(0, GENES.findIndex((g) => g.name === params.get('gene')));       // for screenshots: skip the entrance animations
  let pitch = 0, yaw = 0, clock = 0, last = 0, raf = 0, dirty = true, drag: [number, number] | null = null;
  const cam: Cam = { W: 11, cx: 0, cy: 0, cz: 0, yaw: 0, pitch: 0.3, front: 60 };
  const kindNow = (): Kind => nth(STEPS, step).kind;
  const geneNow = (): GeneStop => nth(GENES, geneIx);

  // ----- data -----
  let genome: Genome | null = null; const genes = new Map<string, GeneView | null>();
  void data.optionalJson('archaic/genome.json', genomeSchema).then((g) => { genome = g; dirty = true; if (kindNow() === 'wall' || kindNow() === 'map') showStep(step); });
  // Which chimpanzee chromosome matches each million letters of ours (pipeline/build_synteny.py), and the letters at the join.
  let synteny: Synteny | null | undefined;
  void data.optionalJson('chimp/synteny.json', syntenySchema).then((d) => { synteny = d; dirty = true; if (kindNow() === 'count' || kindNow() === 'align') showStep(step); });
  let joinSeq: string | null | false | undefined;
  function loadJoin(): void {
    if (joinSeq !== undefined) return;
    joinSeq = null;
    void data.seq('human', '2', JOIN - 120, JOIN + 120).then((t) => { joinSeq = t.length === 240 ? t : false; }, (e: unknown) => { console.warn(e); joinSeq = false; })
      .finally(() => { dirty = true; if (kindNow() === 'fusion') showStep(step); });
  }
  // Window counts at several zoom levels, read in small pieces from a Zarr store (see rust/evo/src/archaic.rs).
  const STORE = 'data/archaic/archaic.zarr';
  let store: Store | null = null; const tracks = new Map<string, Uint32Array | null | undefined>();
  zarr.attributes(STORE).then((a) => {
    const e = a['evogenome'];
    store = e == null ? null : parse(storeSchema, e, `${STORE} attributes`); dirty = true; if (kindNow() === 'map') showStep(step);
  }).catch((e: unknown) => { console.warn(e); });
  /** One individual's counts along one chromosome at one window size: Uint32Array, undefined while loading, null if missing. */
  function track(s: Store, k: string, chrom: string, size: number): Uint32Array | null | undefined {
    const key = `${k}|${chrom}|${String(size)}`;
    if (!tracks.has(key)) {
      tracks.set(key, undefined);
      const i = s.individuals.indexOf(k), level = s.levels.find((l) => l.window === size);
      if (i < 0 || !level) { tracks.set(key, null); return null; }
      void zarr.open(`${STORE}/${chrom}/${level.path}`)
        .then((a) => zarr.read(a, [i, 0, 0], [i + 1, a.shape[1] ?? 0, 3]))
        .then(({ data: d }) => { tracks.set(key, d); }, (e: unknown) => { console.warn(e); tracks.set(key, null); })
        .finally(() => { dirty = true; });
    }
    return tracks.get(key);
  }
  async function loadGene(g: GeneStop): Promise<GeneView | null> {
    const had = genes.get(g.name);
    if (had !== undefined) return had;
    const found = await data.findGene('human', g.name);
    const [coding, altai, deni] = await Promise.all([
      found ? data.readCoding('human', found.chrom, found.gene) : null,
      data.optionalJson(`archaic/Altai/${g.name}.json`, data.archaicGeneSchema), data.optionalJson(`archaic/Denisova/${g.name}.json`, data.archaicGeneSchema)]);
    const rows: [string, ArchaicGene][] = altai ? [['Altai Neandertal', altai]] : [];
    if (deni) rows.push(['Denisovan', deni]);
    const v: GeneView | null = found && coding && altai ? { coding, rows, strand: found.gene.st } : null;
    genes.set(g.name, v); return v;
  }

  // ----- rail and steps -----
  const pin = el('div', { class: 'pin' });
  rail.append(el('div', { class: 'railtitle' }, 'Meet the relatives'),
    el('div', { class: 'railbody' }, pin, STEPS.map((s, i) => el('button', {
      type: 'button', class: 'mark', style: `top:${(i / (STEPS.length - 1)) * 100}%`, onclick: () => { showStep(i); },
    }, el('b', {}, s.name), el('span', {}, s.sub)))));

  function rate(k: Who): { v: number; how: string } | null {
    if (k === 'person' || k === 'chimp') return { v: PUBLISHED[k], how: 'published average' };
    const g = genome?.individuals[k];
    if (!g) return null;
    const part = g.chromosomes_done < 23 ? `, measured on ${g.chromosomes_done} of 23 chromosomes so far` : ', measured on all 23 chromosomes';
    return { v: g.per_1000_vs_reference, how: `measured here from ${fmt(g.confident_letters)} letters${part}` };
  }

  function caption(s: Step): string {
    switch (s.kind) {
      case 'time': return s.years !== 0 ? `${s.name}. Today is to the right; further back in time is to the left.` : 'Today, on the right. The further left, the longer ago.';
      case 'side': return 'Long ago on the left, today on the right. Each ring is a stop on the way back.';
      case 'count': return 'One pair of rods per pair of chromosomes; height is length.';
      case 'align': return 'Colour shows which chimpanzee chromosome matches each million letters.';
      case 'fusion': return 'Chromosome 2 at the top; below, 240 of its letters around the join.';
      case 'wall': return 'One bar per DNA letter: 100 rows of 100.';
      case 'gene': return 'Three letters per building block, as in the first chapter.';
      case 'map': return mapChrom !== null ? `Chromosome ${mapChrom}: one bar per 100,000 letters; height is differences per 1,000 letters.` : 'One bar per million letters; height is differences per 1,000 letters.';
    }
  }

  function camera(s: Step): Cam {
    const rowsShown = 2 + ((genes.get(geneNow().name)?.rows.length ?? 0) > 1 ? 1 : 0);
    const flat = { cz: 0, yaw: 0, front: 60 };
    switch (s.kind) {
      case 'time': {
        // Time stops: a three-quarter view from the side, past to the left, centred on the populations alive then.
        const alive = LINE_IDS.flatMap((id) => { const p = lineAt(id, s.years); return p ? [p] : []; });
        const mid = (j: 0 | 1): number => alive.reduce((t, q) => t + q[j], 0) / (alive.length > 0 ? alive.length : 1);
        return { W: 13, cx: mid(0), cy: mid(1), cz: -D(s.years) - 1.0, yaw: Math.PI / 2 - 0.42, pitch: 0.2, front: 60 };
      }
      case 'side': return { W: 23, cx: 0.2, cy: 0.4, cz: -D(9e6) / 2, yaw: Math.PI / 2 - 0.22, pitch: 0.18, front: 60 };
      case 'count': case 'align': return { W: 19.5, cx: 0, cy: 3.5, pitch: 0.12, ...flat };
      case 'fusion': return { W: 16.5, cx: 0, cy: 0.9, pitch: 0, ...flat };
      case 'wall': return { W: 13, cx: 0, cy: 0.5, pitch: 0.95, ...flat };
      case 'gene': return { W: rowsShown > 2 ? 14 : 10.8, cx: 0, cy: 1.0 - (rowsShown - 1) * 1.55, pitch: 0, ...flat };
      case 'map': return mapChrom !== null ? { W: 19, cx: 0, cy: 3.0, pitch: 0.3, ...flat } : { W: 21, cx: 0, cy: 0.8, pitch: 0.75, ...flat };
    }
  }

  function showStep(i: number): void {
    step = i; enter = calm || still ? 1 : 0; dirty = true;
    const s = nth(STEPS, i);
    const extraParams = s.kind === 'gene' ? `&gene=${geneNow().name}` : s.kind === 'map' ? `${mapWho === 'Altai' ? '' : `&who=${mapWho}`}${mapChrom !== null ? `&chrom=${mapChrom}` : ''}` : '';
    history.replaceState(null, '', `#/relatives?step=${i + 1}${extraParams}`);
    remember('relatives', i, STEPS.length, s.name);
    pin.style.top = `${(i / (STEPS.length - 1)) * 100}%`;
    canvas.setAttribute('aria-label', `3D model, step ${i + 1} of ${STEPS.length}: ${s.name}. ${s.see}`);
    let extra: Child = null, why: string = s.why;
    if (s.kind === 'wall') {
      const counts = el('p', { class: 'hint', 'aria-live': 'polite' });
      const say = (): void => { const r = rate(who); counts.textContent = r ? `${WHO[who].label}: ${fmt(Math.round(r.v * 10))} of these 10,000 letters differ from yours (${r.v.toFixed(2)} per 1,000; ${r.how}).` : 'The measured numbers are still being prepared.'; };
      const box = el('div', {});
      box.append(el('p', { class: 'pairbuttons whobuttons' }, WHOS.map((k) => btn(WHO[k].label, `Compare with ${WHO[k].label.toLowerCase()}`, () => {
        who = k; rise = 0; dirty = true; say(); box.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.textContent === WHO[k].label));
      }, k === who ? 'on' : null))), counts);
      extra = box;
      say();
    }
    if (s.kind === 'gene') {
      const g = geneNow();
      why = g.text;
      extra = el('p', { class: 'pairbuttons whobuttons' }, GENES.map((x, k) => btn(x.name, x.title, () => { geneIx = k; showStep(i); }, k === geneIx ? 'on' : null)));
      if (!genes.has(g.name)) loadGene(g).then(() => { if (step === i) showStep(i); }).catch((e: unknown) => { console.warn(e); });
    }
    if (s.kind === 'count') {
      const reply = el('p', { class: 'hint', 'aria-live': 'polite' }, guess == null ? '' : nth(GUESSES, guess).reply);
      extra = el('div', {}, el('p', { class: 'pairbuttons whobuttons' }, GUESSES.map((g, k) => btn(g.label, 'Pick this guess', () => { guess = k; showStep(i); }, k === guess ? 'on' : null))), reply);
    }
    if (s.kind === 'align') {
      const syn = synteny, c2 = syn?.chromosomes['2'];
      if (syn && c2) {
        const t = c2.totals, all = Object.values(t).reduce((a, b) => a + b, 0), pc = (k: string): number => Math.round((100 * (t[k] ?? 0)) / all);
        const same = CHROMS.flatMap((c) => { const u = c !== '2' ? syn.chromosomes[c]?.totals : undefined; return u ? [(u[c] ?? 0) / Object.values(u).reduce((a, b) => a + b, 0)] : []; });
        why = `${why} Of the letters on our chromosome 2 that match anywhere, ${pc('2A')}% match chimpanzee 2A and ${pc('2B')}% match 2B, one after the other. `
          + `On the other ${same.length} chromosomes, at least ${Math.floor(100 * Math.min(...same))}% match the chimpanzee chromosome with the same number. No chimpanzee chromosome is left over.`;
      }
      if (guess != null) why = `${why} You guessed: ${nth(GUESSES, guess).label.toLowerCase()}.`;
    }
    if (s.kind === 'fusion') {
      loadJoin();
      const words = (t: string, w: string): [number, number] => { let exact = 0, near = 0; for (let k = 0; k + 6 <= t.length; k++) { const d = mismatches(t, k, w); if (d === 0) exact++; else if (d === 1) near++; } return [exact, near]; };
      const sq = joinSeq;
      extra = el('p', { class: 'hint' }, typeof sq === 'string' ? (() => {
        const a = sq.slice(0, 120), b = sq.slice(120);
        const [aT, aTn] = words(a, 'TTAGGG'), [aC, aCn] = words(a, 'CCCTAA'), [bT, bTn] = words(b, 'TTAGGG'), [bC, bCn] = words(b, 'CCCTAA');
        return `Counted in these letters. Before the join: TTAGGG ${aT} times, plus ${aTn} one letter off; CCCTAA ${aC} times, plus ${aCn}. `
          + `After it: TTAGGG ${bT} times, plus ${bTn}; CCCTAA ${bC} times, plus ${bCn}. Letters ${fmt(JOIN - 120 + 1)} to ${fmt(JOIN + 120)} of chromosome 2, human reference genome GRCh38.`;
      })() : sq === false ? 'The letters could not be read.' : 'Reading the letters…');
    }
    if (s.kind === 'map') {
      const a = genome?.individuals[mapWho];
      if (a && mapWho === 'Altai') {
        why = `${why} Across the ${fmt(a.confident_letters)} letters that could be read, she differs from the reference at ${a.per_1000_vs_reference.toFixed(2)} in every 1,000. `
          + `Her own two copies differ at only ${a.own_copies_differ_per_1000.toFixed(2)} in 1,000, one of the lowest values ever measured: her parents were closely related.`;
      } else if (a) {
        why = `${why} The Denisovan girl differs from the reference at ${a.per_1000_vs_reference.toFixed(2)} in every 1,000 of the ${fmt(a.confident_letters)} letters that could be read, `
          + `measured on the ${a.chromosomes_done} of 23 chromosomes downloaded so far.`;
      }
      const have = store?.present[mapWho] ?? [];
      if (mapChrom !== null && store && !have.includes(mapChrom)) mapChrom = null;
      const pick = (label: string, title: string, on: boolean, fn: () => void): HTMLButtonElement => btn(label, title, fn, on ? 'on' : null);
      const archaics: readonly Archaic[] = ['Altai', 'Denisova'];
      extra = el('div', {},
        el('p', { class: 'pairbuttons whobuttons' }, archaics.filter((k) => store?.present[k]).map((k) =>
          pick(WHO[k].label, `Show ${WHO[k].label.toLowerCase()}`, k === mapWho, () => { mapWho = k; enter = calm ? 1 : 0; showStep(i); }))),
        store ? el('p', { class: 'pairbuttons whobuttons chromchips' },
          pick('All', 'All chromosomes', mapChrom === null, () => { mapChrom = null; enter = calm ? 1 : 0; showStep(i); }),
          have.map((c) => pick(c, `Chromosome ${c}, closer`, c === mapChrom, () => { mapChrom = c; enter = calm ? 1 : 0; showStep(i); }))) : null);
    }
    const before = STEPS[i - 1], after = STEPS[i + 1];
    put(panel,
      el('p', { class: 'count' }, `Step ${i + 1} of ${STEPS.length}`),
      el('h2', {}, s.kind === 'gene' ? geneNow().title : s.name),
      el('div', { class: 'guide' }, el('dl', {},
        el('dt', {}, 'What you are looking at'), el('dd', {}, s.see),
        el('dt', {}, s.whyTitle ?? (s.kind === 'time' ? 'How we know' : 'Why it is drawn this way')), el('dd', {}, why),
        el('dt', {}, 'Try this'), el('dd', {}, s.try, extra))),
      i === STEPS.length - 1 ? el('div', { class: 'genecard onward' },
        el('h3', {}, 'Where the data comes from'),
        el('p', {}, 'Neandertal and Denisovan genotypes: Max Planck Institute for Evolutionary Anthropology (Prüfer et al. 2014 and 2017; Meyer et al. 2012), compared against the human reference genome GRCh37. '
          + 'Dates and the 31,000 changes shared by all living people are from the published studies. Chimpanzee chromosomes: the UCSC Genome Browser alignment of the chimpanzee genome panTro6 to human hg19. Letters at the join: human reference genome GRCh38 (NCBI RefSeq). Coming next: genomes of present-day people, to show the Neandertal DNA inside living people.'),
        el('p', {}, el('a', { class: 'go', href: '#/' }, 'Back to the start'), el('a', { href: '#/human/7/gene/FOXP2' }, 'Read FOXP2 yourself'))) : null);
    put(nav,
      before ? btn('Back', `Back to: ${before.name}`, () => { showStep(i - 1); }) : null,
      after ? btn(`Next: ${after.name}`, 'Next step', () => { showStep(i + 1); }, 'go') : null);
    Object.assign(target, camera(s)); yaw = 0; pitch = 0;
    if (calm) Object.assign(cam, target);
    where.textContent = caption(s);
  }
  const target: Cam = { ...cam };

  // ----- scenes -----
  const CHIMP = hex('#c98a00'), DEN = WHO.Denisova.colour;
  const mixc = (a: RGB, b: RGB, t = 0.5): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const WHITE: RGB = [1, 1, 1];
  const LINE_COL: Readonly<Record<LineId, RGB | null>> = { deep: MUTED, chimp: CHIMP, early: INK, sapiens: INK, archaic: null, nean: STAIN, deni: DEN };
  const lineCol = (id: LineId): RGB => LINE_COL[id] ?? mixc(STAIN, DEN);
  /** Where a line is at a given time, or null if it does not exist then. */
  function lineAt(id: LineId, years: number): V3 | null {
    const pts = LINES[id].pts, oldest = pts[0], newest = pts.at(-1);
    if (!oldest || !newest || years > oldest[2] || years < newest[2]) return null;
    for (let k = 1; k < pts.length; k++) {
      const a = nth(pts, k - 1), b = nth(pts, k);
      if (years <= a[2] && years >= b[2]) {
        const span = D(a[2]) - D(b[2]), t = (D(a[2]) - D(years)) / (span !== 0 ? span : 1);
        return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), -D(years)];
      }
    }
    return null;
  }
  function strandPath(st: Strand, k: number, n: number): V3 | null {
    const a = lineAt(st.from, st.fy), b = lineAt(st.to, st.ty), t = k / n, up = Math.sin(t * Math.PI) * st.lift;
    if (!a || !b) return null;
    return [lerp(a[0], b[0], t), lerp(a[1], b[1], t) + up, lerp(a[2], b[2], t)];
  }

  function timeScene(out: Scene, labels: Label[], a: number, side: boolean): void {
    const s = nth(STEPS, step), here = s.kind === 'time' ? s.years : null;
    const rod = (p: V3 | null, q: V3 | null, r: number, c: RGB): void => { if (p && q) out.rods.push(p[0], p[1], p[2], q[0], q[1], q[2], r, ...c); };
    // the tubes
    for (const id of LINE_IDS) {
      const line = LINES[id], base = lineCol(id);
      const pts = line.pts, lo = pts.at(-1)?.[2] ?? 0, hi = pts[0]?.[2] ?? 0;
      for (let k = 1; k < pts.length; k++) {
        const y0 = nth(pts, k - 1)[2], y1 = nth(pts, k)[2], n = 14;
        for (let j = 0; j < n; j++) {
          const ya = Math.pow(10, lerp(Math.log10(1 + y0 / 10000), Math.log10(1 + y1 / 10000), j / n)) * 10000 - 10000;
          const yb = Math.pow(10, lerp(Math.log10(1 + y0 / 10000), Math.log10(1 + y1 / 10000), (j + 1) / n)) * 10000 - 10000;
          let f = 1;
          if (line.fadeNew === true) f = smooth(36000, 60000, yb);                      // they fade out of the record
          if (line.fadeOld === true) f = smooth(9e6, 6.6e6, ya);                       // our ancestors go on, further back
          const clampY = (v: number): number => Math.min(hi, Math.max(lo, v));   // rounding can step a hair outside
          rod(lineAt(id, clampY(ya)), lineAt(id, clampY(yb)), 0.1 * (0.35 + 0.65 * f), mixc(WHITE, base, 0.15 + 0.85 * f));
        }
      }
    }
    for (const node of [LINES.chimp.pts[0], LINES.sapiens.pts[0], LINES.nean.pts[0]]) if (node) out.beads.push(node[0], node[1], -D(node[2]), 0, 0, 0, 0.17, ...INK);
    // interbreeding strands
    for (const st of STRANDS) {
      const n = 18, show = here == null || here <= st.fy + 20000 ? n : 0;
      const c = mixc(lineCol(st.from), WHITE, 0.15);
      const grow = here != null && Math.abs(here - st.ty) < 30000 ? Math.round(n * smooth(0, 1, a)) : show;
      let prev = strandPath(st, 0, n);
      for (let k = 1; k <= grow; k++) { const m = strandPath(st, k, n); rod(prev, m, 0.05, c); prev = m; }
    }
    // the stops: a ring around the tubes at each one's time
    const stops = STEPS.filter((x): x is TimeStep => x.kind === 'time');
    for (const st of stops) {
      const z = -D(st.years), cur = st.years === here, n = 72;
      const col = cur ? INK : side ? MUTED : mixc(MUTED, WHITE, 0.5), r = cur ? 0.035 : side ? 0.02 : 0.012;
      for (let k = 0; k < n; k++) {
        const t0 = (k / n) * Math.PI * 2, t1 = ((k + 1) / n) * Math.PI * 2;
        rod([RING.x + Math.cos(t0) * RING.r, RING.y + Math.sin(t0) * RING.r, z], [RING.x + Math.cos(t1) * RING.r, RING.y + Math.sin(t1) * RING.r, z], r, col);
      }
      const label = st.years !== 0 ? st.name.replace(' years ago', '') + (cur || side ? ' years ago' : '') : 'today';
      const below = side ? stops.indexOf(st) % 2 === 1 : !cur;    // the next stop's label goes underneath, clear of the current one
      const next = here != null && stops[stops.findIndex((x) => x.years === here) + 1] === st;
      if (side || cur || next) {
        labels.push([[RING.x, RING.y + (below ? -RING.r - 0.35 : RING.r + 0.35), z], label, below ? 'down' : 'up']);
      }
    }
    // remains whose DNA has been read
    const denny = STRANDS.find((x) => x.id === 'denny');
    for (const m of REMAINS) {
      const p = m.at === 'denny' ? (denny ? strandPath(denny, 9, 18) : null) : lineAt(m.at, m.years);
      if (!p) continue;
      const cur = m.stop === step;
      out.beads.push(p[0], p[1], p[2], 0, 0, 0, cur ? 0.26 + 0.06 * Math.sin(clock * 3) : 0.17, ...(m.at === 'denny' ? mixc(STAIN, DEN) : lineCol(m.at)));
      if (cur) labels.push([p, m.text, 'up']);
    }
    // names, just past the ring you are at (or at today's end, from the side)
    for (const id of LINE_IDS) {
      const line = LINES[id], newest = line.pts.at(-1);
      if (line.name === undefined || !newest) continue;
      const when = side ? newest[2] : Math.max(newest[2], here ?? 0);
      const p = lineAt(id, when);                         // only populations alive at this moment
      if (p) labels.push([[p[0], p[1] - 0.45, p[2]], line.name, side ? 'right' : 'down']);
    }
  }

  // ----- the chromosome story -----
  const SAME = mixc(INK, WHITE, 0.62), A2 = STAIN, B2 = DEN, OTHER = CHIMP, NONE = mixc(MUTED, WHITE, 0.6);
  function chromScene(out: Scene, labels: Label[], a: number, coloured: boolean): void {
    const C = synteny?.chromosomes;
    if (!C) { labels.push([[0, 2.5, 0], synteny === null ? 'The chimpanzee alignment is still being prepared.' : 'Reading…', 'centre']); return; }
    const u = 0.026, gap = 0.72, grow = smooth(0, 1, a), top = 6.6;     // hung from the top, start first, as in a karyotype
    const slot = (i: number): number => (i - 11.5) * gap;
    CHROMS.forEach((c, i) => {
      const d = C[c]; if (!d) return;
      const x = slot(i), n = Math.ceil(d.windows * grow);
      for (let k = 0; k < n; k++) {
        const most = d.bins[k]?.[0], col = !coloured ? SAME : !most || most[1] < 200000 ? NONE : most[0] === c ? SAME : most[0] === '2A' ? A2 : most[0] === '2B' ? B2 : OTHER;
        for (const dx of [-0.11, 0.11]) out.rods.push(x + dx, top - k * u, 0, x + dx, top - (k + 1) * u, 0, 0.085, ...col);
      }
      labels.push([[x, top + 0.05, 0], c, 'up']);
    });
    if (!coloured) {                                  // the apes' extra pair: an empty place
      const x = slot(23);
      for (let k = 0; k < 14; k++) for (const dx of [-0.11, 0.11]) out.rods.push(x + dx, top - k * 0.22, 0, x + dx, top - k * 0.22 - 0.11, 0, 0.03, ...MUTED);
      labels.push([[x, top - 3.4, 0], '?', 'down'], [[x, top + 0.05, 0], '24', 'up']);
    } else {
      const d = C['2'];
      const first = d ? d.bins.findIndex((b) => b[0]?.[0] === '2B') : -1;
      if (d && first > 0) {
        labels.push([[slot(1), top - first * u * 0.5, 0.3], '2A', 'centre'], [[slot(1), top - (first + d.windows) * u * 0.5, 0.3], '2B', 'centre']);
        out.rods.push(slot(1) - 0.3, top - first * u, 0, slot(1) + 0.3, top - first * u, 0, 0.03, ...INK);
      }
    }
  }
  function fusionScene(out: Scene, labels: Label[], letters: Letter[]): void {
    const y0 = 4.1, x0 = -7.6, len = 15.2, at = x0 + (JOIN / CHR2_LENGTH) * len;
    out.rods.push(x0, y0, 0, x0 + len, y0, 0, 0.16, ...SAME);
    out.rods.push(at, y0 - 0.35, 0, at, y0 + 0.35, 0, 0.04, ...INK);
    labels.push([[x0, y0 + 0.55, 0], 'chromosome 2', 'leftalign'], [[at, y0 + 0.3, 0], 'the join, 113.6 million letters along', 'up']);
    const sq = joinSeq;
    if (typeof sq !== 'string' || sq === '') { labels.push([[0, 1, 0], sq === false ? 'The letters could not be read.' : 'Reading the letters…', 'centre']); return; }
    const mark: ([RGB, number] | null)[] = new Array<[RGB, number] | null>(240).fill(null);
    for (const [w, col] of [['TTAGGG', A2], ['CCCTAA', B2]] as const) {
      for (let k = 0; k + 6 <= 240; k++) {
        const d = mismatches(sq, k, w);
        if (d > 1) continue;
        for (let j = 0; j < 6; j++) { const was = mark[k + j]; if (!was || (d === 0 && was[1] !== 0)) mark[k + j] = [col, d]; }
      }
    }
    const rowY = (r: number): number => 2.2 - r * 0.62 - (r >= 3 ? 0.55 : 0), colX = (j: number): number => (j - 19.5) * 0.38;
    // lead lines from the join on the chromosome down to the letters
    out.rods.push(at, y0 - 0.2, 0, colX(-0.5), rowY(0) + 0.45, 0, 0.012, ...MUTED, at, y0 - 0.2, 0, colX(39.5), rowY(0) + 0.45, 0, 0.012, ...MUTED);
    for (let i = 0; i < 240; i++) {
      const r = Math.floor(i / 40), x = colX(i % 40), y = rowY(r), m = mark[i], ch = sq.charAt(i);
      const col = m ? (m[1] !== 0 ? mixc(m[0], WHITE, 0.45) : m[0]) : mixc(BASE[ch] ?? MUTED, WHITE, 0.72);
      out.rods.push(x, y - 0.22, 0, x, y + 0.22, 0, 0.15, ...col);
      letters.push([[x, y, 0.2], ch, m ? '#fff' : ink, 12]);
    }
    const yj = (rowY(2) + rowY(3)) / 2;
    out.rods.push(colX(-1.5), yj, 0, colX(40.5), yj, 0, 0.02, ...INK);
    labels.push([[0, yj, 0.3], 'the join', 'centre'], [[colX(-0.5), rowY(0) + 0.55, 0], 'before the join', 'leftalign'], [[colX(-0.5), rowY(5) - 0.55, 0], 'after the join', 'leftalign']);
  }

  function wallScene(out: Scene): void {
    const r = rate(who), n = r ? Math.round(r.v * 10) : 0, pick = rng(who.length * 7919 + 13), hit = new Set<number>();
    while (hit.size < n) hit.add(Math.floor(pick() * 10000));
    const c = WHO[who].colour, h = 0.08 + 1.1 * smooth(0, 1, rise);
    for (let i = 0; i < 10000; i++) {
      const x = ((i % 100) - 49.5) * 0.1, z = (Math.floor(i / 100) - 49.5) * 0.1;
      if (hit.has(i)) out.rods.push(x, 0, z, x, h, z, 0.05, ...c);
      else out.rods.push(x, 0, z, x, 0.08, z, 0.032, ...MUTED);
    }
  }

  function geneScene(out: Scene, labels: Label[], letters: Letter[]): void {
    const g = geneNow(), v = genes.get(g.name);
    if (!v) { labels.push([[0, 0, 0], genes.has(g.name) ? 'This gene could not be loaded.' : 'Reading the gene…', 'centre']); return; }
    const { cds, pos } = v.coding, table = codonTable(1);
    const first = Math.max(0, g.codon - 4), codons = Array.from({ length: 7 }, (_, k) => first + k).filter((k) => (k + 1) * 3 <= cds.length);
    const rows: [string, ArchaicGene | null][] = [['You (reference genome)', null], ...v.rows];
    rows.forEach(([name, arc], r) => {
      const y = -r * 3.1, uncalled = arc?.uncalled_cds ?? [], vars = new Map((arc?.variants ?? []).map((x) => [x.p, x]));
      labels.push([[-4.9, y + 2.05, 0], name, 'leftalign']);
      let prev: V3 | null = null;
      codons.forEach((k, ci) => {
        let word = '', unknown = false, changed = false;
        for (let j = 0; j < 3; j++) {
          const i = k * 3 + j, p = pos[i] ?? -1, x = (ci - 3) * 1.45 + (j - 1) * 0.42;
          let ch = cds.charAt(i), diff = false;
          if (arc) {
            const q = vars.get(p);
            if (uncalled.some(([s, e]) => p >= s && p < e)) { ch = '?'; unknown = true; }
            else if (q) {
              const alt = [q.a, q.b].find((b) => b !== q.ref) ?? q.a;
              ch = v.strand < 0 ? complement(alt) : alt; diff = ch !== cds.charAt(i); changed ||= diff;
            }
          }
          word += ch;
          out.rods.push(x, y - 0.45, 0, x, y + (diff ? 0.75 : 0.45), 0, diff ? 0.19 : 0.15, ...(BASE[ch] ?? MUTED));
          letters.push([[x, y, 0.2], ch, ch === '?' ? ink : '#fff', 15]);
        }
        const aa = unknown ? null : table[word] ?? 'X', P: V3 = [(ci - 3) * 1.45, y + 1.2, 0];
        const amino = aa === null ? undefined : AMINO[aa];
        out.beads.push(...P, 0, 0, 0, changed ? 0.36 : 0.27, ...(amino ? AA_COL[amino[2]] ?? MUTED : MUTED));
        if (prev) out.rods.push(...prev, ...P, 0.06, ...INK);
        prev = P;
        labels.push([[P[0], P[1] + 0.45, 0], (amino ? amino[0] : '?') + (k + 1 === g.codon ? ` (block ${g.codon})` : ''), 'up']);
      });
    });
  }

  function mapScene(out: Scene, labels: Label[]): void {
    const st = store;
    if (!st) { labels.push([[0, 0, 0], 'The genome-wide numbers are still being prepared.', 'centre']); return; }
    const one = mapChrom, size = one !== null ? 100000 : 1000000, names = one !== null ? [one] : st.present[mapWho] ?? [];
    const x0 = -8, grow = smooth(0, 1, enter), C = WHO[mapWho].colour;
    let best: { v: number; x: number; h: number; z: number; c: string; k: number } | null = null, waiting = false;
    for (const [ci, c] of names.entries()) {
      const z = one !== null ? 0 : (ci - (names.length - 1) / 2) * 0.5;
      const d = track(st, mapWho, c, size);
      if (d === undefined) { waiting = true; continue; }
      if (!d) continue;
      const n = d.length / 3, dx = one !== null ? 16 / n : 0.064, r = one !== null ? Math.max(0.012, dx * 0.42) : 0.028;
      labels.push(one !== null ? [[x0, -1.15, 0], `chromosome ${c}`, 'leftalign'] : [[x0 - 0.3, 0, z], c, 'right']);
      for (let k = 0; k < n; k++) {
        const call = d[k * 3] ?? 0, het = d[k * 3 + 1] ?? 0, hom = d[k * 3 + 2] ?? 0;
        if (call < size / 5) continue;                // too little readable DNA in this stretch to say
        const v = (1000 * (hom + het / 2)) / call, x = x0 + k * dx, h = Math.min(one !== null ? 7 : 6, v * (one !== null ? 1.2 : 1.5)) * grow + 0.02;
        const t = Math.min(1, v / 4);
        out.rods.push(x, 0, z, x, h, z, r, lerp(0.79, C[0], t), lerp(0.83, C[1], t), lerp(0.80, C[2], t));
        if (!best || v > best.v) best = { v, x, h, z, c, k };
      }
      if (one !== null) {                              // a scale along the chromosome
        out.rods.push(x0, -0.05, 0, x0 + n * dx, -0.05, 0, 0.02, ...MUTED);
        for (let m = 0; m * 1e6 < n * size; m += 25) labels.push([[x0 + (m * 1e6 / size) * dx, -0.05, 0], m !== 0 ? `${m} million` : '0', 'down']);
      }
    }
    if (waiting) labels.push([[0, -0.8, 0], 'Reading…', 'centre']);
    const mb = (k: number): string => (k * size / 1e6).toLocaleString('en', { maximumFractionDigits: 1 });
    if (best && grow > 0.95) labels.push([[best.x, best.h, best.z], `${one !== null ? '' : `chromosome ${best.c}, `}${mb(best.k)}–${mb(best.k + 1)} million: ${best.v.toFixed(1)} per 1,000`, 'up']);
  }

  // ----- drawing -----
  function frame(now: number): void {
    raf = requestAnimationFrame(frame);
    const raw = (now - last) / 1000, dt = Math.min(0.05, Number.isFinite(raw) ? raw : 0); last = now;
    let moving = false;
    if (enter < 1) { enter = Math.min(1, enter + dt / 2.2); moving = true; }
    if (rise < 1) { rise = calm ? 1 : Math.min(1, rise + dt / 0.9); moving = true; }
    for (const key of CAM_KEYS) { const d = target[key] - cam[key]; if (Math.abs(d) > 1e-3) { cam[key] += d * (1 - Math.exp(-dt * 4)); moving = true; } else cam[key] = target[key]; }
    const k = kindNow();
    if (!calm && !drag && !document.hidden && k !== 'gene' && k !== 'fusion') { clock += dt; moving = true; }
    if (!moving && !dirty) return;
    dirty = false;

    const dpr = Math.min(2, devicePixelRatio > 0 ? devicePixelRatio : 1), w = canvas.clientWidth, h = canvas.clientHeight;
    if (w === 0) return;
    for (const c of [canvas, over]) if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    // How far the scene rocks from side to side. Wide rows rock gently, or their near end swings out of the picture.
    const sway = SWAY[k] * Math.sin(clock * 0.35);
    const rx = cam.pitch + pitch, ry = cam.yaw + yaw + sway;
    const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry);
    const rot = [cy, 0, -sy, sy * sx, cx, cy * sx, sy * cx, -sx, cy * cx];
    const turn = ([x, y, z]: V3): V3 => { x -= cam.cx; y -= cam.cy; z -= cam.cz; return [cy * x + sy * sx * y + sy * cx * z, cx * y - sx * z, -sy * x + cy * sx * y + cy * cx * z]; };
    const aspect = w / h, tan = Math.tan(FOV / 2), W = cam.W, dist = W / 2 / (tan * aspect);
    const out: Scene = { beads: [], rods: [] }, labels: Label[] = [], letters: Letter[] = [];
    switch (k) {
      case 'time': case 'side': timeScene(out, labels, enter, k === 'side'); break;
      case 'count': case 'align': chromScene(out, labels, enter, k === 'align'); break;
      case 'fusion': fusionScene(out, labels, letters); break;
      case 'wall': wallScene(out); break;
      case 'gene': geneScene(out, labels, letters); break;
      case 'map': mapScene(out, labels); break;
    }
    // the renderer turns about the origin, so move the scene's centre there first
    // (a bead uses only its first point; a rod runs from its first point to its second)
    const shift = (list: number[], ends: number): void => {
      for (let i = 0; i < list.length; i += 10) {
        for (let e = 0; e < ends; e++) {
          const o = i + e * 3;
          list[o] = (list[o] ?? 0) - cam.cx; list[o + 1] = (list[o + 1] ?? 0) - cam.cy; list[o + 2] = (list[o + 2] ?? 0) - cam.cz;
        }
      }
    };
    shift(out.rods, 2); shift(out.beads, 1);
    gl3.draw({ ...out, proj: perspective(FOV, aspect, dist * 0.05, dist * 40), dist, fog: [1, 1, 1], rot, depth: k === 'time' ? W * 1.1 : W * 0.8, fogMax: k === 'time' ? 0.7 : 0.45, minR: (W / w) * 1.1, front: cam.front });

    const g = ctx;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const scale = h / 2 / tan, px = (p: V3): [number, number] => { const [x, y, z] = turn(p); return [w / 2 + (x * scale) / (dist - z), h / 2 - (y * scale) / (dist - z)]; };
    g.textBaseline = 'middle';
    g.font = '700 15px ui-monospace, "SF Mono", Menlo, Consolas, monospace'; g.textAlign = 'center';
    for (const [p, ch, fill, size] of letters) { const [x, y] = px(p); g.font = `700 ${size}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`; g.fillStyle = fill; g.fillText(ch, x, y + 0.5); }
    g.font = '600 13px "Avenir Next", Avenir, "Segoe UI", system-ui, sans-serif';
    g.lineJoin = 'round'; g.fillStyle = ink;
    for (const [p, text, side] of labels) {
      if (turn(p)[2] > cam.front) continue;                   // cut away with the scene
      let [x, y] = px(p);
      g.textAlign = side === 'right' ? 'right' : side === 'left' ? 'left' : side === 'leftalign' ? 'left' : 'center';
      if (side === 'right') x -= 10;
      if (side === 'left') x += 12;
      if (side === 'up') y -= 14;
      if (side === 'down') y += 14;
      x = Math.min(w - 4, Math.max(4, x)); y = Math.min(h - 10, Math.max(12, y));
      g.lineWidth = 4; g.strokeStyle = '#fff'; g.strokeText(text, x, y); g.fillText(text, x, y);
    }
  }

  canvas.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    yaw = Math.max(-1.3, Math.min(1.3, yaw + (e.clientX - drag[0]) * 0.008));
    pitch = Math.max(-0.9, Math.min(0.9, pitch + (e.clientY - drag[1]) * 0.006));
    drag = [e.clientX, e.clientY]; dirty = true;
  });
  const drop = (): void => { drag = null; };
  canvas.addEventListener('pointerup', drop); canvas.addEventListener('pointercancel', drop);
  const KEYS: Readonly<Partial<Record<string, [number, number]>>> = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] };
  canvas.addEventListener('keydown', (e) => {
    const d = KEYS[e.key];
    if (!d) return;
    e.preventDefault(); yaw += d[0]; pitch += d[1]; dirty = true;
  });
  const onResize = (): void => { dirty = true; };
  window.addEventListener('resize', onResize);
  showStep(step);
  Object.assign(cam, target);
  raf = requestAnimationFrame(frame);
  return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); gl3.lose(); };
}
