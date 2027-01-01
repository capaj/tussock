import * as THREE from 'three';
import { Rng, clamp, lerp, saturate, smoothstep } from '../core/math.ts';
import { G } from './globals.ts';
import { Pass, target } from './gfx.ts';
import { END, NETHER, OVERWORLD, type Realm } from '../world/realms.ts';

/** Physical constants in kilometres, after Hillaire 2020. */
const AIR = /* glsl */ `
const float RG = 6360.0, RT = 6460.0, EYE = 0.9;
const vec3 BR = vec3(5.802, 13.558, 33.1) * 1e-3;
const float BMS = 3.996e-3, BME = 4.44e-3;
const vec3 BO = vec3(0.650, 1.881, 0.085) * 1e-3;
void medium(float h, out vec3 sr, out float sm, out vec3 ext) {
  sr = BR * exp(-h / 8.0); sm = BMS * exp(-h / 1.2);
  ext = sr + BME * exp(-h / 1.2) + BO * max(0.0, 1.0 - abs(h - 25.0) / 15.0);
}
float raySphere(float r, float mu, float R) { float d = r * r * (mu * mu - 1.0) + R * R; return d < 0.0 ? -1.0 : -r * mu + sqrt(d); }
bool hitsGround(float r, float mu) { return mu < 0.0 && r * r * (mu * mu - 1.0) + RG * RG >= 0.0; }
vec2 tUv(float r, float mu) { return vec2(0.5 + 0.5 * sign(mu) * sqrt(abs(mu)), sqrt(clamp((r - RG) / (RT - RG), 0.0, 1.0))); }
`;

const T_FS = AIR + /* glsl */ `
in vec2 vUv; out vec4 o;
void main() {
  float m = vUv.x * 2.0 - 1.0, mu = sign(m) * m * m, r = RG + vUv.y * vUv.y * (RT - RG);
  if (hitsGround(r, mu)) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
  float L = raySphere(r, mu, RT), dt = L / 40.0; vec3 tau = vec3(0.0);
  for (int i = 0; i < 40; i++) {
    float t = (float(i) + 0.5) * dt, rr = sqrt(r * r + t * t + 2.0 * r * t * mu); vec3 sr, ext; float sm;
    medium(rr - RG, sr, sm, ext); tau += ext * dt;
  }
  o = vec4(exp(-tau), 1.0);
}`;

const MS_FS = AIR + /* glsl */ `
in vec2 vUv; out vec4 o; uniform sampler2D uT;
void main() {
  float mus = vUv.x * 2.0 - 1.0, r = RG + max(vUv.y, 0.002) * (RT - RG); vec3 sun = vec3(sqrt(1.0 - mus * mus), mus, 0.0);
  vec3 L2 = vec3(0.0), F = vec3(0.0);
  for (int a = 0; a < 8; a++) for (int b = 0; b < 8; b++) {
    float ph = (float(a) + 0.5) / 8.0 * 2.0 * PI, ct = 1.0 - 2.0 * (float(b) + 0.5) / 8.0, st = sqrt(1.0 - ct * ct); vec3 d = vec3(cos(ph) * st, ct, sin(ph) * st);
    bool g = hitsGround(r, d.y); float LL = g ? -r * d.y - sqrt(max(0.0, r * r * (d.y * d.y - 1.0) + RG * RG)) : raySphere(r, d.y, RT), dt = LL / 20.0;
    vec3 thr = vec3(1.0);
    for (int i = 0; i < 20; i++) {
      vec3 p = vec3(0.0, r, 0.0) + d * (float(i) + 0.5) * dt; float rr = length(p); vec3 sr, ext; float sm; medium(rr - RG, sr, sm, ext);
      vec3 s = sr + sm, tr = exp(-ext * dt), ts = texture(uT, tUv(rr, dot(p, sun) / rr)).rgb, k = (1.0 - tr) / max(ext, 1e-6);
      L2 += thr * s * ts * k / (4.0 * PI); F += thr * s * k; thr *= tr;
    }
    if (g) { vec3 p = vec3(0.0, r, 0.0) + d * LL; float m = dot(normalize(p), sun); L2 += thr * texture(uT, tUv(RG, m)).rgb * max(m, 0.0) * 0.25 / PI; }
  }
  L2 /= 64.0; F /= 64.0; o = vec4(L2 / (1.0 - F), 1.0);
}`;

/** Maps a direction to the sky panorama; half of the rows cover the first degrees above the horizon. */
export const SKY_LOOKUP = /* glsl */ `
uniform sampler2D uSkyLut;
vec2 skyUv(vec3 d) { float e = asin(clamp(d.y, -1.0, 1.0)) / (0.5 * PI); return vec2(atan(d.z, d.x) / (2.0 * PI) + 0.5, 0.5 + 0.5 * sign(e) * sqrt(abs(e))); }
vec3 skyColor(vec3 d) { return textureLod(uSkyLut, skyUv(d), 0.0).rgb; }
uniform vec4 uAir;  // haze density, mist density, mist top, god ray strength
uniform vec3 uSunDir;
// how much air lies below a height: evenly thick up to 60 m, thinner and thinner above
float airBelow(float y) { float h = (y - 60.0) / 60.0; return h < 0.0 ? h : 1.0 - exp(-h); }
// aerial perspective: blue extinction with distance plus mist that settles in low ground
vec3 airTransmittance(vec3 p, vec3 v, float dist) {
  float y0 = uCam.y, y1 = p.y, dy = (y1 - y0) / 60.0;
  float mean = abs(dy) > 0.01 ? (airBelow(y1) - airBelow(y0)) / dy : exp(-max(y0 - 60.0, 0.0) / 60.0);
  float low = exp(-max(min(y0, y1) - uAir.z, 0.0) * 0.09);
  return exp(-dist * (vec3(0.55, 0.95, 1.75) * uAir.x * (0.35 + 0.65 * mean) + uAir.y * low));
}
vec3 airLight(vec3 v) {
  vec3 d = normalize(vec3(v.x, max(v.y, 0.0) * 0.6 + 0.045, v.z));
  return skyColor(d);
}
vec3 applyAir(vec3 c, vec3 p, vec3 v, float dist) { vec3 t = airTransmittance(p, v, dist); return c * t + airLight(v) * (1.0 - t); }
`;

const SKY_FS = AIR + /* glsl */ `
in vec2 vUv; out vec4 o; uniform sampler2D uT, uMS; uniform vec3 uSunDir, uMoonDir; uniform vec3 uSunI, uMoonI; uniform vec4 uVeil, uMurk; // how bright a closed sky is overhead, and how far it has closed; the colour of the haze where there is no sky at all, and 1 there
float hg(float c, float g) { return (1.0 - g * g) / (4.0 * PI * pow(1.0 + g * g - 2.0 * g * c, 1.5)); }
void main() {
  if (uMurk.a > 0.5) { o = vec4(uMurk.rgb, 1.0); return; }
  float az = (vUv.x - 0.5) * 2.0 * PI, m = vUv.y * 2.0 - 1.0, e = sign(m) * m * m * 0.5 * PI; vec3 d = vec3(cos(az) * cos(e), sin(e), sin(az) * cos(e));
  float r = RG + EYE; bool g = hitsGround(r, d.y); float L = g ? -r * d.y - sqrt(r * r * (d.y * d.y - 1.0) + RG * RG) : raySphere(r, d.y, RT);
  const int N = 32; vec3 thr = vec3(1.0), sum = vec3(0.0); float cs = dot(d, uSunDir), cm = dot(d, uMoonDir), t0 = 0.0;
  float prs = 3.0 / (16.0 * PI) * (1.0 + cs * cs), prm = 3.0 / (16.0 * PI) * (1.0 + cm * cm), pms = hg(cs, 0.80), pmm = hg(cm, 0.8);
  for (int i = 0; i < N; i++) {
    float f = (float(i) + 1.0) / float(N), t1 = L * f * f, dt = t1 - t0, t = mix(t0, t1, 0.4); t0 = t1; vec3 p = vec3(0.0, r, 0.0) + d * t; float rr = length(p); vec3 sr, ext; float sm; medium(rr - RG, sr, sm, ext);
    float ms = dot(p, uSunDir) / rr, mm = dot(p, uMoonDir) / rr, hh = clamp((rr - RG) / (RT - RG), 0.0, 1.0);
    vec3 S = uSunI * (texture(uT, tUv(rr, ms)).rgb * (sr * prs + sm * pms) + texture(uMS, vec2(ms * 0.5 + 0.5, hh)).rgb * (sr + sm));
    S += uMoonI * (texture(uT, tUv(rr, mm)).rgb * (sr * prm + sm * pmm) + texture(uMS, vec2(mm * 0.5 + 0.5, hh)).rgb * (sr + sm));
    vec3 tr = exp(-ext * dt); sum += thr * S * (1.0 - tr) / max(ext, 1e-6); thr *= tr;
  }
  // under a closed sky it is brightest overhead, and three times darker at the horizon
  vec3 grey = uVeil.rgb * (d.y > 0.0 ? 1.0 + 2.0 * d.y : mix(1.0, 0.6, min(-d.y * 4.0, 1.0))) / 3.0;
  o = vec4(mix(sum, grey, uVeil.a), 1.0);
}`;

const AMB_FS = SKY_LOOKUP + /* glsl */ `
in vec2 vUv; out vec4 o; uniform float uCover; uniform vec3 uGlow;
void main() {
  int k = int(gl_FragCoord.x); vec3 up = vec3(0.0), side = vec3(0.0); float wu = 0.0, ws = 0.0;
  for (int a = 0; a < 16; a++) for (int b = 0; b < 8; b++) {
    float ph = (float(a) + 0.5) / 16.0 * 2.0 * PI, y = (float(b) + 0.5) / 8.0, s = sqrt(1.0 - y * y); vec3 c = min(skyColor(vec3(cos(ph) * s, y, sin(ph) * s)), vec3(3.0));
    up += c * y; wu += y; side += c * s; ws += s;
  }
  up /= wu; side /= ws;
  // sunlit clouds lift and whiten the ambient light
  vec3 cloud = uLightColor / PI * (0.35 + 0.4 * max(uLightDir.y, 0.0)) * 0.55 + up * 0.5;
  float cover = max(uCover, 0.0); up = mix(up, cloud, cover * 0.42); side = mix(side, cloud, cover * 0.34);
  up = mix(up, vec3(luma(up)), 0.22); side = mix(side, vec3(luma(side)), 0.18); // haze and light scattered between surfaces take some blue out
  up += uGlow; side += uGlow * 0.6;
  vec3 ground = uLightColor * max(uLightDir.y, 0.0) / PI * 0.55 + up * 0.7;
  o = vec4(k == 0 ? up : k == 1 ? side : k == 2 ? ground : mix(up, side, 0.5), 1.0);
}`;

const CLOUD = /* glsl */ `
uniform sampler3D uShape, uDetail; uniform vec3 uCloudWind; uniform float uCover;
const float CB = 330.0, CT = 560.0, SPAN = 128.0 * 22.0;
// how much cloud the weather allows here; changes over kilometres
float cloudCover(vec3 p) { vec2 q = p.xz + uCloudWind.xz; return smoothstep(0.66 - uCover, 0.82 - uCover, vnoise(q / 2600.0 + 7.0) * 0.6 + vnoise(q / 900.0) * 0.4); }
float cloudDensity(vec3 p, float m, bool fine) {
  float h = (p.y - CB) / (CT - CB); if (m <= 0.12 || h < 0.0 || h > 1.0) return 0.0;
  vec3 w = p + uCloudWind; float s = textureLod(uShape, vec3(w.x / SPAN, h, w.z / SPAN), 0.0).r * m; if (s < 0.12) return 0.0;
  float k = mix(0.3, 1.0, m * m); vec4 n = textureLod(uDetail, w / 210.0, 0.0); // k: thin clouds carry less of the billowing
  float d = s + (n.r * 0.55 + n.g * 0.45 - 0.5) * 0.62 * k;
  if (fine) { vec4 m = textureLod(uDetail, w / 58.0 + 0.3, 0.0), l = textureLod(uDetail, w / 19.0, 0.0); d += ((m.g * 0.5 + m.b * 0.5 - 0.5) * 0.30 + (l.b - 0.5) * 0.09) * k * k; }
  return smoothstep(0.40, 0.66, d);
}`;

const PANO_FS = SKY_LOOKUP + CLOUD + /* glsl */ `
in vec2 vUv; out vec4 o; uniform float uCycle; uniform vec3 uEye;
float hg(float c, float g) { return (1.0 - g * g) / (4.0 * PI * pow(1.0 + g * g - 2.0 * g * c, 1.5)); }
void main() {
  float az = (vUv.x - 0.5) * 2.0 * PI, e = vUv.y * vUv.y * 0.5 * PI + 0.004; vec3 d = vec3(cos(az) * cos(e), sin(e), sin(az) * cos(e));
  float t0 = (CB - uEye.y) / d.y, t1 = min((CT - uEye.y) / d.y, t0 + 2600.0); o = vec4(0.0, 0.0, 0.0, 1.0); if (t0 > 11000.0) return;
  const int N = 72; float dt = (t1 - t0) / float(N); vec4 bn = texelFetch(uBlue, ivec2(gl_FragCoord.xy) & 63, 0); float t = t0 + dt * fract(bn.x + uCycle * 0.618);
  float c = dot(d, uLightDir), phase = mix(hg(c, 0.78), hg(c, -0.18), 0.42) + 0.035 + 0.055 * sat(0.6 - c) * smoothstep(0.05, 0.35, uLightDir.y); vec3 up = texelFetch(uAmbient, ivec2(0, 0), 0).rgb, gr = texelFetch(uAmbient, ivec2(2, 0), 0).rgb;
  vec3 col = vec3(0.0); float T = 1.0, dist = 0.0, wsum = 0.0; const float K = 0.052;
  // long strides through clear air; on meeting a cloud one stride back and then small steps, because its bright skin is thin
  float small = clamp(dt * 0.2, 4.0, max(dt, 4.0)); bool inside = false; int clear = 0; float lit = 0.0;
  for (int i = 0; i < 150 && t < t1; i++) {
    vec3 p = uEye + d * t; float m = cloudCover(p), D = cloudDensity(p, m, true), go = dt;
    if (D > 0.01) {
      clear = 0; if (!inside) { inside = true; if (small < dt * 0.7) { t = max(t - dt + small * 0.5, t0); continue; } }
      go = min(small * (1.0 + 2.5 * (1.0 - T) + 0.12 * lit++), max(dt, small));
      float od = 0.0, st = 9.0; vec3 q = p; for (int j = 0; j < 6; j++) { q += uLightDir * st; od += cloudDensity(q, m, j < 2) * st; st *= 1.55; }
      float sh = max(exp(-od * K), 0.55 * exp(-od * K * 0.20)), powder = 1.0 - exp(-(od + D * 24.0) * K * 1.7), h = (p.y - CB) / (CT - CB);
      vec3 S = uLightColor * phase * sh * mix(1.0, powder, 0.5 * (1.0 - sat(c))) * 3.7 + mix(gr * 0.42 + up * 0.25, up * 1.15, smoothstep(0.0, 0.7, h)) * (0.62 + 0.38 * exp(-D * 2.0));
      float a = exp(-D * K * go); col += T * (1.0 - a) * S; dist += T * (1.0 - a) * t; wsum += T * (1.0 - a); T *= a; if (T < 0.01) { T = 0.0; break; }
    } else if (inside) { go = small; if (++clear > 6) { inside = false; clear = 0; } }
    t += go;
  }
  float far = wsum > 0.0 ? dist / wsum : t0, f = exp(-far / 7500.0) * smoothstep(11000.0, 7000.0, t0);
  // distant clouds melt into the haze
  o = vec4(mix(skyColor(d) * (1.0 - T), col, f), T);
}`;

const SHADE_FS = CLOUD + /* glsl */ `
in vec2 vUv; out vec4 o; uniform vec3 uEye;
void main() { vec2 q = uEye.xz + (vUv - 0.5) * 4096.0; float s = 0.0, m = cloudCover(vec3(q.x, 0.0, q.y)); for (int i = 0; i < 5; i++) s += cloudDensity(vec3(q.x, mix(CB + 25.0, CT - 40.0, float(i) / 4.0), q.y), m, false); o = vec4(exp(-s * 1.5)); }`;

const DETAIL_FS = /* glsl */ `
in vec2 vUv; out vec4 o; uniform float uZ;
vec3 h3(ivec3 p, int n) { p = ((p % n) + n) % n; return hash4(hashU(uvec3(p) + uint(n) * 131u)).xyz; }
float worley(vec3 p, int n) { p *= float(n); ivec3 i = ivec3(floor(p)); vec3 f = fract(p); float d = 1.0; for (int z = -1; z < 2; z++) for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { ivec3 g = ivec3(x, y, z); vec3 r = vec3(g) + h3(i + g, n) - f; d = min(d, dot(r, r)); } return 1.0 - sqrt(d); }
float vn(vec3 p, int n) { p *= float(n); ivec3 i = ivec3(floor(p)); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f); float v = 0.0; for (int k = 0; k < 8; k++) { ivec3 g = ivec3(k & 1, (k >> 1) & 1, k >> 2); vec3 w = mix(1.0 - f, f, vec3(g)); v += h3(i + g, n).x * w.x * w.y * w.z; } return v; }
void main() { vec3 p = vec3(vUv, uZ);
  float w1 = worley(p, 4) * 0.6 + worley(p, 8) * 0.28 + worley(p, 16) * 0.12, w2 = worley(p, 8) * 0.62 + worley(p, 16) * 0.38, w3 = worley(p, 16) * 0.6 + worley(p, 24) * 0.4, pn = vn(p, 4) * 0.5 + vn(p, 8) * 0.3 + vn(p, 16) * 0.2;
  o = vec4(mix(pn, w1, 0.55), w2, w3, pn); }`;

/** Blocky cloud volumes: a voxel grid of puffs that linear filtering turns into soft, rounded clumps. */
function cloudGrid(seed: number): THREE.Data3DTexture {
  const N = 128, H = 16, r = new Rng(seed), raw = new Float32Array(N * N * H), out = new Uint8Array(N * N * H);
  const lattice = (n: number) => { const g = Float32Array.from({ length: n * n }, () => r.next()); return (x: number, z: number) => { const u = (x / N) * n, v = (z / N) * n, i = Math.floor(u), j = Math.floor(v), a = smoothstep(0, 1, u - i), b = smoothstep(0, 1, v - j), q = (p: number, s: number) => g[(s % n) * n + (p % n)]!; return lerp(lerp(q(i, j), q(i + 1, j), a), lerp(q(i, j + 1), q(i + 1, j + 1), a), b); }; };
  const a = lattice(11), b = lattice(25), c = lattice(58);
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const n = a(x, z) * 0.62 + b(x, z) * 0.28 + c(x, z) * 0.1, t = saturate((n - 0.47) / 0.22), top = Math.round(2 + t * 8 + c(x + 9, z) * 3 * t), base = t < 0.25 ? 3 : 2;
    if (t > 0.02) for (let y = base; y < Math.min(H - 2, base + top); y++) raw[(z * H + y) * N + x] = 1;
  }
  for (let z = 0; z < N; z++) for (let y = 0; y < H; y++) for (let x = 0; x < N; x++) {
    let s = 0, w = 0;
    for (let k = -1; k < 2; k++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const q = i || j || k ? (Math.abs(i) + Math.abs(j) + Math.abs(k) === 1 ? 0.6 : 0.25) : 1.6; w += q; if (y + j >= 0 && y + j < H) s += q * raw[(((z + k + N) % N) * H + y + j) * N + ((x + i + N) % N)]!; }
    out[(z * H + y) * N + x] = Math.round((s / w) * 255);
  }
  const t = new THREE.Data3DTexture(out, N, H, N);
  t.format = THREE.RedFormat; t.type = THREE.UnsignedByteType; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = t.wrapR = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}


/** A cloud panorama together with the place and wind it was rendered for. */
interface Pano { rt: THREE.WebGLRenderTarget; eye: THREE.Vector3; wind: THREE.Vector3 }

/** Sun, moon, sky, clouds and the ambient light derived from them. */
export class Atmosphere {
  private readonly tLut = target(256, 64);
  private readonly msLut = target(32, 32);
  private readonly sky = target(256, 128, { repeat: true });
  private readonly amb = target(4, 1, { linear: false });
  private panos: Pano[];
  private readonly panoW: number;
  private readonly panoH: number;
  readonly shade = target(512, 512, { type: THREE.UnsignedByteType });
  private readonly skyPass: Pass;
  private readonly ambPass: Pass;
  private readonly panoPass: Pass;
  private readonly shadePass: Pass;
  private cycle = 0;
  private ready = false;
  readonly wind = new THREE.Vector3();
  /** Uniforms used by everything that shows or receives sky. */
  readonly u = { uCloudA: { value: null as THREE.Texture | null }, uCloudB: { value: null as THREE.Texture | null }, uCloudMix: { value: 0 }, uCloudOfsA: { value: new THREE.Vector3() }, uCloudOfsB: { value: new THREE.Vector3() }, uShade: { value: null as THREE.Texture | null }, uShadeOfs: { value: new THREE.Vector2() }, uCloudWind: { value: this.wind }, uAir: { value: new THREE.Vector4(3.2e-4, 0, 70, 1) } };
  cover = 0.235;
  /** The row of the cloud panorama that each frame of a cycle starts with, and the frame it is at. */
  private plan: number[] = [];
  private at = 0;
  private readonly clouds: { value: number };
  thrift = false;
  private beat = 0;
  /** Where the sun was. Once the time of day has leapt, a new panorama is made in a hurry (1) and then shown alone for a while (2). */
  private readonly was = new THREE.Vector3();
  private leap = 0;
  private readonly panoWind = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();
  private readonly shadeAt = new THREE.Vector3();
  private readonly shadeWind = new THREE.Vector3();
  private readonly sunI = new THREE.Vector3();
  private readonly moonI = new THREE.Vector3();
  /** Moonlight that arrives from all over the sky while neither sun nor moon casts shadows. */
  private readonly glow = new THREE.Vector3();
  /** Sun or moon and the air as they would be without clouds. */
  private readonly bare = new THREE.Vector3();
  private readonly air = new THREE.Vector4();
  private readonly veil = { value: new THREE.Vector4() };
  /** Where it is, and the haze there. */
  private realm: Realm = OVERWORLD;
  private readonly murk = { value: new THREE.Vector4() };
  /** How closed the sky was when the last panorama was made. */
  private shut = 0;

  constructor(r: THREE.WebGLRenderer, seed: number, panoW = 4096) {
    this.panoW = panoW;
    this.panoH = panoW / 4;
    this.panos = [0, 1, 2].map(() => ({ rt: target(this.panoW, this.panoH, { repeat: true }), eye: new THREE.Vector3(), wind: new THREE.Vector3() }));
    new Pass('transmittance', T_FS).render(r, this.tLut);
    new Pass('multiscatter', MS_FS, { uT: { value: this.tLut.texture } }).render(r, this.msLut);
    const detail = new THREE.WebGL3DRenderTarget(64, 64, 64, { depthBuffer: false, type: THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
    detail.texture.wrapR = THREE.RepeatWrapping;
    const z = { value: 0 }, dp = new Pass('cloud detail', DETAIL_FS, { uZ: z });
    for (let i = 0; i < 64; i++) { z.value = (i + 0.5) / 64; dp.render(r, detail as unknown as THREE.WebGLRenderTarget, i); }
    const grid = cloudGrid(seed), cover = (this.clouds = { value: this.cover });
    const vol = { uShape: { value: grid }, uDetail: { value: detail.texture }, uCloudWind: this.u.uCloudWind, uCover: cover, uEye: { value: this.shadeAt } };
    this.skyPass = new Pass('sky', SKY_FS, { uT: { value: this.tLut.texture }, uMS: { value: this.msLut.texture }, uSunI: { value: this.sunI }, uMoonI: { value: this.moonI }, uVeil: this.veil, uMurk: this.murk });
    this.ambPass = new Pass('ambient', AMB_FS, { uCover: cover, uAir: this.u.uAir, uGlow: { value: this.glow } });
    this.panoPass = new Pass('clouds', PANO_FS, { ...vol, uEye: { value: this.eye }, uCloudWind: { value: this.panoWind }, uAir: this.u.uAir, uCycle: { value: 0 } });
    this.shadePass = new Pass('cloud shade', SHADE_FS, vol);
    G.uSkyLut.value = this.sky.texture;
    G.uAmbient.value = this.amb.texture;
    this.u.uShade.value = this.shade.texture;
  }

  get passes(): Pass[] { return [this.skyPass, this.ambPass, this.panoPass, this.shadePass]; }

  /** Transmittance of the atmosphere towards a light, integrated on the CPU for the light colour uniform. */
  private transmittance(mu: number): [number, number, number] {
    const RG = 6360, RT = 6460, r = RG + 0.9;
    if (mu < -0.017) return [0, 0, 0];
    const L = -r * mu + Math.sqrt(r * r * (mu * mu - 1) + RT * RT), dt = L / 48;
    let a = 0, b = 0, c = 0;
    for (let i = 0; i < 48; i++) {
      const t = (i + 0.5) * dt, h = Math.max(0, Math.sqrt(r * r + t * t + 2 * r * t * mu) - RG);
      const dr = Math.exp(-h / 8), dm = 4.44e-3 * Math.exp(-h / 1.2), oz = Math.max(0, 1 - Math.abs(h - 25) / 15);
      a += (5.802e-3 * dr + dm + 0.65e-3 * oz) * dt; b += (13.558e-3 * dr + dm + 1.881e-3 * oz) * dt; c += (33.1e-3 * dr + dm + 0.085e-3 * oz) * dt;
    }
    return [Math.exp(-a), Math.exp(-b), Math.exp(-c)];
  }

  /** day: 0..1 with 0.25 = sunrise, 0.5 = noon, 0.75 = sunset. */
  setTime(day: number) {
    const a = (day - 0.25) * Math.PI * 2, tilt = 0.52, turn = 0.62;
    const x = Math.cos(a), y = Math.sin(a) * Math.cos(tilt), z = Math.sin(a) * Math.sin(tilt);
    const sun = G.uSunDir.value.set(x * Math.cos(turn) - z * Math.sin(turn), y, x * Math.sin(turn) + z * Math.cos(turn)).normalize();
    G.uMoonDir.value.set(-sun.x, -sun.y * 0.9 + 0.08, -sun.z).normalize();
    const E = 21;
    this.sunI.set(E * 1.5, E * 1.5, E * 1.45);
    this.moonI.set(0.085, 0.135, 0.235);
    const night = smoothstep(0.03, -0.13, sun.y);
    G.uNight.value = night;
    const s = this.transmittance(sun.y), fade = smoothstep(-0.045, 0.05, sun.y);
    let moon = 0;
    if (sun.y > -0.03) {
      G.uLightDir.value.copy(sun);
      if (sun.y < 0.05) { G.uLightDir.value.y = 0.05; G.uLightDir.value.normalize(); }
      G.uLightColor.value.set(E * s[0] * fade, E * 0.955 * s[1] * fade, E * 0.90 * s[2] * fade);
    } else {
      const m = G.uMoonDir.value;
      moon = smoothstep(-0.03, -0.12, sun.y) * smoothstep(-0.02, 0.15, m.y);
      G.uLightDir.value.copy(m);
      if (m.y < 0.08) { G.uLightDir.value.y = 0.08; G.uLightDir.value.normalize(); }
      G.uLightColor.value.set(0.40 * moon, 0.60 * moon, 1.02 * moon);
    }
    this.bare.copy(G.uLightColor.value);
    this.glow.set(0.40, 0.60, 1.02).multiplyScalar(0.13 * smoothstep(0.05, -0.03, sun.y) * (1 - moon));
    // haze thickens around sunrise, mist lies in the valleys early in the morning
    const dawn = Math.exp(-(((day - 0.275) / 0.04) ** 2)), dusk = Math.exp(-(((day - 0.735) / 0.04) ** 2));
    const open = 1 - G.uCave.value;
    this.air.set(3.0e-4 * (1 + 0.5 * dawn + 0.35 * dusk) * open, (1.7e-3 * dawn + 3.5e-4 * dusk + 2.5e-4 * night) * open, 68, open);
    if (this.realm) this.elsewhere(this.realm);
    this.u.uAir.value.copy(this.air);
  }

  /** Which world to show, and for the Nether the colour and the thickness of its haze, which are not the same everywhere. */
  enter(realm: Realm, haze?: { color: readonly [number, number, number]; thick: number; deep: readonly [number, number, number] }) {
    if (realm !== this.realm) { this.fresh = false; if (realm === OVERWORLD) { this.ready = false; this.at = this.leap = 0; this.was.set(0, 0, 0); } } // there the clouds have moved on meanwhile
    this.realm = realm;
    G.uRealm.value = realm;
    if (realm === NETHER && haze) { this.murk.value.set(...haze.color, 1); this.thick = haze.thick; G.uDeep.value.set(...haze.deep); }
    else if (realm === END) { this.murk.value.set(0.0100, 0.0070, 0.0145, 1); G.uDeep.value.set(0.020, 0.0165, 0.026); }
    else { this.murk.value.w = 0; G.uDeep.value.set(0.0035, 0.004, 0.006); }
  }
  private thick = 0.016;
  /** Whether the shadows of the clouds, or that there are none, are those of the world that is shown. */
  private fresh = true;
  /** Neither the Nether nor the End has a sun, a night or clouds. In the End a pale light without a source falls from above. */
  private elsewhere(realm: Realm) {
    const L = G.uLightColor.value, end = realm === END;
    G.uNight.value = 0;
    if (end) { G.uLightDir.value.set(0.36, 0.86, 0.34).normalize(); L.set(0.86, 0.78, 0.82); } else L.set(0, 0, 0);
    this.bare.copy(L);
    this.glow.set(0.125, 0.098, 0.150).multiplyScalar(end ? 1 : 0);
    if (end) this.air.set(0, 1.5e-3, 400, 0); else this.air.set(0, this.thick, 400, 0);
  }

  /** What clouds, rain and snow make of the light: next to nothing comes straight from the sun, and a grey sky lights everything from above. */
  private cloak() {
    const { x: closed, y: falls, z: black } = G.uWeather.value, sun = G.uSunDir.value.y, day = smoothstep(-0.10, 0.45, sun), { bare: c, air } = this, open = air.w, through = 1 - 0.965 * smoothstep(0, 0.85, closed);
    G.uLightColor.value.copy(c).multiplyScalar(through);
    // what falls on the ground under a clear sky, and how much of that comes through
    const E = (c.x * 0.2126 + c.y * 0.7152 + c.z * 0.0722) * Math.max(G.uLightDir.value.y, 0.05) + 3.2 * day, k = lerp(0.20, 0.085, black) * lerp(1.9, 1, smoothstep(-0.05, 0.12, sun)), L = (E * k * 9) / (7 * Math.PI) + 0.012;
    this.veil.value.set(L * 0.95, L * 0.985, L * 1.06, smoothstep(0.05, 0.9, closed));
    this.u.uAir.value.set(air.x + 3.0e-4 * (1.6 * closed + 3.4 * falls + 2.2 * black) * open, air.y + 3.0e-4 * falls * open, air.z, open * (1 - 0.9 * closed));
    this.clouds.value = this.realm ? -1 : lerp(this.cover, 0.52, smoothstep(0, 0.8, closed));
  }

  /** Splits the panorama into bands that take equally long: rays just above the haze cross the most cloud, those overhead the least. */
  private schedule(frames: number): number[] {
    const cost = (row: number) => { const v = row / this.panoH; return v < 0.06 ? 0.1 : 1.9 - 1.75 * v; }, plan = [0];
    let all = 0, sum = 0;
    for (let i = 0; i < this.panoH; i++) all += cost(i);
    for (let i = 0; i < this.panoH; i++) { sum += cost(i); if (sum >= (all / frames) * plan.length && i + 1 < this.panoH) plan.push(i + 1); }
    return plan;
  }

  /** eye and origin are world positions. */
  update(r: THREE.WebGLRenderer, dt: number, eye: THREE.Vector3, origin: THREE.Vector3) {
    const { x: closed, z: black } = G.uWeather.value, pace = 5.5 * (1 + 0.6 * closed + 1.4 * black);
    this.cloak();
    this.wind.x -= G.uWind.value.x * dt * pace;
    this.wind.z -= G.uWind.value.y * dt * pace;
    if (!this.thrift || !this.ready || this.beat++ % 4 === 0) { this.skyPass.render(r, this.sky); this.ambPass.render(r, this.amb); }
    const shade = () => { this.shadeAt.copy(eye); this.shadeWind.copy(this.wind); this.shadePass.render(r, this.shade); };
    if (this.realm) { if (!this.fresh) { this.fresh = true; shade(); } return; }
    // every panorama is rendered for one fixed place and wind, then shifted into the present while it is shown
    const start = (p: Pano) => { this.eye.set(eye.x, clamp(eye.y, 0, 300), eye.z); this.panoWind.copy(this.wind); p.eye.copy(this.eye); p.wind.copy(this.wind); };
    // a whole one at once, which is then shown alone until the next one is finished. It takes a weak device more than half a second
    const anew = () => { const q = this.panos[1]!; start(q); this.panoPass.render(r, q.rt); shade(); this.leap = 2; };
    if (!this.ready) { this.ready = true; anew(); }
    // after a night's sleep the clouds would go on hanging there in the light of the old hour for seconds
    if ((G.uSunDir.value.dot(this.was) < 0.9995 || Math.abs(closed - this.shut) > 0.3) && this.was.lengthSq() > 0) {
      this.at = 0;
      this.leap = 1;
      if (!this.thrift) anew();
    }
    this.was.copy(G.uSunDir.value);
    this.shut = closed;
    const p = this.panos[2]!;
    if (this.at === 0) { start(p); this.plan = this.schedule(this.leap === 1 ? 30 : this.thrift ? this.panoH / 3 : this.panoH / 8); }
    const row = this.plan[this.at]!, next = this.plan[++this.at] ?? this.panoH;
    p.rt.scissorTest = true;
    p.rt.scissor.set(0, row, this.panoW, next - row);
    const auto = r.autoClear;
    r.autoClear = false;
    this.panoPass.render(r, p.rt);
    r.autoClear = auto;
    p.rt.scissorTest = false;
    if (next >= this.panoH) {
      this.at = 0;
      this.leap = this.leap === 1 ? 2 : 0;
      this.panos = [this.panos[1]!, this.panos[2]!, this.panos[0]!];
      this.panoPass.u.uCycle!.value = ++this.cycle % 64;
      shade();
    }
    this.u.uShadeOfs.value.set(origin.x - this.shadeAt.x + this.wind.x - this.shadeWind.x, origin.z - this.shadeAt.z + this.wind.z - this.shadeWind.z);
    const b = this.panos[1]!, a = this.leap === 2 ? b : this.panos[0]!;
    this.u.uCloudA.value = a.rt.texture;
    this.u.uCloudB.value = b.rt.texture;
    for (const [q, o] of [[a, this.u.uCloudOfsA.value], [b, this.u.uCloudOfsB.value]] as const) o.set(eye.x - q.eye.x + this.wind.x - q.wind.x, q.eye.y, eye.z - q.eye.z + this.wind.z - q.wind.z);
    this.u.uCloudMix.value = this.leap === 2 ? 1 : this.at / this.plan.length;
  }
}

/** Composites sky, sun, moon, stars and clouds for a view direction. */
export const SKY_VIEW = /* glsl */ `
uniform sampler2D uCloudA, uCloudB; uniform float uCloudMix; uniform vec3 uMoonDir, uCloudOfsA, uCloudOfsB; uniform float uNight, uRealm;
// the sky of the End: a violet dark with threads of light in it, and what may be stars; towards the void it is nothing but haze
float murmur(vec3 p) { return (vnoise(p.xy + p.z * 2.31) + vnoise(p.yz * 1.07 + p.x * 1.83 + 17.0) + vnoise(p.zx * 0.94 + p.y * 2.07 + 41.0)) / 3.0; } // without a seam all around
vec3 endless(vec3 d) {
  vec3 c = skyColor(d); float up = smoothstep(-0.05, 0.42, d.y), t = uTime * 0.004, w = murmur(d * 1.9 + t), f = murmur(d * 3.4 + w * 2.2 - t), g = murmur(d * 9.0 + f * 1.5 + t * 2.0);
  float cloud = smoothstep(0.40, 0.72, w) * (0.45 + 0.9 * smoothstep(0.32, 0.66, g)), thread = pow(sat(1.0 - abs(f - 0.5) * 9.0), 3.0) * smoothstep(0.42, 0.62, w) * (0.4 + g);
  c += (vec3(0.0125, 0.0052, 0.0220) * cloud + vec3(0.0260, 0.0105, 0.0430) * thread) * up;
  vec3 q = d * 150.0, id = floor(q); vec4 h = hashCell(id); float star = smoothstep(0.30, 0.0, length(fract(q) - 0.5 - (h.xyz - 0.5) * 0.5)) * step(0.980, h.w) * (0.15 + 2.2 * pow(h.x, 7.0)) * (0.75 + 0.25 * sin(uTime * (1.0 + 3.0 * h.y) + h.z * 40.0));
  return c + mix(vec3(0.55, 0.40, 0.95), vec3(0.85, 0.80, 1.0), h.z) * star * 0.22 * up; }
vec2 panoUv(vec3 d) { return vec2(atan(d.z, d.x) / (2.0 * PI) + 0.5, sqrt(sat(asin(clamp(d.y, -1.0, 1.0)) / (0.5 * PI)))); }
vec4 cloudsAt(vec3 d) {
  if (d.y < 0.004) return vec4(0.0, 0.0, 0.0, 1.0);
  vec2 p = d.xz * max(425.0 - uCam.y, 40.0) / d.y; // where the ray meets the cloud layer, moved back to when the panorama was made
  return mix(textureLod(uCloudA, panoUv(normalize(vec3(p.x + uCloudOfsA.x, 425.0 - uCloudOfsA.y, p.y + uCloudOfsA.z))), 0.0), textureLod(uCloudB, panoUv(normalize(vec3(p.x + uCloudOfsB.x, 425.0 - uCloudOfsB.y, p.y + uCloudOfsB.z))), 0.0), uCloudMix);
}
float craters(vec2 p) { float s = 0.0; for (int i = 0; i < 9; i++) { vec4 h = hash4(hashU(uvec3(i, 91, 3))); vec2 c = h.xy * 1.7 - 0.85; float r = 0.08 + 0.26 * h.z * h.z, d = length(p - c) / r; s += smoothstep(1.0, 0.75, d) * 0.16 - smoothstep(0.25, 0.0, abs(d - 0.95)) * 0.10; } return s; }
// a closed sky is not of one piece: a second, higher sheet of clouds shows where the lower ones leave gaps
float sheet(vec3 d) { vec2 q = d.xz / (max(d.y, 0.0) + 0.06) * 2.1 + uWind.xy * uTime * 0.012; return (vnoise(q) * 0.5 + vnoise(q * 2.3 + 4.0) * 0.3 + vnoise(q * 5.1 + 9.0) * 0.2 - 0.5) * smoothstep(0.0, 0.18, d.y); }
vec3 skyView(vec3 d, bool discs) {
  if (uRealm > 0.5) return uRealm > 1.5 ? endless(d) : skyColor(d);
  vec3 c = skyColor(d); vec4 cl = cloudsAt(d); float veil = smoothstep(0.05, 0.9, uWeather.x), hidden = 1.0 - smoothstep(0.0, 0.6, uWeather.x);
  if (veil > 0.0) c *= 1.0 + veil * 0.75 * sheet(d);
  if (discs && hidden > 0.0) {
    vec3 add = vec3(0.0); float cs = dot(d, uSunDir), R = 0.0125; if (uSunDir.y > -0.02) add += uLightColor * (pow(sat(cs), 1400.0) * 0.55 + pow(sat(cs), 160.0) * 0.05);
    if (cs > cos(R)) { float a = acos(clamp(cs, -1.0, 1.0)), mu = sqrt(max(0.0, 1.0 - sq(a / R))); add += vec3(1.0, 0.93, 0.82) * 320.0 * (0.35 + 0.65 * mu) * smoothstep(R, R * 0.94, a) * smoothstep(-0.03, 0.02, uSunDir.y) * vec3(1.0, smoothstep(-0.05, 0.22, uSunDir.y) * 0.6 + 0.4, smoothstep(-0.02, 0.3, uSunDir.y)); }
    float cm = dot(d, uMoonDir), M = 0.019;
    if (cm > cos(M) && uNight > 0.0) { vec3 x = normalize(cross(vec3(0.0, 1.0, 0.0), uMoonDir)), y = cross(uMoonDir, x); vec2 p = vec2(dot(d, x), dot(d, y)) / sin(M); float r2 = dot(p, p); vec3 n = vec3(p, sqrt(max(0.0, 1.0 - r2))); float l = sat(dot(n, normalize(vec3(-0.55, 0.35, 0.75)))); add += vec3(0.95, 0.97, 1.0) * 3.4 * uNight * (0.04 + l * (0.9 - craters(p) - 0.25 * vnoise(p * 3.0 + 4.0))) * smoothstep(1.0, 0.94, r2); }
    if (uNight > 0.01 && d.y > 0.0 && uSunDir.y < 0.02) {
      float ca = cos(uTime * 0.0006), sa = sin(uTime * 0.0006); vec3 q = vec3(d.x * ca - d.y * sa, d.x * sa + d.y * ca, d.z); vec3 g = q * 190.0, id = floor(g), f = fract(g) - 0.5; vec4 h = hashCell(id);
      float s = smoothstep(0.26, 0.0, length(f - (h.xyz - 0.5) * 0.5)) * step(0.982, h.w) * (0.25 + 2.4 * pow(h.x, 7.0)); s *= 0.75 + 0.25 * sin(uTime * (2.0 + h.y * 5.0) + h.z * 40.0);
      float band = exp(-sq(dot(q, normalize(vec3(0.5, 0.35, -0.8))) * 3.6)) * vnoise(q.xz * 7.0 + q.y * 3.0) * (0.55 + 0.45 * vnoise(q.zy * 23.0));
      add += (mix(vec3(1.0, 0.82, 0.62), vec3(0.65, 0.8, 1.0), h.z) * s * 0.80 + vec3(0.42, 0.5, 0.78) * band * 0.030) * uNight * smoothstep(0.0, 0.25, d.y);
    }
    c += add * hidden;
  }
  c = c * cl.a + cl.rgb;
  if (uFlash.w > 0.0) c += uFlash.w * vec3(0.60, 0.70, 1.0) * (0.30 + 2.2 * pow(sat(dot(d, uFlash.xyz) * 0.5 + 0.5), 14.0)) * (0.65 + 0.9 * sheet(d) + 0.35 * cl.a); // lightning lights the clouds from inside
  return c;
}
`;
