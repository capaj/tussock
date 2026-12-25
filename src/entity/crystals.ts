import * as THREE from 'three';
import { TAU, damp, hash3, lerp, smoothstep } from '../core/math.ts';
import { pos } from '../game/places.ts';
import type { BoxRenderer } from '../render/boxes.ts';
import type { Effects } from '../render/effects.ts';
import type { FrameInfo } from '../render/engine.ts';
import type { PartLight } from '../render/fur.ts';
import { mat } from '../data/materials.ts';
import type { ItemBox, V3 } from '../render/models.ts';
import { AT_HOME, EYE, WAYSTONE } from '../world/blocks.ts';
import type { World } from '../world/world.ts';
import { lightOn } from './body.ts';

/** One of them: where its waystone stands, how far off, and how awake it is, 0..1. */
interface Crystal { x: number; y: number; z: number; far: number; seen: number; lit: number; turn: number }

/** Half the length of an edge, in sixteenths of a block, and how much taller than wide it is. */
const HALF = 0.98, TALL = 1.62;
const stone = (r: number, look: Partial<ItemBox>): ItemBox => ({ from: [-r, -r, -r], to: [r, r, r], tex: mat('crystal'), ...look });
const AWAKE: ItemBox[] = [stone(HALF, { glow: 7 })], ASLEEP: ItemBox[] = [stone(HALF, { color: [0.16, 0.20, 0.23] as V3, sheen: 0.4 })];
/** Stands a cube on one of its corners and stretches it. */
const UPRIGHT = new THREE.Matrix4().makeScale(1, TALL, 1).multiply(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 1, 1).normalize(), new THREE.Vector3(0, 1, 0))));
/** The middle of the hollow it is in, and how deep it lies there while nobody has woken it, in metres above the ground. */
const MIDDLE = (EYE.y0 + EYE.y1) / 32, LOW = (EYE.y0 + HALF * Math.sqrt(3) * TALL + 0.1) / 16;
const TEAL = [0.30, 0.92, 1] as const, SIGNS = 3, RISE = 3.4;
const M = new THREE.Matrix4();

/** The crystals in the heads of waystones. Those of stones the player does not know yet lie there dull; all others float, turn and shine, and signs rise around them. */
export class Crystals {
  private readonly world: World;
  private readonly fx: Effects;
  private readonly known: (at: number) => boolean;
  private readonly all = new Map<number, Crystal>();
  private readonly light: PartLight = { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 };
  constructor(world: World, fx: Effects, known: Crystals['known']) { this.world = world; this.fx = fx; this.known = known; fx.more.push((f) => this.glow(f)); }

  private gather(f: FrameInfo) {
    for (const t of f.view.active) {
      if (t.level || !t.emitters.length) continue;
      const e = t.emitters;
      for (let i = 0; i < e.length; i += 4) {
        if (e[i + 3]! < AT_HOME || ((e[i + 3]! - AT_HOME) & 255) !== WAYSTONE) continue;
        const x = t.x + e[i]!, y = e[i + 1]!, z = t.z + e[i + 2]!, far = Math.hypot(x + 0.5 - f.eye.x, y + 1.5 - f.eye.y, z + 0.5 - f.eye.z), at = pos(x, y, z);
        if (far > 90) continue;
        let c = this.all.get(at);
        if (!c) this.all.set(at, (c = { x, y, z, far, seen: 0, lit: this.known(at) ? 1 : 0, turn: (hash3(x, y, z) / 4294967296) * TAU }));
        c.far = far; c.seen = f.now;
      }
    }
    for (const [k, c] of this.all) if (c.seen !== f.now) this.all.delete(k);
  }

  draw(f: FrameInfo, boxes: BoxRenderer) {
    this.gather(f);
    for (const [k, c] of this.all) {
      const dt = Math.min(f.dt, 0.1);
      c.lit = damp(c.lit, this.known(k) ? 1 : 0, 2.2, dt);
      c.turn += 0.9 * c.lit * dt;
      M.makeRotationY(c.turn).setPosition(c.x + 0.5, c.y + lerp(LOW, MIDDLE + 0.014 * Math.sin(f.now * 1.7 + c.x), smoothstep(0, 1, c.lit)), c.z + 0.5).multiply(UPRIGHT);
      lightOn(this.world, c.x + 0.5, c.y + 1.5, c.z + 0.5, this.light);
      boxes.add(M, c.lit > 0.12 ? AWAKE : ASLEEP, this.light, { part: boxes.movers.one(c, M, 0.25), shadow: c.far < 24 });
    }
  }

  private glow(f: FrameInfo) {
    const now = f.now;
    for (const { x, y, z, far, lit } of this.all.values()) {
      if (lit < 0.02) continue;
      this.fx.halo(f, x + 0.5, y + MIDDLE, z + 0.5, 0.52 + 0.03 * Math.sin(now * 1.7 + x), TEAL, 0.24 * lit, 0.4);
      if (far > 26) continue;
      for (let i = 0; i < SIGNS; i++) { // they leave the ground beside it and fade away above its head
        const t = now / RISE + i / SIGNS, n = Math.floor(t), u = t - n, h = hash3(x + n * 7, y * 3 + i, z), a = ((h & 1023) / 1023) * TAU + 0.9 * u, r = 0.56 + 0.12 * (((h >>> 10) & 255) / 255) - 0.1 * u;
        this.fx.glyph(f, x + 0.5 + Math.cos(a) * r, y + 0.35 + 1.75 * u, z + 0.5 + Math.sin(a) * r, 0.04, h >>> 24, 0.75 * lit * smoothstep(0, 0.2, u) * smoothstep(1, 0.7, u));
      }
    }
  }
}
