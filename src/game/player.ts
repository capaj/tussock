import * as B from '../world/blocks.ts';
import { ID, PIECE, read } from '../world/furniture.ts';
import { seatAt, upFrom, type Cell, type Seat } from './furnish.ts';
import type { Game } from './game.ts';
import { bang, burns, unpacked } from './fireworks.ts';
import { Inventory, carries, clean, sound, stow, type Slot, type Stack } from './inventory.ts';
import { EFFECT, type Dose, type EffectKey } from './potions.ts';
import { earned, needed, rune } from './runes.ts';
import { LOW_EYE, LYING, Mover, fluidLevel, free, moveBy, sense, thrust, travel } from './physics.ts';
import type { Mob } from '../entity/mobs.ts';
import { Steed, type Ride } from '../entity/rides.ts';
import type { Blow, Person, Steer } from './stage.ts';

export type Mode = 'survival' | 'creative';
export interface Input {
  forward: number; strafe: number; jump: boolean; sneak: boolean; sprint: boolean;
  /** Jumps up single blocks by itself. */
  hop?: boolean;
  /** The key for jumping has gone down since the last tick. That opens the wings, holding it does not. */
  leap?: boolean;
}
export const noInput = (): Input => ({ forward: 0, strafe: 0, jump: false, sneak: false, sprint: false });

export interface PlayerSave {
  x: number; y: number; z: number; yaw: number; pitch: number; health: number; food: number; saturation: number; air: number;
  slots: Slot[]; armor: Slot[]; selected: number; flying: boolean; home: [number, number, number] | null;
  /** What the left hand carries. */
  off?: Slot;
  ender?: Slot[];
  lodestone?: [number, number, number];
  /** Experience: whole levels, the way to the next (0..1), and what an enchanting table draws from. */
  level?: number; bar?: number; seed?: number;
  /** What is in the blood: effect, level, ticks left. And what is left of the extra hearts. */
  effects?: [EffectKey, number, number][]; extra?: number;
  /** In the air on open wings. */
  gliding?: boolean;
}

export const FULL_AIR = 300;
/** For how many ticks a harpoon with Riptide makes a drill of whoever holds on to it. */
export const SURGE = 20;
/** How far above a seat the eyes of somebody are who sits on it. */
const ABOVE = 0.97;
/** Ticks for which somebody falls softly who has left the game high up in the air. */
const LANDS = 600;
export const newSeed = () => (Math.random() * 4294967295 + 1) >>> 0;

/** The person playing: body, needs and belongings. */
/** What the crown of the barrow king does for whoever wears it. */
const CROWNED = ['swift', 'might', 'fireproof'] as const;

export class Player implements Person {
  name = '';
  readonly body = new Mover(0.6, 1.8);
  readonly inv = new Inventory();
  mode: Mode = 'survival';
  yaw = 0;
  pitch = 0;
  health = 20;
  food = 20;
  saturation = 5;
  exhaustion = 0;
  air = FULL_AIR;
  flying = false;
  /** In the air on open wings, and for how many ticks. */
  gliding = false;
  aloft = 0;
  /** A harpoon with Riptide drags them along, spinning: ticks left. */
  surging = 0;
  /** Rockets that pull somebody on wings along: ticks left, and what is written on them. */
  readonly boosts: { left: number; fire: string }[] = [];
  sprinting = false;
  sneaking = false;
  dead = false;
  /** Ticks of red flash left, and ticks during which further blows are ignored. */
  hurtTime = 0;
  safe = 0;
  burning = 0;
  /** Direction the last blow came from, relative to the view, for the camera tilt. */
  hurtSide = 0;
  /** Experience: levels, and how far it is to the next one, 0..1. */
  level = 0;
  bar = 0;
  /** Decides what an enchanting table offers. */
  seed = newSeed();
  /** What is in the blood at the moment. */
  readonly effects = new Map<EffectKey, { level: number; left: number }>();
  /** Extra health on top of the usual 20. */
  extra = 0;
  /** Where the bed stands. */
  home: [number, number, number] | null = null;
  spawn: [number, number, number] = [0, 80, 0];
  /** Metres walked and current pace; both drive the bobbing view and hand. */
  walked = 0;
  pace = 0;
  pacePrev = 0;
  walkedPrev = 0;
  /** Eye height, eased when sneaking. */
  eye = 1.62;
  eyePrev = 1.62;
  /** Temporary character size scale (e.g. 0.4 Tiny / 1.9 Giant during Helix's Shrink & Grow Ray). */
  scale = 1;
  headUnder = false;
  /** What the player sits in or on, and what they want it to do. */
  ride: Ride | Steed | null = null;
  steer: Steer | null = null;
  /** How far a horse has gathered itself for a leap, 0..1, and for how many ticks. */
  charge = 0;
  private gather = 0;
  private stands = 0;
  /** The chair, the sofa or the tub the player sits in. */
  seat: Seat | null = null;
  private held = 0;
  private jumpWait = 0;
  /** What floats and carries somebody on its back, and where it was a moment ago. */
  raft: { m: Mob; x: number; z: number } | null = null;
  private foodTimer = 0;
  private nextStep = 1;
  lodestone?: [number, number, number];
  /** An unloaded destination still counts. Once we can see the block, a broken stone loses its mark. */
  get bearing() {
    if (!this.lodestone) return null;
    const [x, y, z] = this.lodestone, v = this.game.world.known(x, y, z);
    if (v !== undefined && B.keyOf(v) !== 'lodestone') { this.lodestone = undefined; return null; }
    return { x: x + 0.5, y, z: z + 0.5 };
  }
  markStone(x: number, y: number, z: number) {
    const s = this.lodestone;
    this.lodestone = s && s[0] === x && s[1] === y && s[2] === z ? undefined : [x, y, z];
    this.game.ui.say(this.lodestone ? 'Lodestone marked on your compass' : 'Lodestone removed from your compass');
  }
  private readonly game: Game;

  constructor(game: Game) { this.game = game; }

  get creative() { return this.mode === 'creative'; }
  get eyeY() { return this.body.y + this.eye; }
  get asleep() { return this.game.asleep > 0; }
  get holding() { return this.inv.held?.key ?? null; }
  get aside() { return this.inv.off?.key ?? null; }
  get gaze() { return this.look(); }
  get gear() { return this.inv.armor.map((s) => s?.key ?? null); }
  pay(how: 'one' | 'wear') { if (how === 'wear') this.inv.wear(); else this.inv.spend(); }
  hear(text: string) { this.game.ui.say(text); }
  grab(s: Stack): number { const left = this.inv.add(s); if (left < s.n) this.gains(s.key, s.n - left); return left; }
  /** Is shown that something goes into the satchel. */
  gains(key: string, n: number) { this.game.picked(key, n); }
  shove(vx: number, vy: number, vz: number, soft = false) { const b = this.body; b.vx += vx; b.vy += vy; b.vz += vz; if (soft) b.loft(); }
  whisk(x: number, y: number, z: number) { if (this.dead) return; const g = this.game, b = this.body; this.gliding = false; this.surging = 0; if (this.ride) { g.rides.alight(this); this.ride = null; } b.put(x, y, z); b.vx = b.vy = b.vz = 0; b.fallen = 0; g.audio.play('blink', x, y + 1, z, 0.8); g.cut?.(); }
  /** Level of an effect, 0 = none. */
  has(e: EffectKey): number { return this.effects.get(e)?.level ?? 0; }
  look(): [number, number, number] { const c = Math.cos(this.pitch); return [-Math.sin(this.yaw) * c, Math.sin(this.pitch), -Math.cos(this.yaw) * c]; }

  tick(input: Input) {
    const g = this.game, b = this.body, { raft: on } = this;
    this.raft = null;
    if (this.hurtTime) this.hurtTime--;
    if (this.safe) this.safe--;
    if (this.jumpWait) this.jumpWait--;
    this.eyePrev = this.eye;
    this.walkedPrev = this.walked;
    this.pacePrev = this.pace;
    if (!g.world.loaded(Math.floor(b.x), Math.floor(b.z))) { b.px = b.x; b.py = b.y; b.pz = b.z; return; }
    this.brew();
    if (this.aboard(input) || this.seated(input)) { this.gliding = false; this.surging = 0; this.burn(); return; }
    this.unfold(!!input.leap);
    this.sneaking = input.sneak && !this.flying && !this.gliding;
    const scale = g.events ? g.events.scaleOf(this.name) : 1;
    this.scale = scale;
    const targetW = 0.6 * scale;
    if (targetW <= b.w || free(g.get, b.x, b.y, b.z, targetW, b.h)) b.w = targetW;
    // stand up only where there is room; whoever comes down in a low gap goes on on their belly
    const fits = (h: number) => h <= b.h || free(g.get, b.x, b.y, b.z, b.w, h);
    const standH = 1.8 * scale, sneakH = 1.5 * scale, lieH = Math.min(LYING, 0.6 * scale);
    const tall = this.gliding || this.surging ? lieH : !this.sneaking && fits(standH) ? standH : fits(sneakH) ? sneakH : lieH, low = tall === lieH;
    b.h = tall;
    const targetEye = low ? Math.min(LOW_EYE, 0.4 * scale) : tall < standH - 0.05 ? 1.27 * scale : 1.62 * scale;
    this.eye += (targetEye - this.eye) * 0.5;
    const hungry = !this.creative && this.food <= 6, moving = input.forward > 0.3;
    if (input.sprint && moving && !hungry && !input.sneak && !low && !g.use.busy) this.sprinting = true;
    if (!moving || hungry || input.sneak || low || (b.hitSide && !this.flying) || g.use.busy) this.sprinting = false;

    const l = Math.max(1, Math.hypot(input.forward, input.strafe)), slow = (this.sneaking || low ? 0.3 : 1) * (g.use.busy ? 0.35 : 1) * 0.98;
    const f = (input.forward / l) * slow, s = (input.strafe / l) * slow, sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    const wx = -sin * f + cos * s, wz = -cos * f - sin * s;
    const x0 = b.x, z0 = b.z;
    let drift: readonly [number, number] = [0, 0];
    if (this.flying) {
      b.px = b.x; b.py = b.y; b.pz = b.z;
      sense(g.get, b, 0);
      const k = this.sprinting ? 0.11 : 0.05;
      b.vx += wx * k; b.vz += wz * k;
      b.vy = b.vy * 0.6 + ((input.jump ? 1 : 0) - (input.sneak ? 1 : 0)) * (this.sprinting ? 0.24 : 0.13);
      moveBy(g.get, b, b.vx, b.vy, b.vz);
      b.vx *= 0.91; b.vz *= 0.91;
      b.fallen = 0;
      if (b.onGround && !input.jump) this.flying = false;
    } else {
      const wet = b.wet > 0.4 || b.hot > 0.4;
      if ((input.jump || (input.hop && !input.sneak && this.ledge(wx, wz))) && b.onGround && !wet && !this.jumpWait) {
        b.vy = Math.max(b.vy, (0.42 + 0.1 * this.has('leap')) * (0.85 + 0.15 * scale)); // whoever is thrown up right now does not get lower by jumping
        this.jumpWait = 10;
        if (this.sprinting) { b.vx -= sin * 0.2; b.vz -= cos * 0.2; }
        this.tire(this.sprinting ? 0.2 : 0.05);
      }
      if (!input.jump) this.jumpWait = 0;
      const haste = (1 + 0.2 * this.has('swift')) * (this.has('slow') ? 0.7 : 1) * (0.72 + 0.28 * scale);
      if (this.gliding && b.vy > -0.5) b.fallen = Math.min(1, b.fallen); // only a dive ends like a fall
      const lost = travel(g.get, b, { wx, wz, speed: (this.sprinting ? 0.13 : 0.1) * haste, air: this.sprinting ? 0.026 : 0.02, jump: input.jump, sneak: input.sneak, step: Math.max(0.6, 0.6 * scale), soul: rune(this.inv.armor[3], 'soul'), stride: rune(this.inv.armor[3], 'stride') + (this.has('flow') ? 6 : 0), drift: this.has('drift') > 0 || this.aside === 'dragon_heart', wings: this.gliding ? this.look() : null, sleek: this.surging > 0 });
      this.crash(lost * 10 - 3);
      if (b.onGround || b.ladder) this.gliding = false;
      const raft = g.mobs.list.find((m) => m.bearing(b));
      if (raft) { // goes along with it
        const o = raft.body;
        if (on?.m === raft) drift = [o.x - on.x, o.z - on.z];
        moveBy(g.get, b, drift[0], o.y + raft.deck - b.y, drift[1]);
        b.vy = b.fallen = b.landed = 0; b.onGround = true;
      }
      this.raft = raft ? { m: raft, x: raft.body.x, z: raft.body.z } : null;
      const up = this.has('lift');
      if (up) { b.vy += (0.045 * up - b.vy) * 0.2; b.fallen = 0; }
    }
    this.burn();
    if (this.surging) this.surging = b.hitSide ? 0 : this.surging - 1;
    const moved = Math.hypot(b.x - x0 - drift[0], b.z - z0 - drift[1]);
    this.steps(moved);
    this.pace += ((b.onGround && !this.flying ? Math.min(1, moved * 4) : 0) - this.pace) * 0.4;
    if (this.sprinting && b.onGround) this.tire(moved * 0.1);
    if (b.wet > 0.4) this.tire(moved * 0.01);
    if (b.landed > 0.6 && !this.flying) this.land(b.landed);
    b.rests(this.gliding || this.flying || b.onGround || b.ladder || b.wet > 0);
    if (b.y < -24) this.hurt(4, 'the void', { through: true, kind: 'bare' });
    this.elements();
    this.needs();
  }

  /** Riptide: whatever level it has, that much further it drags whoever threw it in that direction. */
  surge(level: number, [x, y, z]: readonly [number, number, number]) {
    const b = this.body, v = 0.75 * (level + 1);
    this.surging = SURGE;
    this.sneaking = false;
    b.h = LYING;
    if (b.onGround) moveBy(this.game.get, b, 0, 1.2, 0);
    b.vx += x * v; b.vy += y * v; b.vz += z * v;
  }

  // ------------------------------------------------------------ wings

  /** Wings open with another press of the key for jumping while in the air, whether the way is up or down, and close as soon as there is footing. */
  private unfold(leap: boolean) {
    const g = this.game, b = this.body, able = !b.onGround && !b.ladder && !this.flying && !this.dead && !this.has('lift') && carries(this.inv.armor[1]);
    if (!able) { this.gliding = false; return; }
    if (!this.gliding) {
      if (!leap || b.wet || b.hot) return;
      this.gliding = true;
      this.aloft = 0;
      g.audio.play('unfold', b.x, b.y + 1, b.z, 0.7);
    }
    if (++this.aloft % 20 || this.creative || !this.inv.strain()) return;
    this.gliding = false;
    g.audio.play('snap', b.x, b.y + 1, b.z);
    g.ui.say('Your elytra are worn out. Mend them with a kite membrane on an anvil');
  }
  /** 0..1 how loud the air rushes past open wings: it takes a second to be heard, and one more to be all there. Whoever is carried by a pegasus hears it as soon as that spreads its own. */
  get rush(): number {
    const on = this.ride instanceof Steed && this.ride.mob.wings ? this.ride.mob : null, { vx, vy, vz } = (on ?? this).body, open = on ? on.wings!.open * on.aloft : this.gliding ? Math.min(1, Math.max(0, (this.aloft - 20) / 20)) : 0;
    return open * Math.min(1, (vx * vx + vy * vy + vz * vz) / 4);
  }
  /** Into a wall in full flight. Armour is of no help there. */
  private crash(harm: number) {
    const b = this.body;
    if (harm <= 0) return;
    this.game.audio.play('thud', b.x, b.y, b.z, Math.min(1, 0.5 + harm * 0.05));
    this.hurt(harm, 'a wall in full flight', { through: true });
  }
  /** Rockets pull for as long as they burn, and those with a star go off in the end, wherever that is. */
  private burn() {
    const g = this.game, b = this.body, { boosts } = this;
    for (let i = 0; i < boosts.length;) {
      const r = boosts[i]!;
      if (this.gliding) thrust(b, this.look());
      if (--r.left > 0) { i++; continue; }
      boosts.splice(i, 1);
      if (bang(unpacked(r.fire))) g.salute(b.x, b.y + b.h / 2, b.z, r.fire, [b.vx, b.vy, b.vz], this, this);
    }
  }
  /** Lights a rocket to be pulled along by it. */
  ignite(fire: string) {
    const g = this.game, b = this.body;
    this.boosts.push({ left: burns(unpacked(fire).flight, g.rng) + 1, fire });
    g.audio.play('rocket', b.x, b.y + 0.4, b.z, 1);
  }

  /** On board the vehicle does the moving. Returns false when the player is on foot. */
  private aboard(input: Input): boolean {
    const g = this.game, b = this.body, was = this.ride, on = g.rides.of(this);
    if (on !== was) {
      this.ride = on;
      this.steer = null;
      this.stands = this.charge = this.gather = 0;
      if (was) { const up = was instanceof Steed ? Math.min(b.lofted, was.m.lofted) : Infinity; b.put(...g.rides.beside(was, b.w, 1.8)); b.lofted = up; b.h = 1.8; this.safe = Math.max(this.safe, 4); }
      if (on) { this.flying = this.sprinting = this.sneaking = false; g.ui.say(on instanceof Steed && this.soars(on) ? `Press ${g.use.names.jump} to take off. It flies where you look, and ${g.use.names.sneak} brings it down again` : `Press ${g.use.names.sneak} to get ${on instanceof Steed ? 'off' : 'out'}`); }
    }
    if (!on) return false;
    // whoever still sneaks from before does not fall straight out again, and nobody gets off in mid-air: there it means down
    const sinks = on instanceof Steed && this.soars(on) && !on.m.onGround && on.m.wet < 0.4;
    if (sinks) this.stands = 0; else if (input.sneak) { if (this.stands > 4) g.rides.alight(this); } else this.stands++;
    this.steer = { forward: input.forward, strafe: input.strafe, yaw: this.yaw, ...(sinks && input.sneak ? { sink: true } : {}) };
    if (on instanceof Steed) this.urge(on, input, this.steer);
    this.sprinting = this.sneaking = false;
    b.px = b.x; b.py = b.y; b.pz = b.z;
    b.h = 1.8;
    b.rests(on.m.onGround || on.m.wet > 0); // where the server moves the animal, a gust takes hold only of whoever sits on it here
    this.eye += (this.ducked(on.m) - this.eye) * 0.5;
    this.pace *= 0.6;
    this.elements();
    this.needs();
    return true;
  }
  /** Do the wings of what they ride do what they want? */
  private soars({ mob }: Steed) { return mob.guided && !!mob.spec.winged; }
  /** Sits down there, unless somebody else does already. */
  sit(at: Cell) {
    const g = this.game, b = this.body, s = seatAt(g.get, ...at);
    if (!s || this.dead) return;
    const [x, y, z] = s.cell, high = this.eyeY;
    if (this.ride) { g.ui.say('Get down first'); return; }
    if (g.taken(s.cell)) { g.ui.say('Somebody sits there already'); return; }
    if (B.OPAQUE[g.get(x, y + 1, z) & 255]) { g.ui.say('There is not enough room to sit there'); return; }
    if (!this.seat) g.ui.say(`Press ${g.use.names.sneak} to get up`);
    this.flying = this.gliding = this.sprinting = this.sneaking = false;
    this.stands = 0;
    this.seat = s;
    this.eye = this.eyePrev = s.y + ABOVE - y;
    g.glide(b.x - s.x, high - y - this.eye, b.z - s.z);
    b.put(s.x, y, s.z);
    b.h = 1.8;
    b.vx = b.vy = b.vz = b.fallen = 0;
    b.onGround = true;
    g.audio.play('sit', s.x, s.y, s.z, 0.6);
  }
  /** Gets up again. */
  private rise(s: Seat) {
    const g = this.game, b = this.body, high = this.eyeY, { x, z } = b, [cx, cy, cz] = s.cell, v = g.get(cx, cy, cz);
    this.seat = null;
    b.put(...upFrom(g.get, s, this.yaw));
    this.eye = this.eyePrev = 1.62;
    g.glide(x - b.x, high - this.eyeY, z - b.z);
    this.nextStep = this.walked * 0.6 + 0.5;
    if ((v & 255) === ID.toilet) g.audio.play('flush', s.x, s.y, s.z, 0.6);
  }
  /** In a chair nothing moves but the head. Returns false when the player is on their feet. */
  private seated(input: Input): boolean {
    const g = this.game, b = this.body, { seat: s } = this;
    if (!s) return false;
    if (this.ride || Math.hypot(b.x - s.x, b.y - s.cell[1], b.z - s.z) > 0.01) { this.seat = null; return false; } // something else took them away
    const now = seatAt(g.get, ...s.cell), wants = input.sneak || input.jump || Math.hypot(input.forward, input.strafe) > 0.3;
    // whoever still walks from before does not get up again at once
    if (!now || this.dead || this.hurtTime > 8 || (wants && this.stands > 4)) { this.rise(s); return false; }
    if (!wants || this.stands > 4) this.stands++; else if (++this.held > 30) { this.held = 0; this.stands = 5; }
    this.seat = now;
    b.vx = b.vy = b.vz = b.fallen = 0; // whoever pushes them gets nowhere
    if (now.x !== s.x || now.z !== s.z) b.put(now.x, now.cell[1], now.z); // somebody turned it around
    b.px = b.x; b.py = b.y; b.pz = b.z;
    this.eye += (now.y + ABOVE - b.y - this.eye) * 0.5;
    this.pace *= 0.6;
    this.sprinting = this.sneaking = false;
    if (this.burning && (g.get(...now.cell) & 255) === ID.tub && read(PIECE[ID.tub!]!, g.get(...now.cell) >> 8).on) this.burning = 0;
    this.elements();
    this.needs();
    return true;
  }
  /** How high a rider holds their eyes: in a doorway, and just before one, they duck. */
  private ducked(m: Mover): number {
    const { game: g, body: b } = this, Y = Math.floor(b.y + 1.74), shut = (v: number) => B.SOLID[v & 255] && !B.ajar(v), low = (k: number) => { const x = Math.floor(b.x + (m.x - m.px) * k), z = Math.floor(b.z + (m.z - m.pz) * k); return shut(g.get(x, Y, z)) && !shut(g.get(x, Y - 1, z)); };
    let k = 0;
    while (k < 6 && !low(k)) k++;
    if (k === 6) return 1.62;
    const eye = Math.max(0.8, Math.min(1.62, Y - 0.14 - b.y));
    if (k < 2) this.eye = eye;
    return eye;
  }
  /** A pig hops at once. A horse gathers itself for as long as the key is held; too long is not the best either. */
  private urge(on: Steed, { jump }: Input, s: Steer) {
    if (!on.mob.guided) { this.charge = this.gather = 0; return; }
    if (on.mob.spec.flies || on.mob.spec.winged) { s.leap = jump ? 1 : 0; return; } // up for as long as the key is held
    if (on.mob.kind !== 'horse') { if (jump && !this.gather) s.leap = 1; this.gather = jump ? 1 : 0; return; }
    if (jump) { this.gather++; this.charge = this.gather < 10 ? this.gather * 0.1 : 0.8 + 0.2 / (this.gather - 9); }
    else if (this.gather) { s.leap = this.charge; this.charge = this.gather = 0; }
  }
  /** One block to climb right ahead, too high for a step, with room above it and above the head. */
  private ledge(wx: number, wz: number): boolean {
    const { get } = this.game, b = this.body, n = Math.hypot(wx, wz);
    if (n < 0.3) return false;
    const reach = this.sprinting ? 0.55 : 0.32, x = b.x + (wx / n) * reach, z = b.z + (wz / n) * reach;
    return !free(get, x, b.y + 0.61, z, b.w, 0.3) && free(get, x, b.y + 1.02, z, b.w, b.h) && free(get, b.x, b.y + 1.02, b.z, b.w, b.h);
  }
  private steps(moved: number) {
    const b = this.body, g = this.game;
    if (this.gliding) return;
    this.walked += moved;
    if (this.flying || moved < 0.005) return;
    if (b.wet > 0.4) { if (this.walked * 0.5 > this.nextStep) { this.nextStep = this.walked * 0.5 + 1; g.audio.play('swim', b.x, b.y + 1, b.z, 0.5); } return; }
    if (!b.onGround && !b.ladder) return;
    if (b.onGround && rune(this.inv.armor[3], 'soul') && (Math.floor(b.px) !== Math.floor(b.x) || Math.floor(b.pz) !== Math.floor(b.z)) && (this.footing() & 255) === B.SOUL_SAND) {
      g.fx.sparkle(b.x, b.y + 0.1, b.z, 3, [0.2, 1.6, 2]);
      if (!this.creative && g.rng.chance(0.04) && this.inv.hurtArmor(1, 3).length) {
        g.audio.play('snap', b.x, b.y, b.z);
        g.ui.say('Your boots wore out');
      }
    }
    if (this.walked * 0.6 > this.nextStep) {
      this.nextStep = this.walked * 0.6 + 1;
      const v = b.ladder ? B.LADDER : this.footing();
      if (v) g.audio.step(B.BLOCKS[v & 255]!.sound, b.x, b.y, b.z, this.sneaking ? 0.12 : this.sprinting ? 0.5 : 0.32);
      if (this.sprinting && v && !b.ladder) g.fx.dust(b.x, b.y, b.z, v, 3);
    }
  }
  /** Block underfoot; thin covers and grass count first. */
  private footing(): number {
    const b = this.body, x = Math.floor(b.x), z = Math.floor(b.z), y = Math.floor(b.y + 0.02), cover = this.game.get(x, y, z);
    if ((cover & 255) === B.SNOW_LAYER) return cover;
    return this.game.get(x, Math.floor(b.y - 0.2), z) || this.game.get(x, Math.floor(b.y - 1.2), z);
  }

  private land(fell: number) {
    const b = this.body, g = this.game, v = this.footing();
    const x = Math.floor(b.x), y = Math.floor(b.y - 0.2), z = Math.floor(b.z);
    if (v) { g.audio.step(B.BLOCKS[v & 255]!.sound, b.x, b.y, b.z, Math.min(0.9, 0.3 + fell * 0.1)); if (fell > 1.5) g.fx.dust(b.x, b.y, b.z, v, Math.min(24, Math.round(fell * 4))); }
    if ((g.get(x, y, z) & 255) === B.TILLED && fell > 0.7 && g.rng.chance(fell - 0.5)) { g.world.set(x, y, z, B.DIRT); b.y = Math.max(b.y, y + 1); } // dirt is a little higher, and nobody sinks into it
    const soft = B.BEDS.has(v & 255) ? 0.5 : B.IS_LEAF[v & 255] || (v & 255) === B.THATCH ? 0.4 : 1, harm = Math.ceil((b.jolt - 3 - this.has('leap')) * soft);
    if (harm > 0) { this.hurt(harm, 'a long fall', { through: true, kind: 'fall' }); g.audio.play('thud', b.x, b.y, b.z, 0.8); }
  }

  /** Water, magma, fire, walls. */
  private elements() {
    const g = this.game, b = this.body, ex = Math.floor(b.x), ey = Math.floor(this.eyeY), ez = Math.floor(b.z), v = g.get(ex, ey, ez), id = v & 255;
    const under = B.WET[id] === 1 && this.eyeY < ey + fluidLevel(g.get, ex, ey, ez, v);
    this.headUnder = under;
    if (this.creative) { this.air = FULL_AIR; this.burning = 0; return; }
    if (!under && this.inv.armor[0]?.key === 'turtle_hood' && (this.effects.get('gills')?.left ?? 0) < 200) this.effects.set('gills', { level: 1, left: 200 });
    if (under && !this.has('gills')) {
      const breath = rune(this.inv.armor[0], 'breath');
      if (!breath || g.rng.next() * (breath + 1) < 1) this.air--;
      if (this.air <= -20) { this.air = 0; this.hurt(2, 'a lack of air', { through: true }); g.fx.bubbles(b.x, this.eyeY, b.z, 8); }
    } else if (this.air < FULL_AIR) this.air = Math.min(FULL_AIR, this.air + 4);
    if (b.hot > 0.05) { this.hurt(4, 'magma', { kind: 'fire' }); this.burning = Math.round(160 * (1 - 0.15 * Math.max(0, ...this.inv.armor.map((s) => rune(s, 'fireward'))))); }
    if (b.wet > 0.05 || (this.burning > 0 && g.skies.soaks(b))) this.burning = 0;
    if (this.burning > 0 && this.burning-- % 20 === 0) this.hurt(1, 'fire', { through: true, kind: 'fire' });
    if (B.OPAQUE[id] && g.tick % 10 === 0 && !free(g.get, b.x, this.eyeY - 0.1, b.z, 0.2, 0.2)) this.hurt(1, 'a tight spot', { through: true });
    if (g.tick % 10 === 0) for (const [dx, dz] of [[0.32, 0], [-0.32, 0], [0, 0.32], [0, -0.32]] as const) if ((g.get(Math.floor(b.x + dx), Math.floor(b.y + 0.3), Math.floor(b.z + dz)) & 255) === B.CACTUS) { this.hurt(1, 'a barrel cactus'); break; }
  }

  tire(k: number) { if (!this.creative) this.exhaustion += k; }

  private needs() {
    if (this.dead) return;
    if (this.creative) { this.health = 20; this.food = 20; return; }
    this.tire(0.005 * this.has('hunger'));
    if (this.exhaustion >= 4) { this.exhaustion -= 4; if (this.saturation > 0) this.saturation = Math.max(0, this.saturation - 1); else this.food = Math.max(0, this.food - 1); }
    this.foodTimer++;
    if (this.food >= 20 && this.saturation > 0 && this.health < 20) { if (this.foodTimer >= 10) { this.heal(1); this.tire(Math.min(this.saturation, 6)); this.foodTimer = 0; } }
    else if (this.food >= 18 && this.health < 20) { if (this.foodTimer >= 80) { this.heal(1); this.tire(6); this.foodTimer = 0; } }
    else if (this.food <= 0) { if (this.foodTimer >= 80) { if (this.health > 1) this.hurt(1, 'hunger', { through: true, kind: 'bare' }); this.foodTimer = 0; } }
    else this.foodTimer = 0;
  }

  eat(hunger: number, saturation: number) {
    this.food = Math.min(20, this.food + hunger);
    this.saturation = Math.min(this.food, this.saturation + saturation);
  }
  heal(n: number) { this.health = Math.min(20, this.health + n); }

  // ------------------------------------------------------------ experience and brews

  /** Gains experience. Things with Mending on them are mended with it first. */
  learn(n: number) {
    const g = this.game, b = this.body;
    if (n <= 0 || this.dead) return;
    const worn = [this.inv.main, this.inv.off, ...this.inv.armor].filter((s): s is Stack => !!s?.wear && rune(s, 'mend') > 0);
    while (n > 0 && worn.length) {
      const i = g.rng.int(0, worn.length - 1), s = worn[i]!, k = Math.min(s.wear!, n * 2);
      s.wear! -= k;
      n -= Math.ceil(k / 2);
      if (!s.wear) { delete s.wear; worn.splice(i, 1); }
    }
    const was = this.level;
    let have = this.bar * needed(was) + n;
    while (have >= needed(this.level)) have -= needed(this.level++);
    this.bar = have / needed(this.level);
    g.sound.play(this.level > was ? 'level' : 'xp', b.x, b.y + 1, b.z, this.level > was ? 0.55 : 0.28);
  }
  /** Gives up whole levels. */
  spend(levels: number) { this.level = Math.max(0, this.level - levels); }
  /** All the experience there is, in points. */
  get points() { return earned(this.level) + Math.round(this.bar * needed(this.level)); }
  /** Gives up so many points of it, and the levels that go with them. */
  lose(n: number) {
    let have = Math.round(this.bar * needed(this.level)) - n;
    while (have < 0 && this.level > 0) have += needed(--this.level);
    this.bar = Math.max(0, have) / needed(this.level);
  }

  dose({ effect: e, level, ticks }: Dose, share = 1, by = '') {
    if (this.dead) return;
    if (e === 'mend') { this.heal(4 * level * share); return; }
    if (e === 'harm') { this.hurt(6 * level * share, by && by !== this.name ? `a flask from ${by}` : 'a bitter draught', { through: true, kind: 'magic' }); return; }
    const left = Math.round(ticks * share), was = this.effects.get(e);
    if (left < 20 || (was && (was.level > level || (was.level === level && was.left >= left)))) return;
    this.effects.set(e, { level, left });
    if (e === 'stout') this.extra = Math.max(this.extra, 4 * level);
  }
  /** Nothing is left in the blood. */
  cure() { this.effects.clear(); this.extra = 0; }
  private brew() {
    const g = this.game, b = this.body;
    if (this.dead) return;
    if (g.tick % 40 === 0 && this.inv.armor[0]?.key === 'crown') for (const effect of CROWNED) this.dose({ effect, level: 1, ticks: 290 });
    for (const [e, s] of this.effects) {
      if (e === 'renew' && s.left % (50 >> (s.level - 1)) === 0) this.heal(1);
      if (e === 'venom' && s.left % (25 >> (s.level - 1)) === 0 && this.health > 1) this.hurt(Math.min(1, this.health - 1), 'venom', { through: true, kind: 'magic' });
      if (e === 'blight' && s.left % (40 >> (s.level - 1)) === 0) this.hurt(1, 'a blight', { through: true, kind: 'magic' });
      if (--s.left <= 0) { this.effects.delete(e); if (e === 'stout') this.extra = 0; }
    }
    if (this.effects.size && g.tick % 24 === 0) { const all = [...this.effects.keys()], c = EFFECT[all[(g.tick / 24) % all.length]!]!.color; g.fx.sparkle(b.x, b.y + 0.9, b.z, 1, [c[0] * 1.6, c[1] * 1.6, c[2] * 1.6]); }
  }

  /** through: armour does not help. Returns false when the blow had no effect. */
  hurt(amount: number, cause: string, o: Blow = {}): boolean {
    if (this.dead || this.creative || this.safe > 0 || amount <= 0 || (o.kind === 'fire' && this.has('fireproof'))) return false;
    const g = this.game, b = this.body;
    if (o.from && !o.through && g.use.shielded(o.from)) {
      g.audio.play('block', b.x, b.y + 1.2, b.z, 0.9);
      this.safe = 6;
      g.use.parry(amount);
      return false;
    }
    const armor = o.through ? 0 : this.inv.protection, dealt = amount * (1 - Math.min(20, armor) * 0.04) * (o.kind === 'bare' ? 1 : this.inv.ward(o.kind) * (1 - 0.2 * Math.min(4, this.effects.get('tough')?.level ?? 0))), soaked = Math.min(this.extra, dealt);
    if (!o.through && armor) for (const name of this.inv.hurtArmor(amount)) { g.ui.say(`Your ${name.toLowerCase()} fell apart`); g.audio.play('snap', b.x, b.y + 1, b.z); }
    this.extra -= soaked;
    this.health -= dealt - soaked;
    if (o.fire) this.burning = Math.max(this.burning, o.fire);
    this.hurtTime = 10;
    this.safe = 10;
    this.tire(0.1);
    this.hurtSide = g.rng.chance(0.5) ? 1 : -1;
    if (o.from) {
      const dx = b.x - o.from[0], dz = b.z - o.from[1], d = Math.hypot(dx, dz) || 1, k = (o.push ?? 0.4) * this.inv.knockback;
      if (k) { b.vx = b.vx * 0.5 + (dx / d) * k; b.vz = b.vz * 0.5 + (dz / d) * k; b.vy = Math.min(0.4, b.vy * 0.5 + k); }
      this.hurtSide = Math.sign(Math.cos(this.yaw) * dx - Math.sin(this.yaw) * dz) || 1;
    }
    g.audio.play('hurt', b.x, b.y + 1.5, b.z, 0.8);
    if (this.health <= 0.001 && !(o.kind !== 'bare' && this.spared())) { this.health = 0; this.dead = true; g.died(cause); }
    return true;
  }

  /** A charm in one of the hands breaks instead of whoever holds it. */
  private spared(): boolean {
    const g = this.game, b = this.body, { inv } = this, left = inv.off?.key === 'charm';
    if (!left && inv.main?.key !== 'charm') return false;
    inv.using(left, () => inv.spend());
    this.effects.clear();
    this.health = 1;
    this.burning = 0;
    this.dose({ effect: 'renew', level: 2, ticks: 900 });
    this.dose({ effect: 'stout', level: 2, ticks: 100 });
    this.dose({ effect: 'fireproof', level: 1, ticks: 800 });
    g.audio.play('saved', b.x, b.y + 1, b.z, 1);
    for (const c of [[0.5, 1.7, 1.1], [1.7, 1.4, 0.6]] as const) g.fx.sparkle(b.x, b.y + 1, b.z, 24, [...c]);
    g.ui.say('The charm broke instead of you');
    return true;
  }

  revive() {
    this.dead = false;
    this.health = this.food = 20;
    this.saturation = 5;
    this.exhaustion = this.burning = this.hurtTime = 0;
    this.air = FULL_AIR;
    this.cure();
    this.safe = 60;
    this.sprinting = this.flying = this.gliding = false;
    this.surging = this.boosts.length = 0;
    this.ride = null;
  }

  /** `more` is what the player has in hand while a window is open. */
  save(more: readonly Stack[] = []): PlayerSave {
    const b = this.body;
    let { slots } = this.inv;
    if (more.length) { slots = clean(slots); for (const s of more) stow(slots, s); }
    // nobody is still on a pegasus when they are back, so whoever leaves in mid-air comes down softly
    const brews = new Map(this.effects), on = this.ride;
    if (on instanceof Steed && this.soars(on) && !on.m.onGround) brews.set('drift', { level: 1, left: Math.max(LANDS, this.effects.get('drift')?.left ?? 0) });
    // back next to what they sat in
    const [x, y, z] = this.seat ? upFrom(this.game.get, this.seat, this.yaw) : [b.x, this.ride ? this.ride.m.y + (this.ride instanceof Steed ? 0.05 : 0.65) : b.y, b.z];
    return { x, y, z, yaw: this.yaw, pitch: this.pitch, health: this.health, food: this.food, saturation: this.saturation, air: this.air, ...(this.inv.ender.some(Boolean) && { ender: this.inv.ender }), ...(this.lodestone && { lodestone: this.lodestone }), slots, armor: this.inv.armor, off: this.inv.off, selected: this.inv.selected, flying: this.flying, ...(this.gliding && { gliding: true }), home: this.home, level: this.level, bar: this.bar, seed: this.seed, effects: [...brews].map(([e, s]) => [e, s.level, s.left]), extra: this.extra };
  }
  restore(s: PlayerSave) {
    this.body.put(s.x, s.y, s.z);
    this.yaw = s.yaw; this.pitch = s.pitch; this.health = s.health; this.food = s.food; this.saturation = s.saturation; this.air = s.air; this.flying = s.flying; this.gliding = s.gliding === true; this.home = s.home;
    this.inv.ender = Array.from({ length: 27 }, (_, i) => sound(s.ender?.[i] ?? null));
    this.lodestone = s.lodestone;
    this.inv.slots = clean(s.slots); this.inv.armor = clean(s.armor); this.inv.off = sound(s.off ?? null); this.inv.selected = s.selected;
    this.level = s.level ?? 0; this.bar = s.bar ?? 0; this.seed = s.seed ?? newSeed(); this.extra = s.extra ?? 0;
    this.effects.clear();
    for (const [e, level, left] of s.effects ?? []) if (e in EFFECT) this.effects.set(e, { level, left });
    if (this.health <= 0) this.revive();
  }
}
