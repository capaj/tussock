import type { Mob } from '../entity/mobs.ts';
import type { Dragon } from '../entity/wits/giants.ts';
import * as B from '../world/blocks.ts';
import { BOWL, crown, gateway, heart, type Put } from '../world/gen/end.ts';
import { END, END_DRAGON, GATEWAYS, HUB, pillars, realmOf, shuffled } from '../world/realms.ts';
import type { Gates } from './gates.ts';
import type { Person, Stage } from './stage.ts';

/** How close to the middle somebody has to be for it to be there, and how far a crystal reaches to heal it. */
const SIGHT = 220;
export const HEALS = 32;
/** What it costs the dragon when a crystal that is healing it goes off. */
const RECOIL = 10;
/** How a dragon is called back: ticks until the first pillar is looked after, between one and the next, and until it is there. */
const FIRST = 100, EACH = 40, LAST = 100;
const CALLED = FIRST + 10 * EACH + LAST;
/** Experience for whoever brings down the first one, and for all others. */
export const FIRST_XP = 12000, NEXT_XP = 500;
/** Where the four crystals have to stand that call it back, from the middle. */
const FOUR = [[3, 0], [0, 3], [-3, 0], [0, -3]] as const;

export interface FightSave { fallen: number; hp: number; alive: boolean; egg: boolean; gates: number; rite: number }

/** The dragon of the End, the crystals that heal it, and what its fall leaves behind. */
export class Fight {
  private readonly game: Stage;
  private readonly gates: Gates;
  /** How many have fallen here. */
  fallen = 0;
  /** Is there one, and how was it when it was last seen? 0 = nobody has hurt it yet. */
  alive = true;
  hp = 0;
  /** The egg is there only once, and so many gateways have opened. */
  private egg = false;
  private opened = 0;
  /** Ticks since somebody began to call it back, -1 = nobody does. */
  rite = -1;
  constructor(game: Stage, gates: Gates) { this.game = game; this.gates = gates; }

  private readonly put: Put = (x, y, z, v) => { this.game.world.set(x, y, z, v); };
  get dragon(): Mob | undefined { return this.game.mobs.list.find((m) => m.kind === 'dragon' && (m.wit as Dragon).eyrie === END_DRAGON && !m.lost); }
  /** Has all of the middle come up, with its pillars? */
  private get there(): boolean { const { world } = this.game; return [-64, -32, 0, 32].every((x) => [-64, -32, 0, 32].every((z) => world.loaded(HUB[END] + x, z))); }

  /** The crystal that heals a dragon at a place: the closest one that reaches that far. */
  crystal(x: number, y: number, z: number): [number, number, number] | null {
    const g = this.game, t = g.world.terrain, m = HUB[END];
    let best: [number, number, number] | null = null, d = HEALS;
    const try_ = (X: number, Y: number, Z: number) => { const q = Math.hypot(X + 0.5 - x, Y + 0.5 - y, Z + 0.5 - z); if (q < d && (g.get(X, Y, Z) & 255) === B.END_CRYSTAL) { d = q; best = [X, Y, Z]; } };
    for (const p of pillars(g.world.seed)) try_(p.x, p.top + 1, p.z);
    if (t) { const h = heart(t) + 1; for (const [a, b] of FOUR) try_(m + a, h, b); }
    return best;
  }
  /** Somebody has put up a crystal. Four of them around the way home call the dragon back. */
  placed(x: number, y: number, z: number) {
    const g = this.game, t = g.world.terrain;
    if (!t || this.alive || this.rite >= 0 || realmOf(x) !== END || y !== heart(t) + 1 || !this.four()) return;
    this.rite = 0;
    for (const [a, b] of BOWL) g.world.set(HUB[END] + a, y - 1, b, B.AIR);
    for (const p of g.people) if (realmOf(p.body.x) === END) p.hear('The crystals call the dragon back');
    g.audio.play('gateEnd', x + 0.5, y, z + 0.5, 0.8);
  }
  private four(): boolean { const g = this.game, y = heart(g.world.terrain) + 1; return FOUR.every(([a, b]) => (g.get(HUB[END] + a, y, b) & 255) === B.END_CRYSTAL); }
  /** A crystal goes off. If it was healing the dragon, that hurts. */
  lost(x: number, y: number, z: number, by: Person | null) {
    const m = this.dragon;
    if (!m || m.dead) return;
    const c = this.crystal(m.body.x, m.body.y + 1, m.body.z);
    if (c && c[0] === x && c[1] === y && c[2] === z) { m.hurtTime = 0; m.hurt(RECOIL * 4, by, null, 0, { kind: 'blast' }); }
  }
  /** It is dead. */
  fell() { this.alive = false; this.hp = 0; this.fallen++; }

  tick() {
    const g = this.game, t = g.world.terrain;
    if (!t || (g.tick % 10 && this.rite < 0)) return;
    const near = g.people.some((p) => realmOf(p.body.x) === END && Math.hypot(p.body.x - HUB[END], p.body.z) < SIGHT);
    if (!near) return;
    const m = this.dragon;
    if (this.alive) {
      if (!m) { if (this.there) this.dwell(); return; }
      if (m.dead) return;
      this.hp = m.hp;
      if (m.hp < m.full && this.crystal(m.body.x, m.body.y + 1, m.body.z)) m.hp = Math.min(m.full, m.hp + 1);
      return;
    }
    if (m || !this.there) return; // still on its way out
    if (this.rite >= 0) { this.call(); return; }
    // what its fall leaves behind, whenever somebody is there to see it
    const y = heart(t), X = HUB[END];
    if (this.fallen && BOWL.some(([a, b]) => (g.get(X + a, y, b) & 255) !== B.END_PORTAL)) {
      for (const [a, b] of BOWL) g.world.set(X + a, y, b, B.END_PORTAL);
      if (!this.egg) { this.egg = true; if (!g.get(X, y + 4, 0)) g.world.set(X, y + 4, 0, B.DRAGON_EGG); }
      g.audio.play('gateEnd', X + 0.5, y + 1, 0.5, 1);
    }
    if (this.opened < Math.min(this.fallen, GATEWAYS.length)) {
      const [a, b, c] = GATEWAYS[shuffled(GATEWAYS.length, g.world.seed)[this.opened]!]!;
      if (!this.gates.ready(a, c)) return;
      gateway(a, b, c, this.put);
      this.opened++;
      g.fx.burst(a + 0.5, b + 0.5, c + 0.5, [1.6, 0.3, 1.8]);
      g.audio.play('boom', a + 0.5, b, c + 0.5, 1);
    }
  }
  private dwell() {
    const g = this.game, y = heart(g.world.terrain), m = g.mobs.add('dragon', HUB[END] + 40, y + 46, 40), w = m.wit as Dragon;
    w.home = [HUB[END] + 0.5, y, 0.5];
    w.eyrie = END_DRAGON;
    if (this.hp > 0) m.hp = Math.min(m.full, this.hp);
    else this.hp = m.hp;
  }
  /** Pillar by pillar, everything is as it was before it fell. */
  private call() {
    const g = this.game, t = this.rite++, y = heart(g.world.terrain) + 1, m = HUB[END];
    if (!this.four()) { this.rite = -1; for (const p of g.people) if (realmOf(p.body.x) === END) p.hear('One of the crystals is gone. The dragon does not hear you'); return; }
    if (t % 4 === 0) for (const [a, b] of FOUR) g.fx.sparkle(m + a + 0.5, y + 1 + (t % 60) / 6, b + 0.5, 2, [1.7, 0.5, 1.9]);
    const n = (t - FIRST) / EACH;
    if (n >= 0 && n < 10 && Number.isInteger(n)) {
      const p = pillars(g.world.seed)[n]!;
      for (let k = p.top - 6; k < p.top; k++) for (let b = -p.r; b <= p.r; b++) for (let a = -p.r; a <= p.r; a++) if (a * a + b * b <= p.r * p.r + 1) g.world.set(p.x + a, k, p.z + b, B.OBSIDIAN);
      crown(p, this.put);
      g.fx.blast(p.x + 0.5, p.top + 2, p.z + 0.5, 3);
      g.audio.play('blast', p.x + 0.5, p.top, p.z + 0.5, 1);
    }
    if (t < CALLED) return;
    for (const [a, b] of FOUR) { g.world.set(m + a, y, b, B.AIR); g.fx.blast(m + a + 0.5, y + 0.5, b + 0.5, 2); }
    g.audio.play('blast', m + 0.5, y, 0.5, 1);
    this.rite = -1;
    this.alive = true;
    this.hp = 0;
    this.dwell();
    this.dragon?.say('alert');
  }
  /** Experience for whoever has brought it down. */
  get reward(): number { return this.fallen > 1 ? NEXT_XP : FIRST_XP; }

  save(): FightSave { return { fallen: this.fallen, hp: Math.round(this.hp), alive: this.alive, egg: this.egg, gates: this.opened, rite: this.rite }; }
  restore(s: FightSave | undefined) {
    if (!s || typeof s !== 'object') return;
    const n = (v: unknown, other = 0) => (Number.isFinite(v) ? (v as number) : other);
    this.fallen = Math.max(0, n(s.fallen)); this.hp = n(s.hp); this.alive = s.alive !== false; this.egg = s.egg === true; this.opened = Math.max(0, n(s.gates)); this.rite = n(s.rite, -1);
  }
}
