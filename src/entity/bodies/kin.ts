import { clamp, lerp } from '../../core/math.ts';
import { mat } from '../../data/materials.ts';
import type { Skin } from '../../render/fur.ts';
import { tone } from '../../render/models.ts';
import { ASTRIDE } from '../acts.ts';
import { Builder, bare, breath, type Motion, type Set, type V3 } from '../flesh.ts';
import { angles, limb, turn, vec } from './limbs.ts';

/** Those that go on two legs: bones with elbows and knees, and how they walk, sit and lash out. The left arm and the left leg come first. */
export interface Kin {
  b: Builder; root: number; body: number; head: number; jaw: number; arms: [number, number][]; legs: [number, number][]; hip: number;
  /** How long the upper and the lower part of an arm and of a leg is, and how far from the middle they begin. */
  arm: [number, number]; leg: [number, number]; shoulder: [number, number]; stance: number;
  /** Those that have ankles: the bones of their feet. */
  feet: number[];
}

/** `hip`, `neck`: how high these are; `shoulder`: how far out and how high above the hip; `arm`, `leg`: how long the upper and the lower part is; `ankle`: how far below the knee there is one more joint. */
export function kin(o: { hip: number; neck: number; shoulder: [number, number]; arm: [number, number]; leg: [number, number]; stance?: number; jaw?: V3; ankle?: number }): Kin {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, o.hip, 0), head = b.bone(body, 0, o.neck - o.hip, 0), jaw = b.bone(head, ...(o.jaw ?? [0, 0.06, 0.04])), stance = o.stance ?? 0.11;
  const arms = [1, -1].map((s) => { const a = b.bone(body, s * o.shoulder[0], o.shoulder[1], 0); return [a, b.bone(a, 0, -o.arm[0], 0)] as [number, number]; });
  const legs = [1, -1].map((s) => { const l = b.bone(root, s * stance, o.hip, 0); return [l, b.bone(l, 0, -o.leg[0], 0)] as [number, number]; });
  return { b, root, body, head, jaw, arms, legs, hip: o.hip, arm: o.arm, leg: o.ankle === undefined ? o.leg : [o.leg[0], o.ankle], shoulder: o.shoulder, stance, feet: o.ankle === undefined ? [] : legs.map(([, q]) => b.bone(q, 0, -o.ankle!, 0)) };
}

export interface Gait { /** Radians of the walk per metre. */ rate?: number; swing?: number; bend?: number; /** How much the arms swing. */ arms?: number; bob?: number; lean?: number }
/** Legs, trunk and swinging arms. Poses for the arms and the head come on top. Returns how far the walk has got: sine, cosine and how much of it there is. */
export function walk(m: Motion, k: Kin, set: Set, { rate = 3.4, swing = 0.62, bend = 0.95, arms = 0.75, bob = 0.045, lean = 0.05 }: Gait = {}): [number, number, number] {
  const p = m.stride * rate, busy = Math.min(1, m.gait * 4), s = Math.sin(p), c = Math.cos(p), a = busy * swing, sit = m.sit, up = 1 - sit, air = clamp(m.aloft, 0, 1) * up;
  const rides = m.seat === ASTRIDE, low = (k.hip - LOW) * sit;
  k.legs.forEach(([l, q], i) => {
    const d = i ? -1 : 1, stand = 1 - air, thigh = (d * s * a * stand - air * (i ? 0.55 : 0.1)) * up, knee = (busy * bend * Math.max(0, -d * c) * stand + air * (i ? 0.8 : 0.35)) * up;
    if (sit < 0.005) { set(l, thigh, 0, d * 0.02); set(q, knee, 0, 0); return; }
    if (rides) { set(l, thigh - 1.00 * sit, 0, d * (0.02 + 0.50 * sit), 0, -low); set(q, knee + 0.95 * sit, 0, 0); return; }
    // on the ground with the knees drawn up. On the way there the hips go down and the soles stay where they are
    const [l1, l2] = k.leg, x = d * (k.stance * 0.25 + 0.02) * sit, y = lerp(-l1 * Math.cos(thigh) - l2 * Math.cos(thigh + knee), low - k.hip + 0.085 * (l1 + l2), sit), z = lerp(-l1 * Math.sin(thigh) - l2 * Math.sin(thigh + knee), 0.60 * (l1 + l2), sit);
    const bent = limb(hips, l1, l2, 1, x, y, z, d * 0.15, 1, 1);
    angles(hips, at);
    set(l, at[0]!, at[1]!, at[2]!, 0, -low); set(q, bent, 0, 0);
  });
  set(k.body, lean * busy * up, s * 0.07 * busy * up, 0, 0, (Math.abs(c) * bob * busy - bob * 0.5 * busy) * up + breath(m) - low);
  k.arms.forEach(([l, q], i) => { const d = i ? -1 : 1; set(l, -d * s * a * arms * up - 0.85 * sit, 0, d * 0.07); set(q, -0.18 - 0.25 * busy * Math.max(0, d * s) - 0.3 * sit, 0, 0); });
  return [s, c, busy];
}
/** How high the hips of somebody are who sits on the ground or on a back. */
const LOW = 0.12, hips = turn(), at = vec();
/** The head turns to whoever it looks at. */
export const look = (m: Motion, k: Kin, set: Set, tilt = 0, bow = 0) => { set(k.head, m.headPitch * 0.9 + bow, m.headYaw, tilt); };
/** A blow with both arms or one: up, then down in front. 0 = no blow. */
export const lash = (v: number, at = 0.4) => (v <= 0 ? 0 : v < at ? Math.sin((v / at) * Math.PI * 0.5) : Math.max(0, 1 - ((v - at) / (1 - at)) * 1.1) * -0.5);
/** An archer holds the bow out with the left arm and draws the string with the right one. `ire`: how much it aims, `v`: how far it has drawn. */
export function aim(m: Motion, k: Kin, set: Set, at = 0.86) {
  const { ire } = m, v = m.strike > 0 ? Math.min(1, m.strike / at) : 0, back = m.strike > at ? 1 - (m.strike - at) / (1 - at) : v, up = m.headPitch * ire;
  if (ire < 0.02) return;
  const [l, r] = k.arms as [[number, number], [number, number]], mix = (a: number, b: number) => a + (b - a) * ire;
  set(l[0], mix(0, -1.50 + up), mix(0, -0.22), mix(0.07, 0.10)); set(l[1], mix(-0.18, -0.05), 0, 0);
  set(r[0], mix(0, -1.42 + up), mix(0, 0.62 - 0.34 * back), mix(-0.07, -0.35 * back)); set(r[1], mix(-0.18, -0.55 - 1.45 * back), 0, 0);
}
/** A rough fabric: how it is cut, see Skin. */
export const cloth = (half: V3, r: number, g: number, b: number, o: Partial<Skin> = {}): Skin => bare(half, tone('weave', r, g, b).color as V3, { layer: mat('weave'), wool: 2.4, round: Math.min(...half) * 0.35, ...o });
export const knit = (half: V3, r: number, g: number, b: number, o: Partial<Skin> = {}): Skin => bare(half, tone('knit', r, g, b).color as V3, { layer: mat('knit'), wool: 3.2, round: Math.min(...half) * 0.4, ...o });
/** Something made of any material that also covers blocks. */
export const made = (tex: string, half: V3, r: number, g: number, b: number, o: Partial<Skin> = {}): Skin => bare(half, tone(tex, r, g, b).color as V3, { layer: mat(tex), wool: 2.2, round: Math.min(...half) * 0.3, ...o });
/** Something light of its own. */
export const glow = (half: V3, c: V3, k: number, o: Partial<Skin> = {}): Skin => bare(half, c, { glow: k, rough: 0.25, ...o });

/** Those that go on four legs with a knee in each. The legs: left fore, right fore, left hind, right hind. */
export interface Quad { b: Builder; root: number; body: number; neck: number; head: number; jaw: number; tail: number[]; ears: [number, number]; legs: [number, number][]; high: number; low: number }
/** `mid`: how high the middle of the barrel is; `legs`: how far out, how far to the front and to the back, how high they begin and how long the upper part is; `neck` from the middle of the barrel, `head` from there; `tail` where it begins, and then its links. */
export function quad(o: { mid: number; legs: [out: number, fore: number, hind: number, high: number, upper: number]; neck: V3; head: V3; jaw?: V3; ears?: V3; tail?: V3; links?: V3[] }): Quad {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, o.mid, 0), neck = b.bone(body, ...o.neck), head = b.bone(neck, ...o.head), jaw = b.bone(head, ...(o.jaw ?? [0, -0.02, 0.05])), [ex, ey, ez] = o.ears ?? [0.08, 0.1, 0], [out, fore, hind, high, upper] = o.legs;
  const ears = [1, -1].map((s) => b.bone(head, s * ex, ey, ez)) as [number, number], tail = [b.bone(body, ...(o.tail ?? [0, 0, hind - 0.1]))];
  for (const l of o.links ?? []) tail.push(b.bone(tail[tail.length - 1]!, ...l));
  const legs = ([[1, fore], [-1, fore], [1, hind], [-1, hind]] as const).map(([s, z]) => { const l = b.bone(root, s * out, high, z); return [l, b.bone(l, 0, -upper, 0)] as [number, number]; });
  return { b, root, body, neck, head, jaw, tail, ears, legs, high, low: high - upper };
}
/** Walks and runs on four legs: `rate` radians per metre, up to `reach` far. `pace`: both legs of a side together, as camels do; `low`: how much lower than usual it carries its trunk, with bent knees. Returns sine, cosine and how much of it there is. */
export function stalk(m: Motion, k: Quad, set: Set, { rate = 3.4, reach = 0.75, bend = 0.9, bob = 0.03, pace = false, rest = 0, low = 0 }: { rate?: number; reach?: number; bend?: number; bob?: number; pace?: boolean; rest?: number; low?: number } = {}): [number, number, number] {
  const p = m.stride * rate, busy = Math.min(1, m.gait * 4), s = Math.sin(p), c = Math.cos(p), a = busy * lerp(Math.min(0.62, 1 / (k.high * rate)), reach, m.gait) * (1 - rest), air = clamp(m.aloft, 0, 1) * (1 - rest), t = low > 0 ? Math.acos(clamp(1 - low / k.high, 0.15, 1)) : 0;
  k.legs.forEach(([l, q], i) => {
    const d = (pace ? i % 2 === 0 : i === 0 || i === 3) ? 1 : -1, back = i > 1, up = Math.max(0, -d * c);
    set(l, d * s * a * (1 - air) + air * (back ? 0.7 : -0.7) - (back ? -0.10 : 0.06) * busy * up * (1 - rest) + (back ? -t : t), 0, 0, 0, -low);
    set(q, bend * busy * up * (1 - air) * (back ? 0.8 : 1.1) * (1 - rest) + air * (back ? 0.3 : 0.9) + (back ? 2 : -2) * t, 0, 0);
  });
  set(k.body, 0, 0, s * 0.025 * busy, 0, (Math.abs(c) - 0.5) * bob * busy + breath(m) - low);
  return [s, c, busy];
}
/** An ear that twitches now and then. */
export const twitch = (m: Motion, i: number, rate = 0.9) => Math.sin(m.time * 30) * Math.max(0, Math.sin(m.time * rate + m.seed * 17 + i * 2.4)) ** 16;
/** Hair that hangs, or stands. */
export const mane = (half: V3, l: number, r: V3, t: V3, comb: V3, o: Partial<Skin> = {}): Skin => ({ ...bare(half, r), density: 180, fur: l, root: r, tip: t, clump: 0.9, wool: 0, comb, rough: 0.6, round: Math.min(...half) * 0.45, ...o });
/** Where a spot goes, `y` above and `z` in front of what it turns about, when everything is raised by `t`: by how much higher and further to the front. */
export const tipped = (y: number, z: number, t: number): [number, number] => [y * Math.cos(t) + z * Math.sin(t) - y, z * Math.cos(t) - y * Math.sin(t) - z];
/** From nothing to all of it and back in the time of a blow, holding on a little at the top. */
export const swing = (v: number) => (v <= 0 || v >= 1 ? 0 : Math.min(1, Math.sin(v * Math.PI) * 1.25));
