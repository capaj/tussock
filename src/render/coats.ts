import * as THREE from 'three';
import { smoothstep } from '../core/math.ts';
import { HEAD, MOST, PICTURE, RECORD, ROW, SLOTS, type Buffers, type FromCoats, type ToCoats } from './coatwire.ts';
import type { Skin } from './fur.ts';
import { G } from './globals.ts';

/** Shorter fur does not visibly move. */
const SHORTEST = 0.038;
/** Metres up to which coats are simulated, and where they start to fade over to the simple sway of the shaders. */
const REACH = 24, FADE = 17;
/** Milliseconds the worker may spend on one step before it gets fewer coats. */
const BUSY = 9;
const ITERATIONS = 6;

interface Coat {
  slot: number;
  skin: Skin;
  /** Rows of the matrix of the box, and its centre: now and at the last step. */
  turn: Float64Array; x: number; y: number; z: number; x0: number; y0: number; z0: number;
  sky: number;
  dist: number;
  /** Seconds since the last step, and since the box was last drawn. */
  due: number;
  unseen: number;
  /** Starts from its resting shape at the next step. */
  fresh: boolean;
  /** A picture of it has arrived; since then the simulation fades in, 0..1. */
  drawn: boolean;
  shown: number;
  wanted: boolean;
}
const wrap = (v: number) => v - Math.floor(v / 4096) * 4096;

/**
 * Fur that swings, bounces and ruffles. Guide strands are simulated in a worker by a small neural solver
 * (native/, after NeDO); this class follows the furry boxes from frame to frame, sends their movement, and keeps
 * the displacement of the strands in a texture that the fur shaders read.
 */
export class Coats {
  private readonly worker: Worker;
  private readonly coats = new Map<number, Coat>();
  private readonly free = Array.from({ length: SLOTS }, (_, i) => SLOTS - 1 - i);
  private readonly pixels = new Uint16Array(SLOTS * PICTURE);
  private readonly texture: THREE.DataTexture;
  private idle: Buffers | null = null;
  private sent: Coat[] = [];
  private share = 1;
  /** Cost of the last step, for the statistics. */
  readonly stats = { coats: 0, nodes: 0, ms: 0 };

  constructor() {
    this.texture = new THREE.DataTexture(this.pixels, ROW, MOST * SLOTS, THREE.RGBAFormat, THREE.HalfFloatType);
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
    this.texture.needsUpdate = true;
    G.uCoats.value = this.texture;
    this.worker = new Worker(new URL('./coatworker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e: MessageEvent<FromCoats>) => this.receive(e.data);
    this.worker.onerror = (e) => console.warn('fur simulation is off:', e.message); // the shaders sway the fur by themselves then
    const noise = (G.uNoise.value as THREE.DataTexture).image.data as Uint8Array;
    this.worker.postMessage({ noise: noise.slice() } satisfies ToCoats);
  }

  /**
   * Announces a furry box that is drawn in this frame. `id` stays the same from frame to frame.
   * Returns what the shaders need: the slot plus how much of the simulation to show, or -1.
   */
  track(id: number, e: number[], s: Skin, sky: number, dist: number, scale: number): number {
    const reach = REACH * this.share;
    if (s.fur * scale < SHORTEST || dist > reach) return -1;
    let c = this.coats.get(id);
    if (!c) {
      const slot = this.free.pop();
      if (slot === undefined) return -1;
      c = { slot, skin: s, turn: new Float64Array(9), x: 0, y: 0, z: 0, x0: 0, y0: 0, z0: 0, sky, dist, due: 0, unseen: 0, fresh: true, drawn: false, shown: 0, wanted: true };
      this.coats.set(id, c);
    }
    if (c.skin !== s || c.unseen > 0.3) { c.skin = s; c.fresh = true; }
    c.unseen = 0; c.sky = sky; c.dist = dist; c.wanted = true;
    for (let r = 0; r < 3; r++) for (let k = 0; k < 3; k++) c.turn[r * 3 + k] = e[k * 4 + r]!;
    c.x = e[12]!; c.y = e[13]!; c.z = e[14]!;
    const k = c.shown * (1 - smoothstep(FADE * this.share, reach, dist));
    return k > 0.002 ? c.slot + k * 0.99 : -1;
  }

  /** Called once per frame after all boxes were announced. */
  update(dt: number) {
    for (const [id, c] of this.coats) {
      if (c.wanted) { c.wanted = false; c.due += dt; if (c.drawn) c.shown = Math.min(1, c.shown + dt * 3); continue; }
      c.unseen += dt;
      if (c.unseen > 1.5 && !this.sent.includes(c)) { this.coats.delete(id); this.free.push(c.slot); }
    }
    const io = this.idle;
    if (!io || !this.coats.size || dt <= 0) return;
    const w = G.uWind.value, f = io.input, list: Coat[] = [];
    f.set([w.w, w.x, w.y, w.z, ITERATIONS], 0);
    for (const c of this.coats.values()) {
      // what is further away takes fewer steps
      if (c.unseen || (c.due < (c.dist < 8 ? 1 / 80 : c.dist < 14 ? 1 / 45 : 1 / 30) - 0.002 && !c.fresh)) continue;
      const s = c.skin, i = HEAD + list.length * RECORD, k = Math.min(1, s.wool), swing = (0.83 / Math.sqrt(s.fur)) * (1 + 0.25 * k); // wool is a little stiffer and holds together
      f[i] = c.slot; f[i + 1] = c.fresh ? 1 : 0; f[i + 2] = c.due;
      f.set(c.turn, i + 3);
      f[i + 12] = wrap(c.x); f[i + 13] = c.y; f[i + 14] = wrap(c.z);
      f[i + 15] = c.x - c.x0; f[i + 16] = c.y - c.y0; f[i + 17] = c.z - c.z0;
      f.set(s.half, i + 18); f[i + 21] = s.round; f[i + 22] = s.fur; f.set(s.comb, i + 23);
      f[i + 26] = swing; f[i + 27] = 1.6; f[i + 28] = 1.2 + 1.4 * k; f[i + 29] = 1.6; f[i + 30] = 2 + 1.5 * k; f[i + 31] = c.sky;
      c.x0 = c.x; c.y0 = c.y; c.z0 = c.z; c.due = 0; c.fresh = false;
      list.push(c);
    }
    if (!list.length) return;
    this.sent = list;
    this.idle = null;
    this.worker.postMessage({ ...io, boxes: list.length } satisfies ToCoats, [f.buffer, io.pictures.buffer]);
  }

  private receive(m: FromCoats) {
    if ('ready' in m) { this.idle = { input: new Float32Array(HEAD + RECORD * SLOTS), pictures: new Uint16Array(PICTURE * SLOTS) }; return; }
    this.sent.forEach((c, i) => { this.pixels.set(m.pictures.subarray(i * PICTURE, (i + 1) * PICTURE), c.slot * PICTURE); c.drawn = true; });
    this.texture.needsUpdate = true;
    Object.assign(this.stats, { coats: m.boxes, nodes: m.nodes, ms: this.stats.ms + (m.ms - this.stats.ms) * 0.1 });
    // a slow processor simulates only what is close
    if (this.stats.ms > BUSY) this.share = Math.max(0.3, this.share * 0.98); else if (this.stats.ms < BUSY * 0.6) this.share = Math.min(1, this.share * 1.005);
    this.sent = [];
    this.idle = { input: m.input, pictures: m.pictures };
  }
}
