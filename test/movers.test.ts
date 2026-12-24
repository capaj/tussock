import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Movers } from '../src/render/movers.ts';

const eye = new THREE.Vector3(), at = (x: number, y = 0, z = 0, turn = 0) => new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z);
/** Three bones, of which the root carries nothing. */
const body = (x: number, turn = 0) => [at(x), at(x, 1, 0, turn), at(x, 0.4, 0.3, -turn)], USED = [1, 2];
const picture = (m: Movers, draw: () => void, from = eye) => { m.begin(from); draw(); m.end(); };
/** What the shader does with a point relative to the camera. */
const before = (m: Movers, no: number, p: THREE.Vector3) => { const r = (k: number) => { const i = no * 16 + k * 4, t = m.table; return t[i]! * p.x + t[i + 1]! * p.y + t[i + 2]! * p.z + t[i + 3]!; }; return new THREE.Vector3(r(0), r(1), r(2)); };

describe('what the picture knows about everything that moves', () => {
  it('has a number for every bone that carries something, from the second picture on, and keeps it', () => {
    const m = new Movers(), who = {};
    let no: Uint8Array = new Uint8Array();
    picture(m, () => { no = m.of(who, body(3), USED, 1); });
    expect([...no]).toEqual([0, 0, 0]);
    picture(m, () => { no = m.of(who, body(3), USED, 1); });
    const [root, a, b] = no;
    expect(root).toBe(0);
    expect(a! > 0 && b! > 0 && a !== b).toBe(true);
    for (let i = 0; i < 50; i++) picture(m, () => { no = m.of(who, body(3 + i * 0.1, i * 0.05), USED, 1); });
    expect([...no]).toEqual([0, a, b]);
  });

  it('leads every point back to where it was a picture ago, far out in the world as well', () => {
    for (const far of [0, 9000]) {
      const m = new Movers(), who = {}, from = new THREE.Vector3(far + 1, 65, -far - 4), local = new THREE.Vector3(0.21, -0.34, 0.55);
      let was = body(0), now = was, no: Uint8Array = new Uint8Array();
      for (let i = 0; i < 6; i++) {
        was = now;
        now = [at(far, 64, -far), at(far + i * 0.13, 64.8 + Math.sin(i) * 0.1, -far, i * 0.2), at(far + i * 0.13, 64.3, -far + Math.cos(i) * 0.4, i * -0.3)];
        from.x += 0.07;
        picture(m, () => { no = m.of(who, now, USED, 1.6); }, from);
      }
      for (const b of USED) {
        const p = local.clone().applyMatrix4(now[b]!).sub(from), q = local.clone().applyMatrix4(was[b]!).sub(from);
        expect(before(m, no[b]!, p).distanceTo(q)).toBeLessThan(1e-4);
      }
    }
  });

  it('asks only once per picture, whoever draws first', () => {
    const m = new Movers(), who = {}, seen: number[][] = [];
    for (let i = 0; i < 3; i++) picture(m, () => { seen.push([...m.of(who, body(i), USED, 1)], [...m.of(who, body(i), USED, 1)]); });
    expect(seen[4]).toEqual(seen[5]);
    // the second question of a picture has not made the movement disappear
    expect(before(m, seen[4]![1]!, new THREE.Vector3(2, 1, 0)).x).toBeCloseTo(1, 5);
  });

  it('gives something that stands still, or comes back after a while, no movement', () => {
    const m = new Movers(), who = {};
    let no: Uint8Array = new Uint8Array();
    for (let i = 0; i < 3; i++) picture(m, () => { no = m.of(who, body(2, 0.7), USED, 1); });
    const p = new THREE.Vector3(2.2, 1.1, 0.3);
    expect(before(m, no[1]!, p).distanceTo(p)).toBeLessThan(1e-6);
    for (let i = 0; i < 3; i++) picture(m, () => {});
    for (let i = 0; i < 2; i++) picture(m, () => { no = m.of(who, body(40, 0.7), USED, 10); });
    expect(before(m, no[1]!, p).distanceTo(p)).toBeLessThan(1e-6);
  });

  it('serves what looks largest first when there are too many, and never gives a number to two', () => {
    const m = new Movers(), herd = Array.from({ length: 160 }, (_, i) => ({ who: {}, x: 2 + ((i * 37) % 160) * 0.05 })), given = new Map<object, number[]>();
    for (let k = 0; k < 4; k++) picture(m, () => { for (const { who, x } of herd) given.set(who, [...m.of(who, body(x), USED, 1)].slice(1)); });
    const own = herd.map(({ who, x }) => ({ x, n: new Set(given.get(who)!.filter(Boolean)).size })).sort((a, b) => a.x - b.x), all = herd.flatMap(({ who }) => [...new Set(given.get(who)!.filter(Boolean))]);
    expect(new Set(all).size).toBe(all.length);
    expect(Math.max(...all)).toBeLessThanOrEqual(254);
    expect(own.slice(0, 80).every((o) => o.n === 2)).toBe(true);
    expect(own.every((o) => o.n > 0)).toBe(true);
    // something small counts as further away than something large at the same place
    const n = new Movers(), mouse = {}, horse = {}, both = [0, 0];
    for (let k = 0; k < 3; k++) picture(n, () => { both[0] = new Set(n.of(mouse, body(10), USED, 0.1)).size; both[1] = new Set(n.of(horse, body(10), USED, 1.6)).size; });
    expect(both).toEqual([1, 3]);
  });

  it('takes numbers back from whoever is gone and uses all of them again', () => {
    const m = new Movers();
    for (let k = 0; k < 40; k++) {
      const some = Array.from({ length: 100 }, () => ({}));
      for (let i = 0; i < 3; i++) { const all: number[] = []; picture(m, () => { some.forEach((who, j) => all.push(...m.of(who, body(1 + j * 0.01), USED, 1).slice(1))); }); if (i) expect(all.every((v) => v > 0) && new Set(all).size === 200).toBe(true); }
    }
  });

  it('stands for a whole creature with the trunk when that is far away', () => {
    const m = new Movers(), who = {};
    let no: Uint8Array = new Uint8Array();
    for (let i = 0; i < 4; i++) picture(m, () => { no = m.of(who, [at(30), at(30 + i * 0.5, 1), at(30, 0.4)], USED, 1); });
    expect(no[1]).toBeGreaterThan(0);
    expect(no[2]).toBe(no[1]);
    expect(before(m, no[2]!, new THREE.Vector3(31, 0, 0)).x).toBeCloseTo(30.5, 5);
  });

  it('knows things in one piece too', () => {
    const m = new Movers(), a = {}, b = {}, got: number[][] = [];
    for (let i = 0; i < 3; i++) picture(m, () => { got.push([m.one(a, at(1, i * 0.2), 0.4), m.one(b, at(2), 0.4)]); });
    const [p, q] = got[2]!;
    expect(p! > 0 && q! > 0 && p !== q).toBe(true);
    expect(before(m, p!, new THREE.Vector3(1, 1, 0)).y).toBeCloseTo(0.8, 5);
  });
});
