// Match each uS3 protein to the human reference. A shared column is an
// observation in these examples, not a reconstructed ancestral sequence.
import { DataError, int, obj, parse, str } from "./check.js";
import { translate } from "./genetics.js";
import { compareLetters, geneSchema, lifeSchema } from "./life-model.js";
import { species } from "./tree-model.js";
import { asset } from "./ui.js";
const sample = obj({ common: str, scientific: str, accession: str, length: int, url: str, genes: obj({ RPS3: geneSchema }) });
export const extraSchema = obj({ pine: sample, archaeon: sample });
// The tree, cells and guided journey all read the same two versioned references.
// Share the alignment, including an in-flight read, but let failed reads retry.
let reference;
export function loadSharedProtein() {
    async function read(file) {
        const response = await fetch(asset(file));
        if (!response.ok)
            throw new Error('Missing reference');
        return response.json();
    }
    reference ??= Promise.all([read('life.json'), read('tree-examples.json')])
        .then(([life, extra]) => sharedProtein(life, extra))
        .catch((e) => { reference = undefined; throw e; });
    return reference;
}
export function sharedProtein(life, extra) {
    const library = parse(lifeSchema, life, 'life.json');
    const more = parse(extraSchema, extra, 'tree-examples.json');
    const entries = species.map(id => {
        const ref = id === 'pine' || id === 'archaeon' ? more[id] : library[id];
        const gene = ref?.genes.RPS3;
        if (!ref || !gene)
            throw new DataError('Missing uS3 reference for ' + id);
        if (!/^ATG[ACGT]+$/.test(gene.dna) || gene.dna.length % 3 !== 0 || ![1, 11].includes(gene.code)) {
            throw new DataError('Invalid uS3 coding DNA for ' + id);
        }
        const protein = translate(gene.dna, gene.code);
        if (!/^M[A-Z]+\*$/.test(protein))
            throw new DataError('Invalid uS3 stop signal for ' + id);
        const row = { scientific: ref.scientific, gene, sequence: protein.slice(0, -1), aligned: [] };
        return [id, row];
    });
    const rows = Object.fromEntries(entries);
    const human = rows.human;
    for (const [, row] of entries) {
        row.aligned = Array(human.sequence.length).fill(null);
        for (const [index, col] of compareLetters(human.gene, row.gene).columns.entries()) {
            // Ignore insertions relative to the reference, without shifting later codons.
            if (col.a !== null)
                row.aligned[(col.a - 1) / 3] = { ...col, group: index + 1 };
        }
    }
    const positions = Array.from(human.aligned.keys()).filter(i => species.every(id => rows[id].aligned[i]?.b != null));
    const shared = positions.filter(i => species.every(id => rows[id].aligned[i]?.bb === human.sequence[i]));
    return { rows, shared, positions };
}
