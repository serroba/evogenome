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
    members: { human: 'CYCS', bonobo: 'CYCS', fly: 'Cyt-c-p', yeast: 'CYC1', arabidopsis: 'CYTC-1',
      fireant: 'LOC105193719', honeybee: 'CytC', monarch: 'LOC116771355', housespider: 'LOC107439360' } },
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
  // many genes of the ant, the butterfly and the spider have only NCBI's placeholder names (LOC and a number)
  fireant: ['LOC105204062', 'LOC105205865', 'LOC105193719'],     // Gp-9, which sets how many queens a colony has; vitellogenin-1; cytochrome c
  honeybee: ['Mrjp1', 'Vg', 'CytC'],
  monarch: ['LOC116777810', 'LOC116774075', 'LOC116771355'],     // period and cryptochrome-1, of its body clock; cytochrome c
  housespider: ['LOC107450669', 'LOC107455686', 'LOC107439360'], // antennapedia-like and Hox-A1-like, which lay out the body; cytochrome c
  yeast: ['CYC1', 'ACT1', 'TDH3'],
  arabidopsis: ['CYTC-1', 'ACT2', 'GAPC1'],
  ecoli: ['lacZ', 'gapA', 'recA'],
};

export const ARCHAIC: readonly string[] = ['Altai', 'Denisova', 'Vindija33.19'];
