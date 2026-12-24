// An observation game using the same two casts and camera as Human family.
import { cast, samples } from "./fossil-view.js";
import { asset, el, put } from "./ui.js";
const people = ['human', 'neandertal'];
const names = [samples.human.label, samples.neandertal.label];
// Guide curves just outside the visible edges in the 90° profile, in the
// camera's 250 mm square field. Never show these at other viewing angles.
const clues = [
    {
        question: 'Whose brow sticks out farther?', options: names, answer: 1,
        lead: 'Look above the Neandertal’s eyes.',
        reveal: 'The bone juts out like a little ledge. Run a finger over your own eyebrow. You have a ridge there too.',
        human: 'M83 -46 Q102 -17 102 -9 Q102 -1 97 5',
        neandertal: 'M76 -49 Q96 -39 101 -32 Q106 -26 101 -10 Q99 -4 92 -1',
    },
    {
        question: 'Which cast is missing its row of upper teeth?', options: names, answer: 0,
        lead: 'Look below the nose on Cro-Magnon 1.',
        reveal: 'The teeth are missing from this cast. When you spot a difference, it’s worth asking what survived.',
        human: 'M49 69 Q60 74 79 74 L108 73',
        neandertal: 'M53 83 Q61 91 76 89 L100 94 Q115 94 119 87',
    },
    {
        question: 'Does a bump at the back always mean Neandertal?', options: ['Yes', 'No'], answer: 1,
        lead: 'A bump alone can’t tell us.',
        reveal: 'This bulge has a name, the “occipital bun”. Some early members of our own species had one too.',
        human: 'M-100 -16 Q-118 30 -100 47',
        neandertal: 'M-108 -20 Q-120 24 -96 38',
    },
];
function outline() {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '-125 -125 250 250');
    svg.setAttribute('aria-hidden', 'true');
    svg.append(document.createElementNS(ns, 'path'));
    return svg;
}
export function skullStory(params) {
    let step = Math.max(0, clues.findIndex((_, i) => params.get('clue') === String(i + 1)));
    let yaw = 46, frame = 0;
    const title = el('h1', { id: 'skull-question' });
    const count = el('span');
    const ticks = clues.map(() => el('i'));
    const pair = el('div', { class: 'skull-pair' });
    const hint = el('span', { role: 'status' }, 'Loading 3D scans…');
    const range = el('input', { type: 'range', min: 0, max: 90, value: yaw, 'aria-label': 'Turn both skulls from front to profile', disabled: true });
    const turn = el('label', { class: 'skull-turn' }, 'Front', range, 'Profile');
    const answers = el('div', { class: 'skull-answers', role: 'group', 'aria-labelledby': title.id });
    const reveal = el('div', { class: 'skull-reveal', hidden: true });
    const story = el('section', { class: 'skull-story', 'aria-labelledby': title.id, 'data-scans': 'loading' }, el('div', { 'aria-live': 'polite', 'aria-atomic': 'true' }, el('div', { class: 'skull-counter' }, count, el('span', { 'aria-hidden': 'true' }, ticks)), title), el('div', { class: 'skull-hint' }, hint, el('span', {}, 'Same scale')), pair, turn, answers, reveal, credits());
    const views = new Map();
    function draw(next) {
        yaw = Math.max(0, Math.min(90, next));
        range.value = String(Math.round(yaw));
        range.setAttribute('aria-valuetext', yaw === 0 ? 'Front' : yaw === 90 ? 'Profile' : range.value + ' degrees');
        pair.classList.toggle('in-profile', yaw === 90 && reveal.hidden === false);
        for (const render of views.values())
            render(yaw, 0, 250);
    }
    const models = people.map(id => {
        const s = samples[id], guide = outline(), layer = el('div', { class: 'skull-layer' });
        pair.append(el('figure', {}, el('div', { class: 'skull-model' }, el('img', { src: asset('fossils/' + s.file + '.webp'), alt: s.name + ' cast scan', draggable: 'false' }), layer, guide), el('figcaption', {}, s.label, id === 'human' ? ' (us)' : '', el('small', {}, s.name))));
        cast(id, layer, render => {
            if (render)
                views.set(id, render);
            else
                views.delete(id);
            // Both must move together. If either scan is unavailable, keep both
            // still renders usable for the entire story, including the reveals.
            if (views.size === people.length) {
                story.dataset['scans'] = 'ready';
                range.disabled = false;
                turn.hidden = false;
                hint.textContent = '↔  Drag either skull to turn both';
                draw(yaw);
            }
            else if (!render) {
                story.dataset['scans'] = 'static';
                range.disabled = true;
                turn.hidden = true;
                hint.textContent = 'Still views of the scans';
            }
        });
        return { id, guide };
    });
    function rotate(to) {
        cancelAnimationFrame(frame);
        if (range.disabled || matchMedia('(prefers-reduced-motion: reduce)').matches) {
            draw(to);
            return;
        }
        const from = yaw, start = performance.now();
        function animate(now) {
            if (!story.isConnected)
                return;
            const t = Math.max(0, Math.min(1, (now - start) / 520));
            draw(t === 1 ? to : from + (to - from) * t * t * (3 - 2 * t));
            if (t < 1)
                frame = requestAnimationFrame(animate);
        }
        frame = requestAnimationFrame(animate);
    }
    range.oninput = () => { cancelAnimationFrame(frame); draw(range.valueAsNumber); };
    let dragStart = 0;
    pair.onpointerdown = e => {
        if (range.disabled || !e.isPrimary || e.button !== 0)
            return;
        cancelAnimationFrame(frame);
        pair.setPointerCapture(e.pointerId);
        dragStart = yaw - e.clientX * 220 / pair.clientWidth;
    };
    pair.onpointermove = e => {
        if (pair.hasPointerCapture(e.pointerId))
            draw(dragStart + e.clientX * 220 / pair.clientWidth);
    };
    function ask(move) {
        const clue = clues[step] ?? clues[0];
        pair.classList.remove('in-profile');
        title.textContent = clue.question;
        count.textContent = 'Clue ' + String(step + 1) + ' of ' + String(clues.length);
        ticks.forEach((tick, i) => tick.classList.toggle('filled', i <= step));
        for (const { id, guide } of models)
            guide.firstElementChild?.setAttribute('d', clue[id]);
        const buttons = clue.options.map((label, i) => el('button', { type: 'button', onclick: () => { answer(i); } }, label));
        put(answers, buttons);
        reveal.hidden = true;
        answers.hidden = false;
        if (move) {
            params.set('clue', String(step + 1));
            history.replaceState(null, '', '#/skulls?' + params.toString());
            rotate(46);
            buttons[0]?.focus({ preventScroll: true });
        }
    }
    function answer(choice) {
        const clue = clues[step] ?? clues[0];
        const last = step === clues.length - 1;
        const again = el('button', { class: 'skull-restart', type: 'button', onclick: () => {
                if (last)
                    step = 0;
                ask(true);
            } }, last ? 'Start over' : 'Try again');
        const next = last
            ? el('a', { class: 'skull-next', href: '#/humans?view=anatomy' }, 'Explore the skulls →')
            : el('button', { class: 'skull-next', type: 'button', onclick: () => { step++; ask(true); } }, 'Next clue →');
        answers.hidden = true;
        reveal.hidden = false;
        put(reveal, el('p', { id: 'skull-discovery' }, el('strong', {}, choice === clue.answer ? 'Exactly. ' : '', clue.lead), ' ', clue.reveal), el('div', {}, again, next));
        next.setAttribute('aria-describedby', 'skull-discovery');
        next.focus({ preventScroll: true });
        rotate(90);
    }
    ask(false);
    return story;
}
function credits() {
    return el('details', { class: 'skull-credits' }, el('summary', {}, 'About these two people and the scans'), el('p', {}, 'Cro-Magnon 1 belonged to our species, Homo sapiens. Both people lived in what is now France. Each skull shows one individual. The glowing lines are guides to the shapes of these casts.'), el('p', {}, 'Scans of ', el('a', { href: samples.human.url }, samples.human.name), ' and ', el('a', { href: samples.neandertal.url }, samples.neandertal.name), ' by the University of Liège, Service de biologie du comportement (', el('a', { href: 'https://creativecommons.org/licenses/by/4.0/' }, 'CC BY 4.0'), '), repacked, aligned and scaled for comparison. ', el('a', { href: asset('fossils/sources.txt') }, 'Methods and sources')), el('p', {}, 'Read about ', el('a', { href: 'https://humanorigins.si.edu/evidence/human-fossils/species/homo-neanderthalensis' }, 'Neandertal brows'), ' and ', el('a', { href: 'https://pubmed.ncbi.nlm.nih.gov/17097133/' }, 'the occipital bun'), '.'));
}
