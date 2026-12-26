"""Counts flashes the way broadcasters do: pairs of opposite changes of at least 10 % of full luminance, darker side below 0.8, over a quarter of a field of view (or, with --whole, of the picture).  python studio/flashes.py film.mp4 [--whole]"""
import subprocess, sys
import numpy as np
W, H = 64, 36
r = subprocess.run(['ffmpeg', '-hide_banner', '-loglevel', 'error', '-i', sys.argv[1], '-vf', f'scale={W}:{H}:flags=area,format=rgb24', '-f', 'rawvideo', '-'], capture_output=True).stdout
x = np.frombuffer(r, np.uint8).reshape(-1, H, W, 3) / 255.0
y = np.where(x <= .04045, x / 12.92, ((x + .055) / 1.055) ** 2.4) @ [.2126, .7152, .0722]
n = len(y); low, high, way = y[0].copy(), y[0].copy(), np.zeros((H, W), int)
ups, downs = np.zeros((n, H, W), bool), np.zeros((n, H, W), bool)
for i in range(1, n):
    v = y[i]; low, high = np.minimum(low, v), np.maximum(high, v)
    up, down = (v - low >= .1) & (low < .8) & (way <= 0), (high - v >= .1) & (v < .8) & (way >= 0)
    ups[i], downs[i] = up, down
    way = np.where(up, 1, np.where(down, -1, way)); low = np.where(up | (way > 0) & (v > high - 1e-9), np.where(up, v, low), low); high = np.where(up, v, np.where(down, v, high)); low = np.where(down, v, low)
def apart(t):
    out = []
    for i in np.flatnonzero(t):
        if not out or i - out[-1] > 5: out.append(i)
    return out

def big(e, other):
    """Pictures in which a quarter of some field of view changes the same way within three pictures; what merely moves gets brighter here and darker there."""
    k = np.array([e[max(0, i - 2):i + 1].any(0).astype(float) - other[max(0, i - 2):i + 1].any(0) for i in range(n)]); c = np.pad(k.cumsum(1).cumsum(2), ((0, 0), (1, 0), (1, 0)))
    if '--whole' in sys.argv: return apart(k.mean((1, 2)) >= .25)
    best = np.zeros(n)
    for a in range(0, H - 11, 3):
        for b in range(0, W - 20, 4): best = np.maximum(best, (c[:, a + 12, b + 21] - c[:, a, b + 21] - c[:, a + 12, b] + c[:, a, b]) / 252)
    return apart(best >= .25)
u, d = big(ups, downs), big(downs, ups); turns = sorted([(i, 1) for i in u] + [(i, -1) for i in d]); seq = []
for i, s in turns:
    if not seq or seq[-1][1] != s: seq.append((i, s))
t = np.array([i for i, _ in seq]) / 60; worst = max((np.sum((t >= a) & (t < a + 1)) // 2, a) for a in t) if len(t) else (0, 0)
print(f'{n} pictures, {len(seq) // 2} flashes, at most {worst[0]} within a second (from {worst[1]:.2f} s)')
print('seconds with two or more:', sorted({round(float(a), 1) for a in t if np.sum((t >= a) & (t < a + 1)) // 2 >= 2}))
