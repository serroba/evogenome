// The way in: one continuous zoom from a single cheek cell down to DNA letters you can read.
// Everything is drawn by our own renderer. Sizes are typical textbook values; shapes are simplified models.
// The letters at the bottom are real: the first 60 of the human gene HBB (GRCh38, chromosome 11, 5,226,961 to 5,227,021, reverse strand).
// Hand-written teaching text: NOT yet reviewed by a teacher or a biologist.
import { guide, guess, recap, plain } from "./teach.js?v=2b8e2b06df56";
import { el, put, fmt, remember, hex } from "./ui.js?v=2b8e2b06df56";
import { createStage, perspective } from "./gl.js?v=2b8e2b06df56";
import { codonTable, AMINO } from "./genetics.js?v=2b8e2b06df56";
import * as data from "./data.js?v=2b8e2b06df56";
import {} from "./check.js?v=2b8e2b06df56";
import { structureSchema } from "./schemas.js?v=2b8e2b06df56";
/** xs[i], or a loud error if i is out of range (only used where the index is known to be inside). */
export function nth(xs, i) {
    const x = xs[i];
    if (x === undefined)
        throw new RangeError(`index ${String(i)} is outside a list of ${String(xs.length)}`);
    return x;
}
const HBB = 'ATGGTGCATCTGACTCCTGAGGAGAAGTCTGCCGTTACTGCCCTGTGGGGCAAGGTGAACG';
const PAIR = { A: 'T', T: 'A', C: 'G', G: 'C' };
const pairOf = (b) => PAIR[b] ?? 'N';
const GAME = [25, 26, 27, 28, 29, 30]; // the partners the student fills in
const RISE = 0.34, TWIST = (2 * Math.PI) / 10.5, GROOVE = (140 * Math.PI) / 180, FOV = (30 * Math.PI) / 180;
const W_MAX = 125000, W_MIN = 5.6; // width of the view, in millionths of a millimetre (nanometres)
const STOPS = [
    { w: 110000, name: 'One cell', size: '0.06 mm across',
        see: 'A model of one cell from the inside of your cheek, the kind a cotton swab picks up. The dotted skin is its outer wall, cut open so you can look in. The purple ball is its nucleus.',
        why: 'A real cheek cell is flatter than this and crowded with machinery. Almost all of that is left out, so that one thing stands out: the nucleus, where the instructions for building you are kept. '
            + 'The yellow capsules are the cell\'s power stations, called mitochondria. They hold a little DNA of their own, apart from the nucleus: the side path below zooms into one.',
        try: 'Drag to turn the cell over. Then zoom in on the purple ball.' },
    { w: 17000, name: 'The nucleus', size: '8 thousandths of a mm',
        see: 'The nucleus, opened up. It is a bag, and it is stuffed with tangled thread.',
        why: 'Nearly every cell in your body has a nucleus like this one, and each holds a complete copy of your instructions. The thread is what the instructions are written on.',
        try: 'Zoom into the tangle and follow the dark purple thread.' },
    { w: 2000, name: '46 threads', size: '2 metres of thread in all',
        see: 'There are 46 separate threads in here, called [[chromosome|chromosomes]]: 23 from your mother and 23 from your father. Your [[two copies]] of each are almost, but not quite, the same: one reason you are not a copy of either parent. One is drawn darker: chromosome 11.',
        why: 'Chromosomes are often drawn as X shapes. They only look like that for a short time, while a cell divides. The rest of the time they are loose threads, each keeping to its own patch. The number and the sizes here are real. The exact paths are invented, and the threads are drawn thicker and far less tangled than they are.',
        try: 'Laid end to end, the thread in this one nucleus would be about 2 metres long. Zoom in on the dark one to see how it fits.' },
    { w: 240, name: 'Beads on a string', size: 'a bead: 11 millionths of a mm',
        see: 'Up close, the thread is a string with beads on it. The dark string is DNA. Each bead is a tiny spool made of protein.',
        why: 'Winding is how 2 metres of DNA fits in a bag you cannot see. Wrapping it round spools is only the first level of packing: the beaded string is folded again and again, which is not shown here.',
        try: 'Zoom in on the two spools in the middle.' },
    { w: 46, name: 'Wound on spools', size: '11 millionths of a mm',
        see: 'The DNA goes almost twice round each spool, then runs on to the next one.',
        why: 'The spool is really eight proteins packed together; here it is a plain disc. The DNA is drawn as a smooth rope so you can follow its path. It is not smooth, as the next zoom shows.',
        try: 'Zoom into the straight piece of rope between the two spools.' },
    { w: 10.5, name: 'The double helix', size: '2 millionths of a mm wide',
        see: 'The rope is a twisted ladder. Two rails run along the outside, joined by rungs. Each rung is made of two halves that meet in the middle.',
        why: 'This shape is the double helix. The proportions are real: one full turn every ten and a half rungs. Every rail segment is simplified to one bead. Look at the colours of the half-rungs: there are only four.',
        try: 'Drag to roll the ladder. Then zoom in once more: it will untwist so you can read it.' },
    { w: 6, name: 'Four letters, always in pairs', size: 'a letter: 0.3 millionths of a mm',
        see: 'Each half-rung is one of four chemical building blocks, written as the letters A, T, C and G. The top row is real: these are the first letters of a human [[gene]] called HBB, on chromosome 11. A gene is a stretch of letters that spells one thing the cell makes: HBB spells one chain of haemoglobin, which carries oxygen in your blood.',
        why: 'The cell never irons its DNA flat like this. We do it so the letters can be read in order. Every other picture on this site, from genes to whole chromosomes, is a summary of rows like this one.',
        try: null },
    // From here the zoom stops and the letters start working. These steps play out on their own.
    { w: 6, name: 'A copy is made', size: 'the letters at work', play: true,
        see: 'The ladder opens up at the start of the gene. New letters line up against the bottom row, one at a time, and join into a single strand with a purple backbone. This copy is called [[rna|RNA]].',
        why: 'DNA stays safe inside the nucleus; the cell sends out copies instead, the way you would photocopy a page rather than lend out the only book. '
            + 'Because the copy pairs with the bottom row, it spells the same as the top row, with one difference: RNA uses the letter U where DNA has T. '
            + 'Only the first 21 letters are shown being copied. A real copy covers the whole gene and floats away.',
        try: 'Compare the copy with the top row of the DNA. Which letter changed?' },
    { w: 6, name: 'Read in threes', size: '3 letters name 1 building block', play: true, quiz: true,
        see: 'The copy is read three letters at a time. Each group of three names one building block, called an [[amino acid]], and the blocks join in order into a chain. The first group, AUG, means start.',
        why: 'Four letters in groups of three give 64 possible groups, but there are only 20 kinds of building block, so several groups name the same one, and three groups mean stop. '
            + 'The colours sort the blocks by how they behave in water, which later decides how the chain folds: orange ones avoid water, green ones mix with it, blue and red ones carry an electric charge, and grey ones have unusual shapes. The names are shortened: Met is methionine, Glu is glutamic acid. '
            + 'In a cell the reading is done by a machine called a ribosome, left out here.',
        try: null },
    { w: 6, name: 'The chain folds', size: 'one protein: 6 millionths of a mm', play: true,
        see: 'The chain does not stay straight: it folds into a compact shape. This is one finished beta-globin chain, 146 blocks long (the first block, Met, is snipped off once the chain is made). '
            + 'Then three more chains join it. Each chain holds a flat disc called haem, with an iron atom at its centre that carries oxygen. Together, the four chains are one molecule of haemoglobin.',
        why: 'The folded shape is real: it was measured by X-ray crystallography (Protein Data Bank entry 2HHB, haemoglobin without oxygen). Each bead is one building block, with its atoms left out. '
            + 'The way the chain moves from straight to folded is not real: it is a smooth blend between the two shapes. The colours are the same as before. Your blood holds about 270 million of these molecules in every red blood cell.',
        try: 'Drag to turn the molecule and find the four discs. Then look for the red bead labelled Glu: it came from the seventh group of letters, GAG.' },
    { w: 6, name: 'One letter changed', size: 'one letter, one disease', play: true,
        see: 'Change the middle letter of that seventh group from A to T. GAG becomes GTG, and the block it names changes from Glu to Val. Every haemoglobin made from the changed gene carries it, on both of its beta chains. '
            + 'Then a second molecule arrives and sticks to the first.',
        why: 'Glu carries an electric charge and mixes with water; Val avoids water. Sitting on the surface, the water-avoiding Val fits into a pocket on a neighbouring molecule, so the molecules stick together, '
            + 'above all once they have given up their oxygen. They pile up into long stiff fibres that bend red blood cells into a sickle shape: sickle-cell disease. '
            + 'Both molecules are real, placed as they sit in a crystal of sickle haemoglobin (Protein Data Bank entry 2HBS). The long fibres are not shown.',
        try: 'Drag to turn the pair until you find the spot where the two molecules touch. One letter out of about three billion made that difference.' },
];
const ZOOM = STOPS.findIndex((s) => s.play === true); // how many stops are zoom levels
const K_CHAINS = (prot) => prot.sickle.chains.slice(4); // the second molecule in the sickle crystal
export const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;
export const css = (name) => hex(getComputedStyle(document.documentElement).getPropertyValue(name).trim());
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const mix = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a) => { const l = len(a); return mul(a, 1 / (l === 0 ? 1 : l)); };
export function rng(seed) {
    return () => {
        seed |= 0;
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
// ---------- the model, built once, in nanometres, centred on the spot we zoom into ----------
export const CELL = { c: [7000, -3000, 0], r: [30000, 21000, 12000] }, NUCLEUS = 4000;
/** The one power station the side path zooms into (#/cell?path=mito): where it is, which way it points, and its size in nm. */
export const FOCUS = { c: [-12000, 7000, -4000], axis: unit([1, 0.3, 0.2]), half: 1100, r: 460 };
export function buildModel(col) {
    const rnd = rng(11), ball = () => unit([rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1]);
    const item = (out, a, b, r, c) => { out.push(a[0], a[1], a[2], b[0], b[1], b[2], r, c[0], c[1], c[2]); };
    const dots = (n, place, r, c) => {
        const out = [];
        for (let i = 0; i < n; i++) {
            const y = 1 - (2 * (i + 0.5)) / n, q = Math.sqrt(1 - y * y), f = i * 2.39996;
            item(out, place([q * Math.cos(f), y, q * Math.sin(f)]), [0, 0, 0], r, c);
        }
        return out;
    };
    // the cell: its outer skin as dots, and a scatter of power stations (mitochondria): capsules, rounded at both ends
    const skin = dots(2600, (d) => add(CELL.c, [d[0] * CELL.r[0], d[1] * CELL.r[1], d[2] * CELL.r[2]]), 300, col.skin);
    const mito = [];
    const capsule = (c, axis, half, r) => {
        const a = sub(c, mul(axis, half)), b = add(c, mul(axis, half));
        item(mito, a, b, r, col.mito);
        item(skin, a, [0, 0, 0], r, col.mito);
        item(skin, b, [0, 0, 0], r, col.mito);
    };
    capsule(FOCUS.c, FOCUS.axis, FOCUS.half, FOCUS.r);
    for (let n = 1; n < 160;) {
        const d = mul(ball(), Math.cbrt(rnd()) * 0.86), p = add(CELL.c, [d[0] * CELL.r[0], d[1] * CELL.r[1], d[2] * CELL.r[2]]);
        if (len(p) < NUCLEUS + 2500 || len(sub(p, FOCUS.c)) < 3500)
            continue;
        capsule(p, ball(), 500 + rnd() * 700, 300 + rnd() * 160);
        n++;
    }
    const shell = dots(1100, (d) => mul(d, NUCLEUS), 70, col.stain);
    // 46 threads, each wandering inside its own patch of the nucleus. Thread 0 passes straight through the centre.
    const walk = (from, dir, home, steps) => {
        const pts = [from];
        let p = from;
        for (let i = 0; i < steps; i++) {
            dir = unit(add(add(mul(dir, 0.6), ball()), mul(sub(home, p), 0.9 / 1300)));
            p = add(p, mul(dir, 300));
            if (len(p) > NUCLEUS - 250)
                p = mul(p, (NUCLEUS - 250) / len(p));
            pts.push(p);
        }
        return pts;
    };
    const round = (pts) => {
        const out = [nth(pts, 0)]; // cut the corners off a zigzag path
        for (let i = 1; i < pts.length; i++) {
            const a = nth(pts, i - 1), b = nth(pts, i);
            out.push(add(mul(a, 0.75), mul(b, 0.25)), add(mul(a, 0.25), mul(b, 0.75)));
        }
        return [...out, nth(pts, pts.length - 1)];
    };
    const threads = [], chosen = [], chosenJoints = [], THREAD = 5.5; // the thread is the beaded string, 11 across
    const one = [...round(round(walk([-400, 0, 0], [-1, 0, 0], [-500, 300, 0], 45))).reverse(), ...round(round(walk([400, 0, 0], [1, 0, 0], [500, -300, 0], 45)))];
    for (let i = 1; i < one.length; i++) {
        item(chosen, nth(one, i - 1), nth(one, i), THREAD, col.stain);
        item(chosenJoints, nth(one, i), [0, 0, 0], THREAD, col.stain);
    }
    for (let t = 1; t < 46; t++) {
        let home;
        do {
            home = mul(ball(), Math.cbrt(rnd()) * 3000);
        } while (len(home) < 900);
        const pts = round(walk(home, ball(), home, 70)), c = nth(col.threads, t % col.threads.length);
        for (let i = 1; i < pts.length; i++)
            item(threads, nth(pts, i - 1), nth(pts, i), THREAD, c);
    }
    // beads on a string: DNA wound 1.65 times round each spool, left-handed, then on to the next
    const R = 4.2, TURNS = 1.65, PITCH = 2.7, rope = [], joints = [], spools = [];
    const half = [[0, 0, 0]]; // the rope's path for x > 0; the other half is its mirror image
    let exit = [0, 0, 0], exitDir = [1, 0, 0];
    for (let k = 1; k <= 44; k++) {
        const c = [9 + 15.5 * (k - 1), R + (k % 2 !== 0 ? 0 : -11) + 32 * Math.sin(0.19 * (k - 1)), 28 * Math.sin(0.13 * (k - 1)) + (k > 1 ? (rnd() - 0.5) * 8 : 0)];
        const a = k === 1 ? [0, 0, 1] : unit([(rnd() - 0.5) * 0.9, (rnd() - 0.5) * 0.9, 1]);
        const u = unit(cross([0, 1, 0], a)), v = cross(a, u);
        let phi;
        if (k === 1) {
            phi = -Math.PI / 2;
            c[2] = (-PITCH * TURNS) / 2;
        } // enters at the bottom, heading along x, exactly at (9, 0, 0)
        else {
            const P = sub(exit, c), pu = dot(P, u), pv = dot(P, v);
            phi = Math.atan2(pv, pu) + Math.acos(Math.min(1, R / Math.hypot(pu, pv)));
        }
        const at = (f) => {
            const th = phi + f * TURNS * 2 * Math.PI;
            return add(c, add(add(mul(u, R * Math.cos(th)), mul(v, R * Math.sin(th))), mul(a, PITCH * TURNS * (0.5 - f))));
        };
        const entry = at(0), entryDir = unit(sub(at(0.02), entry)), d = len(sub(entry, exit)) * 0.45;
        for (let i = 1; i < 7; i++) { // the stretch between spools, as a smooth curve
            const s = i / 7, h1 = 2 * s ** 3 - 3 * s * s + 1, h2 = s ** 3 - 2 * s * s + s, h3 = -2 * s ** 3 + 3 * s * s, h4 = s ** 3 - s * s;
            half.push(add(add(mul(exit, h1), mul(exitDir, h2 * d)), add(mul(entry, h3), mul(entryDir, h4 * d))));
        }
        for (let i = 0; i <= 40; i++)
            half.push(at(i / 40));
        exit = at(1);
        exitDir = unit(sub(exit, at(0.98)));
        for (const s of [1, -1])
            item(spools, [s * (c[0] - a[0] * 2.5), s * (c[1] - a[1] * 2.5), c[2] - a[2] * 2.5], [s * (c[0] + a[0] * 2.5), s * (c[1] + a[1] * 2.5), c[2] + a[2] * 2.5], 3.2, col.spool);
    }
    for (const s of [1, -1])
        for (let i = 1; i < half.length; i++) {
            const h0 = nth(half, i - 1), h1 = nth(half, i);
            const p = [s * h0[0], s * h0[1], h0[2]], q = [s * h1[0], s * h1[1], h1[2]];
            item(rope, p, q, 1, col.ink);
            item(joints, q, [0, 0, 0], 1, col.ink);
        }
    const f32 = (a) => new Float32Array(a);
    return { skin: f32(skin), mito: f32(mito), shell: f32(shell), threads: f32(threads), chosen: f32(chosen), chosenJoints: f32(chosenJoints),
        rope: f32(rope), joints: f32(joints), spools: f32(spools) };
}
const LABELS = [
    [[CELL.c[0] - CELL.r[0], CELL.c[1], 0], 'outer skin of the cell', 30000, 1e9],
    [[0, NUCLEUS, 0], 'nucleus', 7000, 1e9],
    [add(FOCUS.c, [0, FOCUS.r, 0]), 'a power station', 30000, 1e9],
    [[0, 0, 0], 'chromosome 11', 700, 5000],
    [[9, 9.5, 0], 'spool of protein', 30, 420],
    [[0, 1, 0], 'DNA', 30, 420],
    [[-2.2, 1.25, 0], 'rail', 8.6, 15],
    [[1.2, 0, 0], 'rung', 8.6, 15],
];
export function widthText(w) {
    if (w >= 1e5)
        return `${(w / 1e6).toFixed(2)} mm`;
    if (w >= 1e3)
        return `${fmt(w / 1e3)} ${fmt(w / 1e3) === '1' ? 'thousandth' : 'thousandths'} of a millimetre`;
    return `${w >= 20 ? fmt(w) : w.toFixed(1)} millionths of a millimetre`;
}
export function times(n) {
    const r = Number(n.toPrecision(1));
    return r >= 1e6 ? `${fmt(r / 1e6)} million` : fmt(r);
}
export function showJourney(view, params) {
    const canvas = el('canvas', { class: 'helix', tabindex: '0', role: 'img' });
    const over = el('canvas', { class: 'helixover', 'aria-hidden': 'true' });
    const where = el('p', { class: 'where', 'aria-live': 'polite' });
    const panel = el('section', { class: 'step', 'aria-live': 'polite' });
    const rail = el('div', { class: 'rail' }), nav = el('span', { class: 'stepnav' });
    const btn = (label, title, fn) => el('button', { type: 'button', title, onclick: fn }, label);
    put(view, el('section', { class: 'intro tight' }, el('h1', {}, 'What is inside you?'), el('p', {}, 'Start with one cell from your cheek and zoom in. Each step uncovers one new thing, until you are reading the letters of your own DNA.')), el('div', { class: 'stage long' }, rail, el('div', { class: 'trackwrap' }, el('div', { class: 'controls' }, where, btn('+', 'Zoom in a little (+)', () => { nudge(-0.25); }), btn('−', 'Zoom out a little (-)', () => { nudge(0.25); }), nav), el('div', { class: 'helixwrap journey' }, canvas, over))), panel);
    let made = null;
    try {
        made = createStage(canvas);
    }
    catch (e) {
        console.warn(e);
    }
    const flatCtx = over.getContext('2d');
    if (!made || !flatCtx) {
        put(panel, el('p', { class: 'warn' }, 'This zoom needs WebGL2, which this browser does not offer. You can still ', el('a', { href: '#/genomes' }, 'explore the real genomes'), '.'));
        return null;
    }
    const stage = made, g2 = flatCtx;
    const col = { ink: css('--ink'), stain: css('--stain'), A: css('--A'), C: css('--C'), G: css('--G'), T: css('--T'),
        skin: hex('#7d9188'), mito: hex('#d9b25c'), spool: hex('#b9a0c8'), hidden: hex('#c9d3cc'),
        threads: ['#c9b9d4', '#b9c4d6', '#c4cfc0', '#d6c3bd', '#bfc9cf'].map(hex) };
    const model = buildModel(col);
    const inkCss = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim();
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const solved = new Set();
    const baseCol = (b) => (b === 'A' ? col.A : b === 'C' ? col.C : b === 'G' ? col.G : b === 'T' ? col.T : col.hidden);
    const logs = STOPS.slice(0, ZOOM).map((s) => Math.log10(s.w));
    let prot = null; // haemoglobin: normal (2HHB) and sickle (2HBS, laid on top of it)
    void Promise.all(['2HHB', '2HBS'].map((id) => data.optionalJson(`structures/${id}.json`, structureSchema))).then(([n, k]) => {
        if (!n || !k)
            return;
        const pts = (ca) => Array.from({ length: Math.floor(ca.length / 3) }, (_, i) => [nth(ca, i * 3), nth(ca, i * 3 + 1), nth(ca, i * 3 + 2)]);
        const prep = (x) => ({
            chains: x.chains.map((c) => ({ id: c.id, start: c.start, seq: c.seq, pts: pts(c.ca), beta: c.seq.startsWith('VHL') })), hemes: x.hemes
        });
        prot = { normal: prep(n), sickle: prep(k) };
        dirty = true;
    });
    const AA = (HBB.slice(0, 21).match(/.../g) ?? []).map((c) => codonTable(1)[c] ?? 'X');
    const AA_COL = { oily: hex('#c98a00'), watery: hex('#1f9d55'), plus: hex('#2466d6'), minus: hex('#d63a3a'), special: hex('#5c6f66'), stop: hex('#5c6f66') };
    const aaColour = (a) => AA_COL[AMINO[a]?.[2] ?? 'special'];
    let proc = -1, p = 1, lw = nth(logs, 0), target = null, pitch = 0.45, yaw = 0, clock = 0, last = 0, raf = 0, dirty = true, stop = -1;
    if (params.has('w'))
        lw = Math.log10(Number(params.get('w')));
    else if (params.has('stop')) {
        const i = Math.min(STOPS.length, Math.max(1, Number(params.get('stop')))) - 1;
        lw = nth(logs, Math.min(i, ZOOM - 1));
        if (i >= ZOOM) {
            proc = i;
            if (params.has('p'))
                p = Math.min(1, Math.max(0, Number(params.get('p'))));
        }
    }
    // ----- the depth gauge: one mark per stop, evenly spaced -----
    const pin = el('div', { class: 'pin' });
    rail.append(el('div', { class: 'railtitle' }, 'How far in you are'), el('div', { class: 'railbody' }, pin, STOPS.map((s, i) => el('button', {
        type: 'button', class: 'mark', style: `top:${(i / (STOPS.length - 1)) * 100}%`, onclick: () => { goTo(i); },
    }, el('b', {}, s.name), el('span', {}, s.size)))));
    function goTo(i) {
        i = Math.min(STOPS.length - 1, Math.max(0, i));
        if (i >= ZOOM + 2 && proc < ZOOM + 2) {
            pitch = 0.25;
            yaw = 0;
            clock = 0;
        }
        if (i >= ZOOM) {
            p = i > proc ? 0 : 1;
            proc = i;
            lw = nth(logs, ZOOM - 1);
            target = null;
            dirty = true;
            return;
        }
        proc = -1;
        if (calm) {
            lw = nth(logs, i);
            target = null;
        }
        else
            target = nth(logs, i);
        dirty = true;
    }
    function nudge(d) {
        if (proc >= 0) {
            if (d <= 0)
                return;
            proc = -1;
        } // zooming out leaves the played steps
        target = null;
        lw = Math.min(Math.log10(W_MAX), Math.max(Math.log10(W_MIN), lw + d));
        dirty = true;
    }
    function showStop(i) {
        stop = i;
        const s = nth(STOPS, i), lastStop = i === STOPS.length - 1;
        history.replaceState(null, '', `#/cell?stop=${i + 1}`);
        remember('cell', i, STOPS.length, s.name);
        canvas.setAttribute('aria-label', `3D model, step ${i + 1} of ${STOPS.length}: ${s.name}. ${plain(s.see)}`);
        put(panel, el('p', { class: 'count' }, `Step ${i + 1} of ${STOPS.length}`), el('h2', {}, s.name), guide({ see: s.see, why: s.why, whyTitle: 'Why it is drawn this way', try: s.quiz === true ? quiz() : s.try ?? game() }), i === 0 ? el('p', { class: 'sidepath' }, el('a', { class: 'go', href: '#/cell?path=mito&stop=2' }, 'Side path: zoom into a power station and its own DNA'), el('a', { href: '#/cell?path=explore' }, 'Or explore the whole cell freely: fly to any part of it')) : null, lastStop ? onward() : null);
        put(nav, i > 0 ? btn('Back', `Back to: ${nth(STOPS, i - 1).name}`, () => { goTo(i - 1); }) : null, s.play === true ? btn('Play again', 'Play this step again', () => { p = 0; dirty = true; }) : null, lastStop ? null : el('button', { type: 'button', class: 'go', onclick: () => { goTo(i + 1); } }, `Next: ${nth(STOPS, i + 1).name}`));
    }
    // ----- the last stop: fill in the hidden partners -----
    function game() {
        const box = el('div', { class: 'pairgame' }), say = el('p', { class: 'hint' });
        const render = (msg) => {
            const next = GAME.find((i) => !solved.has(i));
            say.textContent = msg ?? '';
            put(box, el('p', {}, next == null
                ? 'Every rung is complete. You have just done what a cell does when it copies its DNA: it splits the ladder down the middle, and each half says exactly what the other half must be.'
                : 'Six letters in the bottom row are hidden. A only fits with T, and C only fits with G. Fill them in from left to right.'), next == null ? null : el('p', { class: 'pairbuttons' }, 'Which letter faces ', el('strong', {}, HBB.charAt(next)), '? ', ['A', 'T', 'C', 'G'].map((ch) => el('button', { type: 'button', class: `base ${ch}`, 'aria-label': ch, onclick: () => {
                    const above = HBB.charAt(next);
                    if (ch === pairOf(above)) {
                        solved.add(next);
                        render('Yes.');
                        dirty = true;
                    }
                    else
                        render(`Not that one. The letter above is ${above}, and ${above} only fits with ${pairOf(above)}.`);
                } }, ch))), say);
        };
        render();
        return box;
    }
    function quiz() {
        return guess('The chain this gene spells has 147 building blocks. How many letters does it take to spell them?', [
            { label: '147', reply: 'That would be one letter for each block. Count the letters under one bead in the picture.' },
            { label: '441', right: true, reply: 'Yes: three letters for each of the 147 blocks. Add one more group of three that means stop, and you get 444, exactly the length of the part of HBB that spells the protein.' },
            { label: '1,470', reply: 'Too many. Count the letters under one bead in the picture.' },
        ]);
    }
    function onward() {
        return recap('From a cheek cell to one letter', [
            'You have followed the whole path: a cell, its nucleus, a chromosome, the DNA, its letters, the copy, the chain and the folded protein, and seen how changing one letter changes a life.',
            'All your letters together, about three billion on each set of 23 chromosomes, are your [[genome]]. The next chapter shows how scientists read it, and how they find the genes in it.',
            'Everything from here on is the real genome. In the gene reader you can make the same change yourself, letter by letter, and try others.'
        ], [
            { href: '#/read', label: 'Next chapter: How a genome is read' },
            { href: '#/human/11/gene/HBB', label: 'Read the HBB gene yourself' },
            { href: '#/human/11?s=5226950&e=5227030', label: 'See these letters in place on chromosome 11' },
            { href: '#/relatives', label: 'Meet the relatives: Neandertals and Denisovans' },
            { href: '#/genomes', label: 'Compare with other living things' },
        ]);
    }
    function frame(now) {
        raf = requestAnimationFrame(frame);
        const elapsed = (now - last) / 1000, dt = Math.min(0.05, Number.isNaN(elapsed) ? 0 : elapsed);
        last = now;
        if (target != null) {
            lw += (target - lw) * (1 - Math.exp(-dt * 3.2));
            if (Math.abs(target - lw) < 0.003) {
                lw = target;
                target = null;
            }
            dirty = true;
        }
        const playing = proc >= 0;
        if (playing && p < 1) {
            p = calm ? 1 : Math.min(1, p + dt / 7);
            dirty = true;
        }
        const q8 = proc === ZOOM ? p : playing ? 1 : 0, q9 = proc === ZOOM + 1 ? p : 0, unz = smooth(0.25, 0.45, q8);
        const fold10 = proc === ZOOM + 2, sick11 = proc === ZOOM + 3, inProtein = fold10 || sick11;
        const W = !playing ? 10 ** lw : fold10 ? lerp(58, 11, smooth(0, 0.6, p)) : sick11 ? lerp(11, 20, smooth(0.3, 0.85, p))
            : lerp(lerp(6, 8.5, unz), 9.8, smooth(0.2, 0.5, q9));
        const t = playing ? 1 : 1 - smooth(6.3, 8.6, W), flat = smooth(0.55, 1, t); // t: 0 twisted, 1 ironed flat
        const big = smooth(30, 200, W), moving = !calm && !drag && (flat < 1 || inProtein) && !document.hidden;
        if (moving) {
            clock += dt;
            if (!inProtein)
                pitch += dt * 0.3 * (1 - big);
        }
        if (!moving && !dirty)
            return;
        dirty = false;
        let near = playing ? proc : 0;
        if (!playing)
            for (let i = 1; i < logs.length; i++)
                if (Math.abs(nth(logs, i) - lw) < Math.abs(nth(logs, near) - lw))
                    near = i;
        if (near !== stop)
            showStop(near);
        let pos = playing ? proc : logs.length - 1;
        if (!playing)
            for (let i = 0; i < logs.length - 1; i++) {
                const a = nth(logs, i), b = nth(logs, i + 1);
                if (lw >= b) {
                    pos = i + (a - lw) / (a - b);
                    break;
                }
            }
        pin.style.top = `${(Math.max(0, pos) / (STOPS.length - 1)) * 100}%`;
        const dpr = Math.min(2, devicePixelRatio > 0 ? devicePixelRatio : 1), w = canvas.clientWidth, h = canvas.clientHeight;
        if (w === 0)
            return;
        for (const c of [canvas, over])
            if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
                c.width = Math.round(w * dpr);
                c.height = Math.round(h * dpr);
            }
        where.textContent = `This picture is ${widthText(W)} wide: about ${times((w * 0.2646 * 1e6) / W)} times life size.`;
        const free = inProtein ? 1 : 1 - flat; // the flat steps face you squarely; the protein turns slowly
        const rx = pitch * free, ry = (yaw + 0.28 * Math.sin(clock * 0.3) * big) * free + (inProtein ? clock * 0.25 : 0);
        const cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry);
        const rot = [cy, 0, -sy, sy * sx, cx, cy * sx, sy * cx, -sx, cy * cx];
        const turn = ([x, y, z]) => [cy * x + sy * sx * y + sy * cx * z, cx * y - sx * z, -sy * x + cy * sx * y + cy * cx * z];
        const aspect = w / h, tan = Math.tan(FOV / 2), dist = W / 2 / (tan * aspect), npp = W / w;
        const base = { proj: perspective(FOV, aspect, dist * 0.05, dist * 40), dist, depth: 1, fog: [1, 1, 1], rot, keep: true, fogMax: 0.85 };
        const layer = (alpha, o) => { if (alpha > 0.01)
            stage.draw({ ...base, alpha, ...o }); };
        stage.draw({ ...base, keep: false });
        if (!playing)
            layer(smooth(9000, 32000, W), { beads: model.skin, rods: model.mito, front: 0, depth: 26000, minR: 1.3 * npp });
        if (!playing)
            layer(smooth(2500, 7000, W), { beads: model.shell, front: 0, depth: 5000, minR: 1.2 * npp });
        const inThreads = smooth(250, 560, W), slab = { front: 0.35 * W, depth: Math.min(0.9 * W, 5000) };
        if (!playing)
            layer(inThreads, { rods: model.threads, ...slab, minR: 1.0 * npp });
        if (!playing)
            layer(inThreads, { rods: model.chosen, beads: model.chosenJoints, ...slab, minR: 2.2 * npp });
        if (!playing)
            layer((1 - smooth(330, 700, W)) * smooth(12, 22, W), { rods: model.spools, front: 0.4 * W, depth: 0.9 * W });
        if (!playing)
            layer((1 - smooth(330, 700, W)) * smooth(12, 22, W), { rods: model.rope, beads: model.joints, front: 0.4 * W, depth: 0.9 * W, minR: 0.7 * npp });
        // the ladder itself: real letters, twisted, or ironed flat to read
        // letters: [where, letter, colour, opacity]; marks: [where, name, -1 pointer from below | 0 just above | 1 pointer from above]
        const inHelix = 1 - smooth(14, 28, W), letters = [], marks = [];
        const bag = () => ({ beads: [], rods: [] });
        if (inProtein && prot) {
            // haemoglobin: one chain folds, three join it with their haem discs; then Glu becomes Val and a second molecule sticks on
            const fold = fold10 ? smooth(0, 0.6, p) : 1, others = fold10 ? smooth(0.6, 0.9, p) : 1;
            const swap = sick11 ? smooth(0, 0.25, p) : 0, arrive = sick11 ? smooth(0.3, 0.85, p) : 0, second = sick11 ? smooth(0.3, 0.42, p) : 0;
            const MUTED = { alpha: hex('#c9b9d4'), beta: hex('#b9c4d6') }, HAEM = hex('#8e1b1b'), IRON = hex('#d9822b');
            const chainInto = (out, pts, c, shift, own) => {
                let prev = null;
                pts.forEach((P0, k) => {
                    const P = add(P0, shift), six = c.beta && k + c.start === 6;
                    const colour = own || six ? aaColour(c.seq.charAt(k)) : c.beta ? MUTED.beta : MUTED.alpha;
                    out.beads.push(...P, 0, 0, 0, six ? lerp(0.3, 0.42, swap) : 0.14, ...colour);
                    if (prev && len(sub(P, prev)) < 0.45)
                        out.rods.push(...prev, ...P, 0.06, ...col.ink);
                    prev = P;
                });
            };
            const hemesInto = (out, list, shift) => {
                list.forEach((hm) => {
                    const F = add(hm.fe, shift), n = hm.normal;
                    out.rods.push(...sub(F, mul(n, 0.05)), ...add(F, mul(n, 0.05)), 0.45, ...HAEM);
                    out.beads.push(...F, 0, 0, 0, 0.13, ...IRON);
                });
            };
            const origin = [0, 0, 0];
            const c2 = K_CHAINS(prot), mid2 = mul(c2.flatMap((c) => c.pts).reduce((a, b) => add(a, b), origin), 1 / c2.reduce((n, c) => n + c.pts.length, 0));
            const zero = mul(mid2, -0.5 * arrive);
            const N = prot.normal, K = prot.sickle, depth = { depth: W * 0.7, fogMax: 0.45, minR: 1.2 * npp };
            const one = bag(), rest = bag();
            N.chains.forEach((c, ci) => {
                const kc = K.chains[ci];
                const pts = c.pts.map((P, k) => mix(P, kc?.pts[k] ?? P, swap));
                const sc = swap > 0.5 && kc ? kc : c;
                if (ci === 1) {
                    const n = pts.length;
                    chainInto(one, pts.map((P, k) => mix([(k - (n - 1) / 2) * 0.38, 0, 0], P, fold)), sc, zero, true);
                    const six = pts[6 - c.start];
                    if (fold > 0.97 && six)
                        marks.push([add(mix([(6 - c.start - (n - 1) / 2) * 0.38, 0, 0], six, fold), zero), swap > 0.5 ? 'Val, was Glu' : 'Glu, from GAG', 1]);
                }
                else
                    chainInto(rest, pts, sc, zero, false);
            });
            hemesInto(rest, N.hemes.map((hm, i) => ({ fe: mix(hm.fe, K.hemes[i]?.fe ?? hm.fe, swap), normal: hm.normal })), zero);
            layer(1, { ...one, ...depth });
            layer(others, { ...rest, ...depth });
            const haem = N.hemes[1];
            if (fold10 && others > 0.9 && haem)
                marks.push([add(haem.fe, zero), 'haem: carries oxygen', -1]);
            if (second > 0.01) {
                const two = bag(), shift = add(zero, mul(unit(mid2), 9 * (1 - arrive)));
                c2.forEach((c) => { chainInto(two, c.pts, c, shift, false); });
                hemesInto(two, K.hemes.slice(4), shift);
                layer(second, { ...two, ...depth });
                const hc = K.chains.find((c) => c.id === 'H'), spot = hc?.pts[6 - hc.start];
                if (arrive > 0.97 && spot)
                    marks.push([add(spot, shift), 'its Val fits a pocket here', -1]);
            }
        }
        else if (playing && !inProtein) {
            // the ladder opens, a copy (RNA) grows along the bottom row, then the copy is read in threes
            const mid = lerp((HBB.length - 1) / 2, 10, smooth(0, 0.25, q8)), copyN = smooth(0.45, 0.95, q8) * 21;
            const fade = smooth(0, 0.3, q9), gap = smooth(0.3, 0.5, q9) * 0.3, aaN = smooth(0.5, 0.95, q9) * 7;
            const topY = 1 + 1.5 * unz, yc = lerp(0.75 * unz, 1.2, fade);
            const X = (i) => (i - mid) * RISE + Math.floor(Math.min(i, 20) / 3) * gap - 3 * gap;
            const dna = bag(), rna = bag();
            let pa = null, pb = null, pr = null;
            for (let i = 0; i < HBB.length; i++) {
                const b = HBB.charAt(i), x = X(i), A = [x, topY - yc, 0], B = [x, -1 - yc, 0];
                dna.beads.push(...A, 0, 0, 0, 0.17, ...col.ink, ...B, 0, 0, 0, 0.17, ...col.ink);
                dna.rods.push(...A, x, topY - 0.94 - yc, 0, 0.135, ...baseCol(b), ...B, x, -0.06 - yc, 0, 0.135, ...baseCol(pairOf(b)));
                if (pa && pb)
                    dna.rods.push(...pa, ...A, 0.085, ...col.ink, ...pb, ...B, 0.085, ...col.ink);
                pa = A;
                pb = B;
                if (fade < 0.6)
                    letters.push([[x, topY - 0.5 - yc, 0], b, '#fff', 1 - fade], [[x, -0.5 - yc, 0], pairOf(b), '#fff', 1 - fade]);
                const grow = Math.min(1, copyN - i);
                if (grow > 0) {
                    const R = [x, 1 - yc, 0];
                    rna.beads.push(...R, 0, 0, 0, 0.17 * grow, ...col.stain);
                    rna.rods.push(...R, x, 1 - 0.94 * grow - yc, 0, 0.135 * grow, ...baseCol(b));
                    if (pr)
                        rna.rods.push(...pr, ...R, 0.085, ...col.stain);
                    pr = R;
                    if (grow > 0.6)
                        letters.push([[x, 0.5 - yc, 0], b === 'T' ? 'U' : b, '#fff', 1]);
                    if (q8 < 1 && grow < 1)
                        marks.push([R, 'new letters join here', 1]);
                }
            }
            layer(1 - fade, { ...dna, depth: 3, fogMax: 0 });
            layer(1, { ...rna, depth: 3, fogMax: 0 });
            if (aaN > 0) { // the chain of building blocks, one per group of three
                const chain = bag();
                let prev = null;
                for (let k = 0; k < Math.ceil(aaN); k++) {
                    const g = Math.min(1, aaN - k), P = [X(3 * k + 1), 2.3 - yc, 0], aa = AA[k] ?? 'X';
                    chain.beads.push(...P, 0, 0, 0, 0.36 * g, ...aaColour(aa));
                    if (prev)
                        chain.rods.push(...prev, ...P, 0.09, ...col.ink);
                    prev = P;
                    if (g > 0.5)
                        marks.push([[P[0], P[1] + 0.25, 0], AMINO[aa]?.[0] ?? '???', 0]);
                }
                layer(1, { ...chain, depth: 3, fogMax: 0 });
            }
        }
        else if (inHelix > 0.01) {
            const beads = [], rods = [], tw = TWIST * (1 - t), off = lerp(GROOVE, Math.PI, t), mid = (HBB.length - 1) / 2, rung = lerp(0.1, 0.135, flat);
            let pa = null, pb = null;
            for (let i = 0; i < HBB.length; i++) {
                const base1 = HBB.charAt(i), hide = GAME.includes(i) && !solved.has(i), mate = pairOf(base1), a = (i - mid) * tw, x = (i - mid) * RISE;
                const A = [x, Math.cos(a), Math.sin(a)], B = [x, Math.cos(a + off), Math.sin(a + off)];
                const m1 = mix(A, B, 0.47), m2 = mix(A, B, 0.53);
                beads.push(...A, 0, 0, 0, 0.17, ...col.ink, ...B, 0, 0, 0, 0.17, ...col.ink);
                rods.push(...A, ...m1, rung, ...baseCol(base1), ...B, ...m2, rung, ...(hide && flat > 0.5 ? col.hidden : baseCol(mate)));
                if (pa && pb)
                    rods.push(...pa, ...A, 0.085, ...col.ink, ...pb, ...B, 0.085, ...col.ink);
                pa = A;
                pb = B;
                letters.push([mix(A, B, 0.25), base1, '#fff'], [mix(A, B, 0.75), hide ? '?' : mate, hide ? inkCss : '#fff']);
            }
            layer(inHelix, { beads, rods, depth: 1.3 + Math.abs(sy) * W * 0.5, fogMax: 0.5 });
        }
        // words and letters, drawn flat on top
        g2.setTransform(dpr, 0, 0, dpr, 0, 0);
        g2.clearRect(0, 0, w, h);
        const scale = h / 2 / tan, px = (q) => { const [x, y, z] = turn(q); return [w / 2 + (x * scale) / (dist - z), h / 2 - (y * scale) / (dist - z)]; };
        g2.textAlign = 'center';
        g2.textBaseline = 'middle';
        if (flat > 0.3) {
            const step = (RISE * scale) / dist;
            g2.globalAlpha = smooth(0.6, 1, flat);
            g2.font = `700 ${Math.min(17, step * 0.6)}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
            if (step >= 11)
                for (const [q, ch, fill, a = 1] of letters) {
                    const [x, y] = px(q);
                    g2.globalAlpha = a * smooth(0.6, 1, flat);
                    g2.fillStyle = fill;
                    g2.fillText(ch, x, y + 0.5);
                }
        }
        g2.font = '600 13px "Avenir Next", Avenir, "Segoe UI", system-ui, sans-serif';
        g2.lineJoin = 'round';
        g2.lineWidth = 4;
        g2.strokeStyle = '#fff';
        g2.fillStyle = inkCss;
        for (const [q, text, kind] of marks) { // names on the played steps: 1 and -1 have a pointer line from above or below, 0 sits just above
            const [x, y] = px(q);
            g2.globalAlpha = 1;
            const up = kind > 0 ? -1 : 1; // -1 points from below, so two nearby names do not collide
            if (kind !== 0) {
                g2.beginPath();
                g2.lineWidth = 1.5;
                g2.strokeStyle = inkCss;
                g2.moveTo(x, y + 4 * up);
                g2.lineTo(x, y + 20 * up);
                g2.stroke();
            }
            const ty = kind !== 0 ? Math.min(h - 12, Math.max(12, y + 30 * up)) : y - 12;
            g2.lineWidth = 4;
            g2.strokeStyle = '#fff';
            g2.strokeText(text, x, ty);
            g2.fillText(text, x, ty);
        }
        for (const [q, text, lo, hi] of playing ? [] : LABELS) {
            const a = smooth(lo, lo * 1.25, W) * (1 - smooth(hi * 0.8, hi, W));
            if (a < 0.02)
                continue;
            const [x, y] = px(q);
            g2.globalAlpha = a;
            g2.beginPath();
            g2.lineWidth = 1.5;
            g2.strokeStyle = inkCss;
            g2.moveTo(x, y - 4);
            g2.lineTo(x, y - 20);
            g2.stroke();
            const ty = Math.max(12, y - 30);
            g2.lineWidth = 4;
            g2.strokeStyle = '#fff';
            g2.strokeText(text, x, ty);
            g2.fillText(text, x, ty);
        }
        g2.globalAlpha = 1;
    }
    // ----- turning and zooming -----
    let drag = null;
    const fingers = new Map();
    canvas.addEventListener('pointerdown', (e) => { fingers.set(e.pointerId, [e.clientX, e.clientY]); drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
        if (!fingers.has(e.pointerId))
            return;
        if (fingers.size === 2) { // pinch
            const gap = () => { const [a, b] = [...fingers.values()]; if (!a || !b)
                return 1; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); return d === 0 ? 1 : d; };
            const before = gap();
            fingers.set(e.pointerId, [e.clientX, e.clientY]);
            nudge(Math.log10(before / gap()));
            return;
        }
        fingers.set(e.pointerId, [e.clientX, e.clientY]);
        if (!drag)
            return;
        pitch += (e.clientY - drag[1]) * 0.01;
        yaw = Math.max(-1.2, Math.min(1.2, yaw + (e.clientX - drag[0]) * 0.008));
        drag = [e.clientX, e.clientY];
        dirty = true;
    });
    const drop = (e) => { fingers.delete(e.pointerId); drag = null; };
    canvas.addEventListener('pointerup', drop);
    canvas.addEventListener('pointercancel', drop);
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); nudge(e.deltaY * (e.ctrlKey ? 0.006 : 0.0012)); }, { passive: false });
    canvas.addEventListener('keydown', (e) => {
        const k = e.key;
        if (k === '+' || k === '=')
            nudge(-0.2);
        else if (k === '-')
            nudge(0.2);
        else if (k === 'ArrowUp')
            pitch -= 0.15;
        else if (k === 'ArrowDown')
            pitch += 0.15;
        else if (k === 'ArrowLeft')
            yaw = Math.max(-1.2, yaw - 0.1);
        else if (k === 'ArrowRight')
            yaw = Math.min(1.2, yaw + 0.1);
        else
            return;
        e.preventDefault();
        dirty = true;
    });
    const onResize = () => { dirty = true; };
    window.addEventListener('resize', onResize);
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); stage.lose(); };
}
//# sourceMappingURL=journey.js.map