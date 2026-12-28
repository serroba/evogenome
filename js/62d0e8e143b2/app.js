import { chapters, showHome } from "./home.js";
import { relatives } from "./life-species.js";
import { el, put, fmt, bp, link, chromLabel, byId, publicPreview } from "./ui.js";
import { showLimits } from "./limits.js";
import { startMonitoring } from "./telemetry.js";
const view = byId('view'), crumbs = byId('crumbs'), source = byId('source'), search = byId('search');
const limits = byId('limits');
function setCrumbs(parts, includeGenomes = true) {
    if (includeGenomes)
        parts = [['Genomes', parts.length > 0 ? '#/genomes' : null], ...parts];
    put(crumbs, ...parts.flatMap(([text, href]) => [
        el('span', { class: 'sep', 'aria-hidden': 'true' }, '/'),
        href ? el('a', { href }, text) : el('span', { 'aria-current': 'page' }, text),
    ]));
}
function setSource(m) {
    // Every page's footer carries the way to the full list, except the list itself.
    put(source, publicPreview ? [el('a', { href: 'https://github.com/serroba/evogenome' }, 'Public preview'), ' · '] : null, publicPreview && m === 'journey' ? 'The cheek cell and its molecules are simplified models. This prototype has not been reviewed by experts.'
        : m
            === 'relatives' ? 'Archaic genomes: MPI-EVA (Prüfer et al. 2014, 2017; Meyer et al. 2012), compared with the human reference GRCh37. Dates and events in the family are published estimates (Prüfer et al. 2014; Meyer et al. 2016; Slon et al. 2018; Sümer et al. 2024), labelled as such, with wide margins. Chimpanzee chromosomes: UCSC alignment of panTro6 to hg19; the chromosome 2 join: GRCh38 (IJdo et al. 1991; Avarello et al. 1992). Prototype: text has not been reviewed by experts.'
            : m === 'journey' ? 'The letters at the last step are the start of the human HBB gene (NCBI RefSeq, assembly GRCh38, chromosome 11). Shapes are simplified models and sizes are typical textbook values. Prototype: text and models have not been reviewed by experts.'
                : m === 'kin' ? 'Archaic genomes: MPI-EVA (Prüfer et al. 2014, 2017; Meyer et al. 2012). Living people: 1000 Genomes Project phase 3 (2,504 people) and its strict accessibility mask. Chimpanzee: UCSC alignment of panTro6 to hg19. All compared on GRCh37 by this project; gene positions moved to GRCh38. What each looks-linked letter does: the studies named under it. Split dates are published estimates with wide margins. Prototype: text has not been reviewed by experts.'
                    : m === 'read' ? 'Genomes, gene lists and proteins: NCBI RefSeq. The genes were found and published by NCBI; this site reads their letters and checks the proteins. Matched genes: reciprocal best hits between the proteins of two genomes, computed by this project (Smith-Waterman alignment, BLOSUM62). Prototype: text has not been reviewed by experts.'
                        : m === 'run' ? 'The letters read here: the human reference genome (NCBI RefSeq, GRCh38) and the Altai Neandertal and Denisovan genomes (MPI-EVA; Pr\u00fcfer et al. 2014, 2017; Meyer et al. 2012), their letters moved onto GRCh38 by this project. Gene positions and pieces: NCBI RefSeq. The genetic code: NCBI translation tables. The protein is worked out in the browser, not stored. Prototype: text has not been reviewed by experts.'
                            : m === 'chromosomes' ? 'Chromosome maps use NCBI and UCSC records. Microscope views show sampled DNA positions in individual cells.'
                                : m === 'trail' ? 'The journey compares present-day DNA. The dates are estimates from published studies.'
                                    : m === 'tree' ? 'This tree follows fourteen living species. Branch lengths are illustrative. Each shared ancestor links to a published estimate.'
                                        : m === 'cells' ? 'Each model illustrates one example of a cell. Shapes and numbers of cell parts are simplified.'
                                            : m === 'change' ? 'Letters and counts are labeled as measured or illustrative. Family diagrams are sketches, and the inherited pieces are simulated. Each step explains the evidence.'
                                                : m === 'compare' ? 'Genomes and gene annotations: NCBI RefSeq. Matched genes: reciprocal best hits between the proteins of the two genomes, computed by this project (Smith-Waterman alignment, BLOSUM62). Cells are simplified models; sizes are typical textbook values. Prototype: text and models have not been reviewed by experts.'
                                                    : m === 'life' ? 'DNA from NCBI RefSeq. The comparison uses three matched genes per species. Published dates and their sources are shown above.'
                                                        : m === 'home' ? 'Evogenome explores how genomes evolve over time. The clock is a teaching simulation. Its assumptions and sources are above.'
                                                            : m === 'variation' ? 'A simulation of chance in inheritance. Real populations can also change through mutation, migration and natural selection.'
                                                                : m === 'skulls' ? 'The 3D skulls are scans of fossil casts. Shape alone cannot tell us when two groups separated.'
                                                                    : m === 'hormones' ? 'Receptor proteins: UniProt, cut to their working part and compared by this project. The lab results come from the studies linked beside each step.'
                                                                        : m === 'denny' ? 'The bone sketches and cave landscape are illustrations. The studies linked in this story explain what scientists learned from the finds.'
                                                                            : m === 'sources' ? 'Every dataset, study and model this site reads, and what we take from each.'
                                                                                : m ? `Data: ${m.source}, ${m.scientific}, assembly ${m.assembly} (${m.accession}). Prototype: text and examples have not been reviewed by experts.`
                                                                                    : 'Data: NCBI RefSeq reference genomes. Prototype: text and examples have not been reviewed by experts.', m === 'sources' ? null : [' · ', el('a', { href: '#/sources' }, 'All sources')]);
}
// ---------- organisms ----------
async function showOrganisms() {
    setCrumbs([]);
    setSource(null);
    search.hidden = true;
    const data = await import("./data.js");
    const list = await data.catalog();
    const maxLen = Math.max(...list.map((o) => o.length));
    const maxGenes = Math.max(...list.map((o) => o.genes['protein_coding'] ?? 0));
    const rows = [...list].sort((a, b) => a.length - b.length).map((o) => {
        const coding = o.genes['protein_coding'] ?? 0;
        return el('a', { class: 'organism', href: link(o.slug) }, el('span', { class: 'who' }, el('strong', {}, o.common), el('em', {}, o.scientific.split(' ').slice(0, 2).join(' ')), el('span', { class: 'blurb' }, o.blurb)), el('span', { class: 'bars' }, el('span', { class: 'bar dna', style: `--w:${(o.length / maxLen) * 100}%` }), el('span', { class: 'num' }, `${bp(o.length)} of DNA`), el('span', { class: 'bar genes', style: `--w:${(coding / maxGenes) * 100}%` }), el('span', { class: 'num' }, `${fmt(coding)} protein-coding genes`)));
    });
    put(view, el('section', { class: 'intro' }, el('h1', {}, 'Choose a living thing, then zoom in until you can read its DNA.'), el('p', {}, 'These are complete, real genomes. If the words are new to you, ', el('a', { href: '#/cell' }, 'start inside one cell'), ' first.'), el('p', {}, 'Every bar below is drawn to the same scale. Longer DNA does not always mean more genes: compare the plant with yourself.')), el('div', { class: 'organisms' }, rows));
}
// ---------- one genome ----------
/** 'a', 'a and b', 'a, b and c' */
function listed(xs) {
    return xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1] ?? ''}`;
}
function densityCanvas(c, peak) {
    const cv = el('canvas', { width: c.density.length, height: 1, 'aria-hidden': 'true' });
    const g = cv.getContext('2d');
    if (!g)
        return cv;
    c.density.forEach((n, i) => {
        g.fillStyle = `rgba(20, 38, 31, ${String(Math.min(1, 0.06 + 0.94 * Math.sqrt(n / peak)))})`;
        g.fillRect(i, 0, 1, 1);
    });
    return cv;
}
async function showGenome(slug) {
    const [data, { STARTERS }, { mountKaryotype }] = await Promise.all([
        import("./data.js"), import("./stories.js"), import("./karyotype.js"),
    ]);
    const m = await data.meta(slug);
    setCrumbs([[m.common, null]]);
    setSource(m);
    enableSearch(slug, data);
    const longest = Math.max(...m.chromosomes.map((c) => c.length));
    // genes per letter in the most crowded stretch of any nuclear chromosome (organelles are far denser)
    const nuclear = m.chromosomes.filter((c) => c.type === 'Chromosome');
    const peak = Math.max(1e-9, ...(nuclear.length > 0 ? nuclear : m.chromosomes).flatMap((c) => c.density.map((n) => n / (c.length / c.density.length))));
    const rows = m.chromosomes.map((c) => el('a', { class: 'chrom', href: link(slug, c.name) }, el('span', { class: 'cname' }, c.type === 'Chromosome' ? c.name : chromLabel(c)), el('span', { class: 'cbar', style: `--w:${Math.max(0.4, (c.length / longest) * 100)}%` }, densityCanvas(c, peak * (c.length / c.density.length))), el('span', { class: 'num' }, `${bp(c.length)}, ${fmt(c.coding)} genes`)));
    const pieced = m.chromosomes.filter((c) => (c.pieces ?? 0) > 1).map((c) => c.name);
    const coding = m.genes['protein_coding'] ?? 0;
    const starters = (await Promise.all((STARTERS[slug] ?? []).map((n) => data.search(slug).exact(n).catch(() => []))))
        .flatMap((found) => found.slice(0, 1))
        .map((r) => el('a', { class: 'chip', href: link(slug, r[1], r[0]), title: r[4] }, r[0]));
    const chk = m.translation_check;
    const shape = el('div', { class: 'karyotype' });
    const karyo = mountKaryotype(shape, m.chromosomes, (name) => { location.hash = link(slug, name); });
    put(view, el('section', { class: 'intro' }, el('h1', {}, `${m.common}: ${bp(m.length)} in ${m.chromosomes.length} ${m.chromosomes.length === 1 ? 'piece' : 'pieces'}`), el('p', {}, `${m.blurb} Darker stretches hold more genes. Choose a piece to zoom in.`)), starters.length > 0 ? el('p', { class: 'starters' }, 'Good places to start: ', starters) : null, shape, el('h2', { class: 'listhead' }, 'The same pieces, as a list'), el('div', { class: 'chroms' }, rows), pieced.length > 0 ? el('p', { class: 'fine' }, `${pieced.length === 1 ? 'Chromosome' : 'Chromosomes'} ${listed(pieced)} ${pieced.length === 1 ? 'is' : 'are'} known only as `
        + 'separate pieces, in an order not yet worked out. Each is shown as its pieces end to end, with a short gap of unknown letters between them.') : null, el('p', { class: 'fine' }, `${fmt(coding)} protein-coding genes in this annotation. Self-check: reading the DNA with this site's own code reproduced `
        + `${fmt(chk.matched)} of ${fmt(chk.checked)} proteins exactly as NCBI lists them.`));
    return () => { karyo?.destroy(); };
}
// ---------- gene search ----------
let searchSlug = null;
function enableSearch(slug, data) {
    search.hidden = false;
    if (searchSlug === slug)
        return;
    searchSlug = slug;
    const q = byId('q', HTMLInputElement), hits = byId('hits');
    q.value = '';
    hits.hidden = true;
    q.oninput = async () => {
        const term = q.value.trim().toLowerCase();
        if (term.length < 2) {
            hits.hidden = true;
            return;
        }
        const top = await data.search(slug).query(term);
        if (q.value.trim().toLowerCase() !== term)
            return;
        put(hits, ...(top.length > 0 ? top.map((r) => el('li', {}, el('a', { href: link(slug, r[1], r[0]) }, el('strong', {}, r[0]), ' ', r[4] || r[5])))
            : [el('li', { class: 'none' }, 'No gene with that name. Try another spelling, or a word from its description.')]));
        hits.hidden = false;
    };
    q.onkeydown = (e) => {
        if (e.key === 'Enter')
            hits.querySelector('a')?.click();
        if (e.key === 'Escape')
            hits.hidden = true;
    };
    hits.onclick = () => { hits.hidden = true; q.value = ''; };
    document.addEventListener('click', (e) => { if (!(e.target instanceof Node) || !search.contains(e.target))
        hits.hidden = true; });
}
// ---------- router ----------
const menu = byId('atlas-menu'), chapterNav = byId('chapters');
put(chapterNav, ...chapters.map(c => el('a', { href: '#/' + c.route, 'data-route': c.route }, c.title)));
function closeMenu() { menu.setAttribute('aria-expanded', 'false'); }
menu.onclick = () => { menu.setAttribute('aria-expanded', String(menu.getAttribute('aria-expanded') !== 'true')); };
document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') {
        closeMenu();
        menu.focus();
    }
});
document.addEventListener('click', e => { if (e.target instanceof Node && !menu.contains(e.target))
    closeMenu(); });
document.addEventListener('focusin', e => {
    if (e.target instanceof Node && !menu.contains(e.target) && !chapterNav.contains(e.target))
        closeMenu();
});
// Load a chapter's renderer only when it is opened. These literal imports are
// also followed at publish time, so every deep link works under a subpath.
function staticChapter(show) {
    return (root, q) => { show(root, q); return null; };
}
const lessons = {
    life: async () => (await import("./life.js")).showLife,
    trail: async () => (await import("./trail.js")).showTrail,
    tree: async () => (await import("./tree.js")).showTree,
    chromosomes: async () => (await import("./chromosomes.js")).showChromosomes,
    cells: async () => (await import("./cells.js")).showCells,
    variation: async () => staticChapter((await import("./variation.js")).showVariation),
    hormones: async () => {
        const { loadFamily, showHormones } = await import("./hormones.js");
        const family = await loadFamily();
        return staticChapter((root, q) => { showHormones(root, q, family); });
    },
    denny: async () => staticChapter((await import("./denny.js")).showDenny),
    humans: async () => staticChapter((await import("./humans.js")).showHumans),
    relatives: async () => (await import("./relatives.js")).showRelatives,
    compare: async () => (await import("./compare.js")).showCompare,
    kin: async () => (await import("./kin.js")).showKin,
    read: async () => (await import("./read.js")).showRead,
    run: async () => (await import("./run.js")).showRun,
    change: async () => (await import("./change.js")).showChange,
    sources: async () => staticChapter((await import("./sources.js")).showSources),
    cell: async (q) => {
        const side = publicPreview ? 'explore' : q.get('path');
        if (publicPreview && q.get('path') === 'mito')
            q.set('at', 'mito');
        if (side === 'mito')
            return (await import("./mito.js")).showMito;
        if (side === 'explore')
            return (await import("./explore.js")).showExplore;
        return (await import("./journey.js")).showJourney;
    },
};
const isLesson = (name) => Object.hasOwn(lessons, name);
// Routes that are not chapters: reached from the footer of every page, not the chapter list.
const pages = ['sources'];
const routed = (name) => pages.includes(name) || chapters.some(c => c.route === name);
// Fetch once, alongside the first chapter's code. A failed request can be
// retried on the next navigation, and Home never waits for this stylesheet.
let styles;
function chapterStyles() {
    const href = document.documentElement.dataset['chapterStyles'];
    if (!href)
        return Promise.resolve();
    return styles ??= new Promise((resolve, reject) => {
        const sheet = el('link', { rel: 'stylesheet', href });
        sheet.onload = () => { resolve(); };
        sheet.onerror = () => {
            sheet.remove();
            styles = undefined;
            reject(new Error('The chapter styles could not be loaded.'));
        };
        document.head.append(sheet);
    });
}
let navigation = 0;
let leave = null;
const monitoring = publicPreview ? startMonitoring() : undefined;
async function route() {
    const visit = ++navigation;
    closeMenu();
    const [path = '', query = ''] = location.hash.replace(/^#\/?/, '').split('?');
    const q = new URLSearchParams(query);
    const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
    leave?.();
    leave = null;
    const [first, second, third, fourth] = parts;
    if (publicPreview && first && !second) {
        const species = relatives.find(id => id === first || (first === 'compare' && [q.get('a'), q.get('b')].includes(id)));
        if (species || first === 'compare' || first === 'genomes') {
            location.replace('#/life' + (species ? '?species=' + species : ''));
            return;
        }
    }
    if (publicPreview && first && !routed(first)) {
        view.classList.remove('loading');
        setCrumbs([], false);
        showLimits(limits, first); // not a chapter, so it has no limits of its own to state
        put(source, el('a', { href: 'https://github.com/serroba/evogenome' }, 'About the full explorer'), ' · ', el('a', { href: '#/sources' }, 'All sources'));
        put(view, el('section', { class: 'intro' }, el('h1', {}, 'This chapter needs the full genome collection'), el('p', {}, 'The public preview includes the interactive stories. ', el('a', { href: '#/' }, 'Explore how DNA changes over time →'))));
        window.scrollTo(0, 0);
        return;
    }
    const active = first === undefined && q.has('clue') ? 'skulls'
        : first && !routed(first) ? 'genomes' : first;
    const section = active ?? 'home';
    const changed = document.body.dataset['section'] !== section;
    document.body.dataset['section'] = section;
    showLimits(limits, section);
    for (const a of document.querySelectorAll('.top [data-route]')) {
        if (a.dataset['route'] === (active ?? ''))
            a.setAttribute('aria-current', 'page');
        else
            a.removeAttribute('aria-current');
    }
    view.classList.add('loading');
    try {
        if (parts.length === 0 && q.has('stop')) {
            location.replace(`#/cell?${query}`);
            return;
        } // old links to the journey
        if (changed)
            monitoring?.open(section);
        if (first === undefined || first === 'skulls') {
            setCrumbs([], false);
            setSource(section === 'skulls' ? 'skulls' : 'home');
            search.hidden = true;
            const [skulls] = section === 'skulls' ? await Promise.all([import("./skull-story.js"), chapterStyles()]) : [];
            if (visit !== navigation)
                return;
            leave = showHome(view, q, skulls?.skullStory(q));
        }
        else if (isLesson(first)) {
            setCrumbs([], false);
            search.hidden = true;
            setSource(first === 'cell' ? 'journey' : first === 'humans' ? 'kin' : first);
            const [show] = await Promise.all([lessons[first](q), chapterStyles()]);
            if (visit !== navigation)
                return;
            leave = show(view, q);
        }
        else if (first === 'genomes')
            await showOrganisms();
        else if (second === undefined)
            leave = await showGenome(first);
        else {
            const data = await import("./data.js");
            const m = await data.meta(first);
            if (visit !== navigation)
                return;
            const c = m.chromosomes.find((x) => x.name === second);
            if (!c)
                throw new Error(`${m.common} has no piece called "${second}".`);
            setSource(m);
            enableSearch(m.slug, data);
            if (third === 'gene' && fourth) {
                setCrumbs([[m.common, link(m.slug)], [chromLabel(c), link(m.slug, c.name)], [fourth, null]]);
                const { showGene } = await import("./gene.js");
                if (visit !== navigation)
                    return;
                leave = await showGene(view, m, c, fourth);
            }
            else {
                setCrumbs([[m.common, link(m.slug)], [chromLabel(c), null]]);
                const { showChromosome } = await import("./track.js");
                if (visit !== navigation)
                    return;
                leave = await showChromosome(view, m, c, new URLSearchParams(query));
            }
        }
    }
    catch (e) {
        if (visit !== navigation)
            return;
        monitoring?.routeError();
        console.error(e);
        const message = e instanceof Error ? e.message : String(e);
        put(view, el('section', { class: 'intro' }, el('h1', {}, 'That page could not be loaded'), el('p', {}, `${message} Check that the data folder is available, then `, el('a', { href: '#/' }, 'start again'), '.')));
    }
    view.classList.remove('loading');
    if (changed || !query)
        window.scrollTo(0, 0);
}
window.addEventListener('hashchange', () => { void route(); });
void route();
