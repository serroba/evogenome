// Hand-written teaching content. NOT yet reviewed by a biologist or a teacher.
// Every entry is checked against the real data at run time and is hidden if it does not match.

// Guided experiments in the gene reader: { organism: { gene: {...} } }. `codon` is 1-based.
export interface Story { button: string; codon: number; from: string; to: string; text: string }
export const STORIES: Readonly<Record<string, Readonly<Record<string, Story>>>> = {
  human: {
    HBB: {
      button: 'Make the sickle-cell change',
      codon: 7, from: 'GAG', to: 'GTG',
      text: 'One letter in one codon of the beta-globin gene: A became T. That single swap is the cause of sickle-cell disease, '
        + 'and it also gives carriers some protection against malaria.',
    },
  },
};

// The same protein in distant relatives: { title, members: { organism: gene name } }.
export interface Family { title: string; members: Readonly<Record<string, string>> }
export const FAMILIES: readonly Family[] = [
  { title: 'cytochrome c, part of how cells release energy from food',
    members: { human: 'CYCS', bonobo: 'CYCS', fly: 'Cyt-c-p', yeast: 'CYC1', arabidopsis: 'CYTC-1' } },
  { title: 'GAPDH, an enzyme that breaks down sugar',
    members: { human: 'GAPDH', bonobo: 'GAPDH', fly: 'Gapdh1', yeast: 'TDH3', arabidopsis: 'GAPC1', ecoli: 'gapA' } },
  { title: 'actin, the protein of the cell skeleton',
    members: { human: 'ACTB', bonobo: 'ACTB', fly: 'Act5C', yeast: 'ACT1', arabidopsis: 'ACT2' } },
  { title: 'histone H4, a spool that DNA is wound around',
    members: { human: 'H4C1', bonobo: 'H4C1', fly: 'His4r', yeast: 'HHF1' } },
];

// Good first genes to open, per organism.
export const STARTERS: Readonly<Record<string, readonly string[]>> = {
  human: ['HBB', 'INS', 'MC1R', 'FOXP2', 'CYCS', 'GAPDH'],
  bonobo: ['FOXP2', 'MC1R', 'CYCS'],
  fly: ['w', 'Cyt-c-p', 'Act5C'],
  yeast: ['CYC1', 'ACT1', 'TDH3'],
  arabidopsis: ['CYTC-1', 'ACT2', 'GAPC1'],
  ecoli: ['lacZ', 'gapA', 'recA'],
};

export const ARCHAIC: readonly string[] = ['Altai', 'Denisova', 'Vindija33.19'];
