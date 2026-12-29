#!/usr/bin/env bash
# Turn the NCBI .sra runs fetched by fetch_sra_runs.sh back into indexed BAM files, next to them on the NAS.
#
# Usage: sra_to_bam.sh [-j JOBS] ERR13475329 ERR13475326 ...
#
# Runs on a laptop with the NAS share mounted (NCBI's sra-tools do not build for the NAS's 32-bit ARM chip) and needs
# sam-dump (sratoolkit) and samtools: brew install sratoolkit samtools. Nothing is written to the laptop's disk: each
# BAM is written straight to $EVOGENOME_DATA_DIR/raw/sra/<run>/<run>.bam with its .bai index.
#
# What comes back: the alignments, base qualities and original BAM header (read groups, the bwa and samtools steps)
# of the BAM the authors submitted. NCBI does not keep the original read names, so reads are named by number.
# The BAM is not byte-identical to ENA's copy, so ENA's .bai files do not fit it; it gets its own index.
#
# The .sra files do not hold the human reference: sam-dump fetches each reference sequence from NCBI as it goes, so it
# needs the internet as well as the NAS. One such fetch once failed partway through a run, so a failed run is tried
# again, up to three times.
#
# Each BAM is checked before it is kept: samtools must read it to the end, and it must hold exactly as many aligned
# reads as NCBI records for the run. Safe to re-run: checked BAMs are skipped, anything half-written starts over.
# A run takes about an hour per 300 million reads; -j runs that many at once (default 3).
set -euo pipefail

JOBS=3
if [ "${1:-}" = "-j" ]; then JOBS="$2"; shift 2; fi
[ "$#" -gt 0 ] || { echo "usage: sra_to_bam.sh [-j JOBS] <run accession>..." >&2; exit 2; }
DATA_DIR="${EVOGENOME_DATA_DIR:-/Volumes/home/evogenome-data}"
DEST="$DATA_DIR/raw/sra"
[ -d "$DEST" ] || { echo "$DEST not found - is the NAS mounted?" >&2; exit 1; }
for tool in sam-dump vdb-dump samtools; do
  command -v "$tool" >/dev/null || { echo "$tool not found: brew install sratoolkit samtools" >&2; exit 1; }
done

convert() {
  local run="$1" dir="$DEST/$1" sra="$DEST/$1/$1.sra" bam="$DEST/$1/$1.bam"
  [ -f "$sra" ] || { echo "!! $run: $sra not downloaded yet (fetch_sra_runs.sh)" >&2; return 1; }
  if [ -f "$dir/bam.ok" ] && [ -f "$bam" ] && [ -f "$bam.bai" ]; then echo "   ok $run (already converted)"; return 0; fi
  rm -f "$dir/bam.ok" "$bam" "$bam.bai" "$bam.part" "$bam.part.bai"
  # NCBI's own count of aligned reads in the run (the PRIM line of vdb-dump --info), to check the BAM against.
  local expected
  expected="$(vdb-dump --info "$sra" | awk -F': ' '$1 ~ /^PRIM/ {gsub(/,/, "", $2); print $2}')"
  [ -n "$expected" ] || { echo "!! $run: no alignment count in the .sra" >&2; return 1; }
  echo "   .. $run ($expected aligned reads), started $(date -u +%H:%M:%SZ)"
  # -u keeps any reads that did not align, so nothing in the run is left behind. sam-dump writes the reads in the
  # original coordinate order, so the BAM needs no sorting.
  sam-dump -u "$sra" | samtools view -@ 2 -b -o "$bam.part" - || { echo "!! $run: conversion failed" >&2; return 1; }
  samtools quickcheck "$bam.part" || { echo "!! $run: the BAM is truncated" >&2; rm -f "$bam.part"; return 1; }
  samtools index -@ 2 -o "$bam.part.bai" "$bam.part" || { echo "!! $run: indexing failed" >&2; return 1; }
  local mapped unmapped
  read -r mapped unmapped < <(samtools idxstats -X "$bam.part" "$bam.part.bai" | awk '{m+=$3; u+=$4} END{print m, u}')
  if [ "$mapped" != "$expected" ]; then
    echo "!! $run: the BAM has $mapped aligned reads, NCBI lists $expected (discarded)" >&2
    rm -f "$bam.part" "$bam.part.bai"; return 1
  fi
  mv "$bam.part" "$bam"; mv "$bam.part.bai" "$bam.bai"
  printf 'aligned\t%s\nunaligned\t%s\nbytes\t%s\nconverted_utc\t%s\nsam-dump\t%s\nsamtools\t%s\n' "$mapped" "$unmapped" \
    "$(wc -c < "$bam" | tr -d ' ')" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
    "$(sam-dump --version 2>&1 | grep -o '[0-9][0-9.]*' | head -n 1)" "$(samtools --version | head -n 1 | cut -d' ' -f2)" \
    > "$dir/bam.ok"
  echo "   ok $run: $mapped aligned, $unmapped unaligned, $(awk -v b="$(wc -c < "$bam")" 'BEGIN{printf "%.1f GB", b/1e9}')"
}

attempts() {
  local try
  for try in 1 2 3; do
    convert "$1" && return 0
    [ "$try" -lt 3 ] && { echo "   .. $1: trying again in a minute (attempt $((try + 1)) of 3)"; sleep 60; }
  done
  return 1
}

# Run up to JOBS conversions at once. Success is read from each run's bam.ok afterwards, not from wait: bash forgets a
# background job's exit status once `jobs` has reported it finished.
for run in "$@"; do
  while [ "$(jobs -rp | wc -l)" -ge "$JOBS" ]; do sleep 5; done
  attempts "$run" &
done
wait
failures=0
for run in "$@"; do
  [ -f "$DEST/$run/bam.ok" ] || { echo "!! $run: not converted" >&2; failures=$((failures+1)); }
done
echo "done, failures: $failures"
exit "$failures"
