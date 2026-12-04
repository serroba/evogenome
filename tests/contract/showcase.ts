// The browser test's data: the contract fixtures, plus what the chapters need to show everything they can.
//
//   node --experimental-strip-types tests/contract/showcase.ts OUT     (or import { buildShowcase })
//
// Starts from tests/contract/fixtures.ts, then, still with the real build steps where there is one:
//
// - a made-up human assembly built by `evo build genome`: the tiny chromosome 1 of the fixtures, the genes the
//   chapters name (FOXP2, APOE, SLC24A5, MC1R, and HBB with GAG at codon 7 for the sickle-cell story), one of them
//   on the minus strand, and a 4-million-letter chromosome crowded with 80 genes for the gene-density view;
// - the Altai Neandertal and the Denisovan for those genes, built by `evo build archaic` from made-up VCFs: one
//   shared change, one change in one copy only, and a Denisovan FOXP2 too patchy to read;
// - the archaic Zarr store again, by `evo zarr archaic`, at 100,000-letter windows, so one chromosome can be shown
//   close up;
// - a chimpanzee alignment in which 2B leads the second window, so the chromosome 2 picture labels both parts.
//
// One file is made by hand: the 240 letters around the chromosome 2 join, 113.6 million letters into a sparse file
// (the gaps take no disk), because the relatives chapter reads exactly those. The browser test checks the JSON here
// against the site's schemas, as the contract test does for the fixtures. Made-up data only.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  CHR1, ECOLI, HUMAN_DIR, HUMAN_GFF, HUMAN_PROTEINS, MT, PLASMID, REPORT,
  buildArchaic, buildFixtures, evo, gffLine, inFolder, other, random, row, synteny, writeAssembly, writeVcf,
} from './fixtures.ts';

const JOIN = 113_602_928;   // web/src/relatives.ts: the first letter after the chromosome 2 join, from 0
const CHR2_LENGTH = 242_193_529;
const SHIFT = 10_000;       // made-up hg19 position = GRCh38 position + SHIFT
const rng = random(7);
const STANDARD = 'FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG';   // codons TTT, TTC, ... (TCAG order)
const triplets = (order: string): string[] => {
  const b = Array.from(order);   // letters only, so splitting by code point is right
  return b.flatMap((x) => b.flatMap((y) => b.map((z) => x + y + z)));
};
const SENSE = triplets('ACGT').filter((c) => !['TAA', 'TAG', 'TGA'].includes(c));
const CODE = new Map(triplets('TCAG').map((c, i) => [c, STANDARD[i] ?? 'X']));

/** A coding sequence: ATG, `codons - 2` random sense codons, TAA. `fixed` sets codons by 1-based number. */
function orf(codons: number, fixed: Record<number, string> = {}): string {
  const body = ['ATG', ...Array.from({ length: codons - 2 }, () => rng.choice(SENSE)), 'TAA'];
  for (const [k, c] of Object.entries(fixed)) body[Number(k) - 1] = c;
  return body.join('');
}

/** NCBI's protein for a coding sequence: the translation, without the stop. */
function protein(cds: string): string {
  let p = '';
  for (let i = 0; i + 3 <= cds.length; i += 3) p += CODE.get(cds.slice(i, i + 3)) ?? 'X';
  return p.replace(/\*+$/, '');
}

const COMPLEMENT: Record<string, string> = { A: 'T', C: 'G', G: 'C', T: 'A' };
const revcomp = (s: string): string => Array.from(s).reverse().map((b) => COMPLEMENT[b] ?? b).join('');
const letters = (n: number): string => Array.from({ length: n }, () => rng.choice('ACGT')).join('');

// name: [chromosome, codons, strand, fixed codons]; each gene sits alone on a small chromosome
const GENES: Record<string, [string, number, string, Record<number, string>]> = {
  FOXP2: ['7', 330, '+', {}],
  APOE: ['19', 160, '-', {}],
  SLC24A5: ['15', 130, '+', {}],
  MC1R: ['16', 290, '+', {}],
  HBB: ['11', 40, '+', { 7: 'GAG' }],
};
const PAD = 300;   // letters before and after each gene

/** Report lines, FASTA records, GFF lines and proteins for the added chromosomes; and where each gene is. */
function assembly(): { report: string[]; records: [string, string][]; gff: string[]; proteins: Record<string, string>; where: Record<string, [string, number, number, string]> } {
  const report: string[] = [], records: [string, string][] = [], gff: string[] = [], proteins: Record<string, string> = {};
  const where: Record<string, [string, number, number, string]> = {};
  Object.entries(GENES).forEach(([name, [chrom, codons, strand, fixed]], i) => {
    const cds = orf(codons, fixed);
    const seq = letters(PAD) + (strand === '+' ? cds : revcomp(cds)) + letters(PAD);
    const acc = `NC_S${String(i)}`, s = PAD, e = PAD + cds.length;
    report.push(`${chrom}\tassembled-molecule\t${chrom}\tChromosome\tCMS${String(i)}\t=\t${acc}\tPrimary\t${String(seq.length)}\tchr${chrom}`);
    records.push([acc, seq]);
    const gid = `gene-S${String(i)}`, rid = `rna-S${String(i)}`, pid = `NP_S${String(i)}.1`;
    gff.push(
      // the gene and its transcript run 40 letters past the coding part at each end
      gffLine(acc, 'gene', s - 40, e + 40, strand, `ID=${gid};Name=${name};gene_biotype=protein_coding;description=${name} protein`),
      gffLine(acc, 'mRNA', s - 40, e + 40, strand, `ID=${rid};Parent=${gid};transcript_id=NM_S${String(i)}.1;tag=MANE Select`),
      gffLine(acc, 'exon', s - 40, e + 40, strand, `ID=exon-S${String(i)};Parent=${rid}`),
      gffLine(acc, 'CDS', s, e, strand, `ID=cds-S${String(i)};Parent=${rid};protein_id=${pid}`),
    );
    proteins[pid] = protein(cds);
    where[name] = [chrom, s, e, seq];
  });
  // chromosome 3: 4 million letters and 80 short genes, for the gene-density view of a crowded chromosome
  const n = 4_000_000;
  const chr3 = Buffer.from(letters(n));
  for (let k = 0; k < 80; k++) {
    const s = 20_000 + k * 49_000, cds = orf(20);
    chr3.write(cds, s, 'latin1');
    const gid = `gene-C${String(k)}`, pid = `NP_C${String(k)}.1`;
    gff.push(
      gffLine('NC_S3C', 'gene', s, s + cds.length, '+', `ID=${gid};Name=CROWD${String(k)};gene_biotype=protein_coding`),
      gffLine('NC_S3C', 'CDS', s, s + cds.length, '+', `ID=cds-C${String(k)};Parent=${gid};protein_id=${pid}`),
    );
    proteins[pid] = protein(cds);
  }
  report.push(`3\tassembled-molecule\t3\tChromosome\tCMS3C\t=\tNC_S3C\tPrimary\t${String(n)}\tchr3`);
  records.push(['NC_S3C', chr3.toString('latin1')]);
  return { report, records, gff, proteins, where };
}

/** The human genome of the fixtures with the chapters' genes added, and archaic calls for those genes. */
function human(d: string): void {
  const { report, records, gff, proteins, where } = assembly();
  writeAssembly(
    path.join(d, 'raw'), HUMAN_DIR, REPORT + report.join('\n') + '\n',
    [['NC_1', CHR1], ['NT_1', 'AAAAA'], ['NC_M', MT], ['NC_E', ECOLI], ['NC_P', PLASMID], ...records],
    HUMAN_GFF + '\n' + gff.join('\n'), { ...HUMAN_PROTEINS, ...proteins },
  );
  evo(d, 'build', 'genome', 'human');

  const genes: Record<string, [string, number, number]> = {};
  for (const [name, [chrom, s, e]] of Object.entries(where)) genes[name] = [chrom, s - 1 + SHIFT - 20, e + SHIFT + 20];
  for (const who of ['Altai', 'Denisova']) {
    for (const [name, [chrom, s, , seq]] of Object.entries(where)) {
      const rows: string[] = [];
      for (let p = 0; p < seq.length; p++) {
        const ref = seq[p] ?? 'N', pos = p + SHIFT + 1;
        if (name === 'FOXP2' && who === 'Denisova' && s + 300 <= p && p < s + 600) continue;   // a third unreadable
        if (p === s + 12) rows.push(row(pos, ref, other(ref), '1/1:30:99'));                      // codon 5: both copies, both
        else if (p === s + 22 && who === 'Altai') rows.push(row(pos, ref, other(ref), '0/1:20:60'));   // codon 8: one copy
        else if (p === s - 20) rows.push(row(pos, ref, other(ref), '1/1:30:99'));                 // in the gene, not coding
        else rows.push(row(pos, ref));
      }
      writeVcf(path.join(d, 'raw', 'mpi-eva', 'VCF', who, `chr${chrom}_mq25_mapab100.vcf.gz`), rows);
    }
    buildArchaic(d, who, genes);
  }
}

/** The archaic store at 100,000-letter windows: 300 windows of chromosome 21 (30 million letters). */
function store(d: string): void {
  const c = path.join(d, 'counts');
  for (const [who, seed] of [['Altai', 1], ['Denisova', 2]] as const) {
    const r = random(seed);
    const lines = Array.from({ length: 300 }, (_, k) => `21\t${String(k)}\t${String(50_000 + r.below(40_000))}\t${String(r.below(60))}\t${String(r.below(40))}\n`);
    fs.mkdirSync(path.join(c, who), { recursive: true });
    fs.writeFileSync(path.join(c, who, '21.tsv'), lines.join(''));
  }
  evo(d, 'zarr', 'archaic', c, path.join(d, 'build', 'v0', 'archaic', 'archaic.zarr'), '--individuals', 'Altai,Denisova', '--window', '100000');
}

/** Human chromosome 2 against chimpanzee 2A then 2B, a million letters each, and chromosome 1 against 1. */
function chimp(d: string): void {
  const blocks: [string, number, number, string][] = [['chr2', 1, 1_000_000, 'chr2A'], ['chr2', 1_000_001, 2_000_000, 'chr2B'], ['chr1', 1, 3_000_000, 'chr1']];
  synteny(d, blocks.map(([h, s, e, c], i) => `${String(i)} ${h} ${String(s)} ${String(e)} ${c} 1 ${String(e - s + 1)} + 100\nACGT\nACGT\n\n`).join(''));
}

/** The 240 letters around the chromosome 2 join, where the ends of two ancestral chromosomes meet head to head. */
function join(out: string): void {
  const before = 'TTAGGG'.repeat(17) + 'TTAGCG' + 'TTAGGG' + 'ACGTAC';   // the end-of-chromosome word, one copy a letter off
  const after = 'CCCTAA'.repeat(17) + 'CCCTTA' + 'CCCTAA' + 'GATCGA';
  const text = Buffer.from(before + after);
  if (text.length !== 240) throw new Error('the join is 240 letters');
  const fd = fs.openSync(path.join(out, 'build', 'v0', 'human', 'seq', '2.seq'), 'w');
  try {
    fs.ftruncateSync(fd, CHR2_LENGTH);
    fs.writeSync(fd, text, 0, text.length, JOIN - 120);
  } finally {
    fs.closeSync(fd);
  }
}

export function buildShowcase(out: string): void {
  buildFixtures(out);
  const build = path.join(out, 'build', 'v0');
  fs.rmSync(path.join(build, 'human'), { recursive: true });
  for (const name of ['Altai', 'Denisova', 'archaic.zarr']) fs.rmSync(path.join(build, 'archaic', name), { recursive: true });
  // each step's catalog would list only its own human: keep the fixtures' full one
  for (const step of [human, store, chimp]) inFolder(out, step, (rel) => rel !== path.join('v0', 'catalog.json'));
  join(out);
  evo(out, 'build', 'letters');
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const out = process.argv[2];
  if (out === undefined || process.argv.length !== 3) {
    console.error('usage: node --experimental-strip-types tests/contract/showcase.ts OUT');
    process.exit(2);
  }
  buildShowcase(out);
}
