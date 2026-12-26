import * as THREE from 'three';
import { clamp, smoothstep } from '../core/math.ts';
import { PALETTE, SILVER } from '../data/palette.ts';
import { AT_HOME, PANEL } from '../world/blocks.ts';
import type { Atmosphere } from './atmosphere.ts';
import { Deferred } from './deferred.ts';
import type { Quality } from './engine.ts';
import { shader } from './gfx.ts';
import { PANES } from './movers.ts';
import type { Shadows } from './shadows.ts';
import { FAR, lens, sight, type Sight } from './sight.ts';
import { frustumPlanes, type WorldView } from './worldview.ts';

/** What is seen of the glass within its copper edge, in metres: width, height, where it begins above the ground, and how far it hangs behind the middle of the block. */
const EDGE = 0.35, W = (PANEL.x1 - PANEL.x0 - 2 * EDGE) / 16, H = (PANEL.y1 - PANEL.y0 - 2 * EDGE) / 16, FOOT = (PANEL.y0 + EDGE) / 16, BACK = PANEL.z / 16 - 0.5;
/** The way a mirror looks, by the first two bits of its state. */
const FACING = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;

const VS = /* glsl */ `
uniform vec3 uFoot, uAlong; uniform vec2 uSize; out vec2 vM; out vec3 vP;
const vec2 QUAD[6] = vec2[6](vec2(0, 0), vec2(1, 0), vec2(1, 1), vec2(0, 0), vec2(1, 1), vec2(0, 1));
void main() { vM = QUAD[gl_VertexID] * uSize; vP = uFoot + uAlong * vM.x + vec3(0.0, vM.y, 0.0); gl_Position = uViewProj * vec4(vP, 1.0); }`;

/** Silvered glass: the picture in it, a slanted rim that bends what one sees there, and the spots that old silver gets from its edges. */
const FS = /* glsl */ `
const vec3 SILVERED = vec3(${PALETTE[SILVER]!.slice(0, 3).join(', ')});
in vec2 vM; in vec3 vP; uniform sampler2D uPicture; uniform vec3 uAlong, uOut; uniform vec2 uSize; uniform vec4 uMap; uniform float uNo; uniform vec2 uShown;
layout(location = 0) out vec4 oAlbedo; layout(location = 1) out vec4 oNormal; layout(location = 2) out vec3 oLight; layout(location = 3) out float oPart;
void main() {
  vec3 v = vP - uCam; v -= 2.0 * dot(v, uOut) * uOut; vec2 uv = (vec2(-dot(v, uAlong), v.y) / dot(v, uOut) * uMap.xy + uMap.zw) * 0.5 + 0.5;
  vec2 e = min(vM, uSize - vM), way = step(uSize * 0.5, vM) * 2.0 - 1.0; const float RIM = 0.017; float px = max(fwidth(vM.y), 1e-4) * 0.7, x = smoothstep(RIM + px, RIM - px, e.x), y = smoothstep(RIM + px, RIM - px, e.y), rim = max(x, y);
  uv += vec2(way.x * x, -way.y * y) * vec2(0.085, 0.035);
  vec3 c = texture(uPicture, clamp(uv, vec2(0.002), vec2(0.998))).rgb; float l = luma(c);
  c = mix(c, vec3(l), 0.05) * vec3(0.905, 0.945, 0.925); c *= 1.0 + rim * 0.10; c += (l * 0.35 + 0.002) * smoothstep(px * 2.0 + 0.0016, 0.0, min(abs(e.x - RIM), abs(e.y - RIM)) + (1.0 - step(RIM - 0.002, min(e.x, e.y))));
  float d = min(e.x, e.y), spot = vnoise(vM * 61.0) * 0.55 + vnoise(vM * 173.0 + 7.0) * 0.45, tarnish = smoothstep(0.58, 0.86, spot + 0.16 * smoothstep(0.045, 0.0, d) - 0.30 * smoothstep(0.0, 0.11, d) + 0.10 * smoothstep(0.14, 0.02, e.x + e.y)); c *= mix(vec3(1.0), vec3(0.42, 0.38, 0.32), tarnish * 0.7);
  // at the end of its reach the picture gives way to plain silver, the way terrain.ts draws it
  bool plain = uShown.x < 1.0; oAlbedo = vec4(sqrt(SILVERED * (1.0 - uShown.x)), uShown.y); oNormal = packNR(uOut, plain ? 0.04 : 1.0, plain ? C_METAL : C_SOLID); oLight = c * uShown.x; oPart = uNo;
}`;

/** A mirror with a live picture in it. */
class Pane {
  /** From where the mirror looks into the world: from the eye's own place on the other side of the glass, straight ahead, and exactly through the glass. */
  readonly sight: Sight = sight();
  readonly mesh: THREE.Mesh;
  private readonly mat: THREE.RawShaderMaterial;
  readonly deferred: Deferred;
  /** Which mirror it is, empty when it is not in use. */
  key = '';
  readonly out = new THREE.Vector3();

  private readonly no: number;

  constructor(sky: Atmosphere, shadows: Shadows, wave: THREE.Texture, no: number) {
    this.no = no;
    this.deferred = new Deferred(sky, shadows, wave);
    this.mat = shader('mirror', VS, FS, { uPicture: { value: null }, uFoot: { value: new THREE.Vector3() }, uAlong: { value: new THREE.Vector3() }, uOut: { value: this.out }, uSize: { value: new THREE.Vector2(W, H) }, uMap: { value: new THREE.Vector4() }, uNo: { value: PANES[no]! / 255 }, uShown: { value: new THREE.Vector2(1, 1) } }, { side: THREE.DoubleSide });
    const g = new THREE.BufferGeometry();
    g.setDrawRange(0, 6);
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = this.mesh.matrixAutoUpdate = this.mesh.visible = false;
  }

  /** `at` is what there is to see of it, `foot` the lower left corner of the glass relative to the origin. */
  aim(at: Found, eye: THREE.Vector3, origin: THREE.Vector3, most: readonly [number, number], share: number, tremble: readonly [number, number]) {
    const s = this.sight, [nx, nz] = at.face, back = at.dist, need = [at.fine[0] * share, at.fine[1] * share] as const;
    // as sharp as the picture around it. The size only changes when it is far off, because new textures take a moment
    const fits = (i: 0 | 1) => { const have = i ? s.h : s.w, want = Math.min(most[i], need[i]); return this.key === at.key && want <= have * 1.02 && want >= have * 0.62 ? have : clamp(Math.ceil((want * 1.2) / 16) * 16, 32, Math.max(32, Math.ceil(most[i] / 16) * 16)); };
    s.w = fits(0); s.h = fits(1);
    this.key = at.key;
    this.out.set(nx, 0, nz);
    s.eye.set(eye.x - 2 * back * nx, eye.y, eye.z - 2 * back * nz);
    s.front.set(nx, 0, nz); s.right.set(-nz, 0, nx); s.up.set(0, 1, 0);
    // the part of the glass that is needed, as it lies in front of that eye
    const [u0, u1, v0, v1] = at.span, side = (at.x - s.eye.x) * -nz + (at.z - s.eye.z) * nx, low = at.y - eye.y;
    s.mid.set((side - ((u0 + u1) / 2 - 0.5) * W) / back, (low + ((v0 + v1) / 2) * H) / back);
    s.half.set(((u1 - u0) * W) / 2 / back, ((v1 - v0) * H) / 2 / back);
    s.near = back + 0.0015;
    s.shake.set((tremble[0] * 2) / s.w, (tremble[1] * 2) / s.h);
    frustumPlanes(lens(s, false, m).multiply(t.makeTranslation(origin.x - s.eye.x, origin.y - s.eye.y, origin.z - s.eye.z)), s.planes);
    const u = this.mat.uniforms, ahead = 0.0006 + at.away * 0.00012;
    (u.uFoot!.value as THREE.Vector3).set(at.x - origin.x - nz * (W / 2) + nx * ahead, at.y - origin.y, at.z - origin.z + nx * (W / 2) + nz * ahead);
    (u.uAlong!.value as THREE.Vector3).set(nz, 0, -nx);
    this.map(u.uMap!.value as THREE.Vector4);
    (u.uShown!.value as THREE.Vector2).set(at.shown, at.sky);
    this.mesh.visible = true;
    this.deferred.resize(s.w, s.h);
    u.uPicture!.value = this.deferred.scene.texture;
  }
  /** Everything the temporal filter needs to follow what is seen in it. */
  tell(u: Record<string, THREE.IUniform>, eye: THREE.Vector3) {
    const { no, sight: s, deferred: { gbuffer } } = this;
    u[no ? 'uGlassDepthB' : 'uGlassDepthA']!.value = gbuffer.depthTexture;
    u[no ? 'uGlassPartB' : 'uGlassPartA']!.value = gbuffer.textures[3];
    u.uGlassEye!.value[no].subVectors(s.eye, eye);
    u.uGlassOut!.value[no].copy(this.out);
    this.map(u.uGlassMap!.value[no]);
    u.uGlassNF!.value[no].set(1 / s.near, 1 / FAR);
  }
  /** Turns the slope of a ray into a place in the picture, -1 to 1. */
  map(to: THREE.Vector4) { const { mid, half, shake } = this.sight; return to.set(1 / half.x, 1 / half.y, shake.x - mid.x / half.x, shake.y - mid.y / half.y); }
}
const m = new THREE.Matrix4(), t = new THREE.Matrix4();

/** A mirror that the camera sees from the front. */
interface Found {
  key: string;
  /** The middle of the lower edge of its glass, and which way it looks. */
  x: number; y: number; z: number;
  face: readonly [number, number];
  /** How far the eye is in front of the glass, and from its middle. */
  dist: number;
  away: number;
  /** Share of the picture that it covers. */
  size: number;
  /** Pixels its whole width and height, or what of it is needed, would take up where it is closest. */
  fine: [number, number];
  /** Which part of the glass is needed, from the left and from below, 0 to 1. */
  span: [number, number, number, number];
  /** How much of its picture is left at this distance, and the daylight in front of it. */
  shown: number;
  sky: number;
}

/**
 * Mirrors show the world a second time. Of all in the picture the largest few get a live one, which is drawn from the
 * place the eye would have on the other side of the glass; the others are plain silver that catches the light of the sky.
 */
export class Mirrors {
  /** The glass, for the G-buffer. */
  readonly scene = new THREE.Scene();
  /** Those that are live in this picture. */
  readonly live: Pane[] = [];
  private readonly panes: Pane[] = [];
  private readonly make: (no: number) => Pane;
  /** How many may be live, how sharp they are compared with the picture around them, and from how far away. */
  private most = 2;
  private share = 1;
  private reach = 22;

  constructor(sky: Atmosphere, shadows: Shadows, wave: THREE.Texture) {
    this.scene.matrixWorldAutoUpdate = false;
    this.make = (no) => { const p = new Pane(sky, shadows, wave, no); this.scene.add(p.mesh); this.adopt(p); return p; };
  }
  private quality: Quality | null = null;
  setQuality(q: Quality) {
    this.quality = q;
    [this.most, this.share, this.reach] = q.mirrors;
    if (this.most && !this.panes.length) this.panes.push(this.make(0)); // before the first mirror comes into sight, see rehearsal.ts
    for (const p of this.panes) this.adopt(p);
  }
  private adopt({ deferred: { q } }: Pane) { const o = this.quality!; q.ao.value = o.ao; q.contact.value = Math.min(6, o.contact); q.taps.value = Math.min(12, o.taps); q.vol.value = 0; }

  /** Finds the mirrors in the picture and says from where they look into the world. `clear` leads from places relative to the origin to the picture, which is w by h pixels large. */
  look(view: WorldView, eye: THREE.Vector3, origin: THREE.Vector3, clear: THREE.Matrix4, w: number, h: number, tremble: readonly [number, number]) {
    const found: Found[] = [];
    if (this.most) for (const t of view.visible) if (t.level === 0) for (let i = 0; i < t.emitters.length; i += 4) {
      const k = t.emitters[i + 3]!;
      if (k < 128 || k >= AT_HOME) continue;
      const x = t.x + t.emitters[i]!, y = t.emitters[i + 1]!, z = t.z + t.emitters[i + 2]!, one = this.find(x, y, z, k & 3, eye, origin, clear, w, h);
      if (one) { one.sky = view.lightAt(x, y, z).sky / 15; found.push(one); }
    }
    const old = new Set(this.live.map((p) => p.key)), worth = (f: Found) => f.size * (old.has(f.key) ? 1.4 : 1);
    found.sort((a, b) => worth(b) - worth(a)).length = Math.min(found.length, this.most);
    for (const p of this.panes) p.mesh.visible = false;
    this.live.length = 0;
    // whoever had a picture keeps it
    const taken = new Map(found.map((f) => [f, this.panes.find((p) => p.key === f.key)] as const)), used = new Set(taken.values());
    for (const f of found) {
      let p = taken.get(f) ?? this.panes.find((q) => !used.has(q));
      if (!p) this.panes.push((p = this.make(this.panes.length)));
      used.add(p);
      p.aim(f, eye, origin, [w, h], this.share, tremble);
      this.live.push(p);
    }
  }

  private find(bx: number, by: number, bz: number, facing: number, eye: THREE.Vector3, origin: THREE.Vector3, clear: THREE.Matrix4, w: number, h: number): Found | null {
    const face = FACING[facing]!, [nx, nz] = face, x = bx + 0.5 + nx * BACK, y = by + FOOT, z = bz + 0.5 + nz * BACK, dist = (eye.x - x) * nx + (eye.z - z) * nz, away = Math.hypot(eye.x - x, eye.y - y - H / 2, eye.z - z);
    if (dist < 0.05 || away > this.reach) return null;
    // its corners in the picture: x, y, depth, and where on the glass they are
    const e = clear.elements, at = (u: number, v: number): Corner => { const X = x - origin.x + nz * (u - 0.5) * W, Y = y - origin.y + v * H, Z = z - origin.z - nx * (u - 0.5) * W, r = (k: number) => e[k]! * X + e[k + 4]! * Y + e[k + 8]! * Z + e[k + 12]!; return [r(0), r(1), r(3), u, v]; };
    const [a, b, c, d] = [at(0, 0), at(1, 0), at(1, 1), at(0, 1)] as const;
    let shape: Corner[] = [a, b, c, d];
    for (const inside of EDGES) shape = cut(shape, inside);
    if (shape.length < 3) return null;
    let size = 0, fx = 0, fy = 0, u0 = 1, u1 = 0, v0 = 1, v1 = 0;
    shape.forEach((p, i) => {
      const q = shape[(i + 1) % shape.length]!, [px, py, pw, u, v] = p;
      size += (px / pw) * (q[1] / q[2]) - (q[0] / q[2]) * (py / pw);
      // how many pixels there would be across the whole glass at this point of it
      const across = (o: Corner, to: Corner) => { const dx = to[0] - o[0], dy = to[1] - o[1], dw = to[2] - o[2]; return Math.hypot(((dx * pw - px * dw) / (pw * pw)) * w, ((dy * pw - py * dw) / (pw * pw)) * h) / 2; };
      fx = Math.max(fx, across(a, b)); fy = Math.max(fy, across(a, d));
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    });
    // from close up only the part that is in the picture is drawn, so that it stays sharp
    const span: Found['span'] = [0, 1, 0, 1];
    if (fx > w) { span[0] = Math.max(0, u0 - 0.01); span[1] = Math.min(1, u1 + 0.01); }
    if (fy > h) { span[2] = Math.max(0, v0 - 0.01); span[3] = Math.min(1, v1 + 0.01); }
    return { key: `${bx},${by},${bz}`, x, y, z, face, dist, away, size: Math.abs(size) / 8, fine: [fx * (span[1] - span[0]), fy * (span[3] - span[2])], span, shown: 1 - smoothstep(0.8, 1, away / this.reach), sky: 1 };
  }
}

type Corner = readonly [x: number, y: number, w: number, u: number, v: number];
/** How far inside the picture a corner is, for each of its edges. */
const EDGES: readonly ((c: Corner) => number)[] = [(c) => c[2] - 0.02, (c) => c[2] + c[0], (c) => c[2] - c[0], (c) => c[2] + c[1], (c) => c[2] - c[1]];
function cut(shape: Corner[], inside: (c: Corner) => number): Corner[] {
  const out: Corner[] = [];
  shape.forEach((p, i) => {
    const q = shape[(i + 1) % shape.length]!, a = inside(p), b = inside(q);
    if (a >= 0) out.push(p);
    if (a >= 0 !== b >= 0) { const k = a / (a - b); out.push([0, 1, 2, 3, 4].map((j) => p[j]! + (q[j]! - p[j]!) * k) as unknown as Corner); }
  });
  return out;
}
