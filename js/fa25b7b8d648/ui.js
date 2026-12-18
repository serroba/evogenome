/** The public static build ships without the separate genome store. */
export const publicPreview = typeof document !== 'undefined' && document.documentElement.hasAttribute('data-preview');
/** Public media travels alongside the versioned modules. The full explorer serves it at the site root. */
export function asset(file) {
    return publicPreview ? new URL(file, import.meta.url).href : file;
}
const flat = (kids) => kids.flatMap((k) => (k == null || k === false ? [] : typeof k === 'string' || k instanceof Node ? [k] : flat(k)));
export function el(tag, attrs = {}, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
        if (typeof v === 'function') {
            if (!k.startsWith('on'))
                throw new TypeError(`${k}: only on… attributes take a function`);
            e.addEventListener(k.slice(2), v);
        }
        else if (k === 'class')
            e.className = String(v ?? '');
        else if (v !== false && v != null)
            e.setAttribute(k, v === true ? '' : String(v));
    }
    e.append(...flat(kids));
    return e;
}
/** Replace an element's children, skipping null/false entries. */
export const put = (node, ...kids) => { node.replaceChildren(...flat(kids)); };
export const fmt = (n) => Math.round(n).toLocaleString('en-US');
export function bp(n) {
    if (n >= 1e9)
        return `${(n / 1e9).toFixed(2)} billion letters`;
    if (n >= 1e6)
        return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)} million letters`;
    if (n >= 1e4)
        return `${fmt(n / 1e3)} thousand letters`;
    return `${fmt(n)} letters`;
}
export const link = (slug, chrom, gene) => '#/' + [slug, chrom, gene && 'gene', gene].filter((x) => typeof x === 'string' && x !== '').map(encodeURIComponent).join('/');
export const chromLabel = (c) => c.type === 'Mitochondrion' ? 'Mitochondrion' : c.type === 'Chloroplast' ? 'Chloroplast' : `Chromosome ${c.name}`;
export function remember(chapter, i, n, name) {
    try {
        localStorage.setItem(`evogenome.${chapter}`, JSON.stringify({ step: i + 1, of: n, name }));
    }
    catch { /* storage may be blocked */ }
}
export function recall(chapter) {
    try {
        const v = JSON.parse(localStorage.getItem(`evogenome.${chapter}`) ?? 'null');
        if (typeof v !== 'object' || v === null)
            return null;
        const { step, of, name } = v;
        return typeof step === 'number' && typeof of === 'number' && typeof name === 'string' ? { step, of, name } : null;
    }
    catch {
        return null;
    }
}
/** Reads a CSS colour like #1f9d55 as [r, g, b] from 0 to 1. */
export const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
/** document.getElementById that fails loudly if the page is missing a part. */
export function byId(id, type = HTMLElement) {
    const e = document.getElementById(id);
    if (!(e instanceof type))
        throw new Error(`The page has no #${id}`);
    return e;
}
