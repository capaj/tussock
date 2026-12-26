"""A Meta Quest 3 for the opening of the film, built from distance functions. Millimetres; x to the right as seen from the front, y up, the front looks to +z.
   python quest.py <out.glb> [--fine]"""
import json, struct, sys
import numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import map_coordinates
from skimage.measure import marching_cubes
import fast_simplification

FINE = '--fine' in sys.argv
R = 150.0                                  # the front is bent round the face
bend = lambda x: x * x / (2 * R)
smin = lambda a, b, k: np.minimum(a, b) - np.maximum(k - np.abs(a - b), 0) ** 2 / (4 * k)
smax = lambda a, b, k: -smin(-a, -b, k)


def edge(p, q, r):
    """Where two walls meet, with a round edge of radius r."""
    a, b = p + r, q + r
    return np.minimum(np.maximum(a, b), 0) + np.hypot(np.maximum(a, 0), np.maximum(b, 0)) - r


class Outline:
    """Signed distance to the outline of the visor: wide, flat on top, a little narrower below."""
    def __init__(self, w=92.0, top=49.0, low=49.0, nt=2.75, nb=2.45, mid=3.0, step=0.4):
        t = np.linspace(0, 2 * np.pi, 6000, endpoint=False)
        c, s = np.cos(t), np.sin(t)
        n = np.where(s >= 0, nt, nb)
        k = (np.abs(c) ** n + np.abs(s) ** n) ** (-1 / n)
        x, y = w * k * c, np.where(s >= 0, top - mid, low + mid) * k * s + mid
        P = np.stack([x, y], 1)
        self.lo, self.step = np.array([-125.0, -85.0]), step
        gx, gy = np.arange(-125, 125.01, step), np.arange(-85, 85.01, step)
        G = np.stack(np.meshgrid(gx, gy, indexing='ij'), -1).reshape(-1, 2)
        i = cKDTree(P).query(G)[1]
        best, sign = np.full(len(G), 1e9), np.ones(len(G))
        for a, b in ((i - 1, i), (i, (i + 1) % len(P))):
            A, E = P[a], P[b] - P[a]
            u = np.clip(((G - A) * E).sum(1) / (E * E).sum(1), 0, 1)
            D = G - A - E * u[:, None]
            d = np.hypot(D[:, 0], D[:, 1])
            side = np.sign(E[:, 1] * D[:, 0] - E[:, 0] * D[:, 1])
            near = d < best
            best, sign = np.where(near, d, best), np.where(near, side, sign)
        self.f = (best * sign).reshape(len(gx), len(gy)).astype(np.float32)

    def __call__(self, x, y):
        x, y = np.broadcast_arrays(x, y)
        return map_coordinates(self.f, [(x - self.lo[0]) / self.step, (y - self.lo[1]) / self.step], order=1, mode='nearest')


O = Outline()
pill = lambda x, y, a, r: np.hypot(x, np.maximum(np.abs(y) - a, 0)) - r
PILLS = [-37.0, 0.0, 37.0]
PY = -20.5
front = lambda x, y: bend(x) + y * y / 900.0  # how far behind its foremost point the front lies here


def shell(x, y, z):
    d2, zb = O(x, y), z + front(x, y)
    d = np.maximum(edge(d2, zb, 15.0), edge(d2, -33.0 - zb, 2.5))
    d = d + 0.85 * np.exp(-((d2 + 7.0) / 0.55) ** 2)                          # the line round the panel; a soft one does not flicker
    for px in PILLS:
        zt = -front(px, PY) + 2.0
        p = pill(x - px, y - PY, 7.2, 7.5)
        d = smin(d, np.maximum(edge(p, z - zt, 1.5), zt - 14 - z), 2.6)
        d = np.maximum(d, -np.maximum(pill(x - px, y - PY, 7.2, 5.6), zt - 1.3 - z))
    for s in (-1, 1):                                                         # seats of the cameras in the lower corners
        q = (x - s * CAM[0]) ** 2 + (y - CAM[1]) ** 2 + (z - CAM[2]) ** 2
        d = smax(d, 5.6 - np.sqrt(q), 0.6)
    return d


def surface(f, p, n, far=60.0):
    """Walks from p along n until the surface."""
    p, n = np.array(p, float), np.array(n, float) / np.linalg.norm(n)
    for _ in range(80):
        d = float(f(*[np.array([c]) for c in p])[0])
        p += n * -d * 0.8 if d < 0 else -n * d * 0.8
    return p


CAM = (0, 1e6, 0)
CAM = surface(shell, (50, -12, -38), (0.84, -0.52, 0.10))

nose = lambda x, y, k=1.0: y - k * 21 * np.exp(-(x / 17.0) ** 2) * np.clip(-y / 26.0, 0, 1)
zbent = lambda x, z: z + bend(x)
PLATE, LENS, IPD = -53.0, -63.0, 32.0


def body(x, y, z):
    zb = zbent(x, z)
    t = np.clip((-32 - zb) / 44, 0, 1)
    d2 = O(x, nose(x, y, t))
    d = np.maximum(edge(d2 + 3.2 + 4.5 * t * t, -76 - zb, 1.5), zb + 26)
    d = np.maximum(d, -np.maximum(np.abs(zb + 71.0) - 0.5, -d - 0.9))          # seam before the cushion
    return smax(d, -np.maximum(d2 + 17 + 3 * t, z - PLATE), 3.0)


def cushion(x, y, z):
    d2, zb = O(x, nose(x, y)), zbent(x, z)
    a, b = np.abs(d2 + 11.5) - 8.6, np.abs(zb + 82.5) - 10.5
    d = edge(a, b, 7.6)
    k = 2 * np.pi / 2.3                                                       # knitted
    return d + 0.05 * np.sin(k * (x + y * 0.5)) * np.sin(k * (y - x * 0.5)) * np.cos(k * z)


def barrels(x, y, z):
    d = np.full(np.broadcast(x, y, z).shape, 1e9)
    for s in (-1, 1):
        r = np.hypot(x - s * IPD, y - 1)
        ring = np.maximum(edge(r - 25.5 - (z - LENS) * 0.25, LENS - 3.5 - z, 2.2), z - PLATE - 1)
        ring = np.maximum(ring, -np.maximum(r - 21.6 - np.maximum(LENS - z, 0) * 0.45, z - LENS - 2.5))
        d = np.minimum(d, ring)
    return d


def solid(f, lo, hi, h, keep, name, smooth=None):
    """The surface of a distance function as triangles with exact normals."""
    lo, hi = np.array(lo, float), np.array(hi, float)
    ax = [np.arange(a, b + h, h) for a, b in zip(lo, hi)]
    v = np.empty([len(a) for a in ax], np.float32)
    for i in range(0, len(ax[0]), 24):
        X, Y, Z = np.meshgrid(ax[0][i:i + 24], ax[1], ax[2], indexing='ij', sparse=True)
        v[i:i + 24] = f(X, Y, Z)
    p, t, _, _ = marching_cubes(v, 0.0, spacing=(h, h, h))
    p = p + lo
    if keep and len(t) > keep:
        p, t = fast_simplification.simplify(p.astype(np.float32), t.astype(np.int32), target_reduction=1 - keep / len(t), agg=2)
    p, e = np.asarray(p, float), 0.12
    for _ in range(2):                                                        # back onto the true surface
        n = grad(f, p, e); L = np.linalg.norm(n, axis=1, keepdims=True); L[L < 1e-6] = 1
        p = p - np.clip(f(*p.T), -h, h)[:, None] * n / L ** 2
    n = grad(smooth or f, p, e); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
    a, b, c = p[t[:, 0]], p[t[:, 1]], p[t[:, 2]]
    turned = (np.cross(b - a, c - a) * (n[t[:, 0]] + n[t[:, 1]] + n[t[:, 2]])).sum(1) < 0
    t = np.where(turned[:, None], t[:, ::-1], t)
    print(f'{name}: {len(p)} points, {len(t)} triangles')
    return name, p, n, None, t


def grad(f, p, e):
    x, y, z = p.T
    return np.stack([f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)], 1) / (2 * e)


def sheet(P, UV, name, closed=False):
    """A surface from a grid of points; normals from its neighbours."""
    U, V = P.shape[:2]
    n = np.cross(np.gradient(P, axis=1), np.gradient(P, axis=0))
    n /= np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-9)
    i = np.arange(U * V).reshape(U, V)
    a, b, c, d = i[:-1, :-1].ravel(), i[1:, :-1].ravel(), i[1:, 1:].ravel(), i[:-1, 1:].ravel()
    t = np.concatenate([np.stack([a, c, b], 1), np.stack([a, d, c], 1)])
    print(f'{name}: {U * V} points, {len(t)} triangles')
    return name, P.reshape(-1, 3), n.reshape(-1, 3), UV.reshape(-1, 2), t


def ribbon(path, wide, width, thick, name, rib=0.0, pitch=1.5, slant=1.0):
    """A woven band along a path. `wide`: the direction of its width at every point of the path."""
    path, wide = np.array(path, float), np.array(wide, float)
    from scipy.interpolate import CubicSpline
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(path, axis=0), axis=1))]
    step = 0.45 if FINE else 0.8
    u = np.arange(0, s[-1], step)
    C, W = CubicSpline(s, path)(u), CubicSpline(s, wide)(u)
    T = np.gradient(C, axis=0); T /= np.linalg.norm(T, axis=1, keepdims=True)
    W -= (W * T).sum(1, keepdims=True) * T; W /= np.linalg.norm(W, axis=1, keepdims=True)
    N = np.cross(T, W)
    r = thick / 2
    across = np.arange(-width / 2 + r, width / 2 - r + step, step)
    a = np.linspace(np.pi / 2, -np.pi / 2, 7)[1:-1]
    v = np.r_[across, width / 2 - r + r * np.cos(a), across[::-1], -width / 2 + r - r * np.cos(a)]
    h = np.r_[np.full(len(across), r), r * np.sin(a), np.full(len(across), -r), -r * np.sin(a)]
    v, h = np.r_[v, v[0]], np.r_[h, h[0]]
    flat = np.abs(h) > r * 0.99
    U, V = np.meshgrid(u, v, indexing='ij')
    H = h[None] + np.where(flat, np.sign(h), 0)[None] * rib * np.abs(np.sin(np.pi * (U * slant + V) / pitch))
    P = C[:, None] + W[:, None] * V[..., None] + N[:, None] * H[..., None]
    return sheet(P, np.stack([U / 100, V / 100], -1), name)


def arm(s):
    """The stiff part of the strap: a white plate, and on it a ribbed cushion of cloth."""
    from numpy.linalg import norm
    pivot = np.array([s * 94.2, 9.0, -45.0])
    a = np.array([-s * 0.17, np.sin(np.radians(27)), -np.cos(np.radians(27))]); a /= norm(a)
    n = np.array([s * 1.0, 0.03, 0.20]); n -= a * (n @ a); n /= norm(n)
    b = np.cross(n, a)
    M = np.stack([a, b, n])
    L = 112.0

    def flat(x, y, z):
        q = [M[i, 0] * (x - pivot[0]) + M[i, 1] * (y - pivot[1]) + M[i, 2] * (z - pivot[2]) for i in range(3)]
        u = np.clip(q[0], 0, L)
        return np.hypot(q[0] - u, q[1]) - (17.0 - 2.4 * u / L), q

    def plate(x, y, z):
        d, q = flat(x, y, z)
        return np.maximum(edge(d, q[2] - 2.6, 0.7), -7 - q[2])

    def cloth(x, y, z, ribs=0.05):
        d, q = flat(x, y, z)
        e = edge(d + 0.5, q[2] - 8.0, 3.2)
        e = np.maximum(e, 3.0 - q[2]) - ribs * np.clip((-3.5 - d) / 3, 0, 1) * np.cos(2 * np.pi * (q[1] + 0.05 * q[0]) / 1.45)
        r = np.hypot(q[0], q[1])
        return np.maximum(e, 4.8 - r)

    def ring(x, y, z):
        _, q = flat(x, y, z)
        r = np.hypot(q[0], q[1])
        return np.maximum(edge(r - 4.7, q[2] - 7.9, 0.7), np.maximum(-r + 2.7, 2 - q[2]))
    ends = np.array([pivot - a * 20, pivot + a * (L + 20)])
    lo, hi = ends.min(0) - [14, 20, 14], ends.max(0) + [14, 20, 14]
    tag = 'R' if s > 0 else 'L'
    h = 0.32 if FINE else 0.55
    out = [solid(plate, lo, hi, 0.6, 30000, f'plate{tag}'), solid(cloth, lo, hi, h, 420000 if FINE else 160000, f'cloth{tag}'), solid(ring, pivot - 12, pivot + 12, 0.25, 9000, f'ring{tag}')]
    hole = disc(pivot + n * 3.6, n, 2.9, f'hole{tag}')
    return out + [hole], pivot + a * (L - 14) + n * 5.2, a, n, b


def disc(c, n, r, name, bulge=0.0, rings=2, around=48, up=(0, 1, 0)):
    n = np.array(n, float) / np.linalg.norm(n)
    x = np.cross(up, n); x /= np.linalg.norm(x); y = np.cross(n, x)
    q, t = np.linspace(0, 1, rings + 1), np.linspace(0, 2 * np.pi, around + 1)
    Q, T = np.meshgrid(q, t, indexing='ij')
    P = np.array(c) + r * Q[..., None] * (np.cos(T)[..., None] * x + np.sin(T)[..., None] * y) + (bulge * (1 - Q ** 2))[..., None] * n
    N = n + (2 * bulge / r * Q)[..., None] * (np.cos(T)[..., None] * x + np.sin(T)[..., None] * y)
    N /= np.linalg.norm(N, axis=2, keepdims=True)
    name, p, _, uv, tri = sheet(P, np.stack([0.5 + 0.5 * Q * np.cos(T), 0.5 - 0.5 * Q * np.sin(T)], -1), name)
    N = N.reshape(-1, 3)
    a, b, d = p[tri[:, 0]], p[tri[:, 1]], p[tri[:, 2]]
    area = np.cross(b - a, d - a)
    tri = tri[np.linalg.norm(area, axis=1) > 1e-9]; area = area[np.linalg.norm(area, axis=1) > 1e-9]
    if (area @ n).mean() < 0: tri = tri[:, ::-1]
    return name, p, N, uv, tri


def glb(parts, out, places=None):
    """A small glTF binary with one mesh per part."""
    J = {'asset': {'version': '2.0', 'generator': 'quest.py'}, 'scene': 0, 'scenes': [{'nodes': []}], 'nodes': [], 'meshes': [], 'accessors': [], 'bufferViews': [], 'materials': [], 'buffers': []}
    blob = bytearray()

    def put(a, kind, target, comp):
        while len(blob) % 4: blob.append(0)
        J['bufferViews'].append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': a.nbytes, 'target': target})
        blob.extend(a.tobytes())
        acc = {'bufferView': len(J['bufferViews']) - 1, 'componentType': comp, 'count': len(a) if kind != 'SCALAR' else a.size, 'type': kind}
        if kind == 'VEC3': acc |= {'min': a.min(0).tolist(), 'max': a.max(0).tolist()}
        J['accessors'].append(acc)
        return len(J['accessors']) - 1
    for name, p, n, uv, t in parts:
        at = {'POSITION': put((p / 100).astype('<f4'), 'VEC3', 34962, 5126), 'NORMAL': put(n.astype('<f4'), 'VEC3', 34962, 5126)}  # one unit is ten centimetres
        if uv is not None: at['TEXCOORD_0'] = put(uv.astype('<f4'), 'VEC2', 34962, 5126)
        J['materials'].append({'name': name, 'pbrMetallicRoughness': {'baseColorFactor': [0.8, 0.8, 0.8, 1], 'metallicFactor': 0, 'roughnessFactor': 0.6}})
        J['meshes'].append({'name': name, 'primitives': [{'attributes': at, 'indices': put(t.astype('<u4').ravel(), 'SCALAR', 34963, 5125), 'material': len(J['materials']) - 1}]})
        J['nodes'].append({'name': name, 'mesh': len(J['meshes']) - 1} | ({'translation': [float(c) for c in places[len(J['nodes'])]]} if places else {})); J['scenes'][0]['nodes'].append(len(J['nodes']) - 1)
    while len(blob) % 4: blob.append(0)
    J['buffers'].append({'byteLength': len(blob)})
    j = json.dumps(J, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
    with open(out, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(j) + len(blob)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(blob), b'BIN\0') + blob)
    print(out, f'{(28 + len(j) + len(blob)) / 1e6:.1f} MB')


def main():
    h = 0.36 if FINE else 0.7
    parts = [solid(shell, (-98, -54, -66), (98, 54, 5), h, 500000 if FINE else 160000, 'shell'),
             solid(body, (-94, -52, -110), (94, 52, -22), 0.6 if FINE else 1.0, 160000 if FINE else 70000, 'body'),
             solid(cushion, (-94, -52, -124), (94, 52, -66), 0.42 if FINE else 0.8, 500000 if FINE else 160000, 'cushion'),
             solid(barrels, (-64, -32, -72), (64, 32, -50), 0.4 if FINE else 0.7, 120000 if FINE else 60000, 'barrels')]
    for i, px in enumerate(PILLS):                                            # black glass, and what is behind it
        zt = -front(px, PY) + 2.0 - 0.75
        f = lambda x, y, z, px=px, zt=zt: np.maximum(edge(pill(x - px, y - PY, 7.2, 5.55), z - zt, 0.5), zt - 2 - z)
        parts.append(solid(f, (px - 7, PY - 14, zt - 3), (px + 7, PY + 14, zt + 1), 0.22, 12000, f'glass{i}'))
        for j, dy in enumerate((6.6, -6.6) if px else (-1.5,)):
            c = np.array([px, PY + dy, zt])
            g = lambda x, y, z, c=c, r=(3.7 if px else 2.6): np.maximum(np.abs(np.hypot(x - c[0], y - c[1]) - r) - 0.35, np.abs(z - c[2]) - 0.14)
            parts.append(solid(g, c - 5, c + 5, 0.16, 8000, f'eyering{i}{j}'))
            parts.append(disc(c + [0, 0, 0.05], (0, 0, 1), 1.9 if px else 1.5, f'eye{i}{j}', bulge=0.7, rings=8))
    for s in (-1, 1):
        c = np.array([s * CAM[0], CAM[1], CAM[2]]); n = grad(lambda x, y, z: O(x, y) + 0 * z, c[None], 0.5)[0] * 0.85 + np.array([0, 0, 0.45])
        n /= np.linalg.norm(n)
        parts.append(disc(c - n * 2.2, n, 4.9, f'side{"R" if s > 0 else "L"}', bulge=1.7, rings=8))
        parts.append(disc((s * IPD, 1, LENS + 0.6), (0, 0, -1), 21.9, f'lens{"R" if s > 0 else "L"}', bulge=2.6, rings=24, around=96))
    ends = {}
    for s in (-1, 1):
        more, *ends[s] = arm(s)
        parts += more
    (pr, ar, nr, br), (pl, al, nl, bl) = ends[1], ends[-1]
    up = np.array([0, 1.0, 0.25])
    back = [pr, pr + ar * 24, (84, 78, -182), (58, 87, -218), (22, 90, -235), (-22, 90, -235), (-58, 87, -218), (-84, 78, -182), pl + al * 24, pl]
    wide = [br * np.sign(br[1]), br * np.sign(br[1]), up, up, up, up, up, up, bl * np.sign(bl[1]), bl * np.sign(bl[1])]
    parts.append(ribbon(back, wide, 28.0, 1.7, 'band', rib=0.06, pitch=1.5, slant=0.0))
    top = [(0, 43, -21), (0, 62, -25), (0, 92, -46), (0, 113, -88), (0, 119, -135), (0, 112, -180), (0, 98, -216), (0, 78, -240)]
    parts.append(ribbon(top, [(1.0, 0, 0)] * len(top), 27.0, 1.7, 'topband', rib=0.06, pitch=1.5, slant=1.0))
    tris = sum(len(p[4]) for p in parts)
    lo, hi = np.min([p[1].min(0) for p in parts], 0), np.max([p[1].max(0) for p in parts], 0)
    print(f'{len(parts)} parts, {tris} triangles, from {lo.round(1)} to {hi.round(1)}, side camera at {np.round(CAM, 1)}')
    glb(parts, sys.argv[1])


main()
