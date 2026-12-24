// Paints over a photograph with a loaded brush, from the broad one to the fine one, and lights the ridges that the bristles leave.
// Used by pictures.mjs. Images are Float32Arrays of W * H * 3 with values from 0 to 1.

/** Random numbers that come out the same every time. */
export const dice = (seed) => { let a = seed >>> 0 || 1; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };

/** Blurs `n` channels by running a box three times each way, which is as good as a bell curve. */
export function blur(src, W, H, n, sigma) {
  if (sigma < 0.3) return src.slice();
  const r = Math.max(1, Math.round(sigma * 0.98)); let a = src.slice(), b = new Float32Array(src.length); const w = 1 / (2 * r + 1);
  for (let pass = 0; pass < 3; pass++) for (const [L, M, sl, sm] of [[W, H, n, W * n], [H, W, W * n, n]]) {
    for (let m = 0; m < M; m++) for (let c = 0; c < n; c++) {
      const o = m * sm + c; let sum = a[o] * (r + 1); for (let i = 1; i <= r; i++) sum += a[o + Math.min(i, L - 1) * sl];
      for (let i = 0; i < L; i++) { b[o + i * sl] = sum * w; sum += a[o + Math.min(i + r + 1, L - 1) * sl] - a[o + Math.max(i - r, 0) * sl]; }
    }
    [a, b] = [b, a];
  }
  return a;
}

const light = (p, i) => p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11;

/** Which way the strokes run: along the edges, and in quiet places the way the nearest edges do. */
function currents(src, W, H, sigma) {
  const t = new Float32Array(W * H * 3), s = blur(src, W, H, 3, Math.max(0.8, sigma * 0.3));
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const at = (i, j) => light(s, ((y + j) * W + x + i) * 3), gx = at(1, -1) + 2 * at(1, 0) + at(1, 1) - at(-1, -1) - 2 * at(-1, 0) - at(-1, 1), gy = at(-1, 1) + 2 * at(0, 1) + at(1, 1) - at(-1, -1) - 2 * at(0, -1) - at(1, -1), o = (y * W + x) * 3;
    t[o] = gx * gx; t[o + 1] = gy * gy; t[o + 2] = gx * gy;
  }
  const near = blur(t, W, H, 3, sigma), far = blur(t, W, H, 3, sigma * 5), out = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) { const e = near[i * 3], g = near[i * 3 + 1], f = near[i * 3 + 2], k = 0.12, E = e + far[i * 3] * k, Gg = g + far[i * 3 + 1] * k, F = f + far[i * 3 + 2] * k; out[i] = 0.5 * Math.atan2(2 * F, E - Gg) + Math.PI / 2; }
  return out;
}

/**
 * `brushes`: radii in pixels, broad ones first. `care`: how far a colour may be off before a finer brush goes over it again.
 * `loose`: how much the colours vary from stroke to stroke, `wet`: how thick the paint stands.
 */
export function paint(photo, W, H, { brushes = [34, 17, 9, 5, 3], care = 0.075, loose = 1, wet = 1, seed = 1, reach = 1, ground = [0.42, 0.33, 0.24] } = {}) {
  const rnd = dice(seed), out = new Float32Array(W * H * 3), thick = new Float32Array(W * H), stamp = new Float32Array(W * H), ridge = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) for (let c = 0; c < 3; c++) out[i * 3 + c] = ground[c];
  brushes.forEach((R, layer) => {
    const ref = blur(photo, W, H, 3, R * 0.42), way = currents(photo, W, H, R * 0.9), step = Math.max(2, R * (layer ? 0.95 : 0.8)), spots = [];
    for (let y = step / 2; y < H; y += step) for (let x = step / 2; x < W; x += step) spots.push([x, y, rnd()]);
    spots.sort((a, b) => a[2] - b[2]);
    for (const [cx, cy] of spots) {
      // where in this square the picture is furthest off
      let worst = -1, X = cx, Y = cy, sum = 0, n = 0; const h = step / 2, hop = Math.max(1, Math.round(step / 5));
      for (let y = Math.max(0, Math.round(cy - h)); y < Math.min(H, cy + h); y += hop) for (let x = Math.max(0, Math.round(cx - h)); x < Math.min(W, cx + h); x += hop) { const o = (y * W + x) * 3, d = Math.abs(ref[o] - out[o]) * 0.8 + Math.abs(ref[o + 1] - out[o + 1]) * 1.3 + Math.abs(ref[o + 2] - out[o + 2]) * 0.6; sum += d; n++; if (d > worst) { worst = d; X = x; Y = y; } }
      if (layer && sum / n < care) continue;
      const o0 = (Y * W + X) * 3, tone = 1 + (rnd() - 0.5) * 0.13 * loose, warm = (rnd() - 0.5) * 0.045 * loose, col = [ref[o0] * tone + warm, ref[o0 + 1] * tone, ref[o0 + 2] * tone - warm];
      // it runs along the current, and stops where another colour begins
      const pts = [[X, Y]], most = (layer ? 5 + rnd() * 7 : 6 + rnd() * 8) * reach; let dir = way[Y * W + X] + (rnd() < 0.5 ? Math.PI : 0), x = X, y = Y;
      for (let i = 0; i < most; i++) {
        const k = Math.min(H - 1, Math.max(0, Math.round(y))) * W + Math.min(W - 1, Math.max(0, Math.round(x))); let a = way[k]; if (Math.cos(a - dir) < 0) a += Math.PI; dir += Math.atan2(Math.sin(a - dir), Math.cos(a - dir)) * 0.6;
        x += Math.cos(dir) * R; y += Math.sin(dir) * R; if (x < -R || y < -R || x > W + R || y > H + R) break;
        const q = (Math.min(H - 1, Math.max(0, Math.round(y))) * W + Math.min(W - 1, Math.max(0, Math.round(x)))) * 3;
        if (i > 1) { const to = Math.abs(ref[q] - col[0]) + Math.abs(ref[q + 1] - col[1]) + Math.abs(ref[q + 2] - col[2]), is = Math.abs(ref[q] - out[q]) + Math.abs(ref[q + 1] - out[q + 1]) + Math.abs(ref[q + 2] - out[q + 2]); if (to > is + 0.02 || to > 0.34) break; }
        pts.push([x, y]);
      }
      if (pts.length < 2) pts.push([X + Math.cos(dir) * R * 0.8, Y + Math.sin(dir) * R * 0.8]);
      stroke(pts, R * (0.8 + rnd() * 0.4), col);
    }
    function stroke(p, r, col) {
      const m = Math.max(5, Math.round(r * 1.1)), bristle = Array.from({ length: m + 2 }, () => rnd()), full = 0.55 + 0.45 * rnd(), touched = []; let len = 0; for (let i = 1; i < p.length; i++) len += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
      let gone = 0;
      for (let i = 1; i < p.length; i++) {
        const a = p[i - 1], b = p[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]), steps = Math.max(1, Math.ceil(l / 0.6)), prev = p[i - 2] ?? [2 * a[0] - b[0], 2 * a[1] - b[1]], next = p[i + 1] ?? [2 * b[0] - a[0], 2 * b[1] - a[1]];
        for (let s = 0; s < steps; s++) {
          const u = s / steps, tx = (1 - u) * (b[0] - prev[0]) + u * (next[0] - a[0]), ty = (1 - u) * (b[1] - prev[1]) + u * (next[1] - a[1]), tl = Math.hypot(tx, ty) || 1, nx = -ty / tl, ny = tx / tl;
          // a smooth curve through the points
          const u2 = u * u, u3 = u2 * u, w0 = -0.5 * u3 + u2 - 0.5 * u, w1 = 1.5 * u3 - 2.5 * u2 + 1, w2 = -1.5 * u3 + 2 * u2 + 0.5 * u, w3 = 0.5 * u3 - 0.5 * u2, mx = prev[0] * w0 + a[0] * w1 + b[0] * w2 + next[0] * w3, my = prev[1] * w0 + a[1] * w1 + b[1] * w2 + next[1] * w3;
          const along = (gone + l * u) / len, end = Math.min(1, Math.min(along * len, (1 - along) * len + r * 0.35) / r), half = r * Math.sqrt(Math.max(0, 1 - (1 - end) ** 2));
          for (let v = -half; v <= half; v += 0.6) {
            const px = Math.round(mx + nx * v), py = Math.round(my + ny * v); if (px < 0 || py < 0 || px >= W || py >= H) continue;
            const f = (v / r * 0.5 + 0.5) * m, k = Math.floor(f), g = f - k, hair = bristle[k] * (1 - g) + bristle[k + 1] * g, edge = Math.min(1, (half - Math.abs(v)) / 1.1 + 0.35), dry = Math.min(1, Math.max(0, (full + hair * 0.9 - along * 0.75) * 2.2)), al = edge * (0.35 + 0.65 * dry), q = py * W + px;
            if (!stamp[q]) touched.push(q); if (al > stamp[q]) { stamp[q] = al; ridge[q] = hair * (0.6 + 0.4 * Math.min(1, along * 4)) + (Math.abs(v) > half * 0.78 ? 0.25 : 0); }
          }
        }
        gone += l;
      }
      for (const q of touched) { const a = stamp[q] * 0.96, k = 1 + (ridge[q] - 0.5) * 0.10 * loose, o = q * 3; for (let c = 0; c < 3; c++) out[o + c] += (col[c] * k - out[o + c]) * a; thick[q] += (ridge[q] * Math.min(1, r / 9) + 0.2 - thick[q]) * a; stamp[q] = 0; }
    }
  });
  // the light comes from the upper left and catches the ridges
  const relief = blur(thick, W, H, 1, 0.8), done = new Float32Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, dx = relief[y * W + Math.min(W - 1, x + 1)] - relief[y * W + Math.max(0, x - 1)], dy = relief[Math.min(H - 1, y + 1) * W + x] - relief[Math.max(0, y - 1) * W + x], s = Math.max(-0.5, Math.min(0.6, (dx * 0.6 + dy * 0.8) * 0.55 * wet)), l = light(out, i * 3);
    for (let c = 0; c < 3; c++) done[i * 3 + c] = Math.min(1, Math.max(0, out[i * 3 + c] * (1 + s) + Math.max(0, s) * 0.05 * (1 - l)));
  }
  return done;
}

/** Richer colours and a clear order of light and dark, as painters make them: `rich` 1 = as they were, `lift` opens the shadows, `warm` leans light places to yellow and dark ones to blue. */
export function mixColours(p, { rich = 1.25, lift = 0, contrast = 1.08, warm = 0.02, tint } = {}) {
  const out = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3) {
    const l0 = light(p, i), l1 = Math.min(1, Math.max(0, (l0 ** (1 / (1 + lift)) - 0.45) * contrast + 0.45)), k = l0 > 1e-4 ? l1 / l0 : 1, lean = (l1 - 0.42) * warm * 2;
    for (let c = 0; c < 3; c++) { let v = l1 + (p[i + c] * k - l1) * rich; v += (c === 0 ? lean : c === 2 ? -lean : lean * 0.3); if (tint) v += (tint[c] - v) * tint[3]; out[i + c] = Math.min(1, Math.max(0, v)); }
  }
  return out;
}
