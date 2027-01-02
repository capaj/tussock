import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SITS, SLEEPS, berthOf, clash, type Berth } from '../src/entity/berth.ts';
import { BODIES, LOOKS, drawBody, type Body, type BodyKey } from '../src/entity/body.ts';
import { STILL, type Motion } from '../src/entity/flesh.ts';
import type { Mob } from '../src/entity/mobs.ts';
import type { MobKey } from '../src/entity/species.ts';
import type { Pedlar, Settler } from '../src/entity/wits/folk.ts';
import * as B from '../src/world/blocks.ts';
import { ID } from '../src/world/furniture.ts';
import type { FurRenderer, PartLight, Skin } from '../src/render/fur.ts';
import { Workshop } from './workshop.ts';

const Y = 11;

/** One of the boxes that a body is made of: its middle, where its edges point, and half of how long they are. */
interface Box { c: THREE.Vector3; to: THREE.Vector3[]; half: number[] }
/** All that is to be seen of a body in this pose: hats come off in bed, and a robe lies on the thighs of whoever sits. */
function boxes(body: Body, m: Partial<Motion>, root = new THREE.Matrix4()): Box[] {
  const out: Box[] = [], add = ({ elements: e }: THREE.Matrix4, { half }: Skin) => { const to = [0, 4, 8].map((k) => new THREE.Vector3(e[k], e[k + 1], e[k + 2])); out.push({ c: new THREE.Vector3(e[12], e[13], e[14]), half: half.map((h, i) => h * to[i]!.length()), to: to.map((v) => v.normalize()) }); };
  drawBody({ movers: { of: () => [] }, add } as unknown as FurRenderer, body, { ...STILL, ...m }, root, {} as PartLight, 1, 0, 0, () => null, {}, 2);
  return out;
}
const corners = ({ c, to, half }: Box) => [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => c.clone().addScaledVector(to[0]!, x * half[0]!).addScaledVector(to[1]!, y * half[1]!).addScaledVector(to[2]!, z * half[2]!))));
/** How deep two boxes are inside each other. */
function depth(a: Box, b: Box): number {
  const d = b.c.clone().sub(a.c), wide = (q: Box, n: THREE.Vector3) => q.half.reduce((s, h, i) => s + h * Math.abs(q.to[i]!.dot(n)), 0);
  let least = Infinity;
  for (const n of [...a.to, ...b.to, ...a.to.flatMap((p) => b.to.map((q) => p.clone().cross(q))).filter((v) => v.lengthSq() > 1e-4).map((v) => v.normalize())]) {
    const in_ = wide(a, n) + wide(b, n) - Math.abs(d.dot(n));
    if (in_ <= 0) return 0;
    least = Math.min(least, in_);
  }
  return least;
}
/** The body of a creature where it is and the way it is now. */
const flesh = (m: Mob) => boxes(LOOKS[m.kind as BodyKey]?.[m.guise] ?? BODIES[m.kind as BodyKey], { sit: m.sits ? 1 : 0, graze: m.kind === 'wolf' && m.sits ? 1 : m.graze, nap: m.naps && m.sits ? 1 : 0, seed: m.seed }, new THREE.Matrix4().makeRotationY(m.yaw).scale(new THREE.Vector3().setScalar(m.big)).setPosition(m.body.x, m.body.y, m.body.z));
/** How deep any two of them are inside each other, at worst. */
const clips = (all: readonly Mob[]) => { const bodies = all.map(flesh); let worst = 0; bodies.forEach((a, i) => bodies.slice(i + 1).forEach((b) => { for (const p of a) for (const q of b) worst = Math.max(worst, depth(p, q)); })); return worst; };

const still = (g: Workshop) => { (g.mobs.comers as unknown as { tick: unknown }).tick = () => {}; return g; };
const mind = (m: Mob) => m.wit as Settler;
/** A house with one room of `w` by `d` cells, and its door to the south. */
const house = (w: number, d: number) => {
  const g = still(new Workshop(Y - 1, B.TURF)), door = 1 + (w >> 1);
  g.person(door + 0.5, Y, d + 30);
  for (let x = 0; x <= w + 1; x++) for (let z = 0; z <= d + 1; z++) {
    g.put(x, Y - 1, z, B.OAK_PLANKS); g.put(x, Y + 3, z, B.OAK_PLANKS);
    if (x === 0 || x === w + 1 || z === 0 || z === d + 1) for (let y = 0; y < 3; y++) if (x !== door || z !== d + 1 || y > 1) g.put(x, Y + y, z, B.BRICK);
  }
  g.put(door, Y, d + 1, B.DOOR); g.put(door, Y + 1, d + 1, B.DOOR, 8);
  return g;
};
/** So many of them live there. */
const crowd = (g: Workshop, n: number, home: [number, number, number], from = home) => Array.from({ length: n }, (_, i) => { const m = g.mobs.add('settler', from[0] + 0.3 + (i % 3) * 0.2, from[1], from[2] + 0.3 + (i % 2) * 0.3, false, i * 3); mind(m).home = [...home]; return m; });
const night = (g: Workshop, ticks: number, each?: () => void) => { g.clock = 13500; g.live(ticks, each); };
const spots = (all: readonly Mob[]) => new Set(all.map((m) => `${Math.floor(m.body.x)},${Math.floor(m.body.z)}`)).size;

describe('the room somebody takes up', () => {
  it('is as large as their body when they sit or sleep, whoever they are', () => {
    for (const [table, asleep] of [[SITS, false], [SLEEPS, true]] as const) for (const [kind, [front, back, side]] of Object.entries(table) as [MobKey & BodyKey, readonly [number, number, number]][]) {
      const reach = [0, 0, 0], far = (i: number, v: number) => { reach[i] = Math.max(reach[i]!, v); };
      for (const body of LOOKS[kind] ?? [BODIES[kind]]) for (const seed of [0.02, 0.1, 0.22, 0.32, 0.37, 0.4, 0.5, 0.6, 0.65, 0.7, 0.85, 0.9]) for (const time of [0, 1.1, 2.3]) {
        const how = kind === 'wolf' || (asleep && kind === 'settler') ? { graze: 1 } : {}; // these two do it with that
        for (const p of boxes(body, { ...how, sit: 1, nap: asleep ? 1 : 0, tame: true, seed, time })) for (const v of corners(p)) { far(0, v.z); far(1, -v.z); far(2, Math.abs(v.x)); }
      }
      [front, back, side].forEach((v, i) => { expect(v, `${kind} ${asleep ? 'asleep ' : ''}${i}`).toBeGreaterThanOrEqual(reach[i]! - 0.005); expect(v, `${kind} ${asleep ? 'asleep ' : ''}${i}`).toBeLessThan(reach[i]! + 0.06); });
    }
  });
  it('overlaps or not, whichever of the two one asks, and the way out leads out', () => {
    let hits = 0;
    for (let i = 0; i < 600; i++) {
      const r = (k: number) => Math.abs(Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1, one = (k: number): Berth => ({ x: r(k) * 2, y: 0, z: r(k + 1) * 2, yaw: r(k + 2) * 7, front: 0.2 + r(k + 3), back: 0.2 + r(k + 4), side: 0.2 + r(k + 5) * 0.5 });
      const a = one(0), b = one(10), c = clash(a, b, 0), d = clash(b, a, 0);
      expect(!!c).toBe(!!d);
      if (!c) continue;
      hits++;
      expect(clash(a, { ...b, x: b.x + c[0] * (c[2] + 1e-6), z: b.z + c[1] * (c[2] + 1e-6) }, 0)).toBe(null);
      expect(clash(a, { ...b, y: 1 }, 0)).toBe(null);
    }
    expect(hits).toBeGreaterThan(100);
  });
});

describe('settlers without a bed', () => {
  it('sit down with their backs to a wall and well apart when there is enough room', () => {
    const g = house(6, 6), all = crowd(g, 3, [4, Y, 3]);
    night(g, 700);
    expect(all.map((m) => m.sits)).toEqual([true, true, true]);
    for (const a of all) {
      expect(B.SOLID[g.id(Math.floor(a.body.x - Math.sin(a.yaw)), Y, Math.floor(a.body.z - Math.cos(a.yaw)))]).toBe(1);
      for (const b of all) if (a !== b) expect(a.near(b.body)).toBeGreaterThan(1.7);
    }
    expect(clips(all)).toBe(0);
  });
  it('sit next to each other when it gets crowded, each in a place of their own', () => {
    for (const [w, d, n] of [[5, 5, 8], [3, 4, 5], [4, 6, 9]] as const) {
      const g = house(w, d), all = crowd(g, n, [1 + (w >> 1), Y, 2]);
      night(g, 1500);
      const down = all.filter((m) => m.sits);
      expect([w, d, down.length >= n - 1, spots(down)]).toEqual([w, d, true, down.length]);
      expect(clips(down), `${w} x ${d}`).toBe(0);
    }
  });
  it('stay on their feet when there is no place left', () => {
    const g = house(3, 1), all = crowd(g, 5, [2, Y, 1]);
    night(g, 900);
    const down = all.filter((m) => m.sits);
    expect([down.length > 0, down.length < 5, spots(down)]).toEqual([true, true, down.length]);
    expect(clips(down)).toBe(0);
  });
  it('do not all end up in the same place when somebody has put a table into the middle, or when there is no house at all', () => {
    const g = house(5, 5), all = crowd(g, 3, [3, Y, 3], [3, Y, 5]);
    g.put(3, Y, 3, ID.table!);
    night(g, 800);
    expect([all.every((m) => m.sits), clips(all)]).toEqual([true, 0]);
    const open = still(new Workshop(Y - 1, B.TURF)), lost = crowd(open, 4, [3, Y, 3]);
    open.person(3.5, Y, 40.5);
    night(open, 800);
    expect([lost.every((m) => m.sits), clips(lost)]).toEqual([true, 0]);
  });
  it('doze on a chair if there is one in the house, and sit down on the ground only when all of them are taken', () => {
    const g = house(6, 6), all = crowd(g, 3, [4, Y, 3]), seats: [number, number][] = [[1, 1], [6, 2]];
    for (const [x, z] of seats) g.put(x, Y, z, ID.armchair!, 0);
    g.put(-2, Y, 3, ID.bench!, 0); // that is out in the cold
    night(g, 1700);
    const up = all.filter((m) => mind(m).perch), down = all.filter((m) => !mind(m).perch);
    expect([up.length, down.length, all.every((m) => m.sits)]).toEqual([2, 1, true]);
    expect(new Set(up.map((m) => `${Math.floor(m.body.x)},${Math.floor(m.body.z)}`))).toEqual(new Set(seats.map((s) => s.join())));
    expect([up.map((m) => [m.act, mind(m).hushed, m.high > 0.4]), down[0]!.act]).toEqual([[['doze', true, true], ['doze', true, true]], 'none']);
    g.live(1500); // and there they stay
    expect(up.map((m) => [m.act, m.sits])).toEqual([['doze', true], ['doze', true]]);
    g.clock = 1000; g.live(60);
    expect(all.map((m) => [m.sits, m.act === 'doze', mind(m).perch, mind(m).claim])).toEqual(all.map(() => [false, false, null, null]));
  });
  it('get up from the chair when it is taken away, and when somebody brings a bed they are glad of it the next night', () => {
    const g = house(5, 5), [m] = crowd(g, 1, [3, Y, 3]) as [Mob];
    g.put(1, Y, 1, ID.chair!, 0);
    night(g, 600);
    expect([m.act, m.sits, !!mind(m).perch]).toEqual(['doze', true, true]);
    g.put(1, Y, 1, 0);
    g.live(300);
    expect([m.act, m.sits, mind(m).perch]).toEqual(['none', true, null]); // on the floor
    g.put(5, Y, 2, B.BED, 2); g.put(5, Y, 1, B.BED, 6); g.put(1, Y, 1, ID.chair!, 0);
    g.clock = 1000; g.live(300);
    night(g, 700);
    expect([mind(m).lying, mind(m).perch]).toEqual([true, null]);
  });
  it('do not sit down where somebody sits already, whoever that is', () => {
    const g = house(3, 1), dog = g.mobs.add('wolf', 1.5, Y, 1.5), [m] = crowd(g, 1, [2, Y, 1]) as [Mob];
    dog.owner = 'dummy'; dog.sits = true; dog.yaw = Math.PI;
    night(g, 500);
    expect([dog.sits, m.sits, Math.floor(m.body.x)]).toEqual([true, true, 3]);
    expect(clips([dog, m])).toBe(0);
  });
  it('go back to their place when somebody pushes them', () => {
    const g = house(5, 5), [m] = crowd(g, 1, [3, Y, 3]) as [Mob];
    night(g, 500);
    const { x, z } = m.body, yaw = m.yaw;
    for (const far of [0.3, 1.4]) {
      m.body.put(x + (x < 3 ? far : -far), Y, z);
      g.live(200);
      expect([m.sits, Math.hypot(m.body.x - x, m.body.z - z) < 0.06, Math.cos(m.yaw - yaw) > 0.99]).toEqual([true, true, true]);
    }
    g.clock = 1000; g.live(400);
    expect([m.sits, mind(m).claim]).toEqual([false, null]);
  });
  it('get their bed back from the cat', () => {
    const g = house(5, 5), cat = g.mobs.add('cat', 1.5, Y + 0.5625, 2.5);
    g.put(1, Y, 2, B.BED, 2); g.put(1, Y, 1, B.BED, 6);
    cat.sits = cat.naps = true; cat.nap!.rest(3000);
    const [m] = crowd(g, 1, [3, Y, 3]) as [Mob];
    let shared = 0;
    night(g, 900, () => { if (mind(m).lying && cat.sits && clips([m, cat]) > 0.02) shared++; });
    expect([mind(m).lying, shared]).toEqual([true, 0]);
  });
});

describe('others who sit down', () => {
  it('a pedlar does not do it on top of somebody else', () => {
    const g = still(new Workshop(Y - 1, B.TURF));
    g.person(0.5, Y, 20.5);
    const [m] = crowd(g, 1, [3, Y, 3]) as [Mob], p = g.mobs.add('pedlar', 3.7, Y, 3.6);
    night(g, 500);
    expect([m.sits, p.sits, clips([m, p])]).toEqual([true, true, 0]);
    g.clock = 1000; g.live(5);
    expect([p.sits, (p.wit as Pedlar).claim]).toEqual([false, null]);
  });
  it('dogs and cats that are told to stay step aside when the place is taken, and the first one keeps it', () => {
    for (const kind of ['wolf', 'cat'] as const) {
      const g = still(new Workshop()), p = g.person(0.5, Y, -1.2), pack = [0, 1, 2].map((i) => { const m = g.mobs.add(kind, 0.3 + i * 0.55, Y, 0.5); m.owner = 'dummy'; m.yaw = i; return m; }), { x, z } = pack[0]!.body;
      g.clock = 6000;
      for (const m of pack) expect(m.order(p)).toBe(true);
      g.live(300);
      expect([kind, pack.map((m) => m.sits), pack.map((m) => m.waits)]).toEqual([kind, [true, true, true], [true, true, true]]);
      expect(pack[0]!.near({ x, y: Y, z }), kind).toBeLessThan(0.4);
      expect(clips(pack), kind).toBe(0);
      const at = pack.map((m) => [m.body.x, m.body.z]);
      g.live(300);
      expect(pack.map((m) => [m.body.x, m.body.z]), kind).toEqual(at);
    }
  });
  it('and two that have sat down on the same spot anyway move apart, while whoever is on their feet keeps off their legs', () => {
    const g = still(new Workshop()), a = g.mobs.add('panda', 0.5, Y, 0.5), b = g.mobs.add('panda', 0.9, Y, 0.6), hen = g.mobs.add('hen', 6.5, Y, 1.1), c = g.mobs.add('panda', 6.5, Y, 0.5);
    g.person(0.5, Y, 20.5);
    c.yaw = 0;
    g.live(160, () => { for (const m of [a, b, c]) { m.sits = true; m.halt(); (m.wit as unknown as { nap: number }).nap = 50; } hen.halt(); });
    expect(clips([a, b])).toBeLessThan(0.03);
    expect(clash(berthOf(c)!, { x: hen.body.x, y: Y, z: hen.body.z, yaw: 0, front: 0.1, back: 0.1, side: 0.1 }, 0)).toBe(null);
  });
});
