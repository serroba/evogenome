#!/usr/bin/env bash
# Download every submitted file of a European Nucleotide Archive (ENA) study,
# verified against ENA's own MD5 checksums.
#
# Usage: fetch_ena_study.sh PRJEB78725
#   PRJEB78725 = Sümer et al. 2024 (Nature, doi:10.1038/s41586-024-08420-x):
#   ~45,000-year-old modern humans from Ranis (Germany) and Zlatý kůň (Czechia).
#   The files are BAM read alignments, not finished genotype calls.
#
# Files land in $EVOGENOME_DATA_DIR/raw/ena/<study>/<run>/, smallest first.
# Safe to re-run: verified files are skipped, partial downloads resume, and a file that fails its checksum is
# deleted so it is fetched again from the start.
set -euo pipefail

STUDY="${1:?usage: fetch_ena_study.sh <ENA study accession>}"
DATA_DIR="${EVOGENOME_DATA_DIR:-/Volumes/home/evogenome-data}"
DEST="$DATA_DIR/raw/ena/$STUDY"
FIELDS="run_accession,sample_alias,library_strategy,submitted_ftp,submitted_md5,submitted_bytes"

[ -d "$DATA_DIR" ] || { echo "Data dir $DATA_DIR not found - is the NAS mounted?" >&2; exit 1; }
mkdir -p "$DEST"

md5_of() { md5 -q "$1" 2>/dev/null || md5sum "$1" | cut -d' ' -f1; }

# The file report doubles as the provenance record for the study.
curl -fsSL --retry 5 -o "$DEST/filereport.tsv" \
  "https://www.ebi.ac.uk/ena/portal/api/filereport?accession=$STUDY&result=read_run&fields=$FIELDS&format=tsv"

# One line per file: bytes <TAB> md5 <TAB> run <TAB> url, smallest first.
awk -F'\t' 'NR==1{for(i=1;i<=NF;i++)c[$i]=i; next}
  { n=split($c["submitted_ftp"],u,";"); split($c["submitted_md5"],m,";"); split($c["submitted_bytes"],b,";");
    for(i=1;i<=n;i++) print b[i] "\t" m[i] "\t" $c["run_accession"] "\thttps://" u[i] }' \
  "$DEST/filereport.tsv" | sort -n > "$DEST/files.tsv"

echo "== $STUDY: $(wc -l < "$DEST/files.tsv" | tr -d ' ') files, $(awk '{s+=$1} END{printf "%.1f", s/1e9}' "$DEST/files.tsv") GB"
[ -f "$DEST/manifest.tsv" ] || printf 'run\tfile\tsource_url\tbytes\tmd5\tretrieved_utc\n' > "$DEST/manifest.tsv"

failures=0
while IFS=$'\t' read -r bytes expected run url; do
  name="$(basename "$url")"; dir="$DEST/$run"; file="$dir/$name"
  mkdir -p "$dir"
  if [ -f "$file" ] && [ "$(md5_of "$file")" = "$expected" ]; then
    echo "   ok $run/$name (already verified)"; continue
  fi
  echo "   .. $run/$name ($bytes bytes)"
  curl -fL --retry 8 --retry-delay 15 -C - -o "$file.part" "$url" </dev/null \
    || curl -fL --retry 8 --retry-delay 15 -o "$file.part" "$url" </dev/null \
    || { echo "!! download failed: $url" >&2; failures=$((failures+1)); continue; }
  # A bad copy is discarded, not kept to resume: once it is full size there is nothing left to fetch, so resuming would
  # fail the same way on every run. (This happened: an error page saved at the start, the rest filled in by a resume.)
  if [ "$(md5_of "$file.part")" != "$expected" ]; then
    echo "!! checksum mismatch for $run/$name (discarded; the next run downloads it again)" >&2
    rm -f "$file.part"; failures=$((failures+1)); continue
  fi
  mv "$file.part" "$file"
  printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$run" "$name" "$url" "$bytes" "$expected" \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >> "$DEST/manifest.tsv"
  echo "   ok $run/$name"
done < "$DEST/files.tsv"

echo "done, failures: $failures"
exit "$failures"
