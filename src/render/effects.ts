import * as THREE from 'three';
import { Rng, clamp } from '../core/math.ts';
import { critter, CRITTERS, type CritterKey } from '../entity/birds.ts';
import { lightOn } from '../entity/body.ts';
import type { Box, Get } from '../game/physics.ts';
import { solidBoxes } from '../game/physics.ts';
import { FACING } from '../game/sim.ts';
import * as B from '../world/blocks.ts';
import { Biome, habitat } from '../world/gen/biomes.ts';
import type { World } from '../world/world.ts';
import type { BoxRenderer } from './boxes.ts';
import type { Deferred } from './deferred.ts';
import type { FrameInfo, Layer } from './engine.ts';
import { tileInSight } from './worldview.ts';
import type { PartLight } from './fur.ts';
import { shader } from './gfx.ts';
import { G } from './globals.ts';
import { DEPTH } from './deferred.ts';
import { MATERIALS } from '../data/materials.ts';
import { TINT, itemModel, tone, type ItemBox } from './models.ts';
import { Bursts } from './bursts.ts';
import { unpacked } from '../game/fireworks.ts';

/** Kinds of sprite known to the shader. */
export const Sprite = { Puff: 0, Flame: 1, Ember: 2, Drop: 3, Petal: 4, Bubble: 5, Halo: 6, Firefly: 7, Mote: 8, Feather: 9, Pyre: 10, Arc: 11, Glyph: 12 } as const;
/** Signs of a script nobody can read, five by five, from the top left to the bottom right. */
const SIGNS = ['##.## #...# #.#.# #...# ##.##', '##### ....# ###.# #...# #.###', '..#.. ..#.. ##### ..#.. #.#.#', '#...# #...# #.### #.... #####', '###.. ..#.. ..### ....# #...#', '#.#.# #.#.# #.#.# ..... #####', '####. ...#. ##.#. ...#. ..###', '.###. #.... #.##. #.... .####']
  .map((s) => [...s.replaceAll(' ', '')].reduce((n, c, i) => (c === '#' ? n | (1 << ((4 - Math.floor(i / 5)) * 5 + (i % 5))) : n), 0));
const FLOATS = 16, MAX = 4096;

const VS = DEPTH + /* glsl */ `
in vec4 a0; // position, size
in vec4 a1; // rgb, alpha (a pyre: green = fewer flames in the middle, blue = how fine they are)
in vec4 a2; // kind, + 16 seen in mirrors only, + 32 never seen there; seed, life 0..1 (a pyre: how far in front of the middle), turn
in vec4 a3; // sky, warm, stretch (a pyre: how high), glow (a pyre: 1 = does not stand on the ground)
out vec2 vQ; out vec4 vC; flat out ivec2 vK; flat out vec4 vM; out float vZ;
const vec2 QUAD[6] = vec2[6](vec2(-1, -1), vec2(1, -1), vec2(1, 1), vec2(-1, -1), vec2(1, 1), vec2(-1, 1));
void main() {
  vec2 q = QUAD[gl_VertexID]; int kind = int(a2.x + 0.5); if ((kind & (uGlass > 0.5 ? 32 : 16)) != 0) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; } kind &= 15; vec3 R = normalize(uRayR), U = normalize(uRayU), p = a0.xyz; vQ = q;
  if (kind == 1) { U = vec3(0.0, 1.0, 0.0); R = normalize(cross(U, uCam - p) + vec3(1e-4, 0.0, 0.0)); vec3 W = windAt(p.xz + uOrigin.xz); p += (R * q.x * 0.72 + U * (q.y + 0.72)) * a0.w + vec3(W.x, 0.0, W.y) * 0.05 * (q.y * 0.5 + 0.5) * a3.x; }
  else if (kind == 4) { float t = uTime * (1.4 + a2.y * 2.0) + a2.y * 40.0; vec3 n = normalize(vec3(sin(t), 0.6 + 0.4 * cos(t * 0.7), cos(t * 0.8))), s = normalize(cross(n, vec3(0.3, 0.1, 0.9))); p += (s * q.x + cross(n, s) * q.y * 0.7) * a0.w; }
  else if (kind == 9) { float t = uTime * (0.9 + a2.y * 0.9) + a2.y * 40.0; vec3 s = normalize(vec3(cos(t * 0.8), 0.35 * sin(t * 1.7), sin(t * 0.8))), n = normalize(vec3(0.5 * sin(t * 1.3), 1.0, 0.5 * cos(t * 1.1))), w = normalize(cross(n, s)); p += (s * q.x + w * q.y * 0.34 + n * (q.x * q.x - 0.3) * 0.22) * a0.w; }
  else if (kind == 10) { vec3 T = uCam - p; T.y = 0.0; T = normalize(T + vec3(1e-4, 0.0, 0.0)); p += T * a2.z + vec3(T.z, 0.0, -T.x) * q.x * a0.w + vec3(0.0, (q.y * 0.5 + 0.5) * a3.z, 0.0); }
  else if (kind == 11) { vec3 n = normalize(vec3(0.0, 1.0, 0.0) + 0.9 * normalize(uCam - p)), s = vec3(cos(a2.w), a3.z, -sin(a2.w)); s = normalize(s - n * dot(s, n)); p += (s * q.x + cross(n, s) * q.y) * a0.w; } // leans towards whoever looks: lying flat it would be a thin line to the one who strikes
  else { float c = cos(a2.w), s = sin(a2.w); vec2 r = vec2(q.x * c - q.y * s, q.x * s + q.y * c); p += (R * r.x + U * r.y * (1.0 + a3.z)) * a0.w; }
  vec3 lit = vec3(1.0);
  if (kind == 0 || kind == 4 || kind == 3 || kind == 5 || kind == 9) lit = indirect(vec3(0.0, 1.0, 0.0), a3.x, vec3(0.1), a3.y, 0.0) + uLightColor * (kind == 0 ? 0.13 : 0.26) * smoothstep(0.35, 0.95, a3.x);
  if (kind == 8) lit = uLightColor * 0.5 * smoothstep(0.6, 1.0, a3.x);
  vC = vec4(a1.rgb * lit, a1.a); vK = ivec2(kind, int(a2.y * 255.0)); vM = kind == 10 ? vec4(a2.y, a0.w, a3.z, a3.w) : vec4(a2.y, a2.z, a3.w, a3.x); gl_Position = uViewProj * vec4(p, 1.0); vZ = gl_Position.w;
}`;
const FS = DEPTH + /* glsl */ `
in vec2 vQ; in vec4 vC; flat in ivec2 vK; flat in vec4 vM; in float vZ; out vec4 o; uniform sampler2D uSceneDepth;
const int SIGNS[8] = int[8](${SIGNS.join()});
void main() {
  float d = texelFetch(uSceneDepth, ivec2(gl_FragCoord.xy), 0).r, gap = viewZ(d) - vZ; if (gap <= 0.0) discard; float r = length(vQ), a = 0.0; vec3 c = vC.rgb, add = vec3(0.0); int k = vK.x;
  if (k == 0) { float n = vnoise(vQ * 1.7 + vM.x * 50.0 + vec2(0.0, -vM.y * 1.5)) * 0.65 + vnoise(vQ * 4.1 + vM.x * 91.0) * 0.35; a = smoothstep(1.0, 0.15, r + (n - 0.5) * 0.9) * sat(gap / 0.35); c *= 0.75 + 0.5 * n; }
  else if (k == 1) { // licks torn off by the air that rushes up
    float h = vQ.y * 0.5 + 0.5, t = uTime * 1.6 + vM.x * 60.0, x = vQ.x + (vnoise(vec2(h * 2.2 - t * 1.5, t * 0.4 + vM.x * 9.0)) - 0.5) * 1.1 * h * h + (vnoise(vec2(h * 5.0 - t * 2.6, vM.x * 31.0)) - 0.5) * 0.35 * h;
    float n = vnoise(vec2(x * 2.3 + vM.x * 17.0, h * 2.6 - t * 2.1)) * 0.6 + vnoise(vec2(x * 5.7, h * 5.2 - t * 3.7)) * 0.4, w = 0.74 * sqrt(sat(h * 6.0)) * pow(1.0 - h, 0.62) + 0.02;
    float heat = 1.0 - sq(x / w) * 0.95 + (n - 0.5) * (0.5 + 2.6 * h) - 0.42 * h, body = smoothstep(0.05, 0.55, heat) * smoothstep(1.0, 0.8, h), core = smoothstep(0.42, 1.05, heat) * smoothstep(0.72, 0.12, h);
    add = (mix(vec3(1.0, 0.17, 0.02), vec3(1.0, 0.47, 0.11), sat(heat)) * 4.6 * body * (0.55 + 0.9 * n) + vec3(1.0, 0.70, 0.30) * 10.0 * core * core + vec3(0.10, 0.22, 1.0) * 1.0 * smoothstep(0.14, 0.02, h) * body) * vC.a; }
  else if (k == 2) { float g = smoothstep(1.0, 0.0, r); add = vC.rgb * g * g * vM.z * vC.a; }
  else if (k == 3) { a = smoothstep(1.0, 0.6, r) * 0.55; c = c * 0.5 + c * smoothstep(0.5, 0.0, length(vQ - vec2(-0.3, 0.35))) * 1.6; }
  else if (k == 4) { a = step(length(vec2(vQ.x * (1.0 + 0.35 * vQ.y), vQ.y)), 0.95); c *= 0.8 + 0.3 * vQ.y; }
  else if (k == 5) { a = smoothstep(1.0, 0.88, r) * (0.10 + 0.75 * smoothstep(0.62, 0.95, r) + smoothstep(0.32, 0.1, length(vQ - vec2(-0.35, 0.4)))); }
  else if (k == 6) { float g = sat(1.0 - r); add = vC.rgb * (g * g * g * 0.55 + g * g * 0.08) * vC.a * sat(gap / 0.6 + 0.25); }
  else if (k == 7) { float g = sat(1.0 - r); add = vC.rgb * (pow(g, 6.0) * 22.0 + g * g * 0.5) * vC.a; }
  else if (k == 9) { float u = vQ.x * 0.5 + 0.5, w = 0.92 * pow(sat(u * 1.15 - 0.06), 0.42) * pow(sat(1.0 - u), 0.38) * 1.35, y = abs(vQ.y), barb = 0.5 + 0.5 * sin(u * 46.0 - y * 11.0 + vM.x * 9.0), down = smoothstep(0.42, 0.10, u); a = step(y, max(w * (0.90 + 0.10 * barb) - down * 0.25 * barb, u < 0.12 ? 0.07 : 0.0)); c = mix(c, vec3(dot(c, vec3(0.4))) + c * 0.5, down) * (0.80 + 0.30 * barb) * (y < 0.05 ? 1.5 : 1.0); }
  else if (k == 10) { // fire on a body: tongues drawn out upwards. The higher, the less of them is left, so each ends in a tip
    float h = vQ.y * 0.5 + 0.5, y = h * vM.z * vC.b, t = uTime + vM.x * 50.0, x = vQ.x * vM.y * vC.b + (vnoise(vec2(y * 1.3 - t * 1.9, vM.x * 9.0)) - 0.5) * 0.36 * h + (vnoise(vec2(y * 3.9 - t * 4.3, vM.x * 23.0)) - 0.5) * 0.12 * (0.3 + h);
    float n1 = vnoise(vec2(x * 5.6 + vM.x * 17.0, y * 1.25 - t * 2.6)), n2 = vnoise(vec2(x * 12.0 + n1 * 1.7 + vM.x * 7.0, y * 2.8 - t * 4.7)), n3 = vnoise(vec2(x * 25.0 - n2 * 1.3, y * 6.0 - t * 8.0)), n = n1 * 0.50 + n2 * 0.34 + n3 * 0.16, e = abs(vQ.x), keep;
    keep = 0.22 + 0.56 * pow(h, 0.80) + 0.42 * sq(sq(e / mix(1.0, 0.72, h))) + 0.24 * vC.g * smoothstep(0.80, 0.15, e) + vM.w * (0.45 * sq(sat(1.0 - h * 4.5)) + 0.30 * e * e);
    float q = sat((n - keep) * 3.2) * smoothstep(0.02, 0.15, h + (n2 - 0.5) * 0.14) * smoothstep(0.0, 0.03, h) * sat(gap / 0.12), cover = smoothstep(0.02, 0.24, q), hot = q * mix(1.0, 0.72, h);
    vec3 hue = mix(mix(vec3(1.0, 0.085, 0.006), vec3(1.0, 0.28, 0.026), smoothstep(0.05, 0.45, hot)), vec3(1.0, 0.56, 0.14), smoothstep(0.42, 1.0, hot));
    add = hue * (1.5 + 4.6 * hot + 5.0 * hot * hot * hot) * cover * vC.a; a = 0.82 * cover; c = vec3(0.0); }
  else if (k == 11) { // a blade has gone round from the right to the left: sharp on the outside, thin at both ends, and gone first where it began
    vec2 p = vec2(vQ.x, vQ.y + 0.5); float R = length(p), T = atan(p.x, p.y) / 1.3, w = 0.36 * pow(sat(1.0 - T * T), 0.75) + 1e-3, e = (R - 0.94 + w) / w, h = 1.0 - 2.0 * smoothstep(0.0, 0.5, vM.y), late = T - h;
    float body = smoothstep(0.0, 0.85, e) * smoothstep(1.0, 0.95, e) * (0.72 + 0.28 * vnoise(vec2(R * 34.0, T * 2.0 + vM.x * 9.0))) * smoothstep(0.0, 0.10, late) * exp(-max(late, 0.0) * 1.1) * sat(gap / 0.15);
    add = c * body * (0.45 + 1.2 * smoothstep(0.55, 0.95, e)) * vM.z; a = 0.42 * body; c *= 0.8; }
  else if (k == 12) { vec2 s = (vQ * 0.5 + 0.5) * 5.0; ivec2 i = clamp(ivec2(floor(s)), 0, 4); vec2 q = abs(fract(s) - 0.5); if (((SIGNS[vK.y & 7] >> (i.y * 5 + i.x)) & 1) == 1) add = c * vM.z * vC.a * smoothstep(0.56, 0.40, max(q.x, q.y)); add += c * 0.16 * sq(sat(1.0 - r)) * vC.a; }
  else { float g = smoothstep(1.0, 0.0, r); add = vC.rgb * g * vC.a; }
  a *= vC.a; o = vec4(c * a + add, a); }`;

/** Cracks are projected onto whatever surface lies inside the block, so they fit any shape. */
const CRACK_VS = /* glsl */ `
uniform vec4 uAt; uniform vec3 uSize; out vec4 vP;
const vec3 CN[6] = vec3[6](vec3(1,0,0), vec3(-1,0,0), vec3(0,1,0), vec3(0,-1,0), vec3(0,0,1), vec3(0,0,-1)), CT[6] = vec3[6](vec3(0,0,-1), vec3(0,0,1), vec3(1,0,0), vec3(1,0,0), vec3(1,0,0), vec3(-1,0,0)), CB[6] = vec3[6](vec3(0,1,0), vec3(0,1,0), vec3(0,0,-1), vec3(0,0,1), vec3(0,1,0), vec3(0,1,0));
const vec2 QUAD[6] = vec2[6](vec2(-1, -1), vec2(1, -1), vec2(1, 1), vec2(-1, -1), vec2(1, 1), vec2(-1, 1));
void main() { int f = gl_VertexID / 6; vec2 q = QUAD[gl_VertexID - f * 6]; vec3 p = (CN[f] + CT[f] * q.x + CB[f] * q.y) * 0.5 + 0.5; vP = uViewProj * vec4(uAt.xyz - 0.02 + p * (uSize + 0.04), 1.0); gl_Position = vP; gl_Position.z = 0.0; }`;
/** Lines in a pattern of cells. */
export const CRACKS = /* glsl */ `vec2 cell(vec2 p, float s) { vec2 i = floor(p), f = p - i; float a = 9.0, b = 9.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec4 h = hash4(hashU(uvec3(ivec2(i) + ivec2(x, y) + 512, uint(s) + 7u))); float d = length(vec2(x, y) + h.xy - f); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return vec2(b - a, a); }
`;
/** What they look like at the place l in the block, on a surface that faces n. */
export const CRACKED = /* glsl */ `vec3 a = abs(n); vec2 p = a.x > a.y && a.x > a.z ? l.zy : a.y > a.z ? l.xz : l.xy; float k = uAt.w; vec2 q = p - 0.5; float m = length(q), reach = k * 0.95 + 0.06;
  vec2 v1 = cell(p * 3.2 + 3.0 + floor(uAt.xz + uOrigin.xz) * 3.0, 1.0), v2 = cell(p * 8.5 + 9.0, 2.0); float wob = vnoise(p * 6.0) * 0.25, w1 = (0.015 + 0.075 * k) * smoothstep(reach, reach - 0.35, m + wob), w2 = 0.09 * smoothstep(0.35, 1.0, k) * smoothstep(reach - 0.1, reach - 0.5, m + wob);
  float line = max(smoothstep(w1, w1 * 0.35, v1.x) * step(0.004, w1), smoothstep(w2, w2 * 0.3, v2.x) * step(0.004, w2) * 0.8), rim = smoothstep(w1 * 2.4, w1, v1.x) * step(0.004, w1) * (1.0 - line); o = vec4(vec3(1.0 - 0.9 * line + rim * 0.22), 1.0); }`;
const CRACK_FS = DEPTH + /* glsl */ `
out vec4 o; uniform vec4 uAt; uniform vec3 uSize; uniform sampler2D uSceneDepth, uSceneNormal;
` + CRACKS + /* glsl */ `void main() {
  ivec2 px = ivec2(gl_FragCoord.xy); float d = texelFetch(uSceneDepth, px, 0).r; if (d >= 1.0) discard; vec3 w = uCam + rayAt(gl_FragCoord.xy / uRes) * viewZ(d), l = w - uAt.xyz; if (any(lessThan(l, vec3(-0.012))) || any(greaterThan(l, uSize + 0.012))) discard;
  vec3 n; float r; int c; unpackNR(texelFetch(uSceneNormal, px, 0), n, r, c); if (IS_VIEW(c) || c == C_FOLIAGE) discard; ` + CRACKED;

/** Outline of the block under the crosshair: ribbons of constant width on screen. */
const LINE_VS = DEPTH + /* glsl */ `
in vec3 aA, aB; uniform float uThick; out float vZ;
void main() { vec4 a = uViewProj * vec4(aA, 1.0), b = uViewProj * vec4(aB, 1.0); int i = gl_VertexID; bool far = i == 1 || i == 2 || i == 4; float s = i == 2 || i == 4 || i == 5 ? 1.0 : -1.0; float n = 0.09; if (a.w < n) a = mix(a, b, (n - a.w) / (b.w - a.w)); if (b.w < n) b = mix(b, a, (n - b.w) / (a.w - b.w)); vec2 d = (b.xy / b.w - a.xy / a.w) * uRes; d = normalize(d + 1e-5); vec4 p = far ? b : a; p.xy += (vec2(-d.y, d.x) * s + d * (far ? 0.5 : -0.5)) * uThick / uRes * p.w; vZ = p.w; gl_Position = p; }`;
const LINE_FS = DEPTH + /* glsl */ `
in float vZ; out vec4 o; uniform sampler2D uSceneDepth; void main() { float z = viewZ(texelFetch(uSceneDepth, ivec2(gl_FragCoord.xy), 0).r); if (vZ > z * 1.004 + 0.012) discard; o = vec4(0.0, 0.0, 0.0, 0.62); }`;

/** The middle of the lower edge, half the width, the height, which flames, how far in front of that place, how much is left out in the middle, how round it is at the lower edge because it does not stand on the ground, and how fine the flames are. */
export interface Pyre { x: number; y: number; z: number; w: number; h: number; seed: number; fore: number; gap: number; patch: number; fine?: number }
interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; age: number; life: number; grav: number; drag: number; r: number; g: number; b: number; a: number; kind: number; seed: number; spin: number; grow: number; sky: number; warm: number; glow: number; stretch: number; collide: boolean }
interface Chip { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; age: number; life: number; ax: number; ay: number; sx: number; sy: number; seed: number; boxes: ItemBox[]; light: PartLight; rest: boolean }

/** Two rows of thorns that come out of the ground and close over whoever stands between them. */
interface Trap { x: number; y: number; z: number; yaw: number; age: number; seed: number; light: PartLight }
/** Seconds until they snap, and until they are gone again. The server lets them bite at the same moment. */
const SNAP = 0.42, SUNK = 1.1;
/** One row, standing on its hinge. The other one is the same, turned around. */
const JAW: ItemBox[] = (() => {
  const horn = { ...tone('basalt', 0.060, 0.052, 0.078), scale: 2 }, tip = { ...tone('plaster', 0.06, 0.95, 0.80), scale: 2, glow: 5 }, out: ItemBox[] = [{ from: [-8, -5, -1.7], to: [8, 1.6, 1.7], ...horn }, { from: [-6.6, 1.2, -1.2], to: [6.6, 2.6, 1.2], ...horn }];
  [-6.2, -3.1, 0, 3.1, 6.2].forEach((x, i) => {
    const h = [6.5, 9, 7.5, 10, 6][i]!, lean = x * 0.018;
    out.push({ from: [x - 1.25, 2, -1.15], to: [x + 1.25, 2 + h * 0.55, 1.15], ...horn, rot: [0.10, 0, -lean] }, { from: [x - 0.8 + lean * 4, 1.6 + h * 0.5, -0.45], to: [x + 0.8 + lean * 4, 2 + h * 0.86, 1.05], ...horn, rot: [0.22, 0, -lean * 2] }, { from: [x - 0.42 + lean * 8, 1.6 + h * 0.8, 0.15], to: [x + 0.42 + lean * 8, 2 + h * 1.12, 1.0], ...tip, rot: [0.34, 0, -lean * 3] });
  });
  return out;
})();

const chipCache = new Map<number, ItemBox[][]>();
/** Crumbs that look like the inside of a block. */
function crumbs(v: number): ItemBox[][] {
  let c = chipCache.get(v);
  if (c) return c;
  const b = B.BLOCKS[v & 255]!, tint = B.cubeTint(v), tex = b.model ? b.model(v >> 8, () => 0).slice(0, 3).map((q) => (typeof q.tex === 'number' ? q.tex : q.tex[0]!)) : [B.faceTex(v, 3), B.faceTex(v, 0), b.id === B.TURF ? b.tex[3]! : B.faceTex(v, 2)];
  const color = b.id === B.BLAST_KEG ? tone('plaster', 0.5, 0.04, 0.024).color : tint >= 10 ? TINT[tint] : undefined;
  c = tex.map((t, i) => [{ from: [-8, -8, -8], to: [8, 8, 8], tex: t, color: b.id === B.BLAST_KEG && i === 1 ? undefined : color, scale: 0.09 } satisfies ItemBox]);
  chipCache.set(v, c);
  return c;
}
const morsels = new Map<ItemBox, ItemBox[]>();
const crumbOf = (b: ItemBox): ItemBox[] => { let c = morsels.get(b); if (!c) morsels.set(b, (c = [{ from: [-8, -8, -8], to: [8, 8, 8], tex: b.tex, color: b.color, scale: 0.09 }])); return c; };
const RIPE_WHEAT = B.crop('wheat', 7);
const hue = (v: number): [number, number, number] => { const m = MATERIALS[B.faceTex(v, 3)]!.mean, t = B.guiseOf(v) ? TINT[B.cubeTint(v, 3)]! : [1, 1, 1]; return [m[0]! * t[0]!, m[1]! * t[1]!, m[2]! * t[2]!]; };
const mtx = new THREE.Matrix4(), qt = new THREE.Quaternion(), eu = new THREE.Euler(), ps = new THREE.Vector3(), sc = new THREE.Vector3();

/** Short lived things: crumbs, dust, flames, spray, petals; plus the outline and cracks of the targeted block. */
export class Effects implements Layer {
  readonly forward = new THREE.Scene();
  private readonly data = new Float32Array(MAX * FLOATS);
  private readonly buffer: THREE.InstancedInterleavedBuffer;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly mat: THREE.RawShaderMaterial;
  private readonly crackMat: THREE.RawShaderMaterial;
  private readonly crackMesh: THREE.Mesh;
  private readonly lineMat: THREE.RawShaderMaterial;
  private readonly lineMesh: THREE.Mesh;
  private readonly lineData = new Float32Array(12 * 8 * 6);
  private readonly lineBuf: THREE.InstancedInterleavedBuffer;
  private readonly lineGeo = new THREE.InstancedBufferGeometry();
  private bits: Bit[] = [];
  private chips: Chip[] = [];
  private traps: Trap[] = [];
  private readonly world: World;
  private readonly get: Get;
  private readonly deferred: () => Deferred;
  private readonly rng = new Rng(99);
  private readonly bursts = new Bursts();
  /** Plays what fireworks sound like from where this screen looks on. */
  loud: ((name: string, x: number, y: number, z: number, vol: number, rate: number, after: number) => void) | null = null;
  /** Shows lightning, see weather.ts. */
  struck: ((x: number, y: number, z: number, seed: number) => void) | null = null;
  /** 0..1, scales how much is spawned. */
  amount = 1;
  /** World position of the camera, for ambient life. */
  night = 0;
  private n = 0;
  private target: { x: number; y: number; z: number; boxes: readonly Box[] } | null = null;

  constructor(world: World, boxes: BoxRenderer, deferred: () => Deferred) {
    this.world = world;
    this.get = (x, y, z) => world.get(x, y, z);
    this.deferred = deferred;
    this.forward.matrixWorldAutoUpdate = false;
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, order: number) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.matrixAutoUpdate = false; o.renderOrder = order; o.visible = false; this.forward.add(o); return o; };
    const u = () => ({ value: null });
    this.buffer = new THREE.InstancedInterleavedBuffer(this.data, FLOATS);
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    ['a0', 'a1', 'a2', 'a3'].forEach((a, i) => this.geo.setAttribute(a, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    this.geo.setDrawRange(0, 6);
    this.mat = shader('sprites', VS, FS, { uSceneDepth: u() }, { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    mesh(this.geo, this.mat, 3);
    this.forward.add(this.bursts.mesh);
    const cube = new THREE.BufferGeometry();
    cube.setDrawRange(0, 36);
    this.crackMat = shader('cracks', CRACK_VS, CRACK_FS, { uSceneDepth: u(), uSceneNormal: u(), uAt: { value: new THREE.Vector4() }, uSize: { value: new THREE.Vector3(1, 1, 1) } }, { transparent: true, depthWrite: false, depthTest: false, side: THREE.BackSide, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor });
    this.crackMesh = mesh(cube, this.crackMat, 1);
    this.lineBuf = new THREE.InstancedInterleavedBuffer(this.lineData, 6);
    this.lineBuf.setUsage(THREE.DynamicDrawUsage);
    this.lineGeo.setAttribute('aA', new THREE.InterleavedBufferAttribute(this.lineBuf, 3, 0));
    this.lineGeo.setAttribute('aB', new THREE.InterleavedBufferAttribute(this.lineBuf, 3, 3));
    this.lineGeo.setDrawRange(0, 6);
    this.lineMat = shader('outline', LINE_VS, LINE_FS, { uSceneDepth: u(), uThick: { value: 1.6 } }, { transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    this.lineMesh = mesh(this.lineGeo, this.lineMat, 2);
    boxes.collect.push(() => { this.drawChips(boxes); this.drawTraps(boxes); });
  }

  // -------------------------------------------------------------- spawning

  private bit(kind: number, x: number, y: number, z: number, o: Partial<Bit>) {
    if (this.bits.length > 2600) this.bits.shift();
    const l = this.world.lightAt(Math.floor(x), Math.floor(y), Math.floor(z));
    this.bits.push({ x, y, z, vx: 0, vy: 0, vz: 0, size: 0.1, age: 0, life: 1, grav: 0, drag: 1, r: 1, g: 1, b: 1, a: 1, kind, seed: this.rng.next(), spin: this.rng.range(0, 6.28), grow: 0, sky: Math.pow(l.sky / 15, 1.6), warm: l.block / 15, glow: 1, stretch: 0, collide: false, ...o });
  }
  private chip(v: number, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, light: PartLight) {
    if (this.chips.length > 420) this.chips.shift();
    const r = this.rng, c = crumbs(v);
    this.chips.push({ x, y, z, vx, vy, vz, size, age: 0, life: r.range(0.7, 1.6), ax: r.range(0, 6), ay: r.range(0, 6), sx: r.range(-9, 9), sy: r.range(-9, 9), seed: r.next(), boxes: r.pick(c), light, rest: false });
  }
  private lightHere(x: number, y: number, z: number): PartLight { return lightOn(this.world, x, y, z, { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 }); }
  private leafy(v: number) { const id = v & 255; return B.KIND[id] === 3 || B.IS_LEAF[id] === 1; }
  /** Leaves and grass shed flakes instead of crumbs. */
  private flakes(v: number, x: number, y: number, z: number, n: number, spread: number) {
    const id = v & 255, r = this.rng, c = id === B.BLOSSOM_LEAVES ? [0.86, 0.45, 0.55] : id === B.MAPLE_LEAVES ? [0.7, 0.17, 0.02] : id === B.PINE_LEAVES ? [0.03, 0.09, 0.02] : id === B.DRYGRASS || v === RIPE_WHEAT ? [0.5, 0.36, 0.1] : B.cropOf(v) === 'nether_wart' ? [0.3, 0.012, 0.014] : B.cropOf(v) === 'cocoa' ? [0.36, 0.15, 0.035] : [0.1, 0.2, 0.025];
    for (let i = 0; i < n; i++) { const k = r.range(0.7, 1.35); this.bit(Sprite.Petal, x + r.range(-spread, spread), y + r.range(-spread, spread), z + r.range(-spread, spread), { vx: r.range(-1.1, 1.1), vy: r.range(0, 1.8), vz: r.range(-1.1, 1.1), grav: 4, drag: 0.12, size: r.range(0.025, 0.055), life: r.range(0.7, 1.7), r: c[0]! * k, g: c[1]! * k, b: c[2]! * k, collide: true }); }
  }

  /** A whole block comes apart. */
  shatter(x: number, y: number, z: number, v: number) {
    const r = this.rng, cx = x + 0.5, cy = y + 0.5, cz = z + 0.5, id = v & 255;
    if (this.leafy(v)) { this.flakes(v, cx, cy, cz, Math.round((B.IS_LEAF[id] ? 34 : 14) * this.amount), 0.42); return; }
    const small = B.KIND[id] === 2 && B.BLOCKS[id]!.hardness < 0.5, light = this.lightHere(cx, y + 1, cz), n = Math.round((small ? 8 : 34) * this.amount), s = small ? 0.15 : 0.42;
    for (let i = 0; i < n; i++) { const dx = r.range(-s, s), dy = r.range(-s, s), dz = r.range(-s, s); this.chip(v, cx + dx, cy + dy, cz + dz, dx * 3.4 + r.range(-0.6, 0.6), dy * 2 + r.range(0.6, 2.8), dz * 3.4 + r.range(-0.6, 0.6), 0.022 + 0.075 * r.next() * r.next(), light); }
    const c = hue(v);
    for (let i = 0; i < 6 * this.amount; i++) this.bit(Sprite.Puff, cx + r.range(-0.3, 0.3), cy + r.range(-0.3, 0.3), cz + r.range(-0.3, 0.3), { vx: r.range(-0.5, 0.5), vy: r.range(0.1, 0.6), vz: r.range(-0.5, 0.5), drag: 0.15, size: 0.2, grow: 0.45, life: r.range(0.5, 1.1), a: 0.26, r: c[0], g: c[1], b: c[2] });
  }
  /** Crumbs knocked off one face while digging. */
  peck(x: number, y: number, z: number, nx: number, ny: number, nz: number, v: number, n = 3) {
    const r = this.rng;
    if (this.leafy(v)) { this.flakes(v, x + nx * 0.05, y + ny * 0.05, z + nz * 0.05, n, 0.12); return; }
    const light = this.lightHere(x + nx * 0.5, y + ny * 0.5, z + nz * 0.5);
    for (let i = 0; i < n; i++) this.chip(v, x + nx * 0.04 + r.range(-0.12, 0.12) * (1 - Math.abs(nx)), y + ny * 0.04 + r.range(-0.12, 0.12) * (1 - Math.abs(ny)), z + nz * 0.04 + r.range(-0.12, 0.12) * (1 - Math.abs(nz)), nx * r.range(0.6, 2) + r.range(-0.9, 0.9), ny * r.range(0.6, 2) + r.range(0.3, 1.9), nz * r.range(0.6, 2) + r.range(-0.9, 0.9), 0.014 + 0.04 * r.next(), light);
    if (r.chance(0.5)) { const c = hue(v); this.bit(Sprite.Puff, x + nx * 0.06, y + ny * 0.06, z + nz * 0.06, { vx: nx * 0.4, vy: ny * 0.4 + 0.1, vz: nz * 0.4, drag: 0.1, size: 0.07, grow: 0.3, life: 0.6, a: 0.22, r: c[0], g: c[1], b: c[2] }); }
  }
  /** Bits of food. */
  crumbs(x: number, y: number, z: number, key: string) {
    const r = this.rng, model = itemModel(key).boxes, light = this.lightHere(x, y, z);
    for (let i = 0; i < 5; i++) { const b = r.pick(model), k = crumbOf(b); this.chips.push({ x: x + r.range(-0.05, 0.05), y, z: z + r.range(-0.05, 0.05), vx: r.range(-0.6, 0.6), vy: r.range(0, 1.1), vz: r.range(-0.6, 0.6), size: 0.009 + 0.014 * r.next(), age: 0, life: 0.8, ax: r.range(0, 6), ay: r.range(0, 6), sx: 5, sy: -4, seed: r.next(), boxes: k, light, rest: false }); }
  }
  /** Dust kicked up by feet. */
  dust(x: number, y: number, z: number, v: number, n: number) {
    const r = this.rng, c = hue(v), id = v & 255;
    if (id === B.TURF || id === B.MOSS) { this.flakes(B.TALLGRASS, x, y + 0.1, z, Math.ceil(n * 0.6), 0.2); return; }
    const light = this.lightHere(x, y + 0.5, z);
    for (let i = 0; i < n; i++) { const a = r.range(0, 6.28), s = r.range(0.3, 1.4); if (i % 2) this.chip(v, x + Math.cos(a) * 0.2, y + 0.05, z + Math.sin(a) * 0.2, Math.cos(a) * s, r.range(0.5, 1.8), Math.sin(a) * s, 0.012 + 0.03 * r.next(), light); else this.bit(Sprite.Puff, x + Math.cos(a) * 0.2, y + 0.08, z + Math.sin(a) * 0.2, { vx: Math.cos(a) * s * 0.5, vy: 0.25, vz: Math.sin(a) * s * 0.5, drag: 0.1, size: 0.1, grow: 0.35, life: 0.8, a: 0.2, r: c[0], g: c[1], b: c[2] }); }
  }
  smoke(x: number, y: number, z: number, n: number, dark = 0.35) { const r = this.rng; for (let i = 0; i < n; i++) this.bit(Sprite.Puff, x + r.range(-0.25, 0.25), y + r.range(-0.1, 0.2), z + r.range(-0.25, 0.25), { vx: r.range(-0.2, 0.2), vy: r.range(0.4, 1), vz: r.range(-0.2, 0.2), drag: 0.4, size: 0.14, grow: 0.4, life: r.range(1, 2.2), a: 0.32, r: dark, g: dark, b: dark }); }
  sparkle(x: number, y: number, z: number, n: number, c: [number, number, number] = [0.5, 1, 0.25]) { const r = this.rng; for (let i = 0; i < n; i++) this.bit(Sprite.Ember, x + r.range(-0.6, 0.6), y + r.range(-0.4, 0.6), z + r.range(-0.6, 0.6), { vy: r.range(0.1, 0.5), size: r.range(0.02, 0.05), life: r.range(0.6, 1.4), glow: 5, r: c[0], g: c[1], b: c[2] }); }
  /** A grain of it falls from a bee. */
  pollen(x: number, y: number, z: number) { const r = this.rng; this.bit(Sprite.Ember, x + r.range(-0.06, 0.06), y, z + r.range(-0.06, 0.06), { vx: r.range(-0.05, 0.05), vy: -0.05, vz: r.range(-0.05, 0.05), grav: 0.35, drag: 0.3, size: r.range(0.012, 0.022), life: r.range(0.9, 1.6), glow: 2.4, g: 0.6, b: 0.1 }); }
  /** Warm drifting lights over animals in love. */
  fond(x: number, y: number, z: number) { const r = this.rng; for (let i = 0; i < 5; i++) this.bit(Sprite.Ember, x + r.range(-0.4, 0.4), y + r.range(0, 0.4), z + r.range(-0.4, 0.4), { vy: r.range(0.3, 0.7), size: r.range(0.04, 0.08), life: 1.4, glow: 3.5, r: 1, g: 0.18, b: 0.3 }); }
  embers(x: number, y: number, z: number, n: number) { const r = this.rng; for (let i = 0; i < n; i++) this.bit(Sprite.Ember, x + r.range(-0.1, 0.1), y, z + r.range(-0.1, 0.1), { vx: r.range(-0.5, 0.5), vy: r.range(0.5, 1.8), vz: r.range(-0.5, 0.5), grav: 0.6, drag: 0.4, size: r.range(0.008, 0.02), life: r.range(0.5, 1.4), glow: 9, r: 1, g: 0.42, b: 0.1 }); }
  bubbles(x: number, y: number, z: number, n: number) { const r = this.rng; for (let i = 0; i < n; i++) this.bit(Sprite.Bubble, x + r.range(-0.3, 0.3), y + r.range(-0.2, 0.2), z + r.range(-0.3, 0.3), { vy: r.range(0.6, 1.4), size: r.range(0.012, 0.04), life: r.range(0.8, 1.8), a: 0.8 }); }
  splash(x: number, y: number, z: number, k: number) {
    const r = this.rng;
    for (let i = 0; i < Math.round(26 * k); i++) { const a = r.range(0, 6.28), s = r.range(0.4, 1.8) * k; this.bit(Sprite.Drop, x + Math.cos(a) * 0.25, y, z + Math.sin(a) * 0.25, { vx: Math.cos(a) * s, vy: r.range(1.2, 3.6) * k, vz: Math.sin(a) * s, grav: 9, drag: 0.6, size: r.range(0.012, 0.035), stretch: 0.7, life: r.range(0.5, 1), r: 0.75, g: 0.9, b: 1, spin: 0, a: 0.9 }); }
    for (let i = 0; i < 5 * k; i++) this.bit(Sprite.Puff, x + r.range(-0.3, 0.3), y + 0.05, z + r.range(-0.3, 0.3), { vy: 0.5 * k, size: 0.2, grow: 0.5, life: 0.6, a: 0.22, r: 0.85, g: 0.95, b: 1 });
  }
  /** A blade cuts a wide arc one metre ahead of whoever looks in that direction. */
  sweep(x: number, y: number, z: number, yaw: number) { this.bit(Sprite.Arc, x, y + 0.08, z, { size: 1.95, life: 0.36, spin: yaw, stretch: this.rng.range(0.12, 0.30), glow: 2.4, r: 0.86, g: 0.93, b: 1 }); }
  /** Water whirls about somebody whom a harpoon drags along, in one tick in which they have come so far. */
  whirl(x: number, y: number, z: number, vx: number, vy: number, vz: number) {
    const r = this.rng, wet = B.WET[this.get(Math.floor(x), Math.floor(y), Math.floor(z)) & 255] === 1, l = Math.hypot(vx, vy, vz) || 1, flat = Math.hypot(vx, vz) / l || 1e-3, sin = vx / l / flat, cos = vz / l / flat, up = vy / l;
    for (let i = 0; i < 14 * Math.max(0.5, this.amount); i++) { // all around the way they go
      const k = r.next(), a = r.range(0, 6.28), w = r.range(0.38, 0.72), c = Math.cos(a), s = Math.sin(a), across = (p: number, q: number): [number, number, number] => [cos * p - sin * up * q, flat * q, -sin * p - cos * up * q], [ox, oy, oz] = across(c * w, s * w), [tx, ty, tz] = across(-s * 4.2, c * 4.2);
      const go = { vx: tx + vx * 5, vy: ty + vy * 5, vz: tz + vz * 5, drag: 0.03 };
      if (wet) this.bit(Sprite.Bubble, x - vx * k + ox, y - vy * k + oy, z - vz * k + oz, { ...go, size: r.range(0.02, 0.075), life: r.range(0.35, 0.9), a: 1 });
      else this.bit(Sprite.Drop, x - vx * k + ox, y - vy * k + oy, z - vz * k + oz, { ...go, grav: 7, size: r.range(0.014, 0.036), stretch: 0.6, life: r.range(0.3, 0.7), r: 0.78, g: 0.92, b: 1, spin: 0, a: 0.9 });
    }
    this.bit(Sprite.Puff, x - vx * r.next(), y - vy * r.next(), z - vz * r.next(), { vx: vx * 3, vy: vy * 3, vz: vz * 3, drag: 0.05, size: 0.35, grow: 0.6, life: 0.4, a: wet ? 0.16 : 0.24, r: 0.8, g: 0.94, b: 1 });
  }
  /** A flask breaks and sprays its contents about. */
  burst(x: number, y: number, z: number, c: [number, number, number]) {
    const r = this.rng, light = this.lightHere(x, y + 0.2, z), [cr, cg, cb] = c.map((k) => Math.min(1.6, k * 1.5 + 0.04)) as [number, number, number];
    for (let i = 0; i < 34; i++) { const a = r.range(0, 6.28), s = r.range(0.8, 3.6); this.bit(Sprite.Drop, x, y + 0.08, z, { vx: Math.cos(a) * s, vy: r.range(0.8, 3.4), vz: Math.sin(a) * s, grav: 8, drag: 0.7, size: r.range(0.015, 0.04), stretch: 0.7, life: r.range(0.5, 1), r: cr, g: cg, b: cb, spin: 0, a: 0.95 }); }
    for (let i = 0; i < 26; i++) { const a = r.range(0, 6.28), s = r.range(0.3, 2.6); this.bit(Sprite.Puff, x, y + 0.15, z, { vx: Math.cos(a) * s, vy: r.range(0.1, 0.9), vz: Math.sin(a) * s, drag: 0.12, size: r.range(0.14, 0.3), grow: 0.5, life: r.range(0.8, 2), a: 0.4, r: cr, g: cg, b: cb }); }
    this.sparkle(x, y + 0.3, z, 10, [cr * 1.6, cg * 1.6, cb * 1.6]);
    for (let i = 0; i < 9; i++) this.chip(B.GLASS, x, y + 0.1, z, r.range(-1.6, 1.6), r.range(0.6, 2.6), r.range(-1.6, 1.6), 0.012 + 0.025 * r.next(), light);
  }
  /** Bells that somebody has just rung. Whoever draws them takes them from here. */
  readonly tolls: [x: number, y: number, z: number][] = [];
  toll(x: number, y: number, z: number) { if (this.tolls.length < 64) this.tolls.push([Math.floor(x), Math.floor(y), Math.floor(z)]); }
  /** Something with wings loses a few of its feathers. */
  feathers(x: number, y: number, z: number, n: number, of: string) {
    const r = this.rng, tones = of in CRITTERS ? critter(of as CritterKey).tones : undefined;
    if (tones) for (let i = 0; i < n * Math.max(0.5, this.amount); i++) { const [cr, cg, cb] = r.pick(tones), a = r.range(0, 6.28), s = r.range(0.2, 1.5), k = r.range(0.85, 1.15); this.bit(Sprite.Feather, x + r.range(-0.08, 0.08), y + r.range(-0.05, 0.12), z + r.range(-0.08, 0.08), { vx: Math.cos(a) * s, vy: r.range(0.1, 1.5), vz: Math.sin(a) * s, grav: 1.15, drag: 0.10, size: r.range(0.022, 0.055), life: r.range(2.2, 4.6), r: cr * k, g: cg * k, b: cb * k, collide: true }); }
  }
  /** Something vanishes in a puff. */
  poof(x: number, y: number, z: number, w: number, h: number, dark = 0.7) { const r = this.rng; for (let i = 0; i < 18; i++) this.bit(Sprite.Puff, x + r.range(-w, w), y + r.range(0, h), z + r.range(-w, w), { vx: r.range(-0.4, 0.4), vy: r.range(0.2, 0.8), vz: r.range(-0.4, 0.4), drag: 0.2, size: 0.18, grow: 0.35, life: r.range(0.6, 1.3), a: 0.4, r: dark, g: dark, b: dark }); }
  blast(x: number, y: number, z: number, power: number) {
    const r = this.rng;
    this.bit(Sprite.Halo, x, y, z, { size: power * 2.4, life: 0.22, a: 6, r: 1, g: 0.62, b: 0.3 });
    for (let i = 0; i < 46; i++) { const a = r.range(0, 6.28), e = r.range(-0.4, 1.4), s = r.range(1.5, 6) * (power / 3), c = Math.cos(e), d = r.range(0.12, 0.5); this.bit(Sprite.Puff, x, y, z, { vx: Math.cos(a) * c * s, vy: Math.sin(e) * s + 0.6, vz: Math.sin(a) * c * s, drag: 0.05, size: r.range(0.35, 0.7), grow: 1.1, life: r.range(0.9, 2.6), a: 0.6, r: d * 1.15, g: d, b: d * 0.82 }); }
    this.embers(x, y, z, 40);
  }
  /** A rocket goes off. `fire`: what is in it, see fireworks.ts. It came with so many blocks a tick. */
  stars(x: number, y: number, z: number, fire: string, vx: number, vy: number, vz: number) {
    const r = this.rng, rocket = unpacked(fire), many = rocket.stars;
    if (!many.length) { for (let i = r.int(2, 4); i > 0; i--) this.bit(Sprite.Puff, x, y, z, { vx: r.range(-0.8, 0.8), vy: r.range(-0.2, 0.6), vz: r.range(-0.8, 0.8), drag: 0.2, size: 0.12, grow: 0.4, life: r.range(0.6, 1.2), a: 0.35, r: 0.75, g: 0.74, b: 0.72 }); return; }
    this.bursts.go(rocket, x, y, z, [vx, vy, vz], this.amount);
    for (let i = 0; i < 9 * this.amount; i++) { const d = r.range(0.4, 0.6); this.bit(Sprite.Puff, x, y, z, { vx: r.range(-3, 3), vy: r.range(-2.4, 3), vz: r.range(-3, 3), drag: 0.05, size: r.range(0.3, 0.6), grow: 1.5, life: r.range(1.6, 3.2), a: 0.08, r: d, g: d, b: d * 1.05 }); }
    this.loud?.(many.length > 2 || many.some((s) => s.shape === 1) ? 'largeBurst' : 'starBurst', x, y, z, 1, r.range(0.95, 1.05), 0);
    if (many.some((s) => s.twinkle)) this.loud?.('twinkle', x, y, z, 1, r.range(0.9, 1.05), (many.length * 2 + 14) / 20);
  }
  /** Lightning strikes a place. Everybody sees the same bolt. */
  bolt(x: number, y: number, z: number, seed: number) {
    const r = this.rng;
    this.struck?.(x, y, z, seed);
    for (let i = 0; i < 26 * this.amount; i++) { const a = r.range(0, 6.28), s = r.range(1, 5); this.bit(Sprite.Ember, x, y + 0.1, z, { vx: Math.cos(a) * s, vy: r.range(1, 6), vz: Math.sin(a) * s, grav: 9, drag: 0.3, size: r.range(0.015, 0.04), life: r.range(0.3, 0.9), r: 1.6, g: 1.7, b: 2.4, collide: true }); }
    for (let i = 0; i < 8 * this.amount; i++) this.bit(Sprite.Puff, x + r.range(-0.4, 0.4), y + 0.2, z + r.range(-0.4, 0.4), { vx: r.range(-0.6, 0.6), vy: r.range(0.3, 1.1), vz: r.range(-0.6, 0.6), drag: 0.3, size: 0.25, grow: 0.5, life: r.range(1, 2.2), a: 0.3, r: 0.6, g: 0.6, b: 0.62 });
  }
  /** What a rocket leaves behind in one tick of its flight. */
  wake(x: number, y: number, z: number, vx: number, vy: number, vz: number) {
    const r = this.rng, some = (w: number) => (r.next() - r.next()) * w;
    this.bursts.drop(x, y, z, [some(0.09), -vy * 0.5, some(0.09)]);
    for (let i = 0; i < 2 * this.amount; i++) { const k = r.next(); this.bit(Sprite.Ember, x - vx * k, y - vy * k, z - vz * k, { vx: -vx * 5 + some(1.2), vy: -vy * 5 + some(1.2), vz: -vz * 5 + some(1.2), grav: 2.2, drag: 0.12, size: r.range(0.018, 0.04), life: r.range(0.25, 0.7), glow: 10, r: 1, g: 0.52, b: 0.16 }); }
    if (r.chance(0.6 * this.amount)) this.bit(Sprite.Puff, x - vx * r.next(), y - vy * r.next(), z - vz * r.next(), { vx: some(0.4), vy: 0.12, vz: some(0.4), drag: 0.3, size: 0.09, grow: 0.42, life: r.range(1, 2), a: 0.22, r: 0.62, g: 0.61, b: 0.6 });
  }
  /** What an arrow leaves behind on its way from one place to the next: a thin streak in the air, or drops of what it is dipped in. */
  streak(x: number, y: number, z: number, X: number, Y: number, Z: number, c?: readonly [number, number, number]) {
    const r = this.rng, n = Math.ceil(3 * Math.max(0.5, this.amount));
    for (let i = 0; i < n; i++) {
      const k = (i + r.next()) / n, at = [x + (X - x) * k, y + (Y - y) * k, z + (Z - z) * k] as const;
      if (c) this.bit(Sprite.Ember, ...at, { vx: r.range(-0.3, 0.3), vy: r.range(-0.1, 0.4), vz: r.range(-0.3, 0.3), grav: 0.5, drag: 0.3, size: r.range(0.02, 0.045), life: r.range(0.4, 0.9), glow: 4, r: c[0], g: c[1], b: c[2] });
      else this.bit(Sprite.Puff, ...at, { size: 0.03, grow: 0.06, life: r.range(0.25, 0.45), a: 0.3, r: 0.95, g: 0.95, b: 0.92 });
    }
  }
  /** The light of fireworks on what is around them, after all other lights that move have been put up. */
  shine(eye: { x: number; y: number; z: number }) { this.bursts.shine(eye); }
  /** A single petal or leaf lets go of its tree. */
  private shed(x: number, y: number, z: number, id: number) { const r = this.rng, c = id === B.BLOSSOM_LEAVES ? [0.9, 0.5, 0.6] : id === B.MAPLE_LEAVES ? [0.75, r.range(0.12, 0.4), 0.02] : [0.2, 0.26, 0.03]; this.bit(Sprite.Petal, x, y, z, { vx: r.range(-0.2, 0.2), vz: r.range(-0.2, 0.2), vy: -0.2, grav: 0.55, drag: 0.35, size: id === B.MAPLE_LEAVES ? r.range(0.05, 0.075) : r.range(0.028, 0.045), life: 11, r: c[0]!, g: c[1]!, b: c[2]!, collide: true }); }

  // -------------------------------------------------------------- the targeted block

  select(t: { x: number; y: number; z: number; boxes: readonly Box[] } | null) { this.target = t; }
  /** progress 0 hides the cracks. */
  crack(x: number, y: number, z: number, progress: number) { this.crackMesh.visible = progress > 0.01; this.crackAt.set(x, y, z); (this.crackMat.uniforms.uAt!.value as THREE.Vector4).w = clamp(progress, 0, 1); }
  private readonly crackAt = new THREE.Vector3();
  /** The block that has cracks, and how far they have got. */
  get cracks() { const { x, y, z } = this.crackAt; return { x, y, z, share: (this.crackMat.uniforms.uAt!.value as THREE.Vector4).w }; }

  // -------------------------------------------------------------- every frame

  update(f: FrameInfo) {
    const dt = Math.min(f.dt, 0.05), g = this.deferred().gbuffer;
    for (const m of [this.mat, this.crackMat, this.lineMat]) m.uniforms.uSceneDepth!.value = g.depthTexture;
    this.crackMat.uniforms.uSceneNormal!.value = g.textures[1];
    const at = this.crackMat.uniforms.uAt!.value as THREE.Vector4;
    at.set(this.crackAt.x - f.origin.x, this.crackAt.y, this.crackAt.z - f.origin.z, at.w);
    this.lineMat.uniforms.uThick!.value = Math.max(1.2, this.deferred().h / 720);
    this.outline(f);
    this.ambient(f, dt);
    this.n = 0;
    this.flames(f);
    this.step(f, dt);
    this.stepChips(dt);
    this.bursts.update(f, Math.min(f.dt, 0.25), g.depthTexture, (x, y, z, size, hue, a) => this.halo(f, x, y, z, size, hue, a));
    this.traps = this.traps.filter((t) => (t.age += dt) < SUNK);
    const m = this.forward.children[0] as THREE.Mesh;
    m.visible = this.n > 0;
    this.geo.instanceCount = this.n;
    if (this.n) { this.buffer.clearUpdateRanges(); this.buffer.addUpdateRange(0, this.n * FLOATS); this.buffer.needsUpdate = true; }
  }

  /** In a mirror neither the outline nor the cracks of what somebody is at work on are seen. */
  glass(f: FrameInfo | null) {
    this.mat.uniforms.uSceneDepth!.value = this.deferred().gbuffer.depthTexture;
    this.bursts.glass(this.deferred().gbuffer.depthTexture);
    this.crackMesh.visible = !f && (this.crackMat.uniforms.uAt!.value as THREE.Vector4).w > 0.01;
    this.lineMesh.visible = !f && !!this.target;
  }

  private put(f: FrameInfo, kind: number, x: number, y: number, z: number, size: number, r: number, g: number, b: number, a: number, seed: number, life: number, spin: number, sky: number, warm: number, stretch: number, glow: number) {
    if (this.n >= MAX) return;
    const i = this.n++ * FLOATS, d = this.data;
    d[i] = x - f.origin.x; d[i + 1] = y; d[i + 2] = z - f.origin.z; d[i + 3] = size;
    d[i + 4] = r; d[i + 5] = g; d[i + 6] = b; d[i + 7] = a;
    d[i + 8] = kind; d[i + 9] = seed; d[i + 10] = life; d[i + 11] = spin;
    d[i + 12] = sky; d[i + 13] = warm; d[i + 14] = stretch; d[i + 15] = glow;
  }

  private outline(f: FrameInfo) {
    const t = this.target;
    this.lineMesh.visible = !!t;
    if (!t) return;
    let n = 0;
    const d = this.lineData, ox = t.x - f.origin.x, oz = t.z - f.origin.z, e = 0.002;
    for (const b of t.boxes.slice(0, 8)) {
      const c = [ox + b[0] - e, t.y + b[1] - e, oz + b[2] - e, ox + b[3] + e, t.y + b[4] + e, oz + b[5] + e];
      for (let a = 0; a < 3; a++) for (let i = 0; i < 4; i++) {
        const u = (a + 1) % 3, w = (a + 2) % 3, o = n++ * 6;
        d[o + u] = d[o + 3 + u] = c[u + (i & 1 ? 3 : 0)]!;
        d[o + w] = d[o + 3 + w] = c[w + (i & 2 ? 3 : 0)]!;
        d[o + a] = c[a]!; d[o + 3 + a] = c[a + 3]!;
      }
    }
    this.lineGeo.instanceCount = n;
    this.lineBuf.clearUpdateRanges();
    this.lineBuf.addUpdateRange(0, n * 6);
    this.lineBuf.needsUpdate = true;
  }

  /** The torches in the player's right and left hand: position in the world, size, 0 = none. */
  readonly brand = [new THREE.Vector4(), new THREE.Vector4()] as const;
  /** The same two as they are seen from outside, for mirrors, as long as the camera looks through the player's own eyes. */
  readonly outside = [new THREE.Vector4(), new THREE.Vector4()] as const;
  /** The hands with those two are drawn in front of everything, and so are the flames, see CLOSE in eyes.ts. */
  held = false;
  /** Torches others carry, in the same terms. */
  readonly brands: THREE.Vector4[] = [];
  /** Flames on burning bodies, in the same terms. */
  readonly blazes: THREE.Vector4[] = [];
  /** Sheets of flame on burning bodies. */
  readonly pyres: Pyre[] = [];
  /** The shine around experience that lies about, in the same terms. */
  readonly motes: THREE.Vector4[] = [];
  /** Called in every picture by whoever has more to add. `puff` is true ten times a second, for what does not go on all the time. */
  readonly more: ((f: FrameInfo, puff: boolean) => void)[] = [];
  /** A flame that stands on a place, so many metres wide. `k`: how bright, where several overlap. */
  flame(f: FrameInfo, x: number, y: number, z: number, size: number, seed: number, k = 1) { this.put(f, Sprite.Flame, x, y, z, size, 1, 1, 1, k, ((seed % 1) + 1) % 1, 0, 0, 0, 0, 0, 1); }
  /** The shine in the air around a light. */
  halo(f: FrameInfo, x: number, y: number, z: number, size: number, [r, g, b]: readonly [number, number, number], a: number, seed = 0.5) { this.put(f, Sprite.Halo, x, y, z, size, r, g, b, a, seed, 0, 0, 0, 0, 0, 1); }
  /** One of those signs at this moment, `k` 0..1 how bright. */
  glyph(f: FrameInfo, x: number, y: number, z: number, size: number, which: number, k: number) { this.put(f, Sprite.Glyph, x, y, z, size, 0.72, 0.62, 1, k, ((which & 7) + 0.5) / 255, 0, 0, 0, 0, 0, 3.2); }
  /** A drop at this moment. */
  bead(f: FrameInfo, x: number, y: number, z: number, size: number, long: number, sky: number, warm: number) { this.put(f, Sprite.Drop, x, y, z, size, 0.8, 0.92, 1, 1, 0.5, 0.5, 0, sky, warm, long, 1); }
  /** What rises from something hot. */
  steam(x: number, y: number, z: number, wide: number, k = 1) { const r = this.rng; this.bit(Sprite.Puff, x + r.range(-wide, wide), y, z + r.range(-wide, wide), { vx: r.range(-0.04, 0.04), vy: r.range(0.16, 0.34) * k, vz: r.range(-0.04, 0.04), size: 0.03 * k, grow: 0.15 * k, life: r.range(1.2, 2.3), a: 0.15, r: 0.95, g: 0.97, b: 1, drag: 0.75 }); }
  /** Ten times a second: what goes up from a chimney and drifts away with the wind. `far`: 0..1, the fewer and the larger clouds from a distance. */
  plume(x: number, y: number, z: number, far = 0) {
    const r = this.rng, s = 1 + 0.5 * far;
    if (r.chance(0.42 * (1 - 0.55 * far) * Math.max(0.4, this.amount))) this.bit(Sprite.Puff, x + r.range(-0.12, 0.12), y, z + r.range(-0.12, 0.12), { vx: r.range(0.12, 0.34), vy: r.range(0.55, 0.85), vz: r.range(0.06, 0.24), size: 0.14 * s, grow: 0.95 * s, life: r.range(4.5, 8), a: 0.2, r: 0.42, g: 0.42, b: 0.43, drag: 0.95 });
  }
  /** Spray where water hits water. */
  spray(x: number, y: number, z: number) { const r = this.rng, a = r.range(0, 6.28), s = r.range(0.1, 0.4); this.bit(Sprite.Drop, x, y, z, { vx: Math.cos(a) * s, vy: r.range(0.3, 0.9), vz: Math.sin(a) * s, grav: 6, size: r.range(0.006, 0.013), stretch: 0.5, life: r.range(0.18, 0.3), r: 0.8, g: 0.92, b: 1, spin: 0 }); }
  /** A spark that does not get far. */
  glint(x: number, y: number, z: number) { const r = this.rng; this.bit(Sprite.Ember, x, y, z, { vx: r.range(-0.18, 0.18), vy: r.range(0.35, 0.8), vz: r.range(-0.05, 0.2), grav: 0.5, drag: 0.4, size: r.range(0.006, 0.013), life: r.range(0.25, 0.6), glow: 9, r: 1, g: 0.42, b: 0.1 }); }
  private fire = 0;
  /** What fire sends up now and then. */
  private sparks(f: FrameInfo, x: number, y: number, z: number, w: number) {
    const r = this.rng, far = Math.hypot(x - f.eye.x, y - f.eye.y, z - f.eye.z);
    if (far < 1.2 || far > 60) return;
    x += r.range(-w, w) * 0.6; z += r.range(-w, w) * 0.6;
    if (r.chance(0.10)) this.embers(x, y, z, 1);
    if (r.chance(0.08)) this.bit(Sprite.Puff, x, y + 0.35, z, { vy: r.range(0.8, 1.4), vx: r.range(-0.12, 0.12), vz: r.range(-0.12, 0.12), size: 0.08 + w * 0.12, grow: 0.24, life: r.range(1.2, 2.2), a: 0.24, r: 0.07, g: 0.065, b: 0.06, drag: 0.5 });
  }
  private flames(f: FrameInfo) {
    const r = this.rng;
    const torch = (h: THREE.Vector4, where = 0) => {
      if (!(h.w > 0)) return;
      this.put(f, Sprite.Flame + where, h.x, h.y, h.z, h.w, 1, 1, 1, 1, 0.37, 0, 0, 0, 0, 0, 1);
      this.put(f, Sprite.Halo + where, h.x, h.y, h.z, h.w * (4.2 + 0.25 * Math.sin(f.now * 9)), 1, 0.5, 0.18, 0.4, 0.37, 0, 0, 0, 0, 0, 1);
    };
    this.brand.forEach((h, i) => { const out = this.outside[i]!; torch(h, out.w > 0 || this.held ? 32 : 0); torch(out, 16); });
    for (const h of this.brands) torch(h);
    this.fire += f.dt;
    const puff = this.fire > 0.1;
    if (puff) this.fire = 0;
    for (const q of this.pyres) {
      this.put(f, Sprite.Pyre, q.x, q.y, q.z, q.w, 1, q.gap, q.fine ?? 1, 1, q.seed, q.fore, 0, 0, 0, q.h, q.patch);
      if (q.fore < 0) this.put(f, Sprite.Halo, q.x, q.y + q.h * 0.4, q.z, q.w * 1.6 + q.h * (0.55 + 0.03 * Math.sin(f.now * 9 + q.seed * 40)), 1, 0.40, 0.11, 0.42, q.seed, 0, 0, 0, 0, 0, 1);
      if (puff) this.sparks(f, q.x, q.y + q.h * 0.5, q.z, q.w);
    }
    this.blazes.forEach((h, i) => {
      const seed = (0.13 + i * 0.618) % 1;
      this.put(f, Sprite.Flame, h.x, h.y, h.z, h.w, 1, 1, 1, 1, seed, 0, 0, 0, 0, 0, 1);
      this.put(f, Sprite.Halo, h.x, h.y + h.w * 0.5, h.z, h.w * (3.6 + 0.3 * Math.sin(f.now * 9 + i)), 1, 0.45, 0.14, 0.3, seed, 0, 0, 0, 0, 0, 1);
      if (puff) this.sparks(f, h.x, h.y + h.w, h.z, 0.1);
    });
    this.motes.forEach((h, i) => this.put(f, Sprite.Halo, h.x, h.y, h.z, h.w * (1.9 + 0.35 * Math.sin(f.now * 6 + i * 1.9)), 0.62, 1, 0.16, 0.42, (i * 0.618) % 1, 0, 0, 0, 0, 0, 1));
    for (const t of f.view.active) {
      if (t.level || !t.emitters.length || !tileInSight(f, t)) continue;
      const near = Math.hypot(Math.max(t.x - f.eye.x, 0, f.eye.x - t.x - 32), Math.max(t.z - f.eye.z, 0, f.eye.z - t.z - 32));
      if (near > 90) continue;
      const e = t.emitters;
      for (let i = 0; i < e.length; i += 4) {
        const k = e[i + 3]!;
        if (k >= 128) continue; // a mirror, or something about the house
        const bx = t.x + e[i]!, by = e[i + 1]!, bz = t.z + e[i + 2]!, d = Math.hypot(bx - f.eye.x, by - f.eye.y, bz - f.eye.z), seed = ((bx * 0.37 + bz * 0.61 + by * 0.17) % 1 + 1) % 1;
        if (k < 16) {
          let x = bx + 0.5, y = by + 0.715, z = bz + 0.5;
          if (k > 0) { const [fx, fz] = FACING[(k - 1) & 3]!; x -= fx * 0.33; z -= fz * 0.33; y = by + 0.9; }
          if (d < 70) this.put(f, Sprite.Flame, x, y - 0.05, z, 0.17, 1, 1, 1, 1, seed, 0, 0, 1, 0, 0, 1);
          this.put(f, Sprite.Halo, x, y + 0.08, z, 0.85 + 0.05 * Math.sin(f.now * 9 + seed * 40), 1, 0.5, 0.18, 0.5, seed, 0, 0, 0, 0, 0, 1);
          if (puff && d < 24 && r.chance(0.10)) this.embers(x, y + 0.1, z, 1);
          if (puff && d < 24 && r.chance(0.12)) this.bit(Sprite.Puff, x, y + 0.3, z, { vy: 0.5, vx: r.range(-0.05, 0.05), size: 0.04, grow: 0.12, life: 1.5, a: 0.16, r: 0.12, g: 0.12, b: 0.12, drag: 0.7 });
        } else if (k < 32) {
          const [fx, fz] = FACING[k & 3]!, x = bx + 0.5 + fx * 0.34, z = bz + 0.5 + fz * 0.34;
          for (let j = -1; j <= 1; j++) this.put(f, Sprite.Flame, x + fz * j * 0.14, by + 0.3, z + fx * j * 0.14, 0.15 + (j ? 0 : 0.05), 1, 1, 1, 1, (seed + j * 0.31 + 1) % 1, 0, 0, 0, 0, 0, 1);
          this.put(f, Sprite.Halo, x + fx * 0.2, by + 0.45, z + fz * 0.2, 0.9, 1, 0.42, 0.12, 0.45, seed, 0, 0, 0, 0, 0, 1);
          if (puff && d < 24) { if (r.chance(0.2)) this.embers(x, by + 0.5, z, 1); if (r.chance(0.3)) this.smoke(bx + 0.5, by + 1.1, bz + 0.5, 1, 0.16); }
        } else if (k < 48) this.put(f, Sprite.Halo, bx + 0.5, by + 0.35, bz + 0.5, 0.95, 1, 0.62, 0.26, 0.55, seed, 0, 0, 0, 0, 0, 1);
        else if (k >= 112) { // honey runs over
          if (!(k & 8) || !puff || d > 30 || !r.chance(0.09)) continue;
          const [fx, fz] = FACING[k & 3]!, hive = (k & 4) > 0, a = r.range(-0.18, 0.18), out = hive ? 0.5 : 0.46;
          this.bit(Sprite.Drop, bx + 0.5 + fx * out + fz * a, by + (hive ? 0.03 : 0.08), bz + 0.5 + fz * out + fx * a, { vy: -0.05, grav: 5, drag: 0.8, size: r.range(0.014, 0.024), stretch: 0.9, life: 1.4, r: 1, g: 0.42, b: 0.03, spin: 0, a: 1.6, collide: true });
        } else if (k >= 96) {
          for (let j = 0; j < 4; j++) { const a = j * 1.571 + seed * 6, w = j ? 0.15 : 0; this.put(f, Sprite.Flame, bx + 0.5 + Math.sin(a) * w, by + 0.46 + (j ? 0 : 0.06), bz + 0.5 + Math.cos(a) * w, j ? 0.24 : 0.36, 1, 1, 1, 1, (seed + j * 0.23) % 1, 0, 0, 0, 0, 0, 1); }
          this.put(f, Sprite.Halo, bx + 0.5, by + 0.7, bz + 0.5, 1.7 + 0.1 * Math.sin(f.now * 8 + seed * 40), 1, 0.46, 0.14, 0.5, seed, 0, 0, 0, 0, 0, 1);
          if (puff && d < 60) { if (r.chance(0.35)) this.embers(bx + 0.5, by + 0.7, bz + 0.5, 1); if (r.chance(0.45)) this.bit(Sprite.Puff, bx + 0.5 + r.range(-0.15, 0.15), by + 1.1, bz + 0.5 + r.range(-0.15, 0.15), { vy: r.range(0.9, 1.3), vx: r.range(-0.08, 0.08), vz: r.range(-0.08, 0.08), size: 0.12, grow: 0.75, life: r.range(3, 5), a: 0.22, r: 0.3, g: 0.3, b: 0.31, drag: 0.92 }); }
        } else if (k >= 80) this.put(f, Sprite.Halo, bx + 0.5, by + 0.5, bz + 0.5, 1.5, 1, 0.66, 0.3, 0.34, seed, 0, 0, 0, 0, 0, 1);
        else if (k >= 64) {
          const w = (k - 64) & 7, [fx, fz] = w ? FACING[(w - 1) & 3]! : [0, 0], x = bx + 0.5 - fx * 0.33, y = by + (w ? 0.78 : 0.6), z = bz + 0.5 - fz * 0.33;
          this.put(f, Sprite.Halo, x, y, z, 0.62 + 0.04 * Math.sin(f.now * 6 + seed * 40), 0.62, 0.3, 1, 0.5, seed, 0, 0, 0, 0, 0, 1);
          if (puff && d < 24 && r.chance(0.12)) this.sparkle(x, y + 0.1, z, 1, [0.9, 0.45, 1.8]);
        } else if (puff && d < 40 && r.chance(0.12)) { this.embers(bx + 0.5, by + 0.95, bz + 0.5, 2); if (r.chance(0.3)) this.smoke(bx + 0.5, by + 1.2, bz + 0.5, 1, 0.1); }
      }
    }
    for (const more of this.more) more(f, puff);
  }

  private wait = 0;
  /** Petals and leaves under trees, fireflies over warm meadows, motes in sunlight. */
  private ambient(f: FrameInfo, dt: number) {
    this.wait += dt;
    if (this.wait < 0.05) return;
    this.wait = 0;
    const r = this.rng, e = f.eye;
    if (G.uSubmerged.value > 0.5) { // specks drifting in the light
      for (let i = 0; i < 4 * this.amount; i++) { const x = e.x + f.look.x * 3 + r.range(-6, 6), y = e.y + f.look.y * 3 + r.range(-4, 4), z = e.z + f.look.z * 3 + r.range(-6, 6); if (B.WET[this.get(Math.floor(x), Math.floor(y), Math.floor(z)) & 255]) this.bit(Sprite.Mote, x, y, z, { vx: r.range(-0.09, 0.09), vy: r.range(-0.06, 0.05), vz: r.range(-0.09, 0.09), size: r.range(0.005, 0.015), life: r.range(4, 7), a: r.range(0.15, 0.5), r: 0.5, g: 0.95, b: 0.88, sky: 1 }); }
      return;
    }
    if (G.uRealm.value) { this.adrift(e, f.look); return; }
    for (let i = 0; i < 26 * this.amount; i++) {
      const x = Math.floor(e.x + r.range(-26, 26) - f.look.x * -8), y = Math.floor(e.y + r.range(-3, 16)), z = Math.floor(e.z + r.range(-26, 26) - f.look.z * -8), v = this.get(x, y, z), id = v & 255;
      if (!B.IS_LEAF[id] || this.get(x, y - 1, z)) continue;
      if (id === B.BLOSSOM_LEAVES || id === B.MAPLE_LEAVES ? r.chance(0.5) : r.chance(0.03)) this.shed(x + r.next(), y - 0.05, z + r.next(), id);
    }
    const x = e.x + r.range(-16, 16), z = e.z + r.range(-16, 16);
    if (G.uWeather.value.y > 0.1) return; // nothing dances in the rain
    if (this.night > 0.6 && r.chance(0.35)) {
      const y = this.world.topSolid(Math.floor(x), Math.floor(z), false) + r.range(1.2, 2.8), g = this.get(Math.floor(x), Math.floor(y) - 1, Math.floor(z)) & 255;
      if ((g === B.TURF || B.KIND[g] === 3 || g === 0) && this.world.lightAt(Math.floor(x), Math.floor(y), Math.floor(z)).sky > 10 && ![7, 8, 9, 10, 11].includes(habitat(this.world.biomeAt(Math.floor(x), Math.floor(z))))) this.bit(Sprite.Firefly, x, y, z, { vx: r.range(-0.4, 0.4), vy: r.range(-0.1, 0.15), vz: r.range(-0.4, 0.4), size: 0.09, life: r.range(3, 6), r: 0.75, g: 1, b: 0.25 });
    } else if (this.night < 0.2 && r.chance(0.5)) this.bit(Sprite.Mote, x * 0.5 + e.x * 0.5, e.y + r.range(-1.4, 2.4), z * 0.5 + e.z * 0.5, { vx: r.range(-0.1, 0.1), vy: r.range(-0.04, 0.06), vz: r.range(-0.1, 0.1), size: r.range(0.004, 0.008), life: r.range(3, 6), a: 0.8, r: 1, g: 0.95, b: 0.8 });
  }

  /** What hangs in the air of the Nether, which is something else in each of its parts, and in that of the End. */
  private adrift(e: THREE.Vector3, look: THREE.Vector3) {
    const r = this.rng, biome = this.world.biomeAt(Math.floor(e.x), Math.floor(e.z)), some = (n: number, wide: number, go: (x: number, y: number, z: number) => void) => { for (n *= this.amount; n > 0; n--) if (n >= 1 || r.chance(n)) { const x = e.x + look.x * wide * 0.5 + r.range(-wide, wide), y = e.y + look.y * wide * 0.3 + r.range(-wide * 0.5, wide * 0.6), z = e.z + look.z * wide * 0.5 + r.range(-wide, wide); if (!this.get(Math.floor(x), Math.floor(y), Math.floor(z))) go(x, y, z); } };
    const w = (k: number) => r.range(-k, k), ash = (g: number, down: number) => (x: number, y: number, z: number) => this.bit(Sprite.Mote, x, y, z, { vx: 0.12 + w(0.18), vy: -down * r.range(0.6, 1.3), vz: w(0.18), size: r.range(0.006, 0.016), life: r.range(4, 8), a: 0.9, r: g, g: g * 0.96, b: g, warm: 0.7 });
    const spore = (c: readonly [number, number, number]) => (x: number, y: number, z: number) => this.bit(Sprite.Ember, x, y, z, { vx: w(0.22), vy: w(0.16) - 0.05, vz: w(0.22), size: r.range(0.008, 0.017), life: r.range(4, 8), glow: 1.5, r: c[0], g: c[1], b: c[2] });
    if (biome === Biome.Crimson) some(3, 11, spore([1.5, 0.10, 0.08]));
    else if (biome === Biome.Warped) some(3, 11, spore([0.10, 1.05, 0.95]));
    else if (biome === Biome.Souls) { some(3, 12, ash(0.40, 0.30)); some(0.05, 14, (x, y, z) => this.bit(Sprite.Puff, x, y, z, { vy: 0.5, size: 0.10, grow: 0.35, life: 3, a: 0.20, r: 0.25, g: 0.75, b: 0.85 })); }
    else if (biome === Biome.Deltas) some(9, 13, ash(0.62, 0.55));
    else if (biome === Biome.End) some(0.5, 14, spore([0.62, 0.36, 1.15]));
    else some(0.7, 14, (x, y, z) => this.bit(Sprite.Ember, x, y - 2, z, { vx: w(0.35), vy: r.range(0.25, 0.8), vz: w(0.35), size: r.range(0.007, 0.015), life: r.range(3, 6), glow: 4, r: 1.7, g: 0.42, b: 0.06 }));
  }

  private step(f: FrameInfo, dt: number) {
    const keep: Bit[] = [], wind = 0.55;
    for (const b of this.bits) {
      b.age += dt;
      if (b.age >= b.life) continue;
      const d = Math.pow(b.drag, dt);
      b.vx *= d; b.vz *= d; b.vy = b.vy * d - b.grav * dt;
      if ((b.kind === Sprite.Petal || b.kind === Sprite.Feather) && b.sky > 0.3 && b.grav) { b.vx += wind * dt * 1.2; b.vz += wind * dt * 0.8; }
      if (b.kind === Sprite.Firefly) { b.vx += Math.sin(b.age * 2.1 + b.seed * 30) * dt * 0.7; b.vz += Math.cos(b.age * 1.7 + b.seed * 50) * dt * 0.7; b.vy += Math.sin(b.age * 1.3 + b.seed * 9) * dt * 0.25; }
      const nx = b.x + b.vx * dt, ny = b.y + b.vy * dt, nz = b.z + b.vz * dt;
      if (b.kind === Sprite.Firefly && B.SOLID[this.get(Math.floor(nx), Math.floor(ny), Math.floor(nz)) & 255]) { b.vx *= -1; b.vy = Math.abs(b.vy); b.vz *= -1; } // not through the wall into somebody's room
      else if (b.collide) { const v = this.get(Math.floor(nx), Math.floor(ny), Math.floor(nz)); if (v && (B.SOLID[v & 255] || B.WET[v & 255])) { b.vx = b.vz = 0; b.vy = 0; b.age += dt * 2; b.collide = !B.WET[v & 255]; b.grav = b.collide ? b.grav : 0; } else { b.x = nx; b.y = ny; b.z = nz; } } else { b.x = nx; b.y = ny; b.z = nz; }
      const t = b.age / b.life, fade = Math.min(1, (1 - t) * (b.kind === Sprite.Petal || b.kind === Sprite.Feather ? 6 : 1.6)) * Math.min(1, b.age * 14 + 0.2), pulse = b.kind === Sprite.Firefly ? Math.max(0, Math.sin(b.age * 2.6 + b.seed * 40)) * Math.min(1, b.age, b.life - b.age) : b.kind === Sprite.Mote ? Math.min(1, b.age, b.life - b.age) : fade;
      if (b.kind === Sprite.Bubble && !B.WET[this.get(Math.floor(b.x), Math.floor(b.y), Math.floor(b.z)) & 255]) continue;
      this.put(f, b.kind, b.x, b.y, b.z, b.size + b.grow * Math.sqrt(t), b.r, b.g, b.b, b.a * pulse, b.seed, t, b.spin, b.sky, b.warm, b.stretch, b.glow);
      keep.push(b);
    }
    this.bits = keep;
  }

  /** What a dragon breathes out, at so many metres a second: rose light that spreads on its way. */
  breath(x: number, y: number, z: number, vx: number, vy: number, vz: number) {
    const r = this.rng, v = Math.hypot(vx, vy, vz), w = 0.25 + v * 0.085, long = v > 2 ? 1 : 0.6, go = (k: number) => ({ vx: vx * k + r.range(-w, w), vy: vy * k + r.range(-w, w) * 0.8, vz: vz * k + r.range(-w, w) });
    for (let i = 0; i < Math.ceil(4 * this.amount); i++) { const q = r.range(0.7, 1.25); this.bit(Sprite.Puff, x, y, z, { ...go(r.range(0.8, 1.05)), drag: 0.35, size: r.range(0.13, 0.24), grow: 1.1, life: long * r.range(0.8, 1.15), a: 0.55, r: 1.35 * q, g: 0.16 * q, b: 0.78 * q }); }
    for (let i = 0; i < 2; i++) this.bit(Sprite.Halo, x, y, z, { ...go(r.range(0.85, 1.05)), drag: 0.35, size: 0.45, grow: 1.2, life: long * r.range(0.5, 0.8), a: 1.6, r: 1, g: 0.16, b: 0.6 });
    for (let i = 0; i < 3; i++) this.bit(Sprite.Ember, x, y, z, { ...go(r.range(0.7, 1.15)), drag: 0.4, grav: 1.2, size: r.range(0.02, 0.05), life: long * r.range(0.6, 1.5), glow: 6, r: 1.6, g: 0.35, b: 1.1 });
  }
  /** A pool of the same on the ground, so many metres wide to every side. */
  mist(x: number, y: number, z: number, wide: number) {
    const r = this.rng, some = (): [number, number] => { const a = r.range(0, 6.28), d = wide * Math.sqrt(r.next()); return [x + Math.cos(a) * d, z + Math.sin(a) * d]; };
    for (let i = 0; i < wide * 3 * this.amount; i++) { const [X, Z] = some(), q = r.range(0.7, 1.2); this.bit(Sprite.Puff, X, y + r.range(0.1, 0.5), Z, { vx: r.range(-0.25, 0.25), vy: r.range(0.02, 0.22), vz: r.range(-0.25, 0.25), drag: 0.6, size: r.range(0.35, 0.6), grow: 0.55, life: r.range(1, 1.9), a: 0.42, r: 1.25 * q, g: 0.14 * q, b: 0.72 * q }); }
    for (let i = 0; i < wide; i++) { const [X, Z] = some(); this.bit(Sprite.Ember, X, y + 0.1, Z, { vx: r.range(-0.15, 0.15), vy: r.range(0.3, 0.9), vz: r.range(-0.15, 0.15), size: r.range(0.02, 0.045), life: r.range(0.7, 1.6), glow: 6, r: 1.6, g: 0.35, b: 1.1 }); }
    const [X, Z] = some();
    this.bit(Sprite.Halo, X, y + 0.4, Z, { size: 1.6, life: 0.9, a: 1.1, r: 1, g: 0.16, b: 0.6 });
  }

  /** Thorns come out of the ground at a place, across the direction somebody looks in. */
  jaws(x: number, y: number, z: number, yaw: number) {
    if (this.traps.length > 60) this.traps.shift();
    this.traps.push({ x, y, z, yaw, age: 0, seed: this.rng.next(), light: this.lightHere(x, y + 0.5, z) });
    this.dust(x, y + 0.05, z, this.get(Math.floor(x), Math.floor(y - 0.2), Math.floor(z)), 5);
    this.sparkle(x, y + 0.3, z, 3, [0.15, 1.3, 1.1]);
  }
  private drawTraps(boxes: BoxRenderer) {
    for (const t of this.traps) {
      const a = t.age, up = Math.min(1, a / 0.2), down = clamp((a - 0.74) / (SUNK - 0.74), 0, 1), shut = clamp((a - SNAP) / 0.055, 0, 1), shake = a > 0.2 && a < SNAP ? Math.sin(a * 90 + t.seed * 6) * 0.05 : 0;
      const open = 1.12 - 1.22 * shut + shake, high = t.y - 0.80 * (1 - up * (2 - up)) - 0.95 * down * down;
      for (const side of [0, Math.PI]) {
        eu.set(-open, t.yaw + side, 0, 'YXZ');
        mtx.compose(ps.set(t.x - Math.sin(t.yaw + side) * 0.17, high, t.z - Math.cos(t.yaw + side) * 0.17), qt.setFromEuler(eu), sc.set(1, 1, 1));
        boxes.add(mtx, JAW, t.light, { seed: t.seed });
      }
    }
    eu.order = 'XYZ';
  }
  private stepChips(dt: number) {
    const get = this.get;
    this.chips = this.chips.filter((c) => {
      c.age += dt;
      if (c.age >= c.life) return false;
      if (c.rest) return true;
      c.vy -= 13 * dt;
      const solid = (x: number, y: number, z: number) => { const bx = Math.floor(x), by = Math.floor(y), bz = Math.floor(z), v = get(bx, by, bz); if (!v || !B.SOLID[v & 255]) return false; return B.KIND[v & 255] !== 2 || solidBoxes(get, bx, by, bz, v).some((b) => x - bx > b[0] && x - bx < b[3] && y - by > b[1] && y - by < b[4] && z - bz > b[2] && z - bz < b[5]); };
      const h = c.size * 0.5;
      if (solid(c.x + c.vx * dt, c.y, c.z)) c.vx *= -0.3; else c.x += c.vx * dt;
      if (solid(c.x, c.y, c.z + c.vz * dt)) c.vz *= -0.3; else c.z += c.vz * dt;
      if (solid(c.x, c.y + c.vy * dt - h, c.z)) { if (c.vy < -1.2) { c.vy *= -0.32; c.vx *= 0.6; c.vz *= 0.6; c.sx *= 0.5; c.sy *= 0.5; } else c.rest = true; } else c.y += c.vy * dt;
      c.ax += c.sx * dt; c.ay += c.sy * dt;
      return true;
    });
  }
  private drawChips(boxes: BoxRenderer) {
    for (const c of this.chips) {
      const s = c.size * Math.min(1, (c.life - c.age) * 5);
      mtx.compose(ps.set(c.x, c.y, c.z), qt.setFromEuler(eu.set(c.ax, c.ay, 0)), sc.set(s, s, s));
      boxes.add(mtx, c.boxes, c.light, { seed: c.seed, shadow: false });
    }
  }
}
