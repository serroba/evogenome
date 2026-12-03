"""Tests for pipeline/build_matches.py: proteins out of a built genome, and matched genes for the site.

The end-to-end test runs the real `evo match` (rust/target/release/evo; scripts/check builds it first)
on two tiny made-up genomes whose genes spell related proteins.
"""

import importlib
import json
import os
import random
import sys
import tempfile
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "pipeline"))

CODON = dict(
    A="GCT", R="CGT", N="AAT", D="GAT", C="TGT", Q="CAA", E="GAA", G="GGT", H="CAT", I="ATT",
    L="CTG", K="AAA", M="ATG", F="TTT", P="CCT", S="TCT", T="ACT", W="TGG", Y="TAT", V="GTT",
)  # fmt: skip
PAIR = str.maketrans("ACGT", "TGCA")


def fresh(data_dir):
    """build_matches, and the build_genome it reads BUILD from, imported with EVOGENOME_DATA_DIR = data_dir."""
    os.environ["EVOGENOME_DATA_DIR"] = data_dir
    for m in ("build_genome", "build_matches"):
        sys.modules.pop(m, None)
    return importlib.import_module("build_matches")


def dna(protein):
    return "".join(CODON[a] for a in protein) + "TAA"


def mutate(protein, share, rnd):
    letters = sorted(CODON)
    return "".join(rnd.choice(letters) if i > 0 and rnd.random() < share else a for i, a in enumerate(protein))


def write_genome(build, slug, genes):
    """A one-chromosome genome (plus an empty mitochondrion) holding `genes`: (name, protein, strand) in order.
    Returns {name: (start, end)}."""
    seq, records, where = "CCCCCCCCCC", [], {}
    for name, protein, strand in genes:
        start = len(seq)
        if protein is None:  # a gene that codes for no protein
            seq += "ACGTACGTAC"
            records.append(dict(n=name, s=start, e=len(seq), st=1, b="lncRNA"))
        else:
            coding = dna(protein)
            seq += coding if strand > 0 else coding.translate(PAIR)[::-1]
            cds = [[start, start + 30], [start + 30, len(seq)]]  # two coding pieces, to join
            records.append(dict(n=name, s=start, e=len(seq), st=strand, b="protein_coding", tx=dict(cds=cds)))
        where[name] = (start, len(seq))
        seq += "CCCCCCCCCC"
    out = os.path.join(build, slug)
    for sub in ("genes", "seq"):
        os.makedirs(os.path.join(out, sub))
    mt = [dict(n="COX1", s=0, e=9, st=1, b="protein_coding", tx=dict(cds=[[0, 9]]))]
    for name, rows, letters in (("1", records, seq), ("MT", mt, "ATGTGGTAA")):
        with open(os.path.join(out, "genes", name + ".json"), "w") as f:
            json.dump(rows, f)
        with open(os.path.join(out, "seq", name + ".seq"), "w") as f:
            f.write(letters)
    chroms = [dict(name="1", type="Chromosome"), dict(name="MT", type="Mitochondrion")]
    with open(os.path.join(out, "meta.json"), "w") as f:
        json.dump(dict(slug=slug, chromosomes=chroms), f)
    return where


class Parts(unittest.TestCase):
    def test_protein_of_reads_both_strands_and_drops_the_stop(self):
        m = fresh(tempfile.gettempdir())
        seq = "CCATGGCTTGGTAACC"  # ATG GCT TGG TAA = M A W stop, at 2..14
        fwd = {"st": 1, "tx": {"cds": [[2, 7], [7, 14]]}}
        self.assertEqual(m.protein_of(fwd, seq), "MAW")
        rev_seq = seq.translate(m.COMP)[::-1]  # the same gene on the other strand
        n = len(seq)
        rev = {"st": -1, "tx": {"cds": [[n - 14, n - 7], [n - 7, n - 2]]}}
        self.assertEqual(m.protein_of(rev, rev_seq), "MAW")
        self.assertIsNone(m.protein_of({"st": 1, "tx": {"cds": []}}, seq))
        self.assertIsNone(m.protein_of({"st": 1}, seq))

    def test_site_rows_join_matches_to_gene_places(self):
        m = fresh(tempfile.gettempdir())
        genes_a = {"gapA@chromosome:100": ["gapA", "chromosome", 100, 1100]}
        genes_b = {"GAPDH@12:6534516": ["GAPDH", "12", 6534516, 6538374]}
        lines = [
            "gapA@chromosome:100\tGAPDH@12:6534516\t442.2\t218\t265\t331\t1\t330\t331\t3\t333\t335\n",
            "lost@chromosome:5\tGAPDH@12:6534516\t60.0\t20\t30\t60\t0\t60\t60\t0\t60\t335\n",  # not a known gene
            "short line\n",
        ]
        self.assertEqual(
            m.site_rows(lines, genes_a, genes_b),
            [["gapA", "chromosome", 100, 1100, "GAPDH", "12", 6534516, 6538374, 66, 442]],
        )


class EndToEnd(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.m = fresh(self.tmp.name)
        rnd = random.Random(7)
        letters = sorted(CODON)
        one, two = ("M" + "".join(rnd.choice(letters) for _ in range(90)) for _ in range(2))
        self.yeast = write_genome(
            self.m.BUILD,
            "yeast",
            [("ONE1", one, 1), ("RNA1", None, 1), ("TWO1", two, -1), ("TINY1", "MKV" * 5, 1)],
        )
        self.human = write_genome(
            self.m.BUILD,
            "human",
            [("TWO", mutate(two, 0.15, rnd), 1), ("ONE", mutate(one, 0.15, rnd), -1), ("TINY", "MKV" * 5, 1)],
        )

    def run_main(self, *args):
        with mock.patch.object(sys, "argv", ["build_matches.py", *args]), mock.patch("builtins.print"):
            self.m.main()

    def read(self, *path):
        with open(os.path.join(self.m.BUILD, *path)) as f:
            return f.read()

    def test_related_genes_are_matched_and_placed(self):
        self.run_main()
        fa = self.read("compare", "proteins", "yeast.fa")
        self.assertEqual(fa.count(">"), 2, "the short protein, the RNA gene and the mitochondrial gene are left out")
        self.assertIn(">TWO1@1:%d\n" % self.yeast["TWO1"][0], fa)
        site = json.loads(self.read("compare", "yeast__human.json"))
        self.assertEqual((site["a"], site["b"]), ("yeast", "human"), "yeast comes first in build_genome.ORGANISMS")
        self.assertEqual(site["proteins"], {"yeast": 2, "human": 2})
        names = [(r[0], r[4]) for r in site["matches"]]
        self.assertEqual(names, [("ONE1", "ONE"), ("TWO1", "TWO")], "sorted by place on the first genome")
        one = site["matches"][0]
        self.assertEqual(one[1:4], ["1", *self.yeast["ONE1"]])
        self.assertEqual(one[5:8], ["1", *self.human["ONE"]])
        self.assertTrue(70 <= one[8] <= 95, one)  # percent identical, after changing about 15% of the letters
        self.assertGreater(one[9], 50)  # bits
        index = json.loads(self.read("compare", "index.json"))
        self.assertEqual(index["pairs"], [dict(a="yeast", b="human", matches=2, proteins={"yeast": 2, "human": 2})])
        self.assertIn("reciprocal best hits", index["method"]["matching"])
        self.assertRegex(index["method"]["evo_sha256"], "^[0-9a-f]{64}$")
        p = index["provenance"]
        self.assertEqual(p["code"]["script"], "pipeline/build_matches.py")
        self.assertEqual(
            [i["file"] for i in p["inputs"]],
            sorted(
                f"build/v0/{x}"
                for x in (
                    "yeast/meta.json",
                    "human/meta.json",
                    "compare/proteins/yeast.fa",
                    "compare/proteins/human.fa",
                )
            ),
        )

    def test_matches_are_kept_until_a_protein_file_changes(self):
        self.run_main()
        raw = os.path.join(self.m.BUILD, "compare", "raw", "yeast__human.tsv")
        with open(raw, "w") as f:
            f.write("")  # a stand-in result: kept while it is newer than both protein files
        self.run_main()
        self.assertEqual(json.loads(self.read("compare", "yeast__human.json"))["matches"], [])
        self.run_main("--force")  # rewrites the proteins and matches again
        self.assertEqual(len(json.loads(self.read("compare", "yeast__human.json"))["matches"]), 2)

    def test_needs_the_rust_tool(self):
        with mock.patch.object(self.m, "EVO", os.path.join(self.tmp.name, "no-evo")):
            with self.assertRaises(SystemExit) as e:
                self.run_main()
        self.assertIn("cargo build", str(e.exception))


if __name__ == "__main__":
    unittest.main()
