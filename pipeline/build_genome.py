#!/usr/bin/env python3
"""Convert one NCBI RefSeq assembly into the static files the explorer reads.

Input  (raw, on the NAS):   <raw>/ncbi/<assembly>/*_genomic.fna.gz, *_genomic.gff.gz,
                            *_protein.faa.gz, *_assembly_report.txt
Output (build, on the NAS): <build>/<slug>/meta.json          organism + chromosome summary
                            <build>/<slug>/seq/<chrom>.seq     one byte per base, upper case
                            <build>/<slug>/genes/<chrom>.json  genes with one transcript each
                            <build>/<slug>/search/             gene search index, in small files (see search_index)
                            <build>/catalog.json               list of organisms

Coordinates in every output file are 0-based, half-open [start, end).

Each protein-coding gene gets ONE representative transcript: the MANE Select
transcript where NCBI tags one (human), otherwise the one with the longest
coding sequence. As a self-check the script translates every representative
coding sequence and compares it with NCBI's own protein record; the match rate
is written to meta.json.

Usage: build_genome.py <slug> [<slug> ...]      (slugs are keys of ORGANISMS)
       build_genome.py --search-only [<slug> ...]   rebuild only the search index, from the built genes/ files
Standard library only.
"""

import gzip
import json
import os
import re
import subprocess
import sys
import time
from collections import defaultdict
from urllib.parse import unquote

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # -I leaves the script's own folder off the path
import provenance  # noqa: E402

DATA_DIR = os.environ.get("EVOGENOME_DATA_DIR", "/Volumes/home/evogenome-data")
RAW = os.path.join(DATA_DIR, "raw", "ncbi")
BUILD = os.path.join(DATA_DIR, "build", "v0")

# Display text is hand-written and needs expert review before public use.
ORGANISMS = {
    "ecoli": dict(
        order=1,
        dir="GCF_000005845.2_ASM584v2",
        common="E. coli",
        kind="Bacterium",
        blurb="A gut bacterium, and the most studied cell on Earth. One circular chromosome, no nucleus.",
    ),
    "yeast": dict(
        order=2,
        dir="GCF_000146045.2_R64",
        common="Baker's yeast",
        kind="Fungus",
        blurb="The single-celled fungus behind bread and beer. Its cells have a nucleus, like yours.",
    ),
    "arabidopsis": dict(
        order=3,
        dir="GCF_000001735.4_TAIR10.1",
        common="Thale cress",
        kind="Plant",
        blurb="A small roadside weed that became the standard plant of genetics.",
    ),
    "fly": dict(
        order=4,
        dir="GCF_000001215.4_Release_6_plus_ISO1_MT",
        common="Fruit fly",
        kind="Insect",
        blurb="The fly that taught us how genes are inherited and how bodies are built.",
    ),
    "bonobo": dict(
        order=5,
        dir="GCF_029289425.2_NHGRI_mPanPan1-v2.1_pri",
        common="Bonobo",
        guide="human",
        kind="Great ape",
        blurb="With chimpanzees, our closest living relative.",
    ),
    "human": dict(
        order=6,
        dir="GCF_000001405.40_GRCh38.p14",
        common="Human",
        kind="Great ape",
        blurb="The human reference genome: a mosaic of several people, not any one person.",
    ),
}

BINS = 240  # gene-density bins per chromosome for the overview
SEARCH_ROWS = 512  # genes per name file of the search index
SEARCH_POSTINGS = 4096  # roughly this many gene numbers per word file

BASES = "TCAG"
STANDARD = dict(
    zip(
        (a + b + c for a in BASES for b in BASES for c in BASES),
        "FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG",
    )
)
# Differences from the standard genetic code, by NCBI translation table number.
TABLE_DIFFS = {
    1: {},
    11: {},
    2: {"AGA": "*", "AGG": "*", "ATA": "M", "TGA": "W"},
    3: {"ATA": "M", "CTT": "T", "CTC": "T", "CTA": "T", "CTG": "T", "TGA": "W"},
    4: {"TGA": "W"},
    5: {"AGA": "S", "AGG": "S", "ATA": "M", "TGA": "W"},
}
COMP = str.maketrans("ACGTN", "TGCAN")


def translate(cds, table):
    code = dict(STANDARD, **TABLE_DIFFS.get(table, {}))
    return "".join(code.get(cds[i : i + 3], "X") for i in range(0, len(cds) - 2, 3))


def search_words(text):
    """The words a description is found by. web/js/search.js splits what is typed the same way."""
    return [w for w in re.findall(r"[a-z0-9]+", text.lower()) if len(w) > 1]


def search_index(rows):
    """Split the gene list into small files so the browser fetches a few kilobytes per search, not the whole list.

    rows: [name, chromosome, start, end, description, biotype] per gene. Returns {relative path: JSON value}:
      n/<i>.json   SEARCH_ROWS genes each, sorted by lower-case name. A gene's number is its place in that order,
                   so gene k is row k % SEARCH_ROWS of file k // SEARCH_ROWS.
      w/<i>.json   [[word, [gene numbers, ascending]], ...] sorted by word: which genes have the word in their
                   description.
      index.json   the first name and first word of every file, so the right file is found by binary search.
    """
    rows = sorted(rows, key=lambda r: r[0].lower())
    files, names, words = {}, [], []
    for i in range(0, len(rows), SEARCH_ROWS):
        names.append(rows[i][0].lower())
        files[f"n/{len(names) - 1}.json"] = rows[i : i + SEARCH_ROWS]
    postings = defaultdict(list)
    for k, r in enumerate(rows):
        for w in sorted(set(search_words(r[4]))):
            postings[w].append(k)
    group, held = [], 0
    for w in sorted(postings):
        group.append([w, postings[w]])
        held += len(postings[w])
        if held >= SEARCH_POSTINGS:
            words.append(group[0][0])
            files[f"w/{len(words) - 1}.json"] = group
            group, held = [], 0
    if group:
        words.append(group[0][0])
        files[f"w/{len(words) - 1}.json"] = group
    files["index.json"] = dict(version=1, genes=len(rows), rows=SEARCH_ROWS, names=names, words=words)
    return files


def write_search(out, rows):
    """Write the search index under <out>/search/. index.json goes last, so a reader never sees it before its files."""
    files = search_index(rows)
    for sub in ("n", "w"):
        os.makedirs(os.path.join(out, "search", sub), exist_ok=True)
    for rel in sorted(files, key=lambda p: p == "index.json"):
        with open(os.path.join(out, "search", rel), "w") as f:
            json.dump(files[rel], f, separators=(",", ":"))
    return len(files)


def search_only(slug):
    """Rebuild the search index of an organism that is already built, from its genes/ files."""
    out = os.path.join(BUILD, slug)
    with open(os.path.join(out, "meta.json")) as f:
        meta = json.load(f)
    rows = []
    for c in meta["chromosomes"]:
        with open(os.path.join(out, "genes", c["name"] + ".json")) as f:
            rows += [[g["n"], c["name"], g["s"], g["e"], g["d"][:80], g["b"]] for g in json.load(f)]
    log(f"== {slug}: search index for {len(rows):,} genes in {write_search(out, rows)} files")


def log(msg):
    print(time.strftime("%H:%M:%S"), msg, flush=True)


def find(dirpath, suffix):
    hits = [f for f in os.listdir(dirpath) if f == os.path.basename(dirpath) + suffix]
    if len(hits) != 1:
        raise SystemExit(f"expected one *{suffix} in {dirpath}, found {hits}")
    return os.path.join(dirpath, hits[0])


def read_report(path):
    """Return (header dict, list of chromosome dicts) for assembled molecules only."""
    header, chroms = {}, []
    with open(path, encoding="utf-8") as f:
        lines = f.readlines()
    for line in lines:
        if line.startswith("#"):
            if ":" in line:
                k, v = line[1:].split(":", 1)
                header[k.strip()] = v.strip()
            continue
        c = line.rstrip("\n").split("\t")
        if c[1] != "assembled-molecule" or c[6] in ("na", ""):
            continue
        name = c[2]
        if name in ("na", ""):  # e.g. E. coli: the single chromosome has no assigned name
            name = "chromosome" if c[3] == "Chromosome" else c[0]
        chroms.append(dict(name=name, acc=c[6], type=c[3], length=int(c[8])))
    return header, chroms


def write_sequences(fna, chroms, outdir):
    """Stream the FASTA once; write each wanted sequence as raw upper-case bytes."""
    os.makedirs(outdir, exist_ok=True)
    by_acc = {c["acc"]: c for c in chroms}
    proc = subprocess.Popen(["gzip", "-dc", fna], stdout=subprocess.PIPE, bufsize=1 << 20)
    out, written, cur = None, 0, None
    tmp = final = ""  # paths of the sequence being written

    def finish():
        # check the length before the file takes its final name, so a short sequence is never left in place
        out.close()
        if written != cur["length"]:
            os.remove(tmp)
            raise AssertionError((cur["name"], written, cur["length"]))
        os.replace(tmp, final)
        log(f"   seq {cur['name']} {written:,} bp")

    done = False  # read to the end: gzip is then exiting by itself, and must not be killed on its way out
    try:
        for line in proc.stdout:
            if line[:1] == b">":
                if out:
                    finish()
                acc = line[1:].split()[0].decode()
                cur, out, written = by_acc.get(acc), None, 0
                if cur:
                    final = os.path.join(outdir, cur["name"] + ".seq")
                    tmp = final + ".tmp"
                    out = open(tmp, "wb", buffering=1 << 20)
            elif out:
                b = line.rstrip().upper()
                out.write(b)
                written += len(b)
        if out:
            finish()
        done = True
    finally:
        if out and not out.closed:
            out.close()
        proc.stdout.close()
        if not done and proc.poll() is None:
            proc.kill()
        code = proc.wait()
    if code != 0:
        raise RuntimeError(f"gzip -dc {fna} exited with {code}")


def parse_attrs(s):
    d = {}
    for part in s.split(";"):
        if "=" in part:
            k, v = part.split("=", 1)
            d[k] = unquote(v)
    return d


def guide_lengths(slug):
    """Coding length of each gene's representative transcript in an already-built organism."""
    out = {}
    gdir = os.path.join(BUILD, slug, "genes")
    for f in os.listdir(gdir):
        with open(os.path.join(gdir, f)) as fh:
            genes = json.load(fh)
        for g in genes:
            cds = g.get("tx", {}).get("cds")
            if cds and g["tx"].get("mane"):
                out[g["n"]] = sum(e - s for s, e in cds)
    return out


def read_gff(gff, chroms, guide=None):
    """Return {chrom name: [gene dict, ...]} with one representative transcript per gene.

    Preference: MANE Select; else, if `guide` knows a gene of the same name in a
    close relative, the transcript whose coding length is closest to it (this
    avoids picking long read-through transcripts); else the longest coding sequence.
    """
    name_of = {c["acc"]: c["name"] for c in chroms}
    by_acc = {c["acc"]: c for c in chroms}
    genes, txs = {}, {}
    for line in gzip.open(gff, "rt", encoding="utf-8"):
        if line[0] == "#":
            continue
        c = line.rstrip("\n").split("\t")
        if len(c) < 9 or c[0] not in name_of:
            continue
        ftype, start, end = c[2], int(c[3]) - 1, int(c[4])
        # the shape of each molecule, for the 3D overview: is it a circle, and where is its centromere
        if ftype == "region":
            if "Is_circular=true" in c[8]:
                by_acc[c[0]]["circular"] = True
            continue
        if ftype == "centromere":
            by_acc[c[0]]["cen"] = [start, end]
            continue
        if ftype in ("cDNA_match", "match"):
            continue
        a = parse_attrs(c[8])
        fid, parent = a.get("ID"), a.get("Parent")
        if ftype in ("gene", "pseudogene"):
            gid = next((x.split(":")[1] for x in a.get("Dbxref", "").split(",") if x.startswith("GeneID:")), "")
            genes[fid] = dict(
                chrom=name_of[c[0]],
                id=gid,
                n=a.get("Name") or a.get("gene") or a.get("locus_tag") or fid,
                lt=a.get("locus_tag", ""),
                d=a.get("description", ""),
                b=a.get("gene_biotype") or ("pseudogene" if ftype == "pseudogene" else "other"),
                s=start,
                e=end,
                st=1 if c[6] == "+" else -1,
                txs=[],
            )
        elif ftype in ("exon", "CDS"):
            tx = txs.get(parent)
            if tx is None and parent in genes:  # bacteria: CDS hangs directly off the gene
                tx = txs[parent] = dict(id="", mane=False, ex=[], cds=[], pid="", tt=1, x=False, d="")
                genes[parent]["txs"].append(tx)
            if tx is None:
                continue
            if ftype == "exon":
                tx["ex"].append((start, end))
            else:
                tx["cds"].append((start, end))
                tx["pid"] = tx["pid"] or a.get("protein_id", "")
                tx["d"] = tx["d"] or a.get("product", "")
                tx["tt"] = int(a.get("transl_table", tx["tt"]))
                if "exception" in a or "transl_except" in a or a.get("partial") == "true":
                    tx["x"] = True
        elif parent in genes:  # mRNA, lnc_RNA, tRNA, gene segments, ...
            tx = txs[fid] = dict(
                id=a.get("transcript_id", ""),
                mane="MANE Select" in a.get("tag", ""),
                ex=[],
                cds=[],
                pid="",
                tt=1,
                x=False,
                d=a.get("product", ""),
            )
            genes[parent]["txs"].append(tx)

    def span(segs):
        return sum(e - s for s, e in segs)

    out = defaultdict(list)
    for g in genes.values():
        cands = g.pop("txs")
        g["ntx"] = len(cands)
        if cands:
            want = (guide or {}).get(g["n"])
            if want and not any(t["mane"] for t in cands) and any(t["cds"] for t in cands):
                best = min((t for t in cands if t["cds"]), key=lambda t: (abs(span(t["cds"]) - want), -span(t["ex"])))
                g["guided"] = 1
            else:
                best = max(cands, key=lambda t: (t["mane"], span(t["cds"]), span(t["ex"])))
            cds = sorted(set(best["cds"]))
            ex = sorted(set(best["ex"])) or cds
            g["tx"] = dict(id=best["id"], ex=ex, cds=cds, pid=best["pid"])
            if best["mane"]:
                g["tx"]["mane"] = 1
            if best["tt"] != 1:
                g["tx"]["tt"] = best["tt"]
            if best["x"]:
                g["tx"]["x"] = 1
            if not g["d"]:
                g["d"] = best["d"]
        out[g.pop("chrom")].append(g)
    for lst in out.values():
        lst.sort(key=lambda g: (g["s"], g["e"]))
    return out


def read_proteins(faa):
    prots, pid, buf = {}, None, []
    for line in gzip.open(faa, "rt"):
        if line[0] == ">":
            if pid:
                prots[pid] = "".join(buf)
            pid, buf = line[1:].split()[0], []
        else:
            buf.append(line.strip())
    if pid:
        prots[pid] = "".join(buf)
    return prots


def verify(genes_by_chrom, prots, seqdir):
    """Translate each representative CDS and compare it with NCBI's protein record."""
    stats = dict(checked=0, matched=0, skipped_exceptions=0)
    for chrom, genes in genes_by_chrom.items():
        with open(os.path.join(seqdir, chrom + ".seq"), "rb") as f:
            seq = f.read().decode("ascii")
        for g in genes:
            tx = g.get("tx")
            if not tx or not tx["cds"] or tx["pid"] not in prots:
                continue
            if tx.get("x"):
                stats["skipped_exceptions"] += 1
                continue
            cds = "".join(seq[s:e] for s, e in tx["cds"])
            if g["st"] < 0:
                cds = cds.translate(COMP)[::-1]
            prot = translate(cds, tx.get("tt", 1)).rstrip("*")
            stats["checked"] += 1
            if "M" + prot[1:] == prots[tx["pid"]]:
                stats["matched"] += 1
            else:
                tx["x"] = 1  # the simple model does not reproduce this protein; flag it for the UI
        del seq
    return stats


def build(slug):
    cfg = ORGANISMS[slug]
    src, out = os.path.join(RAW, cfg["dir"]), os.path.join(BUILD, slug)
    os.makedirs(os.path.join(out, "genes"), exist_ok=True)
    log(f"== {slug}: {cfg['dir']}")
    inputs = [find(src, s) for s in ("_assembly_report.txt", "_genomic.fna.gz", "_genomic.gff.gz", "_protein.faa.gz")]
    if cfg.get("guide"):
        inputs.append(
            os.path.join(BUILD, cfg["guide"], "meta.json")
        )  # whose gene lengths guided the choice of transcript
    header, chroms = read_report(inputs[0])

    seqdir = os.path.join(out, "seq")
    if all(
        os.path.exists(os.path.join(seqdir, c["name"] + ".seq"))
        and os.path.getsize(os.path.join(seqdir, c["name"] + ".seq")) == c["length"]
        for c in chroms
    ):
        log("   sequences already built")
    else:
        write_sequences(find(src, "_genomic.fna.gz"), chroms, seqdir)

    log("   reading annotation")
    guide = guide_lengths(cfg["guide"]) if cfg.get("guide") else None
    genes_by_chrom = read_gff(find(src, "_genomic.gff.gz"), chroms, guide)
    log("   checking translations against NCBI proteins")
    stats = verify(genes_by_chrom, read_proteins(find(src, "_protein.faa.gz")), seqdir)
    log(f"   {stats}")

    search, counts = [], defaultdict(int)
    for c in chroms:
        genes = genes_by_chrom.get(c["name"], [])
        bins = [0] * BINS
        for g in genes:
            counts[g["b"]] += 1
            if g["b"] == "protein_coding":
                bins[min(BINS - 1, (g["s"] + g["e"]) // 2 * BINS // c["length"])] += 1
            search.append([g["n"], c["name"], g["s"], g["e"], g["d"][:80], g["b"]])
        c["genes"] = len(genes)
        c["coding"] = sum(g["b"] == "protein_coding" for g in genes)
        c["density"] = bins
        with open(os.path.join(out, "genes", c["name"] + ".json"), "w") as f:
            json.dump(genes, f, separators=(",", ":"))
    write_search(out, search)

    meta = dict(
        slug=slug,
        common=cfg["common"],
        kind=cfg["kind"],
        blurb=cfg["blurb"],
        order=cfg["order"],
        scientific=header.get("Organism name", "").split(" (")[0],
        assembly=header.get("Assembly name", ""),
        accession=header.get("RefSeq assembly accession", ""),
        assembly_date=header.get("Date", ""),
        source="NCBI RefSeq",
        source_dir=cfg["dir"],
        built_utc=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        provenance=provenance.record(__file__, inputs, DATA_DIR),
        length=sum(c["length"] for c in chroms),
        genes=dict(counts),
        translation_check=stats,
        chromosomes=chroms,
    )
    with open(os.path.join(out, "meta.json"), "w") as f:
        json.dump(meta, f, separators=(",", ":"))

    cat_path = os.path.join(BUILD, "catalog.json")
    cat = []
    if os.path.exists(cat_path):
        with open(cat_path) as f:
            cat = json.load(f)
    cat = [o for o in cat if o["slug"] != slug]
    cat.append(
        {
            k: meta[k]
            for k in (
                "slug",
                "common",
                "kind",
                "blurb",
                "order",
                "scientific",
                "assembly",
                "accession",
                "length",
                "genes",
            )
        },
    )
    cat[-1]["chromosomes"] = len(chroms)  # not dict | dict: the NAS runs Python 3.8
    cat.sort(key=lambda o: o["order"])
    with open(cat_path, "w") as f:
        json.dump(cat, f, indent=1)
    log(f"   done: {meta['length']:,} bp, {sum(counts.values()):,} genes")


if __name__ == "__main__":
    only = "--search-only" in sys.argv[1:]
    slugs = [a for a in sys.argv[1:] if a != "--search-only"] or list(ORGANISMS)
    for s in slugs:
        if s not in ORGANISMS:
            raise SystemExit(f"unknown organism '{s}'; choose from {', '.join(ORGANISMS)}")
    for s in slugs:
        (search_only if only else build)(s)
