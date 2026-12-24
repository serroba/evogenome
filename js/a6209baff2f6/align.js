// Local protein alignment in the browser: the same Smith-Waterman, BLOSUM62 and gaps 11/1 as rust/evo/src/protein.rs,
// which matched the genes in the first place. tests/js/align.test.ts checks that both give the same answer.
// (genetics.ts has a simpler global alignment, used for the protein families on the gene page.)
const ALPHABET = 'ARNDCQEGHILKMFPSTWYV';
const X = 20;
export const GAP_OPEN = 11, GAP_EXTEND = 1;
const BLOSUM62 = [
    [4, -1, -2, -2, 0, -1, -1, 0, -2, -1, -1, -1, -1, -2, -1, 1, 0, -3, -2, 0],
    [-1, 5, 0, -2, -3, 1, 0, -2, 0, -3, -2, 2, -1, -3, -2, -1, -1, -3, -2, -3],
    [-2, 0, 6, 1, -3, 0, 0, 0, 1, -3, -3, 0, -2, -3, -2, 1, 0, -4, -2, -3],
    [-2, -2, 1, 6, -3, 0, 2, -1, -1, -3, -4, -1, -3, -3, -1, 0, -1, -4, -3, -3],
    [0, -3, -3, -3, 9, -3, -4, -3, -3, -1, -1, -3, -1, -2, -3, -1, -1, -2, -2, -1],
    [-1, 1, 0, 0, -3, 5, 2, -2, 0, -3, -2, 1, 0, -3, -1, 0, -1, -2, -1, -2],
    [-1, 0, 0, 2, -4, 2, 5, -2, 0, -3, -3, 1, -2, -3, -1, 0, -1, -3, -2, -2],
    [0, -2, 0, -1, -3, -2, -2, 6, -2, -4, -4, -2, -3, -3, -2, 0, -2, -2, -3, -3],
    [-2, 0, 1, -1, -3, 0, 0, -2, 8, -3, -3, -1, -2, -1, -2, -1, -2, -2, 2, -3],
    [-1, -3, -3, -3, -1, -3, -3, -4, -3, 4, 2, -3, 1, 0, -3, -2, -1, -3, -1, 3],
    [-1, -2, -3, -4, -1, -2, -3, -4, -3, 2, 4, -2, 2, 0, -3, -2, -1, -2, -1, 1],
    [-1, 2, 0, -1, -3, 1, 1, -2, -1, -3, -2, 5, -1, -3, -1, 0, -1, -3, -2, -2],
    [-1, -1, -2, -3, -1, 0, -2, -3, -2, 1, 2, -1, 5, 0, -2, -1, -1, -1, -1, 1],
    [-2, -3, -3, -3, -2, -3, -3, -3, -1, 0, 0, -3, 0, 6, -4, -2, -2, 1, 3, -1],
    [-1, -2, -2, -1, -3, -1, -1, -2, -2, -3, -3, -1, -2, -4, 7, -1, -1, -4, -3, -2],
    [1, -1, 1, 0, -1, 0, 0, 0, -1, -2, -2, 0, -1, -2, -1, 4, 1, -3, -2, -2],
    [0, -1, 0, -1, -1, -1, -1, -2, -2, -1, -1, -1, -1, -2, -1, 1, 5, -2, -2, 0],
    [-3, -3, -4, -4, -2, -2, -3, -2, -2, -3, -2, -3, -1, 1, -4, -3, -2, 11, 2, -3],
    [-2, -2, -2, -3, -2, -1, -2, -3, 2, -1, -1, -2, -1, 3, -3, -2, -2, 2, 7, -1],
    [0, -3, -3, -3, -1, -2, -2, -3, -3, 3, 1, -2, 1, -1, -2, -2, 0, -3, -1, 4],
];
// 21 x 21 scores, X (anything not one of the 20) scoring -1 against everything, as in NCBI's BLOSUM62.
const SCORES = new Int8Array(21 * 21).fill(-1);
BLOSUM62.forEach((row, a) => { row.forEach((v, b) => { SCORES[a * 21 + b] = v; }); });
const score = (a, b) => SCORES[a * 21 + b] ?? -1;
const CODE = new Map(Array.from({ length: ALPHABET.length }, (_, i) => [ALPHABET.charAt(i), i]));
function encode(text) {
    const t = text.replace(/\*$/, '').toUpperCase(), out = new Uint8Array(t.length);
    for (let i = 0; i < t.length; i++)
        out[i] = CODE.get(t.charAt(i)) ?? X;
    return out;
}
const letter = (c) => (c === X ? 'X' : ALPHABET.charAt(c));
/** BLOSUM62 score of two one-letter amino acids. */
export const pairScore = (a, b) => score(CODE.get(a) ?? X, CODE.get(b) ?? X);
/** Bit score of a raw score (Karlin-Altschul, BLOSUM62 with gaps 11/1). */
export const bits = (raw) => (0.267 * raw - Math.log(0.041)) / Math.LN2;
/** Best local alignment of two proteins given as one-letter text. */
export function align(textA, textB) {
    const a = encode(textA), b = encode(textB), n = a.length, m = b.length, w = m + 1;
    const go = GAP_OPEN + GAP_EXTEND, ge = GAP_EXTEND;
    const FROM = 3, E_EXT = 4, F_EXT = 8;
    // per cell: where H came from (0 start, 1 diagonal, 2 E, 3 F), and whether E and F extend a gap
    const tb = new Uint8Array((n + 1) * w);
    let hPrev = new Int32Array(w), hCur = new Int32Array(w);
    const f = new Int32Array(w);
    let best = 0, bi = 0, bj = 0;
    for (let i = 1; i <= n; i++) {
        const ai = (a[i - 1] ?? X) * 21;
        let e = 0;
        hCur[0] = 0;
        for (let j = 1; j <= m; j++) {
            let t = 0;
            const eOpen = (hCur[j - 1] ?? 0) - go, eExt = e - ge;
            if (eExt > eOpen) {
                e = eExt;
                t |= E_EXT;
            }
            else
                e = eOpen;
            const fOpen = (hPrev[j] ?? 0) - go, fExt = (f[j] ?? 0) - ge;
            const fj = fExt > fOpen ? fExt : fOpen;
            if (fExt > fOpen)
                t |= F_EXT;
            f[j] = fj;
            const d = (hPrev[j - 1] ?? 0) + (SCORES[ai + (b[j - 1] ?? X)] ?? -1);
            let v = 0, from = 0;
            if (d > v) {
                v = d;
                from = 1;
            }
            if (e > v) {
                v = e;
                from = 2;
            }
            if (fj > v) {
                v = fj;
                from = 3;
            }
            hCur[j] = v;
            tb[i * w + j] = t | from;
            if (v > best) {
                best = v;
                bi = i;
                bj = j;
            }
        }
        [hPrev, hCur] = [hCur, hPrev];
    }
    let i = bi, j = bj, state = 0, identical = 0, positive = 0;
    const ra = [], rb = [];
    while (i > 0 && j > 0) {
        const t = tb[i * w + j] ?? 0;
        if (state === 0) {
            const from = t & FROM;
            if (from === 0)
                break;
            if (from === 1) {
                const x = a[i - 1] ?? X, y = b[j - 1] ?? X;
                if (x === y && x !== X)
                    identical++;
                if (score(x, y) > 0)
                    positive++;
                ra.push(letter(x));
                rb.push(letter(y));
                i--;
                j--;
            }
            else
                state = from;
            continue;
        }
        if (state === 2) {
            ra.push('-');
            rb.push(letter(b[j - 1] ?? X));
            if ((t & E_EXT) === 0)
                state = 0;
            j--;
        }
        else {
            ra.push(letter(a[i - 1] ?? X));
            rb.push('-');
            if ((t & F_EXT) === 0)
                state = 0;
            i--;
        }
    }
    ra.reverse();
    rb.reverse();
    return { score: best, bits: Math.round(bits(best) * 10) / 10, identical, positive, columns: ra.length, a: [i, bi], b: [j, bj], rows: [ra.join(''), rb.join('')] };
}
