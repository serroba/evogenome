import type { Relative } from './life-model.ts';

export interface Branch {
  when: string;
  range: string;
  story: string;
  evidence: string;
  study: string;
  url: string;
}

const animals = {
  when: '634 million', range: '616–652 million',
  story: 'Every insect and spider here meets us at the same fork. Their branches split from each other later.',
  evidence: 'Scientists compared hundreds of species and used fossils to constrain dates on the tree. Look for the split between protostomes, including insects and spiders, and deuterostomes, including us.',
  study: 'Liu and colleagues, 2024', url: 'https://doi.org/10.1371/journal.pbio.3002794',
};

export const branches: Record<Relative, Branch> = {
  bonobo: {
    when: '6 million', range: '5.5–6.3 million',
    story: 'Our shared ancestors were apes. One branch led to humans. The other later divided into bonobos and chimpanzees.',
    evidence: 'Researchers compared great ape genomes and modelled the way DNA passed through ancestral populations. Their human–chimpanzee split also dates our split from the branch that led to bonobos.',
    study: 'Yoo and colleagues, 2025', url: 'https://doi.org/10.1038/s41586-025-08816-3',
  },
  fly: animals, honeybee: animals, monarch: animals, fireant: animals, housespider: animals,
  yeast: {
    when: '1.08 billion', range: '0.98–1.19 billion',
    story: 'The fungus that makes bread rise shares a more recent ancestor with us than a plant does. Our branches meet before the first animals.',
    evidence: 'A study of 348 species combined gene comparisons with fossil ages. It dated the fork between the branches that led to animals and fungi, called the root of Opisthokonta.',
    study: animals.study, url: animals.url,
  },
  arabidopsis: {
    when: '1.61 billion', range: '1.49–1.73 billion',
    story: 'Go back far enough and our family tree meets a flowering plant’s. The shared ancestor was a cell that lived long before flowers or animals.',
    evidence: 'One study compared many proteins across plants and animals and used several clock models. Dates this deep vary with the choice of genes, fossils and models. See Table 1, row 20.',
    study: 'Hedges and colleagues, 2004', url: 'https://pubmed.ncbi.nlm.nih.gov/15005799/',
  },
  ecoli: {
    when: '4.2 billion', range: '4.09–4.33 billion',
    story: 'This takes us back to the last shared ancestor of all living cells. Life was already evolving before that point.',
    evidence: 'Scientists compared ancient pairs of genes, using microbial fossils and chemical traces in rocks to set the clock. Genes can also move between branches. Some of ours arrived much later with the ancestors of mitochondria.',
    study: 'Moody and colleagues, 2024', url: 'https://doi.org/10.1038/s41559-024-02461-1',
  },
};
