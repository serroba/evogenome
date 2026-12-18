// Molecular biology helpers: strands, the genetic code, mutation effects, alignment.
const COMP = { A: 'T', C: 'G', G: 'C', T: 'A', N: 'N' };
export const complement = (s) => { let o = ''; for (const c of s)
    o += COMP[c] ?? 'N'; return o; };
export const revcomp = (s) => { let o = ''; for (let i = s.length - 1; i >= 0; i--)
    o += COMP[s.charAt(i)] ?? 'N'; return o; };
const B = 'TCAG';
const STD = 'FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG';
const DIFFS = {
    2: { AGA: '*', AGG: '*', ATA: 'M', TGA: 'W' }, // vertebrate mitochondria
    3: { ATA: 'M', CTT: 'T', CTC: 'T', CTA: 'T', CTG: 'T', TGA: 'W' }, // yeast mitochondria
    4: { TGA: 'W' },
    5: { AGA: 'S', AGG: 'S', ATA: 'M', TGA: 'W' }, // invertebrate mitochondria
};
const tables = new Map();
export function codonTable(tt = 1) {
    let table = tables.get(tt);
    if (!table) {
        const t = {};
        let i = 0;
        for (const a of B)
            for (const b of B)
                for (const c of B)
                    t[a + b + c] = STD.charAt(i++);
        table = { ...t, ...DIFFS[tt] };
        tables.set(tt, table);
    }
    return table;
}
/** Translate a coding sequence. The first codon is read as the start (Met). */
export function translate(cds, tt = 1) {
    const t = codonTable(tt);
    let p = '';
    for (let i = 0; i + 3 <= cds.length; i += 3)
        p += t[cds.slice(i, i + 3)] ?? 'X';
    return p.length > 0 ? 'M' + p.slice(1) : p;
}
/** One-letter code -> [three-letter, full name, chemical group]. */
export const AMINO = {
    A: ['Ala', 'alanine', 'oily'], V: ['Val', 'valine', 'oily'], L: ['Leu', 'leucine', 'oily'],
    I: ['Ile', 'isoleucine', 'oily'], M: ['Met', 'methionine', 'oily'], F: ['Phe', 'phenylalanine', 'oily'],
    W: ['Trp', 'tryptophan', 'oily'], P: ['Pro', 'proline', 'special'], G: ['Gly', 'glycine', 'special'],
    C: ['Cys', 'cysteine', 'special'], S: ['Ser', 'serine', 'watery'], T: ['Thr', 'threonine', 'watery'],
    N: ['Asn', 'asparagine', 'watery'], Q: ['Gln', 'glutamine', 'watery'], Y: ['Tyr', 'tyrosine', 'watery'],
    K: ['Lys', 'lysine', 'plus'], R: ['Arg', 'arginine', 'plus'], H: ['His', 'histidine', 'plus'],
    D: ['Asp', 'aspartic acid', 'minus'], E: ['Glu', 'glutamic acid', 'minus'],
    '*': ['Stop', 'stop signal', 'stop'], X: ['???', 'unknown', 'special'],
};
const amino = (a) => AMINO[a] ?? ['???', 'unknown', 'special'];
export function mutationEffect(n, before, after, aaBefore, aaAfter, total) {
    const name = (a) => amino(a)[1];
    const head = `Codon ${n}: ${before} became ${after}.`;
    if (aaBefore === aaAfter) {
        return { kind: 'silent', text: `${head} Nothing changes in the protein, because both spell ${name(aaBefore)}.` };
    }
    if (n === 1)
        return { kind: 'stop', text: `${head} The start signal is gone, so the cell may not make this protein at all.` };
    if (aaAfter === '*') {
        return { kind: 'stop', text: `${head} That spells a stop signal. The protein would end after ${n - 1} of ${total} amino acids.` };
    }
    if (aaBefore === '*')
        return { kind: 'swap', text: `${head} The stop signal is gone, so the protein would run on past its normal end.` };
    const same = amino(aaBefore)[2] === amino(aaAfter)[2];
    return { kind: 'swap', text: `${head} The protein now has ${name(aaAfter)} where it had ${name(aaBefore)}. ` +
            (same ? 'The two are chemically similar, so the effect may be small.' : 'The two behave differently, so this can change how the protein folds or works.') };
}
/** Global alignment of two protein sequences. Returns [a, b] padded with '-', or null if too large. */
export function align(a, b) {
    const n = a.length, m = b.length;
    if (n * m > 2.5e7)
        return null;
    const MATCH = 2, MIS = -1, GAP = -2, W = m + 1;
    const tb = new Uint8Array((n + 1) * W);
    let prev = new Int32Array(W), cur = new Int32Array(W);
    for (let j = 1; j <= m; j++) {
        prev[j] = j * GAP;
        tb[j] = 2;
    }
    for (let i = 1; i <= n; i++) {
        cur[0] = i * GAP;
        tb[i * W] = 1;
        const ai = a.charCodeAt(i - 1);
        for (let j = 1; j <= m; j++) {
            const d = (prev[j - 1] ?? 0) + (ai === b.charCodeAt(j - 1) ? MATCH : MIS);
            const u = (prev[j] ?? 0) + GAP, l = (cur[j - 1] ?? 0) + GAP;
            if (d >= u && d >= l) {
                cur[j] = d;
                tb[i * W + j] = 0;
            }
            else if (u >= l) {
                cur[j] = u;
                tb[i * W + j] = 1;
            }
            else {
                cur[j] = l;
                tb[i * W + j] = 2;
            }
        }
        [prev, cur] = [cur, prev];
    }
    const ra = [], rb = [];
    let i = n, j = m;
    while (i > 0 || j > 0) {
        const t = tb[i * W + j];
        if (i > 0 && j > 0 && t === 0) {
            ra.push(a.charAt(--i));
            rb.push(b.charAt(--j));
        }
        else if (i > 0 && (t === 1 || j === 0)) {
            ra.push(a.charAt(--i));
            rb.push('-');
        }
        else {
            ra.push('-');
            rb.push(b.charAt(--j));
        }
    }
    return [ra.reverse().join(''), rb.reverse().join('')];
}
//# sourceMappingURL=genetics.js.map