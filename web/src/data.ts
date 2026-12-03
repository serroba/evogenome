// Data access. Everything is a static file; sequence is read with HTTP Range requests.
import { revcomp, translate } from './genetics.ts';
import { makeSearch, type Search } from './search.ts';
import { arr, bool, int, num, obj, optional, parse, record, str, tuple, type Infer, type Schema } from './check.ts';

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

// ----- the shapes of the files pipeline/build_genome.py writes -----
const geneCounts = record(int);
export const organismSchema = obj({
  slug: str, common: str, kind: str, blurb: str, order: int, scientific: str, assembly: str, accession: str,
  length: int, genes: geneCounts,
});
export type Organism = Infer<typeof organismSchema>;
export const chromosomeSchema = obj({ name: str, acc: str, type: str, length: int, genes: int, coding: int, density: arr(num) });
export type Chromosome = Infer<typeof chromosomeSchema>;
export const metaSchema = obj({
  slug: str, common: str, kind: str, blurb: str, scientific: str, assembly: str, accession: str, source: str, length: int,
  genes: geneCounts, translation_check: obj({ checked: int, matched: int }), chromosomes: arr(chromosomeSchema),
});
export type Meta = Infer<typeof metaSchema>;
const span = tuple(int, int);
export const transcriptSchema = obj({
  id: str, ex: arr(span), cds: arr(span), pid: str,
  tt: optional(int), mane: optional(int), x: optional(int),
});
export type Transcript = Infer<typeof transcriptSchema>;
export const geneSchema = obj({
  id: str, n: str, lt: str, d: str, b: str, s: int, e: int, st: int, ntx: int, tx: optional(transcriptSchema), guided: optional(int),
});
export type Gene = Infer<typeof geneSchema>;

// ----- the files pipeline/build_archaic.py writes, one folder per ancient individual -----
export const archaicIndexSchema = obj({ id: str, label: str, note: str, citation: str, genes: arr(str), reference: str, source: str, terms: str });
export type ArchaicIndex = Infer<typeof archaicIndexSchema>;
export const variantSchema = obj({ p: int, ref: str, a: str, b: str, dp: int, gq: int, cds: optional(bool) });
export const archaicGeneSchema = obj({
  gene: str, chrom: str, start: int, end: int, cds_length: int, cds_called: int, reference_mismatches: int,
  uncalled_cds: arr(span), min_gq: int, variants: arr(variantSchema),
});
export type ArchaicGene = Infer<typeof archaicGeneSchema>;

export const catalog = (): Promise<Organism[]> => json('catalog.json', arr(organismSchema));
export const meta = (slug: string): Promise<Meta> => json(`${slug}/meta.json`, metaSchema);
export const genesOn = (slug: string, chrom: string): Promise<Gene[]> => json(`${slug}/genes/${encodeURIComponent(chrom)}.json`, arr(geneSchema));

const searches = new Map<string, Search>();
/** Gene search for one organism. Reads small files of <slug>/search/ as needed. */
export function search(slug: string): Search {
  let s = searches.get(slug);
  if (!s) { s = makeSearch((path) => rawJson(`${slug}/search/${path}`)); searches.set(slug, s); }
  return s;
}

const CHUNK = 1 << 15;
const chunks = new Map<string, Promise<string>>(); // most recently used last
function chunk(slug: string, chrom: string, i: number): Promise<string> {
  const key = `${slug}/${chrom}/${i}`;
  let p = chunks.get(key);
  if (p) chunks.delete(key);
  else {
    p = fetch(`${DATA}/${slug}/seq/${encodeURIComponent(chrom)}.seq`, {
      headers: { Range: `bytes=${String(i * CHUNK)}-${String((i + 1) * CHUNK - 1)}` },
    }).then((r) => {
      if (r.status !== 206) throw new Error('This server does not support partial file reads.');
      return r.text();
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
