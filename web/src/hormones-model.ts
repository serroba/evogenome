// The family of hormone receptors ("locks") behind the chapter "Which hormone came first?".
// receptors.json is written by `evo family web/receptors.fa human-related`; see web/hormone-sources.md.
import { arr, int, obj, record, str, tuple, type Infer, type Schema } from './check.ts';

/** A tree as nested lists of names. */
export type Branch = string | readonly Branch[];
const branch: Schema<Branch> = (v, p) => (typeof v === 'string' ? v : arr(branch)(v, p));
export const familySchema = obj({
  root: str,
  proteins: record(obj({ about: str, letters: int, start: str })),
  pairs: arr(tuple(str, str, int, int)),
  tree: branch,
});
export type Family = Infer<typeof familySchema>;

export type Kind = 'oestrogen' | 'middle' | 'testosterone' | 'forerunner';
/** Every protein on the tree: whose it is, and what its lock is for. `middle` is progesterone and cortisol. */
export const LOCKS: Readonly<Record<string, { animal: string; lock: string; kind: Kind }>> = {
  'human-oestrogen': { animal: 'Human', lock: 'oestrogen', kind: 'oestrogen' },
  'shark-oestrogen': { animal: 'Shark', lock: 'oestrogen', kind: 'oestrogen' },
  'lamprey-oestrogen': { animal: 'Lamprey', lock: 'oestrogen', kind: 'oestrogen' },
  'hagfish-oestrogen': { animal: 'Hagfish', lock: 'oestrogen', kind: 'oestrogen' },
  'lancelet-first': { animal: 'Lancelet', lock: 'first lock', kind: 'oestrogen' },
  'lancelet-second': { animal: 'Lancelet', lock: 'second lock', kind: 'forerunner' },
  'human-cortisol': { animal: 'Human', lock: 'cortisol', kind: 'middle' },
  'hagfish-cortisol': { animal: 'Hagfish', lock: 'cortisol', kind: 'middle' },
  'lamprey-cortisol': { animal: 'Lamprey', lock: 'cortisol', kind: 'middle' },
  'human-progesterone': { animal: 'Human', lock: 'progesterone', kind: 'middle' },
  'lamprey-progesterone': { animal: 'Lamprey', lock: 'progesterone', kind: 'middle' },
  'human-testosterone': { animal: 'Human', lock: 'testosterone', kind: 'testosterone' },
  'shark-testosterone': { animal: 'Shark', lock: 'testosterone', kind: 'testosterone' },
};

export const leaves = (b: Branch): string[] => (typeof b === 'string' ? [b] : b.flatMap(leaves));

/** How many building blocks two proteins share over the stretch that lines up. */
export function alike(family: Family, a: string, b: string): { same: number; of: number; percent: number } {
  const row = family.pairs.find(([x, y]) => (x === a && y === b) || (x === b && y === a));
  if (!row) throw new Error(`receptors.json does not compare ${a} with ${b}`);
  return { same: row[2], of: row[3], percent: Math.round(100 * row[2] / row[3]) };
}

/** The first blocks of two proteins side by side, how many match, and how many would by chance. */
export function sideBySide(family: Family, a: string, b: string): { rows: [string, string][]; same: number; chance: number } {
  const x = family.proteins[a]?.start ?? '', y = family.proteins[b]?.start ?? '';
  if (x === '' || x.length !== y.length) throw new Error(`${a} and ${b} do not line up`);
  const blocks = Array.from(x), rows = blocks.map((letter, i): [string, string] => [letter, y.charAt(i)]);
  // Shuffle either row and this many would still match, on average.
  const chance = blocks.reduce((sum, letter) => sum + y.split(letter).length - 1, 0) / x.length;
  return { rows, same: rows.filter(([p, q]) => p === q).length, chance };
}

/** The smallest branch that holds all of `names`. */
export function around(tree: Branch, names: readonly string[]): Branch {
  if (typeof tree !== 'string') {
    for (const b of tree) {
      const inside = leaves(b);
      if (names.every((n) => inside.includes(n))) return around(b, names);
    }
  }
  return tree;
}

export interface Joint { x: number; y: number; id: string | null; names: string[]; kids: Joint[] }
/** Places a tree for drawing: leaves at x = 1 one step of y apart, every joint left of all it holds.
 * Turning a joint round changes nothing about the tree, so the branch holding `last` is drawn lowest. */
export function place(tree: Branch, last: string): Joint {
  const height = (b: Branch): number => (typeof b === 'string' ? 0 : 1 + Math.max(...b.map(height)));
  const full = Math.max(1, height(tree));
  let row = 0;
  const put = (b: Branch): Joint => {
    const x = 1 - height(b) / full, names = leaves(b);
    if (typeof b === 'string') return { x, y: row++, id: b, names, kids: [] };
    const kids = [...b].sort((p, q) => Number(leaves(p).includes(last)) - Number(leaves(q).includes(last))).map(put);
    return { x, y: kids.reduce((sum, k) => sum + k.y, 0) / kids.length, id: null, names, kids };
  };
  return put(tree);
}
