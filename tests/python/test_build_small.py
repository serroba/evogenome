"""Tests for the small pipeline scripts' command lines: build_synteny.py and build_relatives.py.

Run: python3 -I -m unittest discover -s tests/python
"""

import contextlib
import gzip
import importlib
import io
import json
import os
import runpy
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PIPELINE = os.path.join(ROOT, "pipeline")
sys.path.insert(0, PIPELINE)

AXT = """##matrix=axtChain 16 90,-330
##gapPenalties=axtChain O=400 E=30
0 chr2 999001 1001000 chr2A 5 2004 + 1000
ACGT
ACGT

1 chr2 1500001 1500500 chr2B 1 500 - 100
ACGT
ACGT

2 chr1 1 3000000 chr1 1 3000000 + 5000
ACGT
ACGT

3 chrX 10 20 chrM 1 10 + 1
ACGT
ACGT

4 chr6_cox_hap2 1 50 chr6 1 50 + 1
ACGT
ACGT
"""


def fresh(module, data_dir):
    """Import a pipeline module with EVOGENOME_DATA_DIR pointing at data_dir (it is read at import)."""
    os.environ["EVOGENOME_DATA_DIR"] = data_dir
    sys.modules.pop(module, None)
    return importlib.import_module(module)


def run_main(script, *args):
    """Run a pipeline script as `python3 script args`, returning what it printed."""
    argv = sys.argv
    sys.argv = [script, *args]
    try:
        with contextlib.redirect_stdout(io.StringIO()) as out:
            runpy.run_path(script, run_name="__main__")
    finally:
        sys.argv = argv
    return out.getvalue()


class Synteny(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        os.environ["EVOGENOME_DATA_DIR"] = self.tmp.name

    def check(self, out):
        self.assertEqual(out["window"], 1_000_000)
        self.assertEqual((out["human"], out["chimp"]), ("hg19/GRCh37", "panTro6 (Clint_PTRv2)"))
        self.assertIn("hg19.panTro6", out["source"])
        c = out["chromosomes"]
        self.assertEqual(sorted(c), ["1", "2"], "chrX matched only mitochondria; haplotype pieces are skipped")
        self.assertEqual(c["2"]["bins"], [[["2A", 1000]], [["2A", 1000], ["2B", 500]]])
        self.assertEqual(c["2"]["totals"], {"2A": 2000, "2B": 500})
        self.assertEqual(c["1"]["windows"], 3)
        self.assertEqual(c["1"]["bins"], [[["1", 1_000_000]]] * 3)

    def test_main_reads_a_gzipped_alignment(self):
        path = os.path.join(self.tmp.name, "a.net.axt.gz")
        with gzip.open(path, "wt") as f:
            f.write(AXT)
        printed = run_main(os.path.join(PIPELINE, "build_synteny.py"), path)
        dest = os.path.join(self.tmp.name, "build", "v0", "chimp", "synteny.json")
        self.assertIn("2 human chromosomes", printed)
        with open(dest) as f:
            self.check(json.load(f))

    def test_main_reads_a_plain_alignment_too(self):
        path = os.path.join(self.tmp.name, "a.net.axt")
        with open(path, "w") as f:
            f.write(AXT)
        s = fresh("build_synteny", self.tmp.name)
        with contextlib.redirect_stdout(io.StringIO()):
            s.main(path)
        with open(os.path.join(self.tmp.name, "build", "v0", "chimp", "synteny.json")) as f:
            self.check(json.load(f))

    def test_without_one_argument_it_prints_its_usage(self):
        with self.assertRaises(SystemExit) as e:
            run_main(os.path.join(PIPELINE, "build_synteny.py"))
        self.assertIn("Usage:", str(e.exception.code))


class Relatives(unittest.TestCase):
    def test_command_line_skips_pairs_with_nothing_compared(self):
        with tempfile.TemporaryDirectory() as tmp:
            counts = os.path.join(tmp, "counts")
            os.makedirs(os.path.join(counts, "Altai"))
            os.makedirs(os.path.join(counts, "Altai_vs_Denisova"))  # downloaded nothing yet
            os.makedirs(os.path.join(counts, "Altai_vs_Vindija33.19"))
            with open(os.path.join(counts, "Altai", "21.tsv"), "w") as f:
                f.write("21\t9\t1000\t4\t1\n")
            with open(os.path.join(counts, "Altai_vs_Vindija33.19", "21.tsv"), "w") as f:
                f.write("21\t9\t0\t0\t0\t0\t0\t0\n")  # a file, but no sites compared
            os.makedirs(os.path.join(tmp, "build", "v0", "archaic"))
            os.environ["EVOGENOME_DATA_DIR"] = tmp
            printed = run_main(os.path.join(PIPELINE, "build_relatives.py"), counts)
            with open(os.path.join(tmp, "build", "v0", "archaic", "genome.json")) as f:
                out = json.load(f)
        self.assertEqual(out["pairs"], {})
        self.assertEqual(list(out["individuals"]), ["Altai"])
        self.assertIn("Altai: 1 chromosomes, 1,000 confident letters", printed)


if __name__ == "__main__":
    unittest.main()
