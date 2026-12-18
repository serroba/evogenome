// Drift at one DNA position. The dots count copies, never whole people.
import { random } from "./changing.js";
import { svg } from "./draw.js";
import { el, put } from "./ui.js";
const steps = 40;
const sizes = [20, 200];
// Neutral Wright–Fisher sampling with replacement. Both populations start at
// 50% A and use separate draws with no exchange of copies between groups.
export function driftHistories(run) {
    const draw = random(run * 48271);
    return sizes.map(size => {
        let count = size / 2;
        const history = [count];
        for (let step = 1; step <= steps; step++) {
            const chance = count / size;
            count = 0;
            for (let i = 0; i < size; i++)
                if (draw() < chance)
                    count++;
            history.push(count);
        }
        return history;
    });
}
function group(size, label, line) {
    const compact = size === sizes[0];
    const across = compact ? 10 : 20;
    const dots = Array.from({ length: size }, (_, i) => svg('circle', { cx: (i % across + .5) * 10, cy: (Math.floor(i / across) + .5) * 10, r: 3.7 }));
    const count = el('span', { class: 'drift-count' });
    const portion = el('strong');
    const block = el('div', { class: line }, el('div', { class: 'drift-key' }, label), portion, count, el('div', { class: 'drift-dots' }, svg('svg', { viewBox: `0 0 ${across * 10} ${size / across * 10}`, 'aria-hidden': 'true' }, ...dots)));
    const trace = svg('path', { class: line, 'vector-effect': 'non-scaling-stroke' });
    const point = svg('circle', { class: line, r: 4 });
    function update(values, step) {
        const a = values[step] ?? 0;
        portion.textContent = String(a * 100 / size) + '%';
        count.textContent = `${a} of ${size} are A`;
        dots.forEach((dot, i) => dot.classList.toggle('filled', i < a));
        trace.setAttribute('d', 'M' + values.map((n, i) => `${i / steps * 100},${100 - n / size * 100}`).join(' L'));
        point.setAttribute('cx', String(step / steps * 100) + '%');
        point.setAttribute('cy', String(100 - a / size * 100) + '%');
        return a === 0 || a === size ? (a === 0 ? 'A' : 'G') + ' disappeared from the ' + label.toLowerCase() + '. ' : '';
    }
    return { block, trace, point, update, count };
}
export function showVariation(view) {
    let run = 1, histories = driftHistories(run);
    const small = group(sizes[0], 'Small group', 'drift-small');
    const large = group(sizes[1], 'Large group', 'drift-large');
    const time = el('input', { type: 'range', min: 0, max: steps, value: 12, 'aria-label': 'Generation' });
    const generation = el('strong');
    const caption = el('div', { class: 'drift-caption', 'aria-live': 'polite' });
    const cursor = svg('line', { y1: 0, y2: '100%', stroke: '#fdf4dd', 'stroke-width': 1.5 });
    const chart = el('div', { class: 'drift-chart', role: 'img' }, el('span', {}, '100%'), el('span', {}, '50%'), el('span', {}, '0%'), svg('svg', { 'aria-hidden': 'true' }, ...['0%', '50%', '100%'].map(y => svg('line', { x2: '100%', y1: y, y2: y, stroke: '#50706a' })), svg('svg', { viewBox: '0 0 100 100', preserveAspectRatio: 'none' }, small.trace, large.trace), cursor, small.point, large.point));
    function update() {
        const step = time.valueAsNumber;
        const result = small.update(histories[0] ?? [], step) + large.update(histories[1] ?? [], step);
        const x = String(step / steps * 100) + '%';
        cursor.setAttribute('x1', x);
        cursor.setAttribute('x2', x);
        generation.textContent = 'Generation ' + String(step);
        const counts = `Small group, ${small.count.textContent}. Large group, ${large.count.textContent}.`;
        chart.setAttribute('aria-label', 'Share of A over 40 generations. ' + generation.textContent + '. ' + counts);
        time.setAttribute('aria-valuetext', generation.textContent + '. ' + counts);
        caption.textContent = step === 0 ? 'Both groups begin with equal shares. Move forward to see which copies get passed on.'
            : result ? result + 'It can’t come back in this simulation. In nature, a new mutation or a newcomer could bring it back.'
                : run === 1 ? 'Each generation inherits a random mix. One copy counts for ten times as much in the smaller group. Try another run at the same generation.'
                    : 'The same number of generations can give different results. How common a letter is today can’t tell us its age on its own.';
    }
    time.oninput = update;
    const rerun = el('button', { type: 'button', class: 'drift-run', onclick: () => {
            histories = driftHistories(++run);
            if (time.valueAsNumber === 0)
                time.value = '12';
            update();
        } }, 'Try another run');
    put(view, el('article', { class: 'variation' }, el('div', { class: 'drift-intro' }, el('span', {}, 'Simulation · Genetic drift'), el('h1', {}, 'Can a DNA letter disappear by chance?'), el('p', {}, 'At one spot in DNA, half the copies start with A and half with G. Neither letter gives an advantage. Watch the share of A over time.')), el('div', { class: 'drift-scene' }, el('div', { class: 'drift-groups' }, small.block, large.block), el('div', { class: 'drift-legend' }, '●  A copies     ○  G copies'), chart, el('div', { class: 'drift-time' }, time, el('div', {}, el('span', {}, 'Start'), generation, el('span', {}, '40'))), rerun), el('div', { class: 'drift-notes' }, caption, el('details', {}, el('summary', {}, 'How does this work?'), el('p', {}, 'Each dot is one DNA copy. Ten people with two copies each give us 20 dots. A hundred people give us 200. We count every copy in each simulated group. In real studies, researchers often estimate the share from a sample.'), el('p', {}, 'Each new copy comes from a random draw among the previous generation’s copies. The same copy can be picked many times or missed entirely. This is the Wright–Fisher model, with no migration, mutation or selection.'), el('p', {}, 'These random shifts are called genetic drift. They tend to be stronger in small populations. The same amount of time can give very different results, so a letter’s share alone can’t tell us its age.'), el('a', { href: 'https://www.genome.gov/genetics-glossary/Genetic-Drift' }, 'Genetic drift explained by NHGRI ↗')), el('a', { class: 'drift-clock', href: '#/' }, 'Explore the DNA clock →'))));
    update();
}
