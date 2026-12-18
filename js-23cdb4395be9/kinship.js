export const GROUPS = {
    everyone: { name: 'All three of us', colour: '#5c6f66',
        what: 'Every living person, the Neandertal and the Denisovan carry the newer letter: it changed before the three groups parted, or on the chimpanzee\'s own line.' },
    us_all: { name: 'Only us, all of us', colour: '#2466d6',
        what: 'Every one of the living people carries the newer letter on both copies, and neither the Neandertal nor the Denisovan has it.' },
    us_some: { name: 'Only us, some of us', colour: '#8fb3ee',
        what: 'Some living people carry the newer letter, neither the Neandertal nor the Denisovan does. This is most of the variety among people alive today.' },
    nean: { name: 'Only the Neandertal', colour: '#c98a00',
        what: 'The Neandertal woman carries the newer letter, on one copy or both; the Denisovan and every living person have the older one.' },
    deni: { name: 'Only the Denisovan', colour: '#7a2e8e',
        what: 'The Denisovan girl carries the newer letter; the Neandertal and every living person have the older one.' },
    archaic: { name: 'Neandertal and Denisovan, not us', colour: '#8a5a2b',
        what: 'Both of them carry the newer letter and no living person does: a change on their shared line, after it parted from ours.' },
    nean_us: { name: 'Neandertal and some of us', colour: '#0f8a8a',
        what: 'The Neandertal and some living people carry the newer letter, the Denisovan does not. It does not fit the tree: see why below.' },
    deni_us: { name: 'Denisovan and some of us', colour: '#5b4fc4',
        what: 'The Denisovan and some living people carry the newer letter, the Neandertal does not. It does not fit the tree either.' },
    all_partly: { name: 'All three, not every copy', colour: '#9aa5a0',
        what: 'Some living people, and the Neandertal and the Denisovan on at least one copy, carry the newer letter: old variety that all three kept.' },
};
export const GROUP_ORDER = Object.keys(GROUPS);
const isGroup = (s) => s in GROUPS;
const MIXED = { n: 'nean', d: 'deni', nd: 'archaic', ns: 'nean_us', ds: 'deni_us', nds: 'all_partly' };
/** The same rule as group_of in rust/evo/src/build_three.rs. Null when nobody carries a newer letter. */
export function groupOf(n, d, s) {
    if (n === 0 && d === 0 && s === 0)
        return null;
    if (n === 2 && d === 2 && s === 2)
        return 'everyone';
    const who = (n > 0 ? 'n' : '') + (d > 0 ? 'd' : '') + (s > 0 ? 's' : '');
    if (who === 's')
        return s === 2 ? 'us_all' : 'us_some';
    return MIXED[who] ?? null;
}
/** Of every million compared letters, how many are in each group. */
export function perMillion(t) {
    const out = Object.fromEntries(GROUP_ORDER.map((g) => [g, 0]));
    for (const [g, n] of Object.entries(t.groups))
        if (isGroup(g))
            out[g] = t.compared > 0 ? (1e6 * n) / t.compared : 0;
    return out;
}
export const TIPS = [
    { id: 'chimp', name: 'Chimpanzee' }, { id: 'us', name: 'Us' }, { id: 'nean', name: 'Neandertal' }, { id: 'deni', name: 'Denisovan' },
];
/** Published estimates of when the lines parted, in years ago (wide margins; the same ones as "Meet the relatives"). */
export const PARTED = { chimp: 6.5e6, us: 650_000, nean_deni: 450_000 };
/** Where the four tips stand, left to right. */
export const TIP_X = { deni: -1.5, nean: -0.5, us: 0.5, chimp: 1.5 };
/** A rectangular tree with the root at height 0, growing upwards: each line is a vertical stretch as long as asked,
 *  and `joins` are the level bars that connect two lines where they part. */
export function treeLayout(len) {
    const xa = (TIP_X.deni + TIP_X.nean) / 2, xh = (xa + TIP_X.us) / 2;
    const yh = len.stem, ya = yh + len.archaic;
    const up = (x, y0, l) => ({ a: [x, y0, 0], b: [x, y0 + l, 0] });
    const lines = {
        chimp: up(TIP_X.chimp, 0, len.chimp), stem: up(xh, 0, len.stem), us: up(TIP_X.us, yh, len.us),
        archaic: up(xa, yh, len.archaic), nean: up(TIP_X.nean, ya, len.nean), deni: up(TIP_X.deni, ya, len.deni),
    };
    const bar = (x0, x1, y) => ({ a: [x0, y, 0], b: [x1, y, 0] });
    return { lines, joins: [bar(xh, TIP_X.chimp, 0), bar(xa, TIP_X.us, yh), bar(TIP_X.deni, TIP_X.nean, ya)] };
}
/** Step 1: lengths from the published times, on a square-root scale so 650,000 years still shows beside 6.5 million.
 *  Every tip ends at today. */
export function timeLengths() {
    const s = (years) => Math.sqrt(years / 1e6);
    return {
        chimp: s(PARTED.chimp), stem: s(PARTED.chimp) - s(PARTED.us), us: s(PARTED.us),
        archaic: s(PARTED.us) - s(PARTED.nean_deni), nean: s(PARTED.nean_deni), deni: s(PARTED.nean_deni),
    };
}
/** Step 2: lengths from the counts, per million letters, to one scale; the stem and the chimpanzee's line are
 *  shortened (and drawn broken) because they would dwarf the rest. Returns the lengths and the counts on each line. */
export function countLengths(pm, unit, stem) {
    const count = { chimp: pm.everyone, stem: pm.everyone, us: pm.us_all, archaic: pm.archaic, nean: pm.nean, deni: pm.deni };
    const k = (x) => Math.max(0.02, x * unit);
    return { len: { chimp: stem, stem, us: k(count.us), archaic: k(count.archaic), nean: k(count.nean), deni: k(count.deni) }, count };
}
export const PAIRS = [
    { key: 'living_living', a: 'One living person', b: 'another' },
    { key: 'neandertal_denisovan', a: 'The Neandertal', b: 'the Denisovan' },
    { key: 'living_neandertal', a: 'A living person', b: 'the Neandertal' },
    { key: 'living_denisovan', a: 'A living person', b: 'the Denisovan' },
    { key: 'living_chimpanzee', a: 'A living person', b: 'the chimpanzee' },
    { key: 'neandertal_chimpanzee', a: 'The Neandertal', b: 'the chimpanzee' },
    { key: 'denisovan_chimpanzee', a: 'The Denisovan', b: 'the chimpanzee' },
];
/** Of every 10,000 letters, how many differ between one copy of each (rounded to a whole letter for the beads). */
export function perTenThousand(t, key) {
    return 10 * (t.differ_per_1000[key] ?? 0);
}
// ----- along the chromosomes -----
const CHROM_ORDER = [...Array.from({ length: 22 }, (_, i) => String(i + 1)), 'X'];
export const chromosomesOf = (t) => CHROM_ORDER.filter((c) => c in t.chromosomes);
/** Per window of one chromosome: letters compared and, of those, how many per million are in group `g`
 *  (null where too few letters were compared to say). */
export function rates(t, chrom, g, minCompared = 50_000) {
    const i = t.group_order.indexOf(g);
    return (t.chromosomes[chrom] ?? []).map((row) => {
        const n = row[0] ?? 0;
        return i < 0 || n < minCompared ? null : (1e6 * (row[1 + i] ?? 0)) / n;
    });
}
export const LANES = [
    { id: 'chimp', name: 'Chimpanzee' }, { id: 'nean', name: 'Neandertal' }, { id: 'deni', name: 'Denisovan' }, { id: 'us', name: 'Living people' },
];
/** What each lane shows at one letter: its two copies (or, for living people, the commoner letter twice) and the
 *  share of its copies that carry the newer letter. */
export function lettersAt(s) {
    const [, , old, neu, n, d, , share] = s;
    const two = (k) => ({ first: k >= 1 ? neu : old, second: k >= 2 ? neu : old, newer: k / 2 });
    const common = share >= 0.5 ? neu : old;
    return { chimp: { first: old, second: old, newer: 0 }, nean: two(n), deni: two(d), us: { first: common, second: common, newer: share } };
}
export const siteGroup = (s) => groupOf(s[4], s[5], s[6]);
/** The gene asked for, else FOXP2, else the first. */
export function pickGene(genes, name) {
    const want = (name ?? '').toUpperCase();
    return genes.find((g) => g.gene === want) ?? genes.find((g) => g.gene === 'FOXP2') ?? genes[0] ?? null;
}
/** The columns step 5 shows: every letter where the four differ, or (`rare` false) all but those that only some
 *  living people carry, which are most of them and hide the rest. */
export function geneColumns(g, rare) {
    return rare ? g.sites : g.sites.filter((s) => siteGroup(s) !== 'us_some');
}
/** How many letters of each group fall inside the gene, and how many of those inside its coding pieces. */
export function geneCounts(g) {
    const out = Object.fromEntries(GROUP_ORDER.map((k) => [k, { all: 0, coding: 0 }]));
    for (const s of g.sites) {
        const k = siteGroup(s);
        if (!k)
            continue;
        out[k].all++;
        if (s[8])
            out[k].coding++;
    }
    return out;
}
