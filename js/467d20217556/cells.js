import { cells, cellSources, explainCell } from "./cell-model.js";
import { drawCell, featureAt } from "./cell-scene.js";
import { portrait } from "./draw.js";
import { showRibosomes } from "./ribosome.js";
import { names, species } from "./tree-model.js";
import { el, put } from "./ui.js";
const features = ['dna', 'ribosomes', 'energy', 'boundary'];
const topics = {
    dna: ['DNA', 'Where does a cell keep its DNA?', 'Follow the gold DNA. Can you spot a purple nucleus around it?'],
    ribosomes: ['Ribosomes', 'How do cells make proteins?', 'Look for the glowing dots. Every species here uses ribosomes, and each has a version of the same protein, uS3.'],
    energy: ['Energy', 'How does a cell power its work?', 'Look for the glowing compartments or the bright rim. Both can hold machinery that helps a cell capture energy.'],
    boundary: ['Boundary', 'What holds a cell together?', 'Every cell here has a membrane that controls what can pass through. Some have extra layers of protection.'],
};
const groups = {
    animal: 'Animal', plant: 'Plant', yeast: 'Fungus', bacterium: 'Bacterium', archaeon: 'Archaeon',
};
const presets = [
    ['human', 'ecoli', 'Human + E. coli'], ['pine', 'archaeon', 'Pine + archaeon'],
    ['ecoli', 'archaeon', 'Bacterium + archaeon'], ['yeast', 'human', 'Yeast + human'],
];
export function showCells(view, q) {
    const requested = (key) => species.find(id => id === q.get(key));
    const a = requested('a') ?? 'human', b = requested('b');
    let pair = [a, b && b !== a ? b : a === 'ecoli' ? 'human' : 'ecoli'];
    if (q.get('zoom') === 'ribosome' || q.get('zoom') === 'protein')
        return showRibosomes(view, q, pair);
    let feature = features.find(f => f === q.get('feature')) ?? 'dna';
    const camera = { yaw: 0, tilt: 0 };
    const chrom = el('a', {}, 'Compare chromosomes →');
    const title = el('h1'), hint = el('p'), meet = el('a', {}, 'Find their shared ancestor →');
    const zoom = el('a', { class: 'cell-zoom' }, 'Zoom into ribosomes →');
    const tabs = features.map(f => el('button', { type: 'button', 'data-feature': f,
        onclick: () => { feature = f; update(); } }, topics[f][0]));
    const shortcuts = presets.map(([left, right, label]) => el('button', { type: 'button',
        onclick: () => { pair = [left, right]; update(); } }, label));
    function turn(dx, dy) {
        camera.yaw += dx;
        camera.tilt = Math.min(1.4, Math.max(-1.4, camera.tilt + dy));
        draw();
    }
    function reset() { camera.yaw = 0; camera.tilt = 0; draw(); }
    function panel(index) {
        const select = el('select', { 'aria-label': index === 0 ? 'First species' : 'Second species' }, species.map(id => el('option', { value: id }, id === 'monarch' ? 'Monarch' : names[id])));
        select.onchange = () => {
            const id = species.find(s => s === select.value);
            if (!id)
                return;
            const other = index === 0 ? 1 : 0;
            if (pair[other] === id)
                pair[other] = pair[index];
            pair[index] = id;
            update();
        };
        const art = el('span', { class: 'cell-art' }), kind = el('strong', { class: 'cell-kind' });
        const group = el('span'), example = el('span', { class: 'cell-example' });
        const canvas = el('canvas', { tabindex: 0 });
        const label = el('h2'), explanation = el('p', { class: 'cell-explanation' });
        const protein = el('a', { class: 'cell-protein' }, 'Read DNA & protein →');
        const detail = el('p', { class: 'cell-detail' });
        const root = el('section', { class: 'cell-side' }, el('div', { class: 'cell-choose' }, art, select), el('div', { class: 'cell-type' }, kind, group), example, canvas, el('div', { class: 'cell-observation', 'aria-live': 'polite' }, label, explanation), protein, detail);
        let spots = [];
        let start;
        canvas.onpointerdown = e => {
            if (!e.isPrimary || e.button !== 0)
                return;
            canvas.setPointerCapture(e.pointerId);
            start = { x: e.clientX, y: e.clientY, moved: false };
        };
        canvas.onpointermove = e => {
            if (!start || !canvas.hasPointerCapture(e.pointerId))
                return;
            const dx = e.clientX - start.x, dy = e.clientY - start.y;
            if (!start.moved && Math.hypot(dx, dy) < 4)
                return;
            start = { x: e.clientX, y: e.clientY, moved: true };
            turn(dx * .014, dy * .014);
        };
        canvas.onpointerup = e => {
            if (!start || !canvas.hasPointerCapture(e.pointerId))
                return;
            if (!start.moved) {
                const rect = canvas.getBoundingClientRect();
                const hit = featureAt(spots, e.clientX - rect.left, e.clientY - rect.top);
                if (hit === 'ribosomes' && feature === hit)
                    zoom.click();
                else if (hit) {
                    feature = hit;
                    update();
                }
            }
            start = undefined;
        };
        canvas.onlostpointercapture = () => { start = undefined; };
        canvas.onkeydown = e => {
            if (e.key === 'Home')
                reset();
            else if (e.key === 'ArrowLeft')
                turn(-.2, 0);
            else if (e.key === 'ArrowRight')
                turn(.2, 0);
            else if (e.key === 'ArrowUp')
                turn(0, -.2);
            else if (e.key === 'ArrowDown')
                turn(0, .2);
            else
                return;
            e.preventDefault();
        };
        return {
            root, canvas,
            render() { spots = drawCell(canvas, pair[index], feature, camera); },
            describe() {
                const id = pair[index], sample = cells[id];
                const hasNucleus = sample.kind !== 'bacterium' && sample.kind !== 'archaeon';
                select.value = id;
                put(art, portrait(id));
                kind.textContent = hasNucleus ? 'Eukaryote' : 'Prokaryote';
                group.textContent = groups[sample.kind];
                example.textContent = sample.example;
                label.textContent = feature === 'dna' ? hasNucleus ? 'Inside a nucleus' : 'No nucleus'
                    : feature === 'ribosomes' ? 'Ribosomes'
                        : feature === 'energy' ? !hasNucleus ? 'Cell membrane' : sample.kind === 'plant' ? 'Chloroplasts & mitochondria' : 'Mitochondria'
                            : sample.kind === 'animal' ? 'Cell membrane' : 'Extra layers';
                explanation.textContent = explainCell(id, feature);
                detail.textContent = sample.detail;
                protein.href = '#/tree?a=' + id + '&view=protein';
                canvas.setAttribute('aria-label', names[id] + ', ' + sample.example + '. ' + label.textContent +
                    '. Arrow keys turn both models. Home resets the view.');
            },
        };
    }
    const sides = [panel(0), panel(1)];
    put(view, el('article', { class: 'cell-lab' }, el('header', {}, el('div', { class: 'cell-kicker' }, 'Compare cells'), title, hint), el('div', { class: 'cell-tabs', role: 'group', 'aria-label': 'Highlight a cell feature' }, tabs), zoom, el('div', { class: 'cell-instructions' }, 'Drag either cell to turn both. Tap a part to explore.', el('button', { type: 'button', onclick: reset }, 'Reset view')), el('div', { class: 'cell-pair' }, sides.map(s => s.root)), el('p', { class: 'cell-scale' }, 'Each model is enlarged separately. Their sizes on screen can’t tell you which cell is bigger.'), el('div', { class: 'cell-follow' }, meet, chrom, el('a', { href: '#/cell?path=explore' }, 'Step inside a human cell →')), el('div', { class: 'cell-presets' }, el('h2', {}, 'Try another pair'), shortcuts), el('p', { class: 'cell-guide' }, 'Animals, plants and fungi are eukaryotes. Their cells typically have a nucleus. Bacteria and archaea are two distinct groups. Both are called prokaryotes because their cells lack a nucleus.'), el('details', { class: 'cell-notes' }, el('summary', {}, 'About these models and sources'), el('p', {}, 'Each model represents one kind of cell from a species. We enlarged each cell separately and simplified its shape, contents and colours. The gold thread shows the main DNA. The DNA and protein links lead to published sequences.'), cellSources.map(s => el('a', { href: s.url }, s.label + ' ↗')))));
    function draw() { for (const side of sides)
        side.render(); }
    function update(save = true) {
        const params = 'a=' + pair[0] + '&b=' + pair[1];
        if (save)
            history.replaceState(null, '', '#/cells?' + params + (feature === 'dna' ? '' : '&feature=' + feature));
        chrom.href = '#/chromosomes?' + params;
        meet.href = '#/tree?' + params;
        zoom.hidden = feature !== 'ribosomes';
        zoom.href = '#/cells?' + params + '&zoom=ribosome';
        title.textContent = topics[feature][1];
        hint.textContent = topics[feature][2];
        tabs.forEach((tab, i) => { tab.setAttribute('aria-pressed', String(features[i] === feature)); });
        shortcuts.forEach((button, i) => { button.setAttribute('aria-pressed', String(presets[i]?.[0] === pair[0] && presets[i][1] === pair[1])); });
        for (const side of sides)
            side.describe();
        draw();
    }
    const observer = new ResizeObserver(draw);
    for (const side of sides)
        observer.observe(side.canvas);
    update(false);
    return () => { observer.disconnect(); };
}
