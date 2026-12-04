"""Tests for pipeline/build_calls.py: compact copies of the archaic genomes, and build_three.py reading them.

Runs the real `evo reference`, `evo compact` and `evo three` (rust/target/release/evo; scripts/check builds it
first) on the made-up stretch of chromosome 1 of test_build_three.py. No network, no real data.
"""

import csv
import json
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from io import StringIO
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "pipeline"))
sys.path.insert(0, os.path.join(ROOT, "tests", "python"))

import test_build_archaic as ta  # noqa: E402
import test_build_three as t3  # noqa: E402


def write_fasta(d):
    """The GRCh37 reference of chromosome 1 up to just past the planted stretch, and a piece the step leaves out."""
    seq = "".join(t3.ref19(p) for p in range(1, t3.LAST + 10)).lower()
    lines = "\n".join(seq[i : i + 60] for i in range(0, len(seq), 60))
    fasta = os.path.join(d, "raw", "1000genomes", "GRCh37", "human_g1k_v37.fasta.gz")
    t3.write_gz(fasta, f">1 dna:chromosome chromosome:GRCh37:1:1:249250621:1\n{lines}\n>GL000192.1\nACGT\n")
    with open(fasta, "ab") as f:
        f.write(b"\0" * 16)  # like the real file: bytes after the end that gzip warns about
    with open(fasta[: -len(".gz")] + ".fai", "w") as f:
        f.write(f"1\t{len(seq)}\t52\t60\t61\nX\t3\t0\t60\t61\nGL000192.1\t4\t0\t4\t5\n")


def run(module, script, *args):
    with mock.patch.object(sys, "argv", [script, *args]), redirect_stdout(StringIO()) as out:
        module.main()
    return out.getvalue()


@unittest.skipUnless(os.path.exists(os.path.join(ROOT, "rust", "target", "release", "evo")), "needs the evo binary")
class EndToEnd(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.d = self.tmp.name
        t3.write_inputs(self.d)
        write_fasta(self.d)
        self.three = ta.fresh("build_three", self.d)
        self.calls = ta.fresh("build_calls", self.d)
        self.patches = [
            mock.patch.object(self.three, "CHROMS", ["1", "X"]),
            mock.patch.object(self.calls, "CHROMS", ["1"]),
        ]
        for p in self.patches:
            p.start()

    def tearDown(self):
        for p in self.patches:
            p.stop()
        self.tmp.cleanup()

    def genome(self):
        with open(os.path.join(self.three.OUT, "genome.json")) as f:
            return json.load(f)

    def test_compact_copies_give_the_same_answer_as_the_vcfs(self):
        run(self.three, "build_three.py")
        from_vcf = self.genome()

        log = run(self.calls, "build_calls.py", "--jobs", "2")
        self.assertIn("== reference letters", log)
        self.assertIn("Altai chromosome 1: 416 rows, 0 reference mismatches", log)
        self.assertIn("2 compact copies made", log)
        self.assertTrue(os.path.exists(os.path.join(self.calls.REFERENCE, "1.bin")))
        self.assertFalse(os.path.exists(os.path.join(self.calls.REFERENCE, "GL000192.1.bin")))
        copy = self.calls.calls_of("Denisova", "1")
        with open(copy, "rb") as f:
            self.assertEqual(f.read(10), b"EVOCALL1\x011")
        with open(os.path.join(self.calls.CALLS, "Denisova", "manifest.tsv"), newline="") as f:
            [row] = list(csv.DictReader(f, delimiter="\t"))
        self.assertEqual(
            (row["file"], row["bytes"], row["md5"]), ("1.calls", str(os.path.getsize(copy)), self.calls.md5(copy))
        )
        self.assertEqual(row["made_from"], "raw/mpi-eva/VCF/Denisova/chr1_mq25_mapab100.vcf.gz")
        self.assertEqual(run(self.calls, "build_calls.py").strip().splitlines()[-1][9:], "== 0 compact copies made")

        self.assertEqual(self.three.inputs_of("1")[0], self.calls.calls_of("Altai", "1"))
        run(self.three, "build_three.py", "--force")
        from_copies = self.genome()
        for key in ("compared", "skipped", "patterns", "groups", "differ_per_1000", "chromosomes", "genes"):
            self.assertEqual(from_copies[key], from_vcf[key], key)
        files = {i["file"] for i in from_copies["provenance"]["inputs"]}
        self.assertIn("build/v0/calls/Altai/1.calls", files)
        self.assertIn("raw/mpi-eva/VCF/Altai/chr1_mq25_mapab100.vcf.gz", files, "and the VCF it was made from")

        # --force makes them again, and the manifest keeps one row per copy
        run(self.calls, "build_calls.py", "--force", "--who", "Altai")
        with open(os.path.join(self.calls.CALLS, "Altai", "manifest.tsv"), newline="") as f:
            self.assertEqual(len(list(csv.DictReader(f, delimiter="\t"))), 1)

    def test_failures_stop_the_step(self):
        with mock.patch.object(self.calls, "EVO", os.path.join(self.d, "no-evo")), self.assertRaises(SystemExit):
            run(self.calls, "build_calls.py")
        with open(self.calls.FASTA, "wb") as f:
            f.write(b"not gzip")
        with self.assertRaises(SystemExit) as e:
            run(self.calls, "build_calls.py")
        self.assertIn("gzip -dc", str(e.exception))
        write_fasta(self.d)
        with open(self.calls.FASTA[: -len(".gz")] + ".fai", "w") as f:
            f.write("1\t5\t0\t60\t61\n")
        with self.assertRaises(SystemExit) as e:
            run(self.calls, "build_calls.py")
        self.assertIn("but the FASTA index says 5", str(e.exception))
        write_fasta(self.d)
        empty = self.calls.vcf_of("Altai", "1")
        t3.write_gz(empty, t3.ta_header())
        with self.assertRaises(SystemExit) as e:
            run(self.calls, "build_calls.py", "--who", "Altai")
        self.assertIn("holds no rows", str(e.exception))


if __name__ == "__main__":
    unittest.main()
