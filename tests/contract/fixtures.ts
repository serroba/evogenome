// Every build step on tiny made-up inputs, into one data folder laid out exactly as the site serves data/.
//
//   node --experimental-strip-types tests/contract/fixtures.ts OUT     (or import { buildFixtures })
//
// tests/js/contract.test.ts then checks every file there against the schemas the browser code uses
// (web/src/schemas.ts), so a field renamed on one side and not the other fails the build instead of the site.
// Each step runs in its own temporary folder (the steps' inputs overlap: for example two different tiny human
// chromosome 1s), and the results are merged. Needs the release `evo` binary (scripts/check builds it first).
// No network, no real data.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const EVO = path.join(ROOT, 'rust', 'target', 'release', 'evo');
export const HUMAN_DIR = 'GCF_000001405.40_GRCh38.p14';   // the NCBI folder names `evo build genome` reads
const BONOBO_DIR = 'GCF_029289425.2_NHGRI_mPanPan1-v2.1_pri';

/** Runs one `evo` command on the data under `data`. */
export function evo(data: string, ...args: string[]): void {
  if (!fs.existsSync(EVO)) throw new Error(`missing ${EVO}: cargo build --release --manifest-path rust/Cargo.toml`);
  execFileSync(EVO, args, { env: { ...process.env, EVOGENOME_DATA_DIR: data }, stdio: ['ignore', 'ignore', 'pipe'] });
}

/** Writes a file, making its folder first. */
export function put(file: string, body: string | Uint8Array): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body);
}

/** A small seeded random source (mulberry32), so the made-up letters are the same on every run. */
export function random(seed: number): { next: () => number; below: (n: number) => number; choice: <T>(xs: readonly T[] | string) => T } {
  let a = seed >>> 0;
  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const below = (n: number): number => Math.floor(next() * n);
  const choice = <T>(xs: readonly T[] | string): T => xs[below(xs.length)] as T;   // a string's items are its letters
  return { next, below, choice };
}

// ----- the tiny genomes `evo build genome` reads -----

// Chromosome 1 of the tiny "human": 60 letters, every gene placed by hand (0-based, half-open).
export const CHR1 = [
  'ATGGCT',           // 0-6    GENEA exon 1 / CDS 1
  'GGGG',             // 6-10   intron
  'TGGTAA',           // 10-16  GENEA exon 2 / CDS 2: ATG GCT TGG TAA = MAW*
  'CCCCCCCCCCCCCC',   // 16-30  GENEA's longer second transcript runs to 22; pseudogene, lncRNA
  'TTATTTCAT',        // 30-39  GENEB on the minus strand: ATG AAA TAA = MK*
  'ATGCCCTGA',        // 39-48  GENEC: MP*, but NCBI says MQ, so the check fails and flags it
  'ATGAAATAA',        // 48-57  GENED (translation exception) and GENEE (protein missing)
  'ACG',              // 57-60
].join('');
export const MT = 'ATGTGATAA' + 'A'.repeat(15);   // table 2: TGA is Trp, so MW*
export const ECOLI = 'ATGAAATAGCCC';   // a bacterial gene whose CDS hangs straight off the gene
export const PLASMID = 'acgtacgt';     // lower case in the FASTA, upper case in the output

export const REPORT = `# Assembly name:  TinyRef1
# Organism name:  Homo sapiens (human)
# Date:           2024-01-31
# RefSeq assembly accession: GCF_TINY.1
# a comment line without a colon
# Sequence-Name\tSequence-Role\tAssigned-Molecule\tAssigned-Molecule-Location/Type\t...
1\tassembled-molecule\t1\tChromosome\tCM1\t=\tNC_1\tPrimary\t60\tchr1
un1\tunlocalized-scaffold\t1\tChromosome\tGL1\t=\tNT_1\tPrimary\t5\tna
Y\tassembled-molecule\tY\tChromosome\tCMY\t<>\tna\tPrimary\t99\tchrY
MT\tassembled-molecule\tMT\tMitochondrion\tCMM\t=\tNC_M\tnon-nuclear\t24\tchrM
ANONYMOUS\tassembled-molecule\tna\tChromosome\tCME\t=\tNC_E\tPrimary\t12\tna
pX\tassembled-molecule\tna\tPlasmid\tCMP\t=\tNC_P\tPrimary\t8\tna
`;

/** One GFF3 feature; start and end are 0-based half-open here and written 1-based inclusive, as NCBI does. */
export function gffLine(seqid: string, type: string, start: number, end: number, strand: string, attrs: string): string {
  return `${seqid}\tRefSeq\t${type}\t${String(start + 1)}\t${String(end)}\t.\t${strand}\t.\t${attrs}`;
}

export const HUMAN_GFF = [
  '##gff-version 3',
  '#!genome-build TinyRef1',
  gffLine('NC_1', 'region', 0, 60, '+', 'ID=NC_1:1..60'),
  gffLine('NC_1', 'centromere', 30, 34, '+', 'ID=cen-1;Note=a model'),
  gffLine('NC_M', 'region', 0, 24, '+', 'ID=NC_M:1..24;Is_circular=true;genome=mitochondrion'),
  gffLine('NC_1', 'match', 0, 10, '+', 'ID=m1'),
  'too\tshort',
  gffLine('NT_1', 'gene', 0, 5, '+', 'ID=gene-skip;Name=SKIP'),   // not an assembled chromosome
  // GENEA: the MANE transcript (12 coding letters) beats a longer one (18)
  gffLine('NC_1', 'gene', 0, 16, '+', 'ID=gene-A;Dbxref=GeneID:101,HGNC:5;Name=GENEA;gene_biotype=protein_coding;description=alpha%3B globin'),
  gffLine('NC_1', 'mRNA', 0, 16, '+', 'ID=rna-A1;Parent=gene-A;transcript_id=NM_1.1;tag=MANE Select;product=a'),
  gffLine('NC_1', 'exon', 0, 6, '+', 'ID=exon-A1-1;Parent=rna-A1'),
  gffLine('NC_1', 'exon', 10, 16, '+', 'ID=exon-A1-2;Parent=rna-A1'),
  gffLine('NC_1', 'CDS', 0, 6, '+', 'ID=cds-A1;Parent=rna-A1;protein_id=NP_1.1;product=alpha protein'),
  gffLine('NC_1', 'CDS', 10, 16, '+', 'ID=cds-A1;Parent=rna-A1;protein_id=NP_1.1;product=alpha protein'),
  gffLine('NC_1', 'mRNA', 0, 22, '+', 'ID=rna-A2;Parent=gene-A;transcript_id=XM_2.1'),
  gffLine('NC_1', 'exon', 0, 6, '+', 'ID=exon-A2-1;Parent=rna-A2'),
  gffLine('NC_1', 'exon', 10, 22, '+', 'ID=exon-A2-2;Parent=rna-A2'),
  gffLine('NC_1', 'CDS', 0, 6, '+', 'ID=cds-A2;Parent=rna-A2;protein_id=XP_2.1'),
  gffLine('NC_1', 'CDS', 10, 22, '+', 'ID=cds-A2;Parent=rna-A2;protein_id=XP_2.1'),
  // GENEB, minus strand
  gffLine('NC_1', 'gene', 30, 39, '-', 'ID=gene-B;Name=GENEB;gene_biotype=protein_coding;description=beta'),
  gffLine('NC_1', 'mRNA', 30, 39, '-', 'ID=rna-B1;Parent=gene-B;transcript_id=NM_B.1'),
  gffLine('NC_1', 'exon', 30, 39, '-', 'ID=exon-B1;Parent=rna-B1'),
  gffLine('NC_1', 'CDS', 30, 39, '-', 'ID=cds-B1;Parent=rna-B1;protein_id=NP_B.1'),
  // GENEC: named by the gene= attribute; its translation disagrees with NCBI's protein
  gffLine('NC_1', 'gene', 39, 48, '+', 'ID=gene-C;gene=GENEC;gene_biotype=protein_coding'),
  gffLine('NC_1', 'mRNA', 39, 48, '+', 'ID=rna-C1;Parent=gene-C;transcript_id=NM_C.1'),
  gffLine('NC_1', 'CDS', 39, 48, '+', 'ID=cds-C1;Parent=rna-C1;protein_id=NP_C.1'),
  // GENED: a translation exception, so the self-check skips it
  gffLine('NC_1', 'gene', 48, 57, '+', 'ID=gene-D;Name=GENED;gene_biotype=protein_coding'),
  gffLine('NC_1', 'mRNA', 48, 57, '+', 'ID=rna-D1;Parent=gene-D;transcript_id=NM_D.1'),
  gffLine('NC_1', 'CDS', 48, 57, '+', 'ID=cds-D1;Parent=rna-D1;protein_id=NP_D.1;exception=ribosomal slippage'),
  // GENEE: partial, and its protein is not in the protein file
  gffLine('NC_1', 'gene', 48, 57, '+', 'ID=gene-E;Name=GENEE;gene_biotype=protein_coding'),
  gffLine('NC_1', 'mRNA', 48, 57, '+', 'ID=rna-E1;Parent=gene-E;transcript_id=NM_E.1'),
  gffLine('NC_1', 'CDS', 48, 57, '+', 'ID=cds-E1;Parent=rna-E1;protein_id=NP_NONE.1;partial=true'),
  // GENEF: no transcripts at all; named by its locus tag
  gffLine('NC_1', 'gene', 16, 20, '+', 'ID=gene-F;locus_tag=LT_F;gene_biotype=protein_coding'),
  // a pseudogene without a biotype, and an lncRNA whose description comes from its transcript
  gffLine('NC_1', 'pseudogene', 20, 28, '+', 'ID=gene-P;Name=PSEU1'),
  gffLine('NC_1', 'gene', 22, 29, '+', 'ID=gene-L;Name=LINC1;gene_biotype=lncRNA'),
  gffLine('NC_1', 'lnc_RNA', 22, 29, '+', 'ID=rna-L1;Parent=gene-L;transcript_id=NR_L.1;product=long RNA'),
  gffLine('NC_1', 'exon', 22, 25, '+', 'ID=exon-L1-1;Parent=rna-L1'),
  gffLine('NC_1', 'exon', 26, 29, '+', 'ID=exon-L1-2;Parent=rna-L1'),
  gffLine('NC_1', 'exon', 26, 29, '+', 'ID=exon-orphan;Parent=rna-nowhere'),   // parent unknown: ignored
  gffLine('NC_1', 'tRNA', 22, 29, '+', 'ID=rna-orphan;Parent=gene-nowhere'),   // ditto
  // the mitochondrion: CDS straight off the gene, translation table 2
  gffLine('NC_M', 'gene', 0, 9, '+', 'ID=gene-M;Name=MT-X;gene_biotype=protein_coding'),
  gffLine('NC_M', 'CDS', 0, 9, '+', 'ID=cds-M;Parent=gene-M;protein_id=YP_M.1;transl_table=2'),
  // the bacterium-like chromosome: no Name, no biotype, no exons
  gffLine('NC_E', 'gene', 0, 9, '+', 'ID=gene-E1;locus_tag=b0001'),
  gffLine('NC_E', 'CDS', 0, 9, '+', 'ID=cds-E1x;Parent=gene-E1;protein_id=NP_E.1;product=a thing'),
].join('\n');

export const HUMAN_PROTEINS: Record<string, string> = {
  'NP_1.1': 'MAW', 'XP_2.1': 'MAWXX', 'NP_B.1': 'MK', 'NP_C.1': 'MQ', 'NP_D.1': 'MK', 'YP_M.1': 'MW', 'NP_E.1': 'MK',
};

// The tiny "bonobo": its GENEA has two transcripts and no MANE tag. Guided by human GENEA (12 coding letters), it
// must pick the 12-letter one, not the longer 18-letter one.
const BONOBO_SEQ = 'ATGGCTTGGTAACCCCCCAAAAAAAAAAAA';
const BONOBO_REPORT = `# Assembly name:  TinyPan1
# Organism name:  Pan paniscus (bonobo)
1\tassembled-molecule\t1\tChromosome\tCMB\t=\tNC_B1\tPrimary\t30\tchr1
p1\tunlocalized-scaffold\t2\tChromosome\tJB1\t=\tNW_B2A\tPrimary\t6\tna
p2\tunlocalized-scaffold\t2\tChromosome\tJB2\t=\tNW_B2B\tPrimary\t4\tna
`;
// its chromosome 2 is known only as those two pieces, in an unknown order: laid end to end, 100 unknown letters apart
export const BONOBO_PIECES = { length: 6 + 100 + 4, second: 6 + 100 };
const BONOBO_GFF = [
  gffLine('NC_B1', 'gene', 0, 30, '+', 'ID=gene-A;Name=GENEA;gene_biotype=protein_coding;description=alpha'),
  gffLine('NC_B1', 'mRNA', 0, 18, '+', 'ID=rna-X1;Parent=gene-A;transcript_id=XM_B1.1'),
  gffLine('NC_B1', 'CDS', 0, 18, '+', 'ID=cds-X1;Parent=rna-X1;protein_id=XP_B1.1'),
  gffLine('NC_B1', 'mRNA', 0, 30, '+', 'ID=rna-X2;Parent=gene-A;transcript_id=XM_B2.1'),
  gffLine('NC_B1', 'exon', 0, 12, '+', 'ID=exon-X2-1;Parent=rna-X2'),
  gffLine('NC_B1', 'exon', 19, 30, '+', 'ID=exon-X2-2;Parent=rna-X2'),
  gffLine('NC_B1', 'CDS', 0, 12, '+', 'ID=cds-X2;Parent=rna-X2;protein_id=XP_B2.1'),
  gffLine('NW_B2B', 'gene', 1, 3, '+', 'ID=gene-P;Name=PIECED;gene_biotype=lncRNA'),
].join('\n');

/** FASTA text with short, wrapped lines, as NCBI's are (just shorter). */
function fasta(records: readonly (readonly [string, string])[], width = 7): string {
  const out: string[] = [];
  for (const [name, seq] of records) {
    out.push(`>${name} some description`);
    for (let i = 0; i < seq.length; i += width) out.push(seq.slice(i, i + width));
  }
  return out.join('\n') + '\n';
}

/** One NCBI assembly folder, as scripts/fetch_reference_genomes.sh leaves it. */
export function writeAssembly(raw: string, folder: string, report: string, records: readonly (readonly [string, string])[], gff: string, proteins: Record<string, string>): void {
  const d = path.join(raw, 'ncbi', folder);
  put(path.join(d, `${folder}_assembly_report.txt`), report);
  put(path.join(d, `${folder}_genomic.fna.gz`), zlib.gzipSync(fasta(records)));
  put(path.join(d, `${folder}_genomic.gff.gz`), zlib.gzipSync(gff + '\n'));
  put(path.join(d, `${folder}_protein.faa.gz`), zlib.gzipSync(fasta(Object.entries(proteins), 2)));
  put(path.join(d, `${folder}_unrelated.txt`), 'x');   // other files in the folder are ignored
}

export const HUMAN_RECORDS: readonly (readonly [string, string])[] = [['NC_1', CHR1], ['NT_1', 'AAAAA'], ['NC_M', MT], ['NC_E', ECOLI], ['NC_P', PLASMID]];

function genome(d: string): void {
  writeAssembly(path.join(d, 'raw'), HUMAN_DIR, REPORT, HUMAN_RECORDS, HUMAN_GFF, HUMAN_PROTEINS);
  writeAssembly(path.join(d, 'raw'), BONOBO_DIR, BONOBO_REPORT, [['NW_B2B', 'GGCC'], ['NC_B1', BONOBO_SEQ], ['NW_B2A', 'ACGTAC']], BONOBO_GFF, { 'XP_B1.1': 'MAWPP', 'XP_B2.1': 'MAW' });
  evo(d, 'build', 'genome', 'human', 'bonobo');
}

// ----- archaic genomes: bgzipped VCFs with a tabix index, which `evo build archaic` reads with its own reader -----

/** One BGZF block: a gzip member with the BC extra field that holds the block size. */
function bgzfBlock(data: Uint8Array): Buffer {
  const body = zlib.deflateRawSync(data, { level: 6 });
  const head = Buffer.from([0x1f, 0x8b, 8, 4, 0, 0, 0, 0, 0, 0xff, 6, 0, 0x42, 0x43, 2, 0, 0, 0]);
  head.writeUInt16LE(18 + body.length + 8 - 1, 16);
  const tail = Buffer.alloc(8);
  tail.writeUInt32LE(zlib.crc32(data), 0);
  tail.writeUInt32LE(data.length, 4);
  return Buffer.concat([head, body, tail]);
}

/** A bgzipped VCF (header and rows) in blocks of `block` bytes, and a tabix index beside it whose linear part points
 * every 16 kb interval at the first record. */
export function writeVcf(file: string, rows: readonly string[], block = 3000): void {
  const header = Buffer.from('##fileformat=VCFv4.2\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tsample\n');
  const text = Buffer.concat([header, Buffer.from(rows.map((r) => r + '\n').join(''))]);
  const parts: Buffer[] = [];
  let size = 0, first: bigint | null = null;
  for (let k = 0; k < text.length; k += block) {
    const piece = text.subarray(k, k + block);
    if (first === null && k + piece.length > header.length) first = (BigInt(size) << 16n) | BigInt(header.length - k);
    const b = bgzfBlock(piece);
    parts.push(b);
    size += b.length;
  }
  const end = bgzfBlock(new Uint8Array());   // the empty block that ends a BGZF file
  parts.push(end);
  size += end.length;
  put(file, Buffer.concat(parts));
  const f = first ?? 0n;
  const ints = (...xs: number[]): Buffer => { const b = Buffer.alloc(4 * xs.length); xs.forEach((x, i) => b.writeInt32LE(x, 4 * i)); return b; };
  const longs = (...xs: bigint[]): Buffer => { const b = Buffer.alloc(8 * xs.length); xs.forEach((x, i) => b.writeBigUInt64LE(x, 8 * i)); return b; };
  const tbi = Buffer.concat([
    Buffer.from('TBI\x01', 'latin1'), ints(1, 2, 1, 2, 0, '#'.charCodeAt(0), 0, 2), Buffer.from('1\0', 'latin1'),
    ints(1, 4681, 1), longs(f, BigInt(size) << 16n),   // one bin, with one chunk
    ints(20), longs(...Array<bigint>(20).fill(f)),
  ]);
  put(`${file}.tbi`, zlib.gzipSync(tbi));
}

/** One VCF row of chromosome 1, in the MPI-EVA layout. */
export function row(pos: number, ref: string, alt = '.', sample = '0/0:20:60', fmt = 'GT:DP:GQ'): string {
  return `1\t${String(pos)}\t.\t${ref}\t${alt}\t.\tPASS\t.\t${fmt}\t${sample}`;
}

const OTHER: Record<string, string> = { A: 'G', C: 'T', G: 'A', T: 'C' };

/** A letter other than this one. */
export function other(base: string): string {
  return OTHER[base] ?? 'A';
}

/** `evo build archaic WHO` for the genes given as {symbol: [chromosome, hg19 start, end]}. */
export function buildArchaic(d: string, who: string, genes: Record<string, [string, number, number]>): void {
  const listed = path.join(d, 'genes.json');
  put(listed, JSON.stringify(Object.entries(genes).map(([sym, place]) => [sym, ...place])));
  evo(d, 'build', 'archaic', who, '--genes', listed);
  fs.rmSync(listed);
}

// A made-up gene: GRCh38 letters [GS, GE) on chromosome 1; hg19 1-based position = GRCh38 position + SHIFT.
const GS = 1000, GE = 1400, H0 = 150_001, SHIFT = H0 - GS;   // H0: the hg19 1-based position of its first letter
const CDS = [[1100, 1150], [1200, 1260]];
const SEQ = Array.from({ length: 2000 }, ((r) => () => r.choice('ACGT'))(random(11))).join('');
const REF38 = SEQ.slice(GS, GE);
const at = (s: string, i: number): string => s[i] ?? 'N';

function archaicGenes(d: string): void {
  const human = path.join(d, 'build', 'v0', 'human');
  put(path.join(human, 'genes', '1.json'), JSON.stringify([{ n: 'TST', s: GS, e: GE, st: -1, tx: { cds: CDS } }]));
  put(path.join(human, 'seq', '1.seq'), SEQ);
  put(path.join(human, 'meta.json'), '{}');
  const rows: string[] = [];
  for (let p = GS; p < GE; p++) rows.push(row(p + SHIFT, at(REF38, p - GS)));
  const b = at(REF38, 1105 - GS);
  rows[1105 - GS] = row(1105 + SHIFT, b, other(b), '0/1:9:50');
  for (const who of ['Altai', 'Denisova']) {
    writeVcf(path.join(d, 'raw', 'mpi-eva', 'VCF', who, 'chr1_mq25_mapab100.vcf.gz'), rows);
    buildArchaic(d, who, { TST: ['1', H0 - 1, H0 + 400] });
  }
  fs.rmSync(human, { recursive: true });   // the human annotation and letters above are this step's input
}

// ----- genome-wide archaic numbers, and the archaic Zarr store -----

function relatives(d: string): void {
  const c = path.join(d, 'counts');
  const files: Record<string, string> = {
    'Altai/21.tsv': '21\t9\t1000\t4\t1\n21\t10\t2000\t6\t3\n',
    'Altai/X.tsv': 'X\t0\t500\t1\t1\n',
    'Denisova/21.tsv': '21\t9\t900\t5\t2\n',
    'Altai_vs_Denisova/21.tsv': '21\t9\t800\t3.5\t4.0\t5.25\t2\t3\n',
  };
  for (const [rel, text] of Object.entries(files)) put(path.join(c, rel), text);
  fs.mkdirSync(path.join(d, 'build', 'v0', 'archaic'), { recursive: true });
  evo(d, 'build', 'relatives', c);
  evo(d, 'zarr', 'archaic', c, path.join(d, 'build', 'v0', 'archaic', 'archaic.zarr'), '--individuals', 'Altai,Denisova', '--window', '1000000');
}

// ----- the chimpanzee alignment -----

const AXT = `##matrix=axtChain 16 90,-330
0 chr2 999001 1001000 chr2A 5 2004 + 1000
ACGT
ACGT

1 chr2 1500001 1500500 chr2B 1 500 - 100
ACGT
ACGT

2 chr1 1 3000000 chr1 1 3000000 + 5000
ACGT
ACGT
`;

/** Which chimpanzee chromosome matches each stretch of the human ones, through `evo build synteny`. */
export function synteny(d: string, text = AXT): void {
  put(path.join(d, 'raw', 'ucsc', 'hg19.panTro6', 'hg19.panTro6.net.axt.gz'), zlib.gzipSync(text));
  evo(d, 'build', 'synteny');
}

// ----- protein structures -----

type Xyz = readonly [number, number, number];

/** One ATOM/HETATM line in PDB fixed columns (coordinates in angstroms). */
function atom(rec: string, serial: number, name: string, res: string, chain: string, num: number, [x, y, z]: Xyz): string {
  const f = (v: number): string => v.toFixed(3).padStart(8);
  return `${rec.padEnd(6)}${String(serial).padStart(5)} ${name.padEnd(4)} ${res.padStart(3)} ${chain}${String(num).padStart(4)}    ${f(x)}${f(y)}${f(z)}  1.00  0.00\n`;
}

// Alpha carbons, in angstroms. Chain B starts VHL, as beta-globin does, so it gets pos6.
const CA: Record<string, [string, number, Xyz][]> = {
  A: [['VAL', 1, [10, 0, 0]], ['LEU', 2, [0, 20, 0]], ['SER', 3, [0, 0, 30]]],
  B: [['VAL', 1, [5, 5, 0]], ['HIS', 2, [-5, 5, 2]], ['LEU', 3, [-5, -5, 4]], ['THR', 4, [5, -5, 6]], ['PRO', 5, [7, 1, -3]], ['GLU', 6, [1, 8, -6]], ['GLU', 7, [-2, 3, 9]]],
};
// A haem on chain A whose ring lies flat in the x-y plane.
const HEME_A: Record<string, Xyz> = { FE: [1, 2, 3], NA: [1, 0, 0], NB: [0, 1, 0], NC: [-1, 0, 0], ND: [0, -1, 0] };

/** A small PDB file; `turn` moves every atom. The same made-up haemoglobin as rust/evo/src/build_structures.rs. */
function pdbText(turn: (v: Xyz) => Xyz = (v) => v): string {
  const lines = ['TITLE     MADE-UP HAEMOGLOBIN\n', 'TITLE    2 FOR TESTS\n', 'MODEL        1\n'];
  let n = 0;
  for (const [chain, residues] of Object.entries(CA)) for (const [res, num, xyz] of residues) lines.push(atom('ATOM', ++n, 'CA', res, chain, num, turn(xyz)));
  for (const [name, xyz] of Object.entries(HEME_A)) lines.push(atom('HETATM', 200, name, 'HEM', 'A', 142, turn(xyz)));
  lines.push('ENDMDL\nEND\n');
  return lines.join('');
}

function structures(d: string): void {
  put(path.join(d, 'raw', 'pdb', '2HHB.pdb'), pdbText());
  put(path.join(d, 'raw', 'pdb', '2HBS.pdb'), pdbText(([x, y, z]) => [x, -z, y]));   // turned a quarter about x
  evo(d, 'build', 'structures', '2HHB');
  evo(d, 'build', 'structures', '2HBS', '--onto', '2HHB');
}

/** The tiny genomes again, then their matched genes through `evo build matches`. Their proteins are far too short for
 * the matcher to pair, so after a first run a stand-in for its output pairs the first protein of each, newer than
 * both protein files, which the second run keeps: the rest is the real step. */
function matches(d: string): void {
  genome(d);
  evo(d, 'build', 'matches', '--min-length', '1');
  const compare = path.join(d, 'build', 'v0', 'compare');
  const first = (slug: string): string => (fs.readFileSync(path.join(compare, 'proteins', `${slug}.fa`), 'utf8').split('\n')[0] ?? '').slice(1).trim();
  put(path.join(compare, 'raw', 'bonobo__human.tsv'), [first('bonobo'), first('human'), '99.5', '40', '45', '50', '0', '50', '50', '0', '50', '52'].join('\t') + '\n');
  evo(d, 'build', 'matches', '--min-length', '1');
}

// ----- the "Three kinds of human" step (evo build three): its made-up inputs -----

const FIRST = H0 - 5, LAST = H0 + 410;     // the hg19 positions both archaic genomes have a row for
const OFF_MASK = [H0 + 301, H0 + 350];     // 1-based positions the strict mask leaves out (inclusive)
const MISMATCH = GS + 70;                  // where the GRCh38 letters written below disagree with hg19

/** The hg19 letter at a 1-based position: the gene's GRCh38 letters inside it, a fixed pattern outside. */
const ref19 = (pos: number): string => (pos >= H0 && pos < H0 + (GE - GS) ? at(REF38, pos - H0) : at('ACGT', pos % 4));

/** Every raw input of one chromosome, and the build files the gene step reads. Planted letters (hg19): H0-3
 * Neandertal one copy; H0+10 the chimpanzee differs, all three carry the reference: everyone; H0+20 Neandertal one
 * copy; H0+30 both archaic, both copies; H0+40 both archaic carry the chimpanzee's letter, the reference the newer
 * one: all of us; H0+50 a quarter of living copies: some of us; H0+70 Denisovan (where the two references
 * disagree); H0+100 Denisovan, in the coding part; H0+405 Neandertal one copy, past the gene. */
function writeInputs(d: string): void {
  const chimp = new Map<number, string>();
  for (let p = FIRST; p <= LAST; p++) chimp.set(p, ref19(p));
  chimp.set(H0 + 10, other(ref19(H0 + 10)));
  chimp.set(H0 + 40, other(ref19(H0 + 40)));
  const altai = new Map<number, string>(), deni = new Map<number, string>();
  const planted: [number, Map<number, string>, string][] = [
    [H0 - 3, altai, '0/1'], [H0 + 20, altai, '0/1'], [H0 + 30, altai, '1/1'], [H0 + 30, deni, '1/1'],
    [H0 + 40, altai, '1/1'], [H0 + 40, deni, '1/1'], [MISMATCH + SHIFT, deni, '0/1'],
    [H0 + 100, deni, '1/1'], [H0 + 405, altai, '0/1'],
  ];
  for (const [pos, who, gt] of planted) who.set(pos, gt);
  for (const [name, gts] of [['Altai', altai], ['Denisova', deni]] as const) {
    const lines: string[] = [];
    for (let p = FIRST; p <= LAST; p++) {
      const gt = gts.get(p) ?? '0/0';
      const alt = p === H0 + 40 ? chimp.get(p) ?? 'N' : gt !== '0/0' ? other(ref19(p)) : '.';
      lines.push(row(p, ref19(p), alt, `${gt}:20:60`));
    }
    const header = '##fileformat=VCFv4.1\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tsample\n';
    put(path.join(d, 'raw', 'mpi-eva', 'VCF', name, 'chr1_mq25_mapab100.vcf.gz'), zlib.gzipSync(header + lines.join('\n') + '\n'));
  }
  const people = path.join(d, 'raw', '1000genomes', 'phase3'), p50 = H0 + 50;
  put(path.join(people, 'ALL.chr1.phase3_test.genotypes.vcf.gz'), zlib.gzipSync(
    '#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n'
    + `1\t${String(p50)}\t.\t${ref19(p50)}\t${other(ref19(p50))}\t100\tPASS\tAC=1;AN=4\tGT\t0|1\t0|0\n`
    + `1\t${String(p50 + 1)}\t.\t${ref19(p50 + 1)}T\t${ref19(p50 + 1)}\t100\tPASS\tAC=2;AN=4\tGT\t0|1\t0|1\n`,
  ));
  const [off0 = 0, off1 = 0] = OFF_MASK;
  put(path.join(people, '20141020.strict_mask.whole_genome.bed'),
    `chr1\t${String(FIRST - 1)}\t${String(off0 - 1)}\tstrict\nchr1\t${String(off1)}\t${String(LAST + 100)}\tstrict\nchr2\t0\t10\tstrict\n`);
  put(path.join(people, 'integrated_call_samples_v3.20130502.ALL.panel'), 'sample\tpop\tsuper_pop\tgender\nP1\tYRI\tAFR\tfemale\nP2\tGBR\tEUR\tmale\n');
  let human = '', chimpLetters = '';
  for (let p = FIRST; p <= LAST; p++) { human += ref19(p); chimpLetters += chimp.get(p) ?? 'N'; }
  put(path.join(d, 'raw', 'ucsc', 'hg19.panTro6', 'hg19.panTro6.net.axt.gz'), zlib.gzipSync(
    `##matrix=test\n0 chr1 ${String(FIRST)} ${String(LAST)} chr1 1 ${String(LAST - FIRST + 1)} + 100\n${human}\n${chimpLetters}\n\n`,
  ));
  const build = path.join(d, 'build', 'v0');
  put(path.join(build, 'archaic', 'Altai', 'index.json'), JSON.stringify({ genes: ['TST'] }));
  put(path.join(build, 'archaic', 'Altai', 'TST.json'), JSON.stringify({ chrom: '1', start: GS, end: GE, hg19_shift: SHIFT }));
  put(path.join(build, 'human', 'genes', '1.json'), JSON.stringify([{ n: 'TST', s: GS, e: GE, tx: { cds: CDS } }]));
  const seq = SEQ.split('');
  seq[MISMATCH] = other(at(SEQ, MISMATCH));
  put(path.join(build, 'human', 'seq', '1.seq'), seq.join('').toLowerCase());
}

function three(d: string): void {
  writeInputs(d);
  evo(d, 'build', 'three', '--chroms', '1');
  for (const sub of ['archaic', 'human']) fs.rmSync(path.join(d, 'build', 'v0', sub), { recursive: true });   // inputs
}

// ----- a few letters linked to looks (evo build traits), on chromosome 1 -----

/** One site found by its id near a wrong position (110 for 100), whose trait letter is the other one; one without
 * an id, given exactly, where the Denisovan's call is unsure and 1000 Genomes has no row. */
function traits(d: string): void {
  const people = 'AF=0.25;EAS_AF=0.1;AMR_AF=0.2;AFR_AF=0.3;EUR_AF=0.4;SAS_AF=0.5;VT=SNP';
  writeVcf(path.join(d, 'raw', '1000genomes', 'phase3', 'ALL.chr1.phase3_shapeit2_mvncall_integrated_v5a.20130502.genotypes.vcf.gz'),
    [`1\t100\trs1\tA\tG\t100\tPASS\t${people}\tGT\t0|1`]);
  writeVcf(path.join(d, 'raw', 'mpi-eva', 'VCF', 'Altai', 'chr1_mq25_mapab100.vcf.gz'), [row(100, 'A', 'G', '1/1:20:60'), row(200, 'C')]);
  writeVcf(path.join(d, 'raw', 'mpi-eva', 'VCF', 'Denisova', 'chr1_mq25_mapab100.vcf.gz'), [row(100, 'A'), row(200, 'C', 'T', '0/1:8:20')]);
  const chimp = path.join(d, 'build', 'v0', 'three', 'chimp', '1.bin');
  put(chimp, Buffer.from('A'.repeat(300)));
  const sites = path.join(d, 'sites.json');
  put(sites, JSON.stringify([
    { id: 'x', gene: 'G1', rsid: 'rs1', chrom: '1', pos: 110, letter: 'A' },
    { id: 'y', gene: 'G2', rsid: null, chrom: '1', pos: 200, letter: 'T', reference: 'C' },
  ]));
  evo(d, 'build', 'traits', '--sites', sites);
  fs.rmSync(chimp);
}

// ----- the archaic genomes letter by letter on GRCh38 (evo build archaic-letters) -----

/** A .calls file (rust/evo/src/calls.rs) of chromosome 1: runs of [kind, count] for kinds 0, 1 and 4, and
 * [kind, letter] for one position of kind 2 or 3. Counts here are all under 128, so one LEB128 byte each. */
function callsFile(runs: readonly (readonly [number, number])[]): Uint8Array {
  const bytes = [...Array.from('EVOCALL1', (c) => c.charCodeAt(0)), 1, '1'.charCodeAt(0)];
  for (const [kind, x] of runs) bytes.push(...(kind === 2 || kind === 3 ? [kind | (x << 3)] : [kind, x]));
  return new Uint8Array(bytes);
}

/** The tiny human chromosome 1 as both hg19 and GRCh38, the same letters (an identity chain). The Neandertal: letters
 * 1-2 not read, letter 5 (GENEA's GCT, so MAW becomes MVW) both copies T. The Denisovan: letter 12 (GENEA's TGG) one
 * copy A. */
function archaicLetters(d: string): void {
  genome(d);
  put(path.join(d, 'build', 'v0', 'reference', 'GRCh37', '1.bin'), CHR1);
  put(path.join(d, 'raw', 'ucsc', 'liftOver', 'hg19ToHg38.over.chain.gz'),
    zlib.gzipSync(`chain 100 chr1 ${String(CHR1.length)} + 0 ${String(CHR1.length)} chr1 ${String(CHR1.length)} + 0 ${String(CHR1.length)} 1\n${String(CHR1.length)}\n`));
  put(path.join(d, 'build', 'v0', 'calls', 'Altai', '1.calls'), callsFile([[0, 2], [1, 2], [3, 3], [1, CHR1.length - 5]]));
  put(path.join(d, 'build', 'v0', 'calls', 'Denisova', '1.calls'), callsFile([[1, 11], [2, 0], [1, CHR1.length - 12]]));
  evo(d, 'build', 'archaic-letters', '--chroms', '1');
  evo(d, 'build', 'reading', 'GENEA');   // the same gene's letters in all three, for the browser to read itself
}
const ARCHAIC_LETTERS = (rel: string): boolean => ['', 'v0', 'v0/archaic', 'v0/compare'].includes(rel) || rel.startsWith('v0/archaic/letters') || rel.startsWith('v0/reading')
  || /^v0\/compare\/(human__(neandertal|denisovan)|neandertal__denisovan)\.json$/.test(rel);

// ----- the X and the Y of individual people (evo build sex-chromosomes) -----

/** Twelve letters of X just after the end it shares with the Y, and twelve of Y, for a few of the people compared. */
function sexChromosomes(d: string): void {
  const letters = 'ACGTACGTACGT', shared = 2_699_520;   // PAR1 on GRCh37, left out
  const v0 = path.join(d, 'build', 'v0'), phase3 = path.join(d, 'raw', '1000genomes', 'phase3');
  const data = path.join(d, 'raw', 'archaic-ychr', 'calls', 'data');
  for (const folder of ['reference/GRCh37', 'three/chimp']) {
    put(path.join(v0, folder, 'X.bin'), 'N'.repeat(shared) + letters);
    put(path.join(v0, folder, 'Y.bin'), letters);
  }
  put(path.join(phase3, '20141020.strict_mask.whole_genome.bed'), `chrX\t${String(shared)}\t${String(shared + letters.length)}\n`);
  writeVcf(path.join(phase3, 'ALL.chrX.phase3_tiny.genotypes.vcf.gz'), [`X\t${String(shared + 1)}\t.\tA\tT\t.\t.\tAC=1;AN=4\tGT\t0`]);
  // changes: position (from 0) and the two letters there
  const person = (who: string, changes: Record<number, string>): void => {
    const body = Array.from(letters, (ref, i) => {
      const two = changes[i] ?? ref + ref, alt = Array.from(two).find((l) => l !== ref) ?? '.';
      return `X\t${String(shared + i + 1)}\t.\t${ref}\t${alt}\t.\t.\t.\tGT:GQ\t${Array.from(two, (l) => (l === ref ? '0' : '1')).join('/')}:50\n`;
    }).join('');
    execFileSync(EVO, ['compact', path.join(v0, 'reference', 'GRCh37'), path.join(v0, 'calls', who)], { input: body, stdio: ['pipe', 'ignore', 'pipe'] });
  };
  person('Altai', { 2: 'GT', 11: 'AA' });
  person('Denisova', { 11: 'AA' });
  person('Denisova25', { 5: 'TT' });
  person('Ust_Ishim', { 0: 'TT' });
  put(path.join(data, 'coord', 'capture_full.bed'), `Y\t0\t${String(letters.length)}\n`);
  const man = (file: string, theirs: string): void => {
    writeVcf(path.join(data, 'vcf', file), Array.from(letters, (ref, i) =>
      `Y\t${String(i + 1)}\t.\t${ref}\t${theirs[i] === ref ? '.' : theirs[i] ?? '.'}\t.\t.\t.\tGT:DP\t${theirs[i] === ref ? '0' : '1'}:9`));
  };
  man('full_mez2.vcf.gz', 'TCGTACGTACGT');
  man('full_den8.vcf.gz', 'ACGTACGTACCA');
  man('full_ustishim.vcf.gz', 'TCGTACGTACGT');
  man('full_S_One-1.vcf.gz', 'TCGTACGTACGT');
  man('full_S_Two-1.vcf.gz', 'TAGTACGTACGT');
  evo(d, 'build', 'sex-chromosomes');
}
const SEX_CHROMOSOMES = (rel: string): boolean => ['', 'v0'].includes(rel) || rel.startsWith('v0/sex-chromosomes');

/** Runs `step` in a folder of its own and copies what it built into `out`. */
export function inFolder(out: string, step: (d: string) => void, keep: (rel: string) => boolean = () => true): void {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'evo-fixture-'));
  try {
    step(d);
    fs.cpSync(path.join(d, 'build'), path.join(out, 'build'), { recursive: true, filter: (src) => keep(path.relative(path.join(d, 'build'), src)) });
  } finally {
    fs.rmSync(d, { recursive: true, force: true });
  }
}

/** Every step's output under `out`/build/v0, then the two-bit letters the site reads (`evo build letters`). */
export function buildFixtures(out: string): void {
  for (const step of [genome, archaicGenes, relatives, synteny, structures, matches, three, traits]) inFolder(out, step);
  inFolder(out, archaicLetters, ARCHAIC_LETTERS);
  inFolder(out, sexChromosomes, SEX_CHROMOSOMES);
  evo(out, 'build', 'letters');
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const out = process.argv[2];
  if (out === undefined || process.argv.length !== 3) {
    console.error('usage: node --experimental-strip-types tests/contract/fixtures.ts OUT');
    process.exit(2);
  }
  buildFixtures(out);
}
