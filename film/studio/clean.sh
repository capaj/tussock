#!/usr/bin/env bash
# Joins the parts of the opening and of the ending and takes the grain out of them: out/opening.rgb.mov, out/ending.rgb.mov
cd "$(dirname "$0")/.." || exit 1
export OIDN_NUM_THREADS=${OIDN_NUM_THREADS:-5} OIDN_SET_AFFINITY=0
one() { # name, first pictures of the parts, then pieces to work on side by side: from:to:how many neighbours to average with
  local name=$1 parts=$2 i=0 p a b n; shift 2; mkdir -p out/clean
  for p in $parts; do echo "file '$PWD/out/$name/part-$p.rgb.mov'"; done > "out/clean/$name.txt"
  ffmpeg -hide_banner -loglevel error -y -f concat -safe 0 -i "out/clean/$name.txt" -c copy "out/clean/$name-all.rgb.mov"
  for p in "$@"; do IFS=: read -r a b n <<< "$p"; nice -n 5 model/venv/bin/python studio/clean.py "out/clean/$name-all.rgb.mov" "out/clean/$name-$i.rgb.mov" --along "$n" --only "$a" "$b" & i=$((i + 1)); done; wait
  for ((p = 0; p < i; p++)); do echo "file '$PWD/out/clean/$name-$p.rgb.mov'"; done > "out/clean/$name.txt"
  ffmpeg -hide_banner -loglevel error -y -f concat -safe 0 -i "out/clean/$name.txt" -c copy "out/$name.rgb.mov"
  echo "$name: $(ffprobe -v error -count_packets -show_entries stream=nb_read_packets -of csv=p=0 "out/$name.rgb.mov") pictures"
}
# what flies about (the words, the stones) must not be averaged
case ${1:-both} in opening | both) one opening '0 240 480 690' 0:227:4 227:454:4 454:530:0 530:691:4 691:852:4;; esac
case ${1:-both} in ending | both) one ending '0 210' 0:40:0 40:165:4 165:290:4 290:414:4;; esac
