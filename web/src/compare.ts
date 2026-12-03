// "Compare two": any two living things side by side, from whole cells down to single protein building blocks.
// Four steps: two cell models; their chromosomes to one scale; threads joining matched genes; one matched gene, aligned.
// Models and teaching text are in comparing.ts. Hand-written teaching text: NOT yet reviewed by a biologist.
import * as data from './data.ts';
import type { Match, Meta, Organism } from './data.ts';
import { comparePairSchema } from './schemas.ts';
import { el, put, fmt, bp, link, remember, hex } from './ui.ts';
import { createStage, perspective, type DrawOptions, type Stage } from './gl.ts';
import { align, type Alignment } from './align.ts';
import {
  PARTS, PART_ORDER, KINDS, THREADS, kindOf, partsCompared, buildCell, standing, lying, along, between, orient, pairFile, median, pickMatch, columns, FAMOUS,
  type CellModel, type Column, type KindId, type PartId, type Pose, type V3,
} from './comparing.ts';

type RGB = [number, number, number];
const FOV = (30 * Math.PI) / 180;
const STEPS = ['Two cells', 'The chromosomes, to scale', 'Matching genes', 'One gene, letter by letter'] as const;
const RIBBON = ['#7a2e8e', '#2466d6', '#1f9d55', '#c98a00', '#d63a3a', '#0f8a8a', '#8a5a2b', '#5c6f66'];
const COLUMN_COLOUR: Readonly<Record<Column, string>> = { same: '#1f9d55', alike: '#c98a00', diff: '#d63a3a', gap: '#c9d3cc' };
const SPACING = 0.38;                            // between two building blocks in step 4

const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const mixRGB = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const micro = (um: number): string => (um >= 1 ? `${fmt(um)} thousandths of a millimetre` : `${um.toFixed(1)} thousandths of a millimetre`);
const nuclear = (m: Meta): Meta['chromosomes'] => m.chromosomes.filter((c) => c.type === 'Chromosome');
const pct = (n: number, of: number): string => `${of > 0 ? Math.round((100 * n) / of) : 0}%`;

/** Turning by pitch (about x) then yaw (about y): the 3x3 matrix for gl.ts, and the same turn for points drawn on the flat overlay. */
function turner(pitch: number, yaw: number): { rot: number[]; turn: (q: V3) => V3 } {
  const cx = Math.cos(pitch), sx = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
  return {
    rot: [cy, 0, -sy, sy * sx, cx, cy * sx, sy * cx, -sx, cy * cx],
    turn: ([x, y, z]) => [cy * x + sy * sx * y + sy * cx * z, cx * y - sx * z, -sy * x + cy * sx * y + cy * cx * z],
  };
}

interface Picked { match: Match; aln: Alignment | null; cols: Column[]; note: string | null }

export function showCompare(view: HTMLElement, params: URLSearchParams): () => void {
  const canvas = el('canvas', { class: 'helix', tabindex: '0', role: 'img' });
  const over = el('canvas', { class: 'helixover', 'aria-hidden': 'true' });
  const where = el('p', { class: 'where', 'aria-live': 'polite' });
  const pickers = el('div', { class: 'pickers' }), tabs = el('ol', { class: 'steptabs' });
  const panel = el('section', { class: 'step', 'aria-live': 'polite' }), nav = el('span', { class: 'stepnav' }), tools = el('span', { class: 'stepnav' });
  const btn = (name: string, title: string, fn: () => void, cls = ''): HTMLButtonElement => el('button', { type: 'button', title, class: cls, onclick: fn }, name);
  put(view,
    el('section', { class: 'intro tight' },
      el('h1', {}, 'Compare two living things'),
      el('p', {}, 'Choose any two. Start with their cells, then zoom in to their chromosomes, their genes, and the building blocks of one protein, to see what they share and where they differ.')),
    pickers, tabs,
    el('div', { class: 'trackwrap' },
      el('div', { class: 'controls' }, where, tools, nav),
      el('div', { class: 'helixwrap compare' }, canvas, over)),
    panel);

  let made: Stage | null = null;
  try { made = createStage(canvas); } catch (e) { console.warn(e); }
  const flatCtx = over.getContext('2d');
  if (!made || !flatCtx) {
    put(panel, el('p', { class: 'warn' }, 'This chapter needs WebGL2, which this browser does not offer. You can still ', el('a', { href: '#/genomes' }, 'explore the real genomes'), '.'));
    return () => undefined;
  }
  const stage = made, g2 = flatCtx;
  const css = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const inkCss = css('--ink'), ink = hex(inkCss), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const GREY = hex('#c9d3cc'), LIGHT = hex('#e4dcea'), STAIN = hex(css('--stain'));

  // ----- state; everything a link needs is in the address -----
  const asked = Math.round(Number(params.get('step') ?? '1'));
  let step = Math.min(STEPS.length, Math.max(1, Number.isFinite(asked) ? asked : 1)) - 1;
  let focus: PartId | null = null, toScale = params.get('scale') === 'true';
  let only: { side: 'a' | 'b'; name: string } | null = null;
  const on = /^([ab]):(.+)$/.exec(params.get('on') ?? '');
  if (on?.[1] === 'a' || on?.[1] === 'b') only = { side: on[1], name: on[2] ?? '' };
  let wantGene = params.get('gene');
  let orgs: Organism[] = [], A: Organism | null = null, B: Organism | null = null, metaA: Meta | null = null, metaB: Meta | null = null;
  let cellA: CellModel | null = null, cellB: CellModel | null = null, kindA: KindId = 'ape', kindB: KindId = 'ape';
  let rows: Match[] | null = null, rowsError: string | null = null, picked: Picked | null = null;
  let lengths: { a: number[]; b: number[] } | null = null;
  let pitch = 0.3, chromPitch = 0, yaw = 0, clock = 0, last = 0, raf = 0, dirty = true, lay = step >= 2 ? 1 : 0;
  let alnW = 0, alnX = 0;                         // step 4: how wide the view is, and where it is centred, in bead spacings
  let alive = true;
  const gone = (): boolean => !alive;

  const address = (): string => {
    const q = new URLSearchParams({ a: A?.slug ?? '', b: B?.slug ?? '', step: String(step + 1) });
    if (toScale) q.set('scale', 'true');
    if (only) q.set('on', `${only.side}:${only.name}`);
    if (picked) q.set('gene', picked.match[0]);
    return `#/compare?${q.toString()}`;
  };
  const save = (): void => { history.replaceState(null, '', address()); remember('compare', step, STEPS.length, STEPS[step] ?? ''); };

  // ----- loading -----
  void (async () => {
    orgs = await data.catalog();
    const by = (s: string | null): Organism | undefined => orgs.find((o) => o.slug === s);
    A = by(params.get('a')) ?? by('yeast') ?? orgs[0] ?? null;
    B = by(params.get('b')) ?? by('human') ?? orgs[1] ?? null;
    if (A && A.slug === B?.slug) B = orgs.find((o) => o.slug !== A?.slug) ?? null;
    if (!A || !B || gone()) return;
    const a = A, b = B;
    kindA = kindOf(a.slug, a.kind); kindB = kindOf(b.slug, b.kind);
    cellA = buildCell(kindA, THREADS[a.slug] ?? 2, 3); cellB = buildCell(kindB, THREADS[b.slug] ?? 2, 5);
    drawPickers();
    [metaA, metaB] = await Promise.all([data.meta(a.slug), data.meta(b.slug)]);
    const la = nuclear(metaA).map((c) => c.length), lb = nuclear(metaB).map((c) => c.length);
    lengths = { a: la, b: lb };
    showStep(); dirty = true;
    try {
      const pair = await data.json(pairFile(a, b), comparePairSchema);
      rows = orient(pair, a.slug);
    } catch (e) { console.warn(e); rowsError = 'The matched genes for these two have not been built yet.'; }
    if (gone()) return;
    if (step >= 2) await pick(wantGene);
    showStep(); dirty = true;
  })();

  async function pick(name: string | null): Promise<void> {
    const m = rows ? pickMatch(rows, name) : null;
    wantGene = null;
    if (!m || !A || !B) { picked = null; return; }
    if (picked?.match === m) return;
    picked = { match: m, aln: null, cols: [], note: null };
    const read = async (slug: string, name2: string, chrom: string, start: number): Promise<string | null> => {
      const gene = (await data.genesOn(slug, chrom)).find((g) => g.n === name2 && g.s === start);
      const coding = gene ? await data.readCoding(slug, chrom, gene) : null;
      return coding ? coding.protein.replace(/\*$/, '') : null;
    };
    try {
      const [pa, pb] = await Promise.all([read(A.slug, m[0], m[1], m[2]), read(B.slug, m[4], m[5], m[6])]);
      if (picked.match !== m) return;
      if (pa === null || pb === null) { picked.note = 'The protein of one of these genes could not be read.'; return; }
      const aln = align(pa, pb);
      picked.aln = aln; picked.cols = columns(aln.rows[0], aln.rows[1]);
      picked.note = `${A.common} ${m[0]}: ${fmt(pa.length)} building blocks; ${B.common} ${m[4]}: ${fmt(pb.length)}.`;
      alnW = Math.max(24, picked.cols.length + 4); alnX = picked.cols.length / 2;
    } catch (e) { console.warn(e); picked.note = 'The two proteins could not be read.'; }
    dirty = true;
  }

  // ----- the page around the picture -----
  function drawPickers(): void {
    const select = (side: 'a' | 'b', current: Organism | null): HTMLSelectElement => {
      const s = el('select', { 'aria-label': side === 'a' ? 'First living thing' : 'Second living thing' },
        orgs.map((o) => el('option', { value: o.slug, selected: o.slug === current?.slug, disabled: o.slug === (side === 'a' ? B : A)?.slug }, `${o.common} (${o.kind.toLowerCase()})`)));
      s.onchange = () => { go(side === 'a' ? s.value : A?.slug ?? '', side === 'b' ? s.value : B?.slug ?? ''); };
      return s;
    };
    put(pickers, 'Compare ', select('a', A), ' with ', select('b', B), btn('Swap', 'Swap the two', () => { go(B?.slug ?? '', A?.slug ?? ''); }));
  }
  function go(a: string, b: string): void {
    location.hash = `#/compare?${new URLSearchParams({ a, b, step: String(step + 1) }).toString()}`;
  }
  function goTo(i: number): void {
    step = Math.min(STEPS.length - 1, Math.max(0, i));
    if (step >= 2 && rows && !picked) void pick(wantGene).then(() => { showStep(); });
    showStep(); dirty = true;
  }

  function showStep(): void {
    save();
    put(tabs, STEPS.map((name, i) => el('li', {}, el('button', { type: 'button', class: i === step ? 'on' : '', 'aria-current': i === step ? 'step' : null, onclick: () => { goTo(i); } },
      el('b', {}, String(i + 1)), el('span', { class: 'name' }, ` ${name}`)))));
    put(nav,
      step > 0 ? btn('Back', `Back to: ${STEPS[step - 1] ?? ''}`, () => { goTo(step - 1); }) : null,
      step < STEPS.length - 1 ? btn(`Next: ${STEPS[step + 1] ?? ''}`, 'Next step', () => { goTo(step + 1); }, 'go') : null);
    put(tools,
      step === 0 ? btn(toScale ? 'Same size' : 'True sizes', toScale ? 'Draw both cells the same size' : 'Draw both cells to one scale', () => { toScale = !toScale; showStep(); dirty = true; }) : null,
      step === 3 ? [btn('+', 'Zoom in (+)', () => { zoom(0.6); }), btn('−', 'Zoom out (-)', () => { zoom(1 / 0.6); })] : null);
    if (!A || !B) { put(panel, el('p', {}, 'Loading…')); return; }
    const t = text(A, B);
    canvas.setAttribute('aria-label', `3D model, step ${step + 1} of ${STEPS.length}: ${STEPS[step] ?? ''}. ${t.see}`);
    put(panel,
      el('p', { class: 'count' }, `Step ${step + 1} of ${STEPS.length}`),
      el('h2', {}, STEPS[step]),
      el('div', { class: 'guide' }, el('dl', {},
        el('dt', {}, 'What you are looking at'), el('dd', {}, t.see),
        el('dt', {}, 'Why it is drawn this way'), el('dd', {}, t.why),
        el('dt', {}, 'Try this'), el('dd', {}, t.try))),
      extra(A, B));
  }

  function text(a: Organism, b: Organism): { see: string; why: string; try: string } {
    const ka = KINDS[kindA], kb = KINDS[kindB];
    switch (step) {
      case 0: return {
        see: `Models of two cells, cut open so you can look in: ${ka.cell} of ${a.common}, and ${kb.cell} of ${b.common}, each named under it. `
          + (kindA === kindB ? 'The two are drawn from the same model: at this level, their cells look alike.' : 'Parts only one of them has are named in the picture.'),
        why: 'Every living cell has the same basic kit: a skin, DNA, and ribosomes that build proteins from it. That shared kit is one of the signs that all life on Earth comes from one ancestor; the differences show how far two branches have grown apart. '
          + 'Shapes are simplified and sizes are typical textbook values. Far fewer small parts are drawn than a real cell holds.',
        try: 'Drag to turn the cells. Choose a part in the list below to light it up in both. Then press "True sizes" to see the two cells to one scale.' };
      case 1: {
        const ca = metaA ? nuclear(metaA) : [], cb = metaB ? nuclear(metaB) : [];
        const sum = (cs: Meta['chromosomes']): number => cs.reduce((s, c) => s + c.length, 0);
        return {
          see: `Every chromosome of ${a.common} (above) and ${b.common} (below), drawn to one scale. ${a.common}: ${bp(sum(ca))} in ${ca.length} ${ca.length === 1 ? 'piece' : 'pieces'}. ${b.common}: ${bp(sum(cb))} in ${cb.length} ${cb.length === 1 ? 'piece' : 'pieces'}. Darker stretches hold more genes.`,
          why: 'Each chromosome is drawn once, as the reference genome lists it, although most of these cells hold two copies of each. The small rings of DNA inside mitochondria and chloroplasts are left out. '
            + 'A bigger genome does not mean a more complicated living thing: much of a large genome is long stretches between genes.',
          try: 'Drag to turn the rows. Then go on to see which genes the two share.' };
      }
      case 2: return {
        see: `The same chromosomes, laid end to end: ${a.common} above, ${b.common} below. Each thread joins a gene of ${a.common} to its counterpart in ${b.common}.`,
        why: 'Two genes are counted as counterparts when each one\'s protein is the closest match the other has in the other genome, checked both ways round, and the match is too good to be chance. Such genes come from one gene in the shared ancestor. '
          + 'Threads that run together in bundles show genes that have kept their order since the two lines split; a tangle means the chromosomes have been cut and rejoined many times. Genes with no thread changed beyond recognition, were lost, or are new in one line. '
          + 'Each row fills the same width, so here the rows are not to one scale. The method misses some true matches and can mix up two close copies of a gene.',
        try: 'Click a chromosome, or use the buttons below, to follow only its genes. Then choose a gene to compare building block by building block.' };
      default: return {
        see: picked
          ? `The protein of ${picked.match[0]} in ${a.common} (top) and of ${picked.match[4]} in ${b.common} (bottom), lined up. Each bead is one building block (amino acid). `
            + 'Green rungs join blocks that are the same in both; yellow ones join different blocks that behave alike. Red beads are different. A gap means one protein has blocks the other lacks.'
          : 'Choose a gene below.',
        why: 'Most changes to a protein break it, so the parts a protein cannot work without change most slowly; they are often the ones still the same after hundreds of millions of years. '
          + '"Behave alike" means the swap scores above zero in BLOSUM62, a table of which swaps are common in real proteins. Only the stretch that lines up is shown.',
        try: 'Zoom in with the wheel or the + button to read the letters, and drag sideways to slide along. Try other genes from the lists below.' };
    }
  }

  function extra(a: Organism, b: Organism): HTMLElement | null {
    if (step === 0) {
      const cmp = partsCompared(kindA, kindB);
      const row = (p: PartId, who: string): HTMLElement => el('li', {},
        el('button', { type: 'button', class: focus === p ? 'part on' : 'part', 'aria-pressed': focus === p ? 'true' : 'false', onclick: () => { focus = focus === p ? null : p; showStep(); dirty = true; } },
          el('span', { class: 'swatch', style: `background:${PARTS[p].colour}` }), el('b', {}, PARTS[p].name), el('span', { class: 'who' }, who)),
        el('p', {}, PARTS[p].what));
      return el('div', { class: 'parts' },
        el('h3', {}, 'Shared by both'), el('ul', {}, cmp.both.map((p) => row(p, 'both'))),
        cmp.onlyA.length + cmp.onlyB.length > 0 ? el('h3', {}, 'Only in one') : null,
        el('ul', {}, cmp.onlyA.map((p) => row(p, `only ${a.common}`)), cmp.onlyB.map((p) => row(p, `only ${b.common}`))),
        el('p', { class: 'fine' }, `Typical sizes: ${KINDS[kindA].cell} about ${micro(KINDS[kindA].size)} long; ${KINDS[kindB].cell} about ${micro(KINDS[kindB].size)}.`));
    }
    if (step === 1) return null;
    if (rowsError !== null) return el('p', { class: 'warn' }, rowsError);
    if (!rows) return el('p', {}, 'Loading the matched genes…');
    const all = rows, proteinsA = metaA?.genes['protein_coding'] ?? 0;
    const chooser = (): HTMLElement => {
      const chip = (m: Match): HTMLElement => el('button', { type: 'button', class: picked?.match === m ? 'chip on' : 'chip', title: `${m[8]}% the same`,
        onclick: () => { void pick(m[0]).then(() => { goTo(3); }); } }, m[0] === m[4] ? m[0] : `${m[0]} / ${m[4]}`);
      const pool = only ? all.filter((m) => (only?.side === 'a' ? m[1] : m[5]) === only?.name) : all;
      const famous = FAMOUS.flatMap((f) => all.filter((m) => m[0] === f || m[4] === f).slice(0, 1)).filter((m, i, xs) => xs.indexOf(m) === i).slice(0, 6);
      const byId = [...pool].sort((x, y) => (y[8] !== x[8] ? y[8] - x[8] : y[9] - x[9]));
      const q = el('input', { type: 'search', placeholder: `A gene of either, e.g. ${famous[0]?.[0] ?? all[0]?.[0] ?? ''}`, 'aria-label': 'Find a matched gene' });
      const say = el('span', { class: 'hint' });
      q.onkeydown = (e) => {
        if (e.key !== 'Enter') return;
        const hit = pickMatch(all, q.value.trim());
        if (q.value.trim() && hit && (hit[0].toLowerCase() === q.value.trim().toLowerCase() || hit[4].toLowerCase() === q.value.trim().toLowerCase())) { void pick(hit[0]).then(() => { goTo(3); }); }
        else say.textContent = ' No matched gene by that name. Not every gene has a counterpart.';
      };
      return el('div', { class: 'chooser' },
        el('p', { class: 'pairbuttons' }, q, say),
        famous.length > 0 ? el('p', { class: 'starters' }, 'Well-known genes: ', famous.map(chip)) : null,
        el('p', { class: 'starters' }, `Most alike${only ? ` on ${only.name}` : ''}: `, byId.slice(0, 6).map(chip)),
        el('p', { class: 'starters' }, `Least alike${only ? ` on ${only.name}` : ''}: `, byId.slice(-6).reverse().map(chip)));
    };
    if (step === 2) {
      const chromButtons = (side: 'a' | 'b', m: Meta | null): HTMLElement => el('p', { class: 'starters' }, side === 'a' ? `${a.common}: ` : `${b.common}: `,
        (m ? nuclear(m) : []).map((c) => el('button', { type: 'button', class: only?.side === side && only.name === c.name ? 'chip on' : 'chip',
          onclick: () => { only = only?.side === side && only.name === c.name ? null : { side, name: c.name }; showStep(); dirty = true; } }, c.name)));
      return el('div', {},
        el('p', {}, el('strong', {}, `${fmt(all.length)} genes matched. `),
          `That is ${pct(all.length, proteinsA)} of ${a.common}'s ${fmt(proteinsA)} protein-coding genes and ${pct(all.length, metaB?.genes['protein_coding'] ?? 0)} of ${b.common}'s. `
          + `Half of the matched pairs are at least ${Math.round(median(all.map((m) => m[8])))}% the same, building block by building block.`),
        chromButtons('a', metaA), chromButtons('b', metaB),
        only ? el('p', {}, btn('Show all threads', 'Show every matched gene again', () => { only = null; showStep(); dirty = true; })) : null,
        chooser());
    }
    const p = picked;
    const reader = p ? el('p', {},
      el('a', { href: link(a.slug, p.match[1], p.match[0]) }, `Read ${p.match[0]} in ${a.common}`), ' · ',
      el('a', { href: link(b.slug, p.match[5], p.match[4]) }, `Read ${p.match[4]} in ${b.common}`)) : null;
    if (!p?.aln) return el('div', {}, p?.note != null ? el('p', {}, p.note) : el('p', {}, 'Reading the two proteins…'), reader, chooser());
    const aln = p.aln, n = p.cols.length, count = (k: Column): number => p.cols.filter((c) => c === k).length;
    return el('div', {},
      el('p', {}, el('strong', {}, `${pct(count('same'), n)} the same, ${pct(count('alike'), n)} alike, ${pct(count('diff'), n)} different, ${pct(count('gap'), n)} gaps`),
        `, over ${fmt(n)} lined-up positions. ${p.note ?? ''} `
        + `The stretch that lines up runs from block ${fmt(aln.a[0] + 1)} to ${fmt(aln.a[1])} of the first and ${fmt(aln.b[0] + 1)} to ${fmt(aln.b[1])} of the second.`),
      reader, alignmentText(aln, p.cols, a, b), chooser());
  }

  function alignmentText(aln: Alignment, cols: Column[], a: Organism, b: Organism): HTMLElement {
    const lines: (HTMLElement | string)[] = [], W = 60, [ra, rb] = aln.rows, width = Math.max(a.common.length, b.common.length);
    const who = (name: string, at: number): HTMLElement => el('span', { class: 'who' }, `${name.padStart(width)} ${String(at + 1).padStart(5)} `);
    let ia = aln.a[0], ib = aln.b[0];
    for (let s = 0; s < cols.length; s += W) {
      const seg = (row: string): HTMLElement[] => Array.from({ length: Math.min(W, cols.length - s) }, (_, k) => el('span', { class: cols[s + k] ?? 'gap' }, row.charAt(s + k)));
      const used = (row: string): number => row.slice(s, s + W).replace(/-/g, '').length;
      lines.push(who(a.common, ia), ...seg(ra), '\n', who(b.common, ib), ...seg(rb), '\n\n');
      ia += used(ra); ib += used(rb);
    }
    return el('details', { class: 'alndetails' }, el('summary', {}, 'The two proteins as letters'),
      el('p', { class: 'fine' }, 'One letter per building block. Green: the same; yellow: alike; red: different; grey: a gap.'),
      el('pre', { class: 'aln cmp' }, lines));
  }

  function zoom(k: number, at?: number): void {
    const n = picked?.cols.length ?? 0;
    const before = alnW;
    alnW = Math.min(Math.max(24, n + 4), Math.max(24, alnW * k));
    if (at !== undefined) alnX = at + (alnX - at) * (alnW / before);
    alnX = Math.min(n, Math.max(0, alnX)); dirty = true;
  }

  // ----- drawing -----
  let lastSize = '';
  function frame(now: number): void {
    raf = requestAnimationFrame(frame);
    const elapsed = (now - last) / 1000, dt = Math.min(0.05, Number.isNaN(elapsed) ? 0 : elapsed); last = now;
    const goal = step >= 2 ? 1 : 0;
    if (lay !== goal) { lay = calm ? goal : goal > lay ? Math.min(goal, lay + dt / 1.6) : Math.max(goal, lay - dt / 1.6); dirty = true; }
    const moving = step === 0 && !calm && !drag && !document.hidden;
    if (moving) { clock += dt; dirty = true; }
    const dpr = Math.min(2, devicePixelRatio > 0 ? devicePixelRatio : 1), w = canvas.clientWidth, h = canvas.clientHeight;
    const size = `${w}x${h}x${dpr}`;
    if (size !== lastSize) { lastSize = size; dirty = true; }
    if (!dirty || w === 0) return;
    dirty = false;
    for (const c of [canvas, over]) if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    g2.setTransform(dpr, 0, 0, dpr, 0, 0); g2.clearRect(0, 0, w, h);
    if (step === 0) drawCells(w, h); else if (step === 3) drawProtein(w, h); else drawChromosomes(w, h);
  }

  /** Camera for a view `W` units wide: projection options, and where a (turned) point lands on the overlay. */
  function camera(W: number, w: number, h: number): { base: DrawOptions; px: (q: V3) => [number, number]; npp: number } {
    const aspect = w / h, tan = Math.tan(FOV / 2), dist = W / 2 / (tan * aspect), scale = h / 2 / tan;
    return {
      base: { proj: perspective(FOV, aspect, dist * 0.05, dist * 40), dist, depth: W, fog: [1, 1, 1], keep: true, fogMax: 0.6 },
      px: ([x, y, z]) => [w / 2 + (x * scale) / (dist - z), h / 2 - (y * scale) / (dist - z)], npp: W / w,
    };
  }
  function label(x: number, y: number, words: string, from: 1 | -1 | 0, alpha = 1, w = Infinity, h = Infinity): void {
    g2.globalAlpha = alpha; g2.font = '600 13px "Avenir Next", Avenir, "Segoe UI", system-ui, sans-serif';
    g2.textAlign = 'center'; g2.textBaseline = 'middle'; g2.lineJoin = 'round'; g2.fillStyle = inkCss;
    if (from !== 0) { g2.beginPath(); g2.lineWidth = 1.5; g2.strokeStyle = inkCss; g2.moveTo(x, y - 4 * from); g2.lineTo(x, y - 20 * from); g2.stroke(); }
    const ty = Math.min(h - 10, Math.max(10, from !== 0 ? y - 30 * from : y));
    const tx = Math.min(w - g2.measureText(words).width / 2 - 4, Math.max(g2.measureText(words).width / 2 + 4, x));
    g2.lineWidth = 4; g2.strokeStyle = '#fff'; g2.strokeText(words, tx, ty); g2.fillText(words, tx, ty);
    g2.globalAlpha = 1;
  }

  // step 1: two cells, each turning about its own centre
  function drawCells(w: number, h: number): void {
    if (!cellA || !cellB || !A || !B) return;
    // side by side on a wide screen, one above the other on a narrow one
    const portrait = w / h < 1.2, W = portrait ? 1.6 : 2.7, H = (W * h) / w;
    const span = portrait ? Math.min(W * 0.85, H * 0.4) : Math.min(W * 0.42, H * 0.85);
    const { base, px, npp } = camera(W, w, h);
    stage.draw({ ...base, keep: false });
    const { turn } = turner(pitch, yaw + (calm ? 0 : clock * 0.25));
    const big = Math.max(KINDS[kindA].size, KINDS[kindB].size);
    const cells: [CellModel, KindId, V3, Organism, 1 | -1][] = portrait
      ? [[cellA, kindA, [0, H / 4, 0], A, 1], [cellB, kindB, [0, -H / 4, 0], B, -1]]
      : [[cellA, kindA, [-W / 4, 0, 0], A, 1], [cellB, kindB, [W / 4, 0, 0], B, -1]];
    const cmp = partsCompared(kindA, kindB);
    for (const [model, kind, centre, org, side] of cells) {
      const k = KINDS[kind], s = (toScale ? k.size / big : 1) * (span / (2 * Math.max(...k.radii)));
      const place = (q: V3): V3 => { const t = turn(q); return [t[0] * s + centre[0], t[1] * s + centre[1], t[2] * s + centre[2]]; };
      const front = Math.min(...k.radii) * s * 0.2;
      for (const pass of [0, 1]) for (const p of PART_ORDER) {
        const items = model.parts[p];
        const lit = focus === null || focus === p;
        if (!items || (pass === 0) !== lit) continue;
        const colour: RGB = lit ? hex(PARTS[p].colour) : GREY;
        const out = (src: number[], isRod: boolean): Float32Array<ArrayBuffer> => {
          const f = new Float32Array(src.length);
          for (let i = 0; i < src.length; i += 10) {
            const a = place([src[i] ?? 0, src[i + 1] ?? 0, src[i + 2] ?? 0]), b = isRod ? place([src[i + 3] ?? 0, src[i + 4] ?? 0, src[i + 5] ?? 0]) : [0, 0, 0];
            f.set([...a, ...b, (src[i + 6] ?? 0) * s, ...colour], i);
          }
          return f;
        };
        stage.draw({ ...base, beads: out(items.beads, false), rods: out(items.rods, true), front: front + centre[2], depth: 1, minR: (p === 'membrane' || p === 'wall' ? 0.8 : 1.1) * npp,
          alpha: lit ? 1 : 0.18, fogMax: 0.5 });
      }
      // names: the part in focus, else the parts only this cell has
      const mine = side === 1 ? cmp.onlyA : cmp.onlyB, show = focus !== null ? [focus] : mine;
      for (const p of show) { const at = model.anchors[p]; if (at) { const [x, y] = px(place(at)); label(x, y, PARTS[p].name, 1, 1, w, h); } }
      const [lx, ly] = px([centre[0], centre[1] - span * 0.55, 0]);
      label(lx, ly, `${org.common}: ${KINDS[kind].cell}`, 0, 1, w, h);
    }
    where.textContent = toScale
      ? `True sizes: ${KINDS[kindA].cell} is about ${micro(KINDS[kindA].size)} long, ${KINDS[kindB].cell} about ${micro(KINDS[kindB].size)}.`
      : 'Both cells drawn the same size. Press "True sizes" to compare them to one scale.';
  }

  // steps 2 and 3: chromosomes standing to scale, then lying end to end with threads between matched genes
  /** Where each chromosome is, between standing (step 2) and lying (step 3), fitted to a view `W` wide and `H` high. */
  function chromPoses(W: number, H: number): { a: Pose[]; b: Pose[] } | null {
    if (!lengths) return null;
    const t = smooth(0, 1, lay), width = W * 0.86;
    const st0 = standing(lengths.a, lengths.b, H / 2 - 0.3, width), ly = lying(lengths.a, lengths.b, width, H / 2 - 0.6);
    // centre the two standing rows together: the shorter row would otherwise leave half the view empty
    const top = Math.max(0, ...st0.a.map((p) => p.b[1])), bottom = Math.min(0, ...st0.b.map((p) => p.b[1])), shift = -(top + bottom) / 2;
    const move = (p: Pose): Pose => ({ a: [p.a[0], p.a[1] + shift, p.a[2]], b: [p.b[0], p.b[1] + shift, p.b[2]] });
    const st = { a: st0.a.map(move), b: st0.b.map(move) };
    middle = shift * (1 - t);
    return { a: st.a.map((p, i) => between(p, ly.a[i] ?? p, t)), b: st.b.map((p, i) => between(p, ly.b[i] ?? p, t)) };
  }
  function drawChromosomes(w: number, h: number): void {
    const W = 4.2, H = (W * h) / w, now = chromPoses(W, H);
    if (!now || !metaA || !metaB || !A || !B) return;
    const { base, px, npp } = camera(W, w, h), { rot, turn } = turner(chromPitch, yaw);
    const P = (q: V3): [number, number] => px(turn(q));
    const rods: number[] = [], SEG = 30;
    const add = (pose: Pose, c: Meta['chromosomes'][number], peak: number, dim: boolean): void => {
      for (let k = 0; k < SEG; k++) {
        const lo = Math.floor((k * c.density.length) / SEG), hi = Math.max(lo + 1, Math.floor(((k + 1) * c.density.length) / SEG));
        const d = c.density.slice(lo, hi).reduce((s2, x) => s2 + x, 0) / (hi - lo);
        const col = dim ? GREY : mixRGB(LIGHT, STAIN, Math.min(1, d / (peak > 0 ? peak : 1)));
        rods.push(...along(pose, k / SEG), ...along(pose, (k + 1) / SEG), lerp(0.024, 0.03, lay), ...col);
      }
    };
    for (const [m, ps, side] of [[metaA, now.a, 'a'], [metaB, now.b, 'b']] as const) {
      const cs = nuclear(m), peak = Math.max(...cs.flatMap((c) => c.density));
      cs.forEach((c, i) => { const p = ps[i]; if (p) add(p, c, peak, only !== null && lay > 0.5 && !(only.side === side && only.name === c.name)); });
    }
    stage.draw({ ...base, keep: false });
    stage.draw({ ...base, rods, rot, minR: 1.2 * npp, depth: 2, fogMax: 0.3 });

    // threads between matched genes
    const ribbons = smooth(0.6, 1, lay);
    if (ribbons > 0.01 && rows) {
      const ia = new Map(nuclear(metaA).map((c, i) => [c.name, i])), ib = new Map(nuclear(metaB).map((c, i) => [c.name, i]));
      const lenA = nuclear(metaA).map((c) => c.length), lenB = nuclear(metaB).map((c) => c.length);
      const shown = only ? rows.filter((r) => (only?.side === 'a' ? r[1] : r[5]) === only?.name) : rows;
      g2.lineWidth = 1; g2.globalAlpha = ribbons * Math.min(0.7, Math.max(0.05, 14 / Math.sqrt(Math.max(1, shown.length))));
      const paths = RIBBON.map(() => new Path2D());
      for (const r of shown) {
        const i = ia.get(r[1]), j = ib.get(r[5]);
        if (i === undefined || j === undefined) continue;
        const pa = now.a[i], pb = now.b[j];
        if (!pa || !pb) continue;
        const p0 = along(pa, (r[2] + r[3]) / 2 / (lenA[i] ?? 1)), p3 = along(pb, (r[6] + r[7]) / 2 / (lenB[j] ?? 1));
        const p1: V3 = [p0[0], p0[1] - 0.45, 0.55], p2: V3 = [p3[0], p3[1] + 0.45, 0.55];
        const path = paths[i % RIBBON.length];
        if (!path) continue;
        for (let s2 = 0; s2 <= 10; s2++) {
          const t = s2 / 10, u = 1 - t;
          const q: V3 = [0, 1, 2].map((d) => u * u * u * (p0[d] ?? 0) + 3 * u * u * t * (p1[d] ?? 0) + 3 * u * t * t * (p2[d] ?? 0) + t * t * t * (p3[d] ?? 0)) as V3;
          const [x, y] = P(q);
          if (s2 === 0) path.moveTo(x, y); else path.lineTo(x, y);
        }
      }
      paths.forEach((path, k) => { g2.strokeStyle = RIBBON[k] ?? inkCss; g2.stroke(path); });
      g2.globalAlpha = 1;
    }

    // names of the chromosomes, where there is room, and of the two organisms
    for (const [m, ps, up] of [[metaA, now.a, 1], [metaB, now.b, -1]] as const) {
      const cs = nuclear(m);
      cs.forEach((c, i) => {
        const p = ps[i];
        if (!p) return;
        const [x0, y0] = P(p.a), [x1, y1] = P(p.b), room = lay > 0.5 ? Math.abs(x1 - x0) : (ps.length > 1 ? Math.abs(P((ps[1] ?? p).a)[0] - x0) : 99);
        if (room < 16 && !(only?.name === c.name)) return;
        const at: [number, number] = lay > 0.5 ? [(x0 + x1) / 2, y0 - 14 * up] : [x0, (up > 0 ? Math.min(y0, y1) : Math.max(y0, y1)) - 12 * up];
        label(at[0], at[1], c.name, 0, 0.85, w, h);
      });
    }
    const [, ya] = P([0, H / 2 - 0.6, 0]), [, yb] = P([0, -(H / 2 - 0.6), 0]);
    g2.font = '700 14px "Avenir Next", Avenir, "Segoe UI", system-ui, sans-serif'; g2.textAlign = 'left'; g2.fillStyle = inkCss;
    if (lay > 0.5) { g2.fillText(A.common, 10, Math.max(14, ya - 36)); g2.fillText(B.common, 10, Math.min(h - 10, yb + 36)); }
    else { const [, ym] = P([0, middle, 0]); g2.fillText(`${A.common} ↑`, 10, ym - 12); g2.fillText(`${B.common} ↓`, 10, ym + 14); }
    where.textContent = lay < 0.5
      ? `To one scale: the longest chromosome here is ${bp(Math.max(...nuclear(metaA).map((c) => c.length), ...nuclear(metaB).map((c) => c.length)))}.`
      : rows ? `${fmt(only ? rows.filter((r) => (only?.side === 'a' ? r[1] : r[5]) === only?.name).length : rows.length)} matched genes shown${only ? ` (${only.side === 'a' ? A.common : B.common} ${only.name})` : ''}.` : 'Loading the matched genes…';
    hits = []; for (const [side, ps] of [['a', now.a], ['b', now.b]] as const) {
      const cs = nuclear(side === 'a' ? metaA : metaB);
      ps.forEach((p, i) => { const c = cs[i]; if (c) hits.push({ side, name: c.name, a: P(p.a), b: P(p.b) }); });
    }
  }
  let middle = 0;
  let hits: { side: 'a' | 'b'; name: string; a: [number, number]; b: [number, number] }[] = [];

  // step 4: the two proteins as two chains of beads, lined up
  function drawProtein(w: number, h: number): void {
    const p = picked;
    if (!p?.aln || !A || !B) { stage.draw({ ...camera(10, w, h).base, keep: false }); where.textContent = p?.note ?? 'Choose a gene below.'; return; }
    const cols = p.cols, [ra, rb] = p.aln.rows, n = cols.length;
    const W = alnW * SPACING, { base, px, npp } = camera(W, w, h), { rot, turn } = turner(pitch, 0);
    // zoomed out, the two chains move apart so the rungs between them read as a bar code of what is kept
    const beads: number[] = [], rods: number[] = [], Y = Math.max(0.55, ((W * h) / w) * 0.17), R = 0.15;
    const x = (i: number): number => (i - alnX) * SPACING;
    const lo = Math.max(0, Math.floor(alnX - alnW / 2) - 2), hi = Math.min(n, Math.ceil(alnX + alnW / 2) + 2);
    let prevA: V3 | null = null, prevB: V3 | null = null;
    for (let i = lo; i < hi; i++) {
      const c = cols[i] ?? 'gap', col = hex(COLUMN_COLOUR[c]);
      const pa: V3 | null = ra.charAt(i) !== '-' ? [x(i), Y, 0] : null, pb: V3 | null = rb.charAt(i) !== '-' ? [x(i), -Y, 0] : null;
      if (pa) { beads.push(...pa, 0, 0, 0, R, ...(c === 'gap' ? GREY : col)); if (prevA) rods.push(...prevA, ...pa, 0.05, ...ink); prevA = pa; }
      if (pb) { beads.push(...pb, 0, 0, 0, R, ...(c === 'gap' ? GREY : col)); if (prevB) rods.push(...prevB, ...pb, 0.05, ...ink); prevB = pb; }
      if (pa && pb && (c === 'same' || c === 'alike')) rods.push(pa[0], Y - R, 0, pb[0], -Y + R, 0, c === 'same' ? 0.06 : 0.035, ...col);
    }
    stage.draw({ ...base, keep: false });
    stage.draw({ ...base, beads, rods, rot, minR: 0.9 * npp, depth: 2, fogMax: 0.2 });
    const step2 = SPACING / npp;
    g2.textAlign = 'center'; g2.textBaseline = 'middle';
    if (step2 >= 11) {
      g2.font = `700 ${Math.min(15, step2 * 0.55)}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`; g2.fillStyle = '#fff';
      for (let i = lo; i < hi; i++) for (const [row, y] of [[ra, Y], [rb, -Y]] as const) {
        const ch = row.charAt(i);
        if (ch === '-') continue;
        const [sx, sy] = px(turn([x(i), y, 0])); g2.fillText(ch, sx, sy + 0.5);
      }
      g2.font = '12px "Avenir Next", Avenir, "Segoe UI", system-ui, sans-serif'; g2.fillStyle = inkCss;
      let ia = p.aln.a[0];
      for (let i = 0; i < hi; i++) { if (ra.charAt(i) !== '-') ia++; if (i >= lo && ra.charAt(i) !== '-' && ia % 10 === 0) { const [sx, sy] = px(turn([x(i), Y + 0.45, 0])); g2.fillText(String(ia), sx, sy); } }
    }
    g2.font = '700 14px "Avenir Next", Avenir, "Segoe UI", system-ui, sans-serif'; g2.textAlign = 'left'; g2.fillStyle = inkCss;
    g2.fillText(`Top: ${p.match[0]} (${A.common})`, 10, 16); g2.fillText(`Bottom: ${p.match[4]} (${B.common})`, 10, h - 12);
    const first = Math.max(0, Math.round(alnX - alnW / 2)), lastCol = Math.min(n, Math.round(alnX + alnW / 2));
    where.textContent = `Showing positions ${fmt(first + 1)} to ${fmt(lastCol)} of ${fmt(n)} lined up.`;
  }

  // ----- turning, zooming, choosing -----
  let drag: [number, number] | null = null, moved = 0;
  canvas.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; moved = 0; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag[0], dy = e.clientY - drag[1]; moved += Math.abs(dx) + Math.abs(dy);
    if (step === 3) { alnX = Math.min(picked?.cols.length ?? 0, Math.max(0, alnX - (dx * alnW) / Math.max(1, canvas.clientWidth))); pitch = Math.max(-1.2, Math.min(1.2, pitch + dy * 0.01)); }
    else if (step === 0) { pitch = Math.max(-1.3, Math.min(1.3, pitch + dy * 0.01)); yaw = Math.max(-1.4, Math.min(1.4, yaw + dx * 0.008)); }
    else { chromPitch = Math.max(-1.3, Math.min(1.3, chromPitch + dy * 0.01)); yaw = Math.max(-1.4, Math.min(1.4, yaw + dx * 0.008)); }
    drag = [e.clientX, e.clientY]; dirty = true;
  });
  canvas.addEventListener('pointerup', (e) => {
    drag = null;
    if (moved > 4 || step !== 2) return;
    const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    let best: (typeof hits)[number] | null = null, bestD = 12;
    for (const hh of hits) {
      const [ax, ay] = hh.a, [bx, by] = hh.b, vx = bx - ax, vy = by - ay, l2 = vx * vx + vy * vy;
      const t = l2 > 0 ? Math.min(1, Math.max(0, ((mx - ax) * vx + (my - ay) * vy) / l2)) : 0;
      const d = Math.hypot(ax + t * vx - mx, ay + t * vy - my);
      if (d < bestD) { bestD = d; best = hh; }
    }
    only = best && !(only?.side === best.side && only.name === best.name) ? { side: best.side, name: best.name } : null;
    showStep(); dirty = true;
  });
  canvas.addEventListener('pointercancel', () => { drag = null; });
  canvas.addEventListener('wheel', (e) => {
    if (step !== 3) return;
    e.preventDefault();
    const r = canvas.getBoundingClientRect(), at = alnX + ((e.clientX - r.left) / Math.max(1, r.width) - 0.5) * alnW;
    zoom(Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), at);
  }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    const k = e.key;
    if (step === 3 && (k === '+' || k === '=')) zoom(0.7); else if (step === 3 && k === '-') zoom(1 / 0.7);
    else if (step === 3 && k === 'ArrowLeft') alnX = Math.max(0, alnX - alnW * 0.1);
    else if (step === 3 && k === 'ArrowRight') alnX = Math.min(picked?.cols.length ?? 0, alnX + alnW * 0.1);
    else if (k === 'ArrowUp') pitch -= 0.15; else if (k === 'ArrowDown') pitch += 0.15;
    else if (k === 'ArrowLeft') yaw = Math.max(-1.4, yaw - 0.1); else if (k === 'ArrowRight') yaw = Math.min(1.4, yaw + 0.1);
    else return;
    e.preventDefault(); dirty = true;
  });
  const onResize = (): void => { dirty = true; };
  window.addEventListener('resize', onResize);
  showStep();
  raf = requestAnimationFrame(frame);
  return () => { alive = false; cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); stage.lose(); };
}
