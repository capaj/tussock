#!/usr/bin/env bash
# The final pictures of the ending, on the processor and with low priority.
cd "$(dirname "$0")/.." || exit 1
source ./env.sh; cd bloodshot || exit 1
cp target/tussock_outro ../out/ending/film
for r in 0:210 210:414; do
  a=${r%:*}; b=${r#*:}; out=../out/ending/part-$a.rgb.mov
  [ -s "$out.done" ] && continue
  nice -n 15 ../out/ending/film -o "$out" --from "f$a" --to "f$b" --size 2560x1440 --fps 60 --shutter-samples 1 --no-verify --no-audio --set spp=24 --set steps=160 > "$out.log" 2>&1
  ffprobe -v error -count_packets -show_entries stream=nb_read_packets -of csv=p=0 "$out" > "$out.done"
  echo "$(date +%T) part $a: $(cat "$out.done") frames"
done
echo "all parts done"
