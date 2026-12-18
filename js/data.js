// Data access. Everything is a static file; sequence is read with HTTP Range requests.
import { revcomp, translate } from "./genetics.js?v=2b8e2b06df56";
import { makeSearch } from "./search.js?v=2b8e2b06df56";
import { arr, parse } from "./check.js?v=2b8e2b06df56";
import { apply, headBytes, parseBlock, parseHead } from "./arc.js?v=2b8e2b06df56";
import { archaicLettersSchema, archaicWindowsSchema, geneSchema, metaSchema, organismSchema, } from "./schemas.js?v=2b8e2b06df56";
export * from "./schemas.js?v=2b8e2b06df56";
const DATA = 'data';
const jsonCache = new Map();
/** Fetches and parses one JSON file of the data folder, once. Unchecked: pass the result through a schema. */
export function rawJson(path) {
    let p = jsonCache.get(path);
    if (!p) {
        p = fetch(`${DATA}/${path}`).then(async (r) => {
            if (!r.ok)
                throw new Error(`${path}: ${String(r.status)}`);
            return r.json();
        }).catch((e) => { jsonCache.delete(path); throw e; });
        jsonCache.set(path, p);
    }
    return p;
}
/** One JSON file of the data folder, checked against `schema`. */
export const json = async (path, schema) => parse(schema, await rawJson(path), path);
/** Like json, but null when the file is missing or does not have the expected shape (the error is logged). */
export const optionalJson = (path, schema) => json(path, schema).catch((e) => { if (e instanceof Error && e.name === 'DataError')
    console.warn(e); return null; });
export const catalog = () => json('catalog.json', arr(organismSchema));
// The Altai Neandertal and the Denisovan are shown as organisms of their own: the human reference's chromosomes and
// genes, with their own letters (archaic/letters/, `evo build archaic-letters`). Their DNA was read against the human
// reference, so they share its positions. Hand-written teaching text: NOT yet reviewed by a biologist.
export const ARCHAIC = {
    neandertal: {
        who: 'Altai', common: 'Neandertal', scientific: 'Homo neanderthalensis (the Altai Neandertal, Denisova 5)',
        blurb: 'A Neandertal woman who lived in the Altai Mountains of Siberia more than 50,000 years ago. Her genome was read from a toe bone.',
    },
    denisovan: {
        who: 'Denisova', common: 'Denisovan', scientific: 'Denisova hominin (Denisova 3)',
        blurb: 'A girl of a group of humans first known from her DNA, found in Denisova Cave in Siberia, more than 50,000 years old. Her genome was read from a finger bone.',
    },
};
export const isArchaic = (slug) => Object.hasOwn(ARCHAIC, slug);
/** Whose files hold an organism's chromosomes and genes: the human reference's, for the archaic genomes. */
const own = (slug) => (isArchaic(slug) ? 'human' : slug);
const ARCHAIC_KIND = 'Archaic human';
let lettersIndexP;
/** archaic/letters/index.json, or null when the archaic letters have not been built. */
const lettersIndex = () => (lettersIndexP ??= optionalJson('archaic/letters/index.json', archaicLettersSchema));
/** The catalog, and the archaic genomes after it when their letters have been built. */
export async function compareCatalog() {
    const [orgs, built] = await Promise.all([catalog(), lettersIndex()]);
    const human = orgs.find((o) => o.slug === 'human');
    if (!built || !human)
        return orgs;
    let order = Math.max(...orgs.map((o) => o.order));
    const extra = built.individuals.flatMap((i) => {
        const a = ARCHAIC[i.slug];
        return a ? [{ ...human, slug: i.slug, common: a.common, scientific: a.scientific, blurb: a.blurb, kind: ARCHAIC_KIND, order: ++order, assembly: `${human.assembly}, letters moved from hg19` }] : [];
    });
    return [...orgs, ...extra];
}
export async function meta(slug) {
    const m = await json(`${own(slug)}/meta.json`, metaSchema), a = ARCHAIC[slug];
    return a ? { ...m, slug, common: a.common, scientific: a.scientific, blurb: a.blurb, kind: ARCHAIC_KIND } : m;
}
export const genesOn = (slug, chrom) => json(`${own(slug)}/genes/${encodeURIComponent(chrom)}.json`, arr(geneSchema));
const searches = new Map();
/** Gene search for one organism. Reads small files of <slug>/search/ as needed. */
export function search(slug) {
    let s = searches.get(slug);
    if (!s) {
        s = makeSearch((path) => rawJson(`${own(slug)}/search/${path}`));
        searches.set(slug, s);
    }
    return s;
}
// Letters are stored two bits each in <slug>/seq/<chrom>.seq2 (format: rust/evo/src/letters.rs): a 16-byte header,
// a list of the stretches that are not A, C, G or T, then four letters a byte. The header and list are read once
// per chromosome, then only the bytes of the letters asked for.
const CHUNK = 1 << 15; // letters; a multiple of 4, so a chunk starts on a byte
const MAGIC = 'EVOSEQ2\0';
const ACGT = Array.from({ length: 256 }, (_, b) => [6, 4, 2, 0].map((s) => 'ACGT'.charAt((b >> s) & 3)).join(''));
const heads = new Map();
async function bytes(path, from, to) {
    const r = await fetch(`${DATA}/${path}`, { headers: { Range: `bytes=${String(from)}-${String(to - 1)}` } });
    if (!r.ok)
        throw new Error(`${path}: ${String(r.status)}`);
    if (r.status !== 206)
        throw new Error('This server does not support partial file reads.');
    return new Uint8Array(await r.arrayBuffer());
}
function head(slug, chrom) {
    const path = `${slug}/seq/${encodeURIComponent(chrom)}.seq2`;
    let p = heads.get(path);
    if (!p) {
        p = (async () => {
            const h = await bytes(path, 0, 16), v = new DataView(h.buffer, h.byteOffset, h.byteLength);
            if (h.length < 16 || String.fromCharCode(...h.subarray(0, 8)) !== MAGIC)
                throw new Error(`${path}: not a .seq2 file`);
            const length = v.getUint32(8, true), k = v.getUint32(12, true), body = 16 + 9 * k;
            const list = k > 0 ? await bytes(path, 16, body) : new Uint8Array(0), w = new DataView(list.buffer, list.byteOffset, list.byteLength);
            const stretches = Array.from({ length: k }, (_, i) => [w.getUint32(9 * i, true), w.getUint32(9 * i + 4, true), String.fromCharCode(list[9 * i + 8] ?? 0)]);
            return { path, length, body, stretches };
        })().catch((e) => { heads.delete(path); throw e; });
        heads.set(path, p);
    }
    return p;
}
/** Letters [a, b) of a packed chromosome, b at most its length. */
async function unpack(f, a, b) {
    const raw = await bytes(f.path, f.body + a / 4, f.body + Math.ceil(b / 4));
    let s = '';
    for (const x of raw)
        s += ACGT[x] ?? '';
    s = s.slice(0, b - a);
    for (const [start, n, letter] of f.stretches) {
        const from = Math.max(start, a), to = Math.min(start + n, b);
        if (from < to)
            s = s.slice(0, from - a) + letter.repeat(to - from) + s.slice(to - a);
    }
    return s;
}
const chunks = new Map(); // most recently used last
function chunk(slug, chrom, i) {
    const key = `${slug}/${chrom}/${i}`;
    let p = chunks.get(key);
    if (p)
        chunks.delete(key);
    else {
        p = head(slug, chrom).then((f) => {
            const a = Math.min(i * CHUNK, f.length);
            return a < f.length ? unpack(f, a, Math.min(a + CHUNK, f.length)) : '';
        }).catch((e) => { chunks.delete(key); throw e; });
    }
    chunks.set(key, p);
    const oldest = chunks.keys().next();
    if (chunks.size > 400 && oldest.done !== true)
        chunks.delete(oldest.value);
    return p;
}
/** Bases [start, end) of a chromosome, forward strand, as an upper-case string. */
export async function seq(slug, chrom, start, end) {
    start = Math.max(0, Math.floor(start));
    end = Math.ceil(end);
    if (end <= start)
        return '';
    if (isArchaic(slug))
        return apply(await seq('human', chrom, start, end), start, await arcBlocks(slug, chrom, start, end));
    const first = Math.floor(start / CHUNK), last = Math.floor((end - 1) / CHUNK);
    const parts = await Promise.all(Array.from({ length: last - first + 1 }, (_, k) => chunk(slug, chrom, first + k)));
    return parts.join('').slice(start - first * CHUNK, end - first * CHUNK);
}
/** Find a gene by its exact name. Returns { chrom, gene } or null. */
export async function findGene(slug, name) {
    const [hit] = await search(slug).exact(name);
    if (!hit)
        return null;
    const genes = await genesOn(slug, hit[1]);
    const gene = genes.find((g) => g.n === hit[0] && g.s === hit[2]);
    return gene ? { chrom: hit[1], gene } : null;
}
export async function readCoding(slug, chrom, gene) {
    const tx = gene.tx;
    if (!tx || tx.cds.length === 0)
        return null;
    const parts = await Promise.all(tx.cds.map(([s, e]) => seq(slug, chrom, s, e)));
    let cds = parts.join('');
    const pos = [];
    for (const [s, e] of tx.cds)
        for (let p = s; p < e; p++)
            pos.push(p);
    if (gene.st < 0) {
        cds = revcomp(cds);
        pos.reverse();
    }
    return { cds, pos, tt: tx.tt ?? 1, protein: translate(cds, tx.tt ?? 1) };
}
// ----- the archaic genomes' own letters (format: rust/evo/src/archaic_letters.rs; reading: arc.ts) -----
/** Stands for a chromosome with no letters built: nothing read. */
const NOTHING = { from: 0, to: Infinity, gaps: [[0, Infinity]], sites: new Map() };
const arcHeads = new Map(), arcHeadsDone = new Map();
const arcPath = (slug, chrom) => `archaic/letters/${ARCHAIC[slug]?.who ?? ''}/${encodeURIComponent(chrom)}.arc`;
/** The head of an archaic genome's chromosome, or null if it has no letters built (not asked for at all when
 * index.json does not list the chromosome: Y and the mitochondrion, for example). */
function arcHead(slug, chrom) {
    const path = arcPath(slug, chrom);
    let p = arcHeads.get(path);
    if (!p) {
        p = (async () => ((await lettersIndex())?.chromosomes.includes(chrom) === true
            ? parseHead(await bytes(path, 0, headBytes(await bytes(path, 0, 20)))) : null))()
            .catch((e) => { console.warn(e); return null; })
            .then((h) => { arcHeadsDone.set(path, h); return h; });
        arcHeads.set(path, p);
    }
    return p;
}
const arcs = new Map(), arcsDone = new Map(); // most recently used last
function arcBlock(slug, chrom, h, k) {
    const key = `${slug}/${chrom}/${String(k)}`;
    let p = arcs.get(key);
    if (p)
        arcs.delete(key);
    else {
        p = bytes(arcPath(slug, chrom), h.offsets[k] ?? 0, h.offsets[k + 1] ?? 0).then((b) => parseBlock(h, k, b));
        p.then((b) => { arcsDone.set(key, b); }, (e) => { console.warn(e); arcs.delete(key); });
    }
    arcs.set(key, p);
    const oldest = arcs.keys().next();
    if (arcs.size > 300 && oldest.done !== true) {
        arcs.delete(oldest.value);
        arcsDone.delete(oldest.value);
    }
    return p;
}
/** The blocks of an archaic genome covering [start, end) of a chromosome. */
export async function arcBlocks(slug, chrom, start, end) {
    const h = await arcHead(slug, chrom);
    if (!h)
        return [NOTHING];
    const first = Math.floor(Math.max(0, start) / h.block), last = Math.min(h.offsets.length - 2, Math.floor((Math.max(start, end) - 1) / h.block));
    return Promise.all(Array.from({ length: Math.max(0, last - first + 1) }, (_, i) => arcBlock(slug, chrom, h, first + i)));
}
/** The block holding position `p`, if it is here already: undefined while it loads (then `ready` is called once). */
export function arcBlockNow(slug, chrom, p, ready) {
    const known = arcHeadsDone.get(arcPath(slug, chrom));
    if (known === null)
        return NOTHING;
    if (known === undefined) {
        void arcHead(slug, chrom).then(ready);
        return undefined;
    }
    const k = Math.floor(p / known.block), b = arcsDone.get(`${slug}/${chrom}/${String(k)}`);
    if (b)
        return b;
    if (k < 0 || k >= known.offsets.length - 1)
        return NOTHING;
    void arcBlock(slug, chrom, known, k).then(ready, () => undefined);
    return undefined;
}
/** Per pair of the reference and the two archaic genomes, along each chromosome: letters both read, and letters that differ. */
export const archaicWindows = () => json('archaic/letters/windows.json', archaicWindowsSchema);
//# sourceMappingURL=data.js.map