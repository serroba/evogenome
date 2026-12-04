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


if __name__ == "__main__":
    unittest.main()
