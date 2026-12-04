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
import shutil
import subprocess
import sys
import tempfile
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "tests", "python"))
sys.path.insert(0, os.path.join(ROOT, "pipeline"))
EVO = os.path.join(ROOT, "rust", "target", "release", "evo")

import test_build_archaic as ta  # noqa: E402
import test_build_genome as tg  # noqa: E402


def genome(d):
    g = tg.fresh("build_genome", d)
    raw = os.path.join(d, "raw")
    tg.write_assembly(
        raw,
        g.ORGANISMS["human"]["dir"],
        tg.REPORT,
        [("NC_1", tg.CHR1), ("NT_1", "AAAAA"), ("NC_M", tg.MT), ("NC_E", tg.ECOLI), ("NC_P", tg.PLASMID)],
        tg.HUMAN_GFF,
        tg.HUMAN_PROTEINS,
    )
    tg.write_assembly(
        raw,
        g.ORGANISMS["bonobo"]["dir"],
        tg.BONOBO_REPORT,
        [("NC_B1", tg.BONOBO_SEQ)],
        tg.BONOBO_GFF,
        {"XP_B1.1": "MAWPP", "XP_B2.1": "MAW"},
    )
    g.build("human")
    g.build("bonobo")


def archaic_genes(d):
    m = ta.fresh("build_archaic", d)
    os.makedirs(os.path.join(d, "build", "v0", "human", "genes"))
    os.makedirs(os.path.join(d, "build", "v0", "human", "seq"))
    with open(os.path.join(d, "build", "v0", "human", "genes", "1.json"), "w") as f:
        f.write('[{"n": "TST", "s": %d, "e": %d, "st": -1, "tx": {"cds": %s}}]' % (ta.GS, ta.GE, ta.CDS))
    with open(os.path.join(d, "build", "v0", "human", "seq", "1.seq"), "w") as f:
        f.write(ta.SEQ)
    with open(os.path.join(d, "build", "v0", "human", "meta.json"), "w") as f:
        f.write("{}")
    b = ta.REF38[1105 - ta.GS]
    rows = [ta.row(p + ta.SHIFT, ta.REF38[p - ta.GS]) for p in range(ta.GS, ta.GE)]
    rows[1105 - ta.GS] = ta.row(1105 + ta.SHIFT, b, ta.other(b), sample="0/1:9:50")
    for who in ("Altai", "Denisova"):
        vcf = os.path.join(d, "raw", "mpi-eva", "VCF", who)
        os.makedirs(vcf)
        ta.write_vcf(os.path.join(vcf, "chr1_mq25_mapab100.vcf.gz"), rows)
        with mock.patch.dict(m.GENES, {"TST": ("1", ta.H0 - 1, ta.H0 + 400)}, clear=True):
            with mock.patch.object(sys, "argv", ["build_archaic.py", who]):
                m.main()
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
GS, GE, H0, SHIFT, CDS, SEQ, REF38 = ta.GS, ta.GE, ta.H0, ta.SHIFT, ta.CDS, ta.SEQ, ta.REF38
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
    o = ta.other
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
            lines.append(ta.row(pos, ref19(pos), alt, sample=f"{gt}:20:60"))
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
    other = "".join(chimp[p] for p in range(FIRST, LAST + 1))
    write_gz(
        os.path.join(d, "raw", "ucsc", "hg19.panTro6", "hg19.panTro6.net.axt.gz"),
        f"##matrix=test\n0 chr1 {FIRST} {LAST} chr1 1 {LAST - FIRST + 1} + 100\n{human}\n{other}\n\n",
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
    seq[MISMATCH] = ta.other(seq[MISMATCH])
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
