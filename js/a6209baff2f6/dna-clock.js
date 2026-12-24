import { duration, estimate, historyOfCopies, interval } from "./clock-model.js";
import { drawCopies } from "./clock-helix.js";
import { el, fmt, put } from "./ui.js";
const titles = ['How does DNA tell time?', 'When did these copies share an ancestor?', 'Why is it only an estimate?'];
const prompts = [
    'Two family lines inherit the same stretch of DNA. Each gold dot marks a mutation, a letter that changed as DNA passed from parent to child.',
    'Scientists count new changes in families to find an average rate. Using that rate to estimate time is called a molecular clock. Try a faster rate.',
    'Run the same number of generations again. Even at the same average rate, changes happen by chance.',
];
const generations = (n) => fmt(n) + (n === 1 ? ' generation' : ' generations');
const differences = (n) => fmt(n) + (n === 1 ? ' difference' : ' differences');
const seed = 34;
const rates = [200, interval, 50];
// A reproducible first replay illustrates a different count at the same elapsed time.
const historyFor = (n) => historyOfCopies(seed + n * 2);
function background() {
    return el('details', { class: 'clock-notes' }, el('summary', {}, 'How do scientists set the clock?'), el('p', {}, 'Your genome is your full set of DNA instructions. Researchers can compare children’s DNA with their parents’ to count new letter changes, called mutations. The average number per letter per generation gives a rate.'), el('p', {}, 'One study of 78 Icelandic families found about 1.2 new changes per 100 million letters per generation. This simulation rounds that to one. In a million letters, that’s one change every 100 generations on average, for each copy.'), el('p', {}, 'We follow two copies of the same age. Each change hits a fresh position. We leave out mixing and natural selection. The helices are sketches, and the dots mark simulated differences along the stretch.'), el('p', {}, 'Real rates vary across DNA, families and species. Researchers also use dated ancient samples and fossils to check the timing. The shared ancestor of a stretch of DNA can be older than the separation of two populations.'), el('p', {}, el('a', { href: '#/change?step=5' }, 'Compare DNA differences across species →')), el('div', {}, el('a', { href: 'https://www.nature.com/articles/nature11396' }, 'Family study ↗'), el('a', { href: 'https://academic.oup.com/sysbio/article/66/1/e1/2670024' }, 'Clocks and ancient DNA ↗')));
}
/** All three questions use the same pair of copies and the same history until the visitor replays it. */
export function mountClock(root, params) {
    const initial = Number(params.get('generations') ?? '300');
    let elapsed = Number.isInteger(initial) && initial >= 0 && initial <= duration ? initial : 300;
    let step = params.get('clock') === 'estimate' ? 1 : params.get('clock') === 'repeat' ? 2 : 0;
    const requested = Number(params.get('run'));
    let run = Number.isSafeInteger(requested) && requested > 0 && requested < 1e8 ? requested : 0;
    let assumed = rates.find(n => String(n) === params.get('interval')) ?? interval;
    let events = historyFor(run), chosen;
    let frame = 0;
    const title = el('h1', { tabindex: '-1' }), lead = el('p', { class: 'clock-lead' });
    const steps = el('nav', { class: 'clock-steps', 'aria-label': 'Molecular clock' }, ['Watch DNA', 'Read the clock', 'Test it'].map((label, i) => el('button', { type: 'button',
        onclick: () => { go(i); } }, el('b', {}, String(i + 1)), label)));
    const canvas = el('canvas', { role: 'img' });
    const caption = el('div', { class: 'clock-caption', 'aria-live': 'polite' });
    const legend = el('span', { class: 'clock-dots' });
    const inspect = el('button', { type: 'button', class: 'clock-inspect', onclick: () => {
            pause();
            const i = chosen ? visible().indexOf(chosen) : -1;
            chosen = visible()[i + 1];
            redraw();
            save();
        } });
    const result = el('div', { class: 'clock-result', 'aria-live': 'polite' });
    const play = el('button', { type: 'button', class: 'clock-play' });
    const time = el('input', { type: 'range', min: 0, max: duration, step: 1, value: elapsed, 'aria-label': 'Generations since the shared copy' });
    const readout = el('output', { 'aria-live': 'off' });
    const track = el('div', { class: 'clock-scrub' }, play, el('div', {}, time, el('div', { class: 'clock-scale' }, el('span', {}, 'Shared copy'), el('span', {}, '1,000 generations'))), readout);
    const rate = el('div', { class: 'clock-rate', role: 'group', 'aria-label': 'Average generations per change in each copy' }, el('span', {}, 'One change per copy every'), rates.map(n => el('button', { type: 'button', 'data-interval': n, onclick: () => {
            assumed = n;
            redraw();
            save();
        } }, fmt(n))), el('span', {}, 'generations'));
    const rerun = el('button', { type: 'button', class: 'clock-rerun', onclick: () => {
            run++;
            events = historyFor(run);
            chosen = undefined;
            redraw();
            save();
        } }, 'Run again ↻');
    const next = el('button', { type: 'button', class: 'clock-next', onclick: () => { go(step + 1); } });
    const onwards = el('a', { class: 'clock-next', href: '#/variation' }, 'How do changes spread? →');
    const info = el('div', { class: 'clock-info' }, el('span', { class: 'clock-model-label' }, 'Simulation'), legend, inspect);
    const figure = el('div', { class: 'clock-figure' }, el('div', { class: 'copy-key', 'aria-hidden': 'true' }, el('span', {}, 'Copy A'), el('span', {}, 'Copy B')), canvas);
    put(root, el('section', { class: 'molecular' }, steps, title, lead, figure, info, caption, track, rate, result, el('div', { class: 'clock-actions' }, rerun, next, onwards), background()));
    function visible() { return events.filter(e => e.generation <= elapsed); }
    let points = [];
    function render() {
        const angle = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : elapsed * .009;
        points = drawCopies(canvas, angle, visible(), chosen);
    }
    function redraw(paint = true) {
        const shown = visible(), count = shown.length;
        if (paint)
            render();
        legend.textContent = differences(count) + ' in 1 million letters';
        const first = shown.filter(d => d.copy === 0).length;
        canvas.setAttribute('aria-label', 'Two DNA copies. ' + fmt(first) + ' changes on A, ' + fmt(count - first) + ' on B.');
        inspect.disabled = count === 0;
        inspect.textContent = !chosen ? 'Inspect a change' : chosen === shown.at(-1) ? 'Close detail' : 'Next change →';
        caption.hidden = !chosen;
        if (chosen)
            caption.textContent = 'Copy ' + (chosen.copy === 0 ? 'A' : 'B') + ' · Letter ' + fmt(chosen.position) +
                ' changed from ' + chosen.before + ' to ' + chosen.after + ' in generation ' + fmt(chosen.generation) + '.';
        if (step === 0) {
            time.value = String(elapsed);
            readout.value = generations(elapsed);
            time.setAttribute('aria-valuetext', generations(elapsed) + ', ' + differences(count));
            play.textContent = frame !== 0 ? 'Pause' : elapsed === duration ? 'Replay' : '▶ Play';
        }
        else if (step === 1) {
            for (const b of rate.querySelectorAll('button'))
                b.setAttribute('aria-pressed', String(b.dataset['interval'] === String(assumed)));
            const age = estimate(count, assumed);
            put(result, age === null ? 'No differences yet. Identical copies can still be generations apart.' : [
                el('strong', {}, 'About ' + generations(age)),
                el('span', {}, 'Both copies can change. Together they gain one difference every ' + fmt(assumed / 2)
                    + ' generations on average. ' + fmt(count) + ' × ' + fmt(assumed / 2) + ' = ' + fmt(age) + '.'),
                el('small', {}, 'At 25 years per generation, that’s about ' + fmt(age * 25) + ' years. The generation length is an assumption.'),
            ]);
        }
        else {
            const estimateNow = estimate(count, interval);
            const previous = run === 0 ? undefined : historyFor(run - 1).filter(event => event.generation <= elapsed).length;
            rerun.disabled = elapsed === 0;
            put(result, el('strong', {}, 'Time simulated · ' + generations(elapsed)), elapsed === 0 ? el('span', {}, 'At the start both copies are identical. Go back to Watch DNA and move time forward.') : [
                el('span', {}, previous === undefined ? 'This run had ' + differences(count) + '.' :
                    'Last run had ' + differences(previous) + '. This run had ' + differences(count) + '.'),
                el('span', {}, estimateNow === null ? 'Too few changes to date these copies.' :
                    'At the model’s original rate, we’d estimate ' + generations(estimateNow) + '.'),
                el('small', {}, 'One change per copy every 100 generations on average. Comparing more DNA helps smooth out chance variation.')
            ]);
        }
    }
    function save() {
        const q = new URLSearchParams();
        if (step !== 0)
            q.set('clock', step === 1 ? 'estimate' : 'repeat');
        if (elapsed !== 300)
            q.set('generations', String(elapsed));
        if (run > 0)
            q.set('run', String(run));
        if (assumed !== interval)
            q.set('interval', String(assumed));
        history.replaceState(null, '', '#/' + (q.size > 0 ? '?' + q.toString() : ''));
    }
    function pause() { cancelAnimationFrame(frame); frame = 0; }
    function go(i, initialLoad = false) {
        pause();
        step = i;
        chosen = undefined;
        for (const [j, item] of Array.from(steps.children).entries()) {
            if (i === j)
                item.setAttribute('aria-current', 'step');
            else
                item.removeAttribute('aria-current');
        }
        title.textContent = titles[i] ?? '';
        lead.textContent = prompts[i] ?? '';
        track.hidden = i !== 0;
        result.hidden = i === 0;
        rate.hidden = i !== 1;
        rerun.hidden = onwards.hidden = i !== 2;
        next.hidden = i === 2;
        next.textContent = i === 0 ? 'Read the molecular clock →' : 'Test the estimate →';
        // ResizeObserver delivers the initial size before paint. Drawing here too
        // would build both helices twice and force layout while mounting the page.
        redraw(!initialLoad);
        if (!initialLoad) {
            save();
            title.focus({ preventScroll: true });
            if (steps.getBoundingClientRect().top < 0)
                window.scrollTo(0, 0);
        }
    }
    canvas.onclick = event => {
        const nearest = points.map((p, i) => ({ i, d: Math.hypot(p.x - event.offsetX, p.y - event.offsetY) })).sort((a, b) => a.d - b.d)[0];
        if (!nearest || nearest.d > 26)
            return;
        pause();
        chosen = visible()[nearest.i];
        redraw();
        save();
    };
    time.oninput = () => { pause(); elapsed = time.valueAsNumber; chosen = undefined; redraw(); };
    time.onchange = save;
    play.onclick = () => {
        if (frame !== 0) {
            pause();
            redraw();
            save();
            return;
        }
        if (elapsed === duration)
            elapsed = 0;
        chosen = undefined;
        const start = performance.now(), from = elapsed;
        function tick(now) {
            elapsed = Math.min(duration, from + Math.floor(Math.max(0, now - start) / 12));
            frame = elapsed === duration ? 0 : requestAnimationFrame(tick);
            redraw();
            if (frame === 0)
                save();
        }
        frame = requestAnimationFrame(tick);
    };
    const resize = new ResizeObserver(render);
    resize.observe(canvas);
    go(step, true);
    return () => { pause(); resize.disconnect(); };
}
