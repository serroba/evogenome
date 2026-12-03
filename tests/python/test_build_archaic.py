"""Unit tests for pipeline/build_archaic.py (standard library only).

Every input is made up and written to a temporary folder: a small bgzipped VCF in the MPI-EVA layout with a
tabix index, and a human gene in the layout pipeline/build_genome.py writes. No network, no real data.

Run: python3 -I -m unittest tests/python/test_build_archaic.py
"""

import gzip
import importlib
import io
import json
import os
import random
import struct
import sys
import tempfile
import unittest
import zlib
from contextlib import redirect_stdout
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "pipeline"))


def fresh(module, data_dir):
    """Import a pipeline module with EVOGENOME_DATA_DIR pointing at data_dir (it is read at import)."""
    os.environ["EVOGENOME_DATA_DIR"] = data_dir
    sys.modules.pop(module, None)
    return importlib.import_module(module)


# ----- writing BGZF and tabix, the formats the module reads with its own small reader -----


def bgzf_block(data):
    """One BGZF block: a gzip member with the BC extra field that holds the block size."""
    c = zlib.compressobj(6, zlib.DEFLATED, -15)
    body = c.compress(data) + c.flush()
    size = 18 + len(body) + 8
    head = (
        b"\x1f\x8b\x08\x04" + b"\x00" * 4 + b"\x00\xff" + struct.pack("<H", 6) + b"BC" + struct.pack("<HH", 2, size - 1)
    )
    return head + body + struct.pack("<II", zlib.crc32(data) & 0xFFFFFFFF, len(data))


def write_vcf(path, rows, block=3000, intervals=None):
    """Write a bgzipped VCF (header + rows) in blocks of `block` bytes, and a tabix index next to it.

    The index's linear part points every 16 kb interval at the first record, unless `intervals` gives the
    virtual offsets to use. Returns the virtual offset of the first record."""
    header = b"##fileformat=VCFv4.2\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tsample\n"
    text = header + b"".join(r.encode() + b"\n" for r in rows)
    out, first = b"", None
    for k in range(0, len(text), block):
        piece = text[k : k + block]
        if first is None and k + len(piece) > len(header):
            first = (len(out) << 16) | (len(header) - k)
        out += bgzf_block(piece)
    out += bgzf_block(b"")  # the empty block that ends a BGZF file
    with open(path, "wb") as f:
        f.write(out)
    offs = intervals if intervals is not None else [first] * 20
    name = b"1\x00"
    tbi = b"TBI\x01" + struct.pack("<i", 1) + struct.pack("<6i", 2, 1, 2, 0, ord("#"), 0)
    tbi += struct.pack("<i", len(name)) + name
    tbi += struct.pack("<i", 1) + struct.pack("<Ii", 4681, 1) + struct.pack("<QQ", first, len(out) << 16)  # one bin
    tbi += struct.pack("<i", len(offs)) + struct.pack(f"<{len(offs)}Q", *offs)
    with gzip.open(path + ".tbi", "wb") as f:
        f.write(tbi)
    return first


def row(pos, ref, alt=".", fmt="GT:DP:GQ", sample="0/0:20:60"):
    return f"1\t{pos}\t.\t{ref}\t{alt}\t.\tPASS\t.\t{fmt}\t{sample}"


# ----- a made-up gene: GRCh38 bases [GS, GE) on chromosome 1, hg19 1-based position = GRCh38 position + SHIFT -----
GS, GE = 1000, 1400
H0 = 150_001  # hg19 1-based position of the gene's first base
SHIFT = H0 - GS
CDS = [[1100, 1150], [1200, 1260]]
_rng = random.Random(11)
SEQ = "".join(_rng.choice("ACGT") for _ in range(2000))
REF38 = SEQ[GS:GE]


def other(base):
    return {"A": "G", "C": "T", "G": "A", "T": "C"}[base]


class Archaic(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        d = self.tmp.name
        self.m = fresh("build_archaic", d)
        self.patch = mock.patch.dict(self.m.GENES, {"TST": ("1", H0 - 1, H0 + 400)}, clear=True)
        self.patch.start()
        os.makedirs(os.path.join(d, "build", "v0", "human", "genes"))
        os.makedirs(os.path.join(d, "build", "v0", "human", "seq"))
        genes = [
            {"n": "OTHER", "s": 10, "e": 20},
            {"n": "TST", "s": GS, "e": GE, "st": -1, "tx": {"cds": CDS}},
            {"n": "NOTX", "s": GS, "e": GE},
        ]
        with open(os.path.join(d, "build", "v0", "human", "genes", "1.json"), "w") as f:
            json.dump(genes, f)
        with open(os.path.join(d, "build", "v0", "human", "seq", "1.seq"), "w") as f:
            f.write(SEQ)
        with open(os.path.join(d, "build", "v0", "human", "meta.json"), "w") as f:
            f.write("{}")
        self.vcf_dir = os.path.join(d, "raw", "mpi-eva", "VCF", "Altai")
        os.makedirs(self.vcf_dir)
        self.vcf = os.path.join(self.vcf_dir, "chr1_mq25_mapab100.vcf.gz")
        self.handles = {}

    def tearDown(self):
        self.patch.stop()
        for h in self.handles.values():
            h.close()
        self.tmp.cleanup()

    def rows(self, special=None, skip=()):
        """A confident homozygous-reference call at every gene position, with `special` rows swapped in."""
        special = special or {}
        out = []
        for p in range(GS, GE):
            if p in skip:
                continue
            out.append(special.get(p) or row(p + SHIFT, REF38[p - GS]))
        return out

    def build(self, sym="TST"):
        return self.m.build_gene("Altai", sym, {}, self.handles)

    def test_variants_shift_and_uncalled_coding_spans(self):
        b = lambda p: REF38[p - GS]  # noqa: E731
        special = {
            1005: row(1005 + SHIFT, b(1005), other(b(1005)), sample="0/1:12:45"),  # one copy differs
            1105: row(1105 + SHIFT, b(1105), other(b(1105)), sample="1/1:30:99"),  # both copies, in the coding part
            1110: row(1110 + SHIFT, b(1110), f"{other(b(1110))},N", sample="1|2:8:33"),  # multi-allelic, phased
            1120: row(1120 + SHIFT, b(1120), other(b(1120)), sample="0/1:5:12"),  # too low a quality: not called
            1121: row(1121 + SHIFT, b(1121), sample="./.:0:0"),  # no call
            1122: row(1122 + SHIFT, b(1122), fmt="GT", sample="0/0"),  # no GQ at all: not confident
            1300: row(1300 + SHIFT, other(b(1300))),  # the two reference builds disagree here
            1301: row(1301 + SHIFT, b(1301) + "A", b(1301)),  # an indel row: ignored
        }
        missing = set(range(1140, 1145)) | {1259}  # no rows at all, inside the coding part
        rows = self.rows(special, missing)
        rows.append(row(H0 + 400 + self.m.PAD + 5, "A"))  # past the window: reading stops there
        write_vcf(self.vcf, rows)
        res, why = self.build()
        self.assertIsNone(why)
        self.assertEqual(res["hg19_shift"], SHIFT)
        self.assertGreater(res["anchors"], 5)
        self.assertEqual((res["gene"], res["chrom"], res["start"], res["end"]), ("TST", "1", GS, GE))
        self.assertEqual(res["span_length"], GE - GS)
        self.assertEqual(res["reference_mismatches"], 1)
        self.assertEqual(res["min_gq"], 30)
        not_called = 3 + 1 + 1 + len(missing)  # low GQ, ./., no GQ; the mismatch; the indel position; missing rows
        self.assertEqual(res["span_called"], GE - GS - not_called)
        self.assertEqual(res["cds_length"], 50 + 60)
        self.assertEqual(res["uncalled_cds"], [[1120, 1123], [1140, 1145], [1259, 1260]])
        self.assertEqual(res["cds_called"], 110 - 3 - 5 - 1)
        v = {x["p"]: x for x in res["variants"]}
        self.assertEqual(sorted(v), [1005, 1105, 1110])
        self.assertEqual(v[1005], dict(p=1005, ref=b(1005), a=b(1005), b=other(b(1005)), dp=12, gq=45, cds=False))
        self.assertEqual((v[1105]["a"], v[1105]["b"], v[1105]["cds"]), (other(b(1105)),) * 2 + (True,))
        self.assertEqual((v[1110]["a"], v[1110]["b"], v[1110]["dp"], v[1110]["gq"]), (other(b(1110)), "N", 8, 33))

    def test_records_are_read_across_block_edges(self):
        write_vcf(self.vcf, self.rows(), block=97)  # every record straddles a block edge somewhere
        res, why = self.build()
        self.assertIsNone(why)
        self.assertEqual((res["span_called"], res["variants"]), (GE - GS, []))

    def test_a_gene_without_transcripts_has_no_coding_part(self):
        write_vcf(self.vcf, self.rows())
        with mock.patch.dict(self.m.GENES, {"NOTX": ("1", H0 - 1, H0 + 400)}):
            res, _ = self.build("NOTX")
        self.assertEqual((res["cds_length"], res["cds_called"], res["uncalled_cds"]), (0, 0, []))

    def test_the_human_annotation_is_read_once_per_chromosome(self):
        write_vcf(self.vcf, self.rows())
        genes, handles = {}, self.handles
        self.m.build_gene("Altai", "TST", genes, handles)
        first = handles["1"]
        self.m.build_gene("Altai", "TST", genes, handles)
        self.assertIs(handles["1"], first)

    def test_too_many_reference_mismatches_are_rejected(self):
        special = {p: row(p + SHIFT, other(REF38[p - GS])) for p in range(GS + 3, GE, 97)}  # 5 of 400: 1.25%
        write_vcf(self.vcf, self.rows(special))
        res, why = self.build()
        self.assertIsNone(res)
        self.assertEqual(why, "reference builds disagree at 5 of 400 positions")

    def test_a_gene_that_does_not_line_up_with_one_shift_is_rejected(self):
        rows = [row(p + SHIFT, REF38[p - GS]) for p in range(GS, GS + 200)]
        rows += [row(p + SHIFT + 7, REF38[p - GS]) for p in range(GS + 200, GE)]  # 7 bases inserted in hg19
        write_vcf(self.vcf, rows)
        res, why = self.build()
        self.assertIsNone(res)
        self.assertIn("more than a simple shift", why)

    def test_a_gene_with_no_matching_bases_cannot_be_anchored(self):
        write_vcf(self.vcf, [row(p + SHIFT, "A") for p in range(GS, GE)])
        self.assertEqual(self.build(), (None, "could not anchor the gene in hg19"))

    def test_an_index_with_no_records_reads_nothing(self):
        write_vcf(self.vcf, self.rows(), intervals=[0] * 20)
        self.assertEqual(list(self.m.vcf_region(self.vcf, 0, 10**9)), [])
        self.assertEqual(self.build(), (None, "could not anchor the gene in hg19"))

    def test_region_reading_starts_from_the_index_and_honours_both_ends(self):
        write_vcf(self.vcf, [row(p, "A") for p in (100, 200, 300, 400)], block=40)
        self.assertEqual([p for p, _ in self.m.vcf_region(self.vcf, 100, 300)], [200, 300])

    def test_missing_downloads_and_genes_are_reported(self):
        self.assertEqual(self.build(), (None, "chr1 not downloaded yet"))
        write_vcf(self.vcf, self.rows())
        with mock.patch.dict(self.m.GENES, {"GONE": ("1", H0, H0 + 10)}):
            self.assertEqual(self.build("GONE"), (None, "gene not found in the human annotation"))

    def test_the_tabix_reader_refuses_what_it_does_not_understand(self):
        bad = os.path.join(self.tmp.name, "bad.tbi")
        with gzip.open(bad, "wb") as f:
            f.write(b"XXXX" + b"\x00" * 40)
        with self.assertRaisesRegex(AssertionError, "not a tabix index"):
            self.m.tabix_start(bad, 0)
        with gzip.open(bad, "wb") as f:
            f.write(b"TBI\x01" + struct.pack("<i", 2) + b"\x00" * 40)
        with self.assertRaisesRegex(AssertionError, "one chromosome"):
            self.m.tabix_start(bad, 0)

    def test_main_writes_each_gene_and_an_index(self):
        b = REF38[1105 - GS]
        write_vcf(self.vcf, self.rows({1105: row(1105 + SHIFT, b, other(b), sample="0/1:9:50")}))
        with mock.patch.dict(self.m.GENES, {"GONE": ("1", H0, H0 + 10)}), mock.patch.object(
            sys, "argv", ["build_archaic.py", "Altai"]
        ):
            out = io.StringIO()
            with redirect_stdout(out):
                self.m.main()
        log = out.getvalue()
        self.assertIn("ok TST: shift +149,001", log)
        self.assertIn("1 differences (1 coding)", log)
        self.assertIn("GONE: skipped (gene not found in the human annotation)", log)
        folder = os.path.join(self.tmp.name, "build", "v0", "archaic", "Altai")
        with open(os.path.join(folder, "TST.json")) as f:
            self.assertEqual(json.load(f)["variants"][0]["p"], 1105)
        self.assertFalse(os.path.exists(os.path.join(folder, "GONE.json")))
        with open(os.path.join(folder, "index.json")) as f:
            idx = json.load(f)
        self.assertEqual((idx["id"], idx["genes"], idx["label"]), ("Altai", ["TST"], "Altai Neandertal"))
        self.assertIn("Prüfer et al. 2014", idx["citation"])
        self.assertTrue(idx["source"].endswith("/VCF/Altai/"))
        self.assertRegex(idx["built_utc"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$")

    def test_main_defaults_to_the_altai_neandertal(self):
        with mock.patch.object(sys, "argv", ["build_archaic.py"]), redirect_stdout(io.StringIO()):
            self.m.main()
        with open(os.path.join(self.tmp.name, "build", "v0", "archaic", "Altai", "index.json")) as f:
            self.assertEqual(json.load(f)["genes"], [])


if __name__ == "__main__":
    unittest.main()
