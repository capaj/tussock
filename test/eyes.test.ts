import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math.ts';
import type { FrameInfo } from '../src/render/engine.ts';
import { Eyes, type Eye } from '../src/render/eyes.ts';
import { FurRenderer } from '../src/render/fur.ts';
import { frustumPlanes, inSight } from '../src/render/planes.ts';
import { FAR, lens, sight, type Sight } from '../src/render/sight.ts';

const rng = new Rng(11), HALF = Math.PI / 180;

/** Somebody's head: where it is, and how it is turned. */
interface Head { pos: THREE.Vector3; turn: THREE.Quaternion }
const head = (x: number, y: number, z: number, yaw = 0, pitch = 0, roll = 0): Head => ({ pos: new THREE.Vector3(x, y, z), turn: new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')) });
/** One of the eyes in it. It sees so many degrees to the left, right, up and down, and in some headsets it looks a little to the side. */
function eye(h: Head, side: number, [l, r, u, d]: readonly [number, number, number, number], out = 0): Sight {
  const s = sight(), t = h.turn.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -side * out * HALF)), tan = (a: number) => Math.tan(a * HALF);
  s.eye.set(side * 0.032, 0, 0).applyQuaternion(h.turn).add(h.pos);
  s.front.set(0, 0, -1).applyQuaternion(t); s.right.set(1, 0, 0).applyQuaternion(t); s.up.set(0, 1, 0).applyQuaternion(t);
  s.mid.set((tan(r) - tan(l)) / 2, (tan(u) - tan(d)) / 2); s.half.set((tan(r) + tan(l)) / 2, (tan(u) + tan(d)) / 2);
  s.near = 0.05;
  return s;
}
/** Like those of a Quest 3: they see further outwards than past the nose, and further down than up. */
const pair = (h: Head, out = 0) => [eye(h, -1, [54, 40, 44, 55], out), eye(h, 1, [40, 54, 44, 55], out)];
/** A place in the picture of an eye, -1..1 from edge to edge, so many metres away. */
const place = (s: Sight, x: number, y: number, far: number) => s.front.clone().addScaledVector(s.right, s.mid.x + s.half.x * x).addScaledVector(s.up, s.mid.y + s.half.y * y).multiplyScalar(far).add(s.eye);
const shown = (s: Sight, at: THREE.Vector3) => at.clone().sub(s.eye).applyMatrix4(lens(s, false));
const planes = (s: Sight) => frustumPlanes(lens(s, false).multiply(new THREE.Matrix4().makeTranslation(-s.eye.x, -s.eye.y, -s.eye.z)), s.planes);
/** What both of them see together. */
function both(h: Head, each: readonly Sight[]): Sight {
  const way = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyQuaternion(h.turn), them = { engine: { cam: { pos: h.pos }, look: way(0, 0, -1), right: way(1, 0, 0), up: way(0, 1, 0) }, both: sight(), each: each.map((s): Eye => ({ sight: s, x: 0, y: 0 })) };
  Eyes.prototype['enclose'].call(them as unknown as Eyes);
  planes(them.both);
  return them.both;
}

describe('the eyes in a headset', () => {
  it('have their edges where the headset says, also when the nose is in the way of one side', () => {
    for (const s of pair(head(3, 40, -7, 0.7, -0.4, 0.2), 6)) {
      for (const [x, y] of [[-1, 0], [1, 0], [0, 1], [0, -1], [0.3, -0.6]] as const) { const p = shown(s, place(s, x, y, 7)); expect(p.x).toBeCloseTo(x, 5); expect(p.y).toBeCloseTo(y, 5); }
      expect(shown(s, place(s, 0, 0, s.near)).z).toBeCloseTo(-1, 5);
      expect(shown(s, place(s, 0, 0, FAR)).z).toBeCloseTo(1, 5);
    }
  });
  it('are never shown less than one of them sees: everything is chosen for both at once', () => {
    let seen = 0;
    for (let i = 0; i < 60; i++) {
      const h = head(rng.range(-900, 900), rng.range(0, 200), rng.range(-900, 900), rng.range(-3, 3), rng.range(-1.4, 1.4), rng.range(-0.8, 0.8)), each = pair(h, rng.range(-3, 10)), all = both(h, each);
      for (const s of each) for (let k = 0; k < 60; k++) {
        const { x, y, z } = place(s, rng.range(-1, 1), rng.range(-1, 1), 0.06 * 40000 ** rng.next());
        expect(inSight({ planes: all.planes, mirrors: [] }, x, y, z, x, y, z), `${i} ${k}`).toBe(true);
        seen++;
      }
      for (let k = 0; k < 40; k++) { const { x, y, z } = place(all, rng.chance(0.5) ? 1.2 : rng.range(-1, 1), 1.2, 30); expect(inSight({ planes: all.planes, mirrors: [] }, x, y, z, x, y, z)).toBe(false); } // and it is not simply everything
    }
    expect(seen).toBe(7200);
  });
  it('do not cost a creature anything that neither of them sees, nor its shadow', () => {
    const h = head(500, 70, -300), all = both(h, pair(h)), frame = { planes: all.planes, mirrors: [], eye: h.pos, origin: new THREE.Vector3() } as unknown as FrameInfo;
    const sees = (x: number, z: number, casts = 60, f = frame) => FurRenderer.prototype.matters.call({ casts, frame: f } as unknown as FurRenderer, 500 + x, 69, -300 + z, 1.5);
    expect([sees(0, -8), sees(9, -8), sees(0, -80)]).toEqual([true, true, true]);
    expect([sees(0, 20), sees(-30, 4), sees(0, 100)]).toEqual([false, false, false]);
    expect(sees(0, 5)).toBe(true); // in the evening its shadow lies in front of their feet
    expect(sees(0, 5, 2)).toBe(false); // so far away it casts none
    expect(sees(0, 20, Infinity)).toBe(true); // on a screen nobody even asks
    const back = head(500, 70, -300, Math.PI), behind = pair(back)[0]!;
    planes(behind);
    expect(sees(0, 20, 60, { ...frame, mirrors: [behind] })).toBe(true); // a mirror in front of them shows it
  });
});
