#!/usr/bin/env python3
"""Run every pipeline step on the tiny made-up inputs of the Python tests, into one data folder.

  python3 -I tests/contract/build_fixtures.py OUT

writes OUT/build/v0/..., laid out exactly as the site serves data/. tests/js/contract.test.ts then checks
every file there against the schemas the browser code uses (web/src/schemas.ts), so a field renamed on one
side and not the other fails the build instead of the site.

Each step runs in its own temporary folder (the steps' fixtures overlap, for example two different tiny
human chromosome 1s), and the results are merged. Needs the Rust binary for the archaic Zarr store:
cargo build --release --manifest-path rust/Cargo.toml (scripts/check builds it first).
No network, no real data.
"""

import contextlib
import gzip
import importlib
import io
import json
import os
import random
import shutil
import struct
import subprocess
import sys
import tempfile
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "tests", "python"))
sys.path.insert(0, os.path.join(ROOT, "pipeline"))
EVO = os.path.join(ROOT, "rust", "target", "release", "evo")

HUMAN_DIR = "GCF_000001405.40_GRCh38.p14"  # the NCBI folder names `evo build genome` reads (build_genome.rs)
BONOBO_DIR = "GCF_029289425.2_NHGRI_mPanPan1-v2.1_pri"


# ----- chromosome 1 of the tiny "human": 60 letters, every gene placed by hand (0-based, half-open) -----
CHR1 = (
    "ATGGCT"  # 0-6    GENEA exon 1 / CDS 1
    "GGGG"  # 6-10   intron
    "TGGTAA"  # 10-16  GENEA exon 2 / CDS 2: ATG GCT TGG TAA = MAW*
    "CCCCCCCCCCCCCC"  # 16-30  GENEA's longer second transcript runs to 22; pseudogene, lncRNA
    "TTATTTCAT"  # 30-39  GENEB on the minus strand: ATG AAA TAA = MK*
    "ATGCCCTGA"  # 39-48  GENEC: MP*, but NCBI says MQ, so the check fails and flags it
    "ATGAAATAA"  # 48-57  GENED (translation exception) and GENEE (protein missing)
    "ACG"  # 57-60
)
MT = "ATGTGATAA" + "A" * 15  # table 2: TGA is Trp, so MW*
ECOLI = "ATGAAATAGCCC"  # a bacterial gene whose CDS hangs straight off the gene
PLASMID = "acgtacgt"  # lower case in the FASTA, upper case in the output
assert len(CHR1) == 60

REPORT = """# Assembly name:  TinyRef1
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
"""


def gff_line(seqid, ftype, start, end, strand, attrs):
    """One GFF3 feature; start/end are 0-based half-open here and written 1-based inclusive, as NCBI does."""
    return f"{seqid}\tRefSeq\t{ftype}\t{start + 1}\t{end}\t.\t{strand}\t.\t{attrs}"


HUMAN_GFF = "\n".join(
    [
        "##gff-version 3",
        "#!genome-build TinyRef1",
        gff_line("NC_1", "region", 0, 60, "+", "ID=NC_1:1..60"),
        gff_line("NC_1", "centromere", 30, 34, "+", "ID=cen-1;Note=a model"),
        gff_line("NC_M", "region", 0, 24, "+", "ID=NC_M:1..24;Is_circular=true;genome=mitochondrion"),
        gff_line("NC_1", "match", 0, 10, "+", "ID=m1"),
        "too\tshort",
        gff_line("NT_1", "gene", 0, 5, "+", "ID=gene-skip;Name=SKIP"),  # not an assembled chromosome
        # GENEA: MANE transcript (12 coding letters) beats a longer one (18)
        gff_line(
            "NC_1",
            "gene",
            0,
            16,
            "+",
            "ID=gene-A;Dbxref=GeneID:101,HGNC:5;Name=GENEA;gene_biotype=protein_coding;description=alpha%3B globin",
        ),
        gff_line("NC_1", "mRNA", 0, 16, "+", "ID=rna-A1;Parent=gene-A;transcript_id=NM_1.1;tag=MANE Select;product=a"),
        gff_line("NC_1", "exon", 0, 6, "+", "ID=exon-A1-1;Parent=rna-A1"),
        gff_line("NC_1", "exon", 10, 16, "+", "ID=exon-A1-2;Parent=rna-A1"),
        gff_line("NC_1", "CDS", 0, 6, "+", "ID=cds-A1;Parent=rna-A1;protein_id=NP_1.1;product=alpha protein"),
        gff_line("NC_1", "CDS", 10, 16, "+", "ID=cds-A1;Parent=rna-A1;protein_id=NP_1.1;product=alpha protein"),
        gff_line("NC_1", "mRNA", 0, 22, "+", "ID=rna-A2;Parent=gene-A;transcript_id=XM_2.1"),
        gff_line("NC_1", "exon", 0, 6, "+", "ID=exon-A2-1;Parent=rna-A2"),
        gff_line("NC_1", "exon", 10, 22, "+", "ID=exon-A2-2;Parent=rna-A2"),
        gff_line("NC_1", "CDS", 0, 6, "+", "ID=cds-A2;Parent=rna-A2;protein_id=XP_2.1"),
        gff_line("NC_1", "CDS", 10, 22, "+", "ID=cds-A2;Parent=rna-A2;protein_id=XP_2.1"),
        # GENEB, minus strand
        gff_line("NC_1", "gene", 30, 39, "-", "ID=gene-B;Name=GENEB;gene_biotype=protein_coding;description=beta"),
        gff_line("NC_1", "mRNA", 30, 39, "-", "ID=rna-B1;Parent=gene-B;transcript_id=NM_B.1"),
        gff_line("NC_1", "exon", 30, 39, "-", "ID=exon-B1;Parent=rna-B1"),
        gff_line("NC_1", "CDS", 30, 39, "-", "ID=cds-B1;Parent=rna-B1;protein_id=NP_B.1"),
        # GENEC: named by the gene= attribute; its translation disagrees with NCBI's protein
        gff_line("NC_1", "gene", 39, 48, "+", "ID=gene-C;gene=GENEC;gene_biotype=protein_coding"),
        gff_line("NC_1", "mRNA", 39, 48, "+", "ID=rna-C1;Parent=gene-C;transcript_id=NM_C.1"),
        gff_line("NC_1", "CDS", 39, 48, "+", "ID=cds-C1;Parent=rna-C1;protein_id=NP_C.1"),
        # GENED: a translation exception, so the self-check skips it
        gff_line("NC_1", "gene", 48, 57, "+", "ID=gene-D;Name=GENED;gene_biotype=protein_coding"),
        gff_line("NC_1", "mRNA", 48, 57, "+", "ID=rna-D1;Parent=gene-D;transcript_id=NM_D.1"),
        gff_line("NC_1", "CDS", 48, 57, "+", "ID=cds-D1;Parent=rna-D1;protein_id=NP_D.1;exception=ribosomal slippage"),
        # GENEE: partial, and its protein is not in the protein file
        gff_line("NC_1", "gene", 48, 57, "+", "ID=gene-E;Name=GENEE;gene_biotype=protein_coding"),
        gff_line("NC_1", "mRNA", 48, 57, "+", "ID=rna-E1;Parent=gene-E;transcript_id=NM_E.1"),
        gff_line("NC_1", "CDS", 48, 57, "+", "ID=cds-E1;Parent=rna-E1;protein_id=NP_NONE.1;partial=true"),
        # GENEF: no transcripts at all; named by its locus tag
        gff_line("NC_1", "gene", 16, 20, "+", "ID=gene-F;locus_tag=LT_F;gene_biotype=protein_coding"),
        # a pseudogene without a biotype, and an lncRNA whose description comes from its transcript
        gff_line("NC_1", "pseudogene", 20, 28, "+", "ID=gene-P;Name=PSEU1"),
        gff_line("NC_1", "gene", 22, 29, "+", "ID=gene-L;Name=LINC1;gene_biotype=lncRNA"),
        gff_line("NC_1", "lnc_RNA", 22, 29, "+", "ID=rna-L1;Parent=gene-L;transcript_id=NR_L.1;product=long RNA"),
        gff_line("NC_1", "exon", 22, 25, "+", "ID=exon-L1-1;Parent=rna-L1"),
        gff_line("NC_1", "exon", 26, 29, "+", "ID=exon-L1-2;Parent=rna-L1"),
        gff_line("NC_1", "exon", 26, 29, "+", "ID=exon-orphan;Parent=rna-nowhere"),  # parent unknown: ignored
        gff_line("NC_1", "tRNA", 22, 29, "+", "ID=rna-orphan;Parent=gene-nowhere"),  # ditto
        # mitochondrion: CDS straight off the gene, translation table 2
        gff_line("NC_M", "gene", 0, 9, "+", "ID=gene-M;Name=MT-X;gene_biotype=protein_coding"),
        gff_line("NC_M", "CDS", 0, 9, "+", "ID=cds-M;Parent=gene-M;protein_id=YP_M.1;transl_table=2"),
        # the bacterium-like chromosome: no Name, no biotype, no exons
        gff_line("NC_E", "gene", 0, 9, "+", "ID=gene-E1;locus_tag=b0001"),
        gff_line("NC_E", "CDS", 0, 9, "+", "ID=cds-E1x;Parent=gene-E1;protein_id=NP_E.1;product=a thing"),
    ]
)

HUMAN_PROTEINS = {
    "NP_1.1": "MAW",
    "XP_2.1": "MAWXX",
    "NP_B.1": "MK",
    "NP_C.1": "MQ",
    "NP_D.1": "MK",
    "YP_M.1": "MW",
    "NP_E.1": "MK",
}

# The tiny "bonobo": its GENEA has two transcripts and no MANE tag. Guided by human GENEA (12 coding letters),
# it must pick the 12-letter one, not the longer 18-letter one.
BONOBO_SEQ = "ATGGCTTGGTAACCCCCCAAAAAAAAAAAA"
BONOBO_REPORT = """# Assembly name:  TinyPan1
# Organism name:  Pan paniscus (bonobo)
1\tassembled-molecule\t1\tChromosome\tCMB\t=\tNC_B1\tPrimary\t30\tchr1
"""
BONOBO_GFF = "\n".join(
    [
        gff_line("NC_B1", "gene", 0, 30, "+", "ID=gene-A;Name=GENEA;gene_biotype=protein_coding;description=alpha"),
        gff_line("NC_B1", "mRNA", 0, 18, "+", "ID=rna-X1;Parent=gene-A;transcript_id=XM_B1.1"),
        gff_line("NC_B1", "CDS", 0, 18, "+", "ID=cds-X1;Parent=rna-X1;protein_id=XP_B1.1"),
        gff_line("NC_B1", "mRNA", 0, 30, "+", "ID=rna-X2;Parent=gene-A;transcript_id=XM_B2.1"),
        gff_line("NC_B1", "exon", 0, 12, "+", "ID=exon-X2-1;Parent=rna-X2"),
        gff_line("NC_B1", "exon", 19, 30, "+", "ID=exon-X2-2;Parent=rna-X2"),
        gff_line("NC_B1", "CDS", 0, 12, "+", "ID=cds-X2;Parent=rna-X2;protein_id=XP_B2.1"),
    ]
)


def fasta(records, width=7):
    """FASTA text with short, wrapped lines, as NCBI's are (just shorter)."""
    out = []
    for name, seq in records:
        out.append(f">{name} some description")
        out += [seq[i : i + width] for i in range(0, len(seq), width)]
    return "\n".join(out) + "\n"


def write_assembly(raw, folder, report, records, gff, proteins):
    d = os.path.join(raw, "ncbi", folder)
    os.makedirs(d)
    with open(os.path.join(d, folder + "_assembly_report.txt"), "w", encoding="utf-8") as f:
        f.write(report)
    for suffix, text in (
        ("_genomic.fna.gz", fasta(records)),
        ("_genomic.gff.gz", gff + "\n"),
        ("_protein.faa.gz", fasta(proteins.items(), width=2)),
    ):
        with gzip.open(os.path.join(d, folder + suffix), "wt") as f:
            f.write(text)
    with open(os.path.join(d, folder + "_unrelated.txt"), "w") as f:  # other files in the folder are ignored
        f.write("x")


# ----- writing BGZF and tabix, the formats `evo build archaic` reads with its own small reader -----


def bgzf_block(data):
    """One BGZF block: a gzip member with the BC extra field that holds the block size."""
    c = zlib.compressobj(6, zlib.DEFLATED, -15)
    body = c.compress(data) + c.flush()
    size = 18 + len(body) + 8
    head = (
        b"\x1f\x8b\x08\x04" + b"\x00" * 4 + b"\x00\xff" + struct.pack("<H", 6) + b"BC" + struct.pack("<HH", 2, size - 1)
    )
    return head + body + struct.pack("<II", zlib.crc32(data) & 0xFFFFFFFF, len(data))


def write_vcf(path, rows, block=3000):
    """Write a bgzipped VCF (header + rows) in blocks of `block` bytes, and a tabix index next to it whose linear
    part points every 16 kb interval at the first record."""
    header = b"##fileformat=VCFv4.2\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tsample\n"
    text = header + b"".join(r.encode() + b"\n" for r in rows)
    out, first = b"", None
    for k in range(0, len(text), block):
        piece = text[k : k + block]
        if first is None and k + len(piece) > len(header):
            first = (len(out) << 16) | (len(header) - k)
        out += bgzf_block(piece)
    out += bgzf_block(b"")  # the empty block that ends a BGZF file
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(out)
    name = b"1\x00"
    tbi = b"TBI\x01" + struct.pack("<i", 1) + struct.pack("<6i", 2, 1, 2, 0, ord("#"), 0)
    tbi += struct.pack("<i", len(name)) + name
    tbi += struct.pack("<i", 1) + struct.pack("<Ii", 4681, 1) + struct.pack("<QQ", first, len(out) << 16)  # one bin
    tbi += struct.pack("<i", 20) + struct.pack("<20Q", *[first] * 20)
    with gzip.open(path + ".tbi", "wb") as f:
        f.write(tbi)


def row(pos, ref, alt=".", fmt="GT:DP:GQ", sample="0/0:20:60"):
    return f"1\t{pos}\t.\t{ref}\t{alt}\t.\tPASS\t.\t{fmt}\t{sample}"


def other(base):
    return {"A": "G", "C": "T", "G": "A", "T": "C"}[base]


def build_archaic(d, who, genes):
    """`evo build archaic WHO` for the genes given as {symbol: (chromosome, hg19 start, end)}."""
    listed = os.path.join(d, "genes.json")
    with open(listed, "w") as f:
        json.dump([[sym, *place] for sym, place in genes.items()], f)
    evo(d, "build", "archaic", who, "--genes", listed)
    os.remove(listed)


# ----- a made-up gene: GRCh38 letters [GS, GE) on chromosome 1, hg19 1-based position = GRCh38 position + SHIFT -----
GS, GE = 1000, 1400
H0 = 150_001  # hg19 1-based position of the gene's first letter
SHIFT = H0 - GS
CDS = [[1100, 1150], [1200, 1260]]
_rng = random.Random(11)
SEQ = "".join(_rng.choice("ACGT") for _ in range(2000))
REF38 = SEQ[GS:GE]


def genome(d):
    raw = os.path.join(d, "raw")
    write_assembly(
        raw,
        HUMAN_DIR,
        REPORT,
        [("NC_1", CHR1), ("NT_1", "AAAAA"), ("NC_M", MT), ("NC_E", ECOLI), ("NC_P", PLASMID)],
        HUMAN_GFF,
        HUMAN_PROTEINS,
    )
    write_assembly(
        raw, BONOBO_DIR, BONOBO_REPORT, [("NC_B1", BONOBO_SEQ)], BONOBO_GFF, {"XP_B1.1": "MAWPP", "XP_B2.1": "MAW"}
    )
    evo(d, "build", "genome", "human", "bonobo")


def archaic_genes(d):
    os.makedirs(os.path.join(d, "build", "v0", "human", "genes"))
    os.makedirs(os.path.join(d, "build", "v0", "human", "seq"))
    with open(os.path.join(d, "build", "v0", "human", "genes", "1.json"), "w") as f:
        f.write('[{"n": "TST", "s": %d, "e": %d, "st": -1, "tx": {"cds": %s}}]' % (GS, GE, CDS))
    with open(os.path.join(d, "build", "v0", "human", "seq", "1.seq"), "w") as f:
        f.write(SEQ)
    with open(os.path.join(d, "build", "v0", "human", "meta.json"), "w") as f:
        f.write("{}")
    b = REF38[1105 - GS]
    rows = [row(p + SHIFT, REF38[p - GS]) for p in range(GS, GE)]
    rows[1105 - GS] = row(1105 + SHIFT, b, other(b), sample="0/1:9:50")
    for who in ("Altai", "Denisova"):
        write_vcf(os.path.join(d, "raw", "mpi-eva", "VCF", who, "chr1_mq25_mapab100.vcf.gz"), rows)
        build_archaic(d, who, {"TST": ("1", H0 - 1, H0 + 400)})
    # the human annotation and sequence above are this step's input, not its output
    shutil.rmtree(os.path.join(d, "build", "v0", "human"))


def fresh(module, data_dir):
    """Import a pipeline module with EVOGENOME_DATA_DIR pointing at data_dir (it is read at import)."""
    os.environ["EVOGENOME_DATA_DIR"] = data_dir
    sys.modules.pop(module, None)
    return importlib.import_module(module)


def evo(data_dir, *args):
    """Run one `evo` command on the data under data_dir."""
    if not os.path.exists(EVO):
        sys.exit(f"missing {EVO}: cargo build --release --manifest-path rust/Cargo.toml")
    env = dict(os.environ, EVOGENOME_DATA_DIR=data_dir)
    subprocess.run([EVO, *args], env=env, check=True, stdout=subprocess.DEVNULL)


def counts(d):
    """Window counts in the layout `evo vcf count` and `evo vcf pair` write, for two individuals."""
    c = os.path.join(d, "counts")
    files = {
        "Altai/21.tsv": "21\t9\t1000\t4\t1\n21\t10\t2000\t6\t3\n",
        "Altai/X.tsv": "X\t0\t500\t1\t1\n",
        "Denisova/21.tsv": "21\t9\t900\t5\t2\n",
        "Altai_vs_Denisova/21.tsv": "21\t9\t800\t3.5\t4.0\t5.25\t2\t3\n",
    }
    for rel, text in files.items():
        os.makedirs(os.path.dirname(os.path.join(c, rel)), exist_ok=True)
        with open(os.path.join(c, rel), "w") as f:
            f.write(text)
    return c


def relatives(d):
    c = counts(d)
    os.makedirs(os.path.join(d, "build", "v0", "archaic"))
    evo(d, "build", "relatives", c)
    store = os.path.join(d, "build", "v0", "archaic", "archaic.zarr")
    evo(d, "zarr", "archaic", c, store, "--individuals", "Altai,Denisova", "--window", "1000000")


AXT = """##matrix=axtChain 16 90,-330
0 chr2 999001 1001000 chr2A 5 2004 + 1000
ACGT
ACGT

1 chr2 1500001 1500500 chr2B 1 500 - 100
ACGT
ACGT

2 chr1 1 3000000 chr1 1 3000000 + 5000
ACGT
ACGT
"""


def synteny(d, text=AXT):
    """Which chimpanzee chromosome matches each stretch of the human ones, through `evo build synteny`."""
    path = os.path.join(d, "raw", "ucsc", "hg19.panTro6", "hg19.panTro6.net.axt.gz")
    os.makedirs(os.path.dirname(path))
    with gzip.open(path, "wt") as f:
        f.write(text)
    evo(d, "build", "synteny")


def atom(rec, serial, name, res, chain, num, xyz, alt=" "):
    """One ATOM/HETATM line in PDB fixed columns (coordinates in angstroms)."""
    x, y, z = xyz
    return f"{rec:<6}{serial:>5} {name:<4}{alt}{res:>3} {chain}{num:>4}    {x:8.3f}{y:8.3f}{z:8.3f}  1.00  0.00\n"


# Alpha carbons, in angstroms. Chain B starts VHL, as beta-globin does, so it gets pos6.
CA = {
    "A": [("VAL", 1, (10.0, 0.0, 0.0)), ("LEU", 2, (0.0, 20.0, 0.0)), ("SER", 3, (0.0, 0.0, 30.0))],
    "B": [
        ("VAL", 1, (5.0, 5.0, 0.0)),
        ("HIS", 2, (-5.0, 5.0, 2.0)),
        ("LEU", 3, (-5.0, -5.0, 4.0)),
        ("THR", 4, (5.0, -5.0, 6.0)),
        ("PRO", 5, (7.0, 1.0, -3.0)),
        ("GLU", 6, (1.0, 8.0, -6.0)),
        ("GLU", 7, (-2.0, 3.0, 9.0)),
    ],
}
# A haem on chain A whose ring lies flat in the x-y plane.
HEME_A = {
    "FE": (1.0, 2.0, 3.0),
    "NA": (1.0, 0.0, 0.0),
    "NB": (0.0, 1.0, 0.0),
    "NC": (-1.0, 0.0, 0.0),
    "ND": (0.0, -1.0, 0.0),
}


def pdb_text(turn=lambda v: v):
    """A small PDB file; `turn` moves every atom. The same made-up haemoglobin as rust/evo/src/build_structures.rs."""
    lines = ["TITLE     MADE-UP HAEMOGLOBIN\n", "TITLE    2 FOR TESTS\n", "MODEL        1\n"]
    n = 0
    for ch, residues in CA.items():
        for res, num, xyz in residues:
            n += 1
            lines.append(atom("ATOM", n, "CA", res, ch, num, turn(xyz)))
    for name, xyz in HEME_A.items():
        lines.append(atom("HETATM", 200, name, "HEM", "A", 142, turn(xyz)))
    lines.append("ENDMDL\nEND\n")
    return "".join(lines)


def structures(d):
    """Two made-up haemoglobins, the second turned a quarter about x, through `evo build structures`."""
    os.makedirs(os.path.join(d, "raw", "pdb"))
    for pdb_id, text in (("2HHB", pdb_text()), ("2HBS", pdb_text(turn=lambda v: (v[0], -v[2], v[1])))):
        with open(os.path.join(d, "raw", "pdb", f"{pdb_id}.pdb"), "w") as f:
            f.write(text)
    evo(d, "build", "structures", "2HHB")
    evo(d, "build", "structures", "2HBS", "--onto", "2HHB")


def matches(d):
    """The tiny genomes again, then their matched genes through `evo build matches`. Their proteins are far too
    short for the matcher to pair, so after a first run a stand-in for its output pairs the first protein of each,
    newer than both protein files, which the second run keeps: the rest is the real step."""
    genome(d)
    evo(d, "build", "matches", "--min-length", "1")
    compare = os.path.join(d, "build", "v0", "compare")
    first = {}
    for slug in ("bonobo", "human"):
        with open(os.path.join(compare, "proteins", slug + ".fa")) as f:
            first[slug] = f.readline()[1:].strip()
    with open(os.path.join(compare, "raw", "bonobo__human.tsv"), "w") as f:
        f.write(
            "\t".join([first["bonobo"], first["human"], "99.5", "40", "45", "50", "0", "50", "50", "0", "50", "52"])
        )
        f.write("\n")
    evo(d, "build", "matches", "--min-length", "1")


# ----- the "Three kinds of human" step (evo build three): its made-up inputs -----
FIRST, LAST = H0 - 5, H0 + 410  # the hg19 positions both archaic genomes have a row for
OFF_MASK = range(H0 + 301, H0 + 351)  # 1-based positions the strict mask leaves out
MISMATCH = GS + 70  # where the GRCh38 letters written below disagree with hg19


def ref19(pos):
    """The hg19 letter at a 1-based position: the gene's GRCh38 letters inside it, a fixed pattern outside."""
    return REF38[pos - H0] if H0 <= pos < H0 + (GE - GS) else "ACGT"[pos % 4]


def write_gz(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with gzip.open(path, "wt") as f:
        f.write(text)


def write_inputs(d):
    """Every raw input of one chromosome, and the build files the gene step reads. Planted letters (hg19):
    H0-3 Neandertal one copy; H0+10 the chimpanzee differs, all three carry the reference: everyone;
    H0+20 Neandertal one copy; H0+30 both archaic, both copies; H0+40 both archaic carry the chimpanzee's
    letter, the reference the newer one: all of us; H0+50 a quarter of living copies: some of us;
    H0+70 Denisovan (where the two references disagree); H0+100 Denisovan, in the coding part;
    H0+405 Neandertal one copy, past the gene."""
    o = other
    chimp = {pos: ref19(pos) for pos in range(FIRST, LAST + 1)}
    chimp[H0 + 10] = o(ref19(H0 + 10))
    chimp[H0 + 40] = o(ref19(H0 + 40))
    altai, deni = {}, {}
    planted = [
        (H0 - 3, altai, "0/1"), (H0 + 20, altai, "0/1"), (H0 + 30, altai, "1/1"), (H0 + 30, deni, "1/1"),
        (H0 + 40, altai, "1/1"), (H0 + 40, deni, "1/1"), (MISMATCH + SHIFT, deni, "0/1"),
        (H0 + 100, deni, "1/1"), (H0 + 405, altai, "0/1"),
    ]  # fmt: skip
    for pos, who, gt in planted:
        who[pos] = gt
    for name, gts in (("Altai", altai), ("Denisova", deni)):
        lines = []
        for pos in range(FIRST, LAST + 1):
            gt = gts.get(pos, "0/0")
            alt = chimp[pos] if pos == H0 + 40 else (o(ref19(pos)) if gt != "0/0" else ".")
            lines.append(row(pos, ref19(pos), alt, sample=f"{gt}:20:60"))
        write_gz(
            os.path.join(d, "raw", "mpi-eva", "VCF", name, "chr1_mq25_mapab100.vcf.gz"),
            ta_header() + "\n".join(lines) + "\n",
        )
    people = os.path.join(d, "raw", "1000genomes", "phase3")
    p50 = H0 + 50
    write_gz(
        os.path.join(people, "ALL.chr1.phase3_test.genotypes.vcf.gz"),
        "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n"
        f"1\t{p50}\t.\t{ref19(p50)}\t{o(ref19(p50))}\t100\tPASS\tAC=1;AN=4\tGT\t0|1\t0|0\n"
        f"1\t{p50 + 1}\t.\t{ref19(p50 + 1)}T\t{ref19(p50 + 1)}\t100\tPASS\tAC=2;AN=4\tGT\t0|1\t0|1\n",
    )
    with open(os.path.join(people, "20141020.strict_mask.whole_genome.bed"), "w") as f:
        f.write(
            f"chr1\t{FIRST - 1}\t{OFF_MASK[0] - 1}\tstrict\n"
            f"chr1\t{OFF_MASK[-1]}\t{LAST + 100}\tstrict\nchr2\t0\t10\tstrict\n"
        )
    with open(os.path.join(people, "integrated_call_samples_v3.20130502.ALL.panel"), "w") as f:
        f.write("sample\tpop\tsuper_pop\tgender\nP1\tYRI\tAFR\tfemale\nP2\tGBR\tEUR\tmale\n")
    human = "".join(ref19(p) for p in range(FIRST, LAST + 1))
    chimp_letters = "".join(chimp[p] for p in range(FIRST, LAST + 1))
    write_gz(
        os.path.join(d, "raw", "ucsc", "hg19.panTro6", "hg19.panTro6.net.axt.gz"),
        f"##matrix=test\n0 chr1 {FIRST} {LAST} chr1 1 {LAST - FIRST + 1} + 100\n{human}\n{chimp_letters}\n\n",
    )
    build = os.path.join(d, "build", "v0")
    os.makedirs(os.path.join(build, "archaic", "Altai"))
    with open(os.path.join(build, "archaic", "Altai", "index.json"), "w") as f:
        json.dump({"genes": ["TST"]}, f)
    with open(os.path.join(build, "archaic", "Altai", "TST.json"), "w") as f:
        json.dump({"chrom": "1", "start": GS, "end": GE, "hg19_shift": SHIFT}, f)
    for sub in ("genes", "seq"):
        os.makedirs(os.path.join(build, "human", sub))
    with open(os.path.join(build, "human", "genes", "1.json"), "w") as f:
        json.dump([{"n": "TST", "s": GS, "e": GE, "tx": {"cds": CDS}}], f)
    seq = list(SEQ)
    seq[MISMATCH] = other(seq[MISMATCH])
    with open(os.path.join(build, "human", "seq", "1.seq"), "w") as f:
        f.write("".join(seq).lower())


def ta_header():
    return "##fileformat=VCFv4.1\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tsample\n"


def three(d):
    """The four genomes of one made-up stretch of chromosome 1, through `evo build three`."""
    write_inputs(d)
    evo(d, "build", "three", "--chroms", "1")
    # the archaic genes and the human annotation are this step's input, not its output
    for sub in ("archaic", "human"):
        shutil.rmtree(os.path.join(d, "build", "v0", sub))


STEPS = [genome, archaic_genes, relatives, synteny, structures, matches, three]


def main(out):
    for step in STEPS:
        with tempfile.TemporaryDirectory() as d, contextlib.redirect_stdout(io.StringIO()):
            os.environ["EVOGENOME_DATA_DIR"] = d  # the pipeline scripts read it when they start
            step(d)
            shutil.copytree(os.path.join(d, "build"), os.path.join(out, "build"), dirs_exist_ok=True)
    letters(out)


def letters(out):
    """The two-bit letters the site reads, packed from every .seq under out by `evo build letters`."""
    evo(out, "build", "letters")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
