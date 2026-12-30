import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { angleDelta, Rng } from '../src/core/math.ts';
import { BODIES, poseBones, type BodyKey, type Motion } from '../src/entity/body.ts';
import { Figure, type Stance } from '../src/entity/figure.ts';
import { adapt, beats, cadence, contact, LIMBS, PACE, print, rhythm, TOP } from '../src/entity/gait.ts';
import type { Mob, MobKey } from '../src/entity/mobs.ts';
import { findPath, straighten } from '../src/entity/path.ts';
import { perchOf } from '../src/entity/rides.ts';
import type { Steer } from '../src/game/stage.ts';
import { EchoMobs } from '../src/net/echo.ts';
import type { Link } from '../src/net/link.ts';
import * as B from '../src/world/blocks.ts';
import { Workshop } from './workshop.ts';

const Y = 11;
const still: Motion = { stride: 0, gait: 0, time: 0, headYaw: 0, headPitch: 0, graze: 0, strike: 0, air: 0, swell: 0, sheared: false, dye: -1, seed: 0.37, saddled: false, tame: false, gleam: false, collar: 0, mad: false, beg: 0, mood: 1, veer: 0, side: 0, aloft: 0, rise: 0, tilt: 0, ire: 0, sit: 0, held: false };
const H = BODIES.horse, tops = H.bones.flatMap((b, i) => (b.parent === 0 && b.at[1] === TOP ? [i] : [])), bones = Array.from({ length: 24 }, () => new THREE.Matrix4()), degrees = 180 / Math.PI;

/** Toe and heel of every hoof and the joints of the leg above it, seen from the horse or from wherever `root` is. */
function feet(m: Partial<Motion>, root = new THREE.Matrix4()) {
  poseBones(H.bones, root, bones, (set) => H.pose({ ...still, ...m }, set));
  return tops.map((t) => {
    const at = (b: number, y = 0, z = 0) => new THREE.Vector3(0, y, z).applyMatrix4(bones[b]!), toe = at(t + 2, -0.096, 0.09), heel = at(t + 2, -0.096, -0.07);
    return { toe, heel, low: Math.min(toe.y, heel.y), top: at(t), knee: at(t + 1), fetlock: at(t + 2) };
  });
}
/** How far the bones are turned about the axis from side to side. */
function turns(m: Partial<Motion>) { const a = new Array<number>(H.bones.length).fill(0); H.pose({ ...still, ...m }, (b, rx) => { a[b] = rx; }); return a; }
const span = (l: number[]) => Math.max(...l) - Math.min(...l);
/** One stride at a speed in `n` steps, and the time each of them takes. */
const stride = (v: number, n = 240) => Array.from({ length: n + 1 }, (_, i) => ({ t: i / n / cadence(v), m: { stride: i / n, gait: v / PACE } }));
const SPEEDS = [0.8, 1.4, 2.4, 3.5, 5, 6, 7.2, 9, 11, 13];
/** The longest way that something at `z` went while it was on the ground. */
function slide(l: { x?: number; z: number; low: number }[], ground = 0.006) {
  let worst = 0, from: typeof l = [];
  for (const s of l) { if (s.low > ground) { from = []; continue; } from.push(s); worst = Math.max(worst, Math.hypot(span(from.map((q) => q.x ?? 0)), span(from.map((q) => q.z)))); }
  return worst;
}

describe('the legs of a horse', () => {
  it('has four of them with a knee and a hoof each', () => {
    expect(tops.length).toBe(4);
    expect(H.bones.length).toBeLessThanOrEqual(24); // no more fit into the pool
    for (const t of tops) expect([H.bones[t + 1]!.parent, H.bones[t + 2]!.parent]).toEqual([t, t + 1]);
  });
  it('stand on the ground, one hind leg at rest now and then', () => {
    let rests = 0;
    for (let time = 0; time < 200; time += 1) {
      const l = feet({ time }), flat = l.filter((f) => Math.abs(f.toe.y) < 0.012 && Math.abs(f.heel.y) < 0.012);
      for (const f of l) expect(f.low).toBeGreaterThan(-0.012);
      for (const f of l) expect(f.low).toBeLessThan(0.02);
      expect(flat.length).toBeGreaterThanOrEqual(3);
      expect(flat).toEqual(expect.arrayContaining(l.slice(0, 2))); // never a foreleg
      if (flat.length < 4) rests++;
    }
    expect(rests).toBeGreaterThan(40);
    expect(rests).toBeLessThan(120);
  });
  it('swing far at every speed, from a slow walk on', () => {
    for (const v of SPEEDS) tops.forEach((t) => {
      const swing = span(stride(v, 60).map(({ m }) => turns(m)[t]!)) * degrees, fold = span(stride(v, 60).map(({ m }) => turns(m)[t + 1]!)) * degrees;
      expect(swing, `at ${v}`).toBeGreaterThan(v < 1 ? 32 : 45);
      expect(swing, `at ${v}`).toBeLessThan(110);
      expect(fold, `at ${v}`).toBeGreaterThan(25);
    });
  });
  it('stay where they are while they carry weight, and are lifted in between', () => {
    for (const v of SPEEDS) for (let i = 0; i < 4; i++) {
      const way = stride(v).map(({ t, m }) => { const f = feet(m)[i]!; return { z: f.toe.z + v * t, low: f.low }; }), low = way.map((s) => s.low), down = low.filter((y) => y < 0.006).length / low.length;
      expect(slide(way), `at ${v}`).toBeLessThan(0.055); // the horse itself gets more than a metre further meanwhile
      expect(Math.min(...low), `at ${v}`).toBeGreaterThan(-0.01);
      expect(Math.max(...low), `at ${v}`).toBeGreaterThan(v < 2 ? 0.05 : 0.12);
      expect(down, `at ${v}`).toBeGreaterThan(0.08);
      expect(down, `at ${v}`).toBeLessThan(0.72);
    }
  });
  it('fall in four beats at a walk, two at a trot, three at a canter and four at a gallop', () => {
    const heard = (v: number, seed = 0.2) => {
      const falls: { p: number; i: number }[] = [];
      for (let k = 0; k < 400; k++) for (const i of beats(k / 400, (k + 1) / 400, rhythm(v, seed), v)) falls.push({ p: k / 400, i });
      expect(falls.map((f) => f.i).sort()).toEqual([0, 1, 2, 3]); // each of them once
      const groups: number[][] = [];
      let last = -1;
      for (const f of falls) { if (f.p - last > 0.06) groups.push([]); groups.at(-1)!.push(f.i); last = f.p; }
      if (groups.length > 1 && falls[0]!.p + 1 - last < 0.06) groups[0]!.push(...groups.pop()!); // the end of a stride is the beginning of the next
      return groups.map((g) => g.sort().join('')).sort();
    };
    expect(heard(1.4)).toEqual(['0', '1', '2', '3']);
    expect(heard(3.2)).toEqual(['03', '12']); // diagonal pairs
    expect(heard(6).length).toBe(3);
    expect(heard(12)).toEqual(['0', '1', '2', '3']);
    expect(heard(6, 0.9)).not.toEqual(heard(6, 0.2)); // some lead with the left and some with the right
  });
  it('change from one gait to the next while they are in the air', () => {
    for (const [a, b] of [[1.4, 3], [3, 6], [6, 3], [3, 1.4], [6, 12], [12, 1.4]]) {
      let falls: readonly number[] = rhythm(a!, still.seed), s = 0, strides = 0;
      const want = rhythm(b!, still.seed), off = () => Math.max(...falls.map((f, i) => Math.abs(((want[i]! - f + 10.5) % 1) - 0.5)));
      for (; off() > 0.001 && strides < 6; strides += 0.02) {
        const was = falls, down = falls.map((f) => (((s + 0.02 - f) % 1) + 1) % 1 <= contact(b!));
        falls = adapt(falls, s, (s += 0.02), b!, still.seed);
        falls.forEach((f, i) => { if (down[i]) expect(f).toBe(was[i]); expect(s - f).toBeGreaterThan(s - 0.02 - was[i]!); }); // never back
      }
      expect(strides, `${a} to ${b}`).toBeLessThan(3);
    }
    expect(adapt([0.1, 0.2, 0.3, 0.4], 0, 0, 0, 0.2)).toEqual(rhythm(0, 0.2));
  });
  it('come down where the sound and the dust are', () => {
    for (const v of [1.4, 3.5, 6, 11]) for (let k = 0; k < 300; k++) for (const i of beats(k / 300, (k + 1) / 300, rhythm(v, still.seed), v)) {
      const f = feet({ stride: (k + 1) / 300, gait: v / PACE })[i]!, [x, z] = print(i, v);
      expect(f.low, `at ${v}`).toBeLessThan(0.03);
      expect(Math.hypot(f.fetlock.x - x, f.fetlock.z - z), `at ${v}`).toBeLessThan(0.16);
    }
  });
  it('bend their knees forward and their hocks back', () => {
    for (const v of SPEEDS) for (const { m } of stride(v, 40)) feet(m).forEach((f, i) => {
      const s = (f.knee.y - f.top.y) / (f.fetlock.y - f.top.y), out = f.knee.z - (f.top.z + (f.fetlock.z - f.top.z) * s); // in front of the straight line from the hip to the fetlock
      if (i < 2) expect(out, `at ${v}`).toBeGreaterThan(-0.004); else expect(out, `at ${v}`).toBeLessThan(0.004);
    });
  });
  it('do not come out of the trunk', () => {
    const all: Partial<Motion>[] = [...SPEEDS.flatMap((v) => stride(v, 40).map((s) => s.m)), ...Array.from({ length: 21 }, (_, i) => ({ strike: i / 20 })), ...Array.from({ length: 21 }, (_, i) => ({ aloft: 1, rise: (i - 10) / 20 })), { graze: 0.5 }, { graze: 1 }];
    for (const m of all) feet(m).forEach((f, i) => { const back = new THREE.Vector3(LIMBS[i]!.x, TOP - H.bones[1]!.at[1], LIMBS[i]!.z).applyMatrix4(bones[1]!); expect(f.top.distanceTo(back), JSON.stringify(m)).toBeLessThan(0.17); });
  });
  it('never jump from one picture to the next', () => {
    // from standing to a gallop and back, up on the hind legs, and a leap
    const speed = (t: number) => (t < 6 ? Math.min(13, Math.max(0, t - 0.5) * 3) : Math.max(0, 13 - (t - 6) * 6)), strike = (t: number) => (t > 9 && t < 10.3 ? (t - 9) / 1.3 : 0), aloft = (t: number) => (t > 4.5 && t < 5.2 ? Math.min(1, (t - 4.5) * 8) : t >= 5.2 ? Math.max(0, 1 - (t - 5.2) * 8) : 0);
    let s = 0, was = feet({}), worst = 0;
    for (let t = 0; t < 11; t += 1 / 60) {
      const v = speed(t), u = Math.max(v, 0.05);
      s += (v / 60) * (cadence(u) / u);
      const now = feet({ stride: s, gait: v / PACE, strike: strike(t), aloft: aloft(t), rise: aloft(t) ? 0.4 - (t - 4.5) * 1.1 : 0, time: t });
      now.forEach((f, i) => { for (const k of ['top', 'knee', 'fetlock', 'toe'] as const) worst = Math.max(worst, f[k].distanceTo(was[i]![k])); expect(Number.isFinite(f.low)).toBe(true); });
      was = now;
    }
    expect(worst).toBeLessThan(0.55); // a hoof swings forward twice as fast as the horse gallops
  });
  it('rises on its hind legs and stays on them', () => {
    const up = feet({ strike: 0.45 }), nose = new THREE.Vector3(0, 0, 1).transformDirection(bones[1]!);
    expect(nose.y).toBeGreaterThan(0.45);
    expect(Math.min(up[0]!.low, up[1]!.low)).toBeGreaterThan(0.7);
    for (const f of up.slice(2)) expect(Math.abs(f.low)).toBeLessThan(0.02);
  });
  it('reaches the grass with its mouth when it grazes', () => {
    feet({ graze: 1 });
    const muzzle = new THREE.Vector3(0, -0.012, 0.48).applyMatrix4(bones[3]!);
    expect(muzzle.y).toBeGreaterThan(0);
    expect(muzzle.y).toBeLessThan(0.22);
  });
});

const go = (more: Partial<Steer> = {}): Steer => ({ forward: 1, strafe: 0, yaw: 0, ...more }) as Steer;
const ride = () => { const w = new Workshop(10, B.TURF), p = w.person(0.5, Y, 0.5), m = w.mobs.add('horse', 2.5, Y, 0.5); m.owner = p.name.toLowerCase(); m.saddled = true; m.gift = [128, 128]; m.offer(null, p); return { w, p, m }; };
/** Lets it walk to a place at a speed, whatever it would rather do. */
function sent(v: number, x: number, z: number) {
  const w = new Workshop(10, B.TURF), m = w.mobs.add('horse', 0.5, Y, 0.5), will = m as unknown as { live(): number; grazing: number; walking: boolean; go(x: number, y: number, z: number, effort: number): void };
  w.person(0.5, Y, 6.5);
  will.live = () => { will.grazing = 0; return v; };
  will.go(x, Y, z, 3000);
  expect(will.walking).toBe(true);
  return { w, m, will };
}
/** Where its hooves are in the world, four times in a tick. */
function tracks(m: Mob, each: (hooves: { x: number; z: number; low: number }[]) => void) {
  for (const a of [0.25, 0.5, 0.75, 1]) {
    const b = m.body, root = new THREE.Matrix4().makeRotationY(m.yawPrev + angleDelta(m.yawPrev, m.yaw) * a).setPosition(b.px + (b.x - b.px) * a, 0, b.pz + (b.z - b.pz) * a);
    each(feet(m.motion(a, 0), root).map((f) => ({ x: f.toe.x, z: f.toe.z, low: f.low })));
  }
}

describe('a horse on its way', () => {
  it('goes at an even speed instead of faltering at every block', () => {
    for (const v of [1.4, 2.4, 5, 7.2]) {
      const { w, m } = sent(v, 40.5, 9.5), l: number[] = [];
      w.live(130, (i) => { if (i > 30 && m.body.x < 17) l.push(Math.hypot(m.body.x - m.body.px, m.body.z - m.body.pz) * 20); });
      expect(l.length).toBeGreaterThan(15);
      expect(span(l), `at ${v}`).toBeLessThan(v * 0.06);
      expect(l[0]! / v, `at ${v}`).toBeGreaterThan(0.9);
    }
  });
  it('keeps its hooves where they are while it walks and runs', () => {
    for (const v of [1.4, 3, 6]) {
      const { w, m } = sent(v, 40.5, 0.5), l: { x: number; z: number; low: number }[][] = [[], [], [], []];
      w.live(90, (i) => { if (i > 25 && m.body.x < 18) tracks(m, (h) => { h.forEach((f, k) => l[k]!.push(f)); }); });
      for (const way of l) { expect(slide(way), `at ${v}`).toBeLessThan(0.07); expect(span(way.map((f) => f.x))).toBeGreaterThan(3); expect(Math.max(...way.map((f) => f.low))).toBeGreaterThan(0.06); }
    }
  });
  it('gets going step by step, and slows down before it arrives', () => {
    const { w, m, will } = sent(7.2, 20.5, 0.5), l: number[] = [], ways: { x: number; z: number; low: number }[][] = [[], [], [], []];
    w.live(130, () => { l.push(Math.hypot(m.body.x - m.body.px, m.body.z - m.body.pz) * 20); tracks(m, (h) => { h.forEach((f, k) => ways[k]!.push(f)); }); });
    const after = (v: number) => l.findIndex((q) => q > v), top = Math.max(...l), last = l.findLastIndex((q) => q > 0.5);
    expect(top).toBeGreaterThan(7);
    expect([after(1) < 7, after(4) - after(1) > 4, after(7) < 30]).toEqual([true, true, true]); // from a walk over a trot into a canter within about a second
    for (let i = 1; i < l.length; i++) expect(Math.abs(l[i]! - l[i - 1]!)).toBeLessThan(1.5);
    expect(l[last - 3]!).toBeLessThan(3);
    expect(will.walking).toBe(false);
    expect(Math.hypot(m.body.x - 20.5, m.body.z - 0.5)).toBeLessThan(2);
    for (const way of ways) expect(slide(way)).toBeLessThan(0.6); // it brakes from a canter: over a metre when the legs were timed by the speed alone
  });
  it('finds its way over a hill of single blocks, but not over a wall or a fence', () => {
    const FENCE = [...B.FENCES][0]!, gorge = (what: (w: Workshop) => void) => {
      const w = new Workshop(10, B.TURF), m = w.mobs.add('horse', 0.5, Y, 0.5), will = m as unknown as { live(): number; grazing: number; go(x: number, y: number, z: number, effort: number): void };
      w.person(-3.5, Y, 0.5);
      for (let x = -30; x < 40; x++) for (const z of [-4, 4]) for (let y = 0; y < 8; y++) w.put(x, Y + y, z, B.STONE);
      what(w);
      let most = 0;
      will.live = () => { will.grazing = 0; if (w.tick % 20 === 1) will.go(16.5, Y, 0.5, 400); return 4; };
      w.live(220, () => { most = Math.max(most, m.body.y); });
      return [m.body.x > 14, Math.round(most - Y)];
    };
    const row = (w: Workshop, x: number, high: number, id: number) => { for (let z = -3; z < 4; z++) for (let y = 0; y < high; y++) w.put(x, Y + y, z, id); };
    expect(gorge((w) => { for (const [x, h] of [[4, 1], [5, 1], [6, 2], [7, 3], [8, 3], [9, 3], [10, 2], [11, 1], [12, 1]]) row(w, x!, h!, B.STONE); })[0]).toBe(true);
    expect(gorge((w) => { for (let x = -3; x < 6; x++) for (let z = -3; z < 4; z++) w.put(x, Y - 1, z, B.PATH); for (let x = 6; x < 20; x++) row(w, x, 1, B.TURF); })).toEqual([true, 1]); // from a trodden path that is a bit more than a block
    expect(gorge((w) => { row(w, 6, 2, B.STONE); })[0]).toBe(false);
    expect(gorge((w) => { row(w, 6, 1, FENCE); })[0]).toBe(false);
  });
  it('gets up from a path or a field onto the grass with somebody on its back, and so do all the others who are big', () => {
    for (const low of [B.PATH, B.TILLED]) {
      const lane = (w: Workshop) => { for (let x = -6; x < 6; x++) for (let z = -3; z < 4; z++) w.put(x, Y - 1, z, low); for (let x = 6; x < 40; x++) for (let z = -3; z < 4; z++) w.put(x, Y, z, B.TURF); return w; };
      for (const kind of ['horse', 'bone_horse', 'camel'] as const) {
        const w = lane(new Workshop(Y - 1, B.TURF)), m = w.mobs.add(kind, 0.5, Y, 0.5);
        for (let i = 0; i < 60; i++) { m.drive({ forward: 1, strafe: 0, yaw: -Math.PI / 2, leap: 0 } as Steer); w.run(1); }
        expect([kind, low, m.body.x > 8, Math.round(m.body.y - Y)]).toEqual([kind, low, true, 1]);
      }
      for (const kind of ['iron_golem', 'war_ox'] as const) {
        const w = lane(new Workshop(Y - 1, B.TURF)), m = w.mobs.add(kind, 0.5, Y, 0.5), will = m as unknown as { live(): number; go(x: number, y: number, z: number, effort: number): void };
        m.wit!.live = () => { if (w.tick % 20 === 1) will.go(12.5, Y + 1, 0.5, 400); return 2; };
        w.person(-8.5, Y, 0.5).creative = true;
        w.live(260);
        expect([kind, low, m.body.x > 8, Math.round(m.body.y - Y)]).toEqual([kind, low, true, 1]);
      }
    }
  });
  it('wades where it can stand and swims where it cannot, without leaping about', () => {
    const pool = (deep: number, kind: MobKey = 'horse') => {
      const w = new Workshop(10, B.TURF), m = w.mobs.add(kind, 0.5, Y, 0.5), will = m as unknown as { live(): number; grazing: number; go(x: number, y: number, z: number, effort: number): void }, l: { y: number; vy: number; stood: boolean }[] = [];
      w.person(-6.5, Y, 0.5);
      for (let x = 3; x < 15; x++) for (let z = -5; z < 6; z++) for (let y = 1; y <= deep; y++) w.put(x, Y - y, z, B.WATER);
      for (let x = -30; x < 40; x++) for (const z of [-6, 6]) for (let y = 0; y < 4; y++) w.put(x, Y + y, z, B.STONE);
      will.live = () => { will.grazing = 0; if (w.tick % 20 === 1) will.go(20.5, Y, 0.5, 700); return 3; };
      let paddled = 0;
      w.live(700, () => { const b = m.body; if (b.x > 5 && b.x < 13) { l.push({ y: b.y - Y, vy: b.vy, stood: b.onGround }); if (m.gait > 0.05) paddled++; } });
      return { m, l, over: m.body.x > 17, paddled: paddled / l.length, ticks: l.length };
    };
    const shallow = pool(1), deep = pool(3);
    expect([shallow.over, deep.over]).toEqual([true, true]); // both get out on the other side
    expect(shallow.l.every((q) => q.stood && Math.abs(q.y + 1) < 0.01)).toBe(true); // its hooves stay on the bottom
    expect([shallow.ticks < 260, deep.ticks < 260]).toEqual([true, true]); // eight metres, at a walk
    const afloat = deep.l.slice(20);
    expect(afloat.every((q) => !q.stood && q.y > -1.35 && q.y < -0.8)).toBe(true); // the back stays above the water
    expect([shallow.paddled > 0.9, deep.paddled > 0.9]).toEqual([true, true]);
    for (const kind of ['pig', 'wolf', 'hen', 'shagbrow'] as const) for (const d of [1, 3]) { const { l, over } = pool(d, kind); expect(over, `${kind} ${d}`).toBe(true); expect(Math.max(...l.map((q) => q.y)), `${kind} ${d}`).toBeLessThan(0.05); }
    { // it does not hang in the water like a log when it has nowhere to go
      const w = new Workshop(10, B.TURF);
      w.person(-9.5, Y, 0.5);
      for (let x = -5; x < 6; x++) for (let z = -5; z < 6; z++) for (let y = 1; y <= 3; y++) w.put(x, Y - y, z, B.WATER);
      const l = (['horse', 'pig', 'wolf'] as const).map((k, i) => { const m = w.mobs.add(k, 0.5, Y - 0.5, i * 3 - 2.5); (m as unknown as { live(): number }).live = () => 0; return m; });
      w.live(60);
      const s0 = l.map((m) => m.stride);
      w.live(60);
      for (const [i, m] of l.entries()) { expect(m.stride - s0[i]!, m.kind).toBeGreaterThan(0.8); expect(Math.hypot(m.body.x - 0.5, m.body.z - (i * 3 - 2.5)), m.kind).toBeLessThan(0.5); }
    }
    for (const d of [1, 3]) { // and under a rider
      const { w, p, m } = ride(), ys: number[] = [];
      for (let x = 6; x < 18; x++) for (let z = -5; z < 6; z++) for (let y = 1; y <= d; y++) w.put(x, Y - y, z, B.WATER);
      p.steer = go({ yaw: -Math.PI / 2 });
      w.live(140, () => { if (m.body.x > 11.5 && m.body.x < 16) ys.push(m.body.y - Y); }); // by then it has come up again after its leap into the water
      expect(m.body.x, `ridden ${d}`).toBeGreaterThan(19);
      expect(ys.length).toBeGreaterThan(20);
      if (d === 1) expect(span(ys)).toBeLessThan(0.01); else expect([Math.min(...ys) > -1.5, Math.max(...ys) < -0.7]).toEqual([true, true]);
    }
  });
  it('steps with its legs when it turns on the spot, and they run backwards when it backs up', () => {
    const { w, p, m } = ride();
    p.steer = go({ forward: 0 });
    w.live(20);
    const s0 = m.stride;
    w.live(20, (i) => { p.steer = go({ forward: 0, yaw: (i + 1) * 0.12 }); });
    expect(Math.hypot(m.body.x - 2.5, m.body.z - 0.5)).toBeLessThan(0.1);
    expect(m.stride - s0).toBeGreaterThan(0.3);
    expect(Math.abs(m.veer)).toBeGreaterThan(1);
    p.steer = go({ forward: 0, yaw: 20 * 0.12 });
    w.live(30);
    expect(m.gait).toBeLessThan(0.01); // and stands again
    const s1 = m.stride;
    p.steer = go({ forward: -1, yaw: 20 * 0.12 });
    w.live(30);
    expect(m.stride - s1).toBeLessThan(-0.4);
    expect(m.gait).toBeGreaterThan(0.05);
  });
  it('knows when it is in the air', () => {
    const { w, p, m } = ride();
    p.steer = go({ forward: 0 });
    w.live(10);
    expect(m.aloft).toBeLessThan(0.01);
    p.steer = go({ forward: 0, leap: 1 }); w.live(1); p.steer = go({ forward: 0 });
    w.live(6);
    expect(m.aloft).toBeGreaterThan(0.8);
    expect(m.rise).toBeGreaterThan(0.05);
    w.live(60);
    expect(m.aloft).toBeLessThan(0.01);
  });
  it('stands where it is while it rears', () => {
    const w = new Workshop(10, B.TURF), p = w.person(0.5, Y, 0.5), m = w.mobs.add('horse', 2.5, Y, 0.5);
    let reared = 0, far = 0, most = 0;
    for (let i = 0; i < 900; i++) { // with somebody on its back, and right after it has thrown them off
      m.temper = 0;
      if (!m.rider && !m.strike) { p.body.put(m.body.x + 1, Y, m.body.z); expect(m.offer(null, p)).toBe(true); }
      w.live(1);
      if (!m.rider) p.body.put(m.body.x + 3, Y, m.body.z); // lands beside it
      const way = Math.hypot(m.body.x - m.body.px, m.body.z - m.body.pz);
      if (m.strike > 0.25) { reared++; far = Math.max(far, way); }
      most = Math.max(most, way);
    }
    expect(reared).toBeGreaterThan(60);
    expect(most).toBeGreaterThan(0.15); // it does run about with them
    expect(far).toBeLessThan(0.03);
  });
  it('takes the straight way over open ground and leaves holes and steps alone', () => {
    const open = new Workshop(10, B.TURF), crooked = [1, Y, 1, 2, Y, 2, 3, Y, 3, 4, Y, 4, 5, Y, 4, 6, Y, 4, 7, Y, 4, 8, Y, 4, 9, Y, 4, 10, Y, 4], out = straighten(open.get, crooked, 0, Y, 0, 2, 2);
    const off = (l: number[]) => { let most = 0; for (let i = 0; i < l.length; i += 3) most = Math.max(most, Math.abs(l[i]! * 0.4 - l[i + 2]!)); return most; };
    expect(off(crooked)).toBeGreaterThan(2);
    expect(off(out)).toBeLessThan(0.01);
    expect(out.slice(-3)).toEqual([10, Y, 4]);
    for (let i = 3; i < out.length; i += 3) expect(Math.hypot(out[i]! - out[i - 3]!, out[i + 2]! - out[i - 1]!)).toBeLessThan(1.6);
    for (let y = 0; y < 3; y++) for (let x = 3; x < 6; x++) open.put(x, Y + y, 1, B.STONE); // a wall across the short cut
    const round = straighten(open.get, crooked, 0, Y, 0, 1, 2);
    for (let i = 0; i < round.length; i += 3) expect(open.id(Math.floor(round[i]! + 0.5), Y, Math.floor(round[i + 2]! + 0.5))).toBe(0);
    expect(round.slice(-3)).toEqual([10, Y, 4]);
    expect(straighten(open.get, [1, Y, 0, 2, Y + 1, 0, 3, Y + 1, 0], 0, Y, 0, 1, 2)).toEqual([1, Y, 0, 2, Y + 1, 0, 3, Y + 1, 0]);
    expect(straighten(open.get, [], 0, Y, 0, 1, 2)).toEqual([]);
  });
  it('leaves room beside the straight way for the shoulders of somebody slim', () => {
    /** How often a body 0.7 m wide touches something in sixty woods. */
    const bumps = (room: number) => {
      let n = 0;
      for (let k = 1; k <= 60; k++) {
        const w = new Workshop(10, B.TURF), r = new Rng(k);
        for (let i = 0; i < 60; i++) { const x = r.int(-2, 20), z = r.int(-9, 9); if (Math.hypot(x, z) > 1.5) for (let y = 0; y < 2; y++) w.put(x, Y + y, z, B.STONE); }
        const way = straighten(w.get, findPath(w.get, 0, Y, 0, 16, Y, r.int(-7, 7), 0, 2, 2000), 0, Y, 0, 0, 2, room);
        let x = 0.5, z = 0.5;
        for (let i = 0; i < way.length; i += 3) {
          const tx = way[i]! + 0.5, tz = way[i + 2]! + 0.5;
          for (let j = 1; j <= 25; j++) if ([0, 1, 2, 3].some((c) => w.id(Math.floor(x + ((tx - x) * j) / 25 + (c & 1 ? 0.349 : -0.349)), Y, Math.floor(z + ((tz - z) * j) / 25 + (c & 2 ? 0.349 : -0.349))) !== 0)) n++;
          x = tx; z = tz;
        }
      }
      return n;
    };
    expect(bumps(0)).toBeGreaterThan(100);
    expect(bumps(0.45)).toBe(0);
  });
  it('looks the same on the screens of others', () => {
    const { w, p, m } = ride(), there = new Workshop(10, B.TURF), herd = new EchoMobs(there, { player: null } as unknown as Link);
    const tell = () => { const b = m.body; herd.follow([{ id: m.id, kind: 'horse', x: b.x, y: b.y, z: b.z, yaw: m.yaw, headYaw: 0, headPitch: 0, vy: b.vy, aloft: !b.onGround, stride: m.stride, gait: m.gait, graze: 0, strike: 0, swell: 0, seed: m.seed, life: 1, owner: 0, rider: 0, coat: 0, collar: 0, gift: m.gift, dye: 0, grow: 0, gone: 0, sheared: false, saddled: true, sits: false, begs: false, mad: false, laden: false, keen: false, burning: false, dead: false, hurt: false } as never], () => null, () => null); };
    let seen: Mob | null = null, most = 0;
    w.live(90, (i) => {
      p.steer = go({ yaw: Math.min(2, Math.max(0, i - 40) * 0.1), leap: i === 75 ? 0.6 : undefined });
      tell();
      seen = herd.list[0]!;
      if (i > 5) most = Math.max(most, Math.abs(seen.veer - m.veer) / 4, Math.abs(seen.side - m.side) / 4, Math.abs(seen.aloft - m.aloft), Math.abs(seen.stride - m.stride), Math.abs(seen.gait - m.gait));
    });
    expect(m.gait).toBeGreaterThan(0.5);
    expect(most).toBeLessThan(0.12);
  });
});

describe('whoever rides a horse', () => {
  const stance = (m: Mob, yaw: number, now: number): Stance => ({ x: m.body.x, y: m.body.y + 0.7, z: m.body.z, dx: 0, dz: 0, vy: 0, yaw, pitch: 0, walked: 0, pace: 0, eye: 1.62, swimming: false, sitting: true, astride: true, perch: perchOf(m, 1, now), row: 0, flying: false, climbing: false, grounded: true, item: null, dead: false, fall: 0, swing: 0, draw: -1, eat: -1 }) as Stance;
  it('sits the way it points and goes up and down with its back', () => {
    const { w, p, m } = ride(), f = new Figure(), up: number[] = [];
    p.steer = go();
    w.live(120, (i) => {
      if (i > 60) p.steer = go({ yaw: 1.2 });
      f.update(0.05, i * 0.05, stance(m, p.steer!.yaw, i * 0.05));
      if (i > 30) up.push(perchOf(m, 1, i * 0.05).y);
      if (i > 30) expect(Math.abs(angleDelta(f.turn!, m.yaw))).toBeLessThan(0.35);
    });
    expect(Math.abs(angleDelta(f.turn!, m.yaw))).toBeLessThan(0.02);
    expect(span(up)).toBeGreaterThan(0.03);
    expect(span(up)).toBeLessThan(0.2);
    expect(perchOf(m, 1, 0).run).toBeGreaterThan(0.5);
  });
  it('is carried up when it rears, and leans towards its neck', () => {
    const { m } = ride();
    m.strike = m.strikePrev = 0.45;
    const s = perchOf(m, 1, 0);
    expect(s.tip).toBeLessThan(-0.45);
    expect(s.y).toBeGreaterThan(0.05);
    m.strike = m.strikePrev = 0;
    expect(Math.abs(perchOf(m, 1, 0).tip)).toBeLessThan(0.02);
  });
});

describe('the legs of the other animals', () => {
  // how fast they walk and run, and which bones their legs are
  const kinds: [BodyKey, number, number][] = [['drumlin', 1.2, 3.6], ['shagbrow', 1.0, 4.4], ['pig', 1.1, 3.9], ['cindertail', 1.5, 5.2], ['wolf', 1.5, 5.6], ['puffcap', 1.3, 4.2]];
  const out = Array.from({ length: 24 }, () => new THREE.Matrix4());
  const foot = (kind: BodyKey, m: Partial<Motion>) => { const b = BODIES[kind], first = b.bones.findIndex((q, i) => i > 1 && q.parent === 0); poseBones(b.bones, new THREE.Matrix4(), out, (set) => b.pose({ ...still, ...m }, set)); return [0, 1, 2, 3].map((i) => new THREE.Vector3(0, -b.bones[first]!.at[1], 0).applyMatrix4(out[first + i]!)); };
  it('keep up with the ground at a walk, and are lifted', () => {
    for (const [kind, walk, run] of kinds) {
      const gait = walk / (run * 0.85), way = Array.from({ length: 401 }, (_, i) => ({ s: i / 100, f: foot(kind, { stride: i / 100, gait }) }));
      for (let k = 0; k < 4; k++) {
        const low = way.map(({ f }) => f[k]!.y);
        expect(Math.min(...low), kind).toBeGreaterThan(-0.012);
        expect(Math.max(...low), kind).toBeGreaterThan(0.012);
        // in the middle of a step the foot that carries hardly moves over the ground
        const speeds = way.slice(1).flatMap(({ s, f }, i) => (f[k]!.y < 0.004 && Math.abs(f[k]!.z - BODIES[kind].bones[BODIES[kind].bones.findIndex((q, j) => j > 1 && q.parent === 0) + k]!.at[2]) < 0.03 ? [Math.abs((f[k]!.z - way[i]!.f[k]!.z + (s - way[i]!.s)) / 0.01)] : [])).filter((q) => q < 1);
        expect(speeds.length, kind).toBeGreaterThan(2);
        expect(Math.max(...speeds), kind).toBeLessThan(kind === 'puffcap' ? 0.45 : 0.25);
      }
    }
  });
  it('are straight when they stand', () => { for (const [kind] of kinds) for (const f of foot(kind, { stride: 1.3 })) expect(Math.abs(f.y), kind).toBeLessThan(0.002); });
});
