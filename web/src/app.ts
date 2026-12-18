import { showHumans } from './humans.ts';
// Routing, page chrome, and the two overview pages (organisms, one genome).
import * as data from './data.ts';
import type { Chromosome, Meta } from './data.ts';
import type { Row } from './search.ts';
import { el, put, fmt, bp, link, chromLabel, recall, byId } from './ui.ts';
import { showChromosome } from './track.ts';
import { showGene } from './gene.ts';
import { STARTERS } from './stories.ts';
import { showJourney } from './journey.ts';
import { showMito } from './mito.ts';
import { showExplore } from './explore.ts';
import { showRelatives } from './relatives.ts';
import { showCompare } from './compare.ts';
import { showKin } from './kin.ts';
import { showRead } from './read.ts';
import { showRun } from './run.ts';
import { showChange } from './change.ts';
import { mountKaryotype } from './karyotype.ts';

const view = byId('view'), crumbs = byId('crumbs'), source = byId('source'), search = byId('search');

function setCrumbs(parts: [string, string | null][], home = true): void {
  if (home) parts = [['Genomes', parts.length > 0 ? '#/genomes' : null], ...parts];
  put(crumbs, ...parts.flatMap(([text, href]) => [
    el('span', { class: 'sep', 'aria-hidden': 'true' }, '/'),
    href ? el('a', { href }, text) : el('span', { 'aria-current': 'page' }, text),
  ]));
}
function setSource(m: Meta | 'relatives' | 'journey' | 'compare' | 'kin' | 'read' | 'run' | 'change' | 'home' | null): void {
  put(source, m
    === 'relatives' ? 'Archaic genomes: MPI-EVA (Prüfer et al. 2014, 2017; Meyer et al. 2012), compared with the human reference GRCh37. Dates and events in the family are published estimates (Prüfer et al. 2014; Meyer et al. 2016; Slon et al. 2018; Sümer et al. 2024), labelled as such, with wide margins. Chimpanzee chromosomes: UCSC alignment of panTro6 to hg19; the chromosome 2 join: GRCh38 (IJdo et al. 1991; Avarello et al. 1992). Prototype: text has not been reviewed by experts.'
    : m === 'journey' ? 'The letters at the last step are the start of the human HBB gene (NCBI RefSeq, assembly GRCh38, chromosome 11). Shapes are simplified models and sizes are typical textbook values. Prototype: text and models have not been reviewed by experts.'
    : m === 'kin' ? 'Archaic genomes: MPI-EVA (Prüfer et al. 2014, 2017; Meyer et al. 2012). Living people: 1000 Genomes Project phase 3 (2,504 people) and its strict accessibility mask. Chimpanzee: UCSC alignment of panTro6 to hg19. All compared on GRCh37 by this project; gene positions moved to GRCh38. What each looks-linked letter does: the studies named under it. Split dates are published estimates with wide margins. Prototype: text has not been reviewed by experts.'
    : m === 'read' ? 'Genomes, gene lists and proteins: NCBI RefSeq. The genes were found and published by NCBI; this site reads their letters and checks the proteins. Matched genes: reciprocal best hits between the proteins of two genomes, computed by this project (Smith-Waterman alignment, BLOSUM62). Prototype: text has not been reviewed by experts.'
    : m === 'run' ? 'The letters read here: the human reference genome (NCBI RefSeq, GRCh38) and the Altai Neandertal and Denisovan genomes (MPI-EVA; Pr\u00fcfer et al. 2014, 2017; Meyer et al. 2012), their letters moved onto GRCh38 by this project. Gene positions and pieces: NCBI RefSeq. The genetic code: NCBI translation tables. The protein is worked out in the browser, not stored. Prototype: text has not been reviewed by experts.'
    : m === 'change' ? 'The letters at the first step: the human HBB gene (NCBI RefSeq, GRCh38); the changed letter is made up. Families and pieces are sketches and a simulation, labelled as such. Differences between genomes: measured by this project from MPI-EVA archaic genomes, 1000 Genomes phase 3 and the UCSC chimpanzee alignment. New letters per child: published family studies. Split dates: published estimates. Prototype: text has not been reviewed by experts.'
    : m === 'compare' ? 'Genomes and gene annotations: NCBI RefSeq. Matched genes: reciprocal best hits between the proteins of the two genomes, computed by this project (Smith-Waterman alignment, BLOSUM62). Cells are simplified models; sizes are typical textbook values. Prototype: text and models have not been reviewed by experts.'
    : m === 'home' ? 'Data: NCBI RefSeq reference genomes, Protein Data Bank structures 2HHB and 2HBS, and MPI-EVA archaic genomes. Prototype: text and examples have not been reviewed by experts.'
    : m ? `Data: ${m.source}, ${m.scientific}, assembly ${m.assembly} (${m.accession}). Prototype: text and examples have not been reviewed by experts.`
    : 'Data: NCBI RefSeq reference genomes. Prototype: text and examples have not been reviewed by experts.');
}

// ---------- home: the three ways in ----------
interface Chapter { route: string; title: string; steps: number | null; text: string | null; note: string }
const CHAPTERS: Chapter[] = [
  { route: 'cell', title: 'Inside a cell', steps: 11,
    text: 'Zoom from one cheek cell down to the letters of your DNA. Then watch those letters build a protein, and see how changing one letter causes sickle-cell disease.',
    note: 'Start here if biology is new to you.' },
  { route: 'read', title: 'How a genome is read', steps: 8,
    text: 'How the letters are read from a cheek swab, and pieced back together. What a chromosome is, and its shape in a bacterium, a plant, an insect and you. How scientists find the genes, why many come in pieces, and how the same gene is recognised in two species.',
    note: 'Uses the words from the first chapter.' },
  { route: 'change', title: 'How DNA changes', steps: 5,
    text: 'Why no two people have the same DNA: the new letters every child carries, one copy from each parent, shuffled every generation. And why counting differences tells how long ago two groups parted.',
    note: 'The ideas behind every comparison that follows.' },
  { route: 'run', title: 'Run it yourself', steps: 1,
    text: 'Not a picture of what a cell does, but the thing itself, run here on the page. A real gene is read three letters at a time into the protein it spells, in you and in two ancient genomes, and where an ancient genome was never read you get a gap rather than a guess.',
    note: 'Everything here is worked out as you watch, not looked up.' },
  { route: 'compare', title: 'Compare two', steps: 4,
    text: 'Any two living things side by side: a bacterium, yeast, a plant, four insects, a spider, a bonobo and you. Compare their cells, their chromosomes, the genes they share, and one protein building block by building block.',
    note: 'Best after "How DNA changes".' },
  { route: 'relatives', title: 'Meet the relatives', steps: 16,
    text: 'Neandertals and Denisovans: how DNA is read from their bones, how we know they were human, why they may have vanished, how close their DNA is to yours, and which genes were different.',
    note: 'Best after "How DNA changes".' },
  { route: 'kin', title: 'Three kinds of human', steps: 6,
    text: 'You, a Neandertal and a Denisovan, letter by letter. Which changes all three share, which only one of them has, how alike they are, where the Neandertal DNA in living people sits, and what her DNA says about how she looked.',
    note: 'Best after "Meet the relatives".' },
  { route: 'genomes', title: 'Real genomes', steps: null,
    text: null,
    note: 'Explore freely: zoom along any chromosome and read any gene.' },
];
async function showHome(): Promise<void> {
  setCrumbs([], false); setSource('home'); search.hidden = true;
  const list = await data.catalog().catch((): data.Organism[] => []);
  const names = list.map((o) => o.common.toLowerCase().replace(/^e\. coli$/, 'E. coli'));
  const genomes = names.length > 0 ? `Complete genomes of ${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}, as published by scientists.` : 'Complete genomes, as published by scientists.';
  put(view,
    el('section', { class: 'intro home' },
      el('h1', {}, 'The DNA that makes you, and where it came from'),
      el('p', {}, 'New to biology? Start with the cell, or ', el('a', { href: '#/humans' }, 'compare members of the human family'), '.')),
    el('ol', { class: 'chapterlist' }, CHAPTERS.map((c, i) => {
      const was = recall(c.route);
      const resume = was !== null && was.step > 1 && was.step <= was.of;
      return el('li', { class: 'chaptercard' },
        el('span', { class: 'num', 'aria-hidden': 'true' }, String(i + 1)),
        el('div', {},
          el('h2', {}, el('a', { href: `#/${c.route}` }, c.title)),
          el('p', {}, c.text ?? genomes),
          el('p', { class: 'fine' }, c.steps !== null ? `${c.steps} steps. ${c.note}` : c.note),
          el('p', { class: 'chapteractions' },
            el('a', { class: 'go', href: `#/${c.route}` }, c.steps !== null ? (resume ? 'Start again' : 'Start') : 'Explore'),
            resume ? el('a', { href: `#/${c.route}?${c.route === 'cell' ? 'stop' : 'step'}=${was.step}` }, `Carry on at step ${was.step}: ${was.name}`) : null,
            c.route === 'cell' ? el('a', { href: '#/cell?path=explore' }, 'Or explore a cell freely') : null)));
    })),
    el('section', { class: 'jump' },
      el('h2', {}, 'Or jump straight to a gene'),
      el('p', { class: 'starters' }, [['HBB', '11', 'blood, sickle cell'], ['FOXP2', '7', 'speech'], ['APOE', '19', 'Alzheimer\'s risk'], ['MC1R', '16', 'red hair'], ['INS', '11', 'insulin']]
        .map(([g, c, what]) => el('a', { class: 'chip', href: link('human', c, g), title: what }, g)))));
}

// ---------- organisms ----------
async function showOrganisms(): Promise<void> {
  setCrumbs([]); setSource(null); search.hidden = true;
  const list = await data.catalog();
  const maxLen = Math.max(...list.map((o) => o.length));
  const maxGenes = Math.max(...list.map((o) => o.genes['protein_coding'] ?? 0));
  const rows = [...list].sort((a, b) => a.length - b.length).map((o) => {
    const coding = o.genes['protein_coding'] ?? 0;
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
/** 'a', 'a and b', 'a, b and c' */
function listed(xs: string[]): string {
  return xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1] ?? ''}`;
}
function densityCanvas(c: Chromosome, peak: number): HTMLCanvasElement {
  const cv = el('canvas', { width: c.density.length, height: 1, 'aria-hidden': 'true' });
  const g = cv.getContext('2d');
  if (!g) return cv;
  c.density.forEach((n, i) => {
    g.fillStyle = `rgba(20, 38, 31, ${String(Math.min(1, 0.06 + 0.94 * Math.sqrt(n / peak)))})`;
    g.fillRect(i, 0, 1, 1);
  });
  return cv;
}
async function showGenome(slug: string): Promise<() => void> {
  const m = await data.meta(slug);
  setCrumbs([[m.common, null]]); setSource(m); enableSearch(slug);
  const longest = Math.max(...m.chromosomes.map((c) => c.length));
  // genes per letter in the most crowded stretch of any nuclear chromosome (organelles are far denser)
  const nuclear = m.chromosomes.filter((c) => c.type === 'Chromosome');
  const peak = Math.max(1e-9, ...(nuclear.length > 0 ? nuclear : m.chromosomes).flatMap((c) => c.density.map((n) => n / (c.length / c.density.length))));
  const rows = m.chromosomes.map((c) => el('a', { class: 'chrom', href: link(slug, c.name) },
    el('span', { class: 'cname' }, c.type === 'Chromosome' ? c.name : chromLabel(c)),
    el('span', { class: 'cbar', style: `--w:${Math.max(0.4, (c.length / longest) * 100)}%` },
      densityCanvas(c, peak * (c.length / c.density.length))),
    el('span', { class: 'num' }, `${bp(c.length)}, ${fmt(c.coding)} genes`)));
  const pieced = m.chromosomes.filter((c) => (c.pieces ?? 0) > 1).map((c) => c.name);
  const coding = m.genes['protein_coding'] ?? 0;
  const starters = (await Promise.all((STARTERS[slug] ?? []).map((n) => data.search(slug).exact(n).catch((): Row[] => []))))
    .flatMap((found) => found.slice(0, 1))
    .map((r) => el('a', { class: 'chip', href: link(slug, r[1], r[0]), title: r[4] }, r[0]));
  const chk = m.translation_check;
  const shape = el('div', { class: 'karyotype' });
  const karyo = mountKaryotype(shape, m.chromosomes, (name) => { location.hash = link(slug, name); });
  put(view, 
    el('section', { class: 'intro' },
      el('h1', {}, `${m.common}: ${bp(m.length)} in ${m.chromosomes.length} ${m.chromosomes.length === 1 ? 'piece' : 'pieces'}`),
      el('p', {}, `${m.blurb} Darker stretches hold more genes. Choose a piece to zoom in.`)),
    starters.length > 0 ? el('p', { class: 'starters' }, 'Good places to start: ', starters) : null,
    shape,
    el('h2', { class: 'listhead' }, 'The same pieces, as a list'),
    el('div', { class: 'chroms' }, rows),
    pieced.length > 0 ? el('p', { class: 'fine' },
      `${pieced.length === 1 ? 'Chromosome' : 'Chromosomes'} ${listed(pieced)} ${pieced.length === 1 ? 'is' : 'are'} known only as `
      + 'separate pieces, in an order not yet worked out. Each is shown as its pieces end to end, with a short gap of unknown letters between them.') : null,
    el('p', { class: 'fine' },
      `${fmt(coding)} protein-coding genes in this annotation. Self-check: reading the DNA with this site's own code reproduced `
      + `${fmt(chk.matched)} of ${fmt(chk.checked)} proteins exactly as NCBI lists them.`));
  return () => { karyo?.destroy(); };
}

// ---------- gene search ----------
let searchSlug: string | null = null;
function enableSearch(slug: string): void {
  search.hidden = false;
  if (searchSlug === slug) return;
  searchSlug = slug;
  const q = byId('q', HTMLInputElement), hits = byId('hits');
  q.value = ''; hits.hidden = true;
  q.oninput = async () => {
    const term = q.value.trim().toLowerCase();
    if (term.length < 2) { hits.hidden = true; return; }
    const top = await data.search(slug).query(term);
    if (q.value.trim().toLowerCase() !== term) return;
    put(hits, ...(top.length > 0 ? top.map((r) => el('li', {},
      el('a', { href: link(slug, r[1], r[0]) }, el('strong', {}, r[0]), ' ', r[4] || r[5])))
      : [el('li', { class: 'none' }, 'No gene with that name. Try another spelling, or a word from its description.')]));
    hits.hidden = false;
  };
  q.onkeydown = (e) => {
    if (e.key === 'Enter') hits.querySelector('a')?.click();
    if (e.key === 'Escape') hits.hidden = true;
  };
  hits.onclick = () => { hits.hidden = true; q.value = ''; };
  document.addEventListener('click', (e) => { if (!(e.target instanceof Node) || !search.contains(e.target)) hits.hidden = true; });
}

// ---------- router ----------
const menu = byId("atlas-menu");
menu.onclick = () => { menu.setAttribute("aria-expanded", String(menu.getAttribute("aria-expanded") !== "true")); };
let leave: (() => void) | null = null;
async function route(): Promise<void> {
  menu.setAttribute("aria-expanded", "false");
  const [path = '', query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  leave?.(); leave = null;
  for (const a of document.querySelectorAll<HTMLAnchorElement>('#chapters a')) {
    const first = parts[0];
    const on = a.dataset['route'] === (first === 'genomes' || (first && !['cell', 'read', 'run', 'change', 'relatives', 'kin', 'humans', 'compare'].includes(first)) ? 'genomes' : first);
    a.toggleAttribute('aria-current', on); if (on) a.setAttribute('aria-current', 'page');
  }
  view.classList.add('loading');
  try {
    const q = new URLSearchParams(query);
    if (parts.length === 0 && q.has('stop')) { location.replace(`#/cell?${query}`); return; }   // old links to the journey
    const [first, second, third, fourth] = parts;
    if (first === undefined) await showHome();
    else if (first === 'cell') { setCrumbs([], false); setSource('journey'); search.hidden = true; const side = q.get('path'); leave = side === 'mito' ? showMito(view, q) : side === 'explore' ? showExplore(view, q) : showJourney(view, q); }
    else if (first === 'genomes') await showOrganisms();
    else if (first === 'read') { setCrumbs([], false); setSource('read'); search.hidden = true; leave = showRead(view, q); }
    else if (first === 'change') { setCrumbs([], false); setSource('change'); search.hidden = true; leave = showChange(view, q); }
    else if (first === 'run') { setCrumbs([], false); setSource('run'); search.hidden = true; leave = showRun(view, q); }
    else if (first === 'humans') { setCrumbs([], false); setSource('kin'); search.hidden = true; showHumans(view, q); }
    else if (first === 'kin') { setCrumbs([], false); setSource('kin'); search.hidden = true; leave = showKin(view, q); }
    else if (first === 'compare') { setCrumbs([], false); setSource('compare'); search.hidden = true; leave = showCompare(view, q); }
    else if (first === 'relatives') { setCrumbs([], false); setSource('relatives'); search.hidden = true; leave = showRelatives(view, new URLSearchParams(query)); }
    else if (second === undefined) leave = await showGenome(first);
    else {
      const m = await data.meta(first);
      const c = m.chromosomes.find((x) => x.name === second);
      if (!c) throw new Error(`${m.common} has no piece called "${second}".`);
      setSource(m); enableSearch(m.slug);
      if (third === 'gene' && fourth) {
        setCrumbs([[m.common, link(m.slug)], [chromLabel(c), link(m.slug, c.name)], [fourth, null]]);
        leave = await showGene(view, m, c, fourth);
      } else {
        setCrumbs([[m.common, link(m.slug)], [chromLabel(c), null]]);
        leave = await showChromosome(view, m, c, new URLSearchParams(query));
      }
    }
  } catch (e: unknown) {
    console.error(e);
    const message = e instanceof Error ? e.message : String(e);
    put(view, el('section', { class: 'intro' },
      el('h1', {}, 'That page could not be loaded'),
      el('p', {}, `${message} Check that the data folder is available, then `, el('a', { href: '#/' }, 'start again'), '.')));
  }
  view.classList.remove('loading');
  if (!location.hash.includes('?')) window.scrollTo(0, 0);
}
window.addEventListener('hashchange', () => { void route(); });
void route();
