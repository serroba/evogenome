// One new letter, inheritance, shuffling, and two clocks that answer different questions.
// Steps 1 and 5 can use the genome store. Label the illustrations when it is absent.
// Logic is in changing.ts. Hand-written teaching text: NOT yet reviewed by a biologist.
import * as data from './data.ts';
import { threeSchema, type Three } from './schemas.ts';
import { guide, guess, recap, type Guide } from './teach.ts';
import { svg, title } from './draw.ts';
import { el, publicPreview, put, fmt, bp, remember } from './ui.ts';
import { traceDNA } from './introgression.ts';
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
  { g: 80, label: '80', who: 'roughly the gap between an ancient meeting and the lives of the people found at Ranis' },
  { g: 1700, label: '1,700', who: 'about 49,000 years later, assuming 29 years per generation' },
];
const TYPICAL = 150_000_000;   // letters in a middling human chromosome, to turn a share of one into letters
const EXAMPLE = 'AGTCCAGGTACTCGATACGT';
const WHO_CHANGE = 9;

async function referenceLetters(): Promise<string | null> {
  try {
    const hit = await data.findGene('human', 'HBB');
    if (!hit) return null;
    const seq = await data.seq('human', hit.chrom, hit.gene.s, Math.min(hit.gene.e, hit.gene.s + EXAMPLE.length));
    return seq.length > WHO_CHANGE && /^[ACGT]+$/.test(seq) ? seq : null;
  } catch { return null; }
}

export function showChange(view: HTMLElement, params: URLSearchParams): () => void {
  const tabs = el('ol', { class: 'steptabs' }), nav = el('span', { class: 'stepnav' }), tools = el('span', { class: 'stepnav' });
  const figure = el('div', { class: 'readfig' }), panel = el('section', { class: 'step', 'aria-live': 'polite' });
  const btn = (name: string, hint: string, fn: () => void, cls = ''): HTMLButtonElement => el('button', { type: 'button', title: hint, class: cls, onclick: fn }, name);
  put(view,
    el('section', { class: 'intro tight' },
      el('h1', {}, 'How DNA changes'),
      el('p', {}, 'Follow one letter from parent to child. Then see how new letters and reshuffled pieces of DNA leave different clues about time.')),
    tabs,
    el('div', { class: 'trackwrap' }, el('div', { class: 'controls' }, el('span', { class: 'where' }), tools, nav), figure),
    panel);

  const asked = Math.round(Number(params.get('step') ?? '1'));
  let step = Math.min(STEPS.length, Math.max(1, Number.isFinite(asked) ? asked : 1)) - 1;
  const askedChild = Math.round(Number(params.get('child') ?? '1'));
  let child = Number.isFinite(askedChild) && askedChild >= 1 ? askedChild : 1;
  let gen = Math.max(0, GENS.findIndex((x) => String(x.g) === params.get('gen')));
  let alive = true;
  let letters: string | null = null, counts: Three | null = null;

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
      step < STEPS.length - 1 ? btn('Next · ' + (STEPS[step + 1] ?? ''), 'Next step', () => { goTo(step + 1); }, 'go') : el('a', { class: 'go', href: '#/' }, 'Try the molecular clock'));
    put(tools,
      step === 2 ? btn('Another child', 'The same parents, another child: a different shuffle', () => { child++; show(); }) : null,
      step === 3 ? GENS.map((x, k) => el('button', { type: 'button', class: k === gen ? 'on' : '', 'aria-pressed': String(k === gen), onclick: () => { gen = k; show(); } }, x.label)) : null);
    const t = ([mistake, parents, shuffled, shorter, clock][step] ?? mistake)();
    put(panel,
      el('p', { class: 'count' }, `Step ${step + 1} of ${STEPS.length}`),
      el('h2', {}, STEPS[step]),
      step === 3 ? el('a', { href: traceDNA }, 'See a real stretch of Neandertal DNA on chromosome 11 →') : null,
      guide(t),
      step === STEPS.length - 1 ? recap('Two ways to read time in DNA', [
        'New letters can accumulate on both branches of a family tree. Their number helps us estimate when two copies of DNA shared an ancestor.',
        'Shuffling tends to shorten inherited pieces over generations. Their lengths help us estimate when groups had children together.',
      ], [{ href: '#/', label: 'Try the molecular clock' }, { href: '#/variation', label: 'How common can a new letter become?' },
        { href: '#/denny', label: 'Meet a family from two branches' }]) : null);
  }

  // ----- step 1: a copying mistake -----
  function drawLetters(): void {
    const seq = letters ?? EXAMPLE;
    const now = seq.charAt(WHO_CHANGE) === 'T' ? 'C' : 'T';
    const row = (label: string, s: string, mark: boolean): HTMLElement => el('div', { class: 'copyrow' }, el('span', { class: 'who' }, label),
      el('code', {}, Array.from(s, (c, i) => el('span', { class: mark && i === WHO_CHANGE ? 'new' : '' }, c))));
    put(figure,
      row('Parent’s copy', seq, false),
      row('Child’s copy', seq.slice(0, WHO_CHANGE) + now + seq.slice(WHO_CHANGE + 1), true),
      el('p', { class: 'fine' }, letters
        ? 'A stretch of the HBB gene from the human reference genome. The change in the child is imaginary.'
        : 'Illustration with made-up DNA letters and one change highlighted.'));
  }
  function mistake(): Guide {
    drawLetters();
    return {
      see: 'Read the two rows from left to right. The child has a different letter in one spot. A change in DNA is called a [[mutation]].',
      why: 'A new letter in an egg or sperm can pass to a child. If that child passes it on too, future generations may carry it. Some new letters disappear after just one generation.',
      deeper: el('p', {}, 'Scientists compare children’s DNA with their parents’ DNA to count new letters. The average varies with the parents’ ages. ',
        el('a', { href: 'https://www.nature.com/articles/nature24018' }, 'Read the family study')),
      try: guess('On average, how many single letters are new in a child’s DNA?', [
        { label: 'None', reply: 'Copying is very accurate, but there are billions of letters to copy.' },
        { label: 'About 60', right: true, reply: 'Yes. Researchers typically find about 60 to 70 across both copies of a child’s genome.' },
        { label: 'About 60,000', reply: 'Far fewer. Only about one in a hundred million letters changes in a generation.' },
      ]),
    };
  }

  // ----- step 2: one copy from each parent -----
  function parents(): Guide {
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
      why: 'The chromosome you got from your mother can contain stretches from both of her parents. Follow the two shades of pink to see where the stretches came from.',
      try: 'Compare the colours of your two copies with your parents\' four.',
    };
  }

  // ----- step 3: shuffled every generation -----
  function shuffled(): Guide {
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
  function shorter(): Guide {
    const now = GENS[gen] ?? GENS[0];
    const g = now?.g ?? 1, ps = piecesLeft(g, 7 + g);
    const W = 1000, s = svg('svg', { viewBox: '0 0 1000 24', class: 'readsvg family', role: 'img',
      'aria-label': `After ${fmt(g)} ${g === 1 ? 'generation' : 'generations'}: ${String(ps.length)} ${ps.length === 1 ? 'piece' : 'pieces'} of Neandertal ancestry.` });
    s.append(svg('rect', { x: 0, y: 0, width: W, height: 24, rx: 4, fill: LINE }));
    for (const p of ps) s.append(svg('rect', { x: p.from * W, y: 0, width: Math.max(1.5, (p.to - p.from) * W), height: 24, fill: STAIN }));
    const longest = Math.max(...ps.map((p) => p.to - p.from));
    put(figure, el('p', {}, el('strong', {}, fmt(g) + (g === 1 ? ' generation' : ' generations')), ' · ' + (now?.who ?? '')), s,
      el('p', { class: 'legend' }, el('span', { class: 'swatchname' }, el('span', { class: 'swatch', style: `background:${STAIN}` }), 'Neandertal ancestry'),
        el('span', { class: 'swatchname' }, el('span', { class: 'swatch', style: `background:${LINE}` }), 'Other ancestry'),
        ` ${String(ps.length)} ${ps.length === 1 ? 'piece' : 'pieces'}. On a chromosome of ${bp(TYPICAL)}, the longest would be about ${bp(Math.round(longest * TYPICAL / 1000) * 1000)}.`),
      el('p', { class: 'fine' }, 'Simulation of a different example at each time. The smallest pieces are widened so you can see them.'));
    return {
      see: 'The purple pieces came from Neandertal ancestors. Each time a parent passes on DNA, shuffling can break long pieces into shorter ones.',
      why: 'Shorter pieces on average suggest more generations have passed since two groups had children together. To estimate when they met, scientists look at many pieces and how often DNA gets shuffled.',
      deeper: el('div', {},
        el('p', {}, 'Ancient people from Ranis and Zlatý kůň carried long Neandertal pieces. One model put the meeting 56 to 98 generations before they lived. Combining this with a radiocarbon date and assuming 29 years per generation gave an estimate of 45,000 to 49,000 years ago. ',
          el('a', { href: 'https://www.nature.com/articles/s41586-024-08420-x' }, 'Read the study')),
        el('p', {}, 'This simplified model assumes 1.5 shuffles per chromosome per generation on average. In later generations it assumes about 2% Neandertal ancestry across a population. An individual can inherit more or less.')),
      try: 'Choose 80 generations, then 1,700. Which example has longer stretches of purple?',
    };
  }

  // ----- step 5: molecular clock -----
  function drawClock(): void {
    const observed = counts;
    const measured = [
      ['living_living', 'Two living people'],
      ['neandertal_denisovan', 'Neandertal and Denisovan'],
      ['living_neandertal', 'Living person and Neandertal'],
      ['living_chimpanzee', 'Living person and chimpanzee'],
    ] as const;
    const rows = measured.flatMap(([key, label]) => {
      const value = observed?.differ_per_1000[key];
      return value !== undefined && observed && observed.compared > 0 ? [{ label, value: value * 10 }] : [];
    });
    const actual = rows.length >= 2;
    const examples = actual ? rows : [
      { label: 'A more recent shared ancestor', value: 3 },
      { label: 'Twice as far back', value: 6 },
      { label: 'Four times as far back', value: 12 },
    ];
    const maximum = Math.max(1, ...examples.map(row => row.value));
    put(figure,
      el('p', { 'data-clock-source': actual ? 'measured' : 'illustration' },
        el('strong', {}, actual ? 'Measured differences' : 'Illustration with invented numbers'), ' · average per 10,000 DNA letters'),
      examples.map(({ label, value }) => el('div', { class: 'human-rate' },
        el('span', {}, label),
        el('span', { class: 'human-bar' },
          svg('svg', { class: 'clock', width: '100%', height: 12, style: 'display:block', 'aria-hidden': 'true' },
            svg('rect', { width: String(value * 100 / maximum) + '%', height: 12, fill: STAIN }))),
        el('strong', {}, actual ? value.toFixed(1) : String(value)))),
      el('p', { class: 'fine' }, actual && observed
        ? 'Based on ' + fmt(observed.compared) + ' comparable positions. Living people are averaged across 2,504 people. Each ancient genome represents one person.'
        : 'Each pair is sampled today. The model assumes the same average rate of change on both branches. Individual stretches will vary.'));
  }

  function clock(): Guide {
    drawClock();
    return {
      see: 'Each bar compares two copies of DNA. New letters can appear on either branch after the copies share an ancestor. Over longer times, we expect more differences on average.',
      why: 'A molecular clock uses an estimated rate of change to turn a count of differences into a time estimate. Two DNA copies can have a shared ancestor long before their populations split. And groups can meet again.',
      deeper: el('div', {},
        el('p', {}, 'To set the clock, scientists can count new letters in families and estimate years per generation. The rate varies across species and stretches of DNA. A sample from an ancient bone also has fewer generations of change than a sample from today.'),
        el('p', {}, 'For two present-day copies at the same steady rate, divide the number of differences by the combined rate on both branches. This simple rule works best when changes are rare and have little effect on survival or reproduction. ',
          el('a', { href: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4642934/' }, 'How researchers calibrate the clock'))),
      try: guess('Keep the same number of differences. What if the clock ran twice as fast on both branches?', [
        { label: 'Half as much time', right: true, reply: 'Exactly. A faster clock needs less time to build up the same number of differences.' },
        { label: 'The same time', reply: 'The count stayed the same, but the new rate changes how long we think it took.' },
        { label: 'Twice as much time', reply: 'A clock running twice as fast would reach the same count sooner.' },
      ]),
    };
  }

  // Refresh just the relevant figure so a slow request never resets an answer or a later step.
  show();
  if (publicPreview) return () => { alive = false; };
  void referenceLetters().then(seq => {
    letters = seq;
    if (alive && step === 0 && letters) drawLetters();
  });
  void data.optionalJson('three/genome.json', threeSchema).then(t => {
    counts = t;
    if (alive && step === 4 && counts) drawClock();
  });
  return () => { alive = false; };
}
