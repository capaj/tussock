import { describe, expect, it } from 'vitest';
import { LOOKS } from '../src/entity/body.ts';
import { filled, type Mob } from '../src/entity/mobs.ts';
import { SPECIES, type MobKey } from '../src/entity/species.ts';
import { whither } from '../src/entity/wits/water.ts';
import type { Stack } from '../src/game/inventory.ts';
import { ITEMS } from '../src/game/items.ts';
import * as B from '../src/world/blocks.ts';
import { homesteadAt } from '../src/world/gen/structures.ts';
import { Biome, SEA, Terrain, newColumn } from '../src/world/gen/terrain.ts';
import { Basin, FLUFF, Land, Workshop, type Dummy } from './workshop.ts';

const one = (key: string, n = 1): Stack => ({ key, n });
const apart = (p: { body: { x: number; y: number; z: number } }, q: { body: { x: number; y: number; z: number } }) => Math.hypot(p.body.x - q.body.x, p.body.y - q.body.y, p.body.z - q.body.z);
/** A sea into which nobody else swims. */
const sea = (deep = 10, reach = 40, biome: number = Biome.Ocean) => { const g = new Workshop(SEA - deep - 1, B.SAND, new Basin(deep, reach, biome)); g.clock = 6000; (g.mobs.comers as { tick: unknown }).tick = () => {}; return g; };
/** Somebody on the shore keeps everything awake and minds nobody. */
const guard = (g: Workshop) => { const p = g.person(0.5, SEA + 20, 0.5); p.creative = p.flying = true; const at = () => p.body.put(0.5, SEA + 20, 0.5); return at; };
/** Somebody who stays under water at one place. */
const diver = (g: Workshop, x: number, y: number, z: number) => { const p = g.person(x, y, z); p.body.wet = 1.8; return [p, () => { p.body.put(x, y, z); p.body.wet = 1.8; }] as const; };
const wit = <T>(m: Mob) => m.wit as unknown as T;
const dropped = (g: Workshop, key: string) => g.things.drops.filter((d) => d.s.key === key).reduce((n, d) => n + d.s.n, 0);
const FISH: MobKey[] = ['trout', 'char', 'reef_fish', 'pufferfish', 'squid', 'glow_squid', 'dolphin', 'axolotl', 'nautilus', 'grave_nautilus', 'tadpole', 'anglerfish', 'great_angler'];

describe('whatever swims', () => {
  it('stays in the water, and above the ground', () => {
    for (const kind of FISH) {
      const g = sea(9, 26), at = guard(g), m = g.mobs.add(kind, 0.5, SEA - 5, 0.5);
      let out = 0, way = 0, high = 0;
      g.live(1600, () => { at(); const b = m.body; if (b.wet < b.h * 0.3) out++; way += Math.hypot(b.x - b.px, b.y - b.py, b.z - b.pz); high = Math.max(high, b.y + b.h); expect(b.y).toBeGreaterThan(SEA - 9 - 0.01); });
      expect([kind, m.dead, m.hp]).toEqual([kind, false, m.full]);
      if (kind !== 'dolphin') { expect(out, `${kind} out of the water`).toBe(0); expect(high, kind).toBeLessThan(SEA + 0.12); }
      expect(way, `${kind} gets around`).toBeGreaterThan(kind === 'great_angler' ? 3 : 8);
    }
  });
  it('dries up on land, sooner or later', () => {
    for (const [kind, least, most] of [['trout', 200, 330], ['reef_fish', 200, 330], ['squid', 300, 560], ['tadpole', 200, 400], ['dolphin', 2300, 2700], ['nautilus', 600, 960]] as const) {
      const g = new Workshop(), p = g.person(0.5, 11, 0.5), m = g.mobs.add(kind, 6.5, 11, 0.5);
      p.creative = true;
      let n = 0, lay = 0;
      for (; n < 3000 && !m.dead; n++) { g.live(1); lay = Math.max(lay, m.graze); }
      expect([kind, n > least, n < most, n]).toEqual([kind, true, true, n]);
      expect(lay, `${kind} lies on its side`).toBeGreaterThan(0.9);
    }
  });
  it('gets by without us: nothing it leaves behind is unknown, and all its colours exist', () => {
    const g = sea();
    for (const kind of FISH) {
      const n = (LOOKS as Partial<Record<MobKey, unknown[]>>)[kind]?.length ?? 16;
      for (let i = 0; i < 60; i++) expect(g.mobs.colour(kind, 0, 0)).toBeLessThan(n);
      expect(SPECIES[kind].swims, kind).toBe(true);
    }
    // a bucket for all that are small enough
    for (const [kind, key] of [['trout', 'trout_bucket'], ['char', 'char_bucket'], ['reef_fish', 'reef_bucket'], ['pufferfish', 'puffer_bucket'], ['axolotl', 'axolotl_bucket'], ['tadpole', 'tadpole_bucket']] as const) { expect(ITEMS.has(key)).toBe(true); expect(filled(g.mobs.add(kind, 0, SEA - 4, 0), 'water_bucket')?.key).toBe(key); }
    expect(filled(g.mobs.add('squid', 0, SEA - 4, 0), 'water_bucket')).toBe(null);
  });
});

describe('fish', () => {
  it('of one kind and colour keep together', () => {
    const g = sea(10, 34), at = guard(g), red: Mob[] = [], blue: Mob[] = [];
    for (let i = 0; i < 6; i++) { red.push(g.mobs.add('reef_fish', i - 3, SEA - 5, (i % 3) - 1, false, 7)); blue.push(g.mobs.add('reef_fish', i - 3, SEA - 4, (i % 3) - 1, false, 1)); }
    const middle = (l: Mob[]) => ({ body: { x: l.reduce((s, m) => s + m.body.x, 0) / l.length, y: l.reduce((s, m) => s + m.body.y, 0) / l.length, z: l.reduce((s, m) => s + m.body.z, 0) / l.length } });
    let far = 0, n = 0, way = 0, between = 0, was = middle(red);
    g.live(1500, (i) => {
      at();
      if (i % 20) return;
      const c = middle(red), d = middle(blue);
      for (const m of red) { n++; if (apart(m, c) > 4) far++; }
      for (const m of blue) { n++; if (apart(m, d) > 4) far++; }
      between = Math.max(between, apart(c, d));
      way += apart(c, was); was = c;
    });
    expect(far / n).toBeLessThan(0.12);
    expect(way).toBeGreaterThan(12);
    expect(between).toBeGreaterThan(5); // two shoals, not one
  });
  it('keep out of reach, though not as far from somebody who moves softly', () => {
    for (const [how, d, flees] of [['swims', 3, true], ['sneaks', 3, false], ['sneaks', 1.6, true], ['swims', 7, false]] as const) {
      const g = sea(), [p, hold] = diver(g, 0.5, SEA - 6, 0.5), m = g.mobs.add('trout', 0.5 + d, SEA - 5, 0.5);
      p.sneaking = how === 'sneaks';
      let shy = false;
      g.live(12, () => { hold(); shy ||= m.fear > 0; });
      expect([how, d, shy]).toEqual([how, d, flees]);
      if (!flees) continue;
      g.live(60, hold);
      expect(apart(p, m)).toBeGreaterThan(5);
    }
  });
  it('a pufferfish is round as long as somebody is close, and not good to touch', () => {
    const g = sea(), [p, hold] = diver(g, 0.5, SEA - 6, 0.5), m = g.mobs.add('pufferfish', 12.5, SEA - 5.5, 0.5);
    g.live(60, hold);
    expect(m.swell).toBeLessThan(0.05);
    m.body.put(2.5, SEA - 5.5, 0.5);
    g.live(30, () => { hold(); m.body.put(2.5, SEA - 5.5, 0.5); });
    expect(m.swell).toBeGreaterThan(0.95);
    expect(p.hurts).toEqual([]);
    g.live(12, () => { hold(); m.body.put(0.9, SEA - 5.5, 0.5); });
    expect(p.hurts[0]).toEqual([2, 'a pufferfish']);
    expect(p.doses.map((d) => d[0])).toContain('venom');
    g.live(170, () => { hold(); m.body.put(12.5, SEA - 5.5, 0.5); });
    expect(m.swell).toBeLessThan(0.05);
    // nobody gets hurt in a peaceful world
    (g as { peaceful: boolean }).peaceful = true;
    p.hurts.length = 0;
    g.live(80, () => { hold(); m.body.put(0.9, SEA - 5.5, 0.5); });
    expect([p.hurts.length, m.swell > 0.95]).toEqual([0, true]);
  });
  it('a tadpole becomes a frog, sooner with some resin, and does not forget how far it has got', () => {
    const g = sea(4), at = guard(g), m = g.mobs.add('tadpole', 0.5, SEA - 2, 0.5), p = g.people[0]!;
    p.creative = false;
    type T = { childhood: number };
    expect(m.accepts(one('resin'), p)).toBe('feed');
    expect(m.accepts(one('wheat'), p)).toBe(null);
    m.offer(one('resin'), p);
    expect(wit<T>(m).childhood).toBe(21600);
    expect(p.paid).toEqual(['one']);
    const again = g.mobs.wake(JSON.parse(JSON.stringify(m.save())))!;
    expect(wit<T>(again).childhood).toBe(21600);
    again.lost = true;
    for (let i = 0; i < 120; i++) m.offer(one('resin'), p);
    g.live(30, at);
    const frogs = g.mobs.list.filter((q) => q.kind === 'frog');
    expect([g.mobs.list.length, frogs.length, frogs[0]!.grow, frogs[0]!.hp]).toEqual([1, 1, 0, frogs[0]!.full]);
  });
});

describe('squids', () => {
  it('leave a cloud of ink and are gone, and the lights of one of them go out for five seconds', () => {
    for (const kind of ['squid', 'glow_squid'] as const) {
      const g = sea(12), [p, hold] = diver(g, 0.5, SEA - 7, 0.5), m = g.mobs.add(kind, 2.5, SEA - 7, 0.5);
      g.live(20, hold);
      expect(m.mad).toBe(false);
      m.hurt(2, p, [0.5, 0.5], 0.2);
      expect(g.heard).toContain('ink');
      expect(m.mad).toBe(kind === 'glow_squid');
      const d = apart(p, m);
      g.live(80, hold);
      expect(apart(p, m)).toBeGreaterThan(d + 2.5);
      g.live(30, hold);
      expect(m.mad).toBe(false);
      m.hurt(99, p, null, 0);
      const key = kind === 'squid' ? 'ink' : 'glow_ink';
      expect(dropped(g, key)).toBeGreaterThan(0);
      expect(dropped(g, key)).toBeLessThan(4);
    }
  });
  it('blind whoever hunts them', () => {
    const g = sea(), at = guard(g), m = g.mobs.add('squid', 1.5, SEA - 5, 0.5), foe = g.mobs.add('axolotl', 0.5, SEA - 5, 0.5);
    foe.foe = m; foe.anger = 200;
    m.hurt(1, foe, [0.5, 0.5], 0);
    expect([foe.foe, foe.cooldown >= 40]).toEqual([null, true]);
    g.live(3, at);
  });
});

describe('dolphins', () => {
  it('jump out of the water again and again, and always fall back in', () => {
    const g = sea(8, 32), at = guard(g), m = g.mobs.add('dolphin', 0.5, SEA - 4, 0.5);
    let leaps = 0, high = 0, up = false, land = 0;
    g.live(5000, () => { at(); const b = m.body, out = b.y > SEA + 0.1; if (out && !up) leaps++; up = out; high = Math.max(high, b.y); if (b.onGround && b.wet < 0.1) land++; });
    expect(leaps).toBeGreaterThan(2);
    expect(high).toBeGreaterThan(SEA + 0.8);
    expect(high).toBeLessThan(SEA + 4);
    expect([land, m.dead]).toEqual([0, false]);
  });
  it('take people along, who are faster for it', () => {
    const g = sea(8, 40), p = g.person(-20.5, SEA - 1.6, 0.5), m = g.mobs.add('dolphin', -14.5, SEA - 3, 3.5);
    let near = 0;
    g.live(240, (i) => { const x = -20.5 + i * 0.12; p.body.put(x, SEA - 1.6, 0.5); p.body.px = x - 0.12; p.body.wet = 1.6; if (apart(p, m) < 9) near++; });
    expect(near).toBeGreaterThan(110);
    expect(p.doses.filter((d) => d[0] === 'flow').length).toBeGreaterThan(1);
    // whoever stands on the shore gets nothing
    p.doses.length = 0;
    g.live(200, () => { p.body.put(50.5, SEA, 0.5); p.body.wet = 0; });
    expect(p.doses).toEqual([]);
  });
  it('stand by each other, unless nobody may be hurt', () => {
    for (const peaceful of [false, true]) {
      const g = sea(8, 40), [p, hold] = diver(g, 0.5, SEA - 5, 0.5), pod = [2.5, 5.5, 8.5].map((x) => g.mobs.add('dolphin', x, SEA - 4, 1.5));
      (g as { peaceful: boolean }).peaceful = peaceful;
      g.live(10, hold);
      pod[0]!.hurt(1, p, null, 0);
      expect(pod.map((m) => m.foe === p)).toEqual(pod.map(() => !peaceful));
      g.live(200, hold);
      expect([peaceful, p.hurts.length > 1]).toEqual([peaceful, !peaceful]);
      for (const h of p.hurts) expect(h).toEqual([3, 'a dolphin']);
    }
  });
  it('know the way to a cottage, and tell it to whoever has a fish for them', () => {
    expect([whither(0, -9), whither(9, 0), whither(0, 9), whither(-9, 0), whither(9, -9), whither(-7, 8)]).toEqual(['north', 'east', 'south', 'west', 'north-east', 'south-west']);
    const seed = 7, terrain = new Terrain(seed), land = new Land(seed), col = newColumn();
    // a place in the sea from which there is one within reach
    let at: [number, number] | null = null;
    for (let x = -1500; x < 1500 && !at; x += 48) for (let z = -1500; z < 1500 && !at; z += 48) if (terrain.sample(x, z, col).biome === Biome.Ocean && col.h < SEA - 7) for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (homesteadAt(terrain, Math.floor(x / 224) + i, Math.floor(z / 224) + j)) at = [x, z];
    const [x, z] = at!, g = new Workshop(10, B.STONE, land);
    (g.world as unknown as { terrain: Terrain }).terrain = terrain;
    (g.mobs.comers as { tick: unknown }).tick = () => {};
    const p = g.person(x + 3, SEA - 1.6, z), m = g.mobs.add('dolphin', x, SEA - 3, z);
    p.body.wet = 1.6;
    expect(m.accepts(one('raw_trout'), p)).toBe('give');
    expect(m.offer(one('raw_trout'), p)).toBe(true);
    const [, far, way] = p.told[0]!.match(/about (\d+) m to the ([a-z-]+)/)!, guide = wit<{ guide: { x: number; z: number } }>(m).guide;
    expect(Math.abs(Math.hypot(guide.x - x, guide.z - z) - Number(far))).toBeLessThan(6);
    expect(whither(guide.x - p.body.x, guide.z - p.body.z)).toBe(way);
    let found = false;
    for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) { const s = homesteadAt(terrain, Math.floor(x / 224) + i, Math.floor(z / 224) + j); if (s && Math.hypot(s.x + s.w / 2 - guide.x, s.z + s.d / 2 - guide.z) < 1) found = true; }
    expect(found).toBe(true);
    // and it swims that way, a little ahead
    const d = Math.hypot(guide.x - x - 3, guide.z - z);
    let ahead = 0;
    g.live(500, (i) => { p.body.put(x + 3, SEA - 1.6, z); p.body.wet = 1.6; if (i >= 100) ahead += ((m.body.x - x - 3) * (guide.x - x - 3) + (m.body.z - z) * (guide.z - z)) / d / 400; });
    expect(ahead).toBeGreaterThan(1.5);
  });
  it('play with what floats by', () => {
    const g = sea(5, 30), at = guard(g), m = g.mobs.add('dolphin', 0.5, SEA - 3, 0.5);
    g.things.drop(4.5, SEA - 1, 0.5, one('oak_log'), [0, 0, 0]);
    const d = g.things.drops[0]!;
    let kicks = 0, was = 0;
    g.live(900, () => { at(); if (d.m.vy > 0.25 && was <= 0.25) kicks++; was = d.m.vy; });
    expect(kicks).toBeGreaterThan(0);
    expect([g.things.drops.length, m.dead]).toEqual([1, false]);
  });
});

describe('axolotls', () => {
  it('hunt when they are hungry, and go for what lurks in the water at any time', () => {
    const g = sea(6, 14), at = guard(g), m = g.mobs.add('axolotl', 0.5, SEA - 5, 0.5), prey = g.mobs.add('trout', 4.5, SEA - 4, 0.5);
    g.live(300, at);
    expect([prey.dead, m.foe]).toEqual([false, null]);
    wit<{ fed: number }>(m).fed = 0;
    for (let i = 0; i < 3000 && !prey.dead; i++) { at(); g.live(1); }
    expect(prey.dead).toBe(true);
    g.live(3, at);
    expect(wit<{ fed: number }>(m).fed).toBeGreaterThan(2000);
    const pest = g.mobs.add('tidewalker', m.body.x * 0.6, SEA - 6, m.body.z * 0.6 + (Math.hypot(m.body.x, m.body.z) < 4 ? 3 : 0));
    g.live(30, at);
    expect(m.foe).toBe(pest);
  });
  it('play dead until they feel better, and nobody bites what is dead', () => {
    const g = sea(6, 20), at = guard(g), m = g.mobs.add('axolotl', 0.5, SEA - 5, 0.5), pest = g.mobs.add('tidewalker', 2.5, SEA - 6, 0.5);
    g.live(3, at);
    pest.foe = m; pest.anger = 200;
    m.hp = 8;
    m.hurt(2, pest, [2.5, 0.5], 0);
    expect([m.sits, m.hp, pest.foe]).toEqual([true, 6, null]);
    const y = m.body.y;
    g.live(150, () => { at(); expect(pest.foe).not.toBe(m); });
    expect([m.sits, m.body.y < y]).toEqual([true, true]);
    pest.lost = true;
    g.live(60, at);
    expect([m.sits, m.hp]).toEqual([false, 11]);
  });
  it('thank whoever helps them', () => {
    const g = sea(6, 20), [p, hold] = diver(g, 5.5, SEA - 5, 0.5), m = g.mobs.add('axolotl', 0.5, SEA - 5, 0.5), pest = g.mobs.add('tidewalker', 2.5, SEA - 6, 0.5);
    m.foe = pest; m.anger = 200;
    p.creative = true;
    pest.hurt(99, p, null, 0);
    g.live(3, hold);
    expect(p.doses).toContainEqual(['renew', 1]);
  });
  it('walk back to the water when they are out of it', () => {
    let home = 0;
    for (let k = 0; k < 6; k++) {
      const g = sea(4, 16), at = guard(g), m = g.mobs.add('axolotl', 24.5, SEA, k * 2 - 4.5);
      for (let i = 0; i < 1500 && m.body.wet < 0.3; i++) { at(); g.live(1); }
      if (m.body.wet >= 0.3) home++;
      expect([m.dead, m.hp]).toEqual([false, m.full]);
    }
    expect(home).toBeGreaterThan(4);
  });
  it('have young that look like one of them, and fit in a bucket at any age', () => {
    const g = sea(6, 20), at = guard(g), p = g.people[0]!, a = g.mobs.add('axolotl', 0.5, SEA - 5, 0.5, false, 1), b = g.mobs.add('axolotl', 2.5, SEA - 5, 0.5, false, 3);
    expect(a.accepts(one('raw_trout'), p)).toBe(null);
    for (const m of [a, b]) expect(m.offer(one('reef_fish'), p)).toBe(true);
    for (let i = 0; i < 400 && g.mobs.list.length < 3; i++) { at(); g.live(1); }
    const kid = g.mobs.list[2]!;
    expect([kid.kind, kid.grow > 0, [1, 3].includes(kid.coat), a.rest > 0]).toEqual(['axolotl', true, true, true]);
    const s = filled(kid, 'water_bucket')!;
    expect(s).toEqual({ key: 'axolotl_bucket', n: 1, wear: kid.coat + 33 });
    expect(kid.offer(one('water_bucket'), p)).toBe(true);
    g.live(2, at);
    expect(g.mobs.list.length).toBe(2);
    expect(g.hatch('axolotl_bucket', [4.5, SEA - 4, 0.5], s.wear)).toBe(true);
    const back = g.mobs.list[2]!;
    expect([back.coat, back.grow > 0, back.body.w < 0.6]).toEqual([kid.coat, true, true]);
    // and a grown one stays what it was
    expect(g.hatch('axolotl_bucket', [4.5, SEA - 4, 0.5], filled(b, 'water_bucket')!.wear)).toBe(true);
    expect([g.mobs.list[3]!.coat, g.mobs.list[3]!.grow]).toEqual([3, 0]);
  });
});

describe('nautiluses', () => {
  const tamed = (g: Workshop, p: Dummy, x = 2.5, y = SEA - 6) => { const m = g.mobs.add('nautilus', x, y, 0.5); m.befriend(p); m.wit!.stays = true; return m; };
  it('are won over with a fish in three, and take a saddle then', () => {
    let tries = 0;
    for (let k = 0; k < 30; k++) {
      const g = sea(), [p, hold] = diver(g, 0.5, SEA - 6, 0.5), m = g.mobs.add('nautilus', 2, SEA - 6, 0.5);
      expect(m.accepts(one('saddle'), p)).toBe(null);
      expect(m.accepts(one('raw_trout'), p)).toBe(null);
      for (let i = 0; i < 60 && m.owner === null; i++) { expect(m.offer(one(i % 2 ? 'pufferfish' : 'puffer_bucket'), p) || i % 2 === 0).toBe(true); if (i % 2) tries++; g.live(1, hold); }
      expect(m.owner).toBe('dummy');
      expect(m.wit!.stays).toBe(true);
      expect(m.accepts(one('saddle'), p)).toBe('saddle');
    }
    expect(tries / 30).toBeGreaterThan(1.8);
    expect(tries / 30).toBeLessThan(4.6);
  });
  it('carry people where these look, who breathe as long as they sit there', () => {
    const g = sea(14, 60), [p] = diver(g, 0.5, SEA - 6, 0.5), m = tamed(g, p);
    m.saddled = true;
    expect(m.offer(null, p)).toBe(true);
    expect(m.rider).toBe(p);
    p.steer = { forward: 1, strafe: 0, yaw: Math.PI / 2 }; p.gaze = [-1, 0, 0]; // to the west
    g.live(40);
    const x0 = m.body.x, y0 = m.body.y;
    g.live(40);
    expect(Math.abs(m.body.y - y0)).toBeLessThan(0.6);
    expect((x0 - m.body.x) / 2).toBeGreaterThan(4.6);
    expect((x0 - m.body.x) / 2).toBeLessThan(7.2);
    expect(p.doses.filter((d) => d[0] === 'gills').length).toBeGreaterThan(2);
    // down it goes when they look down, though not through the ground, and up only as far as there is water
    p.gaze = [-0.5, -0.86, 0];
    g.live(60);
    expect(m.body.y).toBeLessThan(y0 - 3);
    expect(m.body.y).toBeGreaterThan(SEA - 14.01);
    p.gaze = [-0.3, 0.95, 0];
    g.live(120);
    expect(m.body.y).toBeLessThan(SEA);
    expect(m.body.wet).toBeGreaterThan(0.3);
    expect(m.dead).toBe(false);
  });
  it('shoot forward for a moment when their rider jumps, and have to catch their breath after that', () => {
    const g = sea(14, 60), [p] = diver(g, 0.5, SEA - 6, 0.5), m = tamed(g, p);
    m.saddled = true;
    m.offer(null, p);
    p.steer = { forward: 0, strafe: 0, yaw: Math.PI / 2 }; p.gaze = [-1, 0, 0];
    g.live(30);
    const dash = () => { const x = m.body.x; p.steer = { forward: 0, strafe: 0, yaw: Math.PI / 2, leap: 1 }; g.live(1); p.steer = { forward: 0, strafe: 0, yaw: Math.PI / 2 }; g.live(1); const v = m.strike; g.live(14); return [x - m.body.x, v] as const; };
    const [far, v] = dash();
    expect(far).toBeGreaterThan(6);
    expect(far).toBeLessThan(14);
    expect(v).toBeGreaterThan(0);
    expect(dash()[0]).toBeLessThan(far * 0.35); // only what is left of the first one
    g.live(30);
    expect(dash()[0]).toBeGreaterThan(6);
  });
  it('crawl on land', () => {
    const g = sea(4, 10), p = g.person(30.5, SEA, 0.5), m = tamed(g, p, 32.5, SEA);
    m.saddled = true; m.rider = p;
    p.steer = { forward: 1, strafe: 0, yaw: Math.PI / 2 }; p.gaze = [-1, 0, 0];
    g.live(20);
    const x = m.body.x;
    g.live(40);
    expect(x - m.body.x).toBeGreaterThan(0.2);
    expect(x - m.body.x).toBeLessThan(4);
  });
  it('ram whoever strikes them, but never those they belong to', () => {
    const g = sea(12), [p, hold] = diver(g, 0.5, SEA - 7, 0.5), wild = g.mobs.add('nautilus', 4.5, SEA - 7, 0.5), own = tamed(g, p, -4.5, SEA - 7);
    g.live(5, hold);
    own.hurt(1, p, null, 0);
    expect([own.foe, own.owner]).toEqual([null, 'dummy']);
    g.live(200, hold);
    expect(p.hurts).toEqual([]);
    wild.hurt(1, p, null, 0);
    expect(wild.foe).toBe(p);
    let rams = 0, up = false;
    g.live(300, () => { hold(); const s = wild.strike > 0; if (s && !up) rams++; up = s; });
    expect(rams).toBeGreaterThan(1);
    expect(p.hurts.length).toBeGreaterThan(0);
    for (const h of p.hurts) expect(h).toEqual([3, 'a nautilus']);
  });
  it('one that is long dead carries a tidewalker, and afterwards whoever has a pufferfish', () => {
    const g = sea(12), [p, hold] = diver(g, 0.5, SEA - 10, 0.5), q = g.mobs.add('grave_nautilus', 9.5, SEA - 9, 0.5), on = g.mobs.add('tidewalker', 9.5, SEA - 9, 0.5, false, 1);
    on.climb(q);
    expect(q.accepts(one('pufferfish'), p)).toBe(null);
    g.live(200, hold);
    expect(on.on).toBe(q);
    expect(on.body.y).toBeCloseTo(q.body.y + q.perch, 5);
    expect(p.hurts.length).toBeGreaterThan(0);
    on.hurt(99, p, null, 0);
    g.live(2, hold);
    expect([on.dead, q.bears]).toEqual([true, null]);
    for (let i = 0; i < 90 && q.owner === null; i++) { q.offer(one('pufferfish'), p); g.live(1, hold); }
    expect([q.owner, q.wit!.stays]).toEqual(['dummy', true]);
    p.hurts.length = 0;
    g.live(300, hold);
    expect(p.hurts).toEqual([]);
    expect(g.mobs.list).toContain(q);
  });
});

describe('what lurks in the deep', () => {
  const scene = (kind: 'anglerfish' | 'great_angler', x = 9) => { const g = sea(16), [p, hold] = diver(g, 0.5, SEA - 10, 0.5), m = g.mobs.add(kind, x + 0.5, SEA - 10, 0.5); g.live(1, hold); return { g, p, m, hold }; };
  it('stares at people for some seconds, and then it hurts', () => {
    for (const [kind, lasts, harm] of [['anglerfish', 74, 6], ['great_angler', 56, 8]] as const) {
      const { g, p, m, hold } = scene(kind);
      let from = 0, n = 0;
      for (; n < 400 && !p.hurts.length; n++) { if (!from && m.aim === p) from = n; g.live(1, hold); if (m.aim && from) expect(m.swell).toBeGreaterThan(0); }
      expect(p.hurts[0]![0]).toBe(harm);
      expect(Math.abs(n - from - lasts)).toBeLessThan(4);
      expect(g.heard).toContain('beam');
      expect(m.aim).toBe(null);
      g.live(40, hold);
      expect(p.hurts.length).toBe(1); // it has to rest its eyes
      g.live(400, hold);
      expect(p.hurts.length).toBeGreaterThan(1);
    }
  });
  it('loses whoever gets out of its sight', () => {
    const { g, p, m, hold } = scene('anglerfish');
    for (let i = 0; i < 200 && m.aim !== p; i++) g.live(1, hold);
    expect(m.aim).toBe(p);
    g.live(30, hold);
    for (let y = SEA - 16; y < SEA; y++) for (let z = -39; z < 40; z++) g.put(4, y, z, B.STONE);
    g.live(3, hold);
    expect(m.aim).toBe(null);
    g.live(200, hold);
    expect(p.hurts).toEqual([]);
  });
  it('means nobody any harm in a peaceful world, nor those who only watch', () => {
    for (const how of ['peaceful', 'creative'] as const) {
      const { g, p, m, hold } = scene('anglerfish');
      if (how === 'peaceful') (g as { peaceful: boolean }).peaceful = true; else p.creative = true;
      g.live(300, hold);
      expect([p.hurts, m.aim]).toEqual([[], null]);
    }
  });
  it('is not to be struck while it stands still', () => {
    const { g, p, m, hold } = scene('anglerfish', 2);
    m.gait = 0;
    m.hurt(1, p, null, 0);
    expect(p.hurts).toEqual([[2, 'the thorns of an anglerfish']]);
    g.live(12, hold);
    p.hurts.length = 0;
    m.gait = 0.8;
    m.hurt(1, p, null, 0);
    expect(p.hurts).toEqual([]);
  });
  it('the oldest of them makes arms as heavy as lead, and never leaves home', () => {
    const g = sea(16, 44), [p, hold] = diver(g, 26.5, SEA - 3, 0.5), m = g.mobs.add('great_angler', 0.5, SEA - 12, 0.5);
    let far = 0;
    g.live(3000, () => { hold(); far = Math.max(far, Math.hypot(m.body.x - 0.5, m.body.z - 0.5)); });
    expect(p.doses.filter((d) => d[0] === 'tired').length).toBeGreaterThan(1);
    expect(p.told.some((t) => t.includes('lead'))).toBe(true);
    expect(far).toBeLessThan(20);
    const s = JSON.parse(JSON.stringify(m.save())) as { wit: Record<string, number> };
    expect([s.wit.hx, s.wit.hz]).toEqual([0.5, 0.5]);
    m.hurt(999, p, null, 0);
    expect([dropped(g, 'nautilus_shell'), dropped(g, 'glowcrystal') > 1]).toEqual([1, true]);
  });
});

describe('where they come from', () => {
  /** Lets people stand by a sea of some temperature for a while, and counts who turns up. */
  const visit = (temp: number, { deep = 11, peaceful = false, biome = Biome.Ocean, sky = 15, ticks = 1500 }: { deep?: number; peaceful?: boolean; biome?: number; sky?: number; ticks?: number } = {}) => {
    const g = new Workshop(SEA - deep - 1, B.SAND, new Basin(deep, 90, biome)), p = g.person(0.5, SEA, 0.5), seen: Partial<Record<MobKey, number>> = {};
    const sample = (_x: number, _z: number, c: { temp: number }) => { c.temp = temp; return c; };
    (g.world as unknown as { terrain: unknown }).terrain = { sample, bare: sample, without: new Set(), seed: 1 }; // too low for a village
    (g.world as unknown as { lightAt: unknown }).lightAt = () => ({ sky, block: 0 });
    (g as { peaceful: boolean }).peaceful = peaceful;
    g.clock = 6000;
    let most = 0;
    for (let i = 0; i < ticks; i++) {
      p.creative = true;
      g.mobs.comers.tick(p);
      most = Math.max(most, g.mobs.list.filter((m) => m.spec.swims).length);
      if (i % 100 === 99) { for (const m of g.mobs.list) { seen[m.kind] = (seen[m.kind] ?? 0) + 1; expect([m.kind, (g.get(Math.floor(m.body.x), Math.floor(m.body.y), Math.floor(m.body.z)) & 255)]).toEqual([m.kind, B.WATER]); } g.mobs.list = []; }
    }
    return { g, seen, most };
  };
  it('char like it cold, and the colourful ones warm', () => {
    const cold = visit(-0.4).seen, mild = visit(0).seen, warm = visit(0.4).seen;
    expect([cold.reef_fish ?? 0, cold.pufferfish ?? 0, warm.char ?? 0]).toEqual([0, 0, 0]);
    expect(cold.char).toBeGreaterThan(mild.char ?? 0);
    expect(warm.reef_fish!).toBeGreaterThan(20 * 0.5);
    for (const s of [cold, mild, warm]) { expect(s.trout).toBeGreaterThan(5); expect(s.squid).toBeGreaterThan(2); expect([s.glow_squid ?? 0, s.axolotl ?? 0]).toEqual([0, 0]); }
    for (const k of ['pufferfish', 'dolphin', 'nautilus'] as const) expect(warm[k], k).toBeGreaterThan(0);
  });
  it('small water holds small fish, and there are never too many', () => {
    const { seen, most } = visit(0.4, { deep: 2 });
    expect(Object.keys(seen).sort()).toEqual(['reef_fish', 'trout']);
    expect(most).toBeLessThan(27);
    expect(visit(0, { deep: 1 }).seen).toEqual({});
  });
  it('in the dark other things glow, and some of them bite', () => {
    const { seen } = visit(0, { sky: 3 });
    expect(seen.glow_squid).toBeGreaterThan(0);
    expect(seen.tidewalker).toBeGreaterThan(5);
    const calm = visit(0, { sky: 3, peaceful: true }).seen;
    expect(calm.glow_squid).toBeGreaterThan(0);
    for (const k of Object.keys(calm) as MobKey[]) expect(SPECIES[k].hostile, k).toBeFalsy();
  });
  it('a few of the drowned have found something to ride on', () => {
    let riders = 0, all = 0;
    for (let i = 0; i < 14; i++) { const { seen } = visit(0, { sky: 3, ticks: 900 }); riders += seen.grave_nautilus ?? 0; all += seen.tidewalker!; }
    expect(riders / all).toBeGreaterThan(0.01);
    expect(riders / all).toBeLessThan(0.14);
  });
  it('axolotls belong to the ponds in the marshes', () => {
    const { seen } = visit(0, { deep: 3, biome: Biome.Marsh });
    expect(Object.keys(seen)).toEqual(['axolotl']);
    expect(seen.axolotl).toBeGreaterThan(10);
  });
  it('the oldest ones have their places, always the same, far apart and only where the sea is deep', () => {
    const terrain = new Terrain(11), land = new Land(11), col = newColumn(), g = new Workshop(10, B.STONE, land), lairs: [number, number][] = [];
    Object.assign(g.world, { terrain, seed: 11 });
    for (let cx = -60; cx < 60; cx++) for (let cz = -60; cz < 60; cz++) { const at = g.mobs.comers.lair(cx, cz); if (at) { lairs.push(at); expect(terrain.sample(...at, col).h).toBeLessThan(55); expect(g.mobs.comers.lair(cx, cz)).toEqual(at); } }
    expect(lairs.length).toBeGreaterThan(1);
    for (const a of lairs) for (const b of lairs) if (a !== b) expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(90);
    let there = 0;
    for (const [x, z] of lairs.slice(0, 5)) {
      g.mobs.list = [];
      g.person(x, SEA, z);
      g.mobs.comers.settle(FLUFF(x >> 5, z >> 5));
      const m = g.mobs.list.find((q) => q.kind === 'great_angler');
      if (!m) continue;
      there++;
      expect(m.wit!.stays).toBe(true);
      expect(g.get(Math.floor(m.body.x), Math.floor(m.body.y), Math.floor(m.body.z)) & 255).toBe(B.WATER);
    }
    expect(there).toBeGreaterThan(0);
    g.mobs.list = [];
    (g as { peaceful: boolean }).peaceful = true;
    for (const [x, z] of lairs.slice(0, 5)) g.mobs.comers.settle(FLUFF(x >> 5, z >> 5));
    expect(g.mobs.list.filter((q) => q.kind === 'great_angler')).toEqual([]);
  });
  it('daylight does not drive them away, only distance does', () => {
    const g = sea(12, 26), p = g.person(0.5, SEA + 4, 0.5), near = FISH.map((kind, i) => g.mobs.add(kind, -14 + i * 2.3, SEA - 6, 8.5));
    p.creative = true;
    g.live(2400, () => p.body.put(0.5, SEA + 4, 0.5));
    expect(near.filter((m) => !m.dead && !g.mobs.list.includes(m)).map((m) => m.kind)).toEqual([]);
    const stay = near.filter((m) => !m.dead && !m.spec.passing && !m.spec.hostile);
    expect(stay.length).toBeGreaterThan(1);
    p.body.put(400, SEA, 0);
    g.live(5);
    expect(g.mobs.list).toEqual(stay);
  });
});
