// The logic behind zooming through two genomes at once ("Compare two", step 3), kept apart from the page so it can be
// tested without a browser: where each chromosome lies along one line, which stretch of the second genome goes with
// the stretch of the first on screen, how much detail a view can show, the path of a flight to a gene, and which
// coding letters of two matched genes stand for each other.
import type { Alignment } from './align.ts';
import type { Match } from './schemas.ts';

export type Side = 'a' | 'b';
export const other = (s: Side): Side => (s === 'a' ? 'b' : 'a');

// ---------- one genome along one line ----------
/** A genome's chromosomes end to end with small gaps between them: "genome coordinates" run from 0 to `total`. */
export interface Layout { names: string[]; starts: number[]; lengths: number[]; total: number; index: Map<string, number> }
export function layout(chroms: readonly { name: string; length: number }[]): Layout {
  const sum = chroms.reduce((s, c) => s + c.length, 0), gap = chroms.length > 1 ? Math.round(sum * 0.006) : 0;   // whole letters, so every letter has a whole coordinate
  const starts: number[] = [];
  let at = 0;
  for (const c of chroms) { starts.push(at); at += c.length + gap; }
  return { names: chroms.map((c) => c.name), starts, lengths: chroms.map((c) => c.length), total: Math.max(1, at - gap), index: new Map(chroms.map((c, i) => [c.name, i])) };
}
/** Genome coordinate of a position on a chromosome, or null for a chromosome not in the layout. */
export function toG(l: Layout, chrom: string, pos: number): number | null {
  const i = l.index.get(chrom);
  return i === undefined ? null : (l.starts[i] ?? 0) + pos;
}
/** The chromosome (its index) under a genome coordinate, and the position on it; in a gap, the nearer end. */
export function fromG(l: Layout, g: number): { i: number; pos: number } {
  let lo = 0, hi = l.starts.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if ((l.starts[mid] ?? 0) <= g) lo = mid; else hi = mid - 1; }
  const start = l.starts[lo] ?? 0, len = l.lengths[lo] ?? 0, next = l.starts[lo + 1];
  if (g - start > len && next !== undefined && next - g < g - start - len) return { i: lo + 1, pos: 0 };
  return { i: lo, pos: Math.min(len, Math.max(0, g - start)) };
}

// ---------- what is on screen ----------
/** The stretch shown: its centre and width, in genome coordinates. */
export interface View { c: number; w: number }
/** The smallest stretch a view may show: a screen `px` wide, at most 40 pixels a letter. */
export const MIN_W = (px: number): number => Math.max(8, px / 40);
export function clampView(v: View, total: number, px: number): View {
  const w = Math.min(total * 1.04, Math.max(MIN_W(px), v.w));
  if (w >= total) return { c: total / 2, w };
  return { c: Math.min(total - w / 2, Math.max(w / 2, v.c)), w };
}
/** Zoom by `k` (below 1 is in) keeping the genome coordinate under `at` where it is on screen. */
export const zoomAt = (v: View, k: number, at: number): View => ({ c: at + (v.c - at) * k, w: v.w * k });

/** How much detail a view can show, by letters per pixel. */
export type Level = 'genomes' | 'genes' | 'parts' | 'stripes' | 'letters';
export function level(w: number, px: number): Level {
  const bpp = w / Math.max(1, px);
  if (w > 6e6) return 'genomes';
  if (bpp >= 300) return 'genes';
  if (bpp > 1) return 'parts';
  return bpp > 1 / 9 ? 'stripes' : 'letters';
}

// ---------- matched genes, placed on both lines ----------
/** One matched pair, with each gene's middle and length in its genome's coordinates. */
export interface Link { m: Match; i: number; a: number; b: number; la: number; lb: number }
/** The matches both of whose genes lie on chromosomes drawn; `byA` and `byB` sort them along each line, and
 * `longest` is the longest gene on each, so a search by middles can reach every gene that overlaps a stretch. */
export interface Links { all: Link[]; byA: Link[]; byB: Link[]; longest: Record<Side, number> }
export function links(rows: readonly Match[], la: Layout, lb: Layout): Links {
  const all: Link[] = [];
  rows.forEach((m, i) => {
    const a = toG(la, m[1], (m[2] + m[3]) / 2), b = toG(lb, m[5], (m[6] + m[7]) / 2);
    if (a !== null && b !== null) all.push({ m, i, a, b, la: Math.max(1, m[3] - m[2]), lb: Math.max(1, m[7] - m[6]) });
  });
  const longest = { a: Math.max(0, ...all.map((l) => l.la)), b: Math.max(0, ...all.map((l) => l.lb)) };
  return { all, byA: [...all].sort((x, y) => x.a - y.a), byB: [...all].sort((x, y) => x.b - y.b), longest };
}
const at = (l: Link, s: Side): number => (s === 'a' ? l.a : l.b);
const size = (l: Link, s: Side): number => (s === 'a' ? l.la : l.lb);
/** Index of the first link at or after `g` along side `s`'s line. */
function firstFrom(sorted: readonly Link[], s: Side, g: number): number {
  let lo = 0, hi = sorted.length;
  while (lo < hi) { const mid = (lo + hi) >> 1, l = sorted[mid]; if (l !== undefined && at(l, s) < g) lo = mid + 1; else hi = mid; }
  return lo;
}
/** The links whose gene on side `s` overlaps [from, to), in order along the line. */
export function within(ls: Links, s: Side, from: number, to: number): Link[] {
  const sorted = s === 'a' ? ls.byA : ls.byB, out: Link[] = [], reach = ls.longest[s] / 2;
  for (let k = firstFrom(sorted, s, from - reach); k < sorted.length; k++) {
    const l = sorted[k];
    if (l === undefined || at(l, s) >= to + reach) break;
    if (at(l, s) + size(l, s) / 2 > from && at(l, s) - size(l, s) / 2 < to) out.push(l);
  }
  return out;
}
/** The link whose gene on side `s` is nearest to `g`. */
export function nearest(ls: Links, s: Side, g: number): Link | null {
  const sorted = s === 'a' ? ls.byA : ls.byB, k = firstFrom(sorted, s, g);
  const prev = sorted[k - 1], next = sorted[k];
  if (!prev) return next ?? null;
  if (!next) return prev;
  return g - at(prev, s) <= at(next, s) - g ? prev : next;
}

/**
 * The stretch of the other genome that goes with view `v` of side `s`: where the matched genes on screen lead.
 * Between two neighbouring matches that sit near each other on one chromosome of the other genome too (their order
 * kept since the two lines split), the place is read between them, so moving along slides the other row smoothly.
 * Elsewhere it is taken from the nearest match. Zoomed far out, the other row shows the same share of its genome;
 * close in on a gene, its counterpart is drawn as wide as the gene. `pairs` (letter by letter) wins where it covers.
 */
export function follow(ls: Links, s: Side, v: View, lead: Layout, them: Layout, pairs?: ReadonlyMap<number, number> | null): View {
  const o = other(s), scale = them.total / lead.total;
  const exact = pairs ? letterFollow(pairs, v) : null;
  if (exact) return exact;
  const sorted = s === 'a' ? ls.byA : ls.byB, k = firstFrom(sorted, s, v.c);
  const prev = sorted[k - 1], next = sorted[k], near = nearest(ls, s, v.c);
  if (!near) return { c: v.c * scale, w: v.w * scale };
  // how far in: 0 while the view holds a thousand genes' worth, 1 when it holds about three
  const t = smooth(Math.log10(1000), Math.log10(3), Math.log10(v.w / size(near, s)));
  const gene = Math.min(20, Math.max(0.05, size(near, o) / size(near, s)));
  const k2 = Math.exp(lerp(Math.log(scale), Math.log(gene), t));
  let c = at(near, o) + (v.c - at(near, s)) * k2;
  if (prev && next && at(next, s) > at(prev, s)) {
    const pf = at(prev, o), nf = at(next, o), span = at(next, s) - at(prev, s);
    const same = fromG(them, pf).i === fromG(them, nf).i;
    if (same && Math.abs(nf - pf) <= 20 * span * Math.max(scale, gene) + 2 * (size(prev, o) + size(next, o))) {
      c = lerp(pf, nf, (v.c - at(prev, s)) / span);
    }
  }
  return { c, w: v.w * k2 };
}
/** Letter by letter (`pairs` maps genome coordinates of one line to the other's): where the letter at the middle of
 * the view has a counterpart, centre on that, so the two rows line up letter for letter. */
function letterFollow(pairs: ReadonlyMap<number, number>, v: View): View | null {
  const p = Math.floor(v.c), q = pairs.get(p);
  if (q === undefined || v.w > 4000) return null;
  return { c: q + (v.c - p), w: v.w };
}

// ---------- flying to a gene ----------
export const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/**
 * The view part `t` (0 to 1) of the way from `from` to `to`: out far enough to see both ends of the trip, along, and
 * back in, the way a map flies between two cities. The zoom moves in proportion (log scale), so every step feels alike.
 */
export function fly(from: View, to: View, t: number): View {
  const u = smooth(0, 1, t), far = Math.abs(to.c - from.c) + (from.w + to.w) / 2;
  const up = Math.max(0, Math.log(far / Math.max(from.w, to.w)));
  const lw = lerp(Math.log(from.w), Math.log(to.w), u) + up * 4 * u * (1 - u);
  return { c: lerp(from.c, to.c, u), w: Math.exp(lw) };
}
/** A view that shows a gene from `s` to `e` (genome coordinates) with some room around it. */
export const around = (s: number, e: number): View => ({ c: (s + e) / 2, w: Math.max(30, (e - s) * 1.6) });

// ---------- two matched genes, letter by letter ----------
/** One coding letter of each gene that stand for each other: chromosome positions, and whether the letters agree. */
export interface LetterPair { a: number; b: number; same: boolean }
const READ = /^[ACGT]$/;
/**
 * Lines up the coding letters of two genes by their protein alignment: each pair of aligned building blocks pairs
 * the three letters of their codons. `posA[i]` is the chromosome position of coding letter i (as data.readCoding).
 * A letter that is not A, C, G or T (not read, or only one copy different: see arc.ts) is left out.
 */
export function letterPairs(aln: Alignment, cdsA: string, posA: readonly number[], cdsB: string, posB: readonly number[]): LetterPair[] {
  const [ra, rb] = aln.rows, out: LetterPair[] = [];
  let ia = aln.a[0], ib = aln.b[0];
  for (let k = 0; k < Math.min(ra.length, rb.length); k++) {
    const x = ra.charAt(k), y = rb.charAt(k);
    if (x !== '-' && y !== '-') {
      for (let d = 0; d < 3; d++) {
        const pa = posA[3 * ia + d], pb = posB[3 * ib + d], la = cdsA.charAt(3 * ia + d), lb = cdsB.charAt(3 * ib + d);
        if (pa !== undefined && pb !== undefined && READ.test(la) && READ.test(lb)) out.push({ a: pa, b: pb, same: la === lb });
      }
    }
    if (x !== '-') ia++;
    if (y !== '-') ib++;
  }
  return out;
}
/** Too long to line up in the page without a pause: the work grows with the product of the two lengths. */
export const tooLong = (a: number, b: number, limit = 4e6): boolean => a * b > limit;

/** Green for genes alike, through amber, to red for genes that have drifted far apart (percent of building blocks the same). */
export function likeness(identity: number): [number, number, number] {
  const red: [number, number, number] = [0.84, 0.23, 0.23], amber: [number, number, number] = [0.79, 0.54, 0], green: [number, number, number] = [0.12, 0.62, 0.33];
  const t = Math.min(1, Math.max(0, (identity - 25) / 70));
  const [p, q, u] = t < 0.5 ? [red, amber, t * 2] : [amber, green, t * 2 - 1];
  return [lerp(p[0], q[0], u), lerp(p[1], q[1], u), lerp(p[2], q[2], u)];
}
