import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math.ts';
import { ITEMS, RECIPES, SMELT } from '../src/game/items.ts';
import { pickBoxes, solidBoxes } from '../src/game/physics.ts';
import { FACING } from '../src/game/places.ts';
import { brewed } from '../src/game/potions.ts';
import { itemModel } from '../src/render/models.ts';
import { buildPlants, cropKind, cropShape } from '../src/render/plants.ts';
import * as B from '../src/world/blocks.ts';
import { chunkKey } from '../src/world/world.ts';
import { cidx, generateChunk } from '../src/world/gen/generate.ts';
import { ruinsIn } from '../src/world/gen/ruins.ts';
import { Terrain, landKey } from '../src/world/gen/terrain.ts';
import { extent } from '../src/world/gen/townplan.ts';
import type { Settlement, Village } from '../src/world/gen/villages.ts';
import { Land, Play, Workshop } from './workshop.ts';

const Y = 11, s = (key: string, n = 1) => ({ key, n }), names = B.CROPS, ground = (what: B.Crop) => (what === 'nether_wart' ? B.SOUL_SAND : B.TILLED);
/** Everything about the land gets its moment, over and over. */
const grow = (w: Workshop, cells: readonly (readonly [number, number, number])[], n: number) => { const live = (w.sim as unknown as { live(x: number, y: number, z: number, v: number, r: Rng): void }); for (let i = 0; i < n; i++) for (const [x, y, z] of cells) { const v = w.get(x, y, z); if (B.LIVES[v & 255]) live.live(x, y, z, v, w.rng); } };
const plot = (what: B.Crop, age = 0) => {
  const w = new Workshop(10, B.STONE);
  if (what === 'cocoa') { w.put(0, Y, -1, B.BLOSSOM_LOG); w.world.set(0, Y, 0, B.crop('cocoa', age, 0)); } else { w.world.set(0, Y - 1, 0, ground(what)); w.world.set(0, Y, 0, B.crop(what, age)); }
  return w;
};
const harvest = (v: number, r = new Rng(3)) => { const n: Record<string, number> = {}; for (let i = 0; i < 400; i++) for (const [key, k, p = 1] of B.BLOCKS[B.WHEAT]!.drops!(v >> 8)) if (r.next() < p) n[key] = (n[key] ?? 0) + k / 400; return n; };

describe('crops', () => {
  it('grow from seed to harvest, each at its own pace', () => {
    const took: Record<string, number> = {};
    for (const what of names) {
      const w = plot(what);
      let n = 0;
      while (B.ripens(w.get(0, Y, 0)) !== null && n < 2000) { grow(w, [[0, Y, 0]], 1); n++; }
      took[what] = n;
      expect([what, B.cropOf(w.get(0, Y, 0)), B.ripe(w.get(0, Y, 0))]).toEqual([what, what, true]);
    }
    for (const n of Object.values(took)) { expect(n).toBeGreaterThan(3); expect(n).toBeLessThan(400); }
  });
  it('want light, but wart and cocoa grow in the dark as well', () => {
    for (const what of names) {
      const w = plot(what);
      (w.world as unknown as { lightAt: unknown }).lightAt = () => ({ sky: 0, block: 0 });
      grow(w, [[0, Y, 0]], 400);
      expect([what, w.get(0, Y, 0) !== B.crop(what)]).toEqual([what, what === 'nether_wart' || what === 'cocoa']);
    }
  });
  it('give more than was sown, and a young one gives that back at least', () => {
    for (const what of names) {
      const sown = B.SOWN[what], stem = what === 'pumpkin_stem' || what === 'melon_stem', of = B.growth(B.crop(what))[1];
      const young = harvest(B.crop(what)), ripe = harvest(B.crop(what, of));
      if (stem) { expect(ripe[sown]).toBeGreaterThan(1); continue; } // a stem is not there to be harvested
      expect([what, Object.keys(young), Math.round(young[sown]! * 1e6) / 1e6]).toEqual([what, [sown], 1]);
      expect([what, ripe[sown]! > 1.5]).toEqual([what, true]);
    }
    expect(harvest(B.crop('beetroots', 3))['beetroot']).toBeCloseTo(1, 5);
    expect(harvest(B.crop('potatoes', 7))['poisonous_potato']).toBeLessThan(0.06);
  });
  it('are sown with what the item says, on their own ground only', () => {
    for (const what of names) {
      const g = new Play(10, B.STONE), key = B.SOWN[what];
      expect([key, ITEMS.get(key)!.voxel]).toEqual([key, B.crop(what)]);
      if (what === 'cocoa') continue;
      for (const soil of [B.TURF, B.TILLED, B.SOUL_SAND]) {
        g.world.set(0, 10, -1, soil); g.world.set(0, Y, -1, 0);
        g.hands(s(key, 3), null); g.face(0, 10, -1); g.act(3, { use: true }); g.act(6);
        expect([what, B.nameOf(soil), g.get(0, Y, -1)]).toEqual([what, B.nameOf(soil), soil === ground(what) ? B.crop(what) : 0]);
      }
    }
  });
  it('go when what they stand on goes, and cocoa goes with its trunk', () => {
    for (const what of names) {
      const w = plot(what, 1);
      w.world.set(0, what === 'cocoa' ? Y : Y - 1, what === 'cocoa' ? -1 : 0, 0);
      w.run(3);
      expect([what, w.get(0, Y, 0)]).toEqual([what, 0]);
    }
  });
  it('hurry when somebody gives them bone meal, all but the wart', () => {
    for (const what of names) {
      const w = plot(what);
      expect([what, w.sim.hungry(0, Y, 0)]).toEqual([what, what !== 'nether_wart']);
      let n = 0;
      while (w.sim.nourish(0, Y, 0) && n < 60) n++;
      expect([what, B.ripe(w.get(0, Y, 0))]).toEqual([what, what !== 'nether_wart']);
      expect(n).toBeLessThan(40);
    }
  });
  it('have a name, a shape and a drawing in every state there is, and none is mistaken for another', () => {
    const drawn = buildPlants(true), shapes = new Set<string>();
    for (const what of names) for (let age = 0; age <= B.growth(B.crop(what))[1]; age++) for (const f of what === 'cocoa' ? [0, 1, 2, 3] : [0]) {
      const v = B.crop(what, age, f), shape = cropShape(v);
      shapes.add(shape);
      expect([what, age, B.cropOf(v), drawn.has(shape), cropKind(shape) > 0, pickBoxes(() => 0, 0, Y, 0, v).length > 0, solidBoxes(() => 0, 0, Y, 0, v).length]).toEqual([what, age, what, true, true, true, 0]);
    }
    for (const f of [0, 1, 2, 3]) expect([B.bears(B.bearing(B.crop('melon_stem', 7), f)), cropShape(B.bearing(B.crop('melon_stem', 7), f))]).toEqual([f, 'runner']);
    expect(shapes.size).toBeGreaterThan(20);
  });
});

describe('a cocoa pod', () => {
  it('hangs on the side of a trunk, and looks away from it', () => {
    const g = new Play(10, B.STONE);
    for (let y = Y; y < Y + 4; y++) g.put(0, y, -2, B.BLOSSOM_LOG);
    g.hands(s('cocoa_beans', 3), null);
    g.face(0, Y + 1, -2); g.act(3, { use: true }); g.act(6);
    const v = g.get(0, Y + 1, -1);
    expect([B.cropOf(v), v >> 14, FACING[v >> 14]]).toEqual(['cocoa', 0, [0, 1]]);
    g.put(0, Y + 1, -2, B.STONE); g.run(3);
    expect(g.get(0, Y + 1, -1)).toBe(0);
  });
});

describe('a cocoa pod at the edge of what is loaded', () => {
  it('goes on hanging there, although nobody can see its trunk', () => {
    const w = plot('cocoa');
    (w.world as unknown as { loaded: unknown }).loaded = (_x: number, z: number) => z >= 0;
    const real = w.world.get.bind(w.world);
    w.world.get = (x, y, z) => (z < 0 ? B.STONE : real(x, y, z));
    Object.assign(w, { get: w.world.get });
    grow(w, [[0, Y, 0]], 80); w.run(3);
    expect([w.world.get(0, Y, 0), w.things.drops.length]).toEqual([B.crop('cocoa', 2, 0), 0]);
  });
});

describe('a stem', () => {
  const stem = (what: 'pumpkin_stem' | 'melon_stem') => { const w = new Workshop(10, B.TURF); w.world.set(0, 10, 0, B.TILLED); w.world.set(0, Y, 0, B.crop(what, 7)); return w; };
  const around = (w: Workshop) => FACING.map(([x, z], f) => [f, w.get(x, Y, z)] as const).filter(([, v]) => v);
  it('bears one fruit after the other beside it, and bends towards it', () => {
    for (const [what, fruit] of [['pumpkin_stem', B.PUMPKIN], ['melon_stem', B.MELON]] as const) {
      const w = stem(what), sides = new Set<number>();
      for (let round = 0; round < 8; round++) {
        grow(w, [[0, Y, 0]], 200);
        const l = around(w);
        expect(l.map(([, v]) => v)).toEqual([fruit]); // one at a time
        const [f] = l[0]!, [x, z] = FACING[f]!;
        sides.add(f);
        expect(B.bears(w.get(0, Y, 0))).toBe(f);
        w.world.set(x, Y, z, 0); w.run(2);
        expect(w.get(0, Y, 0)).toBe(B.crop(what, 7));
      }
      expect(sides.size).toBeGreaterThan(1);
    }
  });
  it('needs room and soil for that', () => {
    const w = stem('pumpkin_stem');
    FACING.forEach(([x, z], i) => { if (i < 2) w.put(x, Y, z, B.TORCH); else w.put(x, 10, z, B.STONE); });
    grow(w, [[0, Y, 0]], 400);
    expect([w.get(0, Y, 0), FACING.slice(2).map(([x, z]) => w.get(x, Y, z))]).toEqual([B.crop('pumpkin_stem', 7), [0, 0]]);
  });
  it('stands up again when its pumpkin is given a face', () => {
    const w = stem('pumpkin_stem');
    grow(w, [[0, Y, 0]], 200);
    const [x, z] = FACING[B.bears(w.get(0, Y, 0))]!;
    w.world.set(x, Y, z, B.headed(0)); w.run(2);
    expect(w.get(0, Y, 0)).toBe(B.crop('pumpkin_stem', 7));
  });
});

describe('a pumpkin', () => {
  it('gets a face from shears on the side they were put to, and gives four seeds', () => {
    const g = new Play(10, B.STONE);
    g.world.set(0, Y, -2, B.PUMPKIN);
    g.hands(s('shears'), null); g.face(0, Y, -2); g.act(3, { use: true }); g.act(4);
    expect(g.get(0, Y, -2)).toBe(B.headed(0)); // towards the player, who stands on the +z side
    expect([g.has('pumpkin_seeds') + g.things.drops.reduce((n, d) => n + (d.s.key === 'pumpkin_seeds' ? d.s.n : 0), 0), g.player.inv.slots[g.player.inv.selected]!.wear]).toEqual([4, 1]);
    g.act(3, { use: true });
    expect(g.get(0, Y, -2)).toBe(B.headed(0));
  });
  it('and a melon can be carried about, and a melon falls into slices when it is cut', () => {
    const drops = (v: number) => B.BLOCKS[B.GOURD]!.drops!(v >> 8);
    expect(drops(B.PUMPKIN).map(([k]) => k)).toEqual(['pumpkin']);
    for (const f of [0, 1, 2, 3]) expect([drops(B.headed(f)).map(([k]) => k), drops(B.headed(f, true)).map(([k]) => k)]).toEqual([['carved_pumpkin'], ['jack_o_lantern']]);
    expect(new Set(drops(B.MELON).map(([k]) => k))).toEqual(new Set(['melon_slice']));
  });
  it('and a melon comes out whole under a gentle hand', () => {
    const w = new Workshop(10, B.STONE), got = (v: number, gentle: boolean) => { w.things.drops.length = 0; w.put(0, Y, 0, v); w.breakBlock(0, Y, 0, { drops: true, skill: { gentle } }); return [...new Set(w.things.drops.map((d) => d.s.key))]; };
    expect([got(B.MELON, true), got(B.MELON, false), got(B.PUMPKIN, true), got(B.headed(2), true), got(B.headed(3, true), true)]).toEqual([['melon'], ['melon_slice'], ['pumpkin'], ['carved_pumpkin'], ['jack_o_lantern']]);
  });
  it('carries whatever falls onto it, as tilled soil and paths do', () => {
    for (const under of [B.PUMPKIN, B.headed(1, true), B.MELON, B.TILLED, B.PATH, B.STONE]) for (const v of [B.SAND, B.ANVIL]) {
      const w = new Workshop(10, B.STONE);
      w.put(0, Y, 0, under); w.put(0, Y + 5, 0, v); w.live(60);
      expect([B.nameOf(under), w.get(0, Y + 1, 0) & 255, w.things.drops.length]).toEqual([B.nameOf(under), v & 255, 0]);
    }
  });
  it('shines as brightly as a lantern once there is a torch in it', () => {
    for (let f = 0; f < 4; f++) expect([B.headed(f), B.headed(f, true)].map((v) => B.lightWarm(v))).toEqual([0, 15]);
    expect(RECIPES.find((r) => r.out === 'jack_o_lantern')!.cells.filter(Boolean).sort()).toEqual(['carved_pumpkin', 'torch']);
  });
  it('is a good head for a golem, but only with a face', () => {
    const T = [[0, -1], [0, -2], [1, -1], [-1, -1]] as const;
    for (const [head, kind] of [[B.PUMPKIN, null], [B.headed(2), 'iron_golem'], [B.headed(1, true), 'iron_golem']] as const) {
      const w = new Workshop(10, B.STONE);
      w.person(6.5, Y, 6.5);
      for (const [x, y] of T) w.put(x, Y + 2 + y, 0, B.IRON_BLOCK);
      w.world.set(0, Y + 2, 0, head); w.sim.placed(0, Y + 2, 0, B.GOURD); w.live(2);
      expect([w.mobs.list.map((m) => m.kind), w.get(0, Y + 2, 0)]).toEqual([kind ? [kind] : [], kind ? 0 : head]);
    }
    const w = new Workshop(10, B.STONE);
    w.person(6.5, Y, 6.5);
    w.put(0, Y, 0, B.SNOW); w.put(0, Y + 1, 0, B.SNOW);
    w.world.set(0, Y + 2, 0, B.headed(0)); w.sim.placed(0, Y + 2, 0, B.GOURD); w.live(2);
    expect(w.mobs.list.map((m) => m.kind)).toEqual(['snowman']);
  });
  it('stays on the head of a snowman, and comes off again as what it was', () => {
    const g = new Play(10, B.STONE), wake = (head: number) => { for (const y of [0, 1]) g.put(0, Y + y, -3, B.SNOW); g.world.set(0, Y + 2, -3, head); g.sim.placed(0, Y + 2, -3, head & 255); g.live(2); return g.mobs.list.pop()!; };
    for (const [head, first, then] of [[B.headed(0), 'carved_pumpkin', 'pot'], [B.POT, 'pot', 'carved_pumpkin']] as const) {
      const m = g.mobs.wake(JSON.parse(JSON.stringify(wake(head).save())))!, off = () => { g.things.drops.length = 0; m.offer(s('shears'), g.player); return g.things.drops.map((d) => d.s.key); };
      expect([m.coat, off(), m.offer(s(then), g.player), m.coat, off()]).toEqual([first === 'pot' ? 0 : 1, [first], true, then === 'pot' ? 0 : 1, [then]]);
      g.mobs.list.length = 0;
    }
  });
  it('and shears bring a golem to life whose pumpkin had no face yet', () => {
    const g = new Play(10, B.STONE);
    for (const y of [0, 1]) g.put(0, Y + y, -2, B.SNOW);
    g.world.set(0, Y + 2, -2, B.PUMPKIN);
    g.hands(s('shears'), null); g.face(0, Y + 2, -2); g.act(3, { use: true });
    expect([g.mobs.list.map((m) => m.kind), g.get(0, Y + 2, -2)]).toEqual([['snowman'], 0]);
  });
});

describe('what one makes of them', () => {
  it('is all there, with a picture of its own', () => {
    const made = ['baked_potato', 'poisonous_potato', 'beetroot_soup', 'hare_stew', 'pumpkin_pie', 'cookie', 'golden_carrot', 'melon_slice'];
    for (const key of made) expect([key, ITEMS.get(key)!.food!.hunger > 0]).toEqual([key, true]);
    for (const key of [...made, ...Object.values(B.SOWN), 'beetroot', 'glistering_melon', 'pumpkin', 'melon', 'carved_pumpkin', 'jack_o_lantern']) expect([key, itemModel(key).boxes.length > 2]).toEqual([key, true]);
    expect(SMELT['potato']).toBe('baked_potato');
    for (const out of ['beetroot_soup', 'hare_stew', 'pumpkin_pie', 'cookie', 'golden_carrot', 'glistering_melon', 'pumpkin_seeds', 'melon_seeds', 'melon', 'jack_o_lantern']) expect(RECIPES.some((r) => r.out === out), out).toBe(true);
  });
  it('leaves the bowl, and a bad potato mostly makes one ill', () => {
    expect([ITEMS.get('beetroot_soup')!.food!.leaves ?? null, ITEMS.get('hare_stew')!.food!.leaves ?? null]).toEqual(['bowl', 'bowl']);
    let ill = 0;
    for (let i = 0; i < 60; i++) { const g = new Play(10, B.STONE); g.player.food = 10; g.hands(s('poisonous_potato'), null); g.act(45, { use: true }); if (g.player.has('venom')) ill++; expect(g.has('poisonous_potato')).toBe(0); }
    expect([ill > 20, ill < 52]).toEqual([true, true]);
  });
  it('starts brews: wart as ever, carrots of gold for seeing at night, melons of gold for healing', () => {
    expect([brewed('water_vial', 'nether_wart'), brewed('water_vial', 'mushroom'), brewed('potion_base', 'golden_carrot'), brewed('potion_base', 'glistering_melon')]).toEqual(['potion_base', 'potion_base', 'potion_owl', 'potion_mend']);
  });
  it('is what animals follow, and nobody but people takes it from a field', () => {
    for (const [kind, likes] of [['pig', ['carrot', 'potato', 'beetroot']], ['lopkin', ['carrot']], ['hen', ['beetroot_seeds', 'pumpkin_seeds', 'melon_seeds', 'seeds']]] as const) for (const key of likes) {
      const w = new Workshop(10, B.TURF), p = w.person(0.5, Y, 0.5), m = w.mobs.add(kind, 2.5, Y, 0.5);
      expect([kind, key, m.offer(s(key), p)]).toEqual([kind, key, true]);
    }
    const w = new Workshop(10, B.TURF), before: string[] = [];
    w.person(3.5, Y, 8.5);
    for (let x = 0; x < 6; x++) for (let z = 0; z < 6; z++) { w.world.set(x, 10, z, B.TILLED); w.world.set(x, Y, z, B.crop('carrots', 7)); before.push(`${x},${z}`); }
    for (const kind of ['lopkin', 'pig', 'settler', 'hen'] as const) w.mobs.add(kind, 3.5, Y, 3.5);
    const run = w.sim as unknown as { grow: () => void };
    run.grow = () => {};
    w.live(1500);
    expect(before.filter((k) => { const [x, z] = k.split(',').map(Number) as [number, number]; return B.cropOf(w.get(x, Y, z)) !== 'carrots'; })).toEqual([]);
  });
});

describe('in the land', () => {
  const land = new Land(7), t = new Terrain(7);
  const seen = (x0: number, z0: number, n: number) => { const out: Record<string, [number, number, number, number][]> = {}; for (let cz = 0; cz < n; cz++) for (let cx = 0; cx < n; cx++) { const X = (x0 >> 5) + cx, Z = (z0 >> 5) + cz, c = land.chunk(X, Z); for (let o = 0; o < 1024; o++) for (let y = 1; y <= c.maxY; y++) { const v = c.at((o << 8) | y), id = v & 255; if (id === B.GOURD || id === B.WHEAT) (out[id === B.GOURD ? B.guiseOf(v)!.key : B.cropOf(v)!] ??= []).push([X * 32 + (o & 31), y, Z * 32 + (o >> 5), v]); } } return out; };
  it('pumpkins lie about in meadows, on the ground and in the open', () => {
    const l = seen(-3440, -3340, 4)['pumpkin']!;
    expect(l.length).toBeGreaterThan(4);
    for (const [x, y, z] of l) expect([B.SOLID[land.get(x, y - 1, z) & 255], land.get(x, y + 1, z) & 255]).toEqual([1, 0]);
  });
  it('melons and cocoa in the jungle, the pods within reach and with a trunk behind them', () => {
    const l = seen(-2660, -3800, 5);
    expect(l['melon']!.length).toBeGreaterThan(4);
    expect(l['cocoa']!.length).toBeGreaterThan(10);
    const w = new Workshop(10, B.STONE, land);
    for (const [x, y, z, v] of l['cocoa']!) expect([x, y, z, w.sim.supported(x, y, z, v)]).toEqual([x, y, z, true]);
    // a broken portal has cut down a tree there, and bees live in another one
    const other = new Land(3), v = new Workshop(10, B.STONE, other);
    let pods = 0;
    for (let cx = 5; cx < 9; cx++) for (let cz = -122; cz < -117; cz++) { const c = other.chunk(cx, cz); for (let i = 0; i < 1 << 18; i++) if (B.cropOf(c.at(i)) === 'cocoa') { pods++; const x = cx * 32 + ((i >> 8) & 31), y = i & 255, z = cz * 32 + (i >> 13); expect([x, y, z, v.sim.supported(x, y, z, c.at(i))]).toEqual([x, y, z, true]); } }
    expect(pods).toBeGreaterThan(3);
    expect(new Land(1).get(-341, 76, -1144) & 255).toBe(B.BEE_NEST);
  });
  it('none of it where somebody had built, dug or felled something before it grew there', () => {
    const w = new Workshop(10, B.STONE, land), edits = new Map<number, Map<number, number>>(), terrain = new Terrain(7), gates = w.sim.gates, was = { ways: [], without: [], towns: true, pyramids: true, mines: true, villages: true } as const;
    const build = (x: number, y: number, z: number, v: number) => { const k = chunkKey(x >> 5, z >> 5); if (!edits.has(k)) edits.set(k, new Map()); edits.get(k)!.set(cidx(x & 31, y, z & 31), v); };
    const wild = (t: Terrain, X: number, Z: number) => { const { blocks } = generateChunk(t, X, Z); return blocks.reduce((n, v) => n + (B.cropOf(v) === 'cocoa' || (v & 255) === B.GOURD ? 1 : 0), 0); };
    Object.assign(w.world, { terrain, seed: 7, edits });
    const all = seen(-2660, -3800, 5), [mx, my, mz] = all['melon']![0]!, X = mx >> 5, Z = mz >> 5;
    // a pod whose trunk stands on the other side of a border
    const [px, , pz, pv] = all['cocoa']!.find(([x, , z, v]) => { const [fx, fz] = FACING[v >> 14]!; return (x - fx) >> 5 !== x >> 5 || (z - fz) >> 5 !== z >> 5; })!, [fx, fz] = FACING[pv >> 14]!, far = [(px - fx) >> 5, (pz - fz) >> 5] as const;
    const pods = (t: Terrain) => { const { blocks } = generateChunk(t, px >> 5, pz >> 5); return [...blocks.keys()].filter((i) => B.cropOf(blocks[i]!) === 'cocoa' && ((i >> 8) & 31) === (px & 31) && i >> 13 === (pz & 31)).length; };
    expect([wild(terrain, X, Z) > 0, pods(terrain) > 0]).toEqual([true, true]);
    build(mx, my - 1, mz, B.OAK_PLANKS); build(px - fx, 70, pz - fz, B.AIR);
    build(-3370, 80, -3280, B.TURF); // where only grass has spread, pumpkins may lie
    gates.restore({ ...was, ways: [], without: [] });
    expect([wild(terrain, X, Z), pods(terrain)]).toEqual([0, 0]);
    expect([terrain.without.has(landKey(X, Z)), terrain.without.has(landKey(...far)), terrain.without.has(landKey(-3370 >> 5, -3280 >> 5))]).toEqual([true, true, false]);
    // that is settled once and for all: what somebody builds later on takes nothing away
    const saved = JSON.parse(JSON.stringify(gates.save())), again = new Terrain(7);
    build(-3370, 80, -3280, B.OAK_PLANKS);
    (w.world as unknown as { terrain: Terrain }).terrain = again;
    gates.restore(saved);
    expect([saved.crops, [...again.without].sort()]).toEqual([true, [...terrain.without].sort()]);
    // and in a new world everything is there
    const fresh = new Terrain(7);
    Object.assign(w.world, { terrain: fresh, edits: new Map() });
    gates.restore(undefined);
    expect(fresh.without.size).toBe(0);
  });
  it('every village has something on its fields that grows where it stands', () => {
    const w = new Workshop(10, B.STONE, land), all = new Map<string, Set<string>>();
    for (const q of ruinsIn(t, -5000, -5000, 5000, 5000, 'village').slice(0, 40)) {
      const v = q.plan as Settlement, had = all.get(v.style) ?? new Set();
      all.set(v.style, had);
      for (const l of (v as Village).plots) if (l.kind === 'farm' || l.kind === 'field') for (let x = l.x; x < l.x + extent(l)[0]; x++) for (let z = l.z; z < l.z + extent(l)[1]; z++) {
        const k = land.get(x, l.y, z), what = B.cropOf(k);
        if (!what) continue;
        had.add(what);
        if (w.sim.supported(x, l.y, z, k) !== true) throw new Error(`${what} at ${x} ${l.y} ${z} in ${q.key}`);
        const f = B.bears(k);
        expect(land.get(x, l.y - 1, z)).toBe(B.TILLED); // whatever somebody had sown there before
        if (f >= 0) expect([q.key, land.get(x + FACING[f]![0], l.y, z + FACING[f]![1]) & 255]).toEqual([q.key, B.GOURD]);
      }
    }
    expect([...all.values()].every((l) => l.size > 1)).toBe(true);
    expect(new Set([...all.values()].flatMap((l) => [...l])).size).toBeGreaterThan(5);
  }, 60000);
});
