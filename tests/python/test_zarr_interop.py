"""Our Zarr stores must be readable by the reference implementation, zarr-python, not just by our own reader.

Needs zarr-python (Python 3.12+) and the release `evo` binary; skipped when zarr is not installed.
scripts/check runs it under `uv run --with zarr==<version>`.
"""

import os
import random
import subprocess
import tempfile
import unittest

try:
    import numpy as np
    import zarr
except ImportError:  # the plain-Python test run skips this file
    zarr = None

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
EVO = os.path.join(ROOT, "rust", "target", "release", "evo")


@unittest.skipIf(zarr is None, "zarr-python is not installed")
class ZarrPythonReadsOurStores(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        if not os.path.exists(EVO):
            raise unittest.SkipTest(f"missing {EVO}: build it first")
        cls.tmp = tempfile.TemporaryDirectory()
        rnd = random.Random(7)
        cls.counts = {}
        for who, chroms in {"A": {"21": 4813, "X": 1500}, "B": {"21": 4700}}.items():
            os.makedirs(os.path.join(cls.tmp.name, "counts", who))
            for c, n in chroms.items():
                rows = [[rnd.randrange(10000), rnd.randrange(9), rnd.randrange(15)] for _ in range(n)]
                cls.counts[(who, c)] = rows
                with open(os.path.join(cls.tmp.name, "counts", who, f"{c}.tsv"), "w") as f:
                    f.writelines(f"{c}\t{k}\t{v[0]}\t{v[1]}\t{v[2]}\n" for k, v in enumerate(rows))
        cls.store = os.path.join(cls.tmp.name, "s.zarr")
        subprocess.run(
            [EVO, "zarr", "archaic", os.path.join(cls.tmp.name, "counts"), cls.store, "--individuals", "A,B"]
            + ["--window", "10000"],
            check=True,
            capture_output=True,
        )
        cls.root = zarr.open_group(cls.store, mode="r")

    @classmethod
    def tearDownClass(cls):
        cls.tmp.cleanup()

    def test_metadata(self):
        g = self.root.attrs["evogenome"]
        self.assertEqual(g["individuals"], ["A", "B"])
        self.assertEqual([lv["window"] for lv in g["levels"]], [10_000, 100_000, 1_000_000, 10_000_000])
        a = self.root["21/0"]
        self.assertEqual(a.dtype, np.uint32)
        self.assertEqual(a.shape, (2, 4813, 3))
        self.assertEqual(a.shards, (2, 5120, 3))
        self.assertEqual(a.chunks, (1, 1024, 3))

    def test_every_value_at_every_level(self):
        for c in ("21", "X"):
            for level, factor in enumerate((1, 10, 100, 1000)):
                data = self.root[f"{c}/{level}"][:]
                for i, who in enumerate(("A", "B")):
                    rows = np.array(self.counts.get((who, c), []), dtype=np.uint64).reshape(-1, 3)
                    n = data.shape[1]
                    want = np.zeros((n * factor, 3), np.uint64)
                    want[: len(rows)] = rows
                    want = want.reshape(n, factor, 3).sum(axis=1)
                    np.testing.assert_array_equal(data[i], want, err_msg=f"{who} chr{c} level {level}")

    def test_partial_read_across_chunks(self):
        a = self.root["21/0"]
        np.testing.assert_array_equal(a[1, 1020:1030, 1:], np.array(self.counts[("B", "21")][1020:1030])[:, 1:])


if __name__ == "__main__":
    unittest.main()
