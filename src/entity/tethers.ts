import { angleDelta, clamp } from '../core/math.ts';
import type { Person, Stage } from '../game/stage.ts';
import * as B from '../world/blocks.ts';
import { Mob } from './mobs.ts';
import { Ride } from './rides.ts';

/** A fence post with ropes on it. */
export class Post {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  constructor(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; }
}
/** What a rope can be tied to, or whoever holds it. */
export type End = Mob | Ride | Post | Person;
export interface Tether { readonly id: number; a: End; b: End }
/** lead: puts a rope on an animal or a boat. start: ties one to a post and takes the other end along. tie: fastens what is in hand. take: into the hand again. free: unties and pockets it. */
export type Knot = 'lead' | 'start' | 'tie' | 'take' | 'free';
/** What an animal or a boat remembers while it is put away: its post, or that somebody led it. */
export type Tied = [number, number, number] | 'hand';

/** From here on a rope pulls, and there it snaps. */
export const TAUT = 5.5, SNAP = 11;
const MOST = 600;
export const isPost = (v: number) => B.FENCES.has(v & 255);
const sameEnd = (p: End, q: End) => p === q || (p instanceof Post && q instanceof Post && p.x === q.x && p.y === q.y && p.z === q.z);

/** All ropes of a world. */
export class Tethers {
  list: Tether[] = [];
  private next = 1;
  protected readonly game: Stage;
  constructor(game: Stage) { this.game = game; }

  // ------------------------------------------------------------ finding

  /** The rope on somebody or something, or the first of several. */
  of(e: End): Tether | null { return this.list.find((t) => sameEnd(t.a, e) || sameEnd(t.b, e)) ?? null; }
  all(e: End): Tether[] { return this.list.filter((t) => sameEnd(t.a, e) || sameEnd(t.b, e)); }
  other(t: Tether, e: End): End { return sameEnd(t.a, e) ? t.b : t.a; }
  /** Where an end is, for whoever walks after it. */
  place(e: End): { x: number; y: number; z: number } {
    if (e instanceof Post) return { x: e.x + 0.5, y: e.y + 0.8, z: e.z + 0.5 };
    const m = e instanceof Ride ? e.m : e.body;
    return { x: m.x, y: m.y + 0.8, z: m.z };
  }
  /** What holds an animal or a boat: a post, or somebody's hand. */
  tied(e: Mob | Ride): Tied | null { const t = this.of(e), o = t && this.other(t, e); return !o || o instanceof Mob || o instanceof Ride ? null : o instanceof Post ? [o.x, o.y, o.z] : 'hand'; }

  // ------------------------------------------------------------ tying and untying

  protected leadable(e: Mob | Ride, who: Person) { return e instanceof Ride ? e.boat : !e.dead && !e.spec.hostile && !e.spec.proper && !e.mad && (e.owner === null || e.kind !== 'wolf' || e.belongs(who)); }
  /** What happens when somebody holding this reaches for an animal, a boat or a post. */
  would(who: Person, e: Mob | Ride | Post, key: string | null): Knot | null {
    const rope = key === 'rope';
    if (who.dead) return null;
    if (e instanceof Post) {
      const mine = this.all(who);
      if (mine.length) return mine.length === 1 && sameEnd(this.other(mine[0]!, who), e) ? 'free' : 'tie';
      return rope ? (this.list.length < MOST ? 'start' : null) : key === null && this.of(e) ? 'take' : null;
    }
    const t = this.of(e), bare = key === null && (e instanceof Mob ? e.rider !== who : !e.slots && who.sneaking);
    if (!t) return rope && this.leadable(e, who) && this.list.length < MOST ? 'lead' : null;
    const o = this.other(t, e);
    if (o === who) return rope || bare ? 'free' : null;
    return o instanceof Post && (rope || (bare && who.sneaking)) ? 'take' : null;
  }
  /** Does it, and says what it was. Whoever ties pays for the rope themselves. */
  use(who: Person, e: Mob | Ride | Post, key: string | null): Knot | null {
    const what = this.would(who, e, key);
    if (!what) return null;
    const at = this.place(e);
    switch (what) {
      case 'lead': case 'start': this.add(e, who); break;
      case 'tie': for (const t of this.all(who)) { const o = this.other(t, who); if (sameEnd(o, e) || this.list.some((q) => q !== t && ((sameEnd(q.a, o) && sameEnd(q.b, e)) || (sameEnd(q.b, o) && sameEnd(q.a, e))))) this.release(t, who); else this.swap(t, who, e); } break;
      case 'take': for (const t of e instanceof Post ? this.all(e) : [this.of(e)!]) { const post = e instanceof Post ? e : this.other(t, e); this.swap(t, post, who); } break;
      case 'free': this.release(this.of(e instanceof Post ? who : e)!, who); break;
    }
    this.game.audio.play('rope', at.x, at.y, at.z, 0.7);
    return what;
  }
  /** One creature leads another. */
  join(e: Mob, to: Mob) { this.add(e, to); }
  protected add(a: End, b: End, id = this.next++): Tether { const t = { id, a, b }; this.list.push(t); return t; }
  private swap(t: Tether, from: End, to: End) { if (sameEnd(t.a, from)) t.a = to; else t.b = to; }
  private drop(t: Tether) { this.list = this.list.filter((q) => q !== t); }
  /** Off it comes, back to whoever untied it. */
  release(t: Tether, who: Person) { this.drop(t); if (!who.creative) this.game.things.drop(who.body.x, who.body.y + 0.6, who.body.z, { key: 'rope', n: 1 }, [0, 0.05, 0], 0); }
  /** Somebody goes where no rope reaches: whatever they led stays behind, but for those that come along, and the ropes stay with them. Returns how many. */
  part(who: Person, but: readonly Mob[] = []): number { const mine = this.all(who).filter((t) => !but.includes(this.other(t, who) as Mob)); for (const t of mine) this.drop(t); return mine.length; }
  /** These are taken elsewhere, and remember themselves what they were tied to. */
  forget(gone: readonly Mob[]) { this.list = this.list.filter((t) => !gone.includes(t.a as Mob) && !gone.includes(t.b as Mob)); }
  /** It fell off or snapped: it lies where it was tied. */
  private shed(t: Tether) {
    const e = t.a instanceof Mob || t.a instanceof Ride ? t.a : t.b instanceof Mob || t.b instanceof Ride ? t.b : t.a instanceof Post ? t.a : t.b, at = this.place(e);
    this.game.things.drop(at.x, at.y, at.z, { key: 'rope', n: 1 });
  }

  // ------------------------------------------------------------ twenty times a second

  /** 'gone' for good, or 'away' together with the piece of land it stood on. */
  private lost(e: End): 'gone' | 'away' | null {
    const g = this.game;
    if (e instanceof Post) return g.world.loaded(e.x, e.z) && !isPost(g.get(e.x, e.y, e.z)) ? 'gone' : null;
    if (e instanceof Mob) return e.dead ? 'gone' : g.mobs.list.includes(e) ? null : 'away';
    if (e instanceof Ride) return g.rides.list.includes(e) ? null : e.away ? 'away' : 'gone';
    return e.dead || !g.people.includes(e) ? 'gone' : null;
  }
  tick() {
    for (const t of this.list) {
      const lost = [this.lost(t.a), this.lost(t.b)];
      if (lost.includes('away')) { this.drop(t); continue; } // it remembers the rope itself
      const a = this.place(t.a), b = this.place(t.b), dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz);
      if (d > SNAP || lost.includes('gone')) { this.drop(t); this.shed(t); this.game.audio.play('snap', (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, 0.6); continue; }
      if (d > TAUT) { this.pull(t.a, dx / d, dy / d, dz / d, d - TAUT); this.pull(t.b, -dx / d, -dy / d, -dz / d, d - TAUT); }
    }
  }
  private pull(e: End, x: number, y: number, z: number, over: number) {
    if (e instanceof Mob) {
      const m = e.body, k = clamp(over * 0.1, 0, 0.32);
      if (e.rider && e.guided) return;
      m.vx += x * k; m.vz += z * k;
      if (y > 0.2) { m.vy += y * k * 0.5; m.fallen = 0; }
    } else if (e instanceof Ride && !e.rail) { // its bow comes round to where it is pulled
      const k = clamp(over * 0.03, 0, 0.07), turn = angleDelta(e.yaw, Math.atan2(-x, -z));
      e.m.vx += x * k; e.m.vz += z * k;
      if (Math.hypot(x, z) > 0.3) e.yaw += clamp(turn, -k * 2.5, k * 2.5);
    }
  }

  // ------------------------------------------------------------ keeping

  /** Who leads an animal that is on the way to another waystone, by the number that tells it from all others, and until when it matters. */
  private readonly guides = new Map<number, { who: Person; until: number }>();
  /** Whoever leads an animal goes far away with it, and has it on the rope again as soon as it is there. */
  expect(seed: number, who: Person) { this.guides.set(seed, { who, until: this.game.tick + 1200 }); }
  /** Ties up again what was tied when it was put away. */
  again(e: Mob | Ride, tied: Tied) {
    const g = this.game, at = this.place(e);
    if (tied !== 'hand') { if (tied.length === 3 && tied.every(Number.isInteger)) this.add(e, new Post(...tied)); return; }
    const guide = e instanceof Mob ? this.guides.get(e.seed) : undefined, who = guide && guide.until > g.tick && g.people.includes(guide.who) ? guide.who : this.alone();
    if (guide) this.guides.delete((e as Mob).seed);
    if (who && Math.hypot(who.body.x - at.x, who.body.z - at.z) < SNAP) this.add(e, who); else g.things.drop(at.x, at.y, at.z, { key: 'rope', n: 1 });
  }
  /** The only person of a world that is not shared: still holds what they held. */
  private alone(): Person | null { const l = this.game.people; return l.length === 1 && l[0]!.grab ? l[0]! : null; }
  /** Ropes between two posts, and those somebody only tied at one end. All others belong to an animal or a boat. */
  save(): number[][] { return this.list.flatMap(({ a, b }) => { const l = [a, b].filter((e): e is Post => e instanceof Post); return l.length === 2 || (l.length && !(a instanceof Mob || b instanceof Mob || a instanceof Ride || b instanceof Ride)) ? [l.flatMap((e) => [e.x, e.y, e.z])] : []; }); }
  restore(list: readonly number[][]) {
    for (const l of list) {
      if (!Array.isArray(l) || !l.every(Number.isInteger) || (l.length !== 3 && l.length !== 6)) continue;
      const a = new Post(l[0]!, l[1]!, l[2]!), who = this.alone();
      if (l.length === 6) this.add(a, new Post(l[3]!, l[4]!, l[5]!)); else if (who) this.add(a, who); else this.game.things.drop(a.x + 0.5, a.y + 1, a.z + 0.5, { key: 'rope', n: 1 });
    }
  }
}
