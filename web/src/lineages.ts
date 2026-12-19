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
  mouse: {
    when: '89 million', range: '73–101 million',
    story: 'While dinosaurs still walked the Earth, a population of mammals gave rise to two branches. One led to rodents like the mouse. Our branch includes the primates.',
    evidence: 'Researchers compared genes from mammals and used fossils to put dates on the tree. Table S4, node 30, gives an estimate for the group that includes primates and rodents.',
    study: 'Janecka and colleagues, 2007', url: 'https://www.bx.psu.edu/miller_lab/dist/flying_lemur_suppl.pdf#page=13',
  },
  zebrafish: {
    when: '427 million', range: '418–438 million',
    story: 'Our shared ancestor lived in water. One branch led to ray-finned fish like the zebrafish. On our branch, some descendants eventually walked on land.',
    evidence: 'Researchers used fossils and changes in multiple genes to date the split between the two main branches of bony vertebrates. See Table 2.',
    study: 'Broughton and colleagues, 2013', url: 'https://doi.org/10.1371/currents.tol.2ca8041495ffafd0c92756e75247483e',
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
