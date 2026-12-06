#!/usr/bin/env bash
# Download single NCBI sequence records (letters, annotation and proteins) that an assembly's own files lack, such as a
# mitochondrion the RefSeq assembly leaves out, next to that assembly.
#
# Usage: fetch_ncbi_records.sh ASSEMBLY_DIR ACCESSION...   (default: the records evo build genome expects; see below)
#
# Files land in $EVOGENOME_DATA_DIR/raw/ncbi/<ASSEMBLY_DIR>/extra/<ACCESSION>.{fna,gff,faa}.gz, with a manifest.tsv
# recording source URL, size, checksum and retrieval time. NCBI publishes no checksums for these, so each file is
# checked by its contents instead: the FASTA names the accession, the annotation is GFF3 for it. Safe to re-run.
set -euo pipefail

DATA_DIR="${EVOGENOME_DATA_DIR:-/Volumes/home/evogenome-data}"
EUTILS="https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi"
VIEWER="https://www.ncbi.nlm.nih.gov/sviewer/viewer.cgi"
UA="evogenome-fetch/0.1"

# The records rust/evo/src/build_genome.rs (Organism.extra) reads: assembly folder, then accessions.
DEFAULTS=(
  "GCF_016802725.1_UNIL_Sinv_3.0 NC_014672.1"   # fire ant mitochondrion (RefSeq, annotated; from another sample)
  "GCF_982258835.1_Ptep-v5.0 OZ417771.1"        # house spider mitochondrion (GenBank, the assembly's own; no genes marked)
)

[ -d "$DATA_DIR" ] || { echo "Data dir $DATA_DIR not found - is the NAS mounted?" >&2; exit 1; }
md5_of() { md5 -q "$1" 2>/dev/null || md5sum "$1" | cut -d' ' -f1; }
size_of() { stat -f%z "$1" 2>/dev/null || stat -c%s "$1"; }
get() { curl -A "$UA" -fsS --retry 5 --retry-delay 5 -o "$2" "$1"; sleep 1; }   # NCBI asks for at most 3 requests a second

fetch() {
  local asm="$1"; shift
  local out="$DATA_DIR/raw/ncbi/$asm/extra"
  [ -d "$DATA_DIR/raw/ncbi/$asm" ] || { echo "!! no assembly folder $asm" >&2; return 1; }
  mkdir -p "$out"
  local manifest="$out/manifest.tsv"
  [ -f "$manifest" ] || printf 'accession\tfile\tsource_url\tbytes\tmd5\tretrieved_utc\n' > "$manifest"
  local acc tmp url
  for acc in "$@"; do
    echo "== $asm: $acc"
    tmp="$(mktemp -d)"
    url="$EUTILS?db=nuccore&id=$acc&rettype=fasta&retmode=text"
    get "$url" "$tmp/fna"
    head -1 "$tmp/fna" | grep -q "^>$acc" || { echo "!! $acc: the FASTA does not name it" >&2; rm -rf "$tmp"; return 1; }
    local gurl="$VIEWER?db=nuccore&report=gff3&id=$acc"
    get "$gurl" "$tmp/gff"
    head -1 "$tmp/gff" | grep -q '^##gff-version 3' || { echo "!! $acc: the annotation is not GFF3" >&2; rm -rf "$tmp"; return 1; }
    # the proteins its annotation names (none for a record with no genes marked)
    local pids purl=""
    pids="$(grep -o 'protein_id=[^;]*' "$tmp/gff" | cut -d= -f2 | sort -u | paste -sd, - || true)"
    if [ -n "$pids" ]; then
      purl="$EUTILS?db=protein&id=$pids&rettype=fasta&retmode=text"
      get "$purl" "$tmp/faa"
      [ "$(grep -c '^>' "$tmp/faa")" = "$(echo "$pids" | tr ',' '\n' | wc -l | tr -d ' ')" ] \
        || { echo "!! $acc: not every protein came back" >&2; rm -rf "$tmp"; return 1; }
    else
      : > "$tmp/faa"
    fi
    local kind src
    for kind in fna gff faa; do
      case $kind in fna) src="$url" ;; gff) src="$gurl" ;; faa) src="${purl:-none: no proteins in the annotation}" ;; esac
      gzip -n -c "$tmp/$kind" > "$out/$acc.$kind.gz"
      printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$acc" "$acc.$kind.gz" "$src" "$(size_of "$out/$acc.$kind.gz")" \
        "$(md5_of "$out/$acc.$kind.gz")" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >> "$manifest"
      echo "   ok $acc.$kind.gz"
    done
    rm -rf "$tmp"
  done
}

if [ "$#" -gt 0 ]; then
  fetch "$@"
else
  for line in "${DEFAULTS[@]}"; do
    # shellcheck disable=SC2086 # the folder and its accessions, split on purpose
    fetch $line
  done
fi
