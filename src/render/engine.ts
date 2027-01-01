import * as THREE from 'three';
import type { World } from '../world/world.ts';
import { Atmosphere } from './atmosphere.ts';
import { BoxRenderer } from './boxes.ts';
import { Deferred } from './deferred.ts';
import { G } from './globals.ts';
import { GpuTimer, scrap } from './gfx.ts';
import { Post } from './post.ts';
import { CASCADES, Shadows, type CascadeView } from './shadows.ts';
import { loadMaterials, loadPictures, loadShared } from './textures.ts';
import { Vegetation } from './detail.ts';
import { Effects } from './effects.ts';
import { Coats } from './coats.ts';
import { Cords } from './cords.ts';
import type { Eyes } from './eyes.ts';
import type { ItemBox } from './models.ts';
import { FurRenderer, type Skin } from './fur.ts';
import { Mirrors } from './mirrors.ts';
import { painter } from './painter.ts';
import { Rehearsal, acts } from './rehearsal.ts';
import { FAR, lens, sight, type Sight } from './sight.ts';
import { Wings } from './wings.ts';
import { bindFluid, fluidMaterial } from './water.ts';
import { Downpour } from './weather.ts';
import { WorldView, frustumPlanes } from './worldview.ts';

export interface View { pos: THREE.Vector3; yaw: number; pitch: number; roll: number; fov: number; /** Where in the picture that is what the camera points at, from -1 on the left to 1 on the right. */ shift: number }

/** A moving VR tool can meet these models while their bones are posed for this frame. */
export interface Contact {
  body(who: object, at: THREE.Matrix4, skin: Skin): void;
  item(who: object, at: THREE.Matrix4, boxes: ItemBox[]): void;
}
export interface FrameInfo { contact?: Contact; dt: number; now: number; eye: THREE.Vector3; origin: THREE.Vector3; look: THREE.Vector3; planes: Float64Array; view: WorldView; renderer: THREE.WebGLRenderer; /** What the mirrors in the picture show. */ mirrors: readonly Sight[] }

/** Something that draws itself into the G-buffer, the shadow maps or the transparent pass. */
export interface Layer {
  /** Called on every layer before any of them collects what to draw. */
  begin?(f: FrameInfo): void;
  update?(f: FrameInfo): void;
  gbuffer?: THREE.Scene;
  shadow?(c: CascadeView, f: FrameInfo): THREE.Scene | null;
  /** All that `shadow` may ever hand out. */
  shadows?: readonly THREE.Scene[];
  forward?: THREE.Scene;
  /** The world is about to be drawn once more the way a mirror sees it, or, without a view, by the camera itself. */
  glass?(f: FrameInfo | null): void;
}

export interface Quality {
  /** Internal resolution relative to the output. */
  scale: number;
  textures: number;
  shadowSize: number;
  near: number;
  far: number;
  ao: number;
  contact: number;
  taps: number;
  vol: number;
  /** Density multiplier for grass, leaves and fur. */
  detail: number;
  parallax: boolean;
  reflections: number;
  /** Size of the finished picture relative to the window. */
  out: number;
  /** Most pixels, in millions, of the internal and the finished picture; very fine screens stay smooth this way. */
  most: [number, number];
  /** Mirrors that show a live picture at a time, how sharp it is compared with what is around it, and from how many metres away it is seen. */
  mirrors: readonly [number, number, number];
  /** For weak chips: near shadows take turns, small plants cast none far away, the sky refreshes at leisure. */
  thrift: boolean;
  /** For a headset, whose chip is that of a phone and has to draw everything twice: whatever is small is made of less and ends sooner. */
  worn?: boolean;
  /** And if nothing else draws than that chip, or one as weak: coats of fur are lit at their corners, see leanfur.ts. */
  frugal?: boolean;
}

export const PRESETS: Record<'lowest' | 'low' | 'medium' | 'high' | 'ultra', Quality> = {
  lowest: { scale: 0.62, textures: 256, shadowSize: 768, near: 48, far: 560, ao: 1, contact: 0, taps: 4, vol: 0, detail: 0.12, parallax: false, reflections: 6, out: 0.7, most: [0.45, 1.3], mirrors: [1, 0.7, 8], thrift: true },
  low: { scale: 0.7, textures: 512, shadowSize: 1024, near: 64, far: 800, ao: 2, contact: 0, taps: 5, vol: 0, detail: 0.22, parallax: false, reflections: 10, out: 0.75, most: [0.9, 1.8], mirrors: [1, 0.8, 10], thrift: true },
  medium: { scale: 0.75, textures: 512, shadowSize: 1536, near: 112, far: 1300, ao: 2, contact: 6, taps: 8, vol: 8, detail: 0.6, parallax: false, reflections: 18, out: 1, most: [1.9, 3.7], mirrors: [1, 1, 16], thrift: false },
  high: { scale: 1, textures: 1024, shadowSize: 2048, near: 144, far: 1700, ao: 3, contact: 9, taps: 12, vol: 12, detail: 1, parallax: true, reflections: 28, out: 1, most: [3.7, 8.3], mirrors: [2, 1, 22], thrift: false },
  ultra: { scale: 1, textures: 1024, shadowSize: 3072, near: 176, far: 2200, ao: 4, contact: 14, taps: 18, vol: 18, detail: 1.35, parallax: true, reflections: 40, out: 1, most: [8.3, 14.8], mirrors: [2, 1, 28], thrift: false },
};

/**
 * What a headset can do that has the chip of a phone and 14 milliseconds for two pictures, see eyes.ts. It counts triangles rather than points: about a million and a bit in all
 * of a picture.
 */
export const WORN: Quality = { ...PRESETS.lowest, shadowSize: 1024, near: 44, far: 480, detail: 0.1, mirrors: [0, 0.5, 1], worn: true, frugal: true };
/** The same with a graphics card of a big computer behind it. */
export const WIRED: Quality = { ...WORN, shadowSize: 2048, near: 96, far: 1000, detail: 0.3, frugal: false };

/** For pictures that are not shaken. */
const CALM = [0, 0] as const;

const halton = (i: number, b: number) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly gl: WebGL2RenderingContext;
  readonly timer: GpuTimer;
  sky!: Atmosphere;
  shadows!: Shadows;
  deferred!: Deferred;
  post!: Post;
  view!: WorldView;
  wave!: THREE.Texture;
  vegetation!: Vegetation;
  fur!: FurRenderer;
  coats!: Coats;
  cords!: Cords;
  wings!: Wings;
  boxes!: BoxRenderer;
  fx!: Effects;
  mirrors!: Mirrors;
  downpour!: Downpour;
  fluid!: THREE.RawShaderMaterial;
  quality: Quality;
  readonly layers: Layer[] = [];
  readonly cam: View = { pos: new THREE.Vector3(0, 100, 0), yaw: 0, pitch: 0, roll: 0, fov: 72, shift: 0 };
  /** Resolution multiplier applied on top of the preset by the frame rate governor. */
  dynamicScale = 1;
  outW = 1;
  outH = 1;
  private winW = 1;
  private winH = 1;
  exposure = 0.25;
  /** The picture on the screen. */
  private readonly seen = sight();
  /** Draws for a headset instead of the window as long as somebody wears one. */
  eyes: Eyes | null = null;
  /** Where the light that the player carries is seen from outside, and with w = 0, that it is where the shaders are told anyway. */
  readonly lamp = new THREE.Vector4();
  private readonly prevRel = new THREE.Matrix4();
  private readonly prevPos = new THREE.Vector3();
  private readonly camera = new THREE.Camera();
  readonly origin = new THREE.Vector3();
  readonly look = new THREE.Vector3();
  readonly right = new THREE.Vector3();
  readonly up = new THREE.Vector3();
  underground = false;
  private rehearsal: Rehearsal | null = null;
  onFrame: (f: FrameInfo) => void = () => {};

  constructor(canvas: HTMLCanvasElement, quality: Quality, renderer = painter(canvas)) {
    this.quality = { ...quality };
    this.renderer = renderer;
    this.gl = this.renderer.getContext() as WebGL2RenderingContext;
    this.timer = new GpuTimer(this.gl);
  }

  get gpuName(): string {
    const e = this.gl.getExtension('WEBGL_debug_renderer_info');
    return String(this.gl.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : this.gl.RENDERER));
  }

  async load(progress: (f: number) => void) {
    const { water } = await loadShared();
    this.wave = water;
    await Promise.all([loadMaterials(this.renderer, this.quality.textures, progress), loadPictures(this.renderer, this.quality.textures >= 1024 ? 512 : 256)]);
  }

  /** Builds everything that depends on a world. */
  attach(world: World) {
    this.sky = new Atmosphere(this.renderer, world.seed, this.quality.thrift ? 3072 : 4096);
    this.shadows = new Shadows(this.quality.shadowSize);
    this.deferred = new Deferred(this.sky, this.shadows, this.wave);
    this.post = new Post();
    this.fluid = fluidMaterial(this.sky, this.shadows, this.wave, this.deferred.q.taps);
    this.view = new WorldView(world, this.gl, this.fluid);
    this.vegetation = new Vegetation(this.quality.detail, this.quality.thrift, this.quality.worn);
    this.coats = new Coats();
    this.fur = this.coated();
    this.boxes = new BoxRenderer(this.post.movers);
    this.fx = new Effects(world, this.boxes, () => this.deferred);
    this.cords = new Cords(world);
    this.wings = new Wings(() => this.deferred);
    this.mirrors = new Mirrors(this.sky, this.shadows, this.wave);
    this.downpour = new Downpour(world, () => this.deferred, this.post);
    this.fx.struck = (x, y, z, seed) => this.downpour.strike(x, y, z, seed);
    this.layers.push(this.boxes, this.fur, this.wings, this.cords, this.vegetation, this.fx);
    this.applyQuality();
  }

  /** Creatures and their coats, as this quality wants them. */
  private coated() { return new FurRenderer(this.quality.detail, this.coats, this.post.movers, null, this.quality.worn, this.quality.frugal); }

  /** Everything that may ever come into the picture of the window, and into which picture it is drawn first. Whatever is missing here holds up everybody who sees it for the first time. */
  get repertoire() {
    const { view, layers, mirrors, fur, downpour, sky, deferred, post } = this, solid = () => this.deferred.gbuffer, lit = () => this.deferred.scene;
    return {
      acts: [
        ...acts([view.solidScene, mirrors.scene, ...layers.map((l) => l.gbuffer)], solid),
        ...acts([view.fluidScene, ...layers.map((l) => l.forward), fur.edge.scene], lit),
        ...acts([view.shadowScene, ...layers.flatMap((l) => l.shadows ?? [])], () => this.shadows.atlas),
        ...acts([fur.outlines], () => fur.mask),
        ...acts(downpour.scenes, null),
      ],
      always: [sky, deferred, post].flatMap((o) => o.passes.map((p) => p.mat)),
    };
  }
  /** Begins to get all of that ready, see rehearsal.ts. */
  rehearse() { const { acts: a, always } = this.repertoire, was = this.rehearsal; was?.end(); this.rehearsal = new Rehearsal(this.renderer, a, always, was ? true : undefined); }
  /** Goes on with it, before a picture is drawn. `hidden`: nobody sees the pictures yet, so it may take its time. Returns the share that is done. */
  rehearsed(hidden: boolean): number {
    if (!this.rehearsal || this.eyes) return 1;
    return this.deferred.w ? this.rehearsal.go(hidden ? 60 : 1, hidden) : 0; // there is nothing to draw into before the first picture
  }

  applyQuality() {
    const q = this.quality;
    this.view.near = q.near;
    this.view.far = q.far;
    this.deferred.q.ao.value = q.ao;
    this.deferred.q.contact.value = q.contact;
    this.deferred.q.taps.value = q.taps;
    this.deferred.q.vol.value = q.vol;
    this.fluid.uniforms.uSteps!.value = q.reflections;
    this.mirrors.setQuality(q);
    this.fx.amount = Math.min(1, 0.4 + 0.6 * q.detail);
    for (const m of this.view.materials) m.uniforms.uQuality!.value = q.parallax ? 1 : 0;
    this.shadows.resize(q.shadowSize);
    this.shadows.turns = q.thrift;
    this.view.spare = !!q.worn;
    this.sky.thrift = q.thrift;
    this.downpour.amount = Math.min(1.2, 0.3 + 0.7 * q.detail);
    this.downpour.spare = q.thrift;
    this.resize(this.winW, this.winH);
  }

  /** Switches the whole renderer to other settings while it is running. */
  setQuality(q: Quality) {
    const old = this.quality;
    this.quality = { ...q };
    if (!this.view) return;
    if (old.detail !== q.detail || old.worn !== q.worn || old.frugal !== q.frugal) {
      const { scenes } = this.vegetation, was = this.fur;
      this.vegetation.build(q.detail, q.thrift, q.worn);
      this.fur = this.coated();
      this.fur.collect = was.collect;
      this.layers[this.layers.indexOf(was)] = this.fur;
      if (this.rehearsal) this.rehearse(); // while the old ones are still there: a shader that nobody uses any more is thrown away, and they share nearly all of theirs with the new ones
      scrap(scenes);
      was.dispose();
    }
    if (old.textures !== q.textures) void loadMaterials(this.renderer, q.textures, () => {});
    this.applyQuality();
    this.post.cut();
  }

  /** Internal resolution relative to the finished picture. */
  get share() { return Math.min(1, this.quality.scale, Math.sqrt((this.quality.most[0] * 1e6) / (this.outW * this.outH))) * this.dynamicScale; }

  /** Takes the size of the window in device pixels. */
  resize(w: number, h: number) {
    this.winW = w;
    this.winH = h;
    const k = Math.min(this.quality.out, Math.sqrt((this.quality.most[1] * 1e6) / Math.max(w * h, 1)));
    this.outW = Math.max(16, Math.round(w * k));
    this.outH = Math.max(16, Math.round(h * k));
    this.renderer.setSize(this.outW, this.outH, false);
  }

  render(dt: number, now: number) {
    const r = this.renderer, T = this.timer, c = this.cam, v = this.seen;
    r.info.reset();
    T.poll();
    if (this.eyes) { this.eyes.render(dt, now); return; }
    const s = this.share, w = Math.max(16, Math.round(this.outW * s)), h = Math.max(16, Math.round(this.outH * s));
    this.deferred.resize(w, h);
    this.post.resize(this.outW, this.outH);

    // camera
    this.settle();
    const cp = Math.cos(c.pitch), sp = Math.sin(c.pitch);
    const f = this.look.set(-Math.sin(c.yaw) * cp, sp, -Math.cos(c.yaw) * cp), right = this.right.set(Math.cos(c.yaw), 0, -Math.sin(c.yaw)), up = this.up.crossVectors(right, f);
    if (c.roll) { right.applyAxisAngle(f, c.roll); up.applyAxisAngle(f, c.roll); }
    const ty = Math.tan((c.fov * Math.PI) / 360), phases = Math.min(64, Math.ceil(8 / (s * s))), k = (G.uFrame.value % phases) + 1, tremble = [halton(k, 2) - 0.5, halton(k, 3) - 0.5] as const;
    v.eye.copy(c.pos); v.front.copy(f); v.right.copy(right); v.up.copy(up);
    v.half.set((ty * this.outW) / this.outH, ty);
    v.mid.x = -c.shift * v.half.x;
    v.w = w; v.h = h;
    v.shake.set((tremble[0] * 2) / w, (tremble[1] * 2) / h);
    this.aim(v);
    const move = new THREE.Vector3().subVectors(c.pos, this.prevPos);
    G.uPrevViewProj.value.copy(this.prevRel).multiply(new THREE.Matrix4().makeTranslation(move.x, move.y, move.z));
    if (move.length() > 24) this.post.cut();
    lens(v, false, this.prevRel);
    this.prevPos.copy(c.pos);
    const info = this.prepare(dt, now, v, tremble);

    if (info.mirrors.length) { T.begin('mirrors'); this.reflect(info); }
    this.draw((what) => T.begin(what));
    T.begin('post');
    this.post.resolve(r, this.deferred.scene, this.deferred.gbuffer, dt, this.exposure * this.downpour.gloom, v.eye, this.mirrors.live);
    this.post.present(r);
    T.begin('weather');
    this.downpour.draw(r, this.origin, this.outW, this.outH);
    T.end();
  }

  /** The renderer reckons from an origin near the camera, which moves along in leaps. */
  settle() { const { x, z } = this.cam.pos; this.origin.set(Math.floor(x / 32) * 32, 0, Math.floor(z / 32) * 32); }

  /** Whatever is the same for all pictures of a moment: the sky, what there is to be drawn in this view, and the shadows. */
  prepare(dt: number, now: number, v: Sight, tremble: readonly [number, number] = CALM): FrameInfo {
    const r = this.renderer, T = this.timer, c = this.cam, o = this.origin, f = this.look, m = (v: number, n: number) => ((v % n) + n) % n;
    G.uTime.value = now % 3600;
    G.uFrame.value = (G.uFrame.value + 1) % 65536;
    G.uOrigin.value.set(m(o.x, 4096), 0, m(o.z, 4096));
    G.uCamCell.value.set(m(Math.floor(c.pos.x), 1024), 0, m(Math.floor(c.pos.z), 1024));
    G.uCamBase.value.set(Math.floor(c.pos.x) - o.x, 0, Math.floor(c.pos.z) - o.z);
    G.uWind.value.w = now % 3600;

    this.downpour.update(dt, c.pos);

    T.begin('sky');
    this.sky.update(r, dt, c.pos, o);

    this.view.update(c.pos, now, 18000);
    const info: FrameInfo = { dt, now, eye: c.pos, origin: o, look: f, planes: v.planes, view: this.view, renderer: r, mirrors: [] };
    this.cull(info);
    this.mirrors.look(this.view, c.pos, o, G.uClearViewProj.value, v.w, v.h, tremble);
    info.mirrors = this.mirrors.live.map((p) => p.sight);
    this.post.movers.begin(c.pos);
    for (const l of this.layers) l.begin?.(info);
    this.onFrame(info);
    for (const l of this.layers) l.update?.(info);
    this.post.movers.end();

    T.begin('shadows');
    // a headset also measures the light behind the head, see eyes.ts
    if (G.uLightColor.value.x + G.uLightColor.value.z > 0) this.shadows.update(r, new THREE.Vector3().subVectors(c.pos, o), f, o, this.eyes ? null : info, (cv) => {
      if (this.view.shadowTiles(cv, o, cv.index === 3 ? 4 : 1)) r.render(this.view.shadowScene, this.camera);
      for (const l of this.layers) { const sc = l.shadow?.(cv, info); if (sc) r.render(sc, this.camera); }
    });
    return info;
  }

  /** Tells all shaders from where the picture is taken. `finer`: how many of its pixels make one of the finished picture. */
  aim(s: Sight, finer = this.seen.h / this.outH) {
    const o = this.origin, rel = G.uCam.value.subVectors(s.eye, o), there = new THREE.Matrix4().makeTranslation(-rel.x, -rel.y, -rel.z);
    lens(s, true, G.uViewProj.value).multiply(there);
    lens(s, false, G.uClearViewProj.value).multiply(there);
    G.uInvViewProj.value.copy(G.uViewProj.value).invert();
    G.uRes.value.set(s.w, s.h);
    G.uJitter.value.copy(s.shake);
    G.uRayF.value.copy(s.front).addScaledVector(s.right, s.mid.x).addScaledVector(s.up, s.mid.y);
    G.uRayR.value.copy(s.right).multiplyScalar(s.half.x);
    G.uRayU.value.copy(s.up).multiplyScalar(s.half.y);
    G.uNF.value.set(s.near, FAR, 1 / s.near, 1 / FAR);
    G.uPix.value = ((2 * s.half.y) / s.h) * finer;
    this.deferred.proj.set(1 / s.half.x, 1 / s.half.y);
    frustumPlanes(G.uClearViewProj.value, s.planes);
  }

  /** Chooses the terrain that is in a picture, and the order in which it is drawn. */
  private cull({ planes, eye, origin }: FrameInfo) {
    this.view.cull(planes, origin, eye, this.underground);
    for (const t of this.view.visible) {
      const d = Math.round(Math.hypot(t.x + t.span / 2 - eye.x, t.z + t.span / 2 - eye.z));
      if (t.solid) t.solid.renderOrder = d + t.level * 20;
      if (t.fluid) t.fluid.renderOrder = -d; // glass blends over water, so back to front
    }
  }

  /** Draws and lights everything that is in a picture. */
  private draw(step: (what: string) => void) {
    const r = this.renderer, d = this.deferred;
    step('gbuffer');
    r.setRenderTarget(d.gbuffer);
    r.clear(true, true, false);
    r.render(this.view.solidScene, this.camera);
    if (!G.uGlass.value && this.mirrors.live.length) r.render(this.mirrors.scene, this.camera);
    step('details');
    for (const l of this.layers) if (l.gbuffer) r.render(l.gbuffer, this.camera);
    step('ao');
    d.prepare(r);
    step('lighting');
    d.light(r);
    step('volumetrics');
    r.setRenderTarget(d.scene);
    r.clear(false, true, false);
    d.volumetrics(r);
    step('forward');
    r.setRenderTarget(d.scene);
    bindFluid(this.fluid, d);
    r.render(this.view.fluidScene, this.camera);
    for (const l of this.layers) if (l.forward) r.render(l.forward, this.camera);
    if (!G.uGlass.value) this.fur.outline(r, this.camera, d.scene);
  }

  /** The same world once more for every mirror in the picture, as the mirror sees it. */
  private reflect(info: FrameInfo) {
    const own = this.deferred, torch = G.uTorchAt.value.clone(), by = new THREE.Vector3(), shift = (k: number) => { for (const l of G.uLampAt.value) { l.x += by.x * k; l.y += by.y * k; l.z += by.z * k; } };
    G.uGlass.value = 1;
    for (const { sight: s, deferred } of this.mirrors.live) {
      this.deferred = deferred;
      this.aim(s);
      // lights are told relative to the eye
      by.subVectors(info.eye, s.eye);
      if (this.lamp.w > 0) G.uTorchAt.value.set(this.lamp.x, this.lamp.y, this.lamp.z).sub(s.eye); else G.uTorchAt.value.copy(torch).add(by);
      shift(1);
      const f: FrameInfo = { ...info, dt: 0, eye: s.eye, look: s.front, planes: s.planes, mirrors: [] };
      this.cull(f);
      for (const l of this.layers) l.glass?.(f);
      this.draw(() => {});
      shift(-1);
    }
    this.deferred = own;
    G.uGlass.value = 0;
    G.uTorchAt.value.copy(torch);
    this.aim(this.seen);
    this.cull(info);
    for (const l of this.layers) l.glass?.(null);
  }

  /** Marks the slow shadow cascades for redrawing after the world changed. */
  touchShadows() { for (let i = 2; i < CASCADES; i++) this.shadows.dirty[i] = true; }
}
