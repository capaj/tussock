import { hitch, tie } from '../entity/collar.ts';
import { Mob } from '../entity/mobs.ts';
import { Ride } from '../entity/rides.ts';
import { Post, type End } from '../entity/tethers.ts';
import { HEMP, LINE, type Cords, type P3 } from '../render/cords.ts';
import type { FrameInfo } from '../render/engine.ts';
import type { Person, Stage } from './stage.ts';

/** Between the two rails of a fence is room for a few turns around its post. */
const HEIGHT = 0.655, HALF = 0.125 + HEMP.radius, TURNS = 2.8;
/** How far the bow of a boat is from its middle. */
const BOW = 0.86;
/** How far a rope around a square post with rounded corners is from its middle. */
const around = (a: number) => HALF / Math.pow(Math.abs(Math.cos(a)) ** 7 + Math.abs(Math.sin(a)) ** 7, 1 / 7);

/** Ties the ropes of the world to what is in the picture. `hand` says where somebody holds theirs. */
export function drawRopes(g: Stage, f: FrameInfo, cords: Cords, k: number, hand: (who: Person) => P3) {
  for (const m of g.mobs.list) {
    tie(cords, f, m.worn, m.id);
    if (m.strung === f.now) m.strings.forEach((s, i) => cords.rope(-(m.id * 4 + i + 2), s.a, s.b, s.a.distanceTo(s.b) * s.loose, s.thick ? HEMP : LINE));
  }
  const posts = new Map<string, Post>();
  const at = (e: End, other: End): P3 => {
    if (e instanceof Post) {
      const o = g.tethers.place(other), a = Math.atan2(o.z - e.z - 0.5, o.x - e.x - 0.5), r = around(a);
      return { x: e.x + 0.5 + Math.cos(a) * r, y: e.y + HEIGHT, z: e.z + 0.5 + Math.sin(a) * r };
    }
    if (e instanceof Ride) {
      const [x, y, z, yaw, pitch] = g.rides.pose(e, k), c = Math.cos(pitch) * BOW;
      return { x: x - Math.sin(yaw) * c, y: y + 0.42 + Math.sin(pitch) * BOW, z: z - Math.cos(yaw) * c };
    }
    if (!(e instanceof Mob)) return hand(e);
    if (e.worn.seen === f.now) return hitch(e.worn, g.tethers.place(other));
    if (e.knotted === f.now) return e.knot;
    const m = e.body;
    return { x: m.px + (m.x - m.px) * k, y: m.py + (m.y - m.py) * k + m.h * 0.8, z: m.pz + (m.z - m.pz) * k };
  };
  for (const t of g.tethers.list) {
    const a = at(t.a, t.b), b = at(t.b, t.a), d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), ends = [t.a, t.b], fast = ends.filter((e): e is Post => e instanceof Post);
    if (d > 40) continue; // one of them was only just carried off
    // spanned between posts it hangs, a tied animal has room to walk, and whoever leads one gives it a little slack
    cords.rope(t.id, a, b, fast.length === 2 ? d * 1.05 + 0.08 : fast.length && !ends.some((e) => !(e instanceof Post || e instanceof Mob || e instanceof Ride)) ? Math.max(4.2, d * 1.02) : d * 1.08 + 0.35, HEMP);
    for (const p of fast) if (Math.hypot(p.x - f.eye.x, p.y - f.eye.y, p.z - f.eye.z) < 40) posts.set(`${p.x},${p.y},${p.z}`, p);
  }
  for (const p of posts.values()) {
    const l = cords.light(p.x + 0.5, p.y + HEIGHT, p.z + 0.5);
    cords.coil(Array.from({ length: Math.round(TURNS * 24) }, (_, i) => { const a = (i / 24) * Math.PI * 2, r = around(a); return { x: p.x + 0.5 + Math.cos(a) * r, y: p.y + HEIGHT + (i / 24 - TURNS / 2) * HEMP.radius * 2.04, z: p.z + 0.5 + Math.sin(a) * r }; }), HEMP.radius, l, 0.37);
  }
}
