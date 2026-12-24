import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BODIES, LOOKS, collar, drawBody, type BodyKey } from '../src/entity/body.ts';
import { PLACES, Worn, hitch, tie } from '../src/entity/collar.ts';
import { STILL, type Body, type Motion } from '../src/entity/flesh.ts';
import type { FrameInfo } from '../src/render/engine.ts';
import { Cords, HEMP } from '../src/render/cords.ts';
import type { FurRenderer, Skin } from '../src/render/fur.ts';
import { G } from '../src/render/globals.ts';
import { Movers } from '../src/render/movers.ts';

type Pet = 'wolf' | 'cat';
interface Band { slot: number; length: number; radius: number }
interface Inside { solver: unknown; bands: Map<number, Band>; free: number[]; data: Float32Array; geo: THREE.InstancedBufferGeometry }
const L = { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 }, RED: [number, number, number] = [0.6, 0.1, 0.05], NODES = PLACES - 1;

/** Somebody with a collar in front of the camera. */
class Wearer {
  readonly worn = new Worn(); readonly who = {}; readonly tags: Skin[] = [];
  readonly at = new THREE.Vector3(100.5, 60, 200.5);
  stride = 0;
  readonly kind: Pet;
  body: Body;
  constructor(kind: Pet = 'wolf') { this.kind = kind; this.body = BODIES[kind]; }
  dress(movers: Movers, eye: THREE.Vector3, now: number, m: Partial<Motion> = {}, hue = RED) {
    const fur = { movers, eye, add: () => {} } as unknown as FurRenderer, { body } = this, mo: Motion = { ...STILL, tame: true, time: 5, stride: this.stride, ...m }, root = new THREE.Matrix4().setPosition(this.at);
    this.tags.length = 0;
    drawBody(fur, body, mo, root, L, 1, 0, 1, () => null, this.who, 1);
    collar({ ...fur, add: (_m: unknown, s: Skin) => this.tags.push(s) } as unknown as FurRenderer, body, mo, this.worn, L, 1, () => hue, this.who, 1, now);
  }
}

describe('the collar', () => {
  let cords: Cords, inside: Inside, movers: Movers, now = 0;
  const eye = new THREE.Vector3(), origin = new THREE.Vector3(96, 0, 192);
  /** One picture with all of them in it. */
  const show = (all: Wearer[], m: Partial<Motion> = {}, more?: () => void, hue = RED, dt = 1 / 60) => {
    now += dt; eye.set(all[0]?.at.x ?? 100, 61, (all[0]?.at.z ?? 200) + 2.2); movers.begin(eye);
    const f = { dt, now, eye, origin, planes: new Float64Array(24).map((_, i) => (i % 4 === 3 ? 1e6 : 0)) } as unknown as FrameInfo;
    for (const w of all) w.dress(movers, eye, now, m, hue);
    cords.collect = [(g) => { more?.(); all.forEach((w, i) => tie(cords, g, w.worn, i + 1)); }];
    cords.begin(f); cords.update(f);
  };
  /** Where the three ropes of the only one are drawn, node by node, and how far outside of the neck that is. */
  const drawn = (w: Wearer) => {
    const r = Math.fround(BODIES[w.kind].band!.radius), d = inside.data, l: { p: THREE.Vector3; out: number; far: number }[][] = [[], [], []];
    let k = 0;
    for (let i = 0; i < inside.geo.instanceCount; i++) {
      if (Math.abs(d[i * 32 + 3]! - r) > 1e-7) continue; // a knot
      const rope = Math.floor(k / NODES), n = rope * PLACES + (k % NODES), p = new THREE.Vector3(d[i * 32]!, d[i * 32 + 1]!, d[i * 32 + 2]!).add(origin), off = p.clone().sub(new THREE.Vector3().fromArray(w.worn.at, n * 3));
      l[rope]!.push({ p, out: off.dot(new THREE.Vector3().fromArray(w.worn.out, n * 3)), far: off.length() });
      k++;
    }
    expect(k).toBe(3 * NODES);
    return l;
  };

  beforeAll(() => {
    vi.stubGlobal('fetch', () => Promise.resolve({ arrayBuffer: () => Promise.resolve(new Uint8Array(readFileSync(new URL('../src/render/coat.wasm', import.meta.url))).buffer) }));
    (G.uNoise as { value: unknown }).value = { image: { data: new Uint8Array(65536).map((_, i) => (i * 97) & 255) } };
    G.uWind.value.set(0.8, 0.6, 0, 3);
  });
  beforeEach(async () => {
    cords = new Cords({ get: () => 0, lightAt: () => ({ sky: 15, block: 0 }) }); inside = cords as unknown as Inside; movers = new Movers();
    await vi.waitFor(() => expect(inside.solver).toBeTruthy());
  });
  afterAll(() => vi.unstubAllGlobals());

  it('belongs to every dog and cat, and to nobody else', () => {
    for (const kind of Object.keys(BODIES) as BodyKey[]) for (const body of LOOKS[kind] ?? [BODIES[kind]]) expect([kind, !!body.band]).toEqual([kind, kind === 'wolf' || kind === 'cat']);
  });
  it('is three ropes that go once around the neck, each tied on where the next one begins', () => {
    const size = { wolf: 0, cat: 0 };
    for (const kind of ['wolf', 'cat'] as const) {
      const w = new Wearer(kind), node = (i: number) => new THREE.Vector3().fromArray(w.worn.at, i * 3);
      show([w]);
      for (let i = 0; i < 3; i++) expect(node(i * PLACES + PLACES - 1).distanceTo(node(((i + 1) % 3) * PLACES))).toBeLessThan(1e-6);
      const all = Array.from({ length: 3 * PLACES }, (_, i) => node(i)), mid = all.reduce((m, p) => m.addScaledVector(p, 1 / all.length), new THREE.Vector3());
      for (const [i, p] of all.entries()) expect(p.clone().sub(mid).dot(new THREE.Vector3().fromArray(w.worn.out, i * 3))).toBeGreaterThan(0);
      expect(w.tags.length).toBe(2);
      size[kind] = all.reduce((sum, p, i) => sum + p.distanceTo(all[Math.max(0, i - 1)]!), 0);
    }
    expect(size.cat).toBeLessThan(size.wolf / 2); // each has one of its own size
  });
  it('lies on the fur all the way around, neither in the flesh nor in the air', () => {
    for (const kind of ['wolf', 'cat'] as const) for (const body of LOOKS[kind] ?? [BODIES[kind]]) {
      const w = new Wearer(kind); w.body = body; show([w]);
      const band = body.band!, back = w.worn.bone.clone().invert(), q = new THREE.Vector3(), fur = body.pieces.filter((p) => p.bone === band.bone && !p.tag && p.skin.fur > 0);
      let loose = -Infinity;
      for (let i = 0; i < 3 * PLACES; i++) {
        const at = new THREE.Vector3().fromArray(w.worn.at, i * 3).applyMatrix4(back);
        // how far it is from the skin, and how far from the ends of the hair, wherever that is closest
        const all = fur.map((p) => { q.set(at.x - p.at[0], at.y - p.at[1], at.z - p.at[2]).applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(...(p.tilt ?? [0, 0, 0]))).invert()); const [a, b, c] = p.skin.half; return { skin: Math.hypot(Math.max(0, Math.abs(q.x) - a), Math.max(0, Math.abs(q.y) - b), Math.max(0, Math.abs(q.z) - c)), fur: p.skin.fur }; });
        expect(Math.min(...all.map((d) => d.skin)), `${kind} ${i}`).toBeGreaterThan(0);
        loose = Math.max(loose, Math.min(...all.map((d) => d.skin - d.fur)));
      }
      expect(loose, kind).toBeLessThan(-band.radius); // the hair reaches past all of the rope
    }
  });
  it('is worn by those that are tame, in the colour they were given', () => {
    const w = new Wearer(), hues = () => new Set(Array.from({ length: inside.geo.instanceCount }, (_, i) => inside.data[i * 32 + 19]));
    show([w], { tame: false });
    expect([inside.bands.size, w.tags.length]).toEqual([0, 0]);
    show([w]); const red = [...hues()];
    show([w], {}, undefined, [0.1, 0.2, 0.7]); const blue = [...hues()];
    expect([red.length, blue.length, red[0] === blue[0]]).toEqual([1, 1, false]);
    expect(red[0]).toBeGreaterThanOrEqual(2);
  });
  it('slides a little when they run, stop, look around and shake, but gets neither into the neck nor off it', () => {
    for (const kind of ['wolf', 'cat'] as const) {
      const w = new Wearer(kind), most = [0, 0, 0], swing = new THREE.Vector3();
      let v = 0, moved = 0;
      const watch = () => drawn(w).forEach((rope, i) => rope.forEach((n) => { expect(n.out).toBeGreaterThan(-1e-4); expect(n.out).toBeLessThan(BODIES[kind].band!.radius * 0.26); most[i] = Math.max(most[i]!, n.far); }));
      for (let i = 0; i < 90; i++) show([w]);
      const calm = w.worn.swing.clone();
      for (let i = 0; i < 160; i++) {
        v = i < 80 ? Math.min(5, v + 0.4) : Math.max(0, v - 0.7); w.at.z += v / 60; w.stride += v / 60;
        show([w], { gait: v / 5 }); watch(); moved = Math.max(moved, swing.copy(w.worn.swing).sub(calm).length());
      }
      for (let i = 0; i < 60; i++) { show([w], { headYaw: Math.sin(i / 8) * 0.7, headPitch: Math.cos(i / 11) * 0.5 }); watch(); }
      for (let i = 0; i < 60; i++) { show([w], { swell: 1 }); watch(); }
      expect(moved, kind).toBeGreaterThan(kind === 'wolf' ? 0.006 : 0.002);
      [...inside.bands.values()].forEach((b, i) => expect(most[i], kind).toBeLessThan(b.length * 0.055));
      // and then it hangs still
      for (let i = 0; i < 150; i++) show([w]);
      const before = drawn(w); show([w]);
      drawn(w).forEach((rope, i) => rope.forEach((n, j) => expect(n.p.distanceTo(before[i]![j]!.p)).toBeLessThan(0.001)));
      show([]);
    }
  });
  it('stands hiccups, jumps through the world and heads that are turned at once', () => {
    let seed = 5;
    const r = () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; }, w = new Wearer();
    for (let i = 0; i < 400; i++) {
      w.at.x += r() < 0.03 ? 8 * (r() - 0.5) : 0.1 * (r() - 0.5);
      show([w], { headYaw: 2 * (r() - 0.5), headPitch: r() - 0.5, graze: r() < 0.1 ? 1 : 0 }, undefined, RED, r() < 0.05 ? 0.4 : 0.002 + r() * 0.03);
      for (const rope of drawn(w)) for (const n of rope) { expect(n.out).toBeGreaterThan(-1e-4); expect(n.far).toBeLessThan(0.03); }
    }
  });
  it('holds a lead on the side it goes to, and not through the neck', () => {
    const w = new Wearer(); show([w]);
    const mid = Array.from({ length: 3 * PLACES }, (_, i) => new THREE.Vector3().fromArray(w.worn.at, i * 3)).reduce((m, p) => m.addScaledVector(p, 1 / (3 * PLACES)), new THREE.Vector3());
    for (const [x, y, z] of [[3, 1, 0], [-3, 1, 0], [0, 1, 4], [0, 2, -4]] as const) {
      const to = mid.clone().add({ x, y, z }), at = new THREE.Vector3().copy(hitch(w.worn, to)), way = to.clone().sub(mid).normalize();
      expect([x, z, at.clone().sub(mid).dot(way) > (x ? 0.1 : 0.02)]).toEqual([x, z, true]);
    }
  });
  it('leaves room in the simulation for the ropes, and gives back what it had', () => {
    const free = inside.free.length, pack = Array.from({ length: 14 }, (_, i) => { const w = new Wearer(); w.at.x += (i % 5) * 0.7; w.at.z -= Math.floor(i / 5); return w; });
    for (let i = 0; i < 5; i++) show(pack, {}, () => cords.rope(1, { x: 100, y: 62, z: 200 }, { x: 103, y: 62, z: 200 }, 4, HEMP));
    const swings = [...inside.bands.values()].filter((b) => b.slot >= 0).length;
    expect(inside.bands.size).toBe(42); // all of them are drawn
    expect(swings).toBeGreaterThan(15);
    expect(inside.free.length).toBeGreaterThanOrEqual(23);
    show([]);
    expect([inside.bands.size, inside.free.length]).toEqual([0, free]);
  });
});
