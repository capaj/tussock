import { free } from '../game/physics.ts';
import type { Person, Stage } from '../game/stage.ts';
import * as B from '../world/blocks.ts';
import { Biome, newColumn } from '../world/gen/terrain.ts';
import { END_DRAGON, realmOf } from '../world/realms.ts';
import { chunkKey } from '../world/world.ts';
import type { Mob, Mobs } from './mobs.ts';
import { SPECIES } from './species.ts';
import type { Spot } from './wit.ts';
import { Dragon, King } from './wits/giants.ts';

/** Side of the squares in each of which one dragon may live, and how finely they are searched for their highest place. */
const REALM = 512, STEP = 24;
/** Lower summits are no home for a dragon, and two of them never live closer together than this. */
const LOFTY = 140, APART = 420;
/** Days until another one moves in where one has fallen. */
const EMPTY = 20;
/** How close somebody has to come for the dragon to be there, and from how far away it is still kept in mind. */
const SIGHT = 240, GONE = 320;
/** So many changed blocks around a summit, and people live there. No dragon moves in with them. */
const BUILT = 40;
/** Harm of a cloud every half second, and how many of them there may be. */
const STING = 3, CLOUDS = 12;

/** The home of a dragon. */
export interface Eyrie { key: string; x: number; y: number; z: number }
interface Cloud { x: number; y: number; z: number; r: number; left: number }
/** What is known about the dragon of an eyrie: the day it fell, or -1, and how it was when it was last seen. */
export type Tale = [key: string, fell: number, hp: number];
const land = newColumn();

/** The dragons of the High Fells, and whoever sleeps under a barrow. */
export class Giants {
  private readonly g: Stage;
  private readonly m: Mobs;
  /** Highest places by square, as far as anybody has had to know. */
  private readonly summits = new Map<string, Spot | null>();
  readonly tales = new Map<string, { fell: number; hp: number }>();
  /** What a dragon has breathed out, on the ground. */
  clouds: Cloud[] = [];
  constructor(g: Stage, m: Mobs) { this.g = g; this.m = m; }

  // ------------------------------------------------------------ where they live

  /** The highest place of the High Fells in one square, or null where there are none. */
  summit(i: number, j: number): Spot | null {
    const { terrain } = this.g.world, k = `${i},${j}`, known = this.summits.get(k);
    if (known !== undefined || !terrain) return known ?? null;
    let x = 0, z = 0, h = 0;
    const higher = (X: number, Z: number) => { const c = terrain.sample(X, Z, land, true); if (c.biome !== Biome.Alpine || c.h <= h) return false; h = c.h; x = X; z = Z; return true; };
    for (let Z = j * REALM + 12; Z < (j + 1) * REALM; Z += STEP) for (let X = i * REALM + 12; X < (i + 1) * REALM; X += STEP) higher(X, Z);
    // up to the very top from there
    if (h) for (let s = 12; s >= 1; s >>= 1) while (higher(x + s, z) || higher(x - s, z) || higher(x, z + s) || higher(x, z - s));
    const at: Spot | null = h ? [x + 0.5, Math.floor(h) + 1, z + 0.5] : null;
    this.summits.set(k, at);
    return at;
  }
  /** Does a dragon live in this square? Its summit has to be high, and higher than any other that is close to it. */
  eyrie(i: number, j: number): Eyrie | null {
    const at = this.summit(i, j);
    if (!at || at[1] < LOFTY) return null;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const q = a || b ? this.summit(i + a, j + b) : null;
      if (q && Math.hypot(q[0] - at[0], q[2] - at[2]) < APART && (q[1] > at[1] || (q[1] === at[1] && (b < 0 || (!b && a < 0))))) return null;
    }
    return { key: `${i},${j}`, x: at[0], y: at[1], z: at[2] };
  }
  /** Squares whose eyrie may be within sight of a place. */
  private *around(x: number, z: number): Iterable<[number, number]> { const to = (v: number, d: number) => Math.floor((v + d) / REALM); for (let j = to(z, -SIGHT); j <= to(z, SIGHT); j++) for (let i = to(x, -SIGHT); i <= to(x, SIGHT); i++) yield [i, j]; }
  /** The living dragon of an eyrie. */
  of(e: { key: string }): Mob | undefined { return this.m.list.find((m) => m.wit instanceof Dragon && m.wit.eyrie === e.key && !m.lost); }
  /** Have people made themselves at home there? */
  lived(x: number, z: number): boolean { const { edits } = this.g.world; let n = 0; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) n += edits.get(chunkKey((Math.floor(x) >> 5) + i, (Math.floor(z) >> 5) + j))?.size ?? 0; return n > BUILT; }

  /** Whoever comes close to a high summit sees what circles around it. A little of the world is looked at every time, so that nobody has to wait for it. */
  near(p: Person) {
    const { g } = this, { x, y, z } = p.body, { terrain } = g.world;
    if (!terrain || y < 45 || realmOf(x)) return;
    const squares = [...this.around(x, z)];
    for (const [i, j] of squares) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (!this.summits.has(`${i + a},${j + b}`)) { this.summit(i + a, j + b); return; }
    for (const [i, j] of squares) {
      const e = this.eyrie(i, j);
      if (!e || Math.hypot(e.x - x, e.z - z) > SIGHT || this.of(e)) continue;
      const t = this.tales.get(e.key);
      if (t ? t.fell >= 0 && g.days - t.fell < EMPTY : this.lived(e.x, e.z)) continue;
      this.dwell(e, t && t.fell < 0 ? t.hp : 0);
    }
  }
  /** One takes up its rounds, coming from behind the mountain. */
  dwell(e: Eyrie, hp = 0): Mob {
    const p = this.g.nearest(e).body, a = Math.atan2(e.x - p.x, e.z - p.z), m = this.m.add('dragon', e.x + Math.sin(a) * 34, e.y + 14, e.z + Math.cos(a) * 34), w = m.wit as Dragon;
    w.home = [e.x, e.y, e.z];
    w.eyrie = e.key;
    m.yaw = m.yawPrev = a + Math.PI / 2;
    if (hp > 0) m.hp = Math.min(m.full, hp);
    this.tales.set(e.key, { fell: -1, hp: m.hp });
    return m;
  }
  /** The one that lived there is dead. */
  fallen(key: string) { if (key === END_DRAGON) this.g.sim.gates.fight.fell(); else this.tales.set(key, { fell: this.g.days, hp: 0 }); }
  /** Too far from everybody to matter. */
  away(m: Mob) { return this.g.distance(m.body.x, m.body.z) > GONE; }
  /** Summits around which the world has to be there although nobody may be close. */
  *homes(): Iterable<[number, number]> { for (const m of this.m.list) if (m.wit instanceof Dragon && m.wit.home) yield [m.wit.home[0], m.wit.home[2]]; }

  // ------------------------------------------------------------ under a barrow

  /** Three skulls hang over a fire. Returns false when nobody comes; `again` when it is not the first time that he would. */
  summon(x: number, y: number, z: number, again = false): boolean {
    const { g } = this, s = SPECIES.barrow_king, near = g.people.filter((p) => Math.hypot(p.body.x - x, p.body.z - z) < 14), spots: Spot[] = [];
    if (g.peaceful) return false;
    for (let dz = -5; dz <= 5; dz++) for (let dx = -5; dx <= 5; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dz)) < 2) continue;
      for (let Y = y + 1; Y > y - 3; Y--) {
        if (!B.SOLID[g.get(x + dx, Y - 1, z + dz) & 255] || !free(g.get, x + dx + 0.5, Y, z + dz + 0.5, s.w + 0.4, s.h + 0.6)) continue;
        spots.push([x + dx + 0.5, Y, z + dz + 0.5]);
        break;
      }
    }
    if (!spots.length) { if (!again) for (const p of near) p.hear('Nothing happens. He needs open ground next to the fire, and four blocks above it'); return false; }
    // not where somebody stands, and not too far from the fire
    const worth = ([X, , Z]: Spot) => near.reduce((k, p) => Math.min(k, Math.hypot(p.body.x - X, p.body.z - Z)), 6) - Math.abs(Math.hypot(X - x - 0.5, Z - z - 0.5) - 3) * 2;
    const [X, Y, Z] = spots.reduce((a, c) => (worth(c) > worth(a) ? c : a)), m = this.m.add('barrow_king', X, Y, Z);
    (m.wit as King).rise();
    m.yaw = m.yawPrev = Math.atan2(x + 0.5 - X, z + 0.5 - Z);
    g.audio.play('rise', X, Y, Z, 1);
    for (const p of near) p.hear('The fire turns blue, and the ground begins to shake. Stand well back');
    return true;
  }

  // ------------------------------------------------------------ what they breathe

  /** Something that hurts to breathe lies on the ground for a while. */
  cloud(x: number, y: number, z: number, r: number, left: number) {
    const { g } = this;
    let Y = Math.floor(y + 0.4);
    for (let i = 0; i < 6 && Y > 1 && !B.SOLID[g.get(Math.floor(x), Y - 1, Math.floor(z)) & 255]; i++) Y--;
    this.clouds.push({ x, y: Y, z, r, left });
    if (this.clouds.length > CLOUDS) this.clouds.shift();
  }

  tick() {
    const { g } = this;
    if (g.tick % 40 === 0) for (const m of this.m.list) if (m.wit instanceof Dragon && m.wit.eyrie && m.wit.eyrie !== END_DRAGON && !m.dead) this.tales.set(m.wit.eyrie, { fell: -1, hp: m.hp });
    if (!this.clouds.length) return;
    this.clouds = this.clouds.filter((c) => {
      c.left--;
      c.r += 0.004;
      if (c.left % 4 === 0) g.fx.mist(c.x, c.y, c.z, c.r);
      if (c.left % 10 === 0) for (const p of g.people) { const b = p.body; if (!p.dead && Math.hypot(b.x - c.x, b.z - c.z) < c.r && b.y < c.y + 1.5 && b.y + b.h > c.y - 0.6) p.hurt(STING, 'the breath of a dragon', { through: true, kind: 'magic' }); }
      return c.left > 0;
    });
  }

  save(): Tale[] { return [...this.tales].map(([k, t]) => [k, t.fell, Math.round(t.hp)]); }
  restore(l: unknown) { if (Array.isArray(l)) for (const t of l as unknown[]) if (Array.isArray(t) && typeof t[0] === 'string' && Number.isFinite(t[1]) && Number.isFinite(t[2])) this.tales.set(t[0], { fell: t[1] as number, hp: t[2] as number }); }
}
