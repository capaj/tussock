import * as THREE from 'three';
import { TAU, hash3, smoothstep } from '../core/math.ts';
import { NEAR } from '../game/cages.ts';
import { pos } from '../game/places.ts';
import type { Stage } from '../game/stage.ts';
import type { Effects } from '../render/effects.ts';
import type { FrameInfo } from '../render/engine.ts';
import type { FurRenderer, PartLight } from '../render/fur.ts';
import type { Wings } from '../render/wings.ts';
import * as B from '../world/blocks.ts';
import { CAGED } from '../world/caged.ts';
import { BODIES, LOOKS, drawBody, lightOn, plumage, type BodyKey } from './body.ts';
import { Mob } from './mobs.ts';
import { SPECIES } from './species.ts';
import { drawYard } from './yard.ts';

/** Whoever turns in a cage: where that is, how far off, and how far it has turned. */
interface Inmate { x: number; y: number; z: number; far: number; seen: number; who: number; mob: Mob | null; turn: number; busy: boolean }

/** How large they are in there, how far they lean over, and how fast they turn, in radians per second. */
const SMALL = 0.53, LEAN = -0.52, SPEED = 1.7, FLAMES = 4, BURNS = 0.55;
const M = new THREE.Matrix4(), T = new THREE.Matrix4();

/** The little creatures that turn in the cages of spawners, and the flames around them while somebody is near enough. */
export class Inmates {
  private readonly game: Stage;
  private readonly fx: Effects;
  private readonly others: () => Iterable<{ dead: boolean; body: { x: number; y: number; z: number } }>;
  private readonly all = new Map<number, Inmate>();
  private readonly light: PartLight = { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 };
  /** `others`: whoever plays along elsewhere, for whom the cages in this world work as well. */
  constructor(game: Stage, fx: Effects, others: () => Iterable<{ dead: boolean; body: { x: number; y: number; z: number } }> = () => []) { this.game = game; this.fx = fx; this.others = others; fx.more.push((f, puff) => this.burn(f, puff)); }

  private near(x: number, y: number, z: number): boolean {
    if (this.game.distance3(x, y, z) <= NEAR) return true;
    for (const { dead, body: b } of this.others()) if (!dead && Math.hypot(b.x - x, b.y - y, b.z - z) <= NEAR) return true;
    return false;
  }
  private gather(f: FrameInfo) {
    for (const t of f.view.active) {
      if (t.level || !t.emitters.length) continue;
      const e = t.emitters;
      for (let i = 0; i < e.length; i += 4) {
        const who = e[i + 3]! < B.AT_HOME ? -1 : B.caged(e[i + 3]! - B.AT_HOME);
        if (who <= 0) continue;
        const x = t.x + e[i]!, y = e[i + 1]!, z = t.z + e[i + 2]!, far = Math.hypot(x + 0.5 - f.eye.x, y + 0.5 - f.eye.y, z + 0.5 - f.eye.z), at = pos(x, y, z);
        if (far > 48) continue;
        let c = this.all.get(at);
        if (!c || c.who !== who) {
          const kind = CAGED[who];
          this.all.set(at, (c = { x, y, z, far, seen: 0, who, mob: kind && SPECIES[kind] ? new Mob(this.game, kind, x + 0.5, y, z + 0.5, false, (hash3(x, y, z) & 1023) / 1024) : null, turn: 0, busy: false }));
        }
        c.far = far; c.seen = f.now;
        c.busy = this.near(x + 0.5, y + 0.5, z + 0.5);
      }
    }
    for (const [k, c] of this.all) if (c.seen !== f.now) this.all.delete(k);
  }

  draw(f: FrameInfo, fur: FurRenderer, wings: Wings) {
    this.gather(f);
    for (const c of this.all.values()) {
      const { mob: m } = c;
      if (!m) continue;
      if (c.busy) c.turn = (c.turn + SPEED * Math.min(f.dt, 0.1)) % TAU;
      if (!fur.matters(c.x + 0.5, c.y + 0.5, c.z + 0.5, 0.6)) continue;
      const { w, h } = m.spec, light = lightOn(this.game.world, c.x + 0.5, c.y + 0.5, c.z + 0.5, this.light);
      if (c.busy) light.warm = Math.max(light.warm, 0.6); // from the flames around it
      if (m.kind === 'hen' || m.kind === 'bee') { drawYard(m, f, fur, wings, c.x + 0.5, c.y + 0.5 - h / 2, c.z + 0.5, c.turn, c.far, 1, light); continue; } // these fit in as they are
      const kind = m.kind as BodyKey, body = LOOKS[kind]?.[0] ?? BODIES[kind], k = SMALL / Math.max(1, w, h), motion = m.motion(1, c.busy ? f.now : 0);
      M.makeRotationY(c.turn).setPosition(c.x + 0.5, c.y + 0.5, c.z + 0.5).multiply(T.makeRotationX(LEAN)).multiply(T.makeScale(k, k, k)).multiply(T.makeTranslation(0, -h / 2, 0));
      drawBody(fur, body, motion, M, light, k, 0, 1, () => null, m, h);
      plumage(wings, fur, body, motion, light, 0, m, h);
    }
  }

  /** Flames lick at it here and there, and now and then some smoke goes up. */
  private burn(f: FrameInfo, puff: boolean) {
    for (const { x, y, z, far, busy } of this.all.values()) {
      if (!busy || far > 32) continue;
      for (let i = 0; i < FLAMES; i++) {
        const t = f.now / BURNS + i / FLAMES + (hash3(x, y, z) & 255) / 255, n = Math.floor(t), u = t - n, a = hash3(x + n, y * 7 + i, z);
        const [dx, dy, dz] = [a & 255, (a >>> 8) & 255, (a >>> 16) & 255].map((q) => q / 255) as [number, number, number];
        this.fx.flame(f, x + 0.12 + 0.76 * dx, y + 0.1 + 0.7 * dy + 0.1 * u, z + 0.12 + 0.76 * dz, 0.1, i / FLAMES + n * 0.37, smoothstep(0, 0.25, u) * smoothstep(1, 0.55, u));
      }
      if (puff && far < 20 && this.game.rng.chance(0.25)) this.fx.smoke(x + 0.5, y + 0.8, z + 0.5, 1, 0.12);
    }
  }
}
