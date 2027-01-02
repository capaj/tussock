import * as THREE from 'three';
import { mat } from '../data/materials.ts';
import { MATERIALS } from '../data/materials.ts';
import { GLAZED, GLOSSY, PAINTED, PALETTE, SILVER } from '../data/palette.ts';
import type { QuadMesh } from '../world/mesher.ts';
import { shader } from './gfx.ts';

// ------------------------------------------------------------------ geometry

const MAX_QUADS = 260_000;
let shared: THREE.BufferAttribute | null = null;
/** One index buffer serves every quad mesh in the game. */
export function quadIndex(): THREE.BufferAttribute {
  if (shared) return shared;
  const a = new Uint32Array(MAX_QUADS * 6);
  for (let q = 0, i = 0, v = 0; q < MAX_QUADS; q++, v += 4) { a[i++] = v; a[i++] = v + 1; a[i++] = v + 2; a[i++] = v; a[i++] = v + 2; a[i++] = v + 3; }
  shared = new THREE.BufferAttribute(a, 1);
  return shared;
}

/** Gives back the memory of what the graphics card has got by now. If that were left to the garbage collector, it would come about once a second while somebody walks through new land. */
const release = (a: ArrayBufferView) => { (a.buffer as { transfer?(bytes: number): ArrayBuffer }).transfer?.(0); };

/** Uploads a quad mesh straight into GPU buffers, so the cost lands when we choose and no CPU copy is kept: its arrays are empty afterwards. */
export function quadGeometry(gl: WebGL2RenderingContext, m: QuadMesh): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), n = m.quads * 4;
  const put = (name: string, data: Uint16Array | Uint32Array | Uint8Array, type: number, items: number, bytes: 1 | 2 | 4, normalized: boolean) => {
    const b = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data as Uint8Array<ArrayBuffer>, gl.STATIC_DRAW);
    release(data);
    g.setAttribute(name, new THREE.GLBufferAttribute(b, type, items, bytes, n, normalized) as unknown as THREE.BufferAttribute);
  };
  put('aPos', m.pos, gl.UNSIGNED_SHORT, 4, 2, false);
  put('aFace', m.face, gl.UNSIGNED_INT, 1, 4, false);
  put('aLight', m.light, gl.UNSIGNED_BYTE, 4, 1, true);
  put('aExtra', m.extra, gl.UNSIGNED_BYTE, 4, 1, true);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
  g.setIndex(quadIndex());
  g.setDrawRange(0, m.quads * 6);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity); // culling uses exact bounds elsewhere
  return g;
}

/** A single quad with nothing to it, laid out like all the others: something to try the shaders on before there is any land, see rehearsal.ts. */
export function sampleQuad(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const [name, data, items] of [['aPos', new Uint16Array(16), 4], ['aFace', new Uint32Array(4), 1], ['aLight', new Uint8Array(16), 4], ['aExtra', new Uint8Array(16), 4]] as const) g.setAttribute(name, new THREE.BufferAttribute(data, items, data instanceof Uint8Array));
  g.setIndex(quadIndex());
  g.setDrawRange(0, 6);
  return g;
}

export function disposeQuads(g: THREE.BufferGeometry) {
  g.setIndex(null);
  g.dispose();
}

// ------------------------------------------------------------------ shaders

export const TERRAIN_VS = /* glsl */ `
in vec4 aPos; in uint aFace; in vec4 aLight; in vec4 aExtra;
uniform mat4 modelMatrix; uniform float uScale;
out vec3 vPos; out vec2 vEdge; out vec4 vLight; out vec4 vExtra; flat out uint vFace; flat out int vGlow;
void main() {
  vec3 p = aPos.xyz * uScale;
  vec4 w = modelMatrix * vec4(p, 1.0);
  int packed = int(aPos.w + 0.5);
  vEdge = vec2(packed & 31, (packed >> 5) & 31); vGlow = packed >> 10;
  vPos = w.xyz; vLight = aLight; vExtra = aExtra; vFace = aFace;
  gl_Position = uViewProj * w;
}`;

/** What the layers of the materials are, and the frame of a face direction. */
export const LAND = /* glsl */ `
uniform vec4 uLayer[${MATERIALS.length}]; // 1/tile, crop per block, parallax, metal
uniform uvec4 uPalette[${Math.ceil(PALETTE.length / 2)}]; // see data/palette.ts: two colours in each, as numbers of half the size
vec4 tone(int i) { uvec4 p = uPalette[i >> 1]; uvec2 q = (i & 1) == 0 ? p.xy : p.zw; return vec4(unpackHalf2x16(q.x), unpackHalf2x16(q.y)); }
#define SILVERED ${SILVER}
#define POLISHED_ ${SILVER + 1}
#define L_GRASS ${mat('grass_ground')}
#define L_SNOW ${mat('snow')}
#define L_LITTER ${mat('forest_floor')}
#define L_AURORITE ${mat('aurorite_ore')}
#define L_CRYSTAL ${mat('crystal')}
#define L_THRUM ${mat('thrum')}
#define L_THRUMORE ${mat('thrum_ore')}
#define L_STONE ${mat('stone')}
#define L_ICE ${mat('ice')}
#define L_LEAF0 ${mat('leaves_oak')}
#define L_NEST ${mat('nest')}
#define L_METAL ${mat('metal')}
#define MEAN_METAL vec3(${MATERIALS[mat('metal')]!.mean.map((m) => m.toFixed(4)).join(', ')})
#define L_CLOTH ${mat('weave')}
#define L_WOOD ${mat('fine_wood')}
#define L_PARQUET ${mat('parquet')}
#define L_TILES ${mat('tiles')}
#define L_PAPER ${mat('wallpaper')}
#define L_RUG ${mat('rug_oriental')}
#define L_KILIM ${mat('rug_kilim')}
#define L_GLOWSTONE ${mat('glowstone')}
#define L_SCULK ${mat('sculk')}
const vec3 NRM[6] = vec3[6](vec3(1,0,0), vec3(-1,0,0), vec3(0,1,0), vec3(0,-1,0), vec3(0,0,1), vec3(0,0,-1));
const vec3 TNG[6] = vec3[6](vec3(0,0,-1), vec3(0,0,1), vec3(1,0,0), vec3(1,0,0), vec3(1,0,0), vec3(-1,0,0));
const vec3 BTG[6] = vec3[6](vec3(0,1,0), vec3(0,1,0), vec3(0,0,-1), vec3(0,0,1), vec3(0,1,0), vec3(0,1,0));
// living colour of grass: x = climate (0 parched .. 1 lush), y = patch noise
vec3 turfTint(float clim, float patchy) {
  vec3 dry = vec3(0.355, 0.295, 0.085), mid = vec3(0.128, 0.212, 0.032), lush = vec3(0.070, 0.170, 0.024);
  vec3 c = mix(mix(dry, mid, smoothstep(0.04, 0.30, clim)), lush, smoothstep(0.30, 0.85, clim)); // an ordinary meadow is about 0.35
  return c * mix(vec3(0.80, 0.86, 0.75), vec3(1.26, 1.15, 1.02), patchy);
}
float turfPatch(vec2 p) { return vnoise(p * 0.055) * 0.45 + vnoise(p * 0.21 + 3.1) * 0.33 + vnoise(p * 0.9) * 0.22; }
`;
/** The same together with the pictures of the materials. Shared with item and particle shaders. */
export const SURFACE = '\nuniform sampler2DArray uMatA, uMatN, uPics;' + LAND;

/** What people did to a surface, and things that shine: crystal, flames, molten rock. For fragment shaders, after SURFACE. */
export const SHINE = /* glsl */ `
// What a joiner, a potter or a painter did to a surface, see data/palette.ts. mean: the average of the material itself
void finish(int layer, vec4 pal, float hgt, inout vec3 alb, inout float rough, inout vec2 nt, inout float ao) {
  if (layer == L_TILES) { float body = smoothstep(0.30, 0.45, hgt); alb = mix(alb, alb * pal.rgb, body); return; } // the grout stays as it is
  alb *= pal.rgb; if (pal.a <= 0.0) return;
  if (pal.a > 1.0) { bool glaze = pal.a < ${1 + GLOSSY}; alb = mix(pal.rgb * 0.5, alb, glaze ? ${GLAZED} : ${PAINTED}); rough = pal.a - 1.0; nt *= glaze ? 0.14 : 0.45; ao = mix(1.0, ao, glaze ? 0.15 : 0.45); }
  else { if (layer == L_METAL) { alb = mix(pal.rgb * MEAN_METAL, alb, 0.30); nt *= 0.45; ao = mix(1.0, ao, 0.4); } rough = mix(rough, pal.a, 0.85); nt *= 0.35; }
}
// Printed paper and knotted rugs: the picture holds masks for up to three inks. code: which pattern; edge: distance to the nearest hem in metres
vec3 printed(int layer, int code, vec3 mask, vec3 dye, vec2 st, float edge, vec2 along) {
  float l = luma(dye);
  if (layer == L_PAPER) {
    float m = code < 3 ? mask[code] : 0.0; if (code == 3) { float px = fwidth(st.x) * 8.0, f = abs(fract(st.x * 4.0) - 0.5) * 2.0; m = max(smoothstep(0.5 - px, 0.5 + px, f) * 0.75, smoothstep(px, 0.0, abs(f - 0.36) - 0.03)); }
    vec3 paper = mix(dye, vec3(0.62, 0.58, 0.50), 0.10), ink = l > 0.30 ? paper * vec3(0.60, 0.56, 0.47) : l > 0.10 ? mix(paper * 1.5, vec3(0.70, 0.60, 0.42), 0.22) : mix(paper * 2.0, vec3(0.62, 0.42, 0.17), 0.50);
    return mix(paper, ink, m);
  }
  vec3 light = vec3(0.62, 0.52, 0.35), dark = l > 0.12 ? dye * vec3(0.16, 0.17, 0.22) : vec3(0.030, 0.024, 0.030), accent = dye.r > dye.b * 3.0 ? vec3(0.045, 0.115, 0.200) : vec3(0.50, 0.20, 0.045), field = dye;
  if (l > 0.5) { light = vec3(0.36, 0.27, 0.17); dark = vec3(0.075, 0.055, 0.045); field = vec3(0.66, 0.60, 0.48); }
  if (code == 2) { mask = vec3(0.0); } // plain with a hem
  if (code == 3) { float px = fwidth(st.y) * 8.0, f = fract(st.y * 1.5); mask = vec3(smoothstep(px, 0.0, abs(f - 0.20) - 0.045) + smoothstep(px, 0.0, abs(f - 0.36) - 0.02), smoothstep(px, 0.0, abs(f - 0.62) - 0.10), smoothstep(px, 0.0, abs(f - 0.62) - 0.035) + smoothstep(px, 0.0, abs(f - 0.88) - 0.05)); mask.g *= 1.0 - mask.b; }
  vec3 c = field; c = mix(c, light, sat(mask.r)); c = mix(c, dark, sat(mask.g)); c = mix(c, accent, sat(mask.b));
  if (edge < 0.30) { // the border: hem, guard stripe, a band with its own ornament, guard stripe
    float px = fwidth(edge) + 0.002; vec3 band = mix(dark, light, sat(along.x)); band = mix(band, accent, sat(along.y)); if (code == 2) band = dark;
    vec3 b = mix(light, band, smoothstep(0.070 - px, 0.070 + px, edge)); b = mix(b, light, smoothstep(0.205 - px, 0.205 + px, edge)); b = mix(b, dark, smoothstep(0.230 - px, 0.230 + px, edge)); b = mix(dark, b, smoothstep(0.035 - px, 0.035 + px, edge)); c = mix(b, c, smoothstep(0.250 - px, 0.250 + px, edge));
  }
  return c;
}
// cloth buttoned down in a pattern of diamonds: bends the surface, returns how dark the folds are. p: one unit from button to button
float tufted(vec2 p, inout vec2 nt) {
  vec2 q = vec2(p.x + p.y, p.x - p.y) * 0.5, f = fract(q) - 0.5; vec2 g = vec2(sin(3.14159 * f.x) * cos(3.14159 * f.y), cos(3.14159 * f.x) * sin(3.14159 * f.y)); float h = cos(3.14159 * f.x) * cos(3.14159 * f.y), d = length(0.5 - abs(f));
  float fold = smoothstep(0.10, 0.0, 0.5 - max(abs(f.x), abs(f.y))), knob = smoothstep(0.15, 0.12, d); nt += vec2(g.x + g.y, g.x - g.y) * 0.62 * (1.0 - knob); if (d < 0.15) { vec2 s = sign(f) * (abs(f) - 0.5); nt = vec2(s.x + s.y, s.x - s.y) * 3.0; }
  return mix(mix(1.0, 0.42, fold * (1.0 - knob)) * (0.80 + 0.20 * h), 0.95, knob);
}
// looking into crystal: facets deeper down, shifted against the surface as the ray bends on its way in. v: towards the eye in the frame of the face
vec3 inside(vec2 uv, vec2 v, float tile, vec2 dx, vec2 dy) {
  vec2 s = v / sqrt(max(2.25 - dot(v, v), 0.2)) * tile;
  return textureGrad(uMatA, vec3(uv + s * 0.07, L_CRYSTAL), dx, dy).rgb * 0.4 + textureGrad(uMatA, vec3(uv * 0.63 + s * 0.26 + 0.31, L_CRYSTAL), dx, dy).rgb * 0.7; }
// burning pitch: char with embers that breathe, livelier towards the top (up = 0..1)
vec3 burning(vec2 p, float hgt, float up) {
  float e = sat(vnoise(p * 24.0 + vec2(3.0, uTime * 0.7)) * 0.6 + vnoise(p * 57.0 - uTime * 0.3) * 0.4 + (hgt - 0.5) * 0.6 + up * 0.55 - 0.30); return vec3(5.6, 1.75 * e, 0.34 * e * e) * e * e; }
// coals: a deep red that breathes, brighter where air gets to them
vec3 coals(vec2 p, float hgt) { float e = sat(vnoise(p * 23.0 + 5.0) * 0.75 + vnoise(p * 7.0 + vec2(uTime * 0.35, -uTime * 0.2)) * 0.55 + (hgt - 0.5) * 0.5 - 0.22); return vec3(4.6, 1.15 * e, 0.12 * e * e) * e * e; }
// lamp glass: the flame behind it is brightest in the middle (m = -1..1)
vec3 lampGlass(vec2 m, float hgt) { float k = exp(-dot(m * vec2(1.5, 1.1), m * vec2(1.5, 1.1))); return mix(vec3(1.3, 0.42, 0.08), vec3(6.5, 3.9, 1.5), k * k) * (0.75 + 0.5 * hgt); }

// The night behind a portal: sheets of stars at different depths, which slide past each other as one moves. p: place on the surface in metres, v: towards the eye in its frame
vec3 starfield(vec2 p, vec3 v) {
  vec3 c = vec3(0.002, 0.004, 0.006); vec2 go = -v.xy / max(v.z, 0.18); float px = length(fwidth(p));
  for (int i = 0; i < 8; i++) {
    float k = float(i), deep = 0.35 + k * 0.55 + k * k * 0.16, a = k * 2.4, s = 2.3 - k * 0.10; vec2 q = (p + go * deep) * s / (1.0 + deep * 0.10); q = vec2(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a)) + vec2(k * 7.3, uTime * (0.05 + 0.012 * k));
    vec4 h = hashCell(vec3(floor(q), k + 60.0)); vec2 f = fract(q) - 0.2 - 0.6 * h.xy; float r = 0.035 + 0.085 * h.z * h.z, l = length(f), wide = max(px * s, 0.004), star = smoothstep(r + wide, r * 0.4, l) + 0.16 * exp(-l * l * 60.0);
    vec3 hue = h.w < 0.45 ? vec3(0.16, 0.75, 0.70) : h.w < 0.75 ? vec3(0.18, 0.38, 0.95) : h.w < 0.90 ? vec3(0.55, 0.22, 0.90) : vec3(0.75, 0.95, 0.90);
    c += hue * star * step(0.35, h.x + 0.3 * h.y) * (0.9 / (1.0 + k * 0.30)) * (0.7 + 0.3 * sin(uTime * (0.7 + h.y) + h.z * 30.0));
    c += vec3(0.010, 0.040, 0.046) * vnoise(q * 0.55 + k) / (1.0 + k); }
  return c; }
// obsidian that weeps: violet runs that well up and trickle down. p in metres
vec3 tears(vec2 p, float hgt) {
  vec2 q = p + (vec2(vnoise(p * 3.1), vnoise(p * 3.1 + 19.0)) - 0.5) * 0.30; float run = 1.0 - abs(vnoise(q * vec2(6.5, 2.1)) * 2.0 - 1.0), well = smoothstep(0.52, 0.78, vnoise(q * vec2(4.0, 2.6) + 31.0)), drop = 0.55 + 0.45 * vnoise(vec2(q.x * 7.0, q.y * 2.5 + uTime * 0.22));
  float k = (smoothstep(0.86, 0.985, run) * 0.75 + smoothstep(0.93, 1.0, run)) * well * drop; return vec3(0.46, 0.085, 1.25) * k * 2.1 + vec3(0.050, 0.008, 0.13) * well * (1.2 - hgt); }

// thrum: violet splinters that hum with the signal they carry (k = 0..1)
vec3 humming(vec3 alb, vec2 p, float hgt, float k) {
  float s = smoothstep(0.35, 0.9, hgt), w = vnoise(p * 6.0 + vec2(uTime * 1.7, -uTime * 1.1)), q = k > 0.0 ? 0.22 + 0.78 * k : 0.0; return alb * (0.10 + 0.25 * s) + vec3(1.60, 0.24, 2.60) * q * q * (0.45 + 1.7 * s) * (0.70 + 0.6 * w); }

// plates of crust: distance to the nearest gap, the way to it, a number for the plate
vec4 plates(vec2 p, float t) {
  vec2 c = floor(p), f = p - c, o[9], at = vec2(0.0), way = vec2(0.0); float md = 9.0, id = 0.0, e = 9.0;
  for (int i = 0; i < 9; i++) { vec2 g = vec2(i % 3, i / 3) - 1.0; vec4 r = hashCell(vec3(c + g, 7.0)); o[i] = g + 0.5 + 0.44 * sin(t * (0.6 + r.z) + 6.2832 * r.xy) - f; float q = dot(o[i], o[i]); if (q < md) { md = q; at = o[i]; id = r.w; } }
  for (int i = 0; i < 9; i++) { vec2 d = o[i] - at; float l = dot(d, d); if (l > 1e-5) { d /= sqrt(l); float k = dot((o[i] + at) * 0.5, d); if (k < e) { e = k; way = d; } } }
  return vec4(e, way, id); }
// Molten rock under a skin that keeps cooling, tearing and sinking. p in metres; falls = it runs down a wall.
// Gives its glow and changes what is there to be lit: colour, slope, roughness.
vec3 magma(vec2 p, bool falls, float hgt, inout vec3 alb, inout vec2 nt, inout float rough) {
  float t = uTime; vec2 q = p + (falls ? vec2(0.0, t * 0.30) : vec2(t * 0.032, t * 0.019)), s = falls ? vec2(1.25, 0.50) : vec2(0.72);
  float px = length(fwidth(p)); // finer than a pixel: fall back to the average
  vec2 bend = vec2(vnoise(q * 1.7 + 4.0), vnoise(q * 1.7 + vec2(17.0, 31.0))) - 0.5, frayed = vec2(vnoise(q * 6.5), vnoise(q * 6.5 + 23.0)) - 0.5, fine = vec2(vnoise(q * 21.0), vnoise(q * 21.0 + 11.0)) - 0.5;
  vec4 big = plates((q + bend * 0.60 + frayed * 0.16 + fine * 0.035) * s, t * 0.045), small = plates((q + bend * 0.35 + frayed * 0.12 + fine * 0.03) * s * 3.3 + 40.0, t * 0.05);
  float torn = smoothstep(0.37, 0.70, vnoise(q * 0.27 + t * 0.006) * 0.62 + vnoise(q * 0.71 + 9.0) * 0.38) * (falls ? 1.25 : 1.0), warm = 0.35 + 0.65 * smoothstep(0.2, 0.8, vnoise(q * 0.9 + 50.0)); // how open the skin is around here
  float gap = big.x / s.x, seam = small.x / (s.x * 3.3), hot = exp(-gap * mix(30.0, 6.5, torn)) * 1.05 + exp(-seam * mix(85.0, 26.0, torn)) * (0.42 + 0.50 * torn) * warm;
  float melt = smoothstep(0.30, 0.95, torn + small.w * 0.5 - 0.42 - seam * 1.1); hot = max(hot, melt * (0.78 + 0.30 * vnoise(q * vec2(5.0, 2.2) + bend * 6.0))); // whole plates that have gone under
  hot += (0.42 - hgt) * 0.55 * smoothstep(0.02, 0.35, hot); hot = mix(hot, 0.42 + 0.30 * torn, smoothstep(0.05, 0.45, px));
  float h = clamp(hot, 0.0, 1.35), lip = exp(-gap * 16.0) * (1.0 - smoothstep(0.35, 0.7, h));
  alb = alb * mix(0.85, 1.25, big.w) * (1.0 - 0.8 * smoothstep(0.25, 0.7, h)); rough = mix(0.62, 0.42, smoothstep(0.2, 0.6, h)); nt = nt * 1.2 * (1.0 - 0.7 * smoothstep(0.4, 0.8, h)) + big.yz * lip * 0.55;
  return vec3(3.4, 0.78 * h, 0.075 * h * h) * h * h * h * (0.92 + 0.08 * sin(t * 1.7 + big.w * 40.0)) + vec3(0.055, 0.0035, 0.0) * warm * (1.0 - hgt); }
`;

const TERRAIN_FS = SURFACE + SHINE + /* glsl */ `
in vec3 vPos; in vec2 vEdge; in vec4 vLight; in vec4 vExtra; flat in uint vFace; flat in int vGlow;
layout(location = 0) out vec4 oAlbedo; layout(location = 1) out vec4 oNormal; layout(location = 2) out vec3 oLight; layout(location = 3) out float oPart;
uniform float uQuality; uniform vec2 uDetailEnd;

vec2 rotTurn(vec2 u, bool r) { return r ? vec2(-u.y, u.x) : u; }

void main() {
  int layer = int(vFace & 255u), dir = int((vFace >> 24) & 7u), fringe = int((vFace >> 27) & 3u); bool turned = ((vFace >> 29) & 1u) != 0u;
  vec3 N = NRM[dir], T = TNG[dir], B = BTG[dir];
  vec3 toEye = uCam - vPos; float dist = max(length(toEye), 1e-5); vec3 V = toEye / dist;
  vec3 wp = vPos + uOrigin;
  vec3 cell = floor(wp - N * 0.02); vec4 h = hashCell(cell);
  vec2 st = vec2(dot(wp, T), dot(wp, B));
#ifdef LOD
  const bool cut = false, loose = false, hollow = false; const int piece = 0;
#else
  bool cut = ((vFace >> 30) & 1u) != 0u, loose = (vFace >> 31) != 0u, hollow = loose && (fringe & 1) != 0; float curl = loose && fringe > 1 ? 0.0698 : 0.0349; int piece = int(vExtra.a * 255.0 + 0.5); if (loose) fringe = 0;
  if (cut && piece < 255) st = (vEdge + vec2(piece & 15, piece >> 4)) / 16.0; // from the board or the cloth this part was cut out of; 255: goes on from block to block
  if (loose) { // it leans: its true slope, and the way its picture runs over it, from one pixel to the next
    vec3 px = dFdx(vPos), py = dFdy(vPos); vec2 ex = dFdx(vEdge), ey = dFdy(vEdge);
    vec3 ng = cross(px, py); float nl2 = dot(ng, ng); if (nl2 > 1e-12) N = ng * inversesqrt(nl2); if (dot(N, V) < 0.0) N = -N;
    float det = ex.x * ey.y - ey.x * ex.y;
    vec3 rawT = abs(det) > 1e-10 ? (px * ey.y - py * ex.y) * (det < 0.0 ? -1.0 : 1.0) : T;
    vec3 tp = rawT - N * dot(rawT, N); float tl2 = dot(tp, tp);
    if (tl2 > 1e-12) T = tp * inversesqrt(tl2);
    else { vec3 ref = abs(N.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0); T = normalize(cross(ref, N)); }
    B = cross(N, T);
  }
#endif
  vec4 info = uLayer[layer]; float tile = info.x;
  vec2 uv = rotTurn(vec2(st.x, -st.y), turned) * tile;
  bool cropped = info.y > 0.5 && vGlow != 5; // every block shows its own part of the picture
  if (cropped) { uv += h.xy * 7.0; if (h.z > 0.5) uv.x = -uv.x; }
  float mirror = cropped && h.z > 0.5 ? -1.0 : 1.0;
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  float pox = 1.0;
#ifdef PARALLAX
  if (dist < 11.0 && info.z > 0.0 && uQuality > 0.5 && !cut && !loose) {
    // march the view ray into the height field, then shade a little self shadow from the light
    vec3 vt = vec3(dot(V, T), dot(V, B), max(dot(V, N), 0.12)); vec2 vv = rotTurn(vec2(vt.x, -vt.y), turned); vv.x *= mirror;
    float amt = info.z * smoothstep(11.0, 6.0, dist); vec2 stepUv = -vv / vt.z * amt; float n = mix(14.0, 7.0, vt.z), ds = 1.0 / n, z = 1.0, last = 1.0, hgt = textureGrad(uMatA, vec3(uv, layer), dx, dy).a; vec2 p = uv;
    float prevH = hgt;
    for (int i = 0; i < 14 && hgt < z; i++) { last = z; prevH = hgt; z -= ds; p += stepUv * ds; hgt = textureGrad(uMatA, vec3(p, layer), dx, dy).a; }
    float a = hgt - z, b = last - prevH, t = a / max(a + b, 1e-4); p = mix(p, p - stepUv * ds, t); float hz = mix(z, last, t); uv = p;
    vec3 lt = vec3(dot(uLightDir, T), dot(uLightDir, B), dot(uLightDir, N));
    if (lt.z > 0.05) { vec2 lv = rotTurn(vec2(lt.x, -lt.y), turned); lv.x *= mirror; vec2 ls = lv / max(lt.z, 0.25) * amt; float occ = 0.0; for (int i = 1; i <= 4; i++) { float f = float(i) * 0.2; occ = max(occ, textureGrad(uMatA, vec3(uv + ls * f, layer), dx, dy).a - (hz + f * 0.9)); } pox = 1.0 - sat(occ * 5.0) * 0.75; }
  }
#endif
  vec4 A = textureGrad(uMatA, vec3(uv, layer), dx, dy), M = textureGrad(uMatN, vec3(uv, layer), dx, dy);
  vec3 alb = A.rgb; float hgt = A.a, rough = M.b, ao = M.a, metal = info.w; vec2 nt = (M.rg * 2.0 - 1.0) * vec2(mirror, 1.0); if (turned) nt = vec2(nt.y, -nt.x);
#ifdef LEAN
  float clim = vExtra.a, patchy = 0.5; int cls = C_SOLID; if (layer == L_GRASS || fringe > 0) patchy = turfPatch(wp.xz);
#else
  float clim = vExtra.a, patchy = turfPatch(wp.xz); int cls = C_SOLID;
#endif

  // ground cover spilling over the rim of a block
  if (layer == L_GRASS) { alb = turfTint(clim, patchy) * (0.35 + 0.9 * hgt) * mix(1.0, luma(alb) / 0.12, 0.5) * mix(0.42, 1.0, smoothstep(uDetailEnd.x * 0.3, uDetailEnd.x, dist)); rough = 0.85; }
#ifdef LOD
  if (layer == L_GRASS) alb = turfTint(clim, patchy) * (0.72 + 0.5 * hgt) * 0.92;
#endif
  if (fringe > 0) {
    float d = 1.0 - fract(wp.y - 1e-4), wob = vnoise(vec2(st.x * 9.0, cell.y * 7.0)) * 0.10 + vnoise(vec2(st.x * 31.0, 2.0)) * 0.07, edge = (fringe == 2 ? 0.17 : 0.075) + wob + (hgt - 0.5) * 0.06;
    if (d < edge) {
      int gl = fringe == 1 ? L_GRASS : fringe == 2 ? L_SNOW : L_LITTER; vec2 g = vec2(st.x, -st.y) * uLayer[gl].x; vec4 GA = texture(uMatA, vec3(g, gl)), GN = texture(uMatN, vec3(g, gl));
      alb = fringe == 1 ? turfTint(clim, patchy) * (0.35 + 0.9 * GA.a) * mix(1.0, 0.55, d / edge) : GA.rgb; rough = GN.b; ao = GN.a; nt = (GN.rg * 2.0 - 1.0) * 0.8; float lip = smoothstep(edge * 0.45, edge, d); nt.y += 0.5 * (1.0 - lip) - 0.35 * lip; metal = 0.0; if (fringe == 2) cls = C_SNOW;
    } else ao *= mix(0.45, 1.0, smoothstep(edge, edge + 0.10, d));
  }
  if (layer == L_SNOW) cls = C_SNOW;
  if (layer >= L_LEAF0 && layer <= L_NEST) {
    float away = smoothstep(uDetailEnd.y * 0.3, uDetailEnd.y, dist); cls = C_FOLIAGE; alb *= 0.80 + 0.35 * vnoise(wp.xz * 0.11 + wp.y * 0.07); alb *= mix(0.45, 1.0, away);
    if (away > 0.0) { // too far for single leaves: clumps that catch the light and dark gaps between them, as far as pixels can show them
      float px = sqrt(length(dx) * length(dy)) / tile, big = away * sat(1.6 - px * 2.4), small = away * sat(1.6 - px * 6.0); vec2 q = st + N.xz * 7.3 + N.y * 3.1;
      float lump = (vnoise(q * 1.9) - 0.5) * 0.9 * big + (vnoise(q * 4.7 + 5.0) - 0.5) * 1.1 * small; alb *= max(1.0 + lump, 0.25); ao *= sat(1.0 + lump * 0.8); nt = nt * 0.5 + (vec2(vnoise(q * 1.9 + 31.0), vnoise(q * 1.9 + 57.0)) - 0.5) * 1.7 * big; }
  }

  float rim = 0.0;
  // tone varies per block and across the landscape
  float var = cropped ? 0.26 : vGlow == 5 ? 0.0 : 0.10; alb *= 1.0 + (cut ? fract(float(piece) * 0.618) - 0.5 : h.w - 0.5) * var; alb *= 0.90 + 0.2 * vnoise(wp.xz * 0.043 + wp.y * 0.05);
  int tint = int(vExtra.b * 255.0 + 0.5); vec4 pal = tone(tint);
#ifndef LOD
  if (vGlow == 6) { // a picture: painted canvas behind a little varnish
    // several frames show one picture together: which part this is, and how many there are; what does not fit is cut off at the sides
    vec2 whole = vec2(((piece >> 4) & 3) + 1, (piece >> 6) + 1); float large = max(whole.x, whole.y); vec2 at = (vec2(piece & 3, (piece >> 2) & 3) + vEdge / 16.0 + (large - whole) * 0.5) / large; at.y = 1.0 - at.y; alb = texture(uPics, vec3(at, tint)).rgb * mix(0.86, 1.10, hgt); nt *= 0.55; rough = 0.42 + 0.2 * hgt; ao = 1.0; pal = vec4(1.0); tint = 0;
  } else if (layer >= L_PAPER && layer <= L_KILIM) {
    vec2 hem = vec2(9.0); if (layer >= L_RUG) { vec2 far = vec2(((vFace >> 16) & 15u) + 1u, ((vFace >> 20) & 15u) + 1u) / 16.0, at = vEdge / 16.0; uint out4 = (vFace >> 8) & 15u; hem = vec2(min((out4 & 1u) != 0u ? at.x : 9.0, (out4 & 2u) != 0u ? far.x - at.x : 9.0), min((out4 & 4u) != 0u ? at.y : 9.0, (out4 & 8u) != 0u ? far.y - at.y : 9.0)); }
    float edge = min(hem.x, hem.y); vec3 orn = textureGrad(uMatA, vec3(uv * 2.0, L_RUG), dx * 2.0, dy * 2.0).rgb;
    alb = printed(layer, vGlow - 8, alb, pal.rgb * 0.72, st, edge, vec2(orn.r, orn.b)) * (layer >= L_RUG ? 0.62 + 0.62 * hgt : 0.94 + 0.12 * hgt);
  } else
#endif
  if (tint > 0) {
    if (layer == L_TILES && vGlow == 10 && ((int(floor(st.x * 4.0)) + int(floor(st.y * 4.0))) & 1) == 0) pal = vec4(0.97, 0.96, 0.92, 0.0); // every other tile is white
    finish(layer, pal, hgt, alb, rough, nt, ao);
  }

#ifndef LOD
  // rounded edges: distance to each edge in metres, bending the normal outwards where the block ends
  vec2 size = vec2(((vFace >> 16) & 15u) + 1u, ((vFace >> 20) & 15u) + 1u) / 16.0, e0 = vEdge / 16.0; vec4 e = vec4(e0.x, size.x - e0.x, e0.y, size.y - e0.y);
  uint cvx = (vFace >> 8) & 15u, ccv = (vFace >> 12) & 15u; float r = min(0.075, min(size.x, size.y) * 0.22) * (0.65 + 0.7 * hgt); vec2 bend = vec2(0.0); float wear = 0.0;
  int plump = 0;
  if (loose && cvx != 0u) { // round: the slope turns from side to side, and along the line where it swells
    vec2 a = (e0 / size * 2.0 - 1.0) * vec2(float(cvx) * curl, (float(ccv) - 8.0) * 0.0698) * (hollow ? -1.0 : 1.0); nt += sin(a); cvx = ccv = 0u;
  } else if (cut || loose) { if (loose) cvx = ccv < 15u ? 15u : 0u; plump = int(ccv); r = plump == 0 ? min(0.014, min(size.x, size.y) * 0.25) : min(float(plump) * 0.0125, min(size.x, size.y) * 0.49); ccv = 0u; }
  if (vGlow == 9 && (layer < L_PAPER || layer > L_KILIM)) ao *= tufted(vEdge / 4.0, nt); else if (plump > 4 && !(loose && plump > 14)) nt += (vec2(vnoise(st * 5.0 + wp.xz * 0.7), vnoise(st * 5.0 + wp.zx * 0.7 + 17.0)) - 0.5) * 0.30; // nobody plumps a cushion up perfectly
  float soft = min(1.0, 0.035 / max(fwidth(e0.x) + fwidth(e0.y), 1e-4)); // fades before the bevel gets thinner than a pixel
#ifdef LEAN
  { // all four at a time
    vec4 on = vec4(notEqual(uvec4(cvx) & uvec4(1u, 2u, 4u, 8u), uvec4(0u))), in_ = vec4(notEqual(uvec4(ccv) & uvec4(1u, 2u, 4u, 8u), uvec4(0u))) * (1.0 - on), k = clamp(1.0 - e / r, 0.0, 1.0) * on, c = clamp(1.0 - e / 0.14, 0.0, 1.0) * in_, g = cropped ? clamp(1.0 - e / 0.022, 0.0, 1.0) * (1.0 - on - in_) * soft : vec4(0.0), b = k * k * 1.15 + g * 0.45;
    bend = b.yw - b.xz; wear = max(max(k.x, k.y), max(k.z, k.w)); c = (1.0 - 0.5 * c * c) * (1.0 - 0.42 * g); ao *= c.x * c.y * c.z * c.w;
  }
#else
  for (int i = 0; i < 4; i++) {
    float s = (i & 1) == 0 ? -1.0 : 1.0; vec2 ax = i < 2 ? vec2(s, 0.0) : vec2(0.0, s); uint bit = 1u << uint(i);
    if ((cvx & bit) != 0u) { float k = sat(1.0 - e[i] / r); bend += ax * k * k * 1.15; wear = max(wear, k); }
    else if ((ccv & bit) != 0u) { float k = sat(1.0 - e[i] / 0.14); ao *= 1.0 - 0.5 * k * k; }
    else if (cropped) { float k = sat(1.0 - e[i] / 0.022); bend += ax * k * 0.45 * soft; ao *= 1.0 - 0.42 * k * soft; }
  }
#endif
  nt += bend * mix(0.45, 1.0, soft); if (plump > 1) wear = 0.0; if (metal > 0.5) { alb *= 1.0 + wear * 0.7; } else alb *= 1.0 + wear * 0.12;
  rim = wear;
#endif
  if (tint == SILVERED || tint == POLISHED_) { alb = pal.rgb; nt = vec2(0.0); rough = tint == SILVERED ? 0.04 : 0.30; ao = pox = 1.0; } // a mirror from far away, see mirrors.ts, and its edge
  vec3 n = normalize(N * max(sqrt(max(0.0, 1.0 - dot(nt, nt))), 0.25) + T * nt.x + B * nt.y);

  // damp ground at the waterline
  float wet = smoothstep(64.75, 63.9, wp.y + (hgt - 0.5) * 0.35) * smoothstep(0.05, 0.3, vLight.r) * step(60.0, wp.y);
  alb *= mix(1.0, 0.52, wet); rough = mix(rough, 0.28, wet * 0.85);

  vec3 shine = vec3(0.0);
  // things that shine on their own
  if (vGlow > 0) {
    float fl = 0.8 + 0.2 * sin(uTime * 11.0 + wp.x * 3.0) * sin(uTime * 7.3 + wp.z * 5.0); vec2 face = vEdge / vec2(((vFace >> 16) & 15u) + 1u, ((vFace >> 20) & 15u) + 1u);
    if (vGlow == 1) { shine = burning(st, hgt, N.y > 0.5 ? 1.0 : N.y < -0.5 ? 0.0 : face.y) * fl; alb *= 0.14; }
    else if (vGlow == 2 && cut) { shine = coals(wp.xz, hgt); alb *= 0.25; }
    else if (vGlow == 2) { float e = vnoise(wp.xz * 9.0 + vec2(uTime * 0.25, 0.0)) * 0.6 + hgt * 0.5; shine = FIRE * (0.35 + 6.0 * smoothstep(0.45, 0.8, e)) * fl; }
    else if (vGlow == 3) shine = (loose ? lampGlass(vec2(1.05 - 1.05 * abs(dot(n, V)), 0.0), 0.5) : lampGlass(N.y > 0.5 ? vec2(0.0) : face * 2.0 - 1.0, hgt)) * (0.7 + 0.3 * fl);
    else if (vGlow == 7) shine = alb * vec3(7.0, 4.1, 1.75) * (0.30 + 0.85 * exp(-3.2 * (face.y - 0.42) * (face.y - 0.42)) * (hollow ? 1.5 : 1.0)); // a shade with a light in it
    else if (vGlow == 32) { shine = starfield(vec2(dot(wp, T), dot(wp, B)), vec3(dot(V, T), dot(V, B), dot(V, N))) * (1.0 + 5.0 * luma(skyLight(vec3(0.0, 1.0, 0.0))) * vLight.r); alb = vec3(0.004); rough = 0.9; nt = vec2(0.0); n = N; ao = 1.0; }
    else if (vGlow == 33) shine = tears(vec2(dot(wp, T) + dot(wp, N) * 3.0, dot(wp, B)), hgt) * (1.0 + 2.5 * luma(skyLight(vec3(0.0, 1.0, 0.0))) * vLight.r);
    else if (vGlow == 34) { alb = vec3(0.030, 0.036, 0.042); n = N; rough = 0.14; ao = 1.0; shine = FIRE * vExtra.r * (0.30 + 0.55 * h.w); } // a window behind which somebody lives, from afar
    else if (vGlow >= 16) shine = humming(alb, st, hgt, float(vGlow - 16) / 15.0);
    else if (vGlow == 5) { shine = magma(st, abs(N.y) < 0.5, hgt, alb, nt, rough); n = normalize(N * max(sqrt(max(0.0, 1.0 - dot(nt, nt))), 0.25) + T * nt.x + B * nt.y); }
  }
  if (layer == L_CRYSTAL && vGlow != 3) {
    vec3 deep = inside(uv, rotTurn(vec2(-dot(V, T), dot(V, B)), turned) * vec2(mirror, 1.0), tile, dx, dy); float breath = 0.82 + 0.18 * sin(uTime * 1.3 + cell.x * 2.0 + cell.z);
    shine = deep * deep * 2.3 * breath + alb * rim * 0.9; alb *= 0.45;
  } else if (layer == L_GLOWSTONE) { float g = smoothstep(0.10, 0.62, luma(alb)); shine = alb * vec3(1.0, 0.82, 0.52) * (0.35 + 6.5 * g * g); }
  else if (layer == L_SCULK) { float g = smoothstep(0.02, 0.13, alb.b - alb.r * 1.5) * smoothstep(0.35, 0.75, vnoise(st * 0.9 + 3.0) * 0.7 + 0.5 * vnoise(st * 2.1 + uTime * 0.12)); shine = vec3(0.02, 0.55, 0.66) * g * (0.35 + 0.35 * sin(uTime * 0.9 + dot(cell, vec3(0.7, 1.1, 0.9)))); }
  else if (layer == L_THRUM && vGlow == 0) shine = humming(alb, st, hgt, 0.30);
  else if (layer == L_THRUMORE) shine = humming(alb, st, hgt, 0.12) * smoothstep(0.06, 0.22, alb.b - alb.g * 1.6);
  else if (layer == L_AURORITE) { float g = smoothstep(0.10, 0.34, max(alb.b, alb.g) - alb.r * 1.1); shine = alb * alb * g * 2.2 * (0.75 + 0.25 * sin(uTime * 1.1 + dot(cell, vec3(1.3, 2.1, 0.7)))); }

  vec3 L = (metal > 0.5 ? gleam(n, V, rough, vLight.r, vLight.gba, vExtra.r, vExtra.g) : indirect(n, vLight.r, vLight.gba, vExtra.r, vExtra.g)) * alb * ao;
  if (vGlow == 5) L *= 0.30; // its own light does not fall back on it
  L += shine;
  if (layer == L_ICE) rough *= 0.6;

  oAlbedo = vec4(sqrt(sat(alb)), sat(vLight.r * ao * pox));
  oNormal = packNR(n, rough, metal > 0.5 ? C_METAL : cls);
  oLight = L; oPart = 0.0;
}`;

export function terrainMaterial(lod: boolean, scale: number): THREE.RawShaderMaterial {
  const m = shader(lod ? 'distant terrain' : 'terrain', TERRAIN_VS, TERRAIN_FS, { uScale: { value: scale }, uQuality: { value: 1 } });
  m.defines = lod ? { LOD: 1 } : { PARALLAX: 1 };
  return m;
}

/** Depth only variant for the shadow maps. */
export function terrainShadowMaterial(scale: number): THREE.RawShaderMaterial {
  return shader('terrain shadow', /* glsl */ `
in vec4 aPos; uniform mat4 modelMatrix; uniform float uScale; uniform mat4 uShadowVP;
void main() { gl_Position = uShadowVP * (modelMatrix * vec4(aPos.xyz * uScale, 1.0)); gl_Position.z = max(gl_Position.z, -gl_Position.w); }`,
  'void main() {}', { uScale: { value: scale }, uShadowVP: SHADOW_VP }, { colorWrite: false, side: THREE.DoubleSide });
}
/** View-projection of whichever cascade is being drawn. */
export const SHADOW_VP = { value: new THREE.Matrix4() };
