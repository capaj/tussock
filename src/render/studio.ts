import * as THREE from 'three';
import type { Look } from '../entity/look.ts';
import { Wanderer, still } from '../entity/wanderer.ts';
import type { FrameInfo } from './engine.ts';
import { FurRenderer, type PartLight } from './fur.ts';
import { Pass, target } from './gfx.ts';
import type { Movers } from './movers.ts';
import { frustumPlanes } from './worldview.ts';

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
const LIGHT: PartLight = { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 }, BARE = [null, null, null, null];
const NOBODY = { of: () => [], one: () => 0 } as unknown as Movers;

/** Takes the little pictures of people from which a look is put together, with the same cloth and hair as in the world. */
export class Studio {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly u = { uStudio: { value: new THREE.Matrix4() }, uStudioEye: { value: new THREE.Vector3() }, uPix: { value: 0.001 } };
  private readonly fur: FurRenderer;
  private readonly who = new Wanderer();
  private readonly act = { ...still(), shut: false };
  private readonly planes = new Float64Array(24);
  private readonly frame: FrameInfo;
  private readonly lens = new THREE.Camera();
  private readonly shrink = new Pass('portrait, scaled down', /* glsl */ `
uniform sampler2D uBig; in vec2 vUv; out vec4 o;
void main() { vec4 c = texture(uBig, vUv); o = vec4(c.rgb / max(c.a, 1e-3), c.a); }`, { uBig: { value: null } });
  private big: THREE.WebGLRenderTarget | null = null;
  private small: THREE.WebGLRenderTarget | null = null;
  private ready: Promise<unknown> | null = null;

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    this.fur = new FurRenderer(1, null, NOBODY, this.u);
    this.frame = { dt: 0, now: 0, eye: this.u.uStudioEye.value, origin: new THREE.Vector3(), look: new THREE.Vector3(0, 0, -1), planes: this.planes, view: null as unknown as FrameInfo['view'], renderer, mirrors: [] };
    this.fur.collect = () => this.who.draw(this.fur, BARE, LIGHT, 0, false);
  }

  /** Gets the shaders ready without holding anything up. Pictures taken earlier would. */
  warm(): Promise<unknown> { return (this.ready ??= (this.set({ look: this.who.look, y: 1, half: 1, turn: 0 }, 1), this.renderer.compileAsync(this.fur.gbuffer, this.lens).catch(() => null))); }

  private set(s: Shot, aspect: number) {
    const d = s.half * AWAY, near = d - 1.4, far = d + 1.4, f = AWAY, e = this.u.uStudioEye.value.set(s.x ?? 0, s.y, d);
    this.u.uStudio.value.set(f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, -(far + near) / (far - near), (-2 * far * near) / (far - near), 0, 0, -1, 0).multiply(new THREE.Matrix4().makeTranslation(-e.x, -e.y, -e.z));
    frustumPlanes(this.u.uStudio.value, this.planes);
    if (s.look !== this.who.look) this.who.look = s.look;
    this.who.pose(0, 0, 0, s.turn, 0, this.act);
    this.fur.begin(this.frame);
    this.fur.update(this.frame);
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

  dispose() { this.fur.dispose(); this.big?.dispose(); this.small?.dispose(); this.shrink.mat.dispose(); }
}
