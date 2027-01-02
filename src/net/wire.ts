import { angleDelta, clamp } from '../core/math.ts';
import { ACTS, actNo, actOf, type Act as Doing } from '../entity/acts.ts';
import { Act, type Plan } from '../entity/flight.ts';
import { SPECIES, type Deed, type MobKey } from '../entity/mobs.ts';
import { RIDES, type RideKind } from '../entity/rides.ts';
import { MISSILES, type Missile } from '../entity/missiles.ts';
import { WILDS, type WildKey } from '../entity/wild.ts';
import type { HelixEventOp, HelixEventView } from '../game/helix_events.ts';
import { ITEMS } from '../game/items.ts';
import type { Slot } from '../game/inventory.ts';
import type { Mode, PlayerSave } from '../game/player.ts';
import type { BoxKind } from '../game/sim.ts';
import type { EffectKey } from '../game/potions.ts';
import type { Blow, Breaking } from '../game/stage.ts';
import * as B from '../world/blocks.ts';

/** Where a server listens unless told otherwise, and where servers in a local network call out to each other. */
export const PORT = 4270, CALL = 4271;
export const MOST_PEOPLE = 32;

const KEYS = [...ITEMS.keys()], NUMBER = new Map(KEYS.map((k, i) => [k, i])), KINDS = Object.keys(SPECIES) as MobKey[], NONE = 0xffff;
/** Changes whenever the two sides would no longer understand each other. */
export const DIALECT = (() => { let h = 0x811c9dc5; for (const c of ['33', ...KEYS, ...B.BLOCKS.map((b) => b?.key ?? ''), ...KINDS, ...RIDES, ...WILDS, ...ACTS].join()) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h.toString(36); })();

// ------------------------------------------------------------------ messages

/** What a server tells about itself in the local network. */
export interface Call { id: string; name: string; port: number; players: number; max: number; mode: Mode; locked: boolean; /** '' = the same as that of whoever handed out the page. */ dialect: string }
/** A public server has no port, and its host goes on to where it is: example.com/s/name. */
export interface Found extends Call { host: string }
/** Answer to GET lan. */
export interface Lan { servers: Found[]; /** These are public servers, and there is a page with all of them. */ home?: string; /** Whoever sent this page hands it out with https as well, at the same port. */ safe?: boolean }

/** One change to a container: slot, item, wear, how many more or fewer, and what is written on it. */
export type Shift = [slot: number, key: string, wear: number, n: number, lore?: string];
/** How a block was broken, in one number: for nothing, for its drops, or by hand in one piece or with some bounty. */
export const howOf = ({ drops, skill: s }: Breaking) => (!drops ? 0 : !s ? 1 : s.gentle ? 2 : 3 + (s.bounty ?? 0));
export const breaking = (how: number): Breaking => ({ drops: how > 0, ...(how > 1 ? { skill: how === 2 ? { gentle: true } : { bounty: how - 3 } } : {}) });
/** What somebody's own computer calls the i-th thing that a deed of theirs has brought about, until the server has given it a number. */
export const tagOf = (no: number, i: number) => -(no * TAGS + i);
/** One deed never brings more than this. */
export const TAGS = 32;
/** Something to throw the same dice with on both sides. */
export const DICE = 4294967295;
type Triple = [number, number, number];
type Item = [key: string, n: number, wear: number, lore?: string];

export type FromClient =
  | ['hello', { dialect: string; name: string; password: string; /** Tells this browser from others, so that it can take its own place again at once. */ me: string; /** How new the page is, 0 = straight from the sources. */ built?: number; /** What they look like, see look.ts, and when they chose that, 0 = never. */ look: number[]; since: number; /** Whoever has it owns this public server. */ key?: string }]
  | ['here'] // the world is on screen
  | ['look', look: number[], since: number]
  | ['break', seq: number, x: number, y: number, z: number, /** What was there, state and all. */ v: number, how: number, /** What comes out of it is on their screen already, rolled with these. */ dice?: number]
  | ['set', seq: number, x: number, y: number, z: number, v: number, before: number]
  /** With a number of their own, whatever they drop or throw is on their screen already. `lies` is the answer. */
  | ['drop', s: Item, at: Triple, push: Triple | null, wait: number, no?: number, dice?: number]
  | ['shoot', at: Triple, v: Triple, damage: number, keep: boolean, fire: number, push: number, spectral?: boolean, no?: number]
  | ['lob', at: Triple, v: Triple, key: string, wear: number, lore: string, no?: number]
  | ['rocket', at: Triple, /** What is in it, see fireworks.ts. */ fire: string]
  | ['salute', /** Where the rocket has burnt out that pulled them along, and how fast they were. */ at: Triple, v: Triple, fire: string]
  | ['hatch', /** An egg or a bucket. */ key: string, at: Triple, /** One more than the number of its colour, 0 = any. */ coat: number, young: boolean]
  | ['shed', at: Triple, n: number]
  | ['hit', who: 'mob' | 'person' | 'ride' | 'shot', id: number, amount: number, push: number, fire: number, spoils: number, /** Ticks for which it can hardly move. */ slow: number]
  | ['offer', id: number, /** '' for an empty hand. */ key: string, /** What they mean to do with it. */ what: Deed]
  | ['trade', /** With whom. */ id: number, /** Which of their offers, and how many times. */ i: number, n: number]
  | ['hitch', to: 'mob' | 'ride' | 'post', /** Number of the animal or boat, or where the post stands. */ x: number, y: number, z: number, key: string, /** A rope of theirs went into it. */ paid: boolean]
  | ['feed', x: number, y: number, z: number]
  | ['take', id: number, n: number, /** They have it already, because nobody else was around. The server only says whether that is true. */ done?: boolean]
  | ['pluck', id: number, done?: boolean]
  | ['ender', x: number, y: number, z: number]
  | ['open', kind: BoxKind, x: number, y: number, z: number]
  | ['ride', id: number]
  | ['alight']
  | ['launch', key: string, x: number, y: number, z: number, yaw: number]
  | ['stoke', id: number]
  | ['spark', x: number, y: number, z: number]
  | ['hang', x: number, y: number, z: number, key: string]
  | ['unpack', x: number, y: number, z: number, /** What is written on the shulker box they have just put there. */ no: string]
  | ['lay', x: number, y: number, z: number, /** Of the block, or 6 for a rug under furniture. */ side: number, v: number, before: number, /** It came out of their satchel, and what was there before went into it. */ paid: boolean]
  | ['show', x: number, y: number, z: number, /** Which place on it. */ i: number, /** Null takes off what is there. */ s: Item | null]
  | ['sign', x: number, y: number, z: number, text: string]
  | ['bell', /** They have rung it. */ x: number, y: number, z: number]
  | ['wake' | 'forget' | 'warp', /** A waystone, by its lower half: they have touched it, want it off their list, or want to go there. */ x: number, y: number, z: number]
  | ['name', /** What a waystone is to be called. */ x: number, y: number, z: number, text: string]
  | ['shift', seq: number, moves: Shift[]]
  | ['shut']
  | ['visit', /** Whom they want to be with. */ id: number]
  | ['kick', /** Whom the owner sends away. */ id: number]
  | ['ban', /** Whom the owner keeps out for good. */ id: number]
  | ['pardon', /** Who may come back. */ name: string]
  | ['fx' | 'audio', name: string, ...unknown[]]
  | ['say', string]
  /** Interactive town events on Helix's Town. */
  | ['helixEvent', op: HelixEventOp, arg?: string]
  /** They have turned voice chat on and ask for the word that opens the line for it. */
  | ['voice']
  | ['died', cause: string]
  | ['pong', n: number]
  | ['keep', PlayerSave];

export interface Welcome { id: number; world: string; seed: number; /** Flat superflat terrain instead of hills and seas. */ flat?: boolean; /** Helix's custom town map. */ helix?: boolean; /** Ruins that are not there, see `Terrain.without`. */ without: string[]; mode: Mode; peaceful: boolean; duel: boolean; spawn: [number, number, number, number]; clock: number; days: number; /** How far the sky has closed, and how black it is. */ sky: [closed: number, black: number]; you: PlayerSave | null; people: [id: number, name: string, look: number[]][]; /** When the player chose the look they have here, perhaps on another computer. */ since: number; /** What is written on signs and what hangs over campfires. */ signs: [number, string][]; fires: [number, string[]][]; /** The waystones they remember: where, what it is called, and whether they may give it another name. */ stones: [at: number, name: string, mine: boolean][]; /** Paper, tiles and paint, as the world keeps them, and what is on show. */ laid: [number, number[]][]; shown: [number, Slot[]][]; /** Who has voice chat on, null = there is none here. */ voices: number[] | null; /** Whether this player owns the server, and who they do not let in. */ owner?: boolean; barred?: string[]; /** Active Helix's Town event state, when playing on Helix's Town. */ helixEvent?: HelixEventView }
export type FromServer =
  | ['welcome', Welcome]
  | ['no', reason: string, /** The page is not the right one; the server has one that is. */ what?: 'version']
  | ['sets', ack: number, number[]]
  | ['give', key: string, n: number, wear: number, found: boolean, lore?: string]
  /** Of what they picked up without asking, this many were really there. From this tick on the reports leave them out. */
  | ['took', id: number, n: number, tick: number]
  /** What the things are called that a deed of theirs has brought about, in the same order; none if it came to nothing. The reports after this tick know of them. */
  | ['lies', no: number, ids: number[], tick: number]
  | ['note', text: string]
  | ['owe', key: string, n: number, wear: number, lore?: string]
  | ['hurt', amount: number, cause: string, how: Blow]
  | ['learn', n: number]
  | ['dose', effect: EffectKey, level: number, ticks: number, share: number, by: string]
  | ['shove', number, number, number, /** What they fall from there does them no harm. */ soft?: boolean]
  | ['box', ack: number, slots: Slot[], burn: number, burnMax: number, cook: number]
  | ['fx' | 'audio', name: string, ...unknown[]]
  | ['slide', x: number, y: number, z: number, v: number, d: number]
  | ['sign', x: number, y: number, z: number, text: string]
  | ['fire', x: number, y: number, z: number, keys: string[]]
  | ['stone', x: number, y: number, z: number, /** What a waystone they know is called, null = they do not know it any more, or it is gone. */ name: string | null, /** They may give it another name. */ mine: boolean]
  | ['warp', /** They may go to this waystone, and are to pay for it. */ x: number, y: number, z: number]
  | ['laid', x: number, y: number, z: number, side: number, v: number]
  | ['shown', x: number, y: number, z: number, slots: Slot[]]
  | ['whisk', x: number, y: number, z: number, yaw: number, flying: boolean, /** Who is there, '' = nobody, it was a pearl. */ who: string, /** They go through a portal. */ through?: boolean]
  /** The way out of the End: to wherever they wake up. */
  | ['home']
  | ['pings', /** Pairs of a number and how many ms their line takes there and back, -1 = not known yet. */ number[]]
  | ['join', id: number, name: string, look: number[]]
  | ['look', id: number, look: number[]]
  | ['leave', id: number]
  | ['say', name: string | null, text: string]
  /** The word that opens the line for voices, see earshot.ts. */
  | ['voice', word: string]
  | ['voices', number[] | null]
  | ['barred', /** Who the owner does not let in, only sent to the owner. */ string[]]
  | ['sleep', asleep: number, needed: number]
  | ['morning', days: number]
  | ['helixEvent', view: HelixEventView]
  | ['ping', /** Public servers cannot ask the browser itself for a sign of life, so they ask the page. It says this back. */ n: number];

/** Effects and sounds that travel, with the place of x among their arguments. */
export const FX: Record<string, number> = { shatter: 0, peck: 0, crumbs: 0, dust: 0, smoke: 0, sparkle: 0, fond: 0, bubbles: 0, splash: 0, poof: 0, blast: 0, burst: 0, feathers: 0, jaws: 0, breath: 0, mist: 0, stars: 0, sweep: 0, bolt: 0, toll: 0 };
export const AUDIO: Record<string, number> = { play: 1, step: 1, hoof: 1, dig: 1, shatter: 1, place: 1, voice: 2 };

// ------------------------------------------------------------------ numbers in bytes

export const SNAPSHOT = 1, STATE = 2, EDITS = 3, FLOCK = 4;

/** Writes into a buffer that grows with what is put in. */
export class Pen {
  bytes = new Uint8Array(1024);
  private view = new DataView(this.bytes.buffer);
  at = 0;
  need(n: number) { if (this.at + n <= this.bytes.length) return; const b = new Uint8Array(Math.max(this.bytes.length * 2, this.at + n)); b.set(this.bytes); this.bytes = b; this.view = new DataView(b.buffer); }
  u8(v: number) { this.view.setUint8(this.at, v); this.at++; }
  i8(v: number) { this.view.setInt8(this.at, clamp(Math.round(v), -127, 127)); this.at++; }
  u16(v: number) { this.view.setUint16(this.at, v); this.at += 2; }
  i16(v: number) { this.view.setInt16(this.at, clamp(Math.round(v), -32767, 32767)); this.at += 2; }
  u32(v: number) { this.view.setUint32(this.at, v); this.at += 4; }
  f32(v: number) { this.view.setFloat32(this.at, v); this.at += 4; }
  f64(v: number) { this.view.setFloat64(this.at, v); this.at += 8; }
  /** A place in the world, to the millimetre. */
  place(x: number, y: number, z: number) { for (const v of [x, y, z]) { this.view.setInt32(this.at, clamp(Math.round(v * 1024), -2147483647, 2147483647)); this.at += 4; } }
  angle(a: number) { this.i16((angleDelta(0, a) / Math.PI) * 32767); }
  /** 0..1 */
  part(v: number) { this.u8(clamp(Math.round(v * 254), 0, 254)); }
  /** 0..1, or -1 for not at all. */
  maybe(v: number) { this.u8(v < 0 ? 255 : clamp(Math.round(v * 254), 0, 254)); }
  item(key: string | null) { this.u16(key === null ? NONE : NUMBER.get(key) ?? NONE); }
  copy(from: Pen, start: number, n: number) { this.need(n); this.bytes.set(from.bytes.subarray(start, start + n), this.at); this.at += n; }
  done() { return this.bytes.slice(0, this.at); }
}
export class Eye {
  private readonly view: DataView;
  at = 0;
  constructor(b: ArrayBuffer | Uint8Array) { this.view = b instanceof Uint8Array ? new DataView(b.buffer, b.byteOffset, b.byteLength) : new DataView(b); }
  get left() { return this.view.byteLength - this.at; }
  u8() { return this.view.getUint8(this.at++); }
  i8() { return this.view.getInt8(this.at++); }
  u16() { const v = this.view.getUint16(this.at); this.at += 2; return v; }
  i16() { const v = this.view.getInt16(this.at); this.at += 2; return v; }
  u32() { const v = this.view.getUint32(this.at); this.at += 4; return v; }
  f32() { const v = this.view.getFloat32(this.at); this.at += 4; return v; }
  f64() { const v = this.view.getFloat64(this.at); this.at += 8; return v; }
  place(): Triple { const a = this.view.getInt32(this.at) / 1024, b = this.view.getInt32(this.at + 4) / 1024, c = this.view.getInt32(this.at + 8) / 1024; this.at += 12; return [a, b, c]; }
  angle() { return (this.i16() / 32767) * Math.PI; }
  part() { return this.u8() / 254; }
  maybe() { const v = this.u8(); return v === 255 ? -1 : v / 254; }
  item(): string | null { const n = this.u16(); return n === NONE ? null : KEYS[n] ?? null; }
}

// ------------------------------------------------------------------ people, creatures and things

/** What everybody may know about a person. */
export interface PersonState {
  glowing?: boolean; /** What a witch goes by. */ slowed?: boolean; poisoned?: boolean; weakened?: boolean;
  id: number; x: number; y: number; z: number; vy: number; yaw: number; pitch: number; walked: number; pace: number; eye: number;
  swing: number; draw: number; eat: number; health: number; item: string | null; /** In the left hand. */ aside: string | null; gear: (string | null)[];
  sneaking: boolean; flying: boolean; grounded: boolean; climbing: boolean; swimming: boolean; dead: boolean; asleep: boolean; hurt: boolean; sprinting: boolean; burning: boolean; /** There are enchantments on what they hold, in the right hand and in the left. */ runed: boolean; runedLeft: boolean;
  /** The left arm swings; the left hand eats, draws the bow or holds up the shield. */ swingsLeft: boolean; usesLeft: boolean; /** It strokes a dog or a cat. */ pets: boolean; /** On a chair, or whatever else is made for that. */ sits: boolean;
  /** In the air on open wings, and pulled along by a rocket there. On their belly in a gap. */ gliding: boolean; boosting: boolean; prone: boolean; /** A harpoon with Riptide drags them along. */ surging: boolean;
  /** The boat or cart they sit in as far as their computer knows, 0 = none; where that points, and what they want from it. */
  ride: number; turn: number; push: number; side: number;
  /** The creature on whose back they stand, 0 = none, and how far from the middle of it. */
  raft: number; rx: number; rz: number;
}
const FLAGS = ['sneaking', 'flying', 'grounded', 'climbing', 'swimming', 'dead', 'asleep', 'hurt', 'sprinting', 'burning', 'runed', 'runedLeft', 'swingsLeft', 'usesLeft', 'pets', 'sits', 'gliding', 'boosting', 'prone', 'surging', 'glowing', 'slowed', 'poisoned', 'weakened'] as const;
/** The brews that others get to know of, and what those are called above. */
const SIGNS = { glowing: 'glowing', slow: 'slowed', venom: 'poisoned', weak: 'weakened' } as const;
/** How strong a brew is in somebody, as far as others can tell. */
export const shows = (s: PersonState | null, e: EffectKey): number => (s && e in SIGNS && s[SIGNS[e as keyof typeof SIGNS]] ? 1 : 0);
/** What others get to know of the brews in somebody. */
export const signs = (who: { has(e: EffectKey): number }): Pick<PersonState, 'glowing' | 'slowed' | 'poisoned' | 'weakened'> => Object.fromEntries(Object.entries(SIGNS).map(([e, k]) => [k, !!who.has(e as EffectKey)]));
export const PERSON = 58;
export function putPerson(p: Pen, s: PersonState) {
  p.need(PERSON);
  p.u8(s.id);
  p.u32(FLAGS.reduce((n, k, i) => n | (s[k] ? 1 << i : 0), 0));
  p.place(s.x, s.y, s.z);
  p.i8(s.vy * 40);
  p.angle(s.yaw); p.angle(s.pitch);
  p.f32(s.walked);
  p.part(s.pace); p.part(s.eye / 2); p.part(s.swing); p.maybe(s.draw); p.maybe(s.eat);
  p.u8(clamp(Math.ceil(s.health), 0, 20));
  p.item(s.item); p.item(s.aside);
  for (let i = 0; i < 4; i++) p.item(s.gear[i] ?? null);
  p.u32(s.ride); p.angle(s.turn); p.i8(s.push * 100); p.i8(s.side * 100);
  p.u32(s.raft); p.i8(s.rx * 40); p.i8(s.rz * 40);
}
export function getPerson(e: Eye): PersonState {
  const id = e.u8(), f = e.u32(), [x, y, z] = e.place(), vy = e.i8() / 40, yaw = e.angle(), pitch = e.angle(), walked = e.f32(), pace = e.part(), eye = e.part() * 2, swing = e.part(), draw = e.maybe(), eat = e.maybe(), health = e.u8(), item = e.item(), aside = e.item(), gear = [e.item(), e.item(), e.item(), e.item()], ride = e.u32(), turn = e.angle(), push = e.i8() / 100, side = e.i8() / 100, raft = e.u32(), rx = e.i8() / 40, rz = e.i8() / 40;
  const on = Object.fromEntries(FLAGS.map((k, i) => [k, (f & (1 << i)) !== 0])) as Record<(typeof FLAGS)[number], boolean>;
  return { id, x, y, z, vy, yaw, pitch, walked, pace, eye, swing, draw, eat, health, item, aside, gear, ride, turn, push, side, raft, rx, rz, ...on };
}

export interface MobState {
  glowing?: boolean;
  id: number; kind: MobKey; x: number; y: number; z: number; vy: number; yaw: number; headYaw: number; headPitch: number; stride: number; gait: number; graze: number; strike: number; swell: number;
  /** Ticks until grown. */
  grow: number; dye: number; seed: number; gone: number;
  dead: boolean; hurt: boolean; sheared: boolean; /** Would eat now. */ keen: boolean; aloft: boolean; burning: boolean;
  saddled: boolean; sits: boolean; begs: boolean; mad: boolean; /** Carries pollen. */ laden: boolean; /** Carries crates. */ packed: boolean; /** Is being stroked. */ petted: boolean; /** Sleeps in its basket. */ naps: boolean; /** Was told to stay. */ waits: boolean; /** Wears old clothes with patches on them. */ poor: boolean;
  /** Which of its colours it has, and that of its collar. */
  coat: number; collar: number;
  /** Who rides it, and whose it is: 0 = nobody, ABSENT = somebody who is not here. */
  rider: number; owner: number;
  /** Health left, 0..1, and how fast and how high it is, 0..255. */
  life: number; gift: [number, number];
  /** Number of the person it has its eye on, 0 = nobody, and what it holds. */
  aim: number; held: string | null;
  /** What somebody does, and how many metres above their feet they sit: hundredths of them travel. */
  act: Doing; high: number;
}
export const ABSENT = 255;
const MARKS = ['dead', 'hurt', 'sheared', 'keen', 'aloft', 'burning', 'saddled', 'sits', 'begs', 'mad', 'laden', 'packed', 'petted', 'naps', 'waits', 'poor'] as const;
export const MOB = 48;
export function putMob(p: Pen, s: MobState) {
  p.need(MOB);
  p.u32(s.id);
  p.u8(KINDS.indexOf(s.kind));
  p.u16(MARKS.reduce((n, k, i) => n | (s[k] ? 1 << i : 0), 0));
  p.place(s.x, s.y, s.z);
  p.i8(s.vy * 40);
  p.angle(s.yaw);
  p.i8(s.headYaw * 100); p.i8(s.headPitch * 100);
  p.f32(s.stride);
  p.part(s.gait); p.part(s.graze); p.part(s.strike); p.part(s.swell);
  // All sixteen marks are in use. Dye colours fit below the high bit.
  p.u16(s.grow); p.u8(s.dye | (s.glowing ? 128 : 0)); p.u8(Math.floor(s.seed * 255)); p.u8(Math.min(255, s.gone));
  p.u8((s.coat & 15) | (s.collar << 4)); p.u8(s.rider); p.u8(s.owner); p.part(s.life); p.u8(s.gift[0]); p.u8(s.gift[1]); p.u8(s.aim); p.item(s.held); p.u8(actNo(s.act)); p.u8(Math.round(s.high * 100));
}
export function getMob(e: Eye): MobState {
  const id = e.u32(), kind = KINDS[e.u8()] ?? 'drumlin', f = e.u16(), [x, y, z] = e.place(), vy = e.i8() / 40, yaw = e.angle(), headYaw = e.i8() / 100, headPitch = e.i8() / 100, stride = e.f32(), gait = e.part(), graze = e.part(), strike = e.part(), swell = e.part(), grow = e.u16(), dye = e.u8(), seed = e.u8() / 255, gone = e.u8(), hue = e.u8(), rider = e.u8(), owner = e.u8(), life = e.part(), gift: [number, number] = [e.u8(), e.u8()], aim = e.u8(), held = e.item(), act = actOf(e.u8()), high = e.u8() / 100;
  const on = Object.fromEntries(MARKS.map((k, i) => [k, (f & (1 << i)) !== 0])) as Record<(typeof MARKS)[number], boolean>;
  return { id, kind, x, y, z, vy, yaw, headYaw, headPitch, stride, gait, graze, strike, swell, grow, dye: dye & 127, ...(dye & 128 && { glowing: true }), seed, gone, coat: hue & 15, collar: hue >> 4, rider, owner, life, gift, aim, held, act, high, ...on };
}

export interface DropState { id: number; x: number; y: number; z: number; key: string; n: number; wear: number; age: number; seed: number; ready: boolean; /** 1 when there are enchantments on it, 2 when it only has a name of its own. */ lore: number; /** Who is pocketing it, 0 = nobody. */ by: number }
export const DROP = 26;
export function putDrop(p: Pen, s: DropState) { p.need(DROP); p.u32(s.id); p.place(s.x, s.y, s.z); p.item(s.key); p.u8(s.n); p.u16(s.wear); p.u16(s.age); p.u8(Math.floor(s.seed * 255)); p.u8((s.ready ? 1 : 0) | (s.lore << 1)); p.u8(s.by); }
export function getDrop(e: Eye): DropState { const id = e.u32(), [x, y, z] = e.place(), key = e.item() ?? 'dirt', n = e.u8(), wear = e.u16(), age = e.u16(), seed = e.u8() / 255, f = e.u8(); return { id, x, y, z, key, n, wear, age, seed, ready: (f & 1) !== 0, lore: f >> 1, by: e.u8() }; }

export interface OrbState { id: number; x: number; y: number; z: number; n: number }
export const ORB = 18;
export function putOrb(p: Pen, s: OrbState) { p.need(ORB); p.u32(s.id); p.place(s.x, s.y, s.z); p.u16(s.n); }
export function getOrb(e: Eye): OrbState { const id = e.u32(), [x, y, z] = e.place(); return { id, x, y, z, n: e.u16() }; }

export interface FallState { id: number; x: number; y: number; z: number; v: number }
export const FALL = 18;
export function putFall(p: Pen, s: FallState) { p.need(FALL); p.u32(s.id); p.place(s.x, s.y, s.z); p.u16(s.v); }
export function getFall(e: Eye): FallState { const id = e.u32(), [x, y, z] = e.place(); return { id, x, y, z, v: e.u16() }; }

export interface ShotState { id: number; kind: Missile; item?: string; fire?: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number; seed: number; stuck: boolean; keep: boolean; /** On its way back to whoever threw it, and it has enchantments on it. */ home?: boolean; gleam?: boolean; /** Whom it goes back to. */ to?: number; /** A creature has sent it. */ wild?: boolean }
export const SHOT = 30;
export function putShot(p: Pen, s: ShotState) { p.need(SHOT); p.u32(s.id); p.u8(MISSILES.indexOf(s.kind)); p.u8((s.stuck ? 2 : 0) | (s.keep ? 4 : 0) | (s.fire ? 8 : 0) | (s.home ? 16 : 0) | (s.gleam ? 32 : 0) | (s.wild ? 64 : 0)); p.place(s.x, s.y, s.z); p.i16(s.vx * 4096); p.i16(s.vy * 4096); p.i16(s.vz * 4096); p.u16(Math.min(65535, s.age)); p.u8(Math.floor(s.seed * 255)); p.item(s.item ?? null); p.u8(s.to ?? 0); }
export function getShot(e: Eye): ShotState { const id = e.u32(), kind = MISSILES[e.u8()] ?? 'stone', f = e.u8(), [x, y, z] = e.place(); const s: ShotState = { id, kind, stuck: (f & 2) !== 0, keep: (f & 4) !== 0, x, y, z, vx: e.i16() / 4096, vy: e.i16() / 4096, vz: e.i16() / 4096, age: e.u16(), seed: e.u8() / 255 }, item = e.item(), to = e.u8(); if (item) s.item = item; if (f & 8) s.fire = 1; if (f & 16) s.home = true; if (f & 32) s.gleam = true; if (f & 64) s.wild = true; if (to) s.to = to; return s; }

export interface RideState { id: number; kind: RideKind; x: number; y: number; z: number; yaw: number; pitch: number; shake: number; lit: boolean; /** Who sits where, 0 = nobody. */ riders: [number, number]; row: [number, number] }
export const RIDE = 27;
export function putRide(p: Pen, s: RideState) { p.need(RIDE); p.u32(s.id); p.u8(RIDES.indexOf(s.kind)); p.u8(s.lit ? 1 : 0); p.place(s.x, s.y, s.z); p.angle(s.yaw); p.angle(s.pitch); p.part(s.shake); p.u8(s.riders[0]); p.u8(s.riders[1]); p.i8(s.row[0] * 100); p.i8(s.row[1] * 100); }
export function getRide(e: Eye): RideState { const id = e.u32(), kind = RIDES[e.u8()] ?? 'cart', lit = e.u8() === 1, [x, y, z] = e.place(); return { id, kind, lit, x, y, z, yaw: e.angle(), pitch: e.angle(), shake: e.part(), riders: [e.u8(), e.u8()], row: [e.i8() / 100, e.i8() / 100] }; }

/** One end of a rope: an animal, a vehicle or a person by number, or the place of a post. */
export type EndState = { kind: 'mob' | 'ride' | 'person'; id: number } | { kind: 'post'; x: number; y: number; z: number };
export interface TetherState { id: number; a: EndState; b: EndState }
const ENDS = ['mob', 'ride', 'person', 'post'] as const;
export const TETHER = 30;
export function putTether(p: Pen, s: TetherState) {
  p.need(TETHER);
  p.u32(s.id);
  for (const e of [s.a, s.b]) { p.u8(ENDS.indexOf(e.kind)); for (const v of e.kind === 'post' ? [e.x, e.y, e.z] : [e.id, 0, 0]) p.u32(v >>> 0); }
}
export function getTether(e: Eye): TetherState {
  const id = e.u32(), end = (): EndState => { const kind = ENDS[e.u8()] ?? 'post', x = e.u32(), y = e.u32() | 0, z = e.u32() | 0; return kind === 'post' ? { kind, x: x | 0, y, z } : { kind, id: x }; };
  return { id, a: end(), b: end() };
}

export interface Snapshot { tick: number; clock: number; days: number; sky: [closed: number, black: number]; people: PersonState[]; mobs: MobState[]; drops: DropState[]; falling: FallState[]; shots: ShotState[]; rides: RideState[]; orbs: OrbState[]; tethers: TetherState[] }
/** How many kinds of records there are in a snapshot. */
export const GROUPS = 8;
/** Head of a snapshot; the counted records follow in this order. */
export function putHead(p: Pen, tick: number, clock: number, days: number, sky: readonly [closed: number, black: number], counts: readonly number[]) { p.need(13 + 2 * GROUPS); p.u8(SNAPSHOT); p.u32(tick); p.u16(clock); p.u32(days); p.part(sky[0]); p.part(sky[1]); for (const n of counts) p.u16(n); }
export function getSnapshot(e: Eye): Snapshot {
  const tick = e.u32(), clock = e.u16(), days = e.u32(), sky: Snapshot['sky'] = [e.part(), e.part()], n = Array.from({ length: GROUPS }, () => e.u16());
  const many = <T>(k: number, one: (e: Eye) => T): T[] => Array.from({ length: k }, () => one(e));
  return { tick, clock, days, sky, people: many(n[0]!, getPerson), mobs: many(n[1]!, getMob), drops: many(n[2]!, getDrop), falling: many(n[3]!, getFall), shots: many(n[4]!, getShot), rides: many(n[5]!, getRide), orbs: many(n[6]!, getOrb), tethers: many(n[7]!, getTether) };
}

/** What a bird or an insect does from now on. Said once; everybody works out the movement from it. */
export interface FlierState { id: number; kind: WildKey; look: number; seed: number; plan: Plan }
export const FLIER = 58;
export function putFlier(p: Pen, s: FlierState) {
  const q = s.plan;
  p.need(FLIER);
  p.u32(s.id); p.u8(WILDS.indexOf(s.kind)); p.u8(s.look); p.u8(Math.floor(s.seed * 255)); p.u8(q.act);
  p.u32(q.t0); p.u16(Math.min(65535, q.span));
  p.place(q.x, q.y, q.z); p.place(q.X, q.Y, q.Z);
  for (const v of [q.u, q.v, q.w, q.U, q.V, q.W]) p.i16(v * 4096);
  p.f32(q.a); p.f32(q.b);
}
export function getFlier(e: Eye): FlierState {
  const id = e.u32(), kind = WILDS[e.u8()] ?? 'sparrow', look = e.u8(), seed = e.u8() / 255, act = e.u8(), t0 = e.u32(), span = e.u16(), [x, y, z] = e.place(), [X, Y, Z] = e.place(), way = () => e.i16() / 4096, u = way(), v = way(), w = way(), U = way(), V = way(), W = way();
  return { id, kind, look, seed, plan: { act: act > Act.Paddle ? Act.Hover : act, t0, span, x, y, z, u, v, w, X, Y, Z, U, V, W, a: e.f32(), b: e.f32() } };
}
/** News of the birds and insects around somebody: who does something new, and who is not there any more. */
export function putFlock(p: Pen, tick: number, news: readonly FlierState[], gone: readonly number[]) { p.at = 0; p.need(9); p.u8(FLOCK); p.u32(tick); p.u16(news.length); p.u16(gone.length); for (const s of news) putFlier(p, s); p.need(gone.length * 4); for (const id of gone) p.u32(id); }
export function getFlock(e: Eye): { tick: number; news: FlierState[]; gone: number[] } { const tick = e.u32(), n = e.u16(), m = e.u16(); return { tick, news: Array.from({ length: n }, () => getFlier(e)), gone: Array.from({ length: m }, () => e.u32()) }; }

/** All changes made to the world so far: per chunk its key, a count, and voxel index with value. */
export function putEdits(edits: ReadonlyMap<number, ReadonlyMap<number, number>>): Uint8Array {
  const p = new Pen();
  p.u8(EDITS);
  for (const [k, m] of edits) { p.need(12 + m.size * 6); p.f64(k); p.u32(m.size); for (const [i, v] of m) { p.u32(i); p.u16(v); } }
  return p.done();
}
export function getEdits(e: Eye, into: Map<number, Map<number, number>>) { while (e.left > 0) { const k = e.f64(), n = e.u32(), m = new Map<number, number>(); for (let i = 0; i < n; i++) { const at = e.u32(); m.set(at, e.u16()); } into.set(k, m); } }
