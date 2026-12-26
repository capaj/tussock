#!/usr/bin/env bash
# Small stills of the opening on one sheet: model/stills.sh <sheet.jpg> <size> <frame>...
cd "$(dirname "$0")/.." || exit 1
source ./env.sh; out=$1; size=$2; shift 2; dir=$(mktemp -d out/intro/st.XXXX); n=0; in=()
for t in "$@"; do (cd bloodshot && nice -n 15 timeout 100 ./target/tussock_intro --still "../$dir/$n.png" --at "f$t" --size "$size" --scale 1 ${FILM_ARGS:-} 2>&1 | grep -i "trap\|error" | head -3); in+=(-i "$dir/$n.png"); n=$((n+1)); done
cols=$(( n > 4 ? 3 : 2 )); ffmpeg -hide_banner -loglevel error -y -framerate 1 -i "$dir/%d.png" -vf "tile=${cols}x$(( (n + cols - 1) / cols )):padding=4" -frames:v 1 -q:v 2 "$out"; echo "$out: $n stills"
