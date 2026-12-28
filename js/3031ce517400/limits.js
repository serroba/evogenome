// What each chapter does NOT show: the limits of its data, its models and its simulations,
// stated where a visitor forms a conclusion rather than buried in the repository.
//
// Every line must be a real limitation of what this site actually does. Keys are the section
// names the router sets on <body data-section>, so one entry covers a chapter and its steps.
// Hand-written teaching text: NOT yet reviewed by a biologist.
import { el, put } from "./ui.js";
export const LIMITS = {
    home: [
        'Both copies of DNA are simulated. Every change lands on a fresh position, and the model leaves out natural selection and mixing between populations.',
        'The clock dates when two copies of DNA last shared an ancestor. That can be long before the populations carrying them parted.',
        'One rate stands for all DNA. Real rates differ between species, along a genome, and with the parents’ ages.',
    ],
    trail: [
        'Both sequences come from living species. None of this is the ancestor’s DNA: a letter can change more than once, so matching letters today cannot recover what it carried.',
        'The date comes from published studies of many genes, not from the one protein followed here.',
        'The tree, the cells and the molecules are illustrations, each drawn at its own scale.',
    ],
    tree: [
        'Branch lengths are drawn for legibility. Each of the thirteen forks gets equal space, whatever the time between them.',
        'Each fork shows one study’s estimate and range. Other studies place several of them elsewhere, and the archaeal fork is especially uncertain: it uses relatives of the vent microbe as a guide.',
        'One protein cannot date a species tree. uS3 shows shared ancestry; the dates come from studies of many genes and fossils.',
    ],
    cells: [
        'Each cell is enlarged separately, so their sizes on screen cannot be compared. Shapes are simplified, and far fewer parts are drawn than a cell holds.',
        'One cell stands for a whole species, and different tissues in one organism look nothing alike.',
        'Some species show their own uS3 sequence on another species’ measured structure, and the archaeon’s shape is an AlphaFold prediction. A colour change marks different amino acids; it cannot tell you whether the protein works differently.',
    ],
    chromosomes: [
        'A map shows the order of DNA along a reference, not a picture of a chromosome. Width, tip shape and marker sizes are drawing choices, and shaded bands are approximate.',
        'Numbers are local to each species: two chromosomes called “1” need not hold the same genes, and length alone cannot date a split.',
        'The microscopy views are six individual cells from two studies that differ in cell type, imaging method and sampling. Nothing about a species follows from them.',
        'The pine reference covers chloroplast DNA only. Nuclear maps leave out mitochondria and chloroplasts.',
    ],
    life: [
        'The comparison uses three matched genes per species, not whole genomes. Another gene gives another count.',
        'Counts cover only the part of each gene that lines up. Gaps and unmatched ends are left out.',
        'The dates are published estimates with ranges, from studies of many genes. They are not calculated from the sequences shown here.',
    ],
    change: [
        'The family diagrams are sketches and the inherited pieces are simulated. Where the copies swap stretches is drawn at random, afresh each time.',
        'The piece-length model assumes 1.5 shuffles per chromosome per generation and about 2% Neandertal ancestry across a population. One person inherits more or less.',
        'Without the genome store, the difference counts are an illustration with invented numbers, and the page says so.',
    ],
    variation: [
        'A Wright–Fisher simulation with no mutation, no migration and no natural selection. Chance is the only thing at work.',
        'Twenty and two hundred copies stand in for whole populations. Real populations change size, and researchers usually estimate a share from a sample rather than counting every copy.',
        'Once a letter disappears here it cannot return. In nature a new mutation or a newcomer can bring it back.',
    ],
    cell: [
        'Every part shown is in a real cheek cell at about its real size, but the shapes are simplified and there are far fewer of each than in life.',
        'A real cheek cell is flatter and far more crowded. Almost everything is left out so that one thing stands out at each step.',
        'The molecules at the deepest zoom are models, not photographs.',
    ],
    hormones: [
        'A gene’s age is not a hormone’s age. The letters show which lock was copied first; only lab tests show what a lock answers to, and scientists still disagree about the very first one.',
        'The tree uses thirteen proteins from five kinds of animal. The order in which the testosterone, progesterone and cortisol locks parted is not settled.',
        'A lock that nobody has found may still exist, or may have been lost along that branch.',
        'The keys and locks are drawings, not the shapes of the real molecules.',
    ],
    humans: [
        'The timeline illustrates gene flow. Spacing and the ends of branches are schematic, and the dates are approximate.',
        'The ten sites around PGR are our own selection from one published interval. They travel together, so they are not ten independent tests, and matching letters alone cannot establish ancestry or date an encounter.',
        'The portraits are imagined. Bone constrains a face; hair, lips and expression are artistic choices, and no portrait stands for a population.',
        'The X and the Y are each one line of inheritance out of many. XX and XY here are read from DNA in bone. They say nothing about how a person lived, and rarer combinations exist.',
    ],
    denny: [
        'The cave, the landscape and the bones are illustrations, drawn at different scales.',
        'Three finds from one cave. Neither the toe bone nor the finger bone belongs to one of Denny’s parents.',
        'What is known about Denny comes from the studies linked at each step, not from anything measured here.',
    ],
    skulls: [
        'These are scans of casts, not of the original bones, and each fossil is one individual.',
        'Missing bone, damage and reconstruction all change an outline. One of these casts has no upper teeth.',
        'Shape alone cannot tell us when two groups separated, or anything about how someone thought.',
    ],
    read: [
        'The short pieces in the jigsaw are drawn by hand to show how they overlap. Reading a real genome produces hundreds of millions of them.',
        'The genes were found and published by NCBI. This site re-reads their letters and checks the proteins; it does not find genes itself.',
        'One example of fifteen letters is made up, and labelled where it appears.',
    ],
    run: [
        'One representative transcript per gene. Alternative splicing, how much protein a cell makes, and everything that happens to a protein afterwards are left out.',
        'A different protein does not mean a different person. Most single changes do nothing, and which ones matter is settled in a laboratory, not from the letters.',
        'Where an ancient genome could not be read, the protein shows a gap rather than a guess.',
    ],
    compare: [
        'Two genes count as counterparts when each is the other’s best-scoring match. The method misses true matches and can confuse two close copies of a gene; genes with no clear partner stay grey.',
        'Each genome fills the same width, so the two rows are not to one scale.',
        'Only coding letters can be paired, through the proteins. The stretches between genes are left out of the letter-by-letter comparison.',
        'The cells are simplified models at typical textbook sizes.',
    ],
    relatives: [
        'Each population is drawn as a smooth tube. Its width and its path carry no measurement.',
        'Each ancient genome is one person. The Altai woman’s parents were closely related, which makes her unusual even among Neandertals.',
        'Why Neandertals and Denisovans vanished is still argued over. DNA can test some of the ideas; bones, tools and climate carry most of that evidence.',
    ],
    kin: [
        'Two ancient genomes, one person each, set against 2,504 living people. The ancient branches look longer partly because every letter one woman carried counts, while a letter counts for us only when everyone carries it.',
        'Time is drawn on a squeezed scale, and the chimpanzee branch is cut short: to scale it would push everything else off the screen.',
        'A letter linked to appearance is a clue, not an answer. The tools that predict colour were built on living Europeans, and these are single individuals.',
    ],
    genomes: [
        'One reference genome per species, as published by NCBI. A reference is an agreed map, not a particular individual.',
        'Gene names, positions and pieces come from NCBI’s annotation. This site checks it by re-reading the letters, and reports how many proteins came out exactly as listed.',
        'Counts follow the reference labels. Assembly gaps and pieces in an unknown order affect the lengths shown.',
    ],
    sources: [
        'This lists what the site reads, not everything each source holds. We take a part of most of them, and the methods notes say which part.',
        'A source being listed here says where a number came from. It does not mean the published work agrees with how this site explains it.',
        'Licences are recorded as the publisher states them, and apply to that material rather than to this site’s code.',
    ],
};
/** Fills `host` with the limits of `section`, or empties it where we have none. */
export function showLimits(host, section) {
    const lines = LIMITS[section];
    if (!lines) {
        put(host);
        return;
    }
    put(host, el('h2', {}, 'What this doesn’t show'), el('ul', {}, lines.map(line => el('li', {}, line))));
}
