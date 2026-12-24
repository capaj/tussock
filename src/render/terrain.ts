import * as THREE from 'three';
import { mat } from '../data/materials.ts';
import { MATERIALS } from '../data/materials.ts';
import { SILVER } from '../world/blocks.ts';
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

/** Uploads a quad mesh straight into GPU buffers, so the cost lands when we choose and no CPU copy is kept. */
export function quadGeometry(gl: WebGL2RenderingContext, m: QuadMesh): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), n = m.quads * 4;
  const put = (name: string, data: Uint16Array | Uint32Array | Uint8Array, type: number, items: number, bytes: 1 | 2 | 4, normalized: boolean) => {
    const b = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data as Uint8Array<ArrayBuffer>, gl.STATIC_DRAW);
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

/** Frame of a face direction and helpers to read materials. Shared with item and particle shaders. */
export const SURFACE = /* glsl */ `
uniform sampler2DArray uMatA, uMatN;
uniform vec4 uLayer[${MATERIALS.length}]; // 1/tile, crop per block, parallax, metal
uniform vec3 uPalette[22];
#define SILVERED ${SILVER}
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

/** Things that shine: crystal, flames, molten rock. For fragment shaders, after SURFACE. */
export const SHINE = /* glsl */ `
// looking into crystal: facets deeper down, shifted against the surface as the ray bends on its way in. v: towards the eye in the frame of the face
vec3 inside(vec2 uv, vec2 v, float tile, vec2 dx, vec2 dy) {
  vec2 s = v / sqrt(max(2.25 - dot(v, v), 0.2)) * tile;
  return textureGrad(uMatA, vec3(uv + s * 0.07, L_CRYSTAL), dx, dy).rgb * 0.4 + textureGrad(uMatA, vec3(uv * 0.63 + s * 0.26 + 0.31, L_CRYSTAL), dx, dy).rgb * 0.7; }
// burning pitch: char with embers that breathe, livelier towards the top (up = 0..1)
vec3 burning(vec2 p, float hgt, float up) {
  float e = sat(vnoise(p * 24.0 + vec2(3.0, uTime * 0.7)) * 0.6 + vnoise(p * 57.0 - uTime * 0.3) * 0.4 + (hgt - 0.5) * 0.6 + up * 0.55 - 0.30); return vec3(5.6, 1.75 * e, 0.34 * e * e) * e * e; }
// lamp glass: the flame behind it is brightest in the middle (m = -1..1)
vec3 lampGlass(vec2 m, float hgt) { float k = exp(-dot(m * vec2(1.5, 1.1), m * vec2(1.5, 1.1))); return mix(vec3(1.3, 0.42, 0.08), vec3(6.5, 3.9, 1.5), k * k) * (0.75 + 0.5 * hgt); }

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
  vec3 toEye = uCam - vPos; float dist = length(toEye); vec3 V = toEye / dist;
  vec3 wp = vPos + uOrigin;
  vec3 cell = floor(wp - N * 0.02); vec4 h = hashCell(cell);
  vec2 st = vec2(dot(wp, T), dot(wp, B));
  vec4 info = uLayer[layer]; float tile = info.x;
  vec2 uv = rotTurn(vec2(st.x, -st.y), turned) * tile;
  bool cropped = info.y > 0.5 && vGlow != 5; // every block shows its own part of the picture
  if (cropped) { uv += h.xy * 7.0; if (h.z > 0.5) uv.x = -uv.x; }
  float mirror = cropped && h.z > 0.5 ? -1.0 : 1.0;
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  float pox = 1.0;
#ifdef PARALLAX
  if (dist < 11.0 && info.z > 0.0 && uQuality > 0.5) {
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
  float clim = vExtra.a, patchy = turfPatch(wp.xz); int cls = C_SOLID;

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
  if (layer >= L_LEAF0) {
    float away = smoothstep(uDetailEnd.y * 0.3, uDetailEnd.y, dist); cls = C_FOLIAGE; alb *= 0.80 + 0.35 * vnoise(wp.xz * 0.11 + wp.y * 0.07); alb *= mix(0.45, 1.0, away);
    if (away > 0.0) { // too far for single leaves: clumps that catch the light and dark gaps between them, as far as pixels can show them
      float px = sqrt(length(dx) * length(dy)) / tile, big = away * sat(1.6 - px * 2.4), small = away * sat(1.6 - px * 6.0); vec2 q = st + N.xz * 7.3 + N.y * 3.1;
      float lump = (vnoise(q * 1.9) - 0.5) * 0.9 * big + (vnoise(q * 4.7 + 5.0) - 0.5) * 1.1 * small; alb *= max(1.0 + lump, 0.25); ao *= sat(1.0 + lump * 0.8); nt = nt * 0.5 + (vec2(vnoise(q * 1.9 + 31.0), vnoise(q * 1.9 + 57.0)) - 0.5) * 1.7 * big; }
  }

  float rim = 0.0;
  // tone varies per block and across the landscape
  float var = cropped ? 0.26 : vGlow == 5 ? 0.0 : 0.10; alb *= 1.0 + (h.w - 0.5) * var; alb *= 0.90 + 0.2 * vnoise(wp.xz * 0.043 + wp.y * 0.05);
  int tint = int(vExtra.b * 255.0 + 0.5); if (tint > 0 && tint < 22) alb *= uPalette[tint];

#ifndef LOD
  // rounded edges: distance to each edge in metres, bending the normal outwards where the block ends
  vec2 size = vec2(((vFace >> 16) & 15u) + 1u, ((vFace >> 20) & 15u) + 1u) / 16.0, e0 = vEdge / 16.0; vec4 e = vec4(e0.x, size.x - e0.x, e0.y, size.y - e0.y);
  uint cvx = (vFace >> 8) & 15u, ccv = (vFace >> 12) & 15u; float r = min(0.075, min(size.x, size.y) * 0.22) * (0.65 + 0.7 * hgt); vec2 bend = vec2(0.0); float wear = 0.0;
  float soft = min(1.0, 0.035 / max(fwidth(e0.x) + fwidth(e0.y), 1e-4)); // fades before the bevel gets thinner than a pixel
  for (int i = 0; i < 4; i++) {
    float s = (i & 1) == 0 ? -1.0 : 1.0; vec2 ax = i < 2 ? vec2(s, 0.0) : vec2(0.0, s); uint bit = 1u << uint(i);
    if ((cvx & bit) != 0u) { float k = sat(1.0 - e[i] / r); bend += ax * k * k * 1.15; wear = max(wear, k); }
    else if ((ccv & bit) != 0u) { float k = sat(1.0 - e[i] / 0.14); ao *= 1.0 - 0.5 * k * k; }
    else if (cropped) { float k = sat(1.0 - e[i] / 0.022); bend += ax * k * 0.45 * soft; ao *= 1.0 - 0.42 * k * soft; }
  }
  nt += bend * mix(0.45, 1.0, soft); if (metal > 0.5) { alb *= 1.0 + wear * 0.7; } else alb *= 1.0 + wear * 0.12;
  rim = wear;
#endif
  if (tint == SILVERED || tint == SILVERED + 1) { alb = uPalette[tint]; nt = vec2(0.0); rough = tint == SILVERED ? 0.04 : 0.30; ao = pox = 1.0; } // a mirror from far away, see mirrors.ts, and its edge
  vec3 n = normalize(N * max(sqrt(max(0.0, 1.0 - dot(nt, nt))), 0.25) + T * nt.x + B * nt.y);

  // damp ground at the waterline
  float wet = smoothstep(64.75, 63.9, wp.y + (hgt - 0.5) * 0.35) * smoothstep(0.05, 0.3, vLight.r) * step(60.0, wp.y);
  alb *= mix(1.0, 0.52, wet); rough = mix(rough, 0.28, wet * 0.85);

  vec3 shine = vec3(0.0);
  // things that shine on their own
  if (vGlow > 0) {
    float fl = 0.8 + 0.2 * sin(uTime * 11.0 + wp.x * 3.0) * sin(uTime * 7.3 + wp.z * 5.0); vec2 face = vEdge / vec2(((vFace >> 16) & 15u) + 1u, ((vFace >> 20) & 15u) + 1u);
    if (vGlow == 1) { shine = burning(st, hgt, N.y > 0.5 ? 1.0 : N.y < -0.5 ? 0.0 : face.y) * fl; alb *= 0.14; }
    else if (vGlow == 2) shine = FIRE * (0.35 + 6.0 * smoothstep(0.45, 0.8, vnoise(wp.xz * 9.0 + vec2(uTime * 0.25, 0.0)) * 0.6 + hgt * 0.5)) * fl;
    else if (vGlow == 3) shine = lampGlass(N.y > 0.5 ? vec2(0.0) : face * 2.0 - 1.0, hgt) * (0.7 + 0.3 * fl);
    else if (vGlow >= 16) shine = humming(alb, st, hgt, float(vGlow - 16) / 15.0);
    else if (vGlow == 4) { alb = vec3(0.030, 0.036, 0.042); n = N; rough = 0.14; ao = 1.0; shine = FIRE * vExtra.r * (0.30 + 0.55 * h.w); } // a window far away: dark by day, and at night somebody is at home
    else if (vGlow == 5) { shine = magma(st, abs(N.y) < 0.5, hgt, alb, nt, rough); n = normalize(N * max(sqrt(max(0.0, 1.0 - dot(nt, nt))), 0.25) + T * nt.x + B * nt.y); }
  }
  if (layer == L_CRYSTAL && vGlow != 3) {
    vec3 deep = inside(uv, rotTurn(vec2(-dot(V, T), dot(V, B)), turned) * vec2(mirror, 1.0), tile, dx, dy); float breath = 0.82 + 0.18 * sin(uTime * 1.3 + cell.x * 2.0 + cell.z);
    shine = deep * deep * 2.3 * breath + alb * rim * 0.9; alb *= 0.45;
  } else if (layer == L_THRUM && vGlow == 0) shine = humming(alb, st, hgt, 0.30);
  else if (layer == L_THRUMORE) shine = humming(alb, st, hgt, 0.12) * smoothstep(0.06, 0.22, alb.b - alb.g * 1.6);
  else if (layer == L_AURORITE) { float g = smoothstep(0.10, 0.34, max(alb.b, alb.g) - alb.r * 1.1); shine = alb * alb * g * 2.2 * (0.75 + 0.25 * sin(uTime * 1.1 + dot(cell, vec3(1.3, 2.1, 0.7)))); }

  vec3 L = indirect(n, vLight.r, vLight.gba, vExtra.r, vExtra.g) * alb * ao;
  if (metal > 0.5) L *= 0.10;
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
