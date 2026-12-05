// The Altai Neandertal and the Denisovan letter by letter on GRCh38 (`evo build archaic-letters`; the .arc format is
// described in rust/evo/src/archaic_letters.rs). Pure logic, kept apart from the page so it can be tested without a
// browser: reading a file's head and blocks, the two copies of a letter, the letters as the site shows them, and
// where two genomes differ.
//
// A letter is shown as the site shows any genome's letter, with two additions: lower case when only one of the two
// copies differs from the reference (the letter shown is that copy's; the other copy is the reference letter), and
// '-' for a letter that was not read.

export const MAGIC = 'EVOARC1\0';

/** A file's head: the chromosome's length, letters per block, and where each block's bytes start and end. */
export interface ArcHead { length: number; block: number; offsets: number[] }
/** One block: the stretches not read (sorted, [start, end)), and the letters kept: position -> copies byte. */
export interface ArcBlock { from: number; to: number; gaps: [number, number][]; sites: Map<number, number> }
/** Bytes needed to read a head whose first 20 bytes are `first`. */
export function headBytes(first: Uint8Array): number {
  const v = new DataView(first.buffer, first.byteOffset, first.byteLength);
  if (first.length < 20 || String.fromCharCode(...first.subarray(0, 8)) !== MAGIC) throw new Error('not an .arc file');
  return 20 + 4 * (v.getUint32(16, true) + 1);
}
export function parseHead(bytes: Uint8Array): ArcHead {
  const n = headBytes(bytes), v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < n) throw new Error('an .arc head cut short');
  const length = v.getUint32(8, true), block = v.getUint32(12, true), k = v.getUint32(16, true);
  if (block === 0 || k !== Math.ceil(length / block)) throw new Error('an .arc file with a bad head');
  return { length, block, offsets: Array.from({ length: k + 1 }, (_, i) => v.getUint32(20 + 4 * i, true)) };
}
export function parseBlock(h: ArcHead, k: number, bytes: Uint8Array): ArcBlock {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const g = v.getUint32(0, true), s = v.getUint32(4, true);
  if (bytes.length !== 8 + 8 * g + 5 * s) throw new Error(`block ${String(k)} of an .arc file has the wrong size`);
  const gaps: [number, number][] = [], sites = new Map<number, number>();
  let at = 8;
  for (let i = 0; i < g; i++, at += 8) gaps.push([v.getUint32(at, true), v.getUint32(at + 4, true)]);
  for (let i = 0; i < s; i++, at += 5) sites.set(v.getUint32(at, true), bytes[at + 4] ?? 0);
  return { from: k * h.block, to: Math.min(h.length, (k + 1) * h.block), gaps, sites };
}

/** Whether position `p` of a block was read. */
export function isRead(b: ArcBlock, p: number): boolean {
  let lo = 0, hi = b.gaps.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if ((b.gaps[mid]?.[1] ?? 0) <= p) lo = mid + 1; else hi = mid; }
  const gap = b.gaps[lo];
  return !(gap !== undefined && gap[0] <= p);
}
/** The two letters of a copies byte. */
export const copiesOf = (c: number): [string, string] => ['ACGT'.charAt((c >> 2) & 3), 'ACGT'.charAt(c & 3)];

/** How a letter is shown, given its copies and the reference letter there. */
export function shown(copies: [string, string], ref: string): string {
  const [x, y] = copies;
  if (x === y) return x;
  return (x === ref ? y : x).toLowerCase();
}
/** The two copies a shown letter stands for (`ref`, the reference letter, fills in the copy not shown), or null
 * for a letter not read or not A, C, G or T. */
export function copiesShown(letter: string, ref: string): [string, string] | null {
  if (/^[ACGT]$/.test(letter)) return [letter, letter];
  if (/^[acgt]$/.test(letter) && /^[ACGT]$/.test(ref)) return [ref, letter.toUpperCase()];
  return null;
}
/** Two genomes at one letter: the same two copies, one copy in common, none in common, or not both read. */
export function rung(a: [string, string] | null, b: [string, string] | null): 'same' | 'one' | 'differ' | null {
  if (!a || !b) return null;
  const [p, q] = [[...a].sort().join(''), [...b].sort().join('')];
  if (p === q) return 'same';
  return a.some((x) => b.includes(x)) ? 'one' : 'differ';
}

/** The reference letters `ref` (starting at `from`) as a genome shows them, through the blocks that cover them;
 * letters past the blocks given are shown as not read. */
export function apply(ref: string, from: number, blocks: readonly ArcBlock[]): string {
  const out = Array.from(ref, () => '-');
  for (const b of blocks) {
    const lo = Math.max(from, b.from), hi = Math.min(from + ref.length, b.to);
    for (let p = lo; p < hi; p++) out[p - from] = ref.charAt(p - from);
    for (const [s, e] of b.gaps) for (let p = Math.max(lo, s); p < Math.min(hi, e); p++) out[p - from] = '-';
    for (const [p, c] of b.sites) if (p >= lo && p < hi) out[p - from] = shown(copiesOf(c), ref.charAt(p - from));
  }
  return out.join('');
}

/**
 * The first letter at or after `from`, inside the blocks given, where two genomes differ: both read it, and their
 * copies are not the same two letters. `a` or `b` null stands for the reference itself: every letter read, none
 * kept. Both blocks must cover the same stretch. Only kept letters can differ, so only they are looked at.
 */
export function firstDifference(a: ArcBlock | null, b: ArcBlock | null, from: number): number | null {
  return differences(a, b, from, Infinity, 1)[0] ?? null;
}
/** The letters of [lo, hi) where two genomes differ (as firstDifference), in order; at most `most` of them. */
export function differences(a: ArcBlock | null, b: ArcBlock | null, lo: number, hi: number, most = Infinity): number[] {
  const ps = [...new Set([...(a?.sites.keys() ?? []), ...(b?.sites.keys() ?? [])])].filter((p) => p >= lo && p < hi).sort((x, y) => x - y);
  const out: number[] = [];
  for (const p of ps) {
    if (out.length >= most) break;
    if ((a && !isRead(a, p)) || (b && !isRead(b, p))) continue;
    if (a?.sites.get(p) !== b?.sites.get(p)) out.push(p);
  }
  return out;
}
