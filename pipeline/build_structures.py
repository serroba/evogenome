#!/usr/bin/env python3
"""Turn Protein Data Bank files into the small JSON the 3D protein view draws.

  raw/pdb/<ID>.pdb  ->  build/v0/structures/<ID>.json

Keeps one bead per building block (the alpha-carbon atom), the sequence, and each
haem group as its iron atom plus the direction its flat ring faces. Coordinates are
in nanometres, centred on the first four chains (one haemoglobin molecule).
With --onto REF, the structure is first turned and moved so that its first four chains lie
as closely as possible on REF's (Horn's quaternion method), so the two can be blended in 3D.
PDB entries are released under CC0; the source entry is recorded in the output.

Usage: python3 -I pipeline/build_structures.py 2HHB
       python3 -I pipeline/build_structures.py 2HBS --onto 2HHB
"""

import json
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # -I leaves the script's own folder off the path
import provenance  # noqa: E402

DATA = os.environ.get("EVOGENOME_DATA_DIR", "/Volumes/home/evogenome-data")
THREE = {
    "ALA": "A",
    "ARG": "R",
    "ASN": "N",
    "ASP": "D",
    "CYS": "C",
    "GLN": "Q",
    "GLU": "E",
    "GLY": "G",
    "HIS": "H",
    "ILE": "I",
    "LEU": "L",
    "LYS": "K",
    "MET": "M",
    "PHE": "F",
    "PRO": "P",
    "SER": "S",
    "THR": "T",
    "TRP": "W",
    "TYR": "Y",
    "VAL": "V",
}


def parse(path):
    chains, hemes, title, models = {}, {}, [], 0
    with open(path) as f:
        lines = f.readlines()
    for line in lines:
        rec = line[:6]
        if rec == "TITLE ":
            title.append(line[10:80].strip())
        elif rec == "MODEL ":
            models += 1
            if models > 1:
                break
        elif rec in ("ATOM  ", "HETATM"):
            name, res, ch, num = line[12:16].strip(), line[17:20], line[21], int(line[22:26])
            alt = line[16]
            if alt not in " A":
                continue
            xyz = [float(line[30:38]) / 10, float(line[38:46]) / 10, float(line[46:54]) / 10]
            if rec == "ATOM  " and name == "CA" and res in THREE:
                chains.setdefault(ch, []).append((num, THREE[res], xyz))
            elif res == "HEM" and name in ("FE", "NA", "NB", "NC", "ND"):
                hemes.setdefault((ch, num), {})[name] = xyz
    return " ".join(title), chains, hemes


def normal(h):
    a, b, c, d = h["NA"], h["NB"], h["NC"], h["ND"]
    u = [c[i] - a[i] for i in range(3)]
    v = [d[i] - b[i] for i in range(3)]
    n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    length = math.sqrt(sum(x * x for x in n)) or 1
    return [round(x / length, 3) for x in n]


def superpose(P, Q):
    """Rotation R and shift t that best carry points P onto points Q (Horn 1987)."""
    n = len(P)
    cp = [sum(p[i] for p in P) / n for i in range(3)]
    cq = [sum(q[i] for q in Q) / n for i in range(3)]
    S = [[sum((p[a] - cp[a]) * (q[b] - cq[b]) for p, q in zip(P, Q)) for b in range(3)] for a in range(3)]
    (xx, xy, xz), (yx, yy, yz), (zx, zy, zz) = S
    N = [
        [xx + yy + zz, yz - zy, zx - xz, xy - yx],
        [yz - zy, xx - yy - zz, xy + yx, zx + xz],
        [zx - xz, xy + yx, -xx + yy - zz, yz + zy],
        [xy - yx, zx + xz, yz + zy, -xx - yy + zz],
    ]
    shift = sum(abs(v) for row in N for v in row)
    q = [1.0, 0.0, 0.0, 0.0]
    for _ in range(2000):  # power iteration: the largest eigenvector of N is the best rotation
        q = [sum((N[i][j] + (shift if i == j else 0)) * q[j] for j in range(4)) for i in range(4)]
        norm = math.sqrt(sum(v * v for v in q))
        q = [v / norm for v in q]
    a, b, c, d = q
    R = [
        [a * a + b * b - c * c - d * d, 2 * (b * c - a * d), 2 * (b * d + a * c)],
        [2 * (b * c + a * d), a * a - b * b + c * c - d * d, 2 * (c * d - a * b)],
        [2 * (b * d - a * c), 2 * (c * d + a * b), a * a - b * b - c * c + d * d],
    ]

    def rot(v):
        return [sum(R[i][j] * v[j] for j in range(3)) for i in range(3)]

    rc = rot(cp)
    t = [cq[i] - rc[i] for i in range(3)]

    def move(v):
        return [x + y for x, y in zip(rot(v), t)]

    rmsd = math.sqrt(sum(sum((x - y) ** 2 for x, y in zip(move(p), q)) for p, q in zip(P, Q)) / n)
    return move, rot, rmsd


def first_four(chains):
    return [xyz for ch in sorted(chains)[:4] for _, _, xyz in chains[ch]]


def build(pdb_id, onto=None):
    inputs = [os.path.join(DATA, "raw", "pdb", f"{pdb_id}.pdb")]
    title, chains, hemes = parse(inputs[0])
    ids = sorted(chains)
    first = first_four(chains)
    move, turn, note = (lambda v: v), (lambda v: v), ""
    if onto:
        inputs.append(os.path.join(DATA, "raw", "pdb", f"{onto}.pdb"))
        ref = first_four(parse(inputs[1])[1])
        assert len(ref) == len(first), "the first four chains must match one to one"
        move, turn, rmsd = superpose(first, ref)
        note = f" | laid onto {onto}, mismatch {rmsd:.2f} nm"
        first = ref
    c = [sum(p[i] for p in first) / len(first) for i in range(3)]

    def r(p):
        return [round(v - c[i], 3) for i, v in enumerate(move(p))]

    out = {
        "source": f"Protein Data Bank entry {pdb_id} (rcsb.org/structure/{pdb_id}), CC0",
        "provenance": provenance.record(__file__, inputs, DATA),
        "title": title,
        "chains": [
            {
                "id": ch,
                "start": chains[ch][0][0],
                "seq": "".join(a for _, a, _ in chains[ch]),
                "ca": [v for _, _, xyz in chains[ch] for v in r(xyz)],
            }
            for ch in ids
        ],
        "hemes": [
            {"chain": ch, "fe": r(h["FE"]), "normal": [round(v, 3) for v in turn(normal(h))]}
            for (ch, _), h in sorted(hemes.items())
            if all(k in h for k in ("FE", "NA", "NB", "NC", "ND"))
        ],
    }
    # the residue that differs in sickle-cell haemoglobin: position 6 of each beta chain
    for chn in out["chains"]:
        i = 6 - chn["start"]
        if chn["seq"].startswith("VHL") and 0 <= i < len(chn["seq"]):
            chn["pos6"] = chn["seq"][i]
    dest = os.path.join(DATA, "build", "v0", "structures")
    os.makedirs(dest, exist_ok=True)
    with open(os.path.join(dest, f"{pdb_id}.json"), "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print(
        pdb_id,
        title,
        "|",
        ", ".join(f"{x['id']}:{len(x['seq'])}{' pos6=' + x['pos6'] if 'pos6' in x else ''}" for x in out["chains"]),
        "| hemes",
        len(out["hemes"]),
        note,
    )


if __name__ == "__main__":
    args = sys.argv[1:]
    onto = args[args.index("--onto") + 1] if "--onto" in args else None
    for a in args:
        if a != "--onto" and a != onto:
            build(a, onto)
