import type * as THREE from 'three';
import { angleDelta, damp } from '../core/math.ts';
import { lightOn } from '../entity/body.ts';
import { Figure, type Stance } from '../entity/figure.ts';
import { carry } from '../entity/grip.ts';
import { CLOTHS, stranger, type Look } from '../entity/look.ts';
import { HIP, seatAt, type Cell } from '../game/furnish.ts';
import { GLOW } from '../game/items.ts';
import { LYING, Mover, type Get } from '../game/physics.ts';
import type { Person } from '../game/stage.ts';
import type { Mob } from '../entity/mobs.ts';
import { STEED, perchOf } from '../entity/rides.ts';
import type { BoxRenderer } from '../render/boxes.ts';
import type { FurRenderer, PartLight } from '../render/fur.ts';
import { G, LAMPS } from '../render/globals.ts';
import type { World } from '../world/world.ts';
import type { EffectKey } from '../game/potions.ts';
import { shows, type PersonState } from './wire.ts';

const FAR = 130;

/** Another player, as far as this computer knows them. */
export class Peer implements Person {
  readonly id: number;
  readonly name: string;
  readonly body = new Mover(0.6, 1.8);
  readonly figure: Figure;
  readonly light: PartLight = { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 };
  now: PersonState;
  private was: PersonState;
  private lean = 0;
  /** How far they still are from where they have just sat down or got up. */
  private readonly slip = { x: 0, y: 0, z: 0 };
  /** Where it was last drawn, and how far from the eye. */
  readonly at = { x: 0, y: 0, z: 0, away: Infinity };

  constructor(name: string, look: Look, s: PersonState) { this.id = s.id; this.name = name; this.now = this.was = s; this.figure = new Figure(look); this.body.put(s.x, s.y, s.z); }
  get eyeY() { return this.body.y + this.now.eye; }
  get dead() { return this.now.dead; }
  get sneaking() { return this.now.sneaking; }
  get flying() { return this.now.flying; }
  get sprinting() { return this.now.sprinting; }
  get asleep() { return this.now.asleep; }
  get holding() { return this.now.item; }
  get aside() { return this.now.aside; }
  get gaze(): [number, number, number] { const { yaw, pitch } = this.now, c = Math.cos(pitch); return [-Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c]; }
  get gear() { return this.now.gear; }
  get health() { return this.now.health; }
  has(e: EffectKey) { return shows(this.now, e); }
  /** What they hold that lights the way, and whether the left hand does. */
  get lamp(): { key: string; left: boolean } | null { const { item, aside } = this.now; return item && item in GLOW ? { key: item, left: false } : aside && aside in GLOW ? { key: aside, left: true } : null; }
  get creative() { return false; }
  readonly steer = null;
  hurt() { return false; }
  shove() {}
  whisk() {}
  pay() {}
  learn() {}
  hear() {}
  dose() {}

  follow(s: PersonState) {
    const b = this.body, leap = Math.hypot(s.x - b.x, s.y - b.y, s.z - b.z) > (s.gliding ? 12 : 6); // whoever dives on wings covers four blocks in a tick, and now and then one tick is left out
    this.was = leap ? s : this.now;
    this.now = s;
    if (!leap && s.sits !== this.was.sits) { const { slip } = this; slip.x += b.x - s.x; slip.z += b.z - s.z; b.px = b.x = s.x; b.pz = b.z = s.z; }
    if (leap) b.put(s.x, s.y, s.z); else { b.px = b.x; b.py = b.y; b.pz = b.z; b.x = s.x; b.y = s.y; b.z = s.z; }
    b.h = s.gliding || s.prone || s.surging ? LYING : s.sneaking ? 1.5 : 1.8;
    b.vy = s.vy;
    b.onGround = s.grounded;
  }

  /** Nothing has been heard of them this time. */
  rest() { this.was = this.now; this.body.stay(); }

  /** Moves the body on; k is how far this moment lies between the last two reports, and `herd` are the animals it may sit on. */
  update(dt: number, now: number, k: number, eye: { x: number; y: number; z: number }, herd: readonly Mob[], get: Get, rocks: Rocks, scale = 1) {
    const a = this.was, s = this.now, b = this.body, mix = (p: number, q: number) => p + (q - p) * k, at = this.at;
    at.x = mix(b.px, b.x); at.y = mix(b.py, b.y); at.z = mix(b.pz, b.z);
    const raft = s.raft ? herd.find((m) => m.id === s.raft) : undefined;
    if (raft) { const o = raft.body, old = a.raft === s.raft ? a : s; at.x = mix(o.px + old.rx, o.x + s.rx); at.y = mix(o.py, o.y) + raft.deck; at.z = mix(o.pz + old.rz, o.z + s.rz); } // news about the two of them take different ways
    const seat = s.sits && !s.dead ? seatAt(get, Math.floor(b.x), Math.floor(b.y + 0.01), Math.floor(b.z)) : null, { slip } = this;
    slip.x = damp(slip.x, 0, 11, dt); slip.z = damp(slip.z, 0, 11, dt); slip.y = damp(slip.y, seat ? seat.y - HIP - b.y : 0, 13, dt);
    at.x += slip.x; at.y += slip.y; at.z += slip.z;
    at.away = Math.hypot(at.x - eye.x, at.y - eye.y, at.z - eye.z);
    this.lean = s.dead ? damp(this.lean, 1.5, 3, dt) : 0;
    const steed = s.ride >= STEED ? herd.find((m) => m.rider === this) : undefined;
    const st: Stance = {
      x: at.x, y: at.y, z: at.z, dx: b.x - b.px, dz: b.z - b.pz, vy: s.vy, yaw: a.yaw + angleDelta(a.yaw, s.yaw) * k, pitch: mix(a.pitch, s.pitch), walked: mix(a.walked, s.walked), pace: mix(a.pace, s.pace), eye: seat ? 1.62 : mix(a.eye, s.eye),
      swimming: s.swimming, sitting: s.ride > 0 || !!seat, rests: seat?.turn, rocks: seat && rocks(seat.cell, now), astride: s.ride >= STEED, perch: steed ? perchOf(steed, k, now) : null, row: s.ride > 0 && s.ride < STEED && s.turn !== 0 ? Math.max(Math.abs(s.push), Math.abs(s.side)) : 0, flying: s.flying, climbing: s.climbing, grounded: s.grounded, swing: s.swing > 0 ? (a.swing <= s.swing ? mix(a.swing, s.swing) : s.swing * k) : 0, draw: s.draw < 0 ? -1 : mix(Math.max(0, a.draw), s.draw), eat: s.eat < 0 ? -1 : mix(Math.max(0, a.eat), s.eat), item: s.item, aside: s.aside, runed: s.runed, runedLeft: s.runedLeft, swingsLeft: s.swingsLeft, usesLeft: s.usesLeft, pets: s.pets, gliding: s.gliding, boosting: s.boosting, prone: s.prone, surging: s.surging, dead: s.dead, fall: this.lean, scale,
    };
    this.figure.update(dt, now, st);
  }
}

/** What a chair does with whoever sits in it, see Parlour.rocks. */
type Rocks = (cell: Cell, now: number) => THREE.Matrix4 | null;

/** Everybody else in the world. */
export class Peers {
  readonly all = new Map<number, Peer>();
  /** Everybody the server let in, the player among them, and what they look like. */
  readonly names = new Map<number, string>();
  readonly looks = new Map<number, Look>();

  greet(id: number, name: string, look: Look) { this.names.set(id, name); this.dress(id, look); }
  /** Somebody looks different from now on. */
  dress(id: number, look: Look) { this.looks.set(id, look); const p = this.all.get(id); if (p) p.figure.wanderer.look = look; }
  /** What stands for somebody on the compass and in lists: the colour they wear on top, and whether somebody who was here before them wears the same. */
  badge(id: number): [colour: string, again: boolean] {
    const top = this.looks.get(id)?.top ?? 0;
    let n = 0;
    for (const [k, l] of this.looks) if (k < id && l.top === top) n++;
    return [CLOTHS[top]!.dot, n % 2 === 1];
  }

  follow(list: readonly PersonState[], me: number) {
    const here = new Set<number>();
    for (const s of list) {
      if (s.id === me) continue;
      here.add(s.id);
      const p = this.all.get(s.id);
      if (p) p.follow(s); else this.all.set(s.id, new Peer(this.names.get(s.id) ?? 'Somebody', this.looks.get(s.id) ?? stranger(s.id - 1), s));
    }
    for (const id of this.all.keys()) if (!here.has(id)) this.all.delete(id);
  }
  /** No report has come in time. */
  rest() { for (const p of this.all.values()) p.rest(); }
  update(dt: number, now: number, k: number, eye: { x: number; y: number; z: number }, herd: readonly Mob[], get: Get, rocks: Rocks = () => null, scaleOf: (name: string) => number = () => 1) { for (const p of this.all.values()) p.update(dt, now, k, eye, herd, get, rocks, scaleOf(p.name)); }
  /** The chairs others sit in. */
  chairs(get: Get): Cell[] { return [...this.all.values()].flatMap(({ now: s }) => { const seat = s.sits && !s.dead ? seatAt(get, Math.floor(s.x), Math.floor(s.y + 0.01), Math.floor(s.z)) : null; return seat ? [seat.cell] : []; }); }

  draw(fur: FurRenderer, world: World) {
    for (const p of this.all.values()) {
      if (p.at.away > FAR || p.now.asleep) continue;
      lightOn(world, p.at.x, p.at.y + 1, p.at.z, p.light);
      fur.glowing = !!p.now.glowing;
      p.figure.wanderer.draw(fur, p.now.gear, p.light, p.now.hurt || p.dead ? 0.85 : 0, false);
      fur.glowing = false;
    }
  }
  /** What the others hold up lights the way for everybody close by. */
  shine(now: number, eye: { x: number; y: number; z: number }, brands: THREE.Vector4[]) {
    const lit = [...this.all.values()].filter((p) => p.at.away < 70 && !p.dead && !p.now.asleep && p.lamp).sort((p, q) => p.at.away - q.at.away).slice(0, LAMPS);
    brands.length = 0;
    G.uLamps.value = lit.length;
    lit.forEach((p, i) => {
      const { key, left } = p.lamp!, { hand, left: other, flames } = p.figure.wanderer, flame = flames[left ? 1 : 0], at = flame.w > 0 ? flame : left ? other : hand, k = 0.93 + 0.07 * Math.sin(now * 11.3 + p.id * 5) * Math.sin(now * 7.1 + p.id), blue = key === 'glowcrystal';
      G.uLampAt.value[i]!.set(at.x - eye.x, at.y + 0.1 - eye.y, at.z - eye.z, blue ? 11 : 15);
      if (blue) G.uLampHue.value[i]!.set(0.35, 1, 0.95).multiplyScalar(0.6 * k); else G.uLampHue.value[i]!.set(2.5, 1.25, 0.46).multiplyScalar(k);
      for (const f of flames) if (f.w > 0) brands.push(f);
    });
  }
  carry(boxes: BoxRenderer, fur: FurRenderer) { for (const p of this.all.values()) if (p.at.away < FAR && !p.now.asleep) carry(p.figure.wanderer, boxes, fur, p.light, false); }
}
