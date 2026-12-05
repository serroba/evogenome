// Data access. Everything is a static file; sequence is read with HTTP Range requests.
import { revcomp, translate } from './genetics.ts';
import { makeSearch, type Search } from './search.ts';
import { arr, parse, type Schema } from './check.ts';
import { apply, headBytes, parseBlock, parseHead, type ArcBlock, type ArcHead } from './arc.ts';
import {
  archaicLettersSchema, archaicWindowsSchema, geneSchema, metaSchema, organismSchema, type ArchaicLetters, type ArchaicWindows, type Gene, type Meta, type Organism,
} from './schemas.ts';
export * from './schemas.ts';

const DATA = 'data';
const jsonCache = new Map<string, Promise<unknown>>();

/** Fetches and parses one JSON file of the data folder, once. Unchecked: pass the result through a schema. */
export function rawJson(path: string): Promise<unknown> {
  let p = jsonCache.get(path);
  if (!p) {
    p = fetch(`${DATA}/${path}`).then(async (r): Promise<unknown> => {
      if (!r.ok) throw new Error(`${path}: ${String(r.status)}`);
      return r.json();
    }).catch((e: unknown) => { jsonCache.delete(path); throw e; });
    jsonCache.set(path, p);
  }
  return p;
}
/** One JSON file of the data folder, checked against `schema`. */
export const json = async <T>(path: string, schema: Schema<T>): Promise<T> => parse(schema, await rawJson(path), path);
/** Like json, but null when the file is missing or does not have the expected shape (the error is logged). */
export const optionalJson = <T>(path: string, schema: Schema<T>): Promise<T | null> =>
  json(path, schema).catch((e: unknown) => { if (e instanceof Error && e.name === 'DataError') console.warn(e); return null; });

export const catalog = (): Promise<Organism[]> => json('catalog.json', arr(organismSchema));

// The Altai Neandertal and the Denisovan are shown as organisms of their own: the human reference's chromosomes and
// genes, with their own letters (archaic/letters/, `evo build archaic-letters`). Their DNA was read against the human
// reference, so they share its positions. Hand-written teaching text: NOT yet reviewed by a biologist.
export const ARCHAIC: Readonly<Record<string, { who: string; common: string; scientific: string; blurb: string }>> = {
  neandertal: {
    who: 'Altai', common: 'Neandertal', scientific: 'Homo neanderthalensis (the Altai Neandertal, Denisova 5)',
    blurb: 'A Neandertal woman who lived in the Altai Mountains of Siberia more than 50,000 years ago. Her genome was read from a toe bone.',
  },
  denisovan: {
    who: 'Denisova', common: 'Denisovan', scientific: 'Denisova hominin (Denisova 3)',
    blurb: 'A girl of a group of humans first known from her DNA, found in Denisova Cave in Siberia, more than 50,000 years old. Her genome was read from a finger bone.',
  },
};
export const isArchaic = (slug: string): boolean => Object.hasOwn(ARCHAIC, slug);
/** Whose files hold an organism's chromosomes and genes: the human reference's, for the archaic genomes. */
const own = (slug: string): string => (isArchaic(slug) ? 'human' : slug);
const ARCHAIC_KIND = 'Archaic human';
let lettersIndexP: Promise<ArchaicLetters | null> | undefined;
/** archaic/letters/index.json, or null when the archaic letters have not been built. */
const lettersIndex = (): Promise<ArchaicLetters | null> => (lettersIndexP ??= optionalJson('archaic/letters/index.json', archaicLettersSchema));
/** The catalog, and the archaic genomes after it when their letters have been built. */
export async function compareCatalog(): Promise<Organism[]> {
  const [orgs, built] = await Promise.all([catalog(), lettersIndex()]);
  const human = orgs.find((o) => o.slug === 'human');
  if (!built || !human) return orgs;
  let order = Math.max(...orgs.map((o) => o.order));
  const extra = built.individuals.flatMap((i) => {
    const a = ARCHAIC[i.slug];
    return a ? [{ ...human, slug: i.slug, common: a.common, scientific: a.scientific, blurb: a.blurb, kind: ARCHAIC_KIND, order: ++order, assembly: `${human.assembly}, letters moved from hg19` }] : [];
  });
  return [...orgs, ...extra];
}
export async function meta(slug: string): Promise<Meta> {
  const m = await json(`${own(slug)}/meta.json`, metaSchema), a = ARCHAIC[slug];
  return a ? { ...m, slug, common: a.common, scientific: a.scientific, blurb: a.blurb, kind: ARCHAIC_KIND } : m;
}
export const genesOn = (slug: string, chrom: string): Promise<Gene[]> => json(`${own(slug)}/genes/${encodeURIComponent(chrom)}.json`, arr(geneSchema));

const searches = new Map<string, Search>();
/** Gene search for one organism. Reads small files of <slug>/search/ as needed. */
export function search(slug: string): Search {
  let s = searches.get(slug);
  if (!s) { s = makeSearch((path) => rawJson(`${own(slug)}/search/${path}`)); searches.set(slug, s); }
  return s;
}

// Letters are stored two bits each in <slug>/seq/<chrom>.seq2 (format: rust/evo/src/letters.rs): a 16-byte header,
// a list of the stretches that are not A, C, G or T, then four letters a byte. The header and list are read once
// per chromosome, then only the bytes of the letters asked for.
const CHUNK = 1 << 15; // letters; a multiple of 4, so a chunk starts on a byte
const MAGIC = 'EVOSEQ2\0';
const ACGT = Array.from({ length: 256 }, (_, b) => [6, 4, 2, 0].map((s) => 'ACGT'.charAt((b >> s) & 3)).join(''));
interface Packed { path: string; length: number; body: number; stretches: [number, number, string][] }
const heads = new Map<string, Promise<Packed>>();

async function bytes(path: string, from: number, to: number): Promise<Uint8Array> {
  const r = await fetch(`${DATA}/${path}`, { headers: { Range: `bytes=${String(from)}-${String(to - 1)}` } });
  if (!r.ok) throw new Error(`${path}: ${String(r.status)}`);
  if (r.status !== 206) throw new Error('This server does not support partial file reads.');
  return new Uint8Array(await r.arrayBuffer());
}

function head(slug: string, chrom: string): Promise<Packed> {
  const path = `${slug}/seq/${encodeURIComponent(chrom)}.seq2`;
  let p = heads.get(path);
  if (!p) {
    p = (async (): Promise<Packed> => {
      const h = await bytes(path, 0, 16), v = new DataView(h.buffer, h.byteOffset, h.byteLength);
      if (h.length < 16 || String.fromCharCode(...h.subarray(0, 8)) !== MAGIC) throw new Error(`${path}: not a .seq2 file`);
      const length = v.getUint32(8, true), k = v.getUint32(12, true), body = 16 + 9 * k;
      const list = k > 0 ? await bytes(path, 16, body) : new Uint8Array(0), w = new DataView(list.buffer, list.byteOffset, list.byteLength);
      const stretches = Array.from({ length: k }, (_, i): [number, number, string] =>
        [w.getUint32(9 * i, true), w.getUint32(9 * i + 4, true), String.fromCharCode(list[9 * i + 8] ?? 0)]);
      return { path, length, body, stretches };
    })().catch((e: unknown) => { heads.delete(path); throw e; });
    heads.set(path, p);
  }
  return p;
}

/** Letters [a, b) of a packed chromosome, b at most its length. */
async function unpack(f: Packed, a: number, b: number): Promise<string> {
  const raw = await bytes(f.path, f.body + a / 4, f.body + Math.ceil(b / 4));
  let s = '';
  for (const x of raw) s += ACGT[x] ?? '';
  s = s.slice(0, b - a);
  for (const [start, n, letter] of f.stretches) {
    const from = Math.max(start, a), to = Math.min(start + n, b);
    if (from < to) s = s.slice(0, from - a) + letter.repeat(to - from) + s.slice(to - a);
  }
  return s;
}

const chunks = new Map<string, Promise<string>>(); // most recently used last
function chunk(slug: string, chrom: string, i: number): Promise<string> {
  const key = `${slug}/${chrom}/${i}`;
  let p = chunks.get(key);
  if (p) chunks.delete(key);
  else {
    p = head(slug, chrom).then((f) => {
      const a = Math.min(i * CHUNK, f.length);
      return a < f.length ? unpack(f, a, Math.min(a + CHUNK, f.length)) : '';
    }).catch((e: unknown) => { chunks.delete(key); throw e; });
  }
  chunks.set(key, p);
  const oldest = chunks.keys().next();
  if (chunks.size > 400 && oldest.done !== true) chunks.delete(oldest.value);
  return p;
}

/** Bases [start, end) of a chromosome, forward strand, as an upper-case string. */
export async function seq(slug: string, chrom: string, start: number, end: number): Promise<string> {
  start = Math.max(0, Math.floor(start)); end = Math.ceil(end);
  if (end <= start) return '';
  if (isArchaic(slug)) return apply(await seq('human', chrom, start, end), start, await arcBlocks(slug, chrom, start, end));
  const first = Math.floor(start / CHUNK), last = Math.floor((end - 1) / CHUNK);
  const parts = await Promise.all(Array.from({ length: last - first + 1 }, (_, k) => chunk(slug, chrom, first + k)));
  return parts.join('').slice(start - first * CHUNK, end - first * CHUNK);
}

/** Find a gene by its exact name. Returns { chrom, gene } or null. */
export async function findGene(slug: string, name: string): Promise<{ chrom: string; gene: Gene } | null> {
  const [hit] = await search(slug).exact(name);
  if (!hit) return null;
  const genes = await genesOn(slug, hit[1]);
  const gene = genes.find((g) => g.n === hit[0] && g.s === hit[2]);
  return gene ? { chrom: hit[1], gene } : null;
}

/**
 * Read a gene the way a cell does: join the coding pieces, flip to the gene's
 * own strand, translate. `pos[i]` is the chromosome position of coding base i.
 */
export interface Coding { cds: string; pos: number[]; tt: number; protein: string }
export async function readCoding(slug: string, chrom: string, gene: Gene): Promise<Coding | null> {
  const tx = gene.tx;
  if (!tx || tx.cds.length === 0) return null;
  const parts = await Promise.all(tx.cds.map(([s, e]) => seq(slug, chrom, s, e)));
  let cds = parts.join('');
  const pos: number[] = [];
  for (const [s, e] of tx.cds) for (let p = s; p < e; p++) pos.push(p);
  if (gene.st < 0) { cds = revcomp(cds); pos.reverse(); }
  return { cds, pos, tt: tx.tt ?? 1, protein: translate(cds, tx.tt ?? 1) };
}

// ----- the archaic genomes' own letters (format: rust/evo/src/archaic_letters.rs; reading: arc.ts) -----
/** Stands for a chromosome with no letters built: nothing read. */
const NOTHING: ArcBlock = { from: 0, to: Infinity, gaps: [[0, Infinity]], sites: new Map() };
const arcHeads = new Map<string, Promise<ArcHead | null>>(), arcHeadsDone = new Map<string, ArcHead | null>();
const arcPath = (slug: string, chrom: string): string => `archaic/letters/${ARCHAIC[slug]?.who ?? ''}/${encodeURIComponent(chrom)}.arc`;
/** The head of an archaic genome's chromosome, or null if it has no letters built (not asked for at all when
 * index.json does not list the chromosome: Y and the mitochondrion, for example). */
function arcHead(slug: string, chrom: string): Promise<ArcHead | null> {
  const path = arcPath(slug, chrom);
  let p = arcHeads.get(path);
  if (!p) {
    p = (async (): Promise<ArcHead | null> => ((await lettersIndex())?.chromosomes.includes(chrom) === true
      ? parseHead(await bytes(path, 0, headBytes(await bytes(path, 0, 20)))) : null))()
      .catch((e: unknown) => { console.warn(e); return null; })
      .then((h) => { arcHeadsDone.set(path, h); return h; });
    arcHeads.set(path, p);
  }
  return p;
}
const arcs = new Map<string, Promise<ArcBlock>>(), arcsDone = new Map<string, ArcBlock>();   // most recently used last
function arcBlock(slug: string, chrom: string, h: ArcHead, k: number): Promise<ArcBlock> {
  const key = `${slug}/${chrom}/${String(k)}`;
  let p = arcs.get(key);
  if (p) arcs.delete(key);
  else {
    p = bytes(arcPath(slug, chrom), h.offsets[k] ?? 0, h.offsets[k + 1] ?? 0).then((b) => parseBlock(h, k, b));
    p.then((b) => { arcsDone.set(key, b); }, (e: unknown) => { console.warn(e); arcs.delete(key); });
  }
  arcs.set(key, p);
  const oldest = arcs.keys().next();
  if (arcs.size > 300 && oldest.done !== true) { arcs.delete(oldest.value); arcsDone.delete(oldest.value); }
  return p;
}
/** The blocks of an archaic genome covering [start, end) of a chromosome. */
export async function arcBlocks(slug: string, chrom: string, start: number, end: number): Promise<ArcBlock[]> {
  const h = await arcHead(slug, chrom);
  if (!h) return [NOTHING];
  const first = Math.floor(Math.max(0, start) / h.block), last = Math.min(h.offsets.length - 2, Math.floor((Math.max(start, end) - 1) / h.block));
  return Promise.all(Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => arcBlock(slug, chrom, h, first + i)));
}
/** The block holding position `p`, if it is here already: undefined while it loads (then `ready` is called once). */
export function arcBlockNow(slug: string, chrom: string, p: number, ready: () => void): ArcBlock | undefined {
  const known = arcHeadsDone.get(arcPath(slug, chrom));
  if (known === null) return NOTHING;
  if (known === undefined) { void arcHead(slug, chrom).then(ready); return undefined; }
  const k = Math.floor(p / known.block), b = arcsDone.get(`${slug}/${chrom}/${String(k)}`);
  if (b) return b;
  if (k < 0 || k >= known.offsets.length - 1) return NOTHING;
  void arcBlock(slug, chrom, known, k).then(ready, () => undefined);
  return undefined;
}
/** Per pair of the reference and the two archaic genomes, along each chromosome: letters both read, and letters that differ. */
export const archaicWindows = (): Promise<ArchaicWindows> => json('archaic/letters/windows.json', archaicWindowsSchema);
