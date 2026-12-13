// The logic behind "How DNA changes" (change.ts): a copy passed on as a mosaic of two, and what is left of one
// ancestor's DNA after many generations. A chromosome here runs from 0 to 1. Plain functions, tested in
// tests/js/changing.test.ts. These are simulations for teaching, not data, and the pages say so.

/** A stretch of a chromosome, [from, to), and whose DNA it is. */
export interface Seg { from: number; to: number; who: string }

/** Numbers from 0 to 1, the same for the same seed (a simple generator: good enough to shuffle a drawing). */
export function random(seed: number): () => number {
  const start = Math.abs(Math.floor(seed)) % 2147483647;
  let s = start === 0 || Number.isNaN(start) ? 1 : start;
  return () => { s = (s * 48271) % 2147483647; return (s - 1) / 2147483646; };
}

/** The copy a parent passes on: their two copies, `a` and `b`, swapped at each crossing point, starting with `a`. */
export function crossOver(a: string, b: string, points: readonly number[]): Seg[] {
  const cuts = [...points].filter((p) => p > 0 && p < 1).sort((x, y) => x - y);
  const out: Seg[] = [];
  let from = 0, who = a;
  for (const p of [...cuts, 1]) {
    if (p > from) out.push({ from, to: p, who });
    from = p; who = who === a ? b : a;
  }
  return out;
}
/** A parent's copy for one child: one to three crossing points (a typical chromosome has one or two), and which of
 * the two copies it starts with, all drawn from the seed. */
export function passOn(a: string, b: string, seed: number): Seg[] {
  const r = random(seed), n = 1 + Math.floor(r() * 3), points = Array.from({ length: n }, () => 0.05 + 0.9 * r());
  return r() < 0.5 ? crossOver(a, b, points) : crossOver(b, a, points);
}
/** How much of a copy came from `who`, from 0 to 1. */
export const shareOf = (segs: readonly Seg[], who: string): number => segs.filter((s) => s.who === who).reduce((t, s) => t + s.to - s.from, 0);

/** One chromosome, `gens` generations after an ancestor from another group: the pieces still from that ancestor.
 * In the first generation the whole copy is theirs. After that the share halves each generation until it settles at
 * `settle` (the share across the population), and the pieces are cut shorter: on average a piece is 1 / (crossings
 * per generation × generations) of the chromosome. */
export function piecesLeft(gens: number, seed: number, settle = 0.02, crossings = 1.5): Seg[] {
  if (gens <= 1) return [{ from: 0, to: 1, who: 'them' }];
  const r = random(seed), share = Math.max(settle, 0.5 ** (gens - 1)), mean = 1 / (crossings * gens);
  const exp = (m: number): number => -m * Math.log(1 - r() * 0.999);
  const out: Seg[] = [];
  let at = exp((mean * (1 - share)) / share) * r();
  while (at < 1) {
    const to = Math.min(1, at + exp(mean));
    out.push({ from: at, to, who: 'them' });
    at = to + exp((mean * (1 - share)) / share);
  }
  return out.length > 0 ? out : [{ from: 0.4, to: 0.4 + Math.min(0.6, mean), who: 'them' }];
}
