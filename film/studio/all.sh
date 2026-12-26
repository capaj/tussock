#!/usr/bin/env bash
# Films the given shots one after another in full quality; the log says how each went
cd "$(dirname "$0")/.." || exit 1
log="takes/film-$1.log"; shift
: > "$log"
for s in "$@"; do nice -n 5 timeout 400 node studio/shoot.mjs "$s" >> "$log" 2>&1 || echo "$s: FAILED or too slow" >> "$log"; done
echo "all done" >> "$log"
