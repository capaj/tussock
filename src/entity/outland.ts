import { Rng, hash3, rand3 } from '../core/math.ts';
import { stocked } from '../game/loot.ts';
import { free } from '../game/physics.ts';
import { pos } from '../game/places.ts';
import type { Person, Stage } from '../game/stage.ts';
import { RUSTIC } from '../game/trades.ts';
import * as B from '../world/blocks.ts';
import { findings, ruinsIn, type Mark, type Ruin, type RuinKind } from '../world/gen/ruins.ts';
import { Biome, type Terrain } from '../world/gen/terrain.ts';
import { END, LAVA, NETHER, ROOF, realmOf } from '../world/realms.ts';
import type { Comers } from './comers.ts';
import type { Mobs } from './mobs.ts';
import { WINGS } from '../data/gear.ts';
import { PIECE } from '../world/furniture.ts';
import { type Chunk } from '../world/world.ts';
import { SPECIES, type MobKey } from './species.ts';
import { JOBLESS, Settler } from './wits/folk.ts';

type Weights = readonly (readonly [MobKey, number])[];
/**
 * Is it a child that has always slept in that bed of a village? `i`: which of its marks, `f`: which bed of its house. The first one always belongs to a grown-up,
 * so that no child lives alone and there are enough people to trade with. It only depends on the village, and so is the same for everybody.
 */
export const isChild = (q: Pick<Ruin, 'seed'>, i: number, f: number): boolean => f > 0 && rand3(i, 12, 0, q.seed) < 1 / 3;
/** Who is at home in which part of the Nether, and in its fortresses, and how often one meets them: numbers of the original. */
const HOMES: Partial<Record<number, Weights>> = {
  [Biome.Wastes]: [['hollow_brock', 100], ['brock', 15], ['magma_slime', 2], ['lankin', 1]],
  [Biome.Crimson]: [['razorback', 9], ['brock', 5], ['hollow_brock', 1]],
  [Biome.Warped]: [['lankin', 1]],
  [Biome.Souls]: [['skeleton', 20], ['lankin', 1]],
  [Biome.Deltas]: [['magma_slime', 1]],
};
const GARRISON: Weights = [['kindler', 10], ['sootbones', 8], ['hollow_brock', 5], ['magma_slime', 3], ['skeleton', 2]];
/** How many come at once, and how brightly it may be lit by fire where they do. */
const BANDS: Partial<Record<MobKey, readonly [least: number, most: number, lit: number]>> = {
  hollow_brock: [2, 4, 11], brock: [2, 4, 11], razorback: [2, 4, 11], lankin: [1, 3, 7], skeleton: [2, 4, 7], magma_slime: [1, 3, 15], kindler: [1, 3, 11], sootbones: [2, 4, 7],
};
/** How many there may be around somebody: of all together, and of some kinds. What flies does not count with the others. */
const CROWD = 17, MOST: Partial<Record<MobKey, number>> = { lankin: 9, skeleton: 8, kindler: 6, razorback: 7 };
/** The dirges wail in these parts, no more of them at a time around somebody. */
const WAILING: Partial<Record<number, number>> = { [Biome.Wastes]: 3, [Biome.Souls]: 3, [Biome.Deltas]: 2 };
/** Who has been living somewhere all along. They do not come back once they are gone. */
const LODGERS: Partial<Record<Mark, MobKey>> = { brock: 'brock', guard: 'brock_guard', hog: 'razorback', limpet: 'limpet' };

/** What marks somebody who lives in a village, and which animals there are in its pens, by the number that goes with the mark. */
const DWELLERS = new Set<Mark>(['folk', 'lost', 'golem', 'cat', 'beast']), STOCK: readonly MobKey[] = ['drumlin', 'shagbrow', 'pig', 'horse', 'camel', 'goat', 'lopkin'];

/** Who turns up in the Nether, in the End, and within old walls. */
export class Outland {
  private readonly g: Stage;
  private readonly m: Mobs;
  private readonly c: Comers;
  constructor(g: Stage, m: Mobs, c: Comers) { this.g = g; this.m = m; this.c = c; }

  /** The old walls around a place, if there are any. */
  within(x: number, y: number, z: number, kind: RuinKind): Ruin | null {
    const { terrain } = this.g.world, X = Math.floor(x), Z = Math.floor(z), q = terrain ? ruinsIn(terrain, X, Z, X, Z, kind)[0] : undefined;
    return q && y >= q.y0 - 1 && y <= q.y1 + 1 ? q : null;
  }

  /** Whoever has moved in somewhere, once and for all: the place, and which of its marks. */
  readonly lodged = new Set<string>();
  /** A piece of the world comes into being, with those who have been living there all along. */
  settle(c: Chunk) {
    const g = this.g, { terrain } = g.world, x0 = c.cx * 32, z0 = c.cz * 32;
    if (!terrain) return;
    if (!realmOf(x0)) { this.leave(c, terrain); this.people(c, terrain); return; }
    for (const q of ruinsIn(terrain, x0, z0, x0 + 31, z0 + 31)) if (q.kind === 'bastion' || q.kind === 'spire') findings(terrain, q).marks.forEach(({ what, x, y, z }, i) => {
      const kind = LODGERS[what], key = `${q.key}/${i}`;
      if ((!kind && what !== 'wings' && what !== 'brew') || (kind && g.peaceful) || x >> 5 !== c.cx || z >> 5 !== c.cz || this.lodged.has(key)) return;
      this.lodged.add(key);
      const id = g.get(x, y, z) & 255;
      if (!kind) { // what hangs and stands about in the cabin of a ship
        if (what === 'wings' && PIECE[id]?.key === 'display_frame') { g.sim.shown.set(pos(x, y, z), [{ key: WINGS, n: 1 }]); g.exhibited(x, y, z); }
        if (what === 'brew' && id === B.STILL) { const { slots } = g.sim.kiln(x, y, z); for (let k = 0; k < 2; k++) slots[k] = { key: 'potion_mend_strong', n: 1 }; }
        return;
      }
      if (B.SOLID[id] || !B.SOLID[g.get(x, y - 1, z) & 255]) return; // somebody has built there meanwhile, or the floor has come down
      this.m.add(kind, x + 0.5, y, z + 0.5, false, kind === 'brock' ? g.rng.int(0, 1) : undefined).wit!.stays = true;
    });
  }

  /** Carts that miners have left standing in the dark, still full. */
  private leave(c: Chunk, terrain: Terrain) {
    const g = this.g, x0 = c.cx * 32, z0 = c.cz * 32;
    for (const q of ruinsIn(terrain, x0, z0, x0 + 31, z0 + 31, 'mine')) findings(terrain, q).marks.forEach(({ what, x, y, z, f }, i) => {
      const key = `${q.key}/${i}`;
      if (what !== 'cart' || x >> 5 !== c.cx || z >> 5 !== c.cz || this.lodged.has(key)) return;
      this.lodged.add(key);
      if ((g.get(x, y, z) & 255) !== B.RAIL) return; // somebody has been here already
      const r = g.rides.launch('crate_cart', x + 0.5, y, z + 0.5, f ? Math.PI / 2 : 0);
      if (r) r.old = true;
      if (r?.slots) stocked('mine', new Rng(hash3(x, y, z, terrain.seed)), r.slots);
    });
  }

  /** Whoever has always lived in a village: its people, each beside a bed and some of them children, a guard, cats, and what stands in the pens. */
  private people(c: Chunk, terrain: Terrain) {
    const g = this.g, x0 = c.cx * 32, z0 = c.cz * 32;
    for (const q of ruinsIn(terrain, x0, z0, x0 + 31, z0 + 31, 'village')) findings(terrain, q).marks.forEach(({ what, x, y, z, f }, i) => {
      const key = `${q.key}/${i}`;
      if (!DWELLERS.has(what) || x >> 5 !== c.cx || z >> 5 !== c.cz || this.lodged.has(key) || (what === 'lost' && g.peaceful)) return;
      this.lodged.add(key);
      const r = new Rng(hash3(x + i, y, z, terrain.seed)), kind: MobKey = what === 'folk' ? 'settler' : what === 'lost' ? 'moonstruck' : what === 'golem' ? 'iron_golem' : what === 'cat' ? 'cat' : STOCK[f % STOCK.length]!;
      const { w, h } = SPECIES[kind], at = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [2, 0], [0, 2]].map(([dx, dz]) => [x + dx!, z + dz!] as const).find(([X, Z]) => B.SOLID[g.get(X, y - 1, Z) & 255] && free(g.get, X + 0.5, y, Z + 0.5, w, h) && (g.get(X, y, Z) & 255) !== B.BED);
      if (!at) return; // somebody has built there meanwhile
      const young = what === 'beast' ? r.chance(0.2) : what === 'folk' && isChild(q, i, f), m = this.m.lodge(kind, at[0] + 0.5, y, at[1] + 0.5, young, what === 'folk' || what === 'lost' ? r.int(0, RUSTIC * 2 - 1) : this.m.colour(kind, x, z), what === 'folk' && r.chance(0.12));
      m.yaw = m.yawPrev = r.range(-3.1, 3.1);
      if (what === 'lost') { m.dye = JOBLESS; m.wit!.stays = true; }
      if (m.wit instanceof Settler) { m.wit.home = [at[0], y, at[1]]; m.wit.enroll(true); }
    });
  }

  /** A moment in the life of somebody who is not in the Overworld. */
  tick(p: Person) {
    const g = this.g, realm = realmOf(p.body.x);
    if (realm === NETHER) this.waders(p);
    if (g.peaceful) return;
    if (realm === END) { this.strangers(p); return; }
    this.gather(p);
    this.wails(p);
  }

  /** Somewhere around somebody there is a floor on which one of a kind could stand. */
  private stands(kind: MobKey, x: number, y: number, z: number, lit: number, coat = 0): number | null {
    const g = this.g, s = SPECIES[kind], k = s.sizes?.[coat] ?? 1;
    for (let dy = 2; dy >= -3; dy--) {
      const Y = y + dy, under = g.get(x, Y - 1, z) & 255, at = g.get(x, Y, z) & 255;
      if (B.OPAQUE[under] !== 1 || !B.SOLID[under] || under === B.ROOTROCK || under === B.FUNGUS || B.SOLID[at] || B.KIND[at] === 4 || Y >= ROOF) continue;
      if (g.world.lightAt(x, Y, z).block <= lit && free(g.get, x + 0.5, Y, z + 0.5, s.w * k, s.h * k)) return Y;
    }
    return null;
  }
  private bring(p: Person, kind: MobKey, x: number, y: number, z: number, away = 24): number {
    const g = this.g, r = g.rng, [least, most, lit] = BANDS[kind] ?? [1, 1, 7];
    let here = this.c.around(p, (m) => m.kind === kind), came = 0;
    for (let i = r.int(least, most), k = 0; i > 0 && k < 14 && here < (MOST[kind] ?? CROWD); k++) {
      const X = k ? x + r.int(-5, 5) : x, Z = k ? z + r.int(-5, 5) : z;
      if (!g.world.loaded(X, Z) || g.distance(X, Z) < away) continue;
      const coat = this.m.colour(kind, X, Z), Y = this.stands(kind, X, y, Z, lit, coat);
      if (Y === null) continue;
      const m = this.m.add(kind, X + 0.5, Y, Z + 0.5, kind === 'hollow_brock' && r.chance(0.05), coat);
      if (kind === 'hollow_brock' && !m.grow && y < LAVA + 4 && r.chance(0.05)) this.c.seat(m, 'ember_heron');
      here++; came++; i--;
    }
    return came;
  }

  private gather(p: Person) {
    const g = this.g, r = g.rng, py = p.body.y;
    if (!r.chance(0.6) || this.c.around(p, (m) => (m.spec.hostile || !!m.spec.passing) && !m.spec.flies && !m.wit?.stays && m.kind !== 'ember_heron') >= CROWD) return;
    const at = this.c.aside(p, 24, 68);
    if (!at) return;
    const [x, z] = at;
    let y = r.int(Math.max(LAVA, Math.floor(py) - 26), Math.min(ROOF - 6, Math.floor(py) + 26));
    while (y > LAVA && !B.SOLID[g.get(x, y - 1, z) & 255]) y--;
    if (this.within(x, y, z, 'bastion')) return; // whoever is there has always been there
    const fort = this.within(x, y, z, 'fort'), who = fort ? GARRISON : HOMES[g.world.biomeAt(x, z)];
    // a wide place comes up more often than its share, because every column has several floors
    if (who) this.bring(p, this.c.pick(who), x, y, z);
  }
  /** Large pale things drift about where there is room for them, and wail. */
  private wails(p: Person) {
    const g = this.g, r = g.rng, py = p.body.y;
    if (!r.chance(1 / 45)) return;
    const at = this.c.aside(p, 34, 66), most = at && WAILING[g.world.biomeAt(...at)];
    if (!at || !most || this.c.around(p, (m) => m.kind === 'dirge') >= most) return;
    const [x, z] = at;
    for (let i = 0; i < 8; i++) { const y = r.int(Math.max(LAVA + 6, Math.floor(py) - 18), Math.min(ROOF - 12, Math.floor(py) + 30)); if (free(g.get, x + 0.5, y, z + 0.5, 6, 6)) { this.m.add('dirge', x + 0.5, y, z + 0.5); return; } }
  }
  /** Herons wade through the magma everywhere along its shores. They mind nobody, so they are there in peaceful worlds as well. */
  private waders(p: Person) {
    const g = this.g, r = g.rng, Y = p.body.y;
    if (Y > LAVA + 34 || !r.chance(0.2) || this.c.around(p, (m) => m.kind === 'ember_heron' && !m.saddled) >= 6) return;
    const at = this.c.aside(p, 18, 60);
    if (at) for (let i = r.int(1, 3); i > 0; i--) {
      const x = at[0] + r.int(-3, 3), z = at[1] + r.int(-3, 3);
      let y = LAVA + 4;
      while (y > LAVA - 4 && !g.get(x, y - 1, z)) y--;
      if ((g.get(x, y - 1, z) & 255) !== B.MAGMA || !g.world.loaded(x, z) || g.distance(x, z) < 16 || !free(g.get, x + 0.5, y, z + 0.5, 0.9, 1.8)) continue;
      this.m.add('ember_heron', x + 0.5, y, z + 0.5, r.chance(0.1));
    }
  }
  /** Tall strangers stand about all over the End. */
  private strangers(p: Person) {
    const g = this.g, r = g.rng;
    if (!r.chance(0.35) || this.c.around(p, (m) => m.kind === 'lankin') >= 14) return;
    const at = this.c.aside(p, 24, 72);
    if (!at) return;
    const [x, z] = at, y = g.world.topSolid(x, z) + 1;
    if (y > 4 && Math.abs(y - p.body.y) < 60) for (let i = r.int(1, 4), k = 0; i > 0 && k < 10; k++) {
      const X = x + (k ? r.int(-5, 5) : 0), Z = z + (k ? r.int(-5, 5) : 0), Y = g.world.loaded(X, Z) && g.distance(X, Z) >= 24 ? this.stands('lankin', X, y, Z, 0) : null;
      if (Y !== null) { this.m.add('lankin', X + 0.5, Y, Z + 0.5); i--; }
    }
  }
}
