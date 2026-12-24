import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BODIES, drawBody } from '../src/entity/body.ts';
import { STILL } from '../src/entity/flesh.ts';
import type { MobKey } from '../src/entity/species.ts';
import { STROKE } from '../src/game/use.ts';
import type { FurRenderer, Skin } from '../src/render/fur.ts';
import { Movers } from '../src/render/movers.ts';
import { Play, Workshop } from './workshop.ts';

const Y = 11, one = (key: string, n = 1) => ({ key, n });
/** The player looks at a pet of their own. */
const meet = (kind: MobKey = 'wolf', z = -1.8) => { const w = new Play(), p = w.player, m = w.mobs.add(kind, 0.5, Y, z); w.clock = 6000; m.owner = 'fern'; m.hp = m.full; const look = () => w.face(m.body.x - 0.5, m.body.y + m.body.h * 0.6 - 0.5, m.body.z - 0.5); look(); return { w, p, m, look }; };

describe('stroking a dog or a cat', () => {
  it('takes a right click, whatever is in the hand', () => {
    for (const kind of ['wolf', 'cat'] as const) for (const held of [null, one('iron_blade'), one('oak_planks', 9), one('bow')]) {
      const { w, m } = meet(kind);
      w.hands(held, held && one('torch'));
      w.act(1, { use: true });
      expect([kind, held?.key, w.use.petting > 0, w.use.left, m.sits]).toEqual([kind, held?.key, true, !!held, false]); // the other hand does it when this one is full
      w.act(8);
      expect([m.fondled > 0, m.hp, m.sits]).toEqual([true, m.full, false]);
      w.act(STROKE * 2);
      expect([w.use.petting, w.player.inv.main]).toEqual([0, held]);
      w.act(40);
      expect(m.fondled).toBe(0);
    }
  });
  it('goes on for as long as the button is down, and builds nothing when the pet walks away', () => {
    const { w, m, look } = meet();
    w.hands(one('oak_planks', 9), null);
    for (let i = 0; i < 200; i++) { look(); w.use.usePressed ||= i === 0; w.act(1, { use: true }); w.use.usePressed = false; if (i > 10) expect([w.use.petting > 0, m.fondled > 0]).toEqual([true, true]); }
    m.body.put(0.5, Y, -9.5);
    w.player.pitch = -0.9;
    for (let i = 0; i < 30; i++) { w.use.useHeld = true; w.tick++; w.use.tick(); }
    expect([w.use.petting, w.player.inv.main]).toEqual([0, one('oak_planks', 9)]);
  });
  it('brings it closer, and it looks at whoever does it', () => {
    const { w, p, m, look } = meet('cat', -2.3);
    for (let i = 0; i < 60; i++) { look(); w.use.usePressed = i === 0; w.use.useHeld = true; w.tick++; w.mobs.tick(); w.use.tick(); }
    const d = Math.hypot(m.body.x - p.body.x, m.body.z - p.body.z);
    expect(d).toBeLessThan(1.8);
    expect(Math.cos(m.yaw - Math.atan2(p.body.x - m.body.x, p.body.z - m.body.z))).toBeGreaterThan(0.8);
  });
  it('turns it round when it was on its way to somewhere else', () => {
    for (const kind of ['wolf', 'cat'] as const) {
      const { w, p, m, look } = meet(kind);
      m.go(0.5, Y, -14.5); m.yaw = Math.PI;
      for (let i = 0; i < 60; i++) { look(); w.use.usePressed = i === 0; w.use.useHeld = true; w.tick++; w.mobs.tick(); w.use.tick(); }
      const d = Math.hypot(m.body.x - p.body.x, m.body.z - p.body.z);
      expect([kind, d < 1.8, w.use.petting > 0, Math.cos(m.yaw - Math.atan2(p.body.x - m.body.x, p.body.z - m.body.z)) > 0.8]).toEqual([kind, true, true, true]);
    }
  });
  it('leaves it to a click while sneaking to make it sit and follow', () => {
    for (const kind of ['wolf', 'cat'] as const) {
      const { w, p, m, look } = meet(kind), click = () => { look(); p.sneaking = true; w.use.usePressed = true; w.use.tick(); };
      click();
      expect([m.sits, w.use.petting]).toEqual([true, 0]);
      p.sneaking = false; look(); w.act(4, { use: true });
      expect([m.sits, w.use.petting > 0]).toEqual([true, true]); // it stays where it is
      click();
      expect([m.sits, w.use.petting]).toEqual([false, 0]);
    }
  });
  it('is said once how to do that', () => {
    const { w, look } = meet();
    for (let i = 0; i < 3; i++) { look(); w.act(1, { use: true }); w.act(40); }
    expect(w.said.filter((t) => t.includes('sit or follow')).length).toBe(1);
  });
  it('is nothing for a wild wolf, nor for one that is after somebody', () => {
    const { w, m } = meet();
    m.owner = null;
    w.act(3, { use: true });
    expect(w.use.petting).toBe(0);
    m.owner = 'fern'; m.foe = w.mobs.add('zombie', 6.5, Y, 6.5); m.anger = 300;
    w.hands(one('iron_blade'), one('shield'));
    w.act(5, { use: true });
    expect([w.use.petting, w.use.guarding > 0]).toEqual([0, true]);
  });
  it('stops for a blow, and for whatever else the hands are needed for', () => {
    const { w, m } = meet();
    w.act(4, { use: true });
    expect(w.use.petting).toBeGreaterThan(0);
    w.act(1, { dig: true });
    expect(w.use.petting).toBe(0);
    expect(m.sits).toBe(false);
  });
  it('is what a finger does as well, even one with a sword', () => {
    const { w, m } = meet();
    w.use.touch = true; w.through = (() => w.player.look()) as unknown as typeof w.through;
    w.hands(one('iron_blade'), null);
    w.use.finger = [0, 0]; w.use.tapped = true;
    w.act(8);
    expect([w.use.petting > 0, m.fondled > 0, m.hp]).toEqual([true, true, m.full]);
  });
  it('is for everybody, but only its human gives orders', () => {
    const w = new Workshop(), p = w.person(0.5, Y, 0.5), other = w.person(2.5, Y, 1.5), m = w.mobs.add('wolf', 1.5, Y, 0.5);
    other.name = 'Moss'; m.owner = 'dummy'; m.hp = m.full;
    expect([m.accepts(null, p), m.accepts(null, other)]).toEqual(['pet', 'pet']);
    p.sneaking = other.sneaking = true;
    expect([m.accepts(null, p), m.accepts(null, other)]).toEqual(['sit', 'pet']);
    m.hp = 5;
    expect(m.accepts(one('raw_beef'), p) ?? m.accepts(one('rotten_meat'), p)).toBe('heal'); // food comes first
  });
  it('works with a strange cat for those who tread softly, and one that has settled down stays there', () => {
    const w = new Workshop(), p = w.person(0.5, Y, 0.5), m = w.mobs.add('cat', 2.0, Y, 0.5);
    w.clock = 6000; p.sneaking = true;
    w.live(20);
    expect(m.offer(null, p)).toBe(true);
    w.live(5);
    expect([m.fondled > 0, m.owner, m.fear]).toEqual([true, null, 0]);
    p.sneaking = false;
    w.live(60); // and now they stamp about
    expect(m.fear > 0 || Math.hypot(m.body.x - 0.5, m.body.z - 0.5) > 4).toBe(true);
    const own = w.mobs.add('cat', 0.5, Y, 2.0);
    own.owner = 'dummy'; own.sits = true; own.resume({ ...own.save(), sits: true, wit: { lounge: 300 } });
    expect(own.offer(null, p)).toBe(true);
    expect((own.save().wit as { lounge?: number }).lounge).toBeGreaterThan(200);
  });
});

describe('the collar', () => {
  it('has the size of whoever wears it, no matter who was seen first', () => {
    const drawn = (kind: 'wolf' | 'cat') => { const list: Skin[] = [], fur = { movers: new Movers(), eye: new THREE.Vector3(), add: (_m: unknown, s: Skin) => list.push(s) } as unknown as FurRenderer; drawBody(fur, BODIES[kind], { ...STILL, tame: true, collar: 5 }, new THREE.Matrix4(), { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 }, 1, 0, 1, () => [0.05, 0.33, 0.36], {}, 1); return list; };
    for (const kind of ['wolf', 'cat', 'wolf'] as const) {
      const [own] = BODIES[kind].pieces.filter((p) => p.tag === 'collar');
      const worn = drawn(kind).filter((s) => s.layer === own!.skin.layer && s.half.join() === own!.skin.half.join());
      expect([kind, worn.length, worn[0]?.root.join() !== own!.skin.root.join()]).toEqual([kind, 1, true]); // in its colour
    }
  });
});
