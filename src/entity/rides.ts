import * as THREE from 'three';
import { angleDelta, clamp } from '../core/math.ts';
import { clean, type Slot } from '../game/inventory.ts';
import { Mover, clear, free, moveBy, sense, unearth } from '../game/physics.ts';
import { along, isRail, onwards, reach, shapeOf } from '../game/rails.ts';
import type { Person, Stage } from '../game/stage.ts';
import type { Mob } from './mobs.ts';
import type { Tied } from './tethers.ts';
import type { BoxRenderer } from '../render/boxes.ts';
import type { FrameInfo } from '../render/engine.ts';
import type { PartLight } from '../render/fur.ts';
import { rideModel } from '../render/models.ts';
import * as B from '../world/blocks.ts';
import { chunkKey, type Chunk } from '../world/world.ts';
import { BODIES, lightOn, swayOf, type BodyKey, type Sway } from './body.ts';
import { PACE, paces } from './gait.ts';

export const RIDES = ['oak_boat', 'birch_boat', 'pine_boat', 'blossom_boat', 'cart', 'crate_cart', 'kiln_cart', 'hopper_cart', 'oak_crate_boat', 'birch_crate_boat', 'pine_crate_boat', 'blossom_crate_boat', 'keg_cart'] as const;
export type RideKind = (typeof RIDES)[number];
export const isRide = (key: string): key is RideKind => (RIDES as readonly string[]).includes(key);
const roomIn = (kind: RideKind) => (kind.includes('crate') ? 27 : kind === 'hopper_cart' ? 5 : 0);
/** Fastest a cart gets, in blocks per tick. */
const TOP = 0.4, STEEP = 0.0078, COAL = 3600;
/** How deep a boat lies in the water. */
const DRAUGHT = 0.36;

/** Where on the rails a cart is: the cell, and how far from its end 0 to its end 1. */
export interface Track { x: number; y: number; z: number; t: number }

/** A boat or a cart. */
export class Ride {
  readonly id: number;
  readonly kind: RideKind;
  readonly m: Mover;
  readonly boat: boolean;
  /** 0 points towards -z, like the view of a person. */
  yaw = 0;
  yawPrev = 0;
  pitch = 0;
  pitchPrev = 0;
  /** How it still turns, in radians per tick. */
  spin = 0;
  /** Speed along the rail, positive from end 0 towards end 1. */
  v = 0;
  rail: Track | null = null;
  /** Damage taken lately; it shakes and in the end falls apart. */
  harm = 0;
  shake = 0;
  readonly riders: (Person | null)[];
  /** What it carries. */
  slots: Slot[] | null;
  fuel = 0;
  /** It came with the world, and nobody has put it down. */
  old = false;
  /** It has been put away together with the land it stood on. */
  away = false;
  /** Ticks until a keg on wheels goes off, 0 = it is not lit. */
  fuse = 0;
  /** The way a kiln cart wants to go. */
  head: [number, number] = [0, 0];
  /** Strokes of the oars, left and right: how hard, and where in the movement. */
  readonly row: [number, number] = [0, 0];
  readonly oars: [number, number] = [0, 0];
  readonly oarsPrev: [number, number] = [0, 0];
  constructor(id: number, kind: RideKind) {
    this.id = id; this.kind = kind; this.boat = kind.endsWith('_boat');
    this.m = this.boat ? new Mover(1.375, 0.5625) : new Mover(0.98, 0.7);
    const room = roomIn(kind);
    this.riders = this.boat ? (room ? [null] : [null, null]) : kind === 'cart' ? [null] : [];
    this.slots = room ? Array(room).fill(null) : null;
  }
  get lit() { return this.fuel > 0 || this.fuse > 0; }
  /** Moves the picture of the last tick on, before something new happens. */
  settle() { const { m } = this; m.px = m.x; m.py = m.y; m.pz = m.z; this.yawPrev = this.yaw; this.pitchPrev = this.pitch; this.oarsPrev[0] = this.oars[0]; this.oarsPrev[1] = this.oars[1]; }
}

/** Animals are numbered as vehicles from here on. */
export const STEED = 0x80000000;
/** The back of an animal, as something to sit on. */
export class Steed {
  readonly mob: Mob;
  constructor(mob: Mob) { this.mob = mob; }
  get id() { return STEED + this.mob.id; }
  get m() { return this.mob.body; }
  /** Like that of a boat, 0 points towards -z. */
  get yaw() { return this.mob.yaw - Math.PI; }
  get yawPrev() { return this.mob.yawPrev - Math.PI; }
  /** What is in the crates on its back. */
  get slots() { return this.mob.packs; }
  set slots(s: Slot[] | null) { this.mob.packs = s; }
  get kind() { return 'packs' as const; }
}
/** How high one sits on whom, and how far in front of the middle. */
const backOf = (m: Mob): readonly [number, number] => m.spec.back ?? [1, 0];

export interface RideSave { kind: RideKind; x: number; y: number; z: number; yaw: number; v: number; slots: Slot[] | null; fuel: number; old?: true; tied?: Tied }

/** Height of a seat above the bottom, and how far below it the feet of somebody standing would be. */
const seatOf = (r: Ride | Steed) => (r instanceof Steed ? backOf(r.mob)[0] - (r.mob.saddled ? 0 : 0.07) - 0.75 : (r.boat ? 0.42 : 0.34) - 0.68);
/** Where a seat is relative to the ride: forward of its middle. */
const fore = (r: Ride | Steed, i: number) => (r instanceof Steed ? backOf(r.mob)[1] : !r.boat ? 0 : r.slots ? 0.16 : r.riders[1] ? (i ? -0.55 : 0.2) : 0.05);

/** What the back of an animal does to whoever sits on it: how far it has carried them off their place in the world, where it points, how it goes and where in its stride it is. */
export interface Perch extends Sway { heading: number; trot: number; run: number; stride: number; /** How much of `tip` whoever sits there nods along with. In flight they keep their eyes on where they are going. */ nod: number }
/** `alpha` is a moment between two ticks. */
export function perchOf(m: Mob, alpha: number, now: number): Perch {
  const mo = m.motion(alpha, now), [y, z] = backOf(m), k = m.spec.scale ?? 1, s = swayOf(BODIES[m.kind as BodyKey], mo, y / k, z / k), heading = m.yawPrev + angleDelta(m.yawPrev, m.yaw) * alpha, sin = Math.sin(heading), cos = Math.cos(heading), [trot, canter, gallop] = m.spec.equine ? paces(mo.gait * PACE) : [0, 0, 0];
  return { ...s, x: (s.x * cos + s.z * sin) * k, y: s.y * k, z: (s.z * cos - s.x * sin) * k, heading, trot: trot * (1 - canter) * (1 - mo.aloft), run: canter * (0.55 + 0.45 * gallop), stride: mo.stride, nod: s.tip * (1 - (mo.wings ? mo.wings.open * mo.aloft : 0)) };
}

const mtx = new THREE.Matrix4(), parts = [mtx, new THREE.Matrix4(), new THREE.Matrix4()], BOAT = [0, 1, 2], CART = [0], t = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), p = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
const light: PartLight = { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 };

/** All boats and carts of a world. */
export class Rides {
  /** Those in the land around people. */
  list: Ride[] = [];
  /** Those in pieces of the world that are put away, by piece. */
  private asleep = new Map<number, RideSave[]>();
  private next = 1;
  protected readonly game: Stage;
  constructor(game: Stage) { this.game = game; }

  // ------------------------------------------------------------ finding

  byId(id: number): Ride | undefined { return this.list.find((r) => r.id === id); }
  /** Whatever carries things under this number, on wheels, on the water or on four legs. */
  bearer(id: number): Ride | Steed | undefined { return id >= STEED ? this.game.mobs.list.find((m) => m.seat.id === id && !m.dead && m.packs)?.seat : this.byId(id); }
  of(who: Person): Ride | Steed | null { return this.list.find((r) => r.riders.includes(who)) ?? this.game.mobs.list.find((m) => m.rider === who)?.seat ?? null; }
  /** The cart on the rail of a cell, or whatever is in it; `holds`: only one that carries things. */
  over(x: number, y: number, z: number, holds = false): Ride | null {
    for (const r of this.list) {
      if (r.boat || (holds && !r.slots)) continue;
      const c = r.rail ?? { x: Math.floor(r.m.x), y: Math.floor(r.m.y + 0.1), z: Math.floor(r.m.z) };
      if (c.x === x && c.y === y && c.z === z) return r;
    }
    return null;
  }

  // ------------------------------------------------------------ coming and going

  launch(key: string, x: number, y: number, z: number, yaw: number, id = this.next++): Ride | null {
    if (!isRide(key)) return null;
    const r = new Ride(id, key);
    r.m.put(x, y, z);
    r.yaw = r.yawPrev = yaw;
    this.list.push(r);
    if (!r.boat && this.embark(r)) for (let i = 0; i < 8; i++) this.place(r);
    r.settle();
    return r;
  }
  /** Somebody gets on. Returns false when there is no seat left. */
  mount(r: Ride | Steed, who: Person): boolean {
    if (r instanceof Steed) {
      if (r.mob.rider || r.mob.dead || r.mob.grow || who.dead || this.of(who)) return false;
      r.mob.rider = who;
      const { tethers } = this.game, rope = tethers.of(r.mob);
      if (rope && (r.mob.guided || tethers.other(rope, r.mob) === who)) tethers.release(rope, who); // nobody rides off with a rope around its neck
      return true;
    }
    const i = r.riders.indexOf(null);
    if (i < 0 || who.dead || this.of(who)) return false;
    r.riders[i] = who;
    return true;
  }
  alight(who: Person) {
    const r = this.of(who);
    if (!r) return;
    if (r instanceof Steed) { r.mob.rider = null; return; }
    r.riders[r.riders.indexOf(who)] = null;
    if (r.boat && r.riders[1] && !r.riders[0]) { r.riders[0] = r.riders[1]; r.riders[1] = null; }
  }
  /** Lets the rider of an animal have their way with it. */
  guide(m: Mob) { m.drive(m.rider?.steer ?? null); }
  /** Blows add up until it breaks. */
  strike(r: Ride, amount: number, by: Person | null) {
    const g = this.game, { m } = r;
    r.harm += amount * 10;
    r.shake = 1;
    g.audio.dig(r.boat ? 'wood' : 'metal', m.x, m.y + 0.3, m.z);
    if (r.harm <= 40 && !by?.creative) return;
    if (r.kind === 'keg_cart' && !by) { if (!r.fuse) r.fuse = g.rng.int(5, 20); return; } // another blast
    this.list = this.list.filter((o) => o !== r);
    r.riders.fill(null);
    if (!by?.creative) g.things.drop(m.x, m.y + 0.3, m.z, { key: r.kind, n: 1 });
    for (const s of r.slots ?? []) if (s) g.things.drop(m.x, m.y + 0.4, m.z, s);
    g.audio.shatter(r.boat ? 'wood' : 'metal', m.x, m.y + 0.3, m.z);
    for (let i = 0; i < 3; i++) g.fx.dust(m.x + g.rng.range(-0.4, 0.4), m.y + 0.3, m.z + g.rng.range(-0.4, 0.4), r.boat ? B.OAK_PLANKS : B.IRON_BLOCK, 5);
  }
  /** The wind takes hold of it. On rails a cart goes forwards or backwards, and nowhere else, but with all of its might. What it cannot run right away it keeps for later. */
  shove(r: Ride, x: number, y: number, z: number) {
    const { m } = r;
    if (r.rail) { const [dx, dz] = this.course(r), vx = r.v * dx + x, vz = r.v * dz + z; r.v = Math.min(2, Math.hypot(vx, vz)) * (vx * dx + vz * dz < 0 ? -1 : 1); return; }
    m.vx += x; m.vy += y; m.vz += z;
    m.loft();
  }
  /** Which way the rail leads on which it stands. */
  private course(r: Ride): [number, number] { const c = r.rail!, a = along(shapeOf(this.game.get(c.x, c.y, c.z)), c.t); return [a.dx, a.dz]; }
  /** Puts coal into a kiln cart; it runs away from whoever did it. */
  stoke(r: Ride, from: { x: number; z: number }) {
    if (r.kind === 'keg_cart') { this.light(r); return; }
    r.fuel = Math.min(32000, r.fuel + COAL); const dx = r.m.x - from.x, dz = r.m.z - from.z, l = Math.hypot(dx, dz) || 1; r.head = [dx / l, dz / l];
  }
  private light(r: Ride) { if (r.fuse) return; r.fuse = 80; this.game.audio.play('fuse', r.m.x, r.m.y + 0.8, r.m.z, 0.8); }

  /** How many people have put down, wherever that was; those that came with the world do not count. */
  get launched(): number { let n = 0; for (const r of this.list) if (!r.old) n++; for (const l of this.asleep.values()) for (const s of l) if (!s.old) n++; return n; }

  /** A piece of the world comes up, and whatever stands in it. */
  arrive(c: Chunk) { const k = chunkKey(c.cx, c.cz), l = this.asleep.get(k); if (l) { this.asleep.delete(k); for (const s of l) { const r = this.wake(s); if (r.boat) unearth(this.game.get, r.m); } } }
  /** A piece of the world is being put away together with whatever stands in it, unless somebody sits in that. */
  leave(c: Chunk) {
    this.list = this.list.filter((r) => {
      if (Math.floor(r.m.x) >> 5 !== c.cx || Math.floor(r.m.z) >> 5 !== c.cz || r.riders.some(Boolean)) return true;
      this.rest(this.keep(r));
      r.away = true;
      return false;
    });
  }
  private rest(s: RideSave) { const k = chunkKey(Math.floor(s.x) >> 5, Math.floor(s.z) >> 5), l = this.asleep.get(k); if (l) l.push(s); else this.asleep.set(k, [s]); }

  // ------------------------------------------------------------ twenty times a second

  tick() {
    const g = this.game, bang: Ride[] = [];
    for (const r of this.list) {
      r.settle();
      this.calm(r);
      r.riders.forEach((who) => { if (who && (who.dead || !g.people.includes(who))) this.alight(who); });
      if (!g.world.loaded(Math.floor(r.m.x), Math.floor(r.m.z))) continue;
      if (r.boat) { if (!this.helmed(r)) this.sail(r); } else this.roll(r);
      if (r.m.y < -20) r.harm = 1e3;
      if (r.fuse > 0) { if (r.fuse % 4 === 0) g.fx.smoke(r.m.x, r.m.y + 1.3, r.m.z, 1); if (--r.fuse === 0) { r.harm = 1e3; bang.push(r); } }
    }
    if (bang.length) { this.list = this.list.filter((r) => !bang.includes(r)); for (const r of bang) g.explode(r.m.x, r.m.y + 0.06, r.m.z, 4, 'TNT'); }
    this.bump();
    for (const r of this.list) this.seat(r);
    this.hold();
    if (this.list.some((r) => r.harm >= 1e3)) this.list = this.list.filter((r) => r.harm < 1e3);
  }
  protected calm(r: Ride) { if (r.harm > 0) r.harm = Math.max(0, r.harm - 1); r.shake = Math.max(0, r.shake - 0.1); r.m.rests(r.m.onGround || r.m.wet > 0); }
  /** Does somebody elsewhere steer this boat? */
  protected helmed(_r: Ride): boolean { return false; }

  /** Keeps riders in the saddle. */
  protected hold() {
    for (const { rider: who, body: m, seat: r, sag, sagPrev, yaw, yawPrev } of this.game.mobs.list) {
      if (!who) continue;
      const b = who.body, h = seatOf(r), f = fore(r, 0);
      b.px = m.px + Math.sin(yawPrev) * f; b.py = m.py + h + sagPrev; b.pz = m.pz + Math.cos(yawPrev) * f;
      b.x = m.x + Math.sin(yaw) * f; b.y = m.y + h + sag; b.z = m.z + Math.cos(yaw) * f;
      b.vx = b.vy = b.vz = b.fallen = b.wet = b.hot = 0;
      b.onGround = true;
    }
  }
  /** Takes everybody on board along. */
  protected seat(r: Ride) {
    const { m } = r, h = seatOf(r);
    r.riders.forEach((who, i) => {
      if (!who) return;
      const b = who.body, f = fore(r, i);
      b.px = m.px - Math.sin(r.yawPrev) * f; b.py = m.py + h; b.pz = m.pz - Math.cos(r.yawPrev) * f;
      b.x = m.x - Math.sin(r.yaw) * f; b.y = m.y + h; b.z = m.z - Math.cos(r.yaw) * f;
      b.vx = b.vy = b.vz = b.fallen = b.wet = b.hot = 0;
      b.onGround = true;
    });
  }
  /** Puts a boat where its helmsman says it is. */
  protected follow(r: Ride, who: Person, yaw: number) { const f = fore(r, 0), b = who.body; r.yaw += angleDelta(r.yaw, yaw); r.m.x = b.x + Math.sin(r.yaw) * f; r.m.y = b.y - seatOf(r); r.m.z = b.z + Math.cos(r.yaw) * f; }

  // boats float, glide and are rowed
  protected sail(r: Ride) {
    const g = this.game, { m } = r, helm = r.riders[0]?.steer ?? null;
    sense(g.get, m, 0.012);
    const afloat = m.wet > 0.02, under = B.BLOCKS[g.get(Math.floor(m.x), Math.floor(m.y - 0.1), Math.floor(m.z)) & 255]!.slip || 0.6;
    const glide = afloat ? 0.9 : m.onGround ? (helm ? under / 2 : under) : 0.9;
    m.vx *= glide; m.vz *= glide;
    r.spin *= glide;
    m.vy -= 0.04;
    if (afloat) { m.vy = (m.vy + Math.min(1.6, m.wet / DRAUGHT) * 0.0615) * 0.75; if (m.wet > 0.9) m.vy = Math.min(0.12, m.vy + 0.02); }
    r.row[0] = r.row[1] = 0;
    if (helm) {
      const f = clamp(helm.forward, -1, 1), s = clamp(helm.strafe, -1, 1), dry = afloat || m.onGround ? 1 : 0.3;
      r.spin -= s * 0.0175 * dry;
      const go = (f > 0 ? f * 0.04 : f * 0.008) + (Math.abs(s) > 0.3 && Math.abs(f) < 0.1 ? 0.005 : 0);
      m.vx -= Math.sin(r.yaw) * go; m.vz -= Math.cos(r.yaw) * go;
      r.row[0] = clamp(f + s, -1, 1); r.row[1] = clamp(f - s, -1, 1);
    }
    r.yaw += r.spin;
    const fell = m.fallen;
    moveBy(g.get, m, m.vx, m.vy, m.vz);
    if (afloat) m.fallen = 0;
    if (m.landed > 0) this.touchdown(r, Math.max(fell, m.landed));
    this.stroke(r, afloat);
  }
  protected touchdown(r: Ride, fell: number) { if (fell > 0.4) this.game.audio.step('wood', r.m.x, r.m.y, r.m.z, Math.min(1, 0.3 + fell * 0.1)); }
  /** The oars move, and drip. */
  protected stroke(r: Ride, afloat: boolean) {
    const g = this.game, { m } = r;
    for (const i of [0, 1] as const) {
      const k = r.row[i], was = r.oars[i];
      if (Math.abs(k) < 0.1) continue;
      r.oars[i] += k * 0.26;
      if (!afloat || Math.floor(was / (Math.PI * 2) + 0.75) === Math.floor(r.oars[i] / (Math.PI * 2) + 0.75)) continue;
      const s = i ? 1.15 : -1.15, x = m.x + Math.cos(r.yaw) * s, z = m.z - Math.sin(r.yaw) * s;
      g.fx.splash(x, m.y + m.wet, z, 0.22);
      g.audio.play('row', x, m.y + 0.2, z, 0.4);
    }
  }

  // carts know only forwards and backwards while they are on rails
  /** Sets a cart on the rail it stands on, if there is one. */
  private embark(r: Ride): boolean {
    const { get } = this.game, { m } = r, x = Math.floor(m.x), z = Math.floor(m.z);
    for (const y of [Math.floor(m.y + 0.05), Math.floor(m.y - 0.4)]) {
      const v = get(x, y, z);
      if (!isRail(v)) continue;
      const shape = shapeOf(v);
      let best = 0.5, d = Infinity;
      for (let k = 0; k <= 8; k++) { const a = along(shape, k / 8), l = (x + a.x - m.x) ** 2 + (z + a.z - m.z) ** 2; if (l < d) { d = l; best = k / 8; } }
      const a = along(shape, best);
      r.v = m.vx * a.dx + m.vz * a.dz;
      r.rail = { x, y, z, t: best };
      m.vx = m.vy = m.vz = m.fallen = 0;
      this.place(r);
      return true;
    }
    return false;
  }
  /** Brings body and attitude in line with the place on the rail. */
  private place(r: Ride) {
    const c = r.rail!, { m } = r, a = along(shapeOf(this.game.get(c.x, c.y, c.z)), c.t);
    m.x = c.x + a.x; m.y = c.y + a.y; m.z = c.z + a.z;
    m.onGround = true;
    // the front stays the front, whichever way it rolls
    let yaw = Math.atan2(-a.dx, -a.dz), pitch = Math.atan2(a.dy, 1);
    if (Math.abs(angleDelta(r.yaw, yaw)) > Math.PI / 2) { yaw += Math.PI; pitch = -pitch; }
    r.yaw += angleDelta(r.yaw, yaw) * 0.6;
    r.pitch += (pitch - r.pitch) * 0.5;
  }
  private roll(r: Ride) {
    const g = this.game, { m } = r, driver = r.riders[0]?.steer ?? null, most = Math.max(TOP, Math.abs(r.v));
    if (r.fuel > 0) { r.fuel--; if (g.tick % 6 === 0) g.fx.smoke(m.x, m.y + 1.05, m.z, 1); }
    let c = r.rail;
    if (c && !isRail(g.get(c.x, c.y, c.z))) { r.rail = c = null; m.vx = -Math.sin(r.yaw) * r.v; m.vz = -Math.cos(r.yaw) * r.v; m.onGround = false; }
    if (!c) {
      sense(g.get, m);
      const slow = (k: number) => { m.vx *= k; m.vy *= k; m.vz *= k; };
      m.vx = clamp(m.vx, -TOP, TOP); m.vy -= m.wet > 0.2 ? 0.005 : 0.04; m.vz = clamp(m.vz, -TOP, TOP);
      if (m.onGround) slow(0.5);
      moveBy(g.get, m, m.vx, m.vy, m.vz);
      if (!m.onGround) slow(0.95);
      r.pitch *= 0.7;
      if (m.landed > 0.5) g.audio.step('metal', m.x, m.y, m.z, 0.7);
      this.embark(r);
      return;
    }
    const v = g.get(c.x, c.y, c.z), shape = shapeOf(v), a = along(shape, c.t);
    if (shape > 1 && shape < 6) r.v += STEEP;
    if ((v & 255) === B.DRIVE_RAIL) {
      if (!((v >> 8) & 16)) { r.v *= 0.5; if (Math.abs(r.v) < 0.03) r.v = 0; }
      else if (Math.abs(r.v) > 0.01) r.v += Math.sign(r.v) * 0.06;
      else { const [p0, p1] = B.RAIL_ENDS[shape]!, wall = (at: readonly [number, number, number]) => B.CONDUCT[g.get(c!.x + at[0], c!.y, c!.z + at[2]) & 255] === 1; if (wall(p0!)) r.v = 0.02; else if (wall(p1!)) r.v = -0.02; }
    }
    const trigger = (v & 255) === B.TRIGGER_RAIL && ((v >> 8) & 16) !== 0;
    if (trigger) {
      for (const who of r.riders) if (who) { this.alight(who); r.shake = 1; }
      if (r.kind === 'keg_cart') this.light(r);
    }
    if (r.fuel > 0) { const want = Math.sign(r.head[0] * a.dx + r.head[1] * a.dz) || 1; r.v = r.v * 0.8 + want * 0.044; r.head = [a.dx * want, a.dz * want]; }
    if (driver && driver.forward > 0.3 && Math.abs(r.v) < 0.1) r.v += (-Math.sin(driver.yaw) * a.dx - Math.cos(driver.yaw) * a.dz) * 0.02;
    r.v = clamp(r.v * (r.riders[0] ? 0.997 : r.slots ? 0.98 : r.fuel > 0 ? 1 : 0.96), -most, most);
    if (Math.abs(r.v) < 0.0005) r.v = 0;
    this.travel(r, c);
    if (r.rail) this.place(r);
    if (r.kind === 'hopper_cart' && r.rail && g.tick % 4 === 0 && !trigger) this.gather(r, r.rail);
  }
  private gather(r: Ride, c: Track) { const own = r.slots!, g = this.game; if (g.sim.machines.draw(own, c.x, c.y + 1, c.z)) return; g.sim.machines.draw(own, c.x, c.y, c.z); }
  /** Rolls on along the rails, from cell to cell. */
  private travel(r: Ride, c: Track) {
    const { get } = this.game, { m } = r;
    let way = clamp(r.v, -TOP, TOP);
    for (let guard = 0; way && guard < 4; guard++) {
      const shape = shapeOf(get(c.x, c.y, c.z)), long = reach(shape), end = way > 0 ? 1 : 0, next = onwards(get, c.x, c.y, c.z, end), t1 = c.t + way / long;
      if (!next) {
        const [dx, dy, dz] = B.RAIL_ENDS[shape]![end]!;
        if (B.SOLID[get(c.x + dx, c.y + dy, c.z + dz) & 255] && (end ? t1 > 0.5 : t1 < 0.5)) { if (end ? c.t <= 0.5 : c.t >= 0.5) c.t = 0.5; if (Math.abs(r.v) > 0.08) this.game.audio.step('metal', m.x, m.y, m.z, 0.5); r.v = 0; return; }
      }
      if (t1 >= 0 && t1 <= 1) { c.t = t1; return; }
      const over = (end ? t1 - 1 : -t1) * long, a = along(shape, end);
      if (!next) { // off the end of the track, and through the air first
        const s = Math.sign(way), l = Math.abs(r.v);
        m.x = c.x + a.x + a.dx * s * over; m.y = c.y + a.y + 0.02; m.z = c.z + a.z + a.dz * s * over;
        m.vx = a.dx * s * l; m.vz = a.dz * s * l; m.vy = 0;
        m.onGround = false;
        r.rail = null;
        return;
      }
      const s2 = shapeOf(get(next.x, next.y, next.z)), l2 = reach(s2);
      let sign = next.enter === 0 ? 1 : next.enter === 1 ? -1 : 0;
      c.x = next.x; c.y = next.y; c.z = next.z;
      if (sign) c.t = sign > 0 ? 0 : 1; else { const b = along(s2, 0.5); sign = Math.sign((a.dx * b.dx + a.dz * b.dz) * Math.sign(way)) || 1; c.t = 0.5; }
      r.v = sign * Math.abs(r.v);
      way = sign * Math.min(over, l2 * 0.5);
    }
  }

  /** Puts an animal where its rider says it is. */
  protected trail(m: Mob, who: Person, yaw: number) {
    const b = m.body, r = m.seat, x0 = b.x, z0 = b.z, y0 = b.y, f = fore(r, 0);
    m.yaw += angleDelta(m.yaw, yaw + Math.PI);
    b.px = b.x; b.py = b.y; b.pz = b.z;
    b.x = who.body.x - Math.sin(m.yaw) * f; b.y = who.body.y - seatOf(r); b.z = who.body.z - Math.cos(m.yaw) * f;
    b.vx = b.x - x0; b.vz = b.z - z0; b.vy = b.y - y0;
  }

  /** Carts push each other along, and whoever leans against something moves it a little. */
  protected bump() {
    const g = this.game, l = this.list, xs = Float64Array.from(l, (r) => r.m.x);
    for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) {
      if (Math.abs(xs[j]! - xs[i]!) > 2) continue; // most of them are nowhere near each other
      const a = l[i]!, b = l[j]!, dx = b.m.x - a.m.x, dz = b.m.z - a.m.z, d = Math.hypot(dx, dz), near = a.boat || b.boat ? (a.m.w + b.m.w) * 0.5 : 1.12;
      if (d >= near || d < 1e-4 || Math.abs(a.m.y - b.m.y) > 0.9) continue;
      const ux = dx / d, uz = dz / d, k = (near - d) * 0.05;
      const give = (r: Ride, s: number, w: number | null) => { if (r.rail) { const [x, z] = this.course(r), f = x * ux + z * uz; r.v = clamp((w === null ? r.v : r.v + (w - r.v * f) * f) + f * s * k, -TOP, TOP); } else { r.m.vx += ux * s * k; r.m.vz += uz * s * k; } };
      let w: number | null = null;
      if (a.rail && b.rail) { const [ax, az] = this.course(a), [bx, bz] = this.course(b), va = a.v * (ax * ux + az * uz), vb = b.v * (bx * ux + bz * uz); if (va > vb) w = a.fuel > 0 && b.fuel <= 0 ? va : b.fuel > 0 && a.fuel <= 0 ? vb : (va + vb) / 2; }
      give(a, -1, w); give(b, 1, w);
    }
    const afoot = l.length ? g.people.filter((who) => !who.dead && !who.flying && !this.of(who)) : [];
    for (const r of l) {
      const lean = (b: Mover, own: boolean) => {
        const dx = r.m.x - b.x;
        if (Math.abs(dx) > 5) return;
        const dz = r.m.z - b.z, d = Math.hypot(dx, dz), near = (r.m.w + b.w) * 0.5;
        if (d >= near || d < 0.01 || b.y > r.m.y + r.m.h - 0.05 || b.y + b.h < r.m.y) return;
        const f = (near - d) / near, ux = dx / d, uz = dz / d;
        if (r.rail) { const [x, z] = this.course(r); r.v = clamp(r.v + (x * ux + z * uz) * f * 0.03, -TOP, TOP); } else { r.m.vx += ux * f * 0.03; r.m.vz += uz * f * 0.03; }
        if (own) { b.vx -= ux * f * 0.05; b.vz -= uz * f * 0.05; }
      };
      for (const who of afoot) lean(who.body, who.grab !== undefined);
      for (const o of g.mobs.list) if (!o.dead && !o.spec.flies) lean(o.body, true);
    }
  }

  /** Room to stand next to a ride for somebody who gets off. */
  beside(r: Ride | Steed, w: number, h: number): [number, number, number] {
    const { get } = this.game, { m } = r, out: { at: [number, number, number]; k: number }[] = [];
    for (let i = 0; i < 12; i++) {
      const a = r.yaw + (i / 12) * Math.PI * 2, d = m.w / 2 + w / 2 + 0.12, x = m.x + Math.cos(a) * d, z = m.z - Math.sin(a) * d;
      for (const dy of [0, 1, -1]) { const y = Math.floor(m.y + 0.3) + dy; if (free(get, x, y + 0.01, z, w, h) && !free(get, x, y - 0.6, z, w, 0.55) && clear(get, m.x, m.y + 0.9, m.z, x, y + 1, z)) out.push({ at: [x, y + 0.01, z], k: (i % 6 ? 1 : 0) + Math.abs(dy) }); }
    }
    out.sort((a, b) => a.k - b.k);
    if (out[0]) return out[0].at;
    if (r instanceof Steed && r.mob.deck) return [m.x, m.y + r.mob.deck + 0.02, m.z]; // stays up there
    // nothing to stand on around it, so into the water beside it
    for (const i of [3, 9, 0, 6]) { const a = r.yaw + (i / 12) * Math.PI * 2, d = m.w / 2 + w / 2 + 0.05, x = m.x + Math.cos(a) * d, z = m.z - Math.sin(a) * d; if (free(get, x, m.y - 0.6, z, w, h) && clear(get, m.x, m.y + 0.9, m.z, x, m.y + 0.5, z)) return [x, m.y - 0.6, z]; }
    return [m.x, m.y + m.h + 0.02, m.z];
  }

  // ------------------------------------------------------------ the picture

  /** A place between the last two ticks: x, y, z, yaw, pitch. */
  pose(r: Ride, k: number): [number, number, number, number, number] { const { m } = r; return [m.px + (m.x - m.px) * k, m.py + (m.y - m.py) * k, m.pz + (m.z - m.pz) * k, r.yawPrev + (r.yaw - r.yawPrev) * k, r.pitchPrev + (r.pitch - r.pitchPrev) * k]; }

  draw(f: FrameInfo, boxes: BoxRenderer, k: number) {
    for (const r of this.list) {
      const [x, y, z, yaw, pitch] = this.pose(r, k);
      if (Math.hypot(x - f.eye.x, y - f.eye.y, z - f.eye.z) > 110) continue;
      lightOn(this.game.world, x, y + 0.7, z, light);
      const keg = r.kind === 'keg_cart', model = rideModel(r.kind, r.lit && !keg), sway = r.shake * Math.sin(f.now * 40) * 0.09;
      mtx.compose(p.set(x, y, z), q.setFromEuler(e.set(pitch, yaw, sway)), ONE);
      if (r.boat) for (const i of [0, 1] as const) {
        const s = i ? 1 : -1, w = r.oarsPrev[i] + (r.oars[i] - r.oarsPrev[i]) * k, busy = Math.min(1, Math.abs(r.row[i]) * 2), oar = parts[i + 1]!;
        oar.copy(mtx).multiply(t.makeTranslation(s * 0.62, 0.66, 0.02)).multiply(t.makeRotationFromEuler(OAR.set(0, -s * (0.25 + Math.sin(w) * 0.5), s * (-0.38 - Math.cos(w) * 0.2 * Math.max(busy, 0.2)))));
        if (!i) oar.multiply(t.makeRotationY(Math.PI));
      }
      const no = boxes.movers.of(r, parts, r.boat ? BOAT : CART, 1);
      f.contact?.item(r, mtx, model.body);
      boxes.add(mtx, model.body, light, { flash: keg && r.lit && Math.floor(this.game.tick / 5) % 2 ? 0.6 : 0, part: no[0] });
      if (r.boat) for (const i of [1, 2]) boxes.add(parts[i]!, model.oar!, light, { part: no[i] });
    }
  }
  /** What rolling and gliding sounds like, on this computer only. */
  hum(play: (name: string, x: number, y: number, z: number, vol: number) => void) {
    if (this.game.tick % 7) return;
    for (const r of this.list) {
      const { m } = r, v = Math.hypot(m.x - m.px, m.z - m.pz);
      if (v < 0.04) continue;
      if (r.boat) { if (this.game.tick % 14 === 0 && v > 0.1) play('glide', m.x, m.y, m.z, Math.min(0.35, v)); } else if (m.onGround) play('roll', m.x, m.y, m.z, Math.min(0.7, 0.1 + v * 1.4));
    }
  }

  // ------------------------------------------------------------ keeping

  private keep(r: Ride): RideSave { const tied = this.game.tethers.tied(r); return { kind: r.kind, x: r.m.x, y: r.m.y, z: r.m.z, yaw: r.yaw, v: r.v, slots: r.slots, fuel: r.fuel, ...(r.old ? { old: true } : {}), ...(tied ? { tied } : {}) }; }
  private wake(s: RideSave): Ride {
    const r = new Ride(this.next++, s.kind);
    r.m.put(s.x, s.y, s.z);
    r.yaw = r.yawPrev = s.yaw; r.fuel = s.fuel || 0; r.old = s.old === true;
    if (r.slots && s.slots) { const l = clean(s.slots); r.slots.forEach((_, i) => { r.slots![i] = l[i] ?? null; }); }
    this.list.push(r); // it finds its rail again by itself
    if (s.tied) this.game.tethers.again(r, s.tied);
    return r;
  }
  save(): RideSave[] { return [...this.list.map((r) => this.keep(r)), ...[...this.asleep.values()].flat()]; }
  restore(list: RideSave[]) {
    for (const s of list) {
      if (!isRide(s.kind) || ![s.x, s.y, s.z, s.yaw].every(Number.isFinite)) continue;
      if (this.game.world.loaded(Math.floor(s.x), Math.floor(s.z))) this.wake(s); else this.rest(s);
    }
  }
}
const OAR = new THREE.Euler(0, 0, 0, 'YZX');
