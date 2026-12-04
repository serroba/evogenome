#!/usr/bin/env python3
"""Three kinds of human, letter by letter: the files behind the "Three kinds of human" chapter.

Everything here is on the old human reference hg19/GRCh37, which the archaic genomes, 1000 Genomes and the
chimpanzee alignment share. Only the gene positions are moved to GRCh38, the reference the rest of the site uses.

1. Chimpanzee letters: `evo chimp` (rust/evo/src/three.rs) splits UCSC's net alignment of hg19 to the chimpanzee
   genome panTro6 into one file per chromosome:
       <build>/three/chimp/<chrom>.bin
2. Patterns: `evo three`, per chromosome, walks the Altai Neandertal, the Denisovan, the 2,504 living people of
   1000 Genomes and the chimpanzee together. The archaic genomes are read from their compact copies
   (`evo build calls`) when both exist, which is much faster, and from their VCFs otherwise; the answer is the same.
   At each letter all of them can be read, it takes the chimpanzee's letter as the older one and records who
   carries the other, the newer letter:
       <build>/three/raw/<chrom>.tsv         per 100,000 letters: the 27 patterns and nine sums (see three.rs)
       <build>/three/raw/<chrom>.sites.tsv   every letter where some, but not all, of them carry a newer letter
3. For the site, <build>/three/genome.json:
       totals, the patterns grouped by who carries the newer letter (GROUPS), how often two genomes differ,
       per chromosome the groups in windows of 1,000,000 letters, and for the genes of build_archaic.py every
       letter inside the gene where they differ, at its GRCh38 position.

Usage: build_three.py [--force] [--jobs N]    (needs rust/target/release/evo; build it with cargo first)
Standard library only.
"""

import concurrent.futures
import glob
import json
import os
import subprocess
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # -I leaves the script's own folder off the path
import provenance  # noqa: E402

DATA_DIR = os.environ.get("EVOGENOME_DATA_DIR", "/Volumes/home/evogenome-data")
BUILD = os.path.join(DATA_DIR, "build", "v0")
RAW = os.path.join(DATA_DIR, "raw")
OUT = os.path.join(BUILD, "three")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EVO = os.path.join(ROOT, "rust", "target", "release", "evo")

ARCHAIC = os.path.join(RAW, "mpi-eva", "VCF")
PEOPLE = os.path.join(RAW, "1000genomes", "phase3")
MASK = os.path.join(PEOPLE, "20141020.strict_mask.whole_genome.bed")
PANEL = os.path.join(PEOPLE, "integrated_call_samples_v3.20130502.ALL.panel")
AXT = os.path.join(RAW, "ucsc", "hg19.panTro6", "hg19.panTro6.net.axt.gz")
CALLS = os.path.join(BUILD, "calls")  # evo build calls
REFERENCE = os.path.join(BUILD, "reference", "GRCh37")

CHROMS = [str(i) for i in range(1, 23)] + ["X"]
WINDOW = 100_000  # what evo writes
SITE_WINDOW = 1_000_000  # what the site gets
PATTERNS = 27
SUM_NAMES = [
    "living_neandertal",
    "living_denisovan",
    "neandertal_denisovan",
    "living_chimpanzee",
    "neandertal_chimpanzee",
    "denisovan_chimpanzee",
    "living_living",
    "neandertal_own",
    "denisovan_own",
]


def group_of(n, d, s):
    """Who carries the newer letter: n and d are the Neandertal's and the Denisovan's copies (0-2), s is living
    people (0 none, 1 some, 2 all)."""
    if n == d == s == 0:
        return "none"
    if n == 2 and d == 2 and s == 2:
        return "everyone"
    who = ("n" if n else "") + ("d" if d else "") + ("s" if s else "")
    if who == "s":
        return "us_all" if s == 2 else "us_some"
    return {"n": "nean", "d": "deni", "nd": "archaic", "ns": "nean_us", "ds": "deni_us", "nds": "all_partly"}[who]


GROUPS = ["everyone", "us_all", "us_some", "nean", "deni", "archaic", "nean_us", "deni_us", "all_partly", "none"]
PATTERN_GROUP = [group_of(p // 9, p // 3 % 3, p % 3) for p in range(PATTERNS)]


def log(msg):
    print(time.strftime("%H:%M:%S"), msg, flush=True)


def read_json(path):
    with open(path) as f:
        return json.load(f)


def inputs_of(chrom):
    """The four genomes' files for one chromosome, or None if one is missing. The archaic genomes are their
    compact copies when both exist, else their VCFs."""
    copies = [os.path.join(CALLS, who, f"{chrom}.calls") for who in ("Altai", "Denisova")]
    if all(os.path.exists(f) for f in copies) and os.path.exists(os.path.join(REFERENCE, f"{chrom}.bin")):
        altai, deni = copies
    else:
        altai, deni = (os.path.join(ARCHAIC, who, f"chr{chrom}_mq25_mapab100.vcf.gz") for who in ("Altai", "Denisova"))
    people = sorted(glob.glob(os.path.join(PEOPLE, f"ALL.chr{chrom}.phase3_*.genotypes.vcf.gz")))
    chimp = os.path.join(OUT, "chimp", f"{chrom}.bin")
    files = [altai, deni, people[-1] if people else "", MASK, chimp]
    return files if all(os.path.exists(f) for f in files) else None


def made_from_vcf(calls):
    """The VCF a compact copy was made from: <calls>/<who>/<chrom>.calls -> raw/mpi-eva/VCF/<who>/chr<chrom>_..."""
    who, chrom = os.path.basename(os.path.dirname(calls)), os.path.basename(calls)[: -len(".calls")]
    return os.path.join(ARCHAIC, who, f"chr{chrom}_mq25_mapab100.vcf.gz")


def run_chromosome(chrom, files, force):
    raw = os.path.join(OUT, "raw", f"{chrom}.tsv")
    if not force and os.path.exists(raw) and os.path.getmtime(raw) >= os.path.getmtime(EVO):
        return False
    sites = os.path.join(OUT, "raw", f"{chrom}.sites.tsv")
    reference = ["--reference", REFERENCE] if files[0].endswith(".calls") else []
    with open(raw + ".part", "w") as f:
        subprocess.run(
            [EVO, "three", *files, "--window", str(WINDOW), "--sites", sites + ".part", *reference],
            stdout=f,
            check=True,
        )
    os.replace(sites + ".part", sites)
    os.replace(raw + ".part", raw)
    return True


def parse_row(line):
    """One `evo three` line: (window, compared, skipped, the 27 pattern counts, the nine sums)."""
    f = line.rstrip("\n").split("\t")
    return int(f[1]), int(f[2]), int(f[3]), [int(x) for x in f[4 : 4 + PATTERNS]], [float(x) for x in f[4 + PATTERNS :]]


def summarise(rows_by_chrom):
    """Totals over every chromosome, and per chromosome the groups in windows of SITE_WINDOW letters."""
    k = SITE_WINDOW // WINDOW
    total = dict(compared=0, skipped=0, patterns=[0] * PATTERNS, sums=[0.0] * len(SUM_NAMES))
    chroms = {}
    for chrom, rows in rows_by_chrom.items():
        n_bins = max((r[0] for r in rows), default=-1) // k + 1
        bins = [[0] * (1 + len(GROUPS) - 1) for _ in range(n_bins)]  # compared, then every group but "none"
        for w, compared, skipped, pats, sums in rows:
            total["compared"] += compared
            total["skipped"] += skipped
            for i, x in enumerate(pats):
                total["patterns"][i] += x
            for i, x in enumerate(sums):
                total["sums"][i] += x
            b = bins[w // k]
            b[0] += compared
            for p, x in enumerate(pats):
                g = PATTERN_GROUP[p]
                if g != "none":
                    b[1 + GROUPS.index(g)] += x
        chroms[chrom] = bins
    groups = dict.fromkeys(GROUPS, 0)
    for p, x in enumerate(total["patterns"]):
        groups[PATTERN_GROUP[p]] += x
    per_1000 = {
        name: round(1000 * s / total["compared"], 4) if total["compared"] else 0.0
        for name, s in zip(SUM_NAMES, total["sums"])
    }
    return dict(
        compared=total["compared"],
        skipped=total["skipped"],
        patterns=total["patterns"],
        groups=groups,
        differ_per_1000=per_1000,
        window=SITE_WINDOW,
        group_order=GROUPS[:-1],
        chromosomes=chroms,
    )


def gene_spans():
    """The genes of build_archaic.py with an established hg19 <-> GRCh38 shift, from its per-gene files."""
    out = {}
    for who in ("Altai", "Denisova"):
        index = os.path.join(BUILD, "archaic", who, "index.json")
        if not os.path.exists(index):
            continue
        for gene in read_json(index)["genes"]:
            if gene not in out:
                g = read_json(os.path.join(BUILD, "archaic", who, gene + ".json"))
                out[gene] = dict(gene=gene, chrom=g["chrom"], start=g["start"], end=g["end"], shift=g["hg19_shift"])
    return [out[k] for k in sorted(out)]


def gene_sites(span, sites_path, seq, cds):
    """The letters of one gene where the four differ, moved to GRCh38 (0-based) and checked against its letters:
    [pos, reference, chimpanzee, newer letter, Neandertal copies, Denisovan copies, living (0-2), share, coding]."""
    lo, hi = span["start"] + span["shift"], span["end"] - 1 + span["shift"]  # hg19, 1-based
    rows = []
    with open(sites_path) as f:
        for line in f:
            p19, ref, chimp, newer, n, d, s, share = line.rstrip("\n").split("\t")
            p19 = int(p19)
            if p19 < lo:
                continue
            if p19 > hi:
                break
            p = p19 - span["shift"]
            if seq[p - span["start"]] != ref:
                continue  # the two references disagree here
            rows.append([p, ref, chimp, newer, int(n), int(d), int(s), float(share), any(a <= p < b for a, b in cds)])
    return rows


def genes(chroms_done):
    out = []
    for span in gene_spans():
        sites = os.path.join(OUT, "raw", f"{span['chrom']}.sites.tsv")
        if span["chrom"] not in chroms_done or not os.path.exists(sites):
            continue
        annotated = read_json(os.path.join(BUILD, "human", "genes", span["chrom"] + ".json"))
        g = next((x for x in annotated if x["n"] == span["gene"] and x["s"] == span["start"]), None)
        cds = [tuple(c) for c in (g or {}).get("tx", {}).get("cds", [])]
        with open(os.path.join(BUILD, "human", "seq", span["chrom"] + ".seq"), "rb") as f:
            f.seek(span["start"])
            seq = f.read(span["end"] - span["start"]).decode("ascii").upper()
        rows = gene_sites(span, sites, seq, cds)
        out.append(
            dict(gene=span["gene"], chrom=span["chrom"], start=span["start"], end=span["end"], cds=cds, sites=rows)
        )
        log(f"   {span['gene']}: {len(rows)} letters where they differ ({sum(r[8] for r in rows)} coding)")
    return out


def people_count():
    with open(PANEL) as f:
        return sum(1 for line in f if line.strip()) - 1  # one header line


def main():
    force = "--force" in sys.argv
    jobs = int(sys.argv[sys.argv.index("--jobs") + 1]) if "--jobs" in sys.argv else 4
    if not os.path.exists(EVO):
        sys.exit(f"{EVO} not found: cargo build --release --manifest-path rust/Cargo.toml")
    os.makedirs(os.path.join(OUT, "raw"), exist_ok=True)
    if force or not all(os.path.exists(os.path.join(OUT, "chimp", f"{c}.bin")) for c in CHROMS):
        log("== chimpanzee letters")
        with subprocess.Popen(["gzip", "-dc", AXT], stdout=subprocess.PIPE) as gz:
            subprocess.run([EVO, "chimp", os.path.join(OUT, "chimp")], stdin=gz.stdout, check=True)
        if gz.returncode:
            sys.exit(f"gzip -dc {AXT} failed")

    ready = {c: inputs_of(c) for c in CHROMS}
    ready = {c: f for c, f in ready.items() if f}
    with concurrent.futures.ThreadPoolExecutor(max_workers=jobs) as pool:
        work = {pool.submit(run_chromosome, c, f, force): c for c, f in ready.items()}
        for done in concurrent.futures.as_completed(work):
            if done.result():
                log(f"   chromosome {work[done]} done")
    rows = {}
    for c in ready:
        with open(os.path.join(OUT, "raw", f"{c}.tsv")) as f:
            rows[c] = [parse_row(line) for line in f if line.strip()]
    meta = summarise(rows)
    log(f"== {meta['compared']:,} letters compared on {len(rows)} chromosomes: {meta['groups']}")
    meta["genes"] = genes(set(rows))
    meta["people"] = people_count()
    meta["reference"] = "hg19/GRCh37 (gene positions moved to GRCh38)"
    meta["min_gq"] = 30
    meta["method"] = dict(
        compared="letters where the Altai Neandertal and the Denisovan both have a confident call (genotype quality "
        "30 or more, in the stretches the original study marked as reliably mappable), the 1000 Genomes strict mask "
        "marks living people's calls as reliable, the chimpanzee has an aligned letter, and no more than two "
        "different letters occur among them",
        older_letter="the chimpanzee's (panTro6, aligned to hg19 by UCSC)",
        living="1000 Genomes phase 3: no row means everyone carries the reference letter",
        evo_sha256=provenance.digest(EVO, "sha256"),
    )
    inputs = [AXT, PANEL] + [f for files in ready.values() for f in files[:4]]
    made_from = [made_from_vcf(f) for f in inputs if f.endswith(".calls")]  # the VCFs behind the compact copies
    inputs += [f for f in made_from if f and os.path.exists(f)]
    meta["provenance"] = provenance.record(__file__, inputs, DATA_DIR)
    with open(os.path.join(OUT, "genome.json"), "w") as f:
        json.dump(meta, f, separators=(",", ":"))


if __name__ == "__main__":
    main()
