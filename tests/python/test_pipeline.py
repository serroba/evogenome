"""Unit tests for the Python build pipeline (standard library only).

Run: python3 -I -m unittest discover -s tests/python
"""

import importlib
import json
import math
import os
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "pipeline"))


def fresh(module, data_dir):
    """Import a pipeline module with EVOGENOME_DATA_DIR pointing at data_dir (it is read at import)."""
    os.environ["EVOGENOME_DATA_DIR"] = data_dir
    sys.modules.pop(module, None)
    return importlib.import_module(module)


def read_json(path):
    with open(path) as f:
        return json.load(f)


class GeneticCode(unittest.TestCase):
    def test_hbb_and_sickle(self):
        g = fresh("build_genome", tempfile.gettempdir())
        hbb = "ATGGTGCATCTGACTCCTGAGGAGAAG"
        self.assertEqual(g.translate(hbb, 1), "MVHLTPEEK")
        self.assertEqual(g.translate(hbb[:19] + "T" + hbb[20:], 1)[6], "V")
        self.assertEqual(g.translate("TGA", 2), "W")
        self.assertEqual(g.translate("TGA", 1), "*")

    def test_gff_attributes_are_unescaped(self):
        g = fresh("build_genome", tempfile.gettempdir())
        self.assertEqual(
            g.parse_attrs("ID=gene-HBB;Name=HBB;note=a%3Bb;empty"), {"ID": "gene-HBB", "Name": "HBB", "note": "a;b"}
        )


class SearchIndex(unittest.TestCase):
    def test_files_cover_every_gene_and_word(self):
        g = fresh("build_genome", tempfile.gettempdir())
        g.SEARCH_ROWS, g.SEARCH_POSTINGS = 2, 3
        rows = [
            ["HBB", "11", 5, 9, "hemoglobin subunit beta", "protein_coding"],
            ["hba1", "16", 1, 4, "hemoglobin subunit alpha 1", "protein_coding"],
            ["TP53", "17", 7, 8, "tumor protein p53", "protein_coding"],
            ["BRCA2", "13", 2, 3, "BRCA2 DNA repair associated", "protein_coding"],
            ["HBB", "Y", 0, 1, "", "pseudogene"],
        ]
        files = g.search_index(rows)
        idx = files["index.json"]
        self.assertEqual((idx["genes"], idx["rows"], idx["names"]), (5, 2, ["brca2", "hbb", "tp53"]))
        ordered = [r for i in range(3) for r in files[f"n/{i}.json"]]
        self.assertEqual([r[0] for r in ordered], ["BRCA2", "hba1", "HBB", "HBB", "TP53"])
        entries = [e for i in range(len(idx["words"])) for e in files[f"w/{i}.json"]]
        self.assertEqual([e[0] for e in entries], sorted(e[0] for e in entries))
        self.assertEqual(idx["words"], [files[f"w/{i}.json"][0][0] for i in range(len(idx["words"]))])
        found = dict(entries)
        self.assertEqual(found["hemoglobin"], [1, 2])
        self.assertEqual(found["brca2"], [0])
        self.assertNotIn("1", found)  # single characters are not words
        for word, numbers in entries:
            for k in numbers:
                self.assertIn(word, g.search_words(ordered[k][4]))

    def test_written_to_disk_with_the_index(self):
        g = fresh("build_genome", tempfile.gettempdir())
        with tempfile.TemporaryDirectory() as tmp:
            n = g.write_search(tmp, [["HBB", "11", 5, 9, "hemoglobin subunit beta", "protein_coding"]])
            self.assertEqual(n, 3)
            self.assertEqual(read_json(os.path.join(tmp, "search", "n", "0.json"))[0][0], "HBB")
            self.assertEqual(read_json(os.path.join(tmp, "search", "index.json"))["genes"], 1)


class Superpose(unittest.TestCase):
    def test_recovers_a_known_turn_and_shift(self):
        s = fresh("build_structures", tempfile.gettempdir())
        P = [[1.0, 0.2, 0.0], [0.0, 1.5, 0.3], [-0.7, 0.1, 1.1], [0.4, -0.9, -0.5], [2.0, 1.0, -1.0]]
        a = 0.7
        R = [[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]]
        t = [0.5, -2.0, 3.0]
        Q = [[sum(R[i][j] * p[j] for j in range(3)) + t[i] for i in range(3)] for p in P]
        move, _turn, rmsd = s.superpose(P, Q)
        self.assertLess(rmsd, 1e-6)
        for p, q in zip(P, Q):
            for x, y in zip(move(p), q):
                self.assertAlmostEqual(x, y, places=6)


class Relatives(unittest.TestCase):
    def test_genome_wide_numbers(self):
        with tempfile.TemporaryDirectory() as tmp:
            counts = os.path.join(tmp, "counts")
            for d in ("Altai", "Denisova", "Altai_vs_Denisova"):
                os.makedirs(os.path.join(counts, d))
            with open(os.path.join(counts, "Altai", "21.tsv"), "w") as f:
                f.write("21\t9\t1000\t4\t1\n21\t10\t3000\t2\t2\n")  # 4000 letters, 6 one-copy, 3 both-copy
            with open(os.path.join(counts, "Altai_vs_Denisova", "21.tsv"), "w") as f:
                f.write("21\t9\t2000\t3.0\t4.0\t2.50\t1\t2\n")
            os.makedirs(os.path.join(tmp, "build", "v0", "archaic"))
            r = fresh("build_relatives", tmp)
            with open(os.devnull, "w") as quiet:
                stdout, sys.stdout = sys.stdout, quiet
                try:
                    r.main(counts)
                finally:
                    sys.stdout = stdout
            with open(os.path.join(tmp, "build", "v0", "archaic", "genome.json")) as f:
                out = json.load(f)
        a = out["individuals"]["Altai"]
        self.assertEqual(
            (a["chromosomes_done"], a["confident_letters"], a["one_copy"], a["both_copies"]), (1, 4000, 6, 3)
        )
        self.assertEqual(a["per_1000_vs_reference"], round(1000 * (3 + 6 / 2) / 4000, 3))
        self.assertEqual(a["own_copies_differ_per_1000"], 1.5)
        self.assertNotIn("Denisova", out["individuals"], "an empty folder is not an individual")
        p = out["pairs"]["Altai_vs_Denisova"]
        self.assertEqual(
            p["per_1000"], {"Altai_vs_reference": 1.5, "Denisova_vs_reference": 2.0, "Altai_vs_Denisova": 1.25}
        )
        self.assertEqual(p["own_copies_differ_per_1000"], {"Altai": 0.5, "Denisova": 1.0})


class Synteny(unittest.TestCase):
    def test_blocks_are_split_at_window_edges(self):
        s = fresh("build_synteny", tempfile.gettempdir())
        lines = [
            "##matrix=axtChain 16 90,-330",
            "0 chr2 999001 1001000 chr2A 5 2004 + 1000",  # 2,000 letters across the first window edge
            "ACGT",
            "ACGT",
            "",
            "1 chr2 1500001 1500500 chr2B 1 500 - 100",
            "2 chr2_gl000201_random 1 50 chr2B 1 50 + 1",  # unplaced pieces are ignored
            "3 chr1 1 10 chrUn_NW_1 1 10 + 1",
        ]
        t = s.tally(lines)
        self.assertEqual(t, {"2": {0: {"2A": 1000}, 1: {"2A": 1000, "2B": 500}}})
        out = s.summarise(t)["2"]
        self.assertEqual(out["windows"], 2)
        self.assertEqual(out["bins"], [[["2A", 1000]], [["2A", 1000], ["2B", 500]]])
        self.assertEqual(out["totals"], {"2A": 2000, "2B": 500})


if __name__ == "__main__":
    unittest.main()
