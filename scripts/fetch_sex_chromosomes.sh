#!/usr/bin/env bash
# X and Y chromosomes of more ancient people, so that both sexes are covered. Everything is on hg19/GRCh37.
# The Altai Neandertal and the Denisovan finger bone (fetch_neandertal.sh) are both female: they have no Y.
#
#   ust-ishim    X and Y   a modern human man, Siberia (2.3 GB)
#   denisova25   X and Y   a Denisovan man (2.2 GB); see the terms below
#   vindija      X         a Neandertal woman, Croatia (2.5 GB)
#   archive      the Y chromosomes of three Neandertal and two Denisovan men (Petr et al. 2020, Science 369:1653):
#                one 9.7 GB archive, checked against its SHA-256; only its Y calls and target regions are unpacked
# The first three are genotype calls from the Max Planck Institute for Evolutionary Anthropology.
#
# Terms: free to use under the Fort Lauderdale principles. For Denisova 25 the producers ask that nobody publishes
# a genome-wide analysis before they do. Until their paper is out, nothing measured on that genome goes on the site.
#
# Usage: fetch_sex_chromosomes.sh [ust-ishim|denisova25|vindija|archive ...]   (default: all four)
# Safe to re-run: complete files are skipped, partial downloads resume.
set -uo pipefail
DATA="${EVOGENOME_DATA_DIR:-/Volumes/home/evogenome-data}"
MPI=http://cdna.eva.mpg.de
PETR=https://bioinf.eva.mpg.de/archaic-ychr
UA="evogenome-fetch/0.1"
[ -d "$DATA" ] || { echo "Data dir $DATA not found - is the NAS mounted?" >&2; exit 1; }

size_of() { stat -c%s "$1" 2>/dev/null || stat -f%z "$1"; }
md5_of() { (md5sum "$1" 2>/dev/null || md5 -r "$1") | cut -d' ' -f1; }
sha_of() { (sha256sum "$1" 2>/dev/null || shasum -a 256 "$1") | cut -d' ' -f1; }
remote_size() { curl -sIL -A "$UA" -m 60 "$1" | tr -d '\r' | awk 'tolower($1)=="content-length:"{s=$2} END{print s}'; }

# in_pieces URL FILE.part SIZE : four connections, one quarter of the file each. These servers are far away and slow per
# connection. Each piece grows in a file of its own, so an interrupted download carries on where every piece stopped.
in_pieces() {
  local url="$1" part="$2" size="$3" n=4 i try have
  local step=$(( (size + n - 1) / n ))
  for i in 0 1 2 3; do
    (
      first=$(( i * step )); last=$(( first + step - 1 )); [ "$last" -lt "$size" ] || last=$(( size - 1 ))
      want=$(( last - first + 1 ))
      for try in $(seq 1 30); do
        have=$(size_of "$part.$i" 2>/dev/null || echo 0)
        [ "$have" -lt "$want" ] || break
        [ "$try" = 1 ] || sleep 30
        curl -sS -f -L -A "$UA" -r "$(( first + have ))-$last" "$url" >> "$part.$i"
      done
      [ "$(size_of "$part.$i")" = "$want" ]
    ) &
  done
  for i in $(jobs -p); do wait "$i" || size=-1; done
  [ "$size" != -1 ] || return 1
  cat "$part.0" "$part.1" "$part.2" "$part.3" > "$part" && [ "$(size_of "$part")" = "$size" ] && rm -f "$part.0" "$part.1" "$part.2" "$part.3"
}

fail=0
# fetch URL DIR [CHECKSUM] : one file into DIR; CHECKSUM is an MD5 (32 digits) or a SHA-256 (64 digits).
fetch() {
  local url="$1" dir="$2" want="${3:-}" name file size md5 got
  name=$(basename "$url"); file="$dir/$name"
  mkdir -p "$dir"
  if [ -f "$file" ]; then echo "   ok $name (already here)"; return 0; fi
  size=$(remote_size "$url")
  [ -n "$size" ] || { echo "!! no size for $url"; fail=1; return 1; }
  echo "   .. $name ($size bytes)"
  if [ "$(size_of "$file.part" 2>/dev/null || echo 0)" != "$size" ]; then
    if [ "$size" -gt 1000000000 ]; then in_pieces "$url" "$file.part" "$size"
    else curl -sS -f -L -A "$UA" --retry 5 --retry-delay 30 -C - -o "$file.part" "$url"; fi || { echo "!! download failed: $url"; fail=1; return 1; }
  fi
  if [ "$(size_of "$file.part")" != "$size" ]; then echo "!! size mismatch for $url (left as $name.part)"; fail=1; return 1; fi
  md5=$(md5_of "$file.part")
  if [ -n "$want" ]; then
    got=$md5; [ "${#want}" = 64 ] && got=$(sha_of "$file.part")
    if [ "$got" != "$want" ]; then echo "!! checksum mismatch for $url"; rm -f "$file.part"; fail=1; return 1; fi
  fi
  # a file with a published checksum is whole; the others are read through once to be sure
  [ -n "$want" ] || case "$name" in *.gz) gzip -t "$file.part" 2>/dev/null || { echo "!! not whole: $name"; fail=1; return 1; } ;; esac
  mv "$file.part" "$file"
  [ -f "$dir/manifest.tsv" ] || printf 'file\tsource_url\tbytes\tmd5\tretrieved_utc\n' > "$dir/manifest.tsv"
  printf '%s\t%s\t%s\t%s\t%s\n' "$name" "$url" "$size" "$md5" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" >> "$dir/manifest.tsv"
  echo "   ok $name"
}

VCF="$DATA/raw/mpi-eva/VCF"; BED="$DATA/raw/mpi-eva/FilterBed"
V="$MPI/neandertal/Vindija"; D="$MPI/denisova/Den25"

ust_ishim() {   # the small Y files first
  local c
  for c in Y X; do
    fetch "$V/FilterBed/Ust_Ishim/chr${c}_mask.bed.gz" "$BED/Ust_Ishim"
    fetch "$V/VCF/Ust_Ishim/chr${c}_mq25_mapab100.vcf.gz" "$VCF/Ust_Ishim"
  done
}

denisova25() {
  fetch "$D/VCF/README" "$VCF/Denisova25"
  fetch "$D/FilterBed/Denisova25.chrY.L35MQ25.B30.map35_100.GCcov.noSimpleRepeat.noIndel.capture_full.bed.gz" "$BED/Denisova25"
  fetch "$D/VCF/Denisova25.chrY.L35MQ25.B30.map35_100.vcf.gz" "$VCF/Denisova25"
  fetch "$D/FilterBed/Denisova25.chrX.hg19.L35MQ25.map35_100.GCcov.noSimpleRepeat.noIndel.bed.gz" "$BED/Denisova25"
  fetch "$D/VCF/chrX.Den25.L35MQ25.B30.map35_100.vcf.gz" "$VCF/Denisova25"
}

vindija() {
  local sum
  sum=$(curl -sS -f -L -A "$UA" "$V/VCF/Vindija33.19/md5sums.txt" | awk '$2 ~ /chrX_/{print $1}')
  [ "${#sum}" = 32 ] || { echo "!! could not read Vindija's md5sums.txt"; fail=1; return 1; }
  fetch "$V/FilterBed/Vindija33.19/chrX_mask.bed.gz" "$BED/Vindija33.19"
  fetch "$V/VCF/Vindija33.19/chrX_mq25_mapab100.vcf.gz" "$VCF/Vindija33.19" "$sum"
}

# bioinf.eva.mpg.de sends the wrong intermediate certificate, so curl on Linux cannot connect it to a root it trusts.
# The server's certificate names its real issuer: fetch that one, accept it only if it checks out against the roots
# already trusted here, and give it to curl beside them. The server is still verified on every request.
complete_chain() {
  local dir="$1" roots=/etc/ssl/certs/ca-certificates.crt host=${PETR#https://} url
  host=${host%%/*}
  curl -sS -o /dev/null -I -A "$UA" -m 30 "$PETR/" 2>/dev/null && return 0   # nothing to repair
  [ -f "$roots" ] || { echo "!! no list of trusted roots at $roots"; return 1; }
  openssl s_client -connect "$host:443" -servername "$host" < /dev/null 2>/dev/null | openssl x509 > "$dir/leaf.pem" || return 1
  url=$(openssl x509 -in "$dir/leaf.pem" -noout -text | sed -n 's/.*CA Issuers - URI:\(http[^ ]*\).*/\1/p' | head -n 1)
  curl -sS -f -m 60 -o "$dir/issuer.der" "$url" || return 1
  openssl x509 -inform DER -in "$dir/issuer.der" -out "$dir/issuer.pem" || return 1
  openssl verify -CAfile "$roots" "$dir/issuer.pem" > /dev/null || { echo "!! $url is not signed by a trusted root"; return 1; }
  cat "$roots" "$dir/issuer.pem" > "$dir/bundle.pem"
  export CURL_CA_BUNDLE="$dir/bundle.pem"
}

archive() {
  local dir="$DATA/raw/archaic-ychr" sum
  if [ -f "$dir/calls/.complete" ]; then echo "   ok Y calls (already unpacked)"; return 0; fi
  certs=$(mktemp -d); trap 'rm -rf "$certs"' EXIT
  complete_chain "$certs" || { echo "!! could not verify $PETR"; fail=1; return 1; }
  sum=$(curl -sS -f -L -A "$UA" "$PETR/data.tar.gz.sha256sum" | cut -d' ' -f1)
  [ "${#sum}" = 64 ] || { echo "!! could not read $PETR/data.tar.gz.sha256sum"; fail=1; return 1; }
  fetch "$PETR/data.tar.gz" "$dir" "$sum" || return 1
  # only the named kinds of file, into a new folder of their own (El Sidron 1253 was read only at the lippold target)
  rm -rf "$dir/calls.part"; mkdir -p "$dir/calls.part"
  tar -xzf "$dir/data.tar.gz" -C "$dir/calls.part" --no-same-owner --wildcards \
    '*data/vcf/full_*' '*data/vcf/lippold_elsidron2.vcf.gz*' '*data/coord/*' \
    || { echo "!! could not unpack data.tar.gz"; fail=1; return 1; }
  touch "$dir/calls.part/.complete"; mv "$dir/calls.part" "$dir/calls"
  echo "   ok Y calls unpacked"
}

[ $# -gt 0 ] || set -- ust-ishim denisova25 vindija archive
for part in "$@"; do
  echo "== $part"
  case "$part" in
    ust-ishim) ust_ishim ;;
    denisova25) denisova25 ;;
    vindija) vindija ;;
    archive) archive ;;
    *) echo "usage: fetch_sex_chromosomes.sh [ust-ishim|denisova25|vindija|archive ...]" >&2; exit 2 ;;
  esac
done
[ "$fail" = 0 ] && echo "done"
exit "$fail"
