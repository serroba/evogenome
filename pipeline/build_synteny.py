#!/usr/bin/env python3
"""Which chimpanzee chromosome matches each stretch of every human chromosome.

Input: the UCSC human-chimpanzee alignment net hg19.panTro6.net.axt.gz (human hg19 is the reference,
chimpanzee panTro6 the other genome). Each block starts with a header line:
  number  human-chrom  human-start  human-end  chimp-chrom  chimp-start  chimp-end  chimp-strand  score
followed by the two aligned sequences and a blank line. Only header lines are read here.

Output: <build>/chimp/synteny.json, with, per human chromosome and per window of 1,000,000 letters of it,
the number of human letters covered by blocks from each chimpanzee chromosome.

Usage: python3 -I pipeline/build_synteny.py path/to/hg19.panTro6.net.axt.gz
"""

import gzip
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # -I leaves the script's own folder off the path
import provenance  # noqa: E402

DATA = os.environ.get("EVOGENOME_DATA_DIR", "/Volumes/home/evogenome-data")
WINDOW = 1_000_000
HUMAN = [str(i) for i in range(1, 23)] + ["X", "Y"]


def plain(name):
    """'chr2A' -> '2A'; None for unplaced pieces, mitochondria and alternative haplotypes."""
    name = name[3:] if name.startswith("chr") else name
    return None if "_" in name or name in ("M", "MT", "Un") else name


def tally(lines):
    """{human chrom: {window: {chimp chrom: letters}}} from header lines of an axt file."""
    out = {}
    for line in lines:
        f = line.split()
        if len(f) != 9 or not f[0].isdigit():
            continue
        h, c = plain(f[1]), plain(f[4])
        if h not in HUMAN or c is None:
            continue
        s, e = int(f[2]) - 1, int(f[3])  # axt is 1-based, inclusive
        win = out.setdefault(h, {})
        while s < e:  # a block can cross window edges
            w = s // WINDOW
            cut = min(e, (w + 1) * WINDOW)
            row = win.setdefault(w, {})
            row[c] = row.get(c, 0) + cut - s
            s = cut
    return out


def summarise(t):
    chroms = {}
    for h in HUMAN:
        win = t.get(h)
        if not win:
            continue
        n = max(win) + 1
        bins = [sorted(win.get(w, {}).items(), key=lambda kv: -kv[1]) for w in range(n)]
        whole = {}
        for row in bins:
            for c, v in row:
                whole[c] = whole.get(c, 0) + v
        chroms[h] = {
            "windows": n,
            "bins": [[[c, v] for c, v in row] for row in bins],  # per window: [chimp chrom, letters], largest first
            "totals": dict(sorted(whole.items(), key=lambda kv: -kv[1])),
        }
    return chroms


def main(path):
    opener = gzip.open if path.endswith(".gz") else open
    with opener(path, "rt", encoding="ascii", errors="replace") as f:
        t = tally(f)
    out = {
        "built_utc": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "source": "UCSC Genome Browser alignment net hg19.panTro6.net.axt.gz",
        "human": "hg19/GRCh37",
        "chimp": "panTro6 (Clint_PTRv2)",
        "window": WINDOW,
        "chromosomes": summarise(t),
        "provenance": provenance.record(__file__, [path], DATA),
    }
    dest = os.path.join(DATA, "build", "v0", "chimp")
    os.makedirs(dest, exist_ok=True)
    with open(os.path.join(dest, "synteny.json"), "w") as f:
        json.dump(out, f, separators=(",", ":"))
    print(f"wrote {dest}/synteny.json: {len(out['chromosomes'])} human chromosomes")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
