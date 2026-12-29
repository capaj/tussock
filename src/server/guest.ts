import { clamp } from '../core/math.ts';
import { ITEMS, item } from '../game/items.ts';
import { Inventory, bundle, sound, type Slot, type Stack } from '../game/inventory.ts';
import { LYING, Mover } from '../game/physics.ts';
import type { PlayerSave } from '../game/player.ts';
import { isEffect, type Dose, type EffectKey } from '../game/potions.ts';
import { proper as decent } from '../game/runes.ts';
import type { BoxKind } from '../game/sim.ts';
import type { Blow, Person, Steer } from '../game/stage.ts';
import * as B from '../world/blocks.ts';
import { stranger, type Look } from '../entity/look.ts';
import type { Mob } from '../entity/mobs.ts';
import { lasts } from '../entity/things.ts';
import { shows, tagOf, type FromClient, type FromServer, type PersonState } from '../net/wire.ts';

/** The wire to one player's computer. */
export interface Line { send(data: string | Uint8Array): void; close(reason: string): void; /** Bytes not yet delivered. */ readonly backlog: number;
  /** How many ms the way there and back takes, -1 = not known yet. */ readonly ping: number;
  /** Does somebody still answer at the other end? */ probe(): Promise<boolean>; /** Which browser it is, and where it connected from. */ readonly me: string; readonly from?: string; /** Whether the server belongs to them. */ readonly owner?: boolean }

/** How many reports of somebody may wait for their turn, and for how many ticks one of them has to be left over all the time until it is dropped. With two or three of them that goes faster. */
const WAITING = 3, SPARE = 100;
/** After how many ticks without a report nobody reckons with them any more. */
const SILENT = 20;

/** How many of the things that came from somebody are remembered as theirs. */
const MARKS = 256;
/** For how many ticks a gust flies at most, how long after that its thrower may still say what it has done, how far from its way that can be, and how many of them count at a time. */
const FLIES = lasts({ kind: 'gust' }), LATE = 100, WAY = 4, GUSTS = 30;

/** Somebody who joined. Their own computer moves the body and keeps the belongings; this is what the world sees of them. */
export class Guest implements Person {
  readonly id: number;
  readonly name: string;
  readonly line: Line;
  readonly creative: boolean;
  readonly body = new Mover(0.6, 1.8);
  state: PersonState | null = null;
  look: Look = stranger(0);
  /** The world is on their screen. */
  here = false;
  belongings: PlayerSave | null;
  /** Number of the last change of theirs that was dealt with, and the places it concerned. */
  ack = 0;
  told = 0;
  readonly fix = new Map<number, [number, number, number]>();
  /** Places where something they did came to nothing; there they need to hear again what is on the walls. */
  readonly mend: [number, number, number][] = [];
  /** Doings that wait for a piece of the world to be loaded. */
  readonly later: { m: FromClient; since: number }[] = [];
  /** The crate or kiln they are looking into. */
  view: { kind: BoxKind; x: number; y: number; z: number; seq: number; shown: string } | null = null;
  /** What they dropped, threw or dug out lately, by the numbers their own computer gave it. */
  readonly marks = new Map<number, number>();
  /** The gusts they have thrown lately: where from, which way, and until when what their own computer says about them counts. */
  private gusts: { at: readonly [number, number, number]; v: readonly [number, number, number]; until: number }[] = [];
  /** The birds and insects they know of, and which of their plans they heard last. */
  readonly birds = new Map<number, number>();
  /** Ticks in bed. */
  bed = 0;
  heard = Date.now();
  messages = 0;
  /** When somebody last heard their voice. */
  spoke = 0;
  /**
   * Their computer reports twenty times a second, but the network brings nothing for a while and then two at once. Whoever only looked at the
   * latest one would see them stand still and leap in turns. So one report counts for every tick, and the others wait here for the next ones.
   */
  private readonly ahead: PersonState[] = [];
  /** Has one counted since the last tick? */
  private counted = false;
  /** How much was left over in all the ticks since there was nothing. */
  private spare = 0;
  /** Ticks since their computer last said something about them. */
  private quiet = 0;
  /** When they last went to see somebody, and where that takes them, until their computer reports them there. */
  went = -1e9;
  goal: { x: number; y: number; z: number; yaw: number; flying: boolean } | null = null;
  /** The waystone they are on their way to, and the animals that come along as soon as they are there. */
  along: { k: number; with: Mob[] } | null = null;

  constructor(id: number, name: string, line: Line, creative: boolean, belongings: PlayerSave | null, spawn: readonly [number, number, number, number]) {
    this.id = id; this.name = name; this.line = line; this.creative = creative; this.belongings = belongings;
    if (belongings) this.body.put(belongings.x, belongings.y, belongings.z); else this.body.put(spawn[0], spawn[1], spawn[2]);
  }

  get eyeY() { return this.body.y + (this.state?.eye ?? 1.62); }
  get dead() { return this.state?.dead ?? false; }
  get sneaking() { return this.state?.sneaking ?? false; }
  get flying() { return this.state?.flying ?? false; }
  get sprinting() { return this.state?.sprinting ?? false; }
  get asleep() { return this.state?.asleep ?? false; }
  get holding() { return this.state?.item ?? null; }
  get aside() { return this.state?.aside ?? null; }
  get gaze(): [number, number, number] { const { yaw = 0, pitch = 0 } = this.state ?? {}, c = Math.cos(pitch); return [-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c]; }
  get gear() { return this.state?.gear ?? []; }
  get health() { return this.state?.health ?? 20; }
  has(e: EffectKey) { return shows(this.state, e); }
  get steer(): Steer | null { const s = this.state; return s && s.ride ? { forward: s.push, strafe: s.side, yaw: s.yaw } : null; }

  get home() { return this.belongings?.home ?? null; }
  /** Is their computer still with them? */
  get lively() { return this.quiet < SILENT; }
  /** How many of these they have room for, by what their computer last said. */
  room(s: Stack): number {
    const { belongings: b } = this, inv = new Inventory();
    if (!b) return 0;
    inv.slots = b.slots; inv.off = b.off ?? null; inv.selected = b.selected;
    return s.n - inv.wouldLeave(s);
  }

  get ping() { const { ping } = this.line; return ping < 0 ? -1 : Math.max(1, Math.round(ping)); }

  tell(m: FromServer) { this.line.send(JSON.stringify(m)); }
  hurt(amount: number, cause: string, o: Blow = {}): boolean {
    if (this.dead || this.creative || !this.here || amount <= 0) return false;
    this.tell(['hurt', amount, cause, o]);
    return true;
  }
  learn(n: number) { if (this.here && !this.dead) this.tell(['learn', n]); }
  hear(text: string) { this.tell(['note', text]); }
  dose(d: Dose, share: number, by: string) { if (this.here && !this.dead) this.tell(['dose', d.effect, d.level, d.ticks, share, by]); }
  /** Out of sight a page stands still, and every push would wait there until they come back. */
  shove(vx: number, vy: number, vz: number, soft = false) { if (this.lively) this.tell(soft ? ['shove', vx, vy, vz, true] : ['shove', vx, vy, vz]); }
  /** Nobody waits for them there: they are simply somewhere else. */
  whisk(x: number, y: number, z: number) { const s = this.state; this.along = null; this.goal = { x, y, z, yaw: s?.yaw ?? 0, flying: this.flying }; this.tell(['whisk', x, y, z, s?.yaw ?? 0, this.flying, '']); }
  /** Their computer has already done so. */
  pay() {}
  /** This is what a deed of theirs has brought about, and what it is called here. */
  lies(no: number, ids: number[], tick: number) {
    const { marks } = this;
    ids.forEach((id, i) => marks.set(tagOf(no, i), id));
    for (const k of marks.keys()) if (marks.size > MARKS) marks.delete(k); else break;
    this.tell(['lies', no, ids, tick]);
  }
  /** Did that come from them, and was on their screen before anybody else's? */
  threw(id: number): boolean { for (const k of this.marks.values()) if (k === id) return true; return false; }

  /** They throw a gust. Can that be, or have they thrown more of them lately than anybody can? */
  gust(at: readonly [number, number, number], v: readonly [number, number, number], now: number): boolean {
    this.gusts = this.gusts.filter((q) => q.until > now);
    return this.gusts.length < GUSTS && this.gusts.push({ at, v, until: now + FLIES + LATE }) > 0;
  }
  /** Can one of them have burst close to that block? */
  blew(x: number, y: number, z: number, now: number): boolean {
    return this.gusts.some(({ at: [a, b, c], v: [vx, vy, vz], until }) => {
      const dx = x + 0.5 - a, dy = y + 0.5 - b, dz = z + 0.5 - c, t = clamp((dx * vx + dy * vy + dz * vz) / (vx * vx + vy * vy + vz * vz || 1), 0, FLIES);
      return until > now && Math.hypot(dx - vx * t, dy - vy * t, dz - vz * t) < WAY;
    });
  }
  /** Their computer reports. */
  moved(s: PersonState) {
    if (![s.x, s.y, s.z, s.walked, s.turn].every(Number.isFinite)) return;
    s.id = this.id;
    this.quiet = 0;
    const { ahead } = this, last = ahead[ahead.length - 1] ?? this.state;
    if (!last || Math.hypot(s.x - last.x, s.y - last.y, s.z - last.z) > 8) { ahead.length = 0; this.count(s); return; } // here for the first time, or suddenly somewhere else
    if (!this.counted && !ahead.length) { this.count(s); return; }
    ahead.push(s);
    if (ahead.length > WAITING) ahead.shift();
  }
  /** Once a tick, before anything happens. */
  next() {
    const { ahead, state: at } = this;
    this.quiet++;
    while (ahead.length > 2 && at && at.x === ahead[0]!.x && at.y === ahead[0]!.y && at.z === ahead[0]!.z) ahead.shift(); // nobody sees somebody catch up who stands still
    if (!this.counted && ahead.length) this.count(ahead.shift()!);
    this.counted = false;
    this.spare = ahead.length ? this.spare + ahead.length ** 2 : 0;
    if (this.spare > SPARE) { ahead.shift(); this.spare = 0; } // the network is better than it was: no need to be behind any longer
  }
  /** Something depends on where they are by now, so nothing waits any longer. */
  hurry() { const s = this.ahead.pop(); this.ahead.length = 0; if (s) this.count(s); }
  private count(s: PersonState) {
    const b = this.body;
    this.counted = true;
    if (this.goal && Math.hypot(s.x - this.goal.x, s.y - this.goal.y, s.z - this.goal.z) < 4) this.goal = null;
    if (!this.state || Math.hypot(s.x - b.x, s.y - b.y, s.z - b.z) > 8) b.put(s.x, s.y, s.z); else { b.px = b.x; b.py = b.y; b.pz = b.z; b.x = s.x; b.y = s.y; b.z = s.z; b.vx = b.x - b.px; b.vz = b.z - b.pz; }
    b.h = s.gliding || s.prone || s.surging ? LYING : s.sneaking ? 1.5 : 1.8;
    b.vy = s.vy; b.onGround = s.grounded;
    this.state = s;
  }
  /** Can they reach that far? Generous, because reports take time to arrive. */
  near(x: number, y: number, z: number, far = 10) { const b = this.body; return Math.hypot(x + 0.5 - b.x, y - b.y - 1, z + 0.5 - b.z) < far; }
}

// ------------------------------------------------------------------ nothing from outside is taken on trust

export const num = (v: unknown, most = 1e6): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= most;
export const whole = (v: unknown, from: number, to: number): v is number => Number.isInteger(v) && (v as number) >= from && (v as number) <= to;
export const spot = (x: unknown, y: unknown, z: unknown): boolean => whole(x, -1e6, 1e6) && whole(y, 0, 255) && whole(z, -1e6, 1e6);
export const triple = (v: unknown, most = 1e6): v is [number, number, number] => Array.isArray(v) && v.length === 3 && v.every((k) => num(k, most));
export const voxelOk = (v: unknown): v is number => whole(v, 0, 65535) && (v === 0 || B.BLOCKS[v & 255] !== undefined);

/** What the arguments of effects and sounds have to look like: p place, d number, v voxel, c count, k item, s word, r colour. Small letters may be missing at the end. */
const SHAPE: Record<string, string> = {
  'fx.shatter': 'pppv', 'fx.peck': 'pppdddvc', 'fx.crumbs': 'pppk', 'fx.dust': 'pppvc', 'fx.smoke': 'pppcd', 'fx.sparkle': 'pppcr', 'fx.bubbles': 'pppc', 'fx.splash': 'pppd', 'fx.poof': 'pppddd', 'fx.burst': 'pppr', 'fx.sweep': 'pppd', 'fx.toll': 'ppp',
  'audio.play': 'spppd', 'audio.step': 'spppd', 'audio.dig': 'sppp', 'audio.shatter': 'sppp', 'audio.place': 'sppp', 'audio.voice': 'sspppd',
};
const FITS: Record<string, (v: unknown) => boolean> = { p: (v) => num(v), d: (v) => num(v, 32), v: voxelOk, c: (v) => whole(v, 0, 40), k: (v) => typeof v === 'string' && ITEMS.has(v), s: (v) => typeof v === 'string' && /^\w{1,24}$/.test(v), r: (v) => triple(v, 8) };
export function proper(what: string, name: unknown, args: readonly unknown[]): boolean {
  const shape = typeof name === 'string' ? SHAPE[`${what}.${name}`] : undefined;
  return !!shape && args.length <= shape.length && args.length > shape.lastIndexOf('p') && args.every((a, i) => FITS[shape[i]!]!(a));
}

export const slotOf = (s: unknown): Slot => {
  const q = s as { key?: unknown; n?: unknown; wear?: unknown; lore?: unknown } | null;
  if (!q || typeof q.key !== 'string' || !whole(q.n, 1, 1024)) return null;
  const t = sound(bundle(q.key, q.n, whole(q.wear, 1, 65535) ? q.wear : 0, decent(q.lore)));
  return t && { ...t, n: Math.min(t.n, item(t.key).stack) };
};
/** Belongings as sent by a computer, brought into order. */
export function tidy(v: unknown): PlayerSave | null {
  const s = v as Partial<Record<keyof PlayerSave, unknown>> | null;
  if (!s || typeof s !== 'object' || !num(s.x) || !num(s.y) || !num(s.z) || !Array.isArray(s.slots) || !Array.isArray(s.armor)) return null;
  const n = (k: unknown, from: number, to: number, other: number) => (num(k) ? clamp(k, from, to) : other);
  const slots = s.slots as unknown[], armor = s.armor as unknown[], brews = Array.isArray(s.effects) ? (s.effects as unknown[]).filter((e): e is [EffectKey, number, number] => Array.isArray(e) && isEffect(e[0]) && whole(e[1], 1, 5) && whole(e[2], 1, 72000)).slice(0, 20) : [];
  return {
    x: s.x, y: s.y, z: s.z, yaw: n(s.yaw, -1e6, 1e6, 0), pitch: n(s.pitch, -1.6, 1.6, 0), health: n(s.health, 0, 20, 20), food: n(s.food, 0, 20, 20), saturation: n(s.saturation, 0, 20, 5), air: n(s.air, -20, 300, 300),
    slots: Array.from({ length: 36 }, (_, i) => slotOf(slots[i])), armor: Array.from({ length: 4 }, (_, i) => { const a = slotOf(armor[i]); return a && item(a.key).armor?.slot === i ? a : null; }),
    off: slotOf(s.off),
    ...(Array.isArray(s.ender) && { ender: Array.from({ length: 27 }, (_, i) => slotOf((s.ender as unknown[])[i])) }),
    ...(triple(s.lodestone) && s.lodestone.every(Number.isInteger) && { lodestone: s.lodestone }),
    selected: whole(s.selected, 0, 8) ? s.selected : 0, flying: s.flying === true, ...(s.gliding === true && { gliding: true }), home: triple(s.home) ? s.home : null,
    level: whole(s.level, 0, 30000) ? s.level : 0, bar: n(s.bar, 0, 1, 0), ...(whole(s.seed, 1, 4294967295) ? { seed: s.seed } : {}), effects: brews, extra: n(s.extra, 0, 20, 0),
  };
}
