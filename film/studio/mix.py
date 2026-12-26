"""The sound of the film: song, sounds of the game and what the opening and the ending need.  music/venv/bin/python studio/mix.py out/film.wav"""
import sys
from pathlib import Path
import numpy as np, soundfile as sf, pyloudnorm
from scipy.signal import butter, sosfilt, fftconvolve, resample_poly
sys.path.insert(0, 'studio')
from cut import *
SR, LENGTH, END = 48000, 68.7, GAME + 119.5 * 0.4
N = int(LENGTH * SR); rng = np.random.default_rng(7)
db = lambda x: 10 ** (x / 20)

def load(path):
    x, sr = sf.read(path, dtype='float64', always_2d=True)
    if x.shape[1] == 1: x = np.repeat(x, 2, 1)
    return x if sr == SR else resample_poly(x, SR, sr, axis=0)

ONE = {}
def one(name):
    if name not in ONE: ONE[name] = load(f'out/sound/one-{name.replace(":", "-")}.wav')
    return ONE[name]

def put(bus, x, at, gain=1.0, pan=0.0, rate=1.0):
    """Lays a sound on a bus. `pan` -1 left to 1 right, `rate` how high it sounds."""
    if x.ndim == 1: x = np.stack([x, x], 1)
    if rate != 1.0:
        t = np.arange(0, len(x) - 1, rate); x = np.stack([np.interp(t, np.arange(len(x)), x[:, c]) for c in (0, 1)], 1)
    a = (pan + 1) * np.pi / 4; x = x * gain * np.array([np.cos(a), np.sin(a)]) * 2 ** 0.5
    i = int(round(at * SR)); j = max(0, -i); n = min(len(x), N - i)
    if n > j: bus[i + j:i + n] += x[j:n]

def tone(kind, f, x, order=2): return sosfilt(butter(order, np.array(f) / (SR / 2), kind, output='sos'), x, axis=0)
def shape(n, *pts):
    t, v = zip(*pts); return np.interp(np.arange(n) / SR, t, v)[:, None]
noise = lambda s: rng.normal(size=(int(s * SR), 2)) * 0.3

def sweep(s, lo, hi, q=0.5):
    """Noise whose colour moves from lo to hi Hz."""
    x, out, n, h = noise(s + 0.2), np.zeros((int((s + 0.2) * SR), 2)), 2048, 512
    w = np.hanning(n)[:, None]; f = np.fft.rfftfreq(n, 1 / SR)[:, None]
    for i in range(0, len(x) - n, h):
        c = lo * (hi / lo) ** min(1, i / SR / s)
        out[i:i + n] += np.fft.irfft(np.fft.rfft(x[i:i + n] * w, axis=0) * np.exp(-np.log(np.maximum(f, 1) / c) ** 2 / (2 * q * q)), axis=0) * w
    return out[:int(s * SR)] / 1.5 / max(1e-9, np.abs(out).max()) * 1.5

def deep(s=1.6, f0=95, f1=34, drive=1.6):
    """A blow that is felt more than heard."""
    t = np.arange(int(s * SR)) / SR; p = 2 * np.pi * np.cumsum(f1 + (f0 - f1) * np.exp(-t * 14)) / SR
    x = np.sin(p) * np.exp(-t * 3.0 / s * 1.5); x = np.tanh(x * drive) / np.tanh(drive)
    crack = tone('lowpass', 900, noise(0.12))[:, 0] * np.exp(-np.arange(int(0.12 * SR)) / SR * 45); x[:len(crack)] += crack * 1.6
    x[-2000:] *= np.linspace(1, 0, 2000); return np.stack([x, x], 1)

def ring(s=1.4, f=1900):
    """Steel that is drawn."""
    t = np.arange(int(s * SR)) / SR; x = sum(a * np.sin(2 * np.pi * f * k * t + k) * np.exp(-t * (3 + 2.2 * k)) for k, a in ((1, 1), (1.47, .7), (2.09, .6), (2.76, .4), (3.4, .25)))
    x = np.stack([x, np.roll(x, 90)], 1) * 0.25; x *= np.minimum(1, t / 0.012)[:, None]; w = sweep(0.22, 2500, 9000, 0.35); x[:len(w)] += w * shape(len(w), (0, 0), (0.16, .7), (0.22, 0)); return x

n = int(2.6 * SR); room = rng.normal(size=(n, 2)) * np.exp(-np.arange(n) / SR * 2.5)[:, None]; room = tone('lowpass', 5200, tone('highpass', 180, room)); room[:int(.012 * SR)] = 0; room /= np.sqrt((room ** 2).sum(0))
def wet(x, tail=2.6): x = np.concatenate([x, np.zeros((int(tail * SR), 2))]); return np.stack([fftconvolve(x[:, c], room[:, c])[:len(x)] for c in (0, 1)], 1)

# ------------------------------------------------------------ the song
A, B = load('music/takes/glam-27.wav'), load('music/takes/glam-24.wav')
song = np.zeros((N, 2)); X = 0.010
#        from the song, seconds there, second of the film, until
PARTS = [(B, 0.044, GAME - 6.4, GAME), (A, 0.040, GAME, SECONDS(80)), (B, 25.644, SECONDS(80), SECONDS(92)), (A, 32.040, SECONDS(92), LENGTH)]
for k, (x, s, a, b) in enumerate(PARTS):
    i, j, c = int(round((a - X) * SR)), int(round((b if k == 3 else b) * SR)), int(round((s - X) * SR))
    if c < 0: i -= c; c = 0
    y = x[c:c + j - i].copy(); f = int(X * SR); y[:f] *= np.sin(np.linspace(0, np.pi / 2, f))[:, None] ** 2
    if k < 3: y[-f:] *= np.cos(np.linspace(0, np.pi / 2, f))[:, None] ** 2
    if k == 0: y *= db(1.5)
    if k == 2: y *= db(3.0)
    song[i:i + len(y)] += y
    if k in (0, 1):                                                       # what the last bar leaves in the room when it is cut off
        tail = wet(y[-int(0.5 * SR):], 1.6)[int(0.5 * SR):]; put(song, tail, b, 0.35 if k == 0 else 0.6)

# ------------------------------------------------------------ the game
game = np.zeros((N, 2))
GAIN = dict(wake=.30, mine=.62, cart=.50, craft=.45, pegasus=.42, build=.50, horde=.10, faces=.40, slash=.55, melee=.55, golem=.62, ender=.52, warden=.72, king=.66, bow=.62, field=.62, fuse=.62, run=.45, boom=.95, chase=0, gate=.62, nether=.60, eyes=.60, end=.72, clash=.62)
for s, a, b in CUT:
    x = load(f'out/sound/{s}.wav'); p = np.abs(x).max()
    if p < 1e-6 or not GAIN[s]: continue
    x = tone('highpass', 45, x); x = np.tanh(x / p * 2.2) / np.tanh(2.2) if s in ('boom', 'king', 'golem', 'field', 'end') else x / p
    k, f = int((b - a) * 0.4 * SR), int(0.22 * SR); x = x[:k + f]; e = min(len(x), k + f) - k
    if e > 0: x[k:k + e] *= np.linspace(1, 0, f)[:e, None] ** 2
    put(game, x, SECONDS(a), GAIN[s])

# ------------------------------------------------------------ everything else
fx, far = np.zeros((N, 2)), np.zeros((N, 2))                              # `far` goes through the room
beat = SECONDS
# the opening: a low chord on A that opens as the camera comes nearer
t = np.arange(int(14.0 * SR)) / SR; pad = np.zeros((len(t), 2))
for f, a in ((55, .55), (82.41, .30), (110, .26), (164.81, .13), (220, .09), (277.18, .05), (329.63, .045)):
    for c in (0, 1): pad[:, c] += a * sum(np.sin(2 * np.pi * f * (1 + d) * t + p + c) for d, p in ((0, 0), (.0017, 1.1), (-.0021, 2.3))) / 3
air = tone('bandpass', (180, 1400), noise(14.0)) * (0.55 + 0.45 * np.sin(2 * np.pi * t / 5.3))[:, None]
pad = pad * shape(len(t), (0, 0), (.9, 0), (2.8, .5), (7.4, 1), (7.6, 1), (7.75, .45), (12.4, .5), (14, .9)) + air * shape(len(t), (0, .02), (1, .05), (7.4, .14), (14, .1))
put(fx, pad[:int(14.0 * SR)] * shape(int(14.0 * SR), (0, 1), (13.98, 1), (14.0, 0)), 0, .085)
put(far, deep(1.8, 70, 40, 1.1), 0.9, .16)
WORDS = [2.30, 2.48, 2.64, 2.86, 3.50, 3.66, 3.80, 4.00, 4.20, 4.36, 4.56, 5.20, 5.36, 5.54, 5.78]
NOTES = [57, 61, 64, 71, 57, 59, 61, 64, 66, 68, 69, 66, 68, 71, 76]
for i, (at, m) in enumerate(zip(WORDS, NOTES)):
    pan = (-.45, -.2, .05, .4, -.6, -.45, -.25, -.05, .15, .3, .5, -.35, -.15, .1, .35)[i]
    put(fx, one(f'felt:{m}'), at, .10, pan); put(far, one(f'felt:{m}'), at, .14, pan)
put(fx, one('dig:stone:0'), 4.56, .50, .35); put(far, one('dig:stone:0'), 4.56, .42, .35); put(far, one('felt:45'), 4.56, .20)
# the drums: the letters are blown away, the lenses flicker and come on
put(fx, deep(1.5, 110, 38), 7.6, .55); w = sweep(1.1, 500, 3800); put(fx, w * shape(len(w), (0, .2), (.10, 1), (.35, .55), (1.1, 0)), 7.58, .30)
for at, g in ((7.6, .10), (8.0, .13), (8.4, .15)):
    h = np.sign(np.sin(2 * np.pi * 110 * np.arange(int(.22 * SR)) / SR)) * (rng.random(int(.22 * SR)) > .25); put(fx, tone('bandpass', (700, 5000), np.stack([h, h], 1)) * shape(len(h), (0, 1), (.05, .5), (.22, 0)), at, g)
put(fx, deep(2.0, 80, 36), 8.4, .40); hum = pad[:int(5.6 * SR)] * 0
for f, a in ((110, .5), (220, .3), (330, .2), (440, .14), (660, .08)): hum += a * np.sin(2 * np.pi * f * t[:len(hum)] * (1 + .0008 * np.sin(2 * np.pi * .7 * t[:len(hum)])))[:, None]
put(fx, hum * shape(len(hum), (0, 0), (.35, .5), (3.6, .35), (5.4, 1), (5.59, 1), (5.6, 0)), 8.4, .075)
for at, s, g, a, b in ((9.3, 1.5, .10, -.7, .7), (11.2, 1.3, .16, .6, -.4)):                 # the camera passes over arm and strap
    w = sweep(s, 260, 900, .5); put(fx, w * shape(len(w), (0, 0), (s * .55, 1), (s, 0)), at, g, (a + b) / 2)
w = sweep(2.4, 260, 9000, .7); put(fx, w * shape(len(w), (0, 0), (1.4, .22), (2.2, .8), (2.36, 1), (2.4, 0)), GAME - 2.4, .42)
put(fx, one('voice:dragon:howl:0')[::-1][-int(1.2 * SR):] * shape(int(1.2 * SR), (0, 0), (1.15, 1), (1.2, 0)), GAME - 1.2, .16)
put(fx, deep(2.2, 120, 34, 2), GAME, .75)
# cuts: a rush of air into the big ones, a blow underneath
def rush(b, g=.22, s=.45, lo=500, hi=5200):
    w = sweep(s, lo, hi, .6); put(fx, w * shape(len(w), (0, 0), (s * .8, .7), (s * .97, 1), (s, 0)), beat(b) - s, g, rng.uniform(-.3, .3))
for b in (8, 12, 24, 38, 44, 48, 52, 61, 65, 76, 97, 103, 107, 112, 117): rush(b)
for b, g in ((8, .34), (14, .42), (16, .30), (24, .34), (28, .30), (44, .45), (45.5, .45), (47, .45), (48, .40), (51, .35), (52, .40), (55, .35), (59, .60), (61, .30), (63, .35), (65, .40), (67, .65), (69, .60), (73, .30), (76, .55), (77.5, .55), (79, .55), (103, .30), (104, .60), (107, .40), (112, .35), (113, .45), (114, .40), (117, .45), (118, .45), (119, .55)): put(fx, deep(1.1, 105, 40), beat(b), g * .85)
put(fx, ring(), beat(42), .30, .1); put(far, ring(), beat(42), .22, .1)
put(fx, ring(1.0, 2300), beat(20), .16, .2)                                                 # the finished blade
for b, m in ((17, 69), (18, 73), (19, 76), (20, 81)): put(fx, one(f'felt:{m}'), beat(b), .22); put(far, one(f'felt:{m}'), beat(b), .16)
for i in range(16):                                                                          # the horde has throats
    who = ('voice:zombie:alert:0', 'voice:zombie:idle:0', 'voice:zombie:alert:1', 'voice:skeleton:idle:0', 'voice:zombie:idle:1', 'voice:zombie:alert:2', 'voice:skeleton:alert:0', 'voice:zombie:idle:2')[i % 8]
    put(far, one(who), beat(38) + i * .148 + rng.uniform(0, .08), rng.uniform(.18, .34) * (.5 + i / 20), rng.uniform(-.9, .9), rng.uniform(.82, 1.08))
for i in range(44): put(fx, one(f'step:grass:{i % 4}'), beat(38) + i * .054 + rng.uniform(0, .03), .10 * (.4 + i / 44), rng.uniform(-.9, .9), rng.uniform(.6, .8))
put(fx, one('voice:zombie:alert:1'), beat(44) + .05, .42, -.1, .8); put(fx, one('voice:skeleton:alert:1'), beat(45.5) + .05, .40, .1, .9)
# the fuse burns, he runs, everything holds its breath
h = one('sound:fuse:0'); L = int((92 - 82) * .4 * SR); y = np.concatenate([h] * (L // len(h) + 1))[:L]; y = tone('highpass', 1400, y)
put(fx, y * shape(L, (0, .35), (.2, 1), (1.6, .7), (3.2, 1.2), (3.98, 1.5), (4.0, 0)), beat(82), .34)
for i in range(13): put(fx, one(f'step:wood:{i % 3}'), beat(86.4) + i * .172, .42, (-.15, .15)[i % 2], .9)
w = sweep(2.4, 160, 7000, .8); put(fx, w * shape(len(w), (0, 0), (1.5, .25), (2.3, .9), (2.33, 1), (2.36, 0), (2.4, 0)), beat(92) - 2.4, .40)
t2 = np.arange(int(2.4 * SR)) / SR; rise = np.sin(2 * np.pi * np.cumsum(110 * 2 ** (t2 / 2.4 * 2)) / SR) + .5 * np.sin(2 * np.pi * np.cumsum(165 * 2 ** (t2 / 2.4 * 2)) / SR); put(fx, rise[:, None].repeat(2, 1) * shape(len(rise), (0, 0), (2.33, 1), (2.36, 0)), beat(92) - 2.4, .09)
# the quarry goes up
put(fx, deep(3.2, 130, 28, 2.6), beat(92), 1.0); put(far, one('sound:blast:0'), beat(92), 1.0, 0, .55); put(fx, one('sound:blast:1'), beat(92), .8, 0, .7)
for i, b in enumerate((92.6, 93.1, 93.9, 94.5, 95.2, 96)): put(fx, deep(1.3, 115, 36), beat(b), .42 - .03 * i); put(far, one(f'sound:blast:{i % 3}'), beat(b), .42 - .04 * i, (-.6, .5, -.3, .7, -.5, .2)[i], .75)
# wings: air past the ears from the leap to the end of the flight
r = one('air:rush'); r = np.concatenate([r, r, r]); L = int((119 - 95.5) * .4 * SR); r = r[:L]; r = r / np.abs(r).max()
v = shape(L, *[((b - 95.5) * .4, g) for b, g in ((95.5, 0), (96.5, .8), (97, 1), (100, .85), (103, 1), (106.8, 1.3), (107, .8), (112, .9), (112.05, 0), (113.95, 0), (114, .9), (117, .8), (117.1, .2), (119, 0))]); put(fx, r * v, beat(95.5), .34)
for b, p in ((97.2, -.5), (99.4, .6), (101.3, -.2), (104.4, .1), (107.3, .2), (110.0, -.4)): put(fx, one('sound:rocket:0'), beat(b), .34, p)
put(far, one('sound:spell:0'), beat(104), .5); put(far, one('sound:gong:0'), beat(104), .30, 0, .5)
w = sweep(1.2, 200, 3000, .8); put(fx, w * shape(len(w), (0, 0), (1.0, .8), (1.19, 1), (1.2, 0)), beat(107) - 1.2, .30)
put(far, one('voice:dragon:howl:0'), beat(114.1), .55, .2); put(fx, one('voice:dragon:howl:0'), beat(117), .75, 0, .92); put(far, one('voice:dragon:alert:0'), beat(119), .5, 0, .9)
for b in (114.6, 115.6, 116.6): put(fx, one('sound:flap:0'), beat(b), .5, 0, .6)
put(fx, ring(.8, 2100), beat(118), .30, -.2); put(fx, one('sound:sweep:0'), beat(119), .6)
# the logo: the stones lock with the chord, then the date and the store
w = sweep(.5, 400, 7000, .6); put(fx, w * shape(len(w), (0, 0), (.45, .9), (.5, 0)), END - .5, .3)
put(fx, deep(3.0, 125, 30, 2.4), END, .80); put(far, one('sound:blast:2'), END, .5, 0, .5)
for i in range(26): put(fx, one(f'put:stone:{i % 5}'), END + .16 + .30 * (i / 26) ** .8 + rng.uniform(0, .02), rng.uniform(.18, .34), rng.uniform(-.8, .8), rng.uniform(.75, 1.05)); 
put(far, one('put:stone:2'), END + .46, .7, 0, .6)
for i in range(8): put(fx, one(f'put:grass:{i % 3}'), END + .45 + i * .03, .16, rng.uniform(-.7, .7))
for at, m in ((.8, 69), (1.2, 73), (1.6, 76)): put(fx, one(f'felt:{m}'), END + at, .34); put(far, one(f'felt:{m}'), END + at, .36)
for at, m in ((2.4, 81), (2.4, 69), (2.4, 57)): put(fx, one(f'felt:{m}'), END + at, .26); put(far, one(f'felt:{m}'), END + at, .34)

# ------------------------------------------------------------ all together
fx += tone('highpass', 30, wet(far)[:N] * .55 + far * .5)
GAME_LEVEL, FX_LEVEL = .50, .46
effects = game * GAME_LEVEL + fx * FX_LEVEL
# the song steps back a little where something big happens
e = np.abs(tone('lowpass', 2500, effects)).max(1); k = int(.005 * SR); e = e[:N // k * k].reshape(-1, k).max(1); g = np.zeros(len(e)); y = 0
for i, v in enumerate(e): y = max(v, y * np.exp(-.005 / .16)); g[i] = y
duck = np.interp(np.arange(N), np.arange(len(g)) * k, db(-np.clip(20 * np.log10(np.maximum(g, 1e-4) / .20), 0, 9) * .42))
song *= duck[:, None] * db(-1.0)
mix = song + effects
fadeout = np.ones(N); a = int((LENGTH - 1.5) * SR); fadeout[a:] = np.cos(np.linspace(0, np.pi / 2, N - a)) ** 2; mix *= fadeout[:, None]
meter = pyloudnorm.Meter(SR)

def limit(x, ceiling, ahead=.004, release=.09):
    """Looks ahead, so that nothing gets above the ceiling, also not between the samples."""
    up = np.stack([resample_poly(x[:, c], 4, 1) for c in (0, 1)], 1); p = np.abs(up).max(1)[:len(x) * 4].reshape(-1, 4).max(1)
    need = np.minimum(1, ceiling / np.maximum(p, 1e-9)); n = int(ahead * SR)
    from scipy.ndimage import minimum_filter1d
    need = minimum_filter1d(need, 2 * n + 1); out = np.empty(len(need)); y = 1.0; r = np.exp(-1 / (release * SR))
    for i, v in enumerate(need): y = v if v < y else v + (y - v) * r; out[i] = y
    k = np.hanning(n + 2)[1:-1]; out = np.minimum(np.convolve(np.pad(out, n, mode='edge'), k / k.sum(), 'same')[n:-n], 1)
    return x * out[:, None]
goal = -14.0
for _ in range(4):
    mix = limit(mix * db(goal - meter.integrated_loudness(mix)), db(-1.3))
up = np.abs(np.stack([resample_poly(mix[:, c], 4, 1) for c in (0, 1)], 1)).max()
sf.write(sys.argv[1], mix, SR, subtype='PCM_24')
Path('out/sound/bus').mkdir(exist_ok=True)
for name, x in (('song', song), ('game', game), ('fx', fx)): sf.write(f'out/sound/bus/{name}.wav', x, SR, subtype='FLOAT')
print(f'{len(mix) / SR:.2f} s, {meter.integrated_loudness(mix):.2f} LUFS, true peak {20 * np.log10(up):.2f} dBTP')
for name, a, b in (('opening', 1, 7.5), ('drums', 7.6, 14), ('montage 1', 14, 46), ('fuse', 46, 50.6), ('montage 2', 50.8, 61.8), ('ending', 61.8, 67)):
    s = slice(int(a * SR), int(b * SR)); print(f'  {name:10s} all {meter.integrated_loudness(mix[s]):6.1f}  song {meter.integrated_loudness(song[s]):6.1f}  game {meter.integrated_loudness(game[s] * GAME_LEVEL):6.1f}  fx {meter.integrated_loudness(fx[s] * FX_LEVEL):6.1f} LUFS')
