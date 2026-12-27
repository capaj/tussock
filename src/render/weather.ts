import * as THREE from 'three';
import { Rng, clamp, damp, lerp, smoothstep } from '../core/math.ts';
import { Climes, DRY, RAIN, SNOW, roofOf } from '../game/weather.ts';
import { solidBoxes } from '../game/physics.ts';
import * as B from '../world/blocks.ts';
import { arid } from '../world/gen/biomes.ts';
import { newColumn } from '../world/gen/terrain.ts';
import type { World } from '../world/world.ts';
import { DEPTH, type Deferred } from './deferred.ts';
import { G } from './globals.ts';
import { shader } from './gfx.ts';
import { WEATHERED } from './glsl.ts';
import { AGX, type Post } from './post.ts';

/** How far the sky has closed and how black it is, both 0..1. */
export interface Heaven { closed: number; black: number }

/**
 * Whatever falls is so thin and so quick that the smoothing of the picture over time would wipe it out. So it is drawn on top of the finished picture,
 * in its colours, and hides by itself behind whatever is closer.
 */
const ON_TOP = DEPTH + WEATHERED + AGX + /* glsl */ `
uniform sampler2D uSceneDepth, uFluidDepth, uMeter; uniform vec2 uOut; uniform float uExposure, uFade, uPix; uniform mat4 uClearViewProj;
// as the picture shows light of this strength
vec3 shown(vec3 c) { return clamp(agx(c * texelFetch(uMeter, ivec2(0), 0).r * uExposure), 0.0, 1.0); }
// how far away the picture is there
float behind(vec2 at) { vec2 uv = at / uOut; return viewZ(min(textureLod(uSceneDepth, uv, 0.0).r, textureLod(uFluidDepth, uv, 0.0).r)); }
`;

const FALL_VS = ON_TOP + /* glsl */ `
in vec3 position; out vec2 vQ; out float vA, vZ; out vec3 vC; flat out float vSeed;
uniform vec4 uTorch; uniform vec3 uTorchAt, uBox, uDrift, uSpeed; uniform vec4 uForm; // length, width, how much of it shows, kind: 0 single drops, 1 curtains, 2 flakes, 3 flurries
uniform uint uSet;
float part(uint h) { return float(h & 0xffffu) / 65536.0; }
void main() {
  uint id = uint(gl_InstanceID), h = hashU(uvec3(id, uSet, 77u)), g = hashU(uvec3(id, uSet, 1234u)), k = hashU(uvec3(id, uSet, 991u)); vec3 eye = uCam + uOrigin, u = vec3(part(h), part(h >> 16), part(g));
  bool flakes = uForm.w > 1.5; vec3 p = u * uBox + uDrift; float s = part(k), s2 = part(k >> 16);
  if (flakes) p += vec3(sin(uTime * (0.7 + s) + s2 * 40.0), 0.4 * sin(uTime * (0.9 + s2) + s * 30.0), cos(uTime * (0.6 + s2) + s * 50.0)) * (0.25 + 0.35 * s);
  p = mod(p - eye, uBox) - uBox * 0.5; vec3 w = eye + p, e = abs(p) / uBox; float dist = length(p), a = smoothstep(0.5, 0.42, max(e.x, max(e.y, e.z))) * (uForm.w == 1.0 || uForm.w == 3.0 ? smoothstep(uForm.x * 1.5, uForm.x * 3.0, dist) : smoothstep(0.35, 0.9, dist)); // many at once would be a smear before the eye
  vec2 c = climeAt(w); a *= c.y * step(part(g >> 16), flakes ? c.x : 1.0 - c.x); float roof = roofOver(w.xz).x; a *= smoothstep(roof + 0.7, roof + 1.0, w.y - (uForm.w == 1.0 || uForm.w == 3.0 ? uForm.x * 0.3 : 0.0));
  if (a < 0.004) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 to = p / dist, along = flakes ? normalize(cross(cross(to, vec3(0.0, 1.0, 0.0) + uSpeed * 0.02), to)) : normalize(uSpeed), side = normalize(cross(along, to)); float px = uPix * dist * 1.05, wide = uForm.y * (flakes ? 0.6 + 0.8 * s : 0.8 + 0.4 * s), W = max(wide, px), L = max(uForm.x * (flakes ? 0.6 + 0.8 * s : 0.7 + 0.6 * s2), px);
  if (uForm.w == 0.0) a *= mix(0.35, 1.0, wide / W); else if (uForm.w == 2.0) a *= mix(0.55, 1.0, sq(wide / W));
  vec3 q = p + along * position.y * L + side * position.x * W; vec4 clip = uClearViewProj * vec4(uCam + q, 1.0); gl_Position = clip; vZ = clip.w; vQ = position.xy; vSeed = s * 97.0 + s2;
  // drops show what is around them, flakes are white
  vec3 sky = texelFetch(uAmbient, ivec2(3, 0), 0).rgb, l = flakes ? sky * 1.25 + uLightColor * 0.10 : sky * 1.55 + uLightColor * 0.05; l += uFlash.w * vec3(0.60, 0.72, 1.0) * 0.8;
  if (uTorch.w > 0.0) { float t = length(uTorchAt - p); l += uTorch.rgb * sq(sat(1.0 - sq(sq(t / uTorch.w)))) / (0.9 + t * t * 0.55) * (flakes ? 0.30 : 0.16); }
  vC = shown(l); vA = a * uForm.z;
}`;
const FALL_FS = ON_TOP + /* glsl */ `
in vec2 vQ; in float vA, vZ; in vec3 vC; flat in float vSeed; out vec4 o; uniform vec4 uForm;
void main() {
  float a;
  if (uForm.w == 0.0) a = (1.0 - sq(vQ.x * 2.0)) * smoothstep(0.5, 0.2, abs(vQ.y));
  else if (uForm.w == 2.0) a = smoothstep(0.5, 0.18, length(vQ));
  else if (uForm.w == 1.0) { // many drops side by side, each at its own height
    float x = (vQ.x + 0.5) * 9.0, i = floor(x); vec4 h = hash4(hashU(uvec3(uint(i), uint(vSeed * 511.0), 5u))); float y = (vQ.y - (h.x - 0.5) * 0.72) * 6.0;
    a = (1.0 - sq((fract(x) - 0.5) * 2.0)) * smoothstep(0.5, 0.1, abs(y)) * (0.45 + 0.55 * h.y);
  } else { a = 0.0; for (int i = 0; i < 7; i++) { vec4 h = hash4(hashU(uvec3(uint(i), uint(vSeed * 511.0), 9u))); a = max(a, smoothstep(0.030 + 0.022 * h.z, 0.008, length(vQ - (h.xy - 0.5) * 0.92)) * (0.5 + 0.5 * h.w)); } }
  a *= vA; if (a < 0.004) discard; a *= smoothstep(0.0, 0.05 + vZ * 0.01, behind(gl_FragCoord.xy) - vZ); if (a < 0.004) discard;
  o = vec4(vC, 1.0) * a * uFade;
}`;

/** Where drops hit the ground, something small leaps up for a moment. */
const SPLASH_VS = ON_TOP + /* glsl */ `
in vec3 position; out vec2 vQ; out float vA, vZ, vT; out vec3 vC; flat out float vSeed; uniform float uMuch;
void main() {
  uint id = uint(gl_InstanceID); vec4 h = hash4(hashU(uvec3(id, 3u, 41u))); float t = uTime * (2.6 + 1.2 * h.x) + h.y * 9.0; uint n = uint(floor(t)), g = hashU(uvec3(id, n, 612u)); vT = fract(t);
  vec3 eye = uCam + uOrigin; const float S = 16.0; vec2 p = mod(vec2(float(g & 0xffffu), float(g >> 16)) / 65536.0 * S - eye.xz, S) - S * 0.5; vec2 at = eye.xz + p, top = roofOver(at); vec3 w = vec3(at.x, top.x + top.y + 0.01, at.y), r = w - eye; float dist = length(r);
  vec2 c = climeAt(w); float a = (1.0 - c.x) * c.y * smoothstep(S * 0.5, S * 0.3, max(abs(p.x), abs(p.y))) * step(abs(r.y), 12.0) * smoothstep(0.3, 0.8, dist); if (a < 0.02) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), r)); float s = (0.07 + 0.09 * h.z) * (0.5 + 0.5 * uMuch); vec3 q = r + side * position.x * s * 2.0 + vec3(0.0, (position.y + 0.5) * s * 1.3, 0.0);
  vec4 clip = uClearViewProj * vec4(uCam + q, 1.0); gl_Position = clip; vZ = clip.w; vQ = vec2(position.x * 2.0, position.y + 0.5); vSeed = h.w * 6.28; vA = a * 0.55; vC = shown(texelFetch(uAmbient, ivec2(3, 0), 0).rgb * 1.5 + uFlash.w * vec3(0.5, 0.6, 0.85));
}`;
const SPLASH_FS = ON_TOP + /* glsl */ `
in vec2 vQ; in float vA, vZ, vT; in vec3 vC; flat in float vSeed; out vec4 o;
void main() {
  float a = 0.0, t = vT; for (int i = 0; i < 6; i++) { float k = vSeed + float(i) * 1.047; vec2 p = vec2(cos(k) * t * (0.55 + 0.35 * fract(k * 3.7)), max(t * (2.6 + fract(k * 5.3)) - t * t * 3.6, 0.0)); a = max(a, smoothstep(0.085, 0.03, length((vQ - p) * vec2(1.0, 0.75)))); }
  a = max(a, smoothstep(0.10, 0.02, abs(length(vQ * vec2(1.0, 3.4)) - t * 0.9)) * 0.6 * step(vQ.y, 0.3)); // the ring around it
  a *= vA * (1.0 - t * t); if (a < 0.01) discard; a *= smoothstep(-0.12, 0.0, behind(gl_FragCoord.xy) - vZ); o = vec4(vC, 1.0) * a * uFade;
}`;

const BOLT_VS = ON_TOP + /* glsl */ `
in vec3 position; in vec3 aAlong; in vec3 aShape; out float vX, vK, vZ; uniform vec3 uAt; uniform float uGlow;
void main() {
  vec3 p = uAt + position, to = p - uCam; float dist = length(to); vec3 side = normalize(cross(aAlong, to)); float w = max(aShape.y, uPix * dist * 1.1); vK = aShape.z * uGlow; vX = aShape.x * 9.0;
  vec4 clip = uClearViewProj * vec4(p + side * aShape.x * w * 9.0, 1.0); gl_Position = clip; vZ = clip.w;
}`;
const BOLT_FS = ON_TOP + /* glsl */ `
in float vX, vK, vZ; out vec4 o;
void main() { float x = abs(vX), core = smoothstep(1.5, 0.5, x), halo = exp(-x * 0.62) * 0.42 * smoothstep(9.0, 6.0, x); if (behind(gl_FragCoord.xy) < vZ - 0.6) discard; o = vec4(sat((vec3(0.92, 0.95, 1.0) * core + vec3(0.42, 0.50, 1.0) * halo) * vK) * uFade, 1.0); }`;

const quad = () => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.instanceCount = 0;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  return g;
};
/** Something that falls: how many of them in a box of which size, how long and wide they are, how well they can be seen, and which kind they are, see FALL_VS. */
interface Kind { n: number; box: [number, number, number]; form: [number, number, number, number]; snow: boolean; lavish?: boolean }
// the boxes fit into 4096 blocks a whole number of times, after which the places in the shaders begin anew
const KINDS: Kind[] = [
  { n: 1500, box: [16, 14, 16], form: [0.42, 0.0045, 0.46, 0], snow: false },
  { n: 1000, box: [32, 24, 32], form: [2.6, 0.75, 0.24, 1], snow: false },
  { n: 620, box: [64, 40, 64], form: [7.5, 2.8, 0.17, 1], snow: false, lavish: true },
  { n: 2400, box: [16, 14, 16], form: [0.034, 0.034, 0.92, 2], snow: true },
  { n: 1500, box: [32, 24, 32], form: [2.6, 2.6, 0.80, 3], snow: true },
  { n: 700, box: [64, 40, 64], form: [6.5, 6.5, 0.55, 3], snow: true, lavish: true },
];
const SPLASHES = 700;

interface Bolt { x: number; y: number; z: number; age: number; bright: number; mesh: THREE.Mesh | null; look: THREE.Material | null; away: THREE.Vector3 }
/** For how long a bolt can be seen, in seconds, and how bright it is meanwhile: it strikes twice through the same air. */
const LASTS = 0.62, glare = (t: number) => (t >= LASTS ? 0 : Math.max(Math.exp(-t / 0.075), t > 0.13 ? 0.85 * Math.exp(-(t - 0.13) / 0.12) : 0) * (1 - t / LASTS));

/** The path of a bolt, from the clouds down to 0, 0, 0. The same number always makes the same bolt. */
export function boltShape(seed: number, high = 190): { from: [number, number, number]; to: [number, number, number]; wide: number; bright: number }[] {
  const r = new Rng(seed * 7919 + 13), all: ReturnType<typeof boltShape> = [];
  type P = [number, number, number];
  const path = (a: P, b: P, levels: number, rough: number): P[] => {
    let l: P[] = [a, b];
    for (let k = 0, w = rough * Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); k < levels; k++, w *= 0.53) l = l.flatMap((p, i) => { const q = l[i + 1]; return q ? [p, [(p[0] + q[0]) / 2 + r.range(-w, w), (p[1] + q[1]) / 2 + r.range(-w, w) * 0.4, (p[2] + q[2]) / 2 + r.range(-w, w)] as P] : [p]; });
    return l;
  };
  const lay = (l: P[], wide: number, bright: number) => { for (let i = 0; i + 1 < l.length; i++) { const k = 1 - (0.6 * i) / l.length; all.push({ from: l[i]!, to: l[i + 1]!, wide: wide * (bright < 1 ? k : 1), bright: bright < 1 ? bright * k : 1 }); } };
  const main = path([r.range(-45, 45), high, r.range(-45, 45)], [0, 0, 0], 6, 0.11);
  lay(main, 0.16, 1);
  for (let n = r.int(5, 8); n > 0; n--) { const i = r.int(6, Math.floor(main.length * 0.82)), p = main[i]!, a = r.range(0, 6.283), far = r.range(18, 62) * (p[1] / high + 0.25); lay(path(p, [p[0] + Math.cos(a) * far, Math.max(6, p[1] - far * r.range(0.4, 1.1)), p[2] + Math.sin(a) * far], 4, 0.15), 0.07, r.range(0.35, 0.7)); }
  return all;
}

/** The same as something that can be drawn: a ribbon for every piece of it. */
function boltGeometry(seed: number): THREE.BufferGeometry {
  const shape = boltShape(seed), n = shape.length, at = new Float32Array(n * 12), along = new Float32Array(n * 12), form = new Float32Array(n * 12), index = new Uint16Array(n * 6);
  shape.forEach(({ from: a, to: b, wide, bright }, i) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...(d as [number, number, number])) || 1;
    for (let k = 0; k < 4; k++) { const p = k & 2 ? b : a, o = (i * 4 + k) * 3; at.set(p, o); along.set([d[0]! / l, d[1]! / l, d[2]! / l], o); form.set([k & 1 ? 1 : -1, wide, bright], o); }
    index.set([0, 1, 3, 0, 3, 2].map((k) => i * 4 + k), i * 6);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3)); g.setAttribute('aAlong', new THREE.BufferAttribute(along, 3)); g.setAttribute('aShape', new THREE.BufferAttribute(form, 3)); g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

/** Side of the maps in cells, that of a cell of the big one in metres, and how many of its cells are reckoned in a picture: a thousand take a millisecond. */
const MAP = 256, CELL = 16, SPAN = 8, SURVEY = 500;
/** Nobody sees farther than a storm rages. */
const BEYOND = 380;

/** Rain, snow and lightning on the screen, and what they leave on the land. */
export class Downpour {
  private readonly world: World;
  readonly climes: Climes;
  /** The roofs and the climate, see uLand. They share a texture because phones and many computers allow 16 in a shader, and the lighting needs every one of them. */
  private readonly maps = new Uint8Array(MAP * MAP * 4);
  private readonly mapsTex = new THREE.DataTexture(this.maps, MAP, MAP, THREE.RGBAFormat, THREE.UnsignedByteType);
  /** Which chunk each part of the map shows, and in which state. */
  private readonly shows = Array.from({ length: SPAN * SPAN }, () => ({ cx: NaN, cz: NaN, changes: -1 }));
  private readonly known = new Float64Array(MAP * MAP).fill(NaN);
  private readonly around: Int16Array;
  private cursor = 0;
  private hub = [NaN, NaN] as [number, number];
  private readonly column = newColumn();
  private readonly scene = new THREE.Scene();
  private readonly sky = new THREE.Scene();
  private readonly camera = new THREE.Camera();
  private readonly falls: { kind: Kind; geo: THREE.InstancedBufferGeometry; mat: THREE.RawShaderMaterial; mesh: THREE.Mesh; drift: THREE.Vector3 }[];
  private readonly splashes: { geo: THREE.InstancedBufferGeometry; mat: THREE.RawShaderMaterial; mesh: THREE.Mesh };
  private readonly on: Record<string, THREE.IUniform>;
  private readonly bolts: Bolt[] = [];
  private readonly rng = new Rng((Math.random() * 4294967296) >>> 0);
  private readonly was = new THREE.Vector3();
  private readonly rush = new THREE.Vector3();
  /** What the sky is like. Set from outside before every picture. */
  heaven: Heaven = { closed: 0, black: 0 };
  /** Forces a town-wide blizzard (used by Helix's Town Snowstorm event). */
  private frozen = false;
  setFreeze(on: boolean) {
    if (on === this.frozen) return;
    this.frozen = this.climes.freeze = on;
    this.known.fill(NaN);
    this.cursor = 0;
    if (!on) this.white = 0;
  }
  /** How bright the picture may be: by day the eye would get used to the gloom of a thunderstorm, and there would be nothing left of it. */
  get gloom() { const { x: closed, z: black } = G.uWeather.value; return 1 - (0.05 * closed + 0.22 * black) * (1 - G.uNight.value); }
  /** What comes down where the camera is, 0..1 each. */
  readonly here = { rain: 0, snow: 0 };
  /** 0..1, how many drops there are, and whether those far away are left out. */
  amount = 1;
  spare = false;
  /** Lightless rooms and sensitive eyes: how much of a flash is shown. */
  private readonly mild = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.2 : 1;
  /** Called for every bolt, also for those that are too far away to be seen. `away`: how many metres from the camera. */
  thunder: ((x: number, y: number, z: number, away: number, struck: boolean) => void) | null = null;
  private soak = -1;
  private white = 0;
  private next = 6;

  constructor(world: World, deferred: () => Deferred, post: Post) {
    this.world = world;
    this.climes = new Climes(world.terrain);
    for (let i = 2; i < this.maps.length; i += 4) this.maps[i] = this.maps[i + 1] = 255;
    const t = this.mapsTex;
    t.minFilter = t.magFilter = THREE.LinearFilter; // for the climate; roofs are looked up block by block
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.needsUpdate = true;
    G.uLand.value = t;
    const near = Array.from({ length: MAP * MAP }, (_, i) => [(i % MAP) - MAP / 2, Math.floor(i / MAP) - MAP / 2] as const).sort((a, b) => a[0] ** 2 + a[1] ** 2 - b[0] ** 2 - b[1] ** 2);
    this.around = Int16Array.from(near.flat());
    const f = post.final.u;
    this.on = { uSceneDepth: { get value() { return deferred().gbuffer.depthTexture; } }, uFluidDepth: { get value() { return deferred().scene.depthTexture; } }, uMeter: f.uMeter!, uExposure: f.uExposure!, uFade: f.uFade!, uOut: { value: new THREE.Vector2(1, 1) } };
    const over = { depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
    const put = (geo: THREE.BufferGeometry, mat: THREE.Material) => { const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.visible = false; this.scene.add(m); return m; };
    this.falls = KINDS.map((kind, i) => { const geo = quad(), drift = new THREE.Vector3(), mat = shader(kind.snow ? 'snow' : 'rain', FALL_VS, FALL_FS, { ...this.on, uBox: { value: new THREE.Vector3(...kind.box) }, uDrift: { value: drift }, uSpeed: { value: new THREE.Vector3() }, uForm: { value: new THREE.Vector4(...kind.form) }, uSet: { value: i } }, over); return { kind, geo, mat, mesh: put(geo, mat), drift }; });
    { const none = new THREE.Mesh(boltGeometry(0), this.spark()); none.visible = false; this.sky.add(none); } // as long as there is one of its kind, its shader is there, and a bolt can be drawn at once
    { const geo = quad(), mat = shader('splashes', SPLASH_VS, SPLASH_FS, { ...this.on, uMuch: { value: 1 } }, over); this.splashes = { geo, mat, mesh: put(geo, mat) }; }
  }

  // ------------------------------------------------------------ what is known about the land

  /** Looks at one piece of land whose roofs have changed or that has just come into reach. */
  private roofing(eye: THREE.Vector3) {
    const { world: w, maps } = this, X = Math.floor(eye.x) >> 5, Z = Math.floor(eye.z) >> 5;
    let best: [number, number] | null = null, d = Infinity;
    for (let j = -SPAN / 2; j < SPAN / 2; j++) for (let i = -SPAN / 2; i < SPAN / 2; i++) {
      const cx = X + i, cz = Z + j, s = this.shows[(cz & (SPAN - 1)) * SPAN + (cx & (SPAN - 1))]!, c = w.chunk(cx, cz);
      if (s.cx === cx && s.cz === cz && s.changes === (c?.changes ?? 0)) continue;
      const k = i * i + j * j;
      if (k < d) { d = k; best = [cx, cz]; }
    }
    if (!best) return;
    const [cx, cz] = best, c = w.chunk(cx, cz);
    Object.assign(this.shows[(cz & (SPAN - 1)) * SPAN + (cx & (SPAN - 1))]!, { cx, cz, changes: c?.changes ?? 0 });
    for (let z = cz * 32; z < cz * 32 + 32; z++) for (let x = cx * 32; x < cx * 32 + 32; x++) {
      const at = ((z & (MAP - 1)) * MAP + (x & (MAP - 1))) * 4, y = c ? Math.max(0, roofOf(w, x, z)) : 0, v = c ? w.get(x, y, z) : 0, id = v & 255;
      maps[at] = y;
      maps[at + 1] = 255 * (B.KIND[id] === 4 ? 0.88 : B.KIND[id] === 2 ? Math.min(1, solidBoxes((a, b, e) => w.get(a, b, e), x, y, z, v).reduce((h, b) => Math.max(h, b[4]), 0)) : 1);
    }
    this.mapsTex.needsUpdate = true;
  }
  /** Finds out where it snows, and where nothing falls at all. */
  private survey(eye: THREE.Vector3) {
    const t = this.world.terrain, X = Math.floor(eye.x / CELL), Z = Math.floor(eye.z / CELL), all = MAP * MAP;
    if (X !== this.hub[0] || Z !== this.hub[1]) { this.hub = [X, Z]; this.cursor = 0; }
    let left = SURVEY, news = false;
    for (; this.cursor < all && left > 0; this.cursor++) {
      const x = X + this.around[this.cursor * 2]!, z = Z + this.around[this.cursor * 2 + 1]!, at = (z & (MAP - 1)) * MAP + (x & (MAP - 1)), key = x * 1e6 + z;
      if (this.known[at] === key) continue;
      this.known[at] = key;
      const wx = (x + 0.5) * CELL, wz = (z + 0.5) * CELL;
      t.sample(wx, wz, this.column);
      const { biome } = this.column;
      this.maps[at * 4 + 2] = clamp(Math.round(this.climes.snowline(Math.floor(wx), Math.floor(wz), biome)), 0, 255);
      this.maps[at * 4 + 3] = arid(biome) ? 0 : 255;
      left--; news = true;
    }
    if (news) this.mapsTex.needsUpdate = true;
  }

  // ------------------------------------------------------------ every picture

  /** Before anything is drawn. `eye` is a place in the world. */
  update(dt: number, eye: THREE.Vector3) {
    const { closed, black } = this.heaven, falls = smoothstep(0.42, 1, closed), W = G.uWeather.value, land = G.uGround.value, { here } = this;
    W.set(closed, falls, black, 0.9 * closed + 1.5 * black);
    G.uWind.value.z = 1 + 0.25 * closed + 0.8 * black;
    if (G.uRealm.value) { this.soak = -1; land.set(0, 0, 0, land.w); here.rain = here.snow = 0; this.fall(dt, eye, 0, 0); this.flicker(dt, eye, 0, 0); return; } // nothing of that reaches the Nether or the End
    // whoever comes into a world where it has been raining for long finds it wet
    if (this.soak < 0) { this.soak = closed > 0.9 ? 1 : 0; this.white = closed > 0.9 ? 0.85 : 0; }
    this.soak = clamp(this.soak + (falls > 0 ? (falls * dt) / 40 : -dt / 150), 0, 1);
    this.white = clamp(this.white + (falls > 0 ? (falls * dt) / (this.frozen ? 18 : 170) : -dt / 340), 0, 1);
    land.set(smoothstep(0, 1, this.soak), this.white, falls > 0.02 ? 0.25 + 0.6 * falls : 0, land.w);
    if (closed > 0.05 || this.soak > 0 || this.white > 0) { this.roofing(eye); this.survey(eye); }
    const kind = falls > 0 ? this.climes.kind(eye.x, eye.y, eye.z, this.world.biomeAt(Math.floor(eye.x), Math.floor(eye.z))) : DRY;
    here.rain = damp(here.rain, kind === RAIN ? falls : 0, 1.2, dt); here.snow = damp(here.snow, kind === SNOW ? falls : 0, 1.2, dt);
    this.fall(dt, eye, falls, black);
    this.flicker(dt, eye, closed, black);
  }
  private fall(dt: number, eye: THREE.Vector3, falls: number, black: number) {
    if (dt > 0) { const k = 1 - Math.exp(-dt * 6), far = this.was.distanceTo(eye) > 24; if (far) this.rush.set(0, 0, 0); else for (const c of ['x', 'y', 'z'] as const) this.rush[c] += ((eye[c] - this.was[c]) / dt - this.rush[c]) * k; }
    this.was.copy(eye);
    // is there any of it around here at all?
    const seen = { rain: false, snow: false };
    if (falls > 0) for (let i = 0; i < 27; i++) { const x = eye.x + ((i % 3) - 1) * 32, y = eye.y + ((Math.floor(i / 3) % 3) - 1) * 20, z = eye.z + (Math.floor(i / 9) - 1) * 32, k = this.climes.kind(x, y, z, this.world.biomeAt(Math.floor(x), Math.floor(z))); if (k === RAIN) seen.rain = true; else if (k === SNOW) seen.snow = true; }
    const { x: wx, y: wz } = G.uWind.value, hidden = G.uSubmerged.value > 0.5;
    for (const { kind: q, geo, mat, mesh, drift } of this.falls) {
      mesh.visible = !hidden && (q.snow ? seen.snow : seen.rain) && !(q.lavish && this.spare);
      const blow = q.snow ? 0.7 + 2.6 * black : 1.1 + 3.2 * black, down = q.snow ? 1.35 + 0.8 * black : 9.4, box = q.box, move = (at: number, v: number, n: number) => (((at + v * dt) % n) + n) % n;
      drift.set(move(drift.x, wx * blow, box[0]), move(drift.y, -down, box[1]), move(drift.z, wz * blow, box[2]));
      // whoever is quick sees it come towards them
      (mat.uniforms.uSpeed!.value as THREE.Vector3).set(wx * blow - clamp(this.rush.x, -30, 30) * 0.7, -down - clamp(this.rush.y, -30, 30) * 0.7, wz * blow - clamp(this.rush.z, -30, 30) * 0.7);
      geo.instanceCount = Math.round(q.n * this.amount * (0.12 + 0.88 * falls) * (q.snow ? 1 : 0.8 + 0.35 * black));
    }
    const { geo, mat, mesh } = this.splashes;
    mesh.visible = !hidden && seen.rain && falls > 0.05;
    geo.instanceCount = Math.round(SPLASHES * this.amount * falls);
    mat.uniforms.uMuch!.value = falls;
  }

  // ------------------------------------------------------------ lightning

  private spark() { return shader('lightning', BOLT_VS, BOLT_FS, { ...this.on, uAt: { value: new THREE.Vector3() }, uGlow: { value: 0 } }, { depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor }); }
  /** A bolt comes down at a place. */
  strike(x: number, y: number, z: number, seed: number) {
    const look = this.spark(), mesh = new THREE.Mesh(boltGeometry(seed), look); // in a headset the mesh wears another one meanwhile
    mesh.frustumCulled = false;
    this.sky.add(mesh);
    const away = Math.hypot(x - this.was.x, y - this.was.y, z - this.was.z);
    this.bolts.push({ x, y, z, age: 0, bright: clamp(1.15 - away / 420, 0.4, 1), mesh, look, away: new THREE.Vector3(x - this.was.x, 130, z - this.was.z).normalize() });
    this.thunder?.(x, y, z, away, true);
  }
  /** Far off it lightens behind the clouds, on every screen for itself. */
  private flicker(dt: number, eye: THREE.Vector3, closed: number, black: number) {
    if (black > 0.6 && closed > 0.6 && (this.next -= dt) < 0) {
      const r = this.rng, a = r.range(0, 6.283), far = r.range(BEYOND, 2600);
      this.next = r.range(5, 17);
      this.bolts.push({ x: 0, y: 0, z: 0, age: 0, bright: lerp(0.5, 0.16, far / 2600), mesh: null, look: null, away: new THREE.Vector3(Math.cos(a), r.range(0.10, 0.45), Math.sin(a)).normalize() });
      this.thunder?.(eye.x + Math.cos(a) * 60, eye.y + 30, eye.z + Math.sin(a) * 60, far, false);
    }
    const F = G.uFlash.value, light = lerp(1.25, 0.26, G.uNight.value) * this.mild;
    F.w = 0;
    for (const b of this.bolts) { b.age += dt; const k = glare(b.age) * b.bright * light; if (k > F.w) F.set(b.away.x, b.away.y, b.away.z, k); }
    F.w *= 1 - 0.95 * G.uCave.value;
    for (let i = this.bolts.length - 1; i >= 0; i--) { const { age, mesh, look } = this.bolts[i]!; if (age < LASTS) continue; if (mesh) { this.sky.remove(mesh); mesh.geometry.dispose(); look?.dispose(); } this.bolts.splice(i, 1); }
  }

  /** On top of the finished picture. */
  draw(r: THREE.WebGLRenderer, origin: THREE.Vector3, w: number, h: number) {
    (this.on.uOut!.value as THREE.Vector2).set(w, h);
    r.setRenderTarget(null);
    for (const s of this.show(origin)) r.render(s, this.camera);
  }
  /** All that may ever be seen of it. */
  get scenes(): readonly THREE.Scene[] { return [this.sky, this.scene]; }
  /** What of that there is to see at this moment. */
  show(origin: THREE.Vector3): THREE.Scene[] {
    for (const { mesh, age, bright, x, y, z } of this.bolts) if (mesh) { const { uAt, uGlow } = (mesh.material as THREE.RawShaderMaterial).uniforms; (uAt!.value as THREE.Vector3).set(x - origin.x, y, z - origin.z); uGlow!.value = Math.min(1.3, glare(age) * (0.7 + bright)); }
    return [...(this.bolts.some((b) => b.mesh) && G.uSubmerged.value < 0.5 ? [this.sky] : []), ...(this.falls.some((f) => f.mesh.visible) ? [this.scene] : [])];
  }
}
