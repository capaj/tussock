import * as THREE from 'three';
import { Rng, clamp } from '../core/math.ts';
import type { Rocket, Star } from '../game/fireworks.ts';
import { DEPTH } from './deferred.ts';
import type { FrameInfo } from './engine.ts';
import { shader } from './gfx.ts';
import { G, LAMPS } from './globals.ts';

type V3 = readonly [number, number, number];
/** The dyes as light, in their order. Charcoal glows like embers do. */
export const LIGHTS: readonly V3[] = [[1, 0.93, 0.80], [1, 0.50, 0.08], [1, 0.055, 0.025], [1, 0.16, 0.36], [0.16, 1, 0.09], [0.04, 0.68, 1], [0.12, 0.17, 1], [0.40, 0.10, 0.02]];

const FLOATS = 16, MOST = 16384;
/** What the air leaves of the speed in every tick, how much faster a spark falls, and what half of one measures in metres. */
const DRAG = 0.91, FALL = 0.004, SIZE = 0.13;

/** The way of a spark is known as soon as it is lit, so the graphics card works it out by itself. */
const VS = DEPTH + /* glsl */ `
in vec4 s0; // where it is lit, and in which tick
in vec4 s1; // blocks a tick it flies with then, and how many ticks it lives
in vec4 s2; // colour, and how much of its life is over when it is lit: one that another has dropped is half as old
in vec4 s3; // the colour it turns into, -1 = none; 1 when it twinkles, and a number of its own behind the point
uniform vec3 uFrom; uniform float uNow;
out vec2 vQ; flat out vec4 vC; flat out vec4 vK;
const vec2 QUAD[6] = vec2[6](vec2(0, -1), vec2(1, -1), vec2(1, 1), vec2(0, -1), vec2(1, 1), vec2(0, 1));
vec3 way(float t) { float d = (1.0 - pow(${DRAG}, t)) / ${(1 - DRAG).toFixed(4)}; return uFrom + s0.xyz + s1.xyz * d - vec3(0.0, ${(FALL / (1 - DRAG)).toFixed(6)} * (t - ${DRAG} * d), 0.0); }
void main() {
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  float t = uNow - s0.w, life = s1.w, age = s2.w * life + t, u = age / life, own = fract(s3.w); if (t < 0.0 || u >= 1.0) return;
  bool on = s3.w < 1.0 || u < 0.333 || mod(floor((age + life) / 3.0), 2.0) < 0.5; if (!on) return;
  // it is drawn as the way it came in the last moments, as an eye sees it
  vec4 A = uViewProj * vec4(way(t), 1.0), B = uViewProj * vec4(way(max(0.0, t - 2.2)), 1.0); if (A.w < 0.2) return; if (B.w < 0.2) B = A;
  vec2 half_ = uRes * 0.5, a = A.xy / A.w * half_, d = B.xy / B.w * half_ - a; float len = min(length(d), uRes.y), real = ${SIZE} * mix(1.0, 0.55, u) * (0.75 + 0.5 * own) * half_.y / (A.w * length(uRayU)), w = max(real, 1.5);
  vec2 e = len > 0.01 ? normalize(d) : vec2(1.0, 0.0), q = QUAD[gl_VertexID], s = vec2(mix(-w, len + w, q.x), q.y * w); vQ = s / w;
  vec3 hue = s3.x < 0.0 ? s2.rgb : mix(s2.rgb, s3.rgb, 1.0 - pow(0.8, max(0.0, age - life * 0.5)));
  float k = (u < 0.5 ? 1.0 : 1.5 - u) * smoothstep(1.0, 0.82, u) * (0.8 + 0.4 * own) * (s3.w >= 1.0 && u > 0.333 ? 1.5 : 1.0);
  vC = vec4(hue, k * pow(min(1.0, real / w), 0.8)); vK = vec4(len / w, A.w, smoothstep(6.0, 0.0, age), smoothstep(0.01, 0.04, w / half_.y)); gl_Position = vec4((a + e * s.x + vec2(-e.y, e.x) * s.y) / half_, A.z / A.w, 1.0);
}`;
const FS = DEPTH + /* glsl */ `
in vec2 vQ; flat in vec4 vC; flat in vec4 vK; out vec4 o; uniform sampler2D uSceneDepth; uniform float uNight;
const float END = 0.385;
void main() {
  if (viewZ(texelFetch(uSceneDepth, ivec2(gl_FragCoord.xy), 0).r) < vK.y) discard;
  // a ball, and behind it the way it came, down to a smaller one. r: how far out, 1 = the edge; m: how far back
  float len = vK.x, b = (1.0 - END) / max(len, 0.001), m = 0.0, r; vec2 p = vec2(abs(vQ.y), vQ.x);
  if (b >= 1.0) r = length(p);
  else { float a = sqrt(1.0 - b * b); m = sat(dot(p, vec2(-b, a)) / (a * len)); r = m <= 0.0 ? length(p) : m >= 1.0 ? length(p - vec2(0.0, len)) / END : 1.0 + (dot(p, vec2(a, b)) - 1.0) / mix(1.0, END, m); }
  if (r >= 1.0) discard;
  // close up there is more to see of it than a glow: a tiny hot core and a few rays
  float g = (exp(-3.4 * r * r) - 0.033) / 0.967, c = exp(-17.0 * r * r), ray = sat(1.0 - sqrt(p.x) - sqrt(abs(p.y))), k = vC.a * mix(1.0, 0.12, m * (2.0 - m) * sat(len - 0.6));
  g = mix(g, 0.3 * g * g, vK.w); c = mix(c, exp(-70.0 * r * r) + 1.2 * ray * ray, vK.w);
  o = vec4((vC.rgb * g * 4.2 + mix(vC.rgb, vec3(1.0, 0.95, 0.88), 0.16 + 0.6 * vK.z) * c * (9.0 + 14.0 * vK.z)) * k * mix(5.5, 1.0, uNight), sat(g * 1.3) * k * 0.85);
}`;

/** Half of an outline, in the plane the sparks fly out in, as strokes; the other half mirrors it. */
type Strokes = readonly (readonly (readonly [number, number])[])[];
const STAR: Strokes = [[[0, 1], [0.3455, 0.309], [0.9511, 0.309], [0.3796, -0.1265], [0.6122, -0.8041], [0, -0.3592]]];
const SKULL: Strokes = [
  [[0, 0.95], [0.42, 0.88], [0.72, 0.58], [0.78, 0.2], [0.62, -0.12], [0.42, -0.26], [0.42, -0.72], [0, -0.78]],
  [[0.32, 0.37], [0.51, 0.2], [0.34, 0.01], [0.15, 0.16], [0.32, 0.37]], [[0, -0.06], [0.1, -0.25], [0, -0.25]], [[0.15, -0.5], [0.15, -0.74]],
];
/** Where the sparks of an outline head for, that far apart. */
function along(strokes: Strokes, step: (long: number) => number): [number, number][] {
  const out: [number, number][] = [];
  for (const s of strokes) for (let i = 1; i < s.length; i++) { const [ax, ay] = s[i - 1]!, [bx, by] = s[i]!, n = step(Math.hypot(bx - ax, by - ay)); for (let k = 1; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]); }
  return out;
}
const gauss = (r: Rng) => Math.sqrt(-2 * Math.log(1 - r.next())) * Math.cos(Math.PI * 2 * r.next());
/** With which speeds the sparks of a star set out, in blocks a tick. `v`: that of the rocket. */
export function leaving(s: Star, v: V3, r: Rng): V3[] {
  const out: V3[] = [];
  if (s.shape < 2) { // evenly over a ball: the outside of a cube of so many points, pushed into shape
    const n = s.shape ? 4 : 2, speed = s.shape ? 0.5 : 0.25, some = () => (r.next() - r.next()) * 0.5;
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (let k = -n; k <= n; k++) {
      if (Math.max(Math.abs(i), Math.abs(j), Math.abs(k)) < n) continue;
      const x = j + some(), y = i + some(), z = k + some(), q = Math.hypot(x, y, z) / speed + gauss(r) * 0.05;
      out.push([x / q, y / q, z / q]);
    }
  } else if (s.shape < 4) { // three times the same shape, a star turned each time so that it is one from all sides, a face just enough to be thick
    const face = s.shape === 3, points = face ? along(SKULL, (l) => Math.max(1, Math.round(l / 0.09))) : along(STAR, () => 4), turn = r.next() * Math.PI, [x0, y0] = (face ? SKULL : STAR)[0]![0]!;
    out.push([x0 * 0.5, y0 * 0.5, 0]);
    for (let i = 0; i < 3; i++) { const a = turn + i * Math.PI * (face ? 0.034 : 0.34); for (const [x, y] of points) for (const side of [-0.5, 0.5]) out.push([x * side * Math.cos(a), y * 0.5, x * side * Math.sin(a)]); }
  } else { const dx = gauss(r) * 0.05, dz = gauss(r) * 0.05; for (let i = 0; i < 70; i++) out.push([v[0] * 0.5 + gauss(r) * 0.15 + dx, v[1] * 0.5 + r.next() * 0.5, v[2] * 0.5 + gauss(r) * 0.15 + dz]); }
  return out;
}

/** A light that a star or a rocket casts on what is around it. */
interface Flare { x: number; y: number; z: number; at: number; long: number; hue: V3; power: number; flash: boolean }

/** Sparks of fireworks, and the light that comes from them. */
export class Bursts {
  readonly mesh: THREE.Mesh;
  private readonly mat: THREE.RawShaderMaterial;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly data = new Float32Array(MOST * FLOATS);
  private readonly buffer = new THREE.InstancedInterleavedBuffer(this.data, FLOATS);
  private readonly rng = new Rng(1812);
  /** Ticks, counted from when there was nothing to see. */
  private clock = 0;
  private readonly from = new THREE.Vector3();
  /** Sparks in the buffer; those in front that are gone; and how many were lit together, and when the last of them goes out. */
  private n = 0;
  private gone = 0;
  private runs: { n: number; end: number }[] = [];
  private fresh = MOST;
  private flares: Flare[] = [];

  constructor() {
    this.buffer.setUsage(THREE.DynamicDrawUsage);
    ['s0', 's1', 's2', 's3'].forEach((a, i) => this.geo.setAttribute(a, new THREE.InterleavedBufferAttribute(this.buffer, 4, i * 4)));
    this.geo.setDrawRange(0, 6);
    this.geo.instanceCount = 0;
    this.mat = shader('fireworks', VS, FS, { uSceneDepth: { value: null }, uFrom: { value: new THREE.Vector3() }, uNow: { value: 0 } }, { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false; this.mesh.matrixAutoUpdate = false; this.mesh.renderOrder = 3; this.mesh.visible = false;
  }
  /** How many are in the air. */
  get count() { return this.n - this.gone; }

  /** Room for so many more; the oldest have to make way if there is none. */
  private room(n: number, x: number, y: number, z: number) {
    if (!this.runs.length) { this.n = this.gone = 0; if (!this.flares.length) this.clock = 0; this.from.set(x, y, z); }
    while (this.runs[0] && (this.runs[0].end <= this.clock || this.n - this.gone + n > MOST)) this.gone += this.runs.shift()!.n;
    if (this.gone > 1500 || this.n + n > MOST) { this.data.copyWithin(0, this.gone * FLOATS, this.n * FLOATS); this.n -= this.gone; this.gone = this.fresh = 0; }
  }
  private light(x: number, y: number, z: number, at: number, [vx, vy, vz]: V3, life: number, [r, g, b]: V3, old: number, fade: V3 | undefined, twinkle: boolean) {
    if (this.n >= MOST) return;
    const i = this.n++ * FLOATS, d = this.data, o = this.from;
    this.fresh = Math.min(this.fresh, this.n - 1);
    d[i] = x - o.x; d[i + 1] = y - o.y; d[i + 2] = z - o.z; d[i + 3] = at;
    d[i + 4] = vx; d[i + 5] = vy; d[i + 6] = vz; d[i + 7] = life;
    d[i + 8] = r; d[i + 9] = g; d[i + 10] = b; d[i + 11] = old;
    d[i + 12] = fade ? fade[0] : -1; d[i + 13] = fade ? fade[1] : 0; d[i + 14] = fade ? fade[2] : 0; d[i + 15] = (twinkle ? 1 : 0) + this.rng.next() * 0.98;
  }
  private life() { return 48 + this.rng.int(0, 11); }

  /** All stars of a rocket go off, one a moment after the other. `amount` 0..1: how much of it this computer can take. */
  go(rocket: Rocket, x: number, y: number, z: number, v: V3, amount: number) {
    const r = this.rng;
    rocket.stars.forEach((s, i) => {
      const out = leaving(s, v, r), every = amount < 0.75 ? 4 : 2, most = out.length * (s.trail ? 1 + Math.ceil(30 / every) : 1);
      this.room(most, x, y, z);
      const at = this.clock + i * 2, before = this.n, hue = (l: readonly number[]) => LIGHTS[r.pick(l)]!;
      for (const w of out) {
        const life = this.life(), own = hue(s.colours), to = s.fade.length ? hue(s.fade) : undefined;
        this.light(x, y, z, at, w, life, own, 0, to, s.twinkle);
        // in the first half of its life it drops others that hardly move any more
        if (s.trail) for (let t = life & 1 ? 1 : 2; t < life / 2; t += every) { const d = (1 - DRAG ** t) / (1 - DRAG); this.light(x + w[0] * d, y + w[1] * d - (FALL / (1 - DRAG)) * (t - DRAG * d), z + w[2] * d, at + t, [0, 0, 0], this.life(), own, 0.5, to, s.twinkle); }
      }
      this.runs.push({ n: this.n - before, end: at + 60 });
      this.flares.push({ x, y, z, at, long: 44, hue: LIGHTS[s.colours[0]!]!, power: s.shape === 0 ? 0.75 : 1.2, flash: true });
    });
  }
  /** One spark falls off a rocket that flies past. */
  drop(x: number, y: number, z: number, v: V3, hue: V3 = LIGHTS[0]!) {
    this.room(1, x, y, z);
    const life = this.life();
    this.light(x, y, z, this.clock, v, life, hue, 0, undefined, false);
    this.runs.push({ n: 1, end: this.clock + life });
    // the light of the rocket itself goes with it
    const own = this.flares.find((f) => !f.flash && Math.hypot(f.x - x, f.y - y, f.z - z) < 6);
    if (own) Object.assign(own, { x, y, z, at: this.clock }); else this.flares.push({ x, y, z, at: this.clock, long: 5, hue: [1, 0.62, 0.30], power: 0.035, flash: false });
  }

  update(f: FrameInfo, dt: number, depth: THREE.Texture | null, halo: (x: number, y: number, z: number, size: number, hue: V3, a: number) => void) {
    this.clock += dt * 20;
    const now = this.clock, u = this.mat.uniforms;
    if (this.runs.length && this.runs.every((q) => q.end <= now)) { this.runs = []; this.n = this.gone = 0; }
    this.mesh.visible = this.n > this.gone;
    this.geo.instanceCount = this.n;
    this.flares = this.flares.filter((q) => now - q.at < q.long);
    for (const q of this.flares) { const t = now - q.at; if (q.flash && t >= 0 && t < 4) halo(q.x, q.y, q.z, 7.1 * Math.sin((Math.PI * (t + 0.4)) / 4.8), q.hue, 7 * (0.6 - t * 0.125) * q.power); }
    if (!this.mesh.visible) return;
    u.uSceneDepth!.value = depth;
    u.uNow!.value = now;
    (u.uFrom!.value as THREE.Vector3).set(this.from.x - f.origin.x, this.from.y, this.from.z - f.origin.z);
    if (this.fresh < this.n) { this.buffer.clearUpdateRanges(); this.buffer.addUpdateRange(this.fresh * FLOATS, (this.n - this.fresh) * FLOATS); this.buffer.needsUpdate = true; }
    this.fresh = MOST;
  }
  /** The picture in a mirror has a depth of its own. */
  glass(depth: THREE.Texture | null) { this.mat.uniforms.uSceneDepth!.value = depth; }

  /** Puts the two brightest among the lights that move. Should all of those be taken, the farthest ones have to stand back for a moment. */
  shine(eye: { x: number; y: number; z: number }) {
    const bright = this.flares.flatMap((q) => {
      const t = this.clock - q.at, far = Math.hypot(q.x - eye.x, q.y - eye.y, q.z - eye.z);
      if (t < 0 || far > 220) return [];
      const k = q.power * (q.flash ? 190 * Math.exp(-t * 0.42) + 42 * clamp(1.15 - t / q.long, 0, 1) ** 1.5 * (0.9 + 0.1 * Math.sin(t * 5.1)) : 90 * (0.8 + 0.2 * Math.sin(this.clock * 4.7)) * clamp(1.4 - t / q.long, 0, 1));
      return [{ q, k, far }];
    }).sort((a, b) => b.k / (20 + b.far) - a.k / (20 + a.far)).slice(0, 2);
    let n = Math.min(G.uLamps.value, LAMPS - bright.length);
    for (const { q, k } of bright) { G.uLampAt.value[n]!.set(q.x - eye.x, q.y - eye.y, q.z - eye.z, q.flash ? 64 : 12); G.uLampHue.value[n++]!.set(q.hue[0], q.hue[1], q.hue[2]).multiplyScalar(k); }
    G.uLamps.value = n;
  }
}
