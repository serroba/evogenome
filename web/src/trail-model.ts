// A stop follows one human alignment column through *both* measured or
// template structures and back to each species' own coding coordinates.
import { DataError } from './check.ts';
import { AMINO } from './genetics.ts';
import { compareSites, type Model, type Site } from './ribosome-model.ts';
import { forks, meeting, type Species } from './tree-model.ts';

export const stops = ['Today', 'Ancestor', 'Cells', 'Ribosomes', 'Protein', 'DNA'];
export type Companion = Exclude<Species, 'human'>;

export function reading(model: Model, column: number): { start: number; codon: string; block: string; position: number } {
  const t = model.row.aligned[column];
  if (t?.b == null) throw new DataError('Missing position in uS3');
  return { start: t.b, codon: t.right, block: AMINO[t.bb]?.[1] ?? t.bb, position: (t.b + 2) / 3 };
}

export function trail(
  models: Record<Species, Model>,
  shared: number[],
  other: Companion
): {
  fork: (typeof forks)[number];
  pair: readonly [Model, Model];
  sites: Site[];
  matches: Site[];
  opening: Site;
  spellings: Site[];
  changes: Site[];
} {
  const fork = forks[meeting('human', other) - 1];
  if (!fork) throw new DataError('Missing shared ancestor');
  const pair = [models.human, models[other]] as const;
  const sites = compareSites(...pair, shared);
  const matches = sites.filter(s => models[other].row.aligned[s.column]?.mismatch === 0);
  // Glycine 180, followed by valine 181, offers two adjacent examples
  // for yeast. Other branches can have different spellings at this site.
  const opening = matches.find(s => s.column === 179) ?? matches.find(s => s.universal) ?? matches[0];
  if (!opening) throw new DataError('No matching DNA triplets');
  const spellings = sites.filter(s => s.same && (models[other].row.aligned[s.column]?.mismatch ?? 0) > 0);
  const changes = sites.filter(s => !s.same);
  return { fork, pair, sites, matches, opening, spellings, changes };
}

export function following(group: Site[], current: Site): Site {
  return group.find(s => s.column > current.column) ?? group[0] ?? current;
}
