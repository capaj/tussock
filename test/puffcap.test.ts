import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math.ts';
import { BODIES, poseBones, type Motion } from '../src/entity/body.ts';
import type { Mob, Mobs } from '../src/entity/mobs.ts';
import { findPath } from '../src/entity/path.ts';
import { Post } from '../src/entity/tethers.ts';
import * as B from '../src/world/blocks.ts';
import { FLUFF, Workshop, type Dummy } from './workshop.ts';

const Y = 71, MIDNIGHT = 18000, NOON = 6000, FENCE = [...B.FENCES][0]!, TRUNK = [...B.TREE_TRUNKS][0]!;
type Placed = { body: { x: number; z: number } };
const apart = (p: Placed, q: Placed) => Math.hypot(p.body.x - q.body.x, p.body.z - q.body.z);
/** A puffcap on level ground at night, so many metres away from somebody. */
const scene = (x = 9) => { const w = new Workshop(Y - 1), p = w.person(0.5, Y, 0.5); w.clock = MIDNIGHT; return { w, p, m: w.mobs.add('puffcap', x + 0.5, Y, 0.5) }; };
/** Walks on by so many metres a second. */
const walk = (p: Dummy, speed: number, a = 0) => { const b = p.body; b.put(b.x + (Math.sin(a) * speed) / 20, b.y, b.z + (Math.cos(a) * speed) / 20); };
/** Lives until it has had enough of somebody: for how many ticks it was close to them, and how close and how far away it was in that time. */
const visit = (w: Workshop, p: Dummy, m: Mob, each: (i: number) => void = () => {}) => {
  let near = 0, least = Infinity, most = 0, i = 0;
  const sides: number[] = [];
  for (let met = false; i < 900; i++) {
    each(i);
    w.live(1);
    if (met && !m.begs) break;
    const d = apart(m, p);
    if (m.begs && d < 6) { met = true; near++; least = Math.min(least, d); if (near > 40) most = Math.max(most, d); sides.push(Math.atan2(m.body.x - p.body.x, m.body.z - p.body.z)); }
  }
  return { ticks: i, near, least, most, sides };
};

describe('a puffcap', () => {
  it('follows somebody for about ten seconds, and then goes somewhere else', () => {
    for (let n = 0; n < 12; n++) {
      const speed = [0, 2, 4.3, 5.2][n % 4]!, { w, p, m } = scene(speed > 5 ? 4 : 9), way = n * 0.5, v = visit(w, p, m, () => walk(p, speed, way));
      // ten to twelve seconds together with the way there, most of it close by
      expect(v.ticks, `at ${speed} m/s`).toBeGreaterThan(180);
      expect(v.ticks, `at ${speed} m/s`).toBeLessThan(270);
      expect(v.near, `at ${speed} m/s`).toBeGreaterThan(140);
      expect(v.most, `at ${speed} m/s`).toBeLessThan(speed > 5 ? 5.8 : 5);
      // off it goes, while they stay where they are
      w.live(320);
      expect(apart(m, p)).toBeGreaterThan(12);
    }
  });
  it('finds its way to them through a dense wood', () => {
    let woods = 0;
    for (let n = 0; n < 60; n++) {
      const { w, p, m } = scene(), r = new Rng(n + 1);
      m.body.put(r.range(9, 13), Y, r.range(-3, 3));
      w.live(12);
      // it has noticed them by now, and up come the trees
      for (let i = 0; i < 80; i++) { const x = r.int(-6, 16), z = r.int(-9, 9); if (Math.hypot(x, z) > 2 && Math.hypot(x + 0.5 - m.body.x, z + 0.5 - m.body.z) > 1.4) for (let y = 0; y < 3; y++) w.put(x, Y + y, z, TRUNK); }
      const way = findPath(w.get, Math.floor(m.body.x), Y, Math.floor(m.body.z), 0, Y, 0, 0, 2, 2000);
      if (Math.hypot(way.at(-3) ?? 99, way.at(-1) ?? 99) > 1.5) continue; // there is none
      woods++;
      w.live(130);
      expect(apart(m, p), `wood ${n}`).toBeLessThan(5);
    }
    expect(woods).toBeGreaterThan(40);
  });
  it('keeps a polite distance, and looks at somebody who stands still from several sides', () => {
    let seen = 0;
    for (let n = 0; n < 8; n++) {
      const { w, p, m } = scene(), v = visit(w, p, m), [a] = v.sides;
      expect(v.least).toBeGreaterThan(1.4);
      if (v.sides.some((q) => Math.abs(Math.atan2(Math.sin(q - a!), Math.cos(q - a!))) > 0.8)) seen++;
    }
    expect(seen).toBeGreaterThan(2);
  });
  it('gives up on somebody who runs away', () => {
    const { w, p, m } = scene(5);
    w.live(40);
    expect(m.begs).toBe(true);
    w.live(180, () => walk(p, 9));
    expect(m.begs).toBe(false);
    p.body.put(m.body.x + 3, Y, m.body.z);
    w.live(100);
    expect(m.begs).toBe(false);
  });
  it('leaves people alone for at least a minute afterwards, even if they come along, and is curious again some day', () => {
    const { w, p, m } = scene();
    visit(w, p, m);
    let again = 0;
    w.live(1200, () => { p.body.put(m.body.x + 3, Y, m.body.z + 1); if (m.begs) again++; });
    expect(again).toBe(0);
    for (let i = 0; i < 1800 && !m.begs; i++) { p.body.put(m.body.x + 3, Y, m.body.z + 1); w.live(1); }
    expect(m.begs).toBe(true);
  });
  it('does nobody any harm, nor anything around them', () => {
    const { w, p } = scene(), all = Array.from({ length: 7 }, (_, i) => w.mobs.add('puffcap', Math.cos(i) * 4, Y, Math.sin(i) * 4)), before = w.cells.size;
    w.live(2400, (i) => { if (i % 200 < 60) walk(p, 4, i / 200); });
    expect([p.hurts, w.cells.size, all.every((m) => !m.dead && m.foe === null && !m.mad)]).toEqual([[], before, true]);
    expect(w.heard.filter((s) => ['fuse', 'blast'].includes(s))).toEqual([]);
    expect(w.heard).toContain('voice puffcap');
  });
  it('is just as curious about people who build, and about nobody who is dead or behind a wall', () => {
    const met = (set: (w: Workshop, p: Dummy) => void, x = 9) => { const { w, p, m } = scene(x); set(w, p); let n = 0; w.live(100, () => { if (m.begs) n++; }); return n > 0; };
    const wall = (w: Workshop) => { for (let z = -30; z <= 30; z++) for (let y = 0; y < 4; y++) w.put(5, Y + y, z, B.STONE); };
    expect([met(() => {}), met((_, p) => { p.creative = true; }), met((_, p) => { p.dead = true; }), met(wall), met((_, p) => { p.sneaking = true; }, 14.8), met((_, p) => { p.sneaking = true; }, 5)]).toEqual([true, true, false, false, false, true]);
    const { w, p, m } = scene();
    p.dead = true;
    w.live(100);
    p.dead = false; // back again, and still worth a look
    w.live(60);
    expect(m.begs).toBe(true);
  });
  it('runs away when it is struck, together with its company, and does not come back for more', () => {
    const { w, p, m } = scene(2), other = w.mobs.add('puffcap', 3.5, Y, 3.5);
    w.live(20);
    m.hurt(2, p, [p.body.x, p.body.z], 0.4);
    let close = 0;
    w.live(100);
    expect(Math.min(apart(m, p), apart(other, p))).toBeGreaterThan(7);
    w.live(900, () => { if (m.begs || other.begs) close++; });
    expect([close, p.hurts, m.foe]).toEqual([0, [], null]);
  });
  it('is fair game for the wolves of whoever strikes it', () => {
    const { w, p, m } = scene(3), wolf = w.mobs.add('wolf', 1.5, Y, 1.5);
    wolf.owner = p.name.toLowerCase();
    m.hurt(1, p, [p.body.x, p.body.z], 0);
    expect(wolf.foe).toBe(m);
  });
  it('comes in the dark with the others, never too many, and goes with the day', () => {
    const w = new Workshop(Y - 1), p = w.person(0.5, Y, 0.5), dark = w.world as unknown as { lightAt: () => object }, often = new Map<string, number>();
    dark.lightAt = () => ({ sky: w.isNight ? 3 : 15, block: 0 });
    w.clock = MIDNIGHT; w.dim = 11;
    p.creative = true;
    let most = 0;
    w.live(2500, () => { most = Math.max(most, w.mobs.list.length); for (const m of w.mobs.list) if (m.kind === 'puffcap' || m.spec.hostile) expect(m.stray, m.kind).toBe(m.kind === 'puffcap'); });
    expect(most).toBeGreaterThan(2);
    expect(most).toBeLessThan(21);
    for (let i = 0; i < 4000; i++) { const k = w.mobs.comers.whom(0, Y, 0); often.set(k, (often.get(k) ?? 0) + 1); }
    for (const k of ['puffcap', 'cragling', 'zombie', 'skeleton', 'spider']) expect(often.get(k) ?? 0, k).toBeGreaterThan(120);
    w.clock = NOON; w.dim = 0;
    w.live(3000);
    expect(w.mobs.list.filter((m) => apart(m, p) > 24).length).toBeLessThan(2); // one may just have got that far
  });
  it('does not keep the wolves from coming by', () => {
    const packs = (puffcaps: number) => {
      let wolves = 0;
      for (let n = 0; n < 4; n++) {
        const w = new Workshop(Y - 1, B.TURF), p = w.person(0.5, Y, 0.5), known = new Set<Mob>();
        w.clock = MIDNIGHT; p.creative = true;
        const all = Array.from({ length: puffcaps }, (_, i) => w.mobs.add('puffcap', 10 + i, Y, 10));
        for (const m of all) m.stray = true;
        w.live(4000, () => { all.forEach((m, i) => m.body.put(10 + i, Y, 10)); for (const m of w.mobs.list) if (m.kind === 'wolf' && !known.has(m)) { known.add(m); wolves++; } });
      }
      return wolves;
    };
    expect(packs(6)).toBeGreaterThan(2);
  });
  it('can be led on a rope: then it stays with people, and stays in the world', () => {
    const { w, p, m } = scene(2), T = w.tethers, far = w.mobs.add('puffcap', 60, Y, 0);
    m.stray = far.stray = true;
    w.put(3, Y, 3, FENCE);
    expect([T.use(p, m, 'rope'), T.use(p, new Post(3, Y, 3), null)]).toEqual(['lead', 'tie']);
    w.live(100);
    expect(m.begs).toBe(false);
    w.clock = NOON;
    w.live(2500);
    expect(w.mobs.list).toEqual([m]);
    expect(Math.hypot(m.body.x - 3.5, m.body.z - 3.5)).toBeLessThan(6);
    const again = new Workshop(Y - 1);
    again.put(3, Y, 3, FENCE);
    again.mobs.restore(JSON.parse(JSON.stringify(w.mobs.save())) as ReturnType<Mobs['save']>);
    for (const cx of [-1, 0]) for (const cz of [-1, 0]) again.mobs.arrive(FLUFF(cx, cz));
    const [q] = again.mobs.list;
    expect([q?.kind, q?.stray, again.tethers.tied(q!)]).toEqual(['puffcap', true, [3, Y, 3]]);
  });
  it('tilts its head when it is curious, looks up at people, and keeps its feet on the ground', () => {
    const body = BODIES.puffcap, out = Array.from({ length: 24 }, () => new THREE.Matrix4()), e = new THREE.Euler();
    const still: Motion = { stride: 0, gait: 0, veer: 0, side: 0, aloft: 0, rise: 0, time: 0, headYaw: 0, headPitch: 0, graze: 0, strike: 0, air: 0, swell: 0, sheared: false, dye: -1, seed: 0, saddled: false, tame: false, collar: 0, mad: false, gleam: false, beg: 0, mood: 1, tilt: 0, ire: 0, sit: 0, held: false };
    const at = (m: Partial<Motion>) => { poseBones(body.bones, new THREE.Matrix4(), out, (set) => body.pose({ ...still, ...m }, set)); e.setFromRotationMatrix(out[1]!, 'YXZ'); return { up: -e.x, turn: e.y, tilt: e.z, feet: [3, 4, 5, 6].map((i) => new THREE.Vector3(0, -0.16, 0).applyMatrix4(out[i]!).y) }; };
    const over = (beg: number) => Array.from({ length: 200 }, (_, i) => at({ beg, time: i / 20 }).tilt);
    expect(Math.max(...over(0).map(Math.abs))).toBeLessThan(0.001);
    expect([Math.max(...over(1)), Math.min(...over(1))].map((v) => +v.toFixed(1))).toEqual([0.2, -0.2]);
    expect(at({ headPitch: -0.24 }).up).toBeGreaterThan(0.14);
    expect(at({ headYaw: 1 }).turn).toBeGreaterThan(0.5);
    for (const f of at({ beg: 1, time: 1, headPitch: -0.3, headYaw: 1 }).feet) expect(Math.abs(f)).toBeLessThan(0.002);
  });
});
