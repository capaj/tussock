import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Wanderer, type Act } from '../src/entity/wanderer.ts';
import { ARMOR_KEYS, ITEMS } from '../src/game/items.ts';
import type { BoxRenderer } from '../src/render/boxes.ts';
import type { FurRenderer, PartLight, Skin } from '../src/render/fur.ts';
import { itemModel, type ItemBox } from '../src/render/models.ts';
import { Movers } from '../src/render/movers.ts';
import { SORTS } from './sorts.ts';

const light: PartLight = { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 };
const still: Act = { walked: 0, pace: 0, time: 0, headYaw: 0, headPitch: 0, speed: 0, sneak: 0, swim: 0, fly: 0, climb: 0, sit: 0, astride: 0, post: 0, crouch: 0, row: 0, y: 0, air: 0, swing: 0, draw: -1, eat: -1, item: null, sway: 0, greet: 0 };

/** Collects what would be drawn: the extent of all parts and where they are. */
function draw(act: Partial<Act>, gear: (string | null)[] = [null, null, null, null], yaw = 0) {
  const w = new Wanderer(), parts: { m: THREE.Matrix4; s: Skin }[] = [], box = new THREE.Box3(), v = new THREE.Vector3();
  const fur = { movers: new Movers(), eye: new THREE.Vector3(), add: (m: THREE.Matrix4, s: Skin) => { parts.push({ m: m.clone(), s }); } } as unknown as FurRenderer;
  w.pose(0, 0, 0, yaw, 0, { ...still, ...act });
  w.draw(fur, gear, light, 0, false);
  for (const { m, s } of parts) for (let i = 0; i < 8; i++) box.expandByPoint(v.set(i & 1 ? s.half[0] : -s.half[0], i & 2 ? s.half[1] : -s.half[1], i & 4 ? s.half[2] : -s.half[2]).applyMatrix4(m));
  return { w, parts, box };
}
const finite = (m: THREE.Matrix4) => m.elements.every(Number.isFinite);

describe('the player seen from outside', () => {
  it('stands on the ground and is as tall as the body that collides', () => {
    const { box, parts } = draw({});
    expect(parts.length).toBeGreaterThan(40);
    expect(Math.abs(box.min.y)).toBeLessThan(0.03);
    expect(box.max.y).toBeGreaterThan(1.75);
    expect(box.max.y).toBeLessThan(1.95);
  });
  it('carries things in the right hand', () => {
    expect(draw({}).w.hand.x).toBeLessThan(-0.2); // facing +z, right is -x
    const turned = draw({}, undefined, Math.PI).w.hand;
    expect(turned.x).toBeGreaterThan(0.2);
  });
  it('has the left hand on the other side, and only swings the arm that is at work', () => {
    const { hand, left } = draw({}).w;
    expect(left.x).toBeCloseTo(-hand.x, 3);
    expect([left.y - hand.y, left.z - hand.z].every((d) => Math.abs(d) < 0.02)).toBe(true);
    const rest = draw({ item: 'iron_pick', aside: 'torch' }).w, dig = draw({ item: 'iron_pick', aside: 'torch', swing: 0.4 }).w, put = draw({ item: 'iron_pick', aside: 'torch', swing: 0.4, swingsLeft: true }).w;
    expect(dig.hand.distanceTo(rest.hand)).toBeGreaterThan(0.2);
    expect(dig.left.distanceTo(rest.left)).toBeLessThan(0.12); // the body turns a little
    expect(put.left.distanceTo(rest.left)).toBeGreaterThan(0.2);
    expect(rest.left.y - draw({}).w.left.y).toBeGreaterThan(0.15); // the torch is held up
  });
  it('holds a shield up in front of the chest, and lets it hang beside the arm otherwise', () => {
    for (const left of [true, false]) {
      const side = left ? 1 : -1, bear = (act: Partial<Act>) => {
        const { w } = draw({ ...(left ? { item: 'iron_blade', aside: 'shield' } : { item: 'shield' }), ...act }), found: THREE.Matrix4[] = [];
        const boxes = { movers: new Movers(), add: (m: THREE.Matrix4, b: ItemBox[]) => { if (b === itemModel('shield').boxes) found.push(m.clone()); } } as unknown as BoxRenderer;
        w.carry(boxes, { movers: new Movers() } as unknown as FurRenderer, light, false);
        expect(found.length).toBe(1);
        const along = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).transformDirection(found[0]!);
        return { at: new THREE.Vector3(0.5, 0.5, 0.5).applyMatrix4(found[0]!), up: along(0, 1, 0), face: along(0, 0, 1) };
      };
      const high = bear({ draw: 1, usesLeft: left }), low = bear({});
      expect([high.face.z > 0.9, high.up.y > 0.85, high.at.z > 0.4, Math.abs(high.at.x) < 0.25, high.at.y > 1], `up ${left}`).toEqual([true, true, true, true, true]);
      expect([low.face.x * side > 0.95, low.up.y > 0.95, low.at.x * side > 0.35, low.at.y < 1, low.at.y > 0.5], `down ${left}`).toEqual([true, true, true, true, true]);
    }
  });
  it('bends down to a pet and strokes it with an empty hand', () => {
    const holds = (act: Partial<Act>) => { const { w } = draw({ item: 'iron_blade', aside: 'torch', headPitch: 0.7, ...act }); let n = 0; w.carry({ movers: new Movers(), add: () => { n++; } } as unknown as BoxRenderer, { movers: new Movers() } as unknown as FurRenderer, light, false); return { w, n }; };
    for (const left of [true, false]) {
      const rest = holds({}), at = holds({ pets: 1, usesLeft: left }), later = holds({ pets: 1, usesLeft: left, time: 0.22 }), hand = (q: typeof at) => (left ? q.w.left : q.w.hand);
      expect(rest.n - at.n, `${left}`).toBe(1);
      expect([hand(at).z > 0.55, hand(at).y > 0.55, hand(at).y < 1.15], `${left}`).toEqual([true, true, true]);
      expect(hand(at).distanceTo(hand(later))).toBeGreaterThan(0.05); // to and fro
    }
  });
  it('crouches lower and keeps its feet near the ground', () => {
    const up = draw({}).box, low = draw({ sneak: 1 }).box;
    expect(up.max.y - low.max.y).toBeGreaterThan(0.12);
    expect(low.min.y).toBeGreaterThan(-0.08);
  });
  it('wears every piece of armour', () => {
    const bare = draw({}).parts.length;
    for (const kind of ['hide', 'copper', 'iron', 'aurorite']) {
      const gear = ARMOR_KEYS.map((k) => `${kind}_${k}`);
      for (const k of gear) expect(ITEMS.has(k)).toBe(true);
      const { parts } = draw({}, gear);
      expect(parts.every((p) => finite(p.m))).toBe(true);
      gear.forEach((k, i) => { const one = gear.map((g, j) => (i === j ? g : null)); expect(draw({}, one).parts.some((p) => !draw({}).parts.some((q) => q.s.half.join() === p.s.half.join())), k).toBe(true); });
      expect(parts.length).not.toBe(bare);
    }
  });
  for (const side of ['item', 'aside'] as const) it(`holds any item close to the ${side === 'item' ? 'right' : 'left'} hand, in every pose`, () => {
    const poses: Partial<Act>[] = [{}, { swing: 0.4 }, { sneak: 1, pace: 0.4, walked: 3 }, { draw: 0.7 }, { eat: 0.3 }, { swim: 1, speed: 0.1 }, { fly: 1, speed: 0.5 }, { climb: 1, y: 3 }, { air: -0.8 }];
    for (const key of SORTS) for (const pose of poses) {
      const { w } = draw({ ...pose, [side]: key, usesLeft: side === 'aside', swingsLeft: side === 'aside' }), seen: THREE.Matrix4[] = [], away = (v: THREE.Vector3) => { expect(v.distanceTo(side === 'item' ? w.hand : w.left), key).toBeLessThan(0.75); };
      const movers = new Movers(), boxes = { movers, add: (m: THREE.Matrix4, b: ItemBox[]) => { if (b.length) seen.push(m.clone()); } } as unknown as BoxRenderer, fur = { movers, add: (m: THREE.Matrix4) => { expect(finite(m), key).toBe(true); away(new THREE.Vector3().setFromMatrixPosition(m)); } } as unknown as FurRenderer;
      w.carry(boxes, fur, light, false);
      expect(seen.length, key).toBeGreaterThan(0);
      for (const m of seen) { expect(finite(m), key).toBe(true); away(new THREE.Vector3(0.5, 0.4, 0.5).applyMatrix4(m)); }
    }
  });
});
