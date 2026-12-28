#!/usr/bin/env bash
# Runs ON THE NAS. Starts the long downloads so they keep going with no laptop attached.
# Safe to run again at any time (for example after the NAS restarts): a job that is
# already running is left alone, finished files are skipped, partial files resume.
#
#   ssh "$EVOGENOME_NAS" evogenome-data/scripts/nas_start_downloads.sh
set -u
EVOGENOME_DATA_DIR="$(cd "$(dirname "$0")/.." && pwd)"
export EVOGENOME_DATA_DIR
cd "$EVOGENOME_DATA_DIR" || exit 1

# The NAS has no pgrep.
running() { ps -eo args | grep -v grep | grep -q "bash ./scripts/$1"; }

# start NAME LOG COMMAND... : run COMMAND in passes until it succeeds, detached from this login.
start() {
  local name="$1" log="$2"; shift 2
  if running "$name"; then echo "already running: $name"; return; fi
  nohup setsid bash -c '
    for pass in $(seq 1 60); do
      echo "== pass $pass, $(date -u +%Y-%m-%dT%H:%M:%SZ)"
      "$@" && { echo "== ALL DONE"; exit 0; }
      sleep 600
    done
    echo "== GAVE UP after 60 passes"' _ "$@" >> "$log" 2>&1 < /dev/null &
  echo "started: $name (log: $log)"
}

# Altai Neandertal, then Denisova, then the GRCh37 human reference they are measured against.
start fetch_neandertal.sh fetch_archaic.nas.log ./scripts/fetch_neandertal.sh Altai Denisova
# Ranis and Zlatý kůň early modern humans (ENA study PRJEB78725). ENA delivered 233 of its 240 files; the last seven
# (the largest BAMs) kept stalling there, so they come from NCBI's copy instead, in .sra format (fetch_sra_runs.sh says why).
start fetch_sra_runs.sh fetch_sra_PRJEB78725.nas.log ./scripts/fetch_sra_runs.sh \
  ERR13475329 ERR13475326 ERR13475331 ERR13475325 ERR13475332 ERR13475330 ERR13475327
# Thorin, a late Neandertal from Grotte Mandrin, France (ENA study PRJEB73284, 7 GB).
start "fetch_ena_study.sh PRJEB73284" fetch_ena_PRJEB73284.nas.log ./scripts/fetch_ena_study.sh PRJEB73284
# Chimpanzee alignment and present-day genomes (1000 Genomes), for the relatives chapter.
start fetch_relatives.sh fetch_relatives.nas.log ./scripts/fetch_relatives.sh
# CellGemma, Google DeepMind's open cell-response model (15.6 GB), to explore for the cell chapter.
start fetch_cellgemma.sh fetch_cellgemma.nas.log ./scripts/fetch_cellgemma.sh
# Arthropods: common house spider, honey bee, red fire ant, monarch butterfly (NCBI RefSeq, annotated).
start fetch_ncbi_assembly.sh fetch_arthropods.nas.log ./scripts/fetch_ncbi_assembly.sh \
  GCF_016802725.1 GCF_003254395.2 GCF_018135715.1 GCF_982258835.1
# X and Y of more ancient people, so both sexes are covered (17 GB): one job each, since each is slow on its own.
for part in ust-ishim denisova25 vindija archive; do
  start "fetch_sex_chromosomes.sh $part" "fetch_sex_$part.nas.log" ./scripts/fetch_sex_chromosomes.sh "$part"
done
