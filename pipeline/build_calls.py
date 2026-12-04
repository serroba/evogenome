#!/usr/bin/env python3
"""Compact copies of the archaic genomes, read once from their VCFs.

The MPI-EVA VCFs list every letter of the genome, about 50 GB of compressed text per genome, and every comparison
used to stream them in full. This step reads each one once and keeps what the comparisons need: per position,
whether there is a confident call and, where one differs from the reference, which letter. The copies are
a few percent of the size and give exactly the same rows back (see rust/evo/src/calls.rs).

1. Reference letters: `evo reference` splits the GRCh37 FASTA of 1000 Genomes into one file per chromosome:
       <build>/reference/GRCh37/<chrom>.bin
2. Compact copies: `evo compact`, per genome and chromosome:
       <build>/calls/<who>/<chrom>.calls
       <build>/calls/<who>/<chrom>.report.tsv   what it kept: rows, confident letters by kind, mismatches
       <build>/calls/<who>/manifest.tsv         size and MD5 of each copy, and the VCF it was made from

Usage: build_calls.py [--force] [--jobs N] [--who Altai,Denisova]    (needs rust/target/release/evo)
A copy that exists is kept unless --force. Standard library only.
"""

import concurrent.futures
import csv
import hashlib
import os
import subprocess
import sys
import time

DATA_DIR = os.environ.get("EVOGENOME_DATA_DIR", "/Volumes/home/evogenome-data")
BUILD = os.path.join(DATA_DIR, "build", "v0")
RAW = os.path.join(DATA_DIR, "raw")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EVO = os.path.join(ROOT, "rust", "target", "release", "evo")

FASTA = os.path.join(RAW, "1000genomes", "GRCh37", "human_g1k_v37.fasta.gz")  # with its .fai next to it
VCF_DIR = os.path.join(RAW, "mpi-eva", "VCF")
REFERENCE = os.path.join(BUILD, "reference", "GRCh37")
CALLS = os.path.join(BUILD, "calls")
CHROMS = [str(i) for i in range(1, 23)] + ["X"]
WHO = ["Altai", "Denisova"]
MANIFEST = ["file", "source_url", "bytes", "md5", "retrieved_utc", "made_from", "made_from_bytes", "evo_sha256"]


def log(msg):
    print(time.strftime("%H:%M:%S"), msg, flush=True)


def md5(path):
    h = hashlib.md5()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def vcf_of(who, chrom):
    return os.path.join(VCF_DIR, who, f"chr{chrom}_mq25_mapab100.vcf.gz")


def calls_of(who, chrom):
    return os.path.join(CALLS, who, f"{chrom}.calls")


def piped(source, command, warning_ok=False):
    """Runs `gzip -dc source | command`; exits if either fails. Returns what the command printed.
    With `warning_ok`, gzip's status 2 (a warning, such as "trailing garbage ignored") is not a failure."""
    with subprocess.Popen(["gzip", "-dc", source], stdout=subprocess.PIPE) as gz:
        done = subprocess.run(command, stdin=gz.stdout, stdout=subprocess.PIPE, check=False)
        gz.stdout.close()
    if gz.returncode not in ((0, 2) if warning_ok else (0,)) or done.returncode:
        sys.exit(f"gzip -dc {source} | {' '.join(command)} failed")
    return done.stdout.decode()


def check_reference():
    """Every chromosome's letters as long as the FASTA's own index (.fai) says."""
    with open(FASTA[: -len(".gz")] + ".fai") as f:
        lengths = {r[0]: int(r[1]) for r in (line.split("\t") for line in f) if len(r) > 1}
    for c in CHROMS:
        path = os.path.join(REFERENCE, f"{c}.bin")
        have = os.path.getsize(path) if os.path.exists(path) else 0
        if have != lengths.get(c):
            sys.exit(f"{path}: {have:,} letters, but the FASTA index says {lengths.get(c)}")


def compact(who, chrom):
    """Makes one compact copy (in a folder of its own, then moved into place) and returns its report."""
    work = os.path.join(CALLS, who, f".work-{chrom}")
    os.makedirs(work, exist_ok=True)
    report = piped(vcf_of(who, chrom), [EVO, "compact", REFERENCE, work])
    made = os.path.join(work, f"{chrom}.calls")
    if not os.path.exists(made):
        sys.exit(f"{vcf_of(who, chrom)} holds no rows for chromosome {chrom}")
    with open(os.path.join(CALLS, who, f"{chrom}.report.tsv"), "w") as f:
        f.write(report)
    os.replace(made, calls_of(who, chrom))
    os.rmdir(work)
    return report


def write_manifest(who, chroms, evo_sha):
    """One row per copy: the columns provenance.py reads, plus the VCF it was made from."""
    path = os.path.join(CALLS, who, "manifest.tsv")
    rows = {}
    if os.path.exists(path):
        with open(path, newline="") as f:
            rows = {r["file"]: r for r in csv.DictReader(f, delimiter="\t")}
    for c in chroms:
        p, v = calls_of(who, c), vcf_of(who, c)
        rows[os.path.basename(p)] = dict(
            file=os.path.basename(p), source_url="", bytes=os.path.getsize(p), md5=md5(p),
            retrieved_utc="", made_from=os.path.relpath(v, DATA_DIR).replace(os.sep, "/"),
            made_from_bytes=os.path.getsize(v), evo_sha256=evo_sha,
        )  # fmt: skip
    with open(path, "w", newline="") as f:
        w = csv.DictWriter(f, MANIFEST, delimiter="\t", lineterminator="\n")
        w.writeheader()
        for k in sorted(rows, key=lambda name: (len(name), name)):
            w.writerow(rows[k])


def main():
    force = "--force" in sys.argv
    jobs = int(sys.argv[sys.argv.index("--jobs") + 1]) if "--jobs" in sys.argv else 4
    who = sys.argv[sys.argv.index("--who") + 1].split(",") if "--who" in sys.argv else WHO
    if not os.path.exists(EVO):
        sys.exit(f"{EVO} not found: cargo build --release --manifest-path rust/Cargo.toml")
    if force or not all(os.path.exists(os.path.join(REFERENCE, f"{c}.bin")) for c in CHROMS):
        log("== reference letters")
        # 1000 Genomes' FASTA ends in bytes gzip warns about; every letter is there, as the index below confirms
        piped(FASTA, [EVO, "reference", REFERENCE], warning_ok=True)
        check_reference()
    with open(EVO, "rb") as f:
        evo_sha = hashlib.sha256(f.read()).hexdigest()
    todo = [(w, c) for w in who for c in CHROMS if os.path.exists(vcf_of(w, c))]
    todo = [(w, c) for w, c in todo if force or not os.path.exists(calls_of(w, c))]
    for w in who:
        os.makedirs(os.path.join(CALLS, w), exist_ok=True)
    made = {w: [] for w in who}
    with concurrent.futures.ThreadPoolExecutor(max_workers=jobs) as pool:
        work = {pool.submit(compact, w, c): (w, c) for w, c in todo}
        for done in concurrent.futures.as_completed(work):
            w, c = work[done]
            kept = done.result().strip().splitlines()[-1].split("\t")
            log(f"   {w} chromosome {c}: {int(kept[1]):,} rows, {int(kept[7]):,} reference mismatches")
            made[w].append(c)
    for w in who:
        if made[w]:
            write_manifest(w, made[w], evo_sha)
    log(f"== {sum(len(v) for v in made.values())} compact copies made")


if __name__ == "__main__":
    main()
