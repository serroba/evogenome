// The words the site uses, each with one plain meaning used everywhere. In a chapter's text, [[gene]] shows "gene"
// as a word you can tap; [[gene|genes]] shows "genes". Tested: every word marked anywhere must be here.
//
// NOT yet reviewed by a biologist.
export interface Word {
  /** the word as a heading */
  word: string;
  /** one or two plain sentences */
  plain: string;
  /** a second, optional line: a number to hold on to, or how it differs from a word it is confused with */
  more?: string;
}

export const WORDS: Readonly<Record<string, Word>> = {
  'cell': { word: 'Cell', plain: 'The smallest living unit. You are made of about 30 million million of them; a bacterium is just one.' },
  'nucleus': { word: 'Nucleus', plain: 'A bag inside a cell that holds its DNA. Bacteria have none: their DNA lies loose in the cell.' },
  'dna': { word: 'DNA', plain: 'The long molecule that carries the instructions for building and running a living thing, written in four letters: A, C, G and T.' },
  'letter': {
    word: 'Letter', plain: 'One of the four chemical building blocks of DNA, written A, C, G or T. Letters always come in pairs across the two strands: A with T, C with G.',
    more: 'Scientists call them bases, or base pairs when counting both strands.',
  },
  'chromosome': {
    word: 'Chromosome', plain: 'One long, unbroken molecule of DNA. You have 46: two copies of 23, one copy from each parent.',
    more: 'Bacteria usually have one, closed in a ring.',
  },
  'genome': {
    word: 'Genome', plain: 'All the DNA letters of a living thing, on all its chromosomes together. A human genome is about 3 billion letters.',
    more: 'A genome file lists one copy of each chromosome, although cells carry two.',
  },
  'gene': {
    word: 'Gene', plain: 'A stretch of DNA letters that spells one thing the cell makes, most often a protein. You have about 20,000 genes that spell proteins.',
    more: 'Genes take up only a small part of the genome; most of the letters lie between them.',
  },
  'protein': { word: 'Protein', plain: 'A chain of building blocks folded into a working shape. Proteins do most of the work in a cell: haemoglobin carries oxygen, for example.' },
  'amino acid': {
    word: 'Amino acid', plain: 'One building block of a protein. There are 20 kinds, and each group of three DNA letters names one.',
    more: 'This site mostly calls them building blocks.',
  },
  'rna': {
    word: 'RNA copy', plain: 'A working copy of one gene, made from the DNA. The cell reads it to build the protein; the DNA itself stays safe in the nucleus.',
    more: 'Not the same as your two copies of each chromosome: those are both DNA, one from each parent.',
  },
  'two copies': {
    word: 'Two copies', plain: 'You carry two copies of each chromosome, one from your mother and one from your father. They are almost the same, but not quite.',
    more: 'About 1 letter in 1,000 differs between your two copies.',
  },
  'centromere': { word: 'Centromere', plain: 'The narrow waist of a chromosome, where it is held while a cell divides and shares its chromosomes out.' },
  'exon': { word: 'Exon', plain: 'A piece of a gene that is kept in the RNA copy. The exons are joined together before the copy is read into a protein.' },
  'intron': { word: 'Intron', plain: 'A piece of a gene that is cut out of the RNA copy before it is read. Most human genes have several.' },
  'reference genome': {
    word: 'Reference genome', plain: 'One agreed genome for a species, used as the map that all others are compared to. The human one is a mosaic of a few people, not any one person.',
    more: '"Differs from the reference" means differs from this map, not from you.',
  },
  'mutation': {
    word: 'Mutation', plain: 'A change in the DNA letters, most often a mistake made when DNA is copied. Most do nothing, a few cause harm, very few help.',
    more: 'You carry about 60 new ones that neither of your parents had.',
  },
  'population': { word: 'Population', plain: 'A group of people (or animals) who have children with each other, so their DNA is passed on within the group.' },
  'species': { word: 'Species', plain: 'A kind of living thing. Members of one species can usually have children together.' },
  'ancestor': { word: 'Ancestor', plain: 'Anyone you descend from: a parent, a grandparent, and so on back. Two species share an ancestor if both descend from the same population long ago.' },
  'line up': {
    word: 'Lining up', plain: 'Placing two sequences side by side so that matching letters fall in the same column, with gaps where one has extra. Like comparing "colour" with "color".',
    more: 'Scientists call it an alignment.',
  },
};
