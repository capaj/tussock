import * as THREE from 'three';
import { SOUNDS } from '../src/audio/voices.ts';
import { TAU, angleDelta } from '../src/core/math.ts';
import { ITEMS } from '../src/game/items.ts';
import { EDGE, FAR, type Act } from '../src/entity/acts.ts';
import { LOOKS, drawBody, type Body, type Piece } from '../src/entity/body.ts';
import { CLIPS, type Clip, type Scene } from '../src/entity/bodies/clips.ts';
import { frame, strideOf } from '../src/entity/bodies/people.ts';
import type { Shape } from '../src/entity/bodies/stance.ts';
import { poseBones } from '../src/entity/bones.ts';
import { STILL, type Motion } from '../src/entity/flesh.ts';
import type { Mob } from '../src/entity/mobs.ts';
import { PROPS, modelOf } from '../src/render/props.ts';
import type { FurRenderer, PartLight, Skin } from '../src/render/fur.ts';

/*
 * Looks at people while they do something, sixty times a second, and says what is wrong with it: a hand that does not get to where it should be, or goes
 * through the chest, a foot in the ground, somebody who is suddenly somewhere else, a sound or a thing that does not exist.
 */

/** What somebody does, and how: with what in their hands, how high they sit (null = they are on their feet), how many metres away from it, and whether they walk meanwhile. */
export interface Use { act: Act; thing: string | null; seat: number | null; far: number; walks: boolean }
export const useOf = (u: Use) => `${u.act}${u.thing ? ` with ${u.thing}` : ''}${u.seat === null ? '' : u.seat === 0 ? ' on the ground' : u.seat === EDGE ? ' on an edge' : ` on a seat ${u.seat.toFixed(2)} high`}${u.far ? ` ${u.far.toFixed(1)} m away` : ''}${u.walks ? ' on the way' : ''}`;

/** Metres a hand may be away from its place, and a leg may come through a gown; and how far hands, feet, hips and head get at most in a sixtieth of a second. */
const MISSES = 0.045, THROUGH = 0.035, FAST = { hand: 0.17, foot: 0.12, hip: 0.05, head: 0.075 };
/** So many boxes may be there besides the body, or the picture gets slow. */
const BOXES = 420;
const bones = Array.from({ length: 56 }, () => new THREE.Matrix4()), root = new THREE.Matrix4(), v = new THREE.Vector3(), back = new THREE.Matrix4(), whole = new THREE.Matrix4();
const sound = (k: string) => k in SOUNDS || /^note_[a-z]+_\d+$/.test(k) || /^piano_\d+$/.test(k);

/** One of the boxes somebody consists of: what it belongs to, what it is like now, and where it is. */
export interface Box { p: Piece; s: Skin; m: THREE.Matrix4 }
/** All the boxes that are to be seen of somebody. */
export function drawn(body: Body, m: Partial<Motion>): Box[] {
  const out: Box[] = [], by = new Map<Skin, Piece>(body.pieces.map((p) => [p.skin, p])), hems = body.pieces.filter((p) => p.tag === 'hem');
  const add = (at: THREE.Matrix4, s: Skin) => { out.push({ p: by.get(s) ?? hems.find((p) => Math.abs(p.skin.half[1] - s.half[1]) < 1e-9)!, s: { ...s, half: [...s.half] as [number, number, number], cut: s.cut && ([...s.cut] as [number, number, number]) }, m: at.clone() }); };
  drawBody({ movers: { of: () => [] }, add } as unknown as FurRenderer, body, { ...STILL, ...m }, new THREE.Matrix4(), {} as PartLight, 1, 0, 0, () => null, {}, 2);
  return out;
}
/** How many metres the legs of somebody in a gown come through it; below 0 they do not. */
export function through(body: Body, m: Partial<Motion>): number {
  const all = drawn(body, m), gown = body.shape!.tight ? undefined : all.find((q) => q.p.tag === 'hem' && q.s.half[1] > 0.2), at = new THREE.Matrix4(), q = new THREE.Vector3();
  if (!gown) return -1; // it lies on their legs
  const { half: [hx, hy, hz], cut } = gown.s, over = (b: number) => body.bones[b]!.parent, legs = all.filter(({ p, s }) => !p.tag && p.bone > 2 && (over(p.bone) === 0 || (over(p.bone) > 2 && over(over(p.bone)) === 0)) && s.half[1] > 0.09 && p.at[1] < 0);
  if (legs.length < 4) throw new Error('this gown has no legs in it');
  let worst = -1;
  at.copy(gown.m).invert();
  for (const { s, m: on } of legs) for (let i = -10; i <= 10; i++) for (const x of [-1, 0, 1]) for (const z of [-1, 0, 1]) {
    const r = (s.round ?? 0.02) * 0.3, [a, b, c] = s.half;
    q.set(x * (a - r), (i / 10) * (b - r), z * (c - r)).applyMatrix4(on).applyMatrix4(at);
    if (Math.abs(q.y) <= hy) worst = Math.max(worst, Math.abs(q.x) - hx * (1 - (cut![0] * q.y) / hy), Math.abs(q.z) - hz * (1 - (cut![1] * q.y) / hy));
  }
  return worst;
}

/** The worst of each kind, and when it was. */
class Worst {
  readonly all = new Map<string, { bad: number; text: string; n: number }>();
  say(kind: string, bad: number, text: () => string) { const was = this.all.get(kind); if (!was) this.all.set(kind, { bad, text: text(), n: 1 }); else { was.n++; if (bad > was.bad) { was.bad = bad; was.text = text(); } } }
}
/** How somebody moves who does that, so many seconds after they began. */
export function motionOf({ act, thing, seat, far, walks }: Use, seed: number, since: number, clock = 41.3): Motion {
  const gait = walks ? 0.42 : 0;
  return { ...STILL, seed, time: clock + since + seed * 100, since, act, held: !!thing, thing, sit: seat === null ? 0 : 1, seat: seat ?? 0, swell: far / FAR, level: seat === EDGE ? -0.13 : -0.13, gait, stride: walks ? (since * 1.2 * TAU) / strideOf(gait) : 0, headYaw: 0.1, headPitch: 0.05 };
}

/** What is wrong with it. `seconds` for each of them, from `since` on. */
export function faults(u: Use, { seconds = 0, seeds = [0.07, 0.31, 0.52, 0.78, 0.93] }: { seconds?: number; seeds?: readonly number[] } = {}): string[] {
  const clip = CLIPS[u.act], w = new Worst(), looks = LOOKS.settler!, standing = u.seat === null;
  if (!clip) return ['nobody knows what that looks like: it has no clip'];
  const long = seconds || Math.min(40, Math.max(9, (clip.round ?? 3) * 5)), gown = looks.find((b) => b.shape!.gown)!;
  for (let t = 0; t <= Math.min(long, 20); t += 0.1) { const by = through(gown, motionOf(u, seeds[1] ?? seeds[0]!, t)); if (by > THROUGH) w.say('gown', by, () => `a leg comes ${(by * 100).toFixed(0)} cm through the gown (${t.toFixed(1)} s${clip.round ? `, at ${((t / clip.round) % 1).toFixed(2)} of a round` : ''})`); }
  for (const seed of seeds) {
    const body = looks[Math.floor(seed * looks.length) % looks.length]!, shape = body.shape!;
    let was: number[][] | null = null, things = 0;
    for (let t = 0; t <= long; t += 1 / 60) {
      const m = motionOf(u, seed, t), b = frame({ m, t: 0, since: 0, u: 0, n: 0, seed, sit: 0, busy: 0, far: 0, level: 0 }, m, clip, 0, t), at = () => ` (seed ${seed}, ${t.toFixed(2)} s${clip.round ? `, round ${b.n} at ${b.u.toFixed(3)}` : ''})`;
      poseBones(body.bones, root, bones, (set) => body.pose(m, (i, ...a) => { if (!a.every((x) => x === undefined || Number.isFinite(x))) w.say('number', 1, () => `bone ${i} gets a number that is none${at()}`); set(i, ...a); }));
      const now = where(shape);
      // hands and feet where they should be
      for (const i of [0, 1, 2, 3]) if (shape.missed[i]! > MISSES) w.say(`reach ${i}`, shape.missed[i]!, () => `${LIMB[i]} is ${(shape.missed[i]! * 100).toFixed(0)} cm away from its place${at()}`);
      // nobody jumps from one place to another
      if (was) now.forEach((p, i) => { const d = Math.hypot(p[0]! - was![i]![0]!, p[1]! - was![i]![1]!, p[2]! - was![i]![2]!), most = i < 2 ? FAST.hand : i < 4 ? FAST.foot : i === 4 ? FAST.hip : FAST.head; if (d > most) w.say(`jump ${i}`, d, () => `${PART[i]} gets ${(d * 100).toFixed(0)} cm further in one picture${at()}`); });
      was = now;
      // nothing goes through the body
      for (const i of [0, 1] as const) {
        const f = shape.fists[i]!, deep = Math.min(0.212 - Math.abs(f[0]!), 0.132 - Math.abs(f[2]!), f[1]! - 0.03, 0.60 - f[1]!);
        if (deep > 0.03) w.say(`chest ${i}`, deep, () => `${LIMB[i]} is ${(deep * 100).toFixed(0)} cm inside the trunk${at()}`);
        v.set(...(now[i] as [number, number, number])).applyMatrix4(back.copy(bones[HEAD]!).invert());
        const inside = Math.min(0.175 - Math.abs(v.x), 0.175 - Math.abs(v.z), v.y - 0.02, 0.37 - v.y);
        if (inside > 0.035) w.say(`head ${i}`, inside, () => `${LIMB[i]} is ${(inside * 100).toFixed(0)} cm inside the head${at()}`);
      }
      const apart = Math.hypot(now[0]![0]! - now[1]![0]!, now[0]![1]! - now[1]![1]!, now[0]![2]! - now[1]![2]!);
      if (apart < 0.06) w.say('hands', 0.06 - apart, () => `both hands are in the same place, ${(apart * 100).toFixed(0)} cm apart${at()}`);
      // nothing in the ground
      if (u.seat !== EDGE) {
        for (const i of [2, 3]) { const low = 0.055 - now[i]![1]!; if (low > 0) w.say(`sole ${i}`, low, () => `${LIMB[i]} is ${(low * 100).toFixed(0)} cm too low${at()}`); }
        for (const i of [0, 1]) { const low = 0.03 - now[i]![1]!; if (low > 0) w.say(`low ${i}`, low, () => `${LIMB[i]} is in the ground${at()}`); }
        for (const k of shape.knees) { const low = 0.07 - k[1]!; if (low > 0) w.say('knee', low, () => `a knee is ${(low * 100).toFixed(0)} cm too low${at()}`); }
        if (now[4]![1]! < 0.085) w.say('hip', 0.085 - now[4]![1]!, () => `the hips are ${((0.085 - now[4]![1]!) * 100).toFixed(0)} cm too low${at()}`);
      }
      // everything they have exists
      let boxes = 0;
      for (let i = 0; i < shape.many; i++) {
        const q = shape.things[i]!;
        if (!PROPS[q.key] && !ITEMS.has(q.key)) { w.say(`thing ${q.key}`, 1, () => `there is no ${q.key}${at()}`); continue; }
        boxes += modelOf(q.key).boxes.length;
        if (!q.at.elements.every(Number.isFinite)) w.say(`lost ${q.key}`, 1, () => `nobody knows where the ${q.key} is${at()}`);
        else if (u.seat !== EDGE && !WET.has(u.act) && Math.floor(t * 60) % 7 === 0) { const low = -lowest(q.key, whole.multiplyMatrices(bones[q.bone]!, q.at)); if (low > 0.07) w.say(`sunk ${q.key}`, low, () => `the ${q.key} is ${(low * 100).toFixed(0)} cm in the ground${at()}`); }
      }
      things = Math.max(things, boxes);
      for (const c of shape.cords) if (![...c.from, ...c.to, c.loose].every(Number.isFinite)) w.say('cord', 1, () => `nobody knows where a line goes${at()}`);
    }
    if (things > BOXES) w.say('boxes', things, () => `its things consist of ${things} boxes, ${BOXES} are enough`);
    for (const text of noises(clip, u, seed, long)) w.say(text, 1, () => text);
  }
  if (standing && !u.walks && clip.round && clip.round < 0.25) w.say('round', 1, () => 'a round of it is shorter than a quarter of a second');
  return [...w.all.values()].sort((a, b) => b.n - a.n).map((q) => (q.n > 1 ? `${q.text}, ${q.n} pictures` : q.text));
}
const LIMB = ['the left hand', 'the right hand', 'the left foot', 'the right foot'], PART = [...LIMB, 'the hips', 'the head'], HEAD = 2, WET = new Set<Act>(['cast', 'fish', 'reel', 'skim', 'rinse', 'draw']);
/** Where the hands, the ankles, the hips and the head are. */
function where(s: Shape): number[][] {
  const hand = (i: 0 | 1) => { const f = s.fists[i]!, c = s.chest; return [0, 1, 2].map((j) => s.at[j]! + c[j]! * f[0]! + c[3 + j]! * f[1]! + c[6 + j]! * f[2]!); };
  v.setFromMatrixPosition(bones[HEAD]!);
  return [hand(0), hand(1), [...s.ankles[0]!], [...s.ankles[1]!], [...s.at], [v.x, v.y, v.z]];
}
/** Follows people through their day, sixty pictures a second, and says when a part of somebody is suddenly somewhere else, whatever they change over from and to. */
export class Steady {
  private readonly was = new Map<Mob, number[][]>();
  private readonly said = new Map<Mob, string>();
  private readonly worst = new Worst();
  /** How many pictures it has looked at. */
  pictures = 0;
  look(m: Mob, now: number) {
    const body = LOOKS.settler![m.guise]!, b = m.body, far = { hand: 0.21, foot: 0.15, hip: 0.06, head: 0.09, whole: 0.13 }; // somebody in a hurry may be a little faster than somebody at work
    for (const a of [0, 1 / 3, 2 / 3]) {
      const mo = m.motion(a, now + a * 0.05), under = mo.deeds?.at(-2), at = `${mo.act}${under ? ` after ${under.it}` : ''}`, state = `${mo.since!.toFixed(2)} s${under ? ` (${mo.into!.toFixed(2)}) after ${under.since.toFixed(2)} s` : ''}${mo.thing ? ` with ${mo.thing}` : ''}${mo.sit > 0.01 ? ` sits ${mo.sit.toFixed(2)} at ${mo.seat!.toFixed(2)}` : ''}${mo.gait > 0.01 ? ` goes ${mo.gait.toFixed(2)}` : ''}${mo.beg > 0.01 ? ` talks ${mo.beg.toFixed(2)}` : ''}${mo.swell > 0.01 ? ` far ${(mo.swell * FAR).toFixed(1)}` : ''}`, before = this.said.get(m);
      poseBones(body.bones, root, bones, (set) => body.pose(mo, set));
      const parts = where(body.shape!), old = this.was.get(m), lies = mo.graze > 0.001;
      back.makeRotationY(m.yawPrev + angleDelta(m.yawPrev, m.yaw) * a).setPosition(b.px + (b.x - b.px) * a, b.py + (b.y - b.py) * a + m.sagPrev + (m.sag - m.sagPrev) * a, b.pz + (b.z - b.pz) * a).scale(big.setScalar(m.big));
      v.setFromMatrixPosition(bones[1]!).applyMatrix4(back);
      parts.push([v.x, v.y, v.z]);
      if (old) parts.forEach((p, i) => {
        const d = Math.hypot(p[0]! - old[i]![0]!, p[1]! - old[i]![1]!, p[2]! - old[i]![2]!), most = i < 2 ? far.hand : i < 4 ? far.foot : i === 4 ? far.hip : i === 5 ? far.head : far.whole;
        if (d > most && (i < 6 ? !lies : b.onGround && mo.aloft < 0.05)) this.worst.say(`${i} ${at}`, d, () => `${PART[i] ?? 'somebody'} gets ${(d * 100).toFixed(0)} cm further in one picture: ${at}, in tick ${Math.round(now * 20)}, number ${m.id}${m.grow ? ', a child' : ''}: ${before} | ${state}`);
      });
      this.said.set(m, state);
      this.was.set(m, parts);
      this.pictures++;
    }
  }
  get faults(): string[] { return [...this.worst.all.values()].map((q) => q.text); }
}
const big = new THREE.Vector3();
/** How low a thing gets that is put there. */
function lowest(key: string, at: THREE.Matrix4): number {
  let low = Infinity;
  for (const { from, to, rot, frame: f } of modelOf(key).boxes) {
    if (rot || f) continue;
    for (let i = 0; i < 8; i++) low = Math.min(low, v.set((i & 1 ? to : from)[0] / 16, (i & 2 ? to : from)[1] / 16, (i & 4 ? to : from)[2] / 16).applyMatrix4(at).y);
  }
  return low;
}
/** Plays everything that is to be heard and seen with it. */
function noises(clip: Clip, u: Use, seed: number, long: number): string[] {
  const out: string[] = [], fine = (who: string, a: readonly unknown[]) => { if (a.some((x) => typeof x === 'number' && !Number.isFinite(x))) out.push(`${who} gets a number that is none`); };
  for (const [when, play] of clip.cues ?? []) for (let n = 0; n < 4; n++) {
    const m = motionOf(u, seed, Math.min(long, 1 + n)), b = frame({ m, t: 0, since: 0, u: 0, n: 0, seed, sit: 0, busy: 0, far: 0, level: 0 }, m, clip, 0, 1 + n), at = typeof when === 'number' ? when : when(b);
    if (!(at >= 0) || (clip.round && at >= 1)) out.push(`something would be heard at ${at}, which never comes`);
    const audio = new Proxy({}, { get: (_t, k: string) => (...a: unknown[]) => { fine(`the sound ${String(a[0])}`, a); if (k === 'play' && !sound(a[0] as string)) out.push(`there is no sound ${String(a[0])}`); const loud = a[k === 'play' || k === 'dig' || k === 'place' || k === 'step' ? 4 : 5]; if (typeof loud === 'number' && loud > 1) out.push(`the sound ${String(a[0])} is louder than 1`); } });
    const fx = new Proxy({}, { get: (_t, k: string) => (...a: unknown[]) => fine(`what flies about (${k})`, a) });
    const scene = { fx, audio, held: u.thing, n, seed, far: u.far, level: -0.13, at: (x: number, y: number, z: number) => [x, y, z], hand: () => [0, 1, 0.3], voxel: () => 0, ahead: [0, 1] } as unknown as Scene;
    play(scene);
  }
  return out;
}
