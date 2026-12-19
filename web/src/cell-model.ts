import { type Species } from './tree-model.ts';

export type CellKind = 'animal' | 'plant' | 'yeast' | 'bacterium' | 'archaeon';
export type Feature = 'dna' | 'boundary' | 'energy' | 'ribosomes';

export const cells: Record<Species, { kind: CellKind; example: string; detail: string }> = {
  human: { kind: 'animal', example: 'Cheek cell',
    detail: 'Cells like this form a protective lining inside your mouth. Each has a nucleus you can see under a microscope.' },
  bonobo: { kind: 'animal', example: 'Cheek cell',
    detail: 'A bonobo cheek cell looks much like ours. You need to read the DNA to spot changes in the gene for uS3.' },
  mouse: { kind: 'animal', example: 'Cheek cell',
    detail: 'Like the lining of your mouth, a mouse’s cheek has layers of cells that protect the tissue underneath.' },
  zebrafish: { kind: 'animal', example: 'Skin cell',
    detail: 'A zebrafish’s skin cells form a living barrier between its body and the water around it.' },
  honeybee: { kind: 'animal', example: 'Gut lining cell',
    detail: 'When a bee drinks nectar, cells in its gut absorb sugars that can fuel its flight.' },
  fireant: { kind: 'animal', example: 'Gut lining cell',
    detail: 'This cell and its neighbours form a barrier between the ant’s food and the rest of its body.' },
  fly: { kind: 'animal', example: 'Gut lining cell',
    detail: 'Tiny projections called microvilli give this cell more surface area to absorb nutrients from food.' },
  monarch: { kind: 'animal', example: 'Gut lining cell',
    detail: 'As a caterpillar, the monarch depends on cells in its gut to absorb nutrients from milkweed leaves.' },
  housespider: { kind: 'animal', example: 'Silk gland cell',
    detail: 'Ribosomes in this cell build proteins that the spider spins into silk.' },
  yeast: { kind: 'yeast', example: 'Budding yeast cell',
    detail: 'One cell is a whole fungus. A new yeast cell can grow as a small bud on its side.' },
  arabidopsis: { kind: 'plant', example: 'Leaf cell',
    detail: 'The green colour comes from chloroplasts. Each has its own DNA and ribosomes.' },
  pine: { kind: 'plant', example: 'Needle cell',
    detail: 'A pine needle is a leaf. Its green cells capture sunlight in tiny compartments called chloroplasts.' },
  ecoli: { kind: 'bacterium', example: 'Bacterial cell',
    detail: 'This little rod is an entire organism. One cell can divide into two after copying its DNA.' },
  archaeon: { kind: 'archaeon', example: 'Archaeal cell',
    detail: 'This roughly round cell is a whole organism from a hot vent on the ocean floor.' },
};

const nucleus = 'A double membrane encloses most of the DNA in a nucleus. Mitochondria carry a little DNA of their own.';
const nucleoid = 'There is no nucleus. The DNA folds into a region called the nucleoid, with no membrane around it.';
const ribosomes = 'Ribosomes read messages copied from DNA and link building blocks into proteins. The protein uS3 is part of the ribosome itself.';

const features: Record<CellKind, Record<Feature, string>> = {
  animal: {
    dna: nucleus,
    boundary: 'A flexible membrane controls what enters and leaves. Animal cells have no rigid cell wall.',
    energy: 'Mitochondria use oxygen to release energy from food and store it in ATP, a molecule the cell can use to do work.',
    ribosomes,
  },
  plant: {
    dna: 'Most DNA sits inside a nucleus. Chloroplasts and mitochondria each carry their own smaller sets of DNA.',
    boundary: 'A sturdy wall made largely of cellulose supports the cell. A membrane just inside controls what passes through.',
    energy: 'Chloroplasts capture sunlight to make sugars. Mitochondria help the cell use the energy in those sugars, even at night.',
    ribosomes: 'Ribosomes build proteins. In thale cress, our example gene sits in the nucleus and codes for uS3 in ribosomes outside it.',
  },
  yeast: {
    dna: nucleus,
    boundary: 'A wall rich in complex sugars surrounds the membrane. It changes shape as a bud grows.',
    energy: 'Yeast can use mitochondria to release energy from sugar. It can also ferment sugar, making the gas that lifts bread dough.',
    ribosomes,
  },
  bacterium: {
    dna: nucleoid,
    boundary: 'A thin mesh called peptidoglycan helps this bacterium keep its rod shape. It sits between two membranes.',
    energy: 'E. coli has no mitochondria. When it uses oxygen, proteins in its inner membrane help store energy from food in a molecule called ATP.',
    ribosomes,
  },
  archaeon: {
    dna: nucleoid,
    boundary: 'A layer of proteins covers this archaeon’s membrane. Compare it with the mesh between the two membranes of E. coli.',
    energy: 'This archaeon gets energy by making methane from hydrogen and carbon dioxide. It has no mitochondria, so its cell membrane helps capture that energy.',
    ribosomes,
  },
};

export function explainCell(id: Species, feature: Feature): string {
  if (id === 'pine' && feature === 'ribosomes') {
    return 'Chloroplasts have their own ribosomes to build proteins. The pine uS3 gene shown here comes from chloroplast DNA.';
  }
  return features[cells[id].kind][feature];
}

export const cellSources: { label: string; url: string }[] = [
  { label: 'Cells without a nucleus', url: 'https://openstax.org/books/biology-2e/pages/4-2-prokaryotic-cells' },
  { label: 'Cells with a nucleus', url: 'https://openstax.org/books/biology-2e/pages/4-3-eukaryotic-cells' },
  { label: 'Inside an insect gut', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4644519/' },
  { label: 'How spiders make silk', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC11323941/' },
  { label: 'Budding yeast', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4012490/' },
  { label: 'Pine chloroplast uS3', url: 'https://www.ncbi.nlm.nih.gov/gene/74190282' },
  { label: 'The layers around E. coli', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC93954/' },
  { label: 'The vent archaeon', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC2685575/' },
  { label: 'How the archaeon gets energy', url: 'https://www.nature.com/articles/s41559-025-02676-w' },
];
