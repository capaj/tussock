import * as THREE from 'three';
import { CLOSE } from '../render/eyes.ts';
import { shader } from '../render/gfx.ts';

const VS = CLOSE + /* glsl */ `
uniform vec3 uAt, uWide, uTall; out vec2 vAt;
const vec2 QUAD[6] = vec2[6](vec2(-1, -1), vec2(1, -1), vec2(1, 1), vec2(-1, -1), vec2(1, 1), vec2(-1, 1));
void main() { vec2 q = QUAD[gl_VertexID]; vAt = q * 0.5 + 0.5; gl_Position = close(uAt + uWide * q.x + uTall * q.y); }`;
const FS = /* glsl */ `
in vec2 vAt; out vec4 o; uniform sampler2D uPicture; uniform vec2 uSize; uniform vec4 uLit, uAlso; uniform float uAlpha;
float lit(vec4 box) { if (box.z <= 0.0) return 0.0; vec2 q = abs(vec2(vAt.x, 1.0 - vAt.y) * uSize - box.xy - box.zw * 0.5) - box.zw * 0.5 + 6.0; return 0.16 * smoothstep(0.75, -0.75, length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 6.0); }
void main() { vec4 c = texture(uPicture, vAt); float k = max(lit(uLit), lit(uAlso)); o = (c * (1.0 - k) + k) * uAlpha; }`;

const bare = new THREE.BufferGeometry(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), O = new THREE.Vector3();
bare.setAttribute('position', new THREE.BufferAttribute(new Float32Array(18), 3));

/** A picture on a plane somewhere around whoever wears the headset. Whoever owns it paints it on its canvas. */
export class Panel {
  readonly canvas = document.createElement('canvas');
  readonly g: CanvasRenderingContext2D;
  /** Its middle, in metres, and how it is turned: it is looked at from its +z side. Both in the room of the player, whose floor has y = 0. */
  readonly at = new THREE.Vector3();
  readonly turn = new THREE.Quaternion();
  /** How wide it is, in metres. How tall follows from the canvas. */
  wide: number;
  shown = false;
  alpha = 1;
  /** A piece of it that is lit up because a hand points there: x, y, width and height in pixels of the canvas. Without a width there is none. */
  readonly lit = new THREE.Vector4();
  /** Another one, where the other hand points at the same time. */
  readonly also = new THREE.Vector4();
  /** Browsers may take a canvas away and give it back empty, for example after the computer has slept. Then it has to be painted anew. */
  lost: () => void = () => {};
  /** Place and size are told in the world and not in the room: a name above a head. */
  readonly afield: boolean;
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.RawShaderMaterial>;
  private readonly picture: THREE.CanvasTexture;

  /** Pixels of the canvas, and how wide that is in metres. What has a higher `order` is drawn later, and so over the others. */
  constructor(w: number, h: number, wide: number, order = 0, afield = false) {
    this.wide = wide; this.afield = afield;
    this.canvas.width = w; this.canvas.height = h;
    // never read back, so that it can stay with the graphics chip, where the way to the headset is short
    this.g = this.canvas.getContext('2d')!;
    this.canvas.addEventListener('contextrestored', () => { this.lost(); });
    const t = (this.picture = new THREE.CanvasTexture(this.canvas));
    t.colorSpace = THREE.NoColorSpace; t.premultiplyAlpha = true; t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = afield; t.minFilter = afield ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter; // letters far away lose their thin strokes otherwise
    this.mesh = new THREE.Mesh(bare, shader('panel', VS, FS, { uPicture: { value: t }, uSize: { value: new THREE.Vector2(w, h) }, uLit: { value: this.lit }, uAlso: { value: this.also }, uAlpha: { value: 1 }, uAt: { value: new THREE.Vector3() }, uWide: { value: new THREE.Vector3() }, uTall: { value: new THREE.Vector3() }, uHeldAt: { value: new THREE.Vector3() } }, {
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    this.mesh.frustumCulled = this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = order;
  }
  get w() { return this.canvas.width; }
  get h() { return this.canvas.height; }
  get tall() { return (this.wide * this.h) / this.w; }
  /** It has been painted on. */
  changed() { this.picture.needsUpdate = this.fresh = true; }
  private fresh = false;
  /** Hands the picture over to the graphics chip. That has to be done before it begins to draw for the headset: in between it would have to drop everything for it. */
  load(r: THREE.WebGLRenderer) { if (this.fresh && this.shown) { this.fresh = false; r.initTexture(this.picture); } }

  /** Stands it up there, facing a place at the same height or tipped by so much. `tip`: towards the ceiling, in radians. */
  face(x: number, y: number, z: number, to: THREE.Vector3, tip = 0) {
    this.at.set(x, y, z);
    this.turn.setFromAxisAngle(Y.set(0, 1, 0), Math.atan2(to.x - x, to.z - z)).multiply(TIP.setFromAxisAngle(X.set(1, 0, 0), -tip));
  }
  /** Where a line in the room meets it: in pixels of the canvas, and after how many metres. Null where it goes past, or comes from behind. */
  meet(from: THREE.Vector3, way: THREE.Vector3): { x: number; y: number; far: number } | null {
    const at = this.shown ? this.through(from, way) : null;
    return !at || at.x < 0 || at.y < 0 || at.x >= this.w || at.y >= this.h ? null : at;
  }
  /** The same as if it had no edges. */
  through(from: THREE.Vector3, way: THREE.Vector3): { x: number; y: number; far: number } | null {
    Z.set(0, 0, 1).applyQuaternion(this.turn);
    const against = way.dot(Z), far = O.subVectors(this.at, from).dot(Z) / against;
    if (against > -1e-4 || far < 0) return null;
    O.copy(from).addScaledVector(way, far).sub(this.at);
    return { x: (O.dot(X.set(1, 0, 0).applyQuaternion(this.turn)) / this.wide + 0.5) * this.w, y: (0.5 - O.dot(Y.set(0, 1, 0).applyQuaternion(this.turn)) / this.tall) * this.h, far };
  }

  /** For the next picture. `room`: from the room, or for what is afield from the world, to places as shaders with CLOSE want them. */
  place(room: THREE.Matrix4, heldAt: THREE.IUniform) {
    const { mesh, turn } = this, u = mesh.material.uniforms;
    mesh.visible = this.shown && this.alpha > 0.004;
    if (!mesh.visible) return;
    u.uHeldAt = heldAt;
    u.uAlpha!.value = this.alpha;
    (u.uAt!.value as THREE.Vector3).copy(this.at).applyMatrix4(room);
    (u.uWide!.value as THREE.Vector3).set(this.wide / 2, 0, 0).applyQuaternion(turn).transformDirection(room).multiplyScalar(this.wide / 2);
    (u.uTall!.value as THREE.Vector3).set(0, this.tall / 2, 0).applyQuaternion(turn).transformDirection(room).multiplyScalar(this.tall / 2);
    mesh.material.uniformsNeedUpdate = true;
  }
  dispose() { this.picture.dispose(); this.mesh.material.dispose(); this.mesh.removeFromParent(); this.canvas.width = this.canvas.height = 0; }
}
const TIP = new THREE.Quaternion();

/** What a finger on a button of a controller means on a window: a click, a click with the other mouse button, or one with the wheel. */
export type Press = 'left' | 'right' | 'middle';
/** Something that can be pointed at and pressed. Places are in pixels of its canvas. */
export interface Target {
  readonly panel: Panel;
  /** It has a pointer for each hand, so that both can do something there at once. Everything else has only one, like the mouse of a page. */
  readonly two?: boolean;
  /** The line of a hand rests on it there, or not any more. `hand`: 0 = the one that digs. */
  point(at: { readonly x: number; readonly y: number } | null, hand: 0 | 1): void;
  /** A button goes down there, or up again. `across`: as if Shift were held on a keyboard. */
  press(which: Press, down: boolean, across: boolean, hand: 0 | 1): void;
  /** The stick is pushed: pixels to scroll down. */
  scroll(by: number): void;
}
