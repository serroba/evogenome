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
import io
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
import test_build_small as tsm  # noqa: E402
import test_build_structures as tst  # noqa: E402
import test_build_three as tth  # noqa: E402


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
    tsm.run_main(os.path.join(ROOT, "pipeline", "build_relatives.py"), c)
    store = os.path.join(d, "build", "v0", "archaic", "archaic.zarr")
    if not os.path.exists(EVO):
        sys.exit(f"missing {EVO}: cargo build --release --manifest-path rust/Cargo.toml")
    subprocess.run(
        [EVO, "zarr", "archaic", c, store, "--individuals", "Altai,Denisova", "--window", "1000000"],
        check=True,
        stdout=subprocess.DEVNULL,
    )


def synteny(d):
    path = os.path.join(d, "a.net.axt.gz")
    with gzip.open(path, "wt") as f:
        f.write(tsm.AXT)
    tsm.run_main(os.path.join(ROOT, "pipeline", "build_synteny.py"), path)


def structures(d):
    os.makedirs(os.path.join(d, "raw", "pdb"))
    for pdb_id, text in (("2HHB", tst.pdb_text()), ("2HBS", tst.pdb_text(turn=tst.turn_x))):
        with open(os.path.join(d, "raw", "pdb", f"{pdb_id}.pdb"), "w") as f:
            f.write(text)
    s = tst.fresh("build_structures", d)
    s.build("2HHB")
    s.build("2HBS", onto="2HHB")


def matches(d):
    """The tiny genomes again, then their matched genes. Their proteins are far too short for `evo match` to
    pair, so a stand-in for its output pairs the first protein of each: the rest is the real step."""
    genome(d)
    m = tsm.fresh("build_matches", d)
    m.MIN_LENGTH = 1
    first = {}
    for slug in ("bonobo", "human"):
        m.write_proteins(slug)
        with open(m.proteins_path(slug)) as f:
            first[slug] = f.readline()[1:].strip()
    os.makedirs(os.path.join(m.OUT, "raw"))
    with open(os.path.join(m.OUT, "raw", "bonobo__human.tsv"), "w") as f:
        f.write(
            "\t".join([first["bonobo"], first["human"], "99.5", "40", "45", "50", "0", "50", "50", "0", "50", "52"])
            + "\n"
        )
    with mock.patch.object(sys, "argv", ["build_matches.py"]):
        m.main()


def three(d):
    """The four genomes of one made-up stretch of chromosome 1, through `evo chimp`, `evo three` and the summary."""
    tth.write_inputs(d)
    m = ta.fresh("build_three", d)
    with mock.patch.object(m, "CHROMS", ["1"]), mock.patch.object(sys, "argv", ["build_three.py"]):
        m.main()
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


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
