import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { crest } from '../src/entity/bodies/giants.ts';
import { BODIES, place, poseBones } from '../src/entity/body.ts';
import { STILL, type Motion } from '../src/entity/flesh.ts';
import type { Mob } from '../src/entity/mobs.ts';
import { SPECIES } from '../src/entity/species.ts';
import { Dragon, King } from '../src/entity/wits/giants.ts';
import type { Limb } from '../src/entity/wit.ts';
import { WINGS, hangs, roasts } from '../src/game/items.ts';
import { pos } from '../src/game/places.ts';
import * as B from '../src/world/blocks.ts';
import { Biome, Terrain, type Column } from '../src/world/gen/terrain.ts';
import { chunkKey } from '../src/world/world.ts';
import { Play, Workshop, type Dummy, type Land } from './workshop.ts';

const Y = 11;
/** Nobody comes by who was not asked to. */
const still = <T extends Workshop>(g: T) => { (g.mobs.comers as unknown as { tick: unknown }).tick = () => {}; g.clock = 6000; return g; };
/** Notes every block that changes while it is the creatures' turn, and that of whatever they have thrown. */
const guard = (g: Workshop) => {
  const touched: string[] = [], set = g.world.set.bind(g.world);
  let theirs = false;
  (g.world as unknown as { set: unknown }).set = (x: number, y: number, z: number, v: number) => { if (theirs) touched.push(`${B.BLOCKS[g.id(x, y, z)]!.key} to ${B.BLOCKS[v & 255]!.key}`); return set(x, y, z, v); };
  for (const part of [g.mobs, g.things, g.sim]) { const turn = part.tick.bind(part); part.tick = () => { theirs = true; turn(); theirs = false; }; }
  return touched;
};
const dropped = (g: Workshop, key: string) => g.things.drops.filter((d) => d.s.key === key).reduce((n, d) => n + d.s.n, 0);
const stay = (p: Dummy) => { const { x, y, z } = p.body; return () => { p.body.put(x, y, z); }; };

// ------------------------------------------------------------------ a mountain of its own

const TOP = 160, X = 256, Z = 256;
interface Hill { x: number; z: number; h: number }
/** Meadows all around, and a round mountain or two. */
const range = (hills: readonly Hill[]) => {
  const high = (x: number, z: number) => hills.reduce((h, q) => { const d = Math.max(0, Math.hypot(x - q.x, z - q.z) - 5); return Math.max(h, Math.floor(q.h - d * 1.1)); }, 66);
  const terrain = { sample: (x: number, z: number, c: Column) => { c.h = high(x, z); c.biome = c.h > 90 ? Biome.Alpine : Biome.Meadow; return c; } };
  const land = { get: (x: number, y: number, z: number) => (y <= high(x, z) ? B.STONE : 0), chunk: () => undefined, biomeAt: (x: number, z: number) => (high(x, z) > 90 ? Biome.Alpine : Biome.Meadow), topSolid: (x: number, z: number) => { let y = high(x, z); while (y > 0 && !B.SOLID[g.get(x, y, z) & 255]) y--; while (B.SOLID[g.get(x, y + 1, z) & 255]) y++; return y; } } as unknown as Land;
  const g = still(new Workshop(10, B.STONE, land));
  (g.world as unknown as { terrain: unknown }).terrain = terrain;
  return g;
};
/** Somebody on the ground, so far from the summit. */
const at = (g: Workshop, off: number, angle = 0): Dummy => { const x = X + Math.sin(angle) * off, z = Z + Math.cos(angle) * off, p = g.person(x, 0, z); p.body.y = g.world.topSolid(Math.floor(x), Math.floor(z)) + 1; return p; };
const seek = (g: Workshop, p: Dummy, n = 40) => { for (let i = 0; i < n; i++) g.mobs.giants.near(p); return g.mobs.list.filter((m) => m.kind === 'dragon'); };
const mind = (m: Mob) => m.wit as Dragon;
/** A mountain with its dragon, and somebody next to it. */
const lair = (off = 120) => { const g = range([{ x: X, z: Z, h: TOP }]), p = at(g, off), [m] = seek(g, p); return { g, p, m: m!, w: mind(m!), touched: guard(g) }; };
/** Lets it come down on its ledge. */
const perch = (g: Workshop, m: Mob) => { const w = mind(m); for (let i = 0; i < 4000 && !(w.perched && m.motion(1, 0).sit > 0.95); i++) { if (w.mode === 'round') (w as unknown as { left: number }).left = 0; g.live(1); } expect(w.perched).toBe(true); };
const sleep = (g: Workshop, m: Mob) => { g.clock = 15000; for (let i = 0; i < 5000 && !(mind(m).asleep && m.graze > 0.95); i++) g.live(1); expect(mind(m).asleep).toBe(true); };
/** Puts somebody so that they look straight at a part of it from a few metres away. */
const face = (p: Dummy, q: Limb, dx: number, dz: number) => { const y = q.y + q.h / 2; p.body.put(q.x + dx, y - 1.62, q.z + dz); const l = Math.hypot(dx, dz); p.gaze = [-dx / l, 0, -dz / l]; };

describe('homes of dragons', () => {
  it('are the highest places far and wide, the same in whatever order one asks', () => {
    for (const seed of [7, 12345, 99]) {
      const there = new Terrain(seed), one = range([]), two = range([]), all: { key: string; x: number; y: number; z: number }[] = [];
      for (const g of [one, two]) (g.world as unknown as { terrain: Terrain }).terrain = there;
      for (let j = -8; j < 8; j++) for (let i = -8; i < 8; i++) { const e = one.mobs.giants.eyrie(i, j); if (e) all.push(e); }
      expect(all.length).toBeGreaterThan(5);
      for (const e of all) { expect(e.y).toBeGreaterThanOrEqual(140); for (const q of all) if (q !== e) expect(Math.hypot(q.x - e.x, q.z - e.z)).toBeGreaterThan(400); }
      for (const e of [...all].reverse()) { const [i, j] = e.key.split(',').map(Number) as [number, number]; expect(two.mobs.giants.eyrie(i, j)).toEqual(e); }
    }
  });
  it('are only where there is a high summit, and of two that are close only the higher one', () => {
    const g = range([{ x: X, z: Z, h: TOP }]), G = g.mobs.giants, e = G.eyrie(0, 0)!;
    expect([Math.hypot(e.x - X, e.z - Z) < 8, e.y]).toEqual([true, TOP + 1]);
    expect([G.eyrie(1, 0), G.eyrie(3, 3)]).toEqual([null, null]);
    expect(range([{ x: X, z: Z, h: 130 }]).mobs.giants.eyrie(0, 0)).toBeNull();
    const twins = range([{ x: 480, z: Z, h: TOP }, { x: 640, z: Z, h: TOP + 10 }]).mobs.giants;
    expect([twins.eyrie(0, 0), twins.eyrie(1, 0)?.y]).toEqual([null, TOP + 11]);
    const alike = range([{ x: 480, z: Z, h: TOP }, { x: 640, z: Z, h: TOP }]).mobs.giants;
    expect([alike.eyrie(0, 0), alike.eyrie(1, 0)].filter(Boolean)).toHaveLength(1);
  });
  it('have one dragon each, and only when somebody is close enough to see it', () => {
    const g = range([{ x: X, z: Z, h: TOP }]), far = at(g, 300);
    expect(seek(g, far)).toHaveLength(0);
    const p = at(g, 200);
    p.body.y = 30;
    expect(seek(g, p)).toHaveLength(0); // from down there one does not see the sky
    p.body.y = 67;
    const [m] = seek(g, p);
    expect(seek(g, p)).toEqual([m]);
    expect(seek(g, far)).toEqual([m]);
    expect(Math.hypot(m!.body.x - p.body.x, m!.body.z - p.body.z)).toBeGreaterThan(200); // comes from behind the mountain
  });
  it('look the same in peaceful worlds', () => { const g = range([{ x: X, z: Z, h: TOP }]); g.peaceful = true; expect(seek(g, at(g, 100))).toHaveLength(1); });
  it('are left to people who have built there first', () => {
    const g = range([{ x: X, z: Z, h: TOP }]), { edits } = g.world, p = at(g, 100);
    edits.set(chunkKey((X >> 5) + 1, Z >> 5), new Map(Array.from({ length: 41 }, (_, i) => [i, B.OAK_PLANKS] as const)));
    expect(seek(g, p)).toHaveLength(0);
    edits.clear();
    edits.set(chunkKey((X >> 5) + 1, Z >> 5), new Map(Array.from({ length: 12 }, (_, i) => [i, B.OAK_PLANKS] as const))); // a mast is no house
    expect(seek(g, p)).toHaveLength(1);
  });
  it('stay with a dragon that has met people before, whatever they build', () => {
    const { g, p, m } = lair(150);
    m.hp = 120;
    g.live(45);
    g.world.edits.set(chunkKey(X >> 5, Z >> 5), new Map(Array.from({ length: 99 }, (_, i) => [i, B.TORCH] as const)));
    m.lost = true;
    g.live(1);
    const [again] = seek(g, p);
    expect([again === m, again!.hp >= 120, again!.hp < 125]).toEqual([false, true, true]);
  });
});

describe('the dragon', () => {
  it('goes round its summit without ever flying into the mountain', () => {
    const { g, m, w, touched } = lair(230), b = m.body, said = new Set<string>();
    let low = Infinity, wide = 0, turn = 0;
    for (let i = 0; i < 4000; i++) {
      const a = m.yaw;
      g.live(1);
      said.add(w.mode);
      turn = Math.max(turn, Math.abs(m.yaw - a));
      if (w.mode === 'round') { low = Math.min(low, b.y - TOP - 1); wide = Math.max(wide, Math.hypot(b.x - X, b.z - Z)); }
      expect(b.y).toBeGreaterThan(g.world.topSolid(Math.floor(b.x), Math.floor(b.z)) + 0.9);
    }
    expect([...said].sort()).toEqual(['leave', 'near', 'perch', 'round']); // now and then it rests
    expect([low > 3, wide < 55, turn < 0.09]).toEqual([true, true, true]);
    expect(touched).toEqual([]);
  });
  it('minds nobody at the foot of its mountain', () => {
    const { g, p, m } = lair(90), keep = stay(p);
    g.live(2500, keep);
    expect([p.hurts, p.told, m.foe]).toEqual([[], [], null]);
  });
  it('warns whoever comes up to it, and only then drives them away', () => {
    const { g, p, m, touched } = lair(150);
    g.live(20);
    p.body.put(X + 14.5, g.world.topSolid(X + 14, Z) + 1, Z + 0.5);
    const keep = stay(p);
    let warned = -1, hurt = -1;
    for (let i = 0; i < 6000 && hurt < 0; i++) { g.live(1, keep); if (warned < 0 && p.told.length) warned = i; if (p.hurts.length) hurt = i; }
    expect(p.told[0]).toContain('has seen you');
    expect([warned >= 0 && warned < 20, hurt - warned > 100]).toEqual([true, true]);
    expect(touched).toEqual([]);
    // it gives up when they go
    p.body.put(X + 140, 67, Z);
    g.live(60, stay(p));
    expect([m.foe, m.mad]).toEqual([null, false]);
  });
  it('leaves those alone who have everything, and everybody in peaceful worlds', () => {
    for (const how of ['creative', 'peaceful'] as const) {
      const { g, p, m } = lair(100);
      if (how === 'creative') p.creative = true; else g.peaceful = true;
      p.body.put(X + 12.5, g.world.topSolid(X + 12, Z) + 1, Z + 0.5);
      g.live(900, stay(p));
      m.hurt(3, p, null, 0);
      g.live(300, stay(p));
      expect([p.hurts, m.foe]).toEqual([[], null]);
    }
  });
  it('strikes with wings, breath and teeth', () => {
    const { g, p, m, w, touched } = lair(100);
    p.body.put(X + 9.5, g.world.topSolid(X + 9, Z) + 1, Z + 0.5);
    const keep = stay(p), modes = new Set<string>(), by = new Map<string, number>();
    m.hurt(1, p, null, 0);
    let balls = 0, clouds = 0;
    g.live(9000, () => { keep(); modes.add(w.mode); balls = Math.max(balls, g.things.shots.filter((a) => a.kind === 'breath').length); clouds = Math.max(clouds, g.mobs.giants.clouds.length); if (m.hp < 150) m.hp = 200; });
    for (const [n, what] of p.hurts) by.set(what, Math.max(by.get(what) ?? 0, n));
    expect([...modes].sort()).toEqual(['away', 'leave', 'near', 'perch', 'round', 'rush', 'spit']);
    expect([balls > 0, clouds > 0]).toEqual([true, true]);
    expect(by.get('the breath of a dragon')).toBe(3);
    expect(by.get('a dragon')).toBeGreaterThanOrEqual(5);
    expect(touched).toEqual([]);
  });
  it('sleeps on its ledge at night, and wakes when somebody comes close, unless they tread lightly', () => {
    const { g, p, m, w } = lair(100);
    sleep(g, m);
    const { x, z } = m.body, near = (d: number) => { p.body.put(x + d, g.world.topSolid(Math.floor(x + d), Math.floor(z)) + 1, z); };
    expect([m.motion(1, 0).shut, m.body.onGround, w.hushed]).toEqual([true, true, true]);
    p.sneaking = true;
    near(8);
    g.live(200, stay(p));
    expect(w.asleep).toBe(true);
    p.sneaking = false;
    g.live(60, stay(p));
    expect([w.asleep, p.told.length, m.motion(1, 0).shut]).toEqual([false, 1, false]);
  });
  it('does not finish its rest when somebody has come to fight, but breathes at them', () => {
    const g = range([{ x: X - 8, z: Z, h: TOP }, { x: X, z: Z, h: TOP }, { x: X + 8, z: Z, h: TOP }]), p = at(g, 120), [m] = seek(g, p), w = mind(m!), inner = w as unknown as { left: number; gasp: number };
    perch(g, m!);
    inner.left = 900;
    const { x, z } = m!.body, spot = Array.from({ length: 64 }, (_, i) => [Math.floor(x + Math.sin(i / 10) * 9) + 0.5, Math.floor(z + Math.cos(i / 10) * 9) + 0.5] as const).find(([X, Z]) => g.world.topSolid(Math.floor(X), Math.floor(Z)) === TOP)!;
    p.body.put(spot[0], TOP + 1, spot[1]);
    m!.hurt(8, p, null, 0);
    let n = 0;
    while (!inner.gasp && n < 200) { n++; g.live(1, stay(p)); }
    expect(n).toBeLessThan(60);
    for (let i = 0; i < 90 && !g.mobs.giants.clouds.length; i++) g.live(1, stay(p));
    expect(p.hurts.filter(([, what]) => what === 'the breath of a dragon').length).toBeGreaterThan(1); // not what lies on the ground afterwards, but the jet itself
  });
  it('wakes when it is struck', () => {
    const { g, p, m, w } = lair(100);
    sleep(g, m);
    expect(m.hurt(8, p, null, 0, { kind: 'arrow' })).toBe(true);
    expect(m.foe).toBe(p);
    g.live(20);
    expect([w.asleep, m.motion(1, 0).shut]).toEqual([false, false]);
  });
  it('has a soft head, and a hide that lets little through', () => {
    const { g, p, m } = lair(100);
    perch(g, m);
    const strike = (part: number, dx: number, dz: number) => { const l = m.wit!.limbs[part]!, was = m.hp; face(p, l, dx, dz); m.hurtTime = 0; expect(m.hurt(8, p, null, 0)).toBe(true); return was - m.hp; };
    const { yaw } = m, s = Math.sin(yaw), c = Math.cos(yaw);
    expect(strike(0, s * 3, c * 3)).toBeCloseTo(8, 5); // from the front, at the head
    expect(strike(3, -s * 3, -c * 3)).toBeCloseTo(3, 5); // from behind, at the tail
    expect(m.hurt(50, null, null, 0, { kind: 'fire' })).toBe(false);
    m.dose({ effect: 'venom', level: 2, ticks: 400 }, 1, p);
    m.dose({ effect: 'slow', level: 2, ticks: 400 }, 1, p);
    expect([m.has('venom'), m.has('slow')]).toEqual([0, 0]);
  });
  it('has its head where it is drawn', () => {
    const out = Array.from({ length: 64 }, () => new THREE.Matrix4()), root = new THREE.Matrix4(), v = new THREE.Vector3(), body = BODIES.dragon!, eyes = body.pieces.filter((q) => q.tag === 'lid');
    expect(eyes.length).toBeGreaterThan(1);
    for (const o of [{}, { sit: 1 }, { sit: 1, graze: 1 }, { sit: 0.5, graze: 0.5 }, { tilt: 0.8 }, { tilt: -0.6, headYaw: 0.9 }, { sit: 1, headYaw: -1, headPitch: 0.5 }, { headPitch: -0.5 }, { sit: 1, swell: 1 }, { veer: 0.6 }, { veer: -1.2, tilt: 0.5 }] as Partial<Motion>[]) {
      const m: Motion = { ...STILL, ...o }, mid = new THREE.Vector3();
      poseBones(body.bones, root, out, (set) => body.pose(m, set));
      for (const q of eyes) mid.add(v.setFromMatrixPosition(place(q, out)));
      mid.multiplyScalar(1 / eyes.length);
      const [l, u, f] = crest(m);
      expect([o, Math.hypot(mid.x - l, mid.y - u, mid.z - f) < 0.75]).toEqual([o, true]);
    }
  });
  it('can be hit wherever it is, not only in the middle', () => {
    const { g, p, m } = lair(230);
    g.live(200);
    for (const [i, l] of m.wit!.limbs.entries()) {
      const was = m.hp;
      m.hurtTime = 0;
      g.things.shoot({ kind: 'arrow', x: l.x, y: l.y + l.h / 2 + 3, z: l.z, vx: 0, vy: -2.5, vz: 0, by: p, damage: 2, keep: false });
      g.things.tick();
      expect([i, m.hp < was]).toEqual([i, true]);
    }
    expect(m.wit!.limbs.length).toBe(6);
  });
  it('lets arrows bounce off while it sits, but not in the air', () => {
    const { g, p, m } = lair(100), shoot = () => { const b = m.body; m.hurtTime = 0; g.things.shoot({ kind: 'arrow', x: b.x, y: b.y + 8, z: b.z, vx: 0, vy: -2.5, vz: 0, by: p, damage: 2, keep: false }); for (let i = 0; i < 5; i++) g.things.tick(); };
    g.live(100);
    shoot();
    expect(m.hp).toBeLessThan(200);
    m.appease();
    perch(g, m);
    m.hp = 200;
    shoot();
    expect([m.hp, g.heard.includes('clank')]).toEqual([200, true]);
  });
  it('is not bothered by its own breath, nor are animals', () => {
    const { g, p, m } = lair(60), goat = g.mobs.add('goat', p.body.x + 1, p.body.y, p.body.z), pool = () => { g.mobs.giants.cloud(p.body.x, p.body.y, p.body.z, 3, 100); };
    pool();
    g.live(100, stay(p));
    expect([p.hurts.length, goat.hp, m.hp]).toEqual([10, goat.full, 200]);
    expect(g.mobs.giants.clouds).toEqual([]);
    for (let i = 0; i < 40; i++) pool();
    expect(g.mobs.giants.clouds.length).toBeLessThan(13);
  });
  it('comes apart in light, and leaves its heart to whoever beat it', () => {
    const { g, p, m, touched } = lair(100);
    p.body.put(X + 60.5, g.world.topSolid(X + 60, Z) + 1, Z + 0.5);
    const keep = stay(p);
    g.live(50, keep);
    m.hp = 1;
    m.hurt(30, p, null, 0);
    expect(m.dead).toBe(true);
    const { y } = m.body;
    g.live(100, keep);
    expect([m.body.y > y + 2, dropped(g, 'dragon_heart'), m.motion(1, 0).fade! > 0.45]).toEqual([true, 0, true]);
    g.live(110, keep);
    expect([g.mobs.list.includes(m), dropped(g, 'dragon_heart'), dropped(g, WINGS), g.things.drops.length]).toEqual([false, 1, 1, 2]);
    for (const d of g.things.drops) expect(Math.hypot(d.m.x - p.body.x, d.m.z - p.body.z), d.s.key).toBeLessThan(1);
    expect(g.things.orbs.reduce((n, o) => n + o.n, 0) + p.learnt).toBeGreaterThan(900);
    expect(p.told.at(-1)).toContain('heart');
    expect(touched).toEqual([]);
  });
  it('leaves wings to everybody who fought it, and to nobody else', () => {
    const { g, p, m } = lair(50), [q, far, idle] = [at(g, 45, 1), at(g, 48, 2), at(g, 52, 3)], all = [p, q, far, idle];
    ['Fern', 'Moss', 'Ash', 'Elm'].forEach((name, i) => { all[i]!.name = name; });
    const keep = all.map(stay), strike = (who: Dummy, n: number) => { m.hurtTime = 0; m.hurt(n, who, null, 0); };
    for (const who of [q, far, p]) strike(who, 8);
    // one of them has fallen, and somebody new sits at the same table under the same name
    g.people.splice(g.people.indexOf(far), 1);
    const back = g.person(X + 600, 70, Z);
    back.name = 'Ash';
    m.hp = 1;
    strike(p, 30);
    g.live(210, () => { for (const [i, k] of keep.entries()) if (all[i] !== far) k(); });
    expect([dropped(g, 'dragon_heart'), dropped(g, WINGS)]).toEqual([1, 3]);
    const near = (who: Dummy) => g.things.drops.filter((d) => Math.hypot(d.m.x - who.body.x, d.m.z - who.body.z) < 1.2).map((d) => d.s.key).sort();
    expect([near(p), near(q), near(idle)]).toEqual([['dragon_heart', WINGS, WINGS], [WINGS], []]); // the ones for whoever is too far away lie next to the heart
    expect([p, q, back, idle].map((who) => who.told.filter((t) => t.includes('elytra')).length)).toEqual([1, 1, 1, 0]);
    expect(q.told.at(-1)).not.toContain('heart');
  });
  it('is followed by another one, but not for a long while', () => {
    const { g, p, m } = lair(100);
    m.hurt(999, p, null, 0);
    m.hurtTime = 0;
    m.hurt(999, p, null, 0);
    g.live(210, stay(p));
    expect(seek(g, p)).toHaveLength(0);
    g.days += 19;
    expect(seek(g, p)).toHaveLength(0);
    g.days++;
    expect(seek(g, p).map((q) => q.hp)).toEqual([200]);
  });
  it('is remembered with its wounds, and never written down twice', () => {
    const { g, p, m } = lair(100);
    m.hp = 77;
    g.live(45, stay(p));
    const s = JSON.parse(JSON.stringify(g.mobs.save())) as ReturnType<typeof g.mobs.save>, n = range([{ x: X, z: Z, h: TOP }]);
    expect(JSON.stringify([s.mobs, s.asleep])).not.toContain('dragon');
    n.mobs.restore(s);
    const [back] = seek(n, at(n, 100));
    expect(Math.round(back!.hp)).toBeGreaterThanOrEqual(77);
    expect(back!.hp).toBeLessThan(80);
    m.hurt(999, p, null, 0); m.hurtTime = 0; m.hurt(999, p, null, 0);
    g.live(210, stay(p));
    const later = range([{ x: X, z: Z, h: TOP }]);
    later.mobs.restore(JSON.parse(JSON.stringify(g.mobs.save())));
    expect(seek(later, at(later, 100))).toHaveLength(0);
  });
  it('is gone when everybody has left, and back when they are', () => {
    const { g, p, m } = lair(200);
    g.live(10);
    expect(g.mobs.list).toContain(m);
    p.body.put(X, 67, Z + 420);
    g.live(3);
    expect(g.mobs.list).not.toContain(m);
    p.body.put(X, 67, Z + 200);
    expect(seek(g, p)).toHaveLength(1);
  });
  it('out of an egg lives where it hatched, and is there again after a while', () => {
    const g = still(new Workshop(Y - 1)), p = g.person(0.5, Y, 0.5);
    expect(g.hatch('egg_dragon', [8.5, Y, 8.5])).toBe(true);
    const m = g.mobs.list.find((q) => q.kind === 'dragon')!;
    g.live(400, stay(p));
    expect(Math.hypot(m.body.x - 8.5, m.body.z - 8.5)).toBeLessThan(60);
    const s = JSON.parse(JSON.stringify(g.mobs.save())) as ReturnType<typeof g.mobs.save>, back = g.mobs.wake(s.mobs.find((q) => q.kind === 'dragon')!)!;
    expect([(back.wit as Dragon).home, back.wit!.stays]).toEqual([[8.5, Y, 8.5], true]);
    g.peaceful = true;
    expect(g.hatch('egg_dragon', [8.5, Y, 8.5])).toBe(false);
  });
});

describe('the barrow king', () => {
  const fire = (g: Workshop) => { g.put(0, Y, 0, B.CAMPFIRE); return (n: number, key = 'soot_skull') => { let ok = true; for (let i = 0; i < n; i++) ok &&= g.sim.hang(0, Y, 0, key); return ok; }; };
  const hung = (g: Workshop) => (g.sim.fires.get(pos(0, Y, 0)) ?? []).map((r) => r.key);
  const king = (g: Workshop) => g.mobs.list.find((m) => m.kind === 'barrow_king');
  /** One who is there already, and somebody at some distance. */
  const court = (off = 12) => { const g = still(new Workshop(Y - 1)), p = g.person(off + 0.5, Y, 0.5), m = g.mobs.add('barrow_king', 0.5, Y, 0.5); return { g, p, m, w: m.wit as King, touched: guard(g) }; };

  it('comes when three skulls hang over a fire, and leaves the rest of the meal', () => {
    const g = still(new Workshop(Y - 1)), p = g.person(4.5, Y, 0.5), hang = fire(g);
    expect([hangs('soot_skull'), roasts('soot_skull'), hangs('raw_beef') === roasts('raw_beef')]).toEqual([true, false, true]);
    expect(hang(1, 'egg')).toBe(true);
    expect(hang(2)).toBe(true);
    g.live(700, stay(p));
    expect([king(g), hung(g)]).toEqual([undefined, ['soot_skull', 'soot_skull']]); // the egg is done, skulls do not roast
    expect(hang(1, 'egg')).toBe(true);
    expect(hang(1)).toBe(true);
    expect([!!king(g), hung(g), g.id(0, Y, 0)]).toEqual([true, ['egg'], B.CAMPFIRE]);
    expect(p.told).toHaveLength(1);
  });
  it('does not come in peaceful worlds, and needs room', () => {
    const calm = still(new Workshop(Y - 1));
    calm.peaceful = true;
    fire(calm)(3);
    expect(king(calm)).toBeUndefined();
    const g = still(new Workshop(Y - 1)), p = g.person(3.5, Y, 0.5);
    for (let x = -8; x <= 8; x++) for (let z = -8; z <= 8; z++) g.put(x, Y + 3, z, B.STONE);
    fire(g)(3);
    g.live(300, stay(p));
    expect([king(g), hung(g).length, p.told.length]).toEqual([undefined, 3, 1]);
    for (let x = -8; x <= 8; x++) for (let z = -8; z <= 8; z++) g.world.set(x, Y + 3, z, 0);
    g.live(60, stay(p));
    expect([!!king(g), hung(g)]).toEqual([true, []]);
  });
  it('takes his time to rise, and nothing harms him until he has', () => {
    const g = still(new Workshop(Y - 1)), p = g.person(3.5, Y, 0.5), goat = g.mobs.add('goat', 20.5, Y, 0.5);
    fire(g)(3);
    const m = king(g)!, w = m.wit as King, touched = guard(g), keep = stay(p);
    expect([m.graze, Math.round(m.hp)]).toEqual([1, 100]);
    g.live(150, keep);
    expect([m.graze > 0.2 && m.graze < 0.5, m.hp > 180 && m.hp < 260, m.hurt(20, p, null, 0), p.hurts.length]).toEqual([true, true, false, 0]);
    g.live(80, keep);
    expect([m.graze, m.hp, w.waking]).toEqual([0, 300, 0]);
    expect(p.hurts.some(([n, by]) => n > 5 && by === 'the waking of a king')).toBe(true);
    expect([touched, goat.hp]).toEqual([[], goat.full]);
  });
  it('spits skulls that burst without leaving a hole, at people and at those who guard them', () => {
    const { g, p, m, touched } = court(), goat = g.mobs.add('goat', 8.5, Y, 8.5), golem = g.mobs.add('iron_golem', -14.5, Y, -6.5);
    let skulls = 0, busy = 0, high = 0;
    const keep = stay(p);
    g.live(900, (i) => { keep(); if (i > 60 && m.foe) { busy++; if (m.body.y > Y + 2) high++; } skulls = Math.max(skulls, g.things.shots.filter((a) => a.kind === 'skull').length); });
    expect(skulls).toBeGreaterThan(1);
    expect(p.hurts.length).toBeGreaterThan(4);
    expect(p.doses.some(([e]) => e === 'blight')).toBe(true);
    expect(golem.hp).toBeLessThan(golem.full);
    expect(goat.hp).toBeGreaterThan(0);
    expect(busy).toBeGreaterThan(300);
    expect(high).toBeGreaterThan(busy * 0.8); // he looks down on them
    expect(touched).toEqual([]);
  });
  it('wears iron when he has had enough, and comes down', () => {
    const { g, p, m, w, touched } = court(), keep = stay(p), shoot = () => { const b = m.body; m.hurtTime = 0; g.things.shoot({ kind: 'arrow', x: b.x, y: b.y + 8, z: b.z, vx: 0, vy: -2.5, vz: 0, by: p, damage: 2, keep: false }); const was = m.hp; g.things.tick(); g.things.tick(); g.things.tick(); return was - m.hp; };
    g.live(30, keep);
    expect(shoot()).toBeGreaterThan(1);
    m.hp = 100;
    g.live(400, keep);
    expect([w.clad, m.swell > 0.95]).toEqual([true, true]);
    expect(shoot()).toBe(0);
    m.hurtTime = 0;
    expect(m.hurt(10, p, null, 0)).toBe(true);
    expect(Math.hypot(m.body.x - p.body.x, m.body.z - p.body.z)).toBeLessThan(4.2);
    expect(p.hurts.some(([n, by]) => n === 10 && by === 'a barrow king')).toBe(true);
    expect(touched).toEqual([]);
  });
  it('mends by himself, and no brew but the right ones does anything to him', () => {
    const { g, p, m } = court(60);
    m.hp = 200;
    for (const [clock, hp] of [[18000, 210], [6000, 220]] as const) { g.clock = clock; g.live(200, stay(p)); expect([clock, m.hp, m.burning]).toEqual([clock, hp, false]); }
    m.hp = 210;
    m.dose({ effect: 'blight', level: 2, ticks: 400 }, 1, p);
    m.dose({ effect: 'slow', level: 2, ticks: 400 }, 1, p);
    expect([m.has('blight'), m.has('slow')]).toEqual([0, 0]);
    m.dose({ effect: 'mend', level: 2, ticks: 1 }, 1, p); // the dead do not take that well
    expect(m.hp).toBeLessThan(203);
  });
  it('goes back to his rest when there is nobody to fight, and leaves what called him', () => {
    const { g, p, m } = court(70);
    g.live(2300, stay(p));
    expect(g.mobs.list).toContain(m);
    g.live(300, stay(p));
    expect([g.mobs.list.includes(m), dropped(g, 'soot_skull'), dropped(g, 'crown')]).toEqual([false, 3, 0]);
  });
  it('leaves his crown when he is beaten, and nothing else', () => {
    const { g, p, m, touched } = court();
    m.hp = 5;
    expect(m.hurt(20, p, null, 0)).toBe(true);
    expect([m.dead, dropped(g, 'crown')]).toEqual([true, 0]);
    g.live(70, stay(p));
    expect([g.mobs.list.includes(m), dropped(g, 'crown'), g.things.drops.length]).toEqual([false, 1, 1]);
    expect(g.things.orbs.reduce((n, o) => n + o.n, 0) + p.learnt).toBe(50);
    expect(touched).toEqual([]);
  });
  it('is still there, and still rising, when the world is opened again', () => {
    const g = still(new Workshop(Y - 1)), p = g.person(5.5, Y, 0.5);
    fire(g)(3);
    g.live(100, stay(p));
    const s = JSON.parse(JSON.stringify(g.mobs.save())) as ReturnType<typeof g.mobs.save>, k = s.mobs.find((q) => q.kind === 'barrow_king')!, back = g.mobs.wake(k)!;
    expect([(back.wit as King).waking, back.graze > 0.4]).toEqual([120, true]);
  });
});

describe('both of them', () => {
  it('are in reach of a hand wherever they stick out', () => {
    const g = new Play(Y - 1), m = g.mobs.add('dragon', 0.5, Y, 12.5);
    still(g);
    m.yaw = m.yawPrev = Math.PI; // looks at the player
    m.sits = true;
    for (let i = 0; i < 40; i++) m.ask();
    const [head] = m.wit!.limbs, { body } = g.player;
    body.put(head!.x, head!.y + head!.h / 2 - 1.62, head!.z - 3.2);
    g.face(Math.floor(head!.x), Math.floor(head!.y + head!.h / 2), Math.floor(head!.z));
    g.use.aim();
    expect((g.use as unknown as { mob: Mob | null }).mob === m).toBe(true);
    expect(Math.hypot(m.body.z - body.z) - m.body.w / 2).toBeGreaterThan(3);
  });
  it('are known by their name and take a while to die', () => { for (const k of ['barrow_king', 'dragon'] as const) expect([!!SPECIES[k].boss, SPECIES[k].dying! > 40 && SPECIES[k].dying! < 255]).toEqual([true, true]); });
});
