import * as THREE from 'three';
import { clamp, lerp } from '../../core/math.ts';
import { modelOf } from '../../render/props.ts';
import { breath, type Motion, type Set, type Thing, type V3 } from '../flesh.ts';
import type { Kin } from './kin.ts';
import { angles, back, bent, carry, frame, limb, times, turn, unit, vec, within, type Vec } from './limbs.ts';

/*
 * How people hold themselves. A stance does not say by how much a knee is bent, but where the hips, the soles and the hands are. Two of them can be
 * mixed that way without a foot leaving the ground or a hand letting go of the handle, and whoever invents a movement thinks in places instead of
 * angles. Everything is in metres and radians for somebody who is grown up: x to their left, y up from the soles, z to the front.
 *
 * The left side is number 0, the right one number 1.
 */

/** How high the ankle is above the sole, and where the heel and the ball of the foot are, seen from below the ankle. */
export const SOLE = 0.078, HEEL = -0.106, BALL = 0.120;
/** How high the hips are when somebody stands upright, and where the shoulders are, seen from the hips. */
export const HIPS = 0.76, SHOULDER: V3 = [0.275, 0.475, 0];
/** How far a hand gets from the shoulder, and an ankle from the hip. */
export const REACH = 0.505, LEG = 0.679;

/** A gown that nothing pushes against: from how far above the hips down to how far below them it goes, and how far out it is up there and at its hem, to the front and the back and to the sides. */
export const GOWN = { up: 0.06, down: 0.52, deep: [0.162, 0.198], wide: [0.210, 0.290] } as const;
/** So far it opens at most for every metre it hangs down: then it is stretched. */
const OPEN = 0.62, WIDE = 0.7;
/** By how much it has to open for every metre it hangs down, see giveWay, to have room for something that is so far out at that depth below the hips. */
const opens = (out: number, down: number, [top, hem]: readonly [number, number]) => { const k = clamp((down + GOWN.up) / (GOWN.down + GOWN.up), 0.25, 1); return down > GOWN.down + 0.01 ? 0 : (out - lerp(top, hem, k)) / (k * (GOWN.down + 0.02)); };

/** What something goes along with: the ground under their feet, the trunk, the head, or one of the fists, or the tip of the thing before it, where it keeps the directions of the ground. */
export type Where = 'ground' | 'trunk' | 'head' | 'left' | 'right' | 'tip';
/** Something besides the thing they hold. `dir` is where the top of the model points, `edge` where its edge or its left side does, `along` how far up the model the place `at` is, 0..1, `size` how many metres a block of it measures, and `tip` how far up it something else is fastened. */
export interface Prop { key: string; on: Where; at: V3; dir: V3; edge: V3; size: number; along: number; tip?: number; /** Moves, although it goes along with the ground. */ moves: boolean }
/** Where a line begins or ends: a place seen from between the feet, one of the fists, or the tip of something. */
export type End = V3 | 'left' | 'right' | 'tip';
/** A line or a string from one place to another, as long as the way times `loose`, as thick as a rope or as thin as a thread. `off` is how far away from there its second end is. */
export interface Cord { from: End; to: End; loose: number; thick: boolean; off: V3 }

const SIZE = 64, HIP = 0, TRUNK = 3, HEAD = 6, MORE = 9, FOOT = 16, HAND = 36, TOOL = 48;
const a = vec(), c = vec(), d = vec(), m = turn(), w = turn();

/** One foot: where it is when it is flat on the ground (the spot below the ankle), how high above the ground it touches down, by how much the heel is up (below 0: the toes), which way it points, where the knee goes, and whether it stands firm, which keeps the hips within its reach. */
export interface Step { x: number; y?: number; z: number; pitch?: number; turn?: number; knee?: V3; firm?: number }

export class Stance {
  readonly n = new Float64Array(SIZE);
  private part(from: number, size: number) { return this.n.subarray(from, from + size); }
  /** Where the hips are, seen from where they are when somebody stands upright. */
  readonly hip: Vec = this.part(HIP, 3);
  /** How far the trunk leans forward, turns to the left and tips to the right, all of it above the hips. */
  readonly trunk: Vec = this.part(TRUNK, 3);
  /** How far down, to the left and to the right side the head is on top of what it looks at. That is measured against the ground, whatever the trunk does. */
  readonly head: Vec = this.part(HEAD, 3);
  /** 0..1: how much the head turns to what it looks at. */
  get gaze() { return this.n[MORE]!; } set gaze(v: number) { this.n[MORE] = v; }
  /** How far the mouth is open. */
  get jaw() { return this.n[MORE + 1]!; } set jaw(v: number) { this.n[MORE + 1] = v; }
  /** How far the hips turn to the left without the trunk. */
  get twist() { return this.n[MORE + 2]!; } set twist(v: number) { this.n[MORE + 2] = v; }
  /** 0..1: how far they have laid themselves down on their back; then by how much they are turned onto their left side, and where they lie. */
  get lie() { return this.n[MORE + 3]!; } set lie(v: number) { this.n[MORE + 3] = v; }
  get roll() { return this.n[MORE + 4]!; } set roll(v: number) { this.n[MORE + 4] = v; }
  /** By how much all of it is turned to the left and lifted off the ground. */
  get spin() { return this.n[MORE + 5]!; } set spin(v: number) { this.n[MORE + 5] = v; }
  get rise() { return this.n[MORE + 6]!; } set rise(v: number) { this.n[MORE + 6] = v; }

  readonly props: Prop[] = [];
  readonly cords: Cord[] = [];
  /** The thing in their hand is not to be seen. */
  bare = false;

  copy(o: Stance) { this.n.set(o.n); return this.take(o); }
  private take(o: Stance) { this.props.length = this.cords.length = 0; this.props.push(...o.props); this.cords.push(...o.cords); this.bare = o.bare; return this; }
  /** Goes over to another one, 0..1. Things only the other one has are there from the middle on. */
  blend(o: Stance, k: number) { const p = this.n, q = o.n; for (let i = 0; i < SIZE; i++) p[i]! += (q[i]! - p[i]!) * k; if (k > 0.35) this.take(o); return this; }
  /** Goes over by `k`, 0..1, to what `make` turns a copy of this stance into. Whoever gets from one thing to the next like that never jumps. */
  toward(k: number, make: (o: Stance) => void) {
    if (k <= 0.0005) return this;
    const o = SPARE.pop() ?? new Stance();
    make(o.copy(this));
    this.blend(o, Math.min(1, k));
    SPARE.push(o);
    return this;
  }
  /** Upright, with both arms hanging down and nothing in them. */
  clear() {
    this.n.fill(0);
    this.props.length = this.cords.length = 0;
    this.bare = false;
    this.gaze = 1;
    this.foot(0, { x: 0.11, z: 0 }).foot(1, { x: -0.11, z: 0 }).arm(0, 0, 0.08, 0.2).arm(1, 0, 0.08, 0.2);
    return this.hold([0, 1, 0], [0, 0, 1]);
  }

  // ------------------------------------------------------------ legs

  foot(i: 0 | 1, s: Step) { const o = FOOT + i * 10, l = s.knee, out = i ? -1 : 1; this.n.set([s.x, s.y ?? 0, s.z, s.pitch ?? 0, s.turn ?? 0, l ? l[0] : out * 0.12, l ? l[1] : 1, l ? l[2] : 1, s.firm ?? 1], o); return this; }
  /** Moves a foot that is somewhere already. */
  shift(i: 0 | 1, x: number, y: number, z: number, pitch = 0, yaw = 0) { const o = FOOT + i * 10, { n } = this; n[o]! += x; n[o + 1]! += y; n[o + 2]! += z; n[o + 3]! += pitch; n[o + 4]! += yaw; return this; }
  /** An ankle is somewhere in the air, and nothing holds the foot: legs that dangle from a chair, or somebody on their knees. */
  hang(i: 0 | 1, x: number, y: number, z: number, pitch = 0, yaw = 0, knee?: V3) {
    const pz = pitch > 0 ? BALL : HEEL, at = carry(a, bent(w, pitch, yaw, 0), 0, SOLE, -pz);
    return this.foot(i, { x: x - at[0]! - Math.sin(yaw) * pz, y: y - at[1]!, z: z - at[2]! - Math.cos(yaw) * pz, pitch, turn: yaw, knee, firm: 0 });
  }
  /** Where the knee of a leg goes, as a direction. */
  knee(i: 0 | 1, x: number, y: number, z: number) { this.n.set([x, y, z], FOOT + i * 10 + 5); return this; }
  /** Nothing holds the feet: they go along with the hips as they are now, as when somebody jumps. */
  loose(k = 0) { for (const i of [0, 1]) this.n[FOOT + i * 10 + 8] = k; return this; }

  // ------------------------------------------------------------ arms

  /** A hand goes to a place seen from the hips, which turns with the trunk: to the chest, to the mouth, to a pocket. `pole` is where the elbow goes. */
  hand(i: 0 | 1, x: number, y: number, z: number, pole?: V3) { const p = pole ?? [i ? -0.45 : 0.45, -0.75, -0.6]; this.n.set([x, y, z, p[0], p[1], p[2]], HAND + i * 6); return this; }
  /** A hand goes to a place seen from between the feet: to the ground, to a tree, to whatever stands in front of them. Say first how the trunk is. */
  reach(i: 0 | 1, x: number, y: number, z: number, pole?: V3) {
    bent(m, this.trunk[0]!, this.trunk[1]!, this.trunk[2]!);
    back(a, m, x - this.hip[0]!, y - HIPS - this.hip[1]!, z - this.hip[2]!);
    const p = pole ?? [i ? -0.45 : 0.45, -0.75, -0.6];
    back(c, m, p[0], p[1], p[2]);
    this.n.set([a[0]!, a[1]!, a[2]!, c[0]!, c[1]!, c[2]!], HAND + i * 6);
    return this;
  }
  /** An arm by its angles: how far it is raised to the front (0 hangs down, 1.57 is level), how far out from the body, by how much the elbow is bent, and how far the whole of it turns in front of the chest. */
  arm(i: 0 | 1, fore: number, out: number, bend: number, across = 0) {
    const s = i ? -1 : 1;
    bent(w, -fore, -s * across, s * out);
    carry(a, w, 0, -0.26 - 0.248 * Math.cos(bend), 0.248 * Math.sin(bend));
    this.n.set([a[0]! + s * SHOULDER[0], a[1]! + SHOULDER[1], a[2]!, -w[6]!, -w[7]!, -w[8]!], HAND + i * 6);
    return this;
  }
  /** Moves a hand that is somewhere already, seen from the hips. */
  nudge(i: 0 | 1, x: number, y: number, z: number) { const o = HAND + i * 6, { n } = this; n[o]! += x; n[o + 1]! += y; n[o + 2]! += z; return this; }
  /** Where a hand is, seen from the hips. */
  where(i: 0 | 1): V3 { const o = HAND + i * 6; return [this.n[o]!, this.n[o + 1]!, this.n[o + 2]!]; }

  // ------------------------------------------------------------ what they hold

  /**
   * How the thing in the right hand points, seen from the trunk: `dir` is where its top goes, `edge` where its edge does. `off` is how far its handle is from
   * the middle of the fist, `slide` by how much further up (in blocks of the model) the fist has it than usual, and `size` how much larger it is.
   */
  hold(dir: V3, edge: V3, off: V3 = [0, 0, 0], slide = 0, size = 1) { this.n.set([...dir, ...edge, ...off, slide, size], TOOL); return this; }
  /**
   * Takes the thing with both hands, or with the right one only. All places and directions are seen from between the feet: the right hand is at `at`, the
   * thing points to `dir`, and the left hand has it `other` metres further up (below 0: further down). Say first how the trunk is.
   */
  wield(at: V3, dir: V3, edge: V3, other?: number, slide = 0, poles?: [V3, V3]) {
    this.reach(1, ...at, poles?.[1]);
    d.set(dir); unit(d);
    const [x, y, z] = [d[0]!, d[1]!, d[2]!];
    if (other !== undefined) this.reach(0, at[0] + x * other, at[1] + y * other, at[2] + z * other, poles?.[0]);
    bent(m, this.trunk[0]!, this.trunk[1]!, this.trunk[2]!);
    back(a, m, x, y, z); back(c, m, ...edge);
    this.n.set([a[0]!, a[1]!, a[2]!, c[0]!, c[1]!, c[2]!, 0, 0, 0, slide, 1], TOOL);
    return this;
  }
  /** Something else that is to be seen: what it goes along with, where it is, and where it points. */
  prop(key: string, on: Where, at: V3, o: { dir?: V3; edge?: V3; size?: number; along?: number; tip?: number; moves?: boolean } = {}) { this.props.push({ key, on, at, dir: o.dir ?? [0, 1, 0], edge: o.edge ?? [1, 0, 0], size: o.size ?? 1, along: o.along ?? 0, tip: o.tip, moves: o.moves ?? on !== 'ground' }); return this; }

  /** A line or a string between two places. */
  cord(from: End, to: End, loose = 1.002, thick = false, off: V3 = [0, 0, 0]) { this.cords.push({ from, to, loose, thick, off }); return this; }

  // ------------------------------------------------------------ into angles

  /** Turns the bones of somebody, and finds out where everything is that goes along with them. */
  settle(k: Kin, mo: Motion, set: Set, look: Shape) {
    const { n, trunk } = this, [l1, l2] = k.leg, [a1] = k.arm, a2 = 0.248, far = (l1 + l2) * 0.9995, lie = this.lie, chest = bent(look.chest, trunk[0]!, trunk[1]!, trunk[2]!), hips = bent(look.hips, 0, this.twist + trunk[1]! * 0.6, trunk[2]! * 0.5), H = look.at;
    // the hips sink as far as it takes to keep both soles on the ground
    H[0] = n[HIP]!; H[1] = k.hip + n[HIP + 1]!; H[2] = n[HIP + 2]!;
    for (const i of [0, 1] as const) { // where the ankles are
      const o = FOOT + i * 10, pitch = n[o + 3]!, pz = pitch > 0 ? BALL : HEEL, yaw = n[o + 4]!, f = bent(look.feet[i]!, pitch, yaw, 0), at = carry(look.ankles[i]!, f, 0, SOLE, -pz);
      at[0]! += n[o]! + Math.sin(yaw) * pz; at[1]! += n[o + 1]!; at[2]! += n[o + 2]! + Math.cos(yaw) * pz;
    }
    for (let round = 0; round < 2; round++) for (const i of [0, 1] as const) {
      const s = i ? -1 : 1, at = look.ankles[i]!, j = carry(a, hips, s * k.stance, 0, 0), flat = Math.hypot(at[0]! - j[0]! - H[0]!, at[2]! - j[2]! - H[2]!), most = at[1]! + Math.sqrt(Math.max(0.01, far * far - flat * flat)) - j[1]!, firm = n[FOOT + i * 10 + 8]!;
      if (H[1]! > most) H[1]! -= (H[1]! - most) * firm;
    }
    // lying down, or whirling around
    if (lie > 0.001 || this.spin || this.rise) { bent(m, -1.5708 * lie, 0, 0); bent(w, 0, this.roll * lie + this.spin, 0); angles(times(look.all, m, w), c); set(k.root, c[0]!, c[1]!, c[2]!, 0, (0.165 + 0.15 * Math.abs(Math.sin(this.roll))) * lie + this.rise, -0.16 * lie); }
    angles(chest, c);
    set(k.body, c[0]!, c[1]!, c[2]!, H[0]!, H[1]! - k.hip + breath(mo), H[2]!);
    let front = 0, behind = 0, wide = 0, high = -1, low = 1; // how far a gown has to give way to the legs, and how far the knees are up
    k.legs.forEach(([thigh, shin], i) => {
      const o = FOOT + i * 10, s = i ? -1 : 1, at = look.ankles[i]!, j = carry(d, hips, s * k.stance, 0, 0), x = at[0]! - j[0]! - H[0]!, y = at[1]! - j[1]! - H[1]!, z = at[2]! - j[2]! - H[2]!;
      const bend = limb(m, l1, l2, 1, x, y, z, n[o + 5]!, n[o + 6]!, n[o + 7]!);
      look.missed[2 + i] = Math.max(0, Math.hypot(x, y, z) - l1 - l2);
      times(look.leg, m, bent(w, bend, 0, 0));
      angles(m, c);
      set(thigh, c[0]!, c[1]!, c[2]!, H[0]! + j[0]! - s * k.stance, H[1]! + j[1]! - k.hip, H[2]! + j[2]!);
      set(shin, bend, 0, 0);
      const knee = look.knees[i]!;
      carry(knee, m, 0, -l1, 0); high = Math.max(high, knee[1]! + l1 * 0.72); low = Math.min(low, knee[1]! + l1 * 0.72);
      if (look.gown) { // the lower end of the thigh, the knee, and the shin where the hem is
        const under = (x: number, y: number, z: number) => { const at = back(c, hips, x + j[0]!, y + j[1]!, z + j[2]!), down = -at[1]!; front = Math.max(front, opens(at[2]!, down, GOWN.deep)); behind = Math.max(behind, opens(-at[2]!, down, GOWN.deep)); wide = Math.max(wide, opens(Math.abs(at[0]!), down, GOWN.wide)); };
        const t = knee[1]! > y ? clamp((knee[1]! + j[1]! + GOWN.down) / (knee[1]! - y), 0, 1) : 1, hx = lerp(knee[0]!, x, t), hy = lerp(knee[1]!, y, t), hz = lerp(knee[2]!, z, t);
        for (const e of [1, -1]) for (const f of [1, -1]) {
          carry(c, m, e * 0.092, -0.350, f * 0.110); under(c[0]!, c[1]!, c[2]!);
          carry(c, look.leg, e * 0.088, 0, f * 0.104); under(knee[0]! + c[0]!, knee[1]! + c[1]!, knee[2]! + c[2]!);
          carry(c, look.leg, e * 0.100, 0, f * 0.114); under(hx + c[0]!, hy + c[1]!, hz + c[2]!);
        }
      }
      knee[0]! += H[0]! + j[0]!; knee[1]! += H[1]! + j[1]!; knee[2]! += H[2]! + j[2]!;
      if (k.feet[i] === undefined) return;
      angles(within(w, look.leg, look.feet[i]!), c);
      set(k.feet[i]!, c[0]!, c[1]!, c[2]!);
    });
    look.trunk = trunk[0]!; look.sway = clamp((front - behind) * 0.3, -0.2, 0.2); look.open = Math.max(front - look.sway, behind + look.sway, 0); look.wide = wide; look.tight = look.open > OPEN || wide > WIDE; look.open = Math.min(OPEN, look.open); look.wide = Math.min(WIDE, wide); look.folded = low > 0.02 || (high > 0.02 && H[1]! < 0.62) || Math.abs(this.roll) * lie > 0.5;
    k.arms.forEach(([upper, fore], i) => {
      const o = HAND + i * 6, s = i ? -1 : 1, x = n[o]! - s * k.shoulder[0], y = n[o + 1]! - k.shoulder[1], z = n[o + 2]!, bend = limb(m, a1, a2, -1, x, y, z, n[o + 3]!, n[o + 4]!, n[o + 5]!), fist = look.fists[i]!;
      angles(m, c);
      set(upper, c[0]!, c[1]!, c[2]!);
      set(fore, bend, 0, 0);
      carry(fist, m, 0, -a1 - a2 * Math.cos(bend), -a2 * Math.sin(bend)); // where the hand really gets
      look.missed[i] = Math.hypot(fist[0]! - x, fist[1]! - y, fist[2]! - z);
      fist[0]! += s * k.shoulder[0]; fist[1]! += k.shoulder[1];
    });
    // the head turns against the trunk, as far as a neck does
    const g = this.gaze;
    within(w, chest, bent(m, mo.headPitch * 0.9 * g + n[HEAD]!, mo.headYaw * g + n[HEAD + 1]!, n[HEAD + 2]!)); angles(w, c);
    set(k.head, clamp(c[0]!, -0.95, 1.0), clamp(c[1]!, -1.3, 1.3), clamp(c[2]!, -0.6, 0.6));
    set(k.jaw, this.jaw, 0, 0);
    this.gather(k, mo, look);
  }
  /** Where the things are: the one in the right hand, and the others. */
  private gather(k: Kin, mo: Motion, look: Shape) {
    const { n } = this, { things } = look, tip: V3 = [0, 0, 0];
    let many = 0;
    const fist = (i: 0 | 1): V3 => { const f = look.fists[i]!; carry(d, look.chest, f[0]!, f[1]!, f[2]!); return [d[0]! + look.at[0]!, d[1]! + look.at[1]!, d[2]! + look.at[2]!]; };
    const put = (key: string, bone: number, at: ArrayLike<number>, along: number, size: number, moves: boolean) => {
      const model = modelOf(key), t = (things[many++] ??= { key, bone, at: new THREE.Matrix4(), moves }), e = m, f = model.turn ?? 0, cs = Math.cos(f), sn = Math.sin(f), X = [0, 1, 2].map((j) => e[j]! * cs - e[6 + j]! * sn), Z = [0, 1, 2].map((j) => e[j]! * sn + e[6 + j]! * cs);
      const o = [0, 1, 2].map((j) => at[j]! - (X[j]! * 0.5 + e[3 + j]! * along + Z[j]! * 0.5) * size);
      t.key = key; t.bone = bone; t.moves = moves;
      t.at.set(X[0]! * size, e[3]! * size, Z[0]! * size, o[0]!, X[1]! * size, e[4]! * size, Z[1]! * size, o[1]!, X[2]! * size, e[5]! * size, Z[2]! * size, o[2]!, 0, 0, 0, 1);
    };
    if (mo.held && mo.thing && !this.bare) {
      const f = look.fists[1]!, h = graspOf(mo.thing);
      a.set(n.subarray(TOOL, TOOL + 3)); c.set(n.subarray(TOOL + 3, TOOL + 6));
      frame(m, unit(a), c);
      put(mo.thing, k.body, [f[0]! + n[TOOL + 6]!, f[1]! + n[TOOL + 7]!, f[2]! + n[TOOL + 8]!], h.along + n[TOOL + 9]!, h.size * n[TOOL + 10]!, true);
    }
    for (const p of this.props) {
      a.set(p.dir); c.set(p.edge);
      frame(m, unit(a), c);
      const o: V3 | null = p.on === 'left' ? fist(0) : p.on === 'right' ? fist(1) : p.on === 'tip' ? tip : null, at: V3 = o ? [o[0] + p.at[0], o[1] + p.at[1], o[2] + p.at[2]] : p.at;
      if (p.tip !== undefined) { const k = (p.tip - p.along) * p.size; for (let j = 0; j < 3; j++) tip[j] = at[j]! + m[3 + j]! * k; }
      put(p.key, p.on === 'trunk' ? k.body : p.on === 'head' ? k.head : k.root, at, p.along, p.size, p.moves);
    }
    look.many = many;
    const end = (e: End): V3 => (e === 'left' ? fist(0) : e === 'right' ? fist(1) : e === 'tip' ? [...tip] : e);
    look.cords.length = 0;
    for (const c of this.cords) { const [x, y, z] = end(c.to); look.cords.push({ from: end(c.from), to: [x + c.off[0], y + c.off[1], z + c.off[2]], loose: c.loose, thick: c.thick }); }
  }
}

/** Stances that nobody needs at the moment. */
const SPARE: Stance[] = [];

/** What came out of a stance, for whoever needs to know where somebody's hands, knees and soles are. */
export interface Shape {
  /** Turns of everything, the chest, the hips, the soles and one leg. */
  all: Float64Array; chest: Float64Array; hips: Float64Array; leg: Float64Array; feet: [Float64Array, Float64Array];
  /** The middle of the hips, both ankles and both knees, seen from between the feet, and both fists, seen from the hips. */
  at: Vec; ankles: [Vec, Vec]; knees: [Vec, Vec]; fists: [Vec, Vec];
  /** Is there a gown around the legs? By how much it opens for every metre it hangs down, to the front and the back alike and to the sides, and by how much all of it swings to the front; whether it is stretched, so that one sees the legs through the cloth; and whether the thighs are up so far that it lies on them, or the hips so low that it would reach the ground, or they lie on their side. */
  readonly gown: boolean; open: number; wide: number; sway: number; tight: boolean; folded: boolean;
  /** How far the trunk leans forward. */
  trunk: number;
  /** Everything they hold or have around them, and how many of these there are at the moment. */
  things: Thing[]; many: number;
  /** The lines and strings that go with it, seen from between the feet. */
  cords: { from: V3; to: V3; loose: number; thick: boolean }[];
  /** How many metres too far away the place for each hand and each foot was: the left hand, the right one, and the ankles. */
  missed: Float64Array;
}
export const shape = (gown = false): Shape => ({ gown, all: turn(), chest: turn(), hips: turn(), leg: turn(), feet: [turn(), turn()], at: vec(), ankles: [vec(), vec()], knees: [vec(), vec()], fists: [vec(), vec()], open: 0, wide: 0, sway: 0, tight: false, folded: false, trunk: 0, things: [], many: 0, cords: [], missed: new Float64Array(4) });

// ------------------------------------------------------------------ how large things are in their hands

/** How they carry something while they have nothing to do with it: over the shoulder, down at the side, hanging from the fist, in front of them for everybody to see, in both arms, or like a bunch of flowers. */
export type Way = 'shoulder' | 'side' | 'hang' | 'show' | 'both' | 'bunch';
/** How many metres a block of the model measures, how far up it the right hand has it, 0..1, and how it is carried. */
export interface Grasp { size: number; along: number; way: Way }
const TOOLS: Record<string, Grasp> = {
  axe: { size: 0.92, along: 0.16, way: 'shoulder' }, hoe: { size: 1.18, along: 0.30, way: 'shoulder' }, shovel: { size: 1.02, along: 0.34, way: 'shoulder' }, pick: { size: 0.96, along: 0.20, way: 'shoulder' }, blade: { size: 0.62, along: 0.00, way: 'side' },
  rod: { size: 1.30, along: 0.10, way: 'shoulder' }, bow: { size: 1.00, along: 0.50, way: 'side' }, harpoon: { size: 1.25, along: 0.40, way: 'shoulder' }, stick: { size: 0.80, along: 0.20, way: 'side' }, shears: { size: 0.40, along: 0.20, way: 'show' }, arrow: { size: 0.70, along: 0.45, way: 'show' }, paintbrush: { size: 0.42, along: 0.25, way: 'show' },
  bucket: { size: 0.44, along: 1.04, way: 'hang' }, lantern: { size: 0.50, along: 0.80, way: 'hang' }, torch: { size: 0.62, along: 0.18, way: 'bunch' }, book: { size: 0.36, along: 0.30, way: 'show' }, bowl: { size: 0.36, along: 0.30, way: 'show' }, vial: { size: 0.34, along: 0.35, way: 'show' },
};
const known = new Map<string, Grasp>();
export function graspOf(key: string): Grasp {
  let g = known.get(key);
  if (!g) {
    const own = TOOLS[key] ?? TOOLS[key.slice(key.lastIndexOf('_') + 1)], { pose } = modelOf(key);
    known.set(key, (g = own ?? (pose === 'block' ? { size: 0.34, along: 0.5, way: 'both' } : pose === 'tool' ? { size: 0.62, along: 0.15, way: 'side' } : pose === 'plant' ? { size: 0.42, along: 0.12, way: 'bunch' } : pose === 'lamp' ? TOOLS.lantern! : { size: 0.34, along: 0.35, way: 'show' })));
  }
  return g;
}
