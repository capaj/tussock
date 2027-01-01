import * as THREE from 'three';
import { G } from './globals.ts';
import { casting, frustumPlanes, type Watched } from './planes.ts';
import { SHADOW_VP } from './terrain.ts';

export const CASCADES = 4;

export interface CascadeView {
  index: number;
  center: THREE.Vector3;
  radius: number;
  dir: THREE.Vector3;
  /** Sets of planes relative to the origin, see planes.ts. What is within none of them casts no shadow in this map that anybody would see. */
  casters: Float64Array[];
}
/** As far beside the picture a shadow is still needed: in metres, because what is held in the hand gets its shadow from in front of the eye, and in texels of the map, because soft edges look around (see SHADOW_GLSL). */
const AROUND = 1.5, SOFT = 30;

/**
 * Four shadow maps in one atlas. The two near ones follow the player every frame;
 * the far ones are only redrawn when the light, the player or the world has moved enough.
 */
export class Shadows {
  atlas!: THREE.WebGLRenderTarget;
  size = 0;
  readonly radius = [11, 36, 125, 640];
  readonly vp = Array.from({ length: CASCADES }, () => new THREE.Matrix4());
  /** Depth range of each cascade in metres and metres per texel. */
  readonly info = Array.from({ length: CASCADES }, () => new THREE.Vector4());
  private readonly at = Array.from({ length: CASCADES }, () => new THREE.Vector3(1e9, 0, 0));
  private readonly lit = Array.from({ length: CASCADES }, () => new THREE.Vector3());
  private readonly origin = Array.from({ length: CASCADES }, () => new THREE.Vector3());
  private readonly base = Array.from({ length: CASCADES }, () => new THREE.Matrix4());
  private readonly age = [99, 99, 99, 999];
  readonly dirty = [true, true, true, true];
  /** The two nearest maps take turns instead of both being drawn every frame. */
  turns = false;
  private turn = 0;
  /** Shared by reference with every material that receives shadows. */
  readonly u = { uShadow: { value: null as THREE.Texture | null }, uShadowMat: { value: this.vp }, uShadowInfo: { value: this.info }, uShadowTexel: { value: 1 } };
  private readonly cam = new THREE.Camera();
  private readonly tmp = new THREE.Matrix4();

  constructor(size: number) { this.resize(size); }

  /** A comparison sampler and an ordinary depth reader cannot share a binding, even during shader warmup. */
  readonly compared = { value: null as THREE.DepthTexture | null };

  compare(on: boolean) { this.resize(this.size, on); }

  resize(size: number, compare = this.compared.value !== null) {
    if (size === this.size && compare === (this.compared.value !== null)) return;
    this.atlas?.depthTexture?.dispose();
    this.atlas?.dispose();
    this.size = size;
    const depth = new THREE.DepthTexture(size * 2, size * 2, THREE.UnsignedIntType);
    depth.minFilter = depth.magFilter = compare ? THREE.LinearFilter : THREE.NearestFilter;
    if (compare) {
      depth.compareFunction = THREE.LessEqualCompare;
      depth.needsUpdate = true; // also valid before the first sunny frame
    }
    this.atlas = new THREE.WebGLRenderTarget(size * 2, size * 2, { depthBuffer: true, depthTexture: depth, type: THREE.UnsignedByteType, format: THREE.RedFormat });
    this.u.uShadow.value = compare ? null : depth;
    this.compared.value = compare ? depth : null;
    this.u.uShadowTexel.value = 1 / (size * 2);
    this.dirty.fill(true);
    this.age.fill(999);
  }

  /**
   * Chooses which cascades to redraw this frame and renders them through the callback. `seen`: everything these shadows are looked at in, relative to the origin. Without it
   * the maps hold whatever is around.
   */
  update(r: THREE.WebGLRenderer, eye: THREE.Vector3, look: THREE.Vector3, originWorld: THREE.Vector3, seen: Watched | null, draw: (c: CascadeView, cam: THREE.Camera) => void) {
    const dir = G.uLightDir.value;
    let budget = 1;
    this.turn ^= 1;
    for (let i = 0; i < CASCADES; i++) {
      this.age[i]!++;
      const R = this.radius[i]!, ahead = i < 3 ? R * 0.62 : 0;
      const c = new THREE.Vector3(eye.x + look.x * ahead, eye.y + look.y * ahead * 0.4, eye.z + look.z * ahead);
      const world = c.clone().add(originWorld);
      const moved = world.distanceTo(this.at[i]!), turned = 1 - dir.dot(this.lit[i]!);
      const need = (i < 2 && !(this.turns && i === this.turn && moved < R * 0.2 && this.age[i]! < 4)) || this.dirty[i] || moved > R * (i === 2 ? 0.10 : 0.16) || turned > (i === 2 ? 2e-6 : 8e-6) * (i === 2 ? 1 : 1) || this.age[i]! > (i === 2 ? 30 : 240);
      const wait = i === 2 ? 3 : 20;
      if (need && (i < 2 || (budget > 0 && (this.age[i]! > wait || moved > R * 0.4)))) {
        if (i >= 2) budget--;
        this.fit(i, c, R, dir);
        this.at[i]!.copy(world);
        this.lit[i]!.copy(dir);
        this.origin[i]!.copy(originWorld);
        this.age[i] = 0;
        this.dirty[i] = false;
        const x = (i & 1) * this.size, y = (i >> 1) * this.size;
        this.atlas.viewport.set(x, y, this.size, this.size);
        this.atlas.scissor.set(x, y, this.size, this.size);
        this.atlas.scissorTest = true;
        r.setRenderTarget(this.atlas);
        r.clear(false, true, false);
        SHADOW_VP.value.copy(this.base[i]!);
        draw({ index: i, center: c, radius: R, dir: dir.clone(), casters: this.casters(i, i < 2 && !this.turns ? seen : null, dir) }, this.cam);
      }
      // keep the stored matrix valid when the floating origin moves
      const o = this.origin[i]!;
      this.vp[i]!.copy(this.base[i]!).multiply(this.tmp.makeTranslation(originWorld.x - o.x, originWorld.y - o.y, originWorld.z - o.z));
    }
  }

  /** What has to be drawn into the map that SHADOW_VP belongs to. If it will be used for longer than this moment, that is all it shows. */
  private casters(i: number, seen: Watched | null, dir: THREE.Vector3): Float64Array[] {
    const p = frustumPlanes(SHADOW_VP.value), beam = [...p.subarray(0, 16), ...p.subarray(20)]; // whatever is nearer to the sun than the map casts a shadow on it as well
    return seen ? [seen, ...seen.mirrors].map((s) => Float64Array.from([...beam, ...casting(s.planes, dir, Math.max(AROUND, SOFT * this.info[i]!.y))])) : [Float64Array.from(beam)];
  }

  private fit(i: number, c: THREE.Vector3, R: number, dir: THREE.Vector3) {
    const up = Math.abs(dir.y) > 0.98 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
    const back = i === 3 ? 700 : 260, view = new THREE.Matrix4().lookAt(dir, new THREE.Vector3(), up).invert();
    // snap to whole texels so edges do not crawl while walking
    const p = c.clone().applyMatrix4(view), texel = (R * 2) / this.size;
    p.x = Math.round(p.x / texel) * texel;
    p.y = Math.round(p.y / texel) * texel;
    view.premultiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
    const proj = new THREE.Matrix4().makeOrthographic(-R, R, R, -R, -back, back);
    this.base[i]!.multiplyMatrices(proj, view);
    this.info[i]!.set(back * 2, texel, R, i);
  }
}

/** Soft shadow of the drifting clouds. */
export const CLOUD_SHADOW = /* glsl */ `uniform sampler2D uShade; uniform vec2 uShadeOfs;
// soft shadow of the drifting clouds, projected along the light onto the landscape
float cloudShadow(vec3 p) { vec2 q = p.xz + uShadeOfs + uLightDir.xz / max(uLightDir.y, 0.16) * (430.0 - p.y); return mix(0.26, 1.0, textureLod(uShade, q / 4096.0 + 0.5, 0.0).r); }
`;

/** Percentage closer soft shadows with a contact hardening penumbra. */
export const SHADOW_GLSL = /* glsl */ `
uniform sampler2D uShadow; uniform mat4 uShadowMat[4]; uniform vec4 uShadowInfo[4]; uniform float uShadowTexel; uniform float uShadowTaps;
vec2 vogel(int i, float n, float a) { float r = sqrt((float(i) + 0.5) / n), t = float(i) * 2.39996323 + a; return r * vec2(cos(t), sin(t)); }
float shadowDepth(vec2 uv, int c) { vec2 lo = vec2(c & 1, c >> 1) * 0.5; return textureLod(uShadow, clamp(lo + uv * 0.5, lo + uShadowTexel * 1.5, lo + 0.5 - uShadowTexel * 1.5), 0.0).r; }
float shadowAt(vec3 p, vec3 n, vec2 rnd, float soft, out float fade) {
  fade = 1.0; int c = -1; vec3 q = vec3(0.0); float nl = dot(n, uLightDir);
  for (int i = 0; i < 4; i++) {
    float tx = uShadowInfo[i].y; vec3 o = p + n * tx * (1.2 + 2.2 * (1.0 - sat(nl))) + uLightDir * tx * 0.6; vec4 s = uShadowMat[i] * vec4(o, 1.0); q = s.xyz * 0.5 + 0.5;
    float m = max(abs(s.x), abs(s.y)); float jit = 0.955 - rnd.y * 0.05; if (m < jit && q.z < 1.0 && q.z > 0.0) { c = i; if (i == 3) fade = smoothstep(0.95, 0.8, m); break; }
  }
  if (c < 0) { fade = 0.0; return 1.0; }
  vec4 inf = uShadowInfo[c]; float range = inf.x, texel = inf.y, a = rnd.x * 6.2831853, uvPer = 0.5 / inf.z; // uv per metre
  float search = min(0.05 * soft * 14.0, 26.0 * texel) * uvPer, sum = 0.0, cnt = 0.0; int nb = uShadowTaps > 10.0 ? 8 : 5;
  for (int i = 0; i < nb; i++) { float d = shadowDepth(q.xy + vogel(i, float(nb), a) * search, c); if (d < q.z - 0.02 / range) { sum += d; cnt += 1.0; } }
  if (cnt < 0.5) return 1.0;
  float gap = (q.z - sum / cnt) * range, w = clamp(gap * 0.020 * soft, texel * 1.1, 26.0 * texel) * uvPer, lit = 0.0, bias = (texel * 0.35 + w / uvPer * 0.35) / range; int np = int(uShadowTaps);
  // from the rim inwards: light comes in there first. If something is in the way all around and at the rim as well, it is dark
  int dark = cnt > float(nb) - 0.5 ? np * 2 / 3 : -1;
  for (int i = np - 1; i >= 0; i--) { float d = shadowDepth(q.xy + vogel(i, float(np), a + 1.3) * w, c); lit += step(q.z - bias, d); if (i == dark && lit < 0.5) return 0.0; }
  return lit / float(np);
}
// cheap single lookup for volumetrics
float shadowHard(vec3 p) {
  for (int i = 1; i < 4; i++) { vec4 s = uShadowMat[i] * vec4(p, 1.0); if (max(abs(s.x), abs(s.y)) < 0.98) { vec3 q = s.xyz * 0.5 + 0.5; return step(q.z - uShadowInfo[i].y * 1.5 / uShadowInfo[i].x, shadowDepth(q.xy, i)); } }
  return 1.0;
}
` + CLOUD_SHADOW;
