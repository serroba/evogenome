"""build_three.py reads the archaic genomes' compact copies, made by `evo build calls`, and gets the same answer.

Runs the real evo (rust/target/release/evo; scripts/check builds it first) on the made-up stretch of chromosome 1
of test_build_three.py. No network, no real data. Goes when build_three moves to Rust.
"""

import hashlib
import json
import os
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from io import StringIO
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
EVO = os.path.join(ROOT, "rust", "target", "release", "evo")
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
        f.write(f"1\t{len(seq)}\t52\t60\t61\nGL000192.1\t4\t0\t4\t5\n")
        f.write("".join(f"{c}\t0\t0\t60\t61\n" for c in [*range(2, 23), "X"]))  # empty: none of their letters


def build_calls(data_dir, *args):
    """Runs `evo build calls` on chromosome 1's data; returns what it printed."""
    env = dict(os.environ, EVOGENOME_DATA_DIR=data_dir)
    done = subprocess.run([EVO, "build", "calls", "--jobs", "2", *args], env=env, capture_output=True, text=True)
    if done.returncode:
        raise AssertionError(done.stderr)
    return done.stdout


@unittest.skipUnless(os.path.exists(EVO), "needs the evo binary")
class FromCopies(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.d = self.tmp.name
        t3.write_inputs(self.d)
        write_fasta(self.d)
        self.three = ta.fresh("build_three", self.d)
        self.chroms = mock.patch.object(self.three, "CHROMS", ["1", "X"])
        self.chroms.start()

    def tearDown(self):
        self.chroms.stop()
        self.tmp.cleanup()

    def genome(self):
        with mock.patch.object(sys, "argv", ["build_three.py", "--force"]), redirect_stdout(StringIO()):
            self.three.main()
        with open(os.path.join(self.three.OUT, "genome.json")) as f:
            return json.load(f)

    def test_compact_copies_give_the_same_answer_as_the_vcfs(self):
        from_vcf = self.genome()
        log = build_calls(self.d)
        self.assertIn("== 2 compact copies made", log)
        copy = os.path.join(self.three.CALLS, "Altai", "1.calls")
        self.assertEqual(self.three.inputs_of("1")[0], copy)
        from_copies = self.genome()
        for key in ("compared", "skipped", "patterns", "groups", "differ_per_1000", "chromosomes", "genes"):
            self.assertEqual(from_copies[key], from_vcf[key], key)
        inputs = {i["file"]: i for i in from_copies["provenance"]["inputs"]}
        with open(copy, "rb") as f:
            self.assertEqual(inputs["build/v0/calls/Altai/1.calls"]["md5"], hashlib.md5(f.read()).hexdigest())
        self.assertIn("raw/mpi-eva/VCF/Altai/chr1_mq25_mapab100.vcf.gz", inputs, "and the VCF it was made from")


if __name__ == "__main__":
    unittest.main()
