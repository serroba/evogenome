#!/usr/bin/env bash
# UCSC's chain file from the old human reference hg19/GRCh37 to GRCh38: which stretches of the one are which of the
# other. The archaic genomes are called against hg19; `evo build archaic-letters` uses this to place their letters
# on GRCh38, the reference the rest of the site uses. About 1 MB, checked against UCSC's own MD5 list.
#   https://hgdownload.soe.ucsc.edu/goldenPath/hg19/liftOver/
# Files land in $EVOGENOME_DATA_DIR/raw/ucsc/liftOver/. Safe to re-run: a file already here is kept.
set -u
DATA="${EVOGENOME_DATA_DIR:-/Volumes/home/evogenome-data}"
UA="evogenome-fetch/0.1"
U=https://hgdownload.soe.ucsc.edu/goldenPath/hg19/liftOver
F=hg19ToHg38.over.chain.gz
d="$DATA/raw/ucsc/liftOver"
mkdir -p "$d"
if [ -f "$d/$F" ]; then echo "   ok $F (already here)"; exit 0; fi
curl -sS -f -A "$UA" -o "$d/md5sum.txt" "$U/md5sum.txt" || { echo "!! could not read $U/md5sum.txt"; exit 1; }
want=$(grep " $F\$" "$d/md5sum.txt" | cut -d' ' -f1)
[ -n "$want" ] || { echo "!! $F is not in UCSC's md5sum.txt"; exit 1; }
curl -sS -f -L -A "$UA" --retry 5 --retry-delay 30 -o "$d/$F.part" "$U/$F" || { echo "!! download failed: $U/$F"; rm -f "$d/$F.part"; exit 1; }
got=$( (md5sum "$d/$F.part" 2>/dev/null || md5 -r "$d/$F.part") | cut -d' ' -f1)
if [ "$got" != "$want" ]; then echo "!! checksum mismatch for $F"; rm -f "$d/$F.part"; exit 1; fi
mv "$d/$F.part" "$d/$F"
bytes=$(stat -c%s "$d/$F" 2>/dev/null || stat -f%z "$d/$F")
[ -f "$d/manifest.tsv" ] || printf 'file\tsource_url\tbytes\tmd5\tretrieved_utc\n' > "$d/manifest.tsv"
printf '%s\t%s\t%s\t%s\t%s\n' "$F" "$U/$F" "$bytes" "$got" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >> "$d/manifest.tsv"
echo "   ok $F ($bytes bytes)"
