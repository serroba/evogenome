#!/usr/bin/env python3
"""Match the genes of every pair of organisms: the files behind the "Compare two" chapter.

1. Proteins: for each organism, one protein per protein-coding gene, translated by this project's own code
   from the representative transcript that build_genome.py chose and the DNA it wrote:
       <build>/compare/proteins/<slug>.fa  >NAME@CHROM:START  (START is 0-based)
2. Matches: `evo match` (rust/evo/src/matches.rs) on every pair of organisms, both directions in one run:
       <build>/compare/raw/<a>__<b>.tsv    reciprocal best hits, as evo writes them
3. For the site, per pair:
       <build>/compare/<a>__<b>.json      {"a", "b", "proteins": {slug: count}, "matches": [...]}
   with one match per row: [name_a, chrom_a, start_a, end_a, name_b, chrom_b, start_b, end_b,
   percent identical, bits]. <a> is the organism that comes first in build_genome.ORGANISMS.
   And <build>/compare/index.json, the pairs and how many genes each shares, with its provenance: each
   organism's meta.json (which holds the genome build's own provenance) and protein file, this script, and
   the SHA-256 of the evo binary that matched them.

Usage: build_matches.py [--force]     (needs rust/target/release/evo; build it with cargo first)
Standard library only.
"""

import itertools
import json
import os
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import provenance  # noqa: E402
from build_genome import BUILD, COMP, DATA_DIR, ORGANISMS, translate  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EVO = os.path.join(ROOT, "rust", "target", "release", "evo")
OUT = os.path.join(BUILD, "compare")
MIN_LENGTH = 30  # shorter proteins are left out: too short to match with confidence


def log(msg):
    print(time.strftime("%H:%M:%S"), msg, flush=True)


def read_json(path):
    with open(path) as f:
        return json.load(f)


def read_text(path):
    with open(path, "rb") as f:
        return f.read().decode("ascii")


def gene_key(name, chrom, start):
    return f"{name}@{chrom}:{start}"


def protein_of(gene, seq):
    """The gene's protein, from its representative coding pieces in `seq` (the chromosome's letters).
    None for genes without coding pieces. A final stop is dropped; inner stops stay as '*'."""
    tx = gene.get("tx")
    if not tx or not tx.get("cds"):
        return None
    cds = "".join(seq[s:e] for s, e in tx["cds"])
    if gene["st"] < 0:
        cds = cds.translate(COMP)[::-1]
    prot = translate(cds, tx.get("tt", 1))
    return prot[:-1] if prot.endswith("*") else prot


def proteins_path(slug):
    return os.path.join(OUT, "proteins", slug + ".fa")


def write_proteins(slug):
    """<build>/compare/proteins/<slug>.fa. Returns how many proteins it holds."""
    out = os.path.join(BUILD, slug)
    meta = read_json(os.path.join(out, "meta.json"))
    os.makedirs(os.path.dirname(proteins_path(slug)), exist_ok=True)
    n, tmp = 0, proteins_path(slug) + ".part"
    with open(tmp, "w") as f:
        for c in meta["chromosomes"]:
            if c["type"] != "Chromosome":
                continue  # organelle genes are left out: they are copied and inherited differently
            genes = read_json(os.path.join(out, "genes", c["name"] + ".json"))
            seq = None
            for g in genes:
                if g["b"] != "protein_coding" or not g.get("tx", {}).get("cds"):
                    continue
                if seq is None:
                    seq = read_text(os.path.join(out, "seq", c["name"] + ".seq"))
                p = protein_of(g, seq)
                if p and len(p) >= MIN_LENGTH:
                    f.write(f">{gene_key(g['n'], c['name'], g['s'])}\n{p}\n")
                    n += 1
    os.replace(tmp, proteins_path(slug))
    return n


def genes_by_key(slug):
    """{gene key: [name, chrom, start, end]} for the organism's protein-coding genes."""
    out, meta = os.path.join(BUILD, slug), read_json(os.path.join(BUILD, slug, "meta.json"))
    found = {}
    for c in meta["chromosomes"]:
        for g in read_json(os.path.join(out, "genes", c["name"] + ".json")):
            if g["b"] == "protein_coding":
                found[gene_key(g["n"], c["name"], g["s"])] = [g["n"], c["name"], g["s"], g["e"]]
    return found


def site_rows(tsv_lines, genes_a, genes_b):
    """Rows for the site from `evo match` lines, sorted by the first organism's chromosome order and position."""
    rows = []
    for line in tsv_lines:
        f = line.rstrip("\n").split("\t")
        if len(f) != 12:
            continue
        a, b = genes_a.get(f[0]), genes_b.get(f[1])
        if not a or not b:
            continue
        identical, columns = int(f[3]), int(f[5])
        rows.append([*a, *b, round(100 * identical / columns), round(float(f[2]))])
    return rows


def chrom_order(slug):
    meta = read_json(os.path.join(BUILD, slug, "meta.json"))
    return {c["name"]: i for i, c in enumerate(meta["chromosomes"])}


def main():
    force = "--force" in sys.argv
    if not os.path.exists(EVO):
        sys.exit(f"{EVO} not found: cargo build --release --manifest-path rust/Cargo.toml")
    slugs = sorted(
        (s for s in ORGANISMS if os.path.exists(os.path.join(BUILD, s, "meta.json"))),
        key=lambda s: ORGANISMS[s]["order"],
    )
    counts = {}
    for s in slugs:
        fa = proteins_path(s)
        if force or not os.path.exists(fa):
            log(f"   proteins: {s}")
            write_proteins(s)
        counts[s] = read_text(fa).count(">")
    log(f"== proteins: {counts}")

    os.makedirs(os.path.join(OUT, "raw"), exist_ok=True)
    index = []
    for a, b in itertools.combinations(slugs, 2):
        name = f"{a}__{b}"
        raw = os.path.join(OUT, "raw", name + ".tsv")
        fa_a, fa_b = proteins_path(a), proteins_path(b)
        if (
            force
            or not os.path.exists(raw)
            or os.path.getmtime(raw) < max(os.path.getmtime(fa_a), os.path.getmtime(fa_b))
        ):
            t = time.time()
            with open(raw + ".part", "w") as f:
                subprocess.run([EVO, "match", fa_a, fa_b], stdout=f, check=True)
            os.replace(raw + ".part", raw)
            log(f"   matched {name} in {time.time() - t:.0f} s")
        order = chrom_order(a)
        rows = site_rows(read_text(raw).splitlines(), genes_by_key(a), genes_by_key(b))
        rows.sort(key=lambda r: (order.get(r[1], 999), r[2]))
        with open(os.path.join(OUT, name + ".json"), "w") as f:
            json.dump(dict(a=a, b=b, proteins={a: counts[a], b: counts[b]}, matches=rows), f, separators=(",", ":"))
        index.append(dict(a=a, b=b, matches=len(rows), proteins={a: counts[a], b: counts[b]}))
        log(f"== {name}: {len(rows):,} matched genes ({counts[a]:,} and {counts[b]:,} proteins)")
    method = dict(
        proteins="one per protein-coding gene: the representative transcript chosen by build_genome.py, "
        "translated by this project",
        matching="reciprocal best hits of Smith-Waterman alignments (BLOSUM62, gaps 11/1), "
        "at least 50 bits and half the shorter protein",
        source="NCBI RefSeq annotations, as listed in each organism's meta.json",
        evo_sha256=provenance.digest(EVO, "sha256"),
    )
    inputs = [os.path.join(BUILD, s, "meta.json") for s in slugs] + [proteins_path(s) for s in slugs]
    with open(os.path.join(OUT, "index.json"), "w") as f:
        json.dump(
            dict(pairs=index, method=method, provenance=provenance.record(__file__, inputs, DATA_DIR)), f, indent=1
        )


if __name__ == "__main__":
    main()
