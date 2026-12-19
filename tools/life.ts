// Regenerate the small, reviewed teaching library from the full explorer store.
// Run manually after genome and matches builds. CI uses the checked-in output.
import fs from 'node:fs';
import path from 'node:path';
import { arr, parse, type Schema } from '../web/src/check.ts';
import { revcomp, translate } from '../web/src/genetics.ts';
import { families, lifeSchema, relatives, storeRelatives, type Example, type Library } from '../web/src/life-model.ts';
import { comparePairSchema, geneSchema, metaSchema } from '../web/src/schemas.ts';

const root = process.argv[2];
if (!root) throw new Error('Usage: node --experimental-strip-types tools/life.ts <build/v0>');
function read<T>(name: string, schema: Schema<T>): T {
  return parse(schema, JSON.parse(fs.readFileSync(path.join(root ?? '', name), 'utf8')), name);
}
const library: Library = {};
for (const slug of ['human', ...storeRelatives]) {
  const meta = read(slug + '/meta.json', metaSchema);
  const genes: Record<string, Example> = {};
  library[slug] = { common: meta.common, scientific: meta.scientific, accession: meta.accession, length: meta.length,
    chromosomes: meta.chromosomes.map(({ name, acc, length }) => ({ name, acc, length })), genes };
}
for (const slug of storeRelatives) {
  const pair = read('compare/' + slug + '__human.json', comparePairSchema);
  if (pair.a !== slug || pair.b !== 'human') throw new Error('Unexpected match orientation');
  for (const family of families) {
    const found = pair.matches.filter(m => m[4] === family);
    const match = found[0];
    if (!match || found.length !== 1) throw new Error('Expected one match for ' + slug + ' ' + family);
    const [name, chr, start, end, ref, refChr, refStart, refEnd] = match;
    for (const [species, gene, chrom, s, e] of [[slug, name, chr, start, end], ['human', ref, refChr, refStart, refEnd]] as const) {
      const entry = library[species];
      if (!entry) throw new Error('Missing species');
      const g = read(species + '/genes/' + chrom + '.json', arr(geneSchema)).find(x => x.n === gene && x.s === s && x.e === e);
      if (!g?.tx || g.tx.cds.length === 0) throw new Error('Missing coding region for ' + gene);
      const fd = fs.openSync(path.join(root, species, 'seq', chrom + '.seq'), 'r');
      let dna = '';
      try {
        for (const [from, to] of g.tx.cds) {
          const buf = Buffer.alloc(to - from);
          if (fs.readSync(fd, buf, 0, buf.length, from) !== buf.length) throw new Error('Truncated reference');
          dna += buf.toString('ascii');
        }
      } finally { fs.closeSync(fd); }
      if (g.st === -1) dna = revcomp(dna);
      const code = g.tx.tt ?? 1;
      if (!/^[ACGT]+$/.test(dna) || dna.length % 3 !== 0 || !/^[A-Z]+\*$/.test(translate(dna, code))) throw new Error('Review ' + species + '/' + gene);
      const example = { name: g.n, id: g.id, transcript: g.tx.id, protein: g.tx.pid, chrom, code, dna };
      const prior = entry.genes[family];
      if (prior && prior.protein !== example.protein) throw new Error('Human reference varies between pairs');
      entry.genes[family] = example;
    }
  }
}
// RefSeq-only examples have no local genome store. Keep these reviewed records.
const destination = new URL('../web/life.json', import.meta.url);
const checkedIn = parse(lifeSchema, JSON.parse(fs.readFileSync(destination, 'utf8')), 'life.json');
for (const slug of relatives) {
  if (library[slug]) continue;
  const sample = checkedIn[slug];
  if (!sample) throw new Error('Missing curated reference for ' + slug);
  library[slug] = sample;
}
fs.writeFileSync(destination, JSON.stringify(library, null, 2) + '\n');
