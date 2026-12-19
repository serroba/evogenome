// Running the read: what a cell does to a gene, in the browser, from the letters one genome actually carries
// (`evo build reading`, rust/evo/src/build_reading.rs). Nothing here is looked up; every amino acid below is worked
// out from the letters on the page. Plain functions, tested in tests/js/simulating.test.ts.
//
// A cell copies the whole gene into RNA first and cuts the introns out of that copy afterwards. Here the introns are
// cut out of the DNA and the copying into RNA comes last, which spells exactly the same thing and is easier to watch;
// the one real difference is that a cell never holds the spliced DNA this shows. Then it is stepped through three
// letters at a time, by the same genetic code every cell uses, until a stop codon. A letter the genome was not read
// at is 'N', and any three holding one gives 'X': unknown, not guessed.
import { codonTable, revcomp } from "./genetics.js";
/** The exons joined, introns cut out: what is left of the gene after splicing. */
export function splice(dna, pieces) {
    return pieces.map(([s, e]) => dna.slice(s, e)).join('');
}
/** The coding stretch, turned round when the gene is read right to left, so it starts at the start codon. */
export function coding(dna, gene) {
    const joined = splice(dna, gene.cds);
    return gene.strand < 0 ? revcomp(joined) : joined;
}
/** DNA copied into RNA: every T becomes U. (A cell copies one strand; the letters are otherwise the same.) */
export function transcribe(dna) {
    return dna.replace(/T/g, 'U');
}
/** Every turn of the read, in order, ending at the first stop codon (the stop itself is included). */
export function steps(cds, table = 1) {
    const code = codonTable(table), out = [];
    for (let i = 0; i + 3 <= cds.length; i += 3) {
        const codon = cds.slice(i, i + 3), amino = code[codon] ?? 'X';
        out.push({ n: i / 3 + 1, codon, rna: transcribe(codon), amino, stop: amino === '*' });
        if (amino === '*')
            break;
    }
    return out;
}
/** The protein those turns spell, without the stop. */
export const chain = (s) => s.filter((x) => !x.stop).map((x) => x.amino).join('');
/** Where two proteins differ. A building block either side could not read ('X') is not a difference, only a gap. */
export function differences(a, b) {
    const out = [];
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
        const [x, y] = [a.charAt(i), b.charAt(i)];
        if (x !== 'X' && y !== 'X' && x !== y)
            out.push({ at: i + 1, a: x, b: y });
    }
    return out;
}
/** How much of a protein could be read at all: building blocks that are not 'X'. */
export const readable = (p) => p.length - (p.match(/X/g)?.length ?? 0);
/** Which letters of the gene are inside an exon: true for each position from the gene's start. */
export function exonMask(length, pieces) {
    const mask = Array(length).fill(false);
    for (const [s, e] of pieces)
        for (let p = Math.max(0, s); p < Math.min(length, e); p++)
            mask[p] = true;
    return mask;
}
