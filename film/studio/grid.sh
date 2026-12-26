# map with a grid: grid.sh seed span out cx cz
cd "$(dirname "$0")/.." || exit 1
bun studio/map.ts $1 $2 tmp/map_$1.png $4 $5
python3 - "$@" <<'PY'
import sys, subprocess
seed, span, out, cx, cz = sys.argv[1], float(sys.argv[2]), sys.argv[3], float(sys.argv[4]), float(sys.argv[5])
N = 1536; k = N / span
step = next(s for s in (32, 64, 128, 256, 512, 1024) if span / s <= 12)
d = []
import math
x = math.ceil((cx - span / 2) / step) * step
while x < cx + span / 2:
    p = (x - cx + span / 2) * k; d.append(f"line {p:.0f},0 {p:.0f},{N}"); d.append(f"text {p+3:.0f},14 '{x:.0f}'"); x += step
z = math.ceil((cz - span / 2) / step) * step
while z < cz + span / 2:
    p = (z - cz + span / 2) * k; d.append(f"line 0,{p:.0f} {N},{p:.0f}"); d.append(f"text 3,{p-3:.0f} '{z:.0f}'"); z += step
subprocess.run(["convert", f"tmp/map_{seed}.png", "-filter", "point", "-resize", f"{N}x{N}", "-fill", "white", "-stroke", "rgba(255,255,255,0.35)", "-strokewidth", "1", "-pointsize", "15", "-draw", " ".join(d), out], check=True)
PY
