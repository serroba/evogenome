import { svg } from "./draw.js";
import { caveGlobe } from "./migrations.js";
import { el, put, remember } from "./ui.js";
const dennyStudy = { credit: 'Slon et al. (2018)', url: 'https://pubmed.ncbi.nlm.nih.gov/30135579/' };
const scenes = [
    {
        place: 'Altai Mountains · Siberia',
        title: 'One cave, three people',
        text: 'A toe bone, a fingertip and a broken piece of bone lay in the same Siberian cave. Which one revealed a family?',
        next: 'Enter the cave',
    },
    {
        place: 'Denisova Cave · Toe bone',
        title: 'A Neandertal woman',
        text: 'Could one toe bone preserve a person’s DNA instructions? This one held enough for scientists to read almost the entire set.',
        next: 'See the finger bone',
        source: { credit: 'Prüfer et al. (2014)', url: 'https://doi.org/10.1038/nature12886' },
    },
    {
        place: 'Denisova Cave · Finger bone',
        title: 'A surprise in a fingertip',
        text: 'A girl’s finger bone was smaller than a fingernail. Its DNA revealed a new branch of the human family, the Denisovans, named after this cave.',
        next: 'See the fragment',
        source: { credit: 'Meyer et al. (2012)', url: 'https://doi.org/10.1126/science.1224344' },
    },
    {
        place: 'Denisova Cave · Bone fragment',
        title: 'Which group did she belong to?',
        text: 'Researchers sifted through more than 2,000 bone fragments. This one belonged to another girl. Her DNA pointed to both groups. How could that be?',
        next: 'Reveal her family',
        source: { credit: 'Brown et al. (2016)', url: 'https://www.nature.com/articles/srep23559' },
    },
    {
        place: 'About 90,000 years ago',
        title: 'Meet Denny',
        text: 'Denny had a Neandertal mother and a Denisovan father. The toe and finger bones gave scientists DNA to compare with hers. Neither bone identifies one of her parents.',
        next: 'Explore the family tree',
        source: dennyStudy,
    },
];
// Original sketches, deliberately distinct from the scanned fossils in the atlas.
const finds = [
    {
        id: 'toe', label: 'Toe bone',
        edge: 'M25 23Q33 12 40 21Q43 24 50 25Q62 26 60 39L55 52Q49 63 51 81L53 100Q55 107 63 113Q72 123 62 131Q53 135 44 132Q40 129 29 135Q14 134 16 120Q17 112 26 101Q32 92 30 64Q27 53 21 44Q16 32 25 23Z',
        detail: 'M23 41Q29 35 36 39T55 40M41 43Q46 48 49 46M36 53Q43 78 34 101M50 99L57 116M22 120Q33 110 39 119Q49 127 59 122',
    },
    {
        id: 'finger', label: 'Finger bone',
        edge: 'M16 91L24 85L26 61L31 51L33 40Q43 28 52 38Q66 47 63 57L56 67L55 84L62 95L57 111L48 109L44 115L39 111L30 116L22 104Z',
        detail: 'M33 55Q49 44 57 54L52 66M49 68L43 94M28 69L24 90M21 98Q35 90 41 101L46 97L58 100',
    },
    {
        id: 'fragment', label: 'Fragment',
        edge: 'M17 103L26 79L25 69L32 66L34 39L44 20L47 25L54 11L63 23L62 46L55 60L57 76L50 90L52 98L40 121L38 135L29 130L24 136L22 121L14 115Z',
        detail: 'M48 28L52 44L43 67L41 85L25 119M26 84L31 98L35 88M53 64L48 73L49 82M46 102L37 116L34 132',
    },
];
function sketch(find) {
    const id = 'bone-' + find.id;
    return svg('svg', { viewBox: '0 0 80 150', 'aria-hidden': 'true' }, svg('defs', {}, svg('linearGradient', { id, x1: 0, y1: 0, x2: 1, y2: 0.25 }, svg('stop', { offset: 0, 'stop-color': '#af7951' }), svg('stop', { offset: 0.27, 'stop-color': '#ffedc3' }), svg('stop', { offset: 0.62, 'stop-color': '#d7ac79' }), svg('stop', { offset: 1, 'stop-color': '#734627' })), svg('pattern', { id: id + '-grain', width: 11, height: 13, patternUnits: 'userSpaceOnUse' }, svg('path', { d: 'M1 3l2 -2M7 10l2 -4M3 12l2 -3M6 4l1 -1', stroke: '#774521', opacity: .45 }))), svg('path', { d: find.edge, fill: 'url(#' + id + ')', stroke: '#efd5ac', 'stroke-width': .8 }), svg('path', { d: find.edge, fill: 'url(#' + id + '-grain)' }), svg('path', { d: find.detail, stroke: '#7c4927', opacity: .7, fill: 'none', 'stroke-width': 1.3 }));
}
function cave(enter) {
    const pin = el('button', { class: 'denny-pin', type: 'button', 'aria-label': 'Enter Denisova Cave', onclick: enter }, el('span', {}, 'Denisova Cave'));
    const { canvas, recenter } = caveGlobe(pin);
    return el('div', { class: 'denny-cave' }, el('div', { class: 'denny-globe' }, canvas, pin), el('div', { class: 'denny-hint' }, 'Drag to spin the globe', el('button', { type: 'button', onclick: recenter }, 'Recenter')));
}
function family() {
    const branch = (x, end, colour) => svg('path', { d: `M${x} 4 C${x} 68 ${end} 32 ${end} 94`, stroke: colour, 'stroke-width': 5,
        fill: 'none', 'stroke-linecap': 'round', pathLength: 1 });
    return el('div', { class: 'denny-family' }, el('div', { class: 'denny-parents' }, el('div', {}, 'Mother', el('strong', {}, 'Neandertal')), el('div', {}, 'Father', el('strong', {}, 'Denisovan'))), svg('svg', { viewBox: '0 0 320 100', 'aria-hidden': 'true' }, branch(80, 156, '#ffbf69'), branch(240, 164, '#d2b5ff')), el('strong', {}, 'Denny'));
}
export function showDenny(view, params) {
    const story = el('article', { class: 'denny' });
    const visual = el('div', { class: 'denny-visual' });
    const copy = el('div', { class: 'denny-copy', 'aria-live': 'polite', 'aria-atomic': 'true' });
    const controls = el('div', { class: 'denny-actions' });
    const credit = el('div', { class: 'denny-credit' });
    const evidence = el('details', { class: 'denny-evidence' }, el('summary', {}, 'How do we know which parent was which?'), el('p', {}, 'Across much of Denny’s DNA, one copy looked Neandertal and the other Denisovan. That pattern pointed to one parent from each group.'), el('p', {}, 'Another clue came from tiny rings of DNA in our cells. We inherit this mitochondrial DNA from our mothers. ', el('a', { href: 'https://www.nature.com/articles/srep23559' }, 'Denny’s matched the Neandertal branch.')), el('a', { href: '#/cell?path=mito&stop=3' }, 'Find these rings inside a cell →'));
    const specimens = finds.map((find, i) => el('button', {
        type: 'button', class: 'denny-find', 'data-find': find.id, onclick: () => { show(i + 2); },
    }, sketch(find), find.label));
    const tray = el('div', { class: 'denny-tray' }, el('div', { class: 'denny-finds', role: 'group', 'aria-label': 'Explore the three finds' }, specimens), el('p', {}, 'Tap a find to explore · Sketches vary in scale'));
    const back = el('button', { class: 'denny-back', type: 'button' }, '← Back');
    const next = el('button', { class: 'denny-next', type: 'button' });
    const tree = el('a', { class: 'denny-next', href: '#/humans?pair=neandertal_denisovan&view=time&age=90000' });
    function show(step) {
        const scene = scenes[step - 1];
        if (!scene)
            return;
        const last = step === scenes.length;
        remember('denny', step - 1, scenes.length, scene.title);
        story.dataset['step'] = String(step);
        if (step === 1)
            put(visual, cave(() => { show(2); next.focus(); }));
        else if (last)
            put(visual, family());
        else {
            if (!visual.contains(tray))
                put(visual, tray);
            specimens.forEach((button, i) => { button.setAttribute('aria-pressed', String(i + 2 === step)); });
        }
        put(copy, el('div', { class: 'denny-place' }, `${step} / ${scenes.length} · ${scene.place}`), el('h1', {}, scene.title), el('p', {}, scene.text));
        back.onclick = () => { show(step - 1); };
        next.onclick = () => { show(step + 1); };
        const advance = last ? tree : next;
        advance.textContent = scene.next + ' →';
        const active = document.activeElement;
        put(controls, step > 1 ? back : null, advance);
        if (active === next || active === back)
            (active === back && step > 1 ? back : advance).focus();
        put(credit, scene.source
            ? el('a', { href: scene.source.url }, 'Read the study · ' + scene.source.credit + ' ↗')
            : 'Modern coastlines from Natural Earth', last ? evidence : null);
        history.replaceState(null, '', '#/denny?step=' + String(step));
    }
    story.append(visual, el('div', { class: 'denny-content' }, copy, controls, credit));
    put(view, story);
    const step = Number(params.get('step'));
    show(Number.isInteger(step) && step > 0 && step <= scenes.length ? step : 1);
}
