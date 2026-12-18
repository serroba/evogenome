// One chromosome, continuously zoomable from the whole molecule down to single letters.
import * as data from "./data.js";
import { el, put, fmt, link, chromLabel } from "./ui.js";
import { complement } from "./genetics.js";
import { mountHelix } from "./helix.js";
const BASE_COLOR = { A: '#1f9d55', C: '#2466d6', G: '#c98a00', T: '#d63a3a' };
const NONE = '#9aa7a0';
const baseColor = (b) => BASE_COLOR[b] ?? NONE;
const KIND = {
    protein_coding: ['#14261f', 'makes a protein'],
    pseudogene: ['#9aa7a0', 'a broken copy of a gene'],
    lncRNA: ['#7a2e8e', 'makes RNA, not protein'],
};
const kindOf = (g) => KIND[g.b] ?? (g.b.includes('RNA') ? ['#7a2e8e', 'makes RNA, not protein'] : ['#5c6f66', g.b.replace(/_/g, ' ')]);
const H = 380, RULER = 30, LANE = 34, LANES = 6, GENE_TOP = 64, SEQ_TOP = H - 74;
const MAX_PX_PER_BASE = 48, SEQ_SPAN = 40000;
const SEQ_MARGIN = 1 << 15; // letters kept ready on each side of the view, so moving along does not wait for them
// Past the letters, the same zoom carries on into a 3D model: flat rows of letters at FLAT_AT pixels per letter, a full helix by HELIX_AT.
const MOLECULE_AT = 14, FLAT_AT = 18, HELIX_AT = 40;
function span(n) {
    if (n >= 1e6)
        return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)} million letters`;
    if (n >= 1e3)
        return `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)} thousand letters`;
    return `${Math.round(n)} letters`;
}
const STAGES = {
    crowd: ['Where the genes are',
        'Each bar counts the genes in one stretch of this chromosome.',
        'There are far too many genes to draw one by one. Counting them first shows something you cannot see up close: genes bunch together in crowded regions, with long quiet stretches in between.',
        'Zoom into the tallest bar, then into an empty gap, and compare.'],
    genes: ['Genes as stretches of DNA',
        'Each block is one gene: a stretch of DNA with a start and an end, with its name above it.',
        'Drawing a gene as a plain block hides its letters on purpose, so you can compare sizes and spacing. Notice how much DNA lies between genes.',
        'Select a gene to find out what it does, or keep zooming into one.'],
    parts: ['A gene comes in pieces',
        'Tall blocks are the parts used to build a protein. The thin line between them is copied and then thrown away. The small arrows show which way the cell reads.',
        'This sketch is how scientists usually draw a gene. It still leaves out the letters, so the pattern of kept and discarded parts stands out.',
        'Keep zooming until the blocks turn into coloured stripes.'],
    stripes: ['Almost letters',
        'Each coloured stripe is one DNA letter. Four colours, four letters.',
        'Colour lets you spot patterns, such as repeats and long runs of one letter, before the letters are big enough to read.',
        'Zoom in a little more to read them.'],
    letters: ['The DNA itself',
        'There are two rows because DNA has two strands. Each letter faces its partner: A with T, C with G.',
        'Every picture above was a summary of this. A gene is nothing more than a long run of these four letters.',
        'Keep zooming. The two rows are about to turn into the molecule they stand for.'],
    molecule: ['The molecule itself',
        'The same letters as rungs of a ladder. As you zoom in, the ladder twists into the double helix, the real shape of DNA.',
        'Flat rows are easy to read, but DNA is not flat: each pair of letters sits slightly turned on the one before, about ten and a half pairs for a full turn. '
            + 'This is a model, not a photograph. The letters are real; the two backbones are simplified to beads.',
        'Zoom out slowly and watch the helix untwist back into the rows of letters, then into stripes, then into genes.'],
};
// One consistent yardstick: if every letter were one millimetre wide.
function stretch(n) {
    if (n >= 1e6)
        return `${fmt(n / 1e6)} km`;
    if (n >= 1e3)
        return `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)} m`;
    return `${Math.round(n / 10)} cm`;
}
export async function showChromosome(view, m, c, params) {
    const genes = await data.genesOn(m.slug, c.name);
    const longest = genes.reduce((x, g) => Math.max(x, g.e - g.s), 0);
    const coding = genes.filter((g) => g.b === 'protein_coding').map((g) => g.e - g.s).sort((a, b) => a - b);
    const typical = coding[coding.length >> 1] ?? 1000;
    let s = 0, e = c.length, selected = null, seqText = null, seqAt = 0, seqWanted = '';
    let seqPending = null, boxes = [], W = 800;
    const ps = params.get('s'), pe = params.get('e');
    if (ps !== null && pe !== null) {
        s = +ps;
        e = +pe;
    }
    const canvas = el('canvas', { class: 'track', tabindex: '0', role: 'img' });
    const where = el('p', { class: 'where', 'aria-live': 'polite' });
    const card = el('div', { class: 'genecard' });
    const guide = el('div', { class: 'guide', 'aria-live': 'polite' });
    const molecule = el('div', { class: 'molecule3d', hidden: true });
    let helix = null;
    let stage = '';
    const rail = el('div', { class: 'rail' });
    const btn = (label, title, fn) => el('button', { type: 'button', title, onclick: fn }, label);
    put(view, el('section', { class: 'intro tight' }, el('h1', {}, `${m.common}, ${chromLabel(c).toLowerCase()}`), el('p', {}, 'Scroll or pinch to zoom, drag to move. Keep zooming: genes turn into letters, and letters into the double helix.')), el('div', { class: 'stage' }, rail, el('div', { class: 'trackwrap' }, el('div', { class: 'controls' }, where, btn('Zoom in', 'Zoom in (+)', () => { zoom(0.4); }), btn('Zoom out', 'Zoom out (-)', () => { zoom(2.5); }), btn('Show all', 'Show the whole chromosome', () => { go(0, c.length); })), el('div', { class: 'trackbox' }, canvas, molecule))), guide, card);
    // ----- depth gauge: how much DNA is on screen, on a log scale -----
    const top = Math.log10(c.length), bottom = Math.log10(16);
    const allMarks = [[c.length, 'everything'], [typical * 20, 'a neighbourhood of genes'], [typical, 'one typical gene'],
        [150, 'one coding piece'], [24, 'two turns of the helix']];
    const marks = allMarks.filter(([n]) => n <= c.length && n >= 20);
    const pin = el('div', { class: 'pin' });
    rail.append(el('div', { class: 'railtitle' }, 'On screen'), el('div', { class: 'railbody' }, pin, marks.map(([n, text]) => el('button', {
        type: 'button', class: 'mark', style: `top:${((top - Math.log10(n)) / (top - bottom)) * 100}%`,
        onclick: () => { const mid = (s + e) / 2; go(mid - n / 2, mid + n / 2); },
    }, el('b', {}, span(n)), el('span', {}, text)))));
    function clamp() {
        const w = Math.min(c.length, Math.max(W / MAX_PX_PER_BASE, e - s));
        let mid = (s + e) / 2;
        mid = Math.min(c.length - w / 2, Math.max(w / 2, mid));
        s = mid - w / 2;
        e = mid + w / 2;
    }
    function go(ns, ne) { s = ns; e = ne; clamp(); draw(); void loadSeq(); later(); }
    function zoom(f, at = 0.5) { const x = s + (e - s) * at; go(x - (x - s) * f, x + (e - x) * f); }
    let timer;
    function later() {
        clearTimeout(timer);
        timer = setTimeout(() => {
            history.replaceState(null, '', `${link(m.slug, c.name)}?s=${Math.round(s)}&e=${Math.round(e)}`);
        }, 180);
    }
    // Keeps the letters around the view in memory. Called on every move: it asks for more as soon as less than
    // half the margin is left on a side, before the view gets there, and does nothing otherwise.
    async function loadSeq() {
        if (e - s > SEQ_SPAN) {
            seqText = null;
            seqWanted = '';
            seqPending = null;
            return;
        }
        const pad = Math.max(e - s, SEQ_MARGIN);
        const lo = Math.max(0, s - pad / 2), hi = Math.min(c.length, e + pad / 2);
        if (seqText && seqAt <= lo && seqAt + seqText.length >= hi)
            return;
        if (seqPending && seqPending[0] <= lo && seqPending[1] >= hi)
            return; // already on its way
        const a = Math.max(0, Math.floor(s - pad)), b = Math.min(c.length, Math.ceil(e + pad));
        const key = `${a}-${b}`;
        seqWanted = key;
        seqPending = [a, b];
        try {
            const t = await data.seq(m.slug, c.name, a, b);
            // an answer overtaken by a newer request is still used if it covers what is on screen now
            if (seqWanted === key || (seqWanted !== '' && a <= s && b >= e)) {
                seqText = t;
                seqAt = a;
                draw();
            }
        }
        catch (err) {
            where.textContent = `The DNA letters could not be loaded (${err instanceof Error ? err.message : String(err)}).`;
        }
        if (seqWanted === key)
            seqPending = null;
    }
    function visible() {
        let lo = 0, hi = genes.length;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if ((genes[mid]?.s ?? Infinity) < s - longest)
                lo = mid + 1;
            else
                hi = mid;
        }
        const out = [];
        for (let i = lo; i < genes.length; i++) {
            const gn = genes[i];
            if (!gn || gn.s >= e)
                break;
            if (gn.e > s)
                out.push(gn);
        }
        return out;
    }
    function draw() {
        const dpr = window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
        W = canvas.clientWidth > 0 ? canvas.clientWidth : 800;
        if (canvas.width !== Math.round(W * dpr)) {
            canvas.width = Math.round(W * dpr);
            canvas.height = H * dpr;
        }
        const g = canvas.getContext('2d');
        if (!g)
            return;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, W, H);
        const bpp = (e - s) / W, x = (p) => (p - s) / bpp;
        g.font = '12px ui-sans-serif, system-ui, sans-serif';
        g.textBaseline = 'middle';
        // ruler
        const step = [1, 2, 5].map((k) => k * 10 ** Math.floor(Math.log10(bpp * 110))).find((v) => v / bpp >= 90) ?? 10 ** Math.ceil(Math.log10(bpp * 110));
        g.fillStyle = '#5c6f66';
        g.strokeStyle = '#c9d3cc';
        g.lineWidth = 1;
        for (let t = Math.ceil(s / step) * step; t < e; t += step) {
            g.beginPath();
            g.moveTo(x(t) + 0.5, RULER - 8);
            g.lineTo(x(t) + 0.5, RULER);
            g.stroke();
            g.fillText(fmt(t), x(t) + 4, RULER - 16);
        }
        g.beginPath();
        g.moveTo(0, RULER + 0.5);
        g.lineTo(W, RULER + 0.5);
        g.stroke();
        boxes = [];
        const vis = visible();
        if (bpp > 2500 && vis.length > 60) {
            // too many genes to draw one by one: show how crowded each stretch is
            const col = 4, n = Math.ceil(W / col), counts = new Float32Array(n);
            for (const gn of vis) {
                if (gn.b !== 'protein_coding')
                    continue;
                const i = Math.floor(x((gn.s + gn.e) / 2) / col);
                if (i >= 0 && i < n)
                    counts[i] = (counts[i] ?? 0) + 1;
            }
            const peak = Math.max(1, ...counts), base = H - 40, room = base - GENE_TOP;
            g.fillStyle = '#14261f';
            counts.forEach((v, i) => { if (v > 0)
                g.fillRect(i * col, base - (v / peak) * room, col - 1, (v / peak) * room); });
            g.fillStyle = '#5c6f66';
            g.fillText(`Each bar counts protein-coding genes. The tallest holds ${peak}. Zoom in to see them one by one.`, 8, H - 18);
        }
        else {
            const lanes = [];
            let hidden = 0;
            for (const gn of vis) {
                const [color] = kindOf(gn);
                const x0 = Math.max(-20, x(gn.s)), x1 = Math.min(W + 20, x(gn.e));
                const label = gn.n, lw = g.measureText(label).width;
                const need = Math.max(x1, x0 + lw) + 10;
                let lane = lanes.findIndex((end) => end < x0);
                if (lane < 0) {
                    if (lanes.length >= LANES) {
                        hidden++;
                        continue;
                    }
                    lane = lanes.length;
                }
                lanes[lane] = need;
                const y = GENE_TOP + lane * LANE, mid = y + 20;
                const sel = selected === gn;
                g.strokeStyle = g.fillStyle = color;
                g.lineWidth = 1;
                g.beginPath();
                g.moveTo(x0, mid + 0.5);
                g.lineTo(x1, mid + 0.5);
                g.stroke();
                const tx = gn.tx;
                if (tx && bpp < 600) {
                    const cs = tx.cds[0]?.[0] ?? Infinity, ce = tx.cds.at(-1)?.[1] ?? -Infinity;
                    for (const [a, b] of tx.ex) {
                        if (b < s || a > e)
                            continue;
                        g.globalAlpha = 0.45;
                        g.fillRect(x(a), mid - 3, Math.max(1, x(b) - x(a)), 7);
                        g.globalAlpha = 1;
                        const ca = Math.max(a, cs), cb = Math.min(b, ce);
                        if (cb > ca)
                            g.fillRect(x(ca), mid - 7, Math.max(1, x(cb) - x(ca)), 15);
                    }
                    // small arrows along introns show the reading direction
                    if (x1 - x0 > 60) {
                        g.lineWidth = 1.2;
                        for (let ax = Math.max(x0, 0) + 20; ax < Math.min(x1, W) - 8; ax += 46) {
                            g.beginPath();
                            g.moveTo(ax - 3 * gn.st, mid - 3.5);
                            g.lineTo(ax, mid + 0.5);
                            g.lineTo(ax - 3 * gn.st, mid + 4.5);
                            g.stroke();
                        }
                    }
                }
                else {
                    g.fillRect(x0, mid - 6, Math.max(2, x1 - x0), 13);
                }
                g.fillStyle = sel ? '#7a2e8e' : '#14261f';
                g.font = `${sel ? '600 ' : ''}12px ui-sans-serif, system-ui, sans-serif`;
                g.fillText(label, Math.max(x0, 2), y + 5);
                boxes.push({ gene: gn, x0: Math.max(x0, 0) - 3, x1: Math.max(x1, x0 + lw) + 3, y0: y - 4, y1: y + 30 });
            }
            if (vis.length === 0) {
                g.fillStyle = '#5c6f66';
                g.fillText('No annotated genes in this stretch.', 8, GENE_TOP + 20);
            }
            if (hidden > 0) {
                g.fillStyle = '#5c6f66';
                g.fillText(`${hidden} more genes overlap here. Zoom in to see them.`, 8, GENE_TOP + LANES * LANE + 8);
            }
        }
        // DNA letters
        const ppb = 1 / bpp;
        if (seqText && ppb >= 1) { // whatever part of the view is in memory is drawn; the rest follows
            const from = Math.max(seqAt, Math.floor(s)), to = Math.min(seqAt + seqText.length, Math.ceil(e));
            const letters = ppb >= 9;
            g.textAlign = 'center';
            g.font = '600 13px ui-monospace, "SF Mono", Menlo, monospace';
            for (let p = from; p < to; p++) {
                const ch = seqText.charAt(p - seqAt), px = x(p);
                g.fillStyle = baseColor(ch);
                if (letters) {
                    g.globalAlpha = 0.16;
                    g.fillRect(px + 0.5, SEQ_TOP, ppb - 1, 22);
                    g.fillRect(px + 0.5, SEQ_TOP + 26, ppb - 1, 22);
                    g.globalAlpha = 1;
                    g.fillText(ch, px + ppb / 2, SEQ_TOP + 12);
                    g.fillStyle = baseColor(complement(ch));
                    g.globalAlpha = 0.6;
                    g.fillText(complement(ch), px + ppb / 2, SEQ_TOP + 38);
                    g.globalAlpha = 1;
                }
                else
                    g.fillRect(px, SEQ_TOP, Math.max(1, ppb - (ppb > 3 ? 1 : 0)), 48);
            }
            g.textAlign = 'left';
            g.font = '12px ui-sans-serif, system-ui, sans-serif';
            g.fillStyle = '#5c6f66';
            g.fillText(letters ? 'The two strands of the double helix. Each letter pairs with its partner: A with T, C with G.'
                : 'Each stripe is one DNA letter. Zoom in a little more to read them.', 8, H - 12);
        }
        // the molecule: the same stretch in 3D, twisting up as the zoom goes deeper
        const shown = seqText !== null && seqAt <= s && seqAt + seqText.length >= e - 1 ? seqText : null;
        const deep = ppb >= MOLECULE_AT && shown !== null;
        molecule.hidden = !deep;
        if (shown !== null && deep) {
            helix ??= mountHelix(molecule, { embedded: true });
            molecule.style.opacity = String(Math.min(1, (ppb - MOLECULE_AT) / (FLAT_AT - MOLECULE_AT) + 0.15));
            helix.set(shown, s - seqAt, e - seqAt, []);
            helix.untwist(1 - Math.min(1, Math.max(0, Math.log(ppb / FLAT_AT) / Math.log(HELIX_AT / FLAT_AT))));
        }
        const now = (bpp > 2500 && vis.length > 60) ? 'crowd' : deep ? 'molecule' : ppb >= 9 ? 'letters' : ppb >= 1 ? 'stripes' : bpp < 600 ? 'parts' : 'genes';
        if (now !== stage) {
            stage = now;
            const [title, what, why, next] = STAGES[now];
            put(guide, el('h2', {}, title), el('dl', {}, el('dt', {}, 'What you see'), el('dd', {}, what), el('dt', {}, 'Why it is drawn this way'), el('dd', {}, why), el('dt', {}, 'Try this'), el('dd', {}, next)), el('p', { class: 'fine yard' }));
        }
        const yard = guide.querySelector('.yard');
        if (yard)
            yard.textContent =
                `For scale: if each letter were one millimetre wide, this view would be ${stretch(e - s)} across and the whole chromosome ${stretch(c.length)}.`;
        const inside = deep ? vis.filter((gn) => gn.s <= (s + e) / 2 && gn.e > (s + e) / 2).map((gn) => gn.n).slice(0, 2).join(' and ') : '';
        where.textContent = `Showing ${span(e - s)}: position ${fmt(s + 1)} to ${fmt(e)} of ${fmt(c.length)}${inside !== '' ? `, inside the gene ${inside}` : ''}`;
        canvas.setAttribute('aria-label', `${chromLabel(c)}, ${where.textContent}. ${vis.length} genes in view.`);
        pin.style.top = `${Math.min(100, Math.max(0, ((top - Math.log10(e - s)) / (top - bottom)) * 100))}%`;
    }
    function showCard(gn) {
        selected = gn;
        if (!gn) {
            put(card, el('p', { class: 'hint' }, 'Choose a gene on the track to see what it is.'));
            return;
        }
        const [, what] = kindOf(gn);
        put(card, el('h2', {}, gn.n), el('p', {}, gn.d !== '' ? gn.d : 'No description in the annotation.'), el('p', { class: 'fine' }, `${span(gn.e - gn.s)} long, ${what}, read ${gn.st > 0 ? 'left to right' : 'right to left'}.`), el('p', {}, el('a', { class: 'go', href: link(m.slug, c.name, gn.n) }, `Open ${gn.n}`), el('button', { type: 'button', onclick: () => { const pad = (gn.e - gn.s) * 0.15 + 20; go(gn.s - pad, gn.e + pad); } }, 'Fit to screen')));
    }
    const hit = (ev) => {
        const r = canvas.getBoundingClientRect(), px = ev.clientX - r.left, py = ev.clientY - r.top;
        return boxes.find((b) => px >= b.x0 && px <= b.x1 && py >= b.y0 && py <= b.y1)?.gene ?? null;
    };
    // ----- interaction -----
    canvas.addEventListener('wheel', (ev) => {
        ev.preventDefault();
        const r = canvas.getBoundingClientRect();
        if (Math.abs(ev.deltaX) > Math.abs(ev.deltaY)) {
            const d = ev.deltaX * (e - s) / W;
            go(s + d, e + d);
        }
        else
            zoom(Math.exp(ev.deltaY * (ev.ctrlKey ? 0.01 : 0.0022)), (ev.clientX - r.left) / W);
    }, { passive: false });
    const pts = new Map();
    let moved = 0, pinch = 0;
    canvas.addEventListener('pointerdown', (ev) => { canvas.setPointerCapture(ev.pointerId); pts.set(ev.pointerId, ev.clientX); moved = 0; pinch = 0; });
    canvas.addEventListener('pointermove', (ev) => {
        if (!pts.has(ev.pointerId)) {
            canvas.style.cursor = hit(ev) ? 'pointer' : 'grab';
            return;
        }
        const before = pts.get(ev.pointerId) ?? ev.clientX;
        pts.set(ev.pointerId, ev.clientX);
        if (pts.size === 2) {
            const [a = 0, b = 0] = [...pts.values()], d = Math.abs(a - b), r = canvas.getBoundingClientRect();
            if (pinch > 0 && d > 10)
                zoom(pinch / d, ((a + b) / 2 - r.left) / W);
            pinch = d;
            moved = 99;
        }
        else {
            const dx = ev.clientX - before;
            moved += Math.abs(dx);
            const d = -dx * (e - s) / W;
            go(s + d, e + d);
        }
    });
    const up = (ev) => {
        if (pts.delete(ev.pointerId) && moved < 4 && ev.type === 'pointerup') {
            showCard(hit(ev));
            draw();
        }
        pinch = 0;
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('dblclick', (ev) => { const r = canvas.getBoundingClientRect(); zoom(0.3, (ev.clientX - r.left) / W); });
    canvas.addEventListener('keydown', (ev) => {
        const d = (e - s) * 0.2;
        if (ev.key === 'ArrowLeft')
            go(s - d, e - d);
        else if (ev.key === 'ArrowRight')
            go(s + d, e + d);
        else if (ev.key === '+' || ev.key === '=' || ev.key === 'ArrowUp')
            zoom(0.5);
        else if (ev.key === '-' || ev.key === 'ArrowDown')
            zoom(2);
        else
            return;
        ev.preventDefault();
    });
    const onResize = () => { clamp(); draw(); };
    window.addEventListener('resize', onResize);
    showCard(null);
    clamp();
    draw();
    void loadSeq();
    return () => { window.removeEventListener('resize', onResize); clearTimeout(timer); helix?.destroy(); };
}
