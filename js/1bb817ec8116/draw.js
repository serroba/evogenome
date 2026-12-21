import { asset } from "./ui.js";
// Flat drawings: a small helper for building SVG, shared by the 2D chapters.
const NS = 'http://www.w3.org/2000/svg';
export function svg(tag, attrs = {}, ...kids) {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs))
        n.setAttribute(k, String(v));
    for (const k of kids)
        n.append(typeof k === 'string' ? document.createTextNode(k) : k);
    return n;
}
/** A tooltip for an SVG shape. */
export const title = (text) => svg('title', {}, text);
export function portrait(slug) {
    return svg('svg', { viewBox: '0 0 100 80', 'aria-hidden': 'true', class: 'life-portrait' }, svg('use', { href: asset('life.svg') + '#' + slug, width: 100, height: 80 }));
}
