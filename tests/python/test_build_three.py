"""Tests for pipeline/build_three.py: who carries each newer letter, from the four genomes to the site's file.

The end-to-end test runs the real `evo chimp` and `evo three` (rust/target/release/evo; scripts/check builds it
first) on one made-up stretch of chromosome 1 that holds the gene of test_build_archaic.py, with one letter of
every kind planted in it. No network, no real data.
"""

import gzip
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
sys.path.insert(0, os.path.join(ROOT, "pipeline"))
sys.path.insert(0, os.path.join(ROOT, "tests", "python"))

import test_build_archaic as ta  # noqa: E402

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


class Parts(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.m = ta.fresh("build_three", self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def test_every_pattern_has_a_group_and_every_group_a_pattern(self):
        g = self.m.group_of
        self.assertEqual((g(0, 0, 0), g(2, 2, 2), g(0, 0, 2), g(0, 0, 1)), ("none", "everyone", "us_all", "us_some"))
        self.assertEqual((g(1, 0, 0), g(0, 2, 0), g(1, 2, 0), g(2, 0, 1), g(0, 1, 2), g(1, 1, 1)),
                         ("nean", "deni", "archaic", "nean_us", "deni_us", "all_partly"))  # fmt: skip
        self.assertEqual(sorted(set(self.m.PATTERN_GROUP)), sorted(self.m.GROUPS))
        self.assertEqual(self.m.PATTERN_GROUP[9 * 2 + 3 * 2 + 2], "everyone")

    def test_windows_are_merged_into_the_site_window(self):
        pats = [0] * 27
        pats[9] = 3  # Neandertal, one copy
        pats[2] = 1  # all of us
        line = "\t".join(["1", "12", "100", "7", *map(str, pats), *["1.5"] * 9])
        row = self.m.parse_row(line + "\n")
        self.assertEqual(row[:3], (12, 100, 7))
        out = self.m.summarise({"1": [row, (3, 50, 0, [50] + [0] * 26, [0.0] * 9)]})
        self.assertEqual(
            (out["compared"], out["skipped"], out["groups"]["nean"], out["groups"]["none"]), (150, 7, 3, 50)
        )
        self.assertEqual(out["differ_per_1000"]["living_neandertal"], 10.0)
        bins = out["chromosomes"]["1"]
        self.assertEqual(len(bins), 2, "windows 3 and 12 of 100,000 letters fall in the first two millions")
        self.assertEqual(bins[0][0], 50)
        self.assertEqual(bins[1][0], 100)
        self.assertEqual(bins[1][1 + out["group_order"].index("nean")], 3)
        self.assertEqual(bins[1][1 + out["group_order"].index("us_all")], 1)
        self.assertEqual(self.m.summarise({})["differ_per_1000"]["living_living"], 0.0)


@unittest.skipUnless(os.path.exists(os.path.join(ROOT, "rust", "target", "release", "evo")), "needs the evo binary")
class EndToEnd(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.d = self.tmp.name
        write_inputs(self.d)
        self.m = ta.fresh("build_three", self.d)
        self.chroms = mock.patch.object(self.m, "CHROMS", ["1", "X"])
        self.chroms.start()

    def tearDown(self):
        self.chroms.stop()
        self.tmp.cleanup()

    def run_main(self, *args):
        with mock.patch.object(sys, "argv", ["build_three.py", *args]), redirect_stdout(StringIO()) as out:
            self.m.main()
        with open(os.path.join(self.m.OUT, "genome.json")) as f:
            return json.load(f), out.getvalue()

    def test_from_the_four_genomes_to_the_site(self):
        t, log = self.run_main("--jobs", "2")
        self.assertIn("chromosome 1 done", log)
        self.assertEqual(t["skipped"], len(OFF_MASK))
        self.assertEqual(t["compared"], LAST - FIRST + 1 - len(OFF_MASK))
        g = t["groups"]
        self.assertEqual(
            {
                k: g[k]
                for k in (
                    "everyone",
                    "nean",
                    "deni",
                    "archaic",
                    "us_all",
                    "us_some",
                    "nean_us",
                    "deni_us",
                    "all_partly",
                )
            },
            {
                "everyone": 1,
                "nean": 3,
                "deni": 2,
                "archaic": 1,
                "us_all": 1,
                "us_some": 1,
                "nean_us": 0,
                "deni_us": 0,
                "all_partly": 0,
            },
        )
        self.assertEqual(sum(t["patterns"]), t["compared"])
        self.assertEqual(list(t["chromosomes"]), ["1"], "X is not there")
        self.assertEqual(t["people"], 2)
        [gene] = t["genes"]
        self.assertEqual((gene["gene"], gene["start"], gene["cds"]), ("TST", GS, CDS))
        sites = {s[0]: s for s in gene["sites"]}
        self.assertEqual(sorted(sites), [GS + 20, GS + 30, GS + 40, GS + 50, GS + 100], "the mismatch is dropped")
        self.assertEqual(sites[GS + 20][4:7], [1, 0, 0])
        self.assertEqual(sites[GS + 40][2], ta.other(REF38[40]), "the chimpanzee's letter")
        self.assertEqual(sites[GS + 40][3], REF38[40], "the reference holds the newer letter")
        self.assertEqual(sites[GS + 50][6:8], [1, 0.25])
        self.assertEqual([s[8] for s in gene["sites"]], [False, False, False, False, True])
        self.assertEqual(t["provenance"]["code"]["script"], "pipeline/build_three.py")
        files = {i["file"] for i in t["provenance"]["inputs"]}
        self.assertIn("raw/ucsc/hg19.panTro6/hg19.panTro6.net.axt.gz", files)
        self.assertIn("raw/mpi-eva/VCF/Denisova/chr1_mq25_mapab100.vcf.gz", files)
        self.assertEqual(len(t["method"]["evo_sha256"]), 64)

        # a second run reuses what evo wrote; --force runs it again
        _, log = self.run_main()
        self.assertNotIn("done", log)
        _, log = self.run_main("--force")
        self.assertIn("chromosome 1 done", log)

    def test_a_missing_tool_or_a_broken_alignment_stops_the_build(self):
        with mock.patch.object(self.m, "EVO", os.path.join(self.d, "no-evo")), self.assertRaises(SystemExit):
            self.run_main()
        with open(self.m.AXT, "wb") as f:
            f.write(b"not gzip")
        with redirect_stdout(StringIO()), mock.patch.object(subprocess, "run"), self.assertRaises(SystemExit) as e:
            with mock.patch.object(sys, "argv", ["build_three.py"]):
                self.m.main()
        self.assertIn("gzip -dc", str(e.exception))


if __name__ == "__main__":
    unittest.main()
