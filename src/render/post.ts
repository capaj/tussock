import * as THREE from 'three';
import { hdrTarget, Pass, target } from './gfx.ts';
import { DEPTH } from './deferred.ts';
import { Movers, MOVERS_GLSL } from './movers.ts';
import type { Mirrors } from './mirrors.ts';

/** Temporal resolve that also upsamples: history lives at output resolution, the frame may be smaller. */
const TAA_FS = DEPTH + MOVERS_GLSL + /* glsl */ `
in vec2 vUv; out vec4 o; uniform sampler2D uSceneTex, uDepth, uDepth2, uHistory, uNormal; uniform mat4 uPrevViewProj; uniform vec2 uOut; uniform float uReset, uExpo;
uniform sampler2D uGlassDepthA, uGlassDepthB, uGlassPartA, uGlassPartB; uniform vec3 uGlassEye[2], uGlassOut[2]; uniform vec4 uGlassMap[2]; uniform vec2 uGlassNF[2];
vec3 beyond = vec3(0.0), across = vec3(0.0); // what is seen in a mirror is reckoned from the place the mirror sees it from: how far that is from the eye, and which way the glass looks
const ivec2 BESIDE[4] = ivec2[4](ivec2(1, 0), ivec2(-1, 0), ivec2(0, 1), ivec2(0, -1));
vec2 placed(vec3 p, int part) { if (part == 255) return vUv; p = before(p + beyond, part) - beyond; p -= 2.0 * dot(p, across) * across; vec4 c = uPrevViewProj * vec4(p, 1.0); return c.xy / c.w * 0.5 + 0.5; } // where a point that belongs to this part was in the last picture
float apart(vec3 p, int a, int b) { // 0..1: did two parts move against each other since then, measured where the smaller one of them is
  if (min(a, b) == 0 && max(a, b) < 255) { vec3 d = normalize(p); p = d * max(dot(partCentre(max(a, b)) - beyond, d), 0.2); } return smoothstep(0.4, 2.0, length((placed(p, a) - placed(p, b)) * uOut)); }
float glassDepth(int no, ivec2 k) { return no == 0 ? texelFetch(uGlassDepthA, k, 0).r : texelFetch(uGlassDepthB, k, 0).r; }
int glassPart(int no, ivec2 k) { return int((no == 0 ? texelFetch(uGlassPartA, k, 0).r : texelFetch(uGlassPartB, k, 0).r) * 255.0 + 0.5); }
// the point behind the glass where the ray v, from the eye to the glass, ends; and to which moving part it belongs, here and at the nearest thing next to it
vec3 through(int no, vec3 v, out int part, out int own) {
  beyond = uGlassEye[no]; across = uGlassOut[no]; v -= 2.0 * dot(v, across) * across; float w = dot(v, across), best = 2.0; vec4 m = uGlassMap[no]; ivec2 s = no == 0 ? textureSize(uGlassDepthA, 0) : textureSize(uGlassDepthB, 0), k = ivec2(((vec2(v.x * across.z * -1.0 + v.z * across.x, v.y) / w * m.xy + m.zw) * 0.5 + 0.5) * vec2(s)), at = k;
  for (int i = 0; i < 9; i++) { ivec2 q = clamp(k + ivec2(i % 3, i / 3) - 1, ivec2(0), s - 1); float d = glassDepth(no, q); if (d < best) { best = d; at = q; } }
  part = glassPart(no, at); own = glassPart(no, clamp(k, ivec2(0), s - 1)); return best >= 1.0 ? normalize(v) * 2500.0 : v / w / mix(uGlassNF[no].x, uGlassNF[no].y, best); }
vec3 sane(vec3 c) { return vec3(c.x >= 0.0 && c.x <= 65000.0 ? c.x : 0.0, c.y >= 0.0 && c.y <= 65000.0 ? c.y : 0.0, c.z >= 0.0 && c.z <= 65000.0 ? c.z : 0.0); }
vec3 enc(vec3 c) { c = sane(c) * uExpo; c = c / (1.0 + max(c.r, max(c.g, c.b))); return vec3(dot(c, vec3(0.25, 0.5, 0.25)), dot(c, vec3(0.5, 0.0, -0.5)), dot(c, vec3(-0.25, 0.5, -0.25))); }
vec3 dec(vec3 y) { vec3 c = vec3(y.x + y.y - y.z, y.x + y.z, y.x - y.y - y.z); c = max(c, 0.0); c = c / max(1.0 - max(c.r, max(c.g, c.b)), 1e-3); return c / uExpo; }
vec3 hist(vec2 uv) { // sharp bicubic history fetch in five taps
  vec2 p = uv * uOut, c = floor(p - 0.5) + 0.5, f = p - c, f2 = f * f, f3 = f2 * f, w0 = f2 - 0.5 * (f3 + f), w1 = 1.5 * f3 - 2.5 * f2 + 1.0, w3 = 0.5 * (f3 - f2), w2 = 1.0 - w0 - w1 - w3, w12 = w1 + w2, t0 = (c - 1.0) / uOut, t12 = (c + w2 / w12) / uOut, t3 = (c + 2.0) / uOut;
  vec3 s = textureLod(uHistory, vec2(t12.x, t0.y), 0.0).rgb * w12.x * w0.y + textureLod(uHistory, vec2(t0.x, t12.y), 0.0).rgb * w0.x * w12.y + textureLod(uHistory, t12, 0.0).rgb * w12.x * w12.y + textureLod(uHistory, vec2(t3.x, t12.y), 0.0).rgb * w3.x * w12.y + textureLod(uHistory, vec2(t12.x, t3.y), 0.0).rgb * w12.x * w3.y;
  return max(s / (w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y), 0.0); }
void main() {
  vec2 rs = uRes, q = (vUv + uJitter * 0.5) * rs; ivec2 c = ivec2(floor(q)), m = ivec2(rs) - 1; vec3 sum = vec3(0.0), m1 = vec3(0.0), m2 = vec3(0.0), lo = vec3(9.0), hi = vec3(-9.0); float ws = 0.0, near1 = 1.0, near2 = 1.0; ivec2 np1 = c; float ratio = uOut.x / rs.x, sharp = 1.1 * ratio * ratio;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 k = clamp(c + ivec2(x, y), ivec2(0), m); vec3 s = enc(texelFetch(uSceneTex, k, 0).rgb); vec2 d = vec2(c + ivec2(x, y)) + 0.5 - q; float w = exp(-dot(d, d) * sharp * 1.6); sum += s * w; ws += w; m1 += s; m2 += s * s; lo = min(lo, s); hi = max(hi, s);
    float z1 = texelFetch(uDepth, k, 0).r, z2 = texelFetch(uDepth2, k, 0).r; if (z1 < near1) { near1 = z1; np1 = k; } if (z2 < near2) near2 = z2; }
  vec3 cur = sum / ws; m1 /= 9.0; vec3 sd = sqrt(max(m2 / 9.0 - m1 * m1, 0.0));
  vec3 ray = rayAt(vUv + uJitter * 0.5);
  int cls = int(texelFetch(uNormal, np1, 0).a * 255.0 + 0.5) & 7;
  bool trans = near2 < near1; float near = trans ? near2 : near1;
  int part = !trans && near1 < 1.0 ? partAt(np1) : 0; // what lies under water or behind glass starts at surface depth
  vec3 P = near >= 1.0 ? normalize(ray) * 2500.0 : ray * viewZ(near);
  int own = partAt(c); if (own == 253 || own == 254) own = 0; if (part == 253 || part == 254) P = through(254 - part, P, part, own); // a mirror: whatever is seen in it moves in its own way
  vec2 huv = placed(P, part);
  bool hasH = false; vec3 h = vec3(0.0);
  if (trans && uReset < 0.5) { // through clear or stained glass the background dominates: pick whichever depth reprojects cleanly
    vec3 P1 = near1 >= 1.0 ? normalize(ray) * 2500.0 : ray * viewZ(near1);
    int part1 = near1 < 1.0 ? partAt(np1) : 0; if (part1 == 253 || part1 == 254) part1 = 0;
    vec2 huv1 = placed(P1, part1);
    bool in1 = huv1.x >= 0.0 && huv1.y >= 0.0 && huv1.x <= 1.0 && huv1.y <= 1.0, in2 = huv.x >= 0.0 && huv.y >= 0.0 && huv.x <= 1.0 && huv.y <= 1.0;
    if (in1 && (!in2 || length((huv1 - huv) * uOut) > 0.25)) {
      vec3 h1 = enc(hist(huv1));
      if (!in2) { huv = huv1; P = P1; part = part1; h = h1; hasH = true; }
      else {
        vec3 h2 = enc(hist(huv)), e1 = h1 - cur, e2 = h2 - cur;
        if (dot(e1, e1) <= dot(e2, e2) + 1e-5) { huv = huv1; P = P1; part = part1; h = h1; } else h = h2;
        hasH = true;
      }
    }
  }
  if (uReset > 0.5 || huv.x < 0.0 || huv.y < 0.0 || huv.x > 1.0 || huv.y > 1.0) { o = vec4(dec(cur), float(part) + 0.125); return; }
  // next to the colour the history keeps which part it saw, and for how many pictures it has looked at it (in eighths)
  ivec2 at = ivec2(huv * uOut), most = ivec2(uOut) - 1; float was = texelFetch(uHistory, min(at, most), 0).a; for (int i = 0; i < 4 && int(was) != part; i++) was = texelFetch(uHistory, clamp(at + BESIDE[i], ivec2(0), most), 0).a;
  float age = fract(was) * 8.0, whole = 1.0;
  if (int(was) != part) { float d = apart(P, int(was), part); age *= 1.0 - d; if (d > 0.0) { whole = 0.3; for (int i = 0; i < 9; i++) if (partAt(clamp(c + ivec2(i % 3, i / 3) - 1, ivec2(0), m)) == part) whole += 0.11; } } // something has just covered it or gone away; a single hair counts for less
  if (!hasH) h = enc(hist(huv)); float vel = length((huv - vUv) * uOut); vec3 a = max(lo, m1 - sd * 1.25), b = min(hi, m1 + sd * 1.25); vec3 ctr = (a + b) * 0.5, ext = (b - a) * 0.5 + 1e-4, off = h - ctr, un = abs(off / ext); float mu = max(un.x, max(un.y, un.z)); if (mu > 1.0) h = ctr + off / mu;
  // trust fresh samples more where one landed close to this output pixel, and while moving
  float conf = sat(ws / 1.6), k = mix(0.045, 0.12, sat(vel * 0.06)) * mix(0.35, 1.0, conf); if (cls == C_FUR) k = max(k, 0.10 * conf); if (mu > 1.0) k = max(k, 0.07 * conf);
  if (age < 0.5) cur = mix(cur, m1, (1.0 - conf) * 0.6); if (age < 6.5) k = max(k, min(whole, conf / (conf + age * min(1.0, 1.1 / (ratio * ratio))))); // the first pictures all count the same
  if (own != part) k = max(k, 0.4 * apart(P, own, part)); // the rim around a part shows what lies behind it, and that has moved on
  o = vec4(dec(mix(h, cur, k)), float(part) + min(age + 1.0, 7.0) * 0.125);
}`;

const DOWN_FS = /* glsl */ `
in vec2 vUv; out vec4 o; uniform sampler2D uTex; uniform vec2 uPx; uniform float uFirst;
vec3 s(vec2 d) { vec3 c = textureLod(uTex, vUv + d * uPx, 0.0).rgb; return uFirst > 0.5 ? c / (1.0 + luma(c) * 0.02) : c; }
void main() { vec3 c = s(vec2(0.0)) * 0.125; c += (s(vec2(-2, -2)) + s(vec2(2, -2)) + s(vec2(-2, 2)) + s(vec2(2, 2))) * 0.03125; c += (s(vec2(0, -2)) + s(vec2(0, 2)) + s(vec2(-2, 0)) + s(vec2(2, 0))) * 0.0625; c += (s(vec2(-1, -1)) + s(vec2(1, -1)) + s(vec2(-1, 1)) + s(vec2(1, 1))) * 0.125; o = vec4(min(c, vec3(4000.0)), 1.0); }`;
const UP_FS = /* glsl */ `
in vec2 vUv; out vec4 o; uniform sampler2D uTex, uBase; uniform vec2 uPx; uniform float uMix;
void main() { vec3 c = vec3(0.0); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) c += textureLod(uTex, vUv + vec2(x, y) * uPx, 0.0).rgb * (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0) / 16.0; o = vec4(mix(textureLod(uBase, vUv, 0.0).rgb, c, uMix), 1.0); }`;
const METER_FS = /* glsl */ `
out vec4 o; uniform sampler2D uTex, uPrev; uniform float uDt, uReset, uNight, uCave;
void main() { float s = 0.0, w = 0.0; for (int y = 0; y < 12; y++) for (int x = 0; x < 16; x++) { vec2 uv = (vec2(x, y) + 0.5) / vec2(16.0, 12.0); float k = exp(-dot(uv - vec2(0.5, 0.45), uv - vec2(0.5, 0.45)) * 5.0); s += log2(clamp(luma(textureLod(uTex, uv, 0.0).rgb), 0.0025, 14.0)) * k; w += k; }
  float avg = exp2(s / w), e = 0.205 / pow(avg, 0.72); e = clamp(e, 0.085, mix(mix(1.6, 2.6, uNight), 2.2, uCave)); float p = texelFetch(uPrev, ivec2(0), 0).r; o = vec4(uReset > 0.5 || !(p > 0.0) ? e : mix(p, e, 1.0 - exp(-uDt * (e < p ? 2.6 : 1.1))), avg, 0.0, 1.0); }`;

/** AgX base curve (Troy Sobotka, polynomial fit by Benjamin Wrensch) with a warm, saturated grade on top. */
export const AGX = /* glsl */ `
vec3 agx(vec3 c) {
  c = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104) * c; c = clamp((log2(max(c, 1e-7)) + 12.47393) / 16.5, 0.0, 1.0);
  vec3 a = c * c, b = a * a; c = 15.5 * b * a - 40.14 * b * c + 31.96 * b - 6.868 * a * c + 0.4298 * a + 0.1191 * c - 0.00232;
  float l = luma(c); c = pow(max(c, 0.0), vec3(1.26, 1.24, 1.22)); l = luma(c); c = l + (c - l) * 1.34;
  return mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116) * c; }
`;
const FINAL_FS = AGX + /* glsl */ `
in vec2 vUv; out vec4 o; uniform sampler2D uTex, uBloom, uMeter; uniform vec2 uPx; uniform float uSharp, uSubmerged, uHurt, uFade, uExposure, uNight, uCave; uniform vec2 uDaze; // how far a portal has taken hold, and how much of that may sway
void main() {
  vec2 uv = vUv; if (uSubmerged > 0.5) uv += vec2(sin(uv.y * 14.0 + uTime * 1.6), cos(uv.x * 12.0 + uTime * 1.3)) * 0.0016;
  if (uDaze.y > 0.0) uv = clamp((uv - 0.5) * (1.0 - 0.05 * uDaze.y) + 0.5 + vec2(sin(uv.y * 7.0 + uTime * 2.7) + 0.5 * sin(uv.y * 15.0 - uTime * 3.9), cos(uv.x * 6.0 + uTime * 2.3) + 0.5 * cos(uv.x * 13.0 - uTime * 3.3)) * 0.013 * uDaze.y, vec2(0.001), vec2(0.999));
  float e = texelFetch(uMeter, ivec2(0), 0).r * uExposure; vec3 c = textureLod(uTex, uv, 0.0).rgb;
  // contrast adaptive sharpening
  vec3 n = textureLod(uTex, uv + vec2(0, uPx.y), 0.0).rgb, s = textureLod(uTex, uv - vec2(0, uPx.y), 0.0).rgb, w = textureLod(uTex, uv - vec2(uPx.x, 0), 0.0).rgb, x = textureLod(uTex, uv + vec2(uPx.x, 0), 0.0).rgb;
  float lc = luma(c), ln = luma(n), ls = luma(s), lw = luma(w), lx = luma(x), mn = min(lc, min(min(ln, ls), min(lw, lx))), mx = max(lc, max(max(ln, ls), max(lw, lx))); float amt = sqrt(sat(min(mn, 3.0 / e - mx) / max(mx, 1e-4))) * uSharp; float k = -amt * 0.2; c = max((c + (n + s + w + x) * k) / (1.0 + 4.0 * k), 0.0);
  c = mix(c, textureLod(uBloom, uv, 0.0).rgb, uSubmerged > 0.5 ? 0.16 : 0.055);
  // eyes lose colour and lean towards blue in moonlight; what a lamp lights keeps its colours
  c = mix(c, dot(c, vec3(0.05, 0.62, 0.33)) * vec3(0.62, 0.96, 1.60), uNight * (1.0 - uCave) * 0.45 * smoothstep(0.16, 0.01, luma(c))); c *= e;
  vec2 q = vUv - 0.5; float vig = 1.0 - dot(q, q) * 0.42; c *= vig; c = agx(c);
  c = mix(c, c * vec3(1.03, 1.0, 0.955), 0.8); float l = luma(c); c = mix(c, c * mix(vec3(0.94, 0.985, 1.07), vec3(1.0), smoothstep(0.0, 0.42, l)), 0.7);
  if (uHurt > 0.0) { float v = smoothstep(0.12, 0.62, dot(q, q) * 1.9); c = mix(c, vec3(0.45, 0.02, 0.01), v * uHurt); }
  if (uDaze.x > 0.0) { // violet light closes in from the sides
    vec2 p = q * vec2(uPx.y / uPx.x, 1.0) * 2.6; float t = uTime * 0.35, w = vnoise(p + vec2(t, -t * 0.7)), a = vnoise(p * 2.3 + w * 2.0 - t * 1.6), v = (0.22 + 0.62 * smoothstep(0.02, 0.36, dot(q, q))) * uDaze.x;
    c = mix(c, mix(vec3(0.13, 0.02, 0.27), vec3(0.62, 0.28, 0.95), smoothstep(0.30, 0.80, a)), v); }
  vec4 b = blueNoise(ivec2(gl_FragCoord.xy)); c += (b.rgb - 0.5) * (0.0085 + 0.012 * (1.0 - sat(l * 2.0)) ) ; o = vec4(sat(c) * uFade, 1.0);
}`;

const MIPS = 6;

export class Post {
  private history: THREE.WebGLRenderTarget[] = [];
  private down: THREE.WebGLRenderTarget[] = [];
  private up: THREE.WebGLRenderTarget[] = [];
  private meter = [target(1, 1, { linear: false }), target(1, 1, { linear: false })];
  private readonly taa: Pass;
  private readonly downPass: Pass;
  private readonly upPass: Pass;
  private readonly meterPass: Pass;
  readonly final: Pass;
  private reset = 1;
  private flip = 0;
  w = 0;
  h = 0;
  /** Everything that moves. */
  readonly movers = new Movers();
  /** Last metered exposure, read back rarely; TAA only needs it to weigh highlights. */
  private readonly expo = { value: 0.25 };

  constructor() {
    const t = (): THREE.IUniform => ({ value: null }), v = () => ({ value: new THREE.Vector2() });
    this.taa = new Pass('taa', TAA_FS, { uSceneTex: t(), uDepth: t(), uDepth2: t(), uHistory: t(), uNormal: t(), uPart: t(), uOut: v(), uReset: { value: 1 }, uExpo: this.expo, ...this.movers.u,
      uGlassDepthA: t(), uGlassDepthB: t(), uGlassPartA: t(), uGlassPartB: t(), uGlassEye: { value: [new THREE.Vector3(), new THREE.Vector3()] }, uGlassOut: { value: [new THREE.Vector3(), new THREE.Vector3()] }, uGlassMap: { value: [new THREE.Vector4(), new THREE.Vector4()] }, uGlassNF: { value: [new THREE.Vector2(), new THREE.Vector2()] } });
    this.downPass = new Pass('bloom down', DOWN_FS, { uTex: t(), uPx: v(), uFirst: { value: 0 } });
    this.upPass = new Pass('bloom up', UP_FS, { uTex: t(), uBase: t(), uPx: v(), uMix: { value: 0.6 } });
    this.meterPass = new Pass('meter', METER_FS, { uTex: t(), uPrev: t(), uDt: { value: 0.016 }, uReset: { value: 1 } });
    this.final = new Pass('grade', FINAL_FS, { uTex: t(), uBloom: t(), uMeter: t(), uPx: v(), uSharp: { value: 0.75 }, uHurt: { value: 0 }, uDaze: { value: new THREE.Vector2() }, uFade: { value: 1 }, uExposure: { value: 1 } });
  }

  get passes(): Pass[] { return [this.taa, this.downPass, this.upPass, this.meterPass, this.final]; }

  resize(w: number, h: number) {
    if (w === this.w && h === this.h) return;
    for (const r of [...this.history, ...this.down, ...this.up]) r.dispose();
    this.w = w;
    this.h = h;
    this.history = [target(w, h), target(w, h)];
    this.down = [];
    this.up = [];
    for (let i = 0; i < MIPS; i++) { const mw = Math.max(2, w >> (i + 1)), mh = Math.max(2, h >> (i + 1)); this.down.push(hdrTarget(mw, mh)); if (i < MIPS - 1) this.up.push(hdrTarget(mw, mh)); }
    this.reset = 1;
  }

  /** Forget history after a teleport or a cut. */
  cut() { this.reset = 1; }

  resolve(r: THREE.WebGLRenderer, scene: THREE.WebGLRenderTarget, g: THREE.WebGLRenderTarget, dt: number, exposure: number, eye: THREE.Vector3, mirrors: Mirrors['live']) {
    for (const m of mirrors) m.tell(this.taa.u, eye);
    const cur = this.history[this.flip]!, prev = this.history[this.flip ^ 1]!, u = this.taa.u;
    this.expo.value = exposure;
    u.uSceneTex!.value = scene.texture; u.uDepth!.value = g.depthTexture; u.uDepth2!.value = scene.depthTexture; u.uNormal!.value = g.textures[1]; u.uPart!.value = g.textures[3]; u.uHistory!.value = prev.texture; u.uReset!.value = this.reset;
    (u.uOut!.value as THREE.Vector2).set(this.w, this.h);
    this.taa.render(r, cur);
    let src = cur;
    for (let i = 0; i < MIPS; i++) {
      const d = this.down[i]!;
      this.downPass.u.uTex!.value = src.texture; this.downPass.u.uFirst!.value = i === 0 ? 1 : 0; (this.downPass.u.uPx!.value as THREE.Vector2).set(1 / src.width, 1 / src.height);
      this.downPass.render(r, d);
      src = d;
    }
    for (let i = MIPS - 2; i >= 0; i--) {
      const from = i === MIPS - 2 ? this.down[MIPS - 1]! : this.up[i + 1]!;
      this.upPass.u.uTex!.value = from.texture; this.upPass.u.uBase!.value = this.down[i]!.texture; (this.upPass.u.uPx!.value as THREE.Vector2).set(1 / from.width, 1 / from.height);
      this.upPass.render(r, this.up[i]!);
    }
    const m = this.meter[this.flip]!;
    this.meterPass.u.uTex!.value = this.down[3]!.texture; this.meterPass.u.uPrev!.value = this.meter[this.flip ^ 1]!.texture; this.meterPass.u.uDt!.value = dt; this.meterPass.u.uReset!.value = this.reset;
    this.meterPass.render(r, m);
    const f = this.final.u;
    f.uTex!.value = cur.texture; f.uBloom!.value = this.up[0]!.texture; f.uMeter!.value = m.texture; (f.uPx!.value as THREE.Vector2).set(1 / this.w, 1 / this.h);
    this.reset = 0;
    this.flip ^= 1;
  }
  present(r: THREE.WebGLRenderer) { this.final.render(r, null); }
}
