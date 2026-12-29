import * as THREE from 'three';
import { pos } from '../game/places.ts';
import type { Stage } from '../game/stage.ts';
import type { BoxRenderer } from '../render/boxes.ts';
import type { Effects } from '../render/effects.ts';
import type { FrameInfo } from '../render/engine.ts';
import type { PartLight } from '../render/fur.ts';
import { loose } from '../render/models.ts';
import * as B from '../world/blocks.ts';
import * as J from '../world/jobwork.ts';
import { lightOn } from './body.ts';

/** Where a bell hangs, which way it looks, how far off that is, and how many seconds ago it was struck. */
interface Hung { x: number; y: number; z: number; f: number; far: number; seen: number; struck: number; bones: THREE.Matrix4[] }

const PARTS = [loose(J.BELL), loose(J.CLAPPER)], BONES = [0, 1] as const;
/** How far it swings at first, how fast to and fro, and how soon that dies down. The clapper is late and goes a little farther. */
const WIDE = 0.62, FAST = 7.4, CALM = 0.85, LONG = 6, LATE = 0.55, LOOSE = 1.25;
const swing = (t: number) => (t < 0 || t > LONG ? 0 : WIDE * Math.exp(-t * CALM) * Math.sin(t * FAST) * (1 - (t / LONG) ** 4));
const M = new THREE.Matrix4(), T = new THREE.Matrix4();

/** The bells in the squares of villages, and wherever somebody has put one up. They swing when somebody rings them. */
export class Bells {
  private readonly game: Stage;
  private readonly fx: Effects;
  private readonly all = new Map<number, Hung>();
  private readonly light: PartLight = { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 };
  constructor(game: Stage, fx: Effects) { this.game = game; this.fx = fx; }

  private gather(f: FrameInfo) {
    for (const t of f.view.active) {
      if (t.level || !t.emitters.length) continue;
      const e = t.emitters;
      for (let i = 0; i < e.length; i += 4) {
        const v = e[i + 3]! - B.AT_HOME;
        if (v < 0 || B.stationOf(v) !== 'bell') continue;
        const x = t.x + e[i]!, y = e[i + 1]!, z = t.z + e[i + 2]!, far = Math.hypot(x + 0.5 - f.eye.x, y + 0.5 - f.eye.y, z + 0.5 - f.eye.z), at = pos(x, y, z);
        if (far > 160) continue;
        let b = this.all.get(at);
        if (!b) this.all.set(at, (b = { x, y, z, f: 0, far, seen: 0, struck: Infinity, bones: BONES.map(() => new THREE.Matrix4()) }));
        b.f = (v >> 8) & 3; b.far = far; b.seen = f.now;
      }
    }
    for (const [k, b] of this.all) if (b.seen !== f.now) this.all.delete(k);
    for (const at of this.fx.tolls.splice(0)) { const b = this.all.get(pos(...at)); if (b) b.struck = 0; }
  }

  draw(f: FrameInfo, boxes: BoxRenderer) {
    this.gather(f);
    for (const b of this.all.values()) {
      b.struck += Math.min(f.dt, 0.1);
      M.makeRotationY(b.f * Math.PI / 2).setPosition(b.x + 0.5, b.y, b.z + 0.5).multiply(T.makeTranslation(0, J.HANGS[1] / 16, 0));
      b.bones[0]!.copy(M).multiply(T.makeRotationX(swing(b.struck)));
      b.bones[1]!.copy(M).multiply(T.makeRotationX(swing(b.struck - LATE / FAST) * LOOSE));
      lightOn(this.game.world, b.x + 0.5, b.y + 0.5, b.z + 0.5, this.light);
      const no = boxes.movers.of(b, b.bones, BONES, 0.6);
      PARTS.forEach((p, i) => boxes.add(b.bones[i]!, p, this.light, { part: no[i], shadow: b.far < 60 }));
    }
  }
}
