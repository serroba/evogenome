// Gene search over the chunked index that pipeline/build_genome.py writes (see search_index there).
// Nothing here downloads the whole gene list: index.json names the first entry of every file, a binary
// search picks the file, and a search reads one or two files of a few kilobytes each.

/** How typed text is split into words. Must match search_words in pipeline/build_genome.py. */
export const words = (text: string): string[] => (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 1);

/** Number of the first entry of a sorted list that is not below `key`. */
function lowerBound(list: readonly string[], key: string): number {
  let lo = 0, hi = list.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if ((list[mid] ?? '') < key) lo = mid + 1; else hi = mid; }
  return lo;
}
// The file an entry could start in: matches may begin at the end of the file before the first one that starts at or after it.
const startFile = (firsts: readonly string[], key: string): number => Math.max(0, lowerBound(firsts, key) - 1);

import { arr, int, obj, parse, str, tuple, type Infer } from './check.ts';

const indexSchema = obj({ rows: int, names: arr(str), words: arr(str) });
const rowSchema = tuple(str, str, int, int, str, str);
/** One gene in the search index: [name, chromosome, start, end, description, biotype]. */
export type Row = Infer<typeof rowSchema>;
const nameFileSchema = arr(rowSchema);
const wordFileSchema = arr(tuple(str, arr(int)));

const WORD_FILES = 3;   // most word files read for one typed word; a short prefix such as "pr" can span many

/**
 * `load(path)` returns the parsed JSON of one file of an organism's search/ folder.
 * Rows are [name, chromosome, start, end, description, biotype].
 */
export interface Search {
  query: (text: string, limit?: number) => Promise<Row[]>;
  exact: (name: string) => Promise<Row[]>;
  byName: (term: string, limit: number) => Promise<Row[]>;
  byWords: (typed: string[], limit: number) => Promise<Row[]>;
}
export function makeSearch(load: (path: string) => Promise<unknown>): Search {
  // The same file comes back as the same checked array, so the same gene is the same object.
  const checked = new Map<string, Promise<unknown>>();
  const get = <T>(path: string, schema: (v: unknown, p: string) => T): Promise<T> => {
    let p = checked.get(path) as Promise<T> | undefined;
    if (!p) {
      p = load(path).then((v) => parse(schema, v, path));
      p.catch(() => checked.delete(path));
      checked.set(path, p);
    }
    return p;
  };
  const index = () => get('index.json', indexSchema);
  const nameFile = (i: number) => get(`n/${String(i)}.json`, nameFileSchema);
  const wordFile = (i: number) => get(`w/${String(i)}.json`, wordFileSchema);

  /** Genes whose name starts with `term` (lower case), in name order, so an exact match comes first. */
  async function byName(term: string, limit: number): Promise<Row[]> {
    const idx = await index(), out: Row[] = [];
    for (let f = startFile(idx.names, term); f < idx.names.length && out.length < limit; f++) {
      for (const row of await nameFile(f)) {
        const name = row[0].toLowerCase();
        if (name.startsWith(term)) { out.push(row); if (out.length >= limit) break; } else if (name > term) return out;
      }
    }
    return out;
  }

  /** Every gene with exactly this name, ignoring case; the same spelling first. */
  async function exact(name: string): Promise<Row[]> {
    const term = name.toLowerCase();
    const rows = (await byName(term, 64)).filter((r) => r[0].toLowerCase() === term);
    return [...rows.filter((r) => r[0] === name), ...rows.filter((r) => r[0] !== name)];
  }

  /** Gene numbers for words starting with `prefix`, or for exactly that word. Ascending within a word. */
  async function numbers(prefix: string, whole: boolean, enough: number): Promise<number[]> {
    const idx = await index(), out: number[] = [];
    const first = startFile(idx.words, prefix);
    for (let f = first; f < idx.words.length && f < first + WORD_FILES; f++) {
      for (const [word, ids] of await wordFile(f)) {
        if (whole ? word === prefix : word.startsWith(prefix)) { for (const id of ids) out.push(id); if (whole || out.length >= enough) return out; } else if (word > prefix) return out;
      }
    }
    return out;
  }

  /** Genes whose description has every typed word; the last word may be unfinished. */
  async function byWords(typed: string[], limit: number): Promise<Row[]> {
    if (typed.length === 0) return [];
    const idx = await index(), last = typed.length - 1;
    const lists = await Promise.all(typed.map((w, k) => numbers(w, k < last, typed.length === 1 ? limit : Infinity)));
    let ids = [...new Set(lists[last] ?? [])];
    for (const list of lists.slice(0, last)) { const has = new Set(list); ids = ids.filter((id) => has.has(id)); }
    if (typed.length > 1) ids.sort((a, b) => a - b);
    ids = ids.slice(0, limit);
    const files = await Promise.all([...new Set(ids.map((id) => Math.floor(id / idx.rows)))].map(async (f) => [f, await nameFile(f)] as const));
    const rows = new Map(files);
    return ids.flatMap((id) => { const row = rows.get(Math.floor(id / idx.rows))?.[id % idx.rows]; return row ? [row] : []; });
  }

  /** What the search box shows: names that start with the text, then descriptions that mention it. */
  async function query(text: string, limit = 8): Promise<Row[]> {
    const term = text.trim().toLowerCase();
    if (term.length < 2) return [];
    const hits = await byName(term, limit);
    if (hits.length >= limit) return hits;
    const seen = new Set<Row>(hits);
    // rows come from the same cached files, so the same gene is the same object
    for (const row of await byWords(words(term), limit + hits.length)) if (!seen.has(row) && hits.length < limit) hits.push(row);
    return hits;
  }

  return { query, exact, byName, byWords };
}
