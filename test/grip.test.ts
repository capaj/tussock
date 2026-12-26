import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { carry } from '../src/entity/grip.ts';
import { still, Wanderer, type Act } from '../src/entity/wanderer.ts';
import { ITEMS } from '../src/game/items.ts';
import type { BoxRenderer } from '../src/render/boxes.ts';
import type { FurRenderer } from '../src/render/fur.ts';
import { Hand, type HandState } from '../src/render/hand.ts';
import { itemModel, type ItemBox } from '../src/render/models.ts';
import { Movers } from '../src/render/movers.ts';

const light = { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 }, V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const rest: HandState = { item: null, runed: false, swing: 0, pace: 0, walked: 0, eat: -1, draw: -1, guard: false, pet: -1, away: false, turnX: 0, turnY: 0, lift: 0, light };
interface Held { m: THREE.Matrix4; boxes: ItemBox[] }
const point = (h: Held, x: number, y: number, z: number) => V(x / 16, y / 16, z / 16).applyMatrix4(h.m), along = (h: Held, x: number, y: number, z: number) => V(x, y, z).transformDirection(h.m);
/** What the player sees of one hand: everything it holds, and the arm last. */
function sees(left: boolean, h: Partial<HandState>, aspect = 16 / 9) {
  const hand = new Hand(left), held: Held[] = [], fur = { hold: () => {} } as unknown as FurRenderer, boxes = { hold: (m: THREE.Matrix4, b: ItemBox[]) => { held.push({ m: m.clone(), boxes: b }); } } as unknown as BoxRenderer;
  for (let i = 0; i < 30; i++) { held.length = 0; hand.update(0.1, { ...rest, ...h }, boxes, fur, aspect); }
  return { things: held.slice(0, -1), arm: held.at(-1)! };
}
/** What a tool works with, as a direction of its model: an edge, a point, or the flat of a shovel. */
const EDGE: Record<string, readonly [number, number, number]> = { axe: [1, 0, 0], pick: [1, 0, 0], blade: [1, 0, 0], hoe: [-1, 0, 0], shovel: [0, 0, 1] };
const tools = [...ITEMS.values()].flatMap((d) => (d.tool && d.tool.kind in EDGE && d.key !== 'harpoon' ? [{ key: d.key, edge: EDGE[d.tool.kind]! }] : [])), sides = [false, true];

describe('how tools and weapons are held', () => {
  it('knows them all', () => { expect(tools.length).toBe(35); });
  it('leads with the edge, in either hand and in a window of any shape', () => {
    for (const left of sides) for (const aspect of [16 / 9, 0.95, 0.46]) for (const { key, edge } of tools) {
      const { things: [tool] } = sees(left, { item: key }, aspect), e = along(tool!, ...edge), up = along(tool!, 0, 1, 0), at = `${key} ${left ? 'left' : 'right'} ${aspect}`;
      expect(e.z, at).toBeLessThan(edge[2] ? -0.6 : -0.75); // ahead
      expect(e.x * (left ? 1 : -1), at).toBeGreaterThan(edge[2] ? -0.2 : 0.05); // and inwards, to what the player looks at
      expect(up.y, at).toBeGreaterThan(0.8);
      expect(up.z, at).toBeLessThan(-0.1);
    }
  });
  it('closes the fist around the handle, with the thumb on the side of the head', () => {
    for (const left of sides) for (const key of [...tools.map((d) => d.key), 'harpoon', 'rod', 'stick', 'bone', 'bow', 'torch']) {
      const { things: [tool], arm } = sees(left, { item: key }), low = point(tool!, 8, 0, 8), up = along(tool!, 0, 1, 0), fist = V(0, 0, 0).applyMatrix4(arm.m), off = fist.clone().sub(low);
      expect(off.addScaledVector(up, -off.dot(up)).length(), key).toBeLessThan(0.01); // it goes through the middle of the fist
      expect(along(arm, left ? 1 : -1, 0, 0).dot(up), key).toBeGreaterThan(0.75); // along the knuckles
      expect(Math.abs(along(arm, 0, 0, 1).dot(up)), key).toBeLessThan(0.05); // and never out of the back of the hand
    }
  });
  it('holds in the left hand what a mirror would show in the right one, and as high', () => {
    for (const key of ['iron_axe', 'iron_hoe', 'shield', 'torch', 'bow']) {
      const [r, l] = sides.map((left) => sees(left, { item: key }).arm), a = V(0, 0, 0).applyMatrix4(r!.m), b = V(0, 0, 0).applyMatrix4(l!.m);
      expect([b.x, b.y, b.z].map((v) => +v.toFixed(4)), key).toEqual([-a.x, a.y, a.z].map((v) => +v.toFixed(4)));
      expect(b.y, key).toBeGreaterThan(-0.35); // that is within the picture
    }
  });
  it('strikes forward without lifting the elbow into the picture', () => {
    for (const left of sides) for (const key of ['iron_axe', 'iron_blade', 'torch', 'shield']) for (let swing = 0.05; swing < 1; swing += 0.1) {
      const { things: [tool], arm } = sees(left, { item: key, swing });
      expect(along(arm, 0, 1, 0).y, `${key} ${swing}`).toBeGreaterThan(0);
      if (key.startsWith('iron')) expect(along(tool!, 0, 1, 0).z, `${key} ${swing}`).toBeLessThan(along(sees(left, { item: key }).things[0]!, 0, 1, 0).z);
    }
  });
  it('keeps an angle between the handle and the arm in a blow', () => {
    for (const { key } of tools) for (let swing = 0; swing < 1; swing += 0.05) { const { things: [tool], arm } = sees(false, { item: key, swing }); expect(along(tool!, 0, 1, 0).angleTo(along(arm, 0, 1, 0)), `${key} ${swing}`).toBeGreaterThan(0.42); }
  });
  /** How high in the picture the topmost corner is, -1 at the bottom to 1 at the top. */
  const top = (h: Held) => Math.max(...h.boxes.flatMap((b) => [b.from, b.to].flatMap(([x]) => [b.from[1], b.to[1]].flatMap((y) => [b.from[2], b.to[2]].map((z) => { const p = point(h, x, y, z); return p.y / -p.z / Math.tan((58 * Math.PI) / 360); })))));
  it('goes out of the picture before another thing comes', () => {
    for (const left of sides) for (const key of [...tools.map((d) => d.key), 'harpoon', 'rod', 'stick', 'torch']) expect(top(sees(left, { item: key, away: true }).things[0]!), key).toBeLessThan(-1);
  });
  it('looks over the rim of a raised shield, which stays clear of the weapon beside it', () => {
    for (const aspect of [16 / 9, 0.95]) {
      const { things: [shield] } = sees(true, { item: 'shield', guard: true }, aspect), { things: [blade] } = sees(false, { item: 'iron_blade' }, aspect), edge = Math.max(...[1.6, 14.4].map((x) => point(shield!, x, 12, 8).x));
      expect(top(shield!), `${aspect}`).toBeLessThan(-0.06);
      expect(Math.min(...[4.4, 11.6].map((x) => point(blade!, x, 3, 8).x)), `${aspect}`).toBeGreaterThan(edge);
    }
  });
  it('lays the arrow on the string and points it ahead', () => {
    for (const left of sides) for (const aspect of [16 / 9, 0.95, 0.46]) for (const draw of [0.3, 0.99]) {
      const { things: [bow, arrow] } = sees(left, { item: 'bow', draw }, aspect), string = bow!.boxes.at(-1)!, nock = point(arrow!, 8, 0, 8), flies = along(arrow!, 0, 1, 0);
      const ends = [-1, 1].map((s) => { const half = (string.to[1] - string.from[1]) / 2, a = string.rot![2]; return point(bow!, (string.from[0] + string.to[0]) / 2 - Math.sin(a) * half * s, (string.from[1] + string.to[1]) / 2 + Math.cos(a) * half * s, 8); });
      expect(Math.min(...ends.map((p) => p.distanceTo(nock))), `${draw}`).toBeLessThan(0.02);
      expect(flies.z).toBeLessThan(-0.98);
      expect(nock.x * (left ? -1 : 1), `${aspect}`).toBeGreaterThan(0); // beside what the player aims at
    }
  });
  it('looks the same from outside', () => {
    const holds = (act: Partial<Act>, key: string) => {
      const who = new Wanderer(), found: Held[] = [];
      who.pose(0, 0, 0, 0, 0, { ...still(), ...act });
      carry(who, { movers: new Movers(), add: (m: THREE.Matrix4, boxes: ItemBox[]) => { if (boxes === itemModel(key).boxes) found.push({ m: m.clone(), boxes }); } } as unknown as BoxRenderer, { movers: new Movers() } as unknown as FurRenderer, light, false);
      expect(found.length, key).toBe(1);
      return found[0]!;
    };
    for (const { key, edge } of tools) for (const left of sides) {
      const tool = holds(left ? { aside: key } : { item: key }, key), e = along(tool, ...edge);
      expect([along(tool, 0, 1, 0).z > 0.6, Math.abs(e.x) < 0.1, edge[2] ? Math.abs(e.y) > 0.5 : e.y < -0.5], `${key} ${left ? 'left' : 'right'}`).toEqual([true, true, true]); // the head ahead, the edge down
    }
  });
});
