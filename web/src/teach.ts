// The parts every chapter teaches with, built once: the text under a step (an opening sentence, what you see, why it
// matters, what to try, and a folded "Go deeper"), words that show their meaning when tapped, a guess before the
// answer, and the recap at the end of a chapter. Chapters write their text as plain strings; a word written
// [[genome]] or [[genome|genomes]] becomes a tappable word from words.ts.
import { el, put, type Child } from './ui.ts';
import { WORDS } from './words.ts';

// ---------- words that explain themselves ----------
const MARK = /\[\[([a-z][a-z -]*)(?:\|([^\]]+))?\]\]/g;

/** One piece of marked-up text: plain text, or a word from the list shown as `shown`. */
export type Piece = { text: string } | { word: string; shown: string };
/** Splits text into plain runs and marked words. Unknown words are an error: the list must have every word used. */
export function pieces(text: string): Piece[] {
  const out: Piece[] = [];
  let at = 0;
  for (const m of text.matchAll(MARK)) {
    const key = m[1] ?? '';
    if (!(key in WORDS)) throw new Error(`"${key}" is not in the word list (words.ts)`);
    if (m.index > at) out.push({ text: text.slice(at, m.index) });
    out.push({ word: key, shown: m[2] ?? key });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at) });
  return out;
}
/** The text as read aloud or used in a label: marks removed, the shown form kept. */
export const plain = (text: string): string => pieces(text).map((p) => ('text' in p ? p.text : p.shown)).join('');

let tip: HTMLElement | null = null;
/** The one box that shows a word's meaning, next to the word; it closes on Escape, a tap elsewhere, or the word again. */
function tipBox(): HTMLElement {
  if (tip?.isConnected === true) return tip;
  tip = el('div', { id: 'wordtip', class: 'wordtip', role: 'dialog', popover: 'auto' });
  document.body.append(tip);
  return tip;
}
function term(key: string, shown: string): HTMLElement {
  const w = WORDS[key];
  if (!w) throw new Error(`"${key}" is not in the word list`);
  const b = el('button', { type: 'button', class: 'term', 'aria-haspopup': 'dialog', 'aria-expanded': 'false', title: `What "${w.word}" means` }, shown);
  b.addEventListener('click', () => {
    const box = tipBox();
    const open = box.dataset['word'] === key && box.matches(':popover-open');
    if (open) { box.hidePopover(); return; }
    put(box, el('b', {}, w.word), el('p', {}, w.plain), w.more !== undefined ? el('p', { class: 'hint' }, w.more) : null);
    box.dataset['word'] = key;
    box.setAttribute('aria-label', `What "${w.word}" means`);
    box.showPopover();
    const r = b.getBoundingClientRect(), wide = Math.min(320, window.innerWidth - 16);
    box.style.width = `${String(wide)}px`;
    box.style.left = `${String(Math.max(8, Math.min(window.innerWidth - wide - 8, r.left)))}px`;
    const below = r.bottom + 6, h = box.offsetHeight;
    box.style.top = `${String(below + h > window.innerHeight - 8 ? Math.max(8, r.top - h - 6) : below)}px`;
    b.setAttribute('aria-expanded', 'true');
    box.addEventListener('toggle', function closed(e: Event) {
      if ((e as ToggleEvent).newState === 'closed') { b.setAttribute('aria-expanded', 'false'); box.removeEventListener('toggle', closed); }
    });
  });
  return b;
}
/** Marked-up text as nodes; anything that is not a string is passed through as it is. */
export function rich(c: Child): Child {
  if (typeof c !== 'string') return c;
  return pieces(c).map((p) => ('text' in p ? p.text : term(p.word, p.shown)));
}

// ---------- the text under a step ----------
export interface Guide {
  /** One plain sentence first: what this step shows, and why you would care. */
  lead?: Child;
  see: Child;
  why: Child;
  /** Until a chapter is rewritten it keeps its own heading here ("Why it is drawn this way", "How we know"). */
  whyTitle?: string;
  try: Child;
  /** The method, the caveats, the sources and the exact counts, folded away. */
  deeper?: Child;
}
export function guide(g: Guide): HTMLElement {
  return el('div', { class: 'guide' },
    g.lead !== undefined ? el('p', { class: 'lead' }, rich(g.lead)) : null,
    el('dl', {},
      el('dt', {}, 'What you are looking at'), el('dd', {}, rich(g.see)),
      el('dt', {}, g.whyTitle ?? 'Why it matters'), el('dd', {}, rich(g.why)),
      el('dt', {}, 'Try this'), el('dd', {}, rich(g.try))),
    g.deeper !== undefined ? el('details', { class: 'deeper' }, el('summary', {}, 'Go deeper'), el('div', {}, rich(g.deeper))) : null);
}

// ---------- guess first ----------
export interface Choice { label: string; reply: string; right?: boolean }
/** A question with a few answers. Picking one shows its reply; the right answer is marked once any is picked. */
export function guess(question: Child, choices: readonly Choice[], picked: (k: number) => void = () => undefined): HTMLElement {
  const say = el('p', { class: 'hint', 'aria-live': 'polite' });
  const buttons = choices.map((c, k) => el('button', {
    type: 'button', 'aria-pressed': 'false',
    onclick: () => {
      buttons.forEach((b, j) => {
        b.setAttribute('aria-pressed', String(j === k));
        b.classList.toggle('right', choices[j]?.right === true);
      });
      put(say, rich(c.reply));
      picked(k);
    },
  }, c.label));
  return el('div', { class: 'guess' }, el('p', { class: 'q' }, rich(question)), el('p', { class: 'pairbuttons' }, buttons), say);
}

// ---------- the end of a chapter ----------
export interface Onward { href: string; label: string }
/** The few things to remember, then where to go next; the first link is the main way on. */
export function recap(title: string, points: readonly Child[], next: readonly Onward[]): HTMLElement {
  return el('div', { class: 'genecard onward recap' },
    el('h3', {}, title),
    points.length === 1 ? el('p', {}, rich(points[0])) : el('ul', {}, points.map((p) => el('li', {}, rich(p)))),
    el('p', {}, next.map((n, i) => el('a', { class: i === 0 ? 'go' : null, href: n.href }, n.label))));
}
