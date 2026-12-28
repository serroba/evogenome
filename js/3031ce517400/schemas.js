// The shape of every JSON file the site reads from data/, one schema per kind of file.
// They live together so tests/js/contract.test.ts can check what the pipeline writes against exactly
// what the browser code expects (see tests/contract/fixtures.ts).
import { arr, bool, int, nullable, num, obj, optional, record, str, tuple } from "./check.js";
// ----- provenance (rust/evo/src/provenance.rs): the exact input files and code a metadata file was built from -----
export const provenanceSchema = obj({
    built_utc: str,
    code: obj({ script: str, sha256: str, git: nullable(str), git_dirty: nullable(bool) }),
    inputs: arr(obj({ file: str, bytes: int, md5: str, source_url: nullable(str), retrieved_utc: nullable(str) })),
});
// ----- the shapes of the files `evo build genome` writes -----
const geneCounts = record(int);
export const organismSchema = obj({
    slug: str, common: str, kind: str, blurb: str, order: int, scientific: str, assembly: str, accession: str,
    length: int, genes: geneCounts,
});
export const chromosomeSchema = obj({ name: str, acc: str, type: str, length: int, genes: int, coding: int, density: arr(num),
    /** a closed circle of DNA (mitochondria, chloroplasts, most bacteria), when the annotation says so */
    circular: optional(bool),
    /** where the centromere is, [start, end) from 0, when the annotation records it (so far only human) */
    cen: optional(tuple(int, int)),
    /** how many pieces, when the assembly has this chromosome only as pieces in an unknown order, here laid end to end */
    pieces: optional(int) });
export const metaSchema = obj({
    slug: str, common: str, kind: str, blurb: str, scientific: str, assembly: str, accession: str, source: str, length: int,
    genes: geneCounts, translation_check: obj({ checked: int, matched: int }), chromosomes: arr(chromosomeSchema),
});
const span = tuple(int, int);
export const transcriptSchema = obj({
    id: str, ex: arr(span), cds: arr(span), pid: str,
    tt: optional(int), mane: optional(int), x: optional(int),
});
export const geneSchema = obj({
    id: str, n: str, lt: str, d: str, b: str, s: int, e: int, st: int, ntx: int, tx: optional(transcriptSchema), guided: optional(int),
});
// ----- the files `evo build archaic` writes, one folder per ancient individual -----
export const archaicIndexSchema = obj({ id: str, label: str, note: str, citation: str, genes: arr(str), reference: str, source: str, terms: str });
export const variantSchema = obj({ p: int, ref: str, a: str, b: str, dp: int, gq: int, cds: optional(bool) });
export const archaicGeneSchema = obj({
    gene: str, chrom: str, start: int, end: int, cds_length: int, cds_called: int, reference_mismatches: int,
    uncalled_cds: arr(span), min_gq: int, variants: arr(variantSchema),
});
// ----- the archaic genomes letter by letter on GRCh38, under archaic/letters/ (`evo build archaic-letters`, rust/evo/src/archaic_letters.rs) -----
export const archaicLettersSchema = obj({
    reference: str, lifted_from: str, block: int, window: int, chromosomes: arr(str),
    individuals: arr(obj({ id: str, slug: str, chromosomes: record(obj({ read: int, kept: int, copies_differ: int })) })),
    provenance: provenanceSchema,
});
/** Per pair ("human__neandertal", ...) and chromosome, per window: [letters both read, letters that differ]. */
export const archaicWindowsSchema = obj({ window: int, pairs: record(record(arr(tuple(int, int)))) });
// ----- gene search, under <slug>/search/ (`evo build genome`, search_index) -----
export const searchIndexSchema = obj({ rows: int, names: arr(str), words: arr(str) });
export const searchRowSchema = tuple(str, str, int, int, str, str);
export const searchNameFileSchema = arr(searchRowSchema);
export const searchWordFileSchema = arr(tuple(str, arr(int)));
// Haemoglobin structures (`evo build structures`): alpha-carbon positions, flat x y z, and the haem irons.
const v3 = tuple(num, num, num);
export const structureSchema = obj({
    chains: arr(obj({ id: str, start: int, seq: str, ca: arr(num) })),
    hemes: arr(obj({ chain: str, fe: v3, normal: v3 })),
});
// ----- the files the relatives chapter reads: `evo build relatives`, `evo build synteny` and `evo zarr archaic` -----
export const genomeSchema = obj({
    individuals: record(obj({ chromosomes_done: int, confident_letters: int, per_1000_vs_reference: num, own_copies_differ_per_1000: num })),
});
export const syntenySchema = obj({
    chromosomes: record(obj({ windows: int, bins: arr(arr(tuple(str, int))), totals: record(int) })),
});
// The `evogenome` attributes of the archaic Zarr store (rust/evo/src/archaic.rs).
export const storeSchema = obj({ individuals: arr(str), present: record(arr(str)), levels: arr(obj({ path: str, window: int })) });
// ----- matched genes of two organisms, under compare/ (`evo build matches`) -----
/** One matched pair: [name_a, chrom_a, start_a, end_a, name_b, chrom_b, start_b, end_b, percent identical, bits]. */
export const matchSchema = tuple(str, str, int, int, str, str, int, int, int, int);
export const comparePairSchema = obj({ a: str, b: str, proteins: record(int), matches: arr(matchSchema) });
export const compareIndexSchema = obj({
    pairs: arr(obj({ a: str, b: str, matches: int, proteins: record(int) })),
    method: obj({ proteins: str, matching: str, source: str, evo_sha256: str }),
    provenance: provenanceSchema,
});
// ----- three kinds of human, under three/ (`evo build three`, rust/evo/src/build_three.rs) -----
/** One letter of a gene where they differ: [GRCh38 position (0-based), reference, chimpanzee, newer letter,
 *  Neandertal copies (0-2), Denisovan copies (0-2), living people (0 none, 1 some, 2 all), share of living copies, coding]. */
export const threeSiteSchema = tuple(int, str, str, str, int, int, int, num, bool);
export const threeGeneSchema = obj({ gene: str, chrom: str, start: int, end: int, cds: arr(span), sites: arr(threeSiteSchema) });
export const threeSchema = obj({
    compared: int, skipped: int, patterns: arr(int), groups: record(int), differ_per_1000: record(num),
    /** Per chromosome, one row per `window` letters: [letters compared, then one count per group in `group_order`]. */
    window: int, group_order: arr(str), chromosomes: record(arr(arr(int))),
    genes: arr(threeGeneSchema), people: int, reference: str, min_gq: int,
    method: obj({ compared: str, older_letter: str, living: str, evo_sha256: str }),
    provenance: provenanceSchema,
});
// ----- a few letters linked to looks, under three/traits.json (`evo build traits`, rust/evo/src/build_traits.rs) -----
/** One genome's two letters at a site; `sure` is false below genotype quality 30. Null where it could not be read. */
export const traitCallSchema = obj({ letters: str, dp: int, gq: int, sure: bool });
export const traitSiteSchema = obj({
    id: str, gene: str, rsid: nullable(str), chrom: str, pos: int, ref: str, letter: str, chimp: nullable(str),
    /** How common `letter` is among living people: ALL, and per continent (AFR, AMR, EAS, EUR, SAS). */
    people: record(num),
    archaic: record(nullable(traitCallSchema)),
});
export const traitsSchema = obj({ reference: str, sites: arr(traitSiteSchema), provenance: provenanceSchema });
// ----- one gene's letters in every genome, under reading/<GENE>.json (`evo build reading`, rust/evo/src/build_reading.rs) -----
/** Where the gene is and how it is read; `exons` and `cds` are counted from the gene's own start. */
export const readingGeneSchema = obj({
    name: str, description: str, chrom: str, start: int, end: int, strand: int, transcript: str,
    /** NCBI translation table (1 for everything in the nucleus). */
    table: int, exons: arr(span), cds: arr(span),
});
/** One genome's letters along the gene: `N` where it was not read, or where its two copies differ (listed in `two`). */
export const readingGenomeSchema = obj({
    id: str, name: str, dna: str, unread: int,
    two: arr(obj({ at: int, copies: str })),
});
/** Which genes have been built for the last step of "How a genome is read". */
export const readingIndexSchema = obj({ genes: arr(str) });
export const readingSchema = obj({
    reference: str, gene: readingGeneSchema, genomes: arr(readingGenomeSchema), provenance: provenanceSchema,
});
// ----- the X and the Y of individual people, under sex-chromosomes.json (`evo build sex-chromosomes`,
// rust/evo/src/build_sex_chromosomes.rs). The public site carries its own copy, web/sex-chromosomes.json, made from
// sex-chromosomes.public.json: the same without the people whose data asks others to wait. -----
/** Two people, or one and "living" people on average: letters readable in both, and how many differ. */
export const sexPairSchema = obj({
    a: str, b: str, compared: int, differ: num, per_1000: num,
    /** the differences that damage to old DNA cannot imitate */
    transversions: num,
});
/** Newer letters that exactly two of the three share. */
export const sexSharedSchema = obj({
    neandertal: str, denisovan: str, compared: int, living_neandertal: num, living_denisovan: num, neandertal_denisovan: num,
});
export const sexChromosomeSchema = obj({
    /** how many letters could be compared at most, and how many living men stand behind "living" on the Y */
    targets: int, living_men: nullable(int),
    read: record(obj({ letters: int, two_letters: optional(int) })),
    pairs: arr(sexPairSchema), shared: arr(sexSharedSchema),
});
export const sexChromosomesSchema = obj({
    built_utc: str, reference: str,
    people: arr(obj({ id: str, group: str, sex: str })),
    chromosomes: obj({ X: sexChromosomeSchema, Y: sexChromosomeSchema }),
    provenance: provenanceSchema,
});
