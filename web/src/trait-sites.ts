// GRCh37 forward strand. See web/proteins/sources.txt for samples and numbering.
import { AMINO, revcomp, codonTable } from './genetics.ts';

export interface Site {
  gene: string;
  trait: string;
  protein: string;
  accession: string;
  cell: string;
  chr: number;
  pos: number;
  rs: string;
  dna: string;
  letter: string;
  count: number | null;
  altai: string;
  denisova: string;
  residue: number;
  reverse: boolean;
  offset: number;
  effect: string;
  role: string;
  study: string;
  pdb?: string;
}

export const sites: readonly [Site, ...Site[]] = [
  {
    gene: 'SCN9A',
    trait: 'Pain signals',
    protein: 'Naᵥ1.7',
    accession: 'Q15858',
    cell: 'Sensory neuron',
    chr: 2,
    pos: 167133540,
    rs: 'rs12478318',
    dna: 'TAAACAATAAGGCACATAGCTTGACCAGCGACC',
    letter: 'G',
    count: 167,
    altai: 'GG',
    denisova: 'TT',
    residue: 943,
    reverse: true,
    offset: 0,
    pdb: '6J8J',
    role: 'A sodium channel in the nerve membrane helps start electrical signals. When it opens, sodium flows into the cell.',
    effect:
      'With two other changes, the Neandertal version of this channel shut off less readily in lab tests. This single change alone had no detectable effect. We cannot tell how much pain either individual felt.',
    study: '32707058',
  },
  {
    gene: 'TAS2R38',
    trait: 'Bitter taste',
    protein: 'T2R38',
    accession: 'P59533',
    cell: 'Taste receptor cell',
    chr: 7,
    pos: 141673345,
    rs: 'rs713598',
    dna: 'TCACTGTTGCTCAGTGCCTGCCTCTTCACTACA',
    letter: 'G',
    count: 2528,
    altai: 'GG',
    denisova: 'GG',
    residue: 49,
    reverse: true,
    offset: 0,
    role: 'A receptor on a taste cell detects certain bitter compounds and starts a signal that travels to the brain.',
    effect:
      'G is part of a common combination of three letters linked to stronger bitterness from compounds such as PTC. Both ancient samples carry G here. One position cannot establish how bitter something tasted.',
    study: '19675003',
  },
  {
    gene: 'MC1R',
    trait: 'Hair pigment',
    protein: 'MC1R',
    accession: 'Q01726',
    cell: 'Hair follicle melanocyte',
    chr: 16,
    pos: 89986585,
    rs: '',
    dna: 'CAGCCAGGAGCTCCGCAGGACGCTCAAGGAGGT',
    letter: 'G',
    count: null,
    altai: 'AA',
    denisova: 'AA',
    residue: 307,
    reverse: false,
    offset: 0,
    pdb: '7F4D',
    role: 'This receptor on a pigment cell receives a signal that promotes dark pigment production.',
    effect:
      'Researchers found G in two other Neandertals. Their receptor signalled less strongly in the lab, possibly favouring reddish hair. Neither ancient individual here carries it. Other variants also affect hair colour.',
    study: '17962522',
  },
  {
    gene: 'HERC2',
    trait: 'Iris colour',
    protein: 'OCA2',
    accession: 'Q04671',
    cell: 'Iris melanocyte',
    chr: 15,
    pos: 28365618,
    rs: 'rs12913832',
    dna: 'TTCATTTGAGCATTAAATGTCAAGTTCTGCACG',
    letter: 'G',
    count: 888,
    altai: 'AA',
    denisova: 'AA',
    residue: 0,
    reverse: false,
    offset: 0,
    role: 'OCA2 helps control acidity inside pigment granules. This affects how much melanin the iris makes.',
    effect:
      'A switch inside HERC2 controls the neighbouring OCA2 gene. G can turn down OCA2 production. Two copies often go with blue eyes today. Other genes also shape iris colour.',
    study: '22234890',
  },
  {
    gene: 'SLC24A5',
    trait: 'Skin pigment',
    protein: 'NCKX5',
    accession: 'Q71RS6',
    cell: 'Skin melanocyte',
    chr: 15,
    pos: 48426484,
    rs: 'rs1426654',
    dna: 'TCAGGATGTTGCAGGCACAACTTTCATGGCAGC',
    letter: 'G',
    count: 2816,
    altai: 'GG',
    denisova: 'GG',
    residue: 111,
    reverse: false,
    offset: 0,
    role: 'This protein exchanges ions across membranes inside a pigment cell and helps it produce melanin.',
    effect:
      'The A version encodes threonine and is associated with lighter skin pigmentation in living populations. Both ancient samples carry G, which encodes alanine. Many other genes contribute.',
    study: '16357253',
  },
  {
    gene: 'SLC45A2',
    trait: 'Pigment granules',
    protein: 'SLC45A2',
    accession: 'Q9UMX9',
    cell: 'Skin melanocyte',
    chr: 5,
    pos: 33951693,
    rs: 'rs16891982',
    dna: 'ACACGGAGTTGATGCACAAGCCCCAACATCCAA',
    letter: 'G',
    count: 1377,
    altai: 'CC',
    denisova: 'CC',
    residue: 374,
    reverse: true,
    offset: 2,
    role: 'This transporter helps reduce acidity inside pigment granules, allowing enzymes to make melanin.',
    effect:
      'The G version encodes phenylalanine. In cell studies this protein broke down faster, leaving less transporter in pigment granules. It is associated with lighter pigmentation today.',
    study: '32966160',
  },
  {
    gene: 'LCT',
    trait: 'Milk digestion',
    protein: 'Lactase',
    accession: 'P09848',
    cell: 'Small intestine lining cell',
    chr: 2,
    pos: 136608646,
    rs: 'rs4988235',
    dna: 'TCCTTTGAGGCCAGGGGCTACATTATCTTATCT',
    letter: 'A',
    count: 808,
    altai: 'GG',
    denisova: 'GG',
    residue: 0,
    reverse: false,
    offset: 0,
    role: 'Lactase sits on tiny folds at the top of an intestinal cell. It splits milk sugar into two sugars the intestine can absorb.',
    effect:
      'A switch in MCM6 can keep LCT active after childhood. A here is one route to digesting milk as an adult. Other populations evolved different switches with similar effects.',
    study: '27714771',
  },
];

export function version(s: Site, letter: string): { codon: string; amino: string; name: string } {
  if (s.residue === 0) return { codon: '', amino: '', name: 'Regulatory site' };
  const dna = s.dna.slice(0, 16) + letter + s.dna.slice(17);
  const codon = (s.reverse ? revcomp(dna) : dna).slice(16 - s.offset, 19 - s.offset);
  const amino = codonTable()[codon] ?? '?';
  return { codon, amino, name: AMINO[amino]?.[1] ?? amino };
}
