// The visible dates come from multi-gene studies, never from a single alignment.
import { align } from "./align.js";
import { arr, int, obj, record, str } from "./check.js";
import { translate } from "./genetics.js";
export const storeRelatives = ['bonobo', 'fly', 'honeybee', 'monarch', 'fireant', 'housespider', 'yeast', 'arabidopsis', 'ecoli'];
export const relatives = [...storeRelatives, 'mouse', 'zebrafish'];
export const families = ['ATP5F1B', 'GAPDH', 'RPS3'];
export const geneSchema = obj({ name: str, id: str, protein: str, transcript: str, chrom: str, code: int, dna: str });
export const lifeSchema = record(obj({ common: str, scientific: str, accession: str, length: int,
    chromosomes: arr(obj({ name: str, acc: str, length: int })), genes: record(geneSchema) }));
/** Align proteins first so that three-letter groups stay together across insertions. */
export function compareLetters(human, other) {
    const match = align(translate(human.dna, human.code), translate(other.dna, other.code));
    let i = match.a[0], j = match.b[0], compared = 0, differences = 0;
    const columns = [];
    const changes = [];
    for (let k = 0; k < match.columns; k++) {
        const aa = match.rows[0].charAt(k), bb = match.rows[1].charAt(k);
        const a = aa === '-' ? null : 3 * i++ + 1;
        const b = bb === '-' ? null : 3 * j++ + 1;
        const left = a === null ? '---' : human.dna.slice(a - 1, a + 2);
        const right = b === null ? '---' : other.dna.slice(b - 1, b + 2);
        let mismatch = 0;
        for (let n = 0; n < 3; n++) {
            if (!/^[ACGT]{2}$/.test(left.charAt(n) + right.charAt(n)))
                continue;
            compared++;
            if (left[n] !== right[n])
                mismatch++;
        }
        if (mismatch > 0)
            changes.push(k);
        differences += mismatch;
        columns.push({ a, b, aa, bb, left, right, mismatch });
    }
    return { columns, compared, differences, changes };
}
