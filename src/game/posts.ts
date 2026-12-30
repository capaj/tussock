import type { Mob } from '../entity/mobs.ts';
import { Settler, gang } from '../entity/wits/folk.ts';
import type { Chunk } from '../world/world.ts';
import * as B from '../world/blocks.ts';
import type { Stage } from './stage.ts';
import { pos, unX, unY, unZ } from './places.ts';
import { JOBS } from './trades.ts';

/** How far the people of a village are from what gives them a trade, a bed or a bell, at most. */
export const REACH = 48;
/** How far off they hear a bell and run home, how far off the raiders show up who are about, for how long that is, and for how long people hide, in ticks. */
const HEARD = 48, SHOWS = 60, HIDES = [300, 420] as const;

/** Which block gives which trade, in the order of the trades. The stations share a block and are told apart by what they look like. */
const BY_ID = new Map<number, number>([[B.COMPOSTER, 0], [B.BARREL, 1], [B.FORGE, 2], [B.WHETSTONE, 2], [B.STILL, 6], [B.SMOKER, 8]]), BY_STATION: Record<string, number> = { smithing_table: 2, lectern: 3, loom: 4, stonecutter: 5, fletching_table: 7 };
/** The number of the trade somebody learns at this block, -1 = none. */
export const teaches = (v: number): number => ((v & 255) === B.WORKBENCH ? BY_STATION[B.stationOf(v)!] ?? -1 : BY_ID.get(v & 255) ?? -1);
/** What one has to put down for somebody to take up a trade, the best known first. */
export const TOOLS: Record<(typeof JOBS)[number], readonly string[]> = { farmer: ['composter'], fisher: ['barrel'], smith: ['smithing_table', 'forge', 'whetstone'], scribe: ['lectern'], weaver: ['loom'], mason: ['stonecutter'], healer: ['still'], hunter: ['fletching_table'], butcher: ['smoker'] };
const isBell = (v: number) => (v & 255) === B.WORKBENCH && B.stationOf(v) === 'bell';
/** The half of a bed with the feet in it stands for all of it. */
const isBed = (v: number) => (v & 255) === B.BED && !((v >> 8) & 4);
/** Blocks among which there may be one of those. */
export const NOTED: ReadonlySet<number> = new Set([...BY_ID.keys(), B.WORKBENCH, B.BED]);

/** Everything in the land around people that a village is made of: what gives somebody a trade, beds, and bells. */
export class Posts {
  /** The number of the trade, by place. */
  readonly jobs = new Map<number, number>();
  readonly beds = new Set<number>();
  readonly bells = new Set<number>();
  /** Somebody else's computer sees to all of this. Only the beds are known here too, to tell whether bread is of any use. */
  deaf = false;
  private readonly game: Stage;
  constructor(game: Stage) { this.game = game; }

  // ------------------------------------------------------------ what there is

  /** Something has come up with a piece of the world, or was put there. */
  found(k: number, v: number) {
    if (this.deaf) { if (isBed(v)) this.beds.add(k); return; }
    const job = teaches(v);
    if (job >= 0) this.jobs.set(k, job); else if (isBell(v)) this.bells.add(k); else if (isBed(v)) this.beds.add(k);
  }
  /** Called for every block that changes. */
  changed(x: number, y: number, z: number, now: number, before: number) {
    if (!NOTED.has(now & 255) && !NOTED.has(before & 255)) return;
    const k = pos(x, y, z);
    this.jobs.delete(k); this.bells.delete(k); this.beds.delete(k);
    this.found(k, now);
  }
  /** A piece of the world has come up on the computer of somebody who plays along. */
  arrive(c: Chunk) { for (let o = 0; o < 1024; o++) for (let i = o << 8, end = i + c.maxY; i <= end; i++) { const v = c.at(i); if ((v & 255) === B.BED) this.found(pos((c.cx << 5) + (o & 31), i & 255, (c.cz << 5) + (o >> 5)), v); } }
  /** Now and then whatever lies in land that has gone is forgotten. It is found again when that comes back. */
  tick() {
    const { world, tick } = this.game;
    if (tick % 600) return;
    for (const l of [this.jobs, this.bells, this.beds]) for (const k of l.keys()) if (!world.loaded(unX(k), unZ(k))) l.delete(k);
  }

  // ------------------------------------------------------------ who has what

  private readonly far = (k: number, x: number, y: number, z: number) => Math.hypot(unX(k) + 0.5 - x, (unY(k) - y) * 1.5, unZ(k) + 0.5 - z);
  /** The closest of some places that is still there, or null. */
  private closest(l: Iterable<number>, x: number, y: number, z: number, reach: number, ok: (k: number) => boolean = () => true): number | null {
    let best = reach, found: number | null = null;
    for (const k of l) { const d = this.far(k, x, y, z); if (d < best && this.game.world.loaded(unX(k), unZ(k)) && ok(k)) { best = d; found = k; } }
    return found;
  }
  /** Those who live here, except one. */
  private *folk(but: Mob | null): Iterable<Settler> { for (const q of this.game.mobs.list) if (q !== but && !q.dead && !q.lost && q.wit instanceof Settler) yield q.wit; }
  /** What those call their own whose land has been put away for now. */
  private kept(what: 'post' | 'own', taken: Set<number>) { for (const s of this.game.mobs.dreams('settler')) { const k = s.wit?.[what]; if (k !== undefined) taken.add(k); } }
  /** What still waits for somebody to work at it: `job` only for one trade. */
  opening(m: Mob, reach = REACH, job = -1, not?: { has(k: number): boolean }): { at: number; job: number } | null {
    if (!this.jobs.size) return null;
    const taken = new Set<number>(), b = m.body;
    for (const w of this.folk(m)) if (w.post !== null) taken.add(w.post);
    this.kept('post', taken);
    const at = this.closest(this.jobs.keys(), b.x, b.y, b.z, reach, (k) => !taken.has(k) && !not?.has(k) && (job < 0 || this.jobs.get(k) === job));
    return at === null ? null : { at, job: this.jobs.get(at)! };
  }
  /** The closest bed nobody calls their own. */
  vacant(m: Mob, reach = REACH, ok: (k: number) => boolean = () => true): number | null {
    if (!this.beds.size) return null;
    const taken = new Set<number>(), b = m.body, { people } = this.game;
    for (const w of this.folk(m)) if (w.own !== null) taken.add(w.own);
    this.kept('own', taken);
    for (const { home } of people) if (home) taken.add(pos(...home));
    return this.closest(this.beds, b.x, b.y, b.z, reach, (k) => !taken.has(k) && ok(k));
  }
  /** Are there more beds around than people who sleep there? Then there is room for a child. */
  roomy(m: Mob, reach = REACH): boolean {
    const { x, y, z } = m.body;
    let n = 0;
    for (const k of this.beds) if (this.far(k, x, y, z) < reach) n++;
    if (!n) return false;
    for (const w of this.folk(null)) if (w.m.near(m.body) < reach) n--;
    for (const s of this.game.mobs.dreams('settler')) if (Math.hypot(s.x - x, s.y - y, s.z - z) < reach) n--;
    return n > 0;
  }
  bell(x: number, y: number, z: number, reach = REACH): number | null { return this.closest(this.bells, x, y, z, reach); }
  /** Beds and blocks to work at around a bell: where the people of a village are at home. */
  around(bell: number, reach = REACH): number[] { const x = unX(bell) + 0.5, y = unY(bell), z = unZ(bell) + 0.5; return [...this.jobs.keys(), ...this.beds].filter((k) => this.far(k, x, y, z) < reach && this.game.world.loaded(unX(k), unZ(k))); }

  // ------------------------------------------------------------ the bell

  /** Somebody or something rings a bell: it swings, and everybody hears it. */
  ring(x: number, y: number, z: number) {
    const g = this.game;
    g.fx.toll(x + 0.5, y + 0.5, z + 0.5);
    g.audio.play('bell', x + 0.5, y + 0.5, z + 0.5, 1);
    this.heard(x, y, z);
  }
  /** What the ringing leads to: those who live here run home and hide, and whoever came to rob them shows up through every wall. */
  heard(x: number, y: number, z: number) {
    if (this.deaf) return;
    const g = this.game, at = { x: x + 0.5, y, z: z + 0.5 };
    for (const q of g.mobs.list) {
      if (q.dead || q.lost || q.near(at) > HEARD) continue;
      if (q.wit instanceof Settler) q.wit.hide(g.rng.int(...HIDES)); else if (gang(q) || q.kind === 'witch') q.dose({ effect: 'glowing', level: 1, ticks: SHOWS }, 1, null);
    }
  }
}
