#!/usr/bin/env bash
# Download Neandertal genome data published by the Max Planck Institute for
# Evolutionary Anthropology (MPI-EVA), plus what is needed to interpret it.
#
# Important: a Neandertal "genome" here is not an assembled sequence. It is a
# set of genotype calls (VCF) for one individual, expressed as differences from
# the human reference hg19/GRCh37 (1000 Genomes build) - NOT GRCh38.
#
# Terms (from the MPI-EVA README): "All data is made freely available", with a
# request to observe the Ft. Lauderdale principles. No formal licence is given.
#
# Usage: fetch_neandertal.sh [Altai|Vindija33.19|Denisova ...]   (default: Altai)
# Safe to re-run: complete files are skipped, partial downloads resume.
set -euo pipefail

DATA_DIR="${EVOGENOME_DATA_DIR:-/Volumes/home/evogenome-data}"
DEST="$DATA_DIR/raw/mpi-eva"
MPI="http://cdna.eva.mpg.de/neandertal/Vindija"
INDIVIDUALS=("${@:-Altai}")

[ -d "$DATA_DIR" ] || { echo "Data dir $DATA_DIR not found - is the NAS mounted?" >&2; exit 1; }

md5_of() { md5 -q "$1" 2>/dev/null || md5sum "$1" | cut -d' ' -f1; }
size_of() { stat -f%z "$1" 2>/dev/null || stat -c%s "$1"; }
remote_size() { curl -sIL -m 60 "$1" | awk 'tolower($1)=="content-length:"{s=$2} END{print s}' | tr -d '\r'; }

failures=0
# fetch URL DIR : download one file, skip if the size already matches upstream.
fetch() {
  local url="$1" dir="$2" name file want
  name="$(basename "$url")"; file="$dir/$name"
  mkdir -p "$dir"
  [ -f "$dir/manifest.tsv" ] || printf 'file\tsource_url\tbytes\tmd5\tretrieved_utc\n' > "$dir/manifest.tsv"
  want="$(remote_size "$url")"
  if [ -f "$file" ] && [ -n "$want" ] && [ "$(size_of "$file")" = "$want" ]; then
    echo "   ok $name (already complete)"; return 0
  fi
  echo "   .. $name (${want:-?} bytes)"
  curl -fL --retry 8 --retry-delay 15 -C - -o "$file.part" "$url" \
    || curl -fL --retry 8 --retry-delay 15 -o "$file.part" "$url" \
    || { echo "!! download failed: $url" >&2; failures=$((failures+1)); return 0; }
  if [ -n "$want" ] && [ "$(size_of "$file.part")" != "$want" ]; then
    echo "!! size mismatch for $name (left as $name.part)" >&2; failures=$((failures+1)); return 0
  fi
  mv "$file.part" "$file"
  printf '%s\t%s\t%s\t%s\t%s\n' "$name" "$url" "$(size_of "$file")" "$(md5_of "$file")" \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >> "$dir/manifest.tsv"
  echo "   ok $name"
}

# List file names (not sub-directories) in an Apache index page.
list_files() { curl -fsSL --retry 5 "$1" | grep -o 'href="[^"?/][^"/]*"' | sed 's/href="//; s/"$//'; }

echo "== MPI-EVA READMEs"
fetch "$MPI/README" "$DEST"
fetch "$MPI/VCF/README" "$DEST/VCF"
fetch "$MPI/FilterBed/README" "$DEST/FilterBed"

echo "== Neandertal mitochondrial reference genome (NC_011137.1, Vindija 33.16)"
mito="$DEST/mito"; mkdir -p "$mito"
for fmt in fasta gb; do
  [ -s "$mito/NC_011137.1.$fmt" ] || curl -fsSL --retry 5 -o "$mito/NC_011137.1.$fmt" \
    "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=nuccore&id=NC_011137.1&rettype=$fmt&retmode=text"
  echo "   ok NC_011137.1.$fmt"
  sleep 1
done

for who in "${INDIVIDUALS[@]}"; do
  echo "== $who: recommended filter regions"
  for f in $(list_files "$MPI/FilterBed/$who/"); do fetch "$MPI/FilterBed/$who/$f" "$DEST/FilterBed/$who"; done
  echo "== $who: genotype calls (snpAD VCF, hg19/GRCh37 coordinates)"
  # Indexes first (tiny), then chromosomes smallest to largest.
  for c in 21 22 19 20 18 17 16 15 14 13 12 11 10 9 8 X 7 6 5 4 3 2 1; do
    fetch "$MPI/VCF/$who/chr${c}_mq25_mapab100.vcf.gz.tbi" "$DEST/VCF/$who"
    fetch "$MPI/VCF/$who/chr${c}_mq25_mapab100.vcf.gz" "$DEST/VCF/$who"
  done
done

echo "== Human reference the calls are relative to (1000 Genomes GRCh37, human_g1k_v37)"
G1K="https://ftp.1000genomes.ebi.ac.uk/vol1/ftp/technical/reference"
fetch "$G1K/human_g1k_v37.fasta.gz" "$DATA_DIR/raw/1000genomes/GRCh37"
fetch "$G1K/human_g1k_v37.fasta.fai" "$DATA_DIR/raw/1000genomes/GRCh37"

echo "done, failures: $failures"
exit "$failures"
