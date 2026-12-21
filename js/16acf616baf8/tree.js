import { el, put } from "./ui.js";
import { encounter } from "./introgression.js";
import { svg } from "./draw.js";
import { portrait } from "./life.js";
import { childrenOf, dateAt, descendants, forks, label as nodeLabel, lineages, meeting, names, parentOf, species } from "./tree-model.js";
import { drawTree } from "./tree-scene.js";
import { proteinPanel } from "./tree-protein.js";
const short = {
    mouse: 'Mouse', zebrafish: 'Fish', pine: 'Pine', archaeon: 'Archaeon',
    human: 'Human', bonobo: 'Bonobo', fireant: 'Ant', honeybee: 'Bee', fly: 'Fly',
    monarch: 'Monarch', housespider: 'Spider', arabidopsis: 'Cress', yeast: 'Yeast', ecoli: 'E. coli',
};
function icon(path) {
    return svg('svg', { viewBox: '0 0 24 24', width: 21, height: 21, fill: 'none', stroke: 'currentColor',
        'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }, svg('path', { d: path }));
}
function control(label, path, action) {
    return el('button', { type: 'button', 'aria-label': label, title: label, onclick: action }, icon(path));
}
function sources() {
    return el('details', { class: 'tree-sources' }, el('summary', {}, 'How do we know when branches split?'), el('p', {}, 'Scientists compare matching DNA across many species to work out which branches belong together. They use clues such as fossils to estimate how quickly DNA has changed. Different genes tick at different rates. ', el('a', { href: '#/' }, 'Try the molecular clock →')), el('p', {}, 'Each fork shows one study’s estimate and range. Other studies can give different dates. We’ve spaced the stops evenly so you can visit each one. The shapes and lengths of the branches are for illustration.'), el('ol', {}, forks.map((f, i) => el('li', {}, el('a', { href: '#/tree?stop=' + String(i + 1) }, f.title), el('span', {}, f.range + ' years ago'), el('a', { href: f.url }, f.study + ' ↗')))));
}
export function showTree(view, q) {
    // Preserve links shared before the mammal and vertebrate forks were added.
    const old = Number(q.get('step'));
    const requested = q.has('stop') ? Number(q.get('stop')) :
        old <= 11 ? old + Math.min(1, Math.max(0, old - 1)) + Math.min(1, Math.max(0, old - 5)) : 0;
    let step = Number.isFinite(requested) && requested >= 0 && requested <= forks.length ? requested : 0;
    const first = species.find(s => s === q.get('a')), second = species.find(s => s === q.get('b'));
    let picked = first ? second && second !== first ? [first, second] : [first] : [];
    const pair = () => picked[0] && picked[1] ? meeting(picked[0], picked[1]) : 0;
    if (picked.length > 0)
        step = pair();
    const initialCamera = { yaw: 0, tilt: .32, zoom: 1 };
    const camera = { ...initialCamera };
    const tips = new Map();
    for (const id of species) {
        tips.set(id, el('button', { type: 'button', class: 'tree-tip', 'data-tip': id, 'aria-label': names[id], title: names[id],
            onclick: () => { select(id); } }, portrait(id), el('span', {}, names[id]), el('b', {}, short[id])));
    }
    const nodes = forks.map((fork, i) => {
        const label = fork.title + ' · ' + dateAt(i + 1);
        return el('button', { class: 'tree-node', type: 'button', 'data-fork': i + 1, 'aria-label': label,
            onclick: () => { go(i + 1); } }, el('span', {}, dateAt(i + 1)));
    });
    const canvas = el('canvas', { tabindex: 0, 'aria-label': '3D tree. Arrow keys turn and tilt. Plus and minus zoom. Home resets the view.' });
    const stage = el('div', { class: 'tree-stage' }, canvas, nodes, Array.from(tips.values()));
    const prompt = el('span', { 'aria-live': 'polite' });
    const clear = el('button', { type: 'button', class: 'tree-clear', onclick: () => { go(0); } }, 'Clear');
    const date = el('strong', { class: 'tree-date' }), count = el('span', { class: 'tree-count' });
    const story = el('section', { class: 'tree-story', 'aria-live': 'polite', 'aria-atomic': 'true' });
    const range = el('input', { type: 'range', min: 0, max: forks.length, step: .01, 'aria-label': 'Travel back in time' });
    const prev = control('Previous stop', 'M15 5l-7 7 7 7', () => { go(Math.ceil(step) - 1); });
    const next = control('Next stop', 'M9 5l7 7-7 7', () => { go(Math.floor(step) + 1); });
    const play = el('button', { type: 'button', class: 'tree-play', onclick: toggle });
    const chrom = el('a', { class: 'tree-chromosomes' }, 'Compare chromosomes →');
    const family = el('a', { class: 'tree-family', href: encounter }, 'How did Neandertal DNA reach us? →');
    const dna = el('a', { class: 'tree-dna', href: '#/life' }, 'Compare DNA →');
    const cells = el('a', { class: 'tree-cells', href: '#/cells' }, el('span', {}, 'Compare '), 'cells →');
    const walk = el('nav', { class: 'tree-walk', 'aria-label': 'Follow a branch' });
    const proteins = proteinPanel(id => { follow(id); }, () => { go(0); }, q.get('view') === 'protein');
    const orbit = el('div', { class: 'tree-orbit' }, el('span', {}, 'Drag to turn or tilt'), control('Rotate left', 'M4 11a8 8 0 1 1 3 7M4 5v6h6', () => { turn(-1); }), control('Reset view', 'M12 3v4m0 10v4M3 12h4m10 0h4M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0', resetView), control('Rotate right', 'M20 11a8 8 0 1 0-3 7M20 5v6h-6', () => { turn(1); }), control('Zoom out', 'M5 12h14', () => { zoom(1 / 1.18); }), control('Zoom in', 'M5 12h14M12 5v14', () => { zoom(1.18); }));
    const rail = el('div', { class: 'tree-rail' }, el('div', { class: 'tree-track' }, el('div', { class: 'tree-marks', 'aria-hidden': 'true' }, Array.from({ length: forks.length + 1 }, () => el('i'))), range), el('div', { class: 'tree-scale' }, el('span', {}, 'Today'), el('span', {}, '4.2 billion years ago')));
    put(view, el('article', { class: 'time-tree' }, el('header', {}, el('h1', {}, 'Tree of life'), el('div', { class: 'tree-links' }, el('button', { class: 'tree-jump', type: 'button', onclick: () => { proteins.root.scrollIntoView(); } }, 'Protein ↓'), cells), el('div', { class: 'tree-prompt' }, prompt, clear)), el('div', { class: 'tree-console' }, el('div', { class: 'tree-readout' }, date, count), el('div', { class: 'tree-transport' }, prev, play, next), rail), el('div', { class: 'tree-workspace' }, el('div', { class: 'tree-left' }, el('div', { class: 'tree-scene' }, stage, orbit), walk, el('div', { class: 'tree-lesson' }, story, dna, chrom, family)), proteins.root), sources()));
    let frame = 0, timer = 0, lastStory = '';
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    function draw() { drawTree(canvas, { camera, step, picked, target: pair(), tips, nodes }); }
    function turn(direction) { camera.yaw += direction * Math.PI / 8; draw(); }
    function resetView() { Object.assign(camera, initialCamera); draw(); }
    function zoom(factor) { camera.zoom = Math.max(.65, Math.min(2.6, camera.zoom * factor)); draw(); }
    function tilt(value) { camera.tilt = Math.max(.12, Math.min(.77, value)); draw(); }
    function follow(id) {
        if (typeof id === 'number') {
            go(id);
            return;
        }
        picked = [];
        select(id);
    }
    function traverse(id) {
        const link = (to, prefix = '') => el('button', { type: 'button', 'data-follow': to, onclick: () => { follow(to); } }, prefix + nodeLabel(to));
        if (id === undefined) {
            put(walk, el('span', {}, 'Start with'), link('human'), link('pine'), link(forks.length));
            return;
        }
        const older = parentOf(id);
        put(walk, older !== undefined ? el('div', {}, el('span', {}, 'Older'), link(older, '↓ ')) : null, typeof id === 'number' ? el('div', {}, el('span', {}, 'Younger'), childrenOf(id).map(child => link(child, '↑ '))) :
            el('div', {}, el('span', {}, 'Or pick a second species on the tree')));
    }
    function save() {
        const params = new URLSearchParams();
        if (picked[0])
            params.set('a', picked[0]);
        if (picked[1])
            params.set('b', picked[1]);
        if (picked.length === 0 && step > 0)
            params.set('stop', String(step));
        history.replaceState(null, '', '#/tree' + (params.size > 0 ? '?' + params.toString() : ''));
    }
    function explain() {
        const stop = Math.floor(step), travelling = step !== stop, key = [stop, travelling, ...picked].join('/');
        if (lastStory === key)
            return;
        lastStory = key;
        const fork = forks[stop - 1];
        const [a, b] = picked;
        // At a fork, compare a living representative from each branch.
        const examples = fork && !a ? childrenOf(stop).map(child => descendants(child)[0]) : [];
        const left = a ?? examples[0] ?? 'human';
        const right = b ?? examples[1] ?? (left === 'ecoli' || left === 'archaeon' ? 'human' : 'ecoli');
        family.hidden = !picked.includes('human');
        chrom.href = '#/chromosomes?a=' + left + '&b=' + right;
        cells.href = '#/cells?a=' + left + '&b=' + right;
        prompt.textContent = a ? b ? names[a] + ' + ' + names[b] : names[a] + ' · Choose a second species'
            : travelling ? 'Follow the lights back to the next fork.'
                : fork?.title ?? 'Tap a fork to explore it, or choose two species.';
        clear.hidden = !a && step === 0;
        clear.textContent = a ? 'Clear' : 'Reset';
        const relative = picked.find(s => s !== 'human' && s !== 'pine' && s !== 'archaeon');
        dna.href = relative ? '#/life?species=' + relative + '&gene=RPS3' : '#/life?gene=RPS3';
        dna.textContent = relative ? 'Compare ' + names[relative] + ' with humans →' : 'Compare DNA →';
        const focus = !travelling && stop > 0 ? stop : a;
        const group = picked.length > 0 ? picked : focus !== undefined ? descendants(focus) : species;
        traverse(focus);
        proteins.show(group);
        for (const [id, button] of tips) {
            button.setAttribute('aria-pressed', String(picked.includes(id)));
            button.classList.toggle('muted', group.length > 1 && !group.includes(id));
        }
        const older = forks[stop];
        if (travelling && older) {
            put(story, el('h2', {}, 'Between two forks'), el('p', {}, 'Each moving light follows one ancestral branch. At the next fork, two lights will become one.'), el('button', { type: 'button', class: 'tree-skip', onclick: () => { go(stop + 1); } }, 'Jump to ' + dateAt(stop + 1) + ' →'));
        }
        else if (fork) {
            put(story, el('h2', {}, fork.title), el('p', {}, fork.story), el('a', { href: fork.url }, 'Estimated ' + fork.range + ' years ago · ' + fork.study + ' ↗'));
        }
        else {
            put(story, el('h2', {}, a ? names[a] : 'Fourteen species, one family tree'), el('p', {}, a ? 'Follow the gold path down to an older ancestor, or tap another species to find where the two paths meet.'
                : 'The blue plane marks one moment in time. Each glowing dot on it is one ancestral branch. Watch two dots merge at a gold fork. Each stop has equal space, even when the time between stops varies.'));
        }
    }
    function update(paint = true) {
        const when = dateAt(step), branches = lineages(step);
        date.textContent = when;
        count.textContent = branches === 1 ? '1 ancestral branch' : String(branches) + ' branches';
        range.value = String(step);
        range.setAttribute('aria-valuetext', when + ', ' + count.textContent);
        rail.style.setProperty('--progress', String(step / forks.length * 100) + '%');
        prev.disabled = step === 0;
        next.disabled = step === forks.length;
        nodes.forEach((node, i) => { node.setAttribute('aria-pressed', String(step === i + 1)); });
        explain();
        if (paint)
            draw();
    }
    function labelPlay(running) {
        const label = running ? 'Pause' : step === forks.length ? 'Replay' : 'Travel back';
        put(play, icon(running ? 'M8 5v14m8-14v14' : 'M6 4l13 8-13 8z'), label);
    }
    function pause() {
        cancelAnimationFrame(frame);
        clearTimeout(timer);
        frame = 0;
        timer = 0;
        step = Math.round(step * 100) / 100;
        labelPlay(false);
    }
    function go(value, persist = true) {
        picked = [];
        step = value;
        pause();
        update();
        if (persist)
            save();
    }
    function select(id) {
        picked = picked.includes(id) ? picked.filter(s => s !== id) : picked.length === 1 ? [...picked, id] : [id];
        step = pair();
        pause();
        update();
        save();
    }
    // Ease between forks, then hold the date still so the story can be read.
    function advance() {
        const from = step, to = Math.floor(from) + 1;
        const start = performance.now();
        function animate(now) {
            const t = reduced.matches ? 1 : Math.max(0, Math.min(1, (now - start) / 1600));
            step = t === 1 ? to : from + (to - from) * (t * t * (3 - 2 * t));
            update();
            if (t < 1)
                frame = requestAnimationFrame(animate);
            else {
                save();
                if (step === forks.length)
                    pause();
                else
                    timer = window.setTimeout(advance, 4200);
            }
        }
        frame = requestAnimationFrame(animate);
    }
    function toggle() {
        if (frame !== 0 || timer !== 0) {
            pause();
            update();
            save();
            return;
        }
        if (step === forks.length)
            step = 0;
        picked = [];
        update();
        save();
        labelPlay(true);
        advance();
    }
    range.oninput = () => { go(range.valueAsNumber, false); };
    range.onchange = () => {
        const nearest = Math.round(step);
        if (Math.abs(step - nearest) < .14)
            go(nearest);
        else
            save();
    };
    range.onkeydown = event => {
        const direction = ['ArrowRight', 'ArrowUp'].includes(event.key) ? 1 : ['ArrowLeft', 'ArrowDown'].includes(event.key) ? -1 : 0;
        if (direction !== 0) {
            event.preventDefault();
            (direction > 0 ? next : prev).click();
        }
    };
    canvas.onkeydown = event => {
        const keys = {
            ArrowLeft: () => { turn(-1); }, ArrowRight: () => { turn(1); },
            ArrowUp: () => { tilt(camera.tilt + .08); }, ArrowDown: () => { tilt(camera.tilt - .08); },
            '+': () => { zoom(1.18); }, '=': () => { zoom(1.18); }, '-': () => { zoom(1 / 1.18); }, Home: resetView,
        };
        const action = keys[event.key];
        if (action) {
            event.preventDefault();
            action();
        }
    };
    canvas.addEventListener('wheel', event => {
        if (event.ctrlKey || event.metaKey)
            return;
        event.preventDefault();
        zoom(Math.exp(-event.deltaY * .0018));
    }, { passive: false });
    const pointers = new Map();
    canvas.onpointerdown = event => {
        if (event.button !== 0)
            return;
        canvas.setPointerCapture(event.pointerId);
        pointers.set(event.pointerId, event);
    };
    canvas.onpointermove = event => {
        const previous = pointers.get(event.pointerId);
        if (!previous)
            return;
        const peer = Array.from(pointers.values()).find(p => p.pointerId !== event.pointerId);
        pointers.set(event.pointerId, event);
        if (peer) {
            const distance = (p) => Math.hypot(peer.clientX - p.clientX, peer.clientY - p.clientY);
            zoom(distance(event) / Math.max(1, distance(previous)));
        }
        else {
            camera.yaw += 5 * (event.clientX - previous.clientX) / stage.clientWidth;
            tilt(camera.tilt + 1.4 * (event.clientY - previous.clientY) / stage.clientHeight);
        }
    };
    canvas.onlostpointercapture = e => { pointers.delete(e.pointerId); };
    const resize = new ResizeObserver(draw);
    resize.observe(stage);
    update(false); // The initial ResizeObserver notification draws the tree.
    labelPlay(false);
    return () => { pause(); resize.disconnect(); proteins.dispose(); };
}
