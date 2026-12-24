// The pictures that nobody painted from nature: a map, prints and posters. Used by pictures.mjs.
import sharp from 'sharp';
import { homesteadAt } from '../src/world/gen/structures.ts';
import { Biome, SEA, Terrain, newColumn } from '../src/world/gen/terrain.ts';
import { blur, dice } from './painter.mjs';

const f = (v) => v.toFixed(1), path = (pts, close = false) => `M${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L')}${close ? 'Z' : ''}`;

/** Drawn at S by S, with the grain of paper or cloth over it. */
async function print(S, body, { grain = 0.035, back = '#efe6d2', seed = 1 } = {}) {
  const raw = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${S}" height="${S}" viewBox="0 0 1000 1000"><rect width="1000" height="1000" fill="${back}"/>${body}</svg>`)).removeAlpha().raw().toBuffer();
  const rnd = dice(seed), n = new Float32Array(S * S).map(() => rnd() - 0.5), fine = blur(n, S, S, 1, 0.8), broad = blur(n, S, S, 1, 24);
  for (let i = 0; i < S * S; i++) { const k = 1 + fine[i] * grain * 3 + broad[i] * grain * 40; for (let c = 0; c < 3; c++) raw[i * 3 + c] = Math.min(255, Math.max(0, raw[i * 3 + c] * k)); }
  return raw;
}

/** A piece of the world in ink and wash. */
async function map(S) {
  const t = new Terrain(7), c = newColumn(), N = 250, wide = 1500, X0 = -1330, Z0 = -1000, k = wide / N, H = new Float32Array(N * N), B = new Uint8Array(N * N), T = new Float32Array(N * N), px = 1000 / N, rnd = dice(41);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { t.sample(X0 + i * k, Z0 + j * k, c); H[j * N + i] = c.h; B[j * N + i] = c.biome; T[j * N + i] = c.forest; }
  // how far every place is from the shore, in pixels of the drawing
  const far = new Float32Array(N * N).fill(99), wet = (i) => H[i] < SEA;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const o = j * N + i; if ((i + 1 < N && wet(o) !== wet(o + 1)) || (j + 1 < N && wet(o) !== wet(o + N))) far[o] = 0; }
  for (const back of [false, true]) for (let q = 0; q < N * N; q++) { const o = back ? N * N - 1 - q : q, i = o % N, j = (o / N) | 0, s = back ? 1 : -1; for (const [a, b, d] of [[s, 0, 1], [0, s, 1], [s, s, 1.41], [-s, s, 1.41]]) if (i + a >= 0 && i + a < N && j + b >= 0 && j + b < N) far[o] = Math.min(far[o], far[o + a + b * N] + d); }
  const line = (field, level, inside) => { // walks through the squares between the samples
    let d = ''; for (let j = 0; j + 1 < N; j++) for (let i = 0; i + 1 < N; i++) { const o = j * N + i, v = [field[o], field[o + 1], field[o + N + 1], field[o + N]].map((q) => q - level); if (inside && !inside(o)) continue; const p = []; for (const [a, b, x0, y0, x1, y1] of [[0, 1, 0, 0, 1, 0], [1, 2, 1, 0, 1, 1], [2, 3, 1, 1, 0, 1], [3, 0, 0, 1, 0, 0]]) if (v[a] < 0 !== v[b] < 0) { const u = v[a] / (v[a] - v[b]); p.push([(i + x0 + (x1 - x0) * u) * px, (j + y0 + (y1 - y0) * u) * px]); } for (let q = 0; q + 1 < p.length; q += 2) d += path([p[q], p[q + 1]]); }
    return d;
  };
  let out = '';
  for (let j = 0; j < N; j++) { let from = -1; for (let i = 0; i <= N; i++) { const w = i < N && wet(j * N + i); if (w && from < 0) from = i; if (!w && from >= 0) { out += `<rect x="${f(from * px)}" y="${f(j * px)}" width="${f((i - from) * px)}" height="${f(px + 0.4)}" fill="#a9bfb4" opacity=".75"/>`; from = -1; } } }
  out += [3, 6, 10].map((d, i) => `<path d="${line(far, d, wet)}" stroke="#4f6a68" stroke-width="1.6" fill="none" opacity="${0.55 - i * 0.15}"/>`).join('');
  for (const h of [84, 100, 118, 138]) out += `<path d="${line(H, h)}" stroke="#8a6a3f" stroke-width="1.1" fill="none" opacity=".4"/>`;
  out += `<path d="${line(H, SEA)}" stroke="#3b2a18" stroke-width="3.6" fill="none" stroke-linecap="round"/>`;
  const marks = [], free = (x, y, r) => x > 52 && y > 58 && x < 948 && y < 948 && !(x > 700 && y > 700) && marks.every((m) => Math.hypot(m[0] - x, m[1] - y) > m[2] + r) && marks.push([x, y, r]), homes = [];
  for (let i = -8; i <= 4; i++) for (let j = -7; j <= 4; j++) { const h = homesteadAt(t, i, j); if (h) { const x = ((h.x - X0) / wide) * 1000, y = ((h.z - Z0) / wide) * 1000; if (free(x, y, 17)) homes.push([x, y]); } }
  const at = (x, y) => Math.min(N - 1, (y / px) | 0) * N + Math.min(N - 1, (x / px) | 0);
  const places = Array.from({ length: 5200 }, () => { const x = 40 + rnd() * 920, y = 40 + rnd() * 920; return [x, y, at(x, y)]; }), signs = [];
  for (const [x, y, o] of [...places].sort((a, b) => H[b[2]] - H[a[2]])) if (H[o] > 112 && free(x, y, 15)) { const s = 15 + (H[o] - 112) * 0.24 + rnd() * 5; signs.push([y, `<path d="${path([[x - s, y + s * 0.5], [x - s * 0.35, y - s * 0.55], [x - s * 0.1, y - s * 0.95], [x + s * 0.3, y - s * 0.35], [x + s, y + s * 0.5]])}" fill="#e3cf9f" stroke="#3b2a18" stroke-width="2.6" stroke-linejoin="round"/><path d="${[0.15, 0.4, 0.65].map((u) => path([[x - s * 0.1 + s * u * 0.85, y - s * 0.8 + s * u * 1.1], [x - s * 0.02 + s * u * 0.35, y + s * 0.42]])).join('')}" stroke="#3b2a18" stroke-width="1.6" fill="none" opacity=".75"/>`]); }
  for (const [x, y, o] of places) { if (wet(o) || H[o] > 112) continue; if (T[o] > 0.35 && free(x, y, 8.5)) signs.push([y, B[o] === Biome.Taiga ? `<path d="${path([[x - 6, y + 5], [x, y - 11], [x + 6, y + 5]], true)}" fill="#7f8a5a" stroke="#3b2a18" stroke-width="1.8"/><path d="${path([[x, y + 5], [x, y + 9]])}" stroke="#3b2a18" stroke-width="2"/>` : `<circle cx="${f(x)}" cy="${f(y - 3)}" r="6.4" fill="${B[o] === Biome.Maple ? '#b9683a' : B[o] === Biome.Blossom ? '#c98f8a' : '#8f9a5c'}" stroke="#3b2a18" stroke-width="1.8"/><path d="${path([[x, y + 3], [x, y + 9]])}" stroke="#3b2a18" stroke-width="2"/>`]); else if ((B[o] === Biome.Dunes || B[o] === Biome.Canyon) && free(x, y, 9)) signs.push([y, `<path d="M${f(x - 7)} ${f(y)}q3.5 -6 7 0q3.5 -6 7 0" stroke="#a0713a" stroke-width="1.8" fill="none"/>`]); else if (B[o] === Biome.Marsh && free(x, y, 8)) signs.push([y, `<path d="${path([[x - 4, y + 5], [x - 6, y - 5]])}${path([[x, y + 5], [x, y - 8]])}${path([[x + 4, y + 5], [x + 6, y - 5]])}" stroke="#4f6a48" stroke-width="1.8"/>`]); }
  for (const [x, y] of homes) signs.push([y, `<path d="${path([[x - 8, y + 8], [x - 8, y - 2], [x + 8, y - 2], [x + 8, y + 8]], true)}" fill="#efe0b8" stroke="#3b2a18" stroke-width="2"/><path d="${path([[x - 11, y - 1], [x, y - 12], [x + 11, y - 1]], true)}" fill="#a83c28" stroke="#3b2a18" stroke-width="2" stroke-linejoin="round"/>`]);
  out = `<clipPath id="in"><rect x="36" y="36" width="928" height="928"/></clipPath><g clip-path="url(#in)">${out}</g>${signs.sort((a, b) => a[0] - b[0]).map((s) => s[1]).join('')}`;
  // a way from house to house, and what lies at its end
  let here = homes.reduce((a, b) => (a[0] + a[1] < b[0] + b[1] ? a : b)); const left = homes.filter((h) => h !== here), way = [here]; while (way.length < 7 && left.length) { left.sort((a, b) => Math.hypot(a[0] - here[0], a[1] - here[1]) - Math.hypot(b[0] - here[0], b[1] - here[1])); here = left.shift(); way.push(here); }
  let trail = `M${f(way[0][0])} ${f(way[0][1] + 10)}`; for (let i = 1; i < way.length; i++) { const [a, b] = [way[i - 1], way[i]]; trail += `Q${f((a[0] + b[0]) / 2 + (b[1] - a[1]) * 0.18)} ${f((a[1] + b[1]) / 2 - (b[0] - a[0]) * 0.18)} ${f(b[0])} ${f(b[1] + 10)}`; }
  const [ex, ey] = way.at(-1); out += `<path d="${trail}" stroke="#8d2f1f" stroke-width="3.4" stroke-dasharray="10 8" fill="none"/><path d="${path([[ex + 14, ey + 14], [ex + 32, ey + 32]])}${path([[ex + 32, ey + 14], [ex + 14, ey + 32]])}" stroke="#a3281a" stroke-width="6" stroke-linecap="round"/>`;
  const rose = (r, w, a0, fill) => [0, 1, 2, 3].map((i) => { const a = a0 + (i * Math.PI) / 2, p = (q, d) => [840 + Math.sin(q) * d, 840 - Math.cos(q) * d]; return `<path d="${path([p(a, r), p(a + 0.4, w), [840, 840]], true)}" fill="${fill}" stroke="#3b2a18" stroke-width="2"/><path d="${path([p(a, r), p(a - 0.4, w), [840, 840]], true)}" fill="#eddcae" stroke="#3b2a18" stroke-width="2"/>`; }).join('');
  out += `<circle cx="840" cy="840" r="92" fill="#e6d3a6" opacity=".85"/><circle cx="840" cy="840" r="70" fill="none" stroke="#3b2a18" stroke-width="2.4"/><circle cx="840" cy="840" r="62" fill="none" stroke="#3b2a18" stroke-width="1.2"/>${rose(58, 20, Math.PI / 4, '#8a6a3f')}${rose(96, 22, 0, '#a3432b')}`;
  out += `<rect x="24" y="24" width="952" height="952" fill="none" stroke="#3b2a18" stroke-width="5"/><rect x="36" y="36" width="928" height="928" fill="none" stroke="#3b2a18" stroke-width="1.8"/>${Array.from({ length: 24 }, (_, i) => (i % 2 ? '' : [[36 + i * 38.7, 27, 38.7, 8], [36 + i * 38.7, 965, 38.7, 8], [27, 36 + i * 38.7, 8, 38.7], [965, 36 + i * 38.7, 8, 38.7]].map(([x, y, w, h]) => `<rect x="${f(x)}" y="${y}" width="${w}" height="${h}" fill="#3b2a18"/>`).join(''))).join('')}`;
  const raw = await print(S, `<defs><radialGradient id="g"><stop offset=".55" stop-color="#6b4a20" stop-opacity="0"/><stop offset="1" stop-color="#6b4a20" stop-opacity=".45"/></radialGradient></defs>${out}<rect width="1000" height="1000" fill="url(#g)"/>`, { back: '#e4d1a4', grain: 0.07, seed: 5 });
  return { raw };
}

/** The skyline of blocky hills: how high it is at every step from left to right. */
const ridge = (rnd, n, base, rise, rough) => { const a = Array.from({ length: 5 }, (_, i) => [rnd() * 6.28, (0.7 + rnd() * 0.6) * (i + 1) * rough, 1 / (i + 1.3)]); return Array.from({ length: n + 1 }, (_, i) => base - rise * (0.5 + 0.5 * a.reduce((s, [p, w, k]) => s + Math.sin(p + (i / n) * 6.28 * w) * k, 0) / 1.6)); };
const steps = (line, n, size) => { let d = 'M0 1000'; for (let i = 0; i < n; i++) { const y = Math.round(line[i] / size) * size; d += `L${f((i * 1000) / n)} ${y}L${f(((i + 1) * 1000) / n)} ${y}`; } return `${d}L1000 1000Z`; };
const pine = (x, y, h, fill) => { const u = h / 9; let d = ''; for (const [w, a, b] of [[0.5, 0, 1.5], [1.5, 1, 2.2], [1, 2.2, 3], [2.4, 3, 4.2], [1.5, 4.2, 5], [3.3, 5, 6.4], [2.2, 6.4, 7.2], [4, 7.2, 8.4], [0.6, 8.4, 9.4]]) d += `<rect x="${f(x - w * u)}" y="${f(y - h + a * u)}" width="${f(2 * w * u)}" height="${f((b - a) * u + 0.6)}" fill="${fill}"/>`; return d; };

const PRINTS = {
  // Dusk in three fields
  26: async (S) => ({
    raw: await print(S, `<defs><filter id="b" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="13"/></filter><linearGradient id="a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e8903a"/><stop offset="1" stop-color="#c9502c"/></linearGradient><linearGradient id="c" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#35305c"/><stop offset="1" stop-color="#1d1c38"/></linearGradient></defs><g filter="url(#b)"><rect x="86" y="80" width="828" height="330" fill="url(#a)"/><rect x="80" y="450" width="840" height="130" fill="#a8354c"/><rect x="88" y="622" width="826" height="300" fill="url(#c)"/></g>`, { back: '#4a2338', grain: 0.05 }),
    paint: { brushes: [70, 34, 18], care: 0.05, loose: 0.8, wet: 0.8, reach: 1.6, ground: [0.3, 0.15, 0.2] },
  }),
  // Circles and a line
  27: async (S) => ({ raw: await print(S, `<circle cx="400" cy="420" r="262" fill="none" stroke="#1d2427" stroke-width="30"/><circle cx="470" cy="470" r="150" fill="#c2432d"/><path d="M620 200A200 200 0 0 1 820 400L620 400Z" fill="#e2a33b"/><path d="M180 860A170 170 0 0 1 520 860Z" fill="#2c6d73"/><circle cx="742" cy="668" r="92" fill="#1d2427"/><circle cx="742" cy="668" r="44" fill="#efe6d2"/><path d="M96 760L910 180" stroke="#1d2427" stroke-width="9"/><path d="M640 760L640 930M676 760L676 930M712 760L712 930" stroke="#1d2427" stroke-width="7"/><circle cx="206" cy="196" r="34" fill="#2c6d73"/><circle cx="852" cy="520" r="17" fill="#c2432d"/><path d="M560 880L900 880" stroke="#c2432d" stroke-width="14"/><g fill="#1d2427">${[0, 1, 2, 3].map((i) => [0, 1, 2].map((j) => `<circle cx="${806 + i * 30}" cy="${90 + j * 30}" r="6"/>`).join('')).join('')}</g>`, { seed: 2 }) }),
  // Study in quarters
  28: async (S) => {
    const rnd = dice(77), hue = ['#e9dcc0', '#c4513a', '#26414f', '#eaa045', '#5b8f8a', '#151e24', '#d98e73'], n = 5, u = 900 / n; let out = '';
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = 50 + i * u, y = 50 + j * u, a = Math.floor(rnd() * 7), b = (a + 1 + Math.floor(rnd() * 5)) % 7, c = (b + 1 + Math.floor(rnd() * 5)) % 7, turn = Math.floor(rnd() * 4) * 90, kind = rnd();
      out += `<g transform="translate(${x + u / 2} ${y + u / 2}) rotate(${turn}) translate(${-u / 2} ${-u / 2})"><rect width="${u + 0.5}" height="${u + 0.5}" fill="${hue[a]}"/>${kind < 0.45 ? `<path d="M0 0L${u} 0A${u} ${u} 0 0 1 0 ${u}Z" fill="${hue[b]}"/><path d="M0 0L${u / 2} 0A${u / 2} ${u / 2} 0 0 1 0 ${u / 2}Z" fill="${hue[c === a ? (c + 1) % 7 : c]}"/>` : kind < 0.75 ? `<path d="M0 0A${u / 2} ${u / 2} 0 0 0 ${u} 0Z" fill="${hue[b]}"/><path d="M0 ${u / 2}A${u / 2} ${u / 2} 0 0 0 ${u} ${u / 2}Z" fill="${hue[b]}"/>` : `<circle cx="${u / 2}" cy="${u / 2}" r="${u * 0.36}" fill="${hue[b]}"/><circle cx="${u / 2}" cy="${u / 2}" r="${u * 0.15}" fill="${hue[a]}"/>`}</g>`;
    }
    return { raw: await print(S, out, { back: '#f1e8d5', seed: 3 }) };
  },
  // Pressed fern
  29: async (S) => {
    const rnd = dice(12), stem = (u) => [500 + 70 * Math.sin(u * 2.4) - 46, 846 - u * 700], greens = ['#5f6f35', '#6d7a3c', '#566532', '#7b8443', '#4c5b2f']; let out = '';
    for (let i = 1; i < 23; i++) {
      const u = i / 23.4, p = stem(u), q = stem(u + 0.01), dir = Math.atan2(q[0] - p[0], p[1] - q[1]), long = 330 * Math.sin(Math.PI * Math.min(1, 0.2 + u * 0.82)) ** 0.7 * (1 - u * 0.5);
      for (const s of [-1, 1]) {
        const a = dir + s * (1.34 - u * 0.5) + (rnd() - 0.5) * 0.07, L = long * (0.93 + rnd() * 0.12), n = Math.max(3, Math.round(L / 11)), fill = greens[Math.floor(rnd() * 5)], tip = (v) => [p[0] + Math.sin(a - s * v * 0.28) * L * v, p[1] - Math.cos(a - s * v * 0.28) * L * v];
        out += `<path d="${path(Array.from({ length: 8 }, (_, k) => tip(k / 7)))}" stroke="#4a4a26" stroke-width="2.4" fill="none"/>`;
        for (let k = 0; k < n; k++) for (const side of [-1, 1]) { const v = (k + 0.7) / n, c = tip(v), b = a - s * v * 0.28 + side * 1.05, l = (L * 0.052 + 5) * (1 - v) ** 0.55 + 2.5, w = 2.6 + l * 0.14, x = Math.sin(b), y = -Math.cos(b); out += `<path d="M${f(c[0])} ${f(c[1])}Q${f(c[0] + x * l * 0.5 + y * w)} ${f(c[1] + y * l * 0.5 - x * w)} ${f(c[0] + x * l)} ${f(c[1] + y * l)}Q${f(c[0] + x * l * 0.5 - y * w)} ${f(c[1] + y * l * 0.5 + x * w)} ${f(c[0])} ${f(c[1])}Z" fill="${fill}"/>`; }
      }
    }
    const stalk = `<path d="${path(Array.from({ length: 30 }, (_, i) => stem(i / 29)))}" stroke="#5a4a24" stroke-width="7" fill="none" stroke-linecap="round"/>`, hand = Array.from({ length: 220 }, (_, i) => { const q = i * 0.2; return [430 + i * 0.62 + Math.cos(q * 2.1) * 3, 903 + Math.sin(q * 2.1) * (4 + 3 * Math.sin(q * 0.37)) - (Math.sin(q * 0.53) > 0.82 ? 9 : 0)]; });
    return { raw: await print(S, `<rect x="58" y="58" width="884" height="884" fill="none" stroke="#8a7a58" stroke-width="2.4"/><rect x="70" y="70" width="860" height="860" fill="none" stroke="#8a7a58" stroke-width="1"/><g opacity=".22" transform="translate(9 11)">${stalk}${out}</g>${stalk}${out}<path d="${path(hand)}" stroke="#4b4236" stroke-width="2.2" fill="none"/>${[[448, 760], [452, 330]].map(([x, y]) => `<rect x="${x - 34}" y="${y}" width="92" height="13" fill="#e9dcb8" opacity=".9" transform="rotate(-6 ${x} ${y})"/>`).join('')}`, { back: '#ece0c4', grain: 0.045, seed: 4 }) };
  },
  // Hills in seven blues
  30: async (S) => {
    const rnd = dice(30), tones = ['#b9cfd8', '#98b8c8', '#769db4', '#56819d', '#3b6684', '#264b67', '#152f45']; let out = `<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9ddc4"/><stop offset=".6" stop-color="#f3e6cb"/></linearGradient></defs><rect width="1000" height="1000" fill="url(#s)"/><circle cx="640" cy="286" r="104" fill="#e8a35c"/>`;
    tones.forEach((c, i) => { const n = 72 - i * 6, line = ridge(rnd, n, 470 + i * 78, 190 - i * 14, 0.8 + i * 0.12); out += `<path d="${steps(line, n, 1000 / n)}" fill="${c}"/>`; if (i > 4) for (let k = 0; k < 9 - i; k++) { const at = Math.floor((k + 0.2 + rnd() * 0.6) * (n / (9 - i))); out += pine(((at + 0.5) * 1000) / n, Math.round(line[at] / (1000 / n)) * (1000 / n) + 4, 70 + i * 14 + rnd() * 40, c); } });
    return { raw: await print(S, out, { grain: 0.03, seed: 6 }) };
  },
  // Moon over the pines
  31: async (S) => {
    const rnd = dice(8); let out = `<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0d1a2e"/><stop offset=".75" stop-color="#29506a"/><stop offset="1" stop-color="#4f7d86"/></linearGradient><radialGradient id="h"><stop offset=".5" stop-color="#f3e7c6" stop-opacity=".35"/><stop offset="1" stop-color="#f3e7c6" stop-opacity="0"/></radialGradient></defs><rect width="1000" height="1000" fill="url(#s)"/>`;
    for (let i = 0; i < 70; i++) out += `<circle cx="${f(rnd() * 1000)}" cy="${f(rnd() * 560)}" r="${f(1.4 + rnd() * 2.4)}" fill="#f3e7c6" opacity="${f(0.4 + rnd() * 0.6)}"/>`;
    out += `<circle cx="470" cy="400" r="420" fill="url(#h)"/><circle cx="470" cy="400" r="232" fill="#f1e4c2"/>${[[400, 330, 46], [540, 300, 26], [560, 450, 58], [420, 500, 30], [340, 430, 20], [490, 390, 16]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#dccba2"/>`).join('')}`;
    for (const [c, y, h, n] of [['#24495a', 812, 190, 8], ['#163444', 892, 270, 5], ['#091722', 1010, 400, 3]]) { out += `<rect y="${y - 14}" width="1000" height="${1014 - y}" fill="${c}"/>`; for (let i = 0; i < n; i++) out += pine(((i + 0.2 + rnd() * 0.6) * 1000) / n, y, h * (0.6 + rnd() * 0.45), c); }
    return { raw: await print(S, out, { grain: 0.03, seed: 7 }) };
  },
};

/** What belongs to a number: its pixels, and how it is painted over if it is. Null if it is none of these. */
export const drawn = async (n, size) => (n === 25 ? map(size) : (await PRINTS[n]?.(size)) ?? null);
