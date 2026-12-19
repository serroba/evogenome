// The public reference shows one entry per named chromosome, independent of
// the number of copies in a cell. Exclude organelles from nuclear comparisons.
import { DataError, parse } from './check.ts';
import { loci } from './gene-loci.ts';
import { families, lifeSchema, type Example, type Family, type Library } from './life-model.ts';
import { extraSchema } from './shared-protein.ts';
import { species, type Species } from './tree-model.ts';

type Part = Library[string]['chromosomes'][number];
export interface Chromosome {
  name: string;
  length: number;
  parts: Part[];
}
export interface Address {
  gene: Example;
  chromosome: Chromosome;
  accession: string;
  start: number;
  end: number;
  fraction: number;
}
export interface Genome {
  id: Species;
  accession: string;
  chromosomes: Chromosome[];
  length: number;
  genes: Partial<Record<Family, Address>>;
  kind: 'nuclear' | 'circular' | 'chloroplast';
}
export type References = Record<Species, Genome>;

function assemble(id: Species, parts: Part[]): Chromosome[] {
  const byName = new Map<string, Chromosome>();
  for (const part of parts) {
    if (part.name === 'MT' || part.name === 'Pltd') continue;
    if (part.length <= 0) throw new DataError('Invalid DNA length');
    const name = id === 'fly' ? part.name.replace(/^([23])[LR]$/, '$1') : part.name;
    const chr = byName.get(name) ?? { name, length: 0, parts: [] };
    chr.parts.push(part);
    chr.length += part.length;
    byName.set(name, chr);
  }
  if (byName.size === 0) throw new DataError('No chromosomes for ' + id);
  return Array.from(byName.values());
}

function locate(gene: Example, chromosomes: Chromosome[]): Address {
  const locus = loci[gene.id];
  if (!locus) throw new DataError('Missing gene address for ' + gene.name);
  const [accession, start, end] = locus;
  for (const chromosome of chromosomes) {
    let preceding = 0;
    for (const part of chromosome.parts) {
      if (
        part.name === gene.chrom &&
        part.acc === accession &&
        start >= 1 &&
        end - start + 1 >= gene.dna.length &&
        end <= part.length
      ) {
        // Map the midpoint of the inclusive span. Preserve arm-local coordinates
        // in the readout even when the fly's two arms share one drawing.
        const fraction = (preceding + (start - 1 + end) / 2) / chromosome.length;
        return { gene, chromosome, accession, start, end, fraction };
      }
      preceding += part.length;
    }
  }
  throw new DataError('Gene location disagrees with the reference for ' + gene.name);
}

export function chromosomeReferences(life: unknown, extra: unknown): References {
  const library = parse(lifeSchema, life, 'life.json');
  const more = parse(extraSchema, extra, 'tree-examples.json');
  const entries = species.map(id => {
    const sample = id === 'pine' || id === 'archaeon' ? more[id] : library[id];
    if (!sample) throw new DataError('Missing assembly for ' + id);
    const parts =
      'chromosomes' in sample
        ? sample.chromosomes
        : [{ name: sample.genes.RPS3.chrom, acc: sample.accession, length: sample.length }];
    const chromosomes = assemble(id, parts);
    const genes: Genome['genes'] = {};
    const examples: Record<string, Example> = sample.genes;
    for (const key of families) {
      const gene = examples[key];
      if (gene) genes[key] = locate(gene, chromosomes);
      else if ('chromosomes' in sample || key === 'RPS3') throw new DataError('Missing gene for ' + id);
    }
    const kind = id === 'pine' ? 'chloroplast' : id === 'ecoli' || id === 'archaeon' ? 'circular' : 'nuclear';
    const length = chromosomes.reduce((sum, c) => sum + c.length, 0);
    return [id, { id, accession: sample.accession, chromosomes, genes, length, kind }] as const;
  });
  return Object.fromEntries(entries) as References;
}

export function chromosomeName(g: Genome, c: Chromosome): string {
  if (g.kind === 'chloroplast') return 'Chloroplast DNA';
  if (g.kind === 'circular') return 'Circular chromosome';
  if (c.name.startsWith('LG')) return 'Linkage group ' + c.name.slice(2);
  return 'Chromosome ' + c.name;
}

export function locationURL(address: Address): string {
  return (
    'https://www.ncbi.nlm.nih.gov/nuccore/' + address.accession + '?from=' + String(address.start) + '&to=' + String(address.end)
  );
}

// The two panels have the same available length. The shared ruler never
// enlarges a short chromosome for visibility. A marker can be wider than it.
export function scaleLimits(sets: readonly [Chromosome[], Chromosome[]], shared: boolean): [number, number] {
  const longest = (set: Chromosome[]) => Math.max(...set.map(c => c.length));
  const a = longest(sets[0]),
    b = longest(sets[1]);
  const max = Math.max(a, b);
  return shared ? [max, max] : [a, b];
}
