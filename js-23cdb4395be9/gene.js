// One gene: its structure, a reader that turns DNA into protein, and a comparison with relatives.
import * as data from "./data.js";
import { archaicIndexSchema, archaicGeneSchema } from "./data.js";
import { el, put, fmt, link } from "./ui.js";
import { codonTable, AMINO, mutationEffect, align, complement } from "./genetics.js";
import { STORIES, FAMILIES, ARCHAIC } from "./stories.js";
import { mountHelix } from "./helix.js";
const SVG = 'http://www.w3.org/2000/svg';
const svg = (tag, attrs) => {
    const n = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs))
        n.setAttribute(k, String(v));
    return n;
};
const NEXT = { A: 'C', C: 'G', G: 'T', T: 'A' };
const amino = (aa) => AMINO[aa] ?? ['???', 'unknown', 'special'];
export async function showGene(view, m, c, name) {
    const genes = await data.genesOn(m.slug, c.name);
    const gene = genes.find((g) => g.n === name);
    if (!gene)
        throw new Error(`No gene called "${name}" on this chromosome.`);
    const tx = gene.tx, len = gene.e - gene.s;
    const exonic = tx ? tx.ex.reduce((n, [a, b]) => n + b - a, 0) : 0;
    const pad = Math.round(len * 0.15) + 20;
    const reader = el('section', { class: 'panel' });
    const compare = el('section', { class: 'panel' });
    put(view, el('section', { class: 'intro tight' }, el('h1', {}, gene.n, gene.d !== '' ? el('span', { class: 'sub' }, gene.d) : null), el('p', {}, `${fmt(len)} letters on ${m.common.toLowerCase()} ${c.type === 'Chromosome' ? 'chromosome ' + c.name : c.type.toLowerCase()}, `
        + `read ${gene.st > 0 ? 'left to right' : 'right to left'}. `, el('a', { href: `${link(m.slug, c.name)}?s=${Math.max(0, gene.s - pad)}&e=${Math.min(c.length, gene.e + pad)}` }, 'See it on the chromosome'), '.')), tx ? structure(gene, tx, len, exonic) : null, reader, compare);
    if (!tx || tx.cds.length === 0) {
        reader.append(el('h2', {}, 'This gene does not code for a protein'), el('p', {}, gene.b === 'pseudogene' ? 'It is a pseudogene: a copy of a gene that no longer works.'
            : 'Its product is an RNA molecule that does its job without being translated.'));
        return null;
    }
    reader.append(el('p', { class: 'hint' }, 'Reading the DNA…'));
    const coding = await data.readCoding(m.slug, c.name, gene);
    if (!coding) {
        put(reader, el('p', { class: 'warn' }, 'The DNA of this gene could not be read.'));
        return null;
    }
    const stop = buildReader(reader, m, gene, tx, coding);
    void buildCompare(compare, m, gene, coding);
    return stop;
}
function structure(gene, tx, len, exonic) {
    const W = 1000, x = (p) => ((gene.st > 0 ? p - gene.s : gene.e - p) / len) * W;
    const s = svg('svg', { viewBox: `0 0 ${W} 44`, class: 'structure', role: 'img',
        'aria-label': `Gene structure: ${String(tx.ex.length)} exons` });
    s.append(svg('line', { x1: 0, x2: W, y1: 22, y2: 22, class: 'intron' }));
    const cs = tx.cds[0]?.[0] ?? Infinity, ce = tx.cds.at(-1)?.[1] ?? -Infinity;
    const box = (a, b, y, h, cls) => { const x0 = Math.min(x(a), x(b)); s.append(svg('rect', { x: x0, y, width: Math.max(1.5, Math.abs(x(b) - x(a))), height: h, class: cls })); };
    for (const [a, b] of tx.ex) {
        box(a, b, 16, 12, 'utr');
        if (Math.min(b, ce) > Math.max(a, cs))
            box(Math.max(a, cs), Math.min(b, ce), 8, 28, 'cds');
    }
    const share = Math.round((1 - exonic / len) * 100);
    return el('section', { class: 'panel' }, el('h2', {}, tx.ex.length === 1 ? 'One unbroken piece' : `${String(tx.ex.length)} pieces, joined after copying`), s, el('p', {}, tx.ex.length === 1
        ? 'The whole gene is copied into RNA and used as it is. Tall blocks are the part that codes for protein.'
        : `Blocks are exons, the parts that are kept. The thin line is introns: ${share}% of this gene is copied into RNA and then cut out. Tall blocks code for protein.`), el('p', { class: 'fine' }, `Transcript ${tx.id || 'from the genome annotation'}${(tx.mane ?? 0) !== 0 ? ', the agreed standard version (MANE Select)' : gene.ntx > 1 ? `, the longest of ${gene.ntx} known versions` : ''}`
        + `${tx.pid ? `; protein ${tx.pid}` : ''}.`));
}
function buildReader(root, m, gene, tx, coding) {
    const table = codonTable(coding.tt), original = coding.cds, n = Math.floor(original.length / 3);
    const muts = new Map();
    let first = 0, per = 12;
    const seqNow = () => { if (muts.size === 0)
        return original; const a = original.split(''); for (const [i, b] of muts)
        a[i] = b; return a.join(''); };
    const aaAt = (seq, i) => { const cod = seq.slice(i * 3, i * 3 + 3); return i === 0 && cod === original.slice(0, 3) ? 'M' : (table[cod] ?? 'X'); };
    const junction = new Set();
    coding.pos.forEach((p, i) => { const prev = coding.pos[i - 1]; if (prev !== undefined && Math.abs(p - prev) !== 1)
        junction.add(Math.floor(i / 3)); });
    const grid = el('div', { class: 'codons' });
    const molecule = el('div', { class: 'molecule' });
    const helix = mountHelix(molecule);
    const slider = el('input', { type: 'range', min: 0, max: 0, step: 1, value: 0, 'aria-label': 'Position in the protein' });
    const pos = el('span', { class: 'num' });
    const effects = el('div', { class: 'effects', 'aria-live': 'polite' });
    const story = STORIES[m.slug]?.[gene.n];
    const storyOk = story?.from !== undefined && original.slice((story.codon - 1) * 3, story.codon * 3) === story.from;
    const btn = (label, fn) => el('button', { type: 'button', onclick: fn }, label);
    put(root, el('h2', {}, 'From DNA to protein'), el('p', {}, 'Below is the start of this gene as the molecule it is: two strands twisted together, joined by pairs of letters. The cell copies the gene into RNA (T becomes U), then reads the RNA three letters at a time. Each triplet, a codon, means one amino acid. ', el('strong', {}, 'Select any DNA letter to change it'), ' and see what happens to the protein.'), (tx.x ?? 0) !== 0 ? el('p', { class: 'warn' }, 'This gene uses a special rule that this simple reader does not model, so the protein shown here may differ from the real one.') : null, molecule, el('div', { class: 'readerbar' }, btn('Back', () => { move(-per); }), slider, btn('Forward', () => { move(per); }), pos), grid, el('div', { class: 'readerbar' }, storyOk ? btn(story.button, () => {
        const i = (story.codon - 1) * 3;
        story.to.split('').forEach((b, k) => { if (b !== original.charAt(i + k))
            muts.set(i + k, b);
        else
            muts.delete(i + k); });
        first = Math.max(0, story.codon - 1 - Math.floor(per / 2));
        render(story.text);
    }) : null, btn('Undo all changes', () => { muts.clear(); render(); })), effects, el('p', { class: 'legend' }, [['oily', 'avoids water'], ['watery', 'likes water'], ['plus', 'positive charge'], ['minus', 'negative charge'], ['special', 'special shape'], ['stop', 'stop signal']].map(([k, words]) => el('span', { class: `aa ${k}` }, words))));
    function move(d) { first = Math.min(Math.max(0, n - per), Math.max(0, first + d)); render(); }
    slider.oninput = () => { first = +slider.value; render(); };
    function render(note) {
        per = Math.max(4, Math.min(n, Math.floor((grid.clientWidth > 0 ? grid.clientWidth : 700) / 58)));
        first = Math.min(Math.max(0, n - per), first);
        slider.max = String(Math.max(0, n - per));
        slider.value = String(first);
        const seq = seqNow();
        helix.set(seq, first * 3, Math.min(n, first + per) * 3, muts.keys());
        let stopAt = -1;
        for (let i = 0; i < n && stopAt < 0; i++)
            if (aaAt(seq, i) === '*' && i < n - 1)
                stopAt = i;
        const cols = [];
        for (let i = first; i < Math.min(n, first + per); i++) {
            const cod = seq.slice(i * 3, i * 3 + 3), aa = amino(aaAt(seq, i)), changed = cod !== original.slice(i * 3, i * 3 + 3);
            const dead = stopAt >= 0 && i > stopAt;
            cols.push(el('div', { class: `codon${changed ? ' changed' : ''}${dead ? ' dead' : ''}${junction.has(i) ? ' junction' : ''}`,
                title: junction.has(i) ? 'Two coding pieces were joined here. The intron between them was cut out.' : null }, el('span', { class: 'idx' }, String(i + 1)), el('span', { class: 'dna' }, cod.split('').map((b, k) => el('button', {
                type: 'button', class: `base ${b}${muts.has(i * 3 + k) ? ' mut' : ''}`,
                'aria-label': `DNA letter ${b}, codon ${i + 1}. Select to change.`,
                onclick: () => { const j = i * 3 + k, nb = NEXT[seq.charAt(j)] ?? 'A'; if (nb === original.charAt(j))
                    muts.delete(j);
                else
                    muts.set(j, nb); render(); },
            }, b))), el('span', { class: 'rna' }, cod.replace(/T/g, 'U')), el('span', { class: `aa ${aa[2]}`, title: aa[1] }, aa[0])));
        }
        put(grid, el('div', { class: 'rowlabels' }, el('span', {}, ''), el('span', {}, 'DNA'), el('span', {}, 'RNA'), el('span', {}, 'Protein')), ...cols);
        pos.textContent = `Codons ${first + 1} to ${Math.min(n, first + per)} of ${fmt(n)}`;
        const byCodon = [...new Set([...muts.keys()].map((i) => Math.floor(i / 3)))].sort((a, b) => a - b);
        const items = byCodon.map((i) => {
            const before = original.slice(i * 3, i * 3 + 3), after = seq.slice(i * 3, i * 3 + 3);
            const aa = (cod) => table[cod] ?? 'X';
            const fx = mutationEffect(i + 1, before, after, i === 0 ? 'M' : aa(before), i === 0 ? aa(after) === 'M' ? 'M' : 'X' : aa(after), n - 1);
            return el('li', { class: fx.kind }, fx.text, ' ', el('button', { type: 'button', class: 'linkish', onclick: () => { first = Math.max(0, i - Math.floor(per / 2)); render(); } }, 'Show'));
        });
        put(effects, note !== undefined ? el('p', { class: 'note' }, note) : null, items.length > 0 ? el('ul', {}, items)
            : el('p', { class: 'hint' }, `The finished protein is ${fmt(n - 1)} amino acids long. No letters changed yet.`));
    }
    const onResize = () => { render(); };
    window.addEventListener('resize', onResize);
    render();
    return () => { window.removeEventListener('resize', onResize); helix.destroy(); };
}
function pairBlock(refName, ref, otherName, other) {
    const al = align(ref, other);
    if (!al)
        return { node: el('p', { class: 'hint' }, 'These proteins are too long to line up in the browser yet.'), same: null, diffs: 0, cols: 0 };
    const [a, b] = al;
    let same = 0, diffs = 0;
    const top = el('span', {}), bot = el('span', {});
    let ta = '', tb = '';
    const flush = () => { if (ta) {
        top.append(ta);
        bot.append(tb);
        ta = tb = '';
    } };
    for (let i = 0; i < a.length; i++) {
        const x = a.charAt(i), y = b.charAt(i);
        if (x === y) {
            same++;
            ta += x;
            tb += '·';
        }
        else {
            flush();
            diffs++;
            top.append(el('mark', {}, x));
            bot.append(el('mark', {}, y));
        }
    }
    flush();
    const w = Math.max(refName.length, otherName.length);
    return { same, diffs, cols: a.length,
        node: el('pre', { class: 'aln', tabindex: '0' }, refName.padEnd(w + 2), top, '\n', otherName.padEnd(w + 2), bot) };
}
async function buildCompare(root, m, gene, coding) {
    const ref = coding.protein.replace(/\*$/, '');
    put(root, el('h2', {}, 'The same gene in relatives'), el('p', { class: 'hint' }, 'Looking for this gene in other genomes…'));
    const rows = [];
    // other species: same name in the other ape, plus hand-picked distant relatives
    const targets = new Map();
    if (m.slug === 'human')
        targets.set('bonobo', gene.n);
    if (m.slug === 'bonobo')
        targets.set('human', gene.n);
    const family = FAMILIES.find((f) => f.members[m.slug] === gene.n);
    if (family)
        for (const [slug, name] of Object.entries(family.members))
            if (slug !== m.slug)
                targets.set(slug, name);
    const cat = await data.catalog();
    for (const [slug, name] of targets) {
        const org = cat.find((o) => o.slug === slug);
        if (!org)
            continue;
        try {
            const hit = await data.findGene(slug, name);
            if (!hit)
                continue;
            const other = await data.readCoding(slug, hit.chrom, hit.gene);
            if (!other)
                continue;
            const blk = pairBlock(m.common, ref, org.common, other.protein.replace(/\*$/, ''));
            rows.push(el('div', { class: 'relative' }, el('h3', {}, el('a', { href: link(slug, hit.chrom, hit.gene.n) }, `${org.common}: ${hit.gene.n}`)), blk.same === null ? null : el('p', {}, `${String(blk.same)} of ${String(blk.cols)} positions are identical (${Math.round((blk.same / blk.cols) * 100)}%).`), blk.node));
        }
        catch (e) {
            console.warn(e);
        }
    }
    // ancient humans: apply their differences to the human gene
    if (m.slug === 'human') {
        for (const id of ARCHAIC) {
            const idx = await data.optionalJson(`archaic/${encodeURIComponent(id)}/index.json`, archaicIndexSchema);
            if (idx?.genes.includes(gene.n) !== true)
                continue;
            const a = await data.optionalJson(`archaic/${encodeURIComponent(id)}/${encodeURIComponent(gene.n)}.json`, archaicGeneSchema);
            if (!a)
                continue;
            if (a.cds_called < 0.8 * a.cds_length) {
                rows.push(el('div', { class: 'relative' }, el('h3', {}, idx.label), el('p', {}, idx.note), el('p', {}, `Only ${fmt(a.cds_called)} of ${fmt(a.cds_length)} coding letters of this gene can be read reliably in the ancient DNA, so no comparison is shown. `
                    + 'Ancient DNA survives as very short fragments, and when a gene has near-copies elsewhere in the genome, a fragment often cannot be placed with confidence.'), el('p', { class: 'fine' }, `Source: ${idx.source} (${idx.citation}).`)));
                continue;
            }
            const at = new Map(coding.pos.map((p, i) => [p, i]));
            const seq = coding.cds.split('');
            let het = 0, applied = 0;
            for (const v of a.variants) {
                const where = at.get(v.p);
                if (v.cds !== true || where === undefined)
                    continue;
                if (v.a !== v.b) {
                    het++;
                    continue;
                }
                seq[where] = gene.st < 0 ? complement(v.a) : v.a;
                applied++;
            }
            const table = codonTable(coding.tt);
            let prot = '';
            for (let i = 0; i + 3 <= seq.length; i += 3)
                prot += table[seq.slice(i, i + 3).join('')] ?? 'X';
            prot = ('M' + prot.slice(1)).replace(/\*$/, '');
            const blk = pairBlock('Human today', ref, idx.label, prot);
            const outside = a.variants.filter((v) => v.cds !== true).length;
            rows.push(el('div', { class: 'relative' }, el('h3', {}, idx.label), el('p', {}, idx.note), el('p', {}, blk.diffs === 0
                ? `The protein is identical to the modern human reference${applied > 0 ? `, although ${applied} coding ${applied === 1 ? 'letter differs' : 'letters differ'} without changing it` : ''}.`
                : `${blk.diffs} amino ${blk.diffs === 1 ? 'acid differs' : 'acids differ'} from the modern human reference.`, het > 0 ? ` At ${String(het)} more coding ${het === 1 ? 'position' : 'positions'} this person's two copies of the gene differed from each other.` : '', ` Across the whole gene, including introns, ${outside} other ${outside === 1 ? 'letter differs' : 'letters differ'}.`), blk.node, el('p', { class: 'fine' }, `${fmt(a.cds_called)} of ${fmt(a.cds_length)} coding letters had a confident reading in the ancient DNA${a.cds_called < a.cds_length ? '; the rest are assumed to match' : ''}. `
                + `Source: ${idx.source} (${idx.citation}). ${idx.terms}`)));
        }
    }
    put(root, el('h2', {}, 'The same gene in relatives'), rows.length > 0
        ? el('p', {}, family ? `This gene makes ${family.title}. ` : '', 'A dot means the same amino acid as the top row; a highlighted letter is a difference. Fewer differences usually means a more recent common ancestor.')
        : el('p', { class: 'hint' }, 'No comparison is set up for this gene yet. Human and bonobo genes with the same name are compared automatically.'), ...rows);
}
