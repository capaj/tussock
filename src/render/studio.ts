import * as THREE from 'three';
import type { Look } from '../entity/look.ts';
import { Wanderer, still } from '../entity/wanderer.ts';
import type { FrameInfo } from './engine.ts';
import { FurRenderer, type PartLight } from './fur.ts';
import { Pass, target } from './gfx.ts';
import type { Movers } from './movers.ts';
import { frustumPlanes } from './planes.ts';
import type { Swatches } from './swatches.ts';

/** What a portrait shows of somebody. Lengths in metres. */
export interface Shot {
  look: Look;
  /** Height of the middle of the picture above the ground, how far to the side it is, and half the height it covers. */
  y: number;
  x?: number;
  half: number;
  /** Radians they are turned by: they look to the left of the picture when it is positive. */
  turn: number;
}

/** From how far away the pictures are taken, in half heights: a long lens, faces look best that way. */
const AWAY = 9;
/** Drawn this many times larger and scaled down, which smooths the edges. */
const FINER = 2;
/** The wind in the hair of whoever moves, 1 = as on a usual day outside. */
const BREEZE = 0.5;
const LIGHT: PartLight = { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 }, BARE = [null, null, null, null];
const NOBODY = { of: () => [], one: () => 0 } as unknown as Movers;

/** What is seen of somebody who moves: the height in the middle of the picture, half the height it covers where they stand, how far away the camera is and how much higher than that middle. In metres. */
export interface Scene { y: number; up: number; far: number; over: number }

/** What the lamp of the portraits (STUDIO in fur.ts) sees of somebody is their shadow: this many metres to every side of a point so far up in its picture. */
const SPAN = 1.3, RAISED = 0.75, SHADOW = 256;
const LAMP = new THREE.Matrix4().set(0.8439 / SPAN, 0, 0.5364 / SPAN, 0, 0.3288 / SPAN, 0.7903 / SPAN, -0.5173 / SPAN, -RAISED / SPAN, 0.265, -0.383, -0.417, 0.406, 0, 0, 0, 1);

/** Takes the little pictures of people from which a look is put together, with the same cloth and hair as in the world. */
export class Studio {
  private readonly renderer: THREE.WebGLRenderer;
  /** The camera, and the air, which does not move for a portrait. */
  private readonly u = { uStudio: { value: new THREE.Matrix4() }, uStudioEye: { value: new THREE.Vector3() }, uPix: { value: 0.001 }, uTime: { value: 0 }, uWind: { value: new THREE.Vector4(0.8, 0.6, 0, 0) }, uVivid: { value: 0 } };
  private readonly fur: FurRenderer;
  private readonly who = new Wanderer();
  private seen = this.who;
  private readonly act = { ...still(), shut: false };
  private readonly planes = new Float64Array(24);
  private readonly frame: FrameInfo;
  private readonly lens = new THREE.Camera();
  private readonly shrink = new Pass('portrait, scaled down', /* glsl */ `
uniform sampler2D uBig; in vec2 vUv; out vec4 o;
void main() { vec4 c = texture(uBig, vUv); o = vec4(c.rgb / max(c.a, 1e-3), c.a); }`, { uBig: { value: null } });
  private big: THREE.WebGLRenderTarget | null = null;
  private small: THREE.WebGLRenderTarget | null = null;
  private shadow: THREE.WebGLRenderTarget | null = null;
  /** `uSeen`: half of what the picture covers to the side and upwards, the height of its middle, and that of the camera. */
  private readonly ground = new Pass('the ground under somebody', /* glsl */ `
uniform sampler2D uShadow; uniform vec4 uSeen; uniform float uFar; in vec2 vUv; out vec4 o;
void main() {
  vec3 d = vec3((vUv * 2.0 - 1.0) * uSeen.xy + vec2(0.0, uSeen.z - uSeen.w), -uFar); o = vec4(0.0); if (d.y > -0.02) return;
  vec2 p = vec2(0.0, uFar) - d.xz * (uSeen.w / d.y), at = vec2(dot(p, vec2(0.8439, 0.5364)), dot(p, vec2(0.3288, -0.5173)) - ${RAISED}) / ${SPAN} * 0.5 + 0.5;
  float soft = 0.006 + 0.014 * max(dot(p, vec2(0.5364, -0.8439)), 0.0), fine = max(0.0, log2(soft * ${SHADOW}.0 * 0.7)), s = 0.0, near = exp(-dot(p, p) * 9.0); // softer the further it is from their feet
  for (int i = 0; i < 12; i++) { float a = float(i) * 2.39996; s += textureLod(uShadow, at + vec2(cos(a), sin(a)) * soft * sqrt((float(i) + 0.5) / 12.0), fine).a; }
  float a = 1.0 - (1.0 - 0.62 * s / 12.0) * (1.0 - 0.38 * near); o = vec4(vec3(0.035, 0.04, 0.075) * a, a);
}`, { uShadow: { value: null }, uSeen: { value: new THREE.Vector4() }, uFar: { value: 1 } });
  private ready: Promise<unknown> | null = null;

  /** `swatches`: where the materials of the game have not been loaded. */
  constructor(renderer: THREE.WebGLRenderer, swatches: Swatches | null = null) {
    this.renderer = renderer;
    this.fur = new FurRenderer(1, null, NOBODY, { ...this.u, ...swatches?.u });
    this.fur.layers = swatches?.layers ?? null;
    this.frame = { dt: 0, now: 0, eye: this.u.uStudioEye.value, origin: new THREE.Vector3(), look: new THREE.Vector3(0, 0, -1), planes: this.planes, view: null as unknown as FrameInfo['view'], renderer, mirrors: [] };
    this.fur.collect = () => this.seen.draw(this.fur, BARE, LIGHT, 0, false);
  }

  /** Gets the shaders ready without holding anything up. Pictures taken earlier would. */
  warm(): Promise<unknown> { return (this.ready ??= (this.set({ look: this.who.look, y: 1, half: 1, turn: 0 }, 1), this.renderer.compileAsync(this.fur.gbuffer, this.lens).catch(() => null))); }

  /** The camera stands `d` metres in front of the middle of the picture, which covers `w` and `h` metres to every side of that, and `over` metres higher. */
  private aim(x: number, y: number, d: number, w: number, h: number, over = 0) {
    const near = d - 1.4, far = d + 1.4, e = this.u.uStudioEye.value.set(x, y + over, d);
    this.u.uStudio.value.set(d / w, 0, 0, 0, 0, d / h, -over / h, 0, 0, 0, -(far + near) / (far - near), (-2 * far * near) / (far - near), 0, 0, -1, 0).multiply(new THREE.Matrix4().makeTranslation(-e.x, -e.y, -e.z));
    frustumPlanes(this.u.uStudio.value, this.planes);
  }
  private show(who: Wanderer) { this.seen = who; this.fur.begin(this.frame); this.fur.update(this.frame); }
  private set(s: Shot, aspect: number) {
    this.aim(s.x ?? 0, s.y, s.half * AWAY, s.half * aspect, s.half);
    this.u.uWind.value.z = this.u.uVivid.value = 0;
    if (s.look !== this.who.look) this.who.look = s.look;
    this.who.pose(0, 0, 0, s.turn, 0, this.act);
    this.show(this.who);
  }

  /** Changes the size of the renderer's canvas. */
  fit(w: number, h: number) { this.renderer.setSize(w, h, false); }
  /** Draws somebody who moves on the canvas of the renderer, which is `w` by `h` pixels large, and their shadow. Their feet are at 0, and there is some wind in their hair. */
  film(who: Wanderer, s: Scene, w: number, h: number, now: number) {
    const r = this.renderer, { uPix, uTime, uWind } = this.u, wide = (s.up * w) / h, high = s.y + s.over, low = s.up + s.over;
    this.aim(0, s.y, s.far, wide, s.up, s.over);
    uPix.value = (2 * s.up) / s.far / h;
    uTime.value = now;
    uWind.value.set(0.8, 0.6, BREEZE, now);
    this.u.uVivid.value = 1;
    this.show(who);
    const lies = (high / low - 1) * s.far < 3; // otherwise the ground only comes into the picture behind it
    if (lies) this.cast(r);
    r.setRenderTarget(null);
    r.clear(true, true, false);
    if (lies) { this.ground.u.uSeen!.value.set(wide, s.up, s.y, high); this.ground.u.uFar!.value = s.far; this.ground.render(r, null); }
    r.render(this.fur.gbuffer, this.lens);
  }
  /** Has the lamp look at whoever is shown. */
  private cast(r: THREE.WebGLRenderer) {
    if (!this.shadow) {
      this.shadow = target(SHADOW, SHADOW, { type: THREE.UnsignedByteType, depth: true, mips: true });
      this.shadow.texture.generateMipmaps = true;
      this.ground.u.uShadow!.value = this.shadow.texture;
    }
    const { uStudio } = this.u, camera = uStudio.value;
    uStudio.value = LAMP;
    r.setRenderTarget(this.shadow);
    r.clear(true, true, false);
    r.render(this.fur.gbuffer, this.lens);
    uStudio.value = camera;
  }

  /** One picture of `w` by `h` pixels. It is taken at once and arrives a moment later. */
  async take(s: Shot, w: number, h: number): Promise<ImageData> {
    const r = this.renderer, before = r.getRenderTarget();
    if (this.small?.width !== w || this.small.height !== h) {
      this.big?.dispose(); this.small?.dispose();
      this.big = target(w * FINER, h * FINER, { type: THREE.UnsignedByteType, depth: true });
      this.small = target(w, h, { type: THREE.UnsignedByteType });
    }
    this.u.uPix.value = 2 / AWAY / (h * FINER);
    this.set(s, w / h);
    r.setRenderTarget(this.big);
    r.clear(true, true, false);
    r.render(this.fur.gbuffer, this.lens);
    this.shrink.u.uBig!.value = this.big!.texture;
    this.shrink.render(r, this.small);
    const px = new Uint8Array(w * h * 4), waiting = r.readRenderTargetPixelsAsync(this.small!, 0, 0, w, h, px);
    r.setRenderTarget(before);
    await waiting;
    const out = new ImageData(w, h);
    for (let y = 0; y < h; y++) out.data.set(px.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    return out;
  }

  dispose() { this.fur.dispose(); this.big?.dispose(); this.small?.dispose(); this.shadow?.dispose(); this.shrink.mat.dispose(); this.ground.mat.dispose(); }
}
