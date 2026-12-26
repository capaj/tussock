import * as THREE from 'three';
import { CLOSE } from '../render/eyes.ts';
import { shader } from '../render/gfx.ts';

const QUAD = 'const vec2 QUAD[6] = vec2[6](vec2(-1, -1), vec2(1, -1), vec2(1, 1), vec2(-1, -1), vec2(1, 1), vec2(-1, 1));';
/** Faces the eyes, so many metres to each side of its middle. */
const SPOT_VS = CLOSE + /* glsl */ `
uniform vec4 uSpot; out vec2 vAt; ${QUAD}
void main() { vAt = QUAD[gl_VertexID]; vec3 way = normalize(uSpot.xyz), r = normalize(cross(way, abs(way.y) > 0.99 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0))); gl_Position = close(uSpot.xyz + (r * vAt.x + cross(r, way) * vAt.y) * uSpot.w); }`;
const BLEND = { transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
/** A bright shape with a dark edge around it, so that it is seen on snow as well as in a cave. `d`: how far outside of it. */
const EDGED = /* glsl */ `
vec4 edged(float d, vec3 hue, float a) { float w = max(fwidth(d), 1e-4), k = smoothstep(w, -w, d), dark = smoothstep(0.13, -0.02, d) * 0.55; return vec4(hue * k, max(k, dark)) * a; }`;
/** What the window has in its middle: a dot, and a ring that closes while the arm recovers from a blow. */
const MARK_FS = /* glsl */ `
in vec2 vAt; out vec4 o; uniform vec2 uState;` + EDGED + /* glsl */ `
void main() {
  float r = length(vAt), turn = atan(vAt.x, vAt.y) / 6.2831853; if (turn < 0.0) turn += 1.0;
  o = edged(r - 0.17, vec3(0.93, 0.90, 0.83), uState.x);
  if (uState.y < 1.0) { vec4 ring = edged(abs(r - 0.72) - 0.075, turn < uState.y ? vec3(0.93, 0.90, 0.83) : vec3(0.0), turn < uState.y ? 0.9 : 0.25); o = o * (1.0 - ring.a) + ring; }
}`;
const DOT_FS = /* glsl */ `
in vec2 vAt; out vec4 o; uniform vec2 uState;` + EDGED + 'void main() { o = edged(length(vAt) - mix(0.55, 0.38, uState.y), mix(vec3(0.93, 0.90, 0.83), vec3(0.94, 0.72, 0.52), uState.y), uState.x); }';
const LINE_VS = CLOSE + /* glsl */ `
uniform vec3 uFrom, uTo; out vec2 vAt; ${QUAD}
void main() { vec2 q = QUAD[gl_VertexID]; vAt = vec2(q.x, q.y * 0.5 + 0.5); vec3 p = mix(uFrom, uTo, vAt.y); gl_Position = close(p + normalize(cross(uTo - uFrom, p)) * q.x * 0.0022); }`;
const LINE_FS = /* glsl */ `
in vec2 vAt; out vec4 o; void main() { float a = 0.62 * smoothstep(0.0, 0.25, vAt.y) * smoothstep(1.0, 0.45, abs(vAt.x)); o = vec4(vec3(0.93, 0.90, 0.83) * a, a); }`;

const bare = new THREE.BufferGeometry();
bare.setAttribute('position', new THREE.BufferAttribute(new Float32Array(18), 3));
const part = (name: string, vs: string, fs: string, u: Record<string, THREE.IUniform>, order: number) => {
  const m = new THREE.Mesh(bare, shader(name, vs, fs, { ...u, uHeldAt: { value: new THREE.Vector3() } }, BLEND));
  m.frustumCulled = m.matrixAutoUpdate = m.visible = false;
  m.renderOrder = order;
  return m;
};

/** What shows whoever wears a headset where their hands point. All places are relative to the head, in the directions of the world. */
export class Marks {
  /** Where the hand would dig, build or strike. */
  readonly mark = part('mark in the world', SPOT_VS, MARK_FS, { uSpot: { value: new THREE.Vector4() }, uState: { value: new THREE.Vector2(1, 1) } }, -2);
  /** The line of each hand, and where that ends on a window. */
  readonly dots = [0, 1].map(() => part('dot on a window', SPOT_VS, DOT_FS, { uSpot: { value: new THREE.Vector4() }, uState: { value: new THREE.Vector2(1, 0) } }, 51));
  readonly lines = [0, 1].map(() => part('line of a hand', LINE_VS, LINE_FS, { uFrom: { value: new THREE.Vector3() }, uTo: { value: new THREE.Vector3() } }, 50));
  readonly all = [this.mark, ...this.lines, ...this.dots];
  private set(m: THREE.Mesh<THREE.BufferGeometry, THREE.RawShaderMaterial>, heldAt: THREE.IUniform) { m.visible = true; m.material.uniforms.uHeldAt = heldAt; m.material.uniformsNeedUpdate = true; return m.material.uniforms; }

  hide() { for (const m of this.all) m.visible = false; }
  /** `clear`: 0..1, how well it is seen. `ready`: 0..1, how far the arm has recovered. */
  aim(at: THREE.Vector3, clear: number, ready: number, heldAt: THREE.IUniform) {
    const u = this.set(this.mark, heldAt), far = at.length();
    (u.uSpot!.value as THREE.Vector4).set(at.x, at.y, at.z, 0.014 * far * (far < 2 ? 1 : 1 + 0.02 * (far - 2)));
    (u.uState!.value as THREE.Vector2).set(clear, ready);
  }
  /** `pressed`: null = the line ends in the air. */
  point(hand: 0 | 1, from: THREE.Vector3, to: THREE.Vector3, pressed: boolean | null, heldAt: THREE.IUniform) {
    const u = this.set(this.lines[hand]!, heldAt);
    (u.uFrom!.value as THREE.Vector3).copy(from); (u.uTo!.value as THREE.Vector3).copy(to);
    if (pressed === null) return;
    const v = this.set(this.dots[hand]!, heldAt);
    (v.uSpot!.value as THREE.Vector4).set(to.x, to.y, to.z, 0.008 * Math.max(0.6, to.length()));
    (v.uState!.value as THREE.Vector2).set(1, pressed ? 1 : 0);
  }
  dispose() { for (const m of this.all) { m.removeFromParent(); m.material.dispose(); } }
}
