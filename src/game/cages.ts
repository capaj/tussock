import { SPECIES, type MobKey } from '../entity/species.ts';
import * as B from '../world/blocks.ts';
import { CAGED } from '../world/caged.ts';
import { free } from './physics.ts';
import { pos, unX, unY, unZ } from './places.ts';
import type { Stage } from './stage.ts';

/** How close somebody has to be to a spawner for it to work, in blocks. */
export const NEAR = 16;
/** Ticks until the next ones come, and until the first ones do; how many at a time, how far around, and when there are enough of them within that distance. */
const WAIT = [200, 799] as const, START = 20, BAND = 4, AROUND = 4, ENOUGH = 6;
/** So many creatures are more than enough for one world. */
const CROWD = 1200;
/** How much light of fires those bear who do not need it to be quite dark. */
const BEARS: Partial<Record<MobKey, number>> = { kindler: 11, silverfish: 11, magma_slime: 15 };

/** All spawners in the land around people, and what comes out of them. The numbers are those of the original. */
export class Cages {
  /** Ticks until the next ones come, by place. */
  readonly all = new Map<number, number>();
  private readonly game: Stage;
  constructor(game: Stage) { this.game = game; }

  /** One has come up with a piece of the world. */
  found(at: number) { if (!this.all.has(at)) this.all.set(at, START); }
  /** Called for every block that changes. */
  changed(x: number, y: number, z: number, now: number, before: number) {
    const is = B.caged(now);
    if (is === B.caged(before)) return;
    if (is < 0) this.all.delete(pos(x, y, z)); else this.all.set(pos(x, y, z), START);
  }

  tick() {
    const g = this.game;
    for (const [at, left] of this.all) {
      const x = unX(at), y = unY(at), z = unZ(at);
      if (!g.world.loaded(x, z)) { this.all.delete(at); continue; } // it is found again once that land is back
      if (!g.people.some((p) => !p.dead && Math.hypot(p.body.x - x - 0.5, p.body.y - y - 0.5, p.body.z - z - 0.5) <= NEAR)) continue;
      if (left > 0) { this.all.set(at, left - 1); continue; }
      const kind = CAGED[B.caged(g.get(x, y, z))];
      if (kind && this.release(x, y, z, kind)) this.all.set(at, g.rng.int(...WAIT));
    }
  }
  /** Lets some of them out. Returns false if not one of them found a place: then it goes on trying. */
  private release(x: number, y: number, z: number, kind: MobKey): boolean {
    const g = this.game, r = g.rng, s = SPECIES[kind], near = (m: { x: number; y: number; z: number; w: number; h: number }) => Math.abs(m.x - x - 0.5) < AROUND + 0.5 + m.w / 2 && Math.abs(m.z - z - 0.5) < AROUND + 0.5 + m.w / 2 && m.y < y + 1 + AROUND && m.y + m.h > y - AROUND;
    if ((s.hostile && g.peaceful) || g.mobs.list.length > CROWD) return false;
    let came = false;
    for (let i = 0; i < BAND; i++) {
      const X = x + 0.5 + (r.next() - r.next()) * AROUND, Y = y + r.int(-1, 1), Z = z + 0.5 + (r.next() - r.next()) * AROUND, coat = g.mobs.colour(kind, Math.floor(X), Math.floor(Z)), k = s.sizes?.[coat] ?? 1;
      if (Y < 1 || !g.world.loaded(Math.floor(X), Math.floor(Z)) || !free(g.get, X, Y, Z, s.w * k, s.h * k) || !this.dark(kind, X, Y, Z)) continue;
      if (g.mobs.list.reduce((n, m) => n + (m.kind === kind && !m.dead && near(m.body) ? 1 : 0), 0) >= ENOUGH) return true;
      const m = g.mobs.add(kind, X, Y, Z, false, coat);
      g.fx.poof(X, Y, Z, m.body.w * 0.5, m.body.h * 0.6, 0.5);
      came = true;
    }
    if (came) g.fx.sparkle(x + 0.5, y + 0.4, z + 0.5, 14, [2.2, 0.9, 0.25]);
    return came;
  }
  /** Is it dark enough for one of them? A single torch beside the cage spoils it for most. */
  private dark(kind: MobKey, x: number, y: number, z: number): boolean {
    if (!SPECIES[kind].hostile) return true;
    const g = this.game, r = g.rng, { sky, block } = g.world.lightAt(Math.floor(x), Math.floor(y), Math.floor(z)), bears = BEARS[kind];
    return bears === undefined ? block === 0 && sky <= r.int(0, 31) && sky - g.murk <= r.int(0, 7) : block <= bears;
  }
}
