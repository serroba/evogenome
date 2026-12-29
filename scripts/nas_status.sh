#!/usr/bin/env bash
# Runs ON THE NAS. Reports how the downloads are going.
#
#   ssh "$EVOGENOME_NAS" evogenome-data/scripts/nas_status.sh
cd "$(dirname "$0")/.." || exit 1
# On a laptop this would report every download as missing; refuse rather than mislead.
[ -d raw ] || { echo "No raw/ folder here: run this on the NAS, as ssh \"\$EVOGENOME_NAS\" evogenome-data/scripts/nas_status.sh" >&2; exit 1; }
# how many files in directory $1 match the glob $2
count() { local n=0 f; for f in "$1"/$2; do [ -e "$f" ] && n=$((n + 1)); done; echo "$n"; }
gb() { awk -v b="$1" 'BEGIN{printf "%.1f GB", b/1e9}'; }
bytes() { find "$@" -type f -print0 2>/dev/null | xargs -0 -r stat -c%s 2>/dev/null | awk '{s+=$1} END{print s+0}'; }

running() { ps -eo args | grep -v grep | grep -q "bash ./scripts/$1"; }   # the NAS has no pgrep

report() {   # NAME SCRIPT LOG
  echo "--- $1"
  if running "$2"; then echo "  state: RUNNING"
  elif tail -n 3 "$3" 2>/dev/null | grep -q "ALL DONE"; then echo "  state: FINISHED"
  else echo "  state: NOT RUNNING and not finished. Restart with: evogenome-data/scripts/nas_start_downloads.sh"; fi
  tr '\r' '\n' < "$3" 2>/dev/null | grep -E '^(==|   (ok|\.\.)|!!|done)' | tail -n 3 | sed 's/^/  /'
  echo "  failed attempts logged: $(grep -c '^!!' "$3" 2>/dev/null)"
}

report "Altai, Denisova, GRCh37 reference" fetch_neandertal.sh fetch_archaic.nas.log
for who in Altai Denisova; do
  d="raw/mpi-eva/VCF/$who"
  echo "  $who: $(count "$d" '*.vcf.gz') of 23 chromosome files complete, $(gb "$(bytes "$d")") on disk"
done
[ -f raw/1000genomes/GRCh37/human_g1k_v37.fasta.gz ] && echo "  GRCh37 reference: complete" || echo "  GRCh37 reference: not yet"

# files verified of an ENA study: "N of M files verified, X GB of Y GB on disk"
ena_files() {
  local d=raw/ena/$1
  if [ -s "$d/files.tsv" ] && [ -f "$d/manifest.tsv" ]; then
    echo "  $(($(wc -l < "$d/manifest.tsv") - 1)) of $(wc -l < "$d/files.tsv" | tr -d ' ') files verified, $(gb "$(bytes "$d")") of $(awk '{s+=$1} END{printf "%.0f", s/1e9}' "$d/files.tsv") GB on disk"
  else echo "  not started"; fi
}

# Ranis / Zlatý kůň: ENA delivered all but its seven largest BAMs, which come from NCBI instead (fetch_sra_runs.sh),
# so the ENA job is no longer started and only the NCBI job's state counts.
report "Ranis / Zlaty kun (ENA PRJEB78725, last seven runs from NCBI SRA)" fetch_sra_runs.sh fetch_sra_PRJEB78725.nas.log
d=raw/ena/PRJEB78725
[ -f "$d/manifest.tsv" ] && echo "  from ENA: $(($(wc -l < "$d/manifest.tsv") - 1)) of $(wc -l < "$d/files.tsv" | tr -d ' ') files verified, $(gb "$(bytes "$d")") on disk (the 7 largest come from NCBI instead)"
d=raw/sra
[ -f "$d/manifest.tsv" ] && echo "  from NCBI: $(($(wc -l < "$d/manifest.tsv") - 1)) of 7 runs verified, $(gb "$(bytes "$d")") of 49 GB on disk"

report "Thorin, Grotte Mandrin (ENA PRJEB73284)" "fetch_ena_study.sh PRJEB73284" fetch_ena_PRJEB73284.nas.log
ena_files PRJEB73284

report "Chimpanzee alignment and 1000 Genomes" fetch_relatives.sh fetch_relatives.nas.log
[ -f raw/ucsc/hg19.panTro6/hg19.panTro6.net.axt.gz ] && echo "  chimpanzee alignment: complete" || echo "  chimpanzee alignment: not yet"
d=raw/1000genomes/phase3
[ -f "$d/files.tsv" ] && echo "  1000 Genomes: $(count "$d" '*genotypes.vcf.gz') of $(awk -F'\t' '$1 ~ /genotypes[.]vcf[.]gz$/' "$d/files.tsv" | wc -l | tr -d ' ') chromosome files complete, $(gb "$(bytes "$d")") on disk"

for part in ust-ishim denisova25 vindija archive; do
  report "X and Y chromosomes: $part" "fetch_sex_chromosomes.sh $part" "fetch_sex_$part.nas.log"
done

part=$(find raw -name '*.part' 2>/dev/null)
if [ -n "$part" ]; then
  a=$(bytes "$part"); sleep 20; b=$(bytes "$part")
  echo "--- speed over the last 20 seconds: $(( (b - a) / 20 / 1024 )) KB/s across $(echo "$part" | wc -l) file(s) in progress"
fi
echo "--- free space: $(df -h . | awk 'NR==2{print $4}')"
