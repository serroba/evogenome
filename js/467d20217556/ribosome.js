import { AMINO } from "./genetics.js";
import { portrait } from "./draw.js";
import { compareSites, modelLink, readModels } from "./ribosome-model.js";
import { exposed, molecularCanvas, project, scaleFor } from "./ribosome-scene.js";
import { loadSharedProtein } from "./shared-protein.js";
import { names, species } from "./tree-model.js";
import { asset, el, put } from "./ui.js";
const sides = [0, 1];
const pairQuery = (pair) => 'a=' + pair[0] + '&b=' + pair[1];
const backLink = (pair) => '#/cells?' + pairQuery(pair) + '&feature=ribosomes';
const control = (text, action, label = text) => el('button', { type: 'button', onclick: action, 'aria-label': label }, text);
export async function loadRibosomes(abort) {
    async function read(file) {
        const response = await fetch(asset(file), { signal: abort.signal });
        if (!response.ok)
            throw new Error('Missing reference');
        return response.json();
    }
    const [data, raw] = await Promise.all([loadSharedProtein(), read('proteins/ribosome.json')]);
    return { models: readModels(raw, data), shared: data.shared };
}
export function showRibosomes(view, q, pair) {
    const abort = new AbortController();
    let dispose;
    window.scrollTo(0, 0);
    put(view, el('p', { class: 'ribo-loading', role: 'status' }, 'Opening both ribosomes…'));
    void loadRibosomes(abort).then(({ models, shared }) => {
        if (!abort.signal.aborted)
            dispose = mount(view, q, pair, models, shared);
    }).catch(() => {
        if (!abort.signal.aborted)
            put(view, el('p', { class: 'ribo-loading', role: 'alert' }, 'The 3D references could not load. ', el('a', { href: backLink(pair) }, 'Return to cells')));
    });
    return () => { abort.abort(); dispose?.(); };
}
function mount(view, q, pair, models, shared) {
    let protein = q.get('zoom') === 'protein';
    const pose = (detail = protein) => ({ yaw: detail ? -.77 : .5, tilt: detail ? -.3 : .25, zoom: 1, detail: Number(detail) });
    const camera = pose();
    let sites = [], frame = 0, settling = 0;
    let site;
    const model = (i) => models[pair[i]];
    const back = el('a', { class: 'ribo-back' }, '← Cells');
    const tree = el('a', {}, 'Tree of life →');
    const title = el('h1'), summary = el('p'), notes = el('div', { class: 'ribo-notes' });
    const whole = control('Ribosome', () => { changeLevel(false); });
    const detail = control('uS3 protein', () => { changeLevel(true); });
    const enter = control('Zoom into uS3 →', () => { changeLevel(true); });
    const reset = control('Reset', resetCamera, 'Reset both views');
    const minus = control('−', () => { magnify(.8); }, 'Zoom out');
    const plus = control('+', () => { magnify(1.25); }, 'Zoom in');
    const zoom = el('output');
    const bar = el('span', { class: 'ribo-rule' });
    const units = el('span');
    const ruler = el('div', { class: 'ribo-ruler', title: 'One nanometre is a billionth of a metre' }, bar, units);
    const legend = el('div', { class: 'ribo-legend' });
    const fact = el('p', { class: 'ribo-fact', 'aria-live': 'polite' });
    const occluded = el('p', { class: 'ribo-behind' }, 'A dashed ring marks a hidden spot. Turn the models to see it.');
    const different = control('Next difference', () => { step(s => !s.same); });
    const same = control('Next match', () => { step(s => s.same); });
    const all = control('Shared by all 14', () => { step(s => s.universal); });
    const compare = el('div', { class: 'ribo-compare' }, fact, el('div', { class: 'ribo-actions' }, different, same, all));
    const into = el('div', { class: 'ribo-enter' }, enter);
    const panels = sides.map(i => {
        const select = el('select', { 'aria-label': i === 0 ? 'First species' : 'Second species' }, species.map(id => el('option', { value: id }, id === 'monarch' ? 'Monarch' : names[id])));
        select.onchange = () => {
            const id = species.find(s => s === select.value);
            if (!id)
                return;
            const other = i === 0 ? 1 : 0;
            if (pair[other] === id)
                pair[other] = pair[i];
            pair[i] = id;
            choosePair(site.column);
            draw();
            save();
        };
        const art = el('span', { class: 'ribo-art' }), source = el('a', { class: 'ribo-source' });
        const canvas = el('canvas', { tabindex: 0 });
        const scene = molecularCanvas(canvas);
        const letter = el('div', { class: 'ribo-letter' });
        const panel = el('section', { class: 'ribo-panel' }, el('div', { class: 'ribo-choice' }, art, select), source, canvas, letter);
        gestures(canvas, turn, magnify, resetCamera, (x, y) => {
            if (!protein) {
                changeLevel(true);
                return;
            }
            const point = scene.pick(x, y);
            const hit = sites.find(s => s.indices[i] === point);
            if (hit)
                inspect(hit);
            else if (point >= 0)
                fact.textContent = 'This grey stretch has no paired position in the two models. Try a green or coral stretch.';
        });
        return { panel, scene, canvas, select, art, source, letter };
    });
    const lab = el('article', { class: 'ribo-lab' }, el('nav', { 'aria-label': 'Explore the pair' }, back, el('div', { class: 'ribo-level' }, whole, detail), tree), el('header', {}, title, summary), el('div', { class: 'ribo-toolbar' }, legend, el('div', { class: 'ribo-camera' }, ruler, minus, zoom, plus, reset)), el('div', { class: 'ribo-pair' }, panels.map(p => p.panel)), into, compare, occluded, el('p', { class: 'ribo-hint' }, 'Drag either model to turn both. Pinch to zoom. Both use the same scale.'), el('details', {}, el('summary', {}, 'Where do these shapes and colours come from?'), notes, el('p', {}, 'Amino acids are the building blocks of a protein. The tube follows one point per amino acid. The surrounding ribosome is a simplified outline. We keep uS3 and the gold rings visible through other parts of the model. The scale bar shows nanometres (nm). One nanometre is a billionth of a metre.'), el('p', {}, 'We translate the DNA for each species and line up the protein letters with human uS3, as on the tree. Counts include only positions we can pair and locate in both views. Gaps and missing ends are left out. Alignment is less certain for distant relatives.'), el('p', {}, 'A colour change tells you the amino acids differ. It cannot tell you whether a change affects the shape or the job of the protein.'), el('a', { href: asset('proteins/sources.txt') }, 'Structure credits and processing notes ↗')));
    put(view, lab);
    function save() {
        history.replaceState(null, '', '#/cells?' + pairQuery(pair) + '&zoom=' + (protein ? 'protein&site=' + String(site.column + 1) : 'ribosome'));
    }
    function draw(moving = false) {
        const canvas = panels[0]?.canvas;
        if (!canvas || !lab.isConnected)
            return;
        const projections = sides.map(i => project(model(i), camera, site.indices[i]));
        const scale = scaleFor(projections, canvas.clientWidth, canvas.clientHeight, camera.zoom);
        const length = scale > 7 ? .5 : scale > 2.3 ? 1 : scale > 1 ? 2 : 5;
        bar.style.width = String(10 * length * scale) + 'px';
        units.textContent = String(length) + ' nm';
        let hiddenSpot = false;
        for (const i of sides) {
            const p = projections[i];
            if (p && panels[i]?.scene.paint(p, model(i), sites, i, site.indices[i], camera, scale, moving) === true)
                hiddenSpot = true;
        }
        occluded.hidden = !hiddenSpot;
        zoom.textContent = String(Math.round(camera.zoom * 10) / 10) + '×';
        minus.disabled = camera.zoom <= .7;
        plus.disabled = camera.zoom >= 3;
    }
    function renderMotion() {
        cancelAnimationFrame(frame);
        camera.detail = Number(protein);
        frame = requestAnimationFrame(() => { draw(true); });
        clearTimeout(settling);
        settling = window.setTimeout(() => { draw(); }, 125);
    }
    function turn(x, y) {
        camera.yaw += x;
        camera.tilt = Math.min(1.55, Math.max(-1.55, camera.tilt + y));
        renderMotion();
    }
    function magnify(factor) {
        camera.zoom = Math.min(3, Math.max(.7, camera.zoom * factor));
        renderMotion();
    }
    function resetCamera() {
        cancelAnimationFrame(frame);
        clearTimeout(settling);
        Object.assign(camera, pose());
        draw();
    }
    function changeLevel(next) {
        if (next === protein)
            return;
        cancelAnimationFrame(frame);
        clearTimeout(settling);
        protein = next;
        const start = performance.now(), from = camera.detail, initial = camera.zoom;
        const { yaw, tilt } = camera, target = pose();
        const spin = Math.atan2(Math.sin(target.yaw - yaw), Math.cos(target.yaw - yaw));
        const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 780;
        describe();
        save();
        function animate(now) {
            const t = duration === 0 ? 1 : Math.min(1, Math.max(0, (now - start) / duration));
            const eased = t * t * (3 - 2 * t);
            camera.detail = from + (Number(next) - from) * eased;
            camera.yaw = yaw + spin * eased;
            camera.tilt = tilt + (target.tilt - tilt) * eased;
            camera.zoom = initial + (1 - initial) * eased;
            draw(t < 1);
            if (t < 1)
                frame = requestAnimationFrame(animate);
        }
        animate(start);
    }
    function step(test) {
        const hit = sites.find(s => s.column > site.column && test(s)) ?? sites.find(test);
        if (hit)
            inspect(hit);
    }
    function inspect(next) {
        site = next;
        showLetters();
        save();
        draw();
    }
    function showLetters() {
        for (const i of sides) {
            const panel = panels[i], triplet = model(i).row.aligned[site.column];
            if (!panel || triplet?.b == null)
                continue;
            const aa = AMINO[triplet.bb]?.[1] ?? triplet.bb;
            panel.letter.hidden = !protein;
            put(panel.letter, el('span', {}, 'Amino acid ' + String(1 + (triplet.b - 1) / 3)), el('div', {}, el('code', {}, triplet.right), ' → ', el('strong', {}, aa)));
            panel.canvas.setAttribute('aria-label', names[pair[i]] + (protein ? ', uS3, ' + aa : ', ribosome') +
                '. Arrow keys rotate both views. Plus and minus zoom. Home resets.');
        }
        const codon = (i) => model(i).row.aligned[site.column]?.right;
        const match = site.universal ? 'All 14 species have this amino acid here.' : 'Both species have the same amino acid here.';
        fact.textContent = !site.same ? 'At the gold rings, different DNA letters spell different amino acids.'
            : match + (codon(0) === codon(1) ? ' The two DNA spellings match too.' : ' These two DNA spellings differ.');
    }
    function describe() {
        whole.setAttribute('aria-pressed', String(!protein));
        detail.setAttribute('aria-pressed', String(protein));
        compare.hidden = !protein;
        into.hidden = protein;
        const changes = sites.filter(s => !s.same).length;
        different.disabled = changes === 0;
        title.textContent = protein ? 'One protein, two species' : 'Inside the ribosome';
        summary.textContent = protein ? changes === 0 ?
            'Every paired amino acid matches here. Try a more distant relative to find differences.' :
            'Amino acids differ at ' + String(changes) + ' of ' + String(sites.length) + ' paired positions. Tap a chain to see the DNA behind it.'
            : 'Ribosomes build proteins. The gold piece is uS3, a protein that helps the ribosome read its instructions.';
        put(legend, protein ? [el('span', { class: 'match' }, 'Same'), el('span', { class: 'diff' }, 'Different'),
            el('span', { class: 'gap' }, 'Unpaired')] : [el('span', { class: 'gold' }, 'uS3 protein'), el('span', { class: 'gap' }, 'Rest of ribosome')]);
        showLetters();
    }
    function choosePair(column) {
        sites = compareSites(model(0), model(1), shared);
        const traces = sides.map(i => project(model(i), pose(true), 0).trace);
        const visible = (s) => !s.same && sides.every(i => exposed(traces[i] ?? [], s.indices[i]));
        const first = sites.find(s => s.column === column) ??
            sites.find(s => s.column >= 155 && visible(s)) ?? sites.find(visible) ??
            sites.find(s => !s.same) ?? sites.find(s => s.column === 179) ?? sites[0];
        if (!first)
            throw new Error('No matching positions');
        site = first;
        back.href = backLink(pair);
        tree.href = '#/tree?' + pairQuery(pair);
        put(notes);
        for (const i of sides) {
            const p = panels[i], id = pair[i], m = model(i);
            if (!p)
                continue;
            p.select.value = id;
            put(p.art, portrait(id));
            p.source.href = modelLink(m);
            p.source.textContent = m.evidence === 'template' ? m.origin + ' template ↗' :
                m.evidence === 'prediction' ? 'AlphaFold prediction ↗' : 'Measured · ' + m.code + ' ↗';
            const about = m.evidence === 'template' ? 'The sequence comes from this species. It is shown on the ' + m.origin.toLowerCase() + ' structure.' :
                m.evidence === 'prediction' ? 'The uS3 shape is a prediction from AlphaFold DB (Google DeepMind and EMBL-EBI, CC BY 4.0). We omitted its low-confidence tail. Placement in the ribosome is approximate.' :
                    'The pictured section matches the measured chain in this species.';
            notes.append(el('p', {}, el('strong', {}, names[id] + '. '), about, ' ', el('a', { href: modelLink(m) }, m.code + ' · chain ' + m.shape.chain + ' ↗'), ' · ', el('a', { href: 'https://www.ncbi.nlm.nih.gov/protein/' + m.row.gene.protein }, m.row.gene.protein + ' ↗'), id === 'archaeon' ? el('a', { href: 'https://www.rcsb.org/structure/4V4N' }, ' · Ribosome context ↗') : null));
        }
        describe();
    }
    choosePair(Number(q.get('site')) - 1);
    // The first observer notification paints both panels together at their final size.
    const observer = new ResizeObserver(() => { draw(); });
    panels.forEach(p => { observer.observe(p.canvas); });
    return () => { observer.disconnect(); cancelAnimationFrame(frame); clearTimeout(settling); };
}
// One camera for both panels, including a two-finger zoom on either one.
export function gestures(canvas, turn, zoom, reset, pick) {
    const pointers = new Map();
    let dragged = false;
    const gap = () => {
        const [a, b] = pointers.values();
        return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    };
    canvas.onpointerdown = e => {
        if (e.button !== 0)
            return;
        canvas.setPointerCapture(e.pointerId);
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        dragged = pointers.size > 1;
    };
    canvas.onpointermove = e => {
        const p = pointers.get(e.pointerId);
        if (!p)
            return;
        const dx = e.clientX - p.x, dy = e.clientY - p.y;
        if (!dragged && Math.hypot(dx, dy) < 4)
            return;
        const old = gap();
        dragged = true;
        p.x = e.clientX;
        p.y = e.clientY;
        if (pointers.size === 1)
            turn(dx * .012, dy * .012);
        else if (old > 0)
            zoom(gap() / old);
    };
    canvas.onpointerup = e => {
        if (!pointers.delete(e.pointerId) || dragged)
            return;
        const box = canvas.getBoundingClientRect();
        pick(e.clientX - box.left, e.clientY - box.top);
    };
    canvas.onlostpointercapture = e => { pointers.delete(e.pointerId); };
    canvas.onkeydown = e => {
        switch (e.key) {
            case 'ArrowLeft':
                turn(-.18, 0);
                break;
            case 'ArrowRight':
                turn(.18, 0);
                break;
            case 'ArrowUp':
                turn(0, -.18);
                break;
            case 'ArrowDown':
                turn(0, .18);
                break;
            case '+':
            case '=':
                zoom(1.25);
                break;
            case '-':
                zoom(.8);
                break;
            case 'Home':
                reset();
                break;
            default: return;
        }
        e.preventDefault();
    };
}
