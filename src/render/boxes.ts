import * as THREE from 'three';
import { mat } from '../data/materials.ts';
import type { FrameInfo, Layer } from './engine.ts';
import type { PartLight } from './fur.ts';
import { shader, target } from './gfx.ts';
import { G } from './globals.ts';
import type { ItemBox } from './models.ts';
import type { Movers } from './movers.ts';
import { inMirror, inSight } from './planes.ts';
import type { CascadeView } from './shadows.ts';
import { SHADOW_VP, SHINE, SURFACE } from './terrain.ts';

const FLOATS = 40, ATTRS = ['aR0', 'aR1', 'aR2', 'aHalf', 'aUv', 'aTex', 'aColor', 'aAmb', 'aBounce', 'aForm'] as const;

/** Projection of things held in front of the camera. They keep their own field of view and a sliver of the depth range. */
export const VIEW_PROJ = { value: new THREE.Vector2(1, 1) };
export const VIEW_GLSL = /* glsl */ `
uniform vec2 uViewProjScale; uniform vec3 uRayF, uRayR, uRayU; uniform vec2 uJitter;
vec4 projectView(vec3 c) { return vec4(c.xy * uViewProjScale - uJitter * c.z, 0.1 * c.z - 0.045, -c.z); }
vec3 viewToWorld(vec3 d) { return normalize(uRayR) * d.x + normalize(uRayU) * d.y - uRayF * d.z; }`;

const VS = SURFACE + /* glsl */ `
in vec4 aR0, aR1, aR2; // box to render space (or view space for held things)
in vec4 aHalf;   // half extents in metres, rounding of the edges
in vec4 aUv;     // where the centre lies in the texture, repeats per block (negative: grain runs upwards)
in vec4 aTex;    // six layers in two numbers, glow, flash
in vec4 aColor;  // rgb, seed
in vec4 aAmb;    // sky, warm, cool, 1 = seen in mirrors only
in vec4 aBounce; // rgb, which moving thing it is
in vec4 aForm;   // how wide the top is along x and z, sheen, how much its sides curve + 64 * (1 + the way the grain runs)
#ifdef VIEW
${VIEW_GLSL}
#endif
#ifdef SHADOW
uniform mat4 uShadowVP;
#endif
#ifdef ICON
uniform mat4 uIcon;
#endif
out vec3 vLoc, vN, vT, vB, vCol, vAmb, vBounce; out vec2 vQ; flat out int vF, vL, vGlow; flat out vec4 vHalf, vUv, vForm; flat out vec3 vMisc;
const vec2 QUAD[6] = vec2[6](vec2(-1, -1), vec2(1, -1), vec2(1, 1), vec2(-1, -1), vec2(1, 1), vec2(-1, 1));
vec3 turn(vec3 d) { return vec3(dot(aR0.xyz, d), dot(aR1.xyz, d), dot(aR2.xyz, d)); }
void main() {
#if defined(VIEW)
#define ELSEWHERE uGlass > 0.5
#elif defined(SHADOW) || defined(ICON)
#define ELSEWHERE false
#else
#define ELSEWHERE aAmb.w > 0.5 && uGlass < 0.5
#endif
  if (ELSEWHERE) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }
  int f = gl_VertexID / 6; vec2 q = QUAD[gl_VertexID - f * 6]; vec3 p = (NRM[f] + TNG[f] * q.x + BTG[f] * q.y) * aHalf.xyz; vec2 lean = aHalf.xz * (1.0 - aForm.xy) / (2.0 * aHalf.y); p.xz *= mix(vec2(1.0), aForm.xy, p.y / aHalf.y * 0.5 + 0.5); vQ = q; vForm = aForm; vec4 h = vec4(p, 1.0); vec3 w = vec3(dot(aR0, h), dot(aR1, h), dot(aR2, h));
  float pack = f < 3 ? aTex.x : aTex.y; int k = f < 3 ? f : f - 3; vL = (int(pack + 0.5) >> (7 * k)) & 127; vF = f; vLoc = p; vHalf = aHalf; vUv = aUv; vCol = aColor.rgb; vAmb = aAmb.xyz; vBounce = aBounce.rgb; vGlow = int(aTex.z + 0.5); vMisc = vec3(aTex.w, aColor.a, aBounce.a);
  vN = turn(f < 2 ? normalize(NRM[f] + vec3(0.0, lean.x, 0.0)) : f > 3 ? normalize(NRM[f] + vec3(0.0, lean.y, 0.0)) : NRM[f]); vT = turn(TNG[f]); vB = turn(BTG[f]);
#if defined(VIEW)
  vN = viewToWorld(vN); vT = viewToWorld(vT); vB = viewToWorld(vB); gl_Position = projectView(w);
#elif defined(SHADOW)
  gl_Position = uShadowVP * vec4(w, 1.0); gl_Position.z = max(gl_Position.z, -gl_Position.w);
#elif defined(ICON)
  gl_Position = uIcon * vec4(w, 1.0);
#else
  gl_Position = uViewProj * vec4(w, 1.0);
#endif
}`;

const FS = SURFACE + SHINE + /* glsl */ `
in vec3 vLoc, vN, vT, vB, vCol, vAmb, vBounce; in vec2 vQ; flat in int vF, vL, vGlow; flat in vec4 vHalf, vUv, vForm; flat in vec3 vMisc;
#ifdef ICON
out vec4 o;
vec3 eyeward() { return vec3(0.0, 0.0, 1.0); }
#else
uniform vec3 uRayF, uRayR, uRayU;
vec3 eyeward() { vec2 q = gl_FragCoord.xy / uRes * 2.0 - 1.0; return -normalize(uRayF + uRayR * q.x + uRayU * q.y); }
layout(location = 0) out vec4 oAlbedo; layout(location = 1) out vec4 oNormal; layout(location = 2) out vec3 oLight; layout(location = 3) out float oPart;
#endif
void main() {
  vec3 T = TNG[vF], B = BTG[vF], c = vLoc + vUv.xyz; vec2 st = vec2(dot(c, T), dot(c, B)); int way = int(vForm.w / 64.0); float curve = vForm.w - float(way) * 64.0; bool turned = way > 0 ? abs(B[way - 1]) > 0.5 : vUv.w < 0.0 && vF != 2 && vF != 3; if (turned) st = st.yx; vec4 info = uLayer[vL]; vec2 uv = vec2(st.x, -st.y) * info.x * abs(vUv.w) + vec2(vMisc.y, vMisc.y * 1.7);
  vec4 A = texture(uMatA, vec3(uv, vL)), M = texture(uMatN, vec3(uv, vL)); vec3 alb = A.rgb; float rough = M.b, ao = M.a; vec2 nt = M.rg * 2.0 - 1.0; if (turned) nt = nt.yx; bool metal = info.w > 0.5; int cls = metal ? C_METAL : C_SOLID;
  if (vL == L_GRASS) { alb = turfTint(0.62, 0.55) * (0.35 + 0.9 * A.a) * mix(1.0, luma(alb) / 0.12, 0.5) * 1.25; rough = 0.85; }
  if (vL >= L_LEAF0 && vL <= L_CLOTH) cls = C_FOLIAGE; if (vL == L_SNOW) cls = C_SNOW; if (vL == L_ICE) rough *= 0.6;
  vec2 half2 = vec2(dot(abs(T), vHalf.xyz), dot(abs(B), vHalf.xyz)), l = vQ * half2, e = half2 - abs(l);
  if (vGlow == 6) { alb = texture(uPics, vec3(vQ.x * 0.5 + 0.5, 0.5 - vQ.y * 0.5, vCol.r)).rgb; nt *= 0.4; rough = 0.5; ao = 1.0; }
  else if (vL >= L_PAPER && vL <= L_KILIM) { vec3 orn = texture(uMatA, vec3(uv * 2.0, L_RUG)).rgb; alb = printed(vL, vGlow - 8, alb, vCol * 0.72, st, vL >= L_RUG ? min(e.x, e.y) * 1.6 : 9.0, vec2(orn.r, orn.b)) * (0.80 + 0.35 * A.a); }
  else finish(vL, vec4(vCol, vForm.z), A.a, alb, rough, nt, ao);
  float r = vHalf.w; vec2 k = sat(1.0 - e / max(r, 1e-4)); if (curve > 0.0 && vF != 2 && vF != 3) { nt.x += sin(vQ.x * curve * 0.01745); k.x = 0.0; } nt += sign(l) * k * k * 1.1; float wear = max(k.x, k.y); if (r > 0.05) wear = 0.0; alb *= 1.0 + wear * (metal ? 0.5 : 0.14);
  if (vGlow == 9) ao *= tufted(l * 4.0 + half2 * 4.0, nt);
  vec3 n = normalize(vN * max(sqrt(max(0.0, 1.0 - dot(nt, nt))), 0.25) + vT * nt.x + vB * nt.y);
  alb = mix(alb, vec3(1.0), max(vMisc.x, 0.0)); vec3 glow = vec3(0.0);
  if (vMisc.x < 0.0) { // enchanted: a slow violet light wanders over it
    float t = uTime * 0.55, s = dot(c, vec3(2.1, 1.7, -1.4)) + vnoise(c.xy * 5.0 + c.z * 3.0 + t * 0.4) * 1.1, w = pow(0.5 + 0.5 * sin(s * 3.2 - t * 3.0), 6.0) + 0.55 * pow(0.5 + 0.5 * sin(s * 2.1 + t * 2.1 + 1.7), 9.0);
    glow = mix(vec3(0.20, 0.07, 0.95), vec3(0.62, 0.20, 1.10), 0.5 + 0.5 * sin(s * 2.0 + t)) * (0.05 + w * 0.42) * -vMisc.x;
  }
  if (vGlow > 0) { float fl = 0.85 + 0.15 * sin(uTime * 11.0); vec2 m = l / max(half2, vec2(1e-4));
    if (vGlow == 1) { glow = burning(st, A.a, vF == 2 ? 1.0 : vF == 3 ? 0.0 : m.y * 0.5 + 0.5) * fl; alb *= 0.14; } else if (vGlow == 2) glow = FIRE * (0.35 + 5.0 * smoothstep(0.35, 0.8, A.a)) * fl; else if (vGlow == 3) glow = curve > 0.0 ? lampGlass(vec2(1.05 - 1.05 * abs(dot(n, eyeward())), 0.0), 0.5) : lampGlass(vF == 2 ? vec2(0.0) : m, A.a); else if (vGlow == 7) glow = alb * vec3(5.0, 2.9, 1.25) * (0.35 + 0.8 * exp(-3.0 * (m.y + 0.15) * (m.y + 0.15))); else if (vGlow == 5) { glow = alb * (1.6 + 1.1 * sin(uTime * 4.0 + vMisc.y * 6.3) * sin(uTime * 2.3 + vMisc.y * 9.0)) + vec3(0.05, 0.07, 0.0); alb *= 0.6; } else if (vGlow == 32) glow = starfield(st, vec3(0.0, 0.0, 1.0)); else if (vGlow == 33) glow = tears(st, A.a); else if (vGlow >= 16) glow = humming(alb, st, A.a, float(vGlow - 16) / 15.0);
    else if (vGlow == 4) { vec3 w = eyeward(); glow = inside(uv, vec2(-dot(w, vT), dot(w, vB)), info.x, dFdx(uv), dFdy(uv)); glow = glow * glow * 2.0 * vCol + alb * wear * 0.8; alb *= 0.45; } }
  if (vGlow == 0 && vL == L_THRUM) glow = humming(alb, st, A.a, 0.30); else if (vGlow == 0 && vL == L_GLOWSTONE) { float g = smoothstep(0.10, 0.62, luma(alb)); glow = alb * vec3(1.0, 0.82, 0.52) * (0.35 + 4.5 * g * g); }
#ifdef ICON
  // a small photo studio: warm key from the left, cool fill, bright rim
  vec3 V = vec3(0.0, 0.0, 1.0), L = normalize(vec3(-0.45, 0.75, 0.62)), H = normalize(L + V); float nl = sat(dot(n, L)), nh = sat(dot(n, H)), nv = sat(dot(n, V)), a = max(rough * rough, 0.03), d = nh * nh * (a * a - 1.0) + 1.0;
  if (cls == C_FOLIAGE) nl = sat(nl * 0.7 + 0.3); vec3 f0 = metal ? alb : vec3(0.04), sky = mix(vec3(0.34, 0.32, 0.30), vec3(0.86, 0.95, 1.12), n.y * 0.5 + 0.5); vec3 lit = (metal ? vec3(0.0) : alb) * (vec3(2.9, 2.72, 2.45) * nl + sky * 0.85 * ao) + f0 * (vec3(2.4) * min(a * a / (d * d) * 0.25, 9.0) * nl + (metal ? mix(vec3(0.10), vec3(1.02, 1.05, 1.12), smoothstep(-0.45, 0.85, n.y + n.x * -0.3)) : sky * 0.5) * (0.6 + 1.6 * pow(1.0 - nv, 3.0))) + min(glow, vec3(6.0));
  lit *= 0.86; lit = lit / (1.0 + luma(lit) * 0.36); lit = mix(vec3(luma(lit)), lit, 1.12); o = vec4(pow(sat(lit), vec3(1.0 / 2.15)), 1.0);
#else
#ifdef VIEW
  cls = metal ? C_VIEWMETAL : C_VIEW; oPart = 1.0;
#else
  oPart = vMisc.z / 255.0;
#endif
  vec3 li = (metal ? gleam(n, eyeward(), rough, vAmb.x, vBounce, vAmb.y, vAmb.z) : indirect(n, vAmb.x, vBounce, vAmb.y, vAmb.z)) * alb * ao + glow; oAlbedo = vec4(sqrt(sat(alb)), sat(vAmb.x * ao)); oNormal = packNR(n, rough, cls); oLight = li;
#endif
}`;

/** Unindexed cube, repeated per instance; the shader builds it from the vertex number. */
class Batch {
  data = new Float32Array(FLOATS * 128);
  n = 0;
  private buffer: THREE.InstancedInterleavedBuffer | null = null;
  readonly geo = new THREE.InstancedBufferGeometry();
  readonly mesh: THREE.Mesh;
  constructor(mat: THREE.Material, scene: THREE.Scene) {
    this.geo.setDrawRange(0, 36);
    this.mesh = new THREE.Mesh(this.geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }
  slot(): number {
    if ((this.n + 1) * FLOATS > this.data.length) { const d = new Float32Array(this.data.length * 2); d.set(this.data); this.data = d; this.buffer = null; }
    return this.n++ * FLOATS;
  }
  flush() {
    this.mesh.visible = this.n > 0;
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
  }
}

/** A box prepared for drawing: centre, half extents and packed looks. */
interface Ready { m: THREE.Matrix4; half: [number, number, number]; r: number; uv: [number, number, number, number]; t0: number; t1: number; glow: number; color: [number, number, number]; form: [number, number, number, number] }
const prepared = new WeakMap<ItemBox[], Ready[]>();
/** Sticks and handles are cut along one plank, so no joint shows. The scale fits a row of the texture. */
const GRAIN = new Map([[mat('pine_planks'), 1.4], [mat('birch_planks'), 1.0]]);
const euler = new THREE.Euler(), quat = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), tmp = new THREE.Matrix4();
export function prepare(boxes: ItemBox[]): Ready[] {
  let out = prepared.get(boxes);
  if (out) return out;
  out = boxes.map((b) => {
    const half = [0, 1, 2].map((i) => Math.max(0.0005, (b.to[i]! - b.from[i]!) / 32)) as [number, number, number], at = [0, 1, 2].map((i) => (b.to[i]! + b.from[i]!) / 32) as [number, number, number];
    const t = typeof b.tex === 'number' ? Array<number>(6).fill(b.tex) : b.tex, m = new THREE.Matrix4(), grain = half[1] > 1.6 * Math.max(half[0], half[2]) && half[0] < 0.08 ? GRAIN.get(t[0]!) : undefined;
    m.compose(new THREE.Vector3(...at), quat.setFromEuler(euler.set(b.rot?.[0] ?? 0, b.rot?.[1] ?? 0, b.rot?.[2] ?? 0, 'XYZ')), one);
    if (b.frame) { const f = b.frame; m.premultiply(tmp.set(f[0]!, f[1]!, f[2]!, f[3]! / 16, f[4]!, f[5]!, f[6]!, f[7]! / 16, f[8]!, f[9]!, f[10]!, f[11]! / 16, 0, 0, 0, 1)); }
    const cut = b.cut !== undefined, long = half[0] >= half[1] && half[0] >= half[2] ? 0 : half[1] >= half[2] ? 1 : 2, r = cut ? Math.min(Math.max(0.010, (b.soft ?? 0) * 0.0125), Math.min(...half) * 0.9) : Math.min(0.045, Math.min(...half) * 0.5);
    return {
      m, half, r, uv: cut ? [(b.cut! & 15) / 16, (b.cut! >> 4) / 16, ((b.cut! * 7) & 15) / 16, b.scale ?? 1] : grain ? [0.5, at[1], 0.5, -grain] : [...at, b.scale ?? 1], t0: t[0]! + t[1]! * 128 + t[2]! * 16384, t1: t[3]! + t[4]! * 128 + t[5]! * 16384, glow: b.glow ?? 0, color: b.color ?? [1, 1, 1],
      form: [b.taper?.[0] ?? 1, b.taper?.[1] ?? 1, b.sheen ?? 0, Math.min(60, b.curve ?? 0) + (cut && (b.cut !== 255 || b.grain !== undefined) ? 64 * (1 + (b.grain ?? long)) : 0)],
    };
  });
  prepared.set(boxes, out);
  return out;
}

/** Something in front of the camera, and from where that sees it. */
export interface Pose { readonly boxes: ItemBox[]; readonly view: THREE.Matrix4 }
export interface BoxLook { flash?: number; seed?: number; shadow?: boolean; /** Casts a shadow and is seen in mirrors, but not by the camera. */ hidden?: boolean; /** Its number, see movers.ts. */ part?: number }
const world = new THREE.Matrix4();

/** The room that some boxes take up together, in blocks, once they have been turned. */
export function extent(boxes: ItemBox[], turned?: THREE.Matrix4): THREE.Box3 {
  const all = new THREE.Box3(), m = new THREE.Matrix4(), p = new THREE.Vector3();
  for (const { m: own, half } of prepare(boxes)) {
    m.copy(own); if (turned) m.premultiply(turned);
    for (let i = 0; i < 8; i++) all.expandByPoint(p.set(i & 1 ? half[0]! : -half[0]!, i & 2 ? half[1]! : -half[1]!, i & 4 ? half[2]! : -half[2]!).applyMatrix4(m));
  }
  return all;
}

/** Draws loose boxes: items on the ground and in the hand, debris, falling blocks, arrows. */
export class BoxRenderer implements Layer {
  readonly gbuffer = new THREE.Scene();
  private readonly shadowScene = new THREE.Scene();
  readonly shadows = [this.shadowScene];
  private readonly near: Batch;
  private readonly held: Batch;
  private readonly casters: Batch;
  private frame!: FrameInfo;
  /** Called every frame to submit boxes. */
  collect: ((f: FrameInfo) => void)[] = [];
  readonly movers: Movers;

  constructor(movers: Movers) {
    this.movers = movers;
    this.gbuffer.matrixWorldAutoUpdate = this.shadowScene.matrixWorldAutoUpdate = false;
    this.near = new Batch(shader('loose boxes', VS, FS), this.gbuffer);
    const vm = shader('held boxes', VS, FS, { uViewProjScale: VIEW_PROJ });
    vm.defines = { VIEW: 1 };
    this.held = new Batch(vm, this.gbuffer);
    const sm = shader('box shadow', VS, 'void main() {}', { uShadowVP: SHADOW_VP }, { colorWrite: false, side: THREE.DoubleSide });
    sm.defines = { SHADOW: 1 };
    this.casters = new Batch(sm, this.shadowScene);
  }

  private write(b: Batch, m: THREE.Matrix4, q: Ready, l: PartLight, look: BoxLook, ox: number, oz: number, only = 0) {
    world.multiplyMatrices(m, q.m);
    const e = world.elements, i = b.slot(), d = b.data;
    d[i] = e[0]!; d[i + 1] = e[4]!; d[i + 2] = e[8]!; d[i + 3] = e[12]! - ox;
    d[i + 4] = e[1]!; d[i + 5] = e[5]!; d[i + 6] = e[9]!; d[i + 7] = e[13]!;
    d[i + 8] = e[2]!; d[i + 9] = e[6]!; d[i + 10] = e[10]!; d[i + 11] = e[14]! - oz;
    d[i + 12] = q.half[0]; d[i + 13] = q.half[1]; d[i + 14] = q.half[2]; d[i + 15] = q.r;
    d[i + 16] = q.uv[0]; d[i + 17] = q.uv[1]; d[i + 18] = q.uv[2]; d[i + 19] = q.uv[3];
    d[i + 20] = q.t0; d[i + 21] = q.t1; d[i + 22] = q.glow; d[i + 23] = look.flash ?? 0;
    d[i + 24] = q.color[0]; d[i + 25] = q.color[1]; d[i + 26] = q.color[2]; d[i + 27] = look.seed ?? 0;
    d[i + 28] = l.sky; d[i + 29] = l.warm; d[i + 30] = l.cool; d[i + 31] = only;
    d[i + 32] = l.r; d[i + 33] = l.g; d[i + 34] = l.b; d[i + 35] = look.part ?? 0;
    d[i + 36] = q.form[0]; d[i + 37] = q.form[1]; d[i + 38] = q.form[2]; d[i + 39] = q.form[3];
  }

  /** m maps block units (0..1 is one block) to the world. */
  add(m: THREE.Matrix4, boxes: ItemBox[], l: PartLight, look: BoxLook = {}) {
    const f = this.frame, o = f.origin, e = m.elements, x = e[12]! - o.x, y = e[13]!, z = e[14]! - o.z, r = 2 * Math.max(Math.hypot(e[0]!, e[1]!, e[2]!), Math.hypot(e[4]!, e[5]!, e[6]!), Math.hypot(e[8]!, e[9]!, e[10]!)), seen = (look.hidden ? inMirror : inSight)(f, x - r, y - r, z - r, x + r, y + r, z + r);
    for (const q of prepare(boxes)) {
      if (seen) this.write(this.near, m, q, l, look, o.x, o.z, look.hidden ? 1 : 0);
      if (look.shadow !== false) this.write(this.casters, m, q, l, look, o.x, o.z);
    }
  }
  /** m maps block units to view space: x right, y up, -z forward. */
  hold(m: THREE.Matrix4, boxes: ItemBox[], l: PartLight, look: BoxLook = {}) { for (const q of prepare(boxes)) this.write(this.held, m, q, l, look, 0, 0); }

  begin(f: FrameInfo) { this.frame = f; }
  /** There is a mirror in the picture, which may show what the camera does not see. */
  get mirrored() { return this.frame.mirrors.length > 0; }
  update(f: FrameInfo) {
    for (const c of this.collect) c(f);
    for (const b of [this.near, this.held, this.casters]) { b.flush(); b.n = 0; }
  }
  shadow(c: CascadeView): THREE.Scene | null { return c.index < 2 && this.casters.mesh.visible ? this.shadowScene : null; }

  /** The photo studio. It is kept, because setting it up again takes as long as half a dozen pictures. */
  private static studio: THREE.RawShaderMaterial | null = null;
  /** Photographs items onto one sheet, where each entry gets a square cell. */
  private static expose(r: THREE.WebGLRenderer, list: readonly Pose[], cell: number, cols: number): THREE.WebGLRenderTarget {
    const rows = Math.ceil(list.length / cols), w = cols * cell, h = rows * cell, rt = target(w, h, { type: THREE.UnsignedByteType, depth: true });
    const scene = new THREE.Scene(), look = (BoxRenderer.studio ??= shader('icons', VS, FS, { uIcon: { value: new THREE.Matrix4() } })), cam = new THREE.Camera(), dark: PartLight = { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 };
    look.defines = { ICON: 1 };
    const b = new Batch(look, scene), self = Object.create(BoxRenderer.prototype) as BoxRenderer, time = G.uTime.value;
    G.uTime.value = 0.3;
    r.setRenderTarget(rt);
    r.setClearColor(0, 0);
    r.clear(true, true, false);
    list.forEach((it, i) => {
      const x = (i % cols) * cell, y = h - (((i / cols) | 0) + 1) * cell;
      rt.viewport.set(x, y, cell, cell);
      rt.scissor.set(x, y, cell, cell);
      rt.scissorTest = true;
      r.setRenderTarget(rt);
      b.n = 0;
      for (const q of prepare(it.boxes)) self.write(b, it.view, q, dark, {}, 0, 0);
      b.flush();
      r.render(scene, cam);
    });
    G.uTime.value = time;
    b.geo.dispose();
    return rt;
  }
  /** Rows of RGBA, top first. */
  private static develop(px: Uint8Array, w: number, h: number): ImageData {
    const out = new ImageData(w, h);
    for (let y = 0; y < h; y++) out.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    return out;
  }
  static icons(r: THREE.WebGLRenderer, list: readonly Pose[], cell: number, cols: number): ImageData {
    const rt = BoxRenderer.expose(r, list, cell, cols), { width: w, height: h } = rt, px = new Uint8Array(w * h * 4);
    r.readRenderTargetPixels(rt, 0, 0, w, h, px);
    r.setRenderTarget(null);
    rt.dispose();
    return BoxRenderer.develop(px, w, h);
  }
  /** The same without waiting until the graphics chip has done everything that was asked of it before. What comes back is to be called again and again until it returns the sheet. */
  static iconsLater(r: THREE.WebGLRenderer, list: readonly Pose[], cell: number, cols: number): () => ImageData | null {
    const gl = r.getContext() as WebGL2RenderingContext, rt = BoxRenderer.expose(r, list, cell, cols), { width: w, height: h } = rt, film = gl.createBuffer(), { PIXEL_PACK_BUFFER: PACK } = gl;
    gl.bindBuffer(PACK, film);
    gl.bufferData(PACK, w * h * 4, gl.STREAM_READ);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    gl.bindBuffer(PACK, null);
    const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!;
    r.setRenderTarget(null);
    rt.dispose();
    return () => {
      if (gl.clientWaitSync(done, gl.SYNC_FLUSH_COMMANDS_BIT, 0) === gl.TIMEOUT_EXPIRED) return null;
      const px = new Uint8Array(w * h * 4);
      gl.bindBuffer(PACK, film);
      gl.getBufferSubData(PACK, 0, px);
      gl.bindBuffer(PACK, null);
      gl.deleteSync(done); gl.deleteBuffer(film);
      return BoxRenderer.develop(px, w, h);
    };
  }
}
