"""The game's logo in stone and grass: one mesh per stone and one per tuft.  python logo.py logo-new.json logo.glb stones.png grass.png"""
import sys, json, colorsys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
args = sys.argv[1:]
src = open('quest.py').read().replace('\nmain()\n', '\n'); quest = {}; sys.argv = [sys.argv[0], '--']; exec(compile(src, 'quest.py', 'exec'), quest)
D = json.load(open(args[0])); rng = np.random.default_rng(31)
B, CELL, N = 0.5, 256, 10                                               # a stone is half a scene unit wide; the atlas has 10 x 10 stones
rgb = lambda h: np.array(colorsys.hls_to_rgb(h[0] / 360, h[2] / 100, h[1] / 100))

def fuzz(size, *octaves):
    f = np.zeros((size, size))
    for s, a in octaves:
        n = gaussian_filter(rng.normal(size=(size, size)), s, mode='wrap'); f += a * n / n.std()
    return f

atlas = np.zeros((CELL * N, CELL * N, 3))
for i, s in enumerate(D['stones']):
    lay = gaussian_filter(rng.normal(size=(CELL, CELL)), (3.5, 60), mode='wrap'); lay /= lay.std()
    pits = np.clip(fuzz(CELL, (2.2, 1.0)) - 1.7, 0, 1)
    k = 1 + 0.030 * lay + fuzz(CELL, (40, 0.030), (9, 0.022), (1.2, 0.030)) - 0.30 * pits
    a, b = divmod(i, N)
    atlas[a * CELL:(a + 1) * CELL, b * CELL:(b + 1) * CELL] = np.clip(rgb(s['hsl']) * 0.93 * k[..., None] * [1.0, 0.985, 0.95], 0, 1)
Image.fromarray((atlas * 255).round().astype(np.uint8)).save(args[2])

G = [np.array(b['hsl']) for s in D['stones'] for b in s['blades']]
grass = np.zeros((64, 256, 3))
for i in range(64):
    h = G[i * len(G) // 64]
    for j, u in enumerate(np.linspace(0, 1, 256)):                       # dark at the root, light at the tip
        grass[i, j] = rgb((h[0] - 10 * u, h[1] + 8, h[2] * (0.42 + 0.95 * u)))
Image.fromarray((np.clip(grass, 0, 1) * 255).round().astype(np.uint8)).save(args[3])

W = rng.uniform(0, 6.28, (24, 3)); K = rng.normal(size=(24, 3)); K /= np.linalg.norm(K, axis=1)[:, None]; K *= np.r_[np.full(10, 6.0), np.full(14, 17.0)][:, None]
rough = lambda p, o: sum((0.0026 if i < 10 else 0.0011) * np.sin(p @ K[i] + W[i, 0] + o * (1.7 + i)) for i in range(24))

def stone(i):
    n, r, e = 30, 0.07, 1e-3
    a, b = divmod(i, N); P, Q, UV, T = [], [], [], []
    t = np.linspace(-1, 1, n) ; t = np.sign(t) * (1 - (1 - np.abs(t)) ** 1.35)   # finer towards the edges
    U, V = np.meshgrid(t, t, indexing='ij')
    for f, (ax, sg) in enumerate((ax, sg) for ax in range(3) for sg in (-1, 1)):
        def at(u, v):
            p = np.empty(u.shape + (3,)); p[..., ax], p[..., (ax + 1) % 3], p[..., (ax + 2) % 3] = sg, u, v
            q = np.clip(p, -1 + 2 * r, 1 - 2 * r); d = p - q; d /= np.linalg.norm(d, axis=-1, keepdims=True)
            p = (q + 2 * r * d) * 0.5
            return p + d * rough(p * 2, i)[..., None]
        p = at(U, V); c = np.cross(at(U + e, V) - at(U - e, V), at(U, V + e) - at(U, V - e)) * sg
        c /= np.linalg.norm(c, axis=-1, keepdims=True)
        k = np.arange(n * n).reshape(n, n); A, B_, C, E = k[:-1, :-1].ravel(), k[1:, :-1].ravel(), k[1:, 1:].ravel(), k[:-1, 1:].ravel()
        tri = np.concatenate([np.stack([A, B_, C], 1), np.stack([A, C, E], 1)])
        if sg < 0: tri = tri[:, ::-1]
        w = {0: (V, U), 1: (V, U), 2: (U, V)}[ax]                          # the layers lie flat on every side
        w = (w[0], w[1]) if ax != 1 else (U, V)
        uv = np.stack([(b + 0.5 + 0.47 * w[0]) / N, (a + 0.5 - 0.47 * w[1]) / N], -1)
        T.append(tri + len(P) * n * n); P.append(p.reshape(-1, 3)); Q.append(c.reshape(-1, 3)); UV.append(uv.reshape(-1, 2))
    return f'stone{i:02d}', np.concatenate(P) * B * 100, np.concatenate(Q), np.concatenate(UV), np.concatenate(T)

def tuft(i, s):
    P, Q, UV, T = [], [], [], []; m = 7
    blades = [(b['x'] - 0.5, 0.42, b['h'], b['lean'], b['w']) for b in s['blades']]
    tall = 1 if s['top'] else 0.62
    for _ in range(46): blades.append((rng.uniform(-0.47, 0.47), rng.uniform(-0.47, 0.47), rng.uniform(0.26, 0.78) * tall, rng.uniform(-0.3, 0.36), rng.uniform(0.045, 0.085)))
    for x, z, h, lean, w in blades:
        u = np.linspace(0, 1, m); face = rng.uniform(-0.7, 0.7); side = np.array([np.cos(face), 0, np.sin(face)]); back = rng.uniform(-0.18, 0.22)
        c = np.stack([x + lean * u ** 2 * 0.9 + lean * 0.1 * u, 0.485 + h * (u - 0.12 * u ** 2), z + back * u ** 2], 1)
        half = (w * (1 - u ** 1.6) + 0.002)[:, None] * side
        p = np.concatenate([c - half, c + half]); d = np.gradient(c, axis=0); q = np.cross(side, d); q /= np.linalg.norm(q, axis=1)[:, None]
        if q[0, 2] < 0: q = -q
        k = np.arange(m - 1); tri = np.concatenate([np.stack([k, k + m, k + m + 1], 1), np.stack([k, k + m + 1, k + 1], 1)])
        g = np.cross(p[tri[0, 1]] - p[tri[0, 0]], p[tri[0, 2]] - p[tri[0, 0]])
        if g @ q[0] < 0: tri = tri[:, ::-1]
        row = (rng.integers(64) + 0.5) / 64
        T.append(tri + sum(len(a) for a in P)); P.append(p); Q.append(np.concatenate([q, q])); UV.append(np.stack([np.tile(np.clip(u, 0.01, 0.99), 2), np.full(2 * m, row)], 1))
    return f'tuft{i:02d}', np.concatenate(P) * B * 100, np.concatenate(Q), np.concatenate(UV), np.concatenate(T)

parts, places = [], []
for i, s in enumerate(D['stones']):
    at = [(s['x'] + 0.5 - D['wide'] / 2) * B, (s['y'] + 2.5) * B, 0.0]
    parts.append(stone(i)); places.append(at)
    if s['blades']: parts.append(tuft(i, s)); places.append(at)
print(len(D['stones']), 'stones,', len(parts) - len(D['stones']), 'tufts,', sum(len(p[4]) for p in parts), 'triangles')
quest['glb'](parts, args[1], places)
