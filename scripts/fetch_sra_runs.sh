#!/usr/bin/env bash
# Download sequencing runs from NCBI's copy of the Sequence Read Archive on AWS open data, verified against NCBI's MD5.
#
# Usage: fetch_sra_runs.sh ERR13475325 ERR13475326 ...
#
# Why not ENA: the largest Ranis / Zlatý kůň BAMs (ENA study PRJEB78725) never finish there. ENA drops the connection
# every half hour or so, and the download averaged 11 KB/s over days before giving up. NCBI mirrors the same runs in
# the public bucket sra-pub-run-odp (no account needed), served from AWS at about 0.5 MB/s, and in its own .sra format
# they are less than half the size. Checked on all seven runs (December 2026): each keeps the alignments to GRCh37,
# the reference, the original BAM header and the full quality scores, with the same alignment count as ENA lists.
# NCBI's sra-tools turn a .sra back into a BAM (sam-dump) or read it directly (vdb-dump); they do not build for the
# NAS's 32-bit ARM chip, so that step runs on a laptop.
#
# Files land in $EVOGENOME_DATA_DIR/raw/sra/<run>/<run>.sra. Safe to re-run: verified files are skipped, partial
# downloads resume, and a file that fails its checksum is deleted so it is fetched again from the start.
set -euo pipefail

[ "$#" -gt 0 ] || { echo "usage: fetch_sra_runs.sh <run accession>..." >&2; exit 2; }
DATA_DIR="${EVOGENOME_DATA_DIR:-/Volumes/home/evogenome-data}"
DEST="$DATA_DIR/raw/sra"

[ -d "$DATA_DIR" ] || { echo "Data dir $DATA_DIR not found - is the NAS mounted?" >&2; exit 1; }
mkdir -p "$DEST"
[ -f "$DEST/manifest.tsv" ] || printf 'run\tfile\tsource_url\tbytes\tmd5\tretrieved_utc\n' > "$DEST/manifest.tsv"

md5_of() { md5 -q "$1" 2>/dev/null || md5sum "$1" | cut -d' ' -f1; }
# field NAME JSON: the first "NAME": value in NCBI's answer (the NAS has no jq or Python).
field() { printf '%s' "$2" | grep -o "\"$1\": *\"\{0,1\}[^\",}]*" | head -n 1 | sed 's/^"[^"]*": *"\{0,1\}//'; }

failures=0
for run in "$@"; do
  dir="$DEST/$run"; file="$dir/$run.sra"
  mkdir -p "$dir"
  # NCBI's locator gives the file's size, MD5 and link. It is asked every time, so a run NCBI has moved is still found.
  answer="$(curl -fsS --retry 5 --retry-delay 15 \
    "https://locate.ncbi.nlm.nih.gov/sdl/2/retrieve?acc=$run&location=s3.us-east-1")" || answer=""
  bytes="$(field size "$answer")"; expected="$(field md5 "$answer")"; url="$(field link "$answer")"
  if [ -z "$bytes" ] || [ -z "$expected" ] || [ -z "$url" ]; then
    echo "!! NCBI did not locate $run: ${answer:-no answer}" >&2; failures=$((failures+1)); continue
  fi
  printf '%s\n' "$answer" > "$dir/locate.json"
  if [ -f "$file" ] && [ "$(md5_of "$file")" = "$expected" ]; then
    echo "   ok $run (already verified)"; continue
  fi
  echo "   .. $run ($bytes bytes)"
  # As for ENA: a connection that slows to a crawl (under 20 KB/s for five minutes) is dropped and resumed.
  status=0
  curl -fL --retry 8 --retry-delay 15 --speed-limit 20000 --speed-time 300 -C - -o "$file.part" "$url" </dev/null || status=$?
  [ "$status" -eq 0 ] || { echo "!! download failed (curl $status): $url" >&2; failures=$((failures+1)); continue; }
  if [ "$(md5_of "$file.part")" != "$expected" ]; then
    echo "!! checksum mismatch for $run (discarded; the next run downloads it again)" >&2
    rm -f "$file.part"; failures=$((failures+1)); continue
  fi
  mv "$file.part" "$file"
  printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$run" "$run.sra" "$url" "$bytes" "$expected" \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >> "$DEST/manifest.tsv"
  echo "   ok $run"
done

echo "done, failures: $failures"
exit "$failures"
