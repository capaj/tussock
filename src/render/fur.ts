import * as THREE from 'three';
import { smoothstep } from '../core/math.ts';
import { VIEW_GLSL, VIEW_PROJ } from './boxes.ts';
import type { Coats } from './coats.ts';
import { MOST, ROW, SLOTS } from './coatwire.ts';
import type { FrameInfo, Layer } from './engine.ts';
import { Pass, scrap, shader, target, type Uniforms } from './gfx.ts';
import { G } from './globals.ts';
import type { Movers } from './movers.ts';
import { boxInside, inSight } from './planes.ts';
import type { CascadeView } from './shadows.ts';
import { SHADOW_VP, SURFACE } from './terrain.ts';

/** Look of one box of a creature. Lengths in metres, colours linear. */
export interface Skin {
  half: [number, number, number];
  round: number;
  /** Fur length; 0 draws a bare, solid box. */
  fur: number;
  /** Strands per metre; on bare boxes how open they are to the sky (0..1). */
  density: number;
  /** 0 straight .. 1 curly wool. */
  wool: number;
  clump: number;
  root: [number, number, number];
  tip: [number, number, number];
  second: [number, number, number];
  /** 0 plain, 1 pale belly, 2 patches, 3 end of the part (+z), 4 back stripe, 5 blaze down the front, 6 speckles. */
  pattern: number;
  /** Direction the hair is combed in, in the space of the part. */
  comb: [number, number, number];
  /** Bare boxes: roughness, texture array layer (-1 = plain colour), glow. `wool` then holds the texture's repeats, 0 = as on blocks. */
  rough: number;
  layer: number;
  glow: number;
  /** Bare boxes, the cut of clothes: by how much of its width and depth the box is wider at the bottom and narrower at the top, and how many folds it has per metre. */
  cut?: [number, number, number];
  /** Bare boxes: 0..1, how much light goes through where one looks straight at them. */
  clear?: number;
  /** Bare boxes: skin so thin that the light behind it shines through, like the web of a wing. */
  thin?: boolean;
}

export interface PartLight { sky: number; warm: number; cool: number; r: number; g: number; b: number }

const FLOATS = 44;
const ATTRS = ['aR0', 'aR1', 'aR2', 'aHalf', 'aFur', 'aRoot', 'aTip', 'aSecond', 'aComb', 'aAmb', 'aBounce'] as const;

/** Share of the fur's length at which a coat casts its shadow. */
const CAST = 0.62;

const PART = SURFACE + /* glsl */ `
#define CAST ${CAST.toFixed(3)}
in vec4 aR0, aR1, aR2; // rows of the part to render space transform
in vec4 aHalf;   // half extents, corner radius
in vec4 aFur;    // length, density, wool, clump
in vec4 aRoot;   // rgb, pattern + 8 times which moving thing it is
in vec4 aTip;    // rgb, random seed
in vec4 aSecond; // rgb, or the cut of a bare box; roughness
in vec4 aComb;   // direction; texture layer of bare boxes, or the slot of a simulated coat plus how much of it to show
in vec4 aAmb;    // sky, warm, cool, hurt flash
in vec4 aBounce; // rgb, glow
uniform float uPix;
#ifdef SHADOW
uniform mat4 uShadowVP;
#endif
#ifdef VIEW
${VIEW_GLSL}
#define EYE vec3(0.0)
#define FACE(n) viewToWorld(n)
#else
#ifdef STUDIO // a portrait: its own camera
uniform mat4 uStudio; uniform vec3 uStudioEye;
#define EYE uStudioEye
#else
#define EYE uCam
#endif
#define FACE(n) (n)
#endif
#define PATTERN mod(aRoot.a, 8.0)
#define PARTNO floor(aRoot.a * 0.125)
vec3 toWorld(vec3 p) { vec4 q = vec4(p, 1.0); return vec3(dot(aR0, q), dot(aR1, q), dot(aR2, q)); }
vec3 turn(vec3 d) { return vec3(dot(aR0.xyz, d), dot(aR1.xyz, d), dot(aR2.xyz, d)); }
// eight points along each edge of a face: tangents in the rounded corners, places on the flat part
#ifdef SHELLS
const float ARC[8] = float[8](1.0, 0.42, 0.0, 0.0, 0.0, 0.0, 0.42, 1.0), FLAT[8] = float[8](-1.0, -1.0, -1.0, -0.34, 0.34, 1.0, 1.0, 1.0); // fewer in the corners, so that the coat can bend in between
#else
const float ARC[8] = float[8](1.0, 0.577, 0.268, 0.0, 0.0, 0.268, 0.577, 1.0), FLAT[8] = float[8](-1.0, -1.0, -1.0, -1.0, 1.0, 1.0, 1.0, 1.0);
#endif
vec3 surf(int f, float ta, float tb, float sa, float sb, float ma, float mb, out vec3 n) { // point of a rounded box
  float r = aHalf.w; vec3 N = NRM[f], T = TNG[f], B = BTG[f], h = max(aHalf.xyz - r, vec3(0.0)); n = normalize(N + T * ta * sa + B * tb * sb); return N * dot(abs(N), h) + T * dot(abs(T), h) * ma + B * dot(abs(B), h) * mb + n * r; }
vec3 boxVert(int v, out vec3 n, out int f) { f = v / 64; int i = v & 7, j = (v >> 3) & 7; return surf(f, ARC[i], ARC[j], i < 4 ? -1.0 : 1.0, j < 4 ? -1.0 : 1.0, FLAT[i], FLAT[j], n); }
vec2 onFace(int v) { // where such a point lies on its face, -1 to 1 from edge to edge
  int f = v / 64, i = v & 7, j = (v >> 3) & 7; vec2 core = max(vec2(dot(abs(TNG[f]), aHalf.xyz), dot(abs(BTG[f]), aHalf.xyz)) - aHalf.w, 0.0);
  return (vec2(FLAT[i], FLAT[j]) * core + vec2(i < 4 ? -ARC[i] : ARC[i], j < 4 ? -ARC[j] : ARC[j]) * aHalf.w) / (core + aHalf.w); }
uniform sampler2D uCoats;
float simulated() { return aComb.w < 0.0 ? 0.0 : fract(aComb.w) / 0.99; }
vec3 swing(int f, vec2 m, float t) { // how far the simulation moved the strands at a place of a face, t = height along the strand
  if (aComb.w < 0.0) return vec3(0.0);
  const vec2 SIZE = vec2(${ROW}.0, ${MOST * SLOTS}.0); vec2 at = vec2(f, floor(aComb.w)) * ${MOST}.0 + 0.5 + (m * 0.5 + 0.5) * ${MOST - 1}.0;
  vec3 a = textureLod(uCoats, at / SIZE, 0.0).xyz, b = textureLod(uCoats, (at + vec2(SIZE.x * 0.5, 0.0)) / SIZE, 0.0).xyz;
  return (a * 4.0 * t * (1.0 - t) + b * t * (2.0 * t - 1.0)) * simulated(); }
uniform float uHairEnd; // guard hairs thin out towards this distance, and the shells take over
float hairless() { return smoothstep(uHairEnd * 0.62, uHairEnd, distance(vec3(aR0.w, aR1.w, aR2.w), EYE)); }
vec4 project(vec3 p) {
#if defined(SHADOW)
  vec4 c = uShadowVP * vec4(p, 1.0); c.z = max(c.z, -c.w); return c;
#elif defined(VIEW)
  return projectView(p);
#elif defined(STUDIO)
  return uStudio * vec4(p, 1.0);
#else
  return uViewProj * vec4(p, 1.0);
#endif
}`;

/** How much of its second colour a coat has at a point of the part. */
export const MARKS = /* glsl */ `
float marks(int pat, vec3 p, vec3 hf, float seed) {
  if (pat == 0) return 0.0;
  vec3 q = p / max(hf, vec3(1e-3)); float k = 0.0;
  if (pat == 6) { // speckles, one in each cell. They stay so far inside that one of a neighbour only gets here across an edge that is close, and nobody has to look at all 27. One loop that skips some is slower on a headset, even for coats without speckles
    vec3 g = p * 7.5 + 40.0, id = floor(g), a = g - id, side = 1.0 - 2.0 * vec3(lessThan(a, vec3(0.5))); ivec3 near = ivec3(lessThan(a, vec3(0.17))) + ivec3(greaterThan(a, vec3(0.83)));
    for (int z = 0; z <= near.z; z++) for (int y = 0; y <= near.y; y++) for (int x = 0; x <= near.x; x++) { vec3 o = vec3(x, y, z) * side; vec4 w = hashCell(id + o); k = max(k, smoothstep(0.0, 0.06, 0.16 + 0.20 * w.w - length(id + o + 0.2 + w.xyz * 0.6 - g))); }
    return k; }
  float n = vnoise(p.xz * 9.0 + p.y * 7.0 + seed * 31.0);
  if (pat == 1) k = smoothstep(-0.05, -0.75, q.y + (n - 0.5) * 0.5); else if (pat == 2) k = smoothstep(0.50, 0.58, vnoise(p.xz * 4.2 + p.y * 3.1 + seed * 57.0) * 0.8 + n * 0.2); else if (pat == 3) k = smoothstep(0.15, 0.45, q.z + (n - 0.5) * 0.4);
  else if (pat == 4) k = smoothstep(0.55, 0.20, abs(q.x) + (n - 0.5) * 0.3) * smoothstep(0.2, 0.8, q.y); else if (pat == 5) k = smoothstep(0.42, 0.22, abs(q.x) + (n - 0.5) * 0.12) * smoothstep(-0.2, 0.5, q.z);
  return k; }`;

/** Colour of the coat at a point of the part, shared by shells and strands. */
const COAT = MARKS + /* glsl */ `
vec3 coat(vec3 root, vec3 tip, vec3 second, int pat, vec3 p, vec3 hf, float h, float seed) { vec3 c = mix(root, tip, smoothstep(0.0, 0.9, h)); return mix(c, second * mix(0.55, 1.0, h), marks(pat, p, hf, seed)); }`;

/**
 * For a chip that has to work out every layer of a coat, also those that are hidden: between which heights they lie, as shares of the length of the fur. What is further down is hardly
 * ever seen, and further up a hair in two hundred still has a tip. So nearly a third of the layers is not needed.
 */
const SKIN = 0.2, TIPS = 0.9;
const LAYERED = (n: number, skin = SKIN) => Math.round(n * (TIPS - skin) + 1e-6);
/** Where the layers lie. */
const LOWEST = /* glsl */ `
#ifdef FRUGAL
uniform float uSkin;
#define TIPS ${TIPS}
#else
#define uSkin 0.0
#define TIPS 1.0
#endif
`;
const SHELL_VS = '#define SHELLS\n' + PART + LOWEST + /* glsl */ `
uniform float uShells;
out vec3 vLoc, vN, vRoot, vTip, vSecond, vAmb, vBounce; out float vH; flat out int vF; flat out vec4 vFur; flat out vec4 vHalf; flat out vec4 vMisc; out float vDist; out float vSunk;
void main() {
  int s = gl_VertexID / 384, v = gl_VertexID - s * 384, f; vec3 n, p = boxVert(v, n, f); float h = TIPS - float(s) / uShells * (TIPS - uSkin), bare = hairless(), len = aFur.x * mix(1.0, mix(0.55, 0.92, bare), smoothstep(0.14, 0.28, aFur.x)) * mix(1.0, mix(0.72, 1.0, bare), aFur.z); // long coats and fleeces are mostly drawn by the guard hairs as long as there are any; outermost shell first, so hidden ones fail the depth test early
  float lie = length(aComb.xyz), rise = len * (h - 0.42 * h * h * min(lie, 1.0)); vSunk = max(aFur.x * CAST - rise, 0.0); vec3 w = toWorld(p + n * rise), dir = turn(aComb.xyz); vec3 W = windAt(w.xz + uOrigin.xz);
  w += (dir - turn(n) * dot(dir, turn(n)) * 0.7 + vec3(0.0, -0.22, 0.0) + vec3(W.x, 0.0, W.y) * 0.22 * (0.6 + 0.4 * sin(uTime * 3.1 + p.z * 9.0 + p.x * 5.0)) * (1.0 - simulated())) * len * h * h * 0.8;
  vec3 sway = swing(f, onFace(v), h * len / max(aFur.x, 1e-3)); w += sway;
  vLoc = p; vN = FACE(normalize(turn(n) + sway * 0.4 / max(len * h, 0.01))); vH = h; vF = f; vFur = aFur; vHalf = vec4(aHalf.xyz, PARTNO); vRoot = aRoot.rgb; vTip = aTip.rgb; vSecond = aSecond.rgb; vAmb = aAmb.xyz; vBounce = aBounce.rgb; vMisc = vec4(PATTERN, aTip.a, aAmb.w, aBounce.a); vDist = distance(w, EYE);
#ifdef BODY // what hides something must never come out of what it hides
  w += normalize(w - EYE) * (0.01 + 0.002 * vDist);
#endif
  gl_Position = project(w);
}`;
/** Draws nothing at all. But what lies behind it is not seen either, and then nobody has to work it out. */
const BODY_FS = 'out vec4 o; void main() { o = vec4(0.0); }';

const FUR_OUT = /* glsl */ `
#ifdef VIEW
#define FURCLASS C_VIEWFUR
#else
#define FURCLASS C_FUR
#endif
#ifdef STUDIO
layout(location = 0) out vec4 o; vec3 oLight; uniform float uVivid; // 1 = in full colours, as in the world. Small pictures are paler, which makes them easier to tell apart
#else
layout(location = 0) out vec4 oAlbedo; layout(location = 1) out vec4 oNormal; layout(location = 2) out vec3 oLight; layout(location = 3) out float oPart;
#endif
void put(vec3 c, vec3 n, float ao, vec3 amb, vec3 bounce, float hurt, float rough, int cls, float part) { c = mix(c, vec3(0.75, 0.05, 0.03), hurt * 0.6);
  float l = luma(c); ao = max(ao, ((ao * (2.0404 * l - 0.3324) + 0.6417 - 4.7951 * l) * ao + 2.7552 * l + 0.6903) * ao); // light bounces around between bright strands and fills the gaps (fit by Jimenez et al. 2016)
#ifdef STUDIO // the same lamps as for the pictures of things, see boxes.ts, and one from behind that lifts dark hair off the background
  const vec3 V = vec3(0.0, 0.0, 1.0), L = vec3(-0.424, 0.613, 0.667); bool metal = cls == C_METAL, fur = cls == C_FUR; vec3 H = normalize(L + V), f0 = metal ? c : vec3(0.04), sky = mix(vec3(0.34, 0.32, 0.30), vec3(0.86, 0.95, 1.12), n.y * 0.5 + 0.5);
  float nl = dot(n, L), nh = sat(dot(n, H)), nv = sat(n.z), a = max(rough * rough, 0.05), d = nh * nh * (a * a - 1.0) + 1.0, rim = pow(1.0 - nv, 3.0) * sat(0.45 + 0.8 * n.y + 0.5 * n.x); nl = fur ? sat(nl * 0.65 + 0.35) : sat(nl * 0.9 + 0.1);
  vec3 lit = (metal ? vec3(0.0) : c) * (vec3(2.9, 2.72, 2.45) * nl * mix(0.45, 1.0, ao) + sky * 0.85 * ao) + f0 * (vec3(2.4) * min(a * a / (d * d) * 0.25, fur ? 0.5 : 9.0) * nl + (metal ? mix(vec3(0.10), vec3(1.02, 1.05, 1.12), smoothstep(-0.45, 0.85, n.y - n.x * 0.3)) : sky * (fur ? 0.2 : 0.5))) + (c * 1.6 + 0.045) * vec3(1.0, 0.93, 0.80) * rim * ao;
  lit *= 0.86; lit = lit / (1.0 + luma(lit) * 0.36); lit = mix(vec3(luma(lit)), lit, mix(1.12, 0.94, uVivid)); o = vec4(pow(sat(lit), vec3(mix(1.0 / 2.15, 1.0 / 1.85, uVivid))), 1.0);
#else
  oAlbedo = vec4(sqrt(sat(c)), sat(amb.x * ao)); oNormal = packNR(n, rough, cls); oLight = indirect(n, amb.x, bounce, amb.y, amb.z) * c * ao;
#ifdef VIEW
  oPart = 1.0;
#else
  oPart = part / 255.0;
#endif
#endif
}`;

const SHELL_FS = SURFACE + COAT + FUR_OUT + LOWEST + /* glsl */ `
in vec3 vLoc, vN, vRoot, vTip, vSecond, vAmb, vBounce; in float vH; flat in int vF; flat in vec4 vFur; flat in vec4 vHalf; flat in vec4 vMisc; in float vDist; in float vSunk; uniform float uPix;
void main() {
  vec2 uv = vec2(dot(vLoc, TNG[vF]), dot(vLoc, BTG[vF])) + float(vF) * 3.7; float dens = vFur.y / exp2(max(0.0, ceil(log2(max(vFur.y * vDist * uPix * 1.05, 1e-3))))); vec2 g = uv * dens; float wool = vFur.z;
#ifdef LEAN // nothing here puts many pictures together, and strands of a few pixels would glitter: the smaller they are, the more alike
  float wide = 1.0 / (dens * vDist * uPix), alike = 0.75 * smoothstep(8.0, 3.0, wide);
#endif
  // locks: neighbouring strands lean towards a shared point, more so near their tips
  float cs = mix(5.0, 9.0, wool); vec2 cg = g / cs, ci = floor(cg); vec4 ch = hash4(hashU(uvec3(ivec2(ci) + 4096, uint(vF) + 11u))); vec2 cc = (ci + 0.25 + ch.xy * 0.5) * cs; g = mix(g, cc, vFur.w * vH * vH * 0.55);
  if (wool > 0.0) { float a = vnoise(g * 0.33 + vH * 2.5) * 6.283 * 1.5; g += vec2(cos(a), sin(a)) * wool * vH * 1.9; }
  vec2 c = floor(g); vec4 r = hash4(hashU(uvec3(ivec2(c) + 4096, uint(vF) + 1u))); float lump = mix(1.0, 0.45 + 0.62 * vnoise(uv * 15.0) + 0.18 * ch.z, wool), L = mix(0.52, 1.0, r.z) * lump * mix(1.0, 0.72 + 0.4 * ch.w, vFur.w), d = length(g - c - 0.5 - (r.xy - 0.5) * 0.45);
#ifdef LEAN // and a point that a strand only touches gets only some of its samples from it
  if (vH > uSkin + 0.001) { float thick = mix(0.66, 0.10, vH / L); gThere = vH > L ? 0.0 : sat(0.5 + (thick - d) * wide) * min(1.0, 2.0 * thick * wide); if (gThere < 0.12) discard; }
#else
  if (vH > uSkin + 0.001 && (vH > L || d > mix(0.66, 0.10, vH / L))) discard;
#endif
  vec3 col = coat(vRoot, vTip, vSecond, int(vMisc.x + 0.5), vLoc, vHalf.xyz, vH, vMisc.y) * (0.76 + 0.48 * r.w); vec3 n = normalize(vN); vec3 t = normalize(cross(n, vec3(0.31, 0.2, 0.93))), b = cross(n, t);
#ifdef LEAN
  col *= mix(1.0, 1.0 / (0.76 + 0.48 * r.w), alike);
#endif
  vec2 tilt = (r.xy - 0.5) * 0.75 + (ch.xy - 0.5) * 0.7 * vFur.w; if (wool > 0.0) { float e = 0.02, l0 = vnoise(uv * 15.0); tilt -= vec2(vnoise((uv + vec2(e, 0.0)) * 15.0) - l0, vnoise((uv + vec2(0.0, e)) * 15.0) - l0) * wool * 2.2; }
#ifdef LEAN
  tilt *= 1.0 - alike;
#endif
  n = normalize(n + (t * tilt.x + b * tilt.y)); float ao = mix(0.26, 1.0, pow(sat(vH / mix(1.0, lump, 0.7)), 0.85)) * mix(1.0, 0.72 + 0.4 * lump, wool);
#ifdef LEAN
  ao = mix(ao, 0.5, alike);
#endif
  put(col, n, ao, vAmb, vBounce, vMisc.z, vSunk / SUNK, FURCLASS, vHalf.w); oLight += col * vMisc.w * (0.35 + 0.65 * vH);
}`;

/** Guard hairs: real ribbons that break up the outline of the shells. */
const HAIR_VS = PART + COAT + /* glsl */ `
#ifndef BENDS
#define BENDS 3
#endif
#ifdef LAWN // blades of a carried piece of turf: only on top, evenly spread, hanging over the rim
#define ENOUGH(w) 1e9
#define FACING(f) 2
#define WIDE 1.55
#else
#define ENOUGH(w) w
#define FACING(f) (f)
#define WIDE 1.0
#endif
out vec3 vN, vCol, vAmb, vBounce, vSide; out float vAo, vSunk; flat out vec4 vHurt; out vec2 vLock;
void main() {
  const int V = BENDS * 2 + 1; int i = gl_VertexID / V, k = gl_VertexID - i * V; vec4 r = hash4(hashU(uvec3(i, uint(aTip.a * 255.0), 3u))), q = hash4(hashU(uvec3(i, uint(aHalf.x * 977.0 + aHalf.z * 331.0), 29u)));
  vec3 A = vec3(aHalf.y * aHalf.z, aHalf.x * aHalf.z, aHalf.x * aHalf.y); float sum = A.x + A.y + A.z, dist = distance(vec3(aR0.w, aR1.w, aR2.w), EYE), thin = clamp(330.0 / aFur.y, 0.3, 1.0), want = sum * 8.0 * 420.0 / (thin * thin) * sat(9.0 / max(dist, 1.0)) * mix(1.0, 2.3 + 2.0 * smoothstep(6.0, 2.5, dist), aFur.z) * mix(1.0, 3.4, smoothstep(0.14, 0.30, aFur.x)) * (1.0 - hairless());
  vN = vCol = vAmb = vBounce = vSide = vec3(0.0); vAo = vSunk = 0.0; vHurt = vec4(0.0); vLock = vec2(0.0); if (float(i) > ENOUGH(want) || aFur.x < 0.012) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  float pick = fract(float(i) * 0.61803398875 + r.w * 0.002) * sum; int ax = pick < A.x ? 0 : pick < A.x + A.y ? 1 : 2, f = FACING(ax * 2 + (r.x > 0.5 ? 1 : 0)); vec2 m = vec2(fract(r.y + q.x * 0.0039), fract(r.z + q.y * 0.0039)) * 2.0 - 1.0; // spread over the box in proportion to area
#ifdef LAWN
  m = (vec2(i % 44, i / 44) + r.yz) / 22.0 - 1.0;
#endif
  vec3 hh = max(aHalf.xyz, vec3(1e-3)); vec2 full = vec2(dot(abs(TNG[f]), hh), dot(abs(BTG[f]), hh)), core = max(full - aHalf.w, 0.0), over = max(abs(m) * full - core, 0.0) / max(aHalf.w, 1e-3); vec3 n, p = surf(f, over.x, over.y, sign(m.x), sign(m.y), clamp(m.x * full.x / max(core.x, 1e-3), -1.0, 1.0), clamp(m.y * full.y / max(core.y, 1e-3), -1.0, 1.0), n);
  float len = aFur.x * mix(0.95 + 0.65 * q.z * q.z, 0.72 + 0.30 * q.z, sat(aFur.z)), t = float(k >> 1) / float(BENDS), sg = k == V - 1 ? 0.0 : (k & 1) == 1 ? 1.0 : -1.0; vec3 o = toWorld(p), wn = turn(n), dir = turn(aComb.xyz) + (q.xyw - 0.5) * mix(0.55, 1.3, aFur.z); vec3 W = windAt(o.xz + uOrigin.xz); dir += vec3(0.0, -0.24, 0.0) + vec3(W.x, 0.0, W.y) * 0.32 * (0.6 + 0.4 * sin(uTime * 3.7 + r.x * 6.0 + p.z * 9.0)) * (1.0 - simulated()); dir -= wn * min(dot(dir, wn), 0.0) * 0.8;
#ifdef LAWN
  dir += turn(vec3(p.x, -0.95 * aHalf.x, p.z) / aHalf.x) * smoothstep(0.74, 1.0, max(abs(p.x), abs(p.z)) / aHalf.x) * mix(0.75, 1.5, q.y);
#endif
  float lie = min(length(aComb.xyz), 1.0), wide = (0.0011 + 0.0009 * q.w) * thin, shade = 1.0, thick = smoothstep(0.15, 1.0, q.x); // from single fibres to thick locks
  vec3 sway = swing(f, m, t) * (0.7 + 0.6 * q.x) * len / max(aFur.x, 1e-3), w = o + wn * len * (t - 0.42 * t * t * lie) + dir * len * t * t * 0.85 + sway, tn = normalize(wn * (1.0 - 0.84 * t * lie) + dir * 1.7 * t + sway * 2.0 / (len * max(t, 0.33))), v;
  if (aFur.z > 0.0) { // fleece: every ribbon is a lock that winds up like a spring, as far as its number of pieces can show it
    float wind = min(8.0 + 6.0 * q.y, float(BENDS) * 0.95) * (r.w > 0.5 ? 1.0 : -1.0), a = t * wind + r.x * 6.283, R = len * (0.045 + 0.050 * q.w) * smoothstep(0.0, 0.3, t) * (1.0 - 0.3 * t); vec3 ax = normalize(wn + (q.xyw - 0.5) * 1.1 + turn(aComb.xyz) * 0.6 + vec3(0.0, -0.22, 0.0)), e0 = normalize(cross(ax, vec3(0.31, 0.9, 0.2))), e1 = cross(ax, e0), out_ = e0 * cos(a) + e1 * sin(a);
    w = mix(w, o + ax * len * t * (1.06 - 0.2 * t) + out_ * R + sway, aFur.z); tn = normalize(ax * len * (1.06 - 0.4 * t) + (e1 * cos(a) - e0 * sin(a)) * R * wind + sway); wide = mix(wide, len * mix(0.007, 0.042, thick), aFur.z); shade = 0.88 + 0.16 * dot(out_, normalize(wn + normalize(EYE - w))); }
  v = normalize(EYE - w); vec3 sd = normalize(cross(tn, v)); w += sd * sg * max(wide * WIDE * (1.0 + aFur.x * 3.0), dist * uPix * 0.40) * (1.0 - t * mix(0.6, 0.3, aFur.z)); vSide = FACE(sd) * aFur.z; vLock = vec2(sg, t);
  vCol = coat(aRoot.rgb, aTip.rgb, aSecond.rgb, int(PATTERN + 0.5), p, aHalf.xyz, 0.35 + 0.65 * t, aTip.a) * mix(0.85 + 0.55 * r.w, (0.92 + 0.22 * r.w) * shade, aFur.z); vN = FACE(normalize(wn + v * 0.15 + (sd * (q.x - 0.5) * 0.9 + (q.yzw - 0.5) * 0.5) * (1.0 - 0.6 * aFur.z))); vAmb = aAmb.xyz; vBounce = aBounce.rgb; vAo = mix(0.42, 1.0, t);
#ifdef LAWN
  vAo = mix(0.10, 1.0, t);
#endif
  vSunk = max(aFur.x * CAST - len * (t - 0.42 * t * t * lie), 0.0); vHurt = vec4(aAmb.w, float(i) + thick * 0.98, PARTNO, aBounce.a); gl_Position = project(w);
}`;
const HAIR_FS = FUR_OUT + /* glsl */ `
in vec3 vN, vCol, vAmb, vBounce, vSide; in float vAo, vSunk; flat in vec4 vHurt; in vec2 vLock;
void main() {
  vec3 c = vCol, n = vN; float wool = length(vSide), near = smoothstep(0.75, 0.25, fwidth(vLock.x));
  if (wool > 0.3) { // a lock is round and made of fibres that wander a little and end at different lengths
    float s = clamp(vLock.x, -1.0, 1.0), id = floor(vHurt.y), x = (s * 0.5 + 0.5) * floor(2.5 + 8.0 * fract(vHurt.y)) + sin(vLock.y * 11.0 + id) * 0.5, y = fract(x) - 0.5; vec4 h = hash4(hashU(uvec3(ivec2(int(floor(x)) + 8, int(id)), 77u))); if (vLock.y > mix(1.1, 0.45 + 0.60 * h.x, near) || abs(y) > mix(0.6, 0.40, near * smoothstep(0.2, 0.5, vLock.y))) discard;
    n += vSide * (s * 0.55 + y * 0.8 * near); c *= 1.0 + ((h.y - 0.5) * 0.55 - smoothstep(0.2, 0.5, abs(y)) * 0.38 - s * s * 0.12) * near; }
  put(c, normalize(n), vAo, vAmb, vBounce, vHurt.x, vSunk / SUNK, FURCLASS, vHurt.z); oLight += c * vHurt.w * vAo; }`;

/** Bare boxes: eyes, noses, horns, hooves, stone. */
const SOLID_VS = PART + /* glsl */ `
uniform float uInflate; out vec3 vLoc, vN, vNl, vRoot, vTip, vAmb, vBounce; flat out int vF; flat out vec4 vMisc; flat out vec4 vHalf; flat out mat3 vRot; flat out vec4 vShade; flat out float vClear; out vec3 vTo;
void main() { int f; vClear = aFur.x > 0.0 ? 0.0 : aComb.x; vec3 cut = aFur.x > 0.0 ? vec3(0.0) : aSecond.xyz; vShade = vec4(min(aFur.y, 1.0), aFur.z > 0.0 ? aFur.z : 1.0, cut.z, aFur.w); vec3 n, p = boxVert(gl_VertexID, n, f); vLoc = p;
  vec2 lean = cut.xy / aHalf.y, k = 1.0 - lean * p.y; n.xz /= k; n = normalize(vec3(n.x, n.y + dot(p.xz * lean, n.xz), n.z)); p.xz *= k; vec3 w = toWorld(p + n * aFur.x * uInflate); vTo = EYE - w; vNl = n; vN = turn(n); vF = f; vRoot = aRoot.rgb; vTip = aTip.rgb; vAmb = aAmb.xyz; vBounce = aBounce.rgb; vMisc = vec4(aComb.w, aSecond.a, aAmb.w, aBounce.a); vHalf = vec4(aHalf.xyz, PARTNO); vRot = mat3(turn(vec3(1, 0, 0)), turn(vec3(0, 1, 0)), turn(vec3(0, 0, 1))); gl_Position = project(w); }`;
const SOLID_FS = SURFACE + FUR_OUT + /* glsl */ `
in vec3 vLoc, vN, vNl, vRoot, vTip, vAmb, vBounce; flat in int vF; flat in vec4 vMisc; flat in vec4 vHalf; flat in mat3 vRot; flat in vec4 vShade; flat in float vClear; in vec3 vTo;
void main() {
  if (vClear > 0.0 && blueNoise(ivec2(gl_FragCoord.xy)).a < vClear * (1.0 - pow(1.0 - abs(dot(normalize(vTo), normalize(vN))), 2.0))) discard; // jelly: the picture of many moments put together lets one see what is inside
  vec3 n = normalize(vNl), T = TNG[vF], B = BTG[vF]; float k = sat(vLoc.y / max(vHalf.y, 1e-3) * 0.5 + 0.5), ao = 1.0, rough = vMisc.y; vec3 c = mix(vRoot, vTip, k); int cls = C_SOLID;
  if (vMisc.x > -0.5) { int l = int(vMisc.x + 0.5); vec2 uv = vec2(dot(vLoc, T), -dot(vLoc, B)) * uLayer[l].x * vShade.y + vec2(0.13, 0.37) * float(vF); if (uLayer[l].w > 0.5) cls = C_METAL; vec4 a = texture(uMatA, vec3(uv, l)), m = texture(uMatN, vec3(uv, l)); c *= a.rgb; rough = m.b; ao = m.a; vec2 t = m.rg * 2.0 - 1.0; if (cls == C_METAL) t *= 0.34; n = normalize(n + T * t.x + B * t.y); }
  else { float g = vnoise(vec2(dot(vLoc, T), dot(vLoc, B)) * 60.0 + vLoc.y * 9.0); c *= 1.0 + 0.56 * vShade.w * (g - 0.5); }
  if (vClear < 0.0) cls = C_FOLIAGE; // light shines through it as it does through a leaf
  if (vShade.z > 0.0 && (vF < 2 || vF > 3)) { // cloth that falls in folds, deeper towards the hem
    float u = dot(vLoc, T) * vShade.z * 6.283 + float(vF) * 1.9, a = u + 0.9 * sin(u * 0.37 + 0.8), deep = mix(1.0, 0.30, k * k); n = normalize(n - T * cos(a) * 0.62 * deep); ao *= 1.0 - deep * 0.34 * (0.5 - 0.5 * sin(a)); }
  put(c, normalize(vRot * n), ao * vShade.x, vAmb, vBounce, vMisc.z, rough, cls, vHalf.w);
#ifndef STUDIO
  if (cls == C_METAL) oLight = gleam(normalize(vRot * n), normalize(vTo), rough, vAmb.x, vBounce, vAmb.y, vAmb.z) * c * ao * vShade.x;
#endif
  oLight += c * vMisc.w;
}`;

const HAIR_END = 26;
/** Guard hairs are drawn in batches of these sizes, so a leg does not pay for as many as a back. */
const HAIR_BATCH = [96, 384, 1400, 3800];
/** Long hairs this close are made of twice as many pieces, so that they bend smoothly. */
const FINE = { dist: 8, fur: 0.1, bends: 6 };
/** The locks of a fleece are coiled and need even more. */
const COILS = { dist: 7, bends: 14 };
/** How many guard hairs a part shows; the vertex shader applies the same rule. */
export const hairsWanted = (s: Skin, dist: number, end: number) => ((s.half[1] * s.half[2] + s.half[0] * s.half[2] + s.half[0] * s.half[1]) * 8 * 420) / Math.min(1, Math.max(0.3, 330 / s.density)) ** 2 * Math.min(1, 9 / Math.max(dist, 1)) * (1 + (1.3 + 2 * (1 - smoothstep(2.5, 6, dist))) * s.wool) * (1 + 2.4 * smoothstep(0.14, 0.30, s.fur)) * (1 - smoothstep(end * 0.62, end, dist));
const SHELL_LOD = [{ from: 0, shells: 40 }, { from: 7, shells: 24 }, { from: 16, shells: 12 }, { from: 34, shells: 6 }];

class Parts {
  data = new Float32Array(FLOATS * 64);
  n = 0;
  /** How many are drawn. */
  private count = 0;
  get shown() { return this.count > 0; }
  private buffer: THREE.InstancedInterleavedBuffer | null = null;
  readonly geos: THREE.InstancedBufferGeometry[] = [];
  readonly meshes: THREE.Mesh[] = [];
  mesh(geo: THREE.InstancedBufferGeometry, mat: THREE.Material, scene: THREE.Scene) {
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false;
    m.matrixAutoUpdate = false;
    m.visible = false;
    this.geos.push(geo);
    this.meshes.push(m);
    scene.add(m);
    return this;
  }
  /** Reserves one record and returns its offset. */
  slot(): number {
    if ((this.n + 1) * FLOATS > this.data.length) { const d = new Float32Array(this.data.length * 2); d.set(this.data); this.data = d; this.buffer = null; }
    return this.n++ * FLOATS;
  }
  flush() {
    if (!this.buffer) {
      this.buffer = new THREE.InstancedInterleavedBuffer(this.data, FLOATS);
      this.buffer.setUsage(THREE.DynamicDrawUsage);
      for (const g of this.geos) delete (g as { _maxInstanceCount?: number })._maxInstanceCount; // three remembers the size of the first buffer
      for (const g of this.geos) ATTRS.forEach((a, i) => g.setAttribute(a, new THREE.InterleavedBufferAttribute(this.buffer!, 4, i * 4)));
    }
    this.count = this.n;
    this.n = 0;
    this.show(true);
    for (const g of this.geos) g.instanceCount = this.count;
    if (!this.count) return;
    this.buffer.clearUpdateRanges();
    this.buffer.addUpdateRange(0, this.count * FLOATS);
    this.buffer.needsUpdate = true;
  }
  show(on: boolean) { for (const m of this.meshes) m.visible = on && this.count > 0; }

  /** The same for what is seen in mirrors, because that is hardly ever what the camera sees. */
  other: Parts | null = null;
  get glass(): Parts {
    if (this.other) return this.other;
    this.other = new Parts();
    this.meshes.forEach((m, i) => { const g = new THREE.InstancedBufferGeometry(); g.setIndex(this.geos[i]!.index); this.other!.mesh(g, m.material as THREE.Material, m.parent as THREE.Scene); });
    return this.other;
  }
}

/** Which of the eight points along each edge of a face are enough for the eye: an edge is cut off instead of rounded. */
const PLAIN = { box: [0, 3, 4, 7], near: [0, 2, 3, 4, 5, 7], shell: [0, 2, 5, 7] }, ROUND = [0, 1, 2, 3, 4, 5, 6, 7];
/** Index buffer of rounded boxes, repeated once per shell, beginning with the one of that number. */
function boxGeometry(shells: number, points = ROUND, first = 0): THREE.InstancedBufferGeometry {
  const one: number[] = [];
  for (let f = 0; f < 6; f++) for (let j = 1; j < points.length; j++) for (let i = 1; i < points.length; i++) { const row = f * 64 + points[j - 1]! * 8, next = f * 64 + points[j]! * 8, l = points[i - 1]!, r = points[i]!; one.push(row + l, row + r, next + r, row + l, next + r, next + l); }
  const idx = new Uint32Array(one.length * shells);
  for (let s = 0; s < shells; s++) for (let k = 0; k < one.length; k++) idx[s * one.length + k] = (first + s) * 384 + one[k]!;
  const g = new THREE.InstancedBufferGeometry();
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}
/** Ribbons of `bends` pieces, the last one ending in a point. */
function hairGeometry(count: number, bends = 3): THREE.InstancedBufferGeometry {
  const one: number[] = [], n = bends * 2 + 1;
  for (let k = 0; k < bends - 1; k++) one.push(k * 2, k * 2 + 1, k * 2 + 3, k * 2, k * 2 + 3, k * 2 + 2);
  one.push(n - 3, n - 2, n - 1);
  const idx = new Uint32Array(one.length * count);
  for (let s = 0; s < count; s++) for (let k = 0; k < one.length; k++) idx[s * one.length + k] = s * n + one[k]!;
  const g = new THREE.InstancedBufferGeometry();
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}

/** How far a shadow reaches into the picture from somebody who is not in it, in metres. Longer ones are too faint in the evening for anybody to miss them. */
const SHADE = 6;

// The mask contains only marked bodies, independent of the scene's depth. Sample both
// sides of its boundary so overlapping limbs form a single unbroken silhouette.
const OUTLINE = /* glsl */ `
in vec2 vUv;
uniform sampler2D uMask;
#ifdef MULTIVIEW
uniform sampler2D uRightMask;
#endif
out vec4 line;
void main() {
  vec2 stepUV = 1.0 / vec2(textureSize(uMask, 0));
  float lo = 1.0, hi = 0.0;
  for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) {
    vec2 uv = vUv + vec2(i, j) * stepUV;
#ifdef MULTIVIEW
    float a = gl_ViewID_OVR == 0u ? texture(uMask, uv).r : texture(uRightMask, uv).r;
#else
    float a = texture(uMask, uv).r;
#endif
    lo = min(lo, a); hi = max(hi, a);
  }
  if (hi == lo) discard;
  line = vec4(3.0, 2.45, 1.2, hi - lo);
}`;

/** Draws every furry or solid box of all creatures. */
export class FurRenderer implements Layer {
  readonly gbuffer = new THREE.Scene();
  /** Set only while submitting a marked character's parts. */
  glowing = false;
  readonly outlines = new THREE.Scene();
  /** What lies below the coats, for a chip that is glad of everything it need not work out: drawn before all else, it is not seen and hides what is behind it. Empty for the others. */
  readonly bodies = new THREE.Scene();
  private readonly marked: Parts;
  readonly mask = target(1, 1, { type: THREE.UnsignedByteType, format: THREE.RedFormat });
  readonly edge = new Pass('spectral outline', OUTLINE, { uMask: { value: this.mask.texture } }, { transparent: true });
  private readonly shadowScene = new THREE.Scene();
  readonly shadows = [this.shadowScene];
  /** `plain`: coats with neither wool nor pattern on their own, where that saves time. */
  private readonly lods: { n: number; parts: Parts; plain: Parts | null }[];
  private readonly hairs: { n: number; parts: Parts }[];
  private readonly fine: { n: number; parts: Parts }[];
  private readonly coils: { n: number; parts: Parts }[];
  private readonly solids: Parts;
  private readonly casters: Parts;
  /** Fur on what the player wears, drawn in view space. */
  private readonly held: Parts;
  private readonly heldHairs: Parts;
  private readonly heldLawn: Parts;
  private readonly lodMul: number;
  /** Up to so many metres away they cast shadows. */
  private readonly casts: number;
  /** Less than 1: coats are made of fewer layers even closer by. Can be changed at any time. */
  plenty = 1;
  private readonly coats: Coats | null;
  /** Width of a pixel one metre away. */
  private readonly pix: { value: number };
  private readonly all: Parts[];
  /** Called every frame to submit parts through `add`. */
  collect: (f: FrameInfo) => void = () => {};
  private frame!: FrameInfo;
  readonly movers: Movers;
  /** Where only some of the materials are at hand (see swatches.ts): the layer of each one in their textures. */
  layers: readonly number[] | null = null;

  /** For portraits (see studio.ts) `studio` brings a camera and a wind of its own. For a headset, which draws everybody twice, boxes and hairs are made of fewer pieces. `frugal`: and its chip is a weak one, see leanfur.ts. */
  constructor(detail: number, coats: Coats | null, movers: Movers, studio: (Uniforms & { uPix: { value: number } }) | null = null, worn = false, frugal = false) {
    this.coats = coats;
    this.movers = movers;
    this.pix = studio?.uPix ?? G.uPix;
    const own = studio ?? {}, defines = studio ? { STUDIO: 1 } : {}, paint = (name: string, vs: string, fs: string, u: Uniforms, o: Partial<THREE.ShaderMaterialParameters> = {}) => { const m = shader(studio ? `${name}, portrait` : name, vs, fs, { ...u, ...own }, o); m.defines = { ...defines }; return m; };
    this.lodMul = worn ? 0.45 : Math.min(1.3, 0.45 + 0.55 * detail);
    this.casts = worn ? 60 : Infinity;
    const end = { value: HAIR_END * this.lodMul }, spare = <M extends THREE.Material>(m: M) => { if (frugal) m.defines!.FRUGAL = 1; return m; };
    this.gbuffer.matrixWorldAutoUpdate = this.shadowScene.matrixWorldAutoUpdate = this.bodies.matrixWorldAutoUpdate = false;
    const box = worn ? PLAIN.box : ROUND;
    this.lods = SHELL_LOD.map(({ from, shells }) => {
      const n = Math.max(worn ? 2 : 4, Math.round(shells * this.lodMul) - (worn && from > 30 ? 1 : 0)), points = worn ? (from ? PLAIN.shell : PLAIN.near) : ROUND;
      const skin = n > 2 ? SKIN : 0, layers = frugal ? LAYERED(n, skin) : n, u = { uShells: { value: layers }, uHairEnd: end, ...(frugal ? { uSkin: { value: skin } } : {}) };
      const made = (kind: Record<string, number> = {}) => {
        const coat = spare(paint('fur shells', SHELL_VS, SHELL_FS, u)), parts = new Parts().mesh(boxGeometry(layers + 1, points), coat, this.gbuffer);
        Object.assign(coat.defines!, kind);
        if (frugal) { const body = spare(paint('bodies', SHELL_VS, BODY_FS, u, { colorWrite: false })); body.defines!.BODY = 1; parts.mesh(boxGeometry(1, points, layers), body, this.bodies); }
        return parts;
      };
      return { n, parts: made(), plain: frugal ? made({ PLAIN: 1 }) : null };
    });
    const some = worn ? 0.08 : Math.min(1, detail);
    const batches = (name: string, bends: number, most: number) => {
      const mat = paint(name, HAIR_VS, HAIR_FS, { uHairEnd: end }, { side: THREE.DoubleSide });
      mat.defines!.BENDS = bends;
      return [...HAIR_BATCH.filter((n) => n < most * 0.7), Math.round(most)].map((n) => ({ n, parts: new Parts().mesh(hairGeometry(n, bends), mat, this.gbuffer) }));
    };
    this.hairs = batches('guard hairs', 3, 5200 * some);
    this.fine = batches('guard hairs, close', worn ? 4 : FINE.bends, 5200 * some);
    this.coils = batches('fleece, close', detail > 0.8 ? COILS.bends : worn ? 6 : 8, 7600 * some);
    this.marked = new Parts().mesh(boxGeometry(1, box), shader('spectral mask', SOLID_VS, 'out vec4 mask; void main() { mask = vec4(1.0); }', { uInflate: { value: CAST } }, { depthTest: false, depthWrite: false }), this.outlines);
    this.solids = new Parts().mesh(boxGeometry(1, box), paint('creature boxes', SOLID_VS, SOLID_FS, { uInflate: { value: 0 } }), this.gbuffer);
    const view = (m: THREE.RawShaderMaterial) => { m.defines = { VIEW: 1 }; return m; }, vp = { uViewProjScale: VIEW_PROJ, uHairEnd: { value: 99 } };
    this.held = new Parts(); this.heldHairs = new Parts(); this.heldLawn = new Parts();
    if (!studio) { // nobody holds anything in a portrait
      const layers = frugal ? LAYERED(30) : 30;
      this.held.mesh(boxGeometry(layers + 1), spare(view(shader('held fur', SHELL_VS, SHELL_FS, { uShells: { value: layers }, ...(frugal ? { uSkin: { value: SKIN } } : {}), ...vp }))), this.gbuffer);
      const cuff = view(shader('held hairs', HAIR_VS, HAIR_FS, { ...vp }, { side: THREE.DoubleSide }));
      cuff.defines!.BENDS = 10;
      this.heldHairs.mesh(hairGeometry(1400, 10), cuff, this.gbuffer);
      const lawn = view(shader('held lawn', HAIR_VS, HAIR_FS, { ...vp }, { side: THREE.DoubleSide }));
      lawn.defines!.LAWN = 1;
      this.heldLawn.mesh(hairGeometry(44 * 44), lawn, this.gbuffer);
    }
    const sm = shader('creature shadow', SOLID_VS, 'void main() {}', { uInflate: { value: CAST }, uShadowVP: SHADOW_VP }, { colorWrite: false, side: THREE.DoubleSide });
    sm.defines = { SHADOW: 1 };
    this.casters = new Parts().mesh(boxGeometry(1, box), sm, this.shadowScene);
    this.all = [...this.lods, ...this.hairs, ...this.fine, ...this.coils].map((l) => l.parts).concat(this.lods.flatMap((l) => l.plain ?? []), this.solids, this.casters, this.held, this.heldHairs, this.heldLawn);
  }

  /** Only a frame with a marked body in view needs a mask. */
  get hasOutline() { return this.marked.shown; }
  drawMask(r: THREE.WebGLRenderer, camera: THREE.Camera, mask: THREE.WebGLRenderTarget, w: number, h: number) {
    mask.setSize(w, h);
    r.setRenderTarget(mask);
    r.clear(true, false, false);
    r.render(this.outlines, camera);
  }
  outline(r: THREE.WebGLRenderer, camera: THREE.Camera, to: THREE.WebGLRenderTarget) {
    if (!this.hasOutline) return;
    this.drawMask(r, camera, this.mask, to.viewport.z, to.viewport.w);
    this.edge.render(r, to);
  }

  dispose() { this.edge.mat.dispose(); this.mask.dispose(); scrap([this.gbuffer, this.shadowScene, this.outlines, this.bodies]); }

  /** m: part to world transform. The box may be scaled uniformly through the matrix. The seed has to stay the same from frame to frame, the simulation recognises a coat by it. Hidden parts cast a shadow and are seen in mirrors, but not by the camera; slight ones cast none. `part` is its number, see movers.ts. */
  add(m: THREE.Matrix4, s: Skin, l: PartLight, seed: number, hurt = 0, glow = 1, scale = 1, hidden = false, slight = false, part = 0, who?: object) {
    if (who && !hidden) this.frame.contact?.body(who, m, s);
    const e = m.elements, f = this.frame, x = e[12]! - f.origin.x, y = e[13]!, z = e[14]! - f.origin.z, h = s.half, r = Math.sqrt(h[0] * h[0] + h[1] * h[1] + h[2] * h[2]) * scale + s.fur * 1.7;
    this.tell(x, y, z, seed, hurt, glow, part);
    if (!slight && (this.casts === Infinity || this.apart(f.eye) < this.casts)) this.write(this.casters, e, s, l, -1);
    // how far away it is seen, and how far by way of a mirror
    const seen = !hidden && boxInside(f.planes, x - r, y - r, z - r, x + r, y + r, z + r) ? this.apart(f.eye) : Infinity;
    let glass = Infinity;
    for (let i = 0; i < f.mirrors.length; i++) { const q = f.mirrors[i]!; if (boxInside(q.planes, x - r, y - r, z - r, x + r, y + r, z + r)) glass = Math.min(glass, this.apart(q.eye)); }
    const near = Math.min(seen, glass);
    if (near === Infinity) return;
    const coat = s.fur > 0 ? this.coats?.track(seed, e, s, l.sky, near, scale) ?? -1 : -1;
    if (this.glowing && seen !== Infinity) this.write(this.marked, e, s, l, -1);
    if (seen !== Infinity) this.dress(false, seen, r, scale, e, s, l, coat);
    if (glass !== Infinity) this.dress(true, glass, r, scale, e, s, l, coat);
  }
  /** Shows the part at hand to whoever is `dist` metres away from it: the camera, or somebody who sees it in a mirror. */
  private dress(mirror: boolean, dist: number, r: number, scale: number, e: number[], s: Skin, l: PartLight, coat: number) {
    if (s.fur <= 0) { this.write(mirror ? this.solids.glass : this.solids, e, s, l, coat); return; }
    // far away, or where the fur is only a few pixels deep, a few shells do
    const deep = (s.fur * scale * Math.min(1, this.lodMul)) / (Math.max(dist - r, 0.3) * this.pix.value);
    let k = 0;
    while (k < SHELL_LOD.length - 1 && (dist > SHELL_LOD[k + 1]!.from * this.lodMul * this.plenty || this.lods[k + 1]!.n >= deep)) k++;
    const lod = this.lods[k]!, shells = (s.wool || s.pattern ? null : lod.plain) ?? lod.parts;
    this.write(mirror ? shells.glass : shells, e, s, l, coat);
    const wanted = s.fur < 0.012 ? 0 : hairsWanted(s, dist, HAIR_END * this.lodMul);
    if (wanted < 1) return;
    const batches = s.wool > 0.5 && dist < COILS.dist * this.lodMul ? this.coils : s.fur >= FINE.fur && dist < FINE.dist * this.lodMul ? this.fine : this.hairs;
    k = 0;
    while (k < batches.length - 1 && batches[k]!.n < wanted) k++;
    const hairs = batches[k]!.parts;
    this.write(mirror ? hairs.glass : hairs, e, s, l, coat);
  }
  /** Fur in view space: x right, y up, -z forward. */
  hold(m: THREE.Matrix4, s: Skin, l: PartLight, lawn = false) {
    const e = m.elements;
    this.tell(e[12]!, e[13]!, e[14]!, 0.4, 0, 1, 0);
    if (lawn) this.write(this.heldLawn, e, s, l, -1); else { this.write(this.held, e, s, l, -1); this.write(this.heldHairs, e, s, l, -1); }
  }

  /** The part at hand: its place, seed, hurt, glow and number. They are put down here for `write`, because each number that is handed over becomes an object, and in every picture there are thousands of parts. */
  private readonly told = new Float64Array(7);
  private tell(x: number, y: number, z: number, seed: number, hurt: number, glow: number, part: number) { const t = this.told; t[0] = x; t[1] = y; t[2] = z; t[3] = seed; t[4] = hurt; t[5] = glow; t[6] = part; }
  /** How far the part at hand is from an eye. */
  private apart(eye: THREE.Vector3): number { const t = this.told, o = this.frame.origin, x = t[0]! - (eye.x - o.x), y = t[1]! - eye.y, z = t[2]! - (eye.z - o.z); return Math.sqrt(x * x + y * y + z * z); }
  private write(p: Parts, e: number[], s: Skin, l: PartLight, coat: number) {
    const i = p.slot(), d = p.data, t = this.told, { half, root, tip, comb } = s, last = s.fur > 0 ? s.second : s.cut;
    d[i] = e[0]!; d[i + 1] = e[4]!; d[i + 2] = e[8]!; d[i + 3] = t[0]!;
    d[i + 4] = e[1]!; d[i + 5] = e[5]!; d[i + 6] = e[9]!; d[i + 7] = t[1]!;
    d[i + 8] = e[2]!; d[i + 9] = e[6]!; d[i + 10] = e[10]!; d[i + 11] = t[2]!;
    d[i + 12] = half[0]; d[i + 13] = half[1]; d[i + 14] = half[2]; d[i + 15] = s.round;
    d[i + 16] = s.fur; d[i + 17] = s.density; d[i + 18] = s.wool; d[i + 19] = s.clump;
    d[i + 20] = root[0]; d[i + 21] = root[1]; d[i + 22] = root[2]; d[i + 23] = s.pattern + 8 * t[6]!;
    d[i + 24] = tip[0]; d[i + 25] = tip[1]; d[i + 26] = tip[2]; d[i + 27] = t[3]!;
    if (last) { d[i + 28] = last[0]; d[i + 29] = last[1]; d[i + 30] = last[2]; } else d[i + 28] = d[i + 29] = d[i + 30] = 0;
    d[i + 31] = s.rough;
    if (s.fur > 0) { d[i + 32] = comb[0]; d[i + 33] = comb[1]; d[i + 34] = comb[2]; d[i + 35] = coat; } else { d[i + 32] = s.thin ? -1 : s.clear ?? 0; d[i + 35] = this.layers?.[s.layer] ?? s.layer; }
    d[i + 36] = l.sky; d[i + 37] = l.warm; d[i + 38] = l.cool; d[i + 39] = t[4]!;
    d[i + 40] = l.r; d[i + 41] = l.g; d[i + 42] = l.b; d[i + 43] = s.glow * t[5]!;
  }

  begin(f: FrameInfo) { this.frame = f; }
  /** Is somebody there who reaches so many metres to all sides, and can they or their shadow be seen? Only where time is short: everywhere else they are not even looked for. */
  matters(x: number, y: number, z: number, r: number): boolean {
    if (this.casts === Infinity) return true;
    const { origin: o, eye } = this.frame, X = x - o.x, Z = z - o.z, k = Math.hypot(X - (eye.x - o.x), y - eye.y, Z - (eye.z - o.z)) < this.casts ? r + SHADE : r;
    return inSight(this.frame, X - k, y - k, Z - k, X + k, y + k, Z + k);
  }
  /** Where the picture is seen from. */
  get eye() { return this.frame.eye; }
  /** There is a mirror in the picture, which may show what the camera does not see. */
  get mirrored() { return this.frame.mirrors.length > 0; }
  update(f: FrameInfo) {
    this.collect(f);
    this.marked.flush();
    this.coats?.update(f.dt);
    for (const p of this.all) { p.flush(); p.other?.flush(); }
    this.glass(null);
  }
  /** Shows what mirrors see, or what the camera does. */
  glass(f: FrameInfo | null) { for (const p of this.all) { p.show(!f); p.other?.show(!!f); } }

  shadow(c: CascadeView): THREE.Scene | null { return c.index < 3 && this.casters.shown ? this.shadowScene : null; }
}
