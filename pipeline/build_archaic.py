#!/usr/bin/env python3
"""Extract an archaic human's differences from the human reference, gene by gene.

The Max Planck (MPI-EVA) archaic genomes are genotype calls against the OLD
human reference hg19/GRCh37, while the explorer uses GRCh38. This script
bridges the two for a short list of genes without a liftover tool:

  1. it reads the genotype calls around the gene's approximate hg19 position
     (the VCF has a row for every called site, including the hg19 base itself);
  2. it finds the exact hg19 <-> GRCh38 shift by locating short stretches of
     the GRCh38 gene sequence inside the hg19 bases recovered from the VCF;
  3. it keeps a difference only where hg19 and GRCh38 agree on the reference
     base, and reports how much of the gene had a confident call at all.

A gene is rejected if the shift cannot be established or the two references
disagree at more than 0.5% of compared positions.

Output: <build>/archaic/<individual>/<GENE>.json and index.json
Usage:  build_archaic.py [Altai|Denisova|Vindija33.19]
Standard library only (includes a minimal tabix/BGZF reader).
"""

import gzip
import json
import os
import struct
import sys
import time
import zlib
from collections import Counter

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # -I leaves the script's own folder off the path
import provenance  # noqa: E402

DATA_DIR = os.environ.get("EVOGENOME_DATA_DIR", "/Volumes/home/evogenome-data")
BUILD = os.path.join(DATA_DIR, "build", "v0")
VCF_DIR = os.path.join(DATA_DIR, "raw", "mpi-eva", "VCF")
MIN_GQ = 30  # calls below this genotype quality are treated as "no confident call"
PAD = 100_000  # search this far around the approximate hg19 position
PROBE = 40

# Approximate hg19 positions (chromosome, start, end). They only need to be
# within PAD of the truth: the exact shift is computed and checked below.
GENES = {
    "HBB": ("11", 5_246_696, 5_248_301),
    "INS": ("11", 2_181_009, 2_182_439),
    "MC1R": ("16", 89_984_287, 89_987_385),
    "TP53": ("17", 7_571_720, 7_590_868),
    "ABO": ("9", 136_130_563, 136_150_630),
    "APOE": ("19", 45_409_039, 45_412_650),
    "SLC24A5": ("15", 48_413_169, 48_434_589),
    "FOXP2": ("7", 113_726_365, 114_333_827),
    "CYCS": ("7", 25_158_270, 25_164_980),
}

INDIVIDUALS = {
    "Altai": dict(
        label="Altai Neandertal",
        note="A Neandertal woman from Denisova Cave, Siberia, who lived roughly 120,000 years ago.",
        citation=(
            "Prüfer et al. 2014, Nature 505:43; genotypes re-called with snpAD in Prüfer et al. 2017, Science 358:655"
        ),
    ),
    "Denisova": dict(
        label="Denisovan",
        note="A Denisovan girl known from a finger bone found in Denisova Cave, Siberia.",
        citation=(
            "Meyer et al. 2012, Science 338:222; genotypes re-called with snpAD in Prüfer et al. 2017, Science 358:655"
        ),
    ),
    "Vindija33.19": dict(
        label="Vindija Neandertal",
        note="A Neandertal woman from Vindija Cave, Croatia, about 50,000 years old.",
        citation="Prüfer et al. 2017, Science 358:655",
    ),
}


def tabix_start(tbi_path, pos):
    """Virtual file offset of the first record at or after `pos`, from the 16 kb linear index."""
    with gzip.open(tbi_path, "rb") as f:
        d = f.read()
    assert d[:4] == b"TBI\x01", "not a tabix index"
    (n_ref,) = struct.unpack_from("<i", d, 4)
    (l_nm,) = struct.unpack_from("<i", d, 32)
    o = 36 + l_nm
    assert n_ref == 1, "expected one chromosome per VCF"
    (n_bin,) = struct.unpack_from("<i", d, o)
    o += 4
    for _ in range(n_bin):
        _, n_chunk = struct.unpack_from("<Ii", d, o)
        o += 8 + 16 * n_chunk
    (n_intv,) = struct.unpack_from("<i", d, o)
    o += 4
    offs = struct.unpack_from(f"<{n_intv}Q", d, o)
    for i in range(min(pos >> 14, n_intv - 1), n_intv):
        if offs[i]:
            return offs[i]
    return None


def vcf_region(vcf_path, start, end):
    """Yield VCF rows (as field lists) with start < POS <= end (1-based POS)."""
    voff = tabix_start(vcf_path + ".tbi", start)
    if voff is None:
        return
    with open(vcf_path, "rb") as f:
        f.seek(voff >> 16)
        skip, tail = voff & 0xFFFF, b""
        while True:
            head = f.read(18)
            if len(head) < 18:
                break
            bsize = struct.unpack_from("<H", head, 16)[0] + 1
            data = zlib.decompress(f.read(bsize - 18)[:-8], -15)
            lines = (tail + data[skip:]).split(b"\n")
            skip = 0
            tail = lines.pop()
            for ln in lines:
                c = ln.split(b"\t")
                if len(c) < 10 or c[0][:1] == b"#":
                    continue
                pos = int(c[1])
                if pos > end:
                    return
                if pos > start:
                    yield pos, c


def build_gene(who, sym, human_genes, seq_handles):
    chrom, h0, h1 = GENES[sym]
    vcf = os.path.join(VCF_DIR, who, f"chr{chrom}_mq25_mapab100.vcf.gz")
    if not (os.path.exists(vcf) and os.path.exists(vcf + ".tbi")):
        return None, f"chr{chrom} not downloaded yet"
    if chrom not in human_genes:
        with open(os.path.join(BUILD, "human", "genes", chrom + ".json")) as f:
            human_genes[chrom] = json.load(f)
        seq_handles[chrom] = open(os.path.join(BUILD, "human", "seq", chrom + ".seq"), "rb")
    gene = next((g for g in human_genes[chrom] if g["n"] == sym), None)
    if not gene:
        return None, "gene not found in the human annotation"
    gs, ge = gene["s"], gene["e"]
    seq_handles[chrom].seek(gs)
    ref38 = seq_handles[chrom].read(ge - gs).decode()

    w0, w1 = h0 - PAD, h1 + PAD  # 1-based hg19 window (w0, w1]
    ref19 = bytearray(b"N" * (w1 - w0))
    calls = {}
    for pos, c in vcf_region(vcf, w0, w1):
        if len(c[3]) != 1:
            continue
        ref19[pos - w0 - 1] = c[3][0]
        fmt = dict(zip(c[8].split(b":"), c[9].split(b":")))
        calls[pos] = (
            c[3].decode(),
            c[4].decode(),
            fmt.get(b"GT", b"./.").decode(),
            int(fmt.get(b"DP", b"0") or 0),
            float(fmt.get(b"GQ", b"0") or 0),
        )
    ref19 = ref19.decode()

    # Anchor: where do 40-base probes from the GRCh38 gene sit in the hg19 window?
    votes = Counter()
    for i in range(0, len(ref38) - PROBE, max(PROBE, len(ref38) // 400)):
        probe = ref38[i : i + PROBE]
        j = ref19.find(probe)
        if j >= 0 and ref19.find(probe, j + 1) < 0:
            votes[(w0 + j + 1) - (gs + i)] += 1  # shift = hg19 1-based pos - GRCh38 0-based pos
    if not votes:
        return None, "could not anchor the gene in hg19"
    shift, n = votes.most_common(1)[0]
    if n < 0.8 * sum(votes.values()):
        return None, "hg19 and GRCh38 differ by more than a simple shift across this gene"

    cds = set()
    for s, e in gene.get("tx", {}).get("cds", []):
        cds.update(range(s, e))
    variants, compared, ref_mismatch, called, cds_called, uncalled_cds = [], 0, 0, 0, 0, []
    for p in range(gs, ge):
        call = calls.get(p + shift)
        ok = False
        if call:
            compared += 1
            if call[0] != ref38[p - gs]:
                ref_mismatch += 1
            elif call[4] >= MIN_GQ and "." not in call[2]:
                ok = True
                called += 1
                if call[2] != "0/0":
                    alleles = [call[0]] + call[1].split(",")
                    a, b = (alleles[int(x)] for x in call[2].replace("|", "/").split("/"))
                    variants.append(dict(p=p, ref=call[0], a=a, b=b, dp=call[3], gq=round(call[4]), cds=p in cds))
        if p in cds:
            if ok:
                cds_called += 1
            elif uncalled_cds and uncalled_cds[-1][1] == p:
                uncalled_cds[-1][1] = p + 1
            else:
                uncalled_cds.append([p, p + 1])
    if compared == 0 or ref_mismatch / compared > 0.005:
        return None, f"reference builds disagree at {ref_mismatch} of {compared} positions"
    return dict(
        gene=sym,
        chrom=chrom,
        start=gs,
        end=ge,
        hg19_shift=shift,
        anchors=n,
        span_called=called,
        span_length=ge - gs,
        reference_mismatches=ref_mismatch,
        cds_length=len(cds),
        cds_called=cds_called,
        uncalled_cds=uncalled_cds,
        min_gq=MIN_GQ,
        variants=variants,
    ), None


def main():
    who = sys.argv[1] if len(sys.argv) > 1 else "Altai"
    out = os.path.join(BUILD, "archaic", who)
    os.makedirs(out, exist_ok=True)
    human_genes, seq_handles, index = {}, {}, []
    inputs = [os.path.join(BUILD, "human", "meta.json")]  # the human build the calls are laid onto
    try:
        for sym in GENES:
            res, why = build_gene(who, sym, human_genes, seq_handles)
            if res is None:
                print(f"   -- {sym}: skipped ({why})", flush=True)
                continue
            with open(os.path.join(out, sym + ".json"), "w") as f:
                json.dump(res, f, separators=(",", ":"))
            index.append(sym)
            vcf = os.path.join(VCF_DIR, who, f"chr{GENES[sym][0]}_mq25_mapab100.vcf.gz")
            inputs += [vcf, vcf + ".tbi"]
            print(
                f"   ok {sym}: shift {res['hg19_shift']:+,}, {res['anchors']} anchors, "
                f"coding bases called {res['cds_called']}/{res['cds_length']}, "
                f"{len(res['variants'])} differences ({sum(v['cds'] for v in res['variants'])} coding), "
                f"{res['reference_mismatches']} hg19/GRCh38 mismatches",
                flush=True,
            )
    finally:
        for h in seq_handles.values():
            h.close()
    meta = dict(
        INDIVIDUALS[who],
        id=who,
        genes=index,
        reference="hg19/GRCh37 calls mapped onto GRCh38 per gene",
        source="MPI-EVA, http://cdna.eva.mpg.de/neandertal/Vindija/VCF/" + who + "/",
        terms="Freely available; MPI-EVA asks users to observe the Fort Lauderdale principles. No formal licence.",
        built_utc=time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        provenance=provenance.record(__file__, inputs, DATA_DIR),
    )
    with open(os.path.join(out, "index.json"), "w") as f:
        json.dump(meta, f, indent=1)


if __name__ == "__main__":
    main()
