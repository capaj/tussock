import * as THREE from 'three';
import { smoothstep } from '../core/math.ts';
import { solidBoxes } from '../game/physics.ts';
import * as B from '../world/blocks.ts';
import wasm from './coat.wasm?url';
import type { FrameInfo, Layer } from './engine.ts';
import type { PartLight } from './fur.ts';
import { shader } from './gfx.ts';
import { G } from './globals.ts';
import type { CascadeView } from './shadows.ts';
import { SHADOW_VP } from './terrain.ts';
import { inSight } from './worldview.ts';

/** What native/src/lib.rs exports for ropes. */
interface Solver { memory: WebAssembly.Memory; cords(): number; cord_input(s: number): number; cord_output(s: number): number; cord_noise(s: number): number; cord_advance(s: number, ropes: number): void }
/** Sizes shared with native/src/lib.rs and rope.rs. */
const SLOTS = 48, LINKS = 24, FREE = LINKS - 1, HEAD = 8, FACES = 24, RECORD = FACES + FREE * 8;
const ITERATIONS = 12, MID = (LINKS / 2) * 3;
/** Metres up to which ropes swing, and up to which they are seen. */
const REACH = 34, SEEN = 90;
/** The shortest time step, for ropes close by and for the others or many at once. */
const OFTEN = 1 / 75, SELDOM = 1 / 38;
/** Around every node the blocks this close are looked at. */
const NEAR = 0.4;
/** Metres up to which bands swing, how many times larger the solver gets to see them, for it knows ropes and not threads, and how many slots they leave to the ropes. */
const BANDS = 15, LARGER = 3, SPARE = 24;
/** With more bands than that they are simulated less often. */
const MANY = 9;
/** Seconds after which a band that was tight before swings freely. */
const EASE = 0.5;
/** How far a band slides at most, as a share of its length, and how far it gets off what it lies around, as a share of its radius. */
const SLIDES = 0.045, LIFTS = 0.25;
/** Pieces between two nodes. */
const SMOOTH = [3, 2, 1];

export type P3 = { x: number; y: number; z: number };
/** How a rope is made. */
export interface Twine {
  radius: number;
  /** 0 laid hemp, 1 a thin line. */
  look: 0 | 1;
  weight: number;
  /** Friction against the air and the ground, per second. */
  air: number;
  rub: number;
  bend: number;
}
export const HEMP: Twine = { radius: 0.021, look: 0, weight: 9.81, air: 0.9, rub: 9, bend: 0.4 };
/** What a collar is made of, as the solver sees it, and how much of the way its wearer goes it feels: all of it would blow it off a dog that runs. */
const COLLAR: Twine = { radius: 0.05, look: 0, weight: 14, air: 1.2, rub: 0, bend: 0.4 }, FELT = 0.3;
export const LINE: Twine = { radius: 0.0035, look: 1, weight: 3.2, air: 3.5, rub: 9, bend: 0.06 };

/** A rope that lies around something that moves. */
interface Band {
  /** Where it would be if it was tight, both ends included, and which way is out of what it lies around. */
  path: Float64Array; out: Float32Array;
  radius: number; hue: Hue; part: number; light: PartLight; dist: number;
  /** How far its middle was from there in the last picture, and how far it would have been if nothing held it. */
  swing: THREE.Vector3; pull: THREE.Vector3;
  /** Its length, its place in the solver or -1, and the seconds it has had that. */
  length: number; slot: number; age: number; seen: boolean;
  /** How far the free nodes were from their places on the path at the last step and at the one before, and where the middle of the path was. */
  off: Float32Array; was: Float32Array; mid: THREE.Vector3;
  due: number; step: number;
}
export type Hue = readonly [number, number, number];
interface Cord {
  slot: number;
  /** The free nodes at the last step and at the one before, and both ends at the last step, relative to the origin. */
  x: Float32Array; was: Float32Array; ends: Float64Array;
  ox: number; oy: number; oz: number;
  length: number;
  /** Seconds since the last step, and how long that one was. */
  due: number; step: number;
  unseen: number;
  fresh: boolean;
  /** What was asked for in this frame. */
  a: P3; b: P3; want: number; twine: Twine; dist: number; sky: number;
}
type World = { get(x: number, y: number, z: number): number; lightAt(x: number, y: number, z: number): { sky: number; block: number; warm?: number; cool?: number } };
const wrap = (v: number) => v - Math.floor(v / 4096) * 4096;

const FLOATS = 32, SIDES = 10, ATTRS = ['aP0', 'aP1', 'aN0', 'aN1', 'aT0', 'aT1', 'aAmb', 'aBounce'] as const;
const VS = /* glsl */ `
in vec4 aP0, aP1; // both ends of a piece in render space, and the radius there
in vec4 aN0, aN1; // a direction across the rope that does not twist, and how many metres along the rope this is
in vec4 aT0, aT1; // the direction of the rope; what it is made of, and from 2 on its colour; seed
in vec4 aAmb;     // sky, warm, cool, radius of the pattern
in vec4 aBounce;  // and what it moves with
uniform float uPix;
#ifdef SHADOW
uniform mat4 uShadowVP;
#endif
out vec3 vN, vT; out vec2 vAt; flat out vec4 vAmb; flat out vec3 vBounce; flat out vec2 vMade; flat out float vPart;
const vec2 QUAD[6] = vec2[6](vec2(0, 0), vec2(1, 0), vec2(1, 1), vec2(0, 0), vec2(1, 1), vec2(0, 1));
void main() {
  int side = gl_VertexID / 6; vec2 q = QUAD[gl_VertexID - side * 6]; float turn = (float(side) + q.x) / ${SIDES}.0, a = turn * 2.0 * PI;
  vec3 p = mix(aP0.xyz, aP1.xyz, q.y), t = normalize(mix(aT0.xyz, aT1.xyz, q.y)), n = mix(aN0.xyz, aN1.xyz, q.y); n = normalize(n - t * dot(n, t)); vec3 b = cross(t, n);
  float r = mix(aP0.w, aP1.w, q.y);
  vN = n * cos(a) + b * sin(a); vT = t; vAt = vec2(turn, mix(aN0.w, aN1.w, q.y)); vAmb = aAmb; vBounce = aBounce.rgb; vMade = vec2(aT0.w, aT1.w); vPart = aBounce.w;
#ifdef SHADOW
  gl_Position = uShadowVP * vec4(p + vN * r, 1.0); gl_Position.z = max(gl_Position.z, -gl_Position.w);
#else
  gl_Position = uViewProj * vec4(p + vN * max(r, uPix * 0.8 * distance(p, uCam)), 1.0); // never thinner than a pixel, or it would sparkle
#endif
}`;
const FS = /* glsl */ `
in vec3 vN, vT; in vec2 vAt; flat in vec4 vAmb; flat in vec3 vBounce; flat in vec2 vMade; flat in float vPart;
layout(location = 0) out vec4 oAlbedo; layout(location = 1) out vec4 oNormal; layout(location = 2) out vec3 oLight; layout(location = 3) out float oPart;
void main() {
  vec3 N = normalize(vN), T = normalize(vT), C = cross(T, N), n = N, alb = vec3(0.62, 0.60, 0.54); float ao = 1.0, rough = 0.45;
  if (abs(vMade.x - 1.0) > 0.5) { // three strands laid around each other; the yarns they are spun from run along the rope
    float R = vAmb.w, slant = 0.72, lay = 2.0 * PI * R / slant, across = (vAt.x + vAt.y / lay) * 3.0, u = fract(across) * 2.0 - 1.0, strand = floor(across);
    float fine = sat(1.6 - fwidth(across) * 2.6), yarn = vAt.x * 21.0 + vnoise(vec2(vAt.y * 9.0 + vMade.y * 31.0, strand * 3.7)) * 0.9, thin = sat(1.5 - fwidth(yarn) * 1.8);
    float round = sqrt(max(1.0 - u * u * 0.97, 0.0)), y = fract(yarn) * 2.0 - 1.0; vec3 G2 = normalize(C + T * slant);
    n = normalize(N * mix(1.0, round, fine) + G2 * u * 0.95 * fine + C * y * 0.42 * thin);
    float hair = vnoise(vec2(yarn * 3.0 + strand * 11.0, vAt.y * 55.0 + vMade.y * 17.0)), stain = vnoise(vec2(vAt.y * 3.1 + vMade.y * 90.0, 4.0));
    ao = mix(0.72, 0.24 + 0.76 * smoothstep(0.05, 0.75, round), fine) * mix(1.0, 0.80 + 0.20 * sqrt(max(1.0 - y * y, 0.0)), thin);
    alb = mix(vec3(0.33, 0.215, 0.098), vec3(0.62, 0.455, 0.245), 0.30 + 0.55 * mix(0.5, hair, thin) + 0.22 * (stain - 0.5)); alb *= mix(0.86, 0.72 + 0.34 * round, fine); rough = 0.88;
    if (vMade.x > 1.5) { vec3 dye = mod(floor((vMade.x - 2.0) / vec3(16384.0, 128.0, 1.0)), 128.0) / 127.0; alb = dye * dye * alb.g / 0.33; } // the hemp shows through as light and dark
  }
  vec3 li = indirect(n, vAmb.x, vBounce, vAmb.y, vAmb.z) * alb * ao; oAlbedo = vec4(sqrt(sat(alb)), sat(vAmb.x * ao)); oNormal = packNR(n, rough, C_SOLID); oLight = li; oPart = vPart / 255.0;
}`;

/** A colour as one number, for the shader. */
const dyed = (c: Hue): number => 2 + c.reduce((n, v) => n * 128 + Math.round(Math.sqrt(Math.min(1, Math.max(0, v))) * 127), 0);
/** Where the nodes of a rope of this length would hang if nothing moved. */
export function hang(a: P3, b: P3, length: number, out: Float32Array, ox = 0, oy = 0, oz = 0) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, sag = 0.43 * Math.sqrt(Math.max(0, length * length - dx * dx - dy * dy - dz * dz));
  for (let i = 0; i < FREE; i++) { const t = (i + 1) / LINKS; out[i * 3] = a.x - ox + dx * t; out[i * 3 + 1] = a.y - oy + dy * t - sag * 4 * t * (1 - t); out[i * 3 + 2] = a.z - oz + dz * t; }
}

/** A plane that keeps a node out of a block: how far away it is, its axis and side, and where it is. */
interface Wall { away: number; axis: number; side: number; at: number }
const walls: Wall[] = [];
/**
 * The two surfaces closest to a point, as planes that a rope of this radius stays in front of: normal and distance
 * from the origin. Fences let ropes through, and ropes float.
 */
export function facesNear(get: World['get'], x: number, y: number, z: number, r: number, out: Float32Array, at: number, ox: number, oy: number, oz: number) {
  walls.length = 0;
  const p = [x, y, z] as const;
  for (let Y = Math.floor(y - NEAR); Y <= Math.floor(y + NEAR); Y++) for (let Z = Math.floor(z - NEAR); Z <= Math.floor(z + NEAR); Z++) for (let X = Math.floor(x - NEAR); X <= Math.floor(x + NEAR); X++) {
    const v = get(X, Y, Z), id = v & 255;
    if (B.WET[id]) { if (!B.WET[get(X, Y + 1, Z) & 255] && X === Math.floor(x) && Z === Math.floor(z) && y > Y + 0.3) walls.push({ away: y - Y - 0.88, axis: 1, side: 1, at: Y + 0.88 - r * 0.8 }); continue; }
    if (!v || !B.SOLID[id] || B.FENCES.has(id)) continue;
    for (const b of solidBoxes(get, X, Y, Z, v)) {
      const lo = [X + b[0], Y + b[1], Z + b[2]], hi = [X + b[3], Y + Math.min(1, b[4]), Z + b[5]];
      let best: Wall | null = null;
      for (let axis = 0; axis < 3; axis++) for (const side of [1, -1]) {
        const plane = side > 0 ? hi[axis]! : lo[axis]!, away = (p[axis]! - plane) * side;
        if (best && away <= best.away) continue;
        // a surface that another block covers is none
        if (away < 0.3 && Math.abs(plane - Math.round(plane)) < 1e-4) { const d = [0, 0, 0]; d[axis] = side; const w = get(X + d[0]!, Y + d[1]!, Z + d[2]!) & 255; if (B.SOLID[w] && B.KIND[w] !== 2) continue; }
        best = { away, axis, side, at: plane };
      }
      if (best && best.away < NEAR && best.away > -0.8) walls.push(best);
    }
  }
  walls.sort((a, b) => a.away - b.away);
  const one = walls[0], two = one && walls.find((w) => w.axis !== one.axis || w.side !== one.side);
  [one, two].forEach((w, i) => {
    const k = at + i * 4;
    out[k] = out[k + 1] = out[k + 2] = 0; out[k + 3] = -1;
    if (!w) return;
    out[k + w.axis] = w.side;
    out[k + 3] = (w.at - [ox, oy, oz][w.axis]!) * w.side + r;
  });
}

const p0 = new THREE.Vector3(), t0 = new THREE.Vector3(), n0 = new THREE.Vector3(), t1 = new THREE.Vector3(), n1 = new THREE.Vector3(), tmp = new THREE.Vector3();

/**
 * Ropes, reins and fishing lines. A chain of nodes between two ends that go where they like is simulated by the same
 * neural solver as the fur (native/src/rope.rs), here between two pictures instead of in a worker, because an end has
 * to stay in the hand that holds it.
 */
export class Cords implements Layer {
  readonly gbuffer = new THREE.Scene();
  private readonly shadowScene = new THREE.Scene();
  readonly shadows = [this.shadowScene];
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly meshes: THREE.Mesh[] = [];
  private data = new Float32Array(FLOATS * 256);
  private n = 0;
  private buffer: THREE.InstancedInterleavedBuffer | null = null;
  private frame!: FrameInfo;
  private readonly cords = new Map<number, Cord>();
  private readonly bands = new Map<number, Band>();
  private readonly free = Array.from({ length: SLOTS }, (_, i) => SLOTS - 1 - i);
  private solver: Solver | null = null;
  private stage = 0;
  private readonly world: World;
  private readonly curve = new Float32Array((LINKS + 1) * 3);
  /** Called every frame to announce ropes. */
  collect: ((f: FrameInfo) => void)[] = [];
  /** Cost of the last frame, for the statistics. */
  readonly stats = { ropes: 0, ms: 0 };

  constructor(world: World) {
    this.world = world;
    this.geo.setDrawRange(0, SIDES * 6);
    const looks = shader('ropes', VS, FS), dark = shader('rope shadow', VS, 'void main() {}', { uShadowVP: SHADOW_VP }, { colorWrite: false, side: THREE.DoubleSide });
    dark.defines = { SHADOW: 1 };
    for (const [m, scene] of [[looks, this.gbuffer], [dark, this.shadowScene]] as const) {
      const mesh = new THREE.Mesh(this.geo, m);
      mesh.frustumCulled = mesh.matrixAutoUpdate = mesh.visible = false;
      scene.matrixWorldAutoUpdate = false;
      scene.add(mesh);
      this.meshes.push(mesh);
    }
    void this.load().catch((e) => console.warn('ropes hang still:', e));
  }
  private async load() {
    const { instance } = await WebAssembly.instantiate(await (await fetch(wasm)).arrayBuffer(), {}), s = instance.exports as unknown as Solver;
    this.stage = s.cords();
    const noise = (G.uNoise.value as THREE.DataTexture).image.data as Uint8Array;
    new Uint8Array(s.memory.buffer, s.cord_noise(this.stage), 65536).set(noise.subarray(0, 65536));
    this.solver = s;
  }

  /** Announces a rope that is there in this frame. `id` stays the same from frame to frame. */
  rope(id: number, a: P3, b: P3, length: number, twine: Twine) {
    const { eye } = this.frame, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, mz = (a.z + b.z) / 2, apart = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    const dist = Math.max(0, Math.hypot(mx - eye.x, my - eye.y, mz - eye.z) - apart / 2);
    if (dist > SEEN) return;
    let c = this.cords.get(id);
    if (!c) {
      const slot = this.free.pop();
      if (slot === undefined) return;
      c = { slot, x: new Float32Array(FREE * 3), was: new Float32Array(FREE * 3), ends: new Float64Array(6), ox: 0, oy: 0, oz: 0, length, due: 0, step: 1, unseen: 0, fresh: true, a, b, want: length, twine, dist, sky: 1 };
      this.cords.set(id, c);
    }
    c.a = a; c.b = b; c.want = length; c.twine = twine; c.dist = dist; c.unseen = -1;
  }
  /**
   * Announces a dyed rope that lies around something that moves, like a neck. `path` says for every node where it is in
   * the world while the rope is tight, and `out` which way is out there. It is `loose` times as long as the path, and
   * the more that lets it swing, the more it slides on what it lies around, but it neither gets into that nor off it.
   * Returns how far its middle was from the path in the last picture, and how far it would have been.
   */
  band(id: number, path: Float64Array, out: Float32Array, loose: number, radius: number, hue: Hue, part: number, light: PartLight): { swing: THREE.Vector3; pull: THREE.Vector3 } {
    const { eye } = this.frame, dist = Math.hypot(path[MID]! - eye.x, path[MID + 1]! - eye.y, path[MID + 2]! - eye.z);
    let b = this.bands.get(id);
    if (!b) this.bands.set(id, (b = { path, out, radius, hue, part, light, dist, swing: new THREE.Vector3(), pull: new THREE.Vector3(), length: 0, slot: -1, age: 0, seen: true, off: new Float32Array(FREE * 3), was: new Float32Array(FREE * 3), mid: new THREE.Vector3(), due: 0, step: 1 }));
    b.path = path; b.out = out; b.radius = radius; b.hue = hue; b.part = part; b.light = light; b.dist = dist; b.seen = true; b.length = 0;
    for (let i = 3; i <= LINKS * 3; i += 3) b.length += Math.hypot(path[i]! - path[i - 3]!, path[i + 1]! - path[i - 2]!, path[i + 2]! - path[i - 1]!) * loose;
    if (dist > BANDS) this.loosen(b);
    else if (b.slot < 0 && this.solver && this.free.length > SPARE) { b.slot = this.free.pop()!; b.age = b.due = 0; b.step = 1; b.off.fill(0); b.was.fill(0); }
    return b;
  }
  /** Lets go of its place in the solver. */
  private loosen(b: Band) { if (b.slot >= 0) this.free.push(b.slot); b.slot = -1; b.swing.set(0, 0, 0); b.pull.set(0, 0, 0); }
  /** Draws a rope along these points, which does not move by itself: knots and coils. */
  coil(points: readonly P3[], radius: number, light: PartLight, seed = 0, hue?: Hue, part = 0) {
    const f = this.frame, m = points[0]!;
    if (points.length < 2 || !inSight(f, m.x - f.origin.x - 1, m.y - 1, m.z - f.origin.z - 1, m.x - f.origin.x + 1, m.y + 1, m.z - f.origin.z + 1)) return;
    const c = new Float32Array(points.length * 3);
    points.forEach((p, i) => { c[i * 3] = p.x - f.origin.x; c[i * 3 + 1] = p.y; c[i * 3 + 2] = p.z - f.origin.z; });
    this.tube(c, points.length, 1, radius, hue ? dyed(hue) : 0, seed, () => light, part);
  }

  begin(f: FrameInfo) { this.frame = f; }
  update(f: FrameInfo) {
    const t = performance.now();
    for (const c of this.collect) c(f);
    for (const [id, c] of this.cords) {
      if (c.unseen < 0) { c.unseen = 0; c.due += f.dt; continue; }
      c.unseen += f.dt;
      this.cords.delete(id); this.free.push(c.slot);
    }
    for (const [id, b] of this.bands) {
      if (!b.seen) { this.loosen(b); this.bands.delete(id); }
      b.seen = false; b.due += f.dt; b.age += f.dt;
    }
    this.move(f.dt);
    for (const [id, c] of this.cords) this.draw(c, id);
    for (const [id, b] of this.bands) this.drape(b, id);
    this.flush();
    this.stats.ropes = this.cords.size + this.bands.size;
    this.stats.ms += (performance.now() - t - this.stats.ms) * 0.1;
  }
  shadow(c: CascadeView): THREE.Scene | null { return c.index < 2 && this.meshes[1]!.visible ? this.shadowScene : null; }

  // ------------------------------------------------------------ swinging

  /** Puts a rope to where it would hang by itself. */
  private rest(c: Cord) {
    c.ox = Math.floor((c.a.x + c.b.x) / 2); c.oy = Math.floor((c.a.y + c.b.y) / 2); c.oz = Math.floor((c.a.z + c.b.z) / 2);
    c.length = c.want;
    hang(c.a, c.b, c.length, c.x, c.ox, c.oy, c.oz);
    c.was.set(c.x);
    this.pin(c);
    c.due = 0; c.step = 1;
  }
  private pin(c: Cord) { const e = c.ends; e[0] = c.a.x - c.ox; e[1] = c.a.y - c.oy; e[2] = c.a.z - c.oz; e[3] = c.b.x - c.ox; e[4] = c.b.y - c.oy; e[5] = c.b.z - c.oz; }

  private move(dt: number) {
    const s = this.solver, get = (x: number, y: number, z: number) => this.world.get(x, y, z), near = [...this.cords.values()].filter((c) => c.dist < REACH).length, list: Cord[] = [], bands = [...this.bands.values()].filter((b) => b.slot >= 0);
    if (!s) { for (const c of this.cords.values()) this.rest(c); return; }
    const input = new Float32Array(s.memory.buffer, s.cord_input(this.stage), HEAD + RECORD * SLOTS), w = G.uWind.value;
    for (const c of this.cords.values()) {
      if (c.dist > REACH) { this.rest(c); c.fresh = true; continue; }
      if (c.fresh) this.rest(c);
      // somebody pays it out or takes it in
      const apart = Math.hypot(c.b.x - c.a.x, c.b.y - c.a.y, c.b.z - c.a.z), k = 1.6 * dt;
      c.length = Math.max(c.length + Math.max(-k, Math.min(k, c.want - c.length)), apart * 0.97);
      if (!c.fresh && c.due < (c.dist < 9 && near <= 8 ? OFTEN : SELDOM) - 0.0015) continue;
      const i = HEAD + list.length * RECORD, t = c.twine, mx = (c.a.x + c.b.x) / 2, my = (c.a.y + c.b.y) / 2, mz = (c.a.z + c.b.z) / 2, far = Math.max(Math.abs(mx - c.ox), Math.abs(my - c.oy), Math.abs(mz - c.oz)) > 6;
      const [ox, oy, oz] = far ? [Math.floor(mx), Math.floor(my), Math.floor(mz)] : [c.ox, c.oy, c.oz], sx = ox - c.ox, sy = oy - c.oy, sz = oz - c.oz;
      if (far) { for (let n = 0; n < FREE * 3; n += 3) { c.x[n]! -= sx; c.x[n + 1]! -= sy; c.x[n + 2]! -= sz; } c.ox = ox; c.oy = oy; c.oz = oz; }
      this.pin(c);
      c.sky = this.world.lightAt(Math.floor(mx), Math.floor(my), Math.floor(mz)).sky / 15;
      input[i] = c.slot; input[i + 1] = c.fresh ? 1 : 0; input[i + 2] = c.fresh ? 0 : c.due; input[i + 3] = c.length;
      input.set(c.ends, i + 4);
      input[i + 10] = sx; input[i + 11] = sy; input[i + 12] = sz;
      input[i + 13] = wrap(ox); input[i + 14] = oy; input[i + 15] = wrap(oz);
      input[i + 16] = t.weight; input[i + 17] = t.air; input[i + 18] = t.rub; input[i + 19] = t.bend; input[i + 20] = c.sky * c.sky;
      for (let n = 0; n < FREE; n++) facesNear(get, ox + c.x[n * 3]!, oy + c.x[n * 3 + 1]!, oz + c.x[n * 3 + 2]!, t.radius, input, i + FACES + n * 8, ox, oy, oz);
      c.step = c.fresh ? 1 : c.due; c.due = 0; c.fresh = false;
      list.push(c);
    }
    // what lies around something is seen from there, so that it only feels a part of the way that goes
    const lie = bands.filter((b) => {
      if (!this.sees(b)) return false;
      if (b.due > 0.3) b.age = b.due; // it was out of sight, and starts anew
      return b.age === b.due || b.due >= (b.dist < 6 && bands.length <= MANY ? OFTEN : SELDOM) - 0.0015;
    });
    lie.forEach((b, n) => {
      const i = HEAD + (list.length + n) * RECORD, { path: p, out: o } = b, fresh = b.age === b.due, mx = p[MID]!, my = p[MID + 1]!, mz = p[MID + 2]!, end = LINKS * 3, T = COLLAR, f = LARGER * (fresh ? 0 : FELT);
      input.fill(0, i, i + RECORD);
      input[i] = b.slot; input[i + 1] = fresh ? 1 : 0; input[i + 2] = fresh ? 0 : b.due; input[i + 3] = b.length * LARGER;
      input[i + 4] = (p[0]! - mx) * LARGER; input[i + 5] = (p[1]! - my) * LARGER; input[i + 6] = (p[2]! - mz) * LARGER;
      input[i + 7] = (p[end]! - mx) * LARGER; input[i + 8] = (p[end + 1]! - my) * LARGER; input[i + 9] = (p[end + 2]! - mz) * LARGER;
      input[i + 10] = (mx - b.mid.x) * f; input[i + 11] = (my - b.mid.y) * f; input[i + 12] = (mz - b.mid.z) * f;
      input[i + 13] = wrap(Math.floor(mx)); input[i + 14] = Math.floor(my); input[i + 15] = wrap(Math.floor(mz));
      input[i + 16] = T.weight; input[i + 17] = T.air; input[i + 18] = T.rub; input[i + 19] = T.bend;
      for (let k = 0; k < FREE; k++) {
        const j = k * 3 + 3, a = i + FACES + k * 8, nx = o[j]!, ny = o[j + 1]!, nz = o[j + 2]!;
        input[a] = nx; input[a + 1] = ny; input[a + 2] = nz; input[a + 3] = (nx * (p[j]! - mx) + ny * (p[j + 1]! - my) + nz * (p[j + 2]! - mz)) * LARGER; input[a + 7] = -1e3;
      }
      b.mid.set(mx, my, mz); b.step = fresh ? 1 : b.due; b.due = 0;
    });
    if (!list.length && !lie.length) return;
    input[0] = w.w; input[1] = w.x; input[2] = w.y; input[3] = w.z; input[4] = ITERATIONS;
    s.cord_advance(this.stage, list.length + lie.length);
    const out = new Float32Array(s.memory.buffer, s.cord_output(this.stage), SLOTS * FREE * 3);
    list.forEach((c, i) => { c.was.set(c.x); c.x.set(out.subarray(i * FREE * 3, (i + 1) * FREE * 3)); });
    lie.forEach((b, n) => {
      const at = (list.length + n) * FREE * 3;
      b.was.set(b.off);
      for (let j = 0; j < FREE * 3; j++) b.off[j] = out[at + j]! / LARGER - (b.path[j + 3]! - b.path[MID + (j % 3)]!);
    });
  }

  // ------------------------------------------------------------ drawing

  private draw(c: Cord, seed: number) {
    const f = this.frame, o = f.origin, p = this.curve, e = c.ends, dx = c.ox - o.x, dz = c.oz - o.z, ahead = Math.min(1, c.due / c.step) * 0.9;
    // between two steps the rope moves on as it did, and its ends stay where they belong
    const ax = c.a.x - c.ox - e[0]!, ay = c.a.y - c.oy - e[1]!, az = c.a.z - c.oz - e[2]!, bx = c.b.x - c.ox - e[3]!, by = c.b.y - c.oy - e[4]!, bz = c.b.z - c.oz - e[5]!;
    p[0] = c.a.x - o.x; p[1] = c.a.y; p[2] = c.a.z - o.z;
    p[LINKS * 3] = c.b.x - o.x; p[LINKS * 3 + 1] = c.b.y; p[LINKS * 3 + 2] = c.b.z - o.z;
    let x0 = Math.min(p[0]!, p[LINKS * 3]!), y0 = Math.min(p[1]!, p[LINKS * 3 + 1]!), z0 = Math.min(p[2]!, p[LINKS * 3 + 2]!), x1 = Math.max(p[0]!, p[LINKS * 3]!), y1 = Math.max(p[1]!, p[LINKS * 3 + 1]!), z1 = Math.max(p[2]!, p[LINKS * 3 + 2]!);
    for (let n = 0; n < FREE; n++) {
      const i = n * 3, t = (n + 1) / LINKS, k = ahead * 4 * t * (1 - t), go = (j: number) => c.x[i + j]! + (c.x[i + j]! - c.was[i + j]!) * k;
      const x = (p[i + 3] = go(0) + dx + ax * (1 - t) + bx * t), y = (p[i + 4] = go(1) + c.oy + ay * (1 - t) + by * t), z = (p[i + 5] = go(2) + dz + az * (1 - t) + bz * t);
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z); x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z);
    }
    if (!inSight(f, x0 - 1, y0 - 1, z0 - 1, x1 + 1, y1 + 1, z1 + 1)) return; // a metre more for its shadow
    const lights: PartLight[] = [], every = 4;
    for (let n = 0; n <= LINKS; n += every) lights.push(this.light(p[n * 3]! + o.x, p[n * 3 + 1]!, p[n * 3 + 2]! + o.z));
    this.tube(p, LINKS + 1, SMOOTH[c.dist < 9 ? 0 : c.dist < 24 ? 1 : 2]!, c.twine.radius, c.twine.look, (seed * 0.6180339) % 1, (at) => {
      const q = Math.min(at / every, lights.length - 1.001), i = Math.floor(q), k = q - i, a = lights[i]!, b = lights[i + 1]!;
      return { sky: a.sky + (b.sky - a.sky) * k, warm: a.warm + (b.warm - a.warm) * k, cool: a.cool + (b.cool - a.cool) * k, r: a.r + (b.r - a.r) * k, g: a.g + (b.g - a.g) * k, b: a.b + (b.b - a.b) * k };
    });
  }
  private sees({ path: p }: Band) { const { origin: o } = this.frame, x = p[MID]! - o.x, y = p[MID + 1]!, z = p[MID + 2]! - o.z; return inSight(this.frame, x - 1.5, y - 1.5, z - 1.5, x + 1.5, y + 1.5, z + 1.5); }
  /** Draws a band where it is by now: as far from its path as it was at the last step, or as it will be by the next. */
  private drape(b: Band, id: number) {
    const f = this.frame, o = f.origin, p = this.curve, { path, out, off, was } = b, every = b.dist < 9 ? 1 : b.dist < 24 ? 2 : 4;
    if (!this.sees(b)) return;
    // it settles before it may be seen to swing, and swings less the further away it is
    const w = b.slot < 0 ? 0 : smoothstep(EASE * 0.4, EASE, b.age) * (1 - smoothstep(BANDS * 0.75, BANDS, b.dist)), ahead = Math.min(1, b.due / b.step) * 0.9, most = b.length * SLIDES;
    let n = 0;
    for (let k = 0; k <= LINKS; k += every) {
      const i = k * 3, j = i - 3, free = w > 0 && k > 0 && k < LINKS;
      let x = 0, y = 0, z = 0;
      if (free) {
        const go = (a: number) => (off[j + a]! + (off[j + a]! - was[j + a]!) * ahead) * w;
        x = go(0); y = go(1); z = go(2);
        if (i === MID) b.pull.set(x, y, z);
        // it stays on the surface: a part of its thickness is all it ever gets off it
        const away = x * out[i]! + y * out[i + 1]! + z * out[i + 2]!, up = Math.max(0, Math.tanh(away / most)) * b.radius * LIFTS;
        x -= out[i]! * away; y -= out[i + 1]! * away; z -= out[i + 2]! * away;
        const far = Math.hypot(x, y, z) / most, k2 = far > 1e-3 ? Math.tanh(far) / far : 1;
        x = x * k2 + out[i]! * up; y = y * k2 + out[i + 1]! * up; z = z * k2 + out[i + 2]! * up;
      }
      if (i === MID) b.swing.set(x, y, z);
      p[n++] = path[i]! - o.x + x; p[n++] = path[i + 1]! + y; p[n++] = path[i + 2]! - o.z + z;
    }
    this.tube(p, n / 3, 1, b.radius, dyed(b.hue), Math.abs(id * 0.6180339) % 1, () => b.light, b.part);
  }
  /** The light at a place, for things as thin as this. */
  light(x: number, y: number, z: number): PartLight {
    const { sky, block, warm = block, cool = 0 } = this.world.lightAt(Math.floor(x), Math.floor(y + 0.2), Math.floor(z)), s = smoothstep(0, 1, sky / 15) * 0.6 + (sky / 15) * 0.4, b = Math.sqrt(0.21 * s);
    return { sky: s * 0.92, warm: warm / 15, cool: cool / 15, r: b * 0.92, g: b, b: b * 0.7 };
  }

  /** A smooth tube through points in render space. */
  private tube(p: Float32Array, count: number, parts: number, radius: number, look: number, seed: number, light: (at: number) => PartLight, no = 0) {
    const at = (i: number, j: number) => { // the ends go on straight
      if (i < 0) return 2 * p[j]! - p[3 + j]!;
      if (i >= count) return 2 * p[(count - 1) * 3 + j]! - p[(count - 2) * 3 + j]!;
      return p[i * 3 + j]!;
    };
    let along = 0, first = true;
    for (let i = 0; i < count - 1; i++) {
      const l = light(i);
      for (let part = first ? 0 : 1; part <= parts; part++) {
        const t = part / parts, u = 1 - t, q = [0, 0, 0], d = [0, 0, 0];
        for (let j = 0; j < 3; j++) { // Catmull and Rom
          const a = at(i - 1, j), b = at(i, j), c = at(i + 1, j), e = at(i + 2, j);
          q[j] = 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - e) * t * t + (3 * b - a - 3 * c + e) * t * t * t);
          d[j] = 0.5 * (c - a + 2 * (2 * a - 5 * b + 4 * c - e) * t + 3 * (3 * b - a - 3 * c + e) * t * t) + (c - b) * 1e-3 * u;
        }
        t1.set(d[0]!, d[1]!, d[2]!);
        if (t1.lengthSq() < 1e-12) t1.set(0, 1, 0); else t1.normalize();
        if (first) { n1.set(0.31, 0.2, 0.93).cross(t1); if (n1.lengthSq() < 1e-4) n1.set(1, 0, 0).cross(t1); n1.normalize(); }
        else { // turns with the rope, but never around it
          n1.copy(n0).addScaledVector(t1, -n0.dot(t1));
          if (n1.lengthSq() < 1e-6) n1.set(0.31, 0.2, 0.93).cross(t1);
          n1.normalize();
          const from = along;
          along += tmp.set(q[0]!, q[1]!, q[2]!).distanceTo(p0);
          this.piece(q, radius, look, seed, from, along, l, no);
        }
        first = false;
        p0.set(q[0]!, q[1]!, q[2]!); t0.copy(t1); n0.copy(n1);
      }
    }
  }
  private piece(q: number[], r: number, look: number, seed: number, s0: number, s1: number, l: PartLight, part: number) {
    if ((this.n + 1) * FLOATS > this.data.length) { const d = new Float32Array(this.data.length * 2); d.set(this.data); this.data = d; this.buffer = null; }
    const d = this.data, i = this.n++ * FLOATS;
    d[i] = p0.x; d[i + 1] = p0.y; d[i + 2] = p0.z; d[i + 3] = r;
    d[i + 4] = q[0]!; d[i + 5] = q[1]!; d[i + 6] = q[2]!; d[i + 7] = r;
    d[i + 8] = n0.x; d[i + 9] = n0.y; d[i + 10] = n0.z; d[i + 11] = s0;
    d[i + 12] = n1.x; d[i + 13] = n1.y; d[i + 14] = n1.z; d[i + 15] = s1;
    d[i + 16] = t0.x; d[i + 17] = t0.y; d[i + 18] = t0.z; d[i + 19] = look;
    d[i + 20] = t1.x; d[i + 21] = t1.y; d[i + 22] = t1.z; d[i + 23] = seed;
    d[i + 24] = l.sky; d[i + 25] = l.warm; d[i + 26] = l.cool; d[i + 27] = r;
    d[i + 28] = l.r; d[i + 29] = l.g; d[i + 30] = l.b; d[i + 31] = part;
  }
  private flush() {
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
