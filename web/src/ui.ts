// Small helpers shared by every page: building elements, formatting numbers, links, and the "carry on" memory.
import type { Chromosome } from './data.ts';

/** The public static build ships without the separate genome store. */
export const publicPreview = typeof document !== 'undefined' && document.documentElement.hasAttribute('data-preview');

/** Public media travels alongside the versioned modules. The full explorer serves it at the site root. */
export function asset(file: string): string {
  return publicPreview ? new URL(file, import.meta.url).href : file;
}

/** What `el` and `put` accept as children; null, undefined and false are skipped, arrays are flattened. */
export type Child = Node | string | null | undefined | false | readonly Child[];
/** Attribute values; a function under an `on…` name becomes an event listener. */
export type Attrs = Record<string, string | number | boolean | null | undefined | ((e: Event) => void)>;

const flat = (kids: readonly Child[]): (Node | string)[] =>
  kids.flatMap((k): (Node | string)[] => (k == null || k === false ? [] : typeof k === 'string' || k instanceof Node ? [k] : flat(k)));

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === 'function') {
      if (!k.startsWith('on')) throw new TypeError(`${k}: only on… attributes take a function`);
      e.addEventListener(k.slice(2), v);
    } else if (k === 'class') e.className = String(v ?? '');
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : String(v));
  }
  e.append(...flat(kids));
  return e;
}
/** Replace an element's children, skipping null/false entries. */
export const put = (node: Element, ...kids: Child[]): void => { node.replaceChildren(...flat(kids)); };

export const fmt = (n: number): string => Math.round(n).toLocaleString('en-US');
export function bp(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)} billion letters`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)} million letters`;
  if (n >= 1e4) return `${fmt(n / 1e3)} thousand letters`;
  return `${fmt(n)} letters`;
}
export const link = (slug: string, chrom?: string, gene?: string): string =>
  '#/' + [slug, chrom, gene && 'gene', gene].filter((x): x is string => typeof x === 'string' && x !== '').map(encodeURIComponent).join('/');
export const chromLabel = (c: Pick<Chromosome, 'type' | 'name'>): string =>
  c.type === 'Mitochondrion' ? 'Mitochondrion' : c.type === 'Chloroplast' ? 'Chloroplast' : `Chromosome ${c.name}`;

// Where each chapter was left, so the home page can offer to carry on. Per browser only; nothing is sent anywhere.
export interface Place { step: number; of: number; name: string }
export function remember(chapter: string, i: number, n: number, name: string): void {
  try { localStorage.setItem(`evogenome.${chapter}`, JSON.stringify({ step: i + 1, of: n, name })); } catch { /* storage may be blocked */ }
}
export function recall(chapter: string): Place | null {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(`evogenome.${chapter}`) ?? 'null');
    if (typeof v !== 'object' || v === null) return null;
    const { step, of, name } = v as Record<string, unknown>;
    return typeof step === 'number' && typeof of === 'number' && typeof name === 'string' ? { step, of, name } : null;
  } catch { return null; }
}

/** Reads a CSS colour like #1f9d55 as [r, g, b] from 0 to 1. */
export const hex = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];

/** document.getElementById that fails loudly if the page is missing a part. */
export function byId<T extends HTMLElement = HTMLElement>(id: string, type: new () => T = HTMLElement as unknown as new () => T): T {
  const e = document.getElementById(id);
  if (!(e instanceof type)) throw new Error(`The page has no #${id}`);
  return e;
}
