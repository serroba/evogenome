// "How DNA changes": the ideas the comparisons rest on, drawn flat. Five steps: a copying mistake (real letters of
// HBB, one new letter); one copy from each parent; each copy shuffled from two grandparents' (a sketch, with a button
// for another child); pieces from one ancestor cut shorter over the generations (a simulation); and differences
// counted as a clock (real numbers, from the three human genomes and the chimpanzee).
// Logic is in changing.ts. Hand-written teaching text: NOT yet reviewed by a biologist.
import * as data from './data.ts';
import { threeSchema } from './schemas.ts';
import type { Gene } from './data.ts';
import { guide, guess, recap } from './teach.ts';
import { svg, title } from './draw.ts';
import { el, put, fmt, bp, remember } from './ui.ts';
import { passOn, piecesLeft, shareOf, type Seg } from './changing.ts';

const STEPS = ['A copying mistake', 'One copy from each parent', 'Shuffled every generation', 'Pieces get shorter', 'Differences as a clock'] as const;
const INK = '#14261f', MUTED = '#5c6f66', LINE = '#c9d3cc', STAIN = '#7a2e8e';
/** The four grandparents' copies, two from each side. */
const GRAN = {
  mm: { name: 'your mother\'s mother', colour: '#a4307f' }, mf: { name: 'your mother\'s father', colour: '#e7a3c9' },
  fm: { name: 'your father\'s mother', colour: '#1f5fc4' }, ff: { name: 'your father\'s father', colour: '#9cc0f2' },
} as const;
type Gran = keyof typeof GRAN;
const GENS: readonly { g: number; label: string; who: string }[] = [
  { g: 1, label: '1 generation', who: 'a child of a Neandertal parent' },
  { g: 3, label: '3', who: 'a great-grandchild' },
  { g: 80, label: '80', who: 'about the time of the oldest modern human genomes from Europe, 45,000 years ago' },
  { g: 1700, label: '1,700', who: 'today, about 50,000 years after the meeting' },
];
const TYPICAL = 150_000_000;   // letters in a middling human chromosome, to turn a share of one into letters
const WHO_CHANGE = 17;   // which of the letters shown is changed in the child's copy (a made-up change, marked so)

interface Text { lead?: string; see: string; why: string; try: string | HTMLElement; deeper?: string }

export function showChange(view: HTMLElement, params: URLSearchParams): () => void {
  const tabs = el('ol', { class: 'steptabs' }), nav = el('span', { class: 'stepnav' }), tools = el('span', { class: 'stepnav' });
  const figure = el('div', { class: 'readfig' }), panel = el('section', { class: 'step', 'aria-live': 'polite' });
  const btn = (name: string, hint: string, fn: () => void, cls = ''): HTMLButtonElement => el('button', { type: 'button', title: hint, class: cls, onclick: fn }, name);
  put(view,
    el('section', { class: 'intro tight' },
      el('h1', {}, 'How DNA changes'),
      el('p', {}, 'Why no two people have the same DNA, how it is passed on, and why counting differences tells how long ago two groups parted. '
        + 'The ideas behind every comparison on this site. The letters and the counts are real; the family pictures are sketches, marked so.')),
    tabs,
    el('div', { class: 'trackwrap' }, el('div', { class: 'controls' }, el('span', { class: 'where' }), tools, nav), figure),
    panel);

  const asked = Math.round(Number(params.get('step') ?? '1'));
  let step = Math.min(STEPS.length, Math.max(1, Number.isFinite(asked) ? asked : 1)) - 1;
  const askedChild = Math.round(Number(params.get('child') ?? '1'));
  let child = Number.isFinite(askedChild) && askedChild >= 1 ? askedChild : 1;
  let gen = Math.max(0, GENS.findIndex((x) => String(x.g) === params.get('gen')));
  let alive = true;
  const gone = (): boolean => !alive;

  let letters = '', gene: Gene | null = null, differ: Readonly<Record<string, number>> | null = null, loaded = false;
  void (async () => {
    try {
      const hit = await data.findGene('human', 'HBB').catch(() => null);
      if (hit) { gene = hit.gene; letters = await data.seq('human', hit.chrom, hit.gene.s, Math.min(hit.gene.e, hit.gene.s + 36)); }
      differ = (await data.json('three/genome.json', threeSchema)).differ_per_1000;
    } catch (e) { console.warn(e); }
    loaded = true;
    if (!gone()) show();
  })();

  const address = (): string => {
    const q = new URLSearchParams({ step: String(step + 1) });
    if (step === 2 && child > 1) q.set('child', String(child));
    if (step === 3) q.set('gen', String(GENS[gen]?.g ?? 1));
    return `#/change?${q.toString()}`;
  };
  function goTo(i: number): void { step = Math.min(STEPS.length - 1, Math.max(0, i)); show(); }

  function show(): void {
    history.replaceState(null, '', address());
    remember('change', step, STEPS.length, STEPS[step] ?? '');
    put(tabs, STEPS.map((name, i) => el('li', {}, el('button', { type: 'button', class: i === step ? 'on' : '', 'aria-current': i === step ? 'step' : null, onclick: () => { goTo(i); } },
      el('b', {}, String(i + 1)), el('span', { class: 'name' }, ` ${name}`)))));
    put(nav,
      step > 0 ? btn('Back', `Back to: ${STEPS[step - 1] ?? ''}`, () => { goTo(step - 1); }) : null,
      step < STEPS.length - 1 ? btn(`Next: ${STEPS[step + 1] ?? ''}`, 'Next step', () => { goTo(step + 1); }, 'go') : el('a', { class: 'go', href: '#/compare' }, 'Next chapter: Compare two'));
    put(tools,
      step === 2 ? btn('Another child', 'The same parents, another child: a different shuffle', () => { child++; show(); }) : null,
      step === 3 ? GENS.map((x, k) => el('button', { type: 'button', class: k === gen ? 'on' : '', 'aria-pressed': String(k === gen), onclick: () => { gen = k; show(); } }, x.label)) : null);
    if (!loaded) { put(figure, el('p', { class: 'hint' }, 'Reading the genomes…')); put(panel); return; }
    const t = [mistake, parents, shuffled, shorter, clock][step]?.() ?? null;
    put(panel,
      el('p', { class: 'count' }, `Step ${step + 1} of ${STEPS.length}`),
      el('h2', {}, STEPS[step]),
      t ? guide(t) : el('p', { class: 'warn' }, 'The data this step needs is not available. Check that the data folder is complete.'),
      step === STEPS.length - 1 ? recap('What changes, and how it is passed on', [
        'Every child carries about 60 new letters that neither parent had: copying mistakes, almost all harmless.',
        'You get one copy of each chromosome from each parent, and each of those copies is a new shuffle of two grandparents\' copies.',
        'So DNA from one ancestor comes down in pieces that get shorter every generation, and new letters pile up in groups that stay apart.',
        'Counting the letters that differ tells how long ago two groups parted. The next chapters count them.',
      ], [{ href: '#/compare', label: 'Next chapter: Compare two' }, { href: '#/relatives', label: 'Meet the relatives: Neandertals and Denisovans' }]) : null);
  }

  // ----- step 1: a copying mistake -----
  function mistake(): Text | null {
    if (letters.length < WHO_CHANGE + 1 || !gene) { put(figure); return null; }
    const was = letters.charAt(WHO_CHANGE), now = was === 'T' ? 'C' : 'T';
    const row = (label: string, s: string, mark: boolean): HTMLElement => el('div', { class: 'copyrow' }, el('span', { class: 'who' }, label),
      el('code', {}, Array.from(s, (c, i) => el('span', { class: mark && i === WHO_CHANGE ? 'new' : '' }, c))));
    put(figure,
      row('Parent\'s copy', letters, false),
      row('Child\'s copy', letters.slice(0, WHO_CHANGE) + now + letters.slice(WHO_CHANGE + 1), true),
      el('p', { class: 'fine' }, `The first ${String(letters.length)} letters of the ${gene.n} gene on chromosome 11 are real. The changed letter is made up, to show what one looks like.`));
    return {
      see: `The start of the ${gene.n} gene, from the first chapter, as a parent passes it on. Every time a cell divides, all three billion letters are copied. The copying is extraordinarily careful, but not perfect: here one ${was} has become a ${now}.`,
      why: 'A change like this in the cells that make eggs or sperm is passed on to a child, and to the child\'s children. Almost all such changes fall between genes, or change nothing that matters; a few cause disease, like the letter that causes sickle-cell disease; very rarely one helps. '
        + 'This is where all the differences between people, and between species, begin. Scientists call such a change a [[mutation]].',
      deeper: 'Counted by reading the whole genomes of parents and their children: a child carries on average about 60 to 70 new letters, more the older the father is (about one or two more for every year of his age), because the cells that make sperm keep dividing throughout life. Out of about 6 billion letters in the two copies, that is roughly one new letter in every 100 million.',
      try: guess('How many new letters did you get, in all your DNA, that neither of your parents had?', [
        { label: 'None', reply: 'Every child has some. The copying is very careful, but there are 6 billion letters to copy.' },
        { label: 'About 60', right: true, reply: 'Yes: about 60 to 70, in 6 billion letters. You are a slightly new edition.' },
        { label: 'About 60,000', reply: 'Far fewer. If copying were that careless, genes would break much more often.' },
      ]),
    };
  }

  // ----- step 2: one copy from each parent -----
  function parents(): Text {
    const W = 1000, s = svg('svg', { viewBox: `0 0 ${String(W)} 200`, class: 'readsvg family', role: 'img',
      'aria-label': 'A sketch: your mother\'s two copies of one chromosome and your father\'s two; you get one copy from each.' });
    const bar = (x: number, y: number, w: number, segs: readonly Seg[], label: string): void => {
      s.append(svg('text', { x, y: y - 6, class: 'lab' }, label));
      for (const g of segs) s.append(svg('rect', { x: x + g.from * w, y, width: Math.max(1, (g.to - g.from) * w), height: 14, fill: GRAN[g.who as Gran].colour }, title(`From ${GRAN[g.who as Gran].name}`)));
      s.append(svg('rect', { x, y, width: w, height: 14, rx: 3, fill: 'none', stroke: INK, 'stroke-width': 1 }));
    };
    const whole = (who: Gran): Seg[] => [{ from: 0, to: 1, who }];
    bar(20, 40, 420, whole('mm'), 'Your mother: her copy from her mother');
    bar(20, 82, 420, whole('mf'), 'and her copy from her father');
    bar(560, 40, 420, whole('fm'), 'Your father: his copy from his mother');
    bar(560, 82, 420, whole('ff'), 'and his copy from his father');
    bar(290, 150, 420, passOn('mm', 'mf', 1), 'You: one copy from your mother…');
    bar(290, 186, 420, passOn('fm', 'ff', 101), '…and one from your father');
    s.setAttribute('viewBox', `0 0 ${String(W)} 210`);
    s.append(svg('path', { d: 'M230,104 L400,132', stroke: MUTED, fill: 'none', 'stroke-dasharray': '4 4' }), svg('path', { d: 'M770,104 L600,170', stroke: MUTED, fill: 'none', 'stroke-dasharray': '4 4' }));
    put(figure, s, el('p', { class: 'fine' }, 'A sketch, not data: one chromosome, coloured by which grandparent each stretch came from.'));
    return {
      see: 'One chromosome in a family, coloured by grandparent. Your mother has [[two copies]] of it, one from each of her parents; so does your father. You get one copy from each of them.',
      why: 'This is why you resemble both parents and are a copy of neither. It is true of all 23 chromosomes, so half your DNA comes from your mother and half from your father. '
        + 'Look at the copy you got from your mother: it is not one of her two copies. It is a mix of both. The next step shows how.',
      try: 'Compare the colours of your two copies with your parents\' four.',
    };
  }

  // ----- step 3: shuffled every generation -----
  function shuffled(): Text {
    const fromMum = passOn('mm', 'mf', child), fromDad = passOn('fm', 'ff', child + 100);
    const W = 1000, s = svg('svg', { viewBox: `0 0 ${String(W)} 120`, class: 'readsvg family', role: 'img',
      'aria-label': `Child ${String(child)}: the copy from the mother is ${pct(shareOf(fromMum, 'mm'))} from her mother; the copy from the father is ${pct(shareOf(fromDad, 'fm'))} from his mother.` });
    const bar = (y: number, segs: readonly Seg[], label: string): void => {
      s.append(svg('text', { x: 0, y: y - 6, class: 'lab' }, label));
      for (const g of segs) s.append(svg('rect', { x: g.from * W, y, width: Math.max(1, (g.to - g.from) * W), height: 22, fill: GRAN[g.who as Gran].colour }, title(`From ${GRAN[g.who as Gran].name}`)));
    };
    bar(24, fromMum, `From your mother: ${pct(shareOf(fromMum, 'mm'))} her mother's, ${pct(shareOf(fromMum, 'mf'))} her father's`);
    bar(84, fromDad, `From your father: ${pct(shareOf(fromDad, 'fm'))} his mother's, ${pct(shareOf(fromDad, 'ff'))} his father's`);
    put(figure, s,
      el('p', { class: 'legend' }, (Object.keys(GRAN) as Gran[]).map((k) => el('span', { class: 'swatchname' }, el('span', { class: 'swatch', style: `background:${GRAN[k].colour}` }), GRAN[k].name))),
      el('p', { class: 'fine' }, `A sketch, not data: child number ${String(child)} of the same parents. Where the two copies are swapped is drawn at random, as it happens in life.`));
    return {
      see: 'Your two copies of one chromosome, close up. Before an egg or a sperm is made, the parent\'s two copies lie side by side and swap stretches at one or more places. So the copy you got from your mother is part her mother\'s, part her father\'s.',
      why: 'Each egg and each sperm gets a different shuffle, which is why brothers and sisters are not alike, except identical twins. '
        + 'And because the shuffle happens again in every generation, DNA from any one ancestor comes down in pieces: whole at first, then cut again and again.',
      try: guess('Did you get exactly a quarter of your DNA from each grandparent?', [
        { label: 'Yes, exactly', reply: 'Press "Another child" a few times and read the shares above the picture. They move around.' },
        { label: 'About a quarter, but it varies', right: true, reply: 'Yes: about a quarter on average, but the shuffle is random, so some people carry noticeably more from one grandparent than another. Press "Another child" to see it.' },
      ]),
    };
  }
  const pct = (x: number): string => `${String(Math.round(100 * x))}%`;

  // ----- step 4: pieces get shorter -----
  function shorter(): Text {
    const now = GENS[gen] ?? GENS[0];
    const g = now?.g ?? 1, ps = piecesLeft(g, 7 + g);
    const W = 1000, s = svg('svg', { viewBox: `0 0 ${String(W)} 70`, class: 'readsvg family', role: 'img',
      'aria-label': `After ${fmt(g)} ${g === 1 ? 'generation' : 'generations'}: ${String(ps.length)} ${ps.length === 1 ? 'piece' : 'pieces'} from the Neandertal ancestor.` });
    s.append(svg('rect', { x: 0, y: 24, width: W, height: 22, rx: 4, fill: LINE }));
    for (const p of ps) s.append(svg('rect', { x: p.from * W, y: 24, width: Math.max(1.5, (p.to - p.from) * W), height: 22, fill: STAIN }));
    s.append(svg('text', { x: 0, y: 14, class: 'lab' }, `One chromosome, ${fmt(g)} ${g === 1 ? 'generation' : 'generations'} on: ${now?.who ?? ''}`));
    const longest = Math.max(...ps.map((p) => p.to - p.from));
    put(figure, s,
      el('p', { class: 'legend' }, el('span', { class: 'swatchname' }, el('span', { class: 'swatch', style: `background:${STAIN}` }), 'from the Neandertal ancestor'),
        el('span', { class: 'swatchname' }, el('span', { class: 'swatch', style: `background:${LINE}` }), 'from everyone else'),
        ` ${String(ps.length)} ${ps.length === 1 ? 'piece' : 'pieces'}. On a chromosome of ${bp(TYPICAL)}, the longest would be about ${bp(Math.round(longest * TYPICAL / 1000) * 1000)}.`),
      el('p', { class: 'fine' }, 'A simulation, not data: where the pieces fall is random; how long they are on average follows from how often copies are shuffled.'));
    return {
      see: `One chromosome, followed down the generations from a child with one Neandertal parent. Purple is DNA from the Neandertal; grey, from everyone else. Now: ${now?.who ?? ''}.`,
      why: 'In the first generation, a whole copy is Neandertal. Each generation after, the shuffle cuts the pieces again and passes on only some of them. After a few generations they are small pieces scattered along the chromosome; after hundreds, tiny ones. '
        + 'This works like a clock: the shorter the pieces, the longer ago the meeting. It is how scientists date when our ancestors had children with Neandertals, about 50,000 years ago.',
      deeper: 'The oldest modern human genomes from Europe, about 45,000 years old (from Ranis in Germany and Zlatý kůň in Czechia), carry Neandertal pieces several million letters long, because their meeting was only some 80 generations before them. In people today most pieces are under 100,000 letters. '
        + 'The share stays at about 2% rather than shrinking to nothing because it is spread across the whole population, not followed down one family. The simulation uses one and a half shuffles per chromosome per generation, about average for human chromosomes.',
      try: 'Press the generations in turn: 1, 3, 80, 1,700. Watch the purple break up.',
    };
  }

  // ----- step 5: differences as a clock -----
  function clock(): Text | null {
    const d = differ;
    if (!d) { put(figure); return null; }
    const rows: { key: string; label: string; ago: string }[] = [
      { key: 'neandertal_denisovan', label: 'The Neandertal and the Denisovan', ago: 'parted about 450,000 years ago' },
      { key: 'living_neandertal', label: 'A living person and the Neandertal', ago: 'parted about 650,000 years ago' },
      { key: 'living_chimpanzee', label: 'A living person and the chimpanzee', ago: 'parted about 6.5 million years ago' },
    ];
    const most = Math.max(...rows.map((r) => d[r.key] ?? 0)), W = 1000, L = 330, rowH = 40;
    const s = svg('svg', { viewBox: `0 0 ${String(W)} ${String(rows.length * rowH + 10)}`, class: 'readsvg clock', role: 'img',
      'aria-label': rows.map((r) => `${r.label}: ${(d[r.key] ?? 0).toFixed(1)} letters in 1,000 differ`).join('; ') });
    rows.forEach((r, i) => {
      const y = 8 + i * rowH, v = d[r.key] ?? 0, w = (v / most) * (W - L - 80);
      s.append(svg('text', { x: 0, y: y + 13, class: 'lab' }, r.label), svg('text', { x: 0, y: y + 28, class: 'lab muted' }, r.ago));
      s.append(svg('rect', { x: L, y: y + 4, width: Math.max(2, w), height: 20, rx: 3, fill: i === rows.length - 1 ? INK : STAIN }));
      s.append(svg('text', { x: L + w + 8, y: y + 19, class: 'lab' }, `${v.toFixed(1)} in 1,000`));
    });
    const n = d['living_neandertal'] ?? 0, c = d['living_chimpanzee'] ?? 0, times = Math.round(c / Math.max(1e-9, n));
    put(figure, s, el('p', { class: 'fine' }, 'Measured on this site from the genomes of 2,504 living people, a Neandertal, a Denisovan and the chimpanzee, over the letters that could be read in all of them. Dates are published estimates.'));
    return {
      see: 'How many letters in every 1,000 differ between two genomes, for three pairs that parted at different times. The counts are real, measured on this site.',
      why: 'Once two groups stop having children together, each piles up its own new letters, and nothing mixes them back. So the longer ago they parted, the more letters differ. '
        + `The chimpanzee line parted from ours about ten times longer ago than the Neandertal line did, and differs at about ${String(times)} times as many letters. The clock is rough, but it runs.`,
      deeper: 'The clock is not exact: new letters arise at slightly different rates in different species and in different parts of the genome, and some old variety is shared by groups that have since parted, which makes recent splits look a little older. '
        + 'Two living people differ at about 0.8 letters in 1,000, but that is not a split between groups: it is variety carried within one population.',
      try: guess('The chimpanzee line parted from ours ten times longer ago than the Neandertal line. How many times more letters would you expect to differ?', [
        { label: 'About the same', reply: 'Then time would leave no mark. Look at the bars.' },
        { label: 'About ten times as many', right: true, reply: `Yes. Measured here: ${c.toFixed(1)} against ${n.toFixed(1)} in 1,000, about ${String(times)} times as many.` },
        { label: 'A hundred times as many', reply: 'Too many: the count grows roughly in step with time, not faster.' },
      ]),
    };
  }

  show();
  return () => { alive = false; };
}
