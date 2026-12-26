import { describe, expect, it } from 'vitest';
import { FAR } from '../src/audio/audio.ts';
import { SOUNDS, TONGUES } from '../src/audio/voices.ts';
import { BODIES, LOOKS, poseBones, place, STILL, type BodyKey, type Motion } from '../src/entity/body.ts';
import { MISSILES } from '../src/entity/missiles.ts';
import { SPECIES, type MobKey } from '../src/entity/species.ts';
import { BARTER } from '../src/entity/wits/deep.ts';
import { ITEMS } from '../src/game/items.ts';
import { itemModel } from '../src/render/models.ts';
import * as B from '../src/world/blocks.ts';
import { Rng } from '../src/core/math.ts';
import { Basin, Workshop } from './workshop.ts';
import * as THREE from 'three';

const KINDS = Object.keys(SPECIES) as MobKey[], FURRY = KINDS.filter((k) => k in BODIES) as BodyKey[];

/** One of every block there is, each on its own, at the given places. Those that cannot stay there have fallen off again before it returns. */
const garden = (g: Workshop, place: (n: number) => readonly [number, number]) => {
  const calm = g.sim as unknown as { grow: () => void };
  calm.grow = () => {}; // nothing grows or withers meanwhile
  let n = 0;
  for (const [id, b] of B.BLOCKS.entries()) {
    if (!id || b.kind === 'fluid' || id === B.MOVING || id === B.PISTON_HEAD || id === B.BEE_NEST || id === B.HIVE) continue; // the bees that live there look after crops
    const [x, z] = place(n++), soil = id === B.WHEAT ? B.TILLED : B.KIND[id] === 4 || b.kind === 'plant' ? B.TURF : B.STONE;
    if (soil !== B.STONE) g.put(x, 10, z, soil);
    g.put(x, 11, z, id);
    if (B.TALL.has(id)) g.put(x, 12, z, id, 8);
  }
  g.run(80);
  return new Map(g.cells);
};
/** What is no longer what it was, no matter whether a door is ajar or a plate is pressed. */
const altered = (g: Workshop, before: ReadonlyMap<string, number>) => [...g.cells].filter(([k, v]) => ((before.get(k) ?? 0) & 255) !== (v & 255)).map(([k, v]) => `${B.BLOCKS[(before.get(k) ?? 0) & 255]!.key} at ${k} is ${B.BLOCKS[v & 255]!.key}`);

describe('every creature', () => {
  it('can be drawn in any pose', () => {
    const out = Array.from({ length: 64 }, () => new THREE.Matrix4()), root = new THREE.Matrix4(), r = new Rng(5);
    for (const kind of FURRY) for (const body of [BODIES[kind], ...(LOOKS[kind] ?? [])]) {
      expect(body.bones.length, kind).toBeLessThanOrEqual(56);
      for (const [i, b] of body.bones.entries()) expect(b.parent, `${kind} bone ${i}`).toBeLessThan(i);
      for (const p of body.pieces) { expect(p.bone, kind).toBeLessThan(body.bones.length); for (const v of [...p.at, ...(p.tilt ?? []), ...p.skin.half, ...p.skin.root, ...p.skin.tip]) expect(Number.isFinite(v), kind).toBe(true); }
      for (let i = 0; i < 40; i++) {
        const m: Motion = { ...STILL, falls: [0, 0.5, 0.25, 0.75], stride: r.range(-3, 50), gait: r.next(), veer: r.range(-9, 9), side: r.range(-6, 6), aloft: r.next(), rise: r.range(-0.4, 0.4), tilt: r.range(-1.2, 1.2), time: r.range(0, 900), headYaw: r.range(-1.1, 1.1), headPitch: r.range(-0.6, 0.7), graze: r.next(), strike: r.chance(0.5) ? r.next() : 0, air: r.range(-1, 0.5), swell: r.next(), seed: r.next(), ire: r.next(), sit: r.next(), beg: r.next(), mood: r.next(), held: r.chance(0.5), mad: r.chance(0.5), saddled: r.chance(0.5) };
        poseBones(body.bones, root, out, (set) => body.pose(m, (b, ...v) => { for (const x of v) if (x !== undefined && !Number.isFinite(x)) throw new Error(`${kind}: bone ${b} gets ${v}`); set(b, ...v); }));
        for (let k = 0; k < body.bones.length; k++) for (const e of out[k]!.elements) if (!Number.isFinite(e)) throw new Error(`${kind}: bone ${k} is nowhere`);
      }
    }
  });
  it('is about as tall and as wide as it says', () => {
    const out = Array.from({ length: 64 }, () => new THREE.Matrix4()), root = new THREE.Matrix4(), v = new THREE.Vector3(), odd: string[] = [];
    for (const kind of FURRY) {
      const s = SPECIES[kind], body = LOOKS[kind]?.[(s.sizes?.length ?? 1) - 1] ?? BODIES[kind];
      poseBones(body.bones, root, out, (set) => body.pose(STILL, set));
      let top = -9, low = 9, wide = 0;
      for (const p of body.pieces) if (!p.tag) { const m = place(p, out), h = p.skin.half; for (let i = 0; i < 8; i++) { v.set(i & 1 ? h[0] : -h[0], i & 2 ? h[1] : -h[1], i & 4 ? h[2] : -h[2]).applyMatrix4(m); top = Math.max(top, v.y); low = Math.min(low, v.y); wide = Math.max(wide, Math.abs(v.x)); } }
      const k = s.scale ?? 1; top *= k; low *= k; wide *= k; // drawn that much larger than it was built
      if (top > s.h * 1.35 + 0.15 || top < s.h * 0.72 - 0.08) odd.push(`${kind} is ${top.toFixed(2)} tall instead of ${s.h}`);
      if (!s.flies && !s.swims && kind !== 'limpet' && (low < -0.16 || low > 0.15)) odd.push(`${kind} stands at ${low.toFixed(2)}`);
      if (wide > s.w * 1.6 + 0.35 && kind !== 'dragon') odd.push( // whose wings, neck and tail have boxes of their own
        `${kind} is ${(wide * 2).toFixed(2)} wide instead of ${s.w}`);
    }
    expect(odd).toEqual([]);
  });
  it('has a voice, an egg with a picture, and leaves behind only things that exist', () => {
    const r = new Rng(3), g = new Workshop();
    for (const kind of KINDS) {
      const s = SPECIES[kind];
      expect([...TONGUES, 'drumlin', 'shagbrow', 'lopkin', 'cindertail', 'cragling', 'puffcap', 'wolf', 'pig', 'horse', 'hen', 'bee'], 'voices').toContain(kind);
      expect(s.egg, `egg of ${kind}`).toHaveLength(2);
      expect(ITEMS.has(`egg_${kind}`), kind).toBe(true);
      expect(itemModel(`egg_${kind}`).boxes.length).toBeGreaterThan(3);
      const m = g.mobs.add(kind, 0.5, 11, 0.5);
      for (let i = 0; i < 60; i++) { m.coat = i % (s.sizes?.length ?? 4); for (const [key, n] of s.drops(m, r)) { expect(ITEMS.has(key), `${kind} leaves ${key}`).toBe(true); expect(Number.isInteger(n) && n >= 0, `${kind}: ${n} ${key}`).toBe(true); } }
      if (s.tack) expect(ITEMS.has(s.tack)).toBe(true);
      for (const k of s.likes) expect(ITEMS.has(k), `${kind} likes ${k}`).toBe(true);
    }
    for (const [, key, least, most] of BARTER) { expect(ITEMS.has(key), key).toBe(true); expect(least).toBeLessThanOrEqual(most); expect(most).toBeLessThanOrEqual(ITEMS.get(key)!.stack); }
    expect(Object.keys(FAR).filter((k) => !(k in SOUNDS))).toEqual([]);
  });
  it.each(KINDS)('%s lives, fights and dies without touching a single block', (kind) => {
    const g = new Workshop(), p = g.person(4.5, 11, 0.5), known = new Set(Object.keys(SOUNDS));
    // something of everything around it
    for (const [i, id] of [B.OAK_LOG, B.PANE, B.GLASS, B.CAMPFIRE, B.BLAST_KEG, B.TORCH, B.DOOR, B.WHEAT, B.TALLGRASS, B.SNOW_LAYER].entries()) if (id !== undefined) g.put(-3 + (i % 5), 11, -4 - Math.floor(i / 5) * 2, id);
    for (let x = -8; x < -3; x++) for (let z = 3; z < 8; z++) g.put(x, 10, z, x % 2 ? B.MAGMA : B.WATER);
    g.clock = 18000; g.live(1);
    const before = new Map(g.cells), graze = kind === 'drumlin' || kind === 'shagbrow';
    const m = g.mobs.add(kind, 0.5, 11, 0.5);
    if (m.wit) m.wit.stays = true;
    g.heard.length = 0;
    for (let i = 0; i < 1500 && !m.dead && !m.lost; i++) {
      if (i === 300) m.hurt(1, p, [p.body.x, p.body.z], 0.4);
      if (i % 200 === 199) { p.body.put(g.rng.range(-6, 6), 11, g.rng.range(-3, 6)); p.gaze = [g.rng.range(-1, 1), 0, g.rng.range(-1, 1)]; }
      g.live(1);
      const b = m.body;
      for (const v of [b.x, b.y, b.z, b.vx, b.vy, b.vz, m.yaw, m.hp, m.swell, m.graze, m.stride, m.gait, m.tilt]) if (!Number.isFinite(v)) throw new Error(`${kind} is nowhere after ${i} ticks`);
      if (Math.hypot(b.x, b.z) > 60) b.put(0.5, 12, 0.5);
    }
    if (!m.dead && !m.lost) { for (let i = 0; i < 9 && !m.dead; i++) { m.hurtTime = 0; m.hp = Math.min(m.hp, 1); m.hurt(1000, null, null, 0, { kind: 'bare' }); } g.live(30); }
    const changed = [...g.cells].filter(([k, v]) => before.get(k) !== v && !(graze && k.split(',')[1] === '10'));
    expect(changed, `${kind} changed ${changed.length} blocks`).toEqual([]);
    expect([...new Set(g.heard)].filter((s) => !s.includes(' ') && !known.has(s)), 'sounds nobody has made').toEqual([]);
  });
  it.each(KINDS)('%s leaves every kind of block there is where it stands', (kind) => {
    // rows of them around somebody who has to be reached
    const g = new Workshop(), before = garden(g, (n) => { const k = n + (n >= 84 ? 3 : 0); return [(k % 13) * 3 - 18, Math.floor(k / 13) * 3 - 18]; }), p = g.person(1.5, 11, 1.5), graze = kind === 'drumlin' || kind === 'shagbrow';
    expect(before.size).toBeGreaterThan(150);
    const two = [g.mobs.add(kind, 7.5, 11, 1.5), g.mobs.add(kind, -7.5, 11, -4.5)];
    for (const m of two) if (m.wit) m.wit.stays = true;
    for (const [when, clock] of [18000, 6000].entries()) {
      g.clock = clock;
      for (let i = 0; i < 300; i++) {
        if (i % 100 === 20) for (const m of two) { m.hurtTime = 0; if (!m.dead) { m.hp = m.full; m.hurt(1, p, [p.body.x, p.body.z], 0.3); } }
        if (i === 150) p.body.put(when ? -4.5 : 7.5, 11, when ? 7.5 : -1.5);
        g.live(1);
      }
    }
    expect(altered(g, before).filter((s) => !(graze && /^(tallgrass|turf) /.test(s)))).toEqual([]);
  });
  it('that means harm gets at somebody nearby, on level ground, on a ledge and up some stairs', () => {
    for (const kind of KINDS) {
      const s = SPECIES[kind];
      if (!s.hostile) continue;
      for (const high of s.swims ? [-1] : [0, 1, 3]) {
        const wet = high < 0, g = wet ? new Workshop(10, B.STONE, new Basin(12, 40)) : new Workshop(10), y = wet ? 58 : 11 + high, p = g.person(0.5, y, 0.5);
        (g.mobs.comers as unknown as { tick: unknown }).tick = () => {};
        g.clock = 18000; g.dim = 11;
        p.gaze = [0, 1, 0]; // one of them does not move while somebody looks at it
        for (let x = -3; high > 0 && x < 6; x++) for (let z = -3; z < 4; z++) for (let k = 0; k < Math.min(high, 6 - x); k++) g.put(x, 11 + k, z, B.STONE);
        const sizes = 'sizes' in s ? (s.sizes as readonly number[]).length : 0, m = g.mobs.add(kind, 9.5, wet ? 57 : s.flies ? 17 : 11, 0.5, false, sizes ? sizes - 1 : undefined), harm = () => p.hurts.length + p.doses.length;
        if (m.wit) m.wit.stays = true;
        for (let i = 0; i < 2400 && !harm(); i++) { p.body.put(0.5, y, 0.5); if (wet) p.body.wet = 1.8; g.live(1); }
        expect([kind, high, harm() > 0]).toEqual([kind, high, true]);
      }
    }
  });
  it('leaves the grass where it is, except for the two that have always eaten it', () => {
    const eaten: string[] = [];
    for (const kind of KINDS) {
      const g = new Workshop(10, B.TURF);
      for (let x = -9; x <= 9; x++) for (let z = -9; z <= 9; z++) g.put(x, 11, z, B.TALLGRASS);
      const before = new Map(g.cells);
      g.person(0.5, 11, 9.5).creative = true;
      for (let i = 0; i < 6; i++) { const m = g.mobs.add(kind, i * 1.5 - 4, 11, 0.5); if (m.wit) m.wit.stays = true; }
      g.live(160, (i) => { if (i % 50 === 0) for (const m of g.mobs.list) (m as unknown as { grazing: number }).grazing = 40; });
      if (altered(g, before).length) eaten.push(kind);
    }
    expect(eaten.sort()).toEqual(['drumlin', 'shagbrow']);
  });
  it('shoots, spits and throws nothing that breaks, lights or moves a block', () => {
    const g = new Workshop(), before = garden(g, (n) => [(n % 13) * 4, Math.floor(n / 13) * 4]), by = g.mobs.add('skeleton', -20.5, 11, -20.5), lit = () => g.things.falling.length;
    by.tick = () => {};
    let n = 0;
    for (const kind of MISSILES) {
      for (const [k, v] of before) {
        const [x, y, z] = k.split(',').map(Number) as [number, number, number];
        if (y !== 11 || !v) continue;
        n++;
        for (const h of [0.06, 0.3, 0.7]) g.things.shoot({ kind, x: x - 1.5, y: 11 + h, z: z + 0.5, vx: 0.9, vy: 0, vz: 0, by, damage: 6, keep: false, fire: 100, blast: 3, push: 1, ...(kind === 'flask' ? { item: 'flask_harm' } : {}) });
      }
      g.run(30);
      expect([kind, altered(g, before), lit()]).toEqual([kind, [], 0]);
      g.things.shots.length = 0;
    }
    expect(n).toBeGreaterThan(2000);
    // and neither do blasts of theirs
    for (let x = 0; x < 50; x += 5) for (let z = 0; z < 50; z += 5) g.burst(x, 11.5, z, 7, 'a fireball', by);
    g.run(60);
    expect([altered(g, before), lit()]).toEqual([[], 0]);
  });
});
