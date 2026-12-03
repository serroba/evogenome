// Meet the relatives: Neandertals and Denisovans, from the family tree down to single letters.
// Measured numbers come from the archaic genomes themselves (build/v0/archaic). Published numbers are labelled as such.
// Hand-written teaching text: NOT yet reviewed by a teacher or a biologist.
import { el, put, fmt, remember } from './app.js';
import * as data from './data.js';
import { createStage, perspective } from './gl.js';
import { codonTable, AMINO, complement } from './genetics.js';

const FOV = (30 * Math.PI) / 180;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
function rng(seed) {
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// Time runs down the tree, squeezed so recent events fit: each step down is ten times further back.
const Y = (years) => -3 * Math.log10(1 + years / 10000);
// Published estimates (Prüfer et al. 2014, Nature 505:43; Slon et al. 2018, Nature 561:113; Sümer et al. 2024, Nature 638:711).
const TIPS = { chimp: [-6.2, 0], sapiens: [-2.6, 0], nean: [0.5, Y(40000)], deni: [3.3, Y(40000)] };
const ROOT = [-4.5, Y(6.5e6)], SPLIT = [-0.8, Y(650000)], ARCHAIC = [1.4, Y(430000)];

const STEPS = [
  { name: 'The family', sub: 'seven million years',
    see: 'A family tree worked out from genomes. Today is at the top and seven million years ago at the bottom. Each line is a population passing its DNA on. '
      + 'Our line and the chimpanzees\' split about 6 to 7 million years ago. Neandertals and Denisovans branched off from our ancestors only about 550,000 to 765,000 years ago, and then from each other. The arcs that leave the tree are interbreeding.',
    why: 'Neandertals were known from bones first: the first was found in 1856, and their skeletons have everything that defines the genus Homo, from walking upright to brains as large as ours. '
      + 'Denisovans were discovered from DNA alone, in a finger bone from a cave in Siberia, in 2010. It takes their genomes to place both on this tree, and both branch off inside the human line. '
      + 'The dates are published estimates with wide margins. Time is squeezed so that recent events fit: each step down the scale is ten times further back.',
    try: 'Drag to turn the tree: the interbreeding arcs stand out from it. Find Denny, whose mother was a Neandertal and whose father was a Denisovan.' },
  { name: 'Ten thousand letters', sub: 'how close',
    see: 'Ten thousand DNA letters, compared between your genome and someone else\'s. Each bar is one letter. The tall coloured ones are where the two differ.',
    why: 'Most of the genome is the same in everyone, so counting differences is the clearest way to measure how close two genomes are. '
      + 'The Neandertal and Denisovan numbers are measured here, from their own genomes, over every letter that could be read with confidence. A difference on only one of their two copies counts as a half. '
      + 'The numbers for another person and for a chimpanzee are published averages for now. Where each bar stands is random; only how many there are is real.',
    try: 'Compare a Neandertal with another living person, then with a chimpanzee.' },
  { name: 'Gene by gene', sub: 'the same gene in her',
    see: 'One gene, read in you and in your ancient relatives: a Neandertal woman who lived in the Altai mountains roughly 120,000 years ago and, wherever her DNA has finished downloading, a Denisovan girl from the same cave. Three letters name each building block, as in the first chapter. A raised letter is a difference; a grey letter could not be read.',
    why: null,
    try: 'Switch between the genes. Which result would you have guessed?' },
  { name: 'Where she differs', sub: 'her whole genome',
    see: 'All of her chromosomes, side by side, each cut into stretches of a million letters. The taller the bar, the more she differs from the human reference genome in that stretch.',
    why: 'The differences are not spread evenly. Some of that is chance, some is that DNA changes faster in some places than others, and some is history: where living people inherited DNA from Neandertals, the reference genome itself looks Neandertal and the bar drops. '
      + 'Gaps are stretches that cannot be read reliably from ancient DNA, such as the repetitive middles of chromosomes.',
    try: 'Drag to look along the chromosomes, and find the tallest bar.' },
];

// The genes for step 3, each with the building block worth looking at (counted from the start of the chain the gene spells).
const GENES = [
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

// Published figures used until our own present-day and chimpanzee data are processed.
const PUBLISHED = { person: 1.0, chimp: 12 };

export function showRelatives(view, params) {
  const canvas = el('canvas', { class: 'helix', tabindex: '0', role: 'img' });
  const over = el('canvas', { class: 'helixover', 'aria-hidden': 'true' });
  const where = el('p', { class: 'where', 'aria-live': 'polite' });
  const panel = el('section', { class: 'step', 'aria-live': 'polite' });
  const rail = el('div', { class: 'rail' }), nav = el('span', { class: 'stepnav' });
  const btn = (label, title, fn, cls) => el('button', { type: 'button', title, class: cls, onclick: fn }, label);
  put(view,
    el('section', { class: 'intro tight' },
      el('h1', {}, 'Meet the relatives'),
      el('p', {}, 'Neandertals and Denisovans were human too, and some of their DNA lives on in people today. How do we know, how close were they, and what was different?')),
    el('div', { class: 'stage long' }, rail,
      el('div', { class: 'trackwrap' },
        el('div', { class: 'controls' }, where, nav),
        el('div', { class: 'helixwrap journey' }, canvas, over))),
    panel);

  let stage = null;
  try { stage = createStage(canvas); } catch (e) { console.warn(e); }
  if (!stage) { put(panel, el('p', { class: 'warn' }, 'This chapter needs WebGL2, which this browser does not offer.')); return null; }

  const ink = css('--ink'), INK = hex(ink), STAIN = hex(css('--stain')), MUTED = hex('#c9d3cc');
  const BASE = { A: hex(css('--A')), C: hex(css('--C')), G: hex(css('--G')), T: hex(css('--T')), '?': MUTED };
  const AA_COL = { oily: hex('#c98a00'), watery: hex('#1f9d55'), plus: hex('#2466d6'), minus: hex('#d63a3a'), special: hex('#5c6f66') };
  const WHO = {
    person: { label: 'Another person', colour: hex('#5c6f66') },
    Altai: { label: 'A Neandertal', colour: STAIN },
    Denisova: { label: 'A Denisovan', colour: hex(css('--C')) },
    chimp: { label: 'A chimpanzee', colour: hex('#c98a00') },
  };
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const g2 = over.getContext('2d');

  let step = Math.min(STEPS.length - 1, Math.max(0, (+params.get('step') || 1) - 1));
  let who = 'Altai', rise = 1, geneIx = 0, enter = 1;
  const still = params.has('still');
  if (params.has('gene')) geneIx = Math.max(0, GENES.findIndex((g) => g.name === params.get('gene')));       // for screenshots: skip the entrance animations
  let pitch = 0, yaw = 0, clock = 0, last = 0, raf = 0, dirty = true, drag = null;
  const cam = { W: 16, cx: 0, cy: -4.2, pitch: 0.05 };

  // ----- data -----
  let genome = null; const genes = new Map();
  data.optionalJson('archaic/genome.json').then((g) => { genome = g; dirty = true; if (step === 1 || step === 3) showStep(step); });
  async function loadGene(g) {
    if (genes.has(g.name)) return genes.get(g.name);
    const found = await data.findGene('human', g.name);
    const [coding, altai, deni] = await Promise.all([
      found ? data.readCoding('human', found.chrom, found.gene) : null,
      data.optionalJson(`archaic/Altai/${g.name}.json`), data.optionalJson(`archaic/Denisova/${g.name}.json`)]);
    const v = coding && altai ? { coding, rows: [['Altai Neandertal', altai], ...(deni ? [['Denisovan', deni]] : [])], strand: found.gene.st } : null;
    genes.set(g.name, v); return v;
  }

  // ----- rail and steps -----
  const pin = el('div', { class: 'pin' });
  rail.append(el('div', { class: 'railtitle' }, 'Meet the relatives'),
    el('div', { class: 'railbody' }, pin, STEPS.map((s, i) => el('button', {
      type: 'button', class: 'mark', style: `top:${(i / (STEPS.length - 1)) * 100}%`, onclick: () => showStep(i),
    }, el('b', {}, s.name), el('span', {}, s.sub)))));

  function rate(k) {
    if (k === 'person' || k === 'chimp') return { v: PUBLISHED[k], how: 'published average' };
    const g = genome?.individuals?.[k];
    if (!g) return null;
    const part = g.chromosomes_done < 23 ? `, measured on ${g.chromosomes_done} of 23 chromosomes so far` : ', measured on all 23 chromosomes';
    return { v: g.per_1000_vs_reference, how: `measured here from ${fmt(g.confident_letters)} letters${part}` };
  }

  function showStep(i) {
    step = i; enter = calm || still ? 1 : 0; dirty = true;
    const s = STEPS[i];
    history.replaceState(null, '', `#/relatives?step=${i + 1}${i === 2 ? `&gene=${GENES[geneIx].name}` : ''}`);
    remember('relatives', i, STEPS.length, s.name);
    pin.style.top = `${(i / (STEPS.length - 1)) * 100}%`;
    canvas.setAttribute('aria-label', `3D model, step ${i + 1} of ${STEPS.length}: ${s.name}. ${s.see}`);
    let extra = null, why = s.why;
    if (i === 1) {
      const counts = el('p', { class: 'hint', 'aria-live': 'polite' });
      const say = () => { const r = rate(who); counts.textContent = r ? `${WHO[who].label}: ${fmt(Math.round(r.v * 10))} of these 10,000 letters differ from yours (${r.v.toFixed(2)} per 1,000; ${r.how}).` : 'The measured numbers are still being prepared.'; };
      extra = el('div', {}, el('p', { class: 'pairbuttons whobuttons' }, Object.keys(WHO).map((k) => btn(WHO[k].label, `Compare with ${WHO[k].label.toLowerCase()}`, () => {
        who = k; rise = 0; dirty = true; say(); extra.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.textContent === WHO[k].label));
      }, k === who ? 'on' : null))), counts);
      say();
    }
    if (i === 2) {
      const g = GENES[geneIx];
      why = g.text;
      extra = el('p', { class: 'pairbuttons whobuttons' }, GENES.map((x, k) => btn(x.name, x.title, () => { geneIx = k; showStep(2); }, k === geneIx ? 'on' : null)));
      if (!genes.has(g.name)) loadGene(g).then(() => { if (step === 2) showStep(2); });
    }
    if (i === 3 && genome?.individuals?.Altai) {
      const a = genome.individuals.Altai;
      why = `${why} Across the ${fmt(a.confident_letters)} letters that could be read, she differs from the reference at ${a.per_1000_vs_reference.toFixed(2)} in every 1,000. `
        + `Her own two copies differ at only ${a.own_copies_differ_per_1000.toFixed(2)} in 1,000, one of the lowest values ever measured: her parents were closely related.`;
    }
    put(panel,
      el('p', { class: 'count' }, `Step ${i + 1} of ${STEPS.length}`),
      el('h2', {}, i === 2 ? GENES[geneIx].title : s.name),
      el('div', { class: 'guide' }, el('dl', {},
        el('dt', {}, 'What you are looking at'), el('dd', {}, s.see),
        el('dt', {}, 'Why it is drawn this way'), el('dd', {}, why),
        el('dt', {}, 'Try this'), el('dd', {}, s.try, extra))),
      i === STEPS.length - 1 ? el('div', { class: 'genecard onward' },
        el('h3', {}, 'Where the data comes from'),
        el('p', {}, 'Neandertal and Denisovan genotypes: Max Planck Institute for Evolutionary Anthropology (Prüfer et al. 2014 and 2017; Meyer et al. 2012), compared against the human reference genome GRCh37. '
          + 'Dates and the 31,000 changes shared by all living people are from the published studies. More is on the way: a chimpanzee genome aligned to ours, and genomes of present-day people, to show the Neandertal DNA inside living people.'),
        el('p', {}, el('a', { class: 'go', href: '#/' }, 'Back to the start'), el('a', { href: '#/human/7/gene/FOXP2' }, 'Read FOXP2 yourself'))) : null);
    put(nav,
      i > 0 ? btn('Back', `Back to: ${STEPS[i - 1].name}`, () => showStep(i - 1)) : null,
      i < STEPS.length - 1 ? btn(`Next: ${STEPS[i + 1].name}`, 'Next step', () => showStep(i + 1), 'go') : null);
    const rowsShown = 2 + (genes.get(GENES[geneIx].name)?.rows.length > 1 ? 1 : 0);
    const T = [{ W: 16, cx: 0, cy: -4.2, pitch: 0.05 }, { W: 13, cx: 0, cy: 0.5, pitch: 0.95 },
      { W: rowsShown > 2 ? 14 : 10.8, cx: 0, cy: 1.0 - (rowsShown - 1) * 1.55, pitch: 0 }, { W: 21, cx: 0, cy: 0.8, pitch: 0.75 }][i];
    Object.assign(target, T); yaw = 0; pitch = 0;
    where.textContent = ['Today at the top; each step down the scale is ten times further back in time.', 'One bar per DNA letter: 100 rows of 100.',
      'Three letters per building block, as in the first chapter.', 'One bar per million letters; height is differences per 1,000 letters.'][i];
  }
  const target = { ...cam };

  // ----- scenes -----
  function treeScene(out, labels, a) {
    const rod = (p, q, r, c) => out.rods.push(p[0], p[1], p[2] ?? 0, q[0], q[1], q[2] ?? 0, r, ...c);
    const at = (p, q, y) => { const t = (y - p[1]) / (q[1] - p[1]); return [lerp(p[0], q[0], t), y, 0]; };
    const grow = (p, q) => (a >= 1 ? q : at(p, q, lerp(p[1], q[1], smooth(0, 1, a))));
    const CH = hex('#c98a00'), SAP = INK, NEA = STAIN, DEN = WHO.Denisova.colour;
    rod(ROOT, grow(ROOT, TIPS.chimp), 0.09, CH); rod(ROOT, SPLIT, 0.09, SAP);
    rod(SPLIT, grow(SPLIT, TIPS.sapiens), 0.09, SAP); rod(SPLIT, ARCHAIC, 0.09, mixc(NEA, DEN));
    rod(ARCHAIC, grow(ARCHAIC, TIPS.nean), 0.09, NEA); rod(ARCHAIC, grow(ARCHAIC, TIPS.deni), 0.09, DEN);
    for (const p of [ROOT, SPLIT, ARCHAIC]) out.beads.push(p[0], p[1], 0, 0, 0, 0, 0.16, ...INK);
    // the time scale
    rod([5.2, 0], [5.2, Y(7e6)], 0.03, MUTED);
    for (const [yr, text] of [[0, 'today'], [10000, '10,000 years ago'], [100000, '100,000'], [1e6, '1 million'], [7e6, '7 million']]) {
      out.beads.push(5.2, Y(yr), 0, 0, 0, 0, 0.07, ...MUTED); labels.push([[5.2, Y(yr), 0], text, 'left']);
    }
    if (a < 0.99) return;
    // interbreeding: arcs that leave the plane of the tree
    const arc = (p, q, c, lift) => { let prev = p;
      for (let k = 1; k <= 16; k++) { const t = k / 16, m = [lerp(p[0], q[0], t), lerp(p[1], q[1], t), Math.sin(t * Math.PI) * lift];
        rod(prev, m, 0.05, c); prev = m; } };
    arc(at(ARCHAIC, TIPS.nean, Y(50000)), at(SPLIT, TIPS.sapiens, Y(47000)), NEA, 1.6);
    arc(at(ARCHAIC, TIPS.deni, Y(46000)), at(SPLIT, TIPS.sapiens, Y(44000)), DEN, -1.6);
    arc(at(ARCHAIC, TIPS.nean, Y(92000)), at(ARCHAIC, TIPS.deni, Y(90000)), NEA, 1.0);
    const dot = (p, c, text, side) => { out.beads.push(p[0], p[1], p[2] ?? 0, 0, 0, 0, 0.2, ...c); labels.push([p, text, side]); };
    dot(at(ARCHAIC, TIPS.nean, Y(120000)), NEA, 'the Altai woman, 120,000', 'right');
    dot(at(ARCHAIC, TIPS.deni, Y(65000)), DEN, 'the finger bone', 'right');
    dot([lerp(at(ARCHAIC, TIPS.nean, Y(92000))[0], at(ARCHAIC, TIPS.deni, Y(90000))[0], 0.5), Y(91000), 1.0], mixc(NEA, DEN), 'Denny', 'down');
    dot(at(SPLIT, TIPS.sapiens, Y(45000)), SAP, 'Ranis and Zlatý kůň, 45,000', 'right');
    labels.push([[TIPS.chimp[0], 0.35, 0], 'chimpanzees', 'up'], [[TIPS.sapiens[0], 0.35, 0], 'us', 'up'],
      [[TIPS.nean[0], TIPS.nean[1] + 0.35, 0], 'Neandertals', 'up'], [[TIPS.deni[0], TIPS.deni[1] + 0.35, 0], 'Denisovans', 'up']);
  }
  const mixc = (a, b) => a.map((v, k) => (v + b[k]) / 2);

  function wallScene(out) {
    const r = rate(who), n = r ? Math.round(r.v * 10) : 0, pick = rng(who.length * 7919 + 13), hit = new Set();
    while (hit.size < n) hit.add(Math.floor(pick() * 10000));
    const c = WHO[who].colour, h = 0.08 + 1.1 * smooth(0, 1, rise);
    for (let i = 0; i < 10000; i++) {
      const x = ((i % 100) - 49.5) * 0.1, z = (Math.floor(i / 100) - 49.5) * 0.1;
      if (hit.has(i)) out.rods.push(x, 0, z, x, h, z, 0.05, ...c);
      else out.rods.push(x, 0, z, x, 0.08, z, 0.032, ...MUTED);
    }
  }

  function geneScene(out, labels, letters) {
    const g = GENES[geneIx], v = genes.get(g.name);
    if (!v) { labels.push([[0, 0, 0], genes.has(g.name) ? 'This gene could not be loaded.' : 'Reading the gene…', 'centre']); return; }
    const { cds, pos } = v.coding, table = codonTable(1);
    const first = Math.max(0, g.codon - 4), codons = Array.from({ length: 7 }, (_, k) => first + k).filter((k) => (k + 1) * 3 <= cds.length);
    const rows = [['You (reference genome)', null], ...v.rows];
    rows.forEach(([name, arc], r) => {
      const y = -r * 3.1, uncalled = arc?.uncalled_cds || [], vars = new Map((arc?.variants || []).map((x) => [x.p, x]));
      labels.push([[-4.9, y + 2.05, 0], name, 'leftalign']);
      let prev = null;
      codons.forEach((k, ci) => {
        let word = '', unknown = false, changed = false;
        for (let j = 0; j < 3; j++) {
          const i = k * 3 + j, p = pos[i], x = (ci - 3) * 1.45 + (j - 1) * 0.42;
          let ch = cds[i], diff = false;
          if (arc) {
            if (uncalled.some(([s, e]) => p >= s && p < e)) { ch = '?'; unknown = true; }
            else if (vars.has(p)) {
              const q = vars.get(p), alt = [q.a, q.b].find((b) => b !== q.ref) || q.a;
              ch = v.strand < 0 ? complement(alt) : alt; diff = ch !== cds[i]; changed ||= diff;
            }
          }
          word += ch;
          out.rods.push(x, y - 0.45, 0, x, y + (diff ? 0.75 : 0.45), 0, diff ? 0.19 : 0.15, ...BASE[ch]);
          letters.push([[x, y, 0.2], ch, ch === '?' ? ink : '#fff']);
        }
        const aa = unknown ? null : table[word] || 'X', P = [(ci - 3) * 1.45, y + 1.2, 0];
        out.beads.push(...P, 0, 0, 0, changed ? 0.36 : 0.27, ...(aa && AMINO[aa] ? AA_COL[AMINO[aa][2]] : MUTED));
        if (prev) out.rods.push(...prev, ...P, 0.06, ...INK);
        prev = P;
        labels.push([[P[0], P[1] + 0.45, 0], (aa && AMINO[aa] ? AMINO[aa][0] : '?') + (k + 1 === g.codon ? ` (block ${g.codon})` : ''), 'up']);
      });
    });
  }

  function mapScene(out, labels) {
    const a = genome?.individuals?.Altai;
    if (!a) { labels.push([[0, 0, 0], 'The genome-wide numbers are still being prepared.', 'centre']); return; }
    const names = Object.keys(a.bins), dz = 0.5, x0 = -8, grow = smooth(0, 1, enter);
    let best = null;
    names.forEach((c, ci) => {
      const z = (ci - (names.length - 1) / 2) * dz;
      labels.push([[x0 - 0.3, 0, z], c, 'right']);
      a.bins[c].forEach(([call, het, hom], k) => {
        if (call < 200000) return;                   // too little readable DNA in this stretch to say
        const v = (1000 * (hom + het / 2)) / call, x = x0 + k * 0.064, h = Math.min(6, v * 1.5) * grow + 0.02;
        const t = Math.min(1, v / 4);
        out.rods.push(x, 0, z, x, h, z, 0.028, lerp(0.79, STAIN[0], t), lerp(0.83, STAIN[1], t), lerp(0.80, STAIN[2], t));
        if (!best || v > best.v) best = { v, x, h, z, c, k };
      });
    });
    if (best && grow > 0.95) labels.push([[best.x, best.h, best.z], `chromosome ${best.c}, ${best.k}–${best.k + 1} million: ${best.v.toFixed(1)} per 1,000`, 'up']);
  }

  // ----- drawing -----
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now;
    let moving = false;
    if (enter < 1) { enter = Math.min(1, enter + dt / 2.2); moving = true; }
    if (rise < 1) { rise = calm ? 1 : Math.min(1, rise + dt / 0.9); moving = true; }
    for (const k of ['W', 'cx', 'cy', 'pitch']) { const d = target[k] - cam[k]; if (Math.abs(d) > 1e-3) { cam[k] += d * (1 - Math.exp(-dt * 4)); moving = true; } else cam[k] = target[k]; }
    if (!calm && !drag && !document.hidden && step !== 2) { clock += dt; moving = true; }
    if (!moving && !dirty) return;
    dirty = false;

    const dpr = Math.min(2, devicePixelRatio || 1), w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w) return;
    for (const c of [canvas, over]) if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const sway = step === 2 ? 0 : (step === 0 ? 0.2 : 0.35) * Math.sin(clock * 0.35);
    const rx = cam.pitch + pitch, ry = yaw + sway;
    const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry);
    const rot = [cy, 0, -sy, sy * sx, cx, cy * sx, sy * cx, -sx, cy * cx];
    const turn = ([x, y, z]) => { x -= cam.cx; y -= cam.cy; return [cy * x + sy * sx * y + sy * cx * z, cx * y - sx * z, -sy * x + cy * sx * y + cy * cx * z]; };
    const aspect = w / h, tan = Math.tan(FOV / 2), W = cam.W, dist = W / 2 / (tan * aspect);
    const out = { beads: [], rods: [] }, labels = [], letters = [];
    if (step === 0) treeScene(out, labels, enter);
    if (step === 1) wallScene(out);
    if (step === 2) geneScene(out, labels, letters);
    if (step === 3) mapScene(out, labels);
    // the renderer turns about the origin, so move the scene's centre there first
    const shift = (arr) => { for (let i = 0; i < arr.length; i += 10) { arr[i] -= cam.cx; arr[i + 1] -= cam.cy; arr[i + 3] -= cam.cx; arr[i + 4] -= cam.cy; } return arr; };
    for (const arr of [out.beads, out.rods]) shift(arr);
    out.beads.forEach((_, i) => { if (i % 10 === 3) out.beads[i] = 0; });   // beads have no far end
    stage.draw({ ...out, proj: perspective(FOV, aspect, dist * 0.05, dist * 40), dist, fog: [1, 1, 1], rot, depth: W * 0.8, fogMax: 0.45, minR: (W / w) * 1.1 });

    g2.setTransform(dpr, 0, 0, dpr, 0, 0); g2.clearRect(0, 0, w, h);
    const scale = h / 2 / tan, px = (p) => { const [x, y, z] = turn(p); return [w / 2 + (x * scale) / (dist - z), h / 2 - (y * scale) / (dist - z)]; };
    g2.textBaseline = 'middle';
    g2.font = '700 15px ui-monospace, "SF Mono", Menlo, Consolas, monospace'; g2.textAlign = 'center';
    for (const [p, ch, fill] of letters) { const [x, y] = px(p); g2.fillStyle = fill; g2.fillText(ch, x, y + 0.5); }
    g2.font = '600 13px "Avenir Next", Avenir, "Segoe UI", system-ui, sans-serif';
    g2.lineJoin = 'round'; g2.fillStyle = ink;
    for (const [p, text, side] of labels) {
      let [x, y] = px(p);
      g2.textAlign = side === 'right' ? 'right' : side === 'left' ? 'left' : side === 'leftalign' ? 'left' : 'center';
      if (side === 'right') x -= 10; if (side === 'left') x += 12;
      if (side === 'up') y -= 14; if (side === 'down') y += 14;
      x = Math.min(w - 4, Math.max(4, x));
      g2.lineWidth = 4; g2.strokeStyle = '#fff'; g2.strokeText(text, x, y); g2.fillText(text, x, y);
    }
  }

  canvas.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    yaw = Math.max(-1.3, Math.min(1.3, yaw + (e.clientX - drag[0]) * 0.008));
    pitch = Math.max(-0.9, Math.min(0.9, pitch + (e.clientY - drag[1]) * 0.006));
    drag = [e.clientX, e.clientY]; dirty = true;
  });
  const drop = () => { drag = null; };
  canvas.addEventListener('pointerup', drop); canvas.addEventListener('pointercancel', drop);
  canvas.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] }[e.key];
    if (!d) return; e.preventDefault(); yaw += d[0]; pitch += d[1]; dirty = true;
  });
  const onResize = () => { dirty = true; };
  window.addEventListener('resize', onResize);
  showStep(step);
  Object.assign(cam, target);
  raf = requestAnimationFrame(frame);
  return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); stage.lose(); };
}
