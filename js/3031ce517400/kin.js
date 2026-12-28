// "Three kinds of human": living people, the Altai Neandertal and the Denisovan, letter by letter, with the
// chimpanzee as the outgroup. Six steps: the family tree in time; the same tree measured in newer letters; how alike
// each two are; where along the chromosomes each kind of letter falls; the letters of one gene; and a few letters
// linked to how people look (looks.ts).
// Logic and teaching text for the groups are in kinship.ts. Hand-written teaching text: NOT yet reviewed by a biologist.
import * as data from "./data.js";
import { threeSchema, traitsSchema } from "./schemas.js";
import { contactAge, traceDNA } from "./introgression.js";
import { eyeQuestion, traitCards } from "./looks.js";
import { guide, plain } from "./teach.js";
import { el, put, fmt, bp, link, remember, hex } from "./ui.js";
import { createStage, perspective } from "./gl.js";
import { GROUPS, GROUP_ORDER, TIPS, TIP_X, PARTED, PAIRS, LANES, treeLayout, timeLengths, countLengths, perMillion, perTenThousand, chromosomesOf, rates, lettersAt, siteGroup, pickGene, geneCounts, geneColumns, } from "./kinship.js";
const FOV = (30 * Math.PI) / 180;
const STEPS = ['Three kinds of human', 'Who changed what', 'How alike', 'Along the chromosomes', 'Inside one gene', 'What did she look like?'];
const LOOKS = 5; // the step without a 3D picture
const BRANCH_GROUP = { chimp: null, stem: 'everyone', us: 'us_all', archaic: 'archaic', nean: 'nean', deni: 'deni' };
const PAIR_COLOUR = {
    living_living: GROUPS.us_some.colour, neandertal_denisovan: GROUPS.archaic.colour, living_neandertal: GROUPS.nean_us.colour,
    living_denisovan: GROUPS.deni_us.colour, living_chimpanzee: '#5c6f66', neandertal_chimpanzee: '#5c6f66', denisovan_chimpanzee: '#5c6f66',
};
const MAP_GROUPS = ['nean_us', 'deni_us', 'us_all', 'archaic', 'nean', 'deni', 'us_some', 'everyone'];
const SPACING = 0.42; // between two letters in step 5
const per = (x) => (x >= 100 ? fmt(x) : x >= 10 ? x.toFixed(0) : x.toFixed(1));
const years = (y) => (y >= 1e6 ? `${(y / 1e6).toFixed(1)} million years ago` : `${fmt(y)} years ago`);
/** Turning by pitch (about x) then yaw (about y): the 3x3 matrix for gl.ts, and the same turn for points drawn on the flat overlay. */
function turner(pitch, yaw) {
    const cx = Math.cos(pitch), sx = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
    return {
        rot: [cy, 0, -sy, sy * sx, cx, cy * sx, sy * cx, -sx, cy * cx],
        turn: ([x, y, z]) => [cy * x + sy * sx * y + sy * cx * z, cx * y - sx * z, -sy * x + cy * sx * y + cy * cx * z],
    };
}
export function showKin(view, params) {
    const canvas = el('canvas', { class: 'helix', tabindex: '0', role: 'img' });
    const over = el('canvas', { class: 'helixover', 'aria-hidden': 'true' });
    const where = el('p', { class: 'where', 'aria-live': 'polite' });
    const tabs = el('ol', { class: 'steptabs' });
    const panel = el('section', { class: 'step', 'aria-live': 'polite' }), nav = el('span', { class: 'stepnav' }), tools = el('span', { class: 'stepnav' });
    const btn = (name, title, fn, cls = '') => el('button', { type: 'button', title, class: cls, onclick: fn }, name);
    const wrap = el('div', { class: 'trackwrap' }, el('div', { class: 'controls' }, where, tools, nav), el('div', { class: 'helixwrap compare' }, canvas, over));
    const navBelow = el('p', { class: 'stepnav below' });
    put(view, el('section', { class: 'intro tight' }, el('h1', {}, 'Three kinds of human'), el('p', {}, 'People alive today, a Neandertal and a Denisovan, read letter by letter from their genomes, with the chimpanzee to tell which letters are old and which are new. See what all three share, and what only one of them has.')), tabs, wrap, panel);
    let made = null;
    try {
        made = createStage(canvas);
    }
    catch (e) {
        console.warn(e);
    }
    const flatCtx = over.getContext('2d');
    if (!made || !flatCtx) {
        put(panel, el('p', { class: 'warn' }, 'This chapter needs WebGL2, which this browser does not offer. You can still ', el('a', { href: '#/relatives' }, 'meet the relatives'), '.'));
        return () => undefined;
    }
    const stage = made, g2 = flatCtx;
    const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    const inkCss = css('--ink'), ink = hex(inkCss), calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const GREY = hex('#c9d3cc'), PALE = hex('#e7ece9');
    // ----- state; everything a link needs is in the address -----
    const asked = Math.round(Number(params.get('step') ?? '1'));
    let step = Math.min(STEPS.length, Math.max(1, Number.isFinite(asked) ? asked : 1)) - 1;
    const wantGroup = params.get('group');
    let focus = wantGroup !== null && wantGroup in GROUPS ? wantGroup : null;
    let chrom = params.get('chr');
    let gene = null, cols = [];
    const wantGene = params.get('gene');
    let rare = params.get('rare') === '1'; // step 5: also the letters only some living people carry
    let three = null, failed = false;
    let traits = null, traitsTried = false, looked = false; // looked: the step 6 letters are shown
    let pitch = 0.15, yaw = 0, clock = 0, last = 0, raf = 0, dirty = true, alive = true;
    const gone = () => !alive;
    let geneW = 40, geneX = 20; // step 5: columns in view, and the one in the middle
    let rows = [];
    const address = () => {
        const q = new URLSearchParams({ step: String(step + 1) });
        if (focus)
            q.set('group', focus);
        if (chrom !== null)
            q.set('chr', chrom);
        if (gene)
            q.set('gene', gene.gene);
        if (rare)
            q.set('rare', '1');
        return `#/kin?${q.toString()}`;
    };
    const save = () => { history.replaceState(null, '', address()); remember('kin', step, STEPS.length, STEPS[step] ?? ''); };
    void (async () => {
        try {
            three = await data.json('three/genome.json', threeSchema);
        }
        catch (e) {
            console.warn(e);
            failed = true;
        }
        if (gone())
            return;
        if (three)
            setGene(pickGene(three.genes, wantGene));
        if (three && chrom !== null && !chromosomesOf(three).includes(chrom))
            chrom = null;
        showStep();
        dirty = true;
    })();
    void (async () => {
        traits = await data.optionalJson('three/traits.json', traitsSchema);
        traitsTried = true;
        if (!gone() && step === LOOKS)
            showStep();
    })();
    function setGene(g) { gene = g; cols = g ? geneColumns(g, rare) : []; fitGene(); }
    function fitGene() { const n = cols.length; geneW = Math.max(24, Math.min(n + 4, 60)); geneX = n + 4 <= geneW ? (n - 1) / 2 : geneW / 2 - 2; }
    function goTo(i) { step = Math.min(STEPS.length - 1, Math.max(0, i)); showStep(); dirty = true; }
    // ----- the page around the picture -----
    function showStep() {
        save();
        put(tabs, STEPS.map((name, i) => el('li', {}, el('button', { type: 'button', class: i === step ? 'on' : '', 'aria-current': i === step ? 'step' : null, onclick: () => { goTo(i); } }, el('b', {}, String(i + 1)), el('span', { class: 'name' }, ` ${name}`)))));
        const moves = () => [
            step > 0 ? btn('Back', `Back to: ${STEPS[step - 1] ?? ''}`, () => { goTo(step - 1); }) : null,
            step < STEPS.length - 1 ? btn(`Next: ${STEPS[step + 1] ?? ''}`, 'Next step', () => { goTo(step + 1); }, 'go') : null
        ];
        put(nav, moves());
        wrap.hidden = step === LOOKS;
        put(navBelow, step === LOOKS ? moves() : null);
        put(tools, step === 3 && chrom !== null ? btn('All chromosomes', 'Show every chromosome again', () => { chrom = null; showStep(); dirty = true; }) : null, step === 4 ? [btn('+', 'Zoom in (+)', () => { zoom(0.6); }), btn('−', 'Zoom out (-)', () => { zoom(1 / 0.6); })] : null);
        const t = text();
        canvas.setAttribute('aria-label', `3D model, step ${step + 1} of ${STEPS.length}: ${STEPS[step] ?? ''}. ${plain(t.see)}`);
        put(panel, el('p', { class: 'count' }, `Step ${step + 1} of ${STEPS.length}`), el('h2', {}, STEPS[step]), step === LOOKS ? navBelow : null, step <= 1 || (step === 3 && focus === 'nean_us') ? el('a', { href: traceDNA }, 'How do we recognise inherited Neandertal DNA? →') : null, guide(step === LOOKS ? t : { ...t, whyTitle: 'Why it is drawn this way' }), extra());
    }
    function text() {
        const t = three, pm = t ? perMillion(t) : null;
        switch (step) {
            case LOOKS: return {
                lead: 'Bones show a Neandertal\'s shape, but not her colouring. A few letters of her DNA give clues, and show how far clues can go.',
                see: 'Six places in the genome where one letter is linked to how people look or live today. At each: the chimpanzee\'s letter, the two copies of the Altai Neandertal and of the Denisovan (one from each parent), and how common the letter is among 2,504 living people on five continents.',
                whyTitle: 'What this can and cannot tell us',
                why: 'Colour is hard to read from DNA. Many genes each add a little; the tools that predict colour from DNA were built on living Europeans; and Neandertals may have had colour letters of their own that no one has studied. So one letter is a clue, not an answer: the Neandertal lacking the blue-eye letter makes brown eyes likely, not certain. '
                    + 'And she is one person. Other Neandertals differed, as the red-hair letter shows: two Neandertals from Spain and Italy carried it, she did not.',
                try: 'Guess her eye colour first. Then compare where the light-skin letters are common today with where they are rare, and look at which letters are older than the split from the chimpanzee.',
                deeper: 'Each letter is read on the old human reference, GRCh37, which the archaic genomes, 1000 Genomes and the chimpanzee alignment share. A place with a dbSNP id (such as rs12913832) is found by that id in 1000 Genomes, which gives its exact position and how common each letter is per continent; the red-hair letter, never seen in living people, is given by its position and checked against the reference letter there. '
                    + 'An archaic reading is called unsure below a genotype quality of 30. The share of living people counts copies, two per person. '
                    + 'Studies of the Neandertal DNA that living people carry find pieces that both lighten and darken skin and hair (Dannemann and Kelso 2017), another reason to expect Neandertals varied. Body shape, from bones: short and stocky with a wide chest and a large nose, a build suited to cold. '
            };
            case 0: return {
                see: 'The family tree of three kinds of human and the chimpanzee, our closest living relative. Each fork is where one population split in two; the dates are published estimates with wide margins. '
                    + 'The gold arrow shows DNA passing from Neandertals to our ancestors roughly 47,000 years ago. The tips represent groups sampled at different times: a Neandertal woman who lived in the Altai mountains of Siberia roughly 120,000 years ago, a Denisovan girl from the same cave, and 2,504 people alive today from 26 populations on five continents.',
                why: 'The chimpanzee is here to tell old letters from new ones. Where the three humans and the chimpanzee have different letters, the chimpanzee\'s letter is most likely the older one, the letter of the ancestor all four share, and the other one is newer: it changed somewhere on the human side. Which of the three carry the newer letter says on which line it changed. '
                    + 'The lines are drawn on a squeezed time scale so the last 650,000 years still show beside the 6.5 million since the chimpanzee line split off.',
                try: 'Drag to turn the tree. Then go on to see the same tree measured in letters.'
            };
            case 1: return {
                see: pm
                    ? `The same tree, now drawn from the genomes: each line is as long as the number of newer letters that changed on it, per million letters compared. ${fmt(t?.compared ?? 0)} letters could be read in all four. `
                        + `Living people carry ${per(pm.us_all)} newer letters per million that neither the Neandertal nor the Denisovan has; the Neandertal ${per(pm.nean)}, the Denisovan ${per(pm.deni)}; the two of them share ${per(pm.archaic)}.`
                    : 'Loading the counts…',
                why: 'The line from the chimpanzee to all three of us is cut short: about one letter in a hundred differs, far more than on any other line, and drawn to scale it would push the rest off the screen. It also cannot be split: without a further relative, a change on the chimpanzee\'s own line looks the same as one on ours. '
                    + 'The Neandertal and Denisovan lines look longer than ours because each is one person: every newer letter she carried counts, even letters only her own family had, and a few reading errors of ancient DNA. For us, a letter counts only if all 2,504 living people carry it, a much stricter test; the letters only some of us carry are drawn as the fan of twigs at our tip. '
                    + 'Two kinds of letter do not fit the tree at all: letters the Neandertal or the Denisovan shares with some of us but not with the other. They come from variety older than the splits that was sorted unevenly, and from children born when our ancestors met theirs.',
                try: 'Choose a group below to light it up and read what it means.'
            };
            case 2: return {
                see: 'Seven pairs of genomes. Each bead is one letter that differs, out of every 10,000 letters compared; the faint rod behind them stands for the 10,000.',
                why: 'Counting differences is the plainest way to measure how close two genomes are, and it shows the similarity too: even the chimpanzee row leaves almost 99 letters in 100 the same. '
                    + 'For each pair it is the chance that one copy of a letter from each differs, so a letter one of them has on only one of her two copies counts as a half. Living people are averaged over all 2,504. Only letters that could be read in all four genomes count, so the numbers are a little lower than over the whole genome.',
                try: 'Compare the first row, two living people, with the Neandertal and the Denisovan, and with the chimpanzee.'
            };
            case 3: {
                const g = focus ?? 'nean_us';
                return {
                    see: `Every chromosome, cut into stretches of a million letters. The taller the bar, the more letters of one kind there are in that stretch: now "${GROUPS[g].name}". ${GROUPS[g].what}`,
                    why: 'The newer letters are not spread evenly. Some of that is chance and some is that DNA changes faster in some places than others. But letters the Neandertal shares with some of us cluster in long stretches: the pieces of Neandertal DNA that living people inherited when our ancestors and theirs had children together, about 50,000 years ago. '
                        + 'Gaps are stretches that could not be read in all four genomes, such as the repetitive middles of chromosomes.',
                    try: 'Switch between the groups below. Compare the X chromosome with the others for the letters shared with Neandertals. Click a chromosome to see it alone.'
                };
            }
            default: return {
                see: gene
                    ? `The gene ${gene.gene}, letter by letter: only the ${fmt(cols.length)} letters where the four differ${rare ? '' : ', leaving out those only some living people carry'}, side by side. Every letter in between is the same in all of them. Each column is one letter: the chimpanzee's at the top, then the two copies of the Neandertal and of the Denisovan, and living people at the bottom, where the bead is as big as the share of people carrying the newer letter.`
                    : 'Choose a gene below.',
                why: 'A coloured bead carries the newer letter, coloured by who has it, as in the earlier steps; a pale bead carries the chimpanzee\'s older letter. Columns marked with a dark bar underneath fall inside the part of the gene that spells its protein. '
                    + 'Most of these letters are outside that part, where a change usually does nothing to the protein. The positions are on the current human reference (GRCh38).',
                try: 'Zoom in with the wheel or the + button to read the letters, and drag sideways to slide along. Try the other genes below.'
            };
        }
    }
    function groupButtons(choices, counts, unit, deflt) {
        return el('ul', { class: 'parts' }, choices.map((g) => {
            const on = (focus ?? deflt) === g;
            return el('li', {}, el('button', { type: 'button', class: on ? 'part on' : 'part', 'aria-pressed': on ? 'true' : 'false', onclick: () => { focus = focus === g ? null : g; showStep(); dirty = true; } }, el('span', { class: 'swatch', style: `background:${GROUPS[g].colour}` }), el('b', {}, GROUPS[g].name), counts ? el('span', { class: 'who' }, `${per(counts[g])} ${unit}`) : null), el('p', {}, GROUPS[g].what));
        }));
    }
    function extra() {
        if (step === LOOKS) {
            if (!traitsTried)
                return el('p', {}, 'Loading…');
            // guess first: the letters, which give the answer away, show once an answer is picked (or skipped to)
            const letters = el('div', { hidden: !looked }, traits ? traitCards(traits) : el('p', { class: 'warn' }, 'The letters linked to looks have not been built yet.'));
            const skip = el('p', { hidden: looked }, el('button', { type: 'button', class: 'linkish', onclick: () => { reveal(); } }, 'Skip the question and show the letters'));
            const reveal = () => { looked = true; letters.hidden = false; skip.hidden = true; };
            return el('div', {}, eyeQuestion(reveal), skip, letters, el('p', { class: 'fine' }, 'Hand-written explanation, not yet reviewed by a biologist.'));
        }
        if (failed)
            return el('p', { class: 'warn' }, 'The letter-by-letter comparison has not been built yet.');
        const t = three;
        if (!t)
            return el('p', {}, 'Loading…');
        const pm = perMillion(t);
        if (step === 0)
            return el('p', { class: 'fine' }, `Splits: the chimpanzee line about ${years(PARTED.chimp)}; ours from the Neandertals' and Denisovans' about ${years(PARTED.us)}; theirs from each other about ${years(PARTED.nean_deni)}.`);
        if (step === 1) {
            return el('div', {}, el('p', {}, el('strong', {}, `${fmt(t.compared)} letters compared`), `, on ${fmt(chromosomesOf(t).length)} chromosomes. Per million of them:`), groupButtons(GROUP_ORDER, pm, 'per million', null));
        }
        if (step === 2) {
            return el('table', { class: 'numbers' }, el('thead', {}, el('tr', {}, el('th', {}, 'Pair'), el('th', {}, 'Differ, per 10,000 letters'), el('th', {}, 'The same'))), el('tbody', {}, PAIRS.map((p) => {
                const d = perTenThousand(t, p.key);
                return el('tr', {}, el('td', {}, `${p.a} and ${p.b}`), el('td', {}, d.toFixed(1)), el('td', {}, `${(100 - d / 100).toFixed(2)}%`));
            })));
        }
        if (step === 3) {
            return el('div', {}, groupButtons(MAP_GROUPS, pm, 'per million, genome-wide', 'nean_us'), el('p', { class: 'starters' }, 'Chromosome: ', chromosomesOf(t).map((c) => el('button', { type: 'button', class: chrom === c ? 'chip on' : 'chip',
                onclick: () => { chrom = chrom === c ? null : c; showStep(); dirty = true; } }, c))));
        }
        const chips = el('p', { class: 'starters' }, 'Genes: ', t.genes.map((g) => el('button', { type: 'button', class: gene === g ? 'chip on' : 'chip',
            onclick: () => { setGene(g); showStep(); dirty = true; } }, g.gene)));
        if (!gene)
            return el('div', {}, el('p', {}, 'No genes have been compared yet.'), chips);
        const gc = geneCounts(gene), g = gene;
        const coding = g.sites.filter((s) => s[8]), few = gc.us_some.all;
        const toggle = few > 0 ? el('p', {}, el('button', { type: 'button', class: rare ? 'chip on' : 'chip', 'aria-pressed': rare ? 'true' : 'false',
            onclick: () => { rare = !rare; setGene(g); showStep(); dirty = true; } }, `Also show the ${fmt(few)} letters only some living people carry`), rare ? '' : ' They are most of the letters where people differ today, and almost all of them are rare; hidden, the letters that tell the story of the three groups stand out.') : null;
        return el('div', {}, el('p', {}, el('strong', {}, `${g.gene}: ${fmt(g.sites.length)} letters where they differ`), `, over ${bp(g.end - g.start)} of the gene, ${fmt(coding.length)} of them in the part that spells the protein. `, el('a', { href: link('human', g.chrom, g.gene) }, `Read ${g.gene} in the human genome`)), el('ul', { class: 'parts' }, GROUP_ORDER.filter((k) => gc[k].all > 0).map((k) => el('li', {}, el('span', { class: 'swatch', style: `background:${GROUPS[k].colour}` }), el('b', {}, GROUPS[k].name), el('span', { class: 'who' }, ` ${fmt(gc[k].all)}${gc[k].coding > 0 ? `, ${fmt(gc[k].coding)} in the protein-coding part` : ''}`)))), toggle, chips);
    }
    // ----- drawing -----
    let lastSize = '';
    function frame(now) {
        raf = requestAnimationFrame(frame);
        const elapsed = (now - last) / 1000, dt = Math.min(0.05, Number.isNaN(elapsed) ? 0 : elapsed);
        last = now;
        if (step <= 1 && !calm && !drag && !document.hidden) {
            clock += dt;
            dirty = true;
        }
        const dpr = Math.min(2, devicePixelRatio > 0 ? devicePixelRatio : 1), w = canvas.clientWidth, h = canvas.clientHeight;
        const size = `${w}x${h}x${dpr}`;
        if (size !== lastSize) {
            lastSize = size;
            dirty = true;
        }
        if (!dirty || w === 0 || step === LOOKS)
            return;
        dirty = false;
        for (const c of [canvas, over])
            if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
                c.width = Math.round(w * dpr);
                c.height = Math.round(h * dpr);
            }
        g2.setTransform(dpr, 0, 0, dpr, 0, 0);
        g2.clearRect(0, 0, w, h);
        if (step <= 1)
            drawTree(w, h);
        else if (step === 2)
            drawPairs(w, h);
        else if (step === 3)
            drawMap(w, h);
        else
            drawGene(w, h);
    }
    /** Camera for a view `W` units wide, centred on `c`: projection options, and where a (turned) point lands on the overlay. */
    function camera(W, w, h) {
        const aspect = w / h, tan = Math.tan(FOV / 2), dist = W / 2 / (tan * aspect), scale = h / 2 / tan;
        return {
            base: { proj: perspective(FOV, aspect, dist * 0.05, dist * 40), dist, depth: W, fog: [1, 1, 1], keep: true, fogMax: 0.5 },
            px: ([x, y, z]) => [w / 2 + (x * scale) / (dist - z), h / 2 - (y * scale) / (dist - z)], npp: W / w,
        };
    }
    /** Writes `words` on the overlay, moved sideways if need be to stay inside the picture. */
    function label(x, y, words, align = 'center', bold = true, alpha = 1) {
        g2.globalAlpha = alpha;
        g2.font = `${bold ? 600 : 400} 13px "Avenir Next", Avenir, "Segoe UI", system-ui, sans-serif`;
        g2.textAlign = align;
        g2.textBaseline = 'middle';
        g2.lineJoin = 'round';
        g2.fillStyle = inkCss;
        const tw = g2.measureText(words).width, W = over.clientWidth, lo = align === 'left' ? 4 : align === 'right' ? tw + 4 : tw / 2 + 4;
        const hi = align === 'left' ? W - tw - 4 : align === 'right' ? W - 4 : W - tw / 2 - 4, tx = Math.min(Math.max(x, lo), Math.max(lo, hi));
        g2.lineWidth = 4;
        g2.strokeStyle = '#fff';
        g2.strokeText(words, tx, y);
        g2.fillText(words, tx, y);
        g2.globalAlpha = 1;
    }
    const lit = (g) => focus === null || g === focus;
    // steps 1 and 2: the tree, in time or in letters
    function drawTree(w, h) {
        const t = three, pm = t ? perMillion(t) : null, counted = step === 1 && pm !== null;
        if (step === 1 && !counted) {
            stage.draw({ ...camera(10, w, h).base, keep: false });
            where.textContent = failed ? '' : 'Loading the counts…';
            return;
        }
        let lens, count = null;
        if (counted) {
            const c = countLengths(pm, 2.2 / Math.max(pm.us_all, pm.archaic, pm.nean, pm.deni, 1), 0.9);
            lens = c.len;
            count = c.count;
        }
        else
            lens = timeLengths();
        const { lines, joins } = treeLayout(lens);
        const ys = Object.values(lines).flatMap((p) => [p.a[1], p.b[1]]);
        const top = Math.max(...ys) + (counted ? 0.75 : 0.35), cy = top / 2 - 0.15;
        const span = Math.max(4.6, ((top + 0.9) * w) / h);
        const { base, px, npp } = camera(span, w, h), { rot, turn } = turner(pitch, yaw + (calm ? 0 : Math.sin(clock * 0.4) * 0.3));
        const at = (q) => [q[0], q[1] - cy, q[2]];
        const P = (q) => px(turn(at(q)));
        const rods = [], beads = [], r = 0.045;
        const colourOf = (id) => {
            const g = BRANCH_GROUP[id];
            if (!counted)
                return id === 'chimp' ? GREY : ink;
            return !lit(g) ? PALE : g ? hex(GROUPS[g].colour) : GREY;
        };
        for (const [id, pose] of Object.entries(lines))
            rods.push(...at(pose.a), ...at(pose.b), r, ...colourOf(id));
        for (const j of joins)
            rods.push(...at(j.a), ...at(j.b), r * 0.8, ...(counted ? GREY : ink));
        rods.push(...at([(lines.stem.a[0] + lines.chimp.a[0]) / 2, 0, 0]), ...at([(lines.stem.a[0] + lines.chimp.a[0]) / 2, -0.25, 0]), r * 0.8, ...(counted ? GREY : ink));
        for (const tip of TIPS)
            beads.push(...at(lines[tip.id].b), 0, 0, 0, r * 2.2, ...(tip.id === 'chimp' ? GREY : ink));
        // A crossing between populations, on the same square-root time axis as the forks.
        // The next view measures letter counts, where this date has no vertical coordinate.
        if (!counted) {
            const y = lines.us.b[1] - Math.sqrt(contactAge / 1e6);
            const left = lines.nean.b[0], right = lines.us.b[0], gold = hex('#da8a17');
            const point = (x, dy = 0) => at([x, y + dy, 0]);
            rods.push(...point(left), ...point(right), r * .68, ...gold);
            for (const dy of [-.105, .105])
                rods.push(...point(right - .2, dy), ...point(right - .04), r * .68, ...gold);
            if (!calm)
                beads.push(...point(left + (right - left) * ((clock / 3) % 1)), 0, 0, 0, r * 1.4, ...gold);
        }
        // living people's variety: a fan of twigs above our tip
        if (counted) {
            const tip = lines.us.b, on = lit('us_some'), n = 9;
            for (let i = 0; i < n; i++) {
                const a = -0.6 + (1.2 * i) / (n - 1), len = 0.35 + 0.12 * Math.abs(Math.sin(i * 2.3));
                rods.push(...at(tip), ...at([tip[0] + Math.sin(a) * len, tip[1] + Math.cos(a) * len, Math.cos(i * 1.3) * len * 0.4]), r * 0.35, ...(on ? hex(GROUPS.us_some.colour) : PALE));
            }
        }
        stage.draw({ ...base, keep: false });
        stage.draw({ ...base, rods, beads, rot, minR: 1.2 * npp, depth: span, fogMax: 0.3 });
        const lift = counted ? 0.62 : 0.18;
        for (const tip of TIPS) {
            const q = lines[tip.id].b, [x, y] = P([q[0], q[1] + (tip.id === 'us' ? lift : 0.18), q[2]]);
            label(x, y, tip.name);
        }
        if (!counted || !count) {
            // a time scale on the right, with a dotted line from each fork
            const axis = TIP_X.chimp + 0.55;
            const fork = (q, when, dy = 0) => {
                const [x0, y0] = P(q), [x1, y1] = P([axis, q[1], 0]);
                g2.strokeStyle = inkCss;
                g2.globalAlpha = 0.4;
                g2.lineWidth = 1;
                g2.setLineDash([2, 4]);
                g2.beginPath();
                g2.moveTo(x0 + 6, y0);
                g2.lineTo(x1, y1);
                g2.stroke();
                g2.setLineDash([]);
                g2.globalAlpha = 1;
                label(x1 + 6, y1 + dy - (x1 + 6 + g2.measureText(when).width > w ? 9 : 0), when, 'left', false);
            };
            const [rootBar, humanBar, archaicBar] = joins;
            if (rootBar)
                fork(rootBar.b, years(PARTED.chimp));
            if (humanBar)
                fork(humanBar.b, years(PARTED.us), 7);
            if (archaicBar)
                fork(archaicBar.b, years(PARTED.nean_deni), -7);
            fork(lines.chimp.b, 'today');
            where.textContent = 'Time runs upwards. Gold shows Neandertal DNA entering our lineage about 47,000 years ago.';
            return;
        }
        // numbers beside the lines; a break across the long ones
        for (const id of ['us', 'archaic', 'nean', 'deni']) {
            const p = lines[id], [x, y] = P([p.a[0], (p.a[1] + p.b[1]) / 2, 0]);
            label(x + 9, y, per(count[id]), 'left', true, lit(BRANCH_GROUP[id]) ? 1 : 0.35);
        }
        for (const id of ['stem', 'chimp']) {
            const p = lines[id], [mx, my] = P([p.a[0], (p.a[1] + p.b[1]) / 2, 0]);
            g2.strokeStyle = inkCss;
            g2.lineWidth = 2;
            for (const d of [-4, 4]) {
                g2.beginPath();
                g2.moveTo(mx - 9, my + d + 3);
                g2.lineTo(mx + 9, my + d - 3);
                g2.stroke();
            }
        }
        const [sx, sy] = P([(lines.stem.a[0] + lines.chimp.a[0]) / 2, -0.25, 0]);
        label(sx, sy + 16, `${per(pm.everyone)} per million between the chimpanzee and all three of us, cut short`, 'center', false, lit('everyone') ? 1 : 0.35);
        const [ux, uy] = P([lines.us.b[0] + 0.2, lines.us.b[1] + lift, 0]);
        label(ux, uy + 16, `+ ${per(pm.us_some)} only some of us carry`, 'left', false, lit('us_some') ? 1 : 0.35);
        // letters that do not fit the tree: arcs from the archaic tips to ours
        for (const [from, g, k] of [['nean', 'nean_us', 0], ['deni', 'deni_us', 1]]) {
            const [x0, y0] = P(lines[from].b), [x1, y1] = P([lines.us.b[0] - 0.12, lines.us.b[1] + lift + 0.12, 0]), rise = 40 + 30 * k + Math.max(0, y0 - y1);
            const yTop = Math.min(y0, y1) - rise;
            g2.globalAlpha = lit(g) ? 0.9 : 0.25;
            g2.strokeStyle = GROUPS[g].colour;
            g2.lineWidth = 2;
            g2.setLineDash([6, 5]);
            g2.beginPath();
            g2.moveTo(x0, y0 - 24);
            g2.bezierCurveTo(x0, yTop, x1, yTop, x1, y1);
            g2.stroke();
            g2.setLineDash([]);
            g2.globalAlpha = 1;
            label((x0 + x1) / 2, yTop + 0.25 * (Math.min(y0, y1) - yTop) - 8, `${per(pm[g])}: ${GROUPS[g].name}`, 'center', false, lit(g) ? 1 : 0.35);
        }
        where.textContent = 'Line heights: newer letters per million letters compared.';
    }
    // step 3: how many letters in 10,000 differ, as beads
    function drawPairs(w, h) {
        const t = three;
        stage.draw({ ...camera(10, w, h).base, keep: false });
        if (!t)
            return;
        const W = 10, H = (W * h) / w, { base, px, npp } = camera(W, w, h), { rot, turn } = turner(pitch * 0.5, yaw);
        const narrow = w < 700, left = narrow ? -W * 0.45 : -W * 0.15, right = W * 0.45, gap = Math.min(narrow ? 1.6 : 0.9, (H * 0.8) / PAIRS.length);
        // two lines of beads per pair, so the longest row still has room for beads big enough to see
        const most = Math.max(...PAIRS.map((p) => perTenThousand(t, p.key)), 40), per2 = Math.ceil(most / 2), stepX = (right - left) / per2;
        const bR = Math.min(0.14, stepX * 0.42, gap * 0.16);
        const rods = [], beads = [];
        PAIRS.forEach((p, i) => {
            const y = ((PAIRS.length - 1) / 2 - i) * gap, n = Math.round(perTenThousand(t, p.key)), col = hex(PAIR_COLOUR[p.key] ?? '#5c6f66');
            rods.push(left, y, 0, right, y, 0, 0.015, ...PALE);
            for (let k = 0; k < n; k++)
                beads.push(left + (Math.floor(k / 2) + 0.5) * stepX, y + (k % 2 === 0 ? 1 : -1) * bR * 1.1, 0, 0, 0, 0, bR, ...col);
        });
        stage.draw({ ...base, rods, beads, rot, minR: 1.1 * npp, depth: 2, fogMax: 0.2 });
        PAIRS.forEach((p, i) => {
            const y = ((PAIRS.length - 1) / 2 - i) * gap, [x0, y0] = px(turn([left, y, 0]));
            if (narrow)
                label(x0, y0 - 22, `${p.a} and ${p.b}: ${perTenThousand(t, p.key).toFixed(1)} in 10,000`, 'left');
            else {
                label(x0 - 10, y0 - 7, `${p.a} and ${p.b}`, 'right');
                label(x0 - 10, y0 + 9, `${perTenThousand(t, p.key).toFixed(1)} in 10,000`, 'right', false);
            }
        });
        where.textContent = 'One bead for each letter that differs in 10,000.';
    }
    // step 4: one kind of letter along every chromosome
    function drawMap(w, h) {
        const t = three;
        stage.draw({ ...camera(10, w, h).base, keep: false });
        if (!t)
            return;
        const g = focus ?? 'nean_us', names = chrom !== null ? [chrom] : chromosomesOf(t);
        const all = names.map((c) => rates(t, c, g)), longest = Math.max(1, ...names.map((c) => t.chromosomes[c]?.length ?? 0));
        const values = all.flat().filter((v) => v !== null).sort((a, b) => a - b);
        const top = values[Math.floor(values.length * 0.99)] ?? 1;
        const W = 10, H = (W * h) / w, { base, px, npp } = camera(W, w, h), { rot, turn } = turner(pitch * 0.6, yaw);
        const left = -W * 0.42, right = W * 0.47, rowH = Math.min(1.2, (H * 0.9) / names.length), bar = rowH * 0.78;
        const dx = (right - left) / longest, col = hex(GROUPS[g].colour), rods = [];
        rows = [];
        names.forEach((c, i) => {
            const y = ((names.length - 1) / 2 - i) * rowH - rowH * 0.35, rs = all[i] ?? [];
            rods.push(left, y, 0, left + rs.length * dx, y, 0, Math.min(0.03, rowH * 0.06), ...GREY);
            rs.forEach((v, k) => {
                if (v === null || v <= 0)
                    return;
                const x = left + (k + 0.5) * dx, len = Math.min(1, v / (top > 0 ? top : 1)) * bar;
                rods.push(x, y, 0, x, y + len, 0, Math.max(0.006, dx * 0.38), ...col);
            });
            const [, ya] = px(turn([left, y, 0])), [, yb] = px(turn([left, y + rowH, 0]));
            rows.push({ chrom: c, y0: Math.min(ya, yb), y1: Math.max(ya, yb) });
        });
        stage.draw({ ...base, rods, rot, minR: 0.9 * npp, depth: 2, fogMax: 0.2 });
        names.forEach((c, i) => { const y = ((names.length - 1) / 2 - i) * rowH - rowH * 0.35, [x0, y0] = px(turn([left, y, 0])); label(x0 - 8, y0 - 4, c, 'right'); });
        where.textContent = `${GROUPS[g].name}: the tallest bars, ${per(top)} or more per million letters.${chrom !== null ? ` Chromosome ${chrom}, ${bp((t.chromosomes[chrom]?.length ?? 0) * t.window)}.` : ''}`;
    }
    // step 5: the letters of one gene where the four differ
    function drawGene(w, h) {
        const gn = gene;
        stage.draw({ ...camera(10, w, h).base, keep: false });
        if (!gn) {
            where.textContent = 'Choose a gene below.';
            return;
        }
        // the lane names keep a strip on the left to themselves
        const padF = Math.min(0.4, 118 / Math.max(1, w)), sites = cols, n = sites.length, W = (geneW * SPACING) / (1 - padF), pad = W * padF;
        const { base, px, npp } = camera(W, w, h), { rot, turn } = turner(pitch, 0);
        const lane = Math.max(0.5, ((W * h) / w) * 0.17), R = 0.15;
        const y = { chimp: 1.5 * lane, nean: 0.5 * lane, deni: -0.5 * lane, us: -1.5 * lane };
        const x = (i) => pad / 2 + (i - geneX) * SPACING;
        const lo = Math.max(0, Math.floor(geneX - geneW / 2) - 2), hi = Math.min(n, Math.ceil(geneX + geneW / 2) + 2);
        const beads = [], rods = [];
        for (let i = lo; i < hi; i++) {
            const s = sites[i];
            if (!s)
                continue;
            const g = siteGroup(s), col = g && lit(g) ? hex(GROUPS[g].colour) : GREY, L = lettersAt(s), xi = x(i);
            rods.push(xi, y.chimp, 0, xi, y.us, 0, 0.012, ...PALE);
            beads.push(xi, y.chimp, 0, 0, 0, 0, R, ...PALE);
            for (const id of ['nean', 'deni']) {
                const l = L[id], yy = y[id];
                beads.push(xi, yy + R * 0.9, 0, 0, 0, 0, R * 0.85, ...(l.newer >= 0.5 ? col : PALE));
                beads.push(xi, yy - R * 0.9, 0, 0, 0, 0, R * 0.85, ...(l.newer >= 1 ? col : PALE));
            }
            beads.push(xi, y.us, 0, 0, 0, 0, R * (0.35 + 0.75 * Math.sqrt(L.us.newer)), ...(L.us.newer > 0 ? col : PALE));
            if (s[8])
                rods.push(xi - SPACING * 0.4, y.us - lane * 0.8, 0, xi + SPACING * 0.4, y.us - lane * 0.8, 0, 0.05, ...ink);
        }
        stage.draw({ ...base, beads, rods, rot, minR: 0.9 * npp, depth: 2, fogMax: 0.2 });
        const col2 = SPACING / npp;
        if (col2 >= 14) {
            g2.textAlign = 'center';
            g2.textBaseline = 'middle';
            g2.font = `700 ${Math.min(14, col2 * 0.5)}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
            g2.fillStyle = inkCss;
            for (let i = lo; i < hi; i++) {
                const s = sites[i];
                if (!s)
                    continue;
                const L = lettersAt(s);
                const g = siteGroup(s), onColour = g !== null && lit(g);
                const put1 = (ch, yy, coloured = false) => { const [sx, sy] = px(turn([x(i), yy, 0])); g2.fillStyle = coloured ? '#fff' : inkCss; g2.fillText(ch, sx, sy + 0.5); };
                put1(L.chimp.first, y.chimp);
                for (const id of ['nean', 'deni']) {
                    put1(L[id].first, y[id] + R * 0.9, onColour && L[id].newer >= 0.5);
                    put1(L[id].second, y[id] - R * 0.9, onColour && L[id].newer >= 1);
                }
                put1(L.us.first, y.us - R * 2.3);
                if (i % 5 === 0) {
                    const [sx, sy] = px(turn([x(i), y.chimp + lane * 0.6, 0]));
                    label(sx, sy, fmt(s[0] + 1), 'center', false, 0.8);
                }
            }
        }
        for (const l of LANES) {
            const [, sy] = px(turn([0, y[l.id], 0]));
            label(8, sy, l.name, 'left');
        }
        const first = Math.max(0, Math.round(geneX - geneW / 2)), lastCol = Math.min(n, Math.round(geneX + geneW / 2));
        where.textContent = n > 0 ? `${gn.gene}: letters ${fmt(first + 1)} to ${fmt(lastCol)} of the ${fmt(n)} shown.` : `${gn.gene}: no letters to show.`;
    }
    function zoom(k, at) {
        const n = cols.length, before = geneW;
        geneW = Math.min(Math.max(24, n + 4), Math.max(12, geneW * k));
        if (at !== undefined)
            geneX = at + (geneX - at) * (geneW / before);
        geneX = Math.min(n, Math.max(0, geneX));
        dirty = true;
    }
    // ----- turning, zooming, choosing -----
    let drag = null, moved = 0;
    canvas.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; moved = 0; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => {
        if (!drag)
            return;
        const dx = e.clientX - drag[0], dy = e.clientY - drag[1];
        moved += Math.abs(dx) + Math.abs(dy);
        if (step === 4)
            geneX = Math.min(cols.length, Math.max(0, geneX - (dx * geneW) / Math.max(1, canvas.clientWidth)));
        else
            yaw = Math.max(-1.4, Math.min(1.4, yaw + dx * 0.008));
        pitch = Math.max(-1.2, Math.min(1.2, pitch + dy * 0.01));
        drag = [e.clientX, e.clientY];
        dirty = true;
    });
    canvas.addEventListener('pointerup', (e) => {
        drag = null;
        if (moved > 4 || step !== 3)
            return;
        const r = canvas.getBoundingClientRect(), my = e.clientY - r.top;
        const hit = rows.find((row) => my >= row.y0 - 4 && my <= row.y1 + 4);
        if (!hit)
            return;
        chrom = chrom === hit.chrom ? null : hit.chrom;
        showStep();
        dirty = true;
    });
    canvas.addEventListener('pointercancel', () => { drag = null; });
    canvas.addEventListener('wheel', (e) => {
        if (step !== 4)
            return;
        e.preventDefault();
        const r = canvas.getBoundingClientRect(), at = geneX + ((e.clientX - r.left) / Math.max(1, r.width) - 0.5) * geneW;
        zoom(Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.002)), at);
    }, { passive: false });
    canvas.addEventListener('keydown', (e) => {
        const k = e.key;
        if (step === 4 && (k === '+' || k === '='))
            zoom(0.7);
        else if (step === 4 && k === '-')
            zoom(1 / 0.7);
        else if (step === 4 && k === 'ArrowLeft')
            geneX = Math.max(0, geneX - geneW * 0.1);
        else if (step === 4 && k === 'ArrowRight')
            geneX = Math.min(cols.length, geneX + geneW * 0.1);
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
    return () => { alive = false; cancelAnimationFrame(raf); window.removeEventListener('resize', onResize); stage.lose(); };
}
