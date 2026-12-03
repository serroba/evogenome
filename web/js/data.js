// Data access. Everything is a static file; sequence is read with HTTP Range requests.
import { revcomp, translate } from './genetics.js';
import { makeSearch } from './search.js';

const DATA = 'data';
const jsonCache = new Map();

export function json(path) {
  if (!jsonCache.has(path)) {
    jsonCache.set(path, fetch(`${DATA}/${path}`).then((r) => {
      if (!r.ok) throw new Error(`${path}: ${r.status}`);
      return r.json();
    }).catch((e) => { jsonCache.delete(path); throw e; }));
  }
  return jsonCache.get(path);
}
export const optionalJson = (path) => json(path).catch(() => null);

export const catalog = () => json('catalog.json');
export const meta = (slug) => json(`${slug}/meta.json`);
export const genesOn = (slug, chrom) => json(`${slug}/genes/${encodeURIComponent(chrom)}.json`);

const searches = new Map();
/** Gene search for one organism: { query(text), exact(name) }. Reads small files of <slug>/search/ as needed. */
export function search(slug) {
  if (!searches.has(slug)) searches.set(slug, makeSearch((path) => json(`${slug}/search/${path}`)));
  return searches.get(slug);
}

const CHUNK = 1 << 15;
const chunks = new Map(); // key -> Promise<string>, most recently used last
function chunk(slug, chrom, i) {
  const key = `${slug}/${chrom}/${i}`;
  let p = chunks.get(key);
  if (p) chunks.delete(key);
  else {
    p = fetch(`${DATA}/${slug}/seq/${encodeURIComponent(chrom)}.seq`, {
      headers: { Range: `bytes=${i * CHUNK}-${(i + 1) * CHUNK - 1}` },
    }).then((r) => {
      if (r.status !== 206) throw new Error('This server does not support partial file reads.');
      return r.text();
    }).catch((e) => { chunks.delete(key); throw e; });
  }
  chunks.set(key, p);
  if (chunks.size > 400) chunks.delete(chunks.keys().next().value);
  return p;
}

/** Bases [start, end) of a chromosome, forward strand, as an upper-case string. */
export async function seq(slug, chrom, start, end) {
  start = Math.max(0, Math.floor(start)); end = Math.ceil(end);
  if (end <= start) return '';
  const first = Math.floor(start / CHUNK), last = Math.floor((end - 1) / CHUNK);
  const parts = await Promise.all(Array.from({ length: last - first + 1 }, (_, k) => chunk(slug, chrom, first + k)));
  return parts.join('').slice(start - first * CHUNK, end - first * CHUNK);
}

/** Find a gene by its exact name. Returns { chrom, gene } or null. */
export async function findGene(slug, name) {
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
export async function readCoding(slug, chrom, gene) {
  const tx = gene.tx;
  if (!tx || !tx.cds.length) return null;
  const parts = await Promise.all(tx.cds.map(([s, e]) => seq(slug, chrom, s, e)));
  let cds = parts.join('');
  const pos = [];
  for (const [s, e] of tx.cds) for (let p = s; p < e; p++) pos.push(p);
  if (gene.st < 0) { cds = revcomp(cds); pos.reverse(); }
  return { cds, pos, tt: tx.tt || 1, protein: translate(cds, tx.tt || 1) };
}
