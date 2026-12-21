import { cells } from "./cell-model.js";
import { drawCell } from "./cell-scene.js";
import { portrait } from "./draw.js";
import { gestures, loadRibosomes } from "./ribosome.js";
import { modelLink } from "./ribosome-model.js";
import { molecularCanvas, project, scaleFor } from "./ribosome-scene.js";
import { following, reading, stops, trail } from "./trail-model.js";
import { ancestry, helix } from "./trail-scene.js";
import { names, species } from "./tree-model.js";
import { el, put } from "./ui.js";
const sides = [0, 1];
const button = (text, action, name = text) => el('button', { type: 'button', onclick: action, 'aria-label': name }, text);
const choices = species.filter((id) => id !== 'human');
function companionName(id) {
    if (id === 'yeast')
        return 'a fungus';
    if (id === 'ecoli')
        return names[id];
    if (id === 'arabidopsis')
        return 'thale cress';
    return 'a ' + names[id].toLowerCase();
}
export function showTrail(view, q) {
    const abort = new AbortController();
    let dispose;
    window.scrollTo(0, 0);
    put(view, el('p', { class: 'ribo-loading', role: 'status' }, 'Opening the journey…'));
    void loadRibosomes(abort)
        .then(data => {
        if (!abort.signal.aborted)
            dispose = mount(view, q, data);
    })
        .catch(() => {
        if (!abort.signal.aborted)
            put(view, el('p', { role: 'alert' }, 'Unable to load the journey. ', el('a', { href: '#/tree' }, 'Open the tree of life')));
    });
    return () => {
        abort.abort();
        dispose?.();
    };
}
function mount(view, q, data) {
    let other = choices.find(s => s === q.get('species')) ?? 'yeast';
    let path = trail(data.models, data.shared, other);
    let site = path.sites.find(s => s.column === Number(q.get('site')) - 1) ?? path.opening;
    let step = stops.findIndex((_, i) => i + 1 === Number(q.get('step')));
    if (step < 0)
        step = 0;
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const camera = { yaw: 0, tilt: 0, zoom: 1, detail: 0 };
    let frame = 0, timer = 0, playing = false, time = 0;
    const select = el('select', { 'aria-label': 'Travel with another species' }, choices.map(id => el('option', { value: id }, names[id])));
    select.value = other;
    const play = button('Play', () => {
        if (playing)
            pause();
        else {
            if (step === 5) {
                site = path.opening;
                visit(0);
            }
            playing = true;
            schedule();
        }
    });
    const chapters = stops.map((name, i) => button(name, () => {
        pause();
        visit(i);
    }, 'Stop ' + String(i + 1) + ' · ' + name));
    const headline = el('h1'), copy = el('p'), hint = el('span'), link = el('a');
    const chrom = el('a', { class: 'trail-chromosomes' }, 'Compare chromosomes →');
    const sky = el('canvas', { tabindex: 0, 'aria-label': 'Two branches of the family tree. Drag or use arrow keys to rotate.' });
    const tips = sides.map(() => el('div', { class: 'trail-tip' }));
    const date = el('div', { class: 'trail-date' });
    const orbit = el('div', { class: 'trail-orbit' }, sky, tips, date);
    const panels = sides.map(i => {
        const canvas = el('canvas', { tabindex: 0 });
        const scene = molecularCanvas(canvas);
        const label = el('div', { class: 'trail-label' }), legend = el('div', { class: 'trail-legend' });
        const panel = el('section', {}, label, canvas, legend);
        gestures(canvas, turn, zoom, reset, (x, y) => {
            pause();
            if (step < 4) {
                visit(step + 1);
                return;
            }
            const point = scene.pick(x, y);
            const hit = step === 4
                ? path.sites.find(s => s.indices[i] === point)
                : path.sites.find(s => reading(path.pair[i], s.column).position ===
                    reading(path.pair[i], site.column).position +
                        Math.round((x - canvas.clientWidth / 2) / (panels[i]?.spacing ?? 1) / 3));
            if (hit)
                inspect(hit);
        });
        return { panel, canvas, scene, label, legend, spacing: 1 };
    });
    gestures(sky, turn, zoom, reset, () => {
        pause();
        visit(step + 1);
    });
    const pair = el('div', { class: 'trail-pair' }, panels.map(p => p.panel));
    const controls = el('div', { class: 'trail-camera' }, button('−', () => {
        zoom(0.8);
    }, 'Zoom out'), button('Reset', reset, 'Reset view'), button('+', () => {
        zoom(1.25);
    }, 'Zoom in'));
    const stage = el('div', { class: 'trail-stage' }, orbit, pair);
    const back = button('← Back', () => {
        pause();
        visit(step - 1);
    });
    const next = button('', () => {
        pause();
        if (step === 5)
            site = path.opening;
        visit(step === 5 ? 0 : step + 1);
    });
    next.className = 'trail-next';
    const groups = [
        button('Same DNA', () => {
            inspect(following(path.matches, site));
        }),
        button('New spelling', () => {
            inspect(following(path.spellings, site));
        }),
        button('New building block', () => {
            inspect(following(path.changes, site));
        }),
    ];
    const examples = el('div', { class: 'trail-examples' }, groups);
    const evidence = el('div');
    const article = el('article', { class: 'trail' }, el('header', {}, el('div', {}, el('strong', {}, 'Human'), ' × ', select), play), el('nav', { 'aria-label': 'Journey stops' }, chapters), el('div', { class: 'trail-story', 'aria-live': 'polite' }, headline, copy), stage, examples, el('div', { class: 'trail-tools' }, hint, controls), el('div', { class: 'trail-actions' }, back, next), el('div', { class: 'trail-more' }, link, chrom, el('details', {}, el('summary', {}, 'How do we know?'), evidence)));
    put(view, article);
    function save() {
        const params = new URLSearchParams({ species: other, step: String(step + 1), site: String(site.column + 1) });
        history.replaceState(null, '', '#/trail?' + params.toString());
    }
    function pause() {
        clearTimeout(timer);
        playing = false;
        const label = step === 5 ? 'Replay' : 'Play';
        play.textContent = '▶ ' + label;
        play.setAttribute('aria-label', label + ' journey');
    }
    function schedule() {
        if (!playing || step === 5) {
            pause();
            return;
        }
        play.textContent = 'Ⅱ Pause';
        play.setAttribute('aria-label', 'Pause journey');
        timer = window.setTimeout(() => {
            visit(step + 1);
        }, step === 0 ? 5000 : 9500);
    }
    function hide() {
        if (document.hidden)
            pause();
    }
    function pose() {
        camera.yaw = step === 3 ? 0.5 : step === 4 ? 0.65 : step === 5 ? 0.28 : 0;
        camera.tilt = step === 3 ? 0.25 : 0;
        camera.zoom = 1;
        camera.detail = Number(step === 4);
        time = Number(step === 1);
    }
    function reset() {
        pause();
        cancelAnimationFrame(frame);
        pose();
        draw();
    }
    function turn(dx, dy) {
        stopMotion();
        camera.yaw += dx;
        camera.tilt = Math.max(-1.4, Math.min(1.4, camera.tilt + dy));
        draw();
    }
    function zoom(factor) {
        stopMotion();
        camera.zoom = Math.max(0.7, Math.min(step < 2 ? 1.24 : 2.6, camera.zoom * factor));
        draw();
    }
    function stopMotion() {
        pause();
        cancelAnimationFrame(frame);
        camera.detail = Number(step === 4);
        time = Number(step === 1);
    }
    function draw(moving = false) {
        if (step < 2) {
            ancestry(sky, time, camera, tips);
            date.style.opacity = String(Math.max(0, (time - 0.7) / 0.3));
            return;
        }
        const first = panels[0]?.canvas;
        if (!first || first.clientWidth === 0)
            return;
        const projections = step === 3 || step === 4 ? sides.map(i => project(path.pair[i], camera, site.indices[i])) : [];
        const scale = projections.length > 0 ? scaleFor(projections, first.clientWidth, first.clientHeight, camera.zoom) : 1;
        panels.forEach((p, i) => {
            const side = i === 0 ? 0 : 1, model = path.pair[side], canvas = p.canvas;
            const projection = projections[i];
            canvas.style.transform = '';
            if (projection)
                p.scene.paint(projection, model, path.sites, side, site.indices[side], camera, scale, moving);
            else if (step === 2) {
                const spots = drawCell(canvas, i === 0 ? 'human' : other, 'ribosomes', camera);
                const dot = spots.find(s => s.feature === 'ribosomes');
                canvas.style.transformOrigin = 'center';
                canvas.style.transform = 'scale(' + String(camera.zoom) + ')';
                if (dot)
                    canvas.dataset['dot'] = String(dot.x) + 'px ' + String(dot.y) + 'px';
            }
            else {
                const start = reading(model, site.column).start;
                p.spacing = helix(canvas, model.row.gene.dna, start, reading(path.pair[side === 0 ? 1 : 0], site.column).codon, camera);
            }
        });
    }
    function describe() {
        const a = reading(path.pair[0], site.column), b = reading(path.pair[1], site.column);
        const id = other, fork = path.fork, match = a.codon === b.codon;
        const count = String(path.matches.length) + ' of ' + String(path.sites.length);
        const dnaTitle = match
            ? 'Three letters in common'
            : site.same
                ? 'Two spellings, one building block'
                : 'A different building block';
        const dnaCopy = match
            ? 'Both genes spell ' +
                a.block +
                ' with ' +
                a.codon +
                '. Across the parts of uS3 shown here, ' +
                count +
                ' paired groups of three letters match exactly.'
            : site.same
                ? a.codon + ' and ' + b.codon + ' both spell ' + a.block + '. A DNA change can leave the protein unchanged at this spot.'
                : a.codon +
                    ' spells ' +
                    a.block +
                    ' in us. Here ' +
                    b.codon +
                    ' spells ' +
                    b.block +
                    ' in ' +
                    names[id] +
                    '. The difference reaches the protein itself.';
        const stories = [
            [
                'You and ' + companionName(id),
                id === 'yeast'
                    ? 'Baker’s yeast is a single-celled fungus. What could you and the tiny organism that makes bread rise still share?'
                    : 'Follow two living species back to a shared ancestor. Then look inside their cells for a piece of DNA they have in common.',
            ],
            [
                'Where our branches meet',
                id === 'yeast'
                    ? 'Our paths meet before the first animals and fungi. Changes in many genes, together with fossil ages, put the split roughly ' +
                        fork.range +
                        ' years ago.'
                    : fork.story + ' Scientists put this split at ' + fork.range + ' years ago.',
            ],
            [
                'Back to living cells',
                'Look for the tiny gold dots. They’re ribosomes, the machines that build proteins in both cells. Each reads a message copied from DNA.',
            ],
            [
                'One piece of the machine',
                'The gold thread is a protein called uS3. It helps the ribosome read the message. Both species inherited a version of this protein.',
            ],
            [
                'A chain of building blocks',
                'A protein is a folded chain of amino acids. Green marks matching building blocks and coral marks differences. Follow the gold rings back to the DNA instructions.',
            ],
            [dnaTitle, dnaCopy],
        ];
        headline.textContent = stories[step]?.[0] ?? '';
        copy.textContent = stories[step]?.[1] ?? '';
        put(date, el('strong', {}, 'About ' + (fork.age >= 1000 ? String(fork.age / 1000) + ' billion' : String(fork.age) + ' million') + ' years ago'), el('span', {}, 'Shared ancestor'));
        hint.textContent =
            [
                'Drag to turn the tree',
                'Drag to turn the tree',
                'Tap a cell to zoom in',
                'Drag to turn both models',
                'Tap a chain to pick a spot',
                'Tap a triplet or turn both strands',
            ][step] ?? '';
        if (step === 4 && path.changes.length === 0)
            copy.textContent = 'All paired building blocks match here. The gold rings mark one of them. Could the DNA still differ?';
        examples.hidden = step !== 5;
        groups.forEach((group, i) => {
            group.disabled = [path.matches, path.spellings, path.changes][i]?.length === 0;
            group.setAttribute('aria-pressed', String(i === (match ? 0 : site.same ? 1 : 2)));
        });
        const otherModel = path.pair[1];
        panels.forEach((p, i) => {
            const slug = i === 0 ? 'human' : id, read = i === 0 ? a : b, model = i === 0 ? path.pair[0] : otherModel;
            const provenance = model.evidence === 'template'
                ? model.origin + ' template'
                : model.evidence === 'prediction'
                    ? 'Predicted shape'
                    : 'Measured · ' + model.code;
            put(p.label, portrait(slug), names[slug]);
            if (step === 5) {
                put(p.legend, el('b', {}, [0, 1, 2].map(k => el('span', { class: a.codon[k] === b.codon[k] ? '' : 'changed' }, read.codon.charAt(k)))), ' → ' + read.block, el('small', {}, 'DNA ' + String(read.start) + '–' + String(read.start + 2)));
            }
            else
                put(p.legend, step === 2 ? cells[slug].example : step === 3 ? 'uS3' : read.block + ' · ' + String(read.position), el('small', {}, step === 2 ? 'Illustration' : provenance));
            p.canvas.setAttribute('aria-label', names[slug] + ' ' + (stops[step] ?? '') + '. Arrow keys rotate both models. Plus and minus zoom. Home resets.');
        });
        const pairQuery = '?a=human&b=' + id;
        chrom.href = '#/chromosomes' + pairQuery + '&gene=RPS3';
        chrom.hidden = step < 2;
        const group = otherModel.row.aligned[site.column]?.group ?? 1;
        link.href =
            step < 2
                ? '#/tree' + pairQuery
                : step === 5 && id !== 'pine' && id !== 'archaeon'
                    ? '#/life?species=' + id + '&gene=RPS3&group=' + String(group)
                    : '#/cells' +
                        pairQuery +
                        '&feature=ribosomes' +
                        (step >= 3 ? '&zoom=' + (step === 3 ? 'ribosome' : 'protein') + '&site=' + String(site.column + 1) : '');
        link.textContent =
            step < 2
                ? 'See the full tree →'
                : link.href.includes('#/life')
                    ? 'Compare three genes →'
                    : step === 2
                        ? 'Explore these cells →'
                        : 'Explore both 3D models →';
        put(evidence, el('p', {}, 'Over time, DNA changes on both branches. A molecular clock uses the number of changes and an estimated rate to infer how much time has passed. This date comes from a study of many genes. ', fork.study + ' · ', el('a', { href: fork.url }, fork.range + ' years ago ↗')), el('p', {}, 'We compare living species. A letter can change more than once. Matching letters today can’t tell us the exact DNA of their ancestor. We line up the proteins first, then compare the DNA for each paired building block that appears in both models.'), el('p', {}, 'The tree, cells and DNA shapes are illustrations at different scales. Each helix shows a coding strand and its complement. Numbers count from the start of the coding sequence. A dashed gold ring marks a spot behind the protein. ', id === 'pine' ? 'The pine sequence comes from its chloroplast. ' : ''), path.pair.map((m, i) => el('p', {}, el('strong', {}, names[i === 0 ? 'human' : id] + ' · '), el('a', {
            href: 'https://www.ncbi.nlm.nih.gov/' +
                (m.row.gene.transcript ? 'nuccore/' + m.row.gene.transcript : 'gene/' + m.row.gene.id),
        }, m.row.gene.name + ' DNA ↗'), ' · ', el('a', { href: modelLink(m) }, m.code + ' ↗'), m.evidence === 'prediction'
            ? ' · AlphaFold DB prediction (Google DeepMind and EMBL-EBI, CC BY 4.0), approximate placement.'
            : m.evidence === 'template'
                ? ' · Shown on the ' + m.origin + ' structure.'
                : ' · Measured structure.')));
    }
    function inspect(hit) {
        stopMotion();
        site = hit;
        describe();
        draw();
        save();
    }
    function visit(index, initial = false) {
        clearTimeout(timer);
        cancelAnimationFrame(frame);
        const before = step, prior = { ...camera };
        step = index;
        pose();
        const animate = !motion.matches && !initial;
        if (animate && before === 2 && step === 3) {
            for (const p of panels) {
                const snap = el('canvas', { width: p.canvas.width, height: p.canvas.height, class: 'trail-dive' });
                snap.getContext('2d')?.drawImage(p.canvas, 0, 0);
                snap.style.transformOrigin = p.canvas.dataset['dot'] ?? 'center';
                p.panel.append(snap);
                snap.animate([{ transform: 'scale(1)' }, { transform: 'scale(8)', opacity: 0 }], {
                    duration: 740,
                    easing: 'ease-in',
                }).onfinish = () => {
                    snap.remove();
                };
            }
        }
        orbit.hidden = step >= 2;
        pair.hidden = step < 2;
        article.dataset['stop'] = String(step + 1);
        chapters.forEach((chapter, i) => {
            chapter.setAttribute('aria-current', i === step ? 'step' : 'false');
        });
        tips.forEach((tip, i) => {
            const slug = i === 0 ? 'human' : other;
            put(tip, portrait(slug), el('strong', {}, names[slug]));
        });
        back.disabled = step === 0;
        next.textContent =
            [
                'Travel back in time →',
                'Enter the cells →',
                'Zoom into ribosomes →',
                'Follow the protein →',
                'Read the DNA →',
                'Start again ↻',
            ][step] ?? '';
        next.setAttribute('aria-label', next.textContent);
        describe();
        schedule();
        if (!initial)
            save();
        const molecular = (step === 3 && before === 4) || (step === 4 && before === 3);
        if (animate && (molecular || (step === 1 && before === 0))) {
            const target = { ...camera }, start = performance.now();
            const spin = Math.atan2(Math.sin(target.yaw - prior.yaw), Math.cos(target.yaw - prior.yaw));
            const tick = (now) => {
                const t = Math.max(0, Math.min(1, (now - start) / (molecular ? 1050 : 2400))), ease = t * t * (3 - 2 * t);
                camera.yaw = prior.yaw + spin * ease;
                for (const key of ['detail', 'tilt', 'zoom'])
                    camera[key] = prior[key] + (target[key] - prior[key]) * ease;
                time = ease;
                draw(t < 1);
                if (t < 1)
                    frame = requestAnimationFrame(tick);
            };
            tick(start);
        }
        else {
            draw();
            if (animate && step >= 2)
                panels.forEach(p => p.canvas.animate([
                    { opacity: 0, transform: 'scale(.35)' },
                    { opacity: 1, transform: 'scale(1)' },
                ], { duration: 840, easing: 'ease-out' }));
        }
    }
    select.onchange = () => {
        pause();
        other = choices.find(id => id === select.value) ?? 'yeast';
        path = trail(data.models, data.shared, other);
        site = path.sites.find(s => s.column === site.column) ?? path.opening;
        visit(step);
    };
    const observer = new ResizeObserver(() => {
        draw();
    });
    observer.observe(stage);
    document.addEventListener('visibilitychange', hide);
    visit(step, true);
    return () => {
        pause();
        cancelAnimationFrame(frame);
        observer.disconnect();
        document.removeEventListener('visibilitychange', hide);
    };
}
