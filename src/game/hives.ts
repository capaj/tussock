import type { Mob, MobSave } from '../entity/mobs.ts';
import { entrance } from '../entity/bee.ts';
import * as B from '../world/blocks.ts';
import type { Chunk } from '../world/world.ts';
import { pos, unX, unY, unZ } from './places.ts';
import type { Person, Stage } from './stage.ts';

/** Bees one nest or hive has room for. */
export const ROOMY = 3;
/** Ticks one stays inside: to turn what it brought into honey, and otherwise. */
const BUSY = 2400, REST = 600;
/** How far the word spreads that somebody was at the honey. */
export const SWARM = 22;

/** Somebody at home: the bee, for how long it stays, and whether it brought something. */
export interface Lodger { bee: MobSave; left: number; laden: boolean }
export type HiveSave = [number, Lodger[]][];

/** Who lives in which nest or hive, and what comes of it. */
export class Hives {
  readonly all = new Map<number, Lodger[]>();
  /** Set while somebody is at the honey with so light a touch that nobody minds. */
  gently = false;
  /** What happened to homes since the last tick. */
  private news: { at: number; v: number; bees: Lodger[]; gone: boolean; calm: boolean }[] = [];
  /** Places of nests in land that has just come up. */
  private fresh: number[] = [];
  private readonly game: Stage;
  constructor(game: Stage) { this.game = game; }

  // ------------------------------------------------------------ what the bees want to know

  /** Is somebody at the honey allowed to stay? Smoke from below keeps bees calm. */
  smoked(x: number, y: number, z: number): boolean {
    for (let k = 1; k <= 5; k++) { const v = this.game.get(x, y - k, z), id = v & 255; if (id === B.CAMPFIRE) return !((v >> 8) & 4); if (B.SOLID[id]) return false; }
    return false;
  }
  room(at: number): boolean { const l = this.all.get(at); return !!l && l.length < ROOMY; }
  /** The closest home that still takes somebody. */
  vacant(x: number, y: number, z: number, reach: number): number | null {
    let best: number | null = null, d = reach;
    const tenants = new Map<number, number>();
    for (const m of this.game.mobs.list) { const h = m.mind?.home; if (h !== undefined && h !== null && !m.dead) tenants.set(h, (tenants.get(h) ?? 0) + 1); }
    for (const [k, l] of this.all) { const q = Math.hypot(unX(k) + 0.5 - x, (unY(k) + 0.5 - y) * 0.7, unZ(k) + 0.5 - z); if (q < d && l.length + (tenants.get(k) ?? 0) < ROOMY && this.game.world.loaded(unX(k), unZ(k))) { d = q; best = k; } }
    return best;
  }
  /** Takes a bee in. Returns false when there is no room. */
  enter(at: number, m: Mob): boolean {
    const l = this.all.get(at);
    if (!l || l.length >= ROOMY) return false;
    l.push({ bee: m.save(), left: m.laden ? BUSY : REST, laden: m.laden });
    return true;
  }

  /** Three pieces of comb fall out at the front. */
  comb(x: number, y: number, z: number, v: number) {
    const g = this.game, [up, fx, fz] = entrance(v);
    for (let i = 0; i < 3; i++) g.things.drop(x + 0.5 + fx * 0.72, y + up, z + 0.5 + fz * 0.72, { key: 'honeycomb', n: 1 }, [fx * 0.05 + g.rng.range(-0.03, 0.03), 0.1, fz * 0.05 + g.rng.range(-0.03, 0.03)]);
    g.audio.play('shear', x + 0.5, y + 0.5, z + 0.5, 0.8);
  }

  // ------------------------------------------------------------ the homes

  /** A piece of the world has come up: wild nests in it are full of bees the first time. On the way through all of it, `cage` gets to know where its spawners are. */
  arrive(c: Chunk, cage?: (at: number) => void) {
    for (let o = 0; o < 1024; o++) for (let i = o << 8, end = i + c.maxY; i <= end; i++) {
      const v = c.at(i), id = v & 255;
      if (id !== B.BEE_NEST && id !== B.HIVE && id !== B.BARS) continue;
      const k = pos((c.cx << 5) + (o & 31), i & 255, (c.cz << 5) + (o >> 5));
      if (id === B.BARS) { if (B.caged(v) >= 0) cage?.(k); } else if (!this.all.has(k)) this.fresh.push(k);
    }
  }
  /** Fills a home that has just come up. Returns false as long as the land around it is missing. */
  private people(k: number): boolean {
    const g = this.game, x = unX(k), y = unY(k), z = unZ(k), v = g.get(x, y, z), r = g.rng;
    if (!g.world.loaded(x, z) || !B.HOMES.has(v & 255) || this.all.has(k)) return true;
    if ((v & 255) === B.HIVE) { this.all.set(k, []); return true; }
    // whoever felled the tree before there were bees finds no nest in the air
    const beside = [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]] as const;
    if (!beside.some(([a, b]) => B.TREE_TRUNKS.has(g.get(a, y, b) & 255))) {
      if (!beside.every(([a, b]) => g.world.loaded(a, b))) return false;
      g.world.set(x, y, z, B.AIR);
      return true;
    }
    this.all.set(k, Array.from({ length: r.int(2, 3) }, () => ({ bee: { kind: 'bee', x, y, z, yaw: 0, hp: 6, dye: 0, sheared: false, grow: 0, rest: 0, seed: r.next() }, left: r.int(20, 500), laden: false })));
    return true;
  }

  /** Called for every block that changes. */
  changed(x: number, y: number, z: number, now: number, before: number) {
    const was = before & 255, is = now & 255;
    if (!B.HOMES.has(was) && !B.HOMES.has(is)) return;
    const k = pos(x, y, z), bees = this.all.get(k) ?? [];
    if (was !== is) {
      if (B.HOMES.has(was)) { this.all.delete(k); this.news.push({ at: k, v: before, bees, gone: true, calm: this.gently }); }
      if (B.HOMES.has(is)) this.all.set(k, []);
    } else if (B.honeyIn(before) === B.BRIM && B.honeyIn(now) === 0 && !this.gently) this.news.push({ at: k, v: before, bees: bees.splice(0), gone: false, calm: this.smoked(x, y, z) });
  }

  tick() {
    const g = this.game;
    if (this.fresh.length && g.tick % 5 === 0) this.fresh = this.fresh.filter((k) => !this.people(k));
    if (this.news.length) for (const n of this.news.splice(0)) {
      const x = unX(n.at) + 0.5, y = unY(n.at) + 0.5, z = unZ(n.at) + 0.5, by = n.calm ? null : this.culprit(x, y, z);
      if (n.calm && !n.gone) { const l = this.all.get(n.at); if (l) l.push(...n.bees); continue; } // nobody noticed
      for (const q of n.bees) this.release(n.at, n.v, q, n.gone);
      if (by) g.mobs.enrage(x, y, z, by, SWARM);
    }
    if (g.tick % 10) return;
    for (const [k, l] of this.all) {
      if (!l.length) continue;
      const x = unX(k), y = unY(k), z = unZ(k);
      if (!g.world.loaded(x, z) || g.distance(x + 0.5, z + 0.5) > 96) continue;
      for (const q of l) q.left -= 10;
      const i = g.dim > 3 || g.weather.wet ? -1 : l.findIndex((q) => q.left <= 0);
      if (i < 0) continue;
      const v = g.get(x, y, z), [, fx, fz] = entrance(v);
      if (B.SOLID[g.get(x + fx, y, z + fz) & 255]) continue; // walled up
      const q = l.splice(i, 1)[0]!, n = B.honeyIn(v);
      this.release(k, v, q, false);
      if (q.laden && n < B.BRIM) { g.world.set(x, y, z, B.withHoney(v, n + 1)); g.audio.play('comb', x + 0.5, y + 0.4, z + 0.5, 0.3); }
    }
  }
  /** Lets one out into the open. */
  private release(k: number, v: number, q: Lodger, homeless: boolean) {
    const g = this.game, x = unX(k), y = unY(k), z = unZ(k), [up, fx, fz] = entrance(v), m = g.mobs.wake({ ...q.bee, x: x + 0.5 + fx * 0.2, y: y + up - 0.2, z: z + 0.5 + fz * 0.2, yaw: Math.atan2(fx, fz), grow: q.bee.grow ? Math.max(1, q.bee.grow - REST) : 0 });
    if (!m?.mind) return;
    m.hp = m.full; m.laden = false;
    m.mind.home = homeless ? null : k;
    if (homeless) { m.body.put(x + 0.5 + g.rng.range(-0.2, 0.2), y + 0.3, z + 0.5 + g.rng.range(-0.2, 0.2)); return; }
    m.mind.emerge(fx, fz);
  }
  /** Whoever stands closest to a home that was robbed or broken must have done it. */
  private culprit(x: number, y: number, z: number): Person | null {
    let best: Person | null = null, d = 9;
    for (const p of this.game.people) { const k = Math.hypot(p.body.x - x, p.body.y - y, p.body.z - z); if (!p.dead && !p.creative && k < d) { d = k; best = p; } }
    return best;
  }

  save(): HiveSave { return [...this.all]; }
  restore(s: HiveSave) { for (const [k, l] of s) if (Number.isFinite(k) && Array.isArray(l)) this.all.set(k, l.slice(0, ROOMY)); }
}
