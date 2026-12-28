import { traitView } from './trait-view.ts';
import { migrations } from './migrations.ts';
import { asset, el, fmt, publicPreview, put } from './ui.ts';
import { PARTED } from './kinship.ts';
import { contactAge, traceDNA } from './introgression.ts';
import { dnaTrace } from './dna-trace.ts';
import { svg } from './draw.ts';

import { skulls3D } from './skulls.ts';
import { sexChromosomes } from './sex-chromosomes.ts';

export type Human = 'human' | 'neandertal' | 'denisovan';
const names = { human: 'Homo sapiens', neandertal: 'Neandertals', denisovan: 'Denisovans' };
const colour = { human: '#81e6ca', neandertal: '#ffbf69', denisovan: '#c9adff' };
const split = 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4031459/';
const xiahe = 'https://www.nature.com/articles/s41586-019-1139-x';
const skulls = 'https://humanorigins.si.edu/education/how-do-we-know/how-do-we-know-these-are-different-species';
const moments = [
  { age: PARTED.us, x: 24, y: 93, title: 'Our branch splits away', text: 'One population gave rise to our lineage. The other would later divide into Neandertals and Denisovans.', step: 7, source: split },
  { age: PARTED.nean_deni, x: 96, y: 133, title: 'Two sister lineages', text: 'Neandertals and Denisovans began to separate. They share a more recent common ancestor with each other than either does with us.', step: 6, source: split },
  { age: 120000, x: 168, y: 101, title: 'A toe bone in Siberia', text: 'DNA preserved in a toe bone from Denisova Cave allows us to read the genome of an individual Neandertal woman.', step: 5, source: split },
  { age: 90000, x: 218, y: 133, title: 'A daughter of both groups', text: 'Denny had a Neandertal mother and a Denisovan father. The short bridge between branches represents her parents.', step: 4, source: 'https://pubmed.ncbi.nlm.nih.gov/30135579/' },
  { age: contactAge, x: 266, y: 40, title: 'When our branches met again', text: 'Neandertals and Homo sapiens had children together. The gold arrow follows DNA those children inherited from Neandertals.', step: 3, source: 'https://doi.org/10.1126/science.adq3010' },
  { age: 0, x: 318, y: 40, title: 'Pieces of that meeting survive', text: 'Over generations, chromosomes swapped pieces, breaking long stretches into shorter ones. Many people with ancestry outside Africa carry about 1–2% Neandertal DNA. The pieces vary from person to person.', step: 1, source: 'https://www.mpg.de/23832006/1205-evan-new-timeline-for-neandertal-gene-flow-event-150495-x' },
] as const;

function marker(x: number, y: number, label: string, action: () => void): HTMLButtonElement {
  return el('button', { type: 'button', class: 'atlas-pin', 'aria-label': label, title: label,
    style: `left:${x / 340 * 100}%;top:${y / 194 * 100}%`, onclick: action });
}

function timeline(a: Human, b: Human, q: URLSearchParams, save: () => void): HTMLElement {
  const graphic = svg('svg', { viewBox: '0 0 340 194', 'aria-label': 'Human lineages and the passage of Neandertal DNA into Homo sapiens' });
  const chart = el('div', { class: 'atlas-chart' }, graphic);
  const caption = el('div', { class: 'atlas-caption', 'aria-live': 'polite' });
  const stamp = el('strong');
  const today = el('button', { type: 'button', onclick: () => { select(moments.length - 1); } }, 'Today');
  const rail = el('input', { type: 'range', min: 0, max: moments.length - 1, step: 1, 'aria-label': 'Time in human evolution' });
  const path = (d: string, stroke: string, width = 4): void => {
    graphic.append(svg('path', { d, stroke, 'stroke-width': width, 'stroke-linecap': 'round', fill: 'none' }));
  };
  for (const m of moments) path(`M${m.x} 0V194`, '#34534e', 0.65);
  path('M0 93H24C57 93 57 133 96 133', '#bdd3c9');
  const branch = (id: Human, d: string, x: number, y: number): void => {
    const ink = id === a || id === b ? colour[id] : '#99aea9';
    path(d, ink, id === a || id === b ? 5 : 2);
    const label = svg('text', { x, y, fill: ink, 'font-size': 13, 'font-weight': 600 });
    label.textContent = names[id];
    graphic.append(label);
  };
  branch('human', 'M24 93C59 93 48 40 95 40H318', 86, 26);
  branch('neandertal', 'M96 133C126 133 115 101 154 101H278', 114, 87);
  branch('denisovan', 'M96 133C126 133 115 165 154 165H278', 154, 186);
  path('M218 101V165', '#f6ebd4', 2);
  // Keep the main lineages visible. The thin gold strand traces one contribution to our ancestry.
  const arc = 'M237 101C255 101 240 58 266 49';
  const inherited = svg('path', { d: 'M277 47H312', stroke: colour.neandertal, 'stroke-width': 3, 'stroke-linecap': 'round' });
  const flow = svg('a', { class: 'atlas-flow', href: traceDNA, 'aria-label': 'Trace Neandertal DNA into chromosome 11' },
    svg('path', { d: arc, stroke: 'transparent', 'stroke-width': 28, fill: 'none' }),
    svg('path', { d: arc, stroke: colour.neandertal, 'stroke-width': 4, fill: 'none' }),
    svg('path', { class: 'signal', d: arc, stroke: 'white', 'stroke-width': 4, 'stroke-linecap': 'round', fill: 'none' }),
    svg('path', { d: 'M259 44L273 47L264 56Z', fill: colour.neandertal }),
    inherited,
    svg('text', { x: 265, y: 78, fill: colour.neandertal, 'font-weight': 700, 'font-size': 13 }, 'DNA ↗'));
  const cursor = svg('path', { stroke: '#edf7ea', 'stroke-dasharray': '3 4', opacity: 0.65 });
  graphic.append(cursor, flow);
  const buttons = moments.map((m, i) => marker(m.x, m.y, m.title, () => { select(i); }));
  chart.append(...buttons);
  function select(i: number): void {
    const m = moments[i];
    if (!m) return;
    const age = m.age === 0 ? 'Today' : fmt(m.age) + ' years ago';
    stamp.textContent = (m.age === contactAge ? 'About ' : '') + age;
    flow.classList.toggle('future', m.age > contactAge);
    inherited.setAttribute('stroke-dasharray', m.age === 0 ? '8 6 4 6 2 6' : 'none');
    rail.value = String(i);
    rail.setAttribute('aria-valuetext', age);
    cursor.setAttribute('d', `M${m.x} 0V194`);
    buttons.forEach((button, j) => { button.setAttribute('aria-pressed', String(i === j)); });
    put(caption, el('h2', {}, m.title), el('p', {}, m.text),
      m.age === contactAge ? el('p', {}, 'Scientists date the main exchange to roughly 50,500–43,500 years ago. Move to Today to see what survived.') : null,
      m.age <= contactAge ? el('a', { class: 'trace-open', href: traceDNA }, 'Find this DNA on chromosome 11 →') : null,
      publicPreview ? el('a', { href: '#/change?step=4&gen=80' }, 'Date an encounter through DNA →')
        : el('a', { href: '#/relatives?step=' + String(m.step) }, 'Visit in 3D →'),
      m.step === 4 ? el('a', { href: '#/denny' }, 'Discover Denny’s story →') : null,
      el('a', { href: m.source }, 'Study'));
    q.set('age', String(m.age)); save();
  }
  rail.oninput = () => { select(rail.valueAsNumber); };
  const age = q.get('age') === '45000' ? String(contactAge) : q.get('age');
  const start = moments.findIndex(m => String(m.age) === age);
  select(start < 0 ? (a === 'neandertal' ? 3 : b === 'neandertal' ? 4 : 0) : start);
  return el('div', { class: 'atlas-panel' }, el('div', { class: 'atlas-night' }, stamp, chart, rail,
    el('div', { class: 'atlas-scale' }, el('button', { type: 'button', onclick: () => { select(0); } }, '650,000 years ago'), today)), caption,
    el('p', { class: 'fine' }, 'Tap a dot or drag through six events. Dates are approximate. Spacing and branch ends are schematic.'));
}

const sites = [
  { id: 'human', lon: -8.7, lat: 31.9, name: 'Jebel Irhoud', place: 'Morocco', date: 'About 315,000 years ago', text: 'Heated stone tools helped date the early Homo sapiens fossils found alongside them.', url: 'https://www.nature.com/articles/nature22335' },
  { id: 'neandertal', lon: 0.9, lat: 45, name: 'La Ferrassie', place: 'France', date: '70,000–50,000 years ago', text: 'An unusually complete Neandertal skull preserves the shape of the brow and braincase.', url: 'https://humanorigins.si.edu/evidence/human-fossils/fossils/la-ferrassie' },
  { id: 'denisovan', lon: 102.6, lat: 35.5, name: 'Xiahe', place: 'Tibetan Plateau', date: 'At least 160,000 years ago', text: 'Researchers used ancient proteins in a jawbone to identify a Denisovan far from Siberia.', url: xiahe },
  { id: 'both', lon: 84.7, lat: 51.4, name: 'Denisova Cave', place: 'Siberia', date: 'About 90,000 years ago', text: 'Denny’s bone fragment links both lineages at one site. Her DNA revealed a Neandertal mother and a Denisovan father.', url: 'https://pubmed.ncbi.nlm.nih.gov/30135579/' },
] as const;

function fossils(a: Human, b: Human, q: URLSearchParams, save: () => void): HTMLElement {
  const chart = el('div', { class: 'atlas-chart atlas-map' });
  const caption = el('div', { class: 'atlas-caption', 'aria-live': 'polite' });
  const list = sites.filter(s => s.id === a || s.id === b || s.id === 'both');
  const pins = list.map(s => {
    const button = marker(50 + s.lon * 2.45, 184 - s.lat * 2.45, s.name, () => { select(s); });
    button.style.color = s.id === 'both' ? 'white' : colour[s.id];
    const label = el('span', {}, s.name);
    label.style.left = s.lon < 50 ? '32px' : 'auto';
    label.style.right = s.lon < 50 ? 'auto' : '32px';
    button.append(label);
    return button;
  });
  function select(s: typeof list[number]): void {
    pins.forEach((pin, i) => { pin.setAttribute('aria-pressed', String(list[i] === s)); });
    put(caption, el('h2', {}, s.name + ' · ' + s.place), el('strong', {}, s.date), el('p', {}, s.text),
      s.id === 'both' ? el('a', { href: '#/denny' }, 'Explore the cave finds →') : null,
      el('a', { href: s.url }, 'Fossil evidence ↗'));
    q.set('site', s.name); save();
  }
  chart.append(...pins);
  select(list.find(s => s.name === q.get('site')) ?? list[0] ?? sites[3]);
  return el('div', { class: 'atlas-panel' }, el('div', { class: 'atlas-night' }, el('strong', {}, 'Fossil sites'), chart), caption,
    el('p', { class: 'fine' }, 'Tap a site to explore the find. Dots show discoveries, not population ranges. Modern coastlines from Natural Earth.'));
}

function drawings(a: Human, b: Human): HTMLElement {
  const bone = (id: Human): HTMLElement => {
    const jaw = id === 'denisovan', modern = id === 'human';
    const trait = modern ? 'High forehead' : jaw ? 'Large molars' : 'Low forehead';
    return el('div', {}, el('img', { src: asset(id + '.svg'), alt: names[id] + ' · ' + trait }), el('strong', {}, names[id]), el('span', {}, trait));
  };
  return el('div', { class: 'atlas-panel' }, el('div', { class: 'atlas-night atlas-bones' }, bone(a), bone(b)),
    el('div', { class: 'atlas-caption' }, el('h2', {}, b === 'denisovan' ? 'What can a jaw tell us?' : 'Follow the slope above the eyes'),
      el('p', {}, b === 'denisovan' ? 'The Xiahe jaw preserves large back teeth. This specimen tells us about chewing anatomy, but we cannot read the shape of its owner’s forehead from a jaw.'
        : 'The forehead usually rises more vertically in Homo sapiens. In Neandertals it slopes back above a more prominent brow ridge. Individuals vary.'),
      el('a', { href: skulls }, 'Skull comparison ↗'), b === 'denisovan' ? el('a', { href: xiahe }, 'Xiahe jaw ↗') : null),
    el('p', { class: 'fine' }, 'Simplified drawings at different scales. Highlighted areas show the features to compare.'));
}

function anatomy(a: Human, b: Human, q: URLSearchParams, save: () => void): HTMLElement {
  const modes = ['Skulls', 'Faces', 'Drawings'];
  const switches = el('div', { class: 'orbit-tools anatomy-switch', role: 'group', 'aria-label': 'Anatomy view' });
  const body = el('div');
  const buttons = modes.map(mode => el('button', { type: 'button', onclick: () => { choose(mode); } }, mode));
  const study = el('a', { href: 'https://pubmed.ncbi.nlm.nih.gov/40920634/' }, 'Harbin DNA ↗');
  const morphology = el('a', { href: 'https://pubmed.ncbi.nlm.nih.gov/34557770/' }, 'Harbin skull ↗');
  const namesRow = el('div', { class: 'globe-key' }, [a,b].map(id => el('strong', { style: 'color:' + colour[id] }, names[id])));
  function choose(mode: string): void {
    q.set('model', mode.toLowerCase()); save();
    buttons.forEach((button, i) => { button.setAttribute('aria-pressed', String(modes[i] === mode)); });
    if (mode === 'Drawings') { put(body, drawings(a,b)); return; }
    if (mode === 'Skulls') { put(body, skulls3D(a,b,q.get('feature'), key => { q.set('feature',key); save(); })); return; }
    const portraits = (): HTMLElement => el('div', { class: 'portraits' }, [a,b].map(id =>
      el('img', { src: asset(id + '.jpg'), alt: 'Imagined clay portrait · ' + names[id] })));
    put(body, el('div', { class: 'atlas-panel' },
      el('div', { class: 'atlas-night' }, namesRow, portraits(),
        el('div', { class: 'model-note' }, 'AI illustrations · imagined individuals')),
      el('div', { class: 'atlas-caption' },
        el('h2', {}, 'Where the artist fills in gaps'),
        el('p', {}, 'Bone constrains the shape of a face. Hair, lips, ears and expression are artistic choices here. These portraits do not identify people from their DNA.'),
        b === 'denisovan' ? [morphology, study] : el('a', { href: skulls }, 'Skull evidence ↗')),
      el('p', { class: 'fine' }, (b === 'denisovan' ? 'The Denisovan face is especially uncertain. ' : '') + 'A portrait cannot represent a whole population.')));
  }
  switches.append(...buttons);
  choose(modes.find(mode => mode.toLowerCase() === q.get('model')) ?? 'Skulls');
  return el('section', {}, switches, body);
}

export function atlas(a: Human, b: Human, q: URLSearchParams, pairs: HTMLElement): HTMLElement {
  const tabs = el('div', { class: 'atlas-tabs', role: 'group', 'aria-label': 'Explore by' });
  const panel = el('div');
  function save(): void {
    history.replaceState(null, '', '#/humans?' + q.toString());
    for (const link of pairs.querySelectorAll('a')) {
      const next = new URLSearchParams(q);
      next.set('pair', link.dataset['pair'] ?? '');
      next.delete('trace');
      if (q.has('trace')) next.delete('age');
      link.href = '#/humans?' + next.toString();
    }
  }
  const modes = ['Time', 'Fossils', 'Anatomy', 'Globe', 'Genes', 'XY'];
  const buttons = modes.map(mode => el('button', { type: 'button', onclick: () => { choose(mode); } }, mode === 'XY' ? 'X and Y' : mode));
  function choose(mode: string, openTrace = false): void {
    if (!openTrace) q.delete('trace');
    q.set('view', mode.toLowerCase());
    buttons.forEach((button, i) => { button.setAttribute('aria-pressed', String(modes[i] === mode)); });
    put(panel, openTrace ? dnaTrace(q, save)
      : mode === 'Genes' ? traitView(a,b,q,save)
      : mode === 'Fossils' ? fossils(a, b, q, save)
      : mode === 'Anatomy' ? anatomy(a, b, q, save)
      : mode === 'Globe' ? migrations(a,b,q,save)
      : mode === 'XY' ? sexChromosomes(a, b, q, save)
      : timeline(a, b, q, save));
    save();
  }
  tabs.append(...buttons);
  const initial = modes.find(mode => mode.toLowerCase() === q.get('view')) ?? 'Time';
  choose(initial, initial === 'Time' && b === 'neandertal' && q.has('trace'));
  return el('section', {}, tabs, panel);
}
