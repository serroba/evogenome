#!/usr/bin/env bash
# Download genome assemblies (sequence + annotation) from NCBI by accession.
#
# Usage: fetch_ncbi_assembly.sh [GCF_... | GCA_... ...]   (default: the five MVP genomes)
#
# Files land in $EVOGENOME_DATA_DIR/raw/ncbi/<assembly>/ and every file is
# checked against NCBI's own md5checksums.txt. A manifest.tsv per assembly
# records source URL, size, checksum and retrieval time (provenance).
# Safe to re-run: verified files are skipped, partial downloads resume.
set -euo pipefail

DATA_DIR="${EVOGENOME_DATA_DIR:-/Volumes/home/evogenome-data}"
DEST="$DATA_DIR/raw/ncbi"
BASE="https://ftp.ncbi.nlm.nih.gov/genomes/all"
UA="evogenome-fetch/0.1"

# Smallest first, so problems show up before the human download starts.
DEFAULT_ACCESSIONS=(
  GCF_000005845.2   # Escherichia coli K-12 MG1655 (ASM584v2)
  GCF_000146045.2   # Saccharomyces cerevisiae S288C (R64)
  GCF_000001735.4   # Arabidopsis thaliana Col-0 (TAIR10.1)
  GCF_000001215.4   # Drosophila melanogaster (Release 6 plus ISO1 MT)
  GCF_000001405.40  # Homo sapiens (GRCh38.p14)
)

SUFFIXES=(
  assembly_report.txt
  assembly_stats.txt
  genomic.fna.gz
  genomic.gff.gz
  genomic.gbff.gz
  protein.faa.gz
  cds_from_genomic.fna.gz
  rna_from_genomic.fna.gz
)

if [ "$#" -gt 0 ]; then ACCESSIONS=("$@"); else ACCESSIONS=("${DEFAULT_ACCESSIONS[@]}"); fi

[ -d "$DATA_DIR" ] || { echo "Data dir $DATA_DIR not found - is the NAS mounted?" >&2; exit 1; }

md5_of() { md5 -q "$1" 2>/dev/null || md5sum "$1" | cut -d' ' -f1; }
size_of() { stat -f%z "$1" 2>/dev/null || stat -c%s "$1"; }

failures=0
for acc in "${ACCESSIONS[@]}"; do
  prefix="${acc%%_*}"; digits="${acc#*_}"; digits="${digits%%.*}"
  parent="$BASE/$prefix/${digits:0:3}/${digits:3:3}/${digits:6:3}"
  asm="$(curl -A "$UA" -fsS --retry 5 "$parent/" | grep -o "${acc}_[^/\"<]*" | head -1)"
  [ -n "$asm" ] || { echo "!! could not find directory for $acc" >&2; failures=$((failures+1)); continue; }

  url="$parent/$asm"
  out="$DEST/$asm"
  mkdir -p "$out"
  echo "== $asm"
  curl -A "$UA" -fsS --retry 5 -o "$out/md5checksums.txt" "$url/md5checksums.txt"

  manifest="$out/manifest.tsv"
  printf 'assembly\tfile\tsource_url\tbytes\tmd5\tretrieved_utc\n' > "$manifest"

  for suffix in "${SUFFIXES[@]}"; do
    name="${asm}_${suffix}"
    expected="$(awk -v f="./$name" '$2==f{print $1}' "$out/md5checksums.txt")"
    if [ -z "$expected" ]; then echo "   -- $name not published, skipping"; continue; fi

    file="$out/$name"
    if [ -f "$file" ] && [ "$(md5_of "$file")" = "$expected" ]; then
      echo "   ok $name (already verified)"
    else
      echo "   .. $name"
      curl -A "$UA" -fL --retry 5 --retry-delay 10 -C - -o "$file.part" "$url/$name" \
        || curl -A "$UA" -fL --retry 5 --retry-delay 10 -o "$file.part" "$url/$name"
      if [ "$(md5_of "$file.part")" != "$expected" ]; then
        echo "!! checksum mismatch for $name (left as $name.part)" >&2
        failures=$((failures+1)); continue
      fi
      mv "$file.part" "$file"
      echo "   ok $name"
    fi
    printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$acc" "$name" "$url/$name" \
      "$(size_of "$file")" "$expected" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >> "$manifest"
  done
done

echo "done, failures: $failures"
exit "$failures"
