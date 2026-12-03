"""Tests for pipeline/build_structures.py: PDB text in, the small JSON the 3D protein view draws out.

The PDB files are tiny and made up, written in the fixed columns the real format uses.
Run: python3 -I -m unittest discover -s tests/python
"""

import contextlib
import importlib
import io
import json
import math
import os
import runpy
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SCRIPT = os.path.join(ROOT, "pipeline", "build_structures.py")
sys.path.insert(0, os.path.join(ROOT, "pipeline"))


def fresh(module, data_dir):
    """Import a pipeline module with EVOGENOME_DATA_DIR pointing at data_dir (it is read at import)."""
    os.environ["EVOGENOME_DATA_DIR"] = data_dir
    sys.modules.pop(module, None)
    return importlib.import_module(module)


def atom(rec, serial, name, res, chain, num, xyz, alt=" "):
    """One ATOM/HETATM line in PDB fixed columns (coordinates in angstroms)."""
    x, y, z = xyz
    return f"{rec:<6}{serial:>5} {name:<4}{alt}{res:>3} {chain}{num:>4}    {x:8.3f}{y:8.3f}{z:8.3f}  1.00  0.00\n"


# Alpha carbons, in angstroms. Chain A: 3 blocks; chain B starts VHL, as beta-globin does, so it gets pos6.
CA = {
    "A": [("VAL", 1, (10.0, 0.0, 0.0)), ("LEU", 2, (0.0, 20.0, 0.0)), ("SER", 3, (0.0, 0.0, 30.0))],
    "B": [
        ("VAL", 1, (5.0, 5.0, 0.0)),
        ("HIS", 2, (-5.0, 5.0, 2.0)),
        ("LEU", 3, (-5.0, -5.0, 4.0)),
        ("THR", 4, (5.0, -5.0, 6.0)),
        ("PRO", 5, (7.0, 1.0, -3.0)),
        ("GLU", 6, (1.0, 8.0, -6.0)),
        ("GLU", 7, (-2.0, 3.0, 9.0)),
    ],
}
# A complete haem on chain A whose ring lies flat in the x-y plane; an incomplete one on chain B.
HEME_A = {
    "FE": (1.0, 2.0, 3.0),
    "NA": (1.0, 0.0, 0.0),
    "NB": (0.0, 1.0, 0.0),
    "NC": (-1.0, 0.0, 0.0),
    "ND": (0.0, -1.0, 0.0),
}


def pdb_text(turn=lambda v: v, shift=(0.0, 0.0, 0.0), extra_chain=False):
    """A small PDB file. `turn` and `shift` move every atom, to test laying one structure onto another."""

    def put(v):
        p = turn(v)
        return (p[0] + shift[0], p[1] + shift[1], p[2] + shift[2])

    lines = ["TITLE     MADE-UP HAEMOGLOBIN                                                 \n"]
    lines.append("TITLE    2 FOR TESTS                                                          \n")
    lines.append("MODEL        1\n")
    n = 0
    for ch, residues in CA.items():
        for res, num, xyz in residues:
            n += 1
            lines.append(atom("ATOM", n, "N", res, ch, num, put(xyz)))  # not an alpha carbon: ignored
            n += 1
            lines.append(atom("ATOM", n, "CA", res, ch, num, put(xyz)))
    # an alternative position B is skipped; position A is kept (chain A's first CA appears once, not twice)
    lines.append(atom("ATOM", 99, "CA", "VAL", "A", 1, put((99.0, 99.0, 99.0)), alt="B"))
    lines.append(atom("ATOM", 100, "CA", "UNK", "A", 4, put((1.0, 1.0, 1.0))))  # not one of the 20: ignored
    if extra_chain:
        lines.append(atom("ATOM", 101, "CA", "GLY", "C", 1, put((3.0, 3.0, 3.0))))
    for name, xyz in HEME_A.items():
        lines.append(atom("HETATM", 200, name, "HEM", "A", 142, put(xyz)))
    lines.append(atom("HETATM", 210, "FE", "HEM", "B", 147, put((0.0, 0.0, 0.0))))  # no ring atoms: left out
    lines.append(atom("HETATM", 211, "O", "HOH", "B", 300, put((0.0, 0.0, 0.0))))  # water: ignored
    lines.append("ENDMDL\nMODEL        2\n")
    lines.append(atom("ATOM", 300, "CA", "GLY", "A", 9, (50.0, 50.0, 50.0)))  # second model: ignored
    lines.append("ENDMDL\nEND\n")
    return "".join(lines)


def turn_x(v):
    """A quarter turn about the x axis."""
    x, y, z = v
    return (x, -z, y)


class Structures(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        os.makedirs(os.path.join(self.tmp.name, "raw", "pdb"))
        self.s = fresh("build_structures", self.tmp.name)

    def write(self, pdb_id, text):
        with open(os.path.join(self.tmp.name, "raw", "pdb", f"{pdb_id}.pdb"), "w") as f:
            f.write(text)

    def build(self, *args, **kw):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            self.s.build(*args, **kw)
        self.printed = out.getvalue()
        with open(os.path.join(self.tmp.name, "build", "v0", "structures", f"{args[0]}.json")) as f:
            return json.load(f)

    def test_parse_reads_alpha_carbons_haems_and_title_from_the_first_model_only(self):
        self.write("1ABC", pdb_text())
        title, chains, hemes = self.s.parse(os.path.join(self.tmp.name, "raw", "pdb", "1ABC.pdb"))
        self.assertEqual(title, "MADE-UP HAEMOGLOBIN FOR TESTS")
        self.assertEqual(sorted(chains), ["A", "B"])
        self.assertEqual([(n, a) for n, a, _ in chains["A"]], [(1, "V"), (2, "L"), (3, "S")])
        self.assertEqual(chains["A"][0][2], [1.0, 0.0, 0.0])  # angstroms to nanometres
        self.assertEqual(sorted(hemes), [("A", 142), ("B", 147)])
        self.assertEqual(sorted(hemes[("A", 142)]), ["FE", "NA", "NB", "NC", "ND"])

    def test_title_continuation_numbers_are_dropped(self):
        self.write("1ABC", pdb_text())
        title, _, _ = self.s.parse(os.path.join(self.tmp.name, "raw", "pdb", "1ABC.pdb"))
        self.assertNotIn(" 2 ", title, "columns 9-10 of a TITLE line number the continuation, not the text")

    def test_a_file_without_models_is_read_to_the_end(self):
        text = "".join(line for line in pdb_text().split("ENDMDL")[0].splitlines(True) if not line.startswith("MODEL"))
        self.write("1XYZ", text)
        _, chains, hemes = self.s.parse(os.path.join(self.tmp.name, "raw", "pdb", "1XYZ.pdb"))
        self.assertEqual(sorted(chains), ["A", "B"])
        self.assertEqual(len(hemes), 2)

    def test_normal_of_a_flat_ring_and_of_a_degenerate_one(self):
        flat = {k: [c / 10 for c in v] for k, v in HEME_A.items()}
        self.assertEqual(self.s.normal(flat), [0.0, 0.0, 1.0])
        point = {k: [0.0, 0.0, 0.0] for k in ("NA", "NB", "NC", "ND")}
        self.assertEqual(self.s.normal(point), [0.0, 0.0, 0.0])  # no ring: no direction, and no division by zero

    def test_build_writes_centred_chains_haems_and_the_sickle_position(self):
        self.write("2HHB", pdb_text())
        out = self.build("2HHB")
        self.assertIn("2HHB", out["source"])
        self.assertIn("CC0", out["source"])
        self.assertEqual(out["title"], "MADE-UP HAEMOGLOBIN FOR TESTS")
        a, b = out["chains"]
        self.assertEqual((a["id"], a["start"], a["seq"]), ("A", 1, "VLS"))
        self.assertEqual((b["id"], b["start"], b["seq"]), ("B", 1, "VHLTPEE"))
        self.assertNotIn("pos6", a)
        self.assertEqual(b["pos6"], "E")  # block 6 of a chain that starts VHL
        # centred on the mean of every alpha carbon of the first four chains
        pts = [[c / 10 for c in xyz] for ch in "AB" for _, _, xyz in CA[ch]]
        mean = [sum(p[i] for p in pts) / len(pts) for i in range(3)]
        self.assertEqual(len(a["ca"]), 9)
        for got, want in zip(
            a["ca"], [v - mean[i % 3] for i, v in enumerate([1.0, 0.0, 0.0, 0.0, 2.0, 0.0, 0.0, 0.0, 3.0])]
        ):
            self.assertAlmostEqual(got, want, places=3)
        flat = [v for p in pts for v in p]
        all_ca = a["ca"] + b["ca"]
        self.assertTrue(all(abs(sum(all_ca[i::3])) < 0.01 for i in range(3)), "centre is at the origin")
        self.assertEqual(len(all_ca), len(flat))
        self.assertEqual(len(out["hemes"]), 1, "the haem without its ring atoms is left out")
        h = out["hemes"][0]
        self.assertEqual(h["chain"], "A")
        self.assertEqual(h["normal"], [0.0, 0.0, 1.0])
        for got, want in zip(h["fe"], [0.1 - mean[0], 0.2 - mean[1], 0.3 - mean[2]]):
            self.assertAlmostEqual(got, want, places=3)
        self.assertIn("A:3, B:7 pos6=E", self.printed)
        self.assertIn("hemes 1", self.printed)

    def test_onto_lays_a_turned_and_moved_copy_back_on_the_reference(self):
        self.write("2HHB", pdb_text())
        self.write("2HBS", pdb_text(turn=turn_x, shift=(40.0, -10.0, 5.0)))
        ref = self.build("2HHB")
        moved = self.build("2HBS", onto="2HHB")
        self.assertIn("laid onto 2HHB, mismatch 0.00 nm", self.printed)
        for c_ref, c_moved in zip(ref["chains"], moved["chains"]):
            self.assertEqual(c_ref["seq"], c_moved["seq"])
            for x, y in zip(c_ref["ca"], c_moved["ca"]):
                self.assertAlmostEqual(x, y, places=2)
        # the haem ring was turned with the atoms; laid back on, it faces the same way as the reference's
        self.assertEqual(ref["hemes"][0]["normal"], [0.0, 0.0, 1.0])
        for x, y in zip(moved["hemes"][0]["normal"], [0.0, 0.0, 1.0]):
            self.assertAlmostEqual(x, y, places=2)
        for x, y in zip(moved["hemes"][0]["fe"], ref["hemes"][0]["fe"]):
            self.assertAlmostEqual(x, y, places=2)

    def test_onto_refuses_structures_whose_chains_do_not_match(self):
        self.write("2HHB", pdb_text())
        self.write("BAD", pdb_text(extra_chain=True))
        with self.assertRaises(AssertionError):
            self.build("BAD", onto="2HHB")

    def test_superpose_of_a_pure_shift(self):
        P = [[0.0, 0.0, 0.0], [1.0, 0.0, 0.0], [0.0, 2.0, 0.0], [0.0, 0.0, 3.0]]
        Q = [[x + 1, y - 2, z + 0.5] for x, y, z in P]
        move, turn, rmsd = self.s.superpose(P, Q)
        self.assertLess(rmsd, 1e-6)
        for x, y in zip(turn([1.0, 2.0, 3.0]), [1.0, 2.0, 3.0]):
            self.assertAlmostEqual(x, y, places=6)
        self.assertTrue(math.isclose(move(P[3])[2], 3.5, abs_tol=1e-6))


class CommandLine(unittest.TestCase):
    def test_builds_each_id_and_lays_it_onto_the_reference(self):
        with tempfile.TemporaryDirectory() as tmp:
            os.makedirs(os.path.join(tmp, "raw", "pdb"))
            for pdb_id, text in (("2HHB", pdb_text()), ("2HBS", pdb_text(turn=turn_x))):
                with open(os.path.join(tmp, "raw", "pdb", f"{pdb_id}.pdb"), "w") as f:
                    f.write(text)
            os.environ["EVOGENOME_DATA_DIR"] = tmp
            argv = sys.argv
            try:
                for args in (["2HHB"], ["2HBS", "--onto", "2HHB"]):
                    sys.argv = [SCRIPT, *args]
                    with contextlib.redirect_stdout(io.StringIO()) as out:
                        runpy.run_path(SCRIPT, run_name="__main__")
                    self.assertTrue(out.getvalue().startswith(args[0]))
            finally:
                sys.argv = argv
            built = sorted(os.listdir(os.path.join(tmp, "build", "v0", "structures")))
            self.assertEqual(built, ["2HBS.json", "2HHB.json"], "--onto names the reference; it is not rebuilt")


if __name__ == "__main__":
    unittest.main()
