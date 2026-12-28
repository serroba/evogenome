// "Which hormone came first?": oestrogen and testosterone traced back through the genes for their receptors.
// Every percentage and the tree are read from receptors.json; what the lancelet's receptors answer to comes from
// the studies linked beside it. Hand-written teaching text: NOT yet reviewed by a biologist.
import { parse } from './check.ts';
import { svg } from './draw.ts';
import { LOCKS, alike, around, familySchema, leaves, place, sideBySide, type Family, type Joint } from './hormones-model.ts';
import { asset, el, put, remember, type Child } from './ui.ts';

const BAKER = 'https://arxiv.org/abs/1901.09944', PARIS = 'https://doi.org/10.1186/1471-2148-8-219';
const study = (href: string, text: string): HTMLElement => el('a', { href }, text + ' ↗');
const METHOD = (): HTMLElement => el('a', { href: asset('hormone-sources.md') }, 'The proteins we compared, and how ↗');

type Hormone = 'oestrogen' | 'testosterone';
/** A round key for oestrogen and a square one for testosterone, so colour is never the only clue. */
const key = (h: Hormone, cx: number, cy: number, r = 15): SVGElement => h === 'oestrogen'
  ? svg('circle', { class: 'key ' + h, cx, cy, r })
  : svg('rect', { class: 'key ' + h, x: cx - r + 1, y: cy - r + 1, width: 2 * r - 2, height: 2 * r - 2, rx: 2 });

// ---------- 1: a message needs a reader ----------
function cell(): HTMLElement {
  const lock = (h: Hormone, x: number): SVGElement => svg('g', { class: 'lock ' + h },
    svg('path', { d: `M${x - 38} 172h76v54a12 12 0 0 1-12 12h-52a12 12 0 0 1-12-12z` }), key(h, x, 172, 17));
  const say = el('p', { class: 'horm-say', 'aria-live': 'polite' }, 'Send a message and see which lock it fits.');
  const art = svg('svg', { viewBox: '0 0 360 300', 'aria-hidden': 'true' },
    svg('ellipse', { class: 'cell', cx: 180, cy: 196, rx: 168, ry: 98 }),
    lock('oestrogen', 115), lock('testosterone', 245),
    svg('g', { class: 'sent oestrogen' }, key('oestrogen', 115, 40)),
    svg('g', { class: 'sent testosterone' }, key('testosterone', 245, 40)));
  const send = (h: Hormone): HTMLElement => el('button', { type: 'button', class: h, 'aria-pressed': 'false', onclick: (e) => {
    art.dataset['sent'] = h;
    for (const b of box.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b === e.currentTarget));
    put(say, h === 'oestrogen' ? 'Oestrogen fits its own lock. The cell reads the message and switches genes on.'
      : 'Testosterone fits a different lock, so the cell reads a different message.');
  } }, 'Send ' + h);
  const box = el('div', { class: 'horm-choices' }, send('oestrogen'), send('testosterone'));
  return el('div', { class: 'horm-cell' }, art, box, say);
}

// ---------- 2: two locks side by side ----------
function letters(family: Family): HTMLElement {
  const grid = el('div', { class: 'horm-letters', role: 'img' }), say = el('p', { class: 'horm-say', 'aria-live': 'polite' });
  const others = ['oestrogen', 'progesterone'] as const;
  const buttons = others.map((other) => el('button', { type: 'button', onclick: () => { show(other); } }, `Testosterone and ${other}`));
  function show(other: typeof others[number]): void {
    const { rows, same, chance } = sideBySide(family, 'human-testosterone', 'human-' + other);
    buttons.forEach((b, i) => { b.setAttribute('aria-pressed', String(others[i] === other)); });
    put(grid, rows.map(([p, q]) => el('span', { class: p === q ? 'same' : null }, el('b', {}, p), el('b', {}, q))));
    const count = `${String(same)} of ${String(rows.length)} building blocks match.`;
    grid.setAttribute('aria-label', `The testosterone lock above the ${other} lock. ${count}`);
    put(say, el('strong', {}, count), ` Chance alone would match about ${String(Math.round(chance))}.`);
  }
  show('oestrogen');
  return el('div', {}, el('div', { class: 'horm-choices' }, buttons), grid, say);
}

// ---------- 3: who has which lock ----------
function animals(family: Family): HTMLElement {
  const pc = (a: string, b: string): string => String(alike(family, a, b).percent) + '%';
  const rows = [
    { name: 'Lancelet', what: 'sea animal, no backbone', has: ['oestrogen', 'forerunner'],
      say: `A lancelet has two locks. One matches our oestrogen lock (${pc('lancelet-first', 'human-oestrogen')}). The other is about as close to our progesterone (${pc('lancelet-second', 'human-progesterone')}), cortisol (${pc('lancelet-second', 'human-cortisol')}) and testosterone (${pc('lancelet-second', 'human-testosterone')}) locks. It isn’t any one of them.` },
    { name: 'Lamprey and hagfish', what: 'jawless fish', has: ['oestrogen', 'middle', 'none'],
      say: `No testosterone lock has been confirmed here. One lamprey protein is filed under that name, but it’s closest to the hagfish’s cortisol lock (${pc('lamprey-cortisol', 'hagfish-cortisol')}).` },
    { name: 'Shark', what: 'fish with jaws', has: ['oestrogen', 'middle', 'testosterone'],
      say: `Here is a testosterone lock of its own. It matches ours at ${pc('shark-testosterone', 'human-testosterone')} of the building blocks.` },
    { name: 'Human', what: 'a land animal', has: ['oestrogen', 'middle', 'testosterone'],
      say: 'We have the full set, much like the shark.' },
  ];
  const label: Record<string, string> = { oestrogen: 'Oestrogen lock', middle: 'Progesterone and cortisol locks', testosterone: 'Testosterone lock',
    forerunner: 'One lock in place of these', none: 'None found' };
  const say = el('p', { class: 'horm-say', 'aria-live': 'polite' });
  const buttons = rows.map((r, i) => el('button', { type: 'button', class: 'horm-animal', onclick: () => { pick(i); } },
    el('span', { class: 'who' }, el('strong', {}, r.name), el('small', {}, r.what)),
    r.has.map((h) => el('span', { class: 'has ' + h }, label[h]))));
  function pick(i: number): void {
    buttons.forEach((b, k) => { b.setAttribute('aria-pressed', String(k === i)); });
    put(say, rows[i]?.say);
  }
  pick(0);
  return el('div', {}, el('div', { class: 'horm-animals' },
    el('div', { class: 'horm-branches', 'aria-hidden': 'true' }, svg('svg', { viewBox: '0 0 40 400', preserveAspectRatio: 'none' },
      svg('path', { d: 'M0 175H8M8 50V300M8 50H40M8 300H18M18 150V300M18 150H40M18 300H28M28 250V350M28 250H40M28 350H40', 'vector-effect': 'non-scaling-stroke' }))),
    el('div', { class: 'horm-rows', role: 'group', 'aria-label': 'Animals, in the order they branched away from us' }, buttons)), say);
}

// ---------- 4: the family tree ----------
function tree(family: Family): HTMLElement {
  const W = 360, step = 27, top = 18, at = (j: Joint): [number, number] => [14 + j.x * 176, top + j.y * step];
  const root = place(family.tree, 'human-testosterone');
  /** The size of the smallest branch holding two locks; with one of the locks, that names a joint. */
  const joint = (a: string, b: string) => {
    const size = leaves(around(family.tree, [a, b])).length;
    return (j: Joint): boolean => j.names.length === size && j.names.includes(a) && j.names.includes(b);
  };
  const events = [
    { label: 'First copy', at: joint('human-oestrogen', 'human-testosterone'), say: 'One old gene was copied. One copy led to today’s oestrogen locks. The other led to all the rest.' },
    { label: 'Lancelets leave', at: (j: Joint) => j.kids.some((k) => k.id === 'lancelet-first' || k.id === 'lancelet-second'),
      say: 'Lancelets have one lock on each side. So the first copy was made before they branched away from us. They have nothing on the testosterone branch.' },
    { label: 'Testosterone’s lock', at: joint('human-testosterone', 'shark-testosterone'),
      say: 'After that, the second lock was copied several more times on our side. One of those copies became the testosterone lock.' },
  ];
  const lines: SVGElement[] = [], marks: SVGElement[] = [], names: SVGElement[] = [];
  (function draw(j: Joint): void {
    const [x, y] = at(j);
    for (const k of j.kids) {
      const [kx, ky] = at(k), kinds = new Set(k.names.map((n) => LOCKS[n]?.kind));
      lines.push(svg('path', { class: kinds.size === 1 ? [...kinds].join('') : 'mixed', d: `M${x} ${y}V${ky}H${kx}` }));
      draw(k);
    }
    const n = events.findIndex((e) => e.at(j));
    if (n >= 0) marks.push(svg('g', { class: 'event', 'data-event': n }, svg('circle', { cx: x, cy: y, r: 10 }), svg('text', { x, y: y + 4.5 }, String(n + 1))));
    const lock = j.id === null ? undefined : LOCKS[j.id];
    if (lock) names.push(svg('text', { class: lock.kind, x: x + 8, y: y + 4.5 }, `${lock.animal}, ${lock.lock}`));
  })(root);
  const say = el('p', { class: 'horm-say', 'aria-live': 'polite' });
  const art = svg('svg', { viewBox: `0 0 ${W} ${top * 2 + (root.names.length - 1) * step}`, role: 'img',
    'aria-label': 'Family tree of thirteen locks. The oestrogen locks form one side. The lancelet’s second lock branches off the other side before the progesterone, cortisol and testosterone locks part.' },
  ...lines, ...names, ...marks);
  const buttons = events.map((e, i) => el('button', { type: 'button', onclick: () => { pick(i); } }, `${String(i + 1)}. ${e.label}`));
  function pick(i: number): void {
    buttons.forEach((b, k) => { b.setAttribute('aria-pressed', String(k === i)); });
    for (const m of marks) m.classList.toggle('on', m.dataset['event'] === String(i));
    put(say, events[i]?.say);
  }
  pick(0);
  return el('div', { class: 'horm-tree' }, el('div', { class: 'horm-choices' }, buttons), art, say);
}

// ---------- 5: what the old locks answer to ----------
function lab(): HTMLElement {
  const cellOf = (yes: boolean): HTMLElement => el('td', { class: yes ? 'yes' : 'no' }, yes ? 'Switches on' : 'No answer');
  return el('table', { class: 'horm-lab' },
    el('caption', {}, 'Lancelet locks, tested in the lab'),
    el('thead', {}, el('tr', {}, el('td'), el('th', { scope: 'col' }, 'Oestrogen'), el('th', { scope: 'col' }, 'Testosterone'))),
    el('tbody', {},
      el('tr', {}, el('th', { scope: 'row' }, 'First lock', el('small', {}, 'looks like our oestrogen lock')), cellOf(false), cellOf(false)),
      el('tr', {}, el('th', { scope: 'row' }, 'Second lock', el('small', {}, 'looks like the others')), cellOf(true), cellOf(false))));
}

// ---------- 6: the twist ----------
function recipe(): HTMLElement {
  return el('div', { class: 'horm-recipe' },
    svg('svg', { viewBox: '0 0 360 150', role: 'img', 'aria-label': 'Testosterone is turned into oestrogen by a protein called aromatase.' },
      key('testosterone', 66, 62, 34), key('oestrogen', 294, 62, 34),
      svg('path', { class: 'arrow', d: 'M118 62H236M224 50L237 62L224 74' }),
      svg('text', { x: 178, y: 44 }, 'aromatase'), svg('text', { x: 66, y: 126 }, 'Testosterone'), svg('text', { x: 294, y: 126 }, 'Oestrogen')),
    el('dl', {},
      el('dt', {}, 'Strong'), el('dd', {}, 'The testosterone lock is the younger gene.'),
      el('dt', {}, 'Likely'), el('dd', {}, 'Oestrogen was the first of the two to carry a message.'),
      el('dt', {}, 'Open'), el('dd', {}, 'What the very first lock answered to.')));
}

interface Scene { place: string; title: string; text: Child; next: string; visual: () => HTMLElement; how: Child }

export async function loadFamily(): Promise<Family> {
  const response = await fetch(asset('receptors.json'));
  if (!response.ok) throw new Error('The hormone receptors could not be loaded.');
  return parse(familySchema, await response.json(), 'receptors.json');
}

export function showHormones(view: HTMLElement, params: URLSearchParams, family: Family): void {
  let guessed: Hormone | null = null;
  const guess = (): HTMLElement => {
    const say = el('span', { 'aria-live': 'polite' });
    const choices = (['oestrogen', 'testosterone'] as const).map((h) => el('button', { type: 'button', 'aria-pressed': String(guessed === h), onclick: () => {
      guessed = h;
      choices.forEach((b) => { b.setAttribute('aria-pressed', String(b.textContent.toLowerCase() === h)); });
      put(say, 'We’ll come back to that at the end.');
    } }, h === 'oestrogen' ? 'Oestrogen' : 'Testosterone'));
    return el('div', { class: 'horm-guess' }, el('strong', {}, 'Which do you think came first?'), el('div', { class: 'horm-choices' }, choices), say);
  };
  const scenes: Scene[] = [
    {
      place: 'The question', title: 'Which came first, oestrogen or testosterone?', visual: cell, next: 'Compare the locks',
      text: [el('p', {}, 'Both are hormones, messages carried in the blood. Neither leaves a fossil. But a message needs a reader. Each hormone has a protein that fits it the way a lock fits a key, and we can trace the genes for those locks.'), guess()],
      how: el('p', {}, 'Scientists call the lock a receptor. The oestrogen receptor and the testosterone receptor (also called the androgen receptor) sit inside the cell. Once the hormone is in place, they hold on to DNA and turn genes up or down. In American English, oestrogen is spelled estrogen.'),
    },
    {
      place: 'Clue 1 · The letters', title: 'The two locks are relatives', visual: () => letters(family), next: 'Look in other animals',
      text: el('p', {}, 'A protein is a chain of building blocks, written here as letters. This is the part of each human lock that grips DNA. So many blocks match that the two genes must be copies of one older gene.'),
      how: [el('p', {}, `Over the whole working part of the two proteins, ${String(alike(family, 'human-oestrogen', 'human-testosterone').percent)}% of the building blocks match. Testosterone’s lock is much closer to progesterone’s, at ${String(alike(family, 'human-progesterone', 'human-testosterone').percent)}%.`), METHOD()],
    },
    {
      place: 'Clue 2 · Other animals', title: 'Who has which lock?', visual: () => animals(family), next: 'Build the family tree',
      text: el('p', {}, 'These animals are listed in the order their branches left ours. The lancelet’s left first. Read down the last column: a separate testosterone lock turns up only with the sharks. Tap an animal to look closer.'),
      how: [el('p', {}, 'Which animals have which receptor comes from a published review, and we compared the proteins ourselves. “None found” isn’t proof. The lamprey’s ancestors could have had this lock and lost it.'), study(BAKER, 'Read the review · Baker (2019)'), METHOD()],
    },
    {
      place: 'Clue 3 · The family tree', title: 'The oestrogen lock stood apart first', visual: () => tree(family), next: 'Ask what the locks answer to',
      text: el('p', {}, 'Compare every lock with every other and they sort into a tree. The oldest split is on the left. The oestrogen side was already separate when lancelets branched away. The testosterone lock was copied later.'),
      how: [el('p', {}, 'This tree is worked out from the matches between the proteins, with a more distant human relative to show where it starts. It holds up even if lampreys once had a testosterone lock and lost it. The order in which the progesterone, cortisol and testosterone locks parted is not settled, so don’t read anything into that.'), METHOD()],
    },
    {
      place: 'Clue 4 · The lab', title: 'What did the old locks answer to?', visual: lab, next: 'See the twist',
      text: el('p', {}, 'An old gene may have had a different job. So scientists gave both hormones to lancelet locks. One of the locks answered to oestrogen. Neither answered to testosterone.'),
      how: [el('p', {}, 'There’s a surprise here. The lancelet lock that answers isn’t the one that looks most like ours. Some scientists think the first lock of all read oestrogen, and the lancelet’s copy later stopped. Others think it read something else, and that oestrogen locks came about more than once.'),
        study(PARIS, 'Tests of the first lock · Paris et al. (2008)'), study(BAKER, 'Tests of the second lock, reviewed · Baker (2019)')],
    },
    {
      place: 'The answer', title: 'Oestrogen first, with a twist', visual: recipe, next: '',
      text: el('p', {}, 'Oestrogen was probably the first of the two to work as a message. But our bodies make it by changing testosterone, and lancelets have a gene for that step too. So testosterone may be older as an ingredient, even though its own lock came later.'),
      how: [el('p', {}, 'Lampreys fit this picture. They make testosterone, although nobody has found a testosterone lock in them.'),
        study('https://www.uniprot.org/uniprotkb/P11511/entry', 'The protein that makes the change · aromatase'), study(BAKER, 'Lancelets and lampreys · Baker (2019)')],
    },
  ];

  const copy = el('div', { class: 'horm-copy' }), visual = el('div', { class: 'horm-visual' }), foot = el('div', { class: 'horm-foot' });
  const back = el('button', { class: 'horm-back', type: 'button' }, '← Back'), next = el('button', { class: 'horm-next', type: 'button' });
  const onward = el('a', { class: 'horm-next', href: '#/tree' }, 'Explore the tree of life →');
  const controls = el('div', { class: 'horm-actions' });
  function show(step: number, moved = true): void {
    const scene = scenes[step - 1];
    if (!scene) return;
    const last = step === scenes.length;
    remember('hormones', step - 1, scenes.length, scene.title);
    const heading = el('h1', { tabindex: -1 }, scene.title);
    put(visual, scene.visual());
    put(copy, el('div', { class: 'horm-place' }, `${String(step)} / ${String(scenes.length)} · ${scene.place}`), heading, scene.text,
      last && guessed ? el('p', { class: 'horm-guessed' }, guessed === 'oestrogen' ? 'You guessed oestrogen. As a message, the evidence agrees with you.' : 'You guessed testosterone. As an ingredient, you may well be right.') : null);
    put(foot, controls, el('details', {}, el('summary', {}, 'How do we know?'), scene.how));
    back.onclick = () => { show(step - 1); };
    next.onclick = () => { show(step + 1); };
    next.textContent = scene.next + ' →';
    put(controls, step > 1 ? back : null, last ? onward : next);
    if (moved) { heading.focus({ preventScroll: true }); window.scrollTo(0, 0); }
    history.replaceState(null, '', '#/hormones?step=' + String(step));
  }
  // Reading order: the words, the evidence, then the way on. On a wide screen the evidence sits beside both.
  put(view, el('article', { class: 'hormones' }, copy, visual, foot));
  const step = Number(params.get('step'));
  show(Number.isInteger(step) && step > 0 && step <= scenes.length ? step : 1, false);
}
