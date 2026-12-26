#!/usr/bin/env bash
# Everything that can be measured of a finished film, side by side: studio/check.sh out/final.mp4
cd "$(dirname "$0")/.." || exit 1
f=$1; t=$(mktemp -d tmp/check.XXXX); py=music/venv/bin/python; export PYTHONPATH=studio
ffprobe -v error -show_entries format=duration,size,bit_rate:stream=codec_name,profile,width,height,pix_fmt,color_space,color_transfer,color_range,r_frame_rate,nb_frames,sample_rate,channels -of default=nw=1 "$f" | tr '\n' ' '; echo
(ffmpeg -hide_banner -v error -i "$f" -f null - > "$t/decode" 2>&1; echo "decodes: $(wc -l < "$t/decode") errors") &
(ffmpeg -hide_banner -nostats -i "$f" -vn -af ebur128=peak=true -f null - 2>&1 | grep -E '^ +(I|LRA|Peak):' | tr -s ' \n' ' ' > "$t/loud"; echo "sound:$(cat "$t/loud")") &
(ffmpeg -hide_banner -nostats -i "$f" -an -vf "scale=640:-2,blackdetect=d=0.05:pix_th=0.02,freezedetect=n=-70dB:d=0.1" -f null - 2>&1 | grep -oE 'black_start.*|freeze_(start|end): .*' | tr '\n' ' ' > "$t/still"; echo "black or frozen: $(cat "$t/still")") &
($py studio/flashes.py "$f" --whole > "$t/whole" 2>&1; $py studio/flashes.py "$f" > "$t/part" 2>&1; sed 's/^/flashes, whole picture: /' "$t/whole"; sed 's/^/flashes, a quarter of the view: /' "$t/part") &
($py studio/onbeat.py "$f" out/sound/bus/song.wav > "$t/beat" 2>&1; tail -1 "$t/beat" | sed 's/^/cuts against the beat: /') &
wait
