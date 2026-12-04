#!/usr/bin/env bash
# CellGemma (Google DeepMind, Apache 2.0): an open model that predicts how a human cell's gene activity changes
# after a drug, a gene knockdown or a cytokine. 51 files, 15.6 GB, from Hugging Face, pinned to one revision.
#   https://huggingface.co/google/cellgemma-e4b
# Every file is checked against the size the Hub lists, and the large ones against their SHA-256 too. A
# manifest.tsv in the provenance format (pipeline/provenance.py) records where each file came from.
# Only the weights (.safetensors) and plain data files are fetched; nothing here is ever executed.
# Resumable: finished files are skipped, partial files continue. Runs on the NAS (see nas_start_downloads.sh).
# Exit status is non-zero if anything is still missing.
set -u
DATA="${EVOGENOME_DATA_DIR:-/Volumes/home/evogenome-data}"
UA="evogenome-fetch/0.1"
REPO=google/cellgemma-e4b
REV=6212145e0131d3744171739ea5232afc6aaa7c76   # the release of 2026-12-01
DEST="$DATA/models/cellgemma-e4b"
fail=0
mkdir -p "$DEST"
echo "$REV" > "$DEST/REVISION"

# the file list at that revision: path, size, SHA-256 (empty for small files kept outside Git LFS)
curl -sS -f -A "$UA" "https://huggingface.co/api/models/$REPO/tree/$REV?recursive=1" \
  | python3 -I -c '
import json, sys
for f in json.load(sys.stdin):
    if f["type"] == "file":
        print("\t".join([f["path"], str(f["size"]), (f.get("lfs") or {}).get("oid", "")]))
' > "$DEST/files.tsv" || { echo "!! could not list $REPO at $REV"; exit 1; }

[ -f "$DEST/manifest.tsv" ] || printf 'file\tsource_url\tbytes\tmd5\tsha256\tretrieved_utc\n' > "$DEST/manifest.tsv"

while IFS="$(printf '\t')" read -r path size sha; do
  case "$path" in *..*|/*) echo "!! refusing odd path: $path"; fail=1; continue ;; esac
  dest="$DEST/$path" url="https://huggingface.co/$REPO/resolve/$REV/$path"
  if [ -f "$dest" ]; then echo "   ok $path (already here)"; continue; fi
  mkdir -p "$(dirname "$dest")"
  echo "   .. $path ($size bytes)"
  curl -sS -f -L -A "$UA" --retry 5 --retry-delay 30 -C - -o "$dest.part" "$url" || { echo "!! download failed: $path"; fail=1; continue; }
  got=$(stat -c%s "$dest.part" 2>/dev/null || stat -f%z "$dest.part")
  if [ "$got" != "$size" ]; then echo "!! size mismatch for $path: $got, expected $size"; fail=1; continue; fi
  if [ -n "$sha" ]; then
    sum=$( (sha256sum "$dest.part" 2>/dev/null || shasum -a 256 "$dest.part") | cut -d' ' -f1)
    if [ "$sum" != "$sha" ]; then echo "!! checksum mismatch for $path"; rm -f "$dest.part"; fail=1; continue; fi
  fi
  md5=$( (md5sum "$dest.part" 2>/dev/null || md5 -r "$dest.part") | cut -d' ' -f1)
  mv "$dest.part" "$dest"
  printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$path" "$url" "$size" "$md5" "$sha" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >> "$DEST/manifest.tsv"
  echo "   ok $path"
done < "$DEST/files.tsv"

[ "$fail" = 0 ] && echo "== CellGemma: all $(wc -l < "$DEST/files.tsv" | tr -d ' ') files here" || echo "!! CellGemma: some files are missing; run again"
exit "$fail"
