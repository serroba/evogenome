// Each coordinate belongs to the deposited reference, even when another
// species' sequence is painted on it. No coordinates are inferred across gaps.
import { align } from './align.ts';
import { arr, DataError, int, obj, parse, record, str, tuple, type Infer } from './check.ts';
import { type ProteinRow, type SharedProtein } from './shared-protein.ts';
import { species, type Species } from './tree-model.ts';

const structure = obj({
  chain: str, seq: str, trace: arr(tuple(int,int,int)), cloud: arr(tuple(int,int,int,int)),
});
export type Structure = Infer<typeof structure>;
export type Pair = [Species, Species];
const sources: Record<Species, [string, string]> = {
  human: ['6QZP', 'Human'], bonobo: ['6QZP', 'Human'],
  mouse: ['9KDW', 'House mouse'], zebrafish: ['7OYA', 'Zebrafish'],
  fly: ['6XU6', 'Fruit fly'], fireant: ['6XU6', 'Fruit fly'], honeybee: ['6XU6', 'Fruit fly'],
  monarch: ['6XU6', 'Fruit fly'], housespider: ['6XU6', 'Fruit fly'],
  yeast: ['4V88', 'Yeast'], arabidopsis: ['9H3G', 'Thale cress'],
  ecoli: ['7K00', 'E. coli'], pine: ['5X8P', 'Spinach chloroplast'],
  archaeon: ['P54034', 'Vent archaeon'],
};
export interface Model {
  code: string;
  origin: string;
  evidence: 'measured' | 'prediction' | 'template';
  shape: Structure;
  row: ProteinRow;
  // Zero-based human alignment column -> residue in this particular 3D file.
  points: Map<number, number>;
}
export interface Site {
  column: number;
  indices: [number, number];
  same: boolean;
  universal: boolean;
}

function model(id: Species, row: ProteinRow, shape: Structure): Model {
  const [code, origin] = sources[id];
  const evidence = id === 'archaeon' ? 'prediction' :
    (['human', 'mouse', 'zebrafish', 'fly', 'yeast', 'arabidopsis', 'ecoli'].includes(id) ? 'measured' : 'template');
  const offset = row.sequence.indexOf(shape.seq);
  if (evidence !== 'template' && offset < 0) throw new DataError('Sequence disagrees with ' + code);
  // Validate all references on load, but align templates only when a pair uses them.
  let points: Map<number, number> | undefined;
  return { code, origin, evidence, shape, row,
    get points() { return points ??= mapPoints(row, shape, evidence === 'template' ? -1 : offset); } };
}

function mapPoints(row: ProteinRow, shape: Structure, offset: number): Map<number, number> {
  const mapping = new Map<number,number>();
  if (offset < 0) {
    const { rows, a, b, columns } = align(row.sequence, shape.seq);
    let from = a[0], to = b[0];
    for (let k = 0; k < columns; k++) {
      const left = rows[0].charAt(k) !== '-', right = rows[1].charAt(k) !== '-';
      if (left && right) mapping.set(from, to);
      if (left) from++;
      if (right) to++;
    }
  } else {
    shape.trace.forEach((_,i) => mapping.set(i + offset, i));
  }
  const points = new Map<number, number>();
  row.aligned.forEach((triplet, column) => {
    if (triplet?.b == null) return;
    const index = mapping.get((triplet.b - 1) / 3);
    if (index !== undefined) points.set(column, index);
  });
  return points;
}

export function readModels(raw: unknown, protein: SharedProtein): Record<Species, Model> {
  const structures = parse(record(structure), raw, 'ribosome.json');
  const entries = species.map(id => {
    const shape = structures[sources[id][0]];
    if (!shape || shape.trace.length < 100 || shape.trace.length !== shape.seq.length || shape.cloud.length === 0 ||
        !/^[A-Z]+$/.test(shape.seq)) throw new DataError('Missing or invalid uS3 coordinates for ' + id);
    return [id,model(id, protein.rows[id], shape)] as const;
  });
  return Object.fromEntries(entries) as Record<Species, Model>;
}

// Use the same human alignment as the tree, including for non-human pairs.
// Count only positions with letters AND plotted coordinates on both sides.
export function compareSites(left: Model, right: Model, shared: number[]): Site[] {
  const sites: Site[] = [];
  for (const [column, i] of left.points) {
    const j = right.points.get(column);
    if (j === undefined) continue;
    const same = left.row.aligned[column]?.bb === right.row.aligned[column]?.bb;
    sites.push({ column, indices: [i,j], same, universal: shared.includes(column) });
  }
  if (sites.length === 0) throw new DataError('No aligned 3D positions');
  return sites;
}

export function modelLink(m: Model): string {
  return m.evidence === 'prediction' ? 'https://alphafold.ebi.ac.uk/entry/' + m.code : 'https://www.rcsb.org/structure/' + m.code;
}
