// Routing, page chrome, and the two overview pages (organisms, one genome).
import * as data from './data.js';
import { showChromosome } from './track.js';
import { showGene } from './gene.js';
import { STARTERS } from './stories.js';
import { showJourney } from './journey.js';
import { showRelatives } from './relatives.js';

const view = document.getElementById('view');
const crumbs = document.getElementById('crumbs');
const source = document.getElementById('source');
const search = document.getElementById('search');

export const fmt = (n) => Math.round(n).toLocaleString('en-US');
export function bp(n) {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)} billion letters`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)} million letters`;
  if (n >= 1e4) return `${fmt(n / 1e3)} thousand letters`;
  return `${fmt(n)} letters`;
}
export function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k);
  return e;
}
/** Replace an element's children, skipping null/false entries. */
export const put = (node, ...kids) => node.replaceChildren(...kids.flat().filter((k) => k != null && k !== false));
export const link = (slug, chrom, gene) =>
  '#/' + [slug, chrom, gene && 'gene', gene].filter((x) => x != null && x !== false).map(encodeURIComponent).join('/');
export const chromLabel = (c) =>
  c.type === 'Mitochondrion' ? 'Mitochondrion' : c.type === 'Chloroplast' ? 'Chloroplast' : `Chromosome ${c.name}`;

// Where each chapter was left, so the home page can offer to carry on. Per browser only; nothing is sent anywhere.
export function remember(chapter, i, n, name) {
  try { localStorage.setItem(`evogenome.${chapter}`, JSON.stringify({ step: i + 1, of: n, name })); } catch { /* storage may be blocked */ }
}
function recall(chapter) {
  try { return JSON.parse(localStorage.getItem(`evogenome.${chapter}`)); } catch { return null; }
}

function setCrumbs(parts, home = true) {
  if (home) parts = [['Genomes', parts.length ? '#/genomes' : null], ...parts];
  put(crumbs, ...parts.flatMap(([text, href]) => [
    el('span', { class: 'sep', 'aria-hidden': 'true' }, '/'),
    href ? el('a', { href }, text) : el('span', { 'aria-current': 'page' }, text),
  ]));
}
function setSource(m) {
  put(source, m
    === 'relatives' ? 'Archaic genomes: MPI-EVA (Prüfer et al. 2014, 2017; Meyer et al. 2012), compared with the human reference GRCh37. Dates and events in the family are published estimates (Prüfer et al. 2014; Meyer et al. 2016; Slon et al. 2018; Sümer et al. 2024), labelled as such, with wide margins. Chimpanzee chromosomes: UCSC alignment of panTro6 to hg19; the chromosome 2 join: GRCh38 (IJdo et al. 1991; Avarello et al. 1992). Prototype: text has not been reviewed by experts.'
    : m === 'journey' ? 'The letters at the last step are the start of the human HBB gene (NCBI RefSeq, assembly GRCh38, chromosome 11). Shapes are simplified models and sizes are typical textbook values. Prototype: text and models have not been reviewed by experts.'
    : m === 'home' ? 'Data: NCBI RefSeq reference genomes, Protein Data Bank structures 2HHB and 2HBS, and MPI-EVA archaic genomes. Prototype: text and examples have not been reviewed by experts.'
    : m ? `Data: ${m.source}, ${m.scientific}, assembly ${m.assembly} (${m.accession}). Prototype: text and examples have not been reviewed by experts.`
    : 'Data: NCBI RefSeq reference genomes. Prototype: text and examples have not been reviewed by experts.');
}

// ---------- home: the three ways in ----------
const CHAPTERS = [
  { route: 'cell', title: 'Inside a cell', steps: 11,
    text: 'Zoom from one cheek cell down to the letters of your DNA. Then watch those letters build a protein, and see how changing one letter causes sickle-cell disease.',
    note: 'Start here if biology is new to you.' },
  { route: 'relatives', title: 'Meet the relatives', steps: 14,
    text: 'Neandertals and Denisovans: how we know they were human, how close their DNA is to yours, and which genes were different.',
    note: 'Uses the words from the first chapter.' },
  { route: 'genomes', title: 'Real genomes', steps: null,
    text: null,
    note: 'Explore freely: zoom along any chromosome and read any gene.' },
];
async function showHome() {
  setCrumbs([], false); setSource('home'); search.hidden = true;
  const list = await data.catalog().catch(() => []);
  const names = list.map((o) => o.common.toLowerCase().replace(/^e\. coli$/, 'E. coli'));
  const genomes = names.length ? `Complete genomes of ${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}, as published by scientists.` : 'Complete genomes, as published by scientists.';
  put(view,
    el('section', { class: 'intro home' },
      el('h1', {}, 'The DNA that makes you, and where it came from'),
      el('p', {}, 'Three ways in. Each chapter uses what the one before it taught, so if this is new to you, go in order.')),
    el('ol', { class: 'chapterlist' }, CHAPTERS.map((c, i) => {
      const was = recall(c.route);
      const resume = was && was.step > 1 && was.step <= was.of;
      return el('li', { class: 'chaptercard' },
        el('span', { class: 'num', 'aria-hidden': 'true' }, String(i + 1)),
        el('div', {},
          el('h2', {}, el('a', { href: `#/${c.route}` }, c.title)),
          el('p', {}, c.text || genomes),
          el('p', { class: 'fine' }, c.steps ? `${c.steps} steps. ${c.note}` : c.note),
          el('p', { class: 'chapteractions' },
            el('a', { class: 'go', href: `#/${c.route}` }, c.steps ? (resume ? 'Start again' : 'Start') : 'Explore'),
            resume ? el('a', { href: `#/${c.route}?${c.route === 'cell' ? 'stop' : 'step'}=${was.step}` }, `Carry on at step ${was.step}: ${was.name}`) : null)));
    })),
    el('section', { class: 'jump' },
      el('h2', {}, 'Or jump straight to a gene'),
      el('p', { class: 'starters' }, [['HBB', '11', 'blood, sickle cell'], ['FOXP2', '7', 'speech'], ['APOE', '19', 'Alzheimer\'s risk'], ['MC1R', '16', 'red hair'], ['INS', '11', 'insulin']]
        .map(([g, c, what]) => el('a', { class: 'chip', href: link('human', c, g), title: what }, g)))));
}

// ---------- organisms ----------
async function showOrganisms() {
  setCrumbs([]); setSource(null); search.hidden = true;
  const list = await data.catalog();
  const maxLen = Math.max(...list.map((o) => o.length));
  const maxGenes = Math.max(...list.map((o) => o.genes.protein_coding || 0));
  const rows = [...list].sort((a, b) => a.length - b.length).map((o) => {
    const coding = o.genes.protein_coding || 0;
    return el('a', { class: 'organism', href: link(o.slug) },
      el('span', { class: 'who' },
        el('strong', {}, o.common), el('em', {}, o.scientific.split(' ').slice(0, 2).join(' ')),
        el('span', { class: 'blurb' }, o.blurb)),
      el('span', { class: 'bars' },
        el('span', { class: 'bar dna', style: `--w:${(o.length / maxLen) * 100}%` }),
        el('span', { class: 'num' }, `${bp(o.length)} of DNA`),
        el('span', { class: 'bar genes', style: `--w:${(coding / maxGenes) * 100}%` }),
        el('span', { class: 'num' }, `${fmt(coding)} protein-coding genes`)));
  });
  put(view, 
    el('section', { class: 'intro' },
      el('h1', {}, 'Choose a living thing, then zoom in until you can read its DNA.'),
      el('p', {}, 'These are complete, real genomes. If the words are new to you, ', el('a', { href: '#/cell' }, 'start inside one cell'), ' first.'),
      el('p', {}, 'Every bar below is drawn to the same scale. Longer DNA does not always mean more genes: compare the plant with yourself.')),
    el('div', { class: 'organisms' }, rows));
}

// ---------- one genome ----------
function densityCanvas(c, peak) {
  const cv = el('canvas', { width: c.density.length, height: 1, 'aria-hidden': 'true' });
  const g = cv.getContext('2d');
  c.density.forEach((n, i) => {
    g.fillStyle = `rgba(20, 38, 31, ${Math.min(1, 0.06 + 0.94 * Math.sqrt(n / peak))})`;
    g.fillRect(i, 0, 1, 1);
  });
  return cv;
}
async function showGenome(slug) {
  const m = await data.meta(slug);
  setCrumbs([[m.common]]); setSource(m); enableSearch(slug);
  const longest = Math.max(...m.chromosomes.map((c) => c.length));
  // genes per letter in the most crowded stretch of any nuclear chromosome (organelles are far denser)
  const nuclear = m.chromosomes.filter((c) => c.type === 'Chromosome');
  const peak = Math.max(1e-9, ...(nuclear.length ? nuclear : m.chromosomes).flatMap((c) => c.density.map((n) => n / (c.length / c.density.length))));
  const rows = m.chromosomes.map((c) => el('a', { class: 'chrom', href: link(slug, c.name) },
    el('span', { class: 'cname' }, c.type === 'Chromosome' ? c.name : chromLabel(c)),
    el('span', { class: 'cbar', style: `--w:${Math.max(0.4, (c.length / longest) * 100)}%` },
      densityCanvas(c, peak * (c.length / c.density.length))),
    el('span', { class: 'num' }, `${bp(c.length)}, ${fmt(c.coding)} genes`)));
  const coding = m.genes.protein_coding || 0;
  const idx = await data.searchIndex(slug);
  const starters = (STARTERS[slug] || []).map((n) => idx.find((r) => r[0] === n)).filter(Boolean)
    .map((r) => el('a', { class: 'chip', href: link(slug, r[1], r[0]), title: r[4] }, r[0]));
  const chk = m.translation_check;
  put(view, 
    el('section', { class: 'intro' },
      el('h1', {}, `${m.common}: ${bp(m.length)} in ${m.chromosomes.length} ${m.chromosomes.length === 1 ? 'piece' : 'pieces'}`),
      el('p', {}, `${m.blurb} Darker stretches hold more genes. Choose a piece to zoom in.`)),
    starters.length ? el('p', { class: 'starters' }, 'Good places to start: ', starters) : null,
    el('div', { class: 'chroms' }, rows),
    el('p', { class: 'fine' },
      `${fmt(coding)} protein-coding genes in this annotation. Self-check: reading the DNA with this site's own code reproduced `
      + `${fmt(chk.matched)} of ${fmt(chk.checked)} proteins exactly as NCBI lists them.`));
}

// ---------- gene search ----------
let searchSlug = null;
function enableSearch(slug) {
  search.hidden = false;
  if (searchSlug === slug) return;
  searchSlug = slug;
  const q = document.getElementById('q'), hits = document.getElementById('hits');
  q.value = ''; hits.hidden = true;
  q.oninput = async () => {
    const term = q.value.trim().toLowerCase();
    if (term.length < 2) { hits.hidden = true; return; }
    const idx = await data.searchIndex(slug);
    if (q.value.trim().toLowerCase() !== term) return;
    const starts = [], contains = [];
    for (const r of idx) {
      const n = r[0].toLowerCase();
      if (n === term) starts.unshift(r);
      else if (n.startsWith(term)) starts.push(r);
      else if (contains.length < 8 && r[4].toLowerCase().includes(term)) contains.push(r);
      if (starts.length >= 40) break;
    }
    const top = [...starts, ...contains].slice(0, 8);
    put(hits, ...(top.length ? top.map((r) => el('li', {},
      el('a', { href: link(slug, r[1], r[0]) }, el('strong', {}, r[0]), ' ', r[4] || r[5])))
      : [el('li', { class: 'none' }, 'No gene with that name. Try another spelling, or a word from its description.')]));
    hits.hidden = false;
  };
  q.onkeydown = (e) => {
    if (e.key === 'Enter') hits.querySelector('a')?.click();
    if (e.key === 'Escape') hits.hidden = true;
  };
  hits.onclick = () => { hits.hidden = true; q.value = ''; };
  document.addEventListener('click', (e) => { if (!search.contains(e.target)) hits.hidden = true; });
}

// ---------- router ----------
let leave = null;
async function route() {
  const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  leave?.(); leave = null;
  for (const a of document.querySelectorAll('#chapters a')) {
    const on = a.dataset.route === (parts[0] === 'genomes' || (parts[0] && !['cell', 'relatives'].includes(parts[0])) ? 'genomes' : parts[0]);
    a.toggleAttribute('aria-current', on); if (on) a.setAttribute('aria-current', 'page');
  }
  view.classList.add('loading');
  try {
    const q = new URLSearchParams(query);
    if (!parts.length && q.has('stop')) { location.replace(`#/cell?${query}`); return; }   // old links to the journey
    if (!parts.length) await showHome();
    else if (parts[0] === 'cell') { setCrumbs([], false); setSource('journey'); search.hidden = true; leave = showJourney(view, q); }
    else if (parts[0] === 'genomes') await showOrganisms();
    else if (parts[0] === 'relatives') { setCrumbs([], false); setSource('relatives'); search.hidden = true; leave = showRelatives(view, new URLSearchParams(query)); }
    else if (parts.length === 1) await showGenome(parts[0]);
    else {
      const m = await data.meta(parts[0]);
      const c = m.chromosomes.find((x) => x.name === parts[1]);
      if (!c) throw new Error(`${m.common} has no piece called "${parts[1]}".`);
      setSource(m); enableSearch(m.slug);
      if (parts[2] === 'gene' && parts[3]) {
        setCrumbs([[m.common, link(m.slug)], [chromLabel(c), link(m.slug, c.name)], [parts[3]]]);
        leave = await showGene(view, m, c, parts[3]);
      } else {
        setCrumbs([[m.common, link(m.slug)], [chromLabel(c)]]);
        leave = await showChromosome(view, m, c, new URLSearchParams(query));
      }
    }
  } catch (e) {
    console.error(e);
    put(view, el('section', { class: 'intro' },
      el('h1', {}, 'That page could not be loaded'),
      el('p', {}, `${e.message} Check that the data folder is available, then `, el('a', { href: '#/' }, 'start again'), '.')));
  }
  view.classList.remove('loading');
  if (!location.hash.includes('?')) window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
route();
