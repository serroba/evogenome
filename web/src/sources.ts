// Where every letter, shape, date and number on this site comes from, on one page.
//
// The chapters link the studies behind their own claims. This page is the other half:
// the datasets and materials themselves, what we take from each, and the terms they
// carry. The dated forks are read from the tree's own data, so the two cannot drift.
//
// Every entry must name something this site actually reads. Hand-written teaching
// text: NOT yet reviewed by a biologist.
import { asset, el, put } from './ui.ts';
import { forks } from './tree-model.ts';
import { cellSources } from './cell-model.ts';
import { lifeSchema } from './life-model.ts';
import { extraSchema } from './shared-protein.ts';
import { parse } from './check.ts';

export interface Source {
  /** What the source is called, as its publisher calls it. */
  name: string;
  /** One line on what it is. Left out in a compact group, where the heading says it. */
  what?: string;
  /** What this site takes from it, and what it does to it. */
  use?: string;
  url: string;
  /** Licence or terms, where the material carries them. */
  terms?: string;
  termsUrl?: string;
}
export interface Group {
  id: string; title: string; blurb: string; items: readonly Source[];
  /** Render as a plain list of links: for sources that all serve the same purpose. */
  compact?: boolean;
  /** Our own note on how the data was processed, served beside the site. */
  methods?: { label: string; href: string };
}

const CC_BY = 'CC BY 4.0', CC_BY_URL = 'https://creativecommons.org/licenses/by/4.0/';

export const GROUPS: readonly Group[] = [
  {
    id: 'genomes', title: 'Reference genomes',
    blurb: 'Every letter of DNA on this site is read from a published reference assembly. None of it is generated, and none of it belongs to a named living person.',
    items: [
      {
        name: 'NCBI RefSeq', url: 'https://www.ncbi.nlm.nih.gov/refseq/',
        what: 'Curated reference genomes, gene annotation and protein sequences.',
        use: 'The DNA letters, gene positions, transcripts and proteins for all fourteen species. NCBI found and published the genes; this site reads them and reports how many proteins come out exactly as listed.',
      },
      {
        name: 'NCBI genetic codes', url: 'https://www.ncbi.nlm.nih.gov/Taxonomy/Utils/wprintgc.cgi',
        what: 'The translation tables that turn three DNA letters into one amino acid.',
        use: 'Table 1 for nuclear genes, table 11 for the pine chloroplast and the vent archaeon. Proteins are worked out in your browser, not stored.',
      },
    ],
  },
  {
    id: 'ancient', title: 'Ancient genomes and living variation',
    blurb: 'Eight archaic people, one early modern man and 2,504 living people. Everything compared here was compared by this project, from the published letters.',
    items: [
      {
        name: 'MPI-EVA archaic genomes', url: 'https://cdna.eva.mpg.de/neandertal/',
        what: 'The Altai and Vindija Neandertal and the Denisovan genomes, from the Max Planck Institute for Evolutionary Anthropology (Prüfer et al. 2014, 2017; Meyer et al. 2012).',
        use: 'The Neandertal and Denisovan letters in Meet the relatives, Three kinds of human and Run it yourself, and the X chromosomes in Human family. Compared on GRCh37, with gene positions moved to GRCh38 by this project. Each is one individual, not a population.',
      },
      {
        name: 'Archaic Y chromosomes', url: 'https://doi.org/10.1126/science.abb6460',
        what: 'The Y chromosomes of three Neandertal and two Denisovan men, read at 6.9 million chosen letters, with Ust’-Ishim and present-day men beside them (Petr et al. 2020).',
        use: 'The Y in Human family, X and Y. Living men appear only as an average.',
      },
      {
        name: 'Ust’-Ishim genome', url: 'https://doi.org/10.1038/nature13810',
        what: 'The genome of a man who lived in western Siberia about 45,000 years ago (Fu et al. 2014).',
        use: 'The early modern man in Human family, X and Y.',
      },
      {
        name: '1000 Genomes Project phase 3', url: 'https://www.internationalgenome.org/',
        what: 'Genomes of 2,504 people from 26 populations, with a strict accessibility mask.',
        use: 'The 5,008 inferred chromosome copies behind the letter patterns in Human family, and the 2,504 people one genome is compared against in Three kinds of human. The copies are statistically phased, so which letters sat together on one chromosome is inferred, not observed.',
      },
      {
        name: 'UCSC chimpanzee alignment', url: 'https://genome.ucsc.edu/',
        what: 'The chimpanzee assembly panTro6 aligned to the human reference hg19.',
        use: 'The chimpanzee row in the comparisons, and the join that makes human chromosome 2 (IJdo et al. 1991; Avarello et al. 1992).',
      },
      {
        name: 'UCSC hg19 to hg38 chain', url: 'https://hgdownload.soe.ucsc.edu/goldenPath/hg19/liftOver/hg19ToHg38.over.chain.gz',
        what: 'The map between the two versions of the human reference.',
        use: 'Moves the 56 kb PGR interval onto GRCh38 for display. It maps as one aligned block on the forward strand: add 129,269 to each position.',
      },
    ],
    methods: { label: 'How the ten PGR letters were chosen', href: 'introgression-sources.md' },
  },
  {
    id: 'proteins', title: 'Protein shapes',
    blurb: 'Folded shapes are measured structures wherever we can get one. Where we cannot, the page says so on the spot.',
    items: [
      {
        name: 'Protein Data Bank', url: 'https://www.rcsb.org/',
        what: 'Experimentally determined 3D structures, deposited by the laboratories that measured them.',
        use: 'uS3 inside eight reference ribosomes (6QZP, 9KDW, 7OYA, 6XU6, 4V88, 9H3G, 7K00, 5X8P), the archaeal ribosome drawn around it for context (4V4N), haemoglobin with and without the sickle change (2HHB, 2HBS), and two human membrane proteins (6J8J, 7F4D). The uS3 traces are rigidly fitted to the human one. Nothing is energy-minimised, and no ancient fold is predicted.',
        terms: 'CC0', termsUrl: 'https://www.rcsb.org/pages/policies',
      },
      {
        name: 'AlphaFold Protein Structure Database', url: 'https://alphafold.ebi.ac.uk/entry/P54034',
        what: 'Structures predicted by Google DeepMind and EMBL-EBI, not measured.',
        use: 'The vent archaeon’s uS3 (AF-P54034-F1 v6), with the low-confidence tail left off. It is the one shape on the site that nobody has measured, and the chapter labels it a prediction.',
        terms: CC_BY, termsUrl: CC_BY_URL,
      },
      {
        name: 'UniProtKB', url: 'https://www.uniprot.org/',
        what: 'Curated protein sequences and their versions.',
        use: 'The reference sequences the ribbon views are matched against, and the fourteen hormone receptors compared in Which hormone came first, cut to their working part.',
        terms: CC_BY, termsUrl: CC_BY_URL,
      },
    ],
    methods: { label: 'Chains, spans and how the structures were fitted', href: 'proteins/sources.txt' },
  },
  {
    id: 'chromosomes', title: 'Chromosome maps and 3D microscopy',
    blurb: 'A map is a diagram of the order of DNA. The microscopy view is the only place on this site where measured positions inside a real cell are shown.',
    items: [
      {
        name: 'UCSC chromosome bands', url: 'https://genome.ucsc.edu/cgi-bin/hgTrackUi?db=hg38&g=cytoBand',
        what: 'Staining band positions for the human (hg38) and mouse (mm39) references.',
        use: 'The stripes along each map, and the paired acen bands that estimate where the centromere lies. Width, tip shape and colour are visual aids, not measurements.',
      },
      {
        name: 'UCSC mm39 assembly gaps', url: 'https://genome.ucsc.edu/cgi-bin/hgTrackUi?g=gap&db=mm39',
        what: 'Placeholder intervals in the mouse assembly, annotated by type.',
        use: 'The mouse centromere marks. There is no estimate for the mouse Y, so it stays unmarked.',
      },
      {
        name: 'Saccharomyces Genome Database', url: 'https://hgdownload.soe.ucsc.edu/goldenPath/sacCer3/database/sgdOther.txt.gz',
        what: 'Yeast genome features, distributed through UCSC sacCer3.',
        use: 'Whole CEN features for the yeast centromeres, leaving out the individual sub-elements.',
      },
      {
        name: 'Su et al., Cell (2020)', url: 'https://doi.org/10.5281/zenodo.3928890',
        what: 'Genome-scale DNA-MERFISH imaging, which records DNA positions in three dimensions inside single cells.',
        use: 'Three human cells from experiment 1. We keep the chromosome label and the finite x, y, z positions, both copies together, and nothing else.',
        terms: CC_BY, termsUrl: CC_BY_URL,
      },
      {
        name: 'Takei et al., Nature (2021)', url: 'https://doi.org/10.5281/zenodo.3735329',
        what: 'Integrated spatial genomics by DNA seqFISH+.',
        use: 'Three mouse cells from field 0, the first three with at least 1,000 detections, converted from pixels to nanometres as the authors document.',
        terms: CC_BY, termsUrl: CC_BY_URL,
      },
    ],
    methods: { label: 'Exact files, rows and conversions', href: 'chromosome-sources.md' },
  },
  {
    id: 'hormones', title: 'Hormones and their receptors',
    blurb: 'Which animals have which receptor, and what each one answers to in the laboratory. The comparisons and the tree are our own.',
    items: [
      {
        name: 'Baker, Steroid receptors and vertebrate evolution (2019)', url: 'https://arxiv.org/abs/1901.09944',
        what: 'A review of where each steroid hormone receptor first appears among animals.',
        use: 'Which receptors lancelets, lampreys, hagfish and sharks have, what the lancelet’s second receptor answers to, and that lampreys make testosterone.',
      },
      {
        name: 'Paris et al., BMC Evolutionary Biology (2008)', url: 'https://doi.org/10.1186/1471-2148-8-219',
        what: 'Laboratory tests of the oestrogen receptors of a lancelet and a lamprey.',
        use: 'That the lancelet’s first receptor does not hold on to oestrogen, and the case that the earliest receptor did not either.',
        terms: 'CC BY 2.0', termsUrl: 'https://creativecommons.org/licenses/by/2.0/',
      },
    ],
    methods: { label: 'Which proteins, how they were cut and how the tree was made', href: 'hormone-sources.md' },
  },
  {
    id: 'fossils', title: 'Fossils, scans and maps',
    blurb: 'Every skull on this site is a scan of a cast, not of the original bone, and each one is a single individual.',
    items: [
      {
        name: 'Cro-Magnon 1 and La Ferrassie 1 scans', url: 'https://sketchfab.com/3d-models/homo-sapiens-cro-magnon-1-08da3a757e5f4a1a9650fec387143ace',
        what: 'Structured-light scans of two casts, by the Service de biologie du comportement, Université de Liège, obtained through Objaverse.',
        use: 'The two skulls you can turn and compare. The scanner’s stated precision is 0.5–1 mm, which does not include casting, landmark or alignment uncertainty. We centred and repacked the meshes and kept every triangle.',
        terms: CC_BY, termsUrl: CC_BY_URL,
      },
      {
        name: 'Harbin cranium, Ni et al. (2021)', url: 'https://doi.org/10.1016/j.xinn.2021.100130',
        what: 'The yaw video published with the Harbin cranium paper.',
        use: 'The turning Harbin view, included unchanged and used noncommercially. It is a video, so there is no free tilt and no surface measurement. It is excluded from the code licence.',
        terms: 'CC BY-NC-ND 4.0', termsUrl: 'https://creativecommons.org/licenses/by-nc-nd/4.0/',
      },
      {
        name: 'Natural Earth', url: 'https://www.naturalearthdata.com/',
        what: 'Public-domain map data.',
        use: 'The modern coastlines on the globes. They are today’s coastlines, not the coastlines of the period being discussed.',
        terms: 'Public domain',
      },
    ],
    methods: { label: 'Scan calibration and the length cross-check', href: 'fossils/sources.txt' },
  },
  {
    id: 'reading', title: 'Background reading',
    blurb: 'What we read while drawing the cell models and writing their captions. These shaped wording and drawings; no number on the site is read from them. Shapes and the number of cell parts are simplified, and nothing is traced from an image in these sources.',
    compact: true,
    items: cellSources.map(s => ({ name: s.label, url: s.url })),
  },
];

/** Thirteen forks, each dated by one study. Read from the tree so the two cannot drift. */
const ago = (million: number): string => million >= 1000 ? `${million / 1000} billion` : `${million} million`;

/** Studies whose own numbers are printed on the site, rather than informing a drawing. */
export const NUMBERS: readonly { claim: string; study: string; url: string }[] = [
  {
    claim: 'About 1.2 new changes per 100 million letters per generation, from 78 Icelandic families. The DNA clock rounds this to one and uses it for all DNA.',
    study: 'Kong et al., 2012', url: 'https://www.nature.com/articles/nature11396',
  },
  {
    claim: 'A 56.2 kb interval at PGR carrying Neandertal ancestry, and the length test behind the inheritance exercise. The ten letters we show are our own selection from that interval.',
    study: 'Zeberg, Kelso & Pääbo, 2020', url: 'https://doi.org/10.1093/molbev/msaa119',
  },
  {
    claim: 'The main shared period of gene flow, about 50,500 to 43,500 years ago. The arrow marks its approximate midpoint, and it describes populations, not one encounter.',
    study: 'Iasi et al., 2024', url: 'https://doi.org/10.1126/science.adq3010',
  },
  {
    claim: 'The gamma model for how long an inherited segment stays unbroken, used for the segment-length exercise.',
    study: 'Huerta-Sánchez et al., 2014', url: 'https://doi.org/10.1038/nature13408',
  },
  {
    claim: 'Seven large Neandertal segments in Oase 1, and the estimate of four to six generations before he lived.',
    study: 'Fu et al., 2015', url: 'https://doi.org/10.1038/nature14558',
  },
  {
    claim: 'Recurrent mutation in human populations: why the same letter can appear twice without being inherited.',
    study: 'Lek et al., 2016', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5018207/',
  },
];

function entry(s: Source): HTMLElement {
  return el('li', {},
    el('a', { class: 'src-name', href: s.url }, s.name),
    s.terms ? el('span', { class: 'src-terms' }, s.termsUrl ? el('a', { href: s.termsUrl }, s.terms) : s.terms) : null,
    s.what ? el('p', { class: 'src-what' }, s.what) : null,
    s.use ? el('p', { class: 'src-use' }, s.use) : null);
}

/** The fourteen assemblies, read from the files the chapters read. Absent if they fail to load. */
function genomeTable(host: HTMLElement): void {
  async function read(file: string): Promise<unknown> {
    const response = await fetch(asset(file));
    if (!response.ok) throw new Error('Missing ' + file);
    return response.json();
  }
  void Promise.all([read('life.json'), read('tree-examples.json')]).then(([life, extra]) => {
    const library = parse(lifeSchema, life, 'life.json');
    const more = parse(extraSchema, extra, 'tree-examples.json');
    // A whole-genome assembly lives under datasets; the pine chloroplast and the
    // archaeal chromosome are single nucleotide records.
    const ncbi = (acc: string): string => acc.startsWith('GC')
      ? 'https://www.ncbi.nlm.nih.gov/datasets/genome/' + acc
      : 'https://www.ncbi.nlm.nih.gov/nuccore/' + acc;
    const rows = [...Object.values(library), more.pine, more.archaeon]
      .map(r => el('tr', {},
        el('td', {}, r.common),
        el('td', {}, el('i', {}, r.scientific)),
        el('td', {}, el('a', { href: ncbi(r.accession) }, r.accession))));
    put(host,
      el('p', { class: 'src-use' }, `The ${rows.length} references this site reads. The pine entry is its chloroplast, and the archaeon’s is its single chromosome.`),
      el('table', { class: 'src-table src-accessions' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Species'), el('th', {}, 'Scientific name'), el('th', {}, 'Accession'))),
        el('tbody', {}, rows)));
  }, () => { put(host); });
}

export function showSources(view: HTMLElement): void {
  const table = el('div');
  put(view, el('article', { class: 'sources' },
    el('h1', {}, 'Where this comes from'),
    el('p', { class: 'src-lead' }, 'Every letter, shape, date and number on this site is read from published data. This page lists what we read, what we take from each source, and the terms it carries. Each chapter also links the studies behind its own claims, and ends by saying what it doesn’t show.'),
    // The route already owns the hash, so a second one cannot anchor within the page.
    el('nav', { class: 'src-jump', 'aria-label': 'Sections' },
      [...GROUPS.map(g => [g.id, g.title] as const),
        ['dates', 'Dated forks'] as const,
        ['numbers', 'Published numbers'] as const,
        ['check', 'Check it yourself'] as const,
      ].map(([id, title]) => el('button', {
        type: 'button',
        onclick: () => { document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
      }, title))),

    GROUPS.map(g => el('section', { class: 'src-group', id: g.id },
      el('h2', {}, g.title),
      el('p', { class: 'src-blurb' }, g.blurb),
      g.compact === true
        ? el('ul', { class: 'src-links' }, g.items.map(s => el('li', {}, el('a', { href: s.url }, s.name))))
        : el('ul', { class: 'src-list' }, g.items.map(entry)),
      g.id === 'genomes' ? table : null,
      g.methods ? el('p', { class: 'src-methods' },
        el('a', { href: asset(g.methods.href) }, g.methods.label + ' ↗')) : null)),

    el('section', { class: 'src-group', id: 'dates' },
      el('h2', {}, 'Dated forks on the tree'),
      el('p', { class: 'src-blurb' }, 'The tree of life gives every fork the same width, so the drawing carries no time. Only these numbers do. Each is one study’s estimate, with the range that study reports; other studies place several of them elsewhere.'),
      el('table', { class: 'src-table src-dates' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Fork'), el('th', {}, 'Years ago'), el('th', {}, 'Range'), el('th', {}, 'Study'))),
        el('tbody', {}, forks.map(f => el('tr', {},
          el('td', {}, f.title),
          el('td', {}, ago(f.age)),
          el('td', {}, f.range),
          el('td', {}, el('a', { href: f.url }, f.study)))))),
      el('p', { class: 'src-use' }, 'One protein cannot date a species tree. The three genes compared in Compare species are examples of evidence, not the evidence these dates rest on.')),

    el('section', { class: 'src-group', id: 'numbers' },
      el('h2', {}, 'Published numbers we print'),
      el('p', { class: 'src-blurb' }, 'Where a figure on the site is somebody else’s measurement rather than our own count, this is whose.'),
      el('ul', { class: 'src-list' }, NUMBERS.map(n => el('li', {},
        el('a', { class: 'src-name', href: n.url }, n.study),
        el('p', { class: 'src-use' }, n.claim))))),

    el('section', { class: 'src-group', id: 'check' },
      el('h2', {}, 'Check it yourself'),
      el('p', { class: 'src-blurb' }, 'Nothing here is a black box. The data files the site serves are small and readable, the code that made them is public, and the methods notes give the exact inputs, rows and conversions so you can rebuild each one.'),
      el('ul', { class: 'src-list' },
        el('li', {},
          el('a', { class: 'src-name', href: 'https://github.com/serroba/evogenome' }, 'The repository'),
          el('p', { class: 'src-use' }, 'Every line of the site, the Rust tools that build its data, and the tests that check both. Open an issue if a number here is wrong.')),
        el('li', {},
          el('span', { class: 'src-name' }, 'What we are not'),
          el('p', { class: 'src-use' }, 'A prototype, written by one person and not yet reviewed by a biologist. Where the text and the studies disagree, the studies are right.')))),
  ));
  genomeTable(table);
  window.scrollTo(0, 0);
}
