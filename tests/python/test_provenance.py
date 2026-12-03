"""Tests for pipeline/provenance.py: manifests found and trusted only when they fit, MD5 computed otherwise, and
the code identified with or without git. Standard library only."""

import hashlib
import os
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "pipeline"))

import provenance  # noqa: E402

HEAD = "assembly\tfile\tsource_url\tbytes\tmd5\tretrieved_utc\n"


class Inputs(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.data = self.tmp.name
        self.dl = os.path.join(self.data, "raw", "ncbi", "ASM1")
        os.makedirs(os.path.join(self.dl, "sub"))

    def write(self, rel, text):
        p = os.path.join(self.data, rel)
        with open(p, "w") as f:
            f.write(text)
        return p

    def test_a_download_is_described_by_its_manifest_row_without_reading_it(self):
        p = self.write("raw/ncbi/ASM1/a.fna.gz", "ACGT")
        self.write(
            "raw/ncbi/ASM1/manifest.tsv",
            HEAD
            + "ASM1\ta.fna.gz\thttps://old\t4\tstale\t2026-01-01T00:00:00Z\n"  # an earlier download of the same file
            "ASM1\ta.fna.gz\thttps://ftp.ncbi.nlm.nih.gov/a.fna.gz\t4\tfeedface\t2026-12-01T00:00:00Z\n",
        )
        with mock.patch.object(provenance, "digest", side_effect=AssertionError("should not read the file")):
            r = provenance.input_record(p, self.data)
        self.assertEqual(
            r,
            {
                "file": "raw/ncbi/ASM1/a.fna.gz",
                "bytes": 4,
                "md5": "feedface",
                "source_url": "https://ftp.ncbi.nlm.nih.gov/a.fna.gz",
                "retrieved_utc": "2026-12-01T00:00:00Z",
            },
            "the last row wins",
        )

    def test_a_manifest_higher_up_names_files_by_their_path_below_it(self):
        p = self.write("raw/ncbi/ASM1/sub/b.txt", "xy")
        self.write(
            "raw/ncbi/manifest.tsv",
            "file\tsource_url\tbytes\tmd5\tretrieved_utc\nASM1/sub/b.txt\thttps://b\t2\tabc\tT\n",
        )
        self.assertEqual(provenance.input_record(p, self.data)["source_url"], "https://b")

    def test_a_file_that_changed_size_since_download_is_hashed_again(self):
        p = self.write("raw/ncbi/ASM1/a.fna.gz", "ACGTACGT")
        self.write("raw/ncbi/ASM1/manifest.tsv", HEAD + "ASM1\ta.fna.gz\thttps://x\t4\tfeedface\tT\n")
        r = provenance.input_record(p, self.data)
        self.assertEqual(r["md5"], hashlib.md5(b"ACGTACGT").hexdigest())
        self.assertEqual((r["source_url"], r["retrieved_utc"]), (None, None))

    def test_a_file_no_manifest_lists_is_hashed(self):
        p = self.write("raw/ncbi/ASM1/c.pdb", "ATOM")
        self.write("raw/ncbi/ASM1/manifest.tsv", HEAD)
        r = provenance.input_record(p, self.data)
        self.assertEqual(
            (r["file"], r["bytes"], r["md5"]), ("raw/ncbi/ASM1/c.pdb", 4, hashlib.md5(b"ATOM").hexdigest())
        )

    def test_manifests_outside_the_data_folder_are_not_consulted(self):
        inner = os.path.join(self.data, "inner")
        os.makedirs(inner)
        p = self.write("inner/d.txt", "zz")
        self.write("manifest.tsv", "file\tsource_url\tbytes\tmd5\tretrieved_utc\ninner/d.txt\thttps://no\t2\tbad\tT\n")
        self.assertIsNone(provenance.manifest_row(p, inner))

    def test_record_lists_each_input_once_in_order(self):
        a, b = self.write("raw/b.txt", "b"), self.write("raw/a.txt", "a")
        r = provenance.record(os.path.join(ROOT, "pipeline", "build_genome.py"), [a, b, a], self.data)
        self.assertEqual([i["file"] for i in r["inputs"]], ["raw/a.txt", "raw/b.txt"])
        self.assertRegex(r["built_utc"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$")


class Code(unittest.TestCase):
    def test_the_script_is_named_and_hashed(self):
        script = os.path.join(ROOT, "pipeline", "build_synteny.py")
        with open(script, "rb") as f:
            want = hashlib.sha256(f.read()).hexdigest()
        c = provenance.code_record(script)
        self.assertEqual((c["script"], c["sha256"]), ("pipeline/build_synteny.py", want))

    def test_without_git_the_hash_still_identifies_the_code(self):
        with mock.patch.object(subprocess, "run", side_effect=FileNotFoundError("git")):
            c = provenance.code_record(os.path.join(ROOT, "pipeline", "build_synteny.py"))
        self.assertEqual((c["git"], c["git_dirty"]), (None, None))
        self.assertEqual(len(c["sha256"]), 64)

    def test_a_copy_inside_some_other_repository_does_not_borrow_its_commit(self):
        def fake(args, **kw):
            out = b"/somewhere/else\n" if "--show-toplevel" in args else b"0123abcd\n"
            return subprocess.CompletedProcess(args, 0, out, b"")

        with mock.patch.object(subprocess, "run", side_effect=fake):
            c = provenance.code_record(os.path.join(ROOT, "pipeline", "build_synteny.py"))
        self.assertEqual((c["git"], c["git_dirty"]), (None, None))

    def test_in_this_repository_the_commit_and_any_local_changes_are_recorded(self):
        def fake(args, **kw):
            out = {"--show-toplevel": ROOT, "HEAD": "0123abcd", "--porcelain": " M pipeline/x.py"}
            return subprocess.CompletedProcess(args, 0, next(v for k, v in out.items() if k in args).encode(), b"")

        with mock.patch.object(subprocess, "run", side_effect=fake):
            c = provenance.code_record(os.path.join(ROOT, "pipeline", "build_synteny.py"))
        self.assertEqual((c["git"], c["git_dirty"]), ("0123abcd", True))

    def test_a_failing_git_command_counts_as_unknown(self):
        def fake(args, **kw):
            return subprocess.CompletedProcess(args, 128, b"", b"fatal")

        with mock.patch.object(subprocess, "run", side_effect=fake):
            self.assertIsNone(provenance.git("rev-parse", "HEAD"))


if __name__ == "__main__":
    unittest.main()
