import * as THREE from 'three';
import { MATERIALS } from '../data/materials.ts';
import * as B from '../world/blocks.ts';
import type { DetailSet } from '../world/mesher.ts';
import type { FrameInfo, Layer } from './engine.ts';
import { shader } from './gfx.ts';
import { G } from './globals.ts';
import { buildPlants, cropKind, cropShape, buildSea, plantGeometry } from './plants.ts';
import type { CascadeView } from './shadows.ts';
import { SHADOW_VP, SURFACE } from './terrain.ts';
import { boxInAny, type Tile } from './worldview.ts';

// ------------------------------------------------------------------ shaders

const CELL = SURFACE + /* glsl */ `
in uvec4 aCell;
uniform vec3 uCamCell, uCamBase; uniform vec4 uPush[12]; uniform int uPushes;
uniform vec4 uDetail;  // elements at full density, radius of full density, end radius, size multiplier
uniform float uThin;   // upper limit of the density
uniform float uPix;    // width of a pixel one metre away
uniform float uBare;
#ifdef SHADOW
uniform mat4 uShadowVP;
#endif
out vec3 vN; out vec4 vCol; out vec3 vAmb; out vec3 vBounce; out vec2 vShape; flat out int vKind;
#if defined(LEAN) && defined(GRASS)
out vec3 vGrassRest;
#endif
vec3 cellBase(uint a) { vec2 r = mod(vec2(a & 1023u, (a >> 10) & 1023u) - uCamCell.xz + 512.0, 1024.0) - 512.0; return vec3(uCamBase.x + r.x, float((a >> 20) & 255u), uCamBase.z + r.y); }
vec4 project(vec3 p) {
#ifdef SHADOW
  vec4 c = uShadowVP * vec4(p, 1.0); c.z = max(c.z, -c.w); return c;
#else
  return uViewProj * vec4(p, 1.0);
#endif
}
vec3 watcher(vec3 p) {
#ifdef SHADOW
  return uLightDir;
#else
  return normalize(uCam - p);
#endif
}
vec3 unpackRgb(uint d) { return vec3(d & 255u, (d >> 8) & 255u, (d >> 16) & 255u) / 255.0; }
void hide() { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vN = vec3(0.0); vCol = vec4(0.0); vAmb = vBounce = vec3(0.0); vShape = vec2(0.0); vKind = 0; }
float keepAt(float d) { return min(pow(uDetail.y / max(d, 0.01), 1.35), uThin); }
// what stands at p and is h tall keeps clear of the lens
float clearing(vec3 p, float h) { vec3 d = uCam - p; d.y -= clamp(d.y, 0.0, h); return uBare > 0.0 ? smoothstep(uBare * 0.55, uBare, length(d)) : 1.0; }
`;

const GRASS_VS = CELL + /* glsl */ `
void main() {
  const int V = SEG * 2 + 1; int blade = gl_VertexID / V, k = gl_VertexID - blade * V; uint id = aCell.x & 0x0fffffffu, hb = hashU(uvec3(id, uint(blade), 17u));
  vec4 r = hash4(hb), q = hash4(hashU(uvec3(hb, 5u, id))), c0 = hash4(hashU(uvec3(id, 3u, 99u)));
  // a low discrepancy sequence keeps any prefix of the blades evenly spread, so thinning is invisible
  vec2 f = fract(vec2(blade) * vec2(0.7548776662, 0.5698402910) + c0.xy + (r.xy - 0.5) * 0.07);
  uint rim = aCell.x >> 28; if (rim != 0u && (blade & 3) == 1) { int s = (blade >> 2) & 3; for (int i = 0; i < 4 && ((rim >> s) & 1u) == 0u; i++) s = (s + 1) & 3; float in_ = 0.05 * r.z * r.z; if (s == 0) f.x = 1.0 - in_; else if (s == 1) f.x = in_; else if (s == 2) f.y = 1.0 - in_; else f.y = in_; }
  vec3 P = cellBase(aCell.x) + vec3(f.x, 0.985, f.y); float dist = distance(P, uCam), keep = keepAt(dist), rank = (float(blade) + 0.5) / uDetail.x;
  float grow = sat((keep - rank) / (0.3 * keep)) * sat((uDetail.z - dist) / (uDetail.z * 0.3)); if (grow < 0.02) { hide(); return; }
  vec2 wp = P.xz + uOrigin.xz; float patchy = turfPatch(wp), clim = float(aCell.w >> 24) / 255.0; vec3 W = windAt(wp); uint cs = aCell.z >> 16;
  vec4 s4 = vec4(cs & 15u, (cs >> 4) & 15u, (cs >> 8) & 15u, cs >> 12) / 15.0; float sky = mix(mix(s4.x, s4.y, f.x), mix(s4.z, s4.w, f.x), f.y);
  float h = mix(0.15, 0.36, patchy) * (0.55 + 0.8 * r.x) * mix(0.72, 1.08, clim) * mix(0.75, 1.0, sat(sky * 2.0)); if (q.w > 0.965) h *= 1.45; if ((aCell.z & 1u) != 0u) h *= 1.3; if ((aCell.z & 2u) != 0u) h *= 0.4; h *= grow * clearing(P, h); if (h < 0.004) { hide(); return; }
  float ang = 6.2831853 * (vnoise(wp * 1.9) * 1.7 + r.z * 0.5); vec2 dir = vec2(cos(ang), sin(ang)); float lean = h * (0.16 + 0.55 * r.w * r.w), rise = 1.0;
  // tufts along an open edge hang over it
  vec2 outw = vec2(0.0); float e = 1.0;
  if ((rim & 1u) != 0u && f.x > 0.86) { outw.x += 1.0; e = min(e, (1.0 - f.x) / 0.14); } if ((rim & 2u) != 0u && f.x < 0.14) { outw.x -= 1.0; e = min(e, f.x / 0.14); }
  if ((rim & 4u) != 0u && f.y > 0.86) { outw.y += 1.0; e = min(e, (1.0 - f.y) / 0.14); } if ((rim & 8u) != 0u && f.y < 0.14) { outw.y -= 1.0; e = min(e, f.y / 0.14); }
  if (e < 1.0) { float s = (1.0 - e) * step(0.25, r.w); dir = normalize(mix(dir, normalize(outw), s) + 1e-4); lean = mix(lean, h * 0.72, s); rise = mix(1.0, 0.15 - 0.75 * q.x, s); P.xz += outw * 0.012 * s; }
  vec2 D = W.xy * h * (0.42 + 0.35 * r.y) + dir * sin(uTime * (2.4 + 3.2 * r.x) + r.z * 6.283 + dot(wp, vec2(1.7, 1.1))) * h * 0.06 * (0.35 + 1.5 * W.z);
  vec3 P1 = P + vec3(dir.x * lean * 0.22 + D.x * 0.2, h * 0.62, dir.y * lean * 0.22 + D.y * 0.2), P2 = P + vec3(dir.x * lean + D.x, h * rise * sqrt(max(0.2, 1.0 - sq(lean / max(h, 1e-3)) * 0.6)) - 0.45 * dot(D, D) / max(h, 0.02), dir.y * lean + D.y);
#if SEG > 1
  for (int i = 0; i < uPushes; i++) { vec4 b = uPush[i]; vec2 d = P.xz - b.xz; float l = length(d), s = sat(1.35 - 1.35 * l / max(b.w, 0.01)) * step(abs(P.y - b.y), 1.3); if (s > 0.0) { s = min(s, 1.0); vec2 o = d / max(l, 0.05) * h; P2.xz += o * s * 0.95; P1.xz += o * s * 0.4; P2.y = mix(P2.y, P.y + 0.045, s * 0.88); P1.y = mix(P1.y, P.y + 0.05, s * 0.75); } }
#endif
  vec3 V3 = watcher(P), vs = normalize(cross(vec3(0.0, 1.0, 0.0), V3) + vec3(1e-4, 0.0, 0.0)); float tw = (q.y - 0.5) * 2.2;
  vec3 rest = vec3(-dir.y, 0.0, dir.x) * cos(tw) + vec3(dir.x, 0.0, dir.y) * sin(tw);
  vec3 side = normalize(mix(rest, dot(rest, vs) < 0.0 ? -vs : vs, 0.5));
  float w = (0.0058 + 0.0052 * q.x) * uDetail.w * inversesqrt(min(keep, 1.0)), t = k == V - 1 ? 1.0 : float(k >> 1) / float(SEG), sg = k == V - 1 ? 0.0 : (k & 1) == 1 ? 1.0 : -1.0; w = max(w, dist * uPix * 0.42);
  vec3 p = mix(mix(P, P1, t), mix(P1, P2, t), t); p += side * sg * w * (1.0 - t * t * 0.7);
#ifdef LEAN
  // The ribbon turns towards each eye and bends through vertical. Light its resting curve so the sun never changes sides in a gust.
  float slope = (0.16 + 0.55 * r.w * r.w) * (0.35 + 1.65 * t);
  vec3 n = normalize(vec3(-rest.z, slope, rest.x) + rest * sg * 0.4);
  vGrassRest = P + vec3(0.0, 0.08, 0.0); // the root itself is just under the ground
#else
  vec3 tn = normalize(mix(P1 - P, P2 - P1, t) + vec3(0.0, 1e-4, 0.0));
  vec3 n = normalize(cross(side, tn)); if (n.y < 0.0) n = -n; n = normalize(n + side * sg * 0.55);
#endif
  vN = normalize(mix(n, vec3(0.0, 1.0, 0.0), 0.25 + 0.4 * sat(dist / 70.0)));
  vec3 tint = turfTint(clim, patchy) * (0.74 + 0.52 * q.y) * mix(vec3(1.0), vec3(1.42, 1.12, 0.5), q.z * q.z * 0.5) * (1.0 + 0.24 * W.z * t); float g = mix(0.26, 1.45, pow(t, 0.85)); g = mix(g, 1.0, sat(dist / 260.0));
  vec3 c = tint * g; if (r.y < 0.02 + 0.10 * sq(1.0 - clim)) c = mix(vec3(0.10, 0.075, 0.03), vec3(0.46, 0.35, 0.15), t);
  vCol = vec4(c, mix(0.34, 1.0, t)); vAmb = vec3(sky, vec2((aCell.y >> 8) & 255u, (aCell.y >> 16) & 255u) / 255.0); vBounce = unpackRgb(aCell.w); vShape = vec2(sg, t); vKind = 0;
  gl_Position = project(p);
}`;

const LEAF_VS = CELL + /* glsl */ `
uniform vec3 uLeafTint[5];
const int TP[6] = int[6](5, 4, 0, 0, 0, 1), TM[6] = int[6](4, 5, 1, 1, 1, 0), BP[6] = int[6](2, 2, 5, 4, 2, 2), BM[6] = int[6](3, 3, 4, 5, 3, 3);
const vec2 SIZE[5] = vec2[5](vec2(0.185, 0.056), vec2(0.13, 0.05), vec2(0.30, 0.105), vec2(0.105, 0.0525), vec2(0.175, 0.0875));
void main() {
#ifdef FOLD
  const int V = 6;
#else
  const int V = 4;
#endif
  int leaf = gl_VertexID / V, k = gl_VertexID - leaf * V, dir = int(aCell.x >> 28), sp = int(aCell.z & 7u); uint id = aCell.x, open = (aCell.z >> 8) & 63u, hb = hashU(uvec3(id, uint(leaf), 41u));
  vec4 r = hash4(hb), q = hash4(hashU(uvec3(hb, 11u, id))), c0 = hash4(hashU(uvec3(id, 8u, 53u))); vec3 N = NRM[dir], T = TNG[dir], Bt = BTG[dir];
  vec2 f = fract(vec2(leaf) * vec2(0.7548776662, 0.5698402910) + c0.xy + (r.xy - 0.5) * 0.1);
  vec2 lo = vec2((open >> TM[dir]) & 1u, (open >> BM[dir]) & 1u), hi = vec2((open >> TP[dir]) & 1u, (open >> BP[dir]) & 1u); f = mix(-0.05 * lo, 1.0 + 0.05 * hi, f);
  vec2 ed = max(lo * sat(1.0 - f / 0.22), hi * sat(1.0 - (1.0 - f) / 0.22)); float round_ = dot(ed, ed), lift = r.z * 0.19 - 0.04 - round_ * 0.11; if (q.w > 0.93) lift += 0.09;
  vec3 C = cellBase(aCell.x) + 0.5 + N * (0.5 + lift) + T * (f.x - 0.5) + Bt * (f.y - 0.5); float dist = distance(C, uCam), keep = keepAt(dist), rank = (float(leaf) + 0.5) / uDetail.x, grow = sat((keep - rank) / (0.35 * keep)) * sat((uDetail.z - dist) / (uDetail.z * 0.3)) * clearing(C, 0.0);
  if (grow < 0.02) { hide(); return; }
  vec2 wp = C.xz + uOrigin.xz; vec3 W = windAt(wp + C.y * 0.35); vec3 q3 = q.xyz * 2.0 - 1.0, r3 = vec3(r.w, r.x, q.w) * 2.0 - 1.0;
  vec3 outn = normalize(N + (T * (f.x - 0.5) * (lo.x + hi.x) + Bt * (f.y - 0.5) * (lo.y + hi.y)) * 0.9 + vec3(0.0, 0.2, 0.0)), n = normalize(outn + q3 * (sp == 2 ? 0.55 : 0.8)), ax = normalize(cross(n, r3 + vec3(0.013, 0.007, 0.0))); ax = normalize(ax + outn * (sp == 2 ? 0.85 : 0.4) + vec3(0.0, sp == 2 ? 0.05 : -0.4, 0.0)); n = normalize(n - ax * dot(n, ax)); vec3 s = cross(ax, n);
  float fl = sin(uTime * (3.0 + 4.5 * r.x) + r.y * 6.283 + dot(wp, vec2(0.9, 1.3))) * 0.30 * (0.2 + W.z); vec3 n2 = n * cos(fl) + s * sin(fl); s = s * cos(fl) - n * sin(fl); n = n2; C += vec3(W.x, 0.0, W.y) * 0.035 * sin(uTime * 1.7 + r.z * 6.283) + vec3(W.x, 0.0, W.y) * 0.02;
  vec2 L = SIZE[sp] * (0.72 + 0.56 * r.w) * uDetail.w * pow(min(keep, 1.0), -0.42) * (0.4 + 0.6 * grow);
#ifdef FOLD
  float u = float(k % 3) - 1.0, t = float(k / 3); vec3 p = C + ax * (t - 0.3) * L.x + s * u * L.y + n * (-abs(u) * 0.32 * L.y - t * 0.16 * L.x);
#else
  float u = k == 1 ? -1.0 : k == 2 ? 1.0 : 0.0, t = k == 0 ? 0.0 : k == 3 ? 1.0 : 0.46; vec3 p = C + ax * (t - 0.4) * L.x + s * u * L.y * 0.92 + n * (-abs(u) * 0.25 * L.y);
#endif
  if (dot(n, outn) < 0.0) n = -n; vN = normalize(mix(normalize(n - s * u * 0.35), outn, 0.42 + 0.3 * sat(dist / 60.0)));
  float tree = vnoise(wp * 0.11 + C.y * 0.07); vec3 c = uLeafTint[sp] * (0.80 + 0.35 * tree) * (0.62 + 0.78 * q.w) * mix(vec3(1.0), vec3(1.45, 1.12, 0.6), sp < 2 ? q.x * q.x * 0.6 : 0.0);
  if (sp == 4) c *= mix(vec3(1.25, 0.55, 0.6), vec3(1.05, 1.75, 1.2), sat(q.y * 0.7 + tree * 0.9 - 0.35)); if (sp == 3) c = mix(c, vec3(luma(c)) * 1.12, 0.45 * q.y);
  vCol = vec4(c, mix(0.38, 1.0, sat((lift + 0.13) / 0.27))); vAmb = vec3(aCell.y & 255u, (aCell.y >> 8) & 255u, (aCell.y >> 16) & 255u) / 255.0; vBounce = unpackRgb(aCell.w); vShape = vec2(u, t); vKind = sp;
  gl_Position = project(p);
}`;

const PLANT_VS = CELL + /* glsl */ `
in vec4 aPos; in vec4 aNrm; in vec4 aCol; uniform int uPlant; // 1 wheat, 2 bramble, 3 reed, 4 cactus spines, 5 in a pot, 6 seagrass/coral, 7 kelp, 8 another crop, 9 one that looks to one side
void main() {
  uint id = aCell.x & (uPlant == 3 || uPlant == 7 ? 0xfffffu : 0x0fffffffu); vec4 r = hash4(hashU(uvec3(id, 77u, 5u))); int part = int(aCol.a + 0.5), st = int((aCell.z >> 8) & 255u); float bend = aPos.w; vec3 q = aPos.xyz, c = sq3(aCol.rgb / 255.0);
  vec3 O = cellBase(aCell.x) + vec3(0.5, (uPlant == 1 || uPlant > 7 ? -0.065 : uPlant == 5 ? 0.30 : -0.01) - float(aCell.x >> 28) / 16.0, 0.5); float dist = distance(O, uCam), fade = sat((uDetail.z - dist) / (uDetail.z * 0.2)) * clearing(O, 0.9); if (fade < 0.02) { hide(); return; }
  float clim = float(aCell.w >> 24) / 255.0; vec2 wp = O.xz + uOrigin.xz;
  if (uPlant == 1) { float g = float(st + 1) / 8.0; if (part == 2 && g < 0.6) { hide(); return; } q.y *= mix(0.2, 1.0, g); bend *= g; float ripe = smoothstep(0.62, 1.0, g); if (part == 4) c *= mix(vec3(0.10, 0.26, 0.035), vec3(0.72, 0.50, 0.17), ripe); if (part == 2) c = mix(c * vec3(0.38, 0.75, 0.3), c, ripe); }
  if (uPlant == 2) { if (part == 3 && st < 2) { hide(); return; } if (part == 3 && st == 2) c = vec3(0.25, 0.22, 0.05); q *= mix(0.42, 1.0, float(st) / 3.0); }
  if (uPlant == 3) { // a reed: stalks end at different heights in the topmost block and are straw coloured near the ground
    bool top = (st & 1) != 0; if (part == 5) { if (!top) { hide(); return; } q.y += aNrm.w - 1.0; }
    if (part == 4) { if (top) q.y = min(q.y, aNrm.w); if ((st & 2) != 0) c = mix(vec3(0.27, 0.20, 0.085), c, sat(q.y * 1.5)); } }
  if (uPlant == 4 && part == 5 && ((st & 1) == 0 || r.x > 0.6)) { hide(); return; }
  if (uPlant == 5) { q *= vec3(0.52, 0.66, 0.52); bend *= 0.25; O.xz += (vec2((aCell.z >> 16) & 15u, (aCell.z >> 20) & 15u) - 8.0) / 16.0; }
  if (uPlant == 7) { // stacked kelp: holdfast at the base, golden crown at the top, stipe cut to meet it
    bool top = (st & 1) != 0, bot = (st & 2) != 0;
    if (part == 5) { if (!top) { hide(); return; } q.y += aNrm.w - 1.0; }
    if (part == 4 && top) q.y = min(q.y, aNrm.w);
    if (part == 7 && !bot) { hide(); return; }
  }
  if (part == 1) c = c * c * turfTint(clim, turfPatch(wp)) * 2.05;
  float yaw = r.x * 6.2831853, s = (uPlant == 6 ? 0.86 + 0.28 * r.y : uPlant == 1 || uPlant > 2 ? 1.0 : 0.85 + 0.32 * r.y) * fade, cy = cos(yaw), sy = sin(yaw); if (uPlant == 1 || uPlant == 4) { cy = 1.0; sy = 0.0; }
  if (uPlant > 7) { yaw = uPlant == 8 ? floor(r.x * 4.0) * 1.5707963 : float((st & 56) == 56 ? st >> 6 : st & 3) * -1.5707963; cy = cos(yaw); sy = sin(yaw); } // rows stay rows
  vec2 xz = vec2(cy * q.x - sy * q.z, sy * q.x + cy * q.z) * s; vec3 n = vec3(cy * aNrm.x - sy * aNrm.z, aNrm.y, sy * aNrm.x + cy * aNrm.z);
  if (uPlant == 0 || uPlant == 6) O.xz += (r.zw - 0.5) * 0.22; else if (uPlant == 7) O.xz += (r.zw - 0.5) * 0.16;
  vec3 p = O + vec3(xz.x, q.y * s, xz.y); vec2 D;
  float kelpH = float((st >> 3) & 15) + q.y * s;
  if (uPlant == 6) {
    float ph = wp.x * 0.35 + wp.y * 0.27;
    D = (vec2(0.06, 0.035) + vec2(sin(uTime * 1.35 + ph + q.y * 1.4), cos(uTime * 1.08 + ph * 0.85 + q.y * 1.2)) * 0.17) * bend;
  } else if (uPlant == 7) {
    float ph = wp.x * 0.21 + wp.y * 0.17, amp = 0.06 * kelpH / (1.0 + 0.14 * kelpH);
    D = vec2(0.032, 0.018) * min(kelpH, 6.0) + vec2(sin(uTime * 1.15 - kelpH * 0.72 + ph), cos(uTime * 0.92 - kelpH * 0.65 + wp.y * 0.24 - wp.x * 0.15)) * amp;
    D += vec2(sin(uTime * 2.1 + kelpH * 1.5 + ph), cos(uTime * 1.7 + kelpH * 1.3 - ph)) * (bend * 0.14);
  } else {
    vec3 W = windAt(wp + xz);
    D = W.xy * (bend * 0.13 + bend * bend * 0.34) + W.xy * sin(uTime * (2.1 + r.y * 1.6) + dot(p.xz, vec2(5.0, 3.7))) * bend * 0.045;
  }
  for (int i = 0; i < uPushes; i++) {
    vec4 b = uPush[i]; vec2 d = p.xz - b.xz; float l = length(d);
    float vy = uPlant == 7 ? sat(1.5 - abs(p.y - b.y)) : step(abs(O.y - b.y), 1.4);
    float k = sat(1.0 - l / max(b.w, 0.01)) * vy;
    D += d / max(l, 0.05) * k * (uPlant == 7 ? max(bend, 0.22) : bend) * 0.75;
  }
#if defined(LEAN) && defined(GRASS)
  vGrassRest = p; // tall and dry grass keep the shadow pattern along their full height
#endif
  p.xz += D;
  if (uPlant == 7) p.y -= min(dot(D, D) / max(kelpH + 0.4, 0.4) * 0.35, kelpH * 0.15);
  else p.y -= min(dot(D, D) / max(q.y + 0.1, 0.1) * 0.55, q.y * 0.8);
  vN = normalize(n); vCol = vec4(c, mix(0.5, 1.0, sat((uPlant == 7 ? kelpH : q.y) * 3.0))); vAmb = vec3(aCell.y & 255u, (aCell.y >> 8) & 255u, (aCell.y >> 16) & 255u) / 255.0; vBounce = unpackRgb(aCell.w); vShape = vec2(0.0); vKind = part;
  gl_Position = project(p);
}`;

const FOLIAGE_FS = /* glsl */ `
in vec3 vN; in vec4 vCol; in vec3 vAmb; in vec3 vBounce; in vec2 vShape; flat in int vKind;
layout(location = 0) out vec4 oAlbedo; layout(location = 1) out vec4 oNormal; layout(location = 2) out vec3 oLight; layout(location = 3) out float oPart;
#ifdef FOLD
bool cutLeaf(inout vec3 c) { // outlines and veins of the five tree species
  float u = abs(vShape.x), t = vShape.y; vec2 p = vec2(vShape.x, t * 2.0 - 1.0); float r = length(p), th = atan(p.x, p.y);
  if (vKind == 0) { float w = pow(sat(sin(PI * pow(t, 0.82))), 0.75) * (0.80 + 0.20 * cos(t * 27.0)); if (t < 0.1) w = max(w, 0.07); if (u > w) return true; }
  else if (vKind == 1) { float w = smoothstep(0.02, 0.30, t) * pow(1.0 - t, 0.75) * 1.28 - 0.07 * fract(t * 13.0); if (t < 0.12) w = max(w, 0.06); if (u > w) return true; }
  else if (vKind == 2) { float env = (1.0 - t * 0.72) * smoothstep(-0.05, 0.12, t), n = abs(fract(t * 12.0 - u * 4.2) - 0.5); if (u > 0.06 && (u > env || n > 0.30 * (1.0 - 0.6 * u))) return true; c *= u < 0.06 ? vec3(1.4, 0.8, 0.6) : vec3(0.75 + 0.6 * u); return false; }
  else if (vKind == 3) { float R = 0.60 + 0.40 * pow(abs(cos(th * 2.5)), 0.7); if (r > R) return true; c = mix(c * vec3(1.05, 0.55, 0.62), c * 1.12, smoothstep(0.05, 0.55, r)); if (r < 0.13) c = vec3(0.75, 0.42, 0.12); return false; }
  else { float a = abs(th), R = 0.30 + 0.70 * pow(abs(cos(a * 2.5)), 2.2) * (0.62 + 0.38 * cos(a)); R *= 0.92 + 0.08 * cos(a * 30.0); if (r > R && !(u < 0.05 && p.y < 0.0)) return true; c *= 1.0 + 0.35 * smoothstep(0.07, 0.0, abs(sin(a * 1.25)) * r); return false; }
  c *= 1.0 + 0.5 * smoothstep(0.09, 0.02, u) - 0.16 * smoothstep(0.35, 0.0, abs(fract(t * 7.0 - u * 1.6) - 0.5)); return false;
}
#endif
void main() {
  vec3 c = vCol.rgb, n = normalize(vN); float rough = 0.55;
#ifdef FOLD
  if (cutLeaf(c)) discard;
#endif
#ifdef PLANT
#if !defined(LEAN) || !defined(GRASS)
  if (!gl_FrontFacing) n = -n;
#endif
  if (vKind == 3) rough = 0.25;
#endif
  float ao = vCol.a;
  vec3 emit = vec3(0.0);
#ifdef PLANT
  if (vKind == 6) emit = c * (2.2 + 0.45 * sin(uTime * 1.9));
#endif
  oAlbedo = vec4(sqrt(sat(c)), sat(vAmb.x * ao)); oNormal = packNR(n, rough, C_FOLIAGE); oLight = indirect(n, vAmb.x, vBounce, vAmb.y, vAmb.z) * c * ao + emit; oPart = 0.0;
}`;
const SHADOW_FS = /* glsl */ `
in vec2 vShape; flat in int vKind;
void main() {}`;

// ------------------------------------------------------------------ instance batches

/** One instanced draw whose instances are gathered on the CPU every frame. */
class Batch {
  readonly mesh: THREE.Mesh;
  n = 0;
  private data = new Uint32Array(1024 * 4);
  private attr: THREE.InstancedBufferAttribute;
  private readonly geo: THREE.InstancedBufferGeometry;
  constructor(geo: THREE.InstancedBufferGeometry, mat: THREE.Material, scene: THREE.Scene, order = 0) {
    this.geo = geo;
    this.attr = this.make();
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = order;
    scene.add(this.mesh);
  }
  private make() {
    const a = new THREE.InstancedBufferAttribute(this.data, 4);
    a.setUsage(THREE.DynamicDrawUsage);
    delete (this.geo as { _maxInstanceCount?: number })._maxInstanceCount; // three remembers the size of the first buffer
    this.geo.setAttribute('aCell', a);
    return a;
  }
  private room(more: number) {
    const need = (this.n + more) * 4;
    if (need <= this.data.length) return;
    const d = new Uint32Array(Math.max(need, this.data.length * 2));
    d.set(this.data.subarray(0, this.n * 4));
    this.data = d;
    this.attr = this.make();
  }
  add(src: Uint32Array, from: number, to: number) {
    this.room(to - from);
    this.data.set(src.subarray(from * 4, to * 4), this.n * 4);
    this.n += to - from;
  }
  /** Only the one instance with number k. */
  one(src: Uint32Array, k: number) {
    this.room(1);
    const { data } = this, o = this.n++ * 4, i = k * 4;
    data[o] = src[i]!; data[o + 1] = src[i + 1]!; data[o + 2] = src[i + 2]!; data[o + 3] = src[i + 3]!;
  }
  flush() {
    this.mesh.visible = this.n > 0;
    this.geo.instanceCount = this.n;
    if (!this.n) return;
    this.attr.clearUpdateRanges();
    this.attr.addUpdateRange(0, this.n * 4);
    this.attr.needsUpdate = true;
  }
}

/** Index buffer for `count` strips of `verts` vertices; the vertex shader builds everything from gl_VertexID. */
function strips(count: number, kind: 'blade' | 'fold' | 'leaf', seg = 1): THREE.BufferAttribute {
  const v = kind === 'blade' ? seg * 2 + 1 : kind === 'fold' ? 6 : 4, one: number[] = [];
  if (kind === 'blade') { for (let s = 0; s < seg - 1; s++) one.push(s * 2, s * 2 + 1, s * 2 + 3, s * 2, s * 2 + 3, s * 2 + 2); one.push(seg * 2 - 2, seg * 2 - 1, seg * 2); }
  else if (kind === 'fold') one.push(0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4);
  else one.push(0, 2, 3, 0, 3, 1);
  const a = new Uint16Array(count * one.length);
  for (let i = 0; i < count; i++) for (let k = 0; k < one.length; k++) a[i * one.length + k] = i * v + one[k]!;
  return new THREE.BufferAttribute(a, 1);
}

/** A way to make blades or leaves: as many of them as there are at most, and how many indices one takes. */
interface Make { look: THREE.Material; index: THREE.BufferAttribute; each: number }
/** Everything from this distance on, up to where the next of these begins. */
interface Lod { from: number; batch: Batch; /** Share of all blades or leaves that is still there at this distance. */ share: number; make: Make }
/** Lets a batch draw as many blades or leaves as are left at its distance. `n`: how many there are where none is left out. */
const fill = (l: Lod, n: number) => l.batch.mesh.geometry.setDrawRange(0, Math.ceil(n * l.share) * l.make.each);
/** Draws a batch in some way. */
function dress(l: Lod, make: Make, n: number) {
  const { mesh } = l.batch;
  l.make = make;
  mesh.material = make.look;
  mesh.geometry.setIndex(make.index);
  fill(l, n);
}
/** The batch for a distance. */
const pick = (lods: Lod[], d: number) => { let b = lods[0]!.batch; for (const l of lods) { if (d < l.from) break; b = l.batch; } return b; };
/** How far one of the 16 parts of a chunk is from the eye, or -1 if it is out of reach or within none of some sets of planes. */
function away(s: DetailSet, i: number, x0: number, z0: number, { eye, origin: o }: FrameInfo, within: readonly Float64Array[], reach: number, pad: number): number {
  const y0 = s.span[i * 2]! - pad, y1 = s.span[i * 2 + 1]! + 1 + pad, dx = Math.max(x0 - eye.x, 0, eye.x - x0 - 8), dy = Math.max(y0 - eye.y, 0, eye.y - y1), dz = Math.max(z0 - eye.z, 0, eye.z - z0 - 8), d = dx * dx + dy * dy + dz * dz;
  return d < reach * reach && boxInAny(within, x0 - pad - o.x, y0 - o.y, z0 - pad - o.z, x0 + 8 + pad - o.x, y1 - o.y, z0 + 8 + pad - o.z) ? Math.sqrt(d) : -1;
}
/** The same for a single block, whose place is packed as in mesher.ts. What grows there takes up the height from `low` to `high` above its floor. */
function blockAway(at: number, t: Tile, { eye, origin: o }: FrameInfo, within: readonly Float64Array[], low: number, high: number): number {
  const x0 = t.x + (at & 31), y0 = ((at >>> 20) & 255) + low, y1 = y0 + high - low, z0 = t.z + ((at >>> 10) & 31);
  if (!boxInAny(within, x0 - 0.6 - o.x, y0 - o.y, z0 - 0.6 - o.z, x0 + 1.6 - o.x, y1 - o.y, z0 + 1.6 - o.z)) return -1;
  const dx = Math.max(x0 - eye.x, 0, eye.x - x0 - 1), dy = Math.max(y0 - eye.y, 0, eye.y - y1), dz = Math.max(z0 - eye.z, 0, eye.z - z0 - 1);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}
/** Parts of a chunk closer than this are looked at block by block: here every blade is made of many corners, and most of the part one stands on is behind one's back. */
const CLOSE = 16;
/** Gathers the grass of one part of a chunk that is `d` away. */
function mow(to: Lod[], d: number, g: DetailSet, i: number, t: Tile, f: FrameInfo, within: readonly Float64Array[]) {
  const lo = g.tiles[i]!, hi = g.tiles[i + 1]!;
  if (d >= CLOSE) { pick(to, d).add(g.data, lo, hi); return; }
  for (let k = lo; k < hi; k++) { const e = blockAway(g.data[k * 4]!, t, f, within, 0.9, 2.1); if (e >= 0) pick(to, e).one(g.data, k); }
}
/** Share of blades or leaves that is left at a distance, the same as keepAt in the shaders. Nothing is missing within `full`. */
const share = (d: number, full: number) => Math.min(1, Math.pow(full / Math.max(d, 1), 1.35));
/** Distances at which the next batch begins. The shaders compute all blades of a batch and throw away what is too much for its place: many small steps leave little to be thrown away. */
const steps = (from: number, reach: number) => { const l = [0]; for (let d = from; d < reach * 0.92; d *= 1.35) l.push(d); return l; };
/** What grows in one picture. */
interface Growth { scene: THREE.Scene; grass: Lod[]; leaves: Lod[]; plants: Map<string, Batch>; /** The same plants from some way off, if they are made of less there. */ afar: Map<string, Batch> | null; /** Underwater flora, full detail when near the water surface or submerged, and low-poly from afar. */ sea: Map<string, Batch>; seaAfar: Map<string, Batch> }

/** Distance thresholds for switching underwater flora between full detail and low-poly. */
export interface SeaLod {
  /** Full-detail reach while underwater. */
  under: number;
  /** Maximum height above the water surface still considered close to it. */
  surface: number;
  /** Full-detail reach while above and close to the water surface. */
  near: number;
}

/** Whether underwater flora in a tile should use the full-detail mesh instead of the low-poly one. */
export function seaDetailed(eyeY: number, submerged: boolean, waterY: number, dist: number, lod: SeaLod): boolean {
  if (submerged) return dist < lod.under;
  return eyeY - waterY <= lod.surface && dist < lod.near;
}

/** What stands in a pot is drawn smaller. */
const POTS = B.POTTED.map((k) => (!k || k === 'cactus' ? null : `pot:${k.startsWith('flower_') ? k.replace('_', '') : k.endsWith('_sapling') ? `sapling${B.SAPLING_KINDS.indexOf(k.slice(0, -8) as 'oak')}` : k}`));
/** Remembers an answer for each kind and state of a block: they are asked for with every plant in every picture. */
const once = (f: (id: number, st: number) => string | null) => { const known: (string | null | undefined)[] = []; return (c: number) => { const k = c & 0xffff, was = known[k]; return was === undefined ? (known[k] = f(k & 255, k >> 8)) : was; }; };
const plantKey = once((id, st) =>
  id === B.POT ? POTS[st] ?? null : id === B.TALLGRASS ? 'tallgrass' : id === B.FERN ? 'fern' : id === B.DRYGRASS ? 'drygrass' : id === B.REED ? 'reed' : id === B.CACTUS ? 'spines' : id === B.WHEAT ? cropShape(B.voxel(id, st)) : id === B.MUSHROOM ? 'mushroom' : id === B.BERRYBUSH ? 'bramble' : id === B.FLOWER ? `flower${Math.min(B.FLOWERS.length - 1, st)}` : id === B.SAPLING ? `sapling${Math.min(4, st)}` : null);
const seaKey = once((id, st) =>
  id === B.SEAGRASS ? `seagrass${Math.min(2, st)}` : id === B.KELP ? 'kelp' : id === B.CORAL ? `coral${Math.min(5, st)}` : null);

/** Grass blades, leaves and plants of all nearby chunks. */
export class Vegetation implements Layer {
  gbuffer = new THREE.Scene();
  shadows: THREE.Scene[] = [];
  /** Seen by the camera, and by a mirror. */
  private seen!: Growth;
  private mirrored: Growth | null = null;
  private sow!: () => Growth;
  private shadowGrass: Lod[] = [];
  private shadowLeaves: Lod[][] = [];
  private shadowPlants: Map<string, Batch>[] = [];
  private shadowSea: Map<string, Batch> = new Map();
  private readonly models = buildPlants();
  private readonly seaModels = buildSea(false);
  private readonly coarseSea = buildSea(true);
  /** The near mesh of an individual plant, for contact with a hand-held tool. */
  plant(v: number) {
    const sea = B.UNDERWATER[v & 255], key = sea ? seaKey(v) : plantKey(v);
    return key ? (sea ? this.seaModels : this.models).get(key) : undefined;
  }
  /** The same for a headset, for whatever stands further away than this. */
  private coarse: ReturnType<typeof buildPlants> | null = null;
  /** Reach of blades, leaves, plants and underwater flora in metres. */
  readonly reach = { grass: 130, leaves: 120, plants: 80, sea: 95 };
  /** Thresholds for full-detail vs low-poly underwater flora. */
  seaLod: SeaLod = { under: 24, surface: 8, near: 20 };
  private readonly uGrass = { value: new THREE.Vector4() };
  private readonly uLeaf = { value: new THREE.Vector4() };
  private readonly uPlants = { value: new THREE.Vector4() };
  private readonly uSea = { value: new THREE.Vector4() };
  instances = 0;
  /** Last shadow map that shows single leaves and plants. */
  private fringe = 1;

  constructor(density: number, thrift = false, worn = false) { this.build(density, thrift, worn); }

  private density = 1;
  /** For a headset, 0..1: how much of this there is, and how far it is seen. That takes no time, unlike `build`. */
  plenty(k: number) {
    const some = this.density * (0.55 + 0.45 * k), blades = Math.round(620 * some), twigs = Math.round(120 * some);
    Object.assign(this.reach, { grass: 14 + 20 * k, leaves: 16 + 22 * k, plants: 12 + 16 * k, sea: 16 + 18 * k });
    this.uGrass.value.set(blades, this.uGrass.value.y, this.reach.grass, 0.86 * Math.pow(some, -0.5)); this.uLeaf.value.set(twigs, this.uLeaf.value.y, this.reach.leaves, Math.pow(some, -0.45)); this.uPlants.value.z = this.reach.plants; this.uSea.value.z = this.reach.sea;
    G.uDetailEnd.value.set(this.reach.grass, this.reach.leaves);
    // any number of the first ones is spread evenly, see GRASS_VS
    for (const [lods, n] of [[this.seen.grass, blades], [this.seen.leaves, twigs]] as const) for (const l of lods) fill(l, n);
  }

  /** All that grows, as often as there are pictures of it. */
  get scenes(): THREE.Scene[] { return [this.seen.scene, ...(this.mirrored ? [this.mirrored.scene] : []), ...this.shadows]; }

  /** density 1 = high quality; thrift trims reach and shadows for weak graphics chips. `worn`: for a headset, which has to draw all of it twice. What grew here before is not thrown away. */
  build(density: number, thrift = false, worn = false) {
    this.mirrored = null;
    this.shadows = [0, 1].map(() => { const s = new THREE.Scene(); s.matrixWorldAutoUpdate = false; return s; });
    const blades = Math.round(620 * density), twigs = Math.round(120 * density), fat = 0.86 * Math.pow(density, -0.5);
    this.reach.grass = thrift ? 60 : 80 + 55 * Math.min(1.3, density);
    this.reach.leaves = thrift ? 52 : 60 + 65 * Math.min(1.3, density);
    this.reach.plants = thrift ? 34 : 45 + 45 * Math.min(1.3, density);
    this.reach.sea = thrift ? 48 : 55 + 45 * Math.min(1.3, density);
    this.seaLod = worn ? { under: 9, surface: 3.5, near: 7 } : thrift ? { under: 14, surface: 5, near: 12 } : { under: 24, surface: 8, near: 20 };
    this.fringe = thrift ? 0 : 1;
    if (worn) this.fringe = -1;
    const fullGrass = worn ? 4 : thrift ? 5.5 : 8.5, fullLeaves = worn ? 5.5 : thrift ? 7 : 11; // distance up to which nothing is left out
    this.uGrass.value.set(blades, fullGrass, this.reach.grass, fat);
    this.uLeaf.value.set(twigs, fullLeaves, this.reach.leaves, Math.pow(density, -0.45));
    this.uPlants.value.set(1, 1, this.reach.plants, 1);
    this.uSea.value.set(1, 1, this.reach.sea, 1);
    G.uDetailEnd.value.set(this.reach.grass, this.reach.leaves);
    const tint = { value: [B.OAK_LEAVES, B.BIRCH_LEAVES, B.PINE_LEAVES, B.BLOSSOM_LEAVES, B.MAPLE_LEAVES].map((id) => { const m = MATERIALS[B.BLOCKS[id]!.tex[0]!]!.mean; return new THREE.Vector3(m[0], m[1], m[2]).multiplyScalar(1.42); }) };
    const make = (name: string, vs: string, u: THREE.IUniform, defines: Record<string, number>, thin: number, shadow: boolean) => {
      const m = shader(name, vs, shadow ? SHADOW_FS : FOLIAGE_FS, { uDetail: u, uThin: { value: thin }, uLeafTint: tint, uPlant: { value: 0 }, uShadowVP: SHADOW_VP }, { side: THREE.DoubleSide, colorWrite: !shadow });
      m.defines = shadow ? { ...defines, SHADOW: 1 } : defines;
      return m;
    };
    const blade = [1, 2, 3, 4].map((seg): Make => ({ look: make('grass', GRASS_VS, this.uGrass, { SEG: seg, GRASS: 1 }, 1.45, false), index: strips(blades, 'blade', seg), each: seg * 6 - 3 }));
    const leaf = [false, true].map((fold): Make => ({ look: make('leaves', LEAF_VS, this.uLeaf, fold ? { FOLD: 1 } : {}, 1.5, false), index: strips(twigs, fold ? 'fold' : 'leaf'), each: fold ? 12 : 6 }));
    // a blade has as many parts as one can tell apart: with fewer of them nothing would be off by more than a third of a pixel, or so
    this.blade = (d, near) => blade[worn ? (d < 5 ? 2 : d < 11 ? 1 : 0) : d < 8 * Math.min(1, near) ? 3 : d < Math.min(20, 15 * near) ? 2 : d < 50 * Math.min(1, near) ? 1 : 0]!;
    // a leaf that is not folded has no lobes and no veins either, and one would see that from close by
    this.leaf = (d) => leaf[d < (worn ? 9 : 16) ? 1 : 0]!;
    const lod = (from: number, n: number, full: number, make: Make, scene: THREE.Scene, order: number, most = 1): Lod => {
      const l = { from, make, share: Math.min(most, share(from, full)), batch: new Batch(new THREE.InstancedBufferGeometry(), make.look, scene, order) };
      dress(l, make, n);
      return l;
    };
    const plant: { key: string; model: Parameters<typeof plantGeometry>[0]; less?: Parameters<typeof plantGeometry>[0]; look: THREE.Material }[] = [];
    const seaList: { key: string; model: Parameters<typeof plantGeometry>[0]; less: Parameters<typeof plantGeometry>[0]; look: THREE.Material }[] = [];
    this.sow = () => {
      const scene = new THREE.Scene();
      scene.matrixWorldAutoUpdate = false;
      return {
        scene, grass: (worn ? [0, 5, 11, 20] : steps(fullGrass, this.reach.grass)).map((d) => lod(d, blades, fullGrass, this.blade(d, 1), scene, d)),
        leaves: (worn ? [0, 9, 14, 22] : steps(fullLeaves, this.reach.leaves)).map((d) => lod(d, twigs, fullLeaves, this.leaf(d, 1), scene, d - 0.5)),
        plants: new Map(plant.map(({ key, model, look }) => [key, new Batch(plantGeometry(model), look, scene, 5)])),
        afar: worn ? new Map(plant.map(({ key, less, look }) => [key, new Batch(plantGeometry(less!), look, scene, 6)])) : null,
        sea: new Map(seaList.map(({ key, model, look }) => [key, new Batch(plantGeometry(model), look, scene, 5)])),
        seaAfar: new Map(seaList.map(({ key, less, look }) => [key, new Batch(plantGeometry(less), look, scene, 6)])),
      };
    };
    this.shadowPlants = [new Map(), new Map()];
    if (worn || this.fringe > 0) this.coarse ??= buildPlants(true);
    for (const [key, model] of [...this.models, ...POTS.filter((k) => k !== null).map((k) => [k, this.models.get(k.slice(4))!] as const)]) {
      const kind = key.startsWith('pot:') ? 5 : cropKind(key) ? cropKind(key) : key === 'bramble' ? 2 : key === 'reed' ? 3 : key === 'spines' ? 4 : 0;
      const m = make('plants', PLANT_VS, this.uPlants, { PLANT: 1 }, 1, false), s = make('plant shadow', PLANT_VS, this.uPlants, { PLANT: 1 }, 1, true);
      if (key === 'tallgrass' || key === 'drygrass') m.defines.GRASS = 1;
      m.uniforms.uPlant!.value = s.uniforms.uPlant!.value = kind;
      const less = this.coarse?.get(key.slice(key.startsWith('pot:') ? 4 : 0));
      plant.push({ key, model, less, look: m });
      // the second map is too coarse for thin stalks
      this.shadowPlants.forEach((map, i) => map.set(key, new Batch(plantGeometry((i && less) || model), s, this.shadows[i]!)));
    }
    this.shadowSea = new Map();
    for (const [key, model] of this.seaModels) {
      const kind = key === 'kelp' ? 7 : 6;
      const m = make('plants', PLANT_VS, this.uSea, { PLANT: 1 }, 1, false), s = make('plant shadow', PLANT_VS, this.uSea, { PLANT: 1 }, 1, true);
      m.uniforms.uPlant!.value = s.uniforms.uPlant!.value = kind;
      const less = this.coarseSea.get(key)!;
      seaList.push({ key, model, less, look: m });
      this.shadowSea.set(key, new Batch(plantGeometry(less), s, this.shadows[0]!));
    }
    this.seen = this.sow();
    // which of these are worn depends on how fine the picture is, and that changes on the way. One of each that is never seen, so that all of them are known, see rehearsal.ts
    if (!worn) for (const make of [...blade, ...leaf]) lod(0, 0, 1, make, this.seen.scene, 0).batch.flush();
    this.gbuffer = this.seen.scene;
    this.density = density;
    if (worn) this.plenty(1);
    // only some of the blades and leaves cast a shadow, in the second map even fewer
    const casting = (n: number, full: number, reach: number, most: number, make: Make, scene: THREE.Scene) => steps(1.25 * full / Math.pow(most, 1 / 1.35), reach).map((d) => lod(d, n, full, make, scene, 0, most));
    this.shadowGrass = density < 0.55 ? [] : casting(blades, fullGrass, this.reach.grass, 0.34, { look: make('grass shadow', GRASS_VS, this.uGrass, { SEG: 2 }, 0.34, true), index: blade[1]!.index, each: 9 }, this.shadows[0]!);
    this.shadowLeaves = [0.75, 0.4].map((most, i) => casting(twigs, fullLeaves, this.reach.leaves, most, { look: make('leaf shadow', LEAF_VS, this.uLeaf, {}, most, true), index: leaf[0]!.index, each: 6 }, this.shadows[i]!));
    this.blades = blades;
    this.twigs = twigs;
  }
  /** How blades and leaves are made some way off. `near`: how many times finer the picture is than one that is 1080 pixels high. */
  private blade!: (d: number, near: number) => Make;
  private leaf!: (d: number, near: number) => Make;
  /** How many of them there are on a block next to the eye. */
  private blades = 0;
  private twigs = 0;

  update(f: FrameInfo) { this.gather(f, this.seen); }
  glass(f: FrameInfo | null) {
    if (f) this.gather(f, (this.mirrored ??= this.sow()));
    this.gbuffer = (f ? this.mirrored! : this.seen).scene;
  }
  private gather(f: FrameInfo, to: Growth) {
    const { grass, leaves, plants, afar, sea, seaAfar } = to;
    const all = [...grass, ...leaves].map((l) => l.batch).concat([...plants.values()], afar ? [...afar.values()] : [], [...sea.values()], [...seaAfar.values()]);
    for (const b of all) b.n = 0;
    if (this.fringe >= 0) { // in a headset it always stays the same
      const fine = 0.001345 / G.uPix.value;
      for (const [lods, how, n] of [[grass, this.blade, this.blades], [leaves, this.leaf, this.twigs]] as const) for (const l of lods) { const make = how(l.from, fine); if (make !== l.make) dress(l, make, n); }
    }
    const eye = f.eye, within = [f.planes], submerged = G.uSubmerged.value > 0.5, seaReach = submerged ? Math.min(this.reach.sea, 54) : this.reach.sea;
    this.uSea.value.z = seaReach;
    const far = Math.max(this.reach.grass, this.reach.leaves, seaReach), near = f.view.visible.filter((t) => t.level === 0 && t.chunk);
    const d2 = (t: Tile) => (t.x + 16 - eye.x) ** 2 + (t.z + 16 - eye.z) ** 2;
    near.sort((a, b) => d2(a) - d2(b));
    for (const t of near) {
      if (Math.sqrt(d2(t)) > far + 23) continue;
      for (let i = 0; i < 16; i++) {
        const x0 = t.x + (i & 3) * 8, z0 = t.z + (i >> 2) * 8, g = t.grass!, l = t.leaves!, p = t.plants!, s = t.sea;
        if (g.tiles[i + 1]! > g.tiles[i]!) { const d = away(g, i, x0, z0, f, within, this.reach.grass, 0.6); if (d >= 0) mow(grass, d, g, i, t, f, within); }
        if (l.tiles[i * 6 + 6]! > l.tiles[i * 6]!) {
          const d = away(l, i, x0, z0, f, within, this.reach.leaves, 0.3);
          if (d >= 0) {
            const b = pick(leaves, d), y0 = l.span[i * 2]!, y1 = l.span[i * 2 + 1]! + 1, seen = [eye.x > x0, eye.x < x0 + 8, eye.y > y0, eye.y < y1, eye.z > z0, eye.z < z0 + 8];
            for (let k = 0; k < 6; k++) { const lo = l.tiles[i * 6 + k]!, hi = l.tiles[i * 6 + k + 1]!; if (hi > lo && seen[k]) b.add(l.data, lo, hi); }
          }
        }
        if (p.tiles[i + 1]! > p.tiles[i]!) { const d = away(p, i, x0, z0, f, within, this.reach.plants, 0.6); if (d >= 0) this.addPlants(plants, afar, p, i, t, f, within); }
        if (s && s.tiles[i + 1]! > s.tiles[i]!) {
          const d = away(s, i, x0, z0, f, within, seaReach, 0.6);
          if (d >= 0) {
            const waterY = t.seaTop?.[i] || s.span[i * 2 + 1]! + 1;
            this.addSea(seaDetailed(eye.y, submerged, waterY, d, this.seaLod) ? sea : seaAfar, s, s.tiles[i]!, s.tiles[i + 1]!);
          }
        }
      }
    }
    let n = 0;
    for (const b of all) { b.flush(); n += b.n; }
    if (to === this.seen) this.instances = n;
  }

  /** Each plant is made of hundreds of corners, so every single one is worth a look at whether it is there to be seen. */
  private addPlants(near: Map<string, Batch>, afar: Map<string, Batch> | null, p: DetailSet, i: number, t: Tile, f: FrameInfo, within: readonly Float64Array[]) {
    for (let k = p.tiles[i]!; k < p.tiles[i + 1]!; k++) {
      const key = plantKey(p.data[k * 4 + 2]!), d = key ? blockAway(p.data[k * 4]!, t, f, within, -0.4, 1.7) : -1;
      if (d >= 0) (afar && d > this.plain ? afar : near).get(key!)!.one(p.data, k);
    }
  }
  /** Plants further away than this are made of less. */
  private plain = 3;

  private addSea(to: Map<string, Batch>, s: DetailSet, lo: number, hi: number) {
    for (let k = lo; k < hi; k++) { const key = seaKey(s.data[k * 4 + 2]!); if (key) to.get(key)!.one(s.data, k); }
  }

  shadow(c: CascadeView, f: FrameInfo): THREE.Scene | null {
    if (c.index > this.fringe) return null;
    const leaves = this.shadowLeaves[c.index]!, plants = this.shadowPlants[c.index]!, grass = c.index === 0 ? this.shadowGrass : [], sea = c.index === 0 ? this.shadowSea : null;
    const all = [...grass, ...leaves].map((l) => l.batch).concat([...plants.values()], sea ? [...sea.values()] : []);
    for (const b of all) b.n = 0;
    const { origin: o } = f, { casters, dir } = c, { reach } = this, lit = [dir.x > 0, dir.x < 0, true, false, dir.z > 0, dir.z < 0];
    const submerged = G.uSubmerged.value > 0.5;
    for (const t of f.view.active) {
      if (t.level !== 0 || !t.chunk || !boxInAny(casters, t.x - 1 - o.x, t.yMin - 1 - o.y, t.z - 1 - o.z, t.x + 33 - o.x, t.yMax + 1 - o.y, t.z + 33 - o.z)) continue;
      for (let i = 0; i < 16; i++) {
        const x0 = t.x + (i & 3) * 8, z0 = t.z + (i >> 2) * 8, g = t.grass!, l = t.leaves!, p = t.plants!, s = t.sea;
        if (grass.length && g.tiles[i + 1]! > g.tiles[i]!) { const d = away(g, i, x0, z0, f, casters, reach.grass, 0.6); if (d >= 0) mow(grass, d, g, i, t, f, casters); }
        if (l.tiles[i * 6 + 6]! > l.tiles[i * 6]!) {
          const d = away(l, i, x0, z0, f, casters, reach.leaves, 0.3);
          if (d >= 0) { const b = pick(leaves, d); for (let k = 0; k < 6; k++) { const lo = l.tiles[i * 6 + k]!, hi = l.tiles[i * 6 + k + 1]!; if (hi > lo && lit[k]) b.add(l.data, lo, hi); } }
        }
        if (p.tiles[i + 1]! > p.tiles[i]! && away(p, i, x0, z0, f, casters, reach.plants, 0.6) >= 0) this.addPlants(plants, null, p, i, t, f, casters);
        if (sea && s && s.tiles[i + 1]! > s.tiles[i]! && away(s, i, x0, z0, f, casters, reach.sea, 0.6) >= 0) {
          const waterY = t.seaTop?.[i] || s.span[i * 2 + 1]! + 1;
          if (submerged || f.eye.y - waterY <= this.seaLod.surface + 4) this.addSea(sea, s, s.tiles[i]!, s.tiles[i + 1]!);
        }
      }
    }
    for (const b of all) b.flush();
    return this.shadows[c.index]!;
  }
}
