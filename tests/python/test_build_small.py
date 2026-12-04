"""Tests for the small pipeline scripts' command lines: build_relatives.py.

Run: python3 -I -m unittest discover -s tests/python
"""

import contextlib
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
