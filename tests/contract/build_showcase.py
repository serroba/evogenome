#!/usr/bin/env python3
"""The browser test's data: the contract fixtures, plus what the chapters need to show everything they can.

  python3 -I tests/contract/build_showcase.py OUT

Starts from tests/contract/build_fixtures.py, then, still with the real pipeline steps where there is one:

- a made-up human assembly built by build_genome.py: the tiny chromosome 1 of the fixtures, the genes the
  chapters name (FOXP2, APOE, SLC24A5, MC1R, and HBB with GAG at codon 7 for the sickle-cell story), one of them
  on the minus strand, and a 4-million-letter chromosome crowded with 80 genes for the gene-density view;
- the Altai Neandertal and the Denisovan for those genes, built by build_archaic.py from made-up VCFs: one
  shared change, one change in one copy only, and a Denisovan FOXP2 too patchy to read;
- the archaic Zarr store again, by `evo zarr archaic`, at 100,000-letter windows, so one chromosome can be
  shown close up;
- a chimpanzee alignment in which 2B leads the second window, so the chromosome 2 picture labels both parts.

One file is made by hand: the 240 letters around the chromosome 2 join, 113.6 million letters into a sparse
file (the gaps take no disk), because the relatives chapter reads exactly those. The browser test checks the
JSON here against the site's schemas, as the contract test does for the fixtures. Made-up data only.
"""

import contextlib
import gzip
import io
import os
import random
import shutil
import subprocess
import sys
import tempfile
from unittest import mock

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import build_fixtures as bf  # noqa: E402
import build_genome as bg  # noqa: E402  (only its pure translate())

ta, tg, tsm = bf.ta, bf.tg, bf.tsm
JOIN = 113_602_928  # web/src/relatives.ts: the first letter after the chromosome 2 join, from 0
CHR2_LENGTH = 242_193_529
SHIFT = 10_000  # made-up hg19 position = GRCh38 position + SHIFT
rng = random.Random(7)
STOPS = {"TAA", "TAG", "TGA"}
SENSE = [a + b + c for a in "ACGT" for b in "ACGT" for c in "ACGT" if a + b + c not in STOPS]


def orf(codons, fixed=None):
    """A coding sequence: ATG, `codons - 2` random sense codons, TAA. `fixed` sets codons by 1-based number."""
    body = ["ATG"] + [rng.choice(SENSE) for _ in range(codons - 2)] + ["TAA"]
    for k, c in (fixed or {}).items():
        body[k - 1] = c
    return "".join(body)


def protein(cds):
    """NCBI's protein for a coding sequence: the translation, without the stop."""
    return bg.translate(cds, 1).rstrip("*")


def revcomp(s):
    return s[::-1].translate(str.maketrans("ACGT", "TGCA"))


# name: (chromosome, codons, strand, fixed codons); each gene sits alone on a small chromosome
GENES = {
    "FOXP2": ("7", 330, "+", {}),
    "APOE": ("19", 160, "-", {}),
    "SLC24A5": ("15", 130, "+", {}),
    "MC1R": ("16", 290, "+", {}),
    "HBB": ("11", 40, "+", {7: "GAG"}),
}
PAD = 300  # letters before and after each gene


def assembly():
    """Report lines, FASTA records, GFF lines and proteins for the added chromosomes; and where each gene is."""
    report, records, gff, proteins, where = [], [], [], {}, {}
    for i, (name, (chrom, codons, strand, fixed)) in enumerate(GENES.items()):
        cds = orf(codons, fixed)
        left = "".join(rng.choice("ACGT") for _ in range(PAD))
        right = "".join(rng.choice("ACGT") for _ in range(PAD))
        seq = left + (cds if strand == "+" else revcomp(cds)) + right
        acc, s, e = f"NC_S{i}", PAD, PAD + len(cds)
        report.append(
            f"{chrom}\tassembled-molecule\t{chrom}\tChromosome\tCMS{i}\t=\t{acc}\tPrimary\t{len(seq)}\tchr{chrom}"
        )
        records.append((acc, seq))
        gid, rid, pid = f"gene-S{i}", f"rna-S{i}", f"NP_S{i}.1"
        gff += [
            # the gene and its transcript run 40 letters past the coding part at each end
            tg.gff_line(
                acc,
                "gene",
                s - 40,
                e + 40,
                strand,
                f"ID={gid};Name={name};gene_biotype=protein_coding;description={name} protein",
            ),
            tg.gff_line(
                acc, "mRNA", s - 40, e + 40, strand, f"ID={rid};Parent={gid};transcript_id=NM_S{i}.1;tag=MANE Select"
            ),
            tg.gff_line(acc, "exon", s - 40, e + 40, strand, f"ID=exon-S{i};Parent={rid}"),
            tg.gff_line(acc, "CDS", s, e, strand, f"ID=cds-S{i};Parent={rid};protein_id={pid}"),
        ]
        proteins[pid] = protein(cds)
        where[name] = (chrom, s, e, seq)
    # chromosome 3: 4 million letters and 80 short genes, for the gene-density view of a crowded chromosome
    n = 4_000_000
    letters = rng.choices("ACGT", k=n)
    for k in range(80):
        s = 20_000 + k * 49_000
        cds = orf(20)
        letters[s : s + len(cds)] = cds
        gid, pid = f"gene-C{k}", f"NP_C{k}.1"
        gff += [
            tg.gff_line("NC_S3C", "gene", s, s + len(cds), "+", f"ID={gid};Name=CROWD{k};gene_biotype=protein_coding"),
            tg.gff_line("NC_S3C", "CDS", s, s + len(cds), "+", f"ID=cds-C{k};Parent={gid};protein_id={pid}"),
        ]
        proteins[pid] = protein(cds)
    report.append(f"3\tassembled-molecule\t3\tChromosome\tCMS3C\t=\tNC_S3C\tPrimary\t{n}\tchr3")
    records.append(("NC_S3C", "".join(letters)))
    return report, records, gff, proteins, where


def human(d):
    """The human genome of the fixtures with the chapters' genes added, and archaic calls for those genes."""
    g = tg.fresh("build_genome", d)
    report, records, gff, proteins, where = assembly()
    tg.write_assembly(
        os.path.join(d, "raw"),
        g.ORGANISMS["human"]["dir"],
        tg.REPORT + "\n".join(report) + "\n",
        [("NC_1", tg.CHR1), ("NT_1", "AAAAA"), ("NC_M", tg.MT), ("NC_E", tg.ECOLI), ("NC_P", tg.PLASMID)] + records,
        tg.HUMAN_GFF + "\n" + "\n".join(gff),
        dict(tg.HUMAN_PROTEINS, **proteins),
    )
    g.build("human")

    m = ta.fresh("build_archaic", d)
    patch = {name: (chrom, s - 1 + SHIFT - 20, e + SHIFT + 20) for name, (chrom, s, e, _) in where.items()}
    for who in ("Altai", "Denisova"):
        vcf_dir = os.path.join(d, "raw", "mpi-eva", "VCF", who)
        os.makedirs(vcf_dir)
        for name, (chrom, s, _e, seq) in where.items():
            rows = []
            for p in range(len(seq)):
                ref, row = seq[p], None
                if name == "FOXP2" and who == "Denisova" and s + 300 <= p < s + 600:
                    continue  # a third of the coding part unreadable in this individual
                if p == s + 12:  # codon 5: both copies changed, in both individuals
                    row = ta.row(p + SHIFT + 1, ref, ta.other(ref), sample="1/1:30:99")
                elif p == s + 22 and who == "Altai":  # codon 8: one copy changed
                    row = ta.row(p + SHIFT + 1, ref, ta.other(ref), sample="0/1:20:60")
                elif p == s - 20:  # in the gene, outside the coding part
                    row = ta.row(p + SHIFT + 1, ref, ta.other(ref), sample="1/1:30:99")
                rows.append(row or ta.row(p + SHIFT + 1, ref))
            ta.write_vcf(os.path.join(vcf_dir, f"chr{chrom}_mq25_mapab100.vcf.gz"), rows)
        with mock.patch.dict(m.GENES, patch, clear=True), mock.patch.object(sys, "argv", ["build_archaic.py", who]):
            m.main()


def store(d):
    """The archaic store at 100,000-letter windows: 300 windows of chromosome 21 (30 million letters)."""
    c = os.path.join(d, "counts")
    for who, seed in (("Altai", 1), ("Denisova", 2)):
        os.makedirs(os.path.join(c, who))
        r = random.Random(seed)
        with open(os.path.join(c, who, "21.tsv"), "w") as f:
            f.writelines(
                f"21\t{k}\t{50_000 + r.randrange(40_000)}\t{r.randrange(60)}\t{r.randrange(40)}\n" for k in range(300)
            )
    out = os.path.join(d, "build", "v0", "archaic", "archaic.zarr")
    subprocess.run(
        [bf.EVO, "zarr", "archaic", c, out, "--individuals", "Altai,Denisova", "--window", "100000"],
        check=True,
        stdout=subprocess.DEVNULL,
    )


def synteny(d):
    """Human chromosome 2 against chimpanzee 2A then 2B, a million letters each, and chromosome 1 against 1."""
    blocks = [("chr2", 1, 1_000_000, "chr2A"), ("chr2", 1_000_001, 2_000_000, "chr2B"), ("chr1", 1, 3_000_000, "chr1")]
    text = "".join(f"{i} {h} {s} {e} {c} 1 {e - s + 1} + 100\nACGT\nACGT\n\n" for i, (h, s, e, c) in enumerate(blocks))
    path = os.path.join(d, "a.net.axt.gz")
    with gzip.open(path, "wt") as f:
        f.write(text)
    tsm.run_main(os.path.join(bf.ROOT, "pipeline", "build_synteny.py"), path)


def join(out):
    """The 240 letters around the chromosome 2 join, where the ends of two ancestral chromosomes meet head to head."""
    before = "TTAGGG" * 17 + "TTAGCG" + "TTAGGG" + "ACGTAC"  # the end-of-chromosome word, one copy a letter off
    after = "CCCTAA" * 17 + "CCCTTA" + "CCCTAA" + "GATCGA"
    letters = (before + after).encode()
    assert len(letters) == 240
    path = os.path.join(out, "build", "v0", "human", "seq", "2.seq")
    with open(path, "wb") as f:
        f.truncate(CHR2_LENGTH)
        f.seek(JOIN - 120)
        f.write(letters)


def main(out):
    bf.main(out)
    build = os.path.join(out, "build", "v0")
    shutil.rmtree(os.path.join(build, "human"))
    for name in ("Altai", "Denisova", "archaic.zarr"):
        shutil.rmtree(os.path.join(build, "archaic", name))
    for step in (human, store, synteny):
        with tempfile.TemporaryDirectory() as d, contextlib.redirect_stdout(io.StringIO()):
            os.environ["EVOGENOME_DATA_DIR"] = d
            step(d)
            catalog = os.path.join(d, "build", "v0", "catalog.json")
            if os.path.exists(catalog):  # it would list only this step's human; keep the fixtures' full one
                os.remove(catalog)
            shutil.copytree(os.path.join(d, "build"), os.path.join(out, "build"), dirs_exist_ok=True)
    join(out)
    bf.letters(out)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
