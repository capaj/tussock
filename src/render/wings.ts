import * as THREE from 'three';
import { DEPTH, type Deferred } from './deferred.ts';
import type { FrameInfo, Layer } from './engine.ts';
import type { PartLight } from './fur.ts';
import { shader } from './gfx.ts';
import type { CascadeView } from './shadows.ts';
import { SHADOW_VP } from './terrain.ts';
import { inSight } from './worldview.ts';

type V3 = readonly [number, number, number];

/** What a sheet is. The feathers of an arm, the fan of a hand, the fan of a tail; both wings of a butterfly; the clear wings of insects. */
export const Sheet = { Arm: 0, Hand: 1, Tail: 2, Fore: 3, Hind: 4, Bee: 5, Dragon: 6 } as const;

/**
 * A thin, flat part: wings and tails. It lies in the plane of x, along which it is `span` metres long, and z, the side
 * that goes first through the air; y is the upper side.
 */
export interface Card {
  sheet: number;
  span: number;
  chord: number;
  /** How many feathers. */
  n: number;
  /** Feathers: main colour, colour of the small ones in front, colour of the markings. */
  a: V3;
  b: V3;
  c: V3;
  /** Markings of feathers, see `mark` in the shader; which butterfly. */
  look: number;
  /** Hands: 0 rounded .. 1 pointed. Tails: below 0 forked, above 0 the middle feathers are the longest. */
  point: number;
  /** 0..1 how far the ends of the feathers stand apart, like fingers. */
  notch: number;
}

const FLOATS = 40, NX = 10, NZ = 3, VERTS = NX * NZ * 6;
const ATTRS = ['aR0', 'aR1', 'aR2', 'aSize', 'aForm', 'aA', 'aB', 'aC', 'aAmb', 'aBounce'] as const;

const VS = /* glsl */ `
in vec4 aR0, aR1, aR2; // rows of the sheet to render space transform
in vec4 aSize;   // span, chord, which sheet, seed
in vec4 aForm;   // how far the end bends up, 0..1 spread, number of feathers, notch
in vec4 aA, aB, aC; // colours; look, point, opacity
in vec4 aAmb;    // sky, warm, cool, hurt flash
in vec4 aBounce; // rgb, which moving thing it is
#ifdef SHADOW
uniform mat4 uShadowVP;
#endif
out vec3 vW, vN, vX, vZ; out vec2 vP; flat out vec4 vSize, vForm, vA, vB, vC, vAmb; flat out vec3 vBounce; flat out float vPart;
const vec2 QUAD[6] = vec2[6](vec2(0, 0), vec2(1, 0), vec2(1, 1), vec2(0, 0), vec2(1, 1), vec2(0, 1));
const vec4 AREA[7] = vec4[7](vec4(-0.06, 1.06, 0.26, -1.04), vec4(-0.20, 1.03, 0.20, -1.06), vec4(-0.06, 1.12, 1.0, -1.0), vec4(-0.02, 1.08, 1.0, -0.24), vec4(-0.04, 1.02, 0.30, -1.42), vec4(-0.02, 1.02, 0.5, -0.5), vec4(-0.02, 1.02, 0.5, -0.5));
void main() {
  int q = gl_VertexID / 6; vec2 g = (vec2(q % ${NX}, q / ${NX}) + QUAD[gl_VertexID - q * 6]) / vec2(${NX}.0, ${NZ}.0); vec4 area = AREA[int(aSize.z + 0.5)];
  vec2 p = vec2(mix(area.x, area.y, g.x) * aSize.x, mix(area.z, area.w, g.y) * aSize.y); vP = p; float s = max(p.x, 0.0) / aSize.x, k = p.y / aSize.y, rise = aForm.x * s * s * aSize.x, slope = 2.0 * aForm.x * s, arch = 0.0, lean = 0.0;
  if (aSize.z < 1.5) { arch = -0.16 * k * k * aSize.y; lean = -0.32 * k; if (aSize.z < 0.5) p.y *= mix(0.60, 1.0, aForm.y); } // an arm and a hand are hollow below; the feathers of a folded arm close up
  vec3 X = vec3(aR0.x, aR1.x, aR2.x), Y = vec3(aR0.y, aR1.y, aR2.y), Z = vec3(aR0.z, aR1.z, aR2.z); vec4 l = vec4(p.x, rise + arch, p.y, 1.0);
  vW = vec3(dot(aR0, l), dot(aR1, l), dot(aR2, l)); vN = normalize(Y - X * slope - Z * lean); vX = normalize(X); vZ = normalize(Z); vSize = aSize; vForm = aForm; vA = aA; vB = aB; vC = aC; vAmb = aAmb; vBounce = aBounce.rgb; vPart = aBounce.a;
#ifdef SHADOW
  gl_Position = uShadowVP * vec4(vW, 1.0); gl_Position.z = max(gl_Position.z, -gl_Position.w);
#else
  gl_Position = uViewProj * vec4(vW, 1.0);
#endif
}`;

const FEATHERS = /* glsl */ `
in vec3 vW, vN, vX, vZ; in vec2 vP; flat in vec4 vSize, vForm, vA, vB, vC, vAmb; flat in vec3 vBounce;
float rnd(float a, float b) { return hash4(hashU(uvec3(uint(a * 13.0 + 64.0), uint(b * 7.0 + 64.0), uint(vSize.w * 255.0)))).x; }
// one feather, seen from above: x across it from -1 to 1, y along it from 0 to 1, both also in metres
vec3 vane(vec3 c, float x, float y, float along, float across, float id, inout vec2 tilt, inout float ao, vec2 dir) {
  float barbs = along + abs(across) * 1.1, fine = sat(1.6 - fwidth(barbs) * 420.0), s = sin(barbs * 1500.0 + vnoise(vec2(barbs * 90.0, id * 5.0)) * 5.0);
  c *= 1.0 + (0.10 * s + 0.22 * (vnoise(vec2(barbs * 160.0, id * 9.0 + 3.0)) - 0.5)) * fine; c *= 0.90 + 0.22 * rnd(id, 3.0);
  float shaft = smoothstep(0.10, 0.03, abs(x)) * sat(1.4 - fwidth(x) * 5.0); c = mix(c, c * 0.45 + 0.05, shaft * 0.75); tilt += vec2(-dir.y, dir.x) * x * 0.38; ao *= 0.80 + 0.20 * smoothstep(1.0, 0.55, abs(x)); return c; }
vec3 mark(vec3 c, float id, float n, float y, float along, float x) { // 1 bars on the small feathers, 2 barred, 3 dark ends, 4 a bright patch, 5 pale with dark ends, 6 a band at the end, 7 pale outside
  int look = int(vA.a + 0.5); vec3 m = vC.rgb;
  if (look == 2) c = mix(c, m, smoothstep(0.1, 0.45, sin(along * 6.2831853 / (vSize.y * 0.30) + x * 0.8)) * 0.85);
  else if (look == 3) { float k = smoothstep(0.52 + 0.30 * id / n, 0.60 + 0.30 * id / n, y) * step(id, 5.5); c = mix(c, m, k); if (id < 2.5 && abs(y - 0.90 + 0.04 * id) < 0.035) c = vec3(0.85); }
  else if (look == 5) c = mix(m, c, max(smoothstep(0.86, 0.90, y), smoothstep(0.55, 0.85, abs(x)) * 0.8));
  else if (look == 6) c = mix(c, m, smoothstep(0.76, 0.80, y) * smoothstep(0.98, 0.94, y));
  else if (look == 7) c = mix(c, m, step(min(id, n - 1.0 - id), 0.5));
  else c = mix(c, m, smoothstep(0.80, 0.97, abs(x)) * 0.30); return c; }
bool arm(bool top, out vec3 c, inout vec2 tilt, inout float ao) { // rows of small feathers lie over the long ones like tiles
  float u = vP.x / vSize.x, v = 0.24 - vP.y / vSize.y, n = vForm.z, wide = vSize.x / n; int look = int(vA.a + 0.5); if (u < -0.03 || u > 1.03 || v < 0.0) return true;
  v /= 1.22; float rows = top ? 4.0 : 3.0, reach = top ? 0.56 : 0.42;
  for (float r = 0.0; r < rows; r++) { float m = n * (2.6 - r * 0.45), q = u * m + r * 0.5, id = floor(q), x = fract(q) * 2.0 - 1.0, end = reach * (r + 1.0) / rows * (0.94 + 0.10 * rnd(id, r)), k = v - end + 0.055 * x * x * abs(x);
    if (k < 0.0) { float y = sat(1.0 + k / (reach / rows)); c = vane(mix(vB.rgb, vA.rgb, 0.10 * r), x, y, y * vSize.y * 0.16, x * vSize.x / m * 0.5, id + r * 31.0, tilt, ao, vec2(0.0, -1.0)); ao *= 0.62 + 0.38 * smoothstep(0.0, 0.55, y); c = mix(c, vC.rgb, look == 1 && r > 1.5 ? smoothstep(0.62, 0.74, y) : smoothstep(0.72, 1.0, y) * 0.22); if (look == 4 && r > rows - 1.5) c = mix(c, vec3(0.75), smoothstep(0.7, 0.8, y)); return false; } }
  float q = u * n, id = floor(q), x = fract(q) * 2.0 - 1.0, end = (0.965 + 0.05 * rnd(id, 9.0)) * mix(0.93, 1.0, smoothstep(1.0, 0.3, u)); if (v > end - 0.05 * x * x * x * x) return true;
  c = vane(vA.rgb, x, v, v * vSize.y, x * wide * 0.5, id, tilt, ao, vec2(0.0, -1.0)); ao *= 0.60 + 0.40 * smoothstep(reach, reach + 0.12, v);
  if (look == 4) { c = v < 0.90 ? vC.rgb * (0.7 + 0.6 * abs(x)) : vec3(0.78); if (abs(v - 0.88) < 0.022) c = vec3(0.02); } else if (look != 3 && look != 5) c = mark(c, id, n, v, v * vSize.y, x); return false; }
bool fan(bool top, bool tail, out vec3 c, inout vec2 tilt, inout float ao) { // feathers that spread from a hand or a rump
  int n = int(vForm.z + 0.5); float L = vSize.x, chord = vSize.y, open = vForm.y, point = vB.a, gap = 9.0, step_ = (tail ? 0.95 : 1.42) / float(n - 1) * mix(tail ? 0.10 : 0.05, 1.0, open), w0 = tail ? max(L * 0.95 / float(n - 1) * 0.62, chord * 0.22) : max(L * 1.42 / float(n - 1) * 0.50, chord * 0.17);
  for (int i = 0; i < n; i++) {
    int k = tail ? ((i & 1) == 0 ? (n - 1) / 2 - i / 2 : (n - 1) / 2 + (i + 1) / 2) : top ? n - 1 - i : i; if (tail && !top) k = i < (n + 1) / 2 ? i / 1 : n - 1 - (i - (n + 1) / 2); float q = float(k) / float(n - 1), side = q * 2.0 - 1.0, a, len; vec2 o;
    if (tail) { a = side * 0.5 * step_ * float(n - 1); o = vec2(0.0, -side * w0 * mix(0.75, 0.45, open)); len = L * (1.0 - max(point, 0.0) * abs(side) * 0.75 + min(point, 0.0) * (1.0 - side * side) * 0.62) * (0.985 + 0.03 * rnd(float(k), 1.0)); }
    else { a = 0.03 + float(k) * step_; float hand = L * 0.26; o = vec2(hand * (1.0 - q), -0.02 * chord - q * w0 * 0.85 * (1.0 - open)); len = mix(L - hand, chord, smoothstep(0.0, 1.0, mix(q, sqrt(q), point * 0.6))) * (1.0 - (1.0 - point) * 0.20 * sq(max(1.0 - float(k) / 2.6, 0.0))) * (0.985 + 0.03 * rnd(float(k), 1.0)); }
    vec2 e = vec2(cos(a), -sin(a)), d = vP - o; float t = dot(d, e), x = d.x * e.y - d.y * e.x, y = t / len, w = w0 * (0.55 + 0.45 * smoothstep(0.0, 0.3, y)) * (1.0 - vForm.w * 0.62 * smoothstep(0.42, 0.60, y) * (tail ? 0.0 : smoothstep(0.75, 0.35, q))), left = len - t, r = left < w ? pow(max(1.0 - pow(1.0 - left / w, 2.6), 0.0), 0.42) : 1.0;
    if (t < -0.06 * L || left <= 0.0) continue; float m = abs(x) / max(w * r, 1e-5); if (m >= 1.0) { gap = min(gap, abs(x) - w * r); continue; }
    float id = tail ? float(k) : float(k); c = vane(vA.rgb, x / w, y, t, x, id, tilt, ao, e); c = mark(c, id, float(n), y, t, x / w); ao *= 0.52 + 0.48 * sat(gap / (w0 * 0.55));
    if (!tail) { float s = length(vP) / (chord * 0.40); if (s < 1.0 + 0.10 * sin(a * 40.0)) { c = mix(vB.rgb, vC.rgb, int(vA.a + 0.5) == 1 ? smoothstep(0.80, 0.90, s) : 0.0) * (0.86 + 0.25 * vnoise(vP * 420.0)); ao *= 0.72 + 0.28 * smoothstep(1.0, 0.7, s); } }
    return false; }
  return true; }
`;

/** Wings of butterflies: where they end and what is painted on them. x goes outwards and y forwards, both about 0 to 1. */
const BUTTERFLIES = /* glsl */ `
float smax(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return max(a, b) + h * h * k * 0.25; }
float dot_(vec2 p, vec2 c, float r) { float d = length(p - c); return smoothstep(r, r * 0.82, d); }
vec3 ring(vec3 c, vec2 p, vec2 at, float r, vec3 outer, vec3 mid, vec3 core) { float d = length(p - at) / r; c = mix(c, outer, smoothstep(1.0, 0.92, d)); c = mix(c, mid, smoothstep(0.74, 0.66, d)); return mix(c, core, smoothstep(0.42, 0.34, d)); }
// distance to the rim, negative inside
float rim(int sp, bool hind, vec2 p) {
  if (!hind) {
    float tipY = sp == 1 || sp == 4 ? 0.68 : 0.78, lead = p.y - (0.05 + 1.06 * p.x - 0.33 * p.x * p.x) * (tipY / 0.78), hook = sp == 0 ? 0.045 * smoothstep(0.45, 0.70, p.y) : sp == 2 || sp == 3 ? 0.03 * cos(p.y * 9.0) : sp == 7 ? 0.05 * smoothstep(0.4, 0.75, p.y) : 0.0;
    float outer = p.x - (0.83 + 0.24 * p.y - 0.09 * sin(sat(p.y / tipY) * 3.14159) * (sp == 1 || sp == 4 ? -0.4 : 1.0) + hook), inner = -(p.y + 0.035 + 0.10 * p.x); return smax(smax(lead * 0.72, outer * 0.96, 0.10), inner, 0.05); }
  vec2 q = p - vec2(0.40, -0.40); q = vec2(q.x * 0.92 - q.y * 0.28, q.y * 0.94 + q.x * 0.30); float a = atan(q.y, q.x), R = 0.445 + 0.035 * cos(a * 2.0 + 0.6), f = length(q) - R;
  if (sp == 2 || sp == 3) f += 0.014 * cos(a * 11.0) + (a < -1.0 && a > -1.75 ? -0.05 * (1.0 - abs(a + 1.375) / 0.375) : 0.0); else if (sp == 5 || sp == 0) f += 0.012 * cos(a * 12.0);
  if (sp == 5) f = min(f, length((p - vec2(0.46 + 0.10 * sat((-p.y - 0.8) / 0.4), -0.98)) * vec2(1.0, 0.24)) - 0.040); if (sp == 0) f = min(f, length(p - vec2(0.42, -0.82)) - 0.055);
  if (sp == 7) { float s = sat((-p.y - 0.55) / 0.85); f = min(f, max(abs(p.x - 0.36 - 0.10 * sin(s * 3.4)) - mix(0.15, 0.052, smoothstep(0.0, 0.5, s)) - 0.03 * smoothstep(0.75, 1.0, s), max(-p.y - 1.38, p.y + 0.5))); }
  return smax(f, -(p.x + 0.0), 0.05); }
vec3 paint(int sp, bool hind, bool top, vec2 p, float m, float seed, out float shine) {
  float th = atan(p.y - (hind ? 0.06 : -0.05), p.x + 0.02), r = length(p), n0 = vnoise(p * 170.0 + seed * 40.0), n1 = vnoise(p * 9.0 + 3.0), nv = hind ? 3.2 : 5.2, veinT = th * nv + (hind ? 0.3 : 0.1); shine = 0.0;
  float vein = smoothstep(0.075, 0.02, abs(fract(veinT) - 0.5) * r / nv * 3.2) * smoothstep(0.16, 0.34, r), cell = smoothstep(0.022, 0.006, abs(length((p - (hind ? vec2(0.20, -0.18) : vec2(0.30, 0.20))) * (hind ? vec2(1.0, 1.0) : vec2(0.72, 1.35))) - (hind ? 0.20 : 0.21))); vec3 K = vec3(0.018, 0.013, 0.012), c;
  if (sp == 0) { // brimstone
    c = top ? vec3(0.86, 0.80, 0.075) : vec3(0.62, 0.68, 0.22); c *= 0.92 + 0.16 * n1; c = mix(c, c * 0.72, max(vein, cell) * (top ? 0.35 : 0.6)); c = mix(c, vec3(0.90, 0.30, 0.02), dot_(p, hind ? vec2(0.36, -0.34) : vec2(0.50, 0.33), 0.036)); }
  else if (sp == 1) { // white
    c = top ? vec3(0.86, 0.85, 0.77) : hind ? vec3(0.78, 0.74, 0.42) : vec3(0.85, 0.84, 0.72); c = mix(c, c * 0.80, max(vein, cell) * 0.4); c = mix(c, vec3(0.16, 0.15, 0.14), smoothstep(0.40, 0.10, r) * 0.35 * float(top));
    if (!hind) { c = mix(c, vec3(0.055, 0.05, 0.05), smoothstep(0.90, 0.98, p.x * 0.55 + p.y * 0.72 + 0.03 * n0) * (top ? 1.0 : 0.25)); c = mix(c, K * 2.0, max(dot_(p, vec2(0.62, 0.34), 0.052), dot_(p, vec2(0.58, 0.09), 0.046)) * (top ? 1.0 : 0.8)); } else c = mix(c, K * 2.0, dot_(p, vec2(0.44, 0.0), 0.045) * float(top)); }
  else if (sp == 2) { // tortoiseshell
    if (!top) { c = mix(vec3(0.030, 0.022, 0.017), vec3(0.16, 0.105, 0.06), smoothstep(0.42, 0.62, r + 0.10 * (n1 - 0.5)) * (hind ? 0.55 : 1.0)); c *= 0.75 + 0.5 * n0; }
    else { c = vec3(0.86, 0.235, 0.022) * (0.90 + 0.2 * n1); vec3 Y = vec3(0.90, 0.62, 0.16);
      if (!hind) { float e = 0.05 + 1.06 * p.x - 0.33 * p.x * p.x - p.y, band = step(e, 0.20); c = mix(c, Y, band * smoothstep(0.03, 0.05, e)); float blot = max(max(dot_(p, vec2(0.24, 0.25), 0.095), dot_(p, vec2(0.47, 0.42), 0.095)), dot_(p, vec2(0.70, 0.60), 0.080)); c = mix(c, K, max(blot, step(e, 0.03))); c = mix(c, vec3(0.88, 0.86, 0.80), dot_(p, vec2(0.83, 0.68), 0.036)); c = mix(c, K, max(dot_(p, vec2(0.60, 0.26), 0.042), max(dot_(p, vec2(0.57, 0.10), 0.040), dot_(p, vec2(0.38, 0.05), 0.075)))); }
      else c = mix(c, K, smoothstep(0.36, 0.27, r + 0.05 * n1)); c = mix(c, vec3(0.16, 0.06, 0.03), smoothstep(0.62, 0.44, r) * 0.25);
      c = mix(c, K, smoothstep(0.125, 0.105, m)); float s = abs(fract(veinT) - 0.5); c = mix(c, vec3(0.05, 0.24, 0.80), smoothstep(0.018, 0.010, abs(m - 0.070)) * smoothstep(0.12, 0.2, s)); c = mix(c, vec3(0.30, 0.20, 0.12), smoothstep(0.028, 0.018, m)); } }
  else if (sp == 3) { // peacock
    if (!top) { c = vec3(0.020, 0.016, 0.014) * (0.6 + 1.1 * n0) + 0.012 * sin(r * 70.0 + n1 * 9.0) * 0.6; c = max(c, 0.004); }
    else { c = vec3(0.36, 0.040, 0.020) * (0.82 + 0.36 * n1); c = mix(c, vec3(0.13, 0.05, 0.03), smoothstep(0.085, 0.055, m)); vec3 B = vec3(0.09, 0.20, 0.80), Y = vec3(0.88, 0.66, 0.24);
      if (!hind) { float e = 0.05 + 1.06 * p.x - 0.33 * p.x * p.x - p.y; c = mix(c, K, step(e, 0.045)); c = mix(c, K, max(dot_(p, vec2(0.26, 0.25), 0.075), dot_(p, vec2(0.46, 0.40), 0.085))); c = mix(c, Y, max(dot_(p, vec2(0.36, 0.34), 0.040), dot_(p, vec2(0.58, 0.50), 0.045))); c = ring(c, p, vec2(0.76, 0.50), 0.155, Y, K * 1.5, mix(B, vec3(0.45, 0.10, 0.28), smoothstep(-0.05, 0.05, p.x - 0.76))); for (int i = 0; i < 4; i++) c = mix(c, vec3(0.8, 0.82, 0.85), dot_(p, vec2(0.80 - 0.018 * float(i), 0.36 - 0.10 * float(i)), 0.017)); }
      else { c = mix(c, vec3(0.13, 0.05, 0.03), smoothstep(0.40, 0.26, r)); c = ring(c, p, vec2(0.56, -0.23), 0.165, vec3(0.62, 0.50, 0.36), K, B * 1.1); c = mix(c, vec3(0.35, 0.50, 0.95), dot_(p, vec2(0.59, -0.19), 0.035)); } } }
  else if (sp == 4) { // blue
    if (top) { c = mix(vec3(0.075, 0.16, 0.80), vec3(0.20, 0.28, 0.92), sat(r * 0.9)) * (0.88 + 0.24 * n0); c = mix(c, c * 0.55, max(vein, cell) * 0.55); c = mix(c, K, smoothstep(0.055, 0.040, m)); c = mix(c, vec3(0.86, 0.86, 0.90), smoothstep(0.026, 0.018, m)); shine = 1.0; }
    else { c = vec3(0.40, 0.345, 0.27) * (0.9 + 0.2 * n1); c = mix(c, vec3(0.20, 0.33, 0.55), smoothstep(0.32, 0.10, r) * 0.8); float k = fract(veinT) - 0.5; vec2 s = vec2(k * r / nv * 2.4, m); c = mix(c, vec3(0.90, 0.36, 0.04), smoothstep(0.045, 0.034, length(s - vec2(0.0, 0.085)))); c = mix(c, K, smoothstep(0.018, 0.012, length(s - vec2(0.0, 0.052)))); float d = length(s - vec2(0.0, 0.22)); c = mix(c, vec3(0.85), smoothstep(0.040, 0.032, d)); c = mix(c, K, smoothstep(0.024, 0.018, d)); c = mix(c, vec3(0.86), smoothstep(0.024, 0.016, m)); } }
  else if (sp == 5) { // swallowtail
    vec3 Y = top ? vec3(0.90, 0.76, 0.26) : vec3(0.90, 0.82, 0.44); c = Y * (0.94 + 0.12 * n1); c = mix(c, K, max(vein * 0.95, cell * 0.95) * (top ? 1.0 : 0.75)); float s = abs(fract(veinT) - 0.5);
    if (!hind) { c = mix(c, K, smoothstep(0.30, 0.22, r)); c = mix(c, mix(K, Y, 0.18 * n0), smoothstep(0.155, 0.14, m)); c = mix(c, Y, smoothstep(0.030, 0.020, abs(m - 0.062)) * smoothstep(0.08, 0.16, s)); float e = 0.05 + 1.06 * p.x - 0.33 * p.x * p.x - p.y; c = mix(c, K, smoothstep(0.03, 0.05, abs(e - 0.13)) < 0.5 && p.x > 0.36 && fract(p.x * 4.4) < 0.42 ? 1.0 : 0.0); }
    else { c = mix(c, K, smoothstep(0.215, 0.20, m)); c = mix(c, vec3(0.10, 0.26, 0.82), smoothstep(0.035, 0.02, abs(m - 0.15)) * smoothstep(0.05, 0.15, s)); c = mix(c, Y, smoothstep(0.028, 0.018, abs(m - 0.050)) * smoothstep(0.08, 0.16, s)); c = ring(c, p, vec2(0.16, -0.68), 0.085, K, vec3(0.80, 0.10, 0.03), vec3(0.85, 0.16, 0.05)); } }
  else if (sp == 6) { // milkweed
    c = (top ? vec3(0.90, 0.30, 0.020) : vec3(0.88, 0.50, 0.17)) * (0.9 + 0.2 * n1); float v = smoothstep(0.12, 0.06, abs(fract(veinT) - 0.5) * r / nv * 3.2) * smoothstep(0.12, 0.26, r); c = mix(c, K, max(v, smoothstep(0.034, 0.016, abs(length((p - (hind ? vec2(0.20, -0.18) : vec2(0.30, 0.20))) * (hind ? vec2(1.0) : vec2(0.72, 1.35))) - (hind ? 0.20 : 0.21)))));
    if (!hind) { float apex = smoothstep(0.90, 0.94, p.x * 0.62 + p.y * 0.66); c = mix(c, K, apex); c = mix(c, vec3(0.92, 0.62, 0.30), max(dot_(p, vec2(0.80, 0.62), 0.042), dot_(p, vec2(0.90, 0.52), 0.036)) ); float e = 0.05 + 1.06 * p.x - 0.33 * p.x * p.x - p.y; c = mix(c, K, step(e, 0.035)); }
    c = mix(c, K, smoothstep(0.115, 0.10, m)); vec2 s = vec2((fract(veinT * 2.0) - 0.5) * r / nv * 1.4, m); c = mix(c, vec3(0.90), max(smoothstep(0.019, 0.013, length(s - vec2(0.0, 0.035))), smoothstep(0.019, 0.013, length(s - vec2(0.0, 0.078))))); }
  else if (sp == 7) { // moon moth
    c = vec3(0.50, 0.80, 0.50) * (0.92 + 0.16 * n1); c = mix(c, vec3(0.80, 0.92, 0.80), smoothstep(0.30, 0.05, r) * 0.7); c = mix(c, c * 0.75, max(vein, cell) * 0.35); if (!hind) { float e = 0.05 + 1.06 * p.x - 0.33 * p.x * p.x - p.y; c = mix(c, vec3(0.30, 0.07, 0.14), step(e, 0.05)); }
    c = ring(c, p, hind ? vec2(0.42, -0.30) : vec2(0.52, 0.42), 0.055, vec3(0.62, 0.42, 0.10), vec3(0.85, 0.80, 0.55), vec3(0.22, 0.10, 0.16)); c = mix(c, vec3(0.76, 0.74, 0.34), smoothstep(0.03, 0.015, m)); }
  else { // moth
    float z = sin(r * 26.0 + sin(th * 13.0) * 1.3 + n1 * 3.0); c = mix(vec3(0.12, 0.080, 0.050), vec3(0.40, 0.30, 0.20), 0.5 + 0.35 * z + 0.3 * (n0 - 0.5)); if (hind) c = mix(c, vec3(0.62, 0.36, 0.14), 0.45); c = ring(c, p, hind ? vec2(0.44, -0.30) : vec2(0.50, 0.32), 0.07, vec3(0.08, 0.05, 0.04), vec3(0.62, 0.45, 0.22), vec3(0.03)); c = mix(c, vec3(0.55, 0.45, 0.34), smoothstep(0.045, 0.02, m) * step(0.5, fract(veinT * 1.5))); }
  c *= 0.90 + 0.20 * vnoise(p * 210.0); return c; }
bool scales(bool hind, bool top, out vec3 c, inout vec2 tilt, inout float ao, out float shine) {
  vec2 p = vec2(vP.x / vSize.x, vP.y / vSize.y); int sp = int(vA.a + 0.5); float f = rim(sp, hind, p); shine = 0.0; if (f > 0.0) return true; c = paint(sp, hind, top, p, -f, vSize.w, shine);
  float th = atan(p.y - (hind ? 0.06 : -0.05), p.x + 0.02) * (hind ? 3.2 : 5.2); tilt += vec2(0.0, 1.0) * (fract(th + 0.3) - 0.5) * 0.18; ao *= 0.86 + 0.14 * smoothstep(0.0, 0.3, length(p)); return false; }
`;

const FS = FEATHERS + BUTTERFLIES + /* glsl */ `
#ifndef SHADOW
layout(location = 0) out vec4 oAlbedo; layout(location = 1) out vec4 oNormal; layout(location = 2) out vec3 oLight; layout(location = 3) out float oPart; flat in float vPart;
#endif
void main() {
  vec3 N = normalize(vN), c = vec3(0.0); vec2 tilt = vec2(0.0); float ao = 1.0, shine = 0.0; int kind = int(vSize.z + 0.5);
#ifdef SHADOW
  bool top = true;
#else
  bool top = dot(N, uCam - vW) > 0.0;
#endif
  if (kind == 0 ? arm(top, c, tilt, ao) : kind < 3 ? fan(top, kind == 2, c, tilt, ao) : scales(kind == 4, top, c, tilt, ao, shine)) discard;
#ifndef SHADOW
  if (!top && kind < 3) c = mix(c, vec3(luma(c)) * 0.8 + 0.10, 0.45); // paler from below
  vec3 n = normalize((top ? N : -N) + normalize(vX) * tilt.x + normalize(vZ) * tilt.y); if (shine > 0.0) c *= mix(vec3(0.55, 0.5, 0.75), vec3(1.05, 1.2, 1.15), pow(sat(dot(n, normalize(uCam - vW))), 1.5));
  c = mix(c, vec3(0.75, 0.05, 0.03), vAmb.w * 0.6); oAlbedo = vec4(sqrt(sat(c)), sat(vAmb.x * ao)); oNormal = packNR(n, 1.0, C_FOLIAGE); oLight = indirect(n, vAmb.x, vBounce, vAmb.y, vAmb.z) * c * ao; oPart = vPart / 255.0;
#endif
}`;

/** Clear wings: a skin thinner than a hair between dark veins. */
const CLEAR_FS = DEPTH + /* glsl */ `
uniform sampler2D uSceneDepth; in vec3 vW, vN, vX, vZ; in vec2 vP; flat in vec4 vSize, vForm, vA, vB, vC, vAmb; flat in vec3 vBounce; out vec4 o;
void main() {
  if (viewZ(texelFetch(uSceneDepth, ivec2(gl_FragCoord.xy), 0).r) < 1.0 / gl_FragCoord.w) discard; vec2 p = vec2(vP.x / vSize.x, vP.y / vSize.y); bool dragon = vSize.z > 5.5; float half_ = dragon ? 0.40 * pow(sat(p.x * 9.0), 0.5) * pow(sat((1.0 - p.x) * 5.0), 0.5) * (0.80 + 0.20 * sin(p.x * 2.6)) : 0.46 * pow(sat(p.x * 1.35), 0.72) * pow(sat((1.0 - p.x) * 4.2), 0.5), y = p.y + (dragon ? 0.0 : 0.05 * p.x), e = half_ - abs(y); if (e < 0.0) discard;
  float w = fwidth(p.y) + 0.004, fine = sat(1.3 - fwidth(p.x) * (dragon ? 60.0 : 22.0)), v = smoothstep(0.045 + w, 0.012, e) * (y > 0.0 ? 1.0 : 0.5); // the front edge is the strongest
  if (dragon) { v = max(v, smoothstep(0.03 + w, 0.0, abs(y - 0.10)) * 0.8); v = max(v, smoothstep(0.03 + w, 0.0, abs(y + 0.09 + 0.05 * sin(p.x * 5.0))) * 0.6); float net = max(smoothstep(0.38, 0.5, abs(fract(p.x * 21.0 + y * 3.0) - 0.5)), smoothstep(0.36, 0.5, abs(fract(y * 7.0 + 0.3 * sin(p.x * 30.0)) - 0.5))); v = max(v, net * 0.45 * fine); if (p.x > 0.80 && p.x < 0.88 && y > half_ - 0.16) v = 1.0; }
  else { v = max(v, smoothstep(0.035 + w, 0.0, abs(y - 0.12 * sin(p.x * 3.0))) * 0.7); v = max(v, smoothstep(0.035 + w, 0.0, abs(y + 0.02 + 0.22 * sin(p.x * 2.5))) * 0.55 * fine); v = max(v, smoothstep(0.03 + w, 0.0, abs(p.x - 0.62 - y * 0.5)) * 0.5 * fine); v = max(v, smoothstep(0.03 + w, 0.0, abs(p.x - 0.38 + y * 0.6)) * 0.45 * fine); }
  vec3 N = normalize(vN), V = normalize(uCam - vW), n = dot(N, V) > 0.0 ? N : -N, H = normalize(V + uLightDir); n = normalize(n + (normalize(vX) * (vnoise(vP * 95.0) - 0.5) + normalize(vZ) * (vnoise(vP * 95.0 + 9.0) - 0.5)) * 0.30 * sat(1.4 - fwidth(p.x) * 30.0));
  float sun = smoothstep(0.35, 0.95, vAmb.x), f = pow(1.0 - sat(dot(n, V)), 3.0), film = dot(n, V) * 2.6 + vnoise(p * 5.0) * 1.2; vec3 hue = 0.55 + 0.45 * cos(6.2831853 * (film + vec3(0.0, 0.33, 0.67)));
  vec3 lit = indirect(vec3(0.0, 1.0, 0.0), vAmb.x, vBounce, vAmb.y, vAmb.z) + uLightColor * 0.20 * sun, skin = vA.rgb, col = mix(skin * lit, vB.rgb * lit, v); float a = mix(0.13, 0.86, v);
  vec3 gleam = (uLightColor * sun * (pow(sat(dot(n, H)), 40.0) * 0.38 + pow(sat(dot(n, H)), 7.0) * 0.035) + skyLight(n) * vAmb.x * (0.05 + 0.5 * f)) * hue * (1.0 - v * 0.6);
  o = vec4((col * a + gleam) * vC.a, a * vC.a); }`;

/** Draws wings and tails: sheets of feathers and scales into the G-buffer, clear ones on top of the lit picture. */
export class Wings implements Layer {
  readonly gbuffer = new THREE.Scene();
  readonly forward = new THREE.Scene();
  private readonly shadowScene = new THREE.Scene();
  readonly shadows = [this.shadowScene];
  private readonly solid = new Batch();
  private readonly clear = new Batch();
  private frame!: FrameInfo;
  private readonly deferred: () => Deferred;
  private readonly depth: THREE.IUniform = { value: null };

  constructor(deferred: () => Deferred) {
    this.deferred = deferred;
    const add = (scene: THREE.Scene, b: Batch, m: THREE.RawShaderMaterial) => { const mesh = new THREE.Mesh(b.geo, m); mesh.frustumCulled = mesh.matrixAutoUpdate = mesh.visible = false; scene.matrixWorldAutoUpdate = false; scene.add(mesh); b.meshes.push(mesh); };
    add(this.gbuffer, this.solid, shader('wings', VS, FS, {}, { side: THREE.DoubleSide }));
    const dark = shader('wing shadow', VS, FS, { uShadowVP: SHADOW_VP }, { side: THREE.DoubleSide, colorWrite: false });
    dark.defines = { SHADOW: 1 };
    add(this.shadowScene, this.solid, dark);
    add(this.forward, this.clear, shader('clear wings', VS, CLEAR_FS, { uSceneDepth: this.depth }, { side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
  }

  /** m: sheet to world; a mirrored matrix makes a left wing. `bend` lifts the end, `spread` opens a fan, `alpha` thins out clear wings that are a blur. */
  add(m: THREE.Matrix4, k: Card, l: PartLight, bend = 0, spread = 1, seed = 0, alpha = 1, hurt = 0, part = 0) {
    const f = this.frame, e = m.elements, x = e[12]! - f.origin.x, y = e[13]!, z = e[14]! - f.origin.z, r = Math.max(k.span, k.chord) * 1.6, glass = k.sheet >= Sheet.Bee;
    if (glass && !inSight(f, x - r, y - r, z - r, x + r, y + r, z + r)) return;
    const b = glass ? this.clear : this.solid, i = b.slot(), d = b.data;
    d[i] = e[0]!; d[i + 1] = e[4]!; d[i + 2] = e[8]!; d[i + 3] = x;
    d[i + 4] = e[1]!; d[i + 5] = e[5]!; d[i + 6] = e[9]!; d[i + 7] = y;
    d[i + 8] = e[2]!; d[i + 9] = e[6]!; d[i + 10] = e[10]!; d[i + 11] = z;
    d[i + 12] = k.span; d[i + 13] = k.chord; d[i + 14] = k.sheet; d[i + 15] = seed;
    d[i + 16] = bend; d[i + 17] = spread; d[i + 18] = k.n; d[i + 19] = k.notch;
    d.set(k.a, i + 20); d[i + 23] = k.look;
    d.set(k.b, i + 24); d[i + 27] = k.point;
    d.set(k.c, i + 28); d[i + 31] = alpha;
    d[i + 32] = l.sky; d[i + 33] = l.warm; d[i + 34] = l.cool; d[i + 35] = hurt;
    d[i + 36] = l.r; d[i + 37] = l.g; d[i + 38] = l.b; d[i + 39] = part;
  }

  begin(f: FrameInfo) { this.frame = f; }
  update() { this.solid.flush(); this.clear.flush(); this.glass(); }
  glass() { this.depth.value = this.deferred().gbuffer.depthTexture; }
  shadow(c: CascadeView): THREE.Scene | null { return c.index < 2 && this.solid.shown ? this.shadowScene : null; }
}

class Batch {
  readonly geo = new THREE.InstancedBufferGeometry();
  readonly meshes: THREE.Mesh[] = [];
  data = new Float32Array(FLOATS * 64);
  private n = 0;
  private buffer: THREE.InstancedInterleavedBuffer | null = null;
  constructor() { this.geo.setDrawRange(0, VERTS); }
  get shown() { return this.meshes[0]!.visible; }
  slot(): number {
    if ((this.n + 1) * FLOATS > this.data.length) { const d = new Float32Array(this.data.length * 2); d.set(this.data); this.data = d; this.buffer = null; }
    return this.n++ * FLOATS;
  }
  flush() {
    for (const m of this.meshes) m.visible = this.n > 0;
    if (!this.buffer) { // also when there is nothing in it yet, see rehearsal.ts
      this.buffer = new THREE.InstancedInterleavedBuffer(this.data, FLOATS);
      this.buffer.setUsage(THREE.DynamicDrawUsage);
      delete (this.geo as { _maxInstanceCount?: number })._maxInstanceCount; // three remembers the size of the first buffer
      ATTRS.forEach((a, i) => this.geo.setAttribute(a, new THREE.InterleavedBufferAttribute(this.buffer!, 4, i * 4)));
    }
    if (!this.n) return;
    this.geo.instanceCount = this.n;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, this.n * FLOATS);
    this.buffer.needsUpdate = true;
    this.n = 0;
  }
}
