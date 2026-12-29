import { seatAt } from '../game/furnish.ts';
import type { Person, Stage } from '../game/stage.ts';
import type { Mob } from './mobs.ts';
import type { MobKey } from './species.ts';

/**
 * The piece of floor that belongs to somebody who sits or lies there: where their feet would be, which way they look, and how far they reach from
 * there to the front, to the back and to either side. On their feet creatures are about as wide as they are deep and just push each other
 * aside. Whoever sits stretches out their legs, so where that is gets settled beforehand: nobody sits down on a berth that is taken.
 */
export interface Berth { readonly x: number; readonly y: number; readonly z: number; readonly yaw: number; readonly front: number; readonly back: number; readonly side: number }

type Reach = readonly [front: number, back: number, side: number];
/** How far those reach that sit down on the ground when they are grown up, measured on their bodies, and how far when they sleep. */
export const SITS: Partial<Record<MobKey, Reach>> = { settler: [0.60, 0.27, 0.42], pedlar: [0.60, 0.47, 0.42], citizen: [0.60, 0.22, 0.42], wolf: [0.47, 0.70, 0.17], cat: [0.23, 0.32, 0.30], ocelot: [0.28, 0.39, 0.37], panda: [0.61, 0.53, 0.52], camel: [1.48, 0.79, 0.37] };
export const SLEEPS: Partial<Record<MobKey, Reach>> = { settler: [0.02, 2.08, 0.45], wolf: [0.72, 0.55, 0.32], cat: [0.41, 0.28, 0.30], ocelot: [0.54, 0.34, 0.37] };
/** Somebody on a chair, with their knees and shins in front of it, and somebody on their feet. */
const SEATED: Reach = [0.86, 0.36, 0.42], STANDS = 0.36;
/** Metres that stay free between two of them. */
const GAP = 0.04;

/** What that creature takes up there, asleep or not; without a direction it may lie any way. Null for those that never sit down on the ground. */
export function berthAt(m: Mob, x: number, y: number, z: number, yaw: number | null, asleep = false): Berth | null {
  const reach = (asleep && SLEEPS[m.kind]) || SITS[m.kind];
  if (!reach) return null;
  const k = m.big, [front, back, side] = reach.map((r) => r * k) as [number, number, number], all = Math.max(front, back, side);
  return yaw === null ? { x, y, z, yaw: 0, front: all, back: all, side: all } : { x, y, z, yaw, front, back, side };
}
/** What it takes up at the moment, null while it is on its feet. */
export const berthOf = (m: Mob): Berth | null => { const b = m.body; return m.sits && !m.dead && !m.on ? berthAt(m, b.x, b.y, b.z, m.yaw, m.naps) : null; };
/** The same for a person, who takes up a little room anyway. */
function space(get: Stage['get'], { body: b }: Person): Berth {
  const s = seatAt(get, Math.floor(b.x), Math.floor(b.y + 0.01), Math.floor(b.z)), on = !!s && Math.hypot(b.x - s.x, b.z - s.z) < 0.05, [front, back, side] = on ? SEATED : [STANDS, STANDS, STANDS];
  return on && s.turn === null ? { x: b.x, y: b.y, z: b.z, yaw: 0, front, back: front, side: front } : { x: b.x, y: b.y, z: b.z, yaw: on ? s.turn! : 0, front, back, side };
}

/** Do two of them overlap, or nearly? Then the shortest way out for the second one: a direction, and how far. */
export function clash(a: Berth, b: Berth, gap = GAP): [x: number, z: number, far: number] | null {
  if (Math.abs(a.y - b.y) > 0.9) return null;
  const [as, ac, bs, bc] = [Math.sin(a.yaw), Math.cos(a.yaw), Math.sin(b.yaw), Math.cos(b.yaw)], ah = (a.front + a.back) / 2, bh = (b.front + b.back) / 2, am = (a.front - a.back) / 2, bm = (b.front - b.back) / 2;
  const dx = b.x + bs * bm - a.x - as * am, dz = b.z + bc * bm - a.z - ac * am;
  let best: [number, number, number] | null = null;
  for (const [x, z] of [[as, ac], [ac, -as], [bs, bc], [bc, -bs]] as const) {
    const d = dx * x + dz * z, far = ah * Math.abs(as * x + ac * z) + a.side * Math.abs(ac * x - as * z) + bh * Math.abs(bs * x + bc * z) + b.side * Math.abs(bc * x - bs * z) + gap - Math.abs(d);
    if (far <= 0) return null;
    if (!best || far < best[2]) best = d < 0 ? [-x, -z, far] : [x, z, far];
  }
  return best;
}

/** What others have taken around a place: those who sit or lie there, those who have chosen it and are still on their way from wherever they are, and people if that matters. */
export function takenAround({ get, mobs, people }: Stage, m: Mob, at: { x: number; z: number }, far: number, humans = true): Berth[] {
  const out: Berth[] = [], add = (b: Berth | null) => { if (b && Math.abs(b.x - at.x) < far && Math.abs(b.z - at.z) < far) out.push(b); };
  for (const q of mobs.list) {
    if (q !== m && !q.dead && !q.lost) add(q.nap?.claim ?? q.wit?.claim ?? berthOf(q));
  }
  if (humans) for (const p of people) if (!p.dead && !p.flying) add(space(get, p));
  return out;
}
/** Is there nobody else in the way? */
export const clearOf = (all: readonly Berth[], b: Berth) => !all.some((o) => clash(o, b));

/** Keeps those on their feet off the legs, paws and tails of those who sit, and moves two apart that have sat down on the spot, wherever that was. */
export function keepOff(awake: readonly Mob[]) {
  for (const a of awake) {
    const s = berthOf(a);
    if (!s) continue;
    for (const q of awake) {
      const b = q.body, o = berthOf(q), half = b.w * 0.42;
      if (q === a || q.dead || q.on || q.frozen || q.spec.flies || Math.abs(b.x - s.x) + Math.abs(b.z - s.z) > 5 || (o && q.id < a.id)) continue;
      const c = clash(s, o ?? { x: b.x, y: b.y, z: b.z, yaw: q.yaw, front: half, back: half, side: half }, 0);
      if (!c) continue;
      const f = Math.min(0.025, c[2] * 0.12);
      b.vx += c[0] * f; b.vz += c[1] * f;
      if (o) { a.body.vx -= c[0] * f; a.body.vz -= c[1] * f; }
    }
  }
}
