// A stop follows one human alignment column through *both* measured or
// template structures and back to each species' own coding coordinates.
import { DataError } from "./check.js";
import { AMINO } from "./genetics.js";
import { compareSites } from "./ribosome-model.js";
import { forks, meeting } from "./tree-model.js";
export const stops = ['Today', 'Ancestor', 'Cells', 'Ribosomes', 'Protein', 'DNA'];
export function reading(model, column) {
    const t = model.row.aligned[column];
    if (t?.b == null)
        throw new DataError('Missing position in uS3');
    return { start: t.b, codon: t.right, block: AMINO[t.bb]?.[1] ?? t.bb, position: (t.b + 2) / 3 };
}
export function trail(models, shared, other) {
    const fork = forks[meeting('human', other) - 1];
    if (!fork)
        throw new DataError('Missing shared ancestor');
    const pair = [models.human, models[other]];
    const sites = compareSites(...pair, shared);
    const matches = sites.filter(s => models[other].row.aligned[s.column]?.mismatch === 0);
    // Glycine 180, followed by valine 181, offers two adjacent examples
    // for yeast. Other branches can have different spellings at this site.
    const opening = matches.find(s => s.column === 179) ?? matches.find(s => s.universal) ?? matches[0];
    if (!opening)
        throw new DataError('No matching DNA triplets');
    const spellings = sites.filter(s => s.same && (models[other].row.aligned[s.column]?.mismatch ?? 0) > 0);
    const changes = sites.filter(s => !s.same);
    return { fork, pair, sites, matches, opening, spellings, changes };
}
export function following(group, current) {
    return group.find(s => s.column > current.column) ?? group[0] ?? current;
}
