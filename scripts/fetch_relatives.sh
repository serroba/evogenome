#!/usr/bin/env bash
# Data for the "relatives" chapter, against the same old reference (hg19/GRCh37) as the archaic genomes:
#   1. the chimpanzee genome aligned to hg19 (UCSC, hg19 vs panTro6, net alignments in axt format)
#   2. 1000 Genomes Project phase 3 genotypes (2,504 present-day people), per chromosome, plus the
#      "strict" accessibility mask that says where short-read calls are reliable.
# Resumable: finished files are checked and skipped, partial files continue where they stopped.
# Runs on the NAS (see nas_start_downloads.sh). Exit status is non-zero if anything is still missing.
set -u
DATA="${EVOGENOME_DATA_DIR:-/Volumes/home/evogenome-data}"
UA="evogenome-fetch/0.1"
fail=0

# fetch URL DEST EXPECTED_SIZE [MD5]
fetch() {
  local url="$1" dest="$2" size="$3" md5="${4:-}"
  if [ -f "$dest" ]; then echo "   ok $(basename "$dest") (already here)"; return 0; fi
  echo "   .. $(basename "$dest") ($size bytes)"
  curl -sS -f -L -A "$UA" --retry 5 --retry-delay 30 -C - -o "$dest.part" "$url" || { echo "!! download failed: $url"; fail=1; return 1; }
  local got; got=$(stat -c%s "$dest.part" 2>/dev/null || stat -f%z "$dest.part")
  if [ -n "$size" ] && [ "$got" != "$size" ]; then echo "!! size mismatch for $url: $got, expected $size"; fail=1; return 1; fi
  if [ -n "$md5" ]; then
    local sum; sum=$( (md5sum "$dest.part" 2>/dev/null || md5 -r "$dest.part") | cut -d' ' -f1)
    if [ "$sum" != "$md5" ]; then echo "!! checksum mismatch for $url"; rm -f "$dest.part"; fail=1; return 1; fi
  fi
  mv "$dest.part" "$dest"; echo "   ok $(basename "$dest")"
}

# ----- 1. chimpanzee aligned to hg19 -----
d="$DATA/raw/ucsc/hg19.panTro6"; mkdir -p "$d"
U=https://hgdownload.soe.ucsc.edu/goldenPath/hg19/vsPanTro6
curl -sS -f -A "$UA" -o "$d/md5sum.txt" "$U/md5sum.txt" || { echo "!! could not read $U/md5sum.txt"; exit 1; }
f=hg19.panTro6.net.axt.gz
fetch "$U/$f" "$d/$f" "" "$(grep " $f\$" "$d/md5sum.txt" | cut -d' ' -f1)"

# ----- 2. 1000 Genomes phase 3 -----
d="$DATA/raw/1000genomes/phase3"; mkdir -p "$d"
S3=https://1000genomes.s3.amazonaws.com
curl -sS -f -A "$UA" "$S3/?prefix=release/20130502/ALL.chr&max-keys=1000" | tr '<' '\n' \
  | awk -F'>' '$1=="Key"{k=$2} $1=="Size"{print k "\t" $2}' | grep 'genotypes.vcf.gz' > "$d/files.tsv" \
  || { echo "!! could not list 1000 Genomes files"; exit 1; }
fetch "$S3/release/20130502/integrated_call_samples_v3.20130502.ALL.panel" "$d/integrated_call_samples_v3.20130502.ALL.panel" ""
fetch "$S3/release/20130502/supporting/accessible_genome_masks/20141020.strict_mask.whole_genome.bed" "$d/20141020.strict_mask.whole_genome.bed" ""
while IFS=$'\t' read -r key size; do
  fetch "$S3/$key" "$d/$(basename "$key")" "$size"
done < "$d/files.tsv"
n=0; for f in "$d"/*genotypes.vcf.gz; do [ -e "$f" ] && n=$((n + 1)); done
echo "   $n of $(wc -l < "$d/files.tsv") 1000 Genomes files complete"
[ "$fail" = 0 ] && echo "done"
exit $fail
