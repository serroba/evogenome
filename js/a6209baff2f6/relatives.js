// Meet the relatives: Neandertals and Denisovans, from the family tree down to single letters.
// Measured numbers come from the archaic genomes themselves (build/v0/archaic). Published numbers are labelled as such.
// Hand-written teaching text: NOT yet reviewed by a teacher or a biologist.
import { guide, rich, plain, guess as ask, recap } from "./teach.js";
import { traceDNA } from "./introgression.js";
import { svg, title as svgTitle } from "./draw.js";
import { el, put, fmt, remember, hex } from "./ui.js";
import * as data from "./data.js";
import * as zarr from "./zarr.js";
import { createStage, perspective } from "./gl.js";
import { codonTable, AMINO, complement } from "./genetics.js";
import { parse } from "./check.js";
import { genomeSchema, storeSchema, syntenySchema } from "./schemas.js";
const FOV = (30 * Math.PI) / 180;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
function rng(seed) {
    return () => {
        seed |= 0;
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
/** How many letters of `t`, starting at `k`, differ from the word `w`. */
function mismatches(t, k, w) {
    let d = 0;
    for (let j = 0; j < w.length; j++)
        if (t.charAt(k + j) !== w.charAt(j))
            d++;
    return d;
}
/** xs[i], for indexes the code knows are in range; a wrong index is a bug, so it throws. */
function nth(xs, i) {
    const x = xs[i];
    if (x === undefined)
        throw new RangeError(`no item ${String(i)} of ${String(xs.length)}`);
    return x;
}
// ----- the family, as a flight back through time -----
// Time is depth: today is at z = 0 and the past runs away from the viewer, squeezed so that recent events fit.
const D = (years) => 6 * Math.log10(1 + years / 10000);
const LINES = {
    deep: { pts: [[1.0, -0.6, 9e6], [1.0, -0.6, 6.5e6]], fadeOld: true },
    chimp: { pts: [[1.0, -0.6, 6.5e6], [3.0, -2.0, 3e6], [3.0, -2.0, 0]], name: 'chimpanzees' },
    early: { pts: [[1.0, -0.6, 6.5e6], [-0.8, 0.8, 650000]] }, // our line, before the split
    sapiens: { pts: [[-0.8, 0.8, 650000], [0, 0, 300000], [0, 0, 0]], name: 'us' },
    archaic: { pts: [[-0.8, 0.8, 650000], [-2.2, 2.0, 450000]] },
    nean: { pts: [[-2.2, 2.0, 450000], [-1.5, 2.2, 250000], [-1.5, 2.2, 35000]], name: 'Neandertals', fadeNew: true },
    deni: { pts: [[-2.2, 2.0, 450000], [-3.1, 3.0, 250000], [-3.1, 3.0, 35000]], name: 'Denisovans', fadeNew: true },
};
const LINE_IDS = ['deep', 'chimp', 'early', 'sapiens', 'archaic', 'nean', 'deni']; // drawing order
const STRANDS = [
    { from: 'nean', fy: 52000, to: 'sapiens', ty: 45000, lift: 0.5 },
    { from: 'deni', fy: 50000, to: 'sapiens', ty: 44000, lift: -0.5 },
    { from: 'nean', fy: 92000, to: 'deni', ty: 88000, lift: 0.5, id: 'denny' },
];
const REMAINS = [
    { at: 'sapiens', years: 45000, text: 'Ranis and Zlatý kůň', stops: ['DNA from a bone', '45,000 years ago'] },
    { at: 'denny', years: 90000, text: 'Denny', stops: ['90,000 years ago'] },
    { at: 'nean', years: 120000, text: 'the Altai woman', stops: ['120,000 years ago'] },
    { at: 'deni', years: 65000, text: 'the finger bone', stops: ['120,000 years ago'] },
    { at: 'nean', years: 430000, text: 'Sima de los Huesos', stops: ['450,000 years ago'] },
];
const RING = { x: -0.4, y: 0.6, r: 3.3 };
/** How far each kind of step rocks from side to side, in radians. */
const SWAY = { gene: 0, fusion: 0, time: 0.12, bone: 0.12, side: 0.12, count: 0.12, align: 0.12, wall: 0.35, map: 0.35 };
const STEPS = [
    { kind: 'time', years: 0, name: 'Today', sub: 'one kind of human',
        lead: 'Neandertals were real people, and some of their DNA is in you. How can anyone know that from bones tens of thousands of years old? And why are they gone?',
        see: 'You are standing in the present, looking back in time. Each tube is a [[population]]: parents passing their DNA to children, generation after generation. The further away, the longer ago. '
            + 'Today only one tube of humans is left, ours, holding everyone alive. The orange tube is the chimpanzees, our closest living relatives.',
        why: 'Every living person belongs to one [[species]], Homo sapiens: we can all have children together, and any two of us differ at only about 1 DNA letter in 1,000. '
            + 'For most of the human story, though, we were not alone. Each ring ahead is a stop on the way back.',
        try: 'Drag to look around. Then, before flying back, see how DNA is read from a bone.' },
    { kind: 'bone', years: 45000, name: 'DNA from a bone', sub: 'how it is read',
        lead: 'Everything in this chapter starts with a few grams of bone or tooth, ground to powder.',
        see: 'On our tube, 45,000 years back: bones from Ranis in Germany and Zlatý kůň in Czechia, whose DNA you meet next. Below, what DNA looks like once it is out of a bone that old: not a long thread but a heap of short pieces, with worn ends.',
        whyTitle: 'How it is read',
        why: 'After death, DNA breaks into ever smaller pieces, and some of its letters wear: a C near the end of a piece often reads as a T. Cold, dry caves slow this down. '
            + 'The pieces are read as in "How a genome is read": each one is placed where it matches the [[reference genome]], and where several pieces overlap, the letter can be trusted. '
            + 'The wear is useful too: it shows a piece is truly old, and not from someone who handled the bone.',
        try: 'Guess first, then look at the pieces below.',
        ask: { question: 'How long is a typical piece of DNA read from a 45,000-year-old bone?', choices: [
                { label: 'About 50 letters', right: true, reply: 'Yes: usually a few dozen letters, sometimes fewer than 30. A chromosome is tens of millions of letters long, so a whole genome is put together from hundreds of millions of these pieces.' },
                { label: 'About 5,000 letters', reply: 'DNA taken from a living person is that long or longer. Ancient DNA comes already broken: usually a few dozen letters.' },
                { label: 'A whole chromosome', reply: 'Not even fresh DNA survives extraction that long. Ancient DNA is usually a few dozen letters a piece.' }
            ] },
        deeper: 'Most DNA in an old bone is not human at all, but from bacteria and fungi that lived in it after death; often well over 90%. Laboratories work in clean rooms, in full suits, and tag every piece they read, so that contamination can be measured. '
            + 'Reading the same stretch many times over is called coverage: the Altai Neandertal later in this chapter was read about 50 times over; Thorin, a late Neandertal from France, about once (1.3 times), enough to compare him with others but not to be sure of every letter.' },
    { kind: 'time', years: 45000, name: '45,000 years ago', sub: 'we meet them',
        see: 'Two more tubes run beside ours: the Neandertals (purple) and the Denisovans (blue). Neither survives today: no Neandertal remains are younger than about 40,000 years. '
            + 'The strands that cross into our tube are interbreeding: their DNA flowing into our ancestors.',
        why: 'The oldest modern human genomes from Europe, from Ranis and Zlatý kůň, already carry Neandertal DNA, from mixing a few thousand years before they lived. '
            + 'Today people whose families come from outside Africa carry about 2% Neandertal DNA, and people in Papua New Guinea and Australia also a few percent Denisovan. '
            + 'That our ancestors had children with them, whose descendants are alive today, is one of the strongest signs that they were human too.',
        try: 'Follow the strands from the purple and blue tubes into ours.',
        deeper: 'Ranis and Zlatý kůň: Sümer et al. 2024. Because their Neandertal ancestor lived only a few thousand years before them, their Neandertal pieces are long; yours are short, cut again in every generation since (How DNA changes, step 4). Neither group has descendants alive today.' },
    { kind: 'time', years: 90000, name: '90,000 years ago', sub: 'a child of both',
        lead: 'Guess first: what would the DNA of a child with a Neandertal mother and a Denisovan father look like?',
        see: 'The short strand between the purple and the blue tube is one person: Denny, a girl who lived about 90,000 years ago.',
        why: 'She is known from a single fragment of bone from Denisova Cave in Siberia, too broken to tell what kind of human it came from. Her DNA told: for almost every chromosome, one copy is Neandertal and the other Denisovan. '
            + 'That only happens in a first-generation child: one copy from each parent, before any shuffling in later generations.',
        try: 'Make your guess, then drag sideways to see the strand cross from one tube to the other.',
        ask: { question: 'Her mother was a Neandertal and her father a Denisovan. What does her DNA look like?', choices: [
                { label: 'Neandertal pieces scattered through', reply: 'That is what a grandchild would look like, after the copies are shuffled once more. A child gets one whole copy of every chromosome from each parent.' },
                { label: 'One copy Neandertal, one Denisovan', right: true, reply: 'Yes, on almost every chromosome: one copy from her Neandertal mother, the other from her Denisovan father. That is how scientists knew she was their daughter, not a later descendant.' },
                { label: 'Mostly like her mother', reply: 'Each parent gives one copy of every chromosome, so both count equally.' }
            ] },
        deeper: 'Slon et al. 2018. Her father\'s Denisovan family also carried some Neandertal DNA from further back: the two groups met more than once.' },
    { kind: 'time', years: 120000, name: '120,000 years ago', sub: 'the Altai woman',
        see: 'On the purple tube: the Neandertal woman whose genome you will read in this chapter. On the blue tube, a little nearer to today, the finger bone of a Denisovan girl.',
        why: 'Both were found in Denisova Cave in the Altai Mountains of Siberia, where the cold helped their DNA survive. The finger bone, smaller than a fingernail, held enough DNA to read a whole genome. '
            + 'It revealed the Denisovans: a group of humans no one had known from their bones.',
        try: 'Next, fly back to where the purple and blue tubes meet.',
        deeper: 'The finger bone: Reich et al. 2010 and Meyer et al. 2012. The Altai Neandertal, read from a toe bone: Prüfer et al. 2014. Both genomes come from the Max Planck Institute for Evolutionary Anthropology in Leipzig.' },
    { kind: 'time', years: 450000, name: '450,000 years ago', sub: 'two groups part',
        see: 'Here the purple and blue tubes come together. Before this, Neandertals and Denisovans were one population.',
        why: 'In Sima de los Huesos, a pit deep in a cave in Spain, lie the bones of people who lived about 430,000 years ago. Their DNA, among the oldest human DNA ever read, already puts them on the Neandertal side. '
            + 'So the two groups had parted by then.',
        try: 'Find the Sima de los Huesos people just after the split.',
        deeper: 'Sima de los Huesos: Meyer et al. 2016. Genome comparisons put the split at roughly 380,000 to 470,000 years ago (Prüfer et al. 2014).' },
    { kind: 'time', years: 650000, name: '650,000 years ago', sub: 'our line parts from theirs',
        see: 'Further back, their shared tube joins ours. Before this point, one population was the ancestor of the Neandertals, the Denisovans and us.',
        whyTitle: 'Were they human?',
        why: 'Three things say yes. They had children with our ancestors, whose descendants are alive today. Neandertals walked upright, made fine tools and had brains as large as ours. '
            + 'And their DNA differs from ours far less than a chimpanzee\'s does: our lines parted only around 600,000 years ago, the chimpanzees about ten times longer ago.',
        try: 'Keep going: the chimpanzees are much further back.',
        deeper: 'Scientists group close species into a genus; ours is Homo, and Neandertals and Denisovans belong to it too. Whether they were separate species or groups within ours is argued over; their DNA shows they were close enough to have children with us. '
            + 'Denisovans are known mostly from DNA and a few teeth and jaw bones. The split from our line: about 550,000 to 765,000 years ago (Prüfer et al. 2014).' },
    { kind: 'time', years: 6.5e6, name: '6.5 million years ago', sub: 'chimpanzees',
        see: 'At the far end, the chimpanzee tube joins ours. This shared ancestor lived about 6 to 7 million years ago, and was neither a chimpanzee nor a human.',
        why: 'Everything human, from walking upright to Neandertals, Denisovans and us, happened on our side of this split.',
        try: 'Now turn the whole family sideways.',
        deeper: 'The date is a published estimate with wide margins, from fossils and from counting differences between genomes ("Differences as a clock", in How DNA changes).' },
    { kind: 'side', years: 0, name: 'The whole family', sub: 'seen from the side',
        see: 'The same tubes, turned sideways. Time now runs from long ago on the left to today on the right, and the whole family fits in one view.',
        why: 'Time is squeezed so that recent events fit: each ring to the left is further back than the last, and the jumps grow. Seen this way, the tubes become a family tree, worked out from genomes. '
            + 'The dates are published estimates with wide margins.',
        try: 'Drag to turn the tree back towards you, and watch it become tubes again.' },
    { kind: 'side', years: 0, name: 'Why did they vanish?', sub: 'what DNA can tell',
        lead: 'No Neandertal or Denisovan remains are younger than about 40,000 years. Why they vanished is still argued over. DNA cannot settle it, but it can test some of the ideas.',
        see: 'The whole family again. The purple and blue tubes fade out around 40,000 years ago; ours goes on.',
        whyTitle: 'The ideas, and what DNA says',
        why: 'They were absorbed into us: partly. Their DNA lives on in billions of people, but as about 2% of each, and their way of life and their build did vanish. '
            + 'They lived in small, cut-off groups: their genomes show it. The parents of the Altai woman were closely related, and other late Neandertals lived in groups so small that the two copies of their chromosomes match for long stretches. You will see this at the end of the chapter. '
            + 'Competing with our ancestors, a colder climate, a way of life that turned inward: these are tested with bones, tools and ice more than with DNA.',
        try: 'Keep the question in mind. Next, a test you can run yourself, on a bigger question.',
        deeper: 'Traffic mostly one way: the earliest modern humans in Europe all carry Neandertal DNA, but the late Neandertals read so far carry little or none of ours. Older Neandertals, the Altai woman among them, do carry some DNA from modern humans who met them perhaps 100,000 years before. '
            + 'Thorin, a man who lived in Grotte Mandrin in France between about 50,000 and 42,000 years ago, belonged to a group cut off from other Neandertals for tens of thousands of years (Slimak et al. 2024). '
            + 'Eleven Neandertals from caves in Siberia lived in communities of perhaps 10 to 20 people (Skov et al. 2022).' },
    { kind: 'count', name: 'One pair short', sub: 'guess first',
        lead: 'Before the Neandertals\' own letters, a bigger question the same tools can answer: do we really share an ancestor with chimpanzees? Here is a test you can run yourself.',
        see: 'Your chromosomes: 23 pairs, drawn to scale from the human [[reference genome]]. They are numbered roughly from longest to shortest, with the X last. Chimpanzees, gorillas and orangutans each have 24 pairs. The empty place on the right is their extra pair.',
        whyTitle: 'Make a guess',
        why: 'If chimpanzees and humans come from one ancestor, the number of pairs must have changed on one side. You do not have to believe that to test it. '
            + 'Each explanation predicts something different that we can look for in the DNA. Before you look, pick the one you expect.',
        try: 'Pick a guess, then go on to check it.' },
    { kind: 'align', name: 'Line them up', sub: 'chimpanzee DNA on ours',
        see: 'The same chromosomes, now coloured by which chimpanzee chromosome matches each stretch of a million letters. Grey means the chimpanzee chromosome with the same number. Chimpanzee chromosomes 2A and 2B have their own colours.',
        why: 'A computer slid every stretch of chimpanzee DNA along ours to find where it fits best, the way the short pieces from a bone are placed. Nothing was arranged by hand to fit a story. '
            + 'White gaps are stretches that could not be matched, mostly the repetitive middles and ends of chromosomes.',
        deeper: 'The alignment is published by the UCSC Genome Browser: the chimpanzee genome panTro6 lined up on the human reference hg19.',
        try: 'Find the one chromosome with two colours. Where the colour changes is where a join would have to be.' },
    { kind: 'fusion', name: 'The join', sub: 'tips in the middle',
        see: 'The real letters of your chromosome 2, read from the human reference genome where the colour changed, about 113.6 million letters along. The top half comes before the join, the bottom half after it. '
            + 'Every chromosome ends in a tip made of the same six letters repeated: TTAGGG, which reads CCCTAA from the other side. Those words are coloured here; a paler colour means one letter is different.',
        whyTitle: 'What it means',
        why: 'Two tips, facing each other, in the middle of a chromosome. This is what two chromosomes joined end to end should leave behind. It was predicted, and then found, in 1991 (IJdo et al.). The repeats are worn, with many letters changed, as old copies are. '
            + 'Later work found a second, silenced chromosome centre further along chromosome 2, where the centre of chimpanzee 2B lines up (Avarello et al. 1992). '
            + 'What else could explain it? A chromosome 2 made on its own would have no reason to carry tips in its middle, or to match two chimpanzee chromosomes end to end. A shared ancestor predicted both before anyone looked.',
        try: 'Read across the join: TTAGGG on one side, CCCTAA on the other, like two tips pressed together. Then count them yourself below.' },
    { kind: 'wall', name: 'Ten thousand letters', sub: 'how close',
        see: 'Ten thousand DNA letters, compared between your genome and someone else\'s. Each bar is one letter. The tall coloured ones are where the two differ.',
        why: 'Most of the genome is the same in everyone, so counting differences is the clearest way to measure how close two genomes are. '
            + 'The Neandertal and Denisovan numbers are measured here, from their own genomes, over every letter that could be read with confidence. A difference on only one of their two copies counts as a half. '
            + 'The numbers for another person and for a chimpanzee are published averages for now. Where each bar stands is random; only how many there are is real.',
        try: 'Compare a Neandertal with another living person, then with a chimpanzee.' },
    { kind: 'gene', name: 'Gene by gene', sub: 'the same gene in her',
        see: 'One gene, read in you and in your ancient relatives: a Neandertal woman who lived in the Altai mountains roughly 120,000 years ago and, wherever her DNA has finished downloading, a Denisovan girl from the same cave. Three letters name each building block, as in the first chapter. A raised letter is a difference; a grey letter could not be read.',
        why: '',
        try: 'Switch between the genes. Which result would you have guessed?' },
    { kind: 'map', name: 'Where she differs', sub: 'her whole genome',
        see: 'All of her chromosomes, side by side, each cut into stretches of a million letters. The taller the bar, the more she differs from the human reference genome in that stretch. Pick one chromosome to see it ten times closer, in stretches of 100,000 letters.',
        why: 'The differences are not spread evenly. Some of that is chance, some is that DNA changes faster in some places than others, and some is history: where living people inherited DNA from Neandertals, the reference genome itself looks Neandertal and the bar drops. '
            + 'Gaps are stretches that cannot be read reliably from ancient DNA, such as the repetitive middles of chromosomes.',
        try: 'Drag to look along the chromosomes, and find the tallest bar. Then pick a chromosome, and switch between the Neandertal and the Denisovan.' },
];
const GENES = [
    { name: 'FOXP2', codon: 303, title: 'FOXP2, needed to learn speech',
        text: 'People with a broken copy of FOXP2 struggle to make the fast mouth movements of speech. Two of its building blocks, number 303 and number 325, differ between humans and chimpanzees, '
            + 'and were once thought to be part of what made language ours alone. The Neandertal has the human version of both. Here is block 303.' },
    { name: 'APOE', codon: 130, title: 'APOE, which carries fats in the blood and brain',
        text: 'This spot has two common versions in people today. Arg here makes APOE4, the strongest known inherited risk for Alzheimer\'s disease; the reference genome has Cys, the commoner APOE3. '
            + 'The Neandertal and the Denisovan both have Arg, the older version, also found in chimpanzees. Doctors call this block 112, because the first 18 blocks are cut off the finished protein.' },
    { name: 'SLC24A5', codon: 111, title: 'SLC24A5, which helps colour the skin',
        text: 'At block 111 most people in Europe carry Thr, which makes skin lighter, while most people in Africa and East Asia carry Ala. The reference genome has Thr. '
            + 'The Neandertal and the Denisovan both have Ala: the lighter-skin version spread later, among modern humans, and did not come from either of them.' },
    { name: 'MC1R', codon: 265, title: 'MC1R, which helps set hair and skin colour',
        text: 'The Neandertal differs from the reference genome at block 265, with Ile in place of Val; the Denisovan does not. '
            + 'Whether that changed her hair or skin is not known. Genes do not come with labels: most differences have no known effect, and finding out takes experiments.' },
    { name: 'HBB', codon: 7, title: 'HBB, the sickle-cell gene from the first chapter',
        text: 'Most of these letters cannot be read with confidence in her genome. HBB looks so like its neighbouring genes that short fragments of ancient DNA cannot be placed on it for certain, so they were left out. '
            + 'Grey means unknown, not missing. Knowing what you do not know is part of the science.' },
];
// The chromosome story: what each guess predicts.
const GUESSES = [
    { label: 'One pair was lost', reply: 'Then a whole chimpanzee chromosome would have nothing to match in us: its genes would be missing from our DNA. Line them up and look for a chimpanzee chromosome left over.' },
    { label: 'Two joined into one', reply: 'Then one of our chromosomes would match two of theirs, end to end, and the place where they joined would still carry chromosome tips in its middle. Line them up and look for one chromosome with two colours.' },
    { label: 'One split in two in the apes', reply: 'That also turns 23 into 24, and it predicts the same first thing: one of ours matching two of theirs. The tips tell the two apart: a join leaves old tips inside our chromosome; a split does not. Line them up, then look at the middle.' },
    { label: 'They were made separately', reply: 'Then there is no reason for our chromosomes to match a chimpanzee\'s piece for piece at all, and no reason for chromosome tips in the middle of one of ours. Line them up and see.' },
];
/** Generations in a span of years, at about 25 years each, rounded to two figures. */
export function generations(years) {
    const g = years / 25, unit = Math.pow(10, Math.max(0, Math.floor(Math.log10(Math.max(1, g))) - 1));
    return Math.round(g / unit) * unit;
}
// A sketch for "DNA from a bone": the first 48 letters of HBB, and short pieces placed where they match.
// [first letter, length]; a C at the start of a piece reads as T, a G at the end as A (the wear typical of old DNA).
const BONE_REF = 'ATGGTGCACCTGACTCCTGAGGAGAAGTCTGCCGTTACTGCCCTGTGG';
const BONE_PIECES = [[0, 15], [6, 14], [12, 13], [18, 16], [28, 12], [33, 15], [2, 11], [21, 10], [38, 10]];
/** The pieces laid out in rows so none overlap, with each one's letters and which of them are worn. */
export function boneRows(ref, pieces) {
    const rows = [], ends = [];
    for (const [at, len] of [...pieces].sort((a, b) => a[0] - b[0])) {
        let r = ends.findIndex((e) => e < at);
        if (r < 0) {
            r = rows.length;
            rows.push([]);
            ends.push(-1);
        }
        let letters = ref.slice(at, at + len);
        const worn = [];
        if (letters.startsWith('C')) {
            letters = `T${letters.slice(1)}`;
            worn.push(0);
        }
        if (letters.endsWith('G')) {
            letters = `${letters.slice(0, -1)}A`;
            worn.push(len - 1);
        }
        rows[r]?.push({ at, letters, worn });
        ends[r] = at + len;
    }
    return rows;
}
function boneFigure() {
    const W = 14, H = 20, rows = boneRows(BONE_REF, BONE_PIECES), top = 24, width = BONE_REF.length * W + 8;
    const g = svg('svg', { viewBox: `0 0 ${width} ${top + (rows.length + 1) * H + 28}`, class: 'readsvg bone', role: 'img', 'aria-label': `${BONE_PIECES.length} short pieces of DNA, each placed under the stretch of the reference genome it matches. A few letters at their ends are worn.` });
    const letter = (x, y, ch, cls) => svg('text', { x: x * W + 4 + W / 2, y, class: cls, 'text-anchor': 'middle' }, ch);
    g.append(svg('text', { x: 4, y: 12, class: 'lab' }, 'the reference genome: the first letters of HBB'));
    for (let i = 0; i < BONE_REF.length; i++)
        g.append(letter(i, top + 12, BONE_REF.charAt(i), 'base'));
    rows.forEach((row, r) => {
        for (const p of row) {
            const y = top + (r + 1) * H + 12;
            g.append(svg('rect', { x: p.at * W + 4, y: y - 13, width: p.letters.length * W, height: 17, rx: 3, class: 'piece' }));
            for (let k = 0; k < p.letters.length; k++)
                g.append(letter(p.at + k, y, p.letters.charAt(k), p.worn.includes(k) ? 'base worn' : 'base'));
        }
    });
    g.append(svg('text', { x: 4, y: top + (rows.length + 1) * H + 20, class: 'lab muted' }, 'pieces read from a bone, each placed where it matches'));
    g.prepend(svgTitle('Short pieces of ancient DNA lined up on the reference genome'));
    return el('figure', { class: 'readfig bonefig' }, g, el('figcaption', { class: 'hint' }, 'A sketch, not real reads: the letters of HBB are real, the pieces are drawn by hand. Red: a worn letter, where a C now reads as T (or, at the other end, a G as A).'));
}
const CHROMS = [...Array.from({ length: 22 }, (_, i) => String(i + 1)), 'X'];
const JOIN = 113602928; // GRCh38 chromosome 2: the first letter after the join (counting from 0); found by scanning for the facing repeats
const CHR2_LENGTH = 242193529;
// Published figures used until our own present-day and chimpanzee data are processed.
const PUBLISHED = { person: 1.0, chimp: 12 };
const WHOS = ['person', 'Altai', 'Denisova', 'chimp'];
const CAM_KEYS = ['W', 'cx', 'cy', 'cz', 'yaw', 'pitch', 'front'];
export function showRelatives(view, params) {
    const canvas = el('canvas', { class: 'helix', tabindex: '0', role: 'img' });
    const over = el('canvas', { class: 'helixover', 'aria-hidden': 'true' });
    const where = el('p', { class: 'where', 'aria-live': 'polite' });
    const panel = el('section', { class: 'step', 'aria-live': 'polite' });
    const rail = el('div', { class: 'rail' }), nav = el('span', { class: 'stepnav' });
    const btn = (label, title, fn, cls = null) => el('button', { type: 'button', title, class: cls, onclick: fn }, label);
    put(view, el('section', { class: 'intro tight' }, el('h1', {}, 'Meet the relatives'), el('p', {}, 'Neandertals and Denisovans were real people, and some of their DNA lives on in you. How can anyone read DNA from a bone tens of thousands of years old, how close were they to us, and why are they gone?')), el('div', { class: 'stage long' }, rail, el('div', { class: 'trackwrap' }, el('div', { class: 'controls' }, where, nav), el('div', { class: 'helixwrap journey' }, canvas, over))), panel);
    const stage = (() => { try {
        return createStage(canvas);
    }
    catch (e) {
        console.warn(e);
        return null;
    } })();
    const g2 = over.getContext('2d');
    if (!stage || !g2) {
        put(panel, el('p', { class: 'warn' }, 'This chapter needs WebGL2, which this browser does not offer.'));
        return null;
    }
    const gl3 = stage, ctx = g2; // checked above; named again so functions declared below see the narrowed types
    const ink = css('--ink'), INK = hex(ink), STAIN = hex(css('--stain')), MUTED = hex('#c9d3cc');
    const BASE = { A: hex(css('--A')), C: hex(css('--C')), G: hex(css('--G')), T: hex(css('--T')), '?': MUTED };
    const AA_COL = { oily: hex('#c98a00'), watery: hex('#1f9d55'), plus: hex('#2466d6'), minus: hex('#d63a3a'), special: hex('#5c6f66') };
    const WHO = {
        person: { label: 'Another person', colour: hex('#5c6f66') },
        Altai: { label: 'A Neandertal', colour: STAIN },
        Denisova: { label: 'A Denisovan', colour: hex(css('--C')) },
        chimp: { label: 'A chimpanzee', colour: hex('#c98a00') },
    };
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const asked = Number(params.get('step'));
    let step = Math.min(STEPS.length - 1, Math.max(0, (Number.isFinite(asked) && asked !== 0 ? asked : 1) - 1));
    let who = 'Altai', rise = 1, geneIx = 0, enter = 1;
    let guess = null;
    const chromParam = params.get('chrom');
    let mapWho = params.get('who') === 'Denisova' ? 'Denisova' : 'Altai', mapChrom = chromParam !== null && chromParam !== '' ? chromParam : null;
    const still = params.has('still');
    if (params.has('gene'))
        geneIx = Math.max(0, GENES.findIndex((g) => g.name === params.get('gene'))); // for screenshots: skip the entrance animations
    let pitch = 0, yaw = 0, clock = 0, last = 0, raf = 0, dirty = true, drag = null;
    const cam = { W: 11, cx: 0, cy: 0, cz: 0, yaw: 0, pitch: 0.3, front: 60 };
    const kindNow = () => nth(STEPS, step).kind;
    const geneNow = () => nth(GENES, geneIx);
    // ----- data -----
    let genome = null;
    const genes = new Map();
    void data.optionalJson('archaic/genome.json', genomeSchema).then((g) => { genome = g; dirty = true; if (kindNow() === 'wall' || kindNow() === 'map')
        showStep(step); });
    // Which chimpanzee chromosome matches each million letters of ours (`evo build synteny`), and the letters at the join.
    let synteny;
    void data.optionalJson('chimp/synteny.json', syntenySchema).then((d) => { synteny = d; dirty = true; if (kindNow() === 'count' || kindNow() === 'align')
        showStep(step); });
    let joinSeq;
    function loadJoin() {
        if (joinSeq !== undefined)
            return;
        joinSeq = null;
        void data.seq('human', '2', JOIN - 120, JOIN + 120).then((t) => { joinSeq = t.length === 240 ? t : false; }, (e) => { console.warn(e); joinSeq = false; })
            .finally(() => { dirty = true; if (kindNow() === 'fusion')
            showStep(step); });
    }
    // Window counts at several zoom levels, read in small pieces from a Zarr store (see rust/evo/src/archaic.rs).
    const STORE = 'data/archaic/archaic.zarr';
    let store = null;
    const tracks = new Map();
    zarr.attributes(STORE).then((a) => {
        const e = a['evogenome'];
        store = e == null ? null : parse(storeSchema, e, `${STORE} attributes`);
        dirty = true;
        if (kindNow() === 'map')
            showStep(step);
    }).catch((e) => { console.warn(e); });
    /** One individual's counts along one chromosome at one window size: Uint32Array, undefined while loading, null if missing. */
    function track(s, k, chrom, size) {
        const key = `${k}|${chrom}|${String(size)}`;
        if (!tracks.has(key)) {
            tracks.set(key, undefined);
            const i = s.individuals.indexOf(k), level = s.levels.find((l) => l.window === size);
            if (i < 0 || !level) {
                tracks.set(key, null);
                return null;
            }
            void zarr.open(`${STORE}/${chrom}/${level.path}`)
                .then((a) => zarr.read(a, [i, 0, 0], [i + 1, a.shape[1] ?? 0, 3]))
                .then(({ data: d }) => { tracks.set(key, d); }, (e) => { console.warn(e); tracks.set(key, null); })
                .finally(() => { dirty = true; });
        }
        return tracks.get(key);
    }
    async function loadGene(g) {
        const had = genes.get(g.name);
        if (had !== undefined)
            return had;
        const found = await data.findGene('human', g.name);
        const [coding, altai, deni] = await Promise.all([
            found ? data.readCoding('human', found.chrom, found.gene) : null,
            data.optionalJson(`archaic/Altai/${g.name}.json`, data.archaicGeneSchema), data.optionalJson(`archaic/Denisova/${g.name}.json`, data.archaicGeneSchema)
        ]);
        const rows = altai ? [['Altai Neandertal', altai]] : [];
        if (deni)
            rows.push(['Denisovan', deni]);
        const v = found && coding && altai ? { coding, rows, strand: found.gene.st } : null;
        genes.set(g.name, v);
        return v;
    }
    // ----- rail and steps -----
    const pin = el('div', { class: 'pin' });
    rail.append(el('div', { class: 'railtitle' }, 'Meet the relatives'), el('div', { class: 'railbody' }, pin, STEPS.map((s, i) => el('button', {
        type: 'button', class: 'mark', style: `top:${(i / (STEPS.length - 1)) * 100}%`, onclick: () => { showStep(i); },
    }, el('b', {}, s.name), el('span', {}, s.sub)))));
    function rate(k) {
        if (k === 'person' || k === 'chimp')
            return { v: PUBLISHED[k], how: 'published average' };
        const g = genome?.individuals[k];
        if (!g)
            return null;
        const part = g.chromosomes_done < 23 ? `, measured on ${g.chromosomes_done} of 23 chromosomes so far` : ', measured on all 23 chromosomes';
        return { v: g.per_1000_vs_reference, how: `measured here from ${fmt(g.confident_letters)} letters${part}` };
    }
    function caption(s) {
        switch (s.kind) {
            case 'time':
            case 'bone': return s.years !== 0 ? `${s.kind === 'bone' ? '45,000 years ago' : s.name}, about ${fmt(generations(s.years))} generations back. Today is to the right; further back is to the left.` : 'Today, on the right. The further left, the longer ago.';
            case 'side': return 'Long ago on the left, today on the right. Each ring is a stop on the way back.';
            case 'count': return 'One pair of rods per pair of chromosomes; height is length.';
            case 'align': return 'Colour shows which chimpanzee chromosome matches each million letters.';
            case 'fusion': return 'Chromosome 2 at the top; below, 240 of its letters around the join.';
            case 'wall': return 'One bar per DNA letter: 100 rows of 100.';
            case 'gene': return 'Three letters per building block, as in the first chapter.';
            case 'map': return mapChrom !== null ? `Chromosome ${mapChrom}: one bar per 100,000 letters; height is differences per 1,000 letters.` : 'One bar per million letters; height is differences per 1,000 letters.';
        }
    }
    function camera(s) {
        const rowsShown = 2 + ((genes.get(geneNow().name)?.rows.length ?? 0) > 1 ? 1 : 0);
        const flat = { cz: 0, yaw: 0, front: 60 };
        switch (s.kind) {
            case 'time':
            case 'bone': {
                // Time stops: a three-quarter view from the side, past to the left, centred on the populations alive then.
                const alive = LINE_IDS.flatMap((id) => { const p = lineAt(id, s.years); return p ? [p] : []; });
                const mid = (j) => alive.reduce((t, q) => t + q[j], 0) / (alive.length > 0 ? alive.length : 1);
                return { W: 13, cx: mid(0), cy: mid(1), cz: -D(s.years) - 1.0, yaw: Math.PI / 2 - 0.42, pitch: 0.2, front: 60 };
            }
            case 'side': return { W: 23, cx: 0.2, cy: 0.4, cz: -D(9e6) / 2, yaw: Math.PI / 2 - 0.22, pitch: 0.18, front: 60 };
            case 'count':
            case 'align': return { W: 19.5, cx: 0, cy: 3.5, pitch: 0.12, ...flat };
            case 'fusion': return { W: 16.5, cx: 0, cy: 0.9, pitch: 0, ...flat };
            case 'wall': return { W: 13, cx: 0, cy: 0.5, pitch: 0.95, ...flat };
            case 'gene': return { W: rowsShown > 2 ? 14 : 10.8, cx: 0, cy: 1.0 - (rowsShown - 1) * 1.55, pitch: 0, ...flat };
            case 'map': return mapChrom !== null ? { W: 19, cx: 0, cy: 3.0, pitch: 0.3, ...flat } : { W: 21, cx: 0, cy: 0.8, pitch: 0.75, ...flat };
        }
    }
    function showStep(i) {
        step = i;
        enter = calm || still ? 1 : 0;
        dirty = true;
        const s = nth(STEPS, i);
        const extraParams = s.kind === 'gene' ? `&gene=${geneNow().name}` : s.kind === 'map' ? `${mapWho === 'Altai' ? '' : `&who=${mapWho}`}${mapChrom !== null ? `&chrom=${mapChrom}` : ''}` : '';
        history.replaceState(null, '', `#/relatives?step=${i + 1}${extraParams}`);
        remember('relatives', i, STEPS.length, s.name);
        pin.style.top = `${(i / (STEPS.length - 1)) * 100}%`;
        canvas.setAttribute('aria-label', `3D model, step ${i + 1} of ${STEPS.length}: ${s.name}. ${plain(s.see)}`);
        let extra = s.ask ? ask(s.ask.question, s.ask.choices) : null, why = s.why;
        if (s.kind === 'bone')
            extra = [extra, boneFigure()];
        if (s.kind === 'wall') {
            const counts = el('p', { class: 'hint', 'aria-live': 'polite' });
            const say = () => { const r = rate(who); counts.textContent = r ? `${WHO[who].label}: ${fmt(Math.round(r.v * 10))} of these 10,000 letters differ from yours (${r.v.toFixed(2)} per 1,000; ${r.how}).` : 'The measured numbers are still being prepared.'; };
            const box = el('div', {});
            box.append(el('p', { class: 'pairbuttons whobuttons' }, WHOS.map((k) => btn(WHO[k].label, `Compare with ${WHO[k].label.toLowerCase()}`, () => {
                who = k;
                rise = 0;
                dirty = true;
                say();
                box.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.textContent === WHO[k].label));
            }, k === who ? 'on' : null))), counts);
            extra = box;
            say();
        }
        if (s.kind === 'gene') {
            const g = geneNow();
            why = g.text;
            extra = el('p', { class: 'pairbuttons whobuttons' }, GENES.map((x, k) => btn(x.name, x.title, () => { geneIx = k; showStep(i); }, k === geneIx ? 'on' : null)));
            if (!genes.has(g.name))
                loadGene(g).then(() => { if (step === i)
                    showStep(i); }).catch((e) => { console.warn(e); });
        }
        if (s.kind === 'count') {
            const reply = el('p', { class: 'hint', 'aria-live': 'polite' }, guess == null ? '' : nth(GUESSES, guess).reply);
            extra = el('div', {}, el('p', { class: 'pairbuttons whobuttons' }, GUESSES.map((g, k) => btn(g.label, 'Pick this guess', () => { guess = k; showStep(i); }, k === guess ? 'on' : null))), reply);
        }
        if (s.kind === 'align') {
            const syn = synteny, c2 = syn?.chromosomes['2'];
            if (syn && c2) {
                const t = c2.totals, all = Object.values(t).reduce((a, b) => a + b, 0), pc = (k) => Math.round((100 * (t[k] ?? 0)) / all);
                const same = CHROMS.flatMap((c) => { const u = c !== '2' ? syn.chromosomes[c]?.totals : undefined; return u ? [(u[c] ?? 0) / Object.values(u).reduce((a, b) => a + b, 0)] : []; });
                why = `${why} Of the letters on our chromosome 2 that match anywhere, ${pc('2A')}% match chimpanzee 2A and ${pc('2B')}% match 2B, one after the other. `
                    + `On the other ${same.length} chromosomes, at least ${Math.floor(100 * Math.min(...same))}% match the chimpanzee chromosome with the same number. No chimpanzee chromosome is left over.`;
            }
            if (guess != null)
                why = `${why} You guessed: ${nth(GUESSES, guess).label.toLowerCase()}.`;
        }
        if (s.kind === 'fusion') {
            loadJoin();
            const words = (t, w) => { let exact = 0, near = 0; for (let k = 0; k + 6 <= t.length; k++) {
                const d = mismatches(t, k, w);
                if (d === 0)
                    exact++;
                else if (d === 1)
                    near++;
            } return [exact, near]; };
            const sq = joinSeq;
            extra = el('p', { class: 'hint' }, typeof sq === 'string' ? (() => {
                const a = sq.slice(0, 120), b = sq.slice(120);
                const [aT, aTn] = words(a, 'TTAGGG'), [aC, aCn] = words(a, 'CCCTAA'), [bT, bTn] = words(b, 'TTAGGG'), [bC, bCn] = words(b, 'CCCTAA');
                return `Counted in these letters. Before the join: TTAGGG ${aT} times, plus ${aTn} one letter off; CCCTAA ${aC} times, plus ${aCn}. `
                    + `After it: TTAGGG ${bT} times, plus ${bTn}; CCCTAA ${bC} times, plus ${bCn}. Letters ${fmt(JOIN - 120 + 1)} to ${fmt(JOIN + 120)} of chromosome 2, human reference genome GRCh38.`;
            })() : sq === false ? 'The letters could not be read.' : 'Reading the letters…');
        }
        if (s.kind === 'map') {
            const a = genome?.individuals[mapWho];
            if (a && mapWho === 'Altai') {
                why = `${why} Across the ${fmt(a.confident_letters)} letters that could be read, she differs from the reference at ${a.per_1000_vs_reference.toFixed(2)} in every 1,000. `
                    + `Her own two copies differ at only ${a.own_copies_differ_per_1000.toFixed(2)} in 1,000, one of the lowest values ever measured: her parents were closely related.`;
            }
            else if (a) {
                why = `${why} The Denisovan girl differs from the reference at ${a.per_1000_vs_reference.toFixed(2)} in every 1,000 of the ${fmt(a.confident_letters)} letters that could be read, `
                    + `measured on the ${a.chromosomes_done} of 23 chromosomes downloaded so far.`;
            }
            const have = store?.present[mapWho] ?? [];
            if (mapChrom !== null && store && !have.includes(mapChrom))
                mapChrom = null;
            const pick = (label, title, on, fn) => btn(label, title, fn, on ? 'on' : null);
            const archaics = ['Altai', 'Denisova'];
            extra = el('div', {}, el('p', { class: 'pairbuttons whobuttons' }, archaics.filter((k) => store?.present[k]).map((k) => pick(WHO[k].label, `Show ${WHO[k].label.toLowerCase()}`, k === mapWho, () => { mapWho = k; enter = calm ? 1 : 0; showStep(i); }))), store ? el('p', { class: 'pairbuttons whobuttons chromchips' }, pick('All', 'All chromosomes', mapChrom === null, () => { mapChrom = null; enter = calm ? 1 : 0; showStep(i); }), have.map((c) => pick(c, `Chromosome ${c}, closer`, c === mapChrom, () => { mapChrom = c; enter = calm ? 1 : 0; showStep(i); }))) : null);
        }
        const before = STEPS[i - 1], after = STEPS[i + 1];
        put(panel, el('p', { class: 'count' }, `Step ${i + 1} of ${STEPS.length}`), el('h2', {}, s.kind === 'gene' ? geneNow().title : s.name), s.kind === 'time' && s.years === 45000 ? el('a', { href: traceDNA }, 'Find an inherited stretch on chromosome 11 →') : null, guide({ lead: s.lead, see: s.see, why, whyTitle: s.whyTitle ?? (s.kind === 'time' ? 'How we know' : 'Why it is drawn this way'), try: [rich(s.try), extra], deeper: s.deeper, paired: true }), i === STEPS.length - 1 ? el('div', { class: 'genecard onward' }, el('h3', {}, 'Where the data comes from'), el('p', {}, 'Neandertal and Denisovan genotypes: Max Planck Institute for Evolutionary Anthropology (Prüfer et al. 2014 and 2017; Meyer et al. 2012), compared against the human reference genome GRCh37. '
            + 'Dates and the 31,000 changes shared by all living people are from the published studies. Chimpanzee chromosomes: the UCSC Genome Browser alignment of the chimpanzee genome panTro6 to human hg19. Letters at the join: human reference genome GRCh38 (NCBI RefSeq). Prototype: the text has not been reviewed by a biologist.'), el('p', {}, el('a', { href: '#/human/7/gene/FOXP2' }, 'Read FOXP2 yourself'))) : null, i === STEPS.length - 1 ? recap('What to remember', [
            'DNA from a bone comes in short, worn pieces, read and placed on a reference genome like any other.',
            'Neandertals and Denisovans were human: they had children with our ancestors, and about 2% of the DNA of people whose families come from outside Africa is Neandertal.',
            'Your chromosome 2 is two ape chromosomes joined end to end, with the old tips still in its middle.',
            'Small groups leave a mark in DNA: the Altai woman\'s two copies of each chromosome are unusually alike, because her parents were closely related.',
        ], [{ href: '#/kin', label: 'Next chapter: Three kinds of human' }, { href: '#/', label: 'All chapters' }]) : null);
        put(nav, before ? btn('Back', `Back to: ${before.name}`, () => { showStep(i - 1); }) : null, after ? btn(`Next: ${after.name}`, 'Next step', () => { showStep(i + 1); }, 'go') : null);
        Object.assign(target, camera(s));
        yaw = 0;
        pitch = 0;
        if (calm)
            Object.assign(cam, target);
        where.textContent = caption(s);
    }
    const target = { ...cam };
    // ----- scenes -----
    const CHIMP = hex('#c98a00'), DEN = WHO.Denisova.colour;
    const mixc = (a, b, t = 0.5) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const WHITE = [1, 1, 1];
    const LINE_COL = { deep: MUTED, chimp: CHIMP, early: INK, sapiens: INK, archaic: null, nean: STAIN, deni: DEN };
    const lineCol = (id) => LINE_COL[id] ?? mixc(STAIN, DEN);
    /** Where a line is at a given time, or null if it does not exist then. */
    function lineAt(id, years) {
        const pts = LINES[id].pts, oldest = pts[0], newest = pts.at(-1);
        if (!oldest || !newest || years > oldest[2] || years < newest[2])
            return null;
        for (let k = 1; k < pts.length; k++) {
            const a = nth(pts, k - 1), b = nth(pts, k);
            if (years <= a[2] && years >= b[2]) {
                const span = D(a[2]) - D(b[2]), t = (D(a[2]) - D(years)) / (span !== 0 ? span : 1);
                return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), -D(years)];
            }
        }
        /* c8 ignore next 2: unreachable (with its closing brace); the range check above means some segment always holds the year */
        return null;
    }
    function strandPath(st, k, n) {
        const a = lineAt(st.from, st.fy), b = lineAt(st.to, st.ty), t = k / n, up = Math.sin(t * Math.PI) * st.lift;
        if (!a || !b)
            return null;
        return [lerp(a[0], b[0], t), lerp(a[1], b[1], t) + up, lerp(a[2], b[2], t)];
    }
    function timeScene(out, labels, a, side) {
        const s = nth(STEPS, step), here = s.kind === 'time' || s.kind === 'bone' ? s.years : null;
        const rod = (p, q, r, c) => { if (p && q)
            out.rods.push(p[0], p[1], p[2], q[0], q[1], q[2], r, ...c); };
        // the tubes
        for (const id of LINE_IDS) {
            const line = LINES[id], base = lineCol(id);
            const pts = line.pts, lo = pts.at(-1)?.[2] ?? 0, hi = pts[0]?.[2] ?? 0;
            for (let k = 1; k < pts.length; k++) {
                const y0 = nth(pts, k - 1)[2], y1 = nth(pts, k)[2], n = 14;
                for (let j = 0; j < n; j++) {
                    const ya = Math.pow(10, lerp(Math.log10(1 + y0 / 10000), Math.log10(1 + y1 / 10000), j / n)) * 10000 - 10000;
                    const yb = Math.pow(10, lerp(Math.log10(1 + y0 / 10000), Math.log10(1 + y1 / 10000), (j + 1) / n)) * 10000 - 10000;
                    let f = 1;
                    if (line.fadeNew === true)
                        f = smooth(36000, 60000, yb); // they fade out of the record
                    if (line.fadeOld === true)
                        f = smooth(9e6, 6.6e6, ya); // our ancestors go on, further back
                    const clampY = (v) => Math.min(hi, Math.max(lo, v)); // rounding can step a hair outside
                    rod(lineAt(id, clampY(ya)), lineAt(id, clampY(yb)), 0.1 * (0.35 + 0.65 * f), mixc(WHITE, base, 0.15 + 0.85 * f));
                }
            }
        }
        for (const node of [LINES.chimp.pts[0], LINES.sapiens.pts[0], LINES.nean.pts[0]])
            if (node)
                out.beads.push(node[0], node[1], -D(node[2]), 0, 0, 0, 0.17, ...INK);
        // interbreeding strands
        for (const st of STRANDS) {
            const n = 18, show = here == null || here <= st.fy + 20000 ? n : 0;
            const c = mixc(lineCol(st.from), WHITE, 0.15);
            const grow = here != null && Math.abs(here - st.ty) < 30000 ? Math.round(n * smooth(0, 1, a)) : show;
            let prev = strandPath(st, 0, n);
            for (let k = 1; k <= grow; k++) {
                const m = strandPath(st, k, n);
                rod(prev, m, 0.05, c);
                prev = m;
            }
        }
        // the stops: a ring around the tubes at each one's time
        const stops = STEPS.filter((x) => x.kind === 'time');
        for (const st of stops) {
            const z = -D(st.years), cur = st.years === here, n = 72;
            const col = cur ? INK : side ? MUTED : mixc(MUTED, WHITE, 0.5), r = cur ? 0.035 : side ? 0.02 : 0.012;
            for (let k = 0; k < n; k++) {
                const t0 = (k / n) * Math.PI * 2, t1 = ((k + 1) / n) * Math.PI * 2;
                rod([RING.x + Math.cos(t0) * RING.r, RING.y + Math.sin(t0) * RING.r, z], [RING.x + Math.cos(t1) * RING.r, RING.y + Math.sin(t1) * RING.r, z], r, col);
            }
            const label = st.years !== 0 ? st.name.replace(' years ago', '') + (cur || side ? ' years ago' : '') : 'today';
            const below = side ? stops.indexOf(st) % 2 === 1 : !cur; // the next stop's label goes underneath, clear of the current one
            const next = here != null && stops[stops.findIndex((x) => x.years === here) + 1] === st;
            if (side || cur || next) {
                labels.push([[RING.x, RING.y + (below ? -RING.r - 0.35 : RING.r + 0.35), z], label, below ? 'down' : 'up']);
            }
        }
        // remains whose DNA has been read
        const denny = STRANDS.find((x) => x.id === 'denny');
        for (const m of REMAINS) {
            const p = m.at === 'denny' ? (denny ? strandPath(denny, 9, 18) : null) : lineAt(m.at, m.years);
            if (!p)
                continue;
            const cur = m.stops.includes(s.name);
            out.beads.push(p[0], p[1], p[2], 0, 0, 0, cur ? 0.26 + 0.06 * Math.sin(clock * 3) : 0.17, ...(m.at === 'denny' ? mixc(STAIN, DEN) : lineCol(m.at)));
            if (cur)
                labels.push([p, m.text, 'up']);
        }
        // names, just past the ring you are at (or at today's end, from the side)
        for (const id of LINE_IDS) {
            const line = LINES[id], newest = line.pts.at(-1);
            if (line.name === undefined || !newest)
                continue;
            const when = side ? newest[2] : Math.max(newest[2], here ?? 0);
            const p = lineAt(id, when); // only populations alive at this moment
            if (p)
                labels.push([[p[0], p[1] - 0.45, p[2]], line.name, side ? 'right' : 'down']);
        }
    }
    // ----- the chromosome story -----
    const SAME = mixc(INK, WHITE, 0.62), A2 = STAIN, B2 = DEN, OTHER = CHIMP, NONE = mixc(MUTED, WHITE, 0.6);
    function chromScene(out, labels, a, coloured) {
        const C = synteny?.chromosomes;
        if (!C) {
            labels.push([[0, 2.5, 0], synteny === null ? 'The chimpanzee alignment is still being prepared.' : 'Reading…', 'centre']);
            return;
        }
        const u = 0.026, gap = 0.72, grow = smooth(0, 1, a), top = 6.6; // hung from the top, start first, as in a karyotype
        const slot = (i) => (i - 11.5) * gap;
        CHROMS.forEach((c, i) => {
            const d = C[c];
            if (!d)
                return;
            const x = slot(i), n = Math.ceil(d.windows * grow);
            for (let k = 0; k < n; k++) {
                const most = d.bins[k]?.[0], col = !coloured ? SAME : !most || most[1] < 200000 ? NONE : most[0] === c ? SAME : most[0] === '2A' ? A2 : most[0] === '2B' ? B2 : OTHER;
                for (const dx of [-0.11, 0.11])
                    out.rods.push(x + dx, top - k * u, 0, x + dx, top - (k + 1) * u, 0, 0.085, ...col);
            }
            labels.push([[x, top + 0.05, 0], c, 'up']);
        });
        if (!coloured) { // the apes' extra pair: an empty place
            const x = slot(23);
            for (let k = 0; k < 14; k++)
                for (const dx of [-0.11, 0.11])
                    out.rods.push(x + dx, top - k * 0.22, 0, x + dx, top - k * 0.22 - 0.11, 0, 0.03, ...MUTED);
            labels.push([[x, top - 3.4, 0], '?', 'down'], [[x, top + 0.05, 0], '24', 'up']);
        }
        else {
            const d = C['2'];
            const first = d ? d.bins.findIndex((b) => b[0]?.[0] === '2B') : -1;
            if (d && first > 0) {
                labels.push([[slot(1), top - first * u * 0.5, 0.3], '2A', 'centre'], [[slot(1), top - (first + d.windows) * u * 0.5, 0.3], '2B', 'centre']);
                out.rods.push(slot(1) - 0.3, top - first * u, 0, slot(1) + 0.3, top - first * u, 0, 0.03, ...INK);
            }
        }
    }
    function fusionScene(out, labels, letters) {
        const y0 = 4.1, x0 = -7.6, len = 15.2, at = x0 + (JOIN / CHR2_LENGTH) * len;
        out.rods.push(x0, y0, 0, x0 + len, y0, 0, 0.16, ...SAME);
        out.rods.push(at, y0 - 0.35, 0, at, y0 + 0.35, 0, 0.04, ...INK);
        labels.push([[x0, y0 + 0.55, 0], 'chromosome 2', 'leftalign'], [[at, y0 + 0.3, 0], 'the join, 113.6 million letters along', 'up']);
        const sq = joinSeq;
        if (typeof sq !== 'string' || sq === '') {
            labels.push([[0, 1, 0], sq === false ? 'The letters could not be read.' : 'Reading the letters…', 'centre']);
            return;
        }
        const mark = new Array(240).fill(null);
        for (const [w, col] of [['TTAGGG', A2], ['CCCTAA', B2]]) {
            for (let k = 0; k + 6 <= 240; k++) {
                const d = mismatches(sq, k, w);
                if (d > 1)
                    continue;
                for (let j = 0; j < 6; j++) {
                    const was = mark[k + j];
                    if (!was || (d === 0 && was[1] !== 0))
                        mark[k + j] = [col, d];
                }
            }
        }
        const rowY = (r) => 2.2 - r * 0.62 - (r >= 3 ? 0.55 : 0), colX = (j) => (j - 19.5) * 0.38;
        // lead lines from the join on the chromosome down to the letters
        out.rods.push(at, y0 - 0.2, 0, colX(-0.5), rowY(0) + 0.45, 0, 0.012, ...MUTED, at, y0 - 0.2, 0, colX(39.5), rowY(0) + 0.45, 0, 0.012, ...MUTED);
        for (let i = 0; i < 240; i++) {
            const r = Math.floor(i / 40), x = colX(i % 40), y = rowY(r), m = mark[i], ch = sq.charAt(i);
            const col = m ? (m[1] !== 0 ? mixc(m[0], WHITE, 0.45) : m[0]) : mixc(BASE[ch] ?? MUTED, WHITE, 0.72);
            out.rods.push(x, y - 0.22, 0, x, y + 0.22, 0, 0.15, ...col);
            letters.push([[x, y, 0.2], ch, m ? '#fff' : ink, 12]);
        }
        const yj = (rowY(2) + rowY(3)) / 2;
        out.rods.push(colX(-1.5), yj, 0, colX(40.5), yj, 0, 0.02, ...INK);
        labels.push([[0, yj, 0.3], 'the join', 'centre'], [[colX(-0.5), rowY(0) + 0.55, 0], 'before the join', 'leftalign'], [[colX(-0.5), rowY(5) - 0.55, 0], 'after the join', 'leftalign']);
    }
    function wallScene(out) {
        const r = rate(who), n = r ? Math.round(r.v * 10) : 0, pick = rng(who.length * 7919 + 13), hit = new Set();
        while (hit.size < n)
            hit.add(Math.floor(pick() * 10000));
        const c = WHO[who].colour, h = 0.08 + 1.1 * smooth(0, 1, rise);
        for (let i = 0; i < 10000; i++) {
            const x = ((i % 100) - 49.5) * 0.1, z = (Math.floor(i / 100) - 49.5) * 0.1;
            if (hit.has(i))
                out.rods.push(x, 0, z, x, h, z, 0.05, ...c);
            else
                out.rods.push(x, 0, z, x, 0.08, z, 0.032, ...MUTED);
        }
    }
    function geneScene(out, labels, letters) {
        const g = geneNow(), v = genes.get(g.name);
        if (!v) {
            labels.push([[0, 0, 0], genes.has(g.name) ? 'This gene could not be loaded.' : 'Reading the gene…', 'centre']);
            return;
        }
        const { cds, pos } = v.coding, table = codonTable(1);
        const first = Math.max(0, g.codon - 4), codons = Array.from({ length: 7 }, (_, k) => first + k).filter((k) => (k + 1) * 3 <= cds.length);
        const rows = [['You (reference genome)', null], ...v.rows];
        rows.forEach(([name, arc], r) => {
            const y = -r * 3.1, uncalled = arc?.uncalled_cds ?? [], vars = new Map((arc?.variants ?? []).map((x) => [x.p, x]));
            labels.push([[-4.9, y + 2.05, 0], name, 'leftalign']);
            let prev = null;
            codons.forEach((k, ci) => {
                let word = '', unknown = false, changed = false;
                for (let j = 0; j < 3; j++) {
                    const i = k * 3 + j, p = pos[i] ?? -1, x = (ci - 3) * 1.45 + (j - 1) * 0.42;
                    let ch = cds.charAt(i), diff = false;
                    if (arc) {
                        const q = vars.get(p);
                        if (uncalled.some(([s, e]) => p >= s && p < e)) {
                            ch = '?';
                            unknown = true;
                        }
                        else if (q) {
                            const alt = [q.a, q.b].find((b) => b !== q.ref) ?? q.a;
                            ch = v.strand < 0 ? complement(alt) : alt;
                            diff = ch !== cds.charAt(i);
                            changed ||= diff;
                        }
                    }
                    word += ch;
                    out.rods.push(x, y - 0.45, 0, x, y + (diff ? 0.75 : 0.45), 0, diff ? 0.19 : 0.15, ...(BASE[ch] ?? MUTED));
                    letters.push([[x, y, 0.2], ch, ch === '?' ? ink : '#fff', 15]);
                }
                const aa = unknown ? null : table[word] ?? 'X', P = [(ci - 3) * 1.45, y + 1.2, 0];
                const amino = aa === null ? undefined : AMINO[aa];
                out.beads.push(...P, 0, 0, 0, changed ? 0.36 : 0.27, ...(amino ? AA_COL[amino[2]] ?? MUTED : MUTED));
                if (prev)
                    out.rods.push(...prev, ...P, 0.06, ...INK);
                prev = P;
                labels.push([[P[0], P[1] + 0.45, 0], (amino ? amino[0] : '?') + (k + 1 === g.codon ? ` (block ${g.codon})` : ''), 'up']);
            });
        });
    }
    function mapScene(out, labels) {
        const st = store;
        if (!st) {
            labels.push([[0, 0, 0], 'The genome-wide numbers are still being prepared.', 'centre']);
            return;
        }
        const one = mapChrom, size = one !== null ? 100000 : 1000000, names = one !== null ? [one] : st.present[mapWho] ?? [];
        const x0 = -8, grow = smooth(0, 1, enter), C = WHO[mapWho].colour;
        let best = null, waiting = false;
        for (const [ci, c] of names.entries()) {
            const z = one !== null ? 0 : (ci - (names.length - 1) / 2) * 0.5;
            const d = track(st, mapWho, c, size);
            if (d === undefined) {
                waiting = true;
                continue;
            }
            if (!d)
                continue;
            const n = d.length / 3, dx = one !== null ? 16 / n : 0.064, r = one !== null ? Math.max(0.012, dx * 0.42) : 0.028;
            labels.push(one !== null ? [[x0, -1.15, 0], `chromosome ${c}`, 'leftalign'] : [[x0 - 0.3, 0, z], c, 'right']);
            for (let k = 0; k < n; k++) {
                const call = d[k * 3] ?? 0, het = d[k * 3 + 1] ?? 0, hom = d[k * 3 + 2] ?? 0;
                if (call < size / 5)
                    continue; // too little readable DNA in this stretch to say
                const v = (1000 * (hom + het / 2)) / call, x = x0 + k * dx, h = Math.min(one !== null ? 7 : 6, v * (one !== null ? 1.2 : 1.5)) * grow + 0.02;
                const t = Math.min(1, v / 4);
                out.rods.push(x, 0, z, x, h, z, r, lerp(0.79, C[0], t), lerp(0.83, C[1], t), lerp(0.80, C[2], t));
                if (!best || v > best.v)
                    best = { v, x, h, z, c, k };
            }
            if (one !== null) { // a scale along the chromosome
                out.rods.push(x0, -0.05, 0, x0 + n * dx, -0.05, 0, 0.02, ...MUTED);
                for (let m = 0; m * 1e6 < n * size; m += 25)
                    labels.push([[x0 + (m * 1e6 / size) * dx, -0.05, 0], m !== 0 ? `${m} million` : '0', 'down']);
            }
        }
        if (waiting)
            labels.push([[0, -0.8, 0], 'Reading…', 'centre']);
        const mb = (k) => (k * size / 1e6).toLocaleString('en', { maximumFractionDigits: 1 });
        if (best && grow > 0.95)
            labels.push([[best.x, best.h, best.z], `${one !== null ? '' : `chromosome ${best.c}, `}${mb(best.k)}–${mb(best.k + 1)} million: ${best.v.toFixed(1)} per 1,000`, 'up']);
    }
    // ----- drawing -----
    function frame(now) {
        raf = requestAnimationFrame(frame);
        const raw = (now - last) / 1000, dt = Math.min(0.05, Number.isFinite(raw) ? raw : 0);
        last = now;
        let moving = false;
        if (enter < 1) {
            enter = Math.min(1, enter + dt / 2.2);
            moving = true;
        }
        if (rise < 1) {
            rise = calm ? 1 : Math.min(1, rise + dt / 0.9);
            moving = true;
        }
        for (const key of CAM_KEYS) {
            const d = target[key] - cam[key];
            if (Math.abs(d) > 1e-3) {
                cam[key] += d * (1 - Math.exp(-dt * 4));
                moving = true;
            }
            else
                cam[key] = target[key];
        }
        const k = kindNow();
        if (!calm && !drag && !document.hidden && k !== 'gene' && k !== 'fusion') {
            clock += dt;
            moving = true;
        }
        if (!moving && !dirty)
            return;
        dirty = false;
        const dpr = Math.min(2, devicePixelRatio > 0 ? devicePixelRatio : 1), w = canvas.clientWidth, h = canvas.clientHeight;
        if (w === 0)
            return;
        for (const c of [canvas, over])
            if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
                c.width = Math.round(w * dpr);
                c.height = Math.round(h * dpr);
            }
        // How far the scene rocks from side to side. Wide rows rock gently, or their near end swings out of the picture.
        const sway = SWAY[k] * Math.sin(clock * 0.35);
        const rx = cam.pitch + pitch, ry = cam.yaw + yaw + sway;
        const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry);
        const rot = [cy, 0, -sy, sy * sx, cx, cy * sx, sy * cx, -sx, cy * cx];
        const turn = ([x, y, z]) => { x -= cam.cx; y -= cam.cy; z -= cam.cz; return [cy * x + sy * sx * y + sy * cx * z, cx * y - sx * z, -sy * x + cy * sx * y + cy * cx * z]; };
        const aspect = w / h, tan = Math.tan(FOV / 2), W = cam.W, dist = W / 2 / (tan * aspect);
        const out = { beads: [], rods: [] }, labels = [], letters = [];
        switch (k) {
            case 'time':
            case 'bone':
            case 'side':
                timeScene(out, labels, enter, k === 'side');
                break;
            case 'count':
            case 'align':
                chromScene(out, labels, enter, k === 'align');
                break;
            case 'fusion':
                fusionScene(out, labels, letters);
                break;
            case 'wall':
                wallScene(out);
                break;
            case 'gene':
                geneScene(out, labels, letters);
                break;
            case 'map':
                mapScene(out, labels);
                break;
        }
        // the renderer turns about the origin, so move the scene's centre there first
        // (a bead uses only its first point; a rod runs from its first point to its second)
        const shift = (list, ends) => {
            for (let i = 0; i < list.length; i += 10) {
                for (let e = 0; e < ends; e++) {
                    const o = i + e * 3;
                    list[o] = (list[o] ?? 0) - cam.cx;
                    list[o + 1] = (list[o + 1] ?? 0) - cam.cy;
                    list[o + 2] = (list[o + 2] ?? 0) - cam.cz;
                }
            }
        };
        shift(out.rods, 2);
        shift(out.beads, 1);
        gl3.draw({ ...out, proj: perspective(FOV, aspect, dist * 0.05, dist * 40), dist, fog: [1, 1, 1], rot, depth: k === 'time' || k === 'bone' ? W * 1.1 : W * 0.8, fogMax: k === 'time' || k === 'bone' ? 0.7 : 0.45, minR: (W / w) * 1.1, front: cam.front });
        const g = ctx;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, w, h);
        const scale = h / 2 / tan, px = (p) => { const [x, y, z] = turn(p); return [w / 2 + (x * scale) / (dist - z), h / 2 - (y * scale) / (dist - z)]; };
        g.textBaseline = 'middle';
        g.font = '700 15px ui-monospace, "SF Mono", Menlo, Consolas, monospace';
        g.textAlign = 'center';
        for (const [p, ch, fill, size] of letters) {
            const [x, y] = px(p);
            g.font = `700 ${size}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
            g.fillStyle = fill;
            g.fillText(ch, x, y + 0.5);
        }
        g.font = '600 13px "Avenir Next", Avenir, "Segoe UI", system-ui, sans-serif';
        g.lineJoin = 'round';
        g.fillStyle = ink;
        for (const [p, text, side] of labels) {
            if (turn(p)[2] > cam.front)
                continue; // cut away with the scene
            let [x, y] = px(p);
            g.textAlign = side === 'right' ? 'right' : side === 'left' ? 'left' : side === 'leftalign' ? 'left' : 'center';
            if (side === 'right')
                x -= 10;
            if (side === 'left')
                x += 12;
            if (side === 'up')
                y -= 14;
            if (side === 'down')
                y += 14;
            x = Math.min(w - 4, Math.max(4, x));
            y = Math.min(h - 10, Math.max(12, y));
            g.lineWidth = 4;
            g.strokeStyle = '#fff';
            g.strokeText(text, x, y);
            g.fillText(text, x, y);
        }
    }
    canvas.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
        if (!drag)
            return;
        yaw = Math.max(-1.3, Math.min(1.3, yaw + (e.clientX - drag[0]) * 0.008));
        pitch = Math.max(-0.9, Math.min(0.9, pitch + (e.clientY - drag[1]) * 0.006));
        drag = [e.clientX, e.clientY];
        dirty = true;
    });
    const drop = () => { drag = null; };
    canvas.addEventListener('pointerup', drop);
    canvas.addEventListener('pointercancel', drop);
    const KEYS = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, -0.1], ArrowDown: [0, 0.1] };
    canvas.addEventListener('keydown', (e) => {
        const d = KEYS[e.key];
        if (!d)
            return;
        e.preventDefault();
        yaw += d[0];
        pitch += d[1];
        dirty = true;
    });
    const onResize = () => { dirty = true; };
    window.addEventListener('resize', onResize);
    showStep(step);
    Object.assign(cam, target);
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); gl3.lose(); };
}
