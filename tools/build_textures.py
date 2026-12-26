#!/usr/bin/env python3
"""Builds the PBR material library in public/textures.

Photo-scanned sources come from Poly Haven (CC0). Everything that no scan covers
(foliage, birch bark, end grain, ore veins, ice, metal, water, noise) is synthesised here.

Each material becomes two images:
  <name>.a   rgb = albedo (sRGB),        a = height
  <name>.n   rg  = tangent normal (GL),  b = roughness, a = ambient occlusion
and one entry in src/data/materials.json. PNGs land in .cache/png; tools/encode.mjs turns them into AVIF.

Usage: python3 tools/build_textures.py [--only name,name]
"""
import argparse, json, os, subprocess, sys
import concurrent.futures as cf
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(ROOT, '.cache', 'textures')
OUT = os.path.join(ROOT, 'public', 'textures')
PNG = os.path.join(ROOT, '.cache', 'png')
SIZE = 1024
os.makedirs(CACHE, exist_ok=True)
os.makedirs(OUT, exist_ok=True)
os.makedirs(PNG, exist_ok=True)

# ---------------------------------------------------------------- helpers

def srgb2lin(c): return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def lin2srgb(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)
def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def mix(a, b, t): return a * (1 - t) + b * t
def lum(c): return c[..., 0] * 0.2126 + c[..., 1] * 0.7152 + c[..., 2] * 0.0722
def norm01(h, lo=1.0, hi=99.0):
    a, b = np.percentile(h, lo), np.percentile(h, hi)
    return np.clip((h - a) / max(b - a, 1e-6), 0, 1)
def blur(x, s): return ndi.gaussian_filter(x, s, mode='wrap')

def noise(size, freq, seed, octaves=5, gain=0.5):
    """Tileable value-gradient fbm in 0..1 built in the frequency domain of a lattice."""
    rng = np.random.default_rng(seed)
    out = np.zeros((size, size)); amp = 1.0; tot = 0
    for o in range(octaves):
        f = int(freq * 2 ** o)
        if f > size // 2: break
        ang = rng.random((f, f)) * np.pi * 2
        gx, gy = np.cos(ang), np.sin(ang)
        c = (np.arange(size) + 0.5) / size * f
        ix = np.floor(c).astype(int); fx = c - ix
        X, Y = np.meshgrid(np.arange(size), np.arange(size))
        x0, y0 = ix[X] % f, ix[Y] % f; x1, y1 = (x0 + 1) % f, (y0 + 1) % f
        u, v = fx[X], fx[Y]
        su, sv = u * u * u * (u * (u * 6 - 15) + 10), v * v * v * (v * (v * 6 - 15) + 10)
        d = lambda yy, xx, du, dv: gx[yy, xx] * du + gy[yy, xx] * dv
        n = mix(mix(d(y0, x0, u, v), d(y0, x1, u - 1, v), su), mix(d(y1, x0, u, v - 1), d(y1, x1, u - 1, v - 1), su), sv)
        out += n * amp; tot += amp; amp *= gain
    return np.clip(out / tot * 0.72 + 0.5, 0, 1)

def voronoi(size, n, seed, jitter=1.0):
    """Tileable voronoi on a jittered grid of n*n cells, or (across, down): F1, F2 (in cell units), id in 0..1, and vector to the centre."""
    rng = np.random.default_rng(seed); nx, ny = n if isinstance(n, tuple) else (n, n)
    px = rng.random((ny, nx)) * jitter + (1 - jitter) / 2; py = rng.random((ny, nx)) * jitter + (1 - jitter) / 2; ids = rng.random((ny, nx))
    c = (np.arange(size) + 0.5) / size
    X, Y = np.meshgrid(c * nx, c * ny); ix, iy = np.floor(X).astype(int), np.floor(Y).astype(int)
    f1 = np.full((size, size), 9.0); f2 = f1.copy(); idd = np.zeros((size, size)); vx = idd.copy(); vy = idd.copy()
    for oy in range(-2, 3):
        for ox in range(-2, 3):
            cx, cy = (ix + ox) % nx, (iy + oy) % ny
            dx = ix + ox + px[cy, cx] - X; dy = iy + oy + py[cy, cx] - Y
            d = np.sqrt(dx * dx + dy * dy); m = d < f1
            f2 = np.where(m, f1, np.minimum(f2, d)); idd = np.where(m, ids[cy, cx], idd)
            vx = np.where(m, dx, vx); vy = np.where(m, dy, vy); f1 = np.where(m, d, f1)
    return f1, f2, idd, vx, vy

def normal_from_height(h, strength):
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * strength * SIZE / 1024
    dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * strength * SIZE / 1024
    n = np.stack([-dx, dy, np.ones_like(h)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)

def combine_normals(a, b):
    n = np.stack([a[..., 0] + b[..., 0], a[..., 1] + b[..., 1], a[..., 2] * b[..., 2]], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)

def ao_from_height(h, radius=12, strength=2.2):
    return np.clip(1 - np.clip(blur(h, radius) - h, 0, 1) * strength, 0.15, 1)

def col(*c): return np.array(c, float)
def solid(c): return np.broadcast_to(srgb2lin(col(*c)), (SIZE, SIZE, 3)).copy()

# ---------------------------------------------------------------- scans

def fetch(asset):
    paths = {}
    meta = os.path.join(CACHE, asset + '.json')
    if not os.path.exists(meta) or os.path.getsize(meta) < 100:
        subprocess.run(['curl', '-s', '-m', '60', '-o', meta, 'https://api.polyhaven.com/files/' + asset], check=True)
    d = json.load(open(meta))
    for key, tag in (('Diffuse', 'diff'), ('nor_gl', 'nor'), ('arm', 'arm'), ('Displacement', 'disp')):
        v = d[key]['1k']; ext = 'png' if tag == 'disp' and 'png' in v else 'jpg'
        p = os.path.join(CACHE, f'{asset}_{tag}.{ext}')
        if not os.path.exists(p) or os.path.getsize(p) != v[ext]['size']:
            subprocess.run(['curl', '-s', '-m', '180', '-o', p, v[ext]['url']], check=True)
        paths[tag] = p
    return paths

def scan(asset, crop=None):
    p = fetch(asset)
    def load(path, mode):
        im = Image.open(path)
        if mode == 'L' and im.mode.startswith('I'):
            a = np.asarray(im, float); return a / max(a.max(), 1)
        a = np.asarray(im.convert(mode).resize((SIZE, SIZE), Image.LANCZOS), float) / 255
        return a
    diff = srgb2lin(load(p['diff'], 'RGB')); nor = load(p['nor'], 'RGB') * 2 - 1; arm = load(p['arm'], 'RGB'); disp = load(p['disp'], 'L')
    if disp.shape != (SIZE, SIZE): disp = np.asarray(Image.fromarray((disp * 255).astype('uint8')).resize((SIZE, SIZE), Image.LANCZOS), float) / 255
    nor /= np.linalg.norm(nor, axis=-1, keepdims=True)
    if crop:  # keep a clean window of the scan and make it tile again by cross-fading its borders
        x0, y0, w = [int(v * SIZE) for v in crop]
        def cr(a):
            fade = int(w * 0.16); s = a[y0:y0 + w, x0:x0 + w].copy(); inner = w - fade
            t = smooth(0, 1, np.linspace(0, 1, fade))
            shp = (1, fade) + (1,) * (a.ndim - 2); s[:, :fade] = mix(s[:, inner:], s[:, :fade], t.reshape(shp)); s = s[:, :inner]
            shp = (fade, 1) + (1,) * (a.ndim - 2); s[:fade] = mix(s[inner:], s[:fade], t.reshape(shp)); s = s[:inner]
            z = SIZE / inner
            return np.clip(ndi.zoom(s, (z, z) + (1,) * (a.ndim - 2), order=1, mode='grid-wrap', grid_mode=True), -1, 1)[:SIZE, :SIZE]
        diff, nor, arm, disp = map(cr, (diff, nor, arm, disp)); nor /= np.linalg.norm(nor, axis=-1, keepdims=True)
    return dict(c=diff, n=nor, r=arm[..., 1], ao=arm[..., 0], h=norm01(disp))

def grade(m, mean=None, sat=1.0, contrast=1.0, flat=0.0, rough=None):
    """Re-targets a scan: removes large scale shading (flat), then sets saturation, contrast and mean colour (sRGB)."""
    c = m['c'].copy()
    if flat:
        L = lum(c); big = blur(L, 90); c *= (1 - flat + flat * L.mean() / np.maximum(big, 1e-3))[..., None]
    g = lum(c)[..., None]; c = np.clip(g + (c - g) * sat, 0.0005, 1)
    mu = c.mean((0, 1)); c = mu * (c / mu) ** contrast
    if mean is not None: c = c / c.mean((0, 1)) * srgb2lin(col(*mean))
    m['c'] = np.clip(c, 0, 1)
    if rough: m['r'] = np.clip(rough[0] + (m['r'] - m['r'].mean()) * rough[1], 0.05, 1)
    return m

# ---------------------------------------------------------------- foliage

def leaf_pile(seed, count, length, aspect, cols, shape='ovate', depth=0.55, dark=0.16, rough=0.5, clusters=0):
    """Paints thousands of overlapping leaves back to front, each with its own tilt, tone and midrib."""
    rng = np.random.default_rng(seed); S = SIZE
    C = np.broadcast_to(srgb2lin(col(*cols[0])) * dark, (S, S, 3)).copy(); H = np.zeros((S, S)); N = np.zeros((S, S, 3)); N[..., 2] = 1
    R = np.full((S, S), 0.85); pal = [srgb2lin(col(*c)) for c in cols]
    cl = rng.random((max(clusters, 1), 2)) * S
    for i in range(count):
        z = (i + 1) / count; L = length * rng.uniform(0.72, 1.25) * (0.85 + 0.25 * z); W = L * aspect * rng.uniform(0.85, 1.15)
        a = rng.uniform(0, 2 * np.pi); cx, cy = rng.random(2) * S
        if clusters:
            k = rng.integers(clusters); r = abs(rng.normal(0, L * 1.1)); th = rng.uniform(0, 2 * np.pi); a = th + rng.normal(0, 0.35)
            cx, cy = (cl[k] + r * np.array([np.cos(th), np.sin(th)])) % S; z = min(1, 0.25 + 0.75 * (k + 1) / clusters * (0.7 + 0.3 * i / count))
        ca, sa = np.cos(a), np.sin(a); rad = int(L * 0.62) + 2
        ys, xs = np.mgrid[int(cy) - rad:int(cy) + rad, int(cx) - rad:int(cx) + rad]
        dx, dy = xs - cx, ys - cy; u = (dx * ca + dy * sa) / L + 0.5; v = (-dx * sa + dy * ca) / W
        t = np.clip(u, 0, 1)
        if shape == 'ovate': prof = np.sin(np.pi * t ** 0.78) ** 0.85 * 0.5
        elif shape == 'round': prof = np.sqrt(np.clip(1 - (2 * t - 1) ** 2, 0, 1)) * 0.5
        elif shape == 'needle': prof = np.where(t < 0.92, 0.5, 0.5 * (1 - t) / 0.08)
        elif shape == 'lobed': prof = (np.sin(np.pi * t ** 0.7) ** 0.6 * 0.5) * (0.72 + 0.28 * np.abs(np.sin(t * np.pi * 3.2)))
        else: prof = np.sin(np.pi * t) * 0.5
        inside = (u > 0) & (u < 1) & (np.abs(v) < prof)
        if not inside.any(): continue
        yy, xx = ys[inside] % S, xs[inside] % S; uu, vv, pp = u[inside], v[inside], np.maximum(prof[inside], 1e-3)
        tilt = rng.normal(0, 0.34, 2); fold = 0.5 * np.sign(vv) * (0.4 + 0.6 * np.abs(vv) / pp)
        nx = tilt[0] - sa * fold; ny = -(tilt[1] + ca * fold)
        h = z * depth + (1 - depth) * z * (0.75 + 0.25 * (uu - 0.5) * tilt[0] * 2) - 0.03 * np.abs(vv)
        up = h >= H[yy, xx] - 0.05
        yy, xx, uu, vv, pp, nx, ny, h = yy[up], xx[up], uu[up], vv[up], pp[up], nx[up], ny[up], h[up]
        base = pal[rng.integers(len(pal))] * rng.uniform(0.72, 1.28)
        rib = np.exp(-(vv / 0.035) ** 2) * 0.35 if shape in ('ovate', 'lobed') else 0
        veins = (0.06 * np.sin((uu * 1.0 - np.abs(vv) * 0.9) * 46)) if shape in ('ovate', 'lobed') else 0
        shade = (0.42 + 0.62 * z) * (0.86 + 0.24 * uu + rib + veins) * (1 - 0.25 * (np.abs(vv) / pp) ** 4)
        C[yy, xx] = base * shade[:, None]; H[yy, xx] = np.clip(h, 0, 1)
        nn = np.stack([nx, ny, np.ones_like(nx)], -1); N[yy, xx] = nn / np.linalg.norm(nn, axis=-1, keepdims=True)
        R[yy, xx] = rough * rng.uniform(0.85, 1.2)
    ao = np.clip(1 - np.clip(blur(H, 9) - H, 0, 1) * 2.4, 0.12, 1) * (0.35 + 0.65 * smooth(0.0, 0.5, H))
    return dict(c=np.clip(C, 0, 1), n=N, r=np.clip(R, 0.05, 1), ao=ao, h=H)

# ---------------------------------------------------------------- synthetic materials

def rings(seed, light, dark, bark, years=24):
    """End grain: years of uneven width around an off-centre pith, darker heartwood, rays, drying cracks and traces of the saw."""
    S = SIZE; rng = np.random.default_rng(seed); y, x = np.mgrid[0:S, 0:S] / S - 0.5; rim = np.maximum(np.abs(x), np.abs(y)) * 2
    w = noise(S, 2, seed, 4) - 0.5; w2 = noise(S, 7, seed + 1, 4) - 0.5; w3 = noise(S, 26, seed + 3, 3) - 0.5; grain = noise(S, 150, seed + 2, 2); patch = noise(S, 4, seed + 4, 5)
    k = smooth(0.15, 1.0, rim); ox, oy = rng.uniform(-0.055, 0.055, 2); X, Y = x - ox * (1 - k), y - oy * (1 - k); p = 2 + 7 * k ** 1.5  # round at the pith, square at the bark
    r = (np.abs(X) ** p + np.abs(Y) ** p + 1e-12) ** (1 / p) * 2; r = r + (w * 0.11 + w2 * 0.035 + w3 * 0.007) * smooth(0.0, 0.25, r) * (1 - 0.8 * smooth(0.75, 0.95, rim)); ang = np.arctan2(Y, X)
    width = rng.gamma(3.2, 1.0, years) + 0.8; width *= np.linspace(1.25, 0.75, years); at = np.concatenate([[0], np.cumsum(width)]); at = at / at[-1] * 1.02
    i = np.clip(np.searchsorted(at, r.ravel(), 'right').reshape(r.shape) - 1, 0, years - 1); part = np.clip((r - at[i]) / (at[i + 1] - at[i]), 0, 1); px = 2.2 / S / (at[i + 1] - at[i])
    late = smooth(0.30, 0.94, part) ** 1.6 * (1 - smooth(1 - px * 1.6, 1.0, part)) * rng.uniform(0.45, 1.0, years)[i]; tone = rng.uniform(-0.5, 0.5, years)[i]
    ray = noise(S, 128, seed + 5, 3)[(r * S * 0.10).astype(int) % S, ((ang / (2 * np.pi) + 0.5) * S * 2).astype(int) % S]; ray = blur(ray, 0.7) - 0.5  # fine streaks from the pith outwards
    crack = np.zeros_like(r); wander = lambda q: np.interp(r, np.linspace(0, 1.1, 40), np.cumsum(q.normal(0, 0.016, 40)))
    for n in range(8):
        a0 = rng.uniform(-np.pi, np.pi); d = np.abs((ang - a0 - wander(rng) + np.pi) % (2 * np.pi) - np.pi) * r / 2
        if n < 3: L = rng.uniform(0.35, 0.80); half = 0.0032 * np.clip(1 - r / L, 0, 1) ** 0.6 * smooth(0.0, 0.10, r + 0.03)  # from the pith
        else: L = rng.uniform(0.12, 0.32); half = 0.0022 * np.clip((r - (0.95 - L)) / L, 0, 1) ** 0.8  # from the bark inwards
        crack = np.maximum(crack, (1 - smooth(half * 0.6, half + 0.0011, d)) * smooth(0.0, 0.0008, half))
    crack = np.clip(blur(crack, 0.7), 0, 1); th = rng.uniform(0.3, 1.1); saw = np.sin(2 * np.pi * ((x * np.cos(th) + y * np.sin(th)) * 58 + w * 1.6 + w2 * 0.5)) * smooth(0.35, 0.6, patch)
    heart = 1 - smooth(0.52, 0.60, r + w2 * 0.05); L, D = solid(light), solid(dark)
    c = mix(L, D, np.clip(late * 0.62 + tone * 0.10 + (grain - 0.5) * 0.45 + smooth(0.035, 0.0, r) * 0.7, 0, 1)[..., None]); c = c * mix(np.ones(3), np.array([0.74, 0.60, 0.50]), heart[..., None] * 0.85)
    c = c * (1 + ray * 0.55 + saw * 0.035 + (patch - 0.5) * 0.45)[..., None]
    skin = rim + w3 * 0.020 + w2 * 0.022; edge = smooth(0.928, 0.940, skin); bast = smooth(0.905, 0.925, skin) * (1 - edge); rough = noise(S, 34, seed + 6, 4)
    c = mix(c, c * np.array([0.80, 0.62, 0.45]), bast[..., None]); c = mix(c, solid(bark) * (0.35 + 1.5 * rough)[..., None], edge[..., None]); crack = crack * (1 - 0.8 * edge); c = c * (1 - 0.88 * crack[..., None])
    h = np.clip(0.60 + late * 0.07 + (grain - 0.5) * 0.10 + saw * 0.030 + ray * 0.10 - crack * 0.55 - bast * 0.06 + edge * (0.10 + 0.5 * (rough - 0.5)), 0, 1)
    return dict(c=np.clip(c, 0, 1), n=normal_from_height(blur(h, 0.8), 7), r=np.clip(0.74 - late * 0.10 + (grain - 0.5) * 0.25 + edge * 0.15, 0, 1), ao=ao_from_height(h, 8, 1.4), h=h)

def birch_bark(seed=5):
    """White paper bark: thin layers that peel in bands, fine brown pores, and lens-shaped scars of lost branches under dark brows."""
    S = SIZE; rng = np.random.default_rng(seed); y, x = np.mgrid[0:S, 0:S]
    def bands(sd, down, across):  # tileable noise drawn out sideways
        t = ndi.gaussian_filter(np.random.default_rng(sd).random((S, S)), (down, across), mode='wrap'); return np.clip((t - t.mean()) / t.std() * 0.22 + 0.5, 0, 1)
    n1 = noise(S, 4, 1, 5); n2 = noise(S, 26, 2, 4); fine = noise(S, 120, 3, 2); fibre = bands(11, 1.0, 16); sheet = bands(12, 15, 80) * 0.75 + n2 * 0.12 + n1 * 0.13; stain = bands(13, 9, 44)
    c = solid((0.88, 0.865, 0.83)) * (0.76 + 0.26 * n1 + 0.16 * (fine - 0.5) + 0.20 * (fibre - 0.5))[..., None]
    c = mix(c, solid((0.80, 0.63, 0.49)), (smooth(0.62, 0.95, stain) * 0.55)[..., None]); c = mix(c, solid((0.58, 0.56, 0.54)), (smooth(0.58, 0.95, bands(14, 24, 60)) * 0.40)[..., None])
    peel = np.zeros((S, S)); lift = np.zeros((S, S))
    for lv in (0.34, 0.47, 0.58, 0.69):  # torn edges of the layers: a bright lip with a shadow below it
        g = np.gradient(sheet, axis=0); d = (sheet - lv) / np.maximum(np.abs(g), 4e-4); on = smooth(0.40, 0.60, bands(20 + int(lv * 100), 12, 34)); peel = np.maximum(peel, np.exp(-((d - 1.6) / 1.5) ** 2) * on); lift += smooth(-0.004, 0.004, sheet - lv) * on
    pores = np.zeros((S, S)); scar = np.zeros((S, S)); brow = np.zeros((S, S))
    for _ in range(760):
        cx, cy = rng.random(2) * S; L = rng.uniform(5, 26) * (1 + 2.2 * (rng.random() > 0.9)); T = rng.uniform(0.8, 2.0); k = rng.uniform(0.25, 0.95)
        x0, y0 = int(cx - L - 2), int(cy - 7); ys, xs = np.mgrid[y0:y0 + 15, x0:x0 + int(2 * L) + 4]
        np.maximum.at(pores, (ys % S, xs % S), k * np.exp(-((xs - cx) / L) ** 4 - ((ys - cy - 1.2 * np.sin(xs * 0.05 + cx)) / T) ** 2))
    for fx, fy, L in ((0.17, 0.12, 40), (0.70, 0.27, 84), (0.38, 0.50, 26), (0.90, 0.60, 46), (0.16, 0.76, 70), (0.60, 0.88, 32)):
        cx, cy = fx * S + rng.uniform(-40, 40), fy * S + rng.uniform(-30, 30); T = L * rng.uniform(0.24, 0.36); R = L * 2.5
        ys, xs = np.mgrid[int(cy - L * 1.2):int(cy + L * 1.7), int(cx - R):int(cx + R)]; u = (xs - cx) / L; j = (n2[ys % S, xs % S] - 0.5); f = (fine[ys % S, xs % S] - 0.5)
        lens = np.abs(ys - cy + j * 9 + f * 5) / T - (1 - u ** 2).clip(0, 1) ** 0.8; np.maximum.at(scar, (ys % S, xs % S), smooth(0.10, -0.12, lens) * (np.abs(u) < 1.02))
        top = cy - T * 1.12 + (np.sqrt(u * u + 0.05) - 0.22) * L * rng.uniform(0.34, 0.52); w = (3.0 + 8.5 * (L / 60)) * np.clip(1 - (np.abs(u) / 2.4) ** 1.2, 0, 1) * (0.8 + 1.4 * j)
        np.maximum.at(brow, (ys % S, xs % S), smooth(1.25, 0.55, np.abs(ys - top + j * 10 + f * 4) / np.maximum(w, 0.01)) * (w > 0.5))
    dark = np.clip(np.maximum(scar, brow * 0.95), 0, 1)
    c = c * (1 + 0.10 * peel[..., None]); c = c * (1 - 0.42 * np.roll(peel, 4, 0) * (1 - dark))[..., None]
    c = mix(c, solid((0.36, 0.27, 0.21)) * (0.7 + 0.6 * n2)[..., None], (pores * 0.80)[..., None]); c = mix(c, solid((0.15, 0.13, 0.12)) * (0.35 + 1.4 * fine * fibre * 2)[..., None], dark[..., None])
    c = mix(c, solid((0.42, 0.35, 0.29)) * (0.6 + 0.8 * fibre)[..., None], (scar * smooth(0.62, 0.40, np.abs(fibre - 0.5) + 0.35) * 0.45)[..., None])
    h = np.clip(0.52 + lift * 0.055 + (n1 - 0.5) * 0.15 + (fibre - 0.5) * 0.07 + peel * 0.10 - pores * 0.10 - scar * 0.22 + brow * 0.10 + dark * (fine - 0.5) * 0.45, 0, 1)
    return dict(c=np.clip(c, 0, 1), n=normal_from_height(blur(h, 0.9), 8), r=np.clip(0.50 + 0.38 * dark + 0.15 * (fibre - 0.5), 0, 1), ao=ao_from_height(h, 8, 1.6), h=h)

def ore(kind, seed):
    """Angular mineral grains that follow a warped vein through the host rock."""
    m = grade(scan('marble_cliff_05'), mean=(0.47, 0.47, 0.475), sat=0.55, contrast=1.15, flat=0.5); S = SIZE
    warp = noise(S, 3, seed, 4) - 0.5; v = noise(S, 3, seed + 9, 4); vein = 1 - np.abs(v + warp * 0.25 - 0.5) * 2
    X, Y = np.meshgrid(np.arange(S), np.arange(S)); k = np.zeros((S, S)); fac = k.copy(); gx = k.copy(); gy = k.copy()
    for n, thr, gap, sd in ((13, 0.875, 0.10, 3), (30, 0.80, 0.13, 4)):
        f1, f2, idd, vx, vy = voronoi(S, n, seed + sd)
        cx = np.round(X + vx * S / n).astype(int) % S; cy = np.round(Y + vy * S / n).astype(int) % S  # vein strength at each grain's centre
        on = (vein[cy, cx] + (idd - 0.5) * 0.10 > thr) * smooth(gap * 0.4, gap, f2 - f1) * smooth(0.78, 0.66, f1)
        fac = np.where(on > k, idd, fac); gx = np.where(on > k, vx, gx); gy = np.where(on > k, vy, gy); k = np.maximum(k, on)
    facet = np.stack([np.cos(fac * 40) * 0.5, np.sin(fac * 40) * 0.5, np.ones_like(fac)], -1); facet /= np.linalg.norm(facet, axis=-1, keepdims=True)
    P = dict(coal=((0.055, 0.055, 0.07), (0.15, 0.15, 0.17), 0.26), copper=((0.78, 0.40, 0.20), (0.22, 0.52, 0.43), 0.34),
             iron=((0.70, 0.52, 0.42), (0.42, 0.22, 0.14), 0.40), aurorite=((0.66, 0.95, 0.98), (0.30, 0.76, 0.94), 0.10),
             thrum=((0.74, 0.22, 0.86), (0.42, 0.12, 0.70), 0.20), lapis=((0.07, 0.15, 0.62), (0.13, 0.28, 0.82), 0.34), gold=((1.0, 0.84, 0.32), (0.95, 0.64, 0.13), 0.24))[kind]
    t = noise(S, 9, seed + 31, 4); fine = noise(S, 70, seed + 40, 3)
    if kind == 'aurorite':  # clear grains: colour drifts along the vein, light gathers on one side of each
        side = np.clip(0.5 + 1.1 * (gx * np.cos(fac * 40) + gy * np.sin(fac * 40)), 0, 1); cc = mix(solid(P[0]), solid(P[1]), smooth(0.34, 0.66, t * 0.9 + fac * 0.10)[..., None]) * (0.10 + 0.95 * side ** 1.6 + 0.35 * (fine - 0.5))[..., None]
    else: cc = mix(solid(P[0]), solid(P[1]), smooth(0.44, 0.60, t * 0.8 + fac * 0.22)[..., None]) * (0.5 + 0.75 * fac + 0.5 * (fine - 0.5))[..., None]
    if kind == 'lapis':  # specks of fool's gold and veins of white, as in the real stone
        gold = smooth(0.70, 0.76, noise(S, 46, seed + 50, 2)) * smooth(0.45, 0.6, noise(S, 7, seed + 51, 3)); white = smooth(0.020, 0.004, np.abs(noise(S, 6, seed + 52, 4) - 0.5)) * 0.45
        cc = mix(mix(cc, solid((0.62, 0.70, 0.86)), white[..., None]), solid((0.86, 0.66, 0.26)), gold[..., None])
    halo = np.clip(blur(k, 12) * 1.6, 0, 1); stain = mix(np.ones(3), srgb2lin(col(*P[1])) / max(srgb2lin(col(*P[1])).max(), 1e-3), 0.35)
    m['c'] = m['c'] * mix(np.ones(3), stain, halo[..., None]) * (1 - 0.35 * halo[..., None]); m['c'] = mix(m['c'], np.clip(cc, 0, 1), k[..., None])
    m['h'] = np.clip(mix(m['h'] * 0.65, 0.70 + 0.30 * fac, k), 0, 1); m['r'] = mix(m['r'], np.full((S, S), P[2]), k)
    m['n'] = combine_normals(mix(m['n'], facet, k[..., None]), normal_from_height(blur(k, 1.6), 5)); m['ao'] = np.clip(m['ao'] * (1 - 0.45 * halo * (1 - k)), 0, 1)
    return m

def thrum():
    """Crushed violet crystal, pressed together: glassy splinters in a darker powder."""
    S = SIZE; f1, f2, i, vx, vy = voronoi(S, 26, 131, 1.0); g1, g2, j, wx, wy = voronoi(S, 60, 132, 1.0); a = noise(S, 5, 133, 5); fine = noise(S, 90, 134, 3)
    big = smooth(0.02, 0.10, f2 - f1) * (i > 0.45); idd = np.where(big > 0.3, i, j); side = 0.5 + 0.8 * (np.where(big > 0.3, vx, wx) * np.cos(idd * 40) + np.where(big > 0.3, vy, wy) * np.sin(idd * 40))
    k = np.clip(0.22 + 0.62 * np.clip(side, 0, 1) * (0.45 + 0.55 * big) + (fine - 0.5) * 0.25, 0, 1); gap = smooth(0.05, 0.0, g2 - g1) * (1 - big)
    c = mix(solid((0.20, 0.05, 0.36)), solid((0.80, 0.36, 0.93)), np.clip(k * 1.15 * (0.6 + 0.8 * a), 0, 1)[..., None]) * (1 - 0.45 * gap)[..., None]
    n = np.stack([np.cos(idd * 40) * 0.38, np.sin(idd * 40) * 0.38, np.ones((S, S))], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True); h = np.clip(0.25 + 0.6 * k + 0.15 * big - 0.2 * gap, 0, 1)
    return dict(c=np.clip(c, 0, 1), n=combine_normals(n, normal_from_height(blur(h, 1.4), 5)), r=np.clip(0.62 - 0.38 * big + (fine - 0.5) * 0.2, 0.08, 1), ao=np.clip(1 - 0.4 * gap, 0, 1), h=h)

def comb(seed=141):
    """Honeycomb: six-sided cells with thick waxen rims. Most are full of honey, some sealed with a lid of wax, a few still empty."""
    S = SIZE; nx, ny = 7, 8; rng = np.random.default_rng(seed); kind = rng.random((ny, nx)); own = rng.random((ny, nx)); w1 = noise(S, 4, seed, 4) - 0.5; w2 = noise(S, 5, seed + 1, 4) - 0.5; a = noise(S, 3, seed + 2, 5); fine = noise(S, 80, seed + 3, 3)
    c = (np.arange(S) + 0.5) / S; X, Y = np.meshgrid(c * nx, c * ny); X = X + w1 * 0.34; Y = Y + w2 * 0.30
    near = np.full((S, S), 9.0); second = near.copy(); k = np.zeros((S, S)); o = k.copy(); dx = k.copy(); dy = k.copy(); R = ny / nx * np.sqrt(3) / 2  # a row is a little lower than a cell is wide
    row = np.floor(Y).astype(int)
    for j in range(-1, 3):
        for i in range(-1, 3):
            yy = row + j - 1; shift = 0.5 * (yy % 2); xx = np.floor(X - shift).astype(int) + i - 1; ux = X - (xx + 0.5 + shift); uy = (Y - (yy + 0.5)) / ny * nx
            d = np.maximum(np.abs(ux), np.maximum(np.abs(ux * 0.5 + uy * 0.8660254), np.abs(ux * 0.5 - uy * 0.8660254))) * 2; m = d < near  # 1 on the edge of the cell
            second = np.where(m, near, np.minimum(second, d)); K, O = kind[yy % ny, xx % nx], own[yy % ny, xx % nx]
            k = np.where(m, K, k); o = np.where(m, O, o); dx = np.where(m, ux, dx); dy = np.where(m, uy, dy); near = np.where(m, d, near)
    rim = smooth(0.70, 0.84, near); lid = (k < 0.26) * (1 - rim); empty = (k > 0.90) * (1 - rim); full = (1 - rim) * (1 - lid - empty)
    r = np.sqrt(dx * dx + dy * dy) * 2; gleam = np.exp(-(((dx + 0.13) / 0.10) ** 2 + ((dy + 0.16) / 0.07) ** 2))
    honey = mix(solid((0.93, 0.56, 0.07)), solid((0.70, 0.29, 0.015)), np.clip(smooth(0.15, 0.95, r) * 0.75 + (o - 0.5) * 0.7 + (a - 0.5) * 0.5, 0, 1)[..., None]) + solid((1.0, 0.86, 0.5)) * (gleam * 0.22)[..., None]
    wax = solid((0.93, 0.73, 0.34)) * (0.82 + 0.34 * a + 0.12 * (fine - 0.5))[..., None]; cover = mix(solid((0.86, 0.60, 0.25)), solid((0.95, 0.78, 0.44)), np.clip(0.5 + (o - 0.5) + (fine - 0.5) * 0.8, 0, 1)[..., None])
    c = wax * rim[..., None] + cover * lid[..., None] + honey * full[..., None] + solid((0.36, 0.20, 0.06)) * (empty * (0.45 + 0.75 * smooth(0.2, 0.9, r)))[..., None]
    c = c * (1 - 0.45 * smooth(0.60, 0.72, near) * smooth(0.84, 0.74, near))[..., None]
    h = np.clip(rim * 0.92 + lid * (0.80 + 0.12 * (1 - r * r) + (fine - 0.5) * 0.10) + full * (0.42 + 0.05 * (1 - r)) + empty * 0.06, 0, 1); s = blur(h, 2.2)
    return dict(c=np.clip(c, 0, 1), n=normal_from_height(s, 9), r=np.clip(rim * (0.52 + 0.2 * (fine - 0.5)) + lid * 0.62 + full * 0.10 + empty * 0.75, 0.05, 1), ao=ao_from_height(h, 10, 1.5), h=h)

def nest(seed=151):
    """The shell of a wild nest: scales of chewed wood, laid over one another in thin wavy bands of straw, cream and brown."""
    S = SIZE; nx, ny = 3, 6; rng = np.random.default_rng(seed); own = rng.random((ny, nx)); jx = rng.uniform(-0.16, 0.16, (ny, nx)); jy = rng.uniform(-0.12, 0.12, (ny, nx)); big = noise(S, 3, seed, 5) - 0.5; mid = noise(S, 9, seed + 1, 4) - 0.5; fine = noise(S, 90, seed + 2, 3)
    c = (np.arange(S) + 0.5) / S; X, Y = np.meshgrid(c * nx, c * ny); X = X + big * 0.35 + mid * 0.05; Y = Y + (big * 0.5 + mid * 0.16)
    row = np.floor(Y).astype(int); top = np.full((S, S), -9.0); d = np.zeros((S, S)); o = d.copy()
    for j in range(-3, 2):  # a scale hangs from its row and covers those below it
        yy = row + j; shift = 0.5 * (yy % 2)
        for i in range(-1, 2):
            xx = np.floor(X - shift).astype(int) + i; ux = X - (xx + 0.5 + shift + jx[yy % ny, xx % nx]); uy = Y - (yy + jy[yy % ny, xx % nx]); q = np.sqrt((ux / 0.74) ** 2 + (uy / 2.15) ** 2); on = (q < 1) & (uy > -0.6)
            z = -(yy.astype(float)) + (xx % 2) * 0.1; up = on & (z > top)
            d = np.where(up, q, d); o = np.where(up, own[yy % ny, xx % nx], o); top = np.where(up, z, top)
    ply = d * 15 + mid * 2.6 + o * 9; f = ply % 1; n = np.floor(ply).astype(int) % 64; tone = np.random.default_rng(seed + 9).random(64)[n]
    lip = smooth(0.80, 0.98, f); fibre = ndi.gaussian_filter(np.random.default_rng(seed + 5).random((S, S)), (0.8, 7), mode='wrap'); fibre = np.clip((fibre - fibre.mean()) / fibre.std() * 0.2 + 0.5, 0, 1)
    c = mix(solid((0.77, 0.60, 0.36)), solid((0.91, 0.80, 0.58)), smooth(0.45, 0.85, tone)[..., None]); c = mix(c, solid((0.50, 0.335, 0.185)), (smooth(0.30, 0.06, tone) * 0.92)[..., None])
    c = c * (0.80 + 0.30 * o + 0.42 * (fibre - 0.5) + 0.22 * (fine - 0.5) + 0.30 * big)[..., None] * (1 - 0.24 * lip)[..., None]; edge = smooth(0.90, 1.0, d); shade = smooth(0.42, 0.0, d)
    c = mix(c, c * 1.18, edge[..., None]) * (1 - 0.35 * shade)[..., None]
    h = np.clip(0.30 + 0.52 * d + 0.075 * f - 0.05 * lip + (fibre - 0.5) * 0.05 + mid * 0.10, 0, 1)
    return dict(c=np.clip(c, 0, 1), n=normal_from_height(blur(h, 1.1), 9), r=np.clip(0.86 + (fine - 0.5) * 0.2, 0, 1), ao=ao_from_height(h, 14, 1.9), h=h)

def ice():
    S = SIZE; a = noise(S, 3, 81, 6); f1, f2, i, _, _ = voronoi(S, 5, 82); g1, g2, j, _, _ = voronoi(S, 13, 83)
    crk = smooth(0.035, 0.0, f2 - f1 + (noise(S, 20, 84, 3) - 0.5) * 0.05) + 0.5 * smooth(0.03, 0.0, g2 - g1)
    c = mix(solid((0.42, 0.66, 0.82)), solid((0.78, 0.90, 0.95)), smooth(0.3, 0.75, a)[..., None]); c = mix(c, solid((0.93, 0.97, 1.0)), np.clip(blur(crk, 1.2) * 0.8 + blur(crk, 7) * 0.5, 0, 1)[..., None])
    h = np.clip(0.6 + (a - 0.5) * 0.3 - crk * 0.25, 0, 1)
    return dict(c=c, n=normal_from_height(blur(h, 1.2), 4), r=np.clip(0.12 + crk * 0.4 + (a - 0.5) * 0.12, 0.04, 1), ao=np.ones((S, S)), h=h)

def metal():
    S = SIZE; f1, f2, i, vx, vy = voronoi(S, 13, 71, 0.8); dents = smooth(0.0, 0.75, f1); fine = noise(S, 60, 72, 4); wear = noise(S, 4, 73, 5)
    h = np.clip(0.35 + dents * 0.5 + (fine - 0.5) * 0.1, 0, 1); c = solid((0.60, 0.60, 0.61)) * (0.62 + 0.4 * wear + 0.35 * (fine - 0.5))[..., None]
    return dict(c=np.clip(c, 0, 1), n=normal_from_height(blur(h, 2.0), 5), r=np.clip(0.38 + (wear - 0.5) * 0.35, 0.1, 1), ao=ao_from_height(h, 10, 0.8), h=h)

def leather():
    """Neutral suede: fine pebbled grain, soft creases, worn highlights. Tinted where it is used."""
    S = SIZE; f1, f2, i, _, _ = voronoi(S, 64, 121, 0.95); g1, g2, _, _, _ = voronoi(S, 9, 122, 1.0); a = noise(S, 3, 123, 5); f = noise(S, 110, 124, 3); w = noise(S, 12, 125, 4) - 0.5
    grain = smooth(0.22, 0.0, f2 - f1); fold = smooth(0.09, 0.0, g2 - g1 + w * 0.10) * smooth(0.35, 0.6, a)
    h = np.clip(0.62 + (a - 0.5) * 0.35 - grain * 0.16 - fold * 0.32 + (f - 0.5) * 0.10, 0, 1)
    c = solid((0.72, 0.72, 0.72)) * (0.70 + 0.55 * a + 0.12 * (i - 0.5) + 0.10 * (f - 0.5) - 0.16 * grain - 0.30 * fold)[..., None]
    return dict(c=np.clip(c, 0, 1), n=normal_from_height(blur(h, 1.3), 6), r=np.clip(0.74 - (a - 0.5) * 0.35 + 0.08 * grain, 0.3, 1), ao=np.clip(1 - 0.35 * blur(fold, 2) - 0.12 * grain, 0, 1), h=h)

def crystal():
    """Fused prisms: long flat facets, growth lines across them, cloudy veils and hairline fractures inside."""
    S = SIZE; f1, f2, i, vx, vy = voronoi(S, (7, 3), 61, 0.9); g1, g2, j, wx, wy = voronoi(S, (5, 4), 67); deep = noise(S, 3, 62, 5); hue = noise(S, 2, 63, 4); fine = noise(S, 40, 64, 3)
    veil = np.clip(1 - np.abs(noise(S, 3, 65, 6) - 0.5) * 9, 0, 1) ** 2 * smooth(0.42, 0.62, noise(S, 4, 66, 4)); crack = smooth(0.022, 0.0, g2 - g1) * smooth(0.45, 0.65, noise(S, 6, 68, 3)); rim = smooth(0.05, 0.0, f2 - f1)
    Y = np.arange(S)[:, None] / S; lines = np.sin(2 * np.pi * (Y * 46 + i * 7)) * np.sin(2 * np.pi * (Y * 17 + i * 3)) * smooth(0.4, 0.7, j)
    side = 0.5 + 0.9 * (vx * np.cos(i * 40) + vy * 0.4 * np.sin(i * 40)); body = (0.22 + 0.62 * np.clip(side, 0, 1)) * (0.45 + 1.1 * deep)  # light gathers towards one side of each prism
    c = mix(solid((0.10, 0.62, 0.66)), solid((0.36, 0.33, 0.86)), smooth(0.38, 0.66, hue * 0.8 + i * 0.2)[..., None]) * body[..., None]
    c = c + solid((0.62, 0.90, 0.92)) * (veil * 0.38 + crack * 0.45 + rim * 0.10)[..., None]
    n = np.stack([np.cos(i * 40) * 0.34, np.sin(i * 40) * 0.10 + lines * 0.05, np.ones((S, S))], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True)
    return dict(c=np.clip(c, 0, 1), n=n, r=np.clip(0.09 + 0.10 * fine + 0.25 * veil + 0.3 * crack, 0, 1), ao=np.clip(0.80 + 0.2 * deep, 0, 1), h=np.clip(0.35 + body * 0.6, 0, 1))

def snow():
    m = scan('snow_01'); S = SIZE; f = noise(S, 90, 41, 3); b = noise(S, 5, 42, 5); h = np.clip(m['h'] * 0.35 + b * 0.5 + (f - 0.5) * 0.12, 0, 1)
    c = solid((0.925, 0.94, 0.965)) * (0.93 + 0.09 * h + 0.03 * (f - 0.5))[..., None]
    nn = combine_normals(np.stack([m['n'][..., 0] * 0.4, m['n'][..., 1] * 0.4, m['n'][..., 2]], -1), normal_from_height(blur(b * 0.7 + f * 0.10, 1.0), 6))
    return dict(c=np.clip(c, 0, 1), n=nn, r=np.clip(0.55 + (f - 0.5) * 0.4, 0, 1), ao=np.clip(0.85 + 0.15 * h, 0, 1), h=h)

def wool():
    m = scan('curly_teddy_natural'); g = lum(m['c']); g = g / g.mean(); m['c'] = np.repeat((np.clip(0.80 * g ** 1.3, 0, 1) * (0.55 + 0.45 * m['ao']))[..., None], 3, -1); m['r'] = np.full((SIZE, SIZE), 0.95); return m

def knit(seed=161, across=22, down=30):
    """Stocking stitch: columns of little Vs, each half a loop of thick two-ply yarn, with loose fibres standing off. Tinted where it is used."""
    S = SIZE; rng = np.random.default_rng(seed); c = (np.arange(S) + 0.5) / S; X, Y = np.meshgrid(c * across, (1 - c) * down)
    X = X + (noise(S, 5, seed, 4) - 0.5) * 0.34; Y = Y + (noise(S, 6, seed + 1, 4) - 0.5) * 0.42; own = rng.uniform(-0.5, 0.5, (down, across, 2)); top = np.full((S, S), -9.0); tone = np.zeros((S, S)); ply = tone.copy(); edge = tone.copy()
    ix, iy = np.floor(X).astype(int), np.floor(Y).astype(int)
    for j in range(-2, 2):  # a stitch comes out of the one below it and lies over its upper end
        for side in (-1, 1):
            u = X - ix - 0.5; v = Y - (iy + j); lean = 0.34; along = v / 1.55; mid = side * (0.055 + lean * np.clip(along, 0, 1) ** 0.8); d = (u - mid) / 0.215
            on = (along > 0) & (along < 1) & (np.abs(d) < 1); round_ = np.sqrt(np.clip(1 - d * d, 0, 1)); ends = smooth(0.0, 0.16, along) * smooth(1.0, 0.80, along)
            z = round_ * (0.55 + 0.45 * ends) - along * 0.55 + 0.30; up = on & (z > top); o = own[(iy + j) % down, ix % across, (side + 1) // 2]
            top = np.where(up, z, top); tone = np.where(up, o, tone); edge = np.where(up, np.abs(d), edge); ply = np.where(up, np.sin((along * 2.1 + d * side * 0.42 + o) * 2 * np.pi), ply)
    gap = top < -1; top = np.where(gap, -0.32, top); fibre = ndi.gaussian_filter(rng.random((S, S)), (3.2, 0.7), mode='wrap'); fibre = np.clip((fibre - fibre.mean()) / fibre.std() * 0.2 + 0.5, 0, 1); big = noise(S, 3, seed + 3, 5) - 0.5
    h = norm01(top + ply * 0.05, 0.5, 99.5); h = np.clip(h * 0.92 + (fibre - 0.5) * 0.12, 0, 1); shade = 0.42 + 0.62 * smooth(0.0, 0.85, h) - 0.13 * (ply < -0.55) * ~gap
    c = solid((0.86, 0.86, 0.86)) * np.clip(shade * (1 + 0.16 * tone + 0.30 * (fibre - 0.5) + 0.18 * big), 0.05, 1.2)[..., None]
    return dict(c=np.clip(c, 0, 1), n=normal_from_height(blur(h, 1.6), 7), r=np.full((S, S), 0.95), ao=np.clip(ao_from_height(h, 9, 1.4), 0.3, 1), h=h)

def weave(seed=171, n=96):
    """Twill: every thread runs over two others and under one, a step further in each row, which gives the slanting ribs of sturdy cloth."""
    S = SIZE; rng = np.random.default_rng(seed); c = (np.arange(S) + 0.5) / S; X, Y = np.meshgrid(c * n, c * n); X = X + (noise(S, 6, seed, 4) - 0.5) * 0.9; Y = Y + (noise(S, 6, seed + 1, 4) - 0.5) * 0.9
    i, j = np.floor(X).astype(int), np.floor(Y).astype(int); u, v = X - i - 0.5, Y - j - 0.5; over = (i + j) % 3 != 0; a, b = rng.normal(0, 1, n), rng.normal(0, 1, n)  # threads differ in thickness and tone
    warp = np.sqrt(np.clip(1 - (u / 0.56) ** 2, 0, 1)); weft = np.sqrt(np.clip(1 - (v / 0.56) ** 2, 0, 1)); run = np.where((i + j) % 3 == 1, v + 0.5, 0.5 - v)
    h = np.where(over, warp * (0.72 + 0.28 * smooth(0.0, 0.9, run)), weft * 0.62); twist = np.where(over, np.sin((v * 1.0 + u * 1.5) * 2 * np.pi), np.sin((u * 1.0 + v * 1.5) * 2 * np.pi)); fine = noise(S, 120, seed + 2, 3) - 0.5; big = noise(S, 3, seed + 3, 5) - 0.5; slub = noise(S, 14, seed + 4, 3) - 0.5
    h = np.clip(h + 0.05 * twist + fine * 0.12, 0, 1); tone = np.where(over, a[i % n], b[j % n] * 0.7 - 0.6)
    c = solid((0.86, 0.86, 0.86)) * np.clip((0.46 + 0.56 * h) * (1 + 0.055 * tone + 0.30 * fine + 0.20 * big + 0.12 * slub), 0.05, 1.2)[..., None]
    return dict(c=np.clip(c, 0, 1), n=normal_from_height(blur(h, 0.9), 4), r=np.full((S, S), 0.90), ao=np.clip(0.62 + 0.38 * smooth(0.1, 0.7, h), 0, 1), h=h)

def plaster():
    m = scan('plastered_wall'); a = noise(SIZE, 3, 51, 6); f = noise(SIZE, 30, 52, 4); m = grade(m, mean=(0.87, 0.835, 0.76), sat=0.7)
    m['c'] = np.clip(m['c'] * (0.80 + 0.4 * a - 0.10 * smooth(0.55, 0.7, f))[..., None], 0, 1); h = np.clip(a * 0.5 + f * 0.35, 0, 1)
    m['n'] = combine_normals(m['n'], normal_from_height(blur(h, 1.5), 7)); m['h'] = h; return m

def moss():
    m = leaf_pile(91, 9000, 26, 0.30, [(0.30, 0.42, 0.10), (0.38, 0.50, 0.14), (0.24, 0.36, 0.09), (0.46, 0.54, 0.18)], 'needle', clusters=520, rough=0.8); return m

# ---------------------------------------------------------------- for the house

def whitened(m, grey=0.5, contrast=1.0, flat=0.5):
    """Takes its own colour out of a scan and keeps how the parts differ from each other, so that a stain or a paint can be multiplied in."""
    c = m['c']; L = lum(c); big = blur(L, 90); c = c * (1 - flat + flat * L.mean() / np.maximum(big, 1e-3))[..., None]; c = (c / c.mean((0, 1))) ** contrast
    m['c'] = np.clip(c / c.mean((0, 1)) * grey, 0, 1); return m

def fine_wood():
    """Veneer for furniture: one broad sheet instead of planks, the grain running across the picture."""
    m = scan('oak_veneer_01'); n = m['n']
    out = {k: np.rot90(m[k]).copy() for k in ('c', 'r', 'ao', 'h')}; r = np.rot90(n); out['n'] = np.stack([-r[..., 1], r[..., 0], r[..., 2]], -1)
    out = whitened(out, 0.5, 1.12); out['r'] = np.clip(0.52 + (out['r'] - out['r'].mean()) * 0.8, 0.05, 1); return out

def parquet():
    m = whitened(scan('herringbone_parquet'), 0.5, 1.05, 0.35); m['r'] = np.clip(0.42 + (m['r'] - m['r'].mean()) * 0.8, 0.05, 1); return m

def marble(seed=181):
    """White marble: clouds of pale grey, drawn-out veins that fork and fade, hairlines between them."""
    S = SIZE; c = (np.arange(S) + 0.5) / S; X, Y = np.meshgrid(c, c); w1, w2 = noise(S, 2, seed, 6) - 0.5, noise(S, 2, seed + 1, 6) - 0.5; cloud = noise(S, 3, seed + 2, 6); fine = noise(S, 60, seed + 3, 3) - 0.5
    def veins(across, down, bend, width, sd):  # level lines of a slanting, warped wave; whole numbers keep it seamless
        t = (X * across + Y * down + w1 * bend + w2 * bend * 0.6 + (noise(S, 7, sd, 5) - 0.5) * bend * 0.35) * 2 * np.pi; return np.exp(-(np.abs(np.sin(t)) / width) ** 0.9) * (0.12 + 0.88 * smooth(0.34, 0.62, noise(S, 3, sd + 1, 4)))
    bold = veins(1, 1, 0.75, 0.085, seed + 10); thin = veins(2, 1, 1.1, 0.040, seed + 20); hair = veins(3, -4, 1.4, 0.030, seed + 30)
    grey = np.clip(bold * 0.70 + blur(bold, 14) * 0.65 + thin * 0.50 + blur(thin, 7) * 0.30 + hair * 0.30 + smooth(0.42, 0.80, cloud) * 0.24, 0, 1)
    k = mix(solid((0.945, 0.94, 0.93)), solid((0.42, 0.43, 0.455)), grey[..., None]) * (1 + fine * 0.06)[..., None]; k = mix(k, k * np.array([1.04, 0.97, 0.86]), (smooth(0.5, 0.8, noise(S, 4, seed + 5, 5)) * thin)[..., None])
    h = np.clip(0.5 + fine * 0.08 - bold * 0.05, 0, 1); return dict(c=np.clip(k, 0, 1), n=normal_from_height(blur(h, 1.2), 1.5), r=np.clip(0.16 + 0.10 * grey + fine * 0.08, 0.05, 1), ao=np.ones((S, S)), h=h)

def tiles(seed=191, n=8):
    """Glazed tiles, eight to a side. Each has its own tone and lies a little askew; the height tells the grout, which keeps its colour."""
    S = SIZE; rng = np.random.default_rng(seed); c = (np.arange(S) + 0.5) / S * n; X, Y = np.meshgrid(c, c); X = X + (noise(S, 9, seed, 3) - 0.5) * 0.02; Y = Y + (noise(S, 9, seed + 1, 3) - 0.5) * 0.02
    ix, iy = np.floor(X).astype(int) % n, np.floor(Y).astype(int) % n; u, v = X - np.floor(X) - 0.5, Y - np.floor(Y) - 0.5
    q = np.maximum(np.maximum(np.abs(u), np.abs(v)), (np.abs(u) + np.abs(v)) * 0.545); body = smooth(0.482, 0.462, q); tone = rng.normal(0, 1, (n, n))[iy, ix]; lean = rng.normal(0, 0.012, (n, n, 2))[iy, ix]
    f1, f2, _, _, _ = voronoi(S, 46, seed + 2); craze = smooth(0.030, 0.0, f2 - f1) * smooth(0.52, 0.72, noise(S, 5, seed + 3, 4)) * body; cloud = noise(S, 6, seed + 4, 5) - 0.5; fine = noise(S, 90, seed + 5, 3) - 0.5
    glaze = solid((0.90, 0.90, 0.885)) * np.clip(1 + tone * 0.035 + cloud * 0.10 - craze * 0.16 - smooth(0.40, 0.47, q) * 0.10, 0, 1.2)[..., None]; grout = solid((0.60, 0.585, 0.56)) * (0.85 + fine * 0.9)[..., None]
    h = np.clip(0.16 + fine * 0.10 + body * (0.62 + 0.10 * smooth(0.47, 0.36, q)), 0, 1); nn = normal_from_height(blur(h, 1.6), 5); nn = combine_normals(nn, np.stack([lean[..., 0] * body + cloud * 0.03, lean[..., 1] * body, np.ones((S, S))], -1))
    return dict(c=np.clip(mix(grout, glaze, body[..., None]), 0, 1), n=nn, r=mix(np.full((S, S), 0.92), np.clip(0.10 + craze * 0.25 + (cloud + 0.5) * 0.06, 0, 1), body), ao=np.clip(ao_from_height(h, 7, 1.1), 0.35, 1), h=h)

def wicker(seed=201, ribs=16, rows=32):
    """Basketwork: split cane woven over and under upright ribs."""
    S = SIZE; rng = np.random.default_rng(seed); c = (np.arange(S) + 0.5) / S; X, Y = np.meshgrid(c * ribs, c * rows); X = X + (noise(S, 6, seed, 4) - 0.5) * 0.35; Y = Y + (noise(S, 6, seed + 1, 4) - 0.5) * 0.5
    i, j = np.floor(X).astype(int), np.floor(Y).astype(int); u, v = X - i - 0.5, Y - j - 0.5; up = (i + j) % 2 == 0; tone = rng.normal(0, 1, (rows, 4))[j % rows, (i // 4) % 4]; fibre = ndi.gaussian_filter(rng.random((S, S)), (0.8, 9), mode='wrap'); fibre = (fibre - fibre.mean()) / fibre.std() * 0.2
    arc = np.cos(u * np.pi); cane = np.sqrt(np.clip(1 - (v / 0.47) ** 2, 0, 1)); rib = np.sqrt(np.clip(1 - (u / 0.24) ** 2, 0, 1))
    front = cane * (0.42 + 0.58 * arc); back = cane * 0.34 * (1 - 0.8 * arc); h = np.where(up, np.maximum(front, rib * 0.30), np.maximum(back, rib * 0.80)); is_rib = np.where(up, rib * 0.30 > front, rib * 0.80 > back)
    c = np.where(is_rib[..., None], solid((0.66, 0.58, 0.46)), solid((0.80, 0.72, 0.58))) * np.clip((0.30 + 0.80 * h) * (1 + tone * 0.09 + fibre * 0.8), 0.04, 1.3)[..., None]; h = np.clip(h + fibre * 0.05, 0, 1)
    m = dict(c=np.clip(c, 0, 1), n=normal_from_height(blur(h, 1.5), 9), r=np.clip(0.55 + fibre * 0.3, 0.2, 1), ao=np.clip(ao_from_height(h, 9, 1.7), 0.25, 1), h=h); m['c'] = np.clip(m['c'] / m['c'].mean((0, 1)) * 0.42, 0, 1); return m

class Print:
    """Draws seamless ornaments: white shapes on black, four times as large as needed."""
    K = 2
    def __init__(self): self.n = SIZE * self.K; self.im = Image.new('L', (self.n, self.n), 0); self.d = ImageDraw.Draw(self.im)
    def poly(self, pts, ink=255):
        a = np.asarray(pts, float); lo, hi = np.floor(a.min(0)).astype(int), np.ceil(a.max(0)).astype(int)
        for ox in range(-hi[0] + 0, 1 - lo[0] + 1):
            for oy in range(-hi[1] + 0, 1 - lo[1] + 1): self.d.polygon([((x + ox) * self.n, (y + oy) * self.n) for x, y in a], fill=ink)
    def leaf(self, x, y, length, width, angle, bend=0.0, ink=255, full=0.85, tail=0.0):
        """A leaf that starts at (x, y) and curls by `bend` radians on its way."""
        t = np.linspace(0, 1, 40); a = angle + bend * t; dx, dy = np.cumsum(np.cos(a)) / 40 * length, np.cumsum(np.sin(a)) / 40 * length; w = np.sin(np.pi * t ** full) ** 0.9 * width / 2 + tail * (1 - t); nx, ny = -np.sin(a), np.cos(a)
        self.poly(list(zip(x + dx + nx * w, y + dy + ny * w)) + list(zip(x + dx - nx * w, y + dy - ny * w))[::-1], ink); return x + dx[-1], y + dy[-1]
    def stroke(self, pts, width, ink=255):
        a = np.asarray(pts, float); d = np.gradient(a, axis=0); d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9); n = np.stack([-d[:, 1], d[:, 0]], 1) * (np.asarray(width).reshape(-1, 1) / 2); self.poly(list(map(tuple, a + n)) + list(map(tuple, a - n))[::-1], ink)
    def dot(self, x, y, r, ink=255, squash=1.0): a = np.linspace(0, 2 * np.pi, 40); self.poly(list(zip(x + np.cos(a) * r, y + np.sin(a) * r * squash)), ink)
    def done(self): return np.asarray(self.im.resize((SIZE, SIZE), Image.LANCZOS), float) / 255

def damask():
    p = Print(); up = -np.pi / 2; z = 1.42
    for cx, cy in ((0.25, 0.25), (0.75, 0.25), (0.0, 0.75), (0.5, 0.75)):
        for s in (1, -1):
            L = lambda x, y, l, w, a, b=0.0, ink=255, **k: p.leaf(cx + s * x * z * 0.92, cy + y * z, l * z, w * z, a if s > 0 else np.pi - a, b * s, ink, **k)
            # a crown of plumes, scrolls to both sides and a palmette below
            L(0.012, -0.02, 0.175, 0.050, up + 0.36, -0.50); L(0.030, 0.00, 0.160, 0.044, up + 0.78, -0.9); L(0.040, 0.025, 0.140, 0.040, up + 1.24, -1.25); L(0.036, 0.055, 0.120, 0.036, up + 1.75, -1.6)
            L(0.030, 0.075, 0.140, 0.036, up + 2.35, 1.7); L(0.012, 0.085, 0.140, 0.032, up + 2.75, 1.1); L(0.018, 0.105, 0.115, 0.026, up + 2.95, -0.9)
            L(0.060, -0.085, 0.060, 0.016, up + 0.25, 1.9); L(0.100, 0.000, 0.050, 0.015, up + 0.9, 2.2); L(0.070, 0.128, 0.050, 0.016, up + 2.0, -2.0); L(0.022, -0.185, 0.060, 0.014, up + 0.5, 1.6); L(0.016, 0.215, 0.055, 0.013, up + 2.6, -1.5)
            a = np.linspace(0, 1, 90); o = 0.25 * np.sin(np.pi * a) ** 2  # frames that fit into one another like scales
            p.stroke(np.stack([cx + s * o, cy - 0.5 + a], 1), 0.0085)
            for t in np.linspace(0.06, 0.94, 17): p.dot(cx + s * max(0.25 * np.sin(np.pi * t) ** 2 - 0.016, 0.0), cy - 0.5 + t, 0.0048)
        p.leaf(cx, cy + 0.065, 0.335, 0.105, up); p.leaf(cx, cy + 0.045, 0.235, 0.056, up, ink=0); p.leaf(cx, cy + 0.030, 0.165, 0.028, up); p.dot(cx, cy + 0.105, 0.030); p.dot(cx, cy + 0.105, 0.014, 0); p.leaf(cx, cy + 0.14, 0.165, 0.046, -up); p.dot(cx, cy - 0.310, 0.013); p.dot(cx, cy + 0.345, 0.012)
    return p.done()

def foliage(seed=211):
    """Winding branches with leaves and berries, as on papers from old country houses."""
    p = Print(); rng = np.random.default_rng(seed)
    for x0, amp, ph, k in ((0.14, 0.070, 0.0, 1.0), (0.39, 0.055, 2.6, 0.78), (0.64, 0.070, np.pi, 1.0), (0.89, 0.055, 5.4, 0.78)):
        a = np.linspace(0, 1, 160); path = lambda t: x0 + amp * np.sin(2 * np.pi * t + ph) + 0.018 * np.sin(6 * np.pi * t + ph); p.stroke(np.stack([path(a), 1 - a], 1), 0.009 * k); n = 14 if k == 1 else 16
        for i in range(n):
            t = (i + 0.5) / n; s = 1 if i % 2 else -1; x, y = path(t), 1 - t; slope = np.arctan2(-1.0, (path(t + 0.01) - path(t - 0.01)) / 0.02); a0 = slope + s * rng.uniform(0.72, 1.0); l = rng.uniform(0.115, 0.160) * k
            p.leaf(x, y, l, l * 0.42, a0, -s * rng.uniform(0.3, 0.8), full=0.9); t2 = np.linspace(0, 0.86, 30); aa = a0 - s * 0.5 * t2; p.stroke(np.stack([x + np.cumsum(np.cos(aa)) / 30 * l * 0.9, y + np.cumsum(np.sin(aa)) / 30 * l * 0.9], 1), 0.0042 * k, 0)
            for q in (0.35, 0.55, 0.72):
                bx, by = x + np.cos(a0 - s * 0.2) * l * q, y + np.sin(a0 - s * 0.2) * l * q
                for o in (1, -1): p.stroke([(bx, by), (bx + np.cos(a0 + o * 0.75) * l * 0.17, by + np.sin(a0 + o * 0.75) * l * 0.17)], 0.0028 * k, 0)
            if i % 3 == 1:
                for j in range(3): b = a0 - s * (0.9 + j * 0.35); r = (0.045 + 0.012 * j) * k; p.stroke([(x, y), (x + np.cos(b) * r, y + np.sin(b) * r)], 0.0032); p.dot(x + np.cos(b) * r, y + np.sin(b) * r, 0.0105 * k); p.dot(x + np.cos(b) * r - 0.003, y + np.sin(b) * r - 0.003, 0.0030 * k, 0)
    return p.done()

def fans(n=4):
    """Overlapping fans in rows, each made of thin arcs."""
    S = SIZE; c = (np.arange(S) + 0.5) / S * n; X, Y = np.meshgrid(c, c * 2); out = np.zeros((S, S)); done = np.zeros((S, S), bool)
    for j in range(3, -3, -1):  # those further down lie on top
        row = np.floor(Y) + j; cx = 0.5 * (row % 2); dx = (X - cx + 0.5) % 1 - 0.5; dy = (Y - (row + 1.0)) / 2; r = np.sqrt(dx * dx + dy * dy) / 0.5; on = (r < 1) & (dy <= 0.0001) & ~done; ang = np.arctan2(dx, -dy)
        rings_ = smooth(0.055, 0.030, np.abs(r - 0.955)) + smooth(0.030, 0.012, np.abs(r - 0.83)) + smooth(0.055, 0.030, np.abs(r - 0.30)); ribs = smooth(0.030, 0.012, np.abs((ang / (np.pi / 11) + 0.5) % 1 - 0.5) * r * 0.9) * (r > 0.33) * (r < 0.82)
        out = np.where(on, np.clip(rings_ + ribs, 0, 1), out); done |= on
    return blur(out, 0.6)

def wallpaper():
    """Three printed patterns, one in each colour channel. The shader picks one and the two tones of it."""
    S = SIZE; fine = noise(S, 100, 221, 3) - 0.5; fibre = ndi.gaussian_filter(np.random.default_rng(222).random((S, S)), (1.0, 5), mode='wrap'); fibre = (fibre - fibre.mean()) / fibre.std() * 0.2; h = np.clip(0.5 + fine * 0.25 + fibre * 0.4, 0, 1)
    return dict(c=np.clip(np.stack([damask(), foliage(), fans()], -1), 0, 1), n=normal_from_height(blur(h, 0.8), 1.6), r=np.clip(0.82 + fine * 0.15, 0, 1), ao=np.ones((S, S)), h=h)

def rug_pile(seed):
    """Knots in rows, seen as a fine ribbing."""
    S = SIZE; c = (np.arange(S) + 0.5) / S; X, Y = np.meshgrid(c * 96, c * 128); X = X + (noise(S, 6, seed, 4) - 0.5) * 0.8; Y = Y + (noise(S, 6, seed + 1, 4) - 0.5) * 0.8; u, v = (X + 0.5 * (np.floor(Y) % 2)) % 1 - 0.5, Y % 1 - 0.5
    k = np.sqrt(np.clip(1 - (u / 0.55) ** 2, 0, 1)) * np.sqrt(np.clip(1 - (v / 0.52) ** 2, 0, 1)); fine = noise(S, 130, seed + 2, 2) - 0.5; h = np.clip(0.25 + 0.62 * k + fine * 0.35, 0, 1); return dict(n=normal_from_height(blur(h, 0.9), 4.5), r=np.full((S, S), 0.96), ao=np.clip(0.55 + 0.5 * h, 0, 1), h=h)

def snapped(a, across, down):
    """A pattern as it comes out of the loom: in steps of one knot."""
    S = SIZE; xs = ((np.floor((np.arange(S) + 0.5) / S * across) + 0.5) / across * S).astype(int); ys = ((np.floor((np.arange(S) + 0.5) / S * down) + 0.5) / down * S).astype(int); return a[np.ix_(ys, xs)]

def rug_oriental():
    """Field of an oriental rug: medallions and vines, in three inks: light, dark and an accent."""
    light, dark, accent = Print(), Print(), Print()
    for cx, cy, k in ((0.25, 0.25, 1.0), (0.75, 0.75, 1.0), (0.75, 0.25, 0.62), (0.25, 0.75, 0.62)):
        for i in range(8):
            a = i * np.pi / 4; dark.leaf(cx, cy, 0.215 * k, 0.092 * k, a, full=1.0); light.leaf(cx + np.cos(a) * 0.05 * k, cy + np.sin(a) * 0.05 * k, 0.150 * k, 0.056 * k, a, full=1.0); accent.leaf(cx + np.cos(a) * 0.07 * k, cy + np.sin(a) * 0.07 * k, 0.110 * k, 0.030 * k, a, full=1.0)
            b = a + np.pi / 8; light.leaf(cx + np.cos(b) * 0.10 * k, cy + np.sin(b) * 0.10 * k, 0.085 * k, 0.022 * k, b); light.dot(cx + np.cos(b) * 0.21 * k, cy + np.sin(b) * 0.21 * k, 0.012 * k)
        dark.dot(cx, cy, 0.066 * k); light.dot(cx, cy, 0.052 * k); accent.dot(cx, cy, 0.034 * k); dark.dot(cx, cy, 0.014 * k)
    for s in (1, -1):  # vines between them
        for x0 in (0.0, 0.5):
            a = np.linspace(0, 1, 200); y = a; x = x0 + s * 0.030 * np.sin(a * 8 * np.pi); light.stroke(np.stack([x, y], 1), 0.0075); light.stroke(np.stack([y, x], 1), 0.0075)
            for i in range(16):
                t = (i + 0.5) / 16; x = x0 + s * 0.030 * np.sin(t * 8 * np.pi)
                accent.leaf(x, t, 0.050, 0.022, (0.6 if i % 2 else np.pi - 0.6), 0.4 * s); accent.leaf(t, x, 0.050, 0.022, (0.6 if i % 2 else -0.6) + (0 if s > 0 else np.pi), 0.4 * s)
    l, d, a = (snapped(blur(p.done(), 2.0), 128, 128) > 0.5 for p in (light, dark, accent)); m = rug_pile(231); a = a & ~(d & ~l); l = l & ~a
    m['c'] = np.clip(np.stack([blur(l.astype(float), 0.8), blur((d & ~l & ~a).astype(float), 0.8), blur(a.astype(float), 0.8)], -1), 0, 1); return m

def rug_kilim():
    """Stepped diamonds and arrows, woven flat, in the same three inks."""
    S = SIZE; c = (np.arange(S) + 0.5) / S; X, Y = np.meshgrid(c, c); q = lambda n: (np.abs((X * n + 0.5) % 1 - 0.5) * 2, np.abs((Y * n + 0.5) % 1 - 0.5) * 2); x, y = q(2); X2, Y2 = np.abs(((X + 0.25) * 2 + 0.5) % 1 - 0.5) * 2, np.abs(((Y + 0.25) * 2 + 0.5) % 1 - 0.5) * 2
    d = x + y; e = X2 + Y2; hook = (np.abs(x - y) < 0.10) & (d > 0.35) & (d < 1.02); light = ((d < 0.92) & (d > 0.74)) | (d < 0.20) | ((e < 0.30) & (e > 0.16)); dark = (d <= 0.74) & (d > 0.56) | ((d <= 0.32) & (d >= 0.20)) | (e <= 0.16); accent = ((d <= 0.56) & (d > 0.32)) | ((d > 0.98) & (d < 1.06)) | hook & (d > 0.92)
    l, dk, a = (snapped(v.astype(float), 64, 64) > 0.5 for v in (light, dark, accent)); m = weave(241, 128); a = a & ~l & ~dk; m['c'] = np.clip(np.stack([blur(v.astype(float), 0.8) for v in (l, dk & ~l, a)], -1), 0, 1); return m

# ---------------------------------------------------------------- material table
# name, builder, tile (blocks per repeat), options: b = random crop per block, p = parallax depth (m), m = metalness

OAK = [(0.29, 0.43, 0.11), (0.36, 0.50, 0.14), (0.24, 0.38, 0.09), (0.43, 0.55, 0.18), (0.33, 0.46, 0.12)]
BIRCH = [(0.50, 0.60, 0.17), (0.57, 0.66, 0.22), (0.43, 0.54, 0.14), (0.64, 0.68, 0.24)]
PINE = [(0.13, 0.27, 0.13), (0.17, 0.32, 0.15), (0.10, 0.22, 0.12), (0.21, 0.36, 0.16)]
BLOSSOM = [(0.95, 0.62, 0.72), (0.98, 0.76, 0.82), (0.88, 0.48, 0.62), (0.99, 0.87, 0.89)]
MAPLE = [(0.80, 0.30, 0.07), (0.88, 0.44, 0.08), (0.68, 0.18, 0.06), (0.92, 0.58, 0.12)]

# ---------------------------------------------------------------- beyond the portals

def ramp(m, stops, flat=0.5, contrast=1.0):
    """Gives a scan other colours: from the darkest to the lightest of its shades, one after the other through the stops (sRGB)."""
    L = lum(m['c']); L = L * (1 - flat + flat * L.mean() / np.maximum(blur(L, 90), 1e-3)); t = np.clip((norm01(L, 2, 98) - 0.5) * contrast + 0.5, 0, 1) * (len(stops) - 1)
    c = np.zeros((SIZE, SIZE, 3))
    for i in range(len(stops) - 1): k = ((t >= i) & ((t < i + 1) | (i == len(stops) - 2)))[..., None]; c = np.where(k, mix(solid(stops[i]), solid(stops[i + 1]), (t - i)[..., None]), c)
    m['c'] = np.clip(c, 0, 1); return m

def bend(m, seed, amount, freq=4):
    """Pulls a pattern out of shape, so that its lines are no longer straight."""
    S = SIZE; dx = (noise(S, freq, seed, 5) - 0.5) * amount * S; dy = (noise(S, freq, seed + 1, 5) - 0.5) * amount * S; Y, X = np.meshgrid(np.arange(S), np.arange(S), indexing='ij'); at = [Y + dy, X + dx]
    f = lambda a: ndi.map_coordinates(a, at, order=1, mode='grid-wrap') if a.ndim == 2 else np.stack([ndi.map_coordinates(a[..., i], at, order=1, mode='grid-wrap') for i in range(a.shape[2])], -1)
    for k in m: m[k] = f(m[k])
    m['n'] /= np.linalg.norm(m['n'], axis=-1, keepdims=True); return m

def obsidian(seed=221):
    """Volcanic glass: shell-shaped fractures one inside the other, sharp edges between them, and a violet sheen where it is thin."""
    S = SIZE; f1, f2, i, vx, vy = voronoi(S, 5, seed, 1.0); g1, g2, j, wx, wy = voronoi(S, 14, seed + 1, 1.0); a = noise(S, 3, seed + 2, 5); w = noise(S, 6, seed + 3, 4) - 0.5; fine = noise(S, 80, seed + 4, 3)
    ring = np.sin((f1 * 9 + i * 6 + w * 3.4) * 2 * np.pi) * smooth(0.05, 0.4, f1); edge = smooth(0.05, 0.0, f2 - f1 + w * 0.05); chip = smooth(0.04, 0.0, g2 - g1) * smooth(0.5, 0.7, noise(S, 5, seed + 5, 4))
    side = np.clip(0.5 + 0.9 * (vx * np.cos(i * 40) + vy * np.sin(i * 40)) + 0.25 * (wx * np.cos(j * 40) + wy * np.sin(j * 40)), 0, 1); k = np.clip(0.16 + 0.55 * side * (0.4 + a) + 0.07 * ring + 0.05 * (fine - 0.5), 0, 1)
    c = mix(solid((0.040, 0.030, 0.060)), solid((0.215, 0.150, 0.31)), (k ** 1.7 * (0.5 + a))[..., None]) + solid((0.50, 0.42, 0.66)) * ((edge * 0.10 + chip * 0.10) * smooth(0.3, 0.6, noise(S, 7, seed + 6, 4)))[..., None]
    n = np.stack([np.cos(i * 40) * 0.20 + np.cos(j * 40) * 0.10, np.sin(i * 40) * 0.20 + np.sin(j * 40) * 0.10, np.ones((S, S))], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True); h = np.clip(0.45 + 0.35 * side + 0.05 * ring - 0.3 * edge - 0.2 * chip, 0, 1)
    return bend(dict(c=np.clip(c, 0, 1), n=combine_normals(n, normal_from_height(blur(h, 1.8), 6)), r=np.clip(0.13 + 0.30 * edge + 0.25 * chip + 0.16 * (a - 0.4), 0.05, 1), ao=np.clip(1 - 0.35 * edge, 0, 1), h=h), seed + 7, 0.34)

def pits(m, seed, n, depth, share=0.6, tint=0.55):
    """Bubbles that have burst in the rock."""
    f1, f2, i, _, _ = voronoi(SIZE, n, seed, 0.9); w = noise(SIZE, 24, seed + 1, 3) - 0.5; hole = smooth(0.46, 0.30, f1 / (0.45 + 0.75 * i) + w * 0.35) * (i < share); rim = np.clip(blur(hole, 5) * 2 - hole * 2, 0, 1)
    m['h'] = np.clip(m['h'] * (1 - 0.8 * hole) - 0.1 * hole + 0.10 * rim, 0, 1); m['c'] = np.clip(m['c'] * (1 - tint * hole + 0.16 * rim)[..., None], 0, 1); m['n'] = combine_normals(m['n'], normal_from_height(blur(-hole, 2.2), depth)); m['ao'] = np.clip(m['ao'] * (1 - 0.55 * hole), 0, 1); return m

def netherrack():
    m = ramp(scan('cliff_side'), [(0.12, 0.022, 0.022), (0.31, 0.075, 0.070), (0.46, 0.145, 0.135), (0.60, 0.25, 0.225)], contrast=1.05); m = pits(m, 231, 11, 9, 0.55); m['r'] = np.clip(m['r'] * 0.5 + 0.5, 0, 1); return m

def nether_quartz(seed=241):
    """Needles of milky quartz that have grown out of the red rock in bundles."""
    m = netherrack(); S = SIZE; f1, f2, i, vx, vy = voronoi(S, (30, 12), seed, 0.95); g1, g2, j, wx, wy = voronoi(S, 26, seed + 1, 1.0); w = noise(S, 5, seed + 2, 4) - 0.5; v = noise(S, 3, seed + 3, 4); vein = 1 - np.abs(v + w * 0.3 - 0.5) * 2; fine = noise(S, 60, seed + 4, 3)
    k = np.maximum(smooth(0.915, 0.955, vein + (i - 0.5) * 0.14) * smooth(0.02, 0.10, f2 - f1), smooth(0.90, 0.94, vein + (j - 0.5) * 0.22) * smooth(0.06, 0.12, g2 - g1) * (j > 0.55)); side = np.clip(0.5 + 0.9 * (vx * np.cos(i * 40) + vy * 0.4 * np.sin(i * 40)), 0, 1)
    c = mix(solid((0.70, 0.58, 0.55)), solid((0.95, 0.92, 0.89)), np.clip(0.15 + 0.9 * side + 0.3 * (fine - 0.5), 0, 1)[..., None]); halo = np.clip(blur(k, 9) * 1.5, 0, 1); m['c'] = mix(m['c'] * (1 - 0.4 * halo)[..., None], c, k[..., None]); m['h'] = np.clip(mix(m['h'] * 0.6, 0.7 + 0.3 * i, k), 0, 1); m['r'] = mix(m['r'], np.full((S, S), 0.18), k)
    facet = np.stack([np.cos(i * 40) * 0.4, np.sin(i * 40) * 0.2, np.ones((S, S))], -1); facet /= np.linalg.norm(facet, axis=-1, keepdims=True); m['n'] = combine_normals(mix(m['n'], facet, k[..., None]), normal_from_height(blur(k, 1.6), 5)); return m

def soul_sand(seed=251):
    """Brown sand that has sunk in here and there, two hollows and a wider one below them, and one sees faces."""
    m = ramp(scan('brown_mud'), [(0.115, 0.080, 0.062), (0.27, 0.200, 0.155), (0.40, 0.310, 0.245)], contrast=0.95); S = SIZE; rng = np.random.default_rng(seed); c = (np.arange(S) + 0.5) / S * 3; X, Y = np.meshgrid(c, c); w1 = noise(S, 7, seed + 1, 4) - 0.5; w2 = noise(S, 8, seed + 2, 4) - 0.5; hole = np.zeros((S, S)); dx, dy, big = rng.uniform(-0.14, 0.14, (3, 3)), rng.uniform(-0.14, 0.14, (3, 3)), rng.uniform(0.75, 1.15, (3, 3))
    for j in range(3):
        for i in range(3):
            ux = (X - i - 0.5 - dx[j, i] + 1.5) % 3 - 1.5 + w1 * 0.26; uy = (Y - j - 0.5 - dy[j, i] + 1.5) % 3 - 1.5 + w2 * 0.26; ux /= big[j, i]; uy /= big[j, i]
            for ex, ey, rx, ry in ((-0.17, -0.12, 0.095, 0.115), (0.17, -0.12, 0.095, 0.115), (0.0, 0.17, 0.115, 0.17)): hole = np.maximum(hole, smooth(1.25, 0.55, np.sqrt(((ux - ex) / rx) ** 2 + ((uy - ey) / ry) ** 2)))
    m['c'] = np.clip(m['c'] * (1 - 0.72 * hole)[..., None], 0, 1); m['h'] = np.clip(m['h'] * 0.35 + 0.55 - 0.55 * hole, 0, 1); m['n'] = combine_normals(m['n'], normal_from_height(blur(-hole, 4), 13)); m['ao'] = np.clip(m['ao'] * (1 - 0.5 * hole), 0, 1); return m

def glowstone(seed=261):
    """Lumps of mineral that shine from inside, brightest in their middle, with dark crusts between them."""
    S = SIZE; f1, f2, i, vx, vy = voronoi(S, 7, seed, 1.0); g1, g2, j, wx, wy = voronoi(S, 19, seed + 1, 1.0); a = noise(S, 4, seed + 2, 5); fine = noise(S, 60, seed + 3, 3)
    seam = np.maximum(smooth(0.11, 0.0, f2 - f1), 0.55 * smooth(0.09, 0.0, g2 - g1)); side = np.clip(0.5 + 0.8 * (wx * np.cos(j * 40) + wy * np.sin(j * 40)), 0, 1); k = np.clip(0.30 + 0.45 * smooth(0.75, 0.0, f1) + 0.35 * side + 0.45 * (a - 0.5) + 0.12 * (fine - 0.5) - 0.62 * seam, 0, 1)
    c = np.where((k < 0.5)[..., None], mix(solid((0.27, 0.135, 0.045)), solid((0.80, 0.50, 0.16)), np.clip(k * 2, 0, 1)[..., None]), mix(solid((0.80, 0.50, 0.16)), solid((1.0, 0.90, 0.58)), np.clip(k * 2 - 1, 0, 1)[..., None])); n = np.stack([np.cos(j * 40) * 0.36, np.sin(j * 40) * 0.36, np.ones((S, S))], -1); n /= np.linalg.norm(n, axis=-1, keepdims=True); h = np.clip(0.2 + 0.7 * k, 0, 1)
    return dict(c=np.clip(c, 0, 1), n=combine_normals(n, normal_from_height(blur(h, 1.5), 7)), r=np.clip(0.30 + 0.45 * seam, 0, 1), ao=np.clip(1 - 0.4 * seam, 0, 1), h=h)

def end_stone():
    m = ramp(scan('worn_rock_natural_01'), [(0.62, 0.61, 0.43), (0.84, 0.845, 0.625), (0.935, 0.935, 0.76)], contrast=0.95); m = pits(m, 271, 9, 10, 0.75, 0.34); return pits(m, 281, 25, 6, 0.35, 0.26)

def sculk(seed=291):
    """Something dark that spreads over the stone and listens: folds of it, and in them points of cold light."""
    S = SIZE; f1, f2, i, vx, vy = voronoi(S, 9, seed, 1.0); g1, g2, j, _, _ = voronoi(S, 22, seed + 1, 1.0); a = noise(S, 4, seed + 2, 5); w = noise(S, 10, seed + 3, 4) - 0.5; fine = noise(S, 70, seed + 4, 3)
    fold = smooth(0.16, 0.0, np.abs(f2 - f1 - 0.10 + w * 0.12)); swell = smooth(0.8, 0.0, f1); dot = smooth(0.19, 0.08, g1) * (j > 0.72); veil = smooth(0.42, 0.10, g1) * (j > 0.72); k = np.clip(0.15 + 0.45 * swell + 0.35 * (a - 0.5) + 0.16 * (fine - 0.5), 0, 1)
    c = mix(solid((0.018, 0.052, 0.075)), solid((0.045, 0.165, 0.205)), k[..., None]) + solid((0.10, 0.36, 0.42)) * (fold * 0.30 + veil * 0.22)[..., None]; c = mix(c, solid((0.30, 0.93, 0.95)), dot[..., None]); h = np.clip(0.3 + 0.45 * swell + 0.2 * fold + 0.25 * dot, 0, 1)
    return bend(dict(c=np.clip(c, 0, 1), n=normal_from_height(blur(h, 2.2), 11), r=np.clip(0.55 - 0.25 * fold - 0.2 * dot, 0.1, 1), ao=ao_from_height(h, 12, 1.4), h=h), seed + 5, 0.30, 5)

def wart(seed=301):
    """Swollen skin of a giant fungus, lump next to lump, without a colour of its own. Tinted where it is used."""
    S = SIZE; w = noise(S, 5, seed, 4) - 0.5; f1, f2, i, vx, vy = voronoi(S, 8, seed + 1, 1.0); g1, g2, j, _, _ = voronoi(S, 24, seed + 2, 1.0); a = noise(S, 3, seed + 3, 5); fine = noise(S, 90, seed + 4, 3)
    dome = np.sqrt(np.clip(1 - (f1 * 1.15) ** 2, 0, 1)) * smooth(0.0, 0.10, f2 - f1); small = np.sqrt(np.clip(1 - (g1 * 1.25) ** 2, 0, 1)) * (j > 0.4); h = np.clip(0.10 + 0.62 * dome + 0.22 * small + 0.10 * (fine - 0.5) + 0.12 * w, 0, 1); c = solid((0.80, 0.80, 0.80)) * np.clip(0.30 + 0.62 * h + 0.35 * (a - 0.5) + 0.14 * (i - 0.5), 0.05, 1.2)[..., None]
    return bend(dict(c=np.clip(c, 0, 1), n=normal_from_height(blur(h, 2.0), 11), r=np.clip(0.72 - 0.22 * dome + 0.1 * (fine - 0.5), 0.2, 1), ao=ao_from_height(h, 11, 1.7), h=h), seed + 5, 0.22)

def nuggets(m, seed, n, lo, hi, share, size=0.62):
    """Lumps of gold in a rock: rounded, dented, and more of them along a few veins than anywhere else. n: how many could be in a row, lo and hi: how close to a vein."""
    S = SIZE; X, Y = np.meshgrid(np.arange(S), np.arange(S)); v = noise(S, 3, seed + 2, 4); w = noise(S, 5, seed + 3, 4) - 0.5; vein = 1 - np.abs(v + w * 0.3 - 0.5) * 2; bump = noise(S, 26, seed + 4, 3) - 0.5; fine = noise(S, 80, seed + 5, 3); k = np.zeros((S, S)); dome = k.copy(); own = k.copy(); lit = k.copy()
    for cells, small, sd in ((n, 1.0, 0), (int(n * 2.3), 0.86, 7)):
        f1, f2, i, vx, vy = voronoi(S, cells, seed + sd, 0.92); cx = np.round(X + vx * S / cells).astype(int) % S; cy = np.round(Y + vy * S / cells).astype(int) % S
        on = (smooth(lo, hi, vein[cy, cx]) + 0.10 > i / share); r = f1 / (size * small * (0.52 + 0.55 * ((i * 7.13) % 1))) + bump * 0.75; body = smooth(1.0, 0.86, r) * on
        up = np.sqrt(np.clip(1 - r * r, 0, 1)) * on; lit = np.where(body > k, np.clip(0.55 - 0.9 * vx + 0.9 * vy, 0, 1), lit); own = np.where(body > k, i, own); dome = np.maximum(dome, up); k = np.maximum(k, body)
    halo = np.clip(blur(k, 9) * 1.5, 0, 1); c = mix(solid((0.80, 0.50, 0.10)), solid((1.0, 0.84, 0.34)), np.clip(0.08 + 0.40 * dome + 0.45 * lit + 0.55 * (fine - 0.5) + 0.5 * bump + 0.3 * ((own * 3.7) % 1 - 0.5), 0, 1)[..., None]) * (0.42 + 0.66 * np.sqrt(dome))[..., None]
    m['c'] = mix(m['c'] * (1 - 0.45 * halo * (1 - k))[..., None], c, k[..., None]); m['h'] = np.clip(mix(m['h'] * 0.62, 0.62 + 0.38 * dome, k), 0, 1); m['r'] = mix(m['r'], np.clip(0.26 + 0.25 * (fine - 0.5), 0.08, 1), k)
    m['n'] = combine_normals(mix(m['n'], np.broadcast_to(col(0, 0, 1), m['n'].shape), k[..., None]), normal_from_height(blur(dome * 0.8 + bump * 0.3 * k, 1.6), 11)); m['ao'] = np.clip(m['ao'] * (1 - 0.4 * halo * (1 - k)), 0, 1); return m

def nether_gold(): return nuggets(netherrack(), 311, 13, 0.80, 1.0, 0.62)

def gilded(seed=321):
    """Blackstone with gold in it, as only bastions have it."""
    m = grade(scan('marble_cliff_05'), mean=(0.222, 0.203, 0.222), sat=0.6, contrast=1.2, flat=0.5); return nuggets(m, seed, 9, 0.66, 1.04, 0.60, 0.58)

def framed(n, rim, seed):
    """n times n square tiles: how far inside its own each point is, 0 on the edge and 1 in the middle, how much of a groove, of a raised frame, and which tile."""
    S = SIZE; c = (np.arange(S) + 0.5) / S * n; X, Y = np.meshgrid(c, c); w1 = (noise(S, 9, seed, 4) - 0.5) * 0.02; w2 = (noise(S, 9, seed + 1, 4) - 0.5) * 0.02
    d = np.minimum(np.minimum((X + w1) % 1, 1 - (X + w1) % 1), np.minimum((Y + w2) % 1, 1 - (Y + w2) % 1)); own = np.random.default_rng(seed).random((n, n))[np.floor(Y).astype(int) % n, np.floor(X).astype(int) % n]
    return d * 2, smooth(0.030, 0.012, d), smooth(rim * 1.12, rim * 0.92, d) * smooth(0.016, 0.034, d), own

def glazed(h, k, seed, tone=0.0):
    """Fired from the fruit that grows in the End: violet, with paler clouds in it and fine cracks in the glaze. k: how pale."""
    S = SIZE; cloud = noise(S, 5, seed, 5); fine = noise(S, 90, seed + 1, 3); f1, f2, i, _, _ = voronoi(S, 21, seed + 2, 1.0); crack = smooth(0.035, 0.0, f2 - f1 + (noise(S, 14, seed + 3, 3) - 0.5) * 0.05) * smooth(0.42, 0.66, noise(S, 4, seed + 4, 4))
    t = np.clip(0.42 + tone + 0.85 * (k - 0.5) + 0.75 * (cloud - 0.5) + 0.22 * (fine - 0.5), 0, 1); c = mix(solid((0.43, 0.26, 0.45)), solid((0.82, 0.65, 0.80)), t[..., None]) * (1 - 0.35 * crack)[..., None]; h = np.clip(h - 0.05 * crack + 0.02 * (fine - 0.5), 0, 1)
    return dict(c=np.clip(c, 0, 1), n=normal_from_height(blur(h, 1.8), 9), r=np.clip(0.44 + 0.22 * (cloud - 0.5) + 0.25 * crack - 0.10 * (k - 0.5), 0.1, 1), ao=ao_from_height(h, 10, 1.5), h=h)

def purpur(seed=331):
    """Four tiles to a block, each with a raised frame around a shallow pyramid."""
    d, groove, frame, own = framed(2, 0.105, seed); field = smooth(0.24, 0.30, d) * (0.45 + 0.55 * np.clip(d, 0, 1)); h = np.clip(0.50 + 0.30 * frame + 0.26 * field - 0.42 * groove, 0, 1)
    m = glazed(h, 0.30 + 0.62 * frame + 0.28 * field - 0.3 * groove, seed + 2); m['c'] = np.clip(m['c'] * (0.93 + 0.14 * own)[..., None] * (1 - 0.45 * groove)[..., None], 0, 1); return m

def purpur_pillar(seed=341):
    """Rounded staves next to each other, held by a flat ring where one block meets the next."""
    S = SIZE; c = (np.arange(S) + 0.5) / S; X, Y = np.meshgrid(c, c); X = X + (noise(S, 6, seed, 4) - 0.5) * 0.006; u = (X * 4) % 1; stave = np.sqrt(np.clip(1 - ((u - 0.5) * 2.05) ** 2, 0, 1)); e = np.minimum(Y, 1 - Y); ring = smooth(0.066, 0.058, e); line = smooth(0.012, 0.004, np.abs(e - 0.070)) + smooth(0.010, 0.003, e)
    h = np.clip(mix(0.30 + 0.48 * stave, np.full((S, S), 0.86), ring) - 0.45 * np.clip(line, 0, 1), 0, 1); m = glazed(h, mix(0.15 + 0.75 * stave, np.full((S, S), 0.85), ring) - 0.4 * np.clip(line, 0, 1), seed + 2); m['c'] = np.clip(m['c'] * (1 - 0.4 * np.clip(line, 0, 1))[..., None], 0, 1); return m

MATERIALS = [
    ('grass_ground', lambda: grade(scan('forrest_ground_01'), mean=(0.31, 0.365, 0.145), sat=1.0, contrast=1.25, flat=0.6), 2, dict(p=0.03)),
    ('dirt', lambda: grade(scan('brown_mud_dry'), mean=(0.43, 0.315, 0.21), sat=0.92, contrast=1.05, flat=0.5), 2, dict(p=0.05)),
    ('stone', lambda: grade(scan('marble_cliff_05'), mean=(0.50, 0.50, 0.505), sat=0.6, contrast=1.2, flat=0.5), 2, dict(b=1, p=0.04)),
    ('slate', lambda: grade(scan('dark_rock_02'), mean=(0.27, 0.275, 0.30), sat=0.7, contrast=1.1, flat=0.5), 2, dict(b=1, p=0.05)),
    ('rubble', lambda: grade(scan('broken_wall'), mean=(0.52, 0.51, 0.50), sat=0.8, contrast=1.05, flat=0.4), 2, dict(p=0.07)),
    ('mossy_rubble', lambda: grade(scan('mossy_stone_wall'), mean=(0.37, 0.38, 0.27), sat=1.1, flat=0.3), 2, dict(p=0.07)),
    ('ashlar', lambda: grade(scan('japanese_stone_wall'), mean=(0.52, 0.525, 0.53), sat=0.7, flat=0.3), 2, dict(p=0.05)),
    ('sand', lambda: grade(scan('dense_sand'), mean=(0.80, 0.70, 0.51), sat=0.95, contrast=1.0, flat=0.5), 2, dict(p=0.02)),
    ('sandstone', lambda: grade(scan('worn_rock_natural_01'), mean=(0.76, 0.645, 0.45), sat=0.95, flat=0.4), 2, dict(b=1, p=0.03)),
    ('redrock', lambda: grade(scan('cliff_side'), mean=(0.60, 0.36, 0.215), sat=0.92, contrast=0.95, flat=0.3), 3, dict(p=0.07)),
    ('redsand', lambda: grade(scan('red_sand'), mean=(0.72, 0.43, 0.26), sat=1.0, flat=0.4), 2, dict(p=0.02)),
    ('ochre', lambda: grade(scan('sandstone_cracks'), mean=(0.78, 0.56, 0.35), sat=0.95, flat=0.4), 2, dict(b=1, p=0.04)),
    ('gravel', lambda: grade(scan('ganges_river_pebbles'), mean=(0.47, 0.455, 0.43), sat=1.15, flat=0.3), 2, dict(p=0.06)),
    ('snow', snow, 2, dict(p=0.03)),
    ('clay', lambda: grade(scan('brown_mud'), mean=(0.55, 0.56, 0.58), sat=0.5, contrast=0.8, flat=0.5), 2, dict(p=0.03)),
    ('moss', moss, 2, dict(p=0.05)),
    ('forest_floor', lambda: grade(scan('forest_leaves_04'), mean=(0.40, 0.29, 0.18), sat=0.95, flat=0.4), 2, dict(p=0.06)),
    ('farmland', lambda: grade(scan('brown_mud_02'), mean=(0.27, 0.20, 0.145), sat=1.0, flat=0.4), 2, dict(p=0.06)),
    ('path', lambda: grade(scan('dirt_floor'), mean=(0.60, 0.47, 0.335), sat=0.85, flat=0.5), 2, dict(p=0.03)),
    ('basalt', lambda: grade(scan('dark_rock'), mean=(0.20, 0.195, 0.20), sat=0.5, flat=0.5), 2, dict(b=1, p=0.06)),
    ('ice', ice, 2, dict()),
    ('oak_bark', lambda: grade(scan('bark_brown_01'), mean=(0.40, 0.315, 0.225), sat=0.75, flat=0.6), 1, dict(p=0.06)),
    ('birch_bark', birch_bark, 1, dict(p=0.02)),
    ('pine_bark', lambda: grade(scan('pine_bark'), mean=(0.36, 0.255, 0.20), sat=0.9, flat=0.4), 2, dict(p=0.06)),
    ('blossom_bark', lambda: grade(scan('sakura_bark'), mean=(0.34, 0.255, 0.235), sat=0.9, flat=0.5), 1, dict(p=0.03)),
    ('rings_light', lambda: rings(11, (0.80, 0.65, 0.43), (0.56, 0.38, 0.21), (0.30, 0.23, 0.16)), 1, dict(p=0.02)),
    ('rings_dark', lambda: rings(17, (0.68, 0.46, 0.33), (0.42, 0.24, 0.17), (0.22, 0.16, 0.14)), 1, dict(p=0.02)),
    ('oak_planks', lambda: grade(scan('wood_planks'), mean=(0.60, 0.43, 0.265), sat=0.85, contrast=1.1, flat=0.4), 2, dict(p=0.02)),
    ('birch_planks', lambda: grade(scan('laminate_floor_02'), mean=(0.80, 0.69, 0.51), sat=0.95, contrast=1.25, flat=0.4, rough=(0.62, 1)), 2, dict(p=0.01)),
    ('pine_planks', lambda: grade(scan('hinoki_planks'), mean=(0.51, 0.34, 0.195), sat=0.95, contrast=1.1, flat=0.4), 2, dict(p=0.02)),
    ('blossom_planks', lambda: grade(scan('wood_cabinet_worn_long'), mean=(0.66, 0.40, 0.355), sat=0.7, flat=0.5, rough=(0.6, 1)), 2, dict(p=0.02)),
    ('brick', lambda: grade(scan('castle_brick_02_red'), mean=(0.56, 0.34, 0.27), sat=0.95, flat=0.3), 2, dict(p=0.05)),
    ('roof_tile', lambda: grade(scan('clay_roof_tiles_03'), mean=(0.62, 0.32, 0.21), sat=0.9, flat=0.3), 2, dict(p=0.06)),
    ('roof_slate', lambda: grade(scan('roof_slates_02'), mean=(0.45, 0.46, 0.48), sat=0.6, flat=0.3), 2, dict(p=0.04)),
    ('thatch', lambda: grade(scan('reed_roof_04', crop=(0.0, 0.12, 0.86)), mean=(0.66, 0.55, 0.36), sat=1.0, flat=0.4), 2, dict(p=0.06)),
    ('plaster', plaster, 2, dict(p=0.01)),
    ('wool', wool, 1, dict(p=0.03)),
    ('leather', leather, 1, dict()),
    ('metal', metal, 1, dict(m=1)),
    ('crystal', crystal, 1, dict(p=0.03)),
    ('coal_ore', lambda: ore('coal', 101), 1, dict(p=0.04)),
    ('copper_ore', lambda: ore('copper', 202), 1, dict(p=0.04)),
    ('iron_ore', lambda: ore('iron', 303), 1, dict(p=0.04)),
    ('aurorite_ore', lambda: ore('aurorite', 404), 1, dict(p=0.03)),
    ('thrum_ore', lambda: ore('thrum', 505), 1, dict(p=0.04)),
    ('thrum', thrum, 1, dict(p=0.03)),
    ('lapis_ore', lambda: ore('lapis', 606), 1, dict(p=0.04)),
    ('leaves_oak', lambda: leaf_pile(1, 5200, 62, 0.52, OAK), 1, dict(p=0.10)),
    ('leaves_birch', lambda: leaf_pile(2, 6200, 48, 0.66, BIRCH), 1, dict(p=0.10)),
    ('leaves_pine', lambda: leaf_pile(3, 15000, 66, 0.055, PINE, 'needle', clusters=460, rough=0.55), 1, dict(p=0.10)),
    ('leaves_blossom', lambda: leaf_pile(4, 6400, 40, 0.80, BLOSSOM, 'round', clusters=700, dark=0.30, rough=0.6), 1, dict(p=0.08)),
    ('leaves_maple', lambda: leaf_pile(5, 4800, 66, 0.86, MAPLE, 'lobed'), 1, dict(p=0.10)),
    ('comb', comb, 1, dict(p=0.03)),
    ('nest', nest, 1, dict(p=0.03)),
    ('knit', knit, 1, dict()),
    ('weave', weave, 1, dict()),
    ('fine_wood', fine_wood, 1, dict()),
    ('parquet', parquet, 3, dict()),
    ('marble', marble, 2, dict()),
    ('tiles', tiles, 2, dict()),
    ('wicker', wicker, 1, dict()),
    ('wallpaper', wallpaper, 1, dict()),
    ('rug_oriental', rug_oriental, 2, dict()),
    ('rug_kilim', rug_kilim, 2, dict()),
    ('obsidian', obsidian, 2, dict(p=0.02)),
    ('netherrack', netherrack, 2, dict(b=1, p=0.06)),
    ('nether_quartz', nether_quartz, 1, dict(p=0.04)),
    ('nether_brick', lambda: ramp(scan('castle_brick_02_red'), [(0.055, 0.022, 0.028), (0.165, 0.062, 0.072), (0.265, 0.115, 0.125)], flat=0.3), 2, dict(p=0.05)),
    ('soul_sand', soul_sand, 3, dict(p=0.05)),
    ('glowstone', glowstone, 2, dict(p=0.04)),
    ('end_stone', end_stone, 2, dict(b=1, p=0.04)),
    ('sculk', sculk, 2, dict(p=0.04)),
    ('wart', wart, 2, dict(p=0.06)),
    ('gold_ore', lambda: ore('gold', 724), 1, dict(p=0.04)),
    ('nether_gold', nether_gold, 1, dict(p=0.05)),
    ('gilded', gilded, 1, dict(p=0.05)),
    ('purpur', purpur, 1, dict(p=0.03)),
    ('purpur_pillar', purpur_pillar, 1, dict(p=0.03)),
]

def save(name, m):
    a = np.concatenate([lin2srgb(m['c']), m['h'][..., None]], -1); n = m['n'] * 0.5 + 0.5
    b = np.stack([n[..., 0], n[..., 1], m['r'], m['ao']], -1)
    to8 = lambda x: Image.fromarray(np.clip(np.round(x * 255), 0, 255).astype('uint8'), 'RGBA')
    to8(a).save(f'{PNG}/{name}.a.png', compress_level=1)
    to8(b).save(f'{PNG}/{name}.n.png', compress_level=1)

def build(entry):
    name, fn, tile, opt = entry
    m = fn(); save(name, m); L = m['c'].mean((0, 1))
    return name, dict(name=name, tile=tile, perBlock=opt.get('b', 0), parallax=opt.get('p', 0), metal=opt.get('m', 0),
                      mean=[round(float(v), 4) for v in L], rough=round(float(m['r'].mean()), 3))

def run(name): return build(next(m for m in MATERIALS if m[0] == name))

# ---------------------------------------------------------------- shared data textures

def water_texture(size=512):
    """Tileable wave field from a directional spectrum: rg = slope, b = height, a = crest sharpness."""
    rng = np.random.default_rng(7); k = np.fft.fftfreq(size) * size; kx, ky = np.meshgrid(k, k); kk = np.sqrt(kx ** 2 + ky ** 2); kk[0, 0] = 1
    ang = np.arctan2(ky, kx); spread = 0.35 + 0.65 * np.cos((ang - 0.6) / 2) ** 2
    amp = np.exp(-(3.2 / kk) ** 2) * kk ** -1.95 * np.exp(-(kk / 95) ** 2) * spread; amp[0, 0] = 0
    ph = np.exp(2j * np.pi * rng.random((size, size))); F = amp * ph
    h = np.real(np.fft.ifft2(F)); s = h.std(); sx = np.real(np.fft.ifft2(F * 1j * kx)); sy = np.real(np.fft.ifft2(F * 1j * ky)); ks = max(sx.std(), sy.std())
    lap = np.real(np.fft.ifft2(-F * kk ** 2)); e = lambda v, sc: np.clip(v / sc / 6 + 0.5, 0, 1)
    im = np.stack([e(sx, ks), e(sy, ks), e(h, s), e(-lap, lap.std())], -1)
    Image.fromarray(np.round(im * 255).astype('uint8'), 'RGBA').save(f'{OUT}/water.png', optimize=True)

def blue_noise(n=64, seed=0):
    """Void-and-cluster dither mask, rank order in 0..1."""
    rng = np.random.default_rng(seed); g = np.minimum(np.arange(n), n - np.arange(n)); G = np.exp(-(g[:, None] ** 2 + g[None] ** 2) / (2 * 1.9 ** 2))
    fG = np.fft.fft2(G); N = n * n; ones = N // 10; p = np.zeros(N, bool); p[rng.choice(N, ones, False)] = True; p = p.reshape(n, n)
    en = lambda q: np.real(np.fft.ifft2(np.fft.fft2(q.astype(float)) * fG)); roll = lambda i: np.roll(np.roll(G, i // n, 0), i % n, 1); E = en(p)
    while True:
        a = np.argmax(np.where(p, E, -1e9)); p.flat[a] = False; E -= roll(a); b = np.argmin(np.where(p, 1e9, E)); p.flat[b] = True; E += roll(b)
        if a == b: break
    rank = np.zeros((n, n)); q = p.copy(); Eq = E.copy()
    for r in range(ones - 1, -1, -1): a = np.argmax(np.where(q, Eq, -1e9)); q.flat[a] = False; Eq -= roll(a); rank.flat[a] = r
    for r in range(ones, N): b = np.argmin(np.where(p, 1e9, E)); p.flat[b] = True; E += roll(b); rank.flat[b] = r
    return (rank + 0.5) / N

def shared():
    water_texture()
    b = np.stack([blue_noise(64, s) for s in range(4)], -1)
    Image.fromarray(np.floor(b * 256).clip(0, 255).astype('uint8'), 'RGBA').save(f'{OUT}/bluenoise.png', optimize=True)

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('--only', default=''); a = ap.parse_args(); only = set(filter(None, a.only.split(',')))
    path = f'{ROOT}/src/data/materials.json'; os.makedirs(os.path.dirname(path), exist_ok=True)
    old = {m['name']: m for m in json.load(open(path))} if os.path.exists(path) else {}
    todo = [m for m in MATERIALS if not only or m[0] in only]
    with cf.ProcessPoolExecutor(min(12, os.cpu_count() or 4)) as ex:
        res = dict(ex.map(run, [m[0] for m in todo]))
    old.update(res)
    json.dump([old[m[0]] for m in MATERIALS if m[0] in old], open(path, 'w'), indent=1)
    if not only or 'shared' in only: shared()
    print('materials', len(res))
