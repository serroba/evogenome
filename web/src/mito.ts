// The side path of "Inside a cell": from the same cheek cell into one power station (a mitochondrion), to the
// small rings of DNA it keeps apart from the nucleus, and one ring opened out with its 37 real genes.
// The genes are real: the human mitochondrial genome in the reference (NCBI RefSeq NC_012920, chromosome MT).
// The mitochondrion is the textbook shape, simplified to dots, discs and rods; sizes are typical values.
// Hand-written teaching text: NOT yet reviewed by a teacher or a biologist.
import { el, put, hex } from './ui.ts';
import { createStage, perspective, type DrawOptions, type Stage } from './gl.ts';
import * as data from './data.ts';
import type { Gene } from './schemas.ts';
import { CELL, FOCUS, NUCLEUS, buildModel, css, add, sub, mul, mix, cross, unit, lerp, smooth, rng, nth, widthText, times,
  type Colours, type V3, type RGB } from './journey.ts';

interface Stop { w: number; name: string; size: string; see: string; why: string; try: string | null; play?: boolean }
const STOPS: readonly Stop[] = [
  { w: 110000, name: 'One cell', size: '0.06 mm across',
    see: 'The same cheek cell as on the main path. The yellow capsules scattered through it are its power stations, called mitochondria.',
    why: 'They are drawn fewer and simpler than they are. A cell has hundreds of them, some kinds of cell thousands, and they keep changing shape, joining up and splitting.',
    try: 'Zoom in on the power station labelled at the back of the cell.' },
  { w: 4200, name: 'A power station', size: 'half a thousandth of a mm across',
    see: 'One mitochondrion, cut open. It has two skins. The outer one is smooth. The inner one is folded into shelves, called cristae, that reach across the inside.',
    why: 'The folds give the inner skin a far larger surface than a smooth bag would have, and that surface is where the cell turns the energy in food into a form it can use. '
      + 'Real mitochondria are about half a thousandth of a millimetre wide and a few thousandths long. This is the textbook shape; in life they are less tidy.',
    try: 'Zoom into the space between the folds.' },
  { w: 1000, name: 'Its own DNA', size: 'a clump: a tenth of a thousandth of a mm',
    see: 'Between the folds sit small clumps. Each holds a ring of DNA: the mitochondrion\'s own genes, separate from the 46 threads in the nucleus.',
    why: 'Each mitochondrion keeps several copies of its ring, so one cell can hold hundreds or thousands of copies in all. In life each ring is packed tightly with proteins; here it is drawn as a loose tangle so you can see it is one closed loop.',
    try: 'Go on to open one ring out.' },
  { w: 2700, name: 'One ring, opened out', size: '16,569 letters', play: true,
    see: 'One ring, untangled and laid flat. It is 16,569 letters long; opened out like this it would be wider than the whole mitochondrion it came from. '
      + 'The coloured stretches are its 37 genes, in their real places. 13 spell proteins (purple). 2 spell the main parts of the mitochondrion\'s own protein-making machine (blue). 22 spell small adapters that match each group of three letters to its building block (green).',
    why: 'The positions and lengths are real: the human mitochondrial genome from the reference genome (NCBI RefSeq NC_012920). The ring is drawn as a smooth circle; DNA is never that tidy. '
      + 'The letters are packed with genes, with almost nothing between them; one stretch at the top holds no genes and controls the copying of the ring.',
    try: null },
  { w: 2700, name: 'Not from the nucleus', size: 'inherited from your mother', play: true,
    see: 'Three things set this ring apart from the DNA in the nucleus.',
    why: 'It came from a bacterium. More than a billion and a half years ago a bacterium came to live inside another cell and stayed; mitochondria are its descendants, and like most bacteria they keep their DNA in a ring. '
      + 'You got it from your mother: the mitochondria of an egg are passed on, those of a sperm are not. '
      + 'And it reads its code a little differently. In the nucleus, TGA means stop; here it means the building block tryptophan, while AGA and AGG mean stop.',
    try: null },
];
const ZOOM = STOPS.findIndex((s) => s.play === true);
const W_MAX = 125000, W_MIN = 300, FOV = (30 * Math.PI) / 180;
const MT_LETTERS = 16569, RING = (MT_LETTERS * 0.34) / (2 * Math.PI);   // 0.34 nm per letter: the ring opened out is about 1.8 thousandths of a mm across
const KIND: Readonly<Record<string, RGB>> = { protein_coding: hex('#7b3f96'), rRNA: hex('#2466d6'), tRNA: hex('#1f9d55') };

interface Detail { outer: Float32Array<ArrayBuffer>; inner: Float32Array<ArrayBuffer>; cristae: Float32Array<ArrayBuffer>; dna: Float32Array<ArrayBuffer>; loop: V3[]; clump: V3; shelf: V3 }
/** The focus mitochondrion in detail: two skins of dots, the inner one folded into shelves, and clumps of DNA. */
function buildDetail(col: Colours): Detail {
  const rnd = rng(23), u = FOCUS.axis, v = unit(cross(u, Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), w = cross(u, v);
  const item = (out: number[], a: V3, b: V3, r: number, c: RGB): void => { out.push(...a, ...b, r, ...c); };
  const skin = (out: number[], r: number, dotR: number, c: RGB): void => {
    for (let t = -FOCUS.half - r; t <= FOCUS.half + r; t += dotR * 2.6) {
      const ring = Math.abs(t) <= FOCUS.half ? r : Math.sqrt(Math.max(0, r * r - (Math.abs(t) - FOCUS.half) ** 2)), n = Math.max(1, Math.round((2 * Math.PI * ring) / (dotR * 2.6)));
      for (let k = 0; k < n; k++) { const a = (k / n) * 2 * Math.PI + t * 0.01; item(out, add(add(FOCUS.c, mul(u, t)), add(mul(v, Math.cos(a) * ring), mul(w, Math.sin(a) * ring))), [0, 0, 0], dotR, c); }
    }
  };
  const outer: number[] = [], inner: number[] = [], cristae: number[] = [], dna: number[] = [];
  skin(outer, FOCUS.r, 15, col.mito);
  skin(inner, FOCUS.r - 40, 13, hex('#e0a63a'));
  // the shelves: thin discs across the inside, each joined to the inner skin on one side
  let shelf: V3 = FOCUS.c;
  for (let k = 0, t = -FOCUS.half + 60; t < FOCUS.half - 40; k++, t += 150) {
    const side = k % 2 === 0 ? 1 : -1, a = (k * 2.1) % (2 * Math.PI), dir = add(mul(v, Math.cos(a) * side), mul(w, Math.sin(a) * side));
    const c = add(add(FOCUS.c, mul(u, t)), mul(dir, (FOCUS.r - 40) * 0.3));
    item(cristae, sub(c, mul(u, 9)), add(c, mul(u, 9)), (FOCUS.r - 40) * 0.62, hex('#c98a2a'));
    if (k === 3) shelf = add(c, mul(dir, (FOCUS.r - 40) * 0.5));
  }
  // the DNA: a few clumps between the shelves, each one ring drawn as a loose closed tangle about 100 nm across
  let loop: V3[] = [], clump: V3 = FOCUS.c;
  for (let k = 0; k < 5; k++) {
    const c = add(add(FOCUS.c, mul(u, -FOCUS.half * 0.8 + k * FOCUS.half * 0.4 + 75)), mul(v, (rnd() - 0.5) * 160));
    const f = [1, 2, 3, 4, 5].map(() => [rnd() * 6, rnd() * 6, rnd() * 6] as const), pts: V3[] = [];
    for (let i = 0; i <= 160; i++) {
      const th = (i / 160) * 2 * Math.PI;
      let p: V3 = [0, 0, 0];
      f.forEach(([a, b, d], j) => { const m = j + 1, s = 46 / m; p = add(p, [s * Math.cos(m * th + a), s * Math.sin(m * th + b), s * 0.7 * Math.sin(m * th + d)]); });
      pts.push(add(c, p));
    }
    for (let i = 1; i < pts.length; i++) item(dna, nth(pts, i - 1), nth(pts, i), 3.5, col.ink);
    if (k === 2) { loop = pts; clump = c; }
  }
  const f32 = (a: number[]): Float32Array<ArrayBuffer> => new Float32Array(a);
  return { outer: f32(outer), inner: f32(inner), cristae: f32(cristae), dna: f32(dna), loop, clump, shelf };
}

/** Moves a list of beads or rods (10 numbers per item) by -c, so the camera can centre on c. */
function shifted(src: Float32Array<ArrayBuffer>, c: V3, out?: Float32Array<ArrayBuffer>): Float32Array<ArrayBuffer> {
  const o = out?.length === src.length ? out : new Float32Array(src.length);
  for (let i = 0; i < src.length; i += 10) {
    o[i] = (src[i] ?? 0) - c[0]; o[i + 1] = (src[i + 1] ?? 0) - c[1]; o[i + 2] = (src[i + 2] ?? 0) - c[2];
    o[i + 3] = (src[i + 3] ?? 0) - c[0]; o[i + 4] = (src[i + 4] ?? 0) - c[1]; o[i + 5] = (src[i + 5] ?? 0) - c[2];
    for (let k = 6; k < 10; k++) o[i + k] = src[i + k] ?? 0;
  }
  return o;
}

/** Where letter `at` of the ring sits: the top is letter 1, and the letters run clockwise. */
const ringAt = (at: number, centre: V3): V3 => { const th = Math.PI / 2 - (at / MT_LETTERS) * 2 * Math.PI; return add(centre, [RING * Math.cos(th), RING * Math.sin(th), 0]); };

export function showMito(view: HTMLElement, params: URLSearchParams): (() => void) | null {
  const canvas = el('canvas', { class: 'helix', tabindex: '0', role: 'img' });
  const over = el('canvas', { class: 'helixover', 'aria-hidden': 'true' });
  const where = el('p', { class: 'where', 'aria-live': 'polite' });
  const panel = el('section', { class: 'step', 'aria-live': 'polite' });
  const rail = el('div', { class: 'rail' }), nav = el('span', { class: 'stepnav' });
  const btn = (label: string, title: string, fn: () => void): HTMLButtonElement => el('button', { type: 'button', title, onclick: fn }, label);
  put(view,
    el('section', { class: 'intro tight' },
      el('h1', {}, 'The other genome in your cells'),
      el('p', {}, 'A side path from ', el('a', { href: '#/cell?stop=1' }, 'Inside a cell'), ': into one of the cell\'s power stations, which keeps a small ring of DNA of its own.')),
    el('div', { class: 'stage long' }, rail,
      el('div', { class: 'trackwrap' },
        el('div', { class: 'controls' }, where, btn('+', 'Zoom in a little (+)', () => { nudge(-0.25); }), btn('−', 'Zoom out a little (-)', () => { nudge(0.25); }), nav),
        el('div', { class: 'helixwrap journey' }, canvas, over))),
    panel);

  let made: Stage | null = null;
  try { made = createStage(canvas); } catch (e) { console.warn(e); }
  const flatCtx = over.getContext('2d');
  if (!made || !flatCtx) {
    put(panel, el('p', { class: 'warn' }, 'This zoom needs WebGL2, which this browser does not offer. You can still ',
      el('a', { href: '#/human/MT' }, 'read the mitochondrial DNA itself'), '.'));
    return null;
  }
  const stage = made, g2 = flatCtx;
  const col: Colours = { ink: css('--ink'), stain: css('--stain'), A: css('--A'), C: css('--C'), G: css('--G'), T: css('--T'),
    skin: hex('#7d9188'), mito: hex('#d9b25c'), spool: hex('#b9a0c8'), hidden: hex('#c9d3cc'),
    threads: ['#c9b9d4', '#b9c4d6', '#c4cfc0', '#d6c3bd', '#bfc9cf'].map(hex) };
  const model = buildModel(col), detail = buildDetail(col);
  const inkCss = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim();
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const logs = STOPS.slice(0, ZOOM).map((s) => Math.log10(s.w));

  let genes: Gene[] = [];
  void data.genesOn('human', 'MT').then((g) => { genes = g; dirty = true; if (stop >= ZOOM) showStop(stop); }).catch(() => undefined);

  let proc = -1, p = 1, lw = nth(logs, 0), target: number | null = null, pitch = 0.45, yaw = 0, clock = 0, last = 0, raf = 0, dirty = true, stop = -1;
  if (params.has('stop')) {
    const i = Math.min(STOPS.length, Math.max(1, Number(params.get('stop')))) - 1;
    if (i >= ZOOM) { proc = i; lw = nth(logs, ZOOM - 1); } else if (i > 0 && !calm) target = nth(logs, i); else lw = nth(logs, i);
  }

  const pin = el('div', { class: 'pin' });
  rail.append(el('div', { class: 'railtitle' }, 'How far in you are'),
    el('div', { class: 'railbody' }, pin, STOPS.map((s, i) => el('button', {
      type: 'button', class: 'mark', style: `top:${(i / (STOPS.length - 1)) * 100}%`, onclick: () => { goTo(i); },
    }, el('b', {}, s.name), el('span', {}, s.size)))));

  function goTo(i: number): void {
    i = Math.min(STOPS.length - 1, Math.max(0, i));
    if (i >= ZOOM) { p = proc >= ZOOM ? 1 : 0; proc = i; lw = nth(logs, ZOOM - 1); target = null; dirty = true; return; }
    proc = -1;
    if (calm) { lw = nth(logs, i); target = null; } else target = nth(logs, i);
    dirty = true;
  }
  function nudge(d: number): void {
    if (proc >= 0) { if (d <= 0) return; proc = -1; }
    target = null; lw = Math.min(Math.log10(W_MAX), Math.max(Math.log10(W_MIN), lw + d)); dirty = true;
  }

  const geneLink = (g: Gene): HTMLElement => el('a', { class: 'chip', href: `#/human/MT/gene/${encodeURIComponent(g.n)}`, title: g.d }, g.n);
  function showStop(i: number): void {
    stop = i;
    const s = nth(STOPS, i), lastStop = i === STOPS.length - 1;
    history.replaceState(null, '', `#/cell?path=mito&stop=${String(i + 1)}`);
    canvas.setAttribute('aria-label', `3D model, side path step ${String(i + 1)} of ${String(STOPS.length)}: ${s.name}. ${s.see}`);
    const proteins = genes.filter((g) => g.b === 'protein_coding');
    const tryThis = i === ZOOM
      ? el('span', {}, proteins.length > 0 ? ['Each purple stretch spells one protein the mitochondrion needs to make energy. Open one to read it: ', proteins.map(geneLink)] : 'The genes are still loading.')
      : i === ZOOM + 1 ? el('span', {}, 'Read a gene from this ring and see the different code at work: ', (proteins.some((g) => g.n === 'COX1') ? proteins.filter((g) => g.n === 'COX1' || g.n === 'CYTB') : proteins.slice(0, 2)).map(geneLink))
      : s.try ?? '';
    put(panel,
      el('p', { class: 'count' }, `Side path, step ${String(i + 1)} of ${String(STOPS.length)}`),
      el('h2', {}, s.name),
      el('div', { class: 'guide' }, el('dl', {},
        el('dt', {}, 'What you are looking at'), el('dd', {}, s.see),
        el('dt', {}, 'Why it is drawn this way'), el('dd', {}, s.why),
        el('dt', {}, 'Try this'), el('dd', {}, tryThis))),
      lastStop ? onward() : null);
    put(nav,
      i > 0 ? btn('Back', `Back to: ${nth(STOPS, i - 1).name}`, () => { goTo(i - 1); }) : el('a', { href: '#/cell?stop=1', title: 'Back to the main path' }, 'Main path'),
      lastStop ? null : el('button', { type: 'button', class: 'go', onclick: () => { goTo(i + 1); } }, `Next: ${nth(STOPS, i + 1).name}`));
  }
  function onward(): HTMLElement {
    return el('div', { class: 'genecard onward' },
      el('h3', {}, 'Two genomes in every cell'),
      el('p', {}, 'Your cells carry two sets of instructions: the 46 threads in the nucleus, from both parents, and these small rings in the power stations, from your mother. '
        + 'The ring is in the real genomes too, as the smallest piece of the human genome.'),
      el('p', {},
        el('a', { class: 'go', href: '#/human/MT' }, 'Explore the ring\'s letters and genes'),
        el('a', { href: '#/cell?stop=2' }, 'Back to the main path: into the nucleus'),
        el('a', { href: '#/ecoli' }, 'A bacterium\'s ring, for comparison')));
  }

  // the camera follows the zoom: from the cell's middle to the power station, then to one clump of its DNA
  const centreAt = (W: number): V3 => {
    if (proc >= 0) return detail.clump;
    const toMito = 1 - smooth(Math.log10(4200), Math.log10(60000), Math.log10(W)), toClump = 1 - smooth(Math.log10(1000), Math.log10(4200), Math.log10(W));
    return mix(mix([0, 0, 0], FOCUS.c, toMito), detail.clump, toClump);
  };
  const LABELS: readonly [V3, string, number, number][] = [
    [add(FOCUS.c, [0, FOCUS.r, 0]), 'a power station (mitochondrion)', 9000, 1e9],
    [[0, NUCLEUS, 0], 'nucleus', 7000, 1e9],
    [[CELL.c[0] - CELL.r[0], CELL.c[1], 0], 'outer skin of the cell', 30000, 1e9],
    [add(add(FOCUS.c, mul(FOCUS.axis, FOCUS.half * 0.55)), [0, FOCUS.r, 0]), 'outer skin', 2200, 7000],
    [detail.shelf, 'inner skin, folded', 2200, 7000],
    [add(detail.clump, [0, 75, 0]), 'a clump of its DNA: one ring', 500, 2200],
  ];
  const bufs = new Map<string, Float32Array<ArrayBuffer>>();
  const at = (key: string, src: Float32Array<ArrayBuffer>, c: V3): Float32Array<ArrayBuffer> => { const b = shifted(src, c, bufs.get(key)); bufs.set(key, b); return b; };

  function frame(now: number): void {
    raf = requestAnimationFrame(frame);
    const elapsed = (now - last) / 1000, dt = Math.min(0.05, Number.isNaN(elapsed) ? 0 : elapsed); last = now;
    if (target != null) { lw += (target - lw) * (1 - Math.exp(-dt * 2.6)); if (Math.abs(target - lw) < 0.003) { lw = target; target = null; } dirty = true; }
    const playing = proc >= 0;
    if (playing && p < 1) { p = calm ? 1 : Math.min(1, p + dt / 6); dirty = true; }
    const open = playing ? (proc === ZOOM ? smooth(0, 0.55, p) : 1) : 0, named = playing ? (proc === ZOOM ? smooth(0.55, 0.85, p) : 1) : 0;
    // opened out, the ring must fit the picture's height as well as its width
    const ringW = Math.max(nth(STOPS, ZOOM).w, 2.5 * RING * (canvas.clientWidth / Math.max(1, canvas.clientHeight)));
    const W = playing ? lerp(nth(STOPS, ZOOM - 1).w, ringW, open) : 10 ** lw;
    const moving = !calm && !drag && !document.hidden && !playing;
    if (moving) clock += dt;
    if (!moving && !dirty) return;
    dirty = false;

    let near = playing ? proc : 0;
    if (!playing) for (let i = 1; i < logs.length; i++) if (Math.abs(nth(logs, i) - lw) < Math.abs(nth(logs, near) - lw)) near = i;
    if (near !== stop) showStop(near);
    let pos = playing ? proc : logs.length - 1;
    if (!playing) for (let i = 0; i < logs.length - 1; i++) { const a = nth(logs, i), b = nth(logs, i + 1); if (lw >= b) { pos = i + (a - lw) / (a - b); break; } }
    pin.style.top = `${String((Math.max(0, pos) / (STOPS.length - 1)) * 100)}%`;

    const dpr = Math.min(2, devicePixelRatio > 0 ? devicePixelRatio : 1), w = canvas.clientWidth, h = canvas.clientHeight;
    if (w === 0) return;
    for (const c of [canvas, over]) if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    where.textContent = `This picture is ${widthText(W)} wide: about ${times((w * 0.2646 * 1e6) / W)} times life size.`;

    // the opened ring faces you squarely; before that you can turn the scene
    const free = 1 - open, big = smooth(30, 200, W);
    const rx = pitch * free, ry = (yaw + 0.25 * Math.sin(clock * 0.3) * big) * free;
    const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry);
    const rot = [cy, 0, -sy, sy * sx, cx, cy * sx, sy * cx, -sx, cy * cx];
    const turn = ([x, y, z]: V3): V3 => [cy * x + sy * sx * y + sy * cx * z, cx * y - sx * z, -sy * x + cy * sx * y + cy * cx * z];
    const centre = centreAt(W), aspect = w / h, tan = Math.tan(FOV / 2), dist = W / 2 / (tan * aspect), npp = W / w;
    const base: DrawOptions = { proj: perspective(FOV, aspect, dist * 0.05, dist * 40), dist, depth: 1, fog: [1, 1, 1], rot, keep: true, fogMax: 0.85 };
    const layer = (alpha: number, o: Partial<DrawOptions>): void => { if (alpha > 0.01) stage.draw({ ...base, alpha, ...o }); };
    stage.draw({ ...base, keep: false });
    // the cell is cut open along the same plane as on the main path, wherever the camera has moved to
    const cellCut = -turn(centre)[2], mitoCut = -turn(sub(centre, FOCUS.c))[2];

    const dim = 1 - 0.9 * open;
    layer(smooth(9000, 32000, W), { beads: at('skin', model.skin, centre), rods: at('mito', model.mito, centre), front: cellCut, depth: 26000, minR: 1.3 * npp });
    layer(smooth(2500, 7000, W), { beads: at('shell', model.shell, centre), front: cellCut, depth: 5000, minR: 1.2 * npp });
    const inMito = (1 - smooth(9000, 20000, W)) * dim, slab = { depth: Math.min(0.9 * W, 2000), fogMax: 0.6 };
    const skins = inMito * lerp(0.18, 1, smooth(1100, 2800, W));   // close up, the skins step back so the DNA stands out
    layer(skins, { beads: at('outer', detail.outer, centre), front: mitoCut, ...slab, minR: 0.8 * npp });
    layer(skins, { beads: at('inner', detail.inner, centre), front: mitoCut, ...slab, minR: 0.8 * npp });
    layer(inMito, { rods: at('cristae', detail.cristae, centre), front: mitoCut, ...slab, minR: 0.8 * npp });
    layer((1 - smooth(2500, 6000, W)) * (playing ? 0 : 1), { rods: at('dna', detail.dna, centre), front: mitoCut + 200, ...slab, minR: 1.1 * npp });

    // one ring, untangled into a circle at its true size, with its genes in their real places
    const marks: [V3, string][] = [];
    if (playing) {
      const ringRods: number[] = [], n = detail.loop.length - 1;
      const point = (i: number): V3 => mix(sub(nth(detail.loop, i), centre), sub(ringAt((i / n) * MT_LETTERS, centre), centre), open);
      for (let i = 1; i <= n; i++) ringRods.push(...point(i - 1), ...point(i), 2, ...col.ink);
      layer(1, { rods: ringRods, depth: W, fogMax: 0, minR: 1.1 * npp });
      if (named > 0.01) {
        const arcs: number[] = [];
        for (const g of genes) {
          const c = KIND[g.b] ?? col.hidden, k = Math.max(2, Math.ceil((g.e - g.s) / 90));
          for (let j = 0; j < k; j++) arcs.push(...sub(ringAt(g.s + ((g.e - g.s) * j) / k, centre), centre), ...sub(ringAt(g.s + ((g.e - g.s) * (j + 1)) / k, centre), centre), g.b === 'tRNA' ? 12 : 18, ...c);
          if (g.b !== 'tRNA') marks.push([add(ringAt((g.s + g.e) / 2, centre), mul(unit(sub(ringAt((g.s + g.e) / 2, centre), centre)), RING * 0.13)), g.n]);
        }
        layer(named, { rods: arcs, depth: W, fogMax: 0, minR: 2.4 * npp });
      }
    }

    // words, drawn flat on top
    g2.setTransform(dpr, 0, 0, dpr, 0, 0); g2.clearRect(0, 0, w, h);
    const scale = h / 2 / tan, px = (q: V3): [number, number] => { const [x, y, z] = turn(sub(q, centre)); return [w / 2 + (x * scale) / (dist - z), h / 2 - (y * scale) / (dist - z)]; };
    g2.textAlign = 'center'; g2.textBaseline = 'middle';
    g2.font = '600 13px "Avenir Next", Avenir, "Segoe UI", system-ui, sans-serif';
    g2.lineJoin = 'round'; g2.fillStyle = inkCss;
    g2.globalAlpha = named;
    for (const [q, text] of marks) { const [x, y] = px(q); g2.lineWidth = 4; g2.strokeStyle = '#fff'; g2.strokeText(text, x, y); g2.fillText(text, x, y); }
    if (playing && named > 0.5) {
      const [x, y] = px(ringAt(0, centre));
      g2.globalAlpha = named; g2.lineWidth = 4; g2.strokeStyle = '#fff'; g2.strokeText('letter 1', x, y - 18); g2.fillText('letter 1', x, y - 18);
    }
    for (const [q, text, lo, hi] of playing ? [] : LABELS) {
      const a = smooth(lo, lo * 1.25, W) * (1 - smooth(hi * 0.8, hi, W));
      if (a < 0.02) continue;
      const [x, y] = px(q);
      g2.globalAlpha = a;
      g2.beginPath(); g2.lineWidth = 1.5; g2.strokeStyle = inkCss; g2.moveTo(x, y - 4); g2.lineTo(x, y - 20); g2.stroke();
      const ty = Math.max(12, y - 30);
      g2.lineWidth = 4; g2.strokeStyle = '#fff'; g2.strokeText(text, x, ty); g2.fillText(text, x, ty);
    }
    g2.globalAlpha = 1;
  }

  // ----- turning and zooming, as on the main path -----
  let drag: [number, number] | null = null; const fingers = new Map<number, [number, number]>();
  canvas.addEventListener('pointerdown', (e) => { fingers.set(e.pointerId, [e.clientX, e.clientY]); drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!fingers.has(e.pointerId)) return;
    if (fingers.size === 2) {
      const gap = (): number => { const [a, b] = [...fingers.values()]; if (!a || !b) return 1; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); return d === 0 ? 1 : d; };
      const before = gap(); fingers.set(e.pointerId, [e.clientX, e.clientY]); nudge(Math.log10(before / gap()));
      return;
    }
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (!drag) return;
    pitch += (e.clientY - drag[1]) * 0.01; yaw = Math.max(-1.2, Math.min(1.2, yaw + (e.clientX - drag[0]) * 0.008));
    drag = [e.clientX, e.clientY]; dirty = true;
  });
  const drop = (e: PointerEvent): void => { fingers.delete(e.pointerId); drag = null; };
  canvas.addEventListener('pointerup', drop); canvas.addEventListener('pointercancel', drop);
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); nudge(e.deltaY * (e.ctrlKey ? 0.006 : 0.0012)); }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    const k = e.key;
    if (k === '+' || k === '=') nudge(-0.2); else if (k === '-') nudge(0.2);
    else if (k === 'ArrowUp') pitch -= 0.15; else if (k === 'ArrowDown') pitch += 0.15;
    else if (k === 'ArrowLeft') yaw = Math.max(-1.2, yaw - 0.1); else if (k === 'ArrowRight') yaw = Math.min(1.2, yaw + 0.1);
    else return;
    e.preventDefault(); dirty = true;
  });
  const onResize = (): void => { dirty = true; };
  window.addEventListener('resize', onResize);
  raf = requestAnimationFrame(frame);
  return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); stage.lose(); };
}
