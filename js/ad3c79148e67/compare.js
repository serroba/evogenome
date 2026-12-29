// "Compare two": any two living things side by side, from whole cells down to single protein building blocks.
// Four steps: two cell models; their chromosomes to one scale; both genomes to zoom through together, from whole
// genomes down to single letters, with every matched gene joined to its counterpart; one matched gene, aligned.
// Models and teaching text are in comparing.ts, the zooming logic in zooming.ts. Hand-written teaching text: NOT yet
// reviewed by a biologist.
import * as data from "./data.js";
import { comparePairSchema } from "./schemas.js";
import { guide, plain } from "./teach.js";
import { el, put, fmt, bp, link, remember, hex } from "./ui.js";
import { createStage, perspective } from "./gl.js";
import { align } from "./align.js";
import { PARTS, PART_ORDER, KINDS, THREADS, kindOf, partsCompared, buildCell, standing, lying, along, between, orient, pairFile, median, pickMatch, columns, FAMOUS, } from "./comparing.js";
import { layout, toG, fromG, clampView, zoomAt, level, links, within, nearest, follow, fly, around, letterPairs, tooLong, likeness, other, lerp, } from "./zooming.js";
import { copiesShown, differences, firstDifference, rung } from "./arc.js";
const FOV = (30 * Math.PI) / 180;
const STEPS = ['Two cells', 'The chromosomes, to scale', 'Zoom through both genomes', 'One gene, letter by letter'];
const RIBBON = ['#7a2e8e', '#2466d6', '#1f9d55', '#c98a00', '#d63a3a', '#0f8a8a', '#8a5a2b', '#5c6f66'];
const COLUMN_COLOUR = { same: '#1f9d55', alike: '#c98a00', diff: '#d63a3a', gap: '#c9d3cc' };
const BASE = { A: '#1f9d55', C: '#2466d6', G: '#c98a00', T: '#d63a3a' };
const SPACING = 0.38; // between two building blocks in step 4
const WORLD = 4.2; // how wide steps 2 and 3 are, in scene units
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const mixRGB = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const micro = (um) => (um >= 1 ? `${fmt(um)} thousandths of a millimetre` : `${um.toFixed(1)} thousandths of a millimetre`);
const nuclear = (m) => m.chromosomes.filter((c) => c.type === 'Chromosome');
const pct = (n, of) => `${of > 0 ? Math.round((100 * n) / of) : 0}%`;
const rgba = (c, a) => `rgba(${String(Math.round(c[0] * 255))},${String(Math.round(c[1] * 255))},${String(Math.round(c[2] * 255))},${String(a)})`;
function letters(n) {
    if (n >= 1e6)
        return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)} million letters`;
    if (n >= 1e3)
        return `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)} thousand letters`;
    return `${String(Math.max(1, Math.round(n)))} letters`;
}
/** Turning by pitch (about x) then yaw (about y): the 3x3 matrix for gl.ts, and the same turn for points drawn on the flat overlay. */
function turner(pitch, yaw) {
    const cx = Math.cos(pitch), sx = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
    return {
        rot: [cy, 0, -sy, sy * sx, cx, cy * sx, sy * cx, -sx, cy * cx],
        turn: ([x, y, z]) => [cy * x + sy * sx * y + sy * cx * z, cx * y - sx * z, -sy * x + cy * sx * y + cy * cx * z],
    };
}
// What step 3 shows at each depth, why, and what to try. Hand-written teaching text: NOT yet reviewed by a biologist.
const DEPTH = {
    genomes: ['Both genomes, end to end: the first above, the second below, each chromosome a rod. Each thread joins a gene to its counterpart in the other genome.',
        'Two genes are counted as counterparts when each one\'s protein is the closest match the other has in the other genome, checked both ways round, and the match is too good to be chance. Such genes come from one gene in the shared ancestor. '
            + 'Threads that run together in bundles show genes that have kept their order since the two lines split; a tangle means the chromosomes have been cut and rejoined many times. '
            + 'Each genome fills the same width here, so the two rows are not to one scale. The method misses some true matches and can mix up two close copies of a gene.',
        'Scroll or pinch over either genome to zoom in: the other follows, showing the stretch that goes with it. Or choose a gene below and fly to it.'],
    genes: ['Single genes, each a block on its chromosome. Coloured genes have a counterpart in the other genome, joined by a band: green when their proteins are nearly the same, through yellow, to red when they have drifted far apart. Grey genes have no counterpart found.',
        'Bands running side by side mean the neighbours are the same in both genomes: that stretch has kept its order since the two lines split. Grey genes are where the two differ most: genes lost or gained by one line, or changed beyond recognition.',
        'Click a gene to read about it. Keep zooming into one to see its parts.'],
    parts: ['Each gene in its pieces: the thick blocks code for protein; the thin line between them is copied and then cut out. Red marks above or below a gene are coding letters that differ from its counterpart.',
        'To compare two genes letter by letter, their proteins are lined up first, and each pair of matched building blocks pairs the three DNA letters that spell them. Only the coding letters can be paired this way.',
        'Zoom into a red mark to see the two letters.'],
    stripes: ['Each coloured stripe is one DNA letter of each genome. Rungs join each coding letter to the letter it stands for in the other genome: green where they are the same, red where they differ.',
        'Most differences between two close relatives are single letters. Many change nothing: several three-letter codons spell the same building block.',
        'Zoom in a little more to read the letters.'],
    letters: ['The DNA letters of both genomes, lined up. Each rung joins a coding letter to its counterpart: green where the two are the same, red where they differ.',
        'Most differences between two close relatives are single letters. Many change nothing: several three-letter codons spell the same building block. Letters with no rung are outside the coding parts, which cannot be paired this way.',
        'Drag sideways to move along; the other genome moves with you, letter for letter. Zoom out to see where you are.'],
};
// The same, for two of the reference human, the Neandertal and the Denisovan: all three were read against the human
// reference, so both rows show the same positions and move together. Hand-written: NOT yet reviewed by a biologist.
const SAME_DEPTH = {
    genomes: ['Both genomes, end to end, on the same human chromosomes. The stripe between them is darker red where the two differ more often, letter by letter. Pale stretches could not be read in one of them.',
        'Neandertal and Denisovan DNA was read in short broken pieces from bones tens of thousands of years old, then lined up against the human reference genome. So all three share its positions: the rows line up exactly, all the way along. '
            + 'Only letters that both genomes could read with confidence are compared; repeats and other stretches that short pieces cannot place are left out.',
        'Scroll or pinch to zoom in: both rows move together. Or choose a gene below and fly to it, or press "Next difference".'],
    genes: ['Single genes, each a block on its chromosome, the same genes in both. Green genes make the same protein in both; yellow ones differ in at least one building block. The stripe between the rows shows how often the letters differ.',
        'These are close relatives: their genes are the same genes, in the same order. Most of their differences are single letters, and most of those lie between genes or in the parts of genes that are cut out.',
        'Click a gene to read about it. Keep zooming into one to see its parts.'],
    parts: ['Each gene in its pieces: the thick blocks code for protein; the thin line between them is copied and then cut out. Red marks are letters where the two differ.',
        'Each genome has two copies of every chromosome, one from each parent. A letter counts as different when the two genomes do not carry the same pair of letters there.',
        'Zoom into a red mark to see the letters.'],
    stripes: ['Each coloured stripe is one DNA letter of each genome. Rungs join each letter to the same letter in the other: green where they are the same, red where they differ, yellow where they share one of their two copies.',
        'Letters with no rung could not be read in one of the two genomes.',
        'Zoom in a little more to read the letters.'],
    letters: ['The DNA letters of both genomes, letter for letter. Green rungs: the same. Red: different. Yellow: they share one of their two copies. A small letter means only one of that genome\'s two copies has it; the other copy has the human reference letter. A dash could not be read.',
        'Most differences between two close relatives are single letters. Many change nothing: they lie outside genes, or several three-letter codons spell the same building block.',
        'Drag sideways to move along, or press "Next difference" to jump to the next letter where they differ.'],
};
/** The reference human and the two archaic genomes share one set of positions. */
const sharePositions = (slug) => slug === 'human' || data.isArchaic(slug);
export function showCompare(view, params) {
    const canvas = el('canvas', { class: 'helix', tabindex: '0', role: 'img' });
    const over = el('canvas', { class: 'helixover', 'aria-hidden': 'true' });
    const where = el('p', { class: 'where', 'aria-live': 'polite' });
    const pickers = el('div', { class: 'pickers' }), tabs = el('ol', { class: 'steptabs' });
    const panel = el('section', { class: 'step', 'aria-live': 'polite' }), nav = el('span', { class: 'stepnav' }), tools = el('span', { class: 'stepnav' });
    const guideBox = el('div', { class: 'guide' }), card = el('div', { class: 'genecard', hidden: true });
    const diffSay = el('p', { class: 'fine', 'aria-live': 'polite' }); // which difference is on screen
    const anySay = el('span', { class: 'fine', 'aria-live': 'polite' }); // where "Next difference" went, along the whole genome
    const btn = (name, title, fn, cls = '') => el('button', { type: 'button', title, class: cls, onclick: fn }, name);
    // a gene page: the archaic genomes have none of their own, so theirs is the reference's
    const reading = (o, chrom, gene) => (data.isArchaic(o.slug)
        ? el('a', { href: link('human', chrom, gene) }, `Read ${gene} in the human reference`)
        : el('a', { href: link(o.slug, chrom, gene) }, `Read ${gene} in ${o.common}`));
    put(view, el('section', { class: 'intro tight' }, el('h1', {}, 'Compare two living things'), el('p', {}, 'Choose any two. Start with their cells, then zoom in to their chromosomes, their genes, and the building blocks of one protein, to see what they share and where they differ.')), pickers, tabs, el('div', { class: 'trackwrap' }, el('div', { class: 'controls' }, where, tools, nav), el('div', { class: 'helixwrap compare' }, canvas, over)), panel);
    let made = null;
    try {
        made = createStage(canvas);
    }
    catch (e) {
        console.warn(e);
    }
    const flatCtx = over.getContext('2d');
    if (!made || !flatCtx) {
        put(panel, el('p', { class: 'warn' }, 'This chapter needs WebGL2, which this browser does not offer. You can still ', el('a', { href: '#/genomes' }, 'explore the real genomes'), '.'));
        return () => undefined;
    }
    const stage = made, g2 = flatCtx;
    const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    const inkCss = css('--ink'), ink = hex(inkCss), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const GREY = hex('#c9d3cc'), LIGHT = hex('#e4dcea'), STAIN = hex(css('--stain')), RED = hex('#d63a3a'), GREEN = hex('#1f9d55'), AMBER = hex('#c98a00');
    // ----- state; everything a link needs is in the address -----
    const asked = Math.round(Number(params.get('step') ?? '1'));
    let step = Math.min(STEPS.length, Math.max(1, Number.isFinite(asked) ? asked : 1)) - 1;
    let focus = null, toScale = params.get('scale') === 'true';
    let wantGene = params.get('gene');
    const wantAt = /^(.+):(\d+)-(\d+)$/.exec(params.get('at') ?? '');
    let orgs = [], A = null, B = null, metaA = null, metaB = null;
    let cellA = null, cellB = null, kindA = 'ape', kindB = 'ape';
    let rows = null, rowsError = null, picked = null;
    let lengths = null;
    let pitch = 0.3, chromPitch = 0, yaw = 0, clock = 0, last = 0, raf = 0, dirty = true, lay = step >= 2 ? 1 : 0;
    let alnW = 0, alnX = 0; // step 4: how wide the view is, and where it is centred, in bead spacings
    let alive = true;
    const gone = () => !alive;
    // step 3: both genomes along two lines, each with its own view; the one last moved leads, the other follows it
    let lay2 = null, linked = null, lead = 'a';
    const views = { a: { c: 0, w: 1 }, b: { c: 0, w: 1 } };
    let flight = null;
    let chosen = null;
    const genes = new Map(); // slug/chrom
    const matchOf = { a: new Map(), b: new Map() }; // chrom|start|name
    const seqs = { a: null, b: null };
    const seqWanted = { a: '', b: '' };
    const lettered = new Map(); // by the match's row number
    let shownLevel = null;
    let diffAt = -1; // which difference of the chosen pair was flown to last
    let cardGene = null; // the gene the card is about
    const px = () => Math.max(1, canvas.clientWidth * 0.86); // how many pixels a row is wide
    // the reference human, the Neandertal and the Denisovan: one set of positions, so the rows move as one
    let same = false;
    // an archaic genome with any other organism: its genes are matched through the human reference's (see stand below)
    let via = false, archaicName = '';
    let stripe = null, stripeTop = 1; // per chromosome, per window: [both read, differ]
    let refText = null, refWanted = ''; // the reference letters around the view
    const address = () => {
        const q = new URLSearchParams({ a: A?.slug ?? '', b: B?.slug ?? '', step: String(step + 1) });
        if (toScale)
            q.set('scale', 'true');
        if (step === 2 && chosen)
            q.set('gene', chosen.gene.n);
        else if (picked)
            q.set('gene', picked.match[0]);
        if (step === 2 && lay2 && views.a.w < lay2.a.total * 0.9) {
            const { i, pos } = fromG(lay2.a, views.a.c), name = lay2.a.names[i] ?? '';
            q.set('at', `${name}:${String(Math.max(0, Math.round(pos - views.a.w / 2)))}-${String(Math.round(pos + views.a.w / 2))}`);
        }
        return `#/compare?${q.toString()}`;
    };
    let saveTimer;
    const save = () => { history.replaceState(null, '', address()); remember('compare', step, STEPS.length, STEPS[step] ?? ''); };
    const saveLater = () => { clearTimeout(saveTimer); saveTimer = setTimeout(save, 250); };
    // ----- loading -----
    void (async () => {
        orgs = await data.compareCatalog();
        const by = (s) => orgs.find((o) => o.slug === s);
        A = by(params.get('a')) ?? by('yeast') ?? orgs[0] ?? null;
        B = by(params.get('b')) ?? by('human') ?? orgs[1] ?? null;
        if (A && A.slug === B?.slug)
            B = orgs.find((o) => o.slug !== A?.slug) ?? null;
        if (!A || !B || gone())
            return;
        const a = A, b = B;
        kindA = kindOf(a.slug, a.kind);
        kindB = kindOf(b.slug, b.kind);
        cellA = buildCell(kindA, THREADS[a.slug] ?? 2, 3);
        cellB = buildCell(kindB, THREADS[b.slug] ?? 2, 5);
        drawPickers();
        [metaA, metaB] = await Promise.all([data.meta(a.slug), data.meta(b.slug)]);
        const la = nuclear(metaA).map((c) => c.length), lb = nuclear(metaB).map((c) => c.length);
        lengths = { a: la, b: lb };
        lay2 = { a: layout(nuclear(metaA)), b: layout(nuclear(metaB)) };
        views.a = { c: lay2.a.total / 2, w: lay2.a.total };
        views.b = { c: lay2.b.total / 2, w: lay2.b.total };
        if (wantAt && lay2.a.index.has(wantAt[1] ?? '')) {
            const s = toG(lay2.a, wantAt[1] ?? '', Number(wantAt[2])) ?? 0, e = toG(lay2.a, wantAt[1] ?? '', Number(wantAt[3])) ?? 0;
            views.a = clampView({ c: (s + e) / 2, w: Math.max(1, e - s) }, lay2.a.total, px());
        }
        same = sharePositions(a.slug) && sharePositions(b.slug);
        const old = [a, b].find((o) => data.isArchaic(o.slug));
        via = !same && old !== undefined;
        archaicName = old?.common ?? '';
        if (same) {
            const [first, second] = a.order <= b.order ? [a, b] : [b, a];
            data.archaicWindows().then((w) => {
                stripe = w.pairs[`${first.slug}__${second.slug}`] ?? null;
                const rates = Object.values(stripe ?? {}).flat().filter(([n]) => n > w.window / 4).map(([n, d]) => d / n).sort((x, y) => x - y);
                stripeTop = Math.max(1e-6, rates[Math.floor(rates.length * 0.98)] ?? 1e-3); // nearly the most often they differ
                dirty = true;
            }, (e) => { console.warn(e); });
        }
        showStep();
        dirty = true;
        try {
            // an archaic genome next to anything but the reference or the other: matched through the reference's genes
            const human = orgs.find((o) => o.slug === 'human'), stand = (o) => (!same && human && data.isArchaic(o.slug) ? human : o);
            const pa = stand(a), pb = stand(b);
            const pair = await data.json(pairFile(pa, pb), comparePairSchema);
            rows = orient(pair, pa.slug);
            linked = links(rows, lay2.a, lay2.b);
            for (const l of linked.all) {
                matchOf.a.set(`${l.m[1]}|${String(l.m[2])}|${l.m[0]}`, l);
                matchOf.b.set(`${l.m[5]}|${String(l.m[6])}|${l.m[4]}`, l);
            }
        }
        catch (e) {
            console.warn(e);
            rowsError = 'The matched genes for these two have not been built yet.';
        }
        if (gone())
            return;
        if (step === 2 && wantGene !== null)
            await flyToName(wantGene, true);
        else if (step === 3)
            await pick(wantGene);
        if (step === 2)
            settle();
        showStep();
        dirty = true;
    })();
    async function pick(name) {
        const m = rows ? pickMatch(rows, name) : null;
        wantGene = null;
        if (m)
            await pickExact(m);
        else
            picked = null;
    }
    async function pickExact(m) {
        if (!A || !B)
            return;
        if (picked?.match === m)
            return;
        picked = { match: m, aln: null, cols: [], note: null };
        const read = async (slug, name2, chrom, start) => {
            const gene = (await data.genesOn(slug, chrom)).find((g) => g.n === name2 && g.s === start);
            const coding = gene ? await data.readCoding(slug, chrom, gene) : null;
            return coding ? coding.protein.replace(/\*$/, '') : null;
        };
        try {
            const [pa, pb] = await Promise.all([read(A.slug, m[0], m[1], m[2]), read(B.slug, m[4], m[5], m[6])]);
            if (picked.match !== m)
                return;
            if (pa === null || pb === null) {
                picked.note = 'The protein of one of these genes could not be read.';
                return;
            }
            const aln = align(pa, pb);
            picked.aln = aln;
            picked.cols = columns(aln.rows[0], aln.rows[1]);
            picked.note = `${A.common} ${m[0]}: ${fmt(pa.length)} building blocks; ${B.common} ${m[4]}: ${fmt(pb.length)}.`;
            alnW = Math.max(24, picked.cols.length + 4);
            alnX = picked.cols.length / 2;
        }
        catch (e) {
            console.warn(e);
            picked.note = 'The two proteins could not be read.';
        }
        dirty = true;
    }
    // ----- the page around the picture -----
    function drawPickers() {
        const select = (side, current) => {
            const s = el('select', { 'aria-label': side === 'a' ? 'First living thing' : 'Second living thing' }, orgs.map((o) => el('option', { value: o.slug, selected: o.slug === current?.slug, disabled: o.slug === (side === 'a' ? B : A)?.slug }, `${o.common} (${o.kind.toLowerCase()})`)));
            s.onchange = () => { go(side === 'a' ? s.value : A?.slug ?? '', side === 'b' ? s.value : B?.slug ?? ''); };
            return s;
        };
        put(pickers, 'Compare ', select('a', A), ' with ', select('b', B), btn('Swap', 'Swap the two', () => { go(B?.slug ?? '', A?.slug ?? ''); }));
    }
    function go(a, b) {
        location.hash = `#/compare?${new URLSearchParams({ a, b, step: String(step + 1) }).toString()}`;
    }
    function goTo(i) {
        step = Math.min(STEPS.length - 1, Math.max(0, i));
        if (step === 3 && rows && !picked)
            void pick(chosen?.link?.m[0] ?? wantGene).then(() => { showStep(); });
        showStep();
        dirty = true;
    }
    function showStep() {
        save();
        put(tabs, STEPS.map((name, i) => el('li', {}, el('button', { type: 'button', class: i === step ? 'on' : '', 'aria-current': i === step ? 'step' : null, onclick: () => { goTo(i); } }, el('b', {}, String(i + 1)), el('span', { class: 'name' }, ` ${name}`)))));
        put(nav, step > 0 ? btn('Back', `Back to: ${STEPS[step - 1] ?? ''}`, () => { goTo(step - 1); }) : null, step < STEPS.length - 1 ? btn(`Next: ${STEPS[step + 1] ?? ''}`, 'Next step', () => { goTo(step + 1); }, 'go') : null);
        put(tools, step === 0 ? btn(toScale ? 'Same size' : 'True sizes', toScale ? 'Draw both cells the same size' : 'Draw both cells to one scale', () => { toScale = !toScale; showStep(); dirty = true; }) : null, step === 2 ? [btn('Zoom in', 'Zoom in (+)', () => { zoomLead(0.4); }), btn('Zoom out', 'Zoom out (-)', () => { zoomLead(2.5); }),
            btn('Whole genomes', 'Show both genomes whole (0)', () => { flyTo(null); }),
            same ? btn('Next difference', 'Fly to the next letter, after the middle of the view, where the two differ (n)', () => { void nextAnywhere(); }, 'go') : null] : null, step === 3 ? [btn('+', 'Zoom in (+)', () => { zoom(0.6); }), btn('−', 'Zoom out (-)', () => { zoom(1 / 0.6); })] : null);
        if (!A || !B) {
            put(panel, el('p', {}, 'Loading…'));
            return;
        }
        shownLevel = null;
        put(panel, el('p', { class: 'count' }, `Step ${step + 1} of ${STEPS.length}`), el('h2', {}, STEPS[step]), guideBox, step === 2 ? card : null, extra(A, B));
        card.hidden = step !== 2 || chosen === null;
        showGuide();
    }
    /** The guide for the step; for step 3, for how far in the view is. */
    function showGuide() {
        if (!A || !B)
            return;
        const t = step === 2 ? depthText() : text(A, B);
        canvas.setAttribute('aria-label', `3D model, step ${step + 1} of ${STEPS.length}: ${STEPS[step] ?? ''}. ${plain(t.see)}`);
        put(guideBox, guide({ ...t, whyTitle: 'Why it is drawn this way' }));
    }
    function depthText() {
        const [see, why, tr] = (same ? SAME_DEPTH : DEPTH)[shownLevel ?? 'genomes'];
        return { see, why, try: tr };
    }
    function text(a, b) {
        const ka = KINDS[kindA], kb = KINDS[kindB];
        switch (step) {
            case 0: return {
                see: `Models of two cells, cut open so you can look in: ${ka.cell} of ${a.common}, and ${kb.cell} of ${b.common}, each named under it. `
                    + (kindA === kindB ? 'The two are drawn from the same model: at this level, their cells look alike.' : 'Parts only one of them has are named in the picture.'),
                why: 'Every living cell has the same basic kit: a skin, DNA, and ribosomes that build proteins from it. That shared kit is one of the signs that all life on Earth comes from one ancestor; the differences show how far two branches have grown apart. '
                    + 'Shapes are simplified and sizes are typical textbook values. Far fewer small parts are drawn than a real cell holds.',
                try: 'Drag to turn the cells. Choose a part in the list below to light it up in both. Then press "True sizes" to see the two cells to one scale.'
            };
            case 1: {
                const ca = metaA ? nuclear(metaA) : [], cb = metaB ? nuclear(metaB) : [];
                const sum = (cs) => cs.reduce((s, c) => s + c.length, 0);
                return {
                    see: `Every chromosome of ${a.common} (above) and ${b.common} (below), drawn to one scale. ${a.common}: ${bp(sum(ca))} in ${ca.length} ${ca.length === 1 ? 'piece' : 'pieces'}. ${b.common}: ${bp(sum(cb))} in ${cb.length} ${cb.length === 1 ? 'piece' : 'pieces'}. Darker stretches hold more genes.`,
                    why: 'Each chromosome is drawn once, as the reference genome lists it, although most of these cells hold two copies of each. The small rings of DNA inside mitochondria and chloroplasts are left out. '
                        + 'A bigger genome does not mean a more complicated living thing: much of a large genome is long stretches between genes.',
                    try: 'Drag to turn the rows. Then go on to zoom through the two genomes together.'
                };
            }
            default: return {
                see: picked
                    ? `The protein of ${picked.match[0]} in ${a.common} (top) and of ${picked.match[4]} in ${b.common} (bottom), lined up. Each bead is one building block (amino acid). `
                        + 'Green rungs join blocks that are the same in both; yellow ones join different blocks that behave alike. Red beads are different. A gap means one protein has blocks the other lacks.'
                    : 'Choose a gene below.',
                why: 'Most changes to a protein break it, so the parts a protein cannot work without change most slowly; they are often the ones still the same after hundreds of millions of years. '
                    + '"Behave alike" means the swap scores above zero in BLOSUM62, a table of which swaps are common in real proteins. Only the stretch that lines up is shown.',
                try: 'Zoom in with the wheel or the + button to read the letters, and drag sideways to slide along. Try other genes from the lists below.'
            };
        }
    }
    function extra(a, b) {
        if (step === 0) {
            const cmp = partsCompared(kindA, kindB);
            const row = (p, who) => el('li', {}, el('button', { type: 'button', class: focus === p ? 'part on' : 'part', 'aria-pressed': focus === p ? 'true' : 'false', onclick: () => { focus = focus === p ? null : p; showStep(); dirty = true; } }, el('span', { class: 'swatch', style: `background:${PARTS[p].colour}` }), el('b', {}, PARTS[p].name), el('span', { class: 'who' }, who)), el('p', {}, PARTS[p].what));
            return el('div', { class: 'parts' }, el('h3', {}, 'Shared by both'), el('ul', {}, cmp.both.map((p) => row(p, 'both'))), cmp.onlyA.length + cmp.onlyB.length > 0 ? el('h3', {}, 'Only in one') : null, el('ul', {}, cmp.onlyA.map((p) => row(p, `only ${a.common}`)), cmp.onlyB.map((p) => row(p, `only ${b.common}`))), el('p', { class: 'fine' }, `Typical sizes: ${KINDS[kindA].cell} about ${micro(KINDS[kindA].size)} long; ${KINDS[kindB].cell} about ${micro(KINDS[kindB].size)}.`));
        }
        if (step === 1)
            return null;
        if (rowsError !== null)
            return el('p', { class: 'warn' }, rowsError);
        if (!rows)
            return el('p', {}, 'Loading the matched genes…');
        const all = rows, proteinsA = metaA?.genes['protein_coding'] ?? 0;
        const choose = (m) => { if (step === 2)
            void flyToMatch(m);
        else
            void pickExact(m).then(() => { goTo(3); }); };
        const chooser = () => {
            const chip = (m) => el('button', { type: 'button', class: (step === 2 ? chosen?.link?.m : picked?.match) === m ? 'chip on' : 'chip', title: `${String(m[8])}% the same`,
                onclick: () => { choose(m); } }, m[0] === m[4] ? m[0] : `${m[0]} / ${m[4]}`);
            const famous = FAMOUS.flatMap((f) => all.filter((m) => m[0] === f || m[4] === f).slice(0, 1)).filter((m, i, xs) => xs.indexOf(m) === i).slice(0, 6);
            const byId = all.filter((m) => !same || m[9] >= 50).sort((x, y) => (y[8] !== x[8] ? y[8] - x[8] : y[9] - x[9]));
            const q = el('input', { type: 'search', placeholder: `A gene of either, e.g. ${famous[0]?.[0] ?? all[0]?.[0] ?? ''}`, 'aria-label': 'Find a matched gene' });
            const say = el('span', { class: 'hint' });
            q.onkeydown = (e) => {
                if (e.key !== 'Enter')
                    return;
                const w = q.value.trim(), hit = pickMatch(all, w);
                if (w && hit && (hit[0].toLowerCase() === w.toLowerCase() || hit[4].toLowerCase() === w.toLowerCase())) {
                    say.textContent = '';
                    choose(hit);
                }
                else if (step === 2 && w) {
                    say.textContent = ' Looking…';
                    void flyToName(w, false).then((found) => { say.textContent = found ? '' : ' No gene by that name in either genome.'; });
                }
                else
                    say.textContent = ' No matched gene by that name. Not every gene has a counterpart.';
            };
            return el('div', { class: 'chooser' }, el('p', { class: 'pairbuttons' }, q, say), famous.length > 0 ? el('p', { class: 'starters' }, 'Well-known genes: ', famous.map(chip)) : null, el('p', { class: 'starters' }, 'Most alike: ', byId.slice(0, 6).map(chip)), el('p', { class: 'starters' }, 'Least alike: ', byId.slice(-6).reverse().map(chip)));
        };
        if (step === 2) {
            const chromButtons = (side, m) => el('p', { class: 'starters' }, `${side === 'a' ? a.common : b.common}: `, (m ? nuclear(m) : []).map((c) => el('button', { type: 'button', class: 'chip', title: `Fly to ${c.name}`, onclick: () => { flyToChromosome(side, c.name); } }, c.name)));
            const differ = all.filter((m) => m[8] < 100).length;
            return el('div', {}, same
                ? el('p', {}, el('strong', {}, `${fmt(all.length)} protein-coding genes compared. `), `Each is the same gene at the same place in both. ${fmt(differ)} of them (${pct(differ, all.length)}) make proteins that differ in at least one building block, counting only the letters both genomes could read. `, anySay)
                : el('p', {}, el('strong', {}, `${fmt(all.length)} genes matched. `), `That is ${pct(all.length, proteinsA)} of ${a.common}'s ${fmt(proteinsA)} protein-coding genes and ${pct(all.length, metaB?.genes['protein_coding'] ?? 0)} of ${b.common}'s. `
                    + `Half of the matched pairs are at least ${String(Math.round(median(all.map((m) => m[8]))))}% the same, building block by building block.`
                    + (via ? ` The genes were matched through the human reference genome, so these figures are the human reference's, not ${archaicName}'s own.` : '')), el('h3', {}, 'Fly to a gene'), chooser(), el('h3', {}, 'Fly to a chromosome'), chromButtons('a', metaA), chromButtons('b', metaB));
        }
        const p = picked;
        const reader = p ? el('p', {}, reading(a, p.match[1], p.match[0]), ' · ', reading(b, p.match[5], p.match[4])) : null;
        if (!p?.aln)
            return el('div', {}, p?.note != null ? el('p', {}, p.note) : el('p', {}, 'Reading the two proteins…'), reader, chooser());
        const aln = p.aln, n = p.cols.length, count = (k) => p.cols.filter((c) => c === k).length;
        return el('div', {}, el('p', {}, el('strong', {}, `${pct(count('same'), n)} the same, ${pct(count('alike'), n)} alike, ${pct(count('diff'), n)} different, ${pct(count('gap'), n)} gaps`), `, over ${fmt(n)} lined-up positions. ${p.note ?? ''} `
            + `The stretch that lines up runs from block ${fmt(aln.a[0] + 1)} to ${fmt(aln.a[1])} of the first and ${fmt(aln.b[0] + 1)} to ${fmt(aln.b[1])} of the second.`), reader, alignmentText(aln, p.cols, a, b), chooser());
    }
    function alignmentText(aln, cols, a, b) {
        const lines = [], W = 60, [ra, rb] = aln.rows, width = Math.max(a.common.length, b.common.length);
        const who = (name, at) => el('span', { class: 'who' }, `${name.padStart(width)} ${String(at + 1).padStart(5)} `);
        let ia = aln.a[0], ib = aln.b[0];
        for (let s = 0; s < cols.length; s += W) {
            const seg = (row) => Array.from({ length: Math.min(W, cols.length - s) }, (_, k) => el('span', { class: cols[s + k] ?? 'gap' }, row.charAt(s + k)));
            const used = (row) => row.slice(s, s + W).replace(/-/g, '').length;
            lines.push(who(a.common, ia), ...seg(ra), '\n', who(b.common, ib), ...seg(rb), '\n\n');
            ia += used(ra);
            ib += used(rb);
        }
        return el('details', { class: 'alndetails' }, el('summary', {}, 'The two proteins as letters'), el('p', { class: 'fine' }, 'One letter per building block. Green: the same; yellow: alike; red: different; grey: a gap.'), el('pre', { class: 'aln cmp' }, lines));
    }
    function zoom(k, at) {
        const n = picked?.cols.length ?? 0;
        const before = alnW;
        alnW = Math.min(Math.max(24, n + 4), Math.max(24, alnW * k));
        if (at !== undefined)
            alnX = at + (alnX - at) * (alnW / before);
        alnX = Math.min(n, Math.max(0, alnX));
        dirty = true;
    }
    // ----- step 3: moving through the two genomes -----
    /** Sets the leading row's view; the other row's catches up as the frames go by. */
    function steer(side, v) {
        if (!lay2)
            return;
        flight = null;
        lead = side;
        views[side] = clampView(v, lay2[side].total, px());
        dirty = true;
        saveLater();
    }
    function zoomLead(k, at) { steer(lead, zoomAt(views[lead], k, at ?? views[lead].c)); }
    /** Where the follower should be, for the leader's view now. */
    function target() {
        if (!lay2)
            return null;
        if (same)
            return clampView({ ...views[lead] }, lay2[other(lead)].total, px());
        const f = other(lead), near = linked ? nearest(linked, lead, views[lead].c) : null;
        const done = chosen?.link ? lettered.get(chosen.link.i) : near ? lettered.get(near.i) : undefined;
        const pairs = done !== undefined && done !== 'working' ? (lead === 'a' ? done.ab : done.ba) : null;
        const v = linked ? follow(linked, lead, views[lead], lay2[lead], lay2[f], pairs) : { c: (views[lead].c / lay2[lead].total) * lay2[f].total, w: (views[lead].w / lay2[lead].total) * lay2[f].total };
        return clampView(v, lay2[f].total, px());
    }
    /** Puts the follower where it belongs at once (after a jump), rather than gliding there. */
    function settle() { const t = target(); if (t)
        views[other(lead)] = t; dirty = true; }
    function flyTo(to) {
        if (!lay2)
            return;
        const goal = to ?? { a: { c: lay2.a.total / 2, w: lay2.a.total }, b: { c: lay2.b.total / 2, w: lay2.b.total } };
        const fit = { a: clampView(goal.a, lay2.a.total, px()), b: clampView(goal.b, lay2.b.total, px()) };
        if (calm) {
            views.a = fit.a;
            views.b = fit.b;
            flight = null;
        }
        else
            flight = { from: { a: { ...views.a }, b: { ...views.b } }, to: fit, t: 0 };
        dirty = true;
        saveLater();
    }
    /** Flies to a matched pair: each gene with room around it. */
    async function flyToMatch(m, now = false) {
        if (!lay2 || !linked)
            return;
        const l = linked.all.find((x) => x.m === m);
        if (!l)
            return;
        const gene = await geneAt('a', m[1], m[2], m[0]);
        if (gene)
            chosen = { side: 'a', chrom: m[1], gene, link: l };
        const sa = toG(lay2.a, m[1], m[2]) ?? 0, ea = toG(lay2.a, m[1], m[3]) ?? 0, sb = toG(lay2.b, m[5], m[6]) ?? 0, eb = toG(lay2.b, m[5], m[7]) ?? 0;
        lead = 'a';
        if (now) {
            views.a = clampView(around(sa, ea), lay2.a.total, px());
            views.b = clampView(around(sb, eb), lay2.b.total, px());
        }
        else
            flyTo({ a: around(sa, ea), b: around(sb, eb) });
        void lineUp(l);
        showCard();
        dirty = true;
        saveLater();
    }
    /** Flies to a gene by name: a matched one with its counterpart, else the gene alone in whichever genome has it. */
    async function flyToName(name, now) {
        const m = rows ? pickMatch(rows, name) : null;
        if (m && (m[0].toLowerCase() === name.toLowerCase() || m[4].toLowerCase() === name.toLowerCase())) {
            await flyToMatch(m, now);
            return true;
        }
        for (const side of ['a', 'b']) {
            const org = side === 'a' ? A : B, L = lay2?.[side];
            if (!org || !L)
                continue;
            const hit = await data.findGene(org.slug, name).catch(() => null);
            if (!hit || !L.index.has(hit.chrom))
                continue;
            chosen = { side, chrom: hit.chrom, gene: hit.gene, link: matchOf[side].get(`${hit.chrom}|${String(hit.gene.s)}|${hit.gene.n}`) ?? null };
            const s = toG(L, hit.chrom, hit.gene.s) ?? 0, e = toG(L, hit.chrom, hit.gene.e) ?? 0;
            if (now) {
                views[side] = clampView(around(s, e), L.total, px());
                lead = side;
                settle();
            }
            else
                steerFly(side, around(s, e));
            showCard();
            return true;
        }
        return false;
    }
    /** Flies one row to `v`, the other row following. */
    function steerFly(side, v) {
        if (!lay2)
            return;
        lead = side;
        const keep = views[side];
        views[side] = clampView(v, lay2[side].total, px());
        const f = target();
        views[side] = keep;
        flyTo(side === 'a' ? { a: v, b: f ?? views.b } : { a: f ?? views.a, b: v });
    }
    function flyToChromosome(side, name) {
        const L = lay2?.[side], i = L?.index.get(name);
        if (!L || i === undefined)
            return;
        const s = L.starts[i] ?? 0, len = L.lengths[i] ?? 0;
        steerFly(side, { c: s + len / 2, w: len * 1.08 });
    }
    /** The genes of one chromosome, loaded once; null until they are here. */
    function genesOf(side, chrom) {
        const slug = (side === 'a' ? A : B)?.slug ?? '', key = `${slug}/${chrom}`, got = genes.get(key);
        if (got === undefined) {
            genes.set(key, 'loading');
            data.genesOn(slug, chrom).then((gs) => { genes.set(key, gs); dirty = true; }, (e) => { console.warn(e); genes.set(key, []); });
            return null;
        }
        return got === 'loading' ? null : got;
    }
    async function geneAt(side, chrom, start, name) {
        const slug = (side === 'a' ? A : B)?.slug ?? '';
        return (await data.genesOn(slug, chrom)).find((g) => g.n === name && g.s === start) ?? null;
    }
    /** Lines up a matched pair's coding letters, once, in the background. */
    async function lineUp(l) {
        if (lettered.has(l.i) || !A || !B || !lay2)
            return;
        lettered.set(l.i, 'working');
        const m = l.m, L = lay2;
        const done = (x) => { lettered.set(l.i, x); dirty = true; if (chosen?.link === l)
            showCard(); };
        if (same) {
            // one gene at one place in both: each coding letter pairs with itself
            try {
                const gene = await geneAt('a', m[1], m[2], m[0]), cds = gene?.tx?.cds ?? [];
                const s = cds[0]?.[0] ?? 0, e = cds.at(-1)?.[1] ?? 0;
                const [ta, tb, ref] = await Promise.all([data.seq(A.slug, m[1], s, e), data.seq(B.slug, m[1], s, e), data.seq('human', m[1], s, e)]);
                const pairs = [];
                for (const [cs, ce] of cds)
                    for (let p = cs; p < ce; p++) {
                        const r = rung(copiesShown(ta.charAt(p - s), ref.charAt(p - s)), copiesShown(tb.charAt(p - s), ref.charAt(p - s)));
                        if (r !== null)
                            pairs.push({ a: p, b: p, same: r === 'same' });
                    }
                done({ pairs, ab: new Map(), ba: new Map(), differ: pairs.filter((p) => !p.same).length, note: cds.length === 0 ? 'This gene has no coding part to compare.' : null });
            }
            catch (e) {
                console.warn(e);
                done({ pairs: [], ab: new Map(), ba: new Map(), differ: 0, note: 'The letters of this gene could not be read.' });
            }
            return;
        }
        try {
            const [ga, gb] = await Promise.all([geneAt('a', m[1], m[2], m[0]), geneAt('b', m[5], m[6], m[4])]);
            const [ca, cb] = await Promise.all([ga ? data.readCoding(A.slug, m[1], ga) : null, gb ? data.readCoding(B.slug, m[5], gb) : null]);
            if (!ca || !cb) {
                done({ pairs: [], ab: new Map(), ba: new Map(), differ: 0, note: 'The coding letters of one of these genes could not be read.' });
                return;
            }
            const pa = ca.protein.replace(/\*$/, ''), pb = cb.protein.replace(/\*$/, '');
            if (tooLong(pa.length, pb.length, chosen?.link === l ? 2.5e7 : 4e6)) {
                done({ pairs: [], ab: new Map(), ba: new Map(), differ: 0, note: 'These proteins are too long to line up letter by letter here.' });
                return;
            }
            const pairs = letterPairs(align(pa, pb), ca.cds, ca.pos, cb.cds, cb.pos), ab = new Map(), ba = new Map();
            for (const p of pairs) {
                const x = toG(L.a, m[1], p.a), y = toG(L.b, m[5], p.b);
                if (x !== null && y !== null) {
                    ab.set(x, y);
                    ba.set(y, x);
                }
            }
            done({ pairs, ab, ba, differ: pairs.filter((p) => !p.same).length, note: null });
        }
        catch (e) {
            console.warn(e);
            done({ pairs: [], ab: new Map(), ba: new Map(), differ: 0, note: 'These two genes could not be lined up.' });
        }
    }
    /** The DNA letters around a row's view, loaded as the view comes close enough to show them. */
    function lettersOf(side) {
        const L = lay2?.[side], org = side === 'a' ? A : B;
        if (!L || !org)
            return null;
        const v = views[side], { i, pos } = fromG(L, v.c), chrom = L.names[i] ?? '', len = L.lengths[i] ?? 0;
        const have = seqs[side], lo = Math.max(0, pos - v.w), hi = Math.min(len, pos + v.w);
        if (have?.chrom === chrom && have.at <= lo && have.at + have.text.length >= hi)
            return have;
        const a = Math.max(0, Math.floor(pos - v.w - 4096)), b = Math.min(len, Math.ceil(pos + v.w + 4096)), key = `${chrom}:${String(a)}`;
        if (seqWanted[side] !== key && !(seqWanted[side].startsWith(`${chrom}:`) && have === null)) {
            seqWanted[side] = key;
            data.seq(org.slug, chrom, a, b).then((t) => { if (seqWanted[side] === key) {
                seqs[side] = { chrom, at: a, text: t };
                dirty = true;
            } }, (e) => { console.warn(e); });
        }
        return have?.chrom === chrom ? have : null;
    }
    /** The reference letters under the view, for reading a small letter (one copy differs) of a row: the reference
     * row's own when one row is the reference, else loaded like a row's. */
    function refOf() {
        for (const side of ['a', 'b'])
            if ((side === 'a' ? A : B)?.slug === 'human')
                return seqs[side];
        const s = seqs.a;
        if (!s)
            return null;
        if (refText?.chrom === s.chrom && refText.at === s.at && refText.text.length === s.text.length)
            return refText;
        const key = `${s.chrom}:${String(s.at)}:${String(s.text.length)}`;
        if (refWanted !== key) {
            refWanted = key;
            data.seq('human', s.chrom, s.at, s.at + s.text.length).then((t) => { if (refWanted === key) {
                refText = { chrom: s.chrom, at: s.at, text: t };
                dirty = true;
            } }, (e) => { console.warn(e); });
        }
        return null;
    }
    /** A row's letters kept around position `p` (null for the reference: none kept, every letter read), if here. */
    function blockNow(side, chrom, p) {
        const slug = (side === 'a' ? A : B)?.slug ?? '';
        return data.isArchaic(slug) ? data.arcBlockNow(slug, chrom, p, () => { dirty = true; }) : null;
    }
    /** The letters of [lo, hi) of a chromosome where the two rows differ, as far as their letters are here; at most `most`. */
    function diffsIn(chrom, lo, hi, most) {
        const out = [];
        let p = Math.max(0, Math.floor(lo));
        while (p < hi && out.length < most) {
            const ba = blockNow('a', chrom, p), bb = blockNow('b', chrom, p);
            if (ba === undefined || bb === undefined)
                break;
            const to = Math.min(hi, ba?.to ?? Infinity, bb?.to ?? Infinity);
            out.push(...differences(ba, bb, p, to, most - out.length));
            p = to;
        }
        return out;
    }
    /** Flies to the next letter, after the middle of the view, where the two rows differ: along the chromosome, then
     * the next ones. */
    async function nextAnywhere() {
        if (!lay2 || !A || !B)
            return;
        const L = lay2.a, slugs = [A.slug, B.slug];
        let { i, pos } = fromG(L, views[lead].c), p = Math.floor(pos) + 1;
        anySay.textContent = ' Looking…';
        for (let tries = 0; tries < 400 && i < L.names.length; tries++) {
            const chrom = L.names[i] ?? '', len = L.lengths[i] ?? 0;
            if (p >= len) {
                i++;
                p = 0;
                continue;
            }
            const [ba, bb] = await Promise.all(slugs.map(async (s) => (data.isArchaic(s) ? (await data.arcBlocks(s, chrom, p, p + 1))[0] ?? null : null)));
            const to = Math.min(len, ba?.to ?? Infinity, bb?.to ?? Infinity);
            const d = firstDifference(ba ?? null, bb ?? null, p);
            if (d !== null && d < to) {
                const g = toG(L, chrom, d) ?? 0;
                lead = 'a';
                chosen = null;
                showCard();
                flyTo({ a: { c: g + 0.5, w: 41 }, b: { c: g + 0.5, w: 41 } });
                const [ta, tb] = await Promise.all(slugs.map((s) => data.seq(s, chrom, d, d + 1)));
                anySay.textContent = ` Chromosome ${chrom}, letter ${fmt(d + 1)}: ${A.common} ${ta ?? ''}, ${B.common} ${tb ?? ''}.`;
                return;
            }
            p = Number.isFinite(to) ? to : len;
        }
        anySay.textContent = ' No more differences found after this point.';
    }
    /** Flies, letter by letter, to the next place where a matched pair's coding letters differ. */
    function nextDifference(l, done) {
        if (!lay2)
            return;
        const differ = done.pairs.filter((p) => !p.same).sort((p, q) => p.a - q.a);
        diffAt = (diffAt + 1) % Math.max(1, differ.length);
        const p = differ[diffAt];
        const ga = p ? toG(lay2.a, l.m[1], p.a) : null, gb = p ? toG(lay2.b, l.m[5], p.b) : null;
        if (ga === null || gb === null)
            return;
        lead = 'a';
        flyTo({ a: { c: ga + 0.5, w: 41 }, b: { c: gb + 0.5, w: 41 } });
        diffSay.textContent = `Difference ${fmt(diffAt + 1)} of ${fmt(differ.length)}: ${l.m[0]} letter ${fmt(p?.a ?? 0)} on ${A?.common ?? ''} chromosome ${l.m[1]}.`;
    }
    function showCard() {
        card.hidden = step !== 2 || chosen === null;
        if (!chosen || !A || !B)
            return;
        const { side, chrom, gene, link: l } = chosen, org = side === 'a' ? A : B, them = side === 'a' ? B : A;
        const done = l ? lettered.get(l.i) : undefined;
        if (cardGene !== gene) {
            cardGene = gene;
            diffAt = -1;
            diffSay.textContent = '';
        }
        const counterpart = l ? (side === 'a' ? l.m[4] : l.m[0]) : null, theirChrom = l ? (side === 'a' ? l.m[5] : l.m[1]) : '';
        put(card, el('h2', {}, `${gene.n} in ${org.common}`), el('p', {}, gene.d !== '' ? gene.d : 'No description in the annotation.'), el('p', { class: 'fine' }, `Chromosome ${chrom}, ${letters(gene.e - gene.s)} long.`), same && l
            ? el('p', {}, el('strong', {}, `In ${them.common}: the same gene, at the same place. `), `Their proteins are ${String(l.m[8])}% the same, counting the ${fmt(l.m[9])} building blocks both could be read for. `, done === undefined || done === 'working' ? 'Reading their letters…'
                : done.note ?? `${fmt(done.differ)} of the ${fmt(done.pairs.length)} coding letters read in both differ (${pct(done.differ, done.pairs.length)}).${done.differ > 0 ? ' Zoom in to find them: they are marked in red.' : ''}`)
            : l && counterpart !== null
                ? el('p', {}, el('strong', {}, `Its counterpart in ${them.common}: ${counterpart}`), `, on chromosome ${theirChrom}. Their proteins are ${String(l.m[8])}% the same, building block by building block${via ? ` (counted with the human reference's protein: the genes were matched through it)` : ''}. `, done === undefined || done === 'working' ? 'Lining up their coding letters…'
                    : done.note ?? `${fmt(done.differ)} of their ${fmt(done.pairs.length)} lined-up coding letters differ (${pct(done.differ, done.pairs.length)}). Zoom in to find them: they are marked in red.`)
                : el('p', {}, `No counterpart was found in ${them.common}. It may have been lost there, be new in ${org.common}, or have changed beyond recognition.`), el('p', {}, l ? btn('Fly to both', 'Fly to this gene and its counterpart', () => { void flyToMatch(l.m); }) : null, l && done !== undefined && done !== 'working' && done.differ > 0
            ? btn('Next difference', 'Fly to the next coding letter where the two differ', () => { nextDifference(l, done); }, 'go') : null, l ? btn('Compare their proteins', 'Line up the two proteins, building block by building block', () => { void pickExact(l.m).then(() => { goTo(3); }); }, 'go') : null, reading(org, chrom, gene.n)));
        card.append(diffSay);
    }
    // ----- drawing -----
    let lastSize = '';
    function frame(now) {
        raf = requestAnimationFrame(frame);
        const elapsed = (now - last) / 1000, dt = Math.min(0.05, Number.isNaN(elapsed) ? 0 : elapsed);
        last = now;
        const goal = step >= 2 ? 1 : 0;
        if (lay !== goal) {
            lay = calm ? goal : goal > lay ? Math.min(goal, lay + dt / 1.6) : Math.max(goal, lay - dt / 1.6);
            dirty = true;
        }
        const moving = step === 0 && !calm && !drag && !document.hidden;
        if (moving) {
            clock += dt;
            dirty = true;
        }
        if (step === 2)
            glide(dt);
        const dpr = Math.min(2, devicePixelRatio > 0 ? devicePixelRatio : 1), w = canvas.clientWidth, h = canvas.clientHeight;
        const size = `${String(w)}x${String(h)}x${String(dpr)}`;
        if (size !== lastSize) {
            lastSize = size;
            dirty = true;
        }
        if (!dirty || w === 0)
            return;
        dirty = false;
        for (const c of [canvas, over])
            if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
                c.width = Math.round(w * dpr);
                c.height = Math.round(h * dpr);
            }
        g2.setTransform(dpr, 0, 0, dpr, 0, 0);
        g2.clearRect(0, 0, w, h);
        if (step === 0)
            drawCells(w, h);
        else if (step === 3)
            drawProtein(w, h);
        else if (step === 2 && lay >= 1 && lay2)
            drawGenomes(w, h);
        else
            drawChromosomes(w, h);
    }
    /** Moves the views on by one frame: along a flight, or the follower easing towards where the leader says. */
    function glide(dt) {
        if (!lay2)
            return;
        if (flight) {
            flight.t = Math.min(1, flight.t + dt / 1.4);
            views.a = fly(flight.from.a, flight.to.a, flight.t);
            views.b = fly(flight.from.b, flight.to.b, flight.t);
            if (flight.t >= 1) {
                flight = null;
                saveLater();
            }
            dirty = true;
            return;
        }
        const t = target(), f = other(lead);
        if (!t)
            return;
        const v = views[f], k = calm ? 1 : 1 - Math.exp(-dt * 9);
        const far = Math.abs(t.c - v.c) / Math.max(t.w, v.w), off = Math.abs(Math.log(t.w / v.w));
        if (far < 1e-4 && off < 1e-3)
            return;
        const w = Math.exp(lerp(Math.log(v.w), Math.log(t.w), k));
        views[f] = { c: far > 30 ? t.c : lerp(v.c, t.c, k), w }; // too far to glide: jump
        dirty = true;
    }
    /** Camera for a view `W` units wide: projection options, and where a (turned) point lands on the overlay. */
    function camera(W, w, h) {
        const aspect = w / h, tan = Math.tan(FOV / 2), dist = W / 2 / (tan * aspect), scale = h / 2 / tan;
        return {
            base: { proj: perspective(FOV, aspect, dist * 0.05, dist * 40), dist, depth: W, fog: [1, 1, 1], keep: true, fogMax: 0.6 },
            px: ([x, y, z]) => [w / 2 + (x * scale) / (dist - z), h / 2 - (y * scale) / (dist - z)], npp: W / w,
        };
    }
    function label(x, y, words, from, alpha = 1, w = Infinity, h = Infinity) {
        g2.globalAlpha = alpha;
        g2.font = '600 13px "Avenir Next", Avenir, "Segoe UI", system-ui, sans-serif';
        g2.textAlign = 'center';
        g2.textBaseline = 'middle';
        g2.lineJoin = 'round';
        g2.fillStyle = inkCss;
        if (from !== 0) {
            g2.beginPath();
            g2.lineWidth = 1.5;
            g2.strokeStyle = inkCss;
            g2.moveTo(x, y - 4 * from);
            g2.lineTo(x, y - 20 * from);
            g2.stroke();
        }
        const ty = Math.min(h - 10, Math.max(10, from !== 0 ? y - 30 * from : y));
        const tx = Math.min(w - g2.measureText(words).width / 2 - 4, Math.max(g2.measureText(words).width / 2 + 4, x));
        g2.lineWidth = 4;
        g2.strokeStyle = '#fff';
        g2.strokeText(words, tx, ty);
        g2.fillText(words, tx, ty);
        g2.globalAlpha = 1;
    }
    // step 1: two cells, each turning about its own centre
    function drawCells(w, h) {
        if (!cellA || !cellB || !A || !B)
            return;
        // side by side on a wide screen, one above the other on a narrow one
        const portrait = w / h < 1.2, W = portrait ? 1.6 : 2.7, H = (W * h) / w;
        const span = portrait ? Math.min(W * 0.85, H * 0.4) : Math.min(W * 0.42, H * 0.85);
        const { base, px: P, npp } = camera(W, w, h);
        stage.draw({ ...base, keep: false });
        const { turn } = turner(pitch, yaw + (calm ? 0 : clock * 0.25));
        const big = Math.max(KINDS[kindA].size, KINDS[kindB].size);
        const cells = portrait
            ? [[cellA, kindA, [0, H / 4, 0], A, 1], [cellB, kindB, [0, -H / 4, 0], B, -1]]
            : [[cellA, kindA, [-W / 4, 0, 0], A, 1], [cellB, kindB, [W / 4, 0, 0], B, -1]];
        const cmp = partsCompared(kindA, kindB);
        for (const [model, kind, centre, org, side] of cells) {
            const k = KINDS[kind], s = (toScale ? k.size / big : 1) * (span / (2 * Math.max(...k.radii)));
            const place = (q) => { const t = turn(q); return [t[0] * s + centre[0], t[1] * s + centre[1], t[2] * s + centre[2]]; };
            const front = Math.min(...k.radii) * s * 0.2;
            for (const pass of [0, 1])
                for (const p of PART_ORDER) {
                    const items = model.parts[p];
                    const lit = focus === null || focus === p;
                    if (!items || (pass === 0) !== lit)
                        continue;
                    const colour = lit ? hex(PARTS[p].colour) : GREY;
                    const out = (src, isRod) => {
                        const f = new Float32Array(src.length);
                        for (let i = 0; i < src.length; i += 10) {
                            const a = place([src[i] ?? 0, src[i + 1] ?? 0, src[i + 2] ?? 0]), b = isRod ? place([src[i + 3] ?? 0, src[i + 4] ?? 0, src[i + 5] ?? 0]) : [0, 0, 0];
                            f.set([...a, ...b, (src[i + 6] ?? 0) * s, ...colour], i);
                        }
                        return f;
                    };
                    stage.draw({ ...base, beads: out(items.beads, false), rods: out(items.rods, true), front: front + centre[2], depth: 1, minR: (p === 'membrane' || p === 'wall' ? 0.8 : 1.1) * npp,
                        alpha: lit ? 1 : 0.18, fogMax: 0.5 });
                }
            // names: the part in focus, else the parts only this cell has
            const mine = side === 1 ? cmp.onlyA : cmp.onlyB, show = focus !== null ? [focus] : mine;
            for (const p of show) {
                const at = model.anchors[p];
                if (at) {
                    const [x, y] = P(place(at));
                    label(x, y, PARTS[p].name, 1, 1, w, h);
                }
            }
            const [lx, ly] = P([centre[0], centre[1] - span * 0.55, 0]);
            label(lx, ly, `${org.common}: ${KINDS[kind].cell}`, 0, 1, w, h);
        }
        where.textContent = toScale
            ? `True sizes: ${KINDS[kindA].cell} is about ${micro(KINDS[kindA].size)} long, ${KINDS[kindB].cell} about ${micro(KINDS[kindB].size)}.`
            : 'Both cells drawn the same size. Press "True sizes" to compare them to one scale.';
    }
    // step 2, and the way into step 3: chromosomes standing to scale, then lying end to end with threads between matched genes
    /** Where each chromosome is, between standing (step 2) and lying (step 3), fitted to a view `W` wide and `H` high. */
    function chromPoses(W, H) {
        if (!lengths)
            return null;
        const t = smooth(0, 1, lay), width = W * 0.86;
        const st0 = standing(lengths.a, lengths.b, H / 2 - 0.3, width), ly = lying(lengths.a, lengths.b, width, H / 2 - 0.6);
        // centre the two standing rows together: the shorter row would otherwise leave half the view empty
        const top = Math.max(0, ...st0.a.map((p) => p.b[1])), bottom = Math.min(0, ...st0.b.map((p) => p.b[1])), shift = -(top + bottom) / 2;
        const move = (p) => ({ a: [p.a[0], p.a[1] + shift, p.a[2]], b: [p.b[0], p.b[1] + shift, p.b[2]] });
        const st = { a: st0.a.map(move), b: st0.b.map(move) };
        middle = shift * (1 - t);
        return { a: st.a.map((p, i) => between(p, ly.a[i] ?? p, t)), b: st.b.map((p, i) => between(p, ly.b[i] ?? p, t)) };
    }
    function drawChromosomes(w, h) {
        const W = WORLD, H = (W * h) / w, now = chromPoses(W, H);
        if (!now || !metaA || !metaB || !A || !B)
            return;
        const { base, px: P0, npp } = camera(W, w, h), { rot, turn } = turner(chromPitch, yaw);
        const P = (q) => P0(turn(q));
        const rods = [], SEG = 30;
        const add = (pose, c, peak) => {
            for (let k = 0; k < SEG; k++) {
                const lo = Math.floor((k * c.density.length) / SEG), hi = Math.max(lo + 1, Math.floor(((k + 1) * c.density.length) / SEG));
                const d = c.density.slice(lo, hi).reduce((s2, x) => s2 + x, 0) / (hi - lo);
                rods.push(...along(pose, k / SEG), ...along(pose, (k + 1) / SEG), lerp(0.024, 0.03, lay), ...mixRGB(LIGHT, STAIN, Math.min(1, d / (peak > 0 ? peak : 1))));
            }
        };
        for (const [m, ps] of [[metaA, now.a], [metaB, now.b]]) {
            const cs = nuclear(m), peak = Math.max(...cs.flatMap((c) => c.density));
            cs.forEach((c, i) => { const p = ps[i]; if (p)
                add(p, c, peak); });
        }
        stage.draw({ ...base, keep: false });
        stage.draw({ ...base, rods, rot, minR: 1.2 * npp, depth: 2, fogMax: 0.3 });
        // threads between matched genes, fading in as the rows lie down
        const ribbons = smooth(0.6, 1, lay);
        if (ribbons > 0.01 && rows) {
            const ia = new Map(nuclear(metaA).map((c, i) => [c.name, i])), ib = new Map(nuclear(metaB).map((c, i) => [c.name, i]));
            const lenA = nuclear(metaA).map((c) => c.length), lenB = nuclear(metaB).map((c) => c.length);
            g2.lineWidth = 1;
            g2.globalAlpha = ribbons * Math.min(0.7, Math.max(0.05, 14 / Math.sqrt(Math.max(1, rows.length))));
            const paths = RIBBON.map(() => new Path2D());
            for (const r of rows) {
                const i = ia.get(r[1]), j = ib.get(r[5]);
                if (i === undefined || j === undefined)
                    continue;
                const pa = now.a[i], pb = now.b[j], path = paths[i % RIBBON.length];
                if (!pa || !pb || !path)
                    continue;
                thread(path, along(pa, (r[2] + r[3]) / 2 / (lenA[i] ?? 1)), along(pb, (r[6] + r[7]) / 2 / (lenB[j] ?? 1)), P);
            }
            paths.forEach((path, k) => { g2.strokeStyle = RIBBON[k] ?? inkCss; g2.stroke(path); });
            g2.globalAlpha = 1;
        }
        // names of the chromosomes, where there is room, and of the two organisms
        for (const [m, ps, up] of [[metaA, now.a, 1], [metaB, now.b, -1]]) {
            nuclear(m).forEach((c, i) => {
                const p = ps[i];
                if (!p)
                    return;
                const [x0, y0] = P(p.a), [x1, y1] = P(p.b), room = lay > 0.5 ? Math.abs(x1 - x0) : (ps.length > 1 ? Math.abs(P((ps[1] ?? p).a)[0] - x0) : 99);
                if (room < 16)
                    return;
                const at = lay > 0.5 ? [(x0 + x1) / 2, y0 - 14 * up] : [x0, (up > 0 ? Math.min(y0, y1) : Math.max(y0, y1)) - 12 * up];
                label(at[0], at[1], c.name, 0, 0.85, w, h);
            });
        }
        const [, ym] = P([0, middle, 0]);
        g2.font = '700 14px "Avenir Next", Avenir, "Segoe UI", system-ui, sans-serif';
        g2.textAlign = 'left';
        g2.fillStyle = inkCss;
        g2.fillText(`${A.common} ↑`, 10, ym - 12);
        g2.fillText(`${B.common} ↓`, 10, ym + 14);
        where.textContent = `To one scale: the longest chromosome here is ${bp(Math.max(...nuclear(metaA).map((c) => c.length), ...nuclear(metaB).map((c) => c.length)))}.`;
    }
    let middle = 0;
    /** A thread from p0 on the upper row to p3 on the lower, bowing towards the viewer, added to a path. */
    function thread(path, p0, p3, P) {
        const p1 = [p0[0], p0[1] - 0.45, 0.55], p2 = [p3[0], p3[1] + 0.45, 0.55];
        for (let s2 = 0; s2 <= 10; s2++) {
            const [x, y] = P(bezier(p0, p1, p2, p3, s2 / 10));
            if (s2 === 0)
                path.moveTo(x, y);
            else
                path.lineTo(x, y);
        }
    }
    const bezier = (p0, p1, p2, p3, t) => {
        const u = 1 - t, k0 = u * u * u, k1 = 3 * u * u * t, k2 = 3 * u * t * t, k3 = t * t * t;
        return [k0 * p0[0] + k1 * p1[0] + k2 * p2[0] + k3 * p3[0], k0 * p0[1] + k1 * p1[1] + k2 * p2[1] + k3 * p3[1], k0 * p0[2] + k1 * p1[2] + k2 * p2[2] + k3 * p3[2]];
    };
    let hits = [];
    function drawGenomes(w, h) {
        if (!lay2 || !metaA || !metaB || !A || !B)
            return;
        const L = lay2, H = (WORLD * h) / w, half = WORLD * 0.43, Y = Math.max(0.35, H / 2 - 0.6);
        const { base, px: P0, npp } = camera(WORLD, w, h), { rot, turn } = turner(chromPitch, 0);
        const P = (q) => P0(turn(q));
        const rowY = { a: Y, b: -Y }, sign = { a: 1, b: -1 };
        const X = (side, g) => ((g - views[side].c) / views[side].w) * 2 * half;
        const XC = (side, g) => Math.min(half, Math.max(-half, X(side, g))); // held to the row's ends
        const lv = { a: level(views.a.w, px()), b: level(views.b.w, px()) };
        const rods = [], beads = [], marks = [];
        hits = [];
        for (const side of ['a', 'b']) {
            const meta = side === 'a' ? metaA : metaB, cs = nuclear(meta), Lx = L[side], v = views[side], y = rowY[side], deep = lv[side] !== 'genomes';
            const lo = v.c - v.w / 2, hi = v.c + v.w / 2, peak = Math.max(1e-9, ...cs.flatMap((c) => c.density));
            const R = deep ? 0.016 : 0.03;
            cs.forEach((c, i) => {
                const g0 = Lx.starts[i] ?? 0, g1 = g0 + c.length;
                if (g1 < lo || g0 > hi)
                    return;
                // the chromosome itself, shaded by how crowded with genes each stretch is
                const nb = Math.max(1, c.density.length), bin = c.length / nb;
                const k0 = Math.max(0, Math.floor((lo - g0) / bin)), k1 = Math.min(nb, Math.ceil((hi - g0) / bin));
                const step2 = Math.max(1, Math.floor((k1 - k0) / 120));
                for (let k = k0; k < k1; k += step2) {
                    const d = c.density.slice(k, k + step2).reduce((s2, x) => s2 + x, 0) / step2;
                    const a = Math.max(lo, g0 + k * bin), b = Math.min(hi, g0 + Math.min(nb, k + step2) * bin);
                    if (b > a)
                        rods.push(X(side, a), y, 0, X(side, b), y, 0, R, ...(deep ? LIGHT : mixRGB(LIGHT, STAIN, Math.min(1, d / peak))));
                }
                if (!deep)
                    return;
                // genes, then their parts, then letters
                const gs = genesOf(side, c.name);
                if (!gs)
                    return;
                for (const gn of gs) {
                    const a = g0 + gn.s, b = g0 + gn.e;
                    if (b < lo || a > hi)
                        continue;
                    const l = matchOf[side].get(`${c.name}|${String(gn.s)}|${gn.n}`) ?? null, mine = chosen?.gene === gn;
                    const col = mine ? STAIN : !l ? GREY : same ? (l.m[8] >= 100 ? GREEN : AMBER) : likeness(l.m[8]);
                    const x0 = XC(side, a), x1 = XC(side, b);
                    const lift = y + sign[side] * 0.07;
                    if (lv[side] === 'genes' || !gn.tx)
                        rods.push(x0, lift, 0, Math.max(x1, x0 + npp), lift, 0, mine ? 0.05 : 0.04, ...col);
                    else {
                        rods.push(x0, lift, 0, Math.max(x1, x0 + npp), lift, 0, 0.012, ...col);
                        const cdsS = gn.tx.cds[0]?.[0] ?? Infinity, cdsE = gn.tx.cds.at(-1)?.[1] ?? -Infinity;
                        for (const [es, ee] of gn.tx.ex) {
                            const ea = g0 + es, eb = g0 + ee;
                            if (eb < lo || ea > hi)
                                continue;
                            rods.push(XC(side, ea), lift, 0, XC(side, eb), lift, 0, 0.032, ...mixRGB(col, [1, 1, 1], 0.45));
                            const ca = Math.max(es, cdsS), cb = Math.min(ee, cdsE);
                            if (cb > ca)
                                rods.push(XC(side, g0 + ca), lift, 0, XC(side, g0 + cb), lift, 0, 0.05, ...col);
                        }
                    }
                    if (l && lv[side] !== 'genes')
                        void lineUp(l);
                    const [sx0, sy] = P([x0, lift, 0]), [sx1] = P([x1, lift, 0]);
                    hits.push({ side, chrom: c.name, gene: gn, x0: Math.min(sx0, sx1) - 3, x1: Math.max(sx0, sx1, sx0 + 4) + 3, y0: sy - 12, y1: sy + 12 });
                }
            });
            // the letters themselves, once each one has room
            if (lv[side] === 'stripes' || lv[side] === 'letters') {
                const s = lettersOf(side), { i } = fromG(Lx, v.c), g0 = Lx.starts[i] ?? 0, gap = (2 * half) / v.w;
                if (s)
                    for (let p = Math.max(s.at, Math.floor(lo - g0)); p < Math.min(s.at + s.text.length, Math.ceil(hi - g0)); p++) {
                        const ch = s.text.charAt(p - s.at), x = X(side, g0 + p + 0.5), r = Math.min(0.07, gap * 0.42);
                        if (ch === '-')
                            continue; // not read
                        // a small letter: one of the two copies only, drawn smaller
                        beads.push(x, y, 0, 0, 0, 0, ch === ch.toUpperCase() ? r : r * 0.75, ...hex(BASE[ch.toUpperCase()] ?? '#9aa7a0'));
                    }
            }
        }
        // differences, and at letter depth the rungs joining each coding letter to its counterpart
        const deepest = lv.a !== 'genomes' && lv.a !== 'genes' && lv.b !== 'genomes' && lv.b !== 'genes';
        const rungs = [];
        if (same) {
            // one set of positions: a rung for every letter both read, and marks where they differ
            const { i } = fromG(L.a, views.a.c), chrom = L.a.names[i] ?? '', g0 = L.a.starts[i] ?? 0;
            const lo = views.a.c - views.a.w / 2 - g0, hi = views.a.c + views.a.w / 2 - g0;
            const sa = seqs.a, sb = seqs.b, ref = refOf();
            if (deepest && views.a.w < 3000 && sa && sb && ref && sa.chrom === chrom && sb.chrom === chrom && ref.chrom === chrom) {
                for (let p = Math.max(sa.at, sb.at, ref.at, Math.floor(lo)); p < Math.min(sa.at + sa.text.length, sb.at + sb.text.length, ref.at + ref.text.length, Math.ceil(hi)); p++) {
                    const r = ref.text.charAt(p - ref.at);
                    const kind = rung(copiesShown(sa.text.charAt(p - sa.at), r), copiesShown(sb.text.charAt(p - sb.at), r));
                    if (kind === null)
                        continue;
                    const x = X('a', g0 + p + 0.5);
                    rungs.push(x, Y - 0.03, 0, x, -Y + 0.03, 0, kind === 'same' ? 0.006 : 0.012, ...(kind === 'same' ? GREEN : kind === 'one' ? AMBER : RED));
                }
            }
            else if (lv.a !== 'genomes' && lv.a !== 'genes' && views.a.w < 4e6) {
                for (const p of diffsIn(chrom, lo, hi, 3000)) {
                    const x = X('a', g0 + p + 0.5);
                    marks.push(x, Y + 0.16, 0, 0, 0, 0, 0.018, ...RED, x, -Y - 0.16, 0, 0, 0, 0, 0.018, ...RED);
                }
            }
        }
        else if (linked) {
            const shown = new Set([...within(linked, 'a', views.a.c - views.a.w / 2, views.a.c + views.a.w / 2), ...within(linked, 'b', views.b.c - views.b.w / 2, views.b.c + views.b.w / 2)]);
            if (shown.size <= 40)
                for (const l of shown) {
                    const done = lettered.get(l.i);
                    if (done === undefined || done === 'working')
                        continue;
                    const ga = L.a.starts[L.a.index.get(l.m[1]) ?? 0] ?? 0, gb = L.b.starts[L.b.index.get(l.m[5]) ?? 0] ?? 0;
                    const near = Math.min(views.a.w, views.b.w) < 3000;
                    for (const p of done.pairs) {
                        const xa = X('a', ga + p.a + 0.5), xb = X('b', gb + p.b + 0.5), ina = Math.abs(xa) <= half * 1.02, inb = Math.abs(xb) <= half * 1.02;
                        if (near && deepest && ina && inb)
                            rungs.push(xa, Y - 0.03, 0, xb, -Y + 0.03, 0, p.same ? 0.006 : 0.012, ...(p.same ? GREEN : RED));
                        else if (!p.same) {
                            if (ina && lv.a !== 'genes')
                                marks.push(xa, Y + 0.16, 0, 0, 0, 0, 0.018, ...RED);
                            if (inb && lv.b !== 'genes')
                                marks.push(xb, -Y - 0.16, 0, 0, 0, 0, 0.018, ...RED);
                        }
                    }
                }
        }
        stage.draw({ ...base, keep: false });
        stage.draw({ ...base, rods, beads: [...beads, ...marks], rot, minR: 1.1 * npp, depth: 2, fogMax: 0.3 });
        if (rungs.length > 0)
            stage.draw({ ...base, rods: rungs, rot, minR: 0.8 * npp, depth: 2, fogMax: 0.3 });
        // bands (zoomed in) or threads (zoomed out) between matched genes
        const letterDeep = (x) => x === 'stripes' || x === 'letters';
        if (same) {
            if (stripe && (lv.a === 'genomes' || lv.a === 'genes'))
                drawStripe(stripe, L.a, X, P, Y, half);
        }
        else if (linked && !(letterDeep(lv.a) && letterDeep(lv.b))) {
            const loA = views.a.c - views.a.w / 2, hiA = views.a.c + views.a.w / 2, loB = views.b.c - views.b.w / 2, hiB = views.b.c + views.b.w / 2;
            const shown = [...new Set([...within(linked, 'a', loA, hiA), ...within(linked, 'b', loB, hiB)])];
            if (shown.length > 300) {
                g2.lineWidth = 1;
                g2.globalAlpha = Math.min(0.7, Math.max(0.05, 14 / Math.sqrt(shown.length)));
                const paths = RIBBON.map(() => new Path2D());
                for (const l of shown) {
                    const path = paths[(L.a.index.get(l.m[1]) ?? 0) % RIBBON.length];
                    if (path)
                        thread(path, [X('a', l.a), Y - 0.03, 0], [X('b', l.b), -Y + 0.03, 0], P);
                }
                paths.forEach((path, k) => { g2.strokeStyle = RIBBON[k] ?? inkCss; g2.stroke(path); });
                g2.globalAlpha = 1;
            }
            else
                for (const l of shown) {
                    const sa = l.a - l.la / 2, ea = l.a + l.la / 2, sb = l.b - l.lb / 2, eb = l.b + l.lb / 2, mine = chosen?.link === l;
                    const a0 = [XC('a', sa), Y - 0.03, 0], a1 = [XC('a', ea), Y - 0.03, 0], b0 = [XC('b', sb), -Y + 0.03, 0], b1 = [XC('b', eb), -Y + 0.03, 0];
                    const band = new Path2D(), edge = (p0, p3, back) => {
                        const p1 = [p0[0], p0[1] - 0.45, 0.4], p2 = [p3[0], p3[1] + 0.45, 0.4];
                        for (let s2 = 0; s2 <= 12; s2++) {
                            const [x, y] = P(bezier(p0, p1, p2, p3, back ? 1 - s2 / 12 : s2 / 12));
                            if (s2 === 0 && !back)
                                band.moveTo(x, y);
                            else
                                band.lineTo(x, y);
                        }
                    };
                    if (back(a1, b1)) {
                        edge(a0, b0, false);
                        edge(a1, b1, true);
                        band.closePath();
                    }
                    const col = likeness(l.m[8]);
                    g2.fillStyle = rgba(col, mine ? 0.5 : 0.22);
                    g2.fill(band);
                    g2.strokeStyle = rgba(col, mine ? 0.95 : 0.5);
                    g2.lineWidth = mine ? 1.6 : 0.8;
                    g2.stroke(band);
                }
        }
        // names: organisms, chromosomes in view, and genes where they fit
        g2.textBaseline = 'middle';
        for (const side of ['a', 'b']) {
            const meta = side === 'a' ? metaA : metaB, Lx = L[side], v = views[side], up = sign[side], y = rowY[side];
            nuclear(meta).forEach((c, i) => {
                const g0 = Lx.starts[i] ?? 0, a = Math.max(g0, v.c - v.w / 2), b = Math.min(g0 + c.length, v.c + v.w / 2);
                if (b <= a)
                    return;
                const [x0, sy] = P([X(side, a), y, 0]), [x1] = P([X(side, b), y, 0]);
                if (Math.abs(x1 - x0) < 16)
                    return;
                label((x0 + x1) / 2, sy - (lv[side] === 'genomes' ? 16 : 52) * up, lv[side] === 'genomes' ? c.name : `chromosome ${c.name}`, 0, 0.85, w, h);
            });
            if (lv[side] !== 'genomes') {
                g2.font = '12px "Avenir Next", Avenir, "Segoe UI", system-ui, sans-serif';
                g2.textAlign = 'center';
                let room = -Infinity;
                for (const hh of [...hits].filter((x) => x.side === side).sort((p, q) => p.x0 - q.x0)) {
                    const words = hh.gene.n, tw = g2.measureText(words).width, cx = Math.min(w - tw / 2 - 2, Math.max(tw / 2 + 2, (hh.x0 + hh.x1) / 2));
                    if (cx - tw / 2 < room + 6)
                        continue;
                    room = cx + tw / 2;
                    const ty = (hh.y0 + hh.y1) / 2 - 18 * up;
                    g2.lineWidth = 3;
                    g2.strokeStyle = '#fff';
                    g2.strokeText(words, cx, ty);
                    g2.fillStyle = chosen?.gene === hh.gene ? css('--stain') : inkCss;
                    g2.fillText(words, cx, ty);
                }
            }
            // letters, once they are big enough to read
            if (lv[side] === 'letters') {
                const s = seqs[side], { i } = fromG(Lx, v.c), g0 = Lx.starts[i] ?? 0;
                if (s !== null && s.chrom === Lx.names[i]) {
                    const [xa] = P([X(side, 0), y, 0]), [xb] = P([X(side, 1), y, 0]), size = Math.abs(xb - xa);
                    g2.font = `700 ${String(Math.min(15, size * 0.5))}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
                    g2.fillStyle = '#fff';
                    g2.textAlign = 'center';
                    for (let p = Math.max(s.at, Math.floor(v.c - v.w / 2 - g0)); p < Math.min(s.at + s.text.length, Math.ceil(v.c + v.w / 2 - g0)); p++) {
                        const [sx, sy] = P([X(side, g0 + p + 0.5), y, 0]), ch = s.text.charAt(p - s.at);
                        g2.fillStyle = ch === '-' ? '#9aa7a0' : '#fff';
                        g2.fillText(ch, sx, sy + 0.5);
                    }
                }
            }
        }
        g2.font = '700 14px "Avenir Next", Avenir, "Segoe UI", system-ui, sans-serif';
        g2.textAlign = 'left';
        g2.fillStyle = inkCss;
        const [, ya] = P([0, Y, 0]), [, yb] = P([0, -Y, 0]);
        g2.fillText(A.common, 10, Math.max(12, ya - 70));
        g2.fillText(B.common, 10, Math.min(h - 10, yb + 70));
        // what is on screen, and the guide for this depth
        const say = (side) => {
            const Lx = L[side], v = views[side], { i, pos } = fromG(Lx, v.c), org = side === 'a' ? A : B;
            return v.w >= Lx.total * 0.9 ? `${org?.common ?? ''}: the whole genome` : `${org?.common ?? ''} ${Lx.names[i] ?? ''}: ${letters(v.w)} around position ${fmt(Math.round(pos))}`;
        };
        where.textContent = `${say('a')} · ${say('b')}`;
        const deeper = ['genomes', 'genes', 'parts', 'stripes', 'letters'].find((x) => x === lv.a || x === lv.b) ?? 'genomes';
        const now = lv[lead] === 'genomes' ? lv[other(lead)] === 'genomes' ? 'genomes' : deeper : lv[lead];
        if (now !== shownLevel) {
            shownLevel = now;
            showGuide();
        }
    }
    /** Between two rows that share positions: a stripe, darker red where the two differ more often. Windows too narrow
     * to see are drawn together, a few pixels each. */
    function drawStripe(win, L, X, P, Y, half) {
        const v = views.a, lo = v.c - v.w / 2, hi = v.c + v.w / 2, [x0] = P([-half, 0, 0]), [x1] = P([half, 0, 0]);
        const perPixel = v.w / Math.max(1, x1 - x0), [, top] = P([0, Y * 0.35, 0]), [, bottom] = P([0, -Y * 0.35, 0]);
        L.names.forEach((name, i) => {
            const ws = win[name], g0 = L.starts[i] ?? 0, len = L.lengths[i] ?? 0;
            if (!ws || g0 + len < lo || g0 > hi)
                return;
            const size = len / Math.max(1, ws.length), step2 = Math.max(1, Math.floor((perPixel * 3) / Math.max(1, size)));
            for (let k = Math.max(0, Math.floor((lo - g0) / size)); k < Math.min(ws.length, Math.ceil((hi - g0) / size)); k += step2) {
                let n = 0, d = 0;
                for (const [r, x] of ws.slice(k, k + step2)) {
                    n += r;
                    d += x;
                }
                if (n === 0)
                    continue;
                const t = Math.min(1, d / n / stripeTop), [sx] = P([X('a', Math.max(lo, g0 + k * size)), 0, 0]), [ex] = P([X('a', Math.min(hi, g0 + (k + step2) * size)), 0, 0]);
                g2.fillStyle = rgba(mixRGB([0.93, 0.95, 0.94], RED, t), 0.35 + 0.6 * t);
                g2.fillRect(sx, top, Math.max(1, ex - sx), bottom - top);
            }
        });
    }
    /** Whether a band's far edge is worth drawing (some of it on screen). */
    const back = (a1, b1) => Number.isFinite(a1[0]) && Number.isFinite(b1[0]);
    // step 4: the two proteins as two chains of beads, lined up
    function drawProtein(w, h) {
        const p = picked;
        if (!p?.aln || !A || !B) {
            stage.draw({ ...camera(10, w, h).base, keep: false });
            where.textContent = p?.note ?? 'Choose a gene below.';
            return;
        }
        const cols = p.cols, [ra, rb] = p.aln.rows, n = cols.length;
        const W = alnW * SPACING, { base, px: P0, npp } = camera(W, w, h), { rot, turn } = turner(pitch, 0);
        // zoomed out, the two chains move apart so the rungs between them read as a bar code of what is kept
        const beads = [], rods = [], Y = Math.max(0.55, ((W * h) / w) * 0.17), R = 0.15;
        const x = (i) => (i - alnX) * SPACING;
        const lo = Math.max(0, Math.floor(alnX - alnW / 2) - 2), hi = Math.min(n, Math.ceil(alnX + alnW / 2) + 2);
        let prevA = null, prevB = null;
        for (let i = lo; i < hi; i++) {
            const c = cols[i] ?? 'gap', col = hex(COLUMN_COLOUR[c]);
            const pa = ra.charAt(i) !== '-' ? [x(i), Y, 0] : null, pb = rb.charAt(i) !== '-' ? [x(i), -Y, 0] : null;
            if (pa) {
                beads.push(...pa, 0, 0, 0, R, ...(c === 'gap' ? GREY : col));
                if (prevA)
                    rods.push(...prevA, ...pa, 0.05, ...ink);
                prevA = pa;
            }
            if (pb) {
                beads.push(...pb, 0, 0, 0, R, ...(c === 'gap' ? GREY : col));
                if (prevB)
                    rods.push(...prevB, ...pb, 0.05, ...ink);
                prevB = pb;
            }
            if (pa && pb && (c === 'same' || c === 'alike'))
                rods.push(pa[0], Y - R, 0, pb[0], -Y + R, 0, c === 'same' ? 0.06 : 0.035, ...col);
        }
        stage.draw({ ...base, keep: false });
        stage.draw({ ...base, beads, rods, rot, minR: 0.9 * npp, depth: 2, fogMax: 0.2 });
        const step2 = SPACING / npp;
        g2.textAlign = 'center';
        g2.textBaseline = 'middle';
        if (step2 >= 11) {
            g2.font = `700 ${String(Math.min(15, step2 * 0.55))}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
            g2.fillStyle = '#fff';
            for (let i = lo; i < hi; i++)
                for (const [row, y] of [[ra, Y], [rb, -Y]]) {
                    const ch = row.charAt(i);
                    if (ch === '-')
                        continue;
                    const [sx, sy] = P0(turn([x(i), y, 0]));
                    g2.fillText(ch, sx, sy + 0.5);
                }
            g2.font = '12px "Avenir Next", Avenir, "Segoe UI", system-ui, sans-serif';
            g2.fillStyle = inkCss;
            let ia = p.aln.a[0];
            for (let i = 0; i < hi; i++) {
                if (ra.charAt(i) !== '-')
                    ia++;
                if (i >= lo && ra.charAt(i) !== '-' && ia % 10 === 0) {
                    const [sx, sy] = P0(turn([x(i), Y + 0.45, 0]));
                    g2.fillText(String(ia), sx, sy);
                }
            }
        }
        g2.font = '700 14px "Avenir Next", Avenir, "Segoe UI", system-ui, sans-serif';
        g2.textAlign = 'left';
        g2.fillStyle = inkCss;
        g2.fillText(`Top: ${p.match[0]} (${A.common})`, 10, 16);
        g2.fillText(`Bottom: ${p.match[4]} (${B.common})`, 10, h - 12);
        const first = Math.max(0, Math.round(alnX - alnW / 2)), lastCol = Math.min(n, Math.round(alnX + alnW / 2));
        where.textContent = `Showing positions ${fmt(first + 1)} to ${fmt(lastCol)} of ${fmt(n)} lined up.`;
    }
    // ----- turning, zooming, choosing -----
    let drag = null, moved = 0, pinch = 0;
    const pointers = new Map();
    /** Which row a point on the canvas is over, and the genome coordinate under it. */
    function under(clientX, clientY) {
        const r = canvas.getBoundingClientRect(), side = clientY - r.top < r.height / 2 ? 'a' : 'b';
        const f = ((clientX - r.left) / Math.max(1, r.width) - 0.5) / 0.86;
        return { side, g: views[side].c + f * views[side].w };
    }
    canvas.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; moved = 0; pinch = 0; pointers.set(e.pointerId, e.clientX); canvas.setPointerCapture(e.pointerId); if (step === 2)
        lead = under(e.clientX, e.clientY).side; });
    canvas.addEventListener('pointermove', (e) => {
        if (!drag)
            return;
        const dx = e.clientX - drag[0], dy = e.clientY - drag[1];
        moved += Math.abs(dx) + Math.abs(dy);
        if (step === 2 && pointers.size === 2) {
            pointers.set(e.pointerId, e.clientX);
            const [a = 0, b = 0] = [...pointers.values()], d = Math.abs(a - b);
            if (pinch > 0 && d > 10)
                zoomLead(pinch / d, under((a + b) / 2, drag[1]).g);
            pinch = d;
            moved = 99;
        }
        else if (step === 3) {
            alnX = Math.min(picked?.cols.length ?? 0, Math.max(0, alnX - (dx * alnW) / Math.max(1, canvas.clientWidth)));
            pitch = Math.max(-1.2, Math.min(1.2, pitch + dy * 0.01));
        }
        else if (step === 2) {
            steer(lead, { c: views[lead].c - (dx / Math.max(1, canvas.clientWidth * 0.86)) * views[lead].w, w: views[lead].w });
            chromPitch = Math.max(-0.9, Math.min(0.9, chromPitch + dy * 0.004));
        }
        else if (step === 0) {
            pitch = Math.max(-1.3, Math.min(1.3, pitch + dy * 0.01));
            yaw = Math.max(-1.4, Math.min(1.4, yaw + dx * 0.008));
        }
        else {
            chromPitch = Math.max(-1.3, Math.min(1.3, chromPitch + dy * 0.01));
            yaw = Math.max(-1.4, Math.min(1.4, yaw + dx * 0.008));
        }
        drag = [e.clientX, e.clientY];
        dirty = true;
    });
    const up = (e) => {
        pointers.delete(e.pointerId);
        if (pointers.size > 0)
            return;
        drag = null;
        pinch = 0;
        if (moved > 4 || step !== 2 || e.type !== 'pointerup')
            return;
        const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
        const hit = hits.find((hh) => mx >= hh.x0 && mx <= hh.x1 && my >= hh.y0 && my <= hh.y1);
        if (!hit)
            return;
        const l = matchOf[hit.side].get(`${hit.chrom}|${String(hit.gene.s)}|${hit.gene.n}`) ?? null;
        chosen = { side: hit.side, chrom: hit.chrom, gene: hit.gene, link: l };
        if (l)
            void lineUp(l);
        showCard();
        dirty = true;
        saveLater();
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('dblclick', (e) => { if (step === 2) {
        const u = under(e.clientX, e.clientY);
        lead = u.side;
        zoomLead(0.3, u.g);
    } });
    canvas.addEventListener('wheel', (e) => {
        if (step !== 3 && step !== 2)
            return;
        e.preventDefault();
        if (step === 2) {
            const u = under(e.clientX, e.clientY);
            lead = u.side;
            if (Math.abs(e.deltaX) > Math.abs(e.deltaY))
                steer(lead, { c: views[lead].c + (e.deltaX / Math.max(1, canvas.clientWidth * 0.86)) * views[lead].w, w: views[lead].w });
            else
                zoomLead(Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), u.g);
            return;
        }
        const r = canvas.getBoundingClientRect(), at = alnX + ((e.clientX - r.left) / Math.max(1, r.width) - 0.5) * alnW;
        zoom(Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), at);
    }, { passive: false });
    canvas.addEventListener('keydown', (e) => {
        const k = e.key;
        if (step === 2) {
            const v = views[lead];
            if (k === '+' || k === '=')
                zoomLead(0.5);
            else if (k === '-')
                zoomLead(2);
            else if (k === 'ArrowLeft')
                steer(lead, { c: v.c - v.w * 0.15, w: v.w });
            else if (k === 'ArrowRight')
                steer(lead, { c: v.c + v.w * 0.15, w: v.w });
            else if (k === 'ArrowUp')
                lead = 'a';
            else if (k === 'ArrowDown')
                lead = 'b';
            else if (k === '0')
                flyTo(null);
            else if (k === 'n' && same)
                void nextAnywhere();
            else
                return;
        }
        else if (step === 3 && (k === '+' || k === '='))
            zoom(0.7);
        else if (step === 3 && k === '-')
            zoom(1 / 0.7);
        else if (step === 3 && k === 'ArrowLeft')
            alnX = Math.max(0, alnX - alnW * 0.1);
        else if (step === 3 && k === 'ArrowRight')
            alnX = Math.min(picked?.cols.length ?? 0, alnX + alnW * 0.1);
        else if (k === 'ArrowUp')
            pitch -= 0.15;
        else if (k === 'ArrowDown')
            pitch += 0.15;
        else if (k === 'ArrowLeft')
            yaw = Math.max(-1.4, yaw - 0.1);
        else if (k === 'ArrowRight')
            yaw = Math.min(1.4, yaw + 0.1);
        else
            return;
        e.preventDefault();
        dirty = true;
    });
    const onResize = () => { dirty = true; };
    window.addEventListener('resize', onResize);
    showStep();
    raf = requestAnimationFrame(frame);
    return () => { alive = false; cancelAnimationFrame(raf); clearTimeout(saveTimer); window.removeEventListener('resize', onResize); stage.lose(); };
}
