"""The question of the opening as standing letters, one mesh per word.  python letters.py <font.ttf> <weight> <out.glb> "line|line|line" """
import sys
import numpy as np, uharfbuzz as hb
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
from shapely.geometry import Polygon
from shapely.ops import unary_union
import mapbox_earcut as earcut, io
sys.argv, args = [sys.argv[0], '--'], sys.argv[1:]
import importlib.util
spec = importlib.util.spec_from_file_location('quest', 'quest.py'); src = open('quest.py').read().replace('\nmain()\n', '\n'); quest = {}; exec(compile(src, 'quest.py', 'exec'), quest)
font, weight, out, text = args[0], float(args[1]), args[2], args[3]
SIZE, LEAD, DEEP = 0.62, 0.86, 0.07      # scene units of ten centimetres
f = instantiateVariableFont(TTFont(font), {'wght': weight}); b = io.BytesIO(); f.save(b)
face = hb.Face(b.getvalue()); shaper = hb.Font(face); em, glyphs, order = f['head'].unitsPerEm, f.getGlyphSet(), f.getGlyphOrder()

def outline(name):
    pen = DecomposingRecordingPen(glyphs); glyphs[name].draw(pen); rings, cur = [], []
    def curve(*p):
        t = np.linspace(0, 1, 15)[1:, None]
        return list((1 - t) ** 2 * p[0] + 2 * t * (1 - t) * p[1] + t * t * p[2]) if len(p) == 3 else list((1 - t) ** 3 * p[0] + 3 * t * (1 - t) ** 2 * p[1] + 3 * t * t * (1 - t) * p[2] + t ** 3 * p[3])
    for op, a in pen.value:
        a = [np.array(x, float) for x in a if x is not None]
        if op == 'moveTo': cur = [a[0]]
        elif op == 'lineTo': cur.append(a[0])
        elif op == 'curveTo': cur += curve(cur[-1], *a)
        elif op == 'qCurveTo':
            pts = a[:-1]
            for i, q in enumerate(pts):
                end = a[-1] if i == len(pts) - 1 else (q + pts[i + 1]) / 2
                cur += curve(cur[-1], q, end)
        elif op in ('closePath', 'endPath') and len(cur) > 2: rings.append(np.array(cur)); cur = []
    area = lambda r: 0.5 * np.sum(r[:, 0] * np.roll(r[:, 1], -1) - np.roll(r[:, 0], -1) * r[:, 1])
    solid = unary_union([Polygon(r).buffer(0) for r in rings if area(r) < 0]) if rings else Polygon()
    for r in rings:
        if area(r) > 0: solid = solid.difference(Polygon(r).buffer(0))
    return solid

def standing(shape, name):
    P, N, T = [], [], []
    def add(p, n, t): T.append(np.array(t) + sum(len(x) for x in P)); P.append(np.array(p)); N.append(np.array(n))
    for g in getattr(shape, 'geoms', [shape]):
        rings = [np.array(g.exterior.coords)[:-1]] + [np.array(r.coords)[:-1] for r in g.interiors]
        flat = np.concatenate(rings); tri = earcut.triangulate_float64(flat, np.cumsum([len(r) for r in rings]).astype(np.uint32)).reshape(-1, 3)
        a, b, c = (flat[tri[:, i]] for i in range(3)); s = (b - a)[:, 0] * (c - a)[:, 1] - (b - a)[:, 1] * (c - a)[:, 0]; tri = np.where((s < 0)[:, None], tri[:, ::-1], tri)
        n = len(flat)
        add(np.c_[flat, np.full(n, DEEP / 2)], np.tile([0, 0, 1.0], (n, 1)), tri)
        add(np.c_[flat, np.full(n, -DEEP / 2)], np.tile([0, 0, -1.0], (n, 1)), tri[:, ::-1])
        for k, r in enumerate(rings):
            q = np.roll(r, -1, 0); d = q - r; o = np.stack([d[:, 1], -d[:, 0]], 1); L = np.linalg.norm(o, axis=1); keep = L > 1e-9; r, q, o = r[keep], q[keep], o[keep] / L[keep, None]
            ccw = np.sum(r[:, 0] * np.roll(r[:, 1], -1) - np.roll(r[:, 0], -1) * r[:, 1]) > 0
            if ccw != (k == 0): o = -o
            m = len(r); z = np.full(m, DEEP / 2); p = np.concatenate([np.c_[r, z], np.c_[q, z], np.c_[q, -z], np.c_[r, -z]]); nn = np.tile(np.c_[o, np.zeros(m)], (4, 1)); i = np.arange(m)
            t = np.concatenate([np.stack([i, i + 3 * m, i + 2 * m], 1), np.stack([i, i + 2 * m, i + m], 1)])
            if ccw != (k == 0): t = t[:, ::-1]
            add(p, nn, t)
    return name, np.concatenate(P) * 100, np.concatenate(N), None, np.concatenate(T)

from shapely.affinity import affine_transform
parts, places, lines = [], [], text.split('|')
for row, line in enumerate(lines):
    buf = hb.Buffer(); buf.add_str(line); buf.guess_segment_properties(); hb.shape(shaper, buf, {'kern': True, 'liga': False})
    k, x, word, words = SIZE / em, 0.0, [], []
    width = sum(p.x_advance for p in buf.glyph_positions) * k
    for info, p in zip(buf.glyph_infos, buf.glyph_positions):
        if line[info.cluster] == ' ': words.append(word); word = []
        else:
            word.append(affine_transform(outline(order[info.codepoint]), [k, 0, 0, k, x + p.x_offset * k - width / 2, (len(lines) - 1 - row) * LEAD]))
        x += p.x_advance * k
    words.append(word)
    print(f'{line!r}: {width:.2f} wide')
    for w in words:
        shape = unary_union([g for g in w if not g.is_empty]); x0, y0, x1, y1 = shape.bounds; c = ((x0 + x1) / 2, (len(lines) - 1 - row) * LEAD + 0.2)
        places.append([c[0], c[1], 0.0]); parts.append(standing(affine_transform(shape, [1, 0, 0, 1, -c[0], -c[1]]), f'word{len(parts):02d}'))
quest['glb'](parts, out, places)
