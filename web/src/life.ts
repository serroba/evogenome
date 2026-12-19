// A self-contained view of matched reference genes. Keep the observed differences,
// study estimates and simulated clock distinct, even when changing the species.
import { asset, bp, el, fmt, put } from './ui.ts';
import { svg } from './draw.ts';
import { parse } from './check.ts';
import { AMINO } from './genetics.ts';
import { branches, type Branch } from './lineages.ts';
import { compareLetters, families, lifeSchema, relatives, type Example, type Family, type Library, type Relative, type Triplet } from './life-model.ts';

export function portrait(slug: string): SVGElement {
  return svg('svg', { viewBox: '0 0 100 80', 'aria-hidden': 'true', class: 'life-portrait' },
    svg('use', { href: asset('life.svg') + '#' + slug, width: 100, height: 80 }));
}

const jobs: Record<Family, string> = {
  ATP5F1B: 'Supplying energy',
  GAPDH: 'Breaking down sugar',
  RPS3: 'Building proteins',
};

function clock(branch: Branch): HTMLElement {
  const result = el('p', { class: 'life-sum', 'aria-live': 'polite' });
  const anchor = el('input', { type: 'range', min: 2, max: 10, step: 1, value: 5, 'aria-label': 'Known split in millions of years' });
  const label = el('strong');
  function show(): void {
    const years = anchor.valueAsNumber;
    label.textContent = fmt(years) + ' million years ago';
    anchor.setAttribute('aria-valuetext', label.textContent);
    put(result, 'The second pair has twice as many changes. At the same rate, its split was about ',
      el('strong', {}, fmt(years * 2) + ' million years ago'), '.');
  }
  anchor.oninput = show;
  show();
  return el('details', { class: 'life-clock' },
    el('summary', {}, 'How do we estimate the date?'),
    el('article', {},
      el('h3', {}, 'Count changes on both branches'),
      el('p', {}, 'Scientists line up matching stretches of DNA from many species. They use the pattern of differences to build a family tree and estimate how much has changed along each branch.'),
      el('h3', {}, 'Give the tree a time scale'),
      el('p', {}, 'A fossil can tell us a branch already existed by a certain time. Clues like these help turn genetic change into years.'),
      el('div', { class: 'life-example' }, el('b', {}, 'Try a clock · Made-up example'),
        el('p', {}, 'Two pairs of species have 10 and 20 changes across equal lengths of DNA. Move the known date for the first pair.'),
        el('label', {}, 'First pair split ', label, anchor), result),
      el('h3', {}, 'Allow for uncertainty'),
      el('p', {}, 'Some genes change slowly. A single spot can also change several times, hiding earlier changes. Scientists test different rates and dates. The three genes below are examples of evidence, too few to date the split.'),
      el('p', {}, branch.evidence), el('a', { href: branch.url }, branch.study + ' ↗'), ' · ',
      el('a', { href: '#/' }, 'Try the DNA clock →')));
}

function fork(slug: Relative, name: string): HTMLElement {
  const branch = branches[slug];
  const side = (id: string, label: string): HTMLElement => el('div', { class: 'life-tip' }, portrait(id), el('strong', {}, label));
  return el('div', { class: 'life-origin' },
    el('div', { class: 'life-tree' },
      side('human', 'Human'),
      svg('svg', { class: 'life-fork', viewBox: '0 0 320 58', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
        svg('path', { d: 'M3 5 C3 46 123 8 160 45 C197 8 317 46 317 5', fill: 'none', stroke: '#8fdac4', 'stroke-width': 1.8 }),
        svg('path', { d: 'M160 45V58', stroke: '#8fdac4', 'stroke-width': 1.8 })),
      side(slug, name)),
    el('div', { class: 'life-date', 'aria-live': 'polite' },
      el('span', {}, 'Last shared ancestor'), el('strong', {}, 'About ' + branch.when + ' years ago'),
      el('div', {}, 'One study estimates ', el('a', { href: branch.url }, branch.range + ' years ↗'))),
    el('p', { class: 'life-story' }, branch.story), clock(branch),
    el('a', { class: 'tree-link', href: '#/tree?a=human&b=' + slug }, 'See this fork on the 3D tree →'));
}

function bases(row: string, peer: string): HTMLElement {
  return el('span', { class: 'life-bases' }, Array.from(row, (base, i) =>
    el('span', { class: base !== peer[i] && peer[i] !== '-' && base !== '-' ? 'changed' : '' }, base === '-' ? '–' : base)));
}

function explain(c: Triplet): string {
  if (c.a === null || c.b === null) return 'A gap here keeps the rest lined up. We skip gaps when counting differences.';
  const aa = AMINO[c.aa]?.[1] ?? c.aa, bb = AMINO[c.bb]?.[1] ?? c.bb;
  if (c.left === c.right) return 'The same three letters spell the same protein building block, ' + aa + '.';
  return c.aa === c.bb ? 'Different spelling, same result. Both groups of letters spell ' + aa + '.'
    : 'These letters spell different protein building blocks. Human DNA spells ' + aa + ' and the other spells ' + bb + '.';
}

function reference(sample: Library[string], gene: Example): HTMLElement {
  const ncbi = 'https://www.ncbi.nlm.nih.gov/';
  return el('section', { class: 'life-record' },
    el('h3', {}, sample.common), el('em', {}, sample.scientific),
    el('strong', {}, bp(sample.length)), el('a', { href: ncbi + 'datasets/genome/' + sample.accession + '/' }, 'Full genome at NCBI ↗'),
    el('small', {}, sample.accession),
    el('p', {}, 'Gene ', el('a', { href: ncbi + 'gene/' + gene.id }, gene.name),
      ' · ', gene.transcript ? el('a', { href: ncbi + 'nuccore/' + gene.transcript }, gene.transcript) : null,
      ' ', el('a', { href: ncbi + 'protein/' + gene.protein }, gene.protein)),
    el('details', {}, el('summary', {}, 'Browse reference DNA'),
      el('p', {}, 'Choose a DNA record to open at NCBI. Some chromosomes were read in pieces.'),
      sample.chromosomes.map(c => el('div', { class: 'life-chrom' },
        el('b', {}, c.name + ' · ' + bp(c.length)), c.acc.split('+').map(acc => el('a', { href: ncbi + 'nuccore/' + acc }, acc + ' ↗ '))))));
}

function reader(library: Library, slug: Relative, family: Family, initial: number, save: (position: number) => void): HTMLElement {
  const human = library['human'], other = library[slug], a = human?.genes[family], b = other?.genes[family];
  if (!human || !other || !a || !b) throw new Error('Incomplete library');
  const otherName = other.common;
  const { columns, compared, changes, differences } = compareLetters(a, b);
  let focus = Number.isInteger(initial) && initial >= 0 && initial < columns.length ? initial : changes[0] ?? 0;
  const ruler = el('input', { type: 'range', min: 1, max: columns.length, value: focus + 1, 'aria-label': 'Aligned group of three letters' });
  const reading = el('span'), note = el('p', { class: 'life-note', 'aria-live': 'polite' });
  const board = el('div', { class: 'life-board' });
  const jump = el('button', { type: 'button', class: 'life-jump', disabled: changes.length === 0,
    onclick: () => { move(changes.find(i => i > focus) ?? changes[0] ?? 0); } }, 'Next difference →');
  const rows = Array.from({ length: 5 }, () => el('button', { type: 'button', class: 'life-triplet' }));
  board.append(...rows);
  const side = (name: string, gene: Example): HTMLElement => el('div', {},
    el('strong', {}, name), el('span', {}, gene.name));
  function move(index: number, persist = true): void {
    const current = columns[index];
    if (!current) return;
    focus = index;
    ruler.value = String(index + 1);
    reading.textContent = 'Group ' + fmt(index + 1) + ' of ' + fmt(columns.length);
    ruler.setAttribute('aria-valuetext', reading.textContent);
    const first = Math.max(0, Math.min(index - 2, columns.length - rows.length));
    rows.forEach((row, i) => {
      const pos = first + i, c = columns[pos];
      if (!c) return;
      row.onclick = () => { move(pos); };
      row.setAttribute('aria-pressed', String(pos === index));
      row.setAttribute('aria-label', 'Group ' + fmt(pos + 1) + '. Human ' + c.left + ', ' + otherName + ' ' + c.right + '. ' + explain(c));
      put(row, el('small', {}, c.a === null ? '–' : fmt(c.a)), bases(c.left, c.right),
        el('b', {}, c.a === null || c.b === null ? '–' : c.mismatch > 0 ? '≠' : '='), bases(c.right, c.left), el('small', {}, c.b === null ? '–' : fmt(c.b)));
    });
    note.textContent = explain(current);
    if (persist) save(index);
  }
  ruler.oninput = () => { move(ruler.valueAsNumber - 1); };
  move(focus, false);
  const marks = svg('svg', { viewBox: '0 0 ' + String(columns.length) + ' 10', class: 'life-marks', preserveAspectRatio: 'none', 'aria-hidden': 'true' },
    ...changes.map(i => svg('rect', { x: i, y: 0, width: 1.5, height: 10, fill: '#ae5d04' })));
  return el('div', { class: 'life-reading' },
    el('div', { class: 'life-sample' },
      el('div', { class: 'life-names' }, side(human.common, a), side(other.common, b)),
      board, el('div', { class: 'life-track' }, marks, ruler),
      el('div', { class: 'life-nav' }, reading, jump)),
    el('div', { class: 'life-analysis' },
      el('b', { class: 'life-kicker' }, 'In this gene’s aligned DNA'),
      el('h3', { class: 'life-total' }, fmt(differences) + ' differences in ' + fmt(compared) + ' letters'),
      el('p', {}, 'Gold marks letters that differ. Tap any row to see what the two groups of three letters spell.'), note,
      el('p', { class: 'life-caution' }, 'Try another gene. The count can change even though the species share the same history.'),
      el('a', { href: '#/chromosomes?a=human&b=' + slug + '&gene=' + family }, 'Find this gene on both chromosomes →')),
    el('details', { class: 'life-records' }, el('summary', {}, 'Explore the genomes and check the evidence'),
      el('p', {}, 'We use one reference for each species. These counts cover the part of one gene we can line up. They are not a percentage of shared DNA across the whole genome.'),
      el('p', {}, 'We compare related genes, align their proteins and line up the three DNA letters behind each building block. The numbers beside the letters count from the start of each coding sequence. We skip gaps and the final stop signal.'),
      el('div', { class: 'life-sources' }, reference(human, a), reference(other, b))));
}

export function showLife(view: HTMLElement, q: URLSearchParams): () => void {
  let alive = true;
  const page = el('article', { class: 'life' });
  put(view, page);
  function start(library: Library): void {
    let slug: Relative = relatives.find(id => id === q.get('species')) ?? 'bonobo';
    let family: Family = families.find(key => key === q.get('gene')) ?? families[0];
    const diagram = el('div'), dna = el('div');
    const picker = el('div', { class: 'life-picker', role: 'group', 'aria-label': 'Compare human DNA with' });
    const tabs = el('div', { class: 'life-genes', role: 'group', 'aria-label': 'Choose a gene by its job' });
    const species = el('select', { 'aria-label': 'Compare human DNA with' });
    const nameOf = (id: Relative): string => library[id]?.common ?? id;
    function save(pos?: number): void {
      const params = new URLSearchParams({ species: slug, gene: family });
      if (pos !== undefined) params.set('group', String(pos + 1));
      history.replaceState(null, '', '#/life?' + params.toString());
    }
    function renderGene(pos = -1): void {
      Array.from(tabs.children).forEach((button, i) => { button.setAttribute('aria-pressed', String(families[i] === family)); });
      put(dna, reader(library, slug, family, pos, save));
    }
    function choose(id: Relative, first = false): void {
      slug = id;
      species.value = id;
      Array.from(picker.children).forEach((button, i) => { button.setAttribute('aria-pressed', String(relatives[i] === slug)); });
      put(diagram, fork(slug, nameOf(slug)));
      renderGene(first ? Number(q.get('group')) - 1 : -1);
      if (!first) save();
    }
    for (const id of relatives) {
      picker.append(el('button', { type: 'button', 'data-species': id, onclick: () => { choose(id); } }, portrait(id), nameOf(id)));
      species.append(el('option', { value: id }, nameOf(id)));
    }
    species.onchange = () => { choose(relatives.find(id => id === species.value) ?? slug); };
    for (const key of families) tabs.append(el('button', { type: 'button', 'data-family': key, onclick: () => {
      family = key; renderGene(); save();
    } }, jobs[key]));
    const skip = (delta: number): void => { choose(relatives[(relatives.indexOf(slug) + delta + relatives.length) % relatives.length] ?? slug); };
    const mobile = el('div', { class: 'life-mobile' },
      el('button', { type: 'button', 'aria-label': 'Previous species', onclick: () => { skip(-1); } }, '‹'),
      species, el('button', { type: 'button', 'aria-label': 'Next species', onclick: () => { skip(1); } }, '›'));
    put(page, el('div', { class: 'life-hero' },
      el('h1', {}, 'When did we share an ancestor?'), picker, mobile, diagram),
      el('div', { class: 'life-dna' }, el('h2', {}, 'Read the DNA side by side'),
        el('p', {}, 'Choose a job that both species do. Each gene gives the instructions for a protein that helps.'), tabs, dna));
    choose(slug, true);
  }
  put(page, el('p', { class: 'life-loading' }, 'Opening the DNA comparisons…'));
  void fetch(asset('life.json')).then(async response => {
    if (!response.ok) throw new Error('Missing library');
    const library = parse(lifeSchema, await response.json(), 'life.json');
    if (alive) start(library);
  }).catch(() => {
    if (alive) put(page, el('p', { class: 'life-loading' }, 'The comparison could not load. ',
      el('a', { href: '#/' }, 'Return to the molecular clock')));
  });
  return () => { alive = false; };
}
