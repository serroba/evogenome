// The logic behind the "Compare two" chapter (compare.ts), kept apart from the page so it can be tested without a browser:
// simplified 3D models of five kinds of cell, chromosome layouts, and the matched genes of two organisms.
// Sizes are typical textbook values; shapes are simplified models. Hand-written teaching text: NOT yet reviewed by a biologist.
import { pairScore } from './align.ts';
import type { ComparePair, Match } from './schemas.ts';

export type V3 = [number, number, number];

// ---------- the parts of a cell ----------
export type PartId = 'membrane' | 'wall' | 'ribosomes' | 'dna' | 'nucleus' | 'mito' | 'chloro' | 'vacuole';
export interface Part { name: string; colour: string; what: string }
export const PARTS: Readonly<Record<PartId, Part>> = {
  membrane: { name: 'Outer skin (membrane)', colour: '#7d9188',
    what: 'A thin, oily skin that wraps every cell and decides what gets in and out.' },
  ribosomes: { name: 'Ribosomes', colour: '#34413b',
    what: 'The machines that build proteins from RNA copies of genes. Every living cell has them, and their core is so alike across all life that it is one of the strongest clues that all life is related. '
      + 'Far fewer are drawn than there are: a bacterium has tens of thousands.' },
  dna: { name: 'DNA', colour: '#7a2e8e',
    what: 'The instructions. In a bacterium it lies loose in the cell as one loop. In the others it is split into several threads, the chromosomes, kept inside the nucleus.' },
  wall: { name: 'Cell wall', colour: '#a5793c',
    what: 'A stiff case outside the skin. Bacteria, fungi and plants have one, but each builds it from a different material. Animal cells have none.' },
  nucleus: { name: 'Nucleus', colour: '#b9a0c8',
    what: 'A bag that keeps the DNA apart from the rest of the cell. Bacteria have no nucleus.' },
  mito: { name: 'Mitochondria', colour: '#d9b25c',
    what: 'The power stations. Long ago they were free-living bacteria, and they still carry a little DNA of their own.' },
  chloro: { name: 'Chloroplasts', colour: '#3f9b4a',
    what: 'Where a plant turns sunlight into sugar. They too were once free-living bacteria.' },
  vacuole: { name: 'Large vacuole', colour: '#8fb8cc',
    what: 'A storage bag. In a plant cell it fills most of the space, pushing everything else to the edges and keeping the cell firm.' },
};
export const PART_ORDER: readonly PartId[] = ['membrane', 'ribosomes', 'dna', 'wall', 'nucleus', 'mito', 'chloro', 'vacuole'];

// ---------- five kinds of cell ----------
export type KindId = 'bacterium' | 'yeast' | 'plant' | 'insect' | 'spider' | 'ape';
interface Organelles {
  nucleus?: { c: V3; r: number };
  vacuole?: { c: V3; r: V3 };
  mito?: { n: number; len: number; r: number };
  chloro?: number;
  ribosomes: number;
}
export interface Kind {
  /** What the model shows, in a few words. */
  cell: string;
  /** Typical length of the cell, in thousandths of a millimetre (micrometres). */
  size: number;
  /** Half-lengths along x, y, z, and how boxy the shape is (2 is an ellipsoid; higher is boxier). */
  radii: V3; round: number;
  parts: readonly PartId[];
  inside: Organelles;
}
export const KINDS: Readonly<Record<KindId, Kind>> = {
  bacterium: { cell: 'a bacterium', size: 2, radii: [1, 0.42, 0.42], round: 2.6,
    parts: ['membrane', 'wall', 'ribosomes', 'dna'], inside: { ribosomes: 500 } },
  yeast: { cell: 'a yeast cell', size: 5, radii: [2.5, 2.1, 2.1], round: 2,
    parts: ['membrane', 'wall', 'ribosomes', 'dna', 'nucleus', 'mito', 'vacuole'],
    inside: { nucleus: { c: [-0.7, 0.3, 0], r: 0.8 }, vacuole: { c: [1, -0.2, 0], r: [0.9, 0.8, 0.8] }, mito: { n: 10, len: 0.9, r: 0.15 }, ribosomes: 700 } },
  plant: { cell: 'a leaf cell', size: 50, radii: [25, 13, 13], round: 5,
    parts: ['membrane', 'wall', 'ribosomes', 'dna', 'nucleus', 'mito', 'chloro', 'vacuole'],
    inside: { nucleus: { c: [-17, 6.5, 3], r: 4 }, vacuole: { c: [3, -1, 0], r: [19, 9, 9] }, mito: { n: 40, len: 1.6, r: 0.35 }, chloro: 40, ribosomes: 900 } },
  insect: { cell: 'an insect cell', size: 10, radii: [5, 4.4, 4.2], round: 2,
    parts: ['membrane', 'ribosomes', 'dna', 'nucleus', 'mito'],
    inside: { nucleus: { c: [0, 0, 0], r: 2.4 }, mito: { n: 25, len: 1.2, r: 0.22 }, ribosomes: 800 } },
  spider: { cell: 'a spider cell', size: 10, radii: [5, 4.4, 4.2], round: 2,
    parts: ['membrane', 'ribosomes', 'dna', 'nucleus', 'mito'],
    inside: { nucleus: { c: [0, 0, 0], r: 2.4 }, mito: { n: 25, len: 1.2, r: 0.22 }, ribosomes: 800 } },
  ape: { cell: 'a body cell', size: 20, radii: [10, 8, 6], round: 2,
    parts: ['membrane', 'ribosomes', 'dna', 'nucleus', 'mito'],
    inside: { nucleus: { c: [1, 0, 0], r: 3.2 }, mito: { n: 60, len: 1.6, r: 0.25 }, ribosomes: 900 } },
};
const KIND_OF_SLUG: Readonly<Record<string, KindId>> = { ecoli: 'bacterium', yeast: 'yeast', arabidopsis: 'plant', fly: 'insect', fireant: 'insect', honeybee: 'insect',
  monarch: 'insect', housespider: 'spider', bonobo: 'ape', human: 'ape' };
const KIND_OF_KIND: Readonly<Record<string, KindId>> = { Bacterium: 'bacterium', Fungus: 'yeast', Plant: 'plant', Insect: 'insect', Spider: 'spider' };
/** Which model to draw for an organism: by its slug, else by the `kind` in the catalog, else an animal cell. */
export const kindOf = (slug: string, kind: string): KindId => KIND_OF_SLUG[slug] ?? KIND_OF_KIND[kind] ?? 'ape';
/**
 * How many DNA threads one cell holds (its chromosomes, counting both copies where there are two). For the ant and the
 * bee, a female's (males have one set); for the spider, a female's 10 pairs and two pairs of X (inferred from the male
 * count, 2n = 20 + X1 X2); for the monarch, the published 2n = 60 (one count from North American males found n = 28).
 */
export const THREADS: Readonly<Record<string, number>> = { ecoli: 1, yeast: 16, arabidopsis: 10, fly: 8, fireant: 32, honeybee: 32, monarch: 60,
  housespider: 24, bonobo: 48, human: 46, neandertal: 46, denisovan: 46 };

/** Parts the two kinds share, and parts only one of them has, in PART_ORDER. */
export function partsCompared(a: KindId, b: KindId): { both: PartId[]; onlyA: PartId[]; onlyB: PartId[] } {
  const pa = new Set(KINDS[a].parts), pb = new Set(KINDS[b].parts);
  return {
    both: PART_ORDER.filter((p) => pa.has(p) && pb.has(p)),
    onlyA: PART_ORDER.filter((p) => pa.has(p) && !pb.has(p)),
    onlyB: PART_ORDER.filter((p) => !pa.has(p) && pb.has(p)),
  };
}

// ---------- building a cell model, in micrometres, centred on the origin ----------
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => { const l = len(a); return mul(a, 1 / (l === 0 ? 1 : l)); };
export function rng(seed: number): () => number {   // small repeatable random numbers, so a model looks the same on every visit
  return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** The point on a rounded box (superellipsoid) with these half-lengths, in direction d. */
export function surface(d: V3, r: V3, n: number): V3 {
  const s = (Math.abs(d[0]) ** n + Math.abs(d[1]) ** n + Math.abs(d[2]) ** n) ** (-1 / n);
  return [d[0] * s * r[0], d[1] * s * r[1], d[2] * s * r[2]];
}
/** Below 1 inside the shape, 1 on its surface, above 1 outside. */
export function shapeLevel(p: V3, r: V3, n: number): number {
  return (Math.abs(p[0] / r[0]) ** n + Math.abs(p[1] / r[1]) ** n + Math.abs(p[2] / r[2]) ** n) ** (1 / n);
}
/** n directions spread evenly over a sphere. */
function spread(n: number): V3[] {
  return Array.from({ length: n }, (_, i): V3 => { const y = 1 - (2 * (i + 0.5)) / n, q = Math.sqrt(1 - y * y), f = i * 2.39996; return [q * Math.cos(f), y, q * Math.sin(f)]; });
}

/** Beads and rods for the renderer (gl.ts): 10 numbers per item, ax ay az, bx by bz, radius, r g b. Colours are left out (zero) and filled in by the page. */
export interface Items { beads: number[]; rods: number[] }
export interface CellModel { parts: Partial<Record<PartId, Items>>; anchors: Partial<Record<PartId, V3>> }

export function buildCell(kindId: KindId, threads: number, seed: number): CellModel {
  const k = KINDS[kindId], { radii: R, round: n, size, inside: o } = k, rnd = rng(seed);
  const ball = (): V3 => unit([rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1]);
  const parts: Partial<Record<PartId, Items>> = {}, anchors: Partial<Record<PartId, V3>> = {};
  const bag = (p: PartId): Items => { const b = parts[p] ?? { beads: [], rods: [] }; parts[p] = b; return b; };
  const bead = (p: PartId, at: V3, r: number): void => { bag(p).beads.push(at[0], at[1], at[2], 0, 0, 0, r, 0, 0, 0); };
  const rod = (p: PartId, a: V3, b: V3, r: number): void => { bag(p).rods.push(a[0], a[1], a[2], b[0], b[1], b[2], r, 0, 0, 0); };
  const inNucleus = (p: V3, margin = 0): boolean => o.nucleus !== undefined && len(sub(p, o.nucleus.c)) < o.nucleus.r + margin;
  const inVacuole = (p: V3, margin = 0): boolean => o.vacuole !== undefined && shapeLevel(sub(p, o.vacuole.c), add(o.vacuole.r, [margin, margin, margin]), 2) < 1;
  /** A random point in the cell's fluid: inside the skin, outside the nucleus and the vacuole. */
  const freeSpot = (margin: number): V3 | null => {
    for (let tries = 0; tries < 400; tries++) {
      const p: V3 = [(rnd() * 2 - 1) * R[0], (rnd() * 2 - 1) * R[1], (rnd() * 2 - 1) * R[2]];
      if (shapeLevel(p, R, n) < 0.92 && !inNucleus(p, margin) && !inVacuole(p, margin)) return p;
    }
    /* c8 ignore next: a safeguard; every kind of cell has room enough that 400 tries always find a spot */
    return null;
  };

  for (const d of spread(1400)) bead('membrane', surface(d, R, n), size * 0.008);
  anchors.membrane = surface([0, 1, 0], R, n);
  if (k.parts.includes('wall')) {
    const W = mul(R, 1 + 0.06 * (2 / size) ** 0.3);
    for (const d of spread(1400)) bead('wall', surface(d, W, n), size * 0.011);
    anchors.wall = surface(unit([0.5, 1, 0]), W, n);
  }
  for (let i = 0; i < o.ribosomes; i++) { const p = freeSpot(size * 0.01); if (p) { bead('ribosomes', p, size * 0.0045); anchors.ribosomes ??= p; } }

  if (o.nucleus) {
    const { c, r } = o.nucleus;
    for (const d of spread(500)) bead('nucleus', add(c, mul(d, r)), size * 0.006);
    anchors.nucleus = add(c, [0, r, 0]);
    for (let t = 0; t < threads; t++) {           // each chromosome wanders in its own patch of the nucleus
      const home = add(c, mul(ball(), Math.cbrt(rnd()) * r * 0.6));
      let p = home, dir = ball();
      for (let s = 0; s < 22; s++) {
        dir = unit(add(add(mul(dir, 0.6), ball()), mul(sub(home, p), 1.2 / r)));
        let q = add(p, mul(dir, r * 0.11));
        if (len(sub(q, c)) > r * 0.9) q = add(c, mul(unit(sub(q, c)), r * 0.9));
        rod('dna', p, q, r * 0.018);
        p = q;
      }
      if (t === 0) anchors.dna = p;
    }
  } else {                                          // a bacterium: one closed loop of DNA, loose in the middle of the cell
    let prev: V3 | null = null, first: V3 | null = null;
    const N = 240;
    for (let i = 0; i <= N; i++) {
      const th = (2 * Math.PI * i) / N, wob = 1 + 0.25 * Math.sin(7 * th) + 0.15 * Math.sin(13 * th + 1);
      const p: V3 = i === N && first ? first : [R[0] * 0.6 * wob * Math.cos(th), R[1] * 0.55 * wob * Math.sin(th) * Math.cos(5 * th), R[2] * 0.55 * Math.sin(3 * th) * wob];
      first ??= p;
      if (prev) rod('dna', prev, p, size * 0.006);
      prev = p;
    }
    anchors.dna = first ?? [0, 0, 0];
  }
  if (o.vacuole) {
    const { c, r } = o.vacuole;
    for (const d of spread(700)) bead('vacuole', add(c, surface(d, r, 2)), size * 0.005);
    anchors.vacuole = add(c, [0, -r[1], 0]);
  }
  if (o.mito) for (let i = 0; i < o.mito.n; i++) {
    const p = freeSpot(o.mito.len), q = p ? add(p, mul(ball(), o.mito.len)) : null;
    if (p && q) { rod('mito', p, q, o.mito.r); anchors.mito ??= mul(add(p, q), 0.5); }
  }
  if (o.chloro !== undefined) for (let i = 0; i < o.chloro; i++) {   // flat discs near the skin, facing out
    const d = ball(), at = mul(surface(d, R, n), 0.86);
    if (inVacuole(at, 1) || inNucleus(at, 2)) continue;
    const out = unit([d[0] / R[0], d[1] / R[1], d[2] / R[2]]);
    rod('chloro', sub(at, mul(out, 0.6)), add(at, mul(out, 0.6)), 2.4);
    anchors.chloro ??= at;
  }
  return { parts, anchors };
}

// ---------- chromosomes: standing side by side to scale, or lying end to end ----------
export interface Pose { a: V3; b: V3 }
/** Each organism's chromosomes standing in a row, all drawn to one scale: A's upwards from just above the middle, B's downwards. */
export function standing(lengthsA: readonly number[], lengthsB: readonly number[], height = 1.6, width = 3.6): { a: Pose[]; b: Pose[] } {
  const longest = Math.max(1, ...lengthsA, ...lengthsB), gap = Math.min(0.16, width / Math.max(lengthsA.length, lengthsB.length, 1));
  const row = (ls: readonly number[], up: number): Pose[] => ls.map((l, i) => {
    const x = (i - (ls.length - 1) / 2) * gap, y0 = 0.08 * up;
    return { a: [x, y0, 0], b: [x, y0 + up * (l / longest) * height, 0] };
  });
  return { a: row(lengthsA, 1), b: row(lengthsB, -1) };
}
/** Each organism's chromosomes end to end along one line, A above and B below. Each genome fills the width: not to the same scale. */
export function lying(lengthsA: readonly number[], lengthsB: readonly number[], width = 3.6, y = 0.75): { a: Pose[]; b: Pose[] } {
  const row = (ls: readonly number[], at: number): Pose[] => {
    const total = ls.reduce((s, l) => s + l, 0), gap = ls.length > 1 ? total * 0.006 : 0, k = width / Math.max(1, total + gap * (ls.length - 1));
    let x = -width / 2;
    return ls.map((l) => { const p: Pose = { a: [x, at, 0], b: [x + l * k, at, 0] }; x += (l + gap) * k; return p; });
  };
  return { a: row(lengthsA, y), b: row(lengthsB, -y) };
}
export const along = (p: Pose, f: number): V3 => add(p.a, mul(sub(p.b, p.a), Math.min(1, Math.max(0, f))));
export const between = (p: Pose, q: Pose, t: number): Pose => ({ a: add(mul(p.a, 1 - t), mul(q.a, t)), b: add(mul(p.b, 1 - t), mul(q.b, t)) });

// ---------- matched genes ----------
/** The pair's matches with `a`'s gene first, whichever way round the file has them. */
export function orient(pair: ComparePair, a: string): Match[] {
  if (pair.a === a) return pair.matches;
  return pair.matches.map((m): Match => [m[4], m[5], m[6], m[7], m[0], m[1], m[2], m[3], m[8], m[9]]);
}
/** The file holding the matches of two organisms: the one that comes first in the catalog's order is named first. */
export const pairFile = (a: { slug: string; order: number }, b: { slug: string; order: number }): string =>
  a.order <= b.order ? `compare/${a.slug}__${b.slug}.json` : `compare/${b.slug}__${a.slug}.json`;

export function median(xs: readonly number[]): number {
  if (xs.length === 0) return 0;
  const s = [...xs].sort((x, y) => x - y), m = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[m] ?? 0 : ((s[m - 1] ?? 0) + (s[m] ?? 0)) / 2;
}

/** Well-known genes, in the order the chapter prefers them as a first example; names as each genome spells them. */
export const FAMOUS: readonly string[] = ['CYCS', 'CYC1', 'Cyt-c-p', 'ACTB', 'ACT1', 'Act5C', 'GAPDH', 'TDH3', 'gapA', 'HSPA9', 'SSC1', 'dnaK', 'H4C1', 'HHF1',
  'HSP90AA1', 'HSC82', 'Hsp83', 'UBB', 'UBI4', 'EEF1A1', 'TEF1', 'tufA'];
/** The match to show first: the one asked for (by either gene's name), else a well-known gene, else the strongest match. */
export function pickMatch(rows: readonly Match[], wanted?: string | null): Match | null {
  if (wanted) {
    const w = wanted.toLowerCase(), hit = rows.find((r) => r[0].toLowerCase() === w) ?? rows.find((r) => r[4].toLowerCase() === w);
    if (hit) return hit;
  }
  for (const f of FAMOUS) { const hit = rows.find((r) => r[0] === f || r[4] === f); if (hit) return hit; }
  return rows.reduce<Match | null>((best, r) => (best === null || r[9] > best[9] ? r : best), null);
}

/** How each column of an alignment compares: the same amino acid, a similar one (BLOSUM62 above zero), a different one, or a gap. */
export type Column = 'same' | 'alike' | 'diff' | 'gap';
export function columns(rowA: string, rowB: string): Column[] {
  return Array.from({ length: Math.min(rowA.length, rowB.length) }, (_, i): Column => {
    const x = rowA.charAt(i), y = rowB.charAt(i);
    if (x === '-' || y === '-') return 'gap';
    if (x === y && x !== 'X') return 'same';
    return pairScore(x, y) > 0 ? 'alike' : 'diff';
  });
}
