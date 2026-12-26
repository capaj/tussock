import * as THREE from 'three';
import type { Sound } from '../audio/audio.ts';
import { angleDelta, clamp, rand3, smoothstep } from '../core/math.ts';
import { head, headOf } from '../render/blooms.ts';
import type { FrameInfo } from '../render/engine.ts';
import type { FurRenderer, PartLight } from '../render/fur.ts';
import type { Wings } from '../render/wings.ts';
import { inSight } from '../render/worldview.ts';
import * as B from '../world/blocks.ts';
import type { World } from '../world/world.ts';
import { calm, critter, drawCritter, type Pose } from './birds.ts';
import { entityLight } from './body.ts';
import type { Effects } from '../render/effects.ts';
import { Act, drumming, spot, type Plan, type Spot } from './flight.ts';
import type { Flier, Flock } from './flock.ts';
import { bloomOf } from './meadow.ts';
import type { Mob } from './mobs.ts';
import { tiny, type WildKey } from './wild.ts';

/** How often a second each kind calls while it is on the wing, and how far that carries. */
const CALLING: Partial<Record<WildKey, number>> = { goose: 0.32, gull: 0.10, crow: 0.09, hawk: 0.05, swallow: 0.22, crossbill: 0.22, finch: 0.10, kingfisher: 0.45, bunting: 0.12, duck: 0.12, heron: 0.05, snowowl: 0.02 };
/** Loudness and reach of a voice by kind; the rest are like a robin. */
const LOUD: Partial<Record<WildKey, readonly [vol: number, reach: number]>> = { crow: [0.75, 13], magpie: [0.6, 11], gull: [0.7, 15], heron: [0.7, 13], hawk: [0.7, 19], vulture: [0.3, 6], goose: [0.8, 20], owl: [0.75, 17], snowowl: [0.6, 15], duck: [0.55, 9], blackbird: [0.75, 11], thrush: [0.75, 11], tit: [0.5, 7.5], bunting: [0.5, 7], swallow: [0.45, 7], sparrow: [0.5, 7], woodpecker: [0.7, 10] };
const HUMS: Partial<Record<WildKey, readonly [kind: string, vol: number, rate: number]>> = { bumblebee: ['bumble', 0.55, 1], dragonfly: ['dragon', 0.22, 1], moth: ['moth', 0.10, 1], moonmoth: ['moth', 0.09, 0.6] };

/** What has to be remembered of one of them between two pictures. */
interface View {
  of: Flier;
  /** Pictures counted: when it was last there, and last looked at. */
  frame: number;
  seen: number;
  plan: Plan | null;
  air: boolean;
  yaw: number; pitch: number; roll: number;
  open: number; lift: number; fly: number; flare: number; beat: number; gait: number;
  /** Where the head turns to, and when it turns again. */
  lookYaw: number; lookPitch: number; look: number;
  headYaw: number; headPitch: number;
  /** Beats its wings or glides, until when. */
  flaps: boolean; until: number;
  /** How far it sits on a flower, and which way is up there. */
  held: number; up: THREE.Vector3;
  grow: number;
  /** Which phrase it said last, and until when its beak is open. */
  said: number; called: number; rolled: number; talks: number;
}
const S = spot(), P: Pose = calm(), H = head(), light: PartLight = { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 };
const root = new THREE.Matrix4(), down = new THREE.Matrix4(), euler = new THREE.Euler(), turn = new THREE.Quaternion(), tilt = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), size3 = new THREE.Vector3(), at = new THREE.Vector3();

/** Shows the birds and insects of the flock and lets them be heard. */
export class Aviary {
  /** Birds on the ground close by: they part the grass. World coordinates and how wide. */
  readonly feet: THREE.Vector4[] = [];
  private readonly views = new Map<number, View>();
  private readonly world: World;
  private readonly sound: Sound;
  private frame = 0;
  /** 0 day .. 1 night. */
  night = 0;
  constructor(world: World, sound: Sound) { this.world = world; this.sound = sound; }

  draw(f: FrameInfo, flock: Flock, fur: FurRenderer, wings: Wings, alpha: number) {
    const now = flock.now(alpha), dt = Math.min(0.1, f.dt);
    this.frame++;
    this.feet.length = 0;
    for (const b of flock.list) this.show(this.view(b), f, now, dt, fur, wings);
    for (const [id, v] of this.views) {
      if (v.frame === this.frame) continue;
      // no longer there: the last of it vanishes
      if (v.of.dead || v.seen !== this.frame - 1 || (v.grow -= dt * 3) <= 0.05) { this.views.delete(id); continue; }
      this.show(v, f, now, 0, fur, wings);
    }
  }
  private view(b: Flier): View {
    let v = this.views.get(b.id);
    if (!v || v.of !== b) {
      v = { of: b, frame: 0, seen: -9, plan: null, air: false, yaw: 0, pitch: 0, roll: 0, open: 0, lift: 0, fly: 0, flare: 0, beat: b.seed, gait: 0, lookYaw: 0, lookPitch: 0, look: 0, headYaw: 0, headPitch: 0, flaps: true, until: 0, held: 0, up: new THREE.Vector3(0, 1, 0), grow: 0, said: -1, called: -1, rolled: -1, talks: -1 };
      this.views.set(b.id, v);
      if (b.wild.sings) this.sound.rehearse(b.kind);
    }
    v.frame = this.frame;
    return v;
  }

  private show(v: View, f: FrameInfo, now: number, dt: number, fur: FurRenderer, wings: Wings) {
    const b = v.of, k = b.wild, p = b.doing(now), s = b.at(now, S), small = tiny(k), bug = k.style === 'hum' || k.style === 'flutter', dist = Math.hypot(s.x - f.eye.x, s.y - f.eye.y, s.z - f.eye.z), time = now / 20;
    if (dt > 0) v.grow = Math.min(1, v.grow + dt * (small ? 1.6 : 4));
    this.hear(v, p, s, now, dist);
    if (dist > k.far * fur.plenty) return;
    const c = critter(b.model), size = k.scale * (0.95 + 0.1 * b.seed) * v.grow, tall = c.tall * size;
    // on a flower: exactly where its head sways at this moment
    let held = 0;
    if (small && (held = this.settle(b, p, s, f)) > 0) v.up.copy(H.up);
    const reach = c.reach * size + 0.4, x = s.x - f.origin.x, z = s.z - f.origin.z;
    if (!inSight(f, x - reach, s.y - reach, z - reach, x + reach, s.y + reach + tall, z + reach)) return;
    const fresh = v.seen !== this.frame - 1, to = (a: number, goal: number, rate: number) => (fresh ? goal : a + (goal - a) * (1 - Math.exp(-rate * dt)));
    v.seen = this.frame;

    // ---- the wings
    const flat = Math.hypot(s.vx, s.vz), climb = clamp(s.vy / Math.max(flat, 0.05), -1.2, 1.5), dead = p.act === Act.Fall, slowEnd = Math.hypot(p.U, p.V, p.W) < 0.12, slowStart = Math.hypot(p.u, p.v, p.w) < 0.15;
    const lands = p.act === Act.Fly && slowEnd ? smoothstep(11, 1, s.left) : 0, starts = p.act === Act.Fly && slowStart ? smoothstep(13, 3, s.past) : 0, must = lands > 0.12 || starts > 0.05 || climb > 0.4;
    let open = s.air ? 1 : 0, lift = 0, rate = k.beat;
    if (dead) { open = 0.45; lift = 0.2; } else if (s.air) {
      if (k.style === 'bound') { if (must || Number.isNaN(s.wave) || Math.cos(s.wave) > -0.1) lift = 0.95; else open = 0.14; }
      else if (k.style === 'row') lift = climb < -0.5 && !must ? 0.12 : clamp(0.70 + climb * 0.6, 0.45, 1);
      else if (k.style === 'glide' || k.style === 'soar') {
        if (time > v.until || time < v.until - 12) { const soars = k.style === 'soar' || p.act === Act.Ring; v.flaps = !v.flaps; v.until = time + (v.flaps ? 0.6 + rand3(b.id, Math.floor(now), 3) * 0.9 : (soars ? 2.8 : 0.8) + rand3(b.id, Math.floor(now), 4) * (soars ? 6 : 1.9)); }
        lift = must ? 0.95 : v.flaps && climb > -0.3 ? 0.66 : 0;
      } else if (k.style === 'flutter') { lift = 0.80 + 0.20 * Math.sin(time * 2.3 + b.seed * 40); if (Math.sin(time * 0.83 + b.seed * 70) > 0.86) lift = 0.12; rate *= 0.85 + 0.3 * rand3(b.id, Math.floor(now / 9), 5); }
      rate *= 1 + 0.30 * starts + 0.12 * lands;
    } else if (k.style === 'flutter') { const q = Math.sin(time * 0.62 + b.seed * 50) + 0.5 * Math.sin(time * 1.7 + b.seed * 20); open = smoothstep(-0.2, 1.1, q) * 0.92; }
    v.beat = (v.beat + rate * dt) % 1000;
    v.open = to(v.open, open, s.air ? 20 : k.style === 'flutter' ? 6 : 11);
    v.lift = to(v.lift, lift, clamp(k.beat * 1.3, 4, 14));
    v.fly = to(v.fly, s.air ? 1 : 0, bug ? 16 : 10);
    v.flare = to(v.flare, lands, 14);
    if (!small && !s.swim && dist < 20 && v.fly < 0.9) this.feet.push(new THREE.Vector4(s.x, s.y, s.z, (0.42 + Math.min(0.45, c.tall * size * 1.1)) * (1 - v.fly) * smoothstep(20, 15, dist)));
    // ---- the body
    const clings = p.act === Act.Cling, fallen = dead && !s.air, bank = s.air && !dead ? -Math.atan((s.turn * flat) / 0.0245) * (bug ? 0.45 : 0.72) : 0;
    v.yaw = fresh ? s.yaw : v.yaw + angleDelta(v.yaw, s.yaw) * (1 - Math.exp(-(p.act === Act.Flit ? 5 : s.air ? 20 : small ? 5 : 13) * dt));
    v.pitch = to(v.pitch, dead ? (fallen ? 0 : s.past * 0.33) : clings ? -1.22 : s.air ? clamp(-Math.atan2(s.vy, Math.max(flat, 0.03)) * (bug ? 0.25 : 0.72), -1, 1) : 0, dead ? 40 : clings ? 14 : bug ? 6 : 12);
    v.roll = to(v.roll, dead ? (fallen ? 2.7 : s.past * 0.41 + b.seed) : clamp(bank, -1.15, 1.15), dead ? 40 : 7);
    v.gait = to(v.gait, s.pace > 0 && !k.move.hops ? 1 : 0, 14);
    // ---- the head: quick turns, still in between
    if (time > v.look || time < v.look - 9) { const n = Math.floor(now), calmly = s.air ? 0.25 : 1; v.look = time + 0.35 + rand3(b.id, n, 6) * (k.move.idle > 60 ? 3.2 : 1.5); v.lookYaw = (rand3(b.id, n, 7) - 0.5) * (k.guild === 'large' && k.awake === 'night' ? 2.6 : 1.5) * calmly; v.lookPitch = (rand3(b.id, n, 8) - 0.5) * 0.5 * calmly; }
    const talk = time < v.talks ? 1 : 0;
    v.headYaw = to(v.headYaw, clings || s.peck > 0.05 ? 0 : v.lookYaw, 17);
    v.headPitch = to(v.headPitch, dead ? 0.6 : clings ? 1.02 : talk ? -0.30 : s.peck > 0.05 ? 0 : v.lookPitch, 13);
    v.held = to(v.held, held, 9);

    P.time = time; P.seed = b.seed; P.open = v.open; P.beat = v.beat; P.lift = v.lift; P.fly = v.fly; P.flare = v.flare; P.headYaw = v.headYaw; P.headPitch = v.headPitch;
    P.peck = clings ? s.peck * 0.32 : s.peck; P.gape = talk * (0.35 + 0.65 * Math.abs(Math.sin(time * 13 + b.seed * 9))); P.stride = s.stride / k.scale; P.gait = v.gait; P.swim = s.swim;
    // turned around its middle; whoever sits on a flower leans the way the flower does
    let { x: X, y: Y, z: Z } = s;
    if (clings) { X -= Math.sin(v.yaw) * 0.045; Z -= Math.cos(v.yaw) * 0.045; }
    if (s.swim) Y += 0.012 * Math.sin(time * 2.1 + b.seed * 30);
    root.makeRotationFromEuler(euler.set(v.pitch, v.yaw, v.roll, 'YXZ'));
    if (v.held > 0.01) root.premultiply(down.makeRotationFromQuaternion(turn.identity().slerp(tilt.setFromUnitVectors(UP, v.up), v.held)));
    root.setPosition(X + v.up.x * tall * v.held, Y + tall * (1 + (v.up.y - 1) * v.held), Z + v.up.z * tall * v.held).multiply(down.makeTranslation(0, -tall, 0)).scale(size3.setScalar(size));
    drawCritter(fur, wings, c, P, root, entityLight(this.world.lightAt(Math.floor(X), Math.floor(Y + 0.15), Math.floor(Z)), light), size, dist, dead && s.past < 7 ? 0.7 : 0, v);
  }

  /** Moves an insect to the very head of the flower it sits on, comes to or has just left. Returns how much it is held there. */
  private settle(b: Flier, p: Plan, s: Spot, f: FrameInfo): number {
    let X = p.x, Y = p.y, Z = p.z, dice = p.b, k = 0, hold = 0;
    if (p.act === Act.Bloom) k = hold = 1;
    else if (p.act === Act.Flit) {
      const q = clamp(s.past / Math.max(1, p.span), 0, 1), last = b.last;
      if (q > 0.55 && Math.abs(p.V + 0.02) < 1e-3 && Math.hypot(p.U, p.W) < 1e-3) { k = smoothstep(0.55, 1, q); hold = smoothstep(0.9, 1, q); X = p.X; Y = p.Y; Z = p.Z; } else if (q < 0.45 && last?.act === Act.Bloom) { k = 1 - smoothstep(0, 0.45, q); hold = 1 - smoothstep(0, 0.12, q); X = last.x; Y = last.y; Z = last.z; dice = last.b; }
    }
    if (k <= 0) return 0;
    const cx = Math.floor(X), cy = Math.floor(Y), cz = Math.floor(Z), v = this.world.get(cx, cy, cz), kind = bloomOf(v);
    if (kind < 0) return 0;
    headOf(cx, cy, cz, kind, (v & 255) === B.POT, dice, f.origin, H);
    at.copy(H.at).addScaledVector(H.up, 0.004);
    s.x += (at.x - X) * k; s.y += (at.y - Y) * k; s.z += (at.z - Z) * k;
    return hold;
  }

  // ------------------------------------------------------------ voices

  /** Honeybees are creatures with a home, but they hum like the wild ones. Those with full legs lose a little of the pollen. */
  buzz(f: FrameInfo, all: readonly Mob[], fx: Effects, alpha: number) {
    for (const m of all) {
      if (!m.mind || m.dead) continue;
      const b = m.body, x = b.px + (b.x - b.px) * alpha, y = b.py + (b.y - b.py) * alpha + 0.2, z = b.pz + (b.z - b.pz) * alpha, dist = Math.hypot(x - f.eye.x, y - f.eye.y, z - f.eye.z), angry = m.anger > 0;
      if (m.swell > 0.35 && dist < (angry ? 14 : 9)) this.sound.hum(1e9 + m.id, 'bee', x, y, z, (angry ? 0.75 : 0.45) * (m.grow ? 0.6 : 1), (angry ? 1.22 : 1) * (m.grow ? 1.35 : 1) * (0.94 + 0.12 * m.seed) * (0.95 + Math.min(0.15, Math.hypot(b.x - b.px, b.y - b.py, b.z - b.pz) * 0.7)));
      if (m.laden && m.swell > 0.5 && dist < 20 && Math.random() < f.dt * 3.5) fx.pollen(x, y - 0.12, z);
    }
    // from inside a nest comes a murmur
    if (this.night > 0.6) return;
    for (const t of f.view.visible) {
      if (t.level || !t.emitters.length || Math.hypot(Math.max(t.x - f.eye.x, 0, f.eye.x - t.x - 32), Math.max(t.z - f.eye.z, 0, f.eye.z - t.z - 32)) > 7) continue;
      const e = t.emitters;
      for (let i = 0; i < e.length; i += 4) if (e[i + 3]! >= 112 && e[i + 3]! < 128) {
        const x = t.x + e[i]! + 0.5, y = e[i + 1]! + 0.5, z = t.z + e[i + 2]! + 0.5;
        if (Math.hypot(x - f.eye.x, y - f.eye.y, z - f.eye.z) < 7) this.sound.hum(2e9 + ((x * 31 + z * 57 + y) | 0), 'bee', x, y, z, 0.16, 0.78);
      }
    }
  }

  private hear(v: View, p: Plan, s: Spot, now: number, dist: number) {
    const b = v.of, k = b.wild, { sound } = this;
    if (v.grow <= 0 || dist > 190) return;
    const hum = HUMS[b.kind];
    if (hum && s.air && dist < 9) { sound.hum(b.id, hum[0], s.x, s.y, s.z, hum[1] * v.grow, hum[2] * (0.94 + 0.12 * b.seed) * (0.93 + Math.min(0.2, Math.hypot(s.vx, s.vy, s.vz) * 1.1))); return; }
    if (tiny(k) || b.dead) return;
    const [vol, reach] = LOUD[b.kind] ?? [0.6, 8.5], pitch = 0.94 + 0.12 * b.seed, say = (what: 'song' | 'call' | 'drum', n: number, loud = 1) => { const who = b.model === 'duckling' || (b.model === 'drake' && what === 'song') ? b.model : b.kind; return sound.bird(who, what, Math.floor(b.seed * 997) + n, s.x, s.y + 0.2, s.z, vol * loud, reach, pitch); }, time = now / 20;
    if (v.plan !== p) {
      const first = !v.plan;
      v.plan = p; v.said = v.rolled = -1;
      if (!first && s.past < 6) {
        if (s.air && !v.air && dist < 18) sound.bird(k.guild === 'song' && k.far < 100 ? 'song' : k.guild === 'fowl' ? 'fowl' : 'large', 'wings', b.id, s.x, s.y, s.z, 0.6, 2.6, pitch);
        if (p.act === Act.Fly && p.a > k.speed * 1.06 && rand3(b.id, Math.floor(p.t0), 11) < 0.55) v.talks = time + say('call', 0);
      }
    }
    v.air = s.air;
    if (p.act === Act.Perch && p.b > 0 && k.sings) {
      const every = k.every ?? 80, q = now - p.t0 - 10, n = Math.floor(q / every);
      if (n >= 0 && n !== v.said) { v.said = n; if (q - n * every < 10 && rand3(b.id, n, Math.floor(p.t0), 12) < 0.86) v.talks = time + say('song', n); }
    } else if (p.act === Act.Cling) {
      const [roll] = drumming(p, s.past, k.move);
      if (roll >= 0 && roll !== v.rolled) { v.rolled = roll; say('drum', 0); }
    } else {
      const often = s.air ? CALLING[b.kind] : s.swim ? 0.05 : 0, slot = Math.floor(now / 20);
      if (often && slot !== v.called) { v.called = slot; if (rand3(b.id, slot, 13) < often) v.talks = time + say(s.swim || b.kind === 'goose' || b.kind === 'gull' || b.kind === 'crow' || b.kind === 'hawk' || b.kind === 'heron' ? 'song' : 'call', slot, 0.8); }
    }
  }
}
