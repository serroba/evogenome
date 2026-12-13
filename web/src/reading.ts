// The logic behind "How a genome is read" (read.ts): chromosomes to one scale, rods and rings; stop and start
// signals in the three ways of reading a stretch in threes; a gene's pieces; and choosing the examples.
// Plain functions, tested in tests/js/reading.test.ts.
import { codonTable } from './genetics.ts';
import { bodies } from './karyotype.ts';
import type { Chromosome, Gene } from './schemas.ts';

// ---------- chromosomes: rods and rings, all to one scale ----------
export interface Piece {
  /** the chromosome's name; the first part's name for a link */
  name: string; link: string; length: number; ring: boolean; kind: 'nuclear' | 'mito' | 'chloro';
  /** where the centromere is, in letters from the start, when recorded (for two arms: where they meet) */
  cen: number | null;
  /** listed as two arms (the fly's 2L and 2R), drawn here as the one chromosome they are */
  arms: boolean;
}
/** An organism's molecules of DNA, nuclear first in the order the genome lists them, then the organelles'. */
export function piecesOf(chroms: readonly Chromosome[]): Piece[] {
  const kind = (c: Chromosome): Piece['kind'] => (c.type === 'Mitochondrion' ? 'mito' : c.type === 'Chloroplast' ? 'chloro' : 'nuclear');
  const order: Record<Piece['kind'], number> = { nuclear: 0, mito: 1, chloro: 2 };
  return bodies(chroms).map((b): Piece => {
    const first = b.parts[0];
    return { name: b.label, link: first?.name ?? b.label, length: b.length, ring: b.circular, kind: first ? kind(first) : 'nuclear', cen: b.cen, arms: b.parts.length > 1 };
  }).sort((a, b) => order[a.kind] - order[b.kind]);   // stable: keeps the genome's own order within each kind
}
/** Radius of a ring whose length, laid out straight, is `length` letters at `perLetter` pixels each, never smaller than `min`. */
export const ringRadius = (length: number, perLetter: number, min = 2): number => Math.max(min, (length * perLetter) / (2 * Math.PI));

// ---------- reading in threes ----------
/** One of the three ways to read a stretch in threes: where each start (ATG) and each stop begins, from the stretch's start. */
export interface Frame { starts: number[]; stops: number[] }
export function frames(letters: string, tt = 1): Frame[] {
  const t = codonTable(tt);
  return [0, 1, 2].map((f) => {
    const out: Frame = { starts: [], stops: [] };
    for (let i = f; i + 3 <= letters.length; i += 3) {
      const c = letters.slice(i, i + 3);
      if (c === 'ATG') out.starts.push(i);
      else if (t[c] === '*') out.stops.push(i);
    }
    return out;
  });
}
/** A run of threes from a start to the next stop in the same frame (the stop included), [from, to) in the stretch. */
export interface Open { frame: number; from: number; to: number }
/** Every run from the first start after a stop to the next stop, at least `min` letters long, longest first. A run
 * still open at the end of the stretch is left out: its end is not known. */
export function openRuns(fs: readonly Frame[], min: number): Open[] {
  const out: Open[] = [];
  fs.forEach((f, frame) => {
    let s = 0, lastStop = -1;
    for (const stop of f.stops) {
      while (s < f.starts.length && (f.starts[s] ?? 0) <= lastStop) s++;
      const start = f.starts[s];
      if (start !== undefined && start < stop && stop + 3 - start >= min) out.push({ frame, from: start, to: stop + 3 });
      lastStop = stop;
    }
  });
  return out.sort((a, b) => b.to - b.from - (a.to - a.from));
}
/** The chance that `n` threes of random letters hold no stop: 3 of the 64 possible threes are stops. */
export const noStopChance = (n: number): number => (61 / 64) ** n;
/** A chance in words: "1 in 1,200", "1 in 3.4 million", "1 in 25 billion", to two figures; beyond that, "less than 1 in a million million". */
export function oneIn(p: number): string {
  const n = 1 / p, two = (x: number): string => Number(x.toPrecision(2)).toLocaleString('en-US');
  if (n >= 1e12) return 'less than 1 in a million million';
  if (n >= 1e9) return `1 in ${two(n / 1e9)} billion`;
  if (n >= 1e6) return `1 in ${two(n / 1e6)} million`;
  return `1 in ${two(n)}`;
}

// ---------- the examples ----------
/** The gene to find by its reading frame: `wanted` if there, else the longest gene coded in one unbroken piece on the
 * forward strand (so it reads left to right as drawn). */
export function pickOpenGene(genes: readonly Gene[], wanted: string): Gene | null {
  const one = genes.filter((g) => g.st > 0 && g.tx?.cds.length === 1);
  return one.find((g) => g.n === wanted) ?? one.reduce<Gene | null>((best, g) => (best === null || g.e - g.s > best.e - best.s ? g : best), null);
}
/** The stretch to show around a gene: `pad` letters each side, inside the chromosome, at most `max` letters in all. */
export function around(g: Pick<Gene, 's' | 'e'>, length: number, pad: number, max: number): [number, number] {
  const from = Math.max(0, g.s - pad), to = Math.min(length, Math.max(g.e + pad, from + 3), from + max);
  return [from, to];
}
/** The gene to show in pieces: `wanted` if it has more than one exon, else the coding gene with the most exons. */
export function pickPiecesGene(genes: readonly Gene[], wanted: string): Gene | null {
  const coding = genes.filter((g) => g.tx !== undefined && g.tx.cds.length > 0);
  const hit = coding.find((g) => g.n === wanted);
  if (hit && (hit.tx?.ex.length ?? 0) > 1) return hit;
  return coding.reduce<Gene | null>((best, g) => (best === null || (g.tx?.ex.length ?? 0) > (best.tx?.ex.length ?? 0) ? g : best), null);
}

/** A gene's pieces in the order the cell reads them (its own strand), each [from, to) in letters from the gene's start. */
export interface Part { from: number; to: number; kind: 'exon' | 'intron'; coding: [number, number] | null }
export function partsOf(g: Gene): Part[] {
  const tx = g.tx;
  if (!tx) return [];
  const flip = (a: number, b: number): [number, number] => (g.st > 0 ? [a - g.s, b - g.s] : [g.e - b, g.e - a]);
  const ex = [...tx.ex].sort((x, y) => x[0] - y[0]);
  const out: Part[] = [];
  ex.forEach(([a, b], i) => {
    const cds = tx.cds.map(([c, d]) => [Math.max(a, c), Math.min(b, d)] as const).find(([c, d]) => c < d);
    out.push({ ...range(flip(a, b)), kind: 'exon', coding: cds ? flip(cds[0], cds[1]) : null });
    const next = ex[i + 1];
    if (next && next[0] > b) out.push({ ...range(flip(b, next[0])), kind: 'intron', coding: null });
  });
  return out.sort((x, y) => x.from - y.from);
}
const range = ([from, to]: [number, number]): { from: number; to: number } => ({ from, to });

// ---------- reading the letters: short pieces, put back by their overlaps ----------
/** Where `count` pieces of `size` letters start, evenly spread over `length` letters so that each overlaps the next
 * and together they cover every letter. Fewer pieces when the stretch is short. */
export function cutStarts(length: number, size: number, count: number): number[] {
  if (length <= size) return [0];
  const n = Math.max(2, Math.min(count, length)), gap = (length - size) / (n - 1);
  return [...new Set(Array.from({ length: n }, (_, i) => Math.round(i * gap)))];
}
/** The numbers 0 to n-1 in a fixed muddled order: the same every time for the same seed, never already in order. */
export function muddle(n: number, seed = 7): number[] {
  const out = Array.from({ length: n }, (_, i) => i);
  let s = seed;
  for (let i = n - 1; i > 0; i--) {
    s = (s * 1103515245 + 12345) % 2147483648;
    const j = s % (i + 1);
    [out[i], out[j]] = [out[j] ?? 0, out[i] ?? 0];
  }
  if (n > 1 && out.every((v, i) => v === i)) out.push(out.shift() ?? 0);
  return out;
}
