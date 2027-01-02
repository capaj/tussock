import { Rng } from '../src/core/math.ts';
import { EDGE, FAR } from '../src/entity/acts.ts';
import type { Errand } from '../src/entity/errands.ts';
import type { Mob } from '../src/entity/mobs.ts';
import type { Settler } from '../src/entity/wits/folk.ts';
import * as B from '../src/world/blocks.ts';
import { ruinsIn, type Ruin } from '../src/world/gen/ruins.ts';
import { homesteadAt, type Homestead } from '../src/world/gen/structures.ts';
import { Terrain } from '../src/world/gen/terrain.ts';
import { VILLAGES, type Village } from '../src/world/gen/villages.ts';
import type { Chunk } from '../src/world/world.ts';
import { useOf, type Use } from './checkup.ts';
import { Land, Workshop, type Dummy } from './workshop.ts';

/* Real villages and homesteads of a real world with everybody who lives there, and somebody up in the air who takes note of all they do. */

/** One of them on their way through an errand: since when, and what they have been seen doing. */
export interface Going { name: string; since: number; acts: Set<string> }
/** How often somebody set out for that, how often nothing came of it, and how many ticks it took altogether. */
export interface Tally { n: number; vain: number; ticks: number }

const lands = new Map<number, { t: Terrain; land: Land; alive: Ruin[] }>();
/** The world with that number, and where people live in it. */
function world(seed: number) {
  let it = lands.get(seed);
  if (!it) { const t = new Terrain(seed), far = VILLAGES * 6; lands.set(seed, (it = { t, land: new Land(seed), alive: ruinsIn(t, -far, -far, far - 1, far - 1, 'village').filter((q) => !(q.plan as Village).lost) })); }
  return it;
}
export const mind = (m: Mob) => m.wit as Settler;

/** People in the middle of real land. */
class Dwelling {
  readonly w: Workshop;
  readonly p: Dummy;
  /** Blocks that were changed while it was the turn of whoever lives there, doors apart. */
  readonly touched = new Map<string, number>();
  /** Everything they were seen doing, with what in their hands, and for how long. */
  readonly uses = new Map<string, Use & { n: number; by: string }>();
  readonly now = new Map<Mob, Going>();
  readonly done = new Map<string, Tally>();
  /** Called when one of them has finished with something. */
  onDone: (m: Mob, what: Going) => void = () => {};

  /** All of the land between two corners wakes up, and with `move` whoever lives there moves in. Somebody looks on from above the middle. */
  constructor({ seed, dice, y, x0, z0, x1, z1, move }: { seed: number; dice: number | undefined; y: number; x0: number; z0: number; x1: number; z1: number; move(w: Workshop, c: Chunk): void }) {
    const { t, land } = world(seed), w = (this.w = new Workshop(y - 1, B.TURF, land));
    Object.assign(w.world, { terrain: t, seed, edits: new Map() });
    if (dice !== undefined) Object.assign(w, { rng: new Rng(dice) });
    (w.mobs.comers as unknown as { tick: unknown }).tick = () => {};
    this.p = w.person((x0 + x1) / 2, y + 14, (z0 + z1) / 2);
    this.p.creative = true;
    w.clock = 1000; w.days = 1;
    for (let cx = x0 >> 5; cx <= x1 >> 5; cx++) for (let cz = z0 >> 5; cz <= z1 >> 5; cz++) { const c = Object.assign(land.chunk(cx, cz), { cx, cz }) as Chunk; move(w, c); w.sim.arrive(c); }
    let theirs = false;
    const set = w.world.set.bind(w.world), tick = w.mobs.tick.bind(w.mobs);
    w.mobs.tick = () => { theirs = true; tick(); theirs = false; };
    (w.world as unknown as { set: unknown }).set = (x: number, y: number, z: number, n: number) => { if (theirs && !B.DOORS.has(n & 255) && !B.GATES.has(n & 255)) { const k = `${B.keyOf(w.get(x, y, z))} to ${B.keyOf(n)}`; this.touched.set(k, (this.touched.get(k) ?? 0) + 1); } return set(x, y, z, n); };
  }
  folk(): Mob[] { return this.w.mobs.list.filter((m) => m.kind === 'settler' && !m.dead); }
  /** So much time goes by, and the sun with it. */
  live(ticks: number, each?: (m: Mob) => void) {
    const { w } = this;
    for (let i = 0; i < ticks; i++) {
      w.live(1);
      if (++w.clock >= 24000) { w.clock = 0; w.days++; }
      for (const m of this.folk()) { this.note(m); each?.(m); }
    }
  }
  /** Everybody who has nothing to do with it yet sets out for one of these things, if it is something for them. */
  send(all: readonly Errand[], odds = 0.5) {
    for (const m of this.folk()) {
      const own = all.filter((e) => !m.grow === (e.on !== 'child'));
      if (own.length && !all.some((e) => e.name === mind(m).doing) && this.w.rng.chance(odds)) mind(m).begin(this.w.rng.pick(own));
    }
  }
  private note(m: Mob) {
    const { w, now } = this, d = mind(m).doing, g = now.get(m);
    if (g && g.name !== d) this.end(m, g);
    if (d && !now.has(m)) now.set(m, { name: d, since: w.tick, acts: new Set() });
    if (m.act === 'none') return;
    now.get(m)?.acts.add(m.act);
    const u: Use = { act: m.act, thing: m.held, seat: m.sits ? (m.high === EDGE ? EDGE : Math.round(m.high * 20) / 20) : null, far: Math.round(m.swell * FAR * 2) / 2, walks: m.walking && !m.sits }, k = useOf(u), was = this.uses.get(k);
    if (was) was.n++; else this.uses.set(k, { ...u, n: 1, by: d ?? 'no errand' });
  }
  private end(m: Mob, g: Going) {
    const d = this.done.get(g.name) ?? { n: 0, vain: 0, ticks: 0 };
    this.done.set(g.name, d);
    d.n++; d.ticks += this.w.tick - g.since;
    if (!g.acts.size) d.vain++;
    this.now.delete(m);
    this.onDone(m, g);
  }
  /** What they are still about counts as well. */
  close() { for (const [m, g] of this.now) this.end(m, g); }
}

/** One of the villages around the middle of a world, by its place in the list of them. */
export class Hamlet extends Dwelling {
  readonly v: Village;
  readonly ruin: Ruin;
  /** How many of them there are in that world. */
  readonly of: number;
  constructor(which: number, { seed = 7, dice }: { seed?: number; dice?: number } = {}) {
    const { alive } = world(seed), q = alive[which % alive.length]!, { x0, z0, x1, z1, y } = q, v = q.plan as Village;
    super({ seed, dice, y, x0, z0, x1, z1, move: (w, c) => w.mobs.comers.lodge(c) });
    this.ruin = q; this.v = v; this.of = alive.length;
    this.p.body.put(v.bell[0] + 0.5, y + 14, v.bell[2] + 0.5);
  }
}

/** A house on its own, far from any village, with the two or three who live there. */
export class Stead extends Dwelling {
  readonly home: Homestead;
  constructor(which: number, { seed = 7, dice }: { seed?: number; dice?: number } = {}) {
    const { t } = world(seed), all: Homestead[] = [];
    for (let i = -6; all.length <= which; i++) for (let j = -6; j < 6; j++) { const s = homesteadAt(t, i, j); if (s) all.push(s); }
    const s = all[which]!;
    super({ seed, dice, y: s.y, x0: s.x - 24, z0: s.z - 24, x1: s.x + s.w + 24, z1: s.z + s.d + 24, move: (w, c) => w.mobs.comers.settle(c) });
    this.home = s;
    this.w.mobs.comers.movers();
  }
}
