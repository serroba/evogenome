// The visible dates come from multi-gene studies, never from a single alignment.
import { align } from './align.ts';
import { arr, int, obj, record, str, type Infer } from './check.ts';
import { translate } from './genetics.ts';

export const storeRelatives = ['bonobo', 'fly', 'honeybee', 'monarch', 'fireant', 'housespider', 'yeast', 'arabidopsis', 'ecoli'] as const;
export const relatives = [...storeRelatives, 'mouse', 'zebrafish'] as const;
export type Relative = typeof relatives[number];
export const families = ['ATP5F1B', 'GAPDH', 'RPS3'] as const;
export type Family = typeof families[number];
export const geneSchema = obj({ name: str, id: str, protein: str, transcript: str, chrom: str, code: int, dna: str });
export type Example = Infer<typeof geneSchema>;
export const lifeSchema = record(obj({ common: str, scientific: str, accession: str, length: int,
  chromosomes: arr(obj({ name: str, acc: str, length: int })), genes: record(geneSchema) }));
export type Library = Infer<typeof lifeSchema>;

export interface Triplet {
  left: string; right: string; aa: string; bb: string;
  // 1-based positions in the selected coding sequences, not chromosome coordinates.
  a: number | null; b: number | null;
  mismatch: number;
}

/** Align proteins first so that three-letter groups stay together across insertions. */
export function compareLetters(human: Example, other: Example): { columns: Triplet[]; compared: number; differences: number; changes: number[] } {
  const match = align(translate(human.dna, human.code), translate(other.dna, other.code));
  let i = match.a[0], j = match.b[0], compared = 0, differences = 0;
  const columns: Triplet[] = [];
  const changes: number[] = [];
  for (let k = 0; k < match.columns; k++) {
    const aa = match.rows[0].charAt(k), bb = match.rows[1].charAt(k);
    const a = aa === '-' ? null : 3 * i++ + 1;
    const b = bb === '-' ? null : 3 * j++ + 1;
    const left = a === null ? '---' : human.dna.slice(a - 1, a + 2);
    const right = b === null ? '---' : other.dna.slice(b - 1, b + 2);
    let mismatch = 0;
    for (let n = 0; n < 3; n++) {
      if (!/^[ACGT]{2}$/.test(left.charAt(n) + right.charAt(n))) continue;
      compared++;
      if (left[n] !== right[n]) mismatch++;
    }
    if (mismatch > 0) changes.push(k);
    differences += mismatch;
    columns.push({ a, b, aa, bb, left, right, mismatch });
  }
  return { columns, compared, differences, changes };
}
