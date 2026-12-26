#!/usr/bin/env bash
# The final pictures of the opening, in four parts, on the processor and with low priority.
cd "$(dirname "$0")/.." || exit 1
source ./env.sh; cd bloodshot || exit 1
cp target/tussock_intro ../out/opening/film
for r in 0:240 240:480 480:690 690:852; do
  a=${r%:*}; b=${r#*:}; out=../out/opening/part-$a.rgb.mov
  [ -s "$out.done" ] && continue
  nice -n 15 ../out/opening/film -o "$out" --from "f$a" --to "f$b" --size 2560x1440 --fps 60 --shutter-samples 1 --no-verify --no-audio --set spp=20 --set steps=128 --set fine=1 2>&1 | tail -2
  ffprobe -v error -count_packets -show_entries stream=nb_read_packets -of csv=p=0 "$out" > "$out.done"
  echo "$(date +%T) part $a: $(cat "$out.done") frames"
done
echo "all parts done"
