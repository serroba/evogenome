// Match each uS3 protein to the human reference. A shared column is an
// observation in these examples, not a reconstructed ancestral sequence.
import { DataError, int, obj, parse, str } from './check.ts';
import { translate } from './genetics.ts';
import { compareLetters, geneSchema, lifeSchema, type Example, type Triplet } from './life-model.ts';
import { species, type Species } from './tree-model.ts';
import { asset } from './ui.ts';

const sample = obj({ common: str, scientific: str, accession: str, length: int, url: str, genes: obj({ RPS3: geneSchema }) });
export const extraSchema = obj({ pine: sample, archaeon: sample });

interface AlignedTriplet extends Triplet {
  // One-based group in the side-by-side DNA reader, including insertions.
  group: number;
}

export interface ProteinRow {
  scientific: string;
  gene: Example;
  sequence: string;
  // Indexed by human residue. Unaligned ends stay null, internal gaps have b = null.
  aligned: (AlignedTriplet | null)[];
}

export interface SharedProtein {
  rows: Record<Species, ProteinRow>;
  // Both lists are zero-based indices into the human protein.
  shared: number[];
  positions: number[];
}

// The tree, cells and guided journey all read the same two versioned references.
// Share the alignment, including an in-flight read, but let failed reads retry.
let reference: Promise<SharedProtein> | undefined;
export function loadSharedProtein(): Promise<SharedProtein> {
  async function read(file: string): Promise<unknown> {
    const response = await fetch(asset(file));
    if (!response.ok) throw new Error('Missing reference');
    return response.json();
  }
  reference ??= Promise.all([read('life.json'), read('tree-examples.json')])
    .then(([life, extra]) => sharedProtein(life, extra))
    .catch((e: unknown) => { reference = undefined; throw e; });
  return reference;
}

export function sharedProtein(life: unknown, extra: unknown): SharedProtein {
  const library = parse(lifeSchema, life, 'life.json');
  const more = parse(extraSchema, extra, 'tree-examples.json');
  const entries = species.map(id => {
    const ref = id === 'pine' || id === 'archaeon' ? more[id] : library[id];
    const gene = ref?.genes.RPS3;
    if (!ref || !gene) throw new DataError('Missing uS3 reference for ' + id);
    if (!/^ATG[ACGT]+$/.test(gene.dna) || gene.dna.length % 3 !== 0 || ![1, 11].includes(gene.code)) {
      throw new DataError('Invalid uS3 coding DNA for ' + id);
    }
    const protein = translate(gene.dna, gene.code);
    if (!/^M[A-Z]+\*$/.test(protein)) throw new DataError('Invalid uS3 stop signal for ' + id);
    const row: ProteinRow = { scientific: ref.scientific, gene, sequence: protein.slice(0, -1), aligned: [] };
    return [id, row] as const;
  });
  const rows = Object.fromEntries(entries) as Record<Species, ProteinRow>;
  const human = rows.human;
  for (const [, row] of entries) {
    row.aligned = Array<AlignedTriplet | null>(human.sequence.length).fill(null);
    for (const [index,col] of compareLetters(human.gene, row.gene).columns.entries()) {
      // Ignore insertions relative to the reference, without shifting later codons.
      if (col.a !== null) row.aligned[(col.a - 1) / 3] = { ...col, group: index + 1 };
    }
  }
  const positions = Array.from(human.aligned.keys()).filter(i => species.every(id => rows[id].aligned[i]?.b != null));
  const shared = positions.filter(i => species.every(id => rows[id].aligned[i]?.bb === human.sequence[i]));
  return { rows, shared, positions };
}
