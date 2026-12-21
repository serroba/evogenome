// "How a genome is read": the basics the other chapters take for granted, drawn flat and from real data. Eight steps:
// how the letters are read (short pieces, then put back by their overlaps, which gives the reference genome); what a
// chromosome is (the human set to scale); rods and rings in every living thing here; reading in threes (fifteen
// made-up letters, cut three ways); finding a gene that way (a bacterial gene, its stops and starts); genes in pieces
// (HBB's exons and introns); and how a gene in one species is matched to the same gene in another.
// Logic is in reading.ts. Hand-written teaching text: NOT yet reviewed by a biologist.
import * as data from "./data.js";
import { compareIndexSchema, comparePairSchema } from "./schemas.js";
import { guide, guess } from "./teach.js";
import { svg, title } from "./draw.js";
import { AMINO, codonTable } from "./genetics.js";
import { el, put, fmt, bp, link, remember } from "./ui.js";
import { align } from "./align.js";
import { columns, orient, pickMatch } from "./comparing.js";
import { piecesOf, ringRadius, frames, openRuns, noStopChance, oneIn, pickOpenGene, around, pickPiecesGene, partsOf, cutStarts, muddle } from "./reading.js";
const STEPS = ['Too long to read', 'Pieces put back', 'One long molecule', 'Rods and rings', 'Reading in threes', 'Finding a gene', 'Genes in pieces', 'The same gene in two'];
const READ = 150, PIECE = 30, STRETCH = 120, PIECES = 9; // a real read's length; the pieces drawn, and the stretch they cover
const TOY = 'CATGAAACCCTAG' + 'TT'; // fifteen made-up letters: cut from the second, they read start, Lys, Pro, stop
const OPEN_GENE = 'dnaK', PIECES_GENE = 'HBB', PAGE = 3000; // letters on a printed page, roughly
const INK = '#14261f', MUTED = '#5c6f66', LINE = '#c9d3cc', STAIN = '#7a2e8e', MITO = '#c98a00', CHLORO = '#1f9d55', STOP = '#d63a3a', START = '#1f9d55';
const SPOT = { same: 'same', alike: 'alike', diff: 'diff', gap: 'gap' };
const plural = (n, one, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;
export function showRead(view, params) {
    const tabs = el('ol', { class: 'steptabs' }), nav = el('span', { class: 'stepnav' }), tools = el('span', { class: 'stepnav' });
    const where = el('p', { class: 'where', 'aria-live': 'polite' });
    const figure = el('div', { class: 'readfig' }), panel = el('section', { class: 'step', 'aria-live': 'polite' });
    const btn = (name, hint, fn, cls = '') => el('button', { type: 'button', title: hint, class: cls, onclick: fn }, name);
    put(view, el('section', { class: 'intro tight' }, el('h1', {}, 'How a genome is read'), el('p', {}, 'How the letters of DNA are read, what a chromosome is and what shape it takes in different living things, how scientists find the genes, and how a gene in one species is matched to the same gene in another. Everything drawn here is real data, except one example of fifteen letters, made up and marked so.')), tabs, el('div', { class: 'trackwrap' }, el('div', { class: 'controls' }, where, tools, nav), figure), panel);
    const asked = Math.round(Number(params.get('step') ?? '1'));
    let step = Math.min(STEPS.length, Math.max(1, Number.isFinite(asked) ? asked : 1)) - 1;
    let sameScale = params.get('scale') === 'same', listed = params.get('genes') === '1', picked = params.get('chr');
    let ordered = params.get('put') === '1', cut = Math.round(Number(params.get('cut') ?? '0'));
    if (!(cut >= 1 && cut <= 3))
        cut = 0;
    let alive = true;
    const gone = () => !alive;
    // what each step needs, loaded once
    let orgs = [], metas = new Map(), human = null;
    let open = null, pieces = null, matched = null;
    let read = ''; // real letters at the start of the gene in pieces: one machine's piece, and the stretch cut into pieces
    let loaded = false;
    const address = () => {
        const q = new URLSearchParams({ step: String(step + 1) });
        if (sameScale)
            q.set('scale', 'same');
        if (listed)
            q.set('genes', '1');
        if (picked !== null)
            q.set('chr', picked);
        if (ordered)
            q.set('put', '1');
        if (cut > 0)
            q.set('cut', String(cut));
        return `#/read?${q.toString()}`;
    };
    function goTo(i) { step = Math.min(STEPS.length - 1, Math.max(0, i)); show(); }
    void (async () => {
        try {
            orgs = await data.catalog();
            const ms = await Promise.all(orgs.map((o) => data.meta(o.slug).catch((e) => { console.warn(e); return null; })));
            metas = new Map(ms.filter((m) => m !== null).map((m) => [m.slug, m]));
            human = metas.get('human') ?? [...metas.values()].reduce((best, m) => (best === null || m.chromosomes.length > best.chromosomes.length ? m : best), null);
            [open, pieces, matched] = await Promise.all([findOpen(), findPieces(), findMatched()]);
            if (pieces)
                read = await data.seq(pieces.meta.slug, pieces.chrom.name, pieces.gene.s, Math.min(pieces.chrom.length, pieces.gene.s + READ));
        }
        catch (e) {
            console.warn(e);
        }
        loaded = true;
        if (!gone())
            show();
    })();
    /** The bacterium if there is one (its genes are unbroken), else the first organism with a gene in one piece. */
    async function findOpen() {
        const ring = [...metas.values()].filter((m) => m.chromosomes.some((c) => c.type === 'Chromosome' && c.circular === true));
        const order = [...(metas.has('ecoli') ? [metas.get('ecoli')] : []), ...ring, ...metas.values()].filter((m) => m !== undefined);
        for (const meta of new Set(order)) {
            for (const chrom of meta.chromosomes.filter((c) => c.type === 'Chromosome')) {
                const genes = await data.genesOn(meta.slug, chrom.name), gene = pickOpenGene(genes, OPEN_GENE);
                if (!gene)
                    continue;
                const [from, to] = around(gene, chrom.length, Math.round(Math.min(800, (gene.e - gene.s) * 0.4)), 4000);
                return { gene, chrom, meta, from, letters: await data.seq(meta.slug, chrom.name, from, to), near: genes.filter((g) => g.e > from && g.s < to) };
            }
        }
        return null;
    }
    async function findPieces() {
        if (!human)
            return null;
        const hit = await data.findGene(human.slug, PIECES_GENE).catch(() => null);
        const chrom = human.chromosomes.find((c) => c.name === hit?.chrom) ?? human.chromosomes[0];
        if (!chrom)
            return null;
        const gene = pickPiecesGene(hit ? [hit.gene] : await data.genesOn(human.slug, chrom.name), PIECES_GENE);
        return gene ? { gene, meta: human, chrom } : null;
    }
    async function findMatched() {
        const idx = await data.json('compare/index.json', compareIndexSchema);
        const live = idx.pairs.filter((p) => !data.isArchaic(p.a) && !data.isArchaic(p.b) && p.matches > 0);
        const p = live.find((x) => [x.a, x.b].sort().join() === 'human,yeast') ?? live[0];
        if (!p)
            return null;
        const pair = await data.json(`compare/${p.a}__${p.b}.json`, comparePairSchema);
        const first = p.b === 'human' || p.a === 'yeast' ? p.a : p.b, second = first === p.a ? p.b : p.a;
        const m = pickMatch(orient(pair, first));
        const a = orgs.find((o) => o.slug === first), b = orgs.find((o) => o.slug === second);
        if (!m || !a || !b)
            return null;
        const protein = async (slug, name, chrom, start) => {
            const g = (await data.genesOn(slug, chrom)).find((x) => x.n === name && x.s === start);
            const c = g ? await data.readCoding(slug, chrom, g) : null;
            return (c?.protein ?? '').replace(/\*$/, '');
        };
        const [pa, pb] = await Promise.all([protein(a.slug, m[0], m[1], m[2]), protein(b.slug, m[4], m[5], m[6])]);
        return { a, b, m, pa, pb, proteins: pair.proteins[a.slug] ?? 0, matches: pair.matches.length };
    }
    // ----- the page around the picture -----
    function show() {
        history.replaceState(null, '', address());
        remember('read', step, STEPS.length, STEPS[step] ?? '');
        put(tabs, STEPS.map((name, i) => el('li', {}, el('button', { type: 'button', class: i === step ? 'on' : '', 'aria-current': i === step ? 'step' : null, onclick: () => { goTo(i); } }, el('b', {}, String(i + 1)), el('span', { class: 'name' }, ` ${name}`)))));
        put(nav, step > 0 ? btn('Back', `Back to: ${STEPS[step - 1] ?? ''}`, () => { goTo(step - 1); }) : null, step < STEPS.length - 1 ? btn(`Next: ${STEPS[step + 1] ?? ''}`, 'Next step', () => { goTo(step + 1); }, 'go')
            : el('a', { class: 'go', href: '#/change' }, 'Next chapter: How DNA changes'));
        put(tools, step === 1 && read.length > PIECE ? btn(ordered ? 'Muddle them' : 'Put them in order', ordered ? 'Mix the pieces up again' : 'Place each piece where it overlaps the others', () => { ordered = !ordered; show(); }, ordered ? '' : 'go') : null, step === 4 ? [1, 2, 3].map((k) => el('button', { type: 'button', class: k === cut ? 'on' : '', 'aria-pressed': String(k === cut), onclick: () => { cut = k; show(); } }, `From letter ${String(k)}`)) : null, step === 3 ? btn(sameScale ? 'Each to fill its row' : 'One scale for all', sameScale ? 'Draw each living thing as large as fits' : 'Draw every molecule to the same scale', () => { sameScale = !sameScale; show(); }) : null, step === 5 && open ? btn(listed ? 'Hide the listed genes' : 'Show the listed genes', 'The genes scientists published for this stretch', () => { listed = !listed; show(); }) : null);
        put(where, '');
        if (!loaded) {
            put(figure, el('p', { class: 'hint' }, 'Reading the genomes…'));
            put(panel);
            return;
        }
        const t = [tooLong, putBack, one, rods, inThrees, finding, inPieces, same][step]?.() ?? null;
        put(panel, el('p', { class: 'count' }, `Step ${step + 1} of ${STEPS.length}`), el('h2', {}, STEPS[step]), t ? guide(t) : el('p', { class: 'warn' }, 'The data this step needs is not available. Check that the data folder is complete.'));
    }
    // ----- step 1: too long to read in one go -----
    function tooLong() {
        const x = pieces;
        if (!x || read.length < PIECE) {
            put(figure);
            return null;
        }
        const Wd = 1000, s = svg('svg', { viewBox: `0 0 ${String(Wd)} 96`, class: 'readsvg breaking', role: 'img',
            'aria-label': `Chromosome ${x.chrom.name}, one unbroken molecule, and the same broken into many short pieces.` });
        s.append(svg('text', { x: 0, y: 12, class: 'lab' }, `Chromosome ${x.chrom.name}: ${bp(x.chrom.length)}, one unbroken molecule`));
        s.append(svg('rect', { x: 0, y: 20, width: Wd, height: 8, rx: 4, fill: INK }));
        s.append(svg('text', { x: 0, y: 56, class: 'lab' }, 'Broken into short pieces (drawn far longer than to scale: there would be about a million of them)'));
        const order = muddle(64, 11);
        for (let i = 0; i < 64; i++) {
            const w = 9 + ((order[i] ?? 0) % 7), x0 = i * (Wd / 64) + ((order[i] ?? 0) % 3), lift = ((order[(i + 5) % 64] ?? 0) % 3) * 4;
            s.append(svg('rect', { x: x0, y: 66 + lift, width: w, height: 5, rx: 2.5, fill: STAIN, opacity: 0.75 }));
        }
        put(figure, s, el('p', { class: 'readletters' }, el('span', { class: 'fine' }, `One piece, read letter by letter: ${fmt(read.length)} real letters of chromosome ${x.chrom.name}, at the start of the ${x.gene.n} gene. `), el('code', { class: 'onepiece' }, read)));
        return {
            see: `A [[chromosome]] is one unbroken molecule, here ${bp(x.chrom.length)} long: far too long to read from one end to the other. So the DNA from a few thousand cells, from a cheek swab or a drop of blood, is first broken into short pieces, and a machine reads each piece letter by letter. Under the picture is one real piece.`,
            why: 'To read a whole human genome, a machine reads hundreds of millions of these pieces: so many that every letter is read about 30 times over, in different pieces. Reading each letter many times catches the machine\'s own mistakes, because a letter misread in one piece is read correctly in the others.',
            deeper: 'This is the most common way of reading DNA today (short-read sequencing). Newer machines read pieces of tens of thousands of letters, which makes the next step easier but costs more. The pieces come from many cells and from both copies of each chromosome, so together they hold both of a person\'s versions of every letter.',
            try: guess('How many letters can a machine read in one piece?', [
                { label: 'About 15', reply: 'More than that. Count the letters under the picture.' },
                { label: `About ${fmt(READ)}`, right: true, reply: `Yes: about ${fmt(READ)}, like the piece under the picture. That is less than a ten-thousandth of a millionth of a genome: the hard part is putting the pieces back together, on the next step.` },
                { label: `All ${bp(x.chrom.length)}`, reply: 'If only. No machine can yet read a human chromosome from end to end in one go; that is why the DNA is broken into pieces first.' },
            ]),
        };
    }
    // ----- step 2: the pieces put back by their overlaps -----
    function putBack() {
        const x = pieces;
        if (!x || read.length < PIECE) {
            put(figure);
            return null;
        }
        const letters = read.slice(0, STRETCH), starts = cutStarts(letters.length, PIECE, PIECES), order = muddle(starts.length);
        const rows = (ordered ? starts.map((_, i) => i) : order).map((k) => {
            const at = starts[k] ?? 0;
            return el('div', { class: `readpiece p${String(k % 3)}`, style: `--at:${String(ordered ? at : 0)}` }, letters.slice(at, at + PIECE));
        });
        put(figure, el('div', { class: `readpieces${ordered ? ' ordered' : ''}`, role: 'img', 'aria-label': ordered ? 'The pieces in order, each overlapping the next, under the letters they spell.' : 'The pieces, muddled.' }, ordered ? el('div', { class: 'readpiece whole' }, letters) : null, rows), el('p', { class: 'fine' }, `${String(starts.length)} pieces of ${String(PIECE)} letters cut from ${fmt(letters.length)} real letters of chromosome ${x.chrom.name}, at the ${x.gene.n} gene. Real pieces are about ${fmt(READ)} letters; these are shorter to fit the screen.`));
        return {
            see: ordered
                ? `The same ${String(starts.length)} pieces, each put where its letters overlap the pieces around it. Read down any column: every piece that covers it has the same letter. Together they spell the letters along the top.`
                : `${String(starts.length)} short pieces read from one stretch of chromosome ${x.chrom.name}, in the muddled order a machine reads them. Nothing says where each one came from.`,
            why: 'The pieces overlap, so the end of one matches the start of another, like the edges of jigsaw pieces. A computer finds those matches among hundreds of millions of pieces and puts the whole genome back together. '
                + 'The first human genome was put together this way, from the DNA of a few volunteers, and finished in 2003. It became the [[reference genome]]: the agreed map that every other human genome is compared to. '
                + 'To read a new person, no one does the whole puzzle again: each of their pieces is placed where it fits on the reference, and the letters where they differ are noted, about 4 to 5 million of them.',
            deeper: 'The human reference used on this site is GRCh38, first released in 2013 and corrected since. The repetitive stretches of a genome are the hard part of the puzzle, because a piece that fits in many places cannot be placed; the first human genome complete from end to end on every chromosome came only in 2022, from the Telomere-to-Telomere consortium.',
            try: ordered ? 'Find the overlaps: the end of one piece is the start of the next. Then press "Muddle them" and try again.' : 'Press "Put them in order" to see where each piece overlaps its neighbours.',
        };
    }
    // ----- step 3: one long molecule -----
    function one() {
        const m = human;
        if (!m) {
            put(figure);
            return null;
        }
        const nuclear = piecesOf(m.chromosomes).filter((p) => p.kind === 'nuclear');
        const longest = Math.max(1, ...nuclear.map((p) => p.length)), H = 220, W = 26, top = 10;
        const chosen = nuclear.find((p) => p.name === picked) ?? null;
        const s = svg('svg', { viewBox: `0 0 ${nuclear.length * W + 10} ${H + top + 26}`, class: 'readsvg rods', role: 'img',
            'aria-label': `The ${String(nuclear.length)} chromosomes of the ${m.common.toLowerCase()} genome, drawn to scale.` });
        nuclear.forEach((p, i) => {
            const h = Math.max(4, (p.length / longest) * H), x = 10 + i * W, on = p === chosen;
            const g = svg('g', { class: 'pick', tabindex: 0, role: 'button', 'aria-label': `Chromosome ${p.name}` }, title(`Chromosome ${p.name}: ${bp(p.length)}`));
            g.append(rod(x, top, 10, h, p, on ? STAIN : INK));
            g.append(svg('text', { x: x + 5, y: top + H + 18, 'text-anchor': 'middle', class: 'lab' }, p.name));
            const choose = () => { picked = on ? null : p.name; show(); };
            g.addEventListener('click', choose);
            g.addEventListener('keydown', (e) => { if (e instanceof KeyboardEvent && (e.key === 'Enter' || e.key === ' ')) {
                e.preventDefault();
                choose();
            } });
            s.append(g);
        });
        const first = nuclear[0], c = chosen ? m.chromosomes.find((x) => x.name === chosen.link) : undefined;
        const isHuman = m.slug === 'human';
        put(figure, s, chosen
            ? el('p', { class: 'readnote' }, el('strong', {}, `Chromosome ${chosen.name}: `), `${bp(chosen.length)}, ${c ? plural(c.coding, 'protein-coding gene') : ''}. `
                + `Printed at ${fmt(PAGE)} letters a page, it would fill ${fmt(chosen.length / PAGE)} pages. `, el('a', { href: link(m.slug, chosen.link) }, 'Zoom along it'))
            : el('p', { class: 'readnote hint' }, 'Choose a chromosome.'));
        return {
            see: `The ${plural(nuclear.length, 'chromosome')} of the ${m.common.toLowerCase()} genome, drawn to scale. The longest, chromosome ${first?.name ?? ''}, is ${bp(longest)}. `
                + 'Each chromosome is one single molecule of DNA: two strands of letters, paired along their whole length, unbroken from one end to the other. In the cell it is wound on spools and folded, as in the first chapter, so that it fits inside the nucleus.',
            why: (isHuman ? 'Your cells carry two of each chromosome, one set from your mother and one from your father; the exception is the pair that sets sex: two X chromosomes, or an X and a Y. The genome file, like this drawing, lists one of each. ' : '')
                + 'A genome split into chromosomes is copied and shared out one chromosome at a time when a cell divides. '
                + (nuclear.some((p) => p.cen !== null) ? 'The narrow waist is the [[centromere]], where the two copies made before a cell divides are held together. ' : '')
                + 'Every other chapter uses these names: a place in the genome is a chromosome and a letter number along it.',
            try: 'Choose a chromosome to see how many letters and genes it holds, and how many pages it would fill as a book. Then zoom along it.',
        };
    }
    /** A chromosome as a rounded rod, pinched at its centromere when that is recorded. */
    function rod(x, y, w, h, p, colour) {
        const g = svg('g');
        if (p.cen === null || h < 3 * w) {
            g.append(svg('rect', { x, y, width: w, height: h, rx: w / 2, fill: colour }));
            return g;
        }
        const at = y + (p.cen / p.length) * h, gap = 1.6;
        g.append(svg('rect', { x, y, width: w, height: Math.max(w, at - y - gap), rx: w / 2, fill: colour }));
        g.append(svg('rect', { x, y: at + gap, width: w, height: Math.max(w, y + h - at - gap), rx: w / 2, fill: colour }));
        g.append(svg('rect', { x: x + w * 0.3, y: at - gap - 1, width: w * 0.4, height: 2 * gap + 2, fill: colour }));
        return g;
    }
    // ----- step 4: rods and rings, in every living thing here -----
    function rods() {
        const all = orgs.map((o) => metas.get(o.slug)).filter((m) => m !== undefined);
        const per = all.map((m) => ({ m, ps: piecesOf(m.chromosomes) }));
        const H = 110, perGlobal = H / Math.max(1, ...per.flatMap(({ ps }) => ps.filter((p) => !p.ring).map((p) => p.length)));
        const rows = per.map(({ m, ps }) => {
            const linear = ps.filter((p) => !p.ring), rings = ps.filter((p) => p.ring);
            const own = linear.length > 0 ? H / Math.max(...linear.map((p) => p.length)) : (H * Math.PI) / Math.max(...rings.map((p) => p.length));
            const k = sameScale ? perGlobal : own;
            let x = 6;
            const s = svg('svg', { class: 'readsvg row', role: 'img', 'aria-label': `${m.common}: ${describe(ps)}` });
            for (const p of ps) {
                const colour = p.kind === 'mito' ? MITO : p.kind === 'chloro' ? CHLORO : INK;
                const name = p.kind === 'mito' ? 'mitochondrion' : p.kind === 'chloro' ? 'chloroplast' : `chromosome ${p.name}`;
                const g = svg('g', {}, title(`${m.common}, ${name}: ${bp(p.length)}, ${p.ring ? 'a ring' : 'a rod'}${p.arms ? ` (listed as two arms, ${p.name}L and ${p.name}R)` : ''}`));
                if (p.ring) {
                    const r = ringRadius(p.length, k, 2.5);
                    g.append(svg('circle', { cx: x + r, cy: H - r + 4, r, fill: 'none', stroke: colour, 'stroke-width': Math.min(4, Math.max(1.5, r / 6)) }));
                    x += 2 * r + 8;
                }
                else {
                    g.append(rod(x, H + 4 - Math.max(3, p.length * k), 7, Math.max(3, p.length * k), p, colour));
                    x += 12;
                }
                s.append(g);
            }
            s.setAttribute('viewBox', `0 0 ${String(Math.max(x, 60))} ${String(H + 8)}`);
            s.setAttribute('style', `--w:${String(Math.max(x, 60))}px`);
            const nuclear = ps.filter((p) => p.kind === 'nuclear');
            return el('div', { class: 'readrow' }, el('div', { class: 'who' }, el('strong', {}, m.common), el('span', { class: 'num' }, `${plural(nuclear.length, nuclear.some((p) => p.ring) ? 'ring' : 'chromosome')}, ${bp(m.length)}`)), el('div', { class: 'scroller' }, s));
        });
        put(figure, el('div', { class: 'readrows' }, rows), el('p', { class: 'legend' }, swatch(INK, 'chromosome'), swatch(MITO, 'mitochondrion'), swatch(CHLORO, 'chloroplast'), sameScale ? ' All to one scale; tiny rings are drawn a little larger than scale so they stay visible.' : ' Each row drawn as large as fits: compare shapes here, sizes with one scale for all.'));
        const ringed = per.filter(({ ps }) => ps.some((p) => p.kind === 'nuclear' && p.ring)).map(({ m }) => m.common);
        const most = per.reduce((b, r) => (b === null || r.ps.filter((p) => p.kind === 'nuclear').length > b.ps.filter((p) => p.kind === 'nuclear').length ? r : b), null);
        const armed = per.filter(({ ps }) => ps.some((p) => p.arms)).map(({ m }) => m.common);
        return {
            see: 'Every living thing in this site, each with its DNA molecules as its genome records them: a rod for a chromosome with two ends, a ring for one closed in a circle. '
                + 'Dark ones are the main genome; amber rings are the small genome inside each mitochondrion, and green, inside each chloroplast of a plant. A shape is drawn as a ring only where the genome\'s own records say it is circular.',
            why: (ringed.length > 0 ? `${list(ringed)} ${ringed.length === 1 ? 'keeps' : 'keep'} its genes on one ring, loose in the cell with no nucleus around it, as most bacteria do. ` : '')
                + 'Plants, fungi and animals keep theirs on several rods inside a nucleus, plus a small ring in each mitochondrion and, in plants, each chloroplast. Those rings are left over from bacteria that came to live inside other cells long ago, and they still divide on their own. '
                + (most ? `The number of chromosomes says little about how complex a living thing is: ${most.m.common === 'Human' ? 'humans have' : `the ${most.m.common.toLowerCase()} has`} ${fmt(most.ps.filter((p) => p.kind === 'nuclear').length)} here. ` : '')
                + (armed.length > 0 ? `The ${list(armed).toLowerCase()} genome lists two of its chromosomes as two arms each (2L and 2R, for example); each pair is drawn as the one chromosome it is.` : ''),
            try: sameScale ? 'Hover a shape for its name and size. Notice how the bacterium\'s ring all but disappears beside a human chromosome.' : 'Press "One scale for all" to see how different the amounts of DNA are.',
        };
    }
    const swatch = (colour, name) => el('span', { class: 'swatchname' }, el('span', { class: 'swatch', style: `background:${colour}` }), name);
    function describe(ps) {
        const n = ps.filter((p) => p.kind === 'nuclear'), rings = n.filter((p) => p.ring).length;
        return [rings > 0 ? plural(rings, 'ring') : '', n.length - rings > 0 ? plural(n.length - rings, 'rod') : '',
            ps.some((p) => p.kind === 'mito') ? 'a mitochondrial ring' : '', ps.some((p) => p.kind === 'chloro') ? 'a chloroplast ring' : ''].filter(Boolean).join(', ');
    }
    // ----- step 5: reading in threes, three ways, on fifteen made-up letters -----
    function inThrees() {
        drawThrees();
        return {
            see: `Fifteen letters, made up for this example. The cell reads a gene's letters in threes. But the same letters can be cut into threes starting at the first, the second or the third letter, and each way gives different threes.`,
            why: 'Each three names one building block of a protein, or means stop; ATG means start (and names the block Met). Cut from the right letter, a gene reads start, then block after block, then stop. '
                + 'Cut from the wrong letter, the same DNA spells a different string of blocks, and soon hits a stop by chance. The next step uses this to find a real gene among thousands of letters.',
            try: guess('Which way of cutting reads like a gene: a start, then building blocks, then a stop?', [
                { label: 'From letter 1', reply: 'CAT GAA ACC CTA GTT: five building blocks, but no start (ATG) and no stop.' },
                { label: 'From letter 2', right: true, reply: 'Yes: ATG (start), AAA (Lys), CCC (Pro), TAG (stop). A tiny gene, but it has the shape of one.' },
                { label: 'From letter 3', reply: 'It begins TGA: a stop straight away.' },
            ], (k) => { cut = k + 1; history.replaceState(null, '', address()); drawThrees(); }),
        };
    }
    function drawThrees() {
        const t = codonTable(1), boxes = [];
        if (cut === 0)
            boxes.push(...Array.from(TOY, (c) => el('span', { class: 'toyletter' }, c)));
        else {
            if (cut > 1)
                boxes.push(el('span', { class: 'toythree left' }, el('b', {}, TOY.slice(0, cut - 1)), el('span', {}, ' ')));
            for (let i = cut - 1; i + 3 <= TOY.length; i += 3) {
                const c = TOY.slice(i, i + 3), aa = t[c] ?? 'X', kind = c === 'ATG' ? 'start' : aa === '*' ? 'stop' : '';
                boxes.push(el('span', { class: `toythree ${kind}` }, el('b', {}, c), el('span', {}, c === 'ATG' ? 'Start' : AMINO[aa]?.[0] ?? '?')));
            }
            const rest = (TOY.length - (cut - 1)) % 3;
            if (rest > 0)
                boxes.push(el('span', { class: 'toythree left' }, el('b', {}, TOY.slice(-rest)), el('span', {}, ' ')));
        }
        put(figure, el('div', { class: 'toyrow', role: 'img', 'aria-label': cut === 0 ? `The letters ${TOY}, not yet cut.` : `The letters cut into threes from letter ${String(cut)}.` }, boxes), el('p', { class: 'legend' }, swatch(START, 'start (ATG)'), swatch(STOP, 'stop (TAA, TAG or TGA)'), cut === 0 ? ' Choose where to start cutting, with the buttons above or by answering below.' : ' Grey letters are left over.'));
    }
    // ----- step 6: finding a gene by reading in threes -----
    function finding() {
        const x = open;
        if (!x) {
            put(figure);
            return null;
        }
        const tt = x.gene.tx?.tt ?? 1, fs = frames(x.letters, tt), n = x.letters.length;
        const runs = openRuns(fs, 300), Wd = 1000, L0 = 120, rowH = 30, top = 8, sx = (p) => L0 + (p / n) * (Wd - L0);
        const geneFrame = ((x.gene.s - x.from) % 3 + 3) % 3;
        const genes = listed ? x.near : [];
        const s = svg('svg', { viewBox: `0 0 ${Wd} ${top + 3 * rowH + (listed ? 50 : 8)}`, class: 'readsvg frames', role: 'img',
            'aria-label': `${fmt(n)} letters of ${x.meta.common} read in threes three ways: stops in red, starts in green.` });
        fs.forEach((f, i) => {
            const y = top + i * rowH + rowH / 2;
            s.append(svg('text', { x: 0, y: y + 4, class: 'lab' }, `From letter ${String(i + 1)}`));
            s.append(svg('line', { x1: L0, x2: Wd, y1: y, y2: y, stroke: LINE, 'stroke-width': 1 }));
            for (const r of runs.filter((o) => o.frame === i))
                s.append(svg('rect', { x: sx(r.from), y: y - 5, width: sx(r.to) - sx(r.from), height: 10, rx: 3, fill: STAIN, opacity: 0.85 }, title(`${fmt((r.to - r.from) / 3)} threes from a start to a stop`)));
            for (const p of f.stops)
                s.append(svg('line', { x1: sx(p), x2: sx(p), y1: y - 9, y2: y + 9, stroke: STOP, 'stroke-width': 1.4 }));
            for (const p of f.starts)
                s.append(svg('line', { x1: sx(p), x2: sx(p), y1: y - 4, y2: y + 4, stroke: START, 'stroke-width': 1 }));
        });
        if (listed) {
            const y = top + 3 * rowH + 18;
            s.append(svg('text', { x: 0, y: y + 10, class: 'lab' }, 'Listed genes'));
            for (const g of genes) {
                const a = Math.max(0, g.s - x.from), b = Math.min(n, g.e - x.from), fwd = g.st > 0;
                s.append(svg('rect', { x: sx(a), y, width: Math.max(1, sx(b) - sx(a)), height: 12, rx: 3, fill: fwd ? INK : 'none', stroke: INK, 'stroke-dasharray': fwd ? '' : '4 3' }, title(`${g.n}: ${g.d}${fwd ? '' : ' (read the other way, on the other strand)'}`)));
                if (sx(b) - sx(a) > 40)
                    s.append(svg('text', { x: (sx(a) + sx(b)) / 2, y: y + 26, 'text-anchor': 'middle', class: 'lab' }, g.n));
            }
        }
        const len = x.gene.e - x.gene.s, threes = Math.round(len / 3), gl = x.letters.slice(x.gene.s - x.from, x.gene.e - x.from);
        put(figure, s, el('p', { class: 'legend' }, swatch(STOP, 'stop (TAA, TAG or TGA)'), swatch(START, 'start (ATG)'), swatch(STAIN, 'from a start to a stop, more than 100 threes')), el('p', { class: 'readletters' }, el('span', { class: 'fine' }, `${x.gene.n}, the first and last letters, in threes: `), el('code', {}, el('b', { class: 'start' }, gl.slice(0, 3)), ` ${threesOf(gl.slice(3, 30))} … ${threesOf(gl.slice(-30, -3))} `, el('b', { class: 'stop' }, gl.slice(-3)))));
        const chk = x.meta.translation_check, organism = x.meta.common === 'E. coli' ? 'E. coli' : `the ${x.meta.common.toLowerCase()}`;
        return {
            see: `${fmt(n)} letters of ${organism}'s DNA, read in threes, as the cell reads a gene. The same letters can be cut into threes starting at the first, second or third letter, so there are three rows. `
                + 'Red marks are stop signals; green marks are ATG, the usual start. Purple bars run from a start to the next stop without a stop in between, when that is longer than 100 threes.',
            why: `In random letters a stop turns up about once in every 21 threes, because 3 of the 64 possible threes are stops. The purple bar in row ${String(geneFrame + 1)} runs ${fmt(threes)} threes without one: the chance of that happening by accident is ${oneIn(noStopChance(threes - 1))}. `
                + `A long run from a start to a stop is the first clue to a gene, and this one is ${x.gene.n}${x.gene.d ? `, ${x.gene.d}` : ''}. Scientists also use copies of genes read from living cells, and likeness to genes already known. `
                + `The genes on this site were found by those scientists, not by this site: they are the published list (NCBI RefSeq). What this site does is check them: reading each gene's letters with its own code gives exactly the protein NCBI lists for ${fmt(chk.matched)} of ${fmt(chk.checked)} ${x.meta.common === 'E. coli' ? 'E. coli' : x.meta.common.toLowerCase()} genes.`,
            try: listed ? 'Compare the purple bars with the listed genes. A dashed gene is read the other way, on the other strand, so its stops are not in these rows.' : 'Find the longest purple bar, then press "Show the listed genes" to see whether a gene is there.',
        };
    }
    const threesOf = (s) => s.replace(/(...)/g, '$1 ').trim();
    // ----- step 7: genes in pieces -----
    function inPieces() {
        const x = pieces;
        if (!x) {
            put(figure);
            return null;
        }
        const parts = partsOf(x.gene), len = x.gene.e - x.gene.s, Wd = 1000, sx = (p) => (p / len) * Wd;
        const exons = parts.filter((p) => p.kind === 'exon'), introns = parts.filter((p) => p.kind === 'intron');
        const exonic = exons.reduce((t, p) => t + p.to - p.from, 0), coding = exons.reduce((t, p) => t + (p.coding ? p.coding[1] - p.coding[0] : 0), 0);
        const s = svg('svg', { viewBox: `0 0 ${Wd} 170`, class: 'readsvg pieces', role: 'img',
            'aria-label': `${x.gene.n}: ${String(exons.length)} exons and ${String(introns.length)} introns; after copying, the introns are cut out.` });
        const y1 = 30, y2 = 125, joined = (Wd - (exonic / len) * Wd) / 2;
        s.append(svg('text', { x: 0, y: 12, class: 'lab' }, `The gene on the chromosome: ${fmt(len)} letters`));
        s.append(svg('line', { x1: 0, x2: Wd, y1: y1 + 10, y2: y1 + 10, stroke: INK }));
        let at = joined;
        for (const p of parts) {
            if (p.kind === 'intron') {
                s.append(svg('text', { x: (sx(p.from) + sx(p.to)) / 2, y: y1 + 34, 'text-anchor': 'middle', class: 'lab' }, `intron, ${fmt(p.to - p.from)}`));
                continue;
            }
            const block = (a, b, y, tall, xa) => svg('rect', { x: xa, y: tall ? y : y + 5, width: Math.max(1.5, sx(b) - sx(a)), height: tall ? 20 : 10, fill: INK, opacity: tall ? 1 : 0.45 });
            const g = svg('g', {}, title(`Exon: ${fmt(p.to - p.from)} letters, ${p.coding ? fmt(p.coding[1] - p.coding[0]) : 'none'} of them spelling protein`));
            g.append(block(p.from, p.to, y1, false, sx(p.from)));
            if (p.coding)
                g.append(block(p.coding[0], p.coding[1], y1, true, sx(p.coding[0])));
            g.append(block(p.from, p.to, y2, false, at));
            if (p.coding)
                g.append(block(p.coding[0], p.coding[1], y2, true, at + sx(p.coding[0]) - sx(p.from)));
            s.append(svg('polygon', { points: `${sx(p.from)},${y1 + 22} ${sx(p.to)},${y1 + 22} ${at + sx(p.to) - sx(p.from)},${y2 - 2} ${at},${y2 - 2}`, fill: STAIN, opacity: 0.12 }));
            s.append(g);
            at += sx(p.to) - sx(p.from);
        }
        s.append(svg('text', { x: joined, y: y2 + 40, class: 'lab' }, `The copy after cutting: ${fmt(exonic)} letters`));
        put(figure, s, el('p', { class: 'legend' }, swatch(INK, 'spells protein'), el('span', { class: 'swatchname' }, el('span', { class: 'swatch', style: `background:${INK};opacity:.45` }), 'copied and kept, but not read into protein'), ' ', el('a', { href: link(x.meta.slug, x.chrom.name, x.gene.n) }, `Read ${x.gene.n} letter by letter`)));
        const share = Math.round((100 * coding) / len);
        return {
            see: `The human ${x.gene.n} gene${x.gene.d ? ` (${x.gene.d})` : ''}, ${x.gene.n === 'HBB' ? 'the gene changed in sickle-cell disease, ' : ''}drawn from start to end the way the cell reads it: ${fmt(len)} letters. `
                + `It is in ${plural(exons.length, 'piece')} ([[exon|exons]]) with ${plural(introns.length, 'gap')} ([[intron|introns]]) between them. Only ${fmt(coding)} letters, ${String(share)}%, spell the protein: the tall blocks.`,
            why: 'In bacteria a gene is usually one unbroken stretch, so looking for long runs without a stop finds it well. In plants, fungi and animals most genes come in pieces: the whole stretch is copied, then the introns are cut out and the exons joined, and only then is the copy read in threes. '
                + 'The run from start to stop crosses the joins, so in the chromosome itself it is broken by stops that sit in the introns. That is why gene lists for these genomes depend on copies read from living cells: a copy that has already been cut shows exactly where the joins are.',
            try: `Hover a piece for its length. Then follow the link under the picture to read ${x.gene.n} letter by letter, and change one letter yourself.`,
        };
    }
    // ----- step 8: the same gene in two species -----
    function same() {
        const x = matched;
        if (!x || x.pa === '' || x.pb === '') {
            put(figure);
            return null;
        }
        const aln = align(x.pa, x.pb), cols = columns(aln.rows[0], aln.rows[1]);
        const counts = { same: 0, alike: 0, diff: 0, gap: 0 };
        for (const c of cols)
            counts[c]++;
        const lines = [], W = 60, pad = Math.max(x.a.common.length, x.b.common.length);
        for (let i = 0; i < cols.length; i += W) {
            const row = (r, who) => el('div', {}, el('span', { class: 'who' }, `${who.padEnd(pad)} `), ...Array.from(r.slice(i, i + W), (ch, k) => el('span', { class: SPOT[cols[i + k] ?? 'gap'] }, ch)));
            lines.push(el('div', { class: 'alnblock' }, row(aln.rows[0], x.a.common), row(aln.rows[1], x.b.common)));
        }
        const word = (a, b) => el('div', { class: 'aln cmp readaln wordaln' }, el('div', { class: 'alnblock' }, el('div', {}, Array.from(a, (ch, k) => el('span', { class: ch === '-' || b[k] === '-' ? 'gap' : 'same' }, ch))), el('div', {}, Array.from(b, (ch, k) => el('span', { class: ch === '-' || a[k] === '-' ? 'gap' : 'same' }, ch)))));
        put(figure, el('div', { class: 'warmup' }, word('colour', 'colo-r'), el('p', { class: 'fine' }, 'Lining up two spellings of one word: a gap where one has a letter the other lacks keeps the rest in step. Proteins are lined up the same way.')), el('div', { class: 'aln cmp readaln' }, lines), el('p', { class: 'legend' }, el('span', { class: 'aln cmp' }, el('span', { class: 'same' }, 'K')), ' the same', el('span', { class: 'aln cmp' }, el('span', { class: 'alike' }, 'R')), ' alike', el('span', { class: 'aln cmp' }, el('span', { class: 'diff' }, 'W')), ' different', el('span', { class: 'aln cmp' }, el('span', { class: 'gap' }, '-')), ' a gap: one has a building block the other lacks'), sketch(x));
        const shared = Math.round((100 * counts.same) / Math.max(1, cols.length - counts.gap));
        return {
            lead: `Why would ${x.a.common.toLowerCase() === 'yeast' ? 'yeast' : `the ${x.a.common.toLowerCase()}`} and ${x.b.slug === 'human' ? 'you' : `the ${x.b.common.toLowerCase()}`} share a gene at all? Both come from one [[ancestor]] long ago${[x.a.slug, x.b.slug].sort().join() === 'human,yeast' ? ', more than a billion years ago' : ''}, and genes that every cell needs have been kept, and slowly changed, ever since.`,
            see: `${x.m[0]} in ${x.a.common.toLowerCase() === 'yeast' ? 'yeast' : `the ${x.a.common.toLowerCase()}`} and ${x.m[4]} in ${x.b.slug === 'human' ? 'you' : `the ${x.b.common.toLowerCase()}`}. `
                + 'Each gene\'s letters were read in threes into its protein, a chain of building blocks written one letter each; then the two chains were [[line up|lined up]], with gaps where one has extra. '
                + `Of the ${fmt(cols.length - counts.gap)} building blocks lined up, ${fmt(counts.same)} (${String(shared)}%) are the same, and ${fmt(counts.alike)} more are different but alike in their chemistry.`,
            why: 'Why compare proteins and not the DNA letters? Several threes spell the same building block, so DNA changes faster than the protein it spells; after hundreds of millions of years two genomes\' letters have drifted too far apart to line up well, but their proteins still can. '
                + `To decide which gene is "the same gene", every protein of the ${x.a.common.toLowerCase()} was scored against the proteins of the ${x.b.common.toLowerCase()}, and every one the other way round. Two genes are matched when each is the other's best-scoring partner: the best match both ways, as in the sketch. `
                + `Of the ${x.a.common.toLowerCase()}'s ${fmt(x.proteins)} proteins, ${fmt(x.matches)} were matched this way. Genes with no clear partner are left out: for example, where one species has several copies of a gene and none is clearly the best.`,
            try: el('span', {}, `Next comes how DNA changes from one generation to the next. After that, Compare two shows where all ${fmt(x.matches)} matched genes sit on both genomes, or jump there now: `, el('a', { href: `#/compare?a=${x.a.slug}&b=${x.b.slug}&step=4&gene=${encodeURIComponent(x.m[0])}` }, `${x.a.common} and ${x.b.common}, gene by gene`), '.'),
        };
    }
    /** The rule for matching, drawn as a sketch: not data, and labelled so. */
    function sketch(x) {
        const s = svg('svg', { viewBox: '0 0 520 150', class: 'readsvg sketch', role: 'img',
            'aria-label': 'A sketch: gene 1 and gene A pick each other as best, so they are matched; gene 2 picks A, but A picks 1, so 2 is not matched.' });
        const L = 150, R = 370, ys = [40, 85, 130];
        s.append(svg('defs', {}, svg('marker', { id: 'readarrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, svg('path', { d: 'M0,0 L10,5 L0,10 z', fill: MUTED }))));
        ['1', '2', '3'].forEach((n, i) => {
            s.append(svg('text', { x: L - 12, y: (ys[i] ?? 0) + 5, 'text-anchor': 'end', class: 'lab' }, `gene ${n}`));
            s.append(svg('circle', { cx: L, cy: ys[i] ?? 0, r: 6, fill: INK }));
        });
        ['A', 'B', 'C'].forEach((n, i) => {
            s.append(svg('text', { x: R + 12, y: (ys[i] ?? 0) + 5, class: 'lab' }, `gene ${n}`));
            s.append(svg('circle', { cx: R, cy: ys[i] ?? 0, r: 6, fill: INK }));
        });
        s.append(svg('text', { x: L, y: 14, 'text-anchor': 'middle', class: 'lab' }, x.a.common), svg('text', { x: R, y: 14, 'text-anchor': 'middle', class: 'lab' }, x.b.common));
        const arrow = (x1, y1, x2, y2, dy, c) => svg('path', { d: `M${String(x1)},${String(y1 + dy)} L${String(x2)},${String(y2 + dy)}`, stroke: c, 'stroke-width': 2, fill: 'none', 'marker-end': 'url(#readarrow)' });
        s.append(arrow(L + 8, 40, R - 8, 40, -3, STAIN), arrow(R - 8, 40, L + 8, 40, 3, STAIN)); // 1 and A: each other's best
        s.append(arrow(L + 8, 85, R - 8, 44, 0, MUTED)); // 2 picks A, but A picks 1
        s.append(arrow(L + 8, 130, R - 8, 130, -3, STAIN), arrow(R - 8, 130, L + 8, 130, 3, STAIN)); // 3 and C
        return el('figure', { class: 'readsketch' }, s, el('figcaption', { class: 'fine' }, 'A sketch, not data: an arrow points to a gene\'s best-scoring partner. 1 and A choose each other, so do 3 and C: both pairs are matched. 2 chooses A, but A chooses 1, so 2 is left unmatched, and B has no partner.'));
    }
    show();
    return () => { alive = false; };
}
const list = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1) ?? ''}`);
