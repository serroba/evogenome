#!/usr/bin/env python3
"""Genome-wide numbers for the "relatives" chapter, from the per-chromosome counts.

Input (made by `evo vcf count` and `evo vcf pair` from rust/, one file per chromosome):
  <counts>/<Individual>/<chrom>.tsv   chrom, Mb window, confident calls, one-copy differences,
                                      two-copy differences
  <counts>/<A>_vs_<B>/<chrom>.tsv     chrom, Mb window, sites, A-vs-reference, B-vs-reference, A-vs-B,
                                      A one-copy, B one-copy

Output: <build>/archaic/genome.json

"Differences per 1,000 letters" counts a difference on both copies as 1 and on one of the two copies as 1/2,
which is the chance that one randomly picked copy of the letter differs. Only letters with a confident call
(genotype quality 30 or more, in the stretches the original study marked as reliably mappable) count.

Usage: python3 -I pipeline/build_relatives.py COUNTS_DIR
"""

import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # -I leaves the script's own folder off the path
import provenance  # noqa: E402

DATA = os.environ.get("EVOGENOME_DATA_DIR", "/Volumes/home/evogenome-data")
CHROMS = [str(i) for i in range(1, 23)] + ["X"]


def rows(path):
    with open(path) as f:
        return [line.rstrip("\n").split("\t") for line in f if line.strip()]


def main(counts):
    out = {
        "built_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "reference": "hg19/GRCh37",
        "min_gq": 30,
        "window": 1_000_000,
        "individuals": {},
        "pairs": {},
    }
    inputs = []  # every counts file read
    for who in ("Altai", "Denisova", "Vindija33.19"):
        d = os.path.join(counts, who)
        if not os.path.isdir(d):
            continue
        chroms, tot = {}, [0, 0, 0]
        for c in CHROMS:
            p = os.path.join(d, f"{c}.tsv")
            if not os.path.exists(p):
                continue
            inputs.append(p)
            bins = [[int(r[2]), int(r[3]), int(r[4])] for r in rows(p)]
            chroms[c] = bins
            for b in bins:
                for i in range(3):
                    tot[i] += b[i]
        if not chroms:
            continue
        call, het, hom = tot
        out["individuals"][who] = {
            "chromosomes_done": len(chroms),
            "confident_letters": call,
            "one_copy": het,
            "both_copies": hom,
            "per_1000_vs_reference": round(1000 * (hom + het / 2) / call, 3),
            "own_copies_differ_per_1000": round(1000 * het / call, 3),
            "bins": chroms,  # per chromosome, per 1 Mb: [confident calls, one-copy differences, two-copy differences]
        }
    for name in sorted(os.listdir(counts)):
        if "_vs_" not in name:
            continue
        tot, done = [0.0] * 6, 0
        for c in CHROMS:
            p = os.path.join(counts, name, f"{c}.tsv")
            if not os.path.exists(p):
                continue
            done += 1
            inputs.append(p)
            for r in rows(p):
                for i in range(6):
                    tot[i] += float(r[2 + i])
        if not done or not tot[0]:
            continue
        n, aR, bR, aB, hA, hB = tot
        a, b = name.split("_vs_")
        out["pairs"][name] = {
            "a": a,
            "b": b,
            "chromosomes_done": done,
            "letters_compared": int(n),
            "per_1000": {
                f"{a}_vs_reference": round(1000 * aR / n, 3),
                f"{b}_vs_reference": round(1000 * bR / n, 3),
                f"{a}_vs_{b}": round(1000 * aB / n, 3),
            },
            "own_copies_differ_per_1000": {a: round(1000 * hA / n, 3), b: round(1000 * hB / n, 3)},
        }
    out["provenance"] = provenance.record(__file__, inputs, DATA)
    dest = os.path.join(DATA, "build", "v0", "archaic", "genome.json")
    with open(dest, "w") as f:
        json.dump(out, f, separators=(",", ":"))
    for who, v in out["individuals"].items():
        print(
            f"{who}: {v['chromosomes_done']} chromosomes, {v['confident_letters']:,} confident letters, "
            f"{v['per_1000_vs_reference']} per 1000 vs reference, "
            f"own copies differ {v['own_copies_differ_per_1000']} per 1000"
        )
    for k, v in out["pairs"].items():
        print(
            k,
            v["chromosomes_done"],
            "chromosomes,",
            f"{v['letters_compared']:,}",
            "letters:",
            v["per_1000"],
            v["own_copies_differ_per_1000"],
        )
    print("wrote", dest)


if __name__ == "__main__":
    main(sys.argv[1])
