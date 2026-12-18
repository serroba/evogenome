// Running the read: what a cell does to a gene, in the browser, from the letters one genome actually carries
// (`evo build reading`, rust/evo/src/build_reading.rs). Nothing here is looked up; every amino acid below is worked
// out from the letters on the page. Plain functions, tested in tests/js/simulating.test.ts.
//
// A cell copies the whole gene into RNA first and cuts the introns out of that copy afterwards. Here the introns are
// cut out of the DNA and the copying into RNA comes last, which spells exactly the same thing and is easier to watch;
// the one real difference is that a cell never holds the spliced DNA this shows. Then it is stepped through three
// letters at a time, by the same genetic code every cell uses, until a stop codon. A letter the genome was not read
// at is 'N', and any three holding one gives 'X': unknown, not guessed.
import { codonTable, revcomp } from './genetics.ts';
import type { ReadingGene } from './schemas.ts';

/** The exons joined, introns cut out: what is left of the gene after splicing. */
export function splice(dna: string, pieces: readonly (readonly [number, number])[]): string {
  return pieces.map(([s, e]) => dna.slice(s, e)).join('');
}

/** The coding stretch, turned round when the gene is read right to left, so it starts at the start codon. */
export function coding(dna: string, gene: Pick<ReadingGene, 'cds' | 'strand'>): string {
  const joined = splice(dna, gene.cds);
  return gene.strand < 0 ? revcomp(joined) : joined;
}

/** DNA copied into RNA: every T becomes U. (A cell copies one strand; the letters are otherwise the same.) */
export function transcribe(dna: string): string {
  return dna.replace(/T/g, 'U');
}

/** One turn of the read: the three letters, and the building block they call for. */
export interface Step {
  /** which codon this is, counting from 1 at the start codon */
  n: number;
  /** the three DNA letters, and the same three as RNA */
  codon: string; rna: string;
  /** the amino acid's one-letter code; 'X' when a letter was not read, '*' for a stop */
  amino: string;
  /** true once the read has reached a stop codon */
  stop: boolean;
}

/** Every turn of the read, in order, ending at the first stop codon (the stop itself is included). */
export function steps(cds: string, table = 1): Step[] {
  const code = codonTable(table), out: Step[] = [];
  for (let i = 0; i + 3 <= cds.length; i += 3) {
    const codon = cds.slice(i, i + 3), amino = code[codon] ?? 'X';
    out.push({ n: i / 3 + 1, codon, rna: transcribe(codon), amino, stop: amino === '*' });
    if (amino === '*') break;
  }
  return out;
}

/** The protein those turns spell, without the stop. */
export const chain = (s: readonly Step[]): string => s.filter((x) => !x.stop).map((x) => x.amino).join('');

/** One place where two proteins differ: counted from 1, and what each carries. */
export interface Difference { at: number; a: string; b: string }

/** Where two proteins differ. A building block either side could not read ('X') is not a difference, only a gap. */
export function differences(a: string, b: string): Difference[] {
  const out: Difference[] = [];
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const [x, y] = [a.charAt(i), b.charAt(i)];
    if (x !== 'X' && y !== 'X' && x !== y) out.push({ at: i + 1, a: x, b: y });
  }
  return out;
}

/** How much of a protein could be read at all: building blocks that are not 'X'. */
export const readable = (p: string): number => p.length - (p.match(/X/g)?.length ?? 0);

/** Which letters of the gene are inside an exon: true for each position from the gene's start. */
export function exonMask(length: number, pieces: readonly (readonly [number, number])[]): boolean[] {
  const mask = Array<boolean>(length).fill(false);
  for (const [s, e] of pieces) for (let p = Math.max(0, s); p < Math.min(length, e); p++) mask[p] = true;
  return mask;
}
