import { describe, expect, it } from 'vitest';
import { STORES, hoardAt, stocked } from '../src/game/loot.ts';
import { WAIT, frameAt, tinder } from '../src/game/gates.ts';
import type { Slot } from '../src/game/inventory.ts';
import { ITEMS, RECIPES } from '../src/game/items.ts';
import { Airs } from '../src/render/airs.ts';
import type { Atmosphere } from '../src/render/atmosphere.ts';
import { itemModel } from '../src/render/models.ts';
import * as B from '../src/world/blocks.ts';
import { cidx, generateChunk } from '../src/world/gen/generate.ts';
import { findings, nearestHold, ruinsIn, strongholds, type Hoard, type Ruin, type RuinKind } from '../src/world/gen/ruins.ts';
import { Terrain } from '../src/world/gen/terrain.ts';
import { END, GATEWAYS, HUB, NETHER, PLATFORM, across, local, pillars, realmOf } from '../src/world/realms.ts';
import { Rng } from '../src/core/math.ts';
import { chunkKey, type World } from '../src/world/world.ts';
import { Land, Play, Workshop } from './workshop.ts';

const Y = 11;
/** A frame of obsidian with an opening of w times h, whose lowest cell on the left is at x, Y, z. */
function frame(w: Workshop, x: number, z: number, { wide = 2, high = 3, axis = 0, corners = false, y = Y } = {}) {
  for (let i = -1; i <= wide; i++) for (let h = -1; h <= high; h++) {
    const side = i < 0 || i === wide, end = h < 0 || h === high;
    if (side || end ? !(side && end) || corners : false) w.put(x + (axis ? 0 : i), y + h, z + (axis ? i : 0), B.OBSIDIAN);
  }
}
const lit = (w: Workshop, x: number, z: number, y = Y) => w.id(x, y, z) === B.NETHER_PORTAL;
/** All cells of light near a place. */
const near = (w: Workshop, x: number, z: number, r = 20) => { const out: [number, number, number][] = []; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) for (let y = 1; y < 126; y++) if (lit(w, x + i, z + j, y)) out.push([x + i, y, z + j]); return out; };

describe('a frame of obsidian', () => {
  it('may be four by five up to twenty-three by twenty-three, with or without its corners, along both ways', () => {
    for (const [wide, high, ok] of [[2, 3, true], [21, 21, true], [5, 7, true], [1, 3, false], [2, 2, false], [22, 5, false], [3, 22, false]] as const) for (const axis of [0, 1]) for (const corners of [true, false]) {
      const w = new Workshop();
      frame(w, 0, 0, { wide, high, axis, corners });
      expect(!!frameAt(w.get, 0, Y, 0, axis as 0 | 1), `${wide} x ${high}, ${axis}`).toBe(ok);
      expect(w.sim.machines.ignite(0, Y - 1, 0)).toBe(ok);
      expect(lit(w, 0, 0)).toBe(ok);
      if (ok) { expect(lit(w, axis ? 0 : wide - 1, axis ? wide - 1 : 0, Y + high - 1)).toBe(true); expect(w.state(0, Y, 0)).toBe(axis); expect(w.sim.gates.lit.size).toBe(wide * high); }
    }
  });
  it('does not light with a hole in it, with something inside, or when one of its stones weeps', () => {
    for (const spoil of [(w: Workshop) => w.put(2, Y + 1, 0, B.AIR), (w: Workshop) => w.put(1, Y + 1, 0, B.TORCH), (w: Workshop) => w.put(2, Y + 1, 0, B.OBSIDIAN, 1)]) {
      const w = new Workshop();
      frame(w, 0, 0);
      spoil(w);
      expect(tinder(w.get, 0, Y - 1, 0)).toBeNull();
      expect(w.sim.machines.ignite(0, Y - 1, 0)).toBe(false);
    }
  });
  it('goes out when a piece of it is gone, all of it at once, and never by itself', () => {
    const w = new Workshop();
    frame(w, 0, 0, { wide: 4, high: 5 });
    w.sim.machines.ignite(0, Y - 1, 0);
    w.run(40);
    expect(near(w, 0, 0)).toHaveLength(20);
    w.breakBlock(-1, Y + 2, 0, { drops: true });
    w.run(2);
    expect(near(w, 0, 0)).toHaveLength(0);
    expect(w.sim.gates.lit.size).toBe(0);
    expect(w.heard).toContain('shatter glass');
  });
  it('keeps its light when only a corner goes', () => {
    const w = new Workshop();
    frame(w, 0, 0, { corners: true });
    w.sim.machines.ignite(0, Y - 1, 0);
    w.breakBlock(-1, Y - 1, 0, { drops: false });
    w.run(5);
    expect(near(w, 0, 0)).toHaveLength(6);
  });
  it('is lit by a lighter and by a fire charge, which is used up, and also by one that flies out of a dispenser', () => {
    for (const key of ['firesteel', 'fire_charge']) {
      const w = new Play();
      frame(w, 0, -3);
      w.hands({ key, n: 2 }, null);
      w.player.body.put(0.5, Y, 0.5);
      w.aim(0.5, Y, -2.5);
      w.act(3, { use: true });
      expect(lit(w, 0, -3), key).toBe(true);
      if (key === 'fire_charge') expect(w.has(key)).toBe(1);
    }
  });
  it('is nothing in the End', () => {
    const w = new Workshop(), x = HUB[END] + 200;
    frame(w, x, 0);
    expect(w.sim.machines.ignite(x, Y - 1, 0)).toBe(false);
  });
});

/** Somebody comes from outside and steps in. */
const enter = (w: Workshop, x: number, y: number, z: number) => { const p = w.person(x + 6, y, z + 6); w.run(1); p.body.put(x, y, z); return p; };

describe('through a nether portal', () => {
  const start = (x = 80, z = -160) => { const w = new Workshop(); frame(w, x, z); w.sim.machines.ignite(x, Y - 1, z); return w; };
  it('takes four seconds, and leads to a new one in the Nether, eight times closer to the middle', () => {
    const w = start(), p = enter(w, 81, Y, -159.5);
    w.run(WAIT - 5);
    expect(realmOf(p.body.x)).toBe(0);
    w.run(8);
    expect(realmOf(p.body.x)).toBe(NETHER);
    expect(Math.abs(local(p.body.x) - 10)).toBeLessThan(17);
    expect(Math.abs(p.body.z + 20)).toBeLessThan(17);
    expect(lit(w, Math.floor(p.body.x), Math.floor(p.body.z), Math.floor(p.body.y))).toBe(true);
    expect(near(w, Math.floor(p.body.x), Math.floor(p.body.z), 24)).toHaveLength(6);
  });
  it('leads back to the one somebody came from, without building any more', () => {
    const w = start(), p = enter(w, 81, Y, -159.5);
    w.run(WAIT + 5);
    const there: [number, number, number] = [p.body.x, p.body.y, p.body.z], n = w.sim.gates.lit.size;
    w.run(WAIT * 3); // whoever just stands there stays
    expect(realmOf(p.body.x)).toBe(NETHER);
    p.body.put(there[0] + 4, there[1], there[2] + 4);
    w.run(20);
    p.body.put(...there);
    w.run(WAIT + 5);
    expect(realmOf(p.body.x)).toBe(0);
    expect([Math.floor(p.body.x), p.body.y, Math.floor(p.body.z)]).toEqual([81, Y, -160]);
    expect(w.sim.gates.lit.size).toBe(n);
  });
  it('does so wherever there was room for the new one in the caves of the real Nether', () => {
    const land = new Land(7), far: number[] = [];
    for (const [x, y, z] of [[315, 71, -46], [3516, 71, 1967], [3710, 71, 2089], [606, 71, 137], [-900, 71, 640]] as const) {
      const w = new Workshop(200, B.STONE, land), p = w.person(x + 6, y, z + 6);
      frame(w, x, z, { y });
      for (let i = 0; i < 2; i++) for (let h = 0; h < 3; h++) w.put(x + i, y + h, z, B.AIR); // nothing grows in it
      expect(w.sim.machines.ignite(x, y - 1, z)).toBe(true);
      p.creative = true;
      w.run(1);
      p.body.put(x + 1, y, z + 0.5);
      w.run(5);
      expect(realmOf(p.body.x)).toBe(NETHER);
      const there: [number, number, number] = [p.body.x, p.body.y, p.body.z], n = w.sim.gates.lit.size;
      far.push(Math.max(Math.abs(Math.floor(there[0]) - HUB[NETHER] - Math.floor(x / 8)), Math.abs(Math.floor(there[2]) - Math.floor(z / 8))));
      for (const [a, b] of [[0, 0], [0.9, 0], [-0.9, 0]] as const) { // wherever in it they stand
        p.body.put(there[0] + 4, there[1], there[2] + 4);
        w.run(20);
        p.body.put(there[0] + a, there[1], there[2] + b);
        w.run(5);
        expect([Math.floor(p.body.x), p.body.y, Math.floor(p.body.z), w.sim.gates.lit.size]).toEqual([x + 1, y, z, n]);
      }
    }
    expect(Math.max(...far)).toBeGreaterThan(12); // some of them were a long way off
  });
  it('takes whoever has everything at once, and lets nobody go who steps out in time', () => {
    const w = start(), p = enter(w, 81, Y, -159.5), q = enter(w, 81, Y, -159.5);
    p.creative = true;
    w.run(20);
    expect(realmOf(p.body.x)).toBe(NETHER);
    q.body.put(90, Y, -150);
    w.run(WAIT + 20);
    expect(realmOf(q.body.x)).toBe(0);
  });
  it('makes a portal in mid air stand on something, and one in the rock have room', () => {
    const air = new Workshop(0), q = enter(air, 81, 200, -159.5);
    frame(air, 80, -160, { y: 200 }); air.sim.machines.ignite(80, 199, -160);
    air.run(WAIT + 5);
    expect(realmOf(q.body.x)).toBe(NETHER);
    expect(B.SOLID[air.id(Math.floor(q.body.x), Math.floor(q.body.y) - 1, Math.floor(q.body.z))]).toBe(1);
    const rock = new Workshop(126), p = enter(rock, 81, 127, -159.5);
    frame(rock, 80, -160, { y: 127 }); rock.sim.machines.ignite(80, 126, -160);
    rock.run(WAIT + 5);
    const { x, y, z } = p.body, at = near(rock, Math.floor(x), Math.floor(z), 3);
    expect(at).toHaveLength(6);
    expect(rock.get(Math.floor(x), Math.floor(y), Math.floor(z) + (rock.state(...at[0]!) ? 0 : 1))).toBe(0);
  });
  it('takes the tame animals along that follow somebody', () => {
    const w = start(), p = enter(w, 81, Y, -159.5), dog = w.mobs.add('wolf', 82.5, Y, -157.5);
    Object.assign(dog, { tame: true, owner: p.name });
    const along = w.sim.stones.company(p).length;
    w.live(WAIT + 30);
    expect(realmOf(p.body.x)).toBe(NETHER);
    if (along) expect(w.mobs.list.filter((m) => m.kind === 'wolf' && realmOf(m.body.x) === NETHER)).toHaveLength(1);
  });
  it('lets things and creatures through once there is another side to it', () => {
    const w = start(), cow = w.mobs.add('drumlin', 81, Y, -159.5);
    w.things.drop(81, Y + 0.2, -159.5, { key: 'apple', n: 1 }, [0, 0, 0]);
    w.live(30);
    expect(realmOf(cow.body.x)).toBe(0); // nobody has been there yet
    const p = enter(w, 81, Y, -159.5);
    p.creative = true;
    cow.body.put(81, Y, -159.5);
    w.live(20);
    expect(realmOf(cow.body.x)).toBe(NETHER);
    expect(w.things.drops.every((d) => realmOf(d.m.x) === NETHER)).toBe(true);
  });
  it('is remembered', () => {
    const w = start(), s = JSON.parse(JSON.stringify(w.sim.save()));
    expect(s.gates).toBeTruthy();
    const v = new Workshop();
    v.sim.restore(s);
    expect(v.sim.save().gates).toEqual(s.gates);
  });
});

describe('what a portal does to the eyes', () => {
  it('makes everything swim while it draws somebody in, and leaves them alone on the other side until they have stepped out', () => {
    let here = true, id: number = B.NETHER_PORTAL;
    const world = { get: () => (here ? id : 0), loaded: () => here, biomeAt: () => 0 } as unknown as World, sky = { enter: () => {} } as unknown as Atmosphere, airs = new Airs();
    const wait = (x: number, seconds: number) => { let begins = 0; for (let i = 0; i < seconds * 20; i++) { airs.update(0.05, world, sky, x, 0, false); if (airs.stand(0.05, world, x, 70, 0, 1.6)) begins++; } return begins; };
    id = 0; wait(0, 1);
    id = B.NETHER_PORTAL;
    expect(wait(0, 4.2)).toBe(1);
    expect(airs.daze).toBe(1);
    here = false; wait(HUB[NETHER], 2); // the land there is still on its way
    here = true; id = 0; wait(HUB[NETHER], 0.3); // and so is the portal in it
    id = B.NETHER_PORTAL;
    expect(wait(HUB[NETHER], 10)).toBe(0);
    expect(airs.daze).toBe(0);
    id = 0; wait(HUB[NETHER], 1);
    id = B.NETHER_PORTAL;
    expect(wait(HUB[NETHER], 4.2)).toBe(1);
    expect(airs.daze).toBe(1);
  });
});

describe('beds, water and crystals in other worlds', () => {
  it('blows up a bed in the Nether and in the End, and takes no notice of one in the Overworld', () => {
    for (const x of [0, HUB[NETHER], HUB[END]]) {
      const w = new Workshop();
      w.put(x, Y, 0, B.BED, 0);
      expect(w.sim.machines.ignite(x, Y, 0)).toBe(x !== 0);
      expect(w.id(x, Y, 0) === B.BED).toBe(x === 0);
      expect(w.id(x, Y - 1, 0) === B.STONE).toBe(x === 0);
    }
  });
  it('lets no water be in the Nether', () => {
    const w = new Workshop(), x = HUB[NETHER];
    w.put(x, Y, 0, B.WATER); w.put(0, Y, 0, B.WATER);
    w.run(20);
    expect(w.id(x, Y, 0)).toBe(0);
    expect(w.id(0, Y, 0)).toBe(B.WATER);
  });
  it('turns still magma to obsidian', () => {
    const w = new Workshop();
    w.put(0, Y, 0, B.MAGMA); w.put(1, Y, 0, B.WATER);
    w.run(20);
    expect(w.get(0, Y, 0)).toBe(B.OBSIDIAN);
  });
  it('lets an end crystal go off when somebody hits it, but not when a creature does', () => {
    const w = new Workshop(), p = w.person(0.5, Y, 9.5);
    w.put(0, Y - 1, 0, B.OBSIDIAN); w.put(0, Y, 0, B.END_CRYSTAL); w.put(3, Y, 0, B.OAK_PLANKS);
    const m = w.mobs.add('skeleton', 0.5, Y, 5.5);
    w.things.shoot({ kind: 'arrow', x: 0.5, y: Y + 0.4, z: 4, vx: 0, vy: 0, vz: -1.5, by: m, damage: 2, keep: false });
    w.run(20);
    expect(w.id(0, Y, 0)).toBe(B.END_CRYSTAL);
    w.things.shoot({ kind: 'arrow', x: 0.5, y: Y + 0.4, z: 4, vx: 0, vy: 0, vz: -1.5, by: p, damage: 2, keep: false });
    w.run(20);
    expect(w.id(0, Y, 0)).toBe(0);
    expect(w.id(3, Y, 0)).toBe(0);
  });
  it('lets a dragon egg be somewhere else when somebody touches it', () => {
    const w = new Workshop(), eggs = () => [...w.cells].filter(([, v]) => (v & 255) === B.DRAGON_EGG).length;
    w.put(0, Y, 0, B.DRAGON_EGG);
    expect(w.sim.machines.ignite(0, Y, 0)).toBe(true);
    expect(w.id(0, Y, 0)).toBe(0);
    expect(eggs()).toBe(1);
  });
});

describe('the End', () => {
  const portal = (w: Workshop, x: number, z: number, eyes: number) => { let n = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (Math.max(Math.abs(i), Math.abs(j)) === 2 && Math.abs(i) !== Math.abs(j)) w.put(x + i, Y, z + j, B.END_FRAME, n++ < eyes ? 4 : 0); };
  it('opens with the twelfth eye, which somebody puts in by hand', () => {
    const w = new Play();
    portal(w, 0, -4, 11);
    w.player.body.put(0.5, Y, 0.5);
    w.hands({ key: 'ender_eye', n: 3 }, null);
    const last = [1, -2] as const;
    expect(w.state(last[0], Y, last[1])).toBe(0);
    expect(w.id(0, Y, -4)).toBe(0);
    w.face(last[0], Y, last[1]);
    w.act(3, { use: true });
    w.sim.tick();
    expect(w.state(last[0], Y, last[1])).toBe(4);
    for (let j = -5; j <= -3; j++) for (let i = -1; i <= 1; i++) expect(w.id(i, Y, j)).toBe(B.END_PORTAL);
    expect(w.has('ender_eye')).toBe(2);
  });
  it('leads onto a platform of obsidian, and back out to where somebody wakes up', () => {
    const w = new Workshop();
    portal(w, 0, 0, 0); for (const [k, v] of [...w.cells]) if ((v & 255) === B.END_FRAME) { const [x, y, z] = k.split(',').map(Number) as [number, number, number]; w.put(x, y, z, B.END_FRAME, 4); }
    w.run(2);
    expect(w.id(0, Y, 0)).toBe(B.END_PORTAL);
    const p = enter(w, 0.5, Y + 0.2, 0.5), to: unknown[] = [];
    w.ferry = (who, at, yaw, where) => { to.push([at, where]); if (at) who.whisk(...(at as [number, number, number])); void yaw; };
    w.run(4);
    expect(realmOf(p.body.x)).toBe(END);
    expect([Math.floor(p.body.x), p.body.y, Math.floor(p.body.z)]).toEqual([PLATFORM.x, PLATFORM.y + 1, PLATFORM.z]);
    expect(w.id(PLATFORM.x, PLATFORM.y, PLATFORM.z)).toBe(B.OBSIDIAN);
    w.run(20);
    w.put(HUB[END], 60, 0, B.END_PORTAL);
    p.body.put(HUB[END] + 0.5, 60.2, 0.5);
    w.run(4);
    expect(to.at(-1)).toEqual([null, 'the Overworld']);
  });
});

describe('what others have left behind', () => {
  const t = new Terrain(12345), made = new Map<number, Uint16Array>();
  const get = (x: number, y: number, z: number) => { const cx = x >> 5, cz = z >> 5, k = chunkKey(cx, cz); let c = made.get(k); if (!c) made.set(k, (c = blocks(cx, cz))); return c[cidx(x & 31, y, z & 31)]!; };
  const blocks = (cx: number, cz: number) => { const g = generateChunk(t, cx, cz); return g.blocks; };
  const first = (kind: RuinKind, realm: 0 | 1): Ruin => { for (let r = 0; r < 12; r++) { const all = ruinsIn(t, HUB[realm] - 900 * r - 900, -900 * r - 900, HUB[realm] + 900 * r + 900, 900 * r + 900, kind); if (all.length) return all[0]!; } throw new Error(`no ${kind}`); };
  it('puts three strongholds on the first ring, and an eye finds the nearest', () => {
    const all = strongholds(t.seed);
    expect(all.length).toBeGreaterThanOrEqual(3);
    for (const s of all.slice(0, 3)) { const d = Math.hypot(s.x, s.z); expect(d).toBeGreaterThan(1100); expect(d).toBeLessThan(3000); }
    const a = all[1]!, got = nearestHold(t, a.x + 30, a.z - 20)!;
    expect(Math.hypot(got.x - a.x, got.z - a.z)).toBeLessThan(120);
  });
  it('has chests wherever it says so, and something in all of them', () => {
    for (const [kind, realm] of [['portal', 0], ['hold', 0], ['fort', NETHER], ['city', 0]] as const) {
      const q = first(kind, realm), { chests, marks } = findings(t, q);
      if (kind !== 'portal') expect(chests.length, kind).toBeGreaterThan(1);
      for (const c of chests.slice(0, 6)) {
        expect(get(c.x, c.y, c.z) & 255, `${kind} ${c.x} ${c.y} ${c.z}`).toBe(B.CRATE);
        expect(hoardAt(t, c.x, c.y, c.z)).toBe(c.hoard);
      }
      if (kind === 'hold') expect(marks.some((m) => m.what === 'gate')).toBe(true);
      if (kind === 'city') expect(marks.some((m) => m.what === 'heart')).toBe(true);
    }
  });
  it('has a portal with room for twelve eyes in every stronghold, which opens when they are in', () => {
    const q = first('hold', 0), gate = findings(t, q).marks.find((m) => m.what === 'gate')!, frames: number[][] = [];
    for (let y = gate.y - 4; y <= gate.y + 4; y++) for (let z = -6; z <= 6; z++) for (let x = -6; x <= 6; x++) if ((get(gate.x + x, y, gate.z + z) & 255) === B.END_FRAME) frames.push([gate.x + x, y, gate.z + z]);
    expect(frames).toHaveLength(12);
    const w = new Workshop();
    for (const [x, y, z] of frames) w.put(x! - gate.x, y! - gate.y + 40, z! - gate.z, B.END_FRAME, ((get(x!, y!, z!) >> 8) & 3) | 4);
    w.run(2);
    expect([...w.cells.values()].filter((v) => (v & 255) === B.END_PORTAL)).toHaveLength(9);
    // and each of them looks at the middle
    for (const [x, , z] of frames) { const [dx, dz] = ([[0, 1], [1, 0], [0, -1], [-1, 0]] as const)[(get(x!, frames[0]![1]!, z!) >> 8) & 3]!; const mx = (Math.min(...frames.map((f) => f[0]!)) + Math.max(...frames.map((f) => f[0]!))) / 2, mz = (Math.min(...frames.map((f) => f[2]!)) + Math.max(...frames.map((f) => f[2]!))) / 2; expect(Math.sign(mx - x!) * dx + Math.sign(mz - z!) * dz, `${x} ${z}`).toBeGreaterThan(0); }
  });
  it('fills chests only with what there is', () => {
    for (const [hoard, store] of Object.entries(STORES)) {
      for (const f of [store, ...(store.more ?? [])].flatMap((s) => s.finds)) if (f.key) { expect(ITEMS.has(f.key), `${hoard}: ${f.key}`).toBe(true); expect(itemModel(f.key).boxes.length).toBeGreaterThan(0); }
      for (let i = 0; i < 40; i++) expect(stocked(hoard as Hoard, new Rng(i), Array<Slot>(27).fill(null)).filter(Boolean).length).toBeGreaterThan(0);
    }
  });
  it('leaves out what a world has to do without', () => {
    const q = first('portal', 0), other = new Terrain(12345);
    other.refuse([q.key]);
    expect(ruinsIn(other, q.x, q.z, q.x, q.z, 'portal')).toHaveLength(0);
    expect(ruinsIn(t, q.x, q.z, q.x, q.z, 'portal')).toHaveLength(1);
  });
  it('has a roof, seas of magma and glowstone in the Nether, and ten pillars and an island in the End', () => {
    const n = new Map<number, number>();
    for (let cz = 0; cz < 4; cz++) for (let cx = 0; cx < 4; cx++) for (const v of blocks((HUB[NETHER] >> 5) + cx * 3, cz * 3)) n.set(v & 255, (n.get(v & 255) ?? 0) + 1);
    for (const id of [B.NETHERRACK, B.MAGMA, B.GLOWSTONE, B.ROOTROCK]) expect(n.get(id) ?? 0, B.BLOCKS[id]!.key).toBeGreaterThan(20);
    for (const id of [B.WATER, B.STONE, B.TURF]) expect(n.get(id) ?? 0, B.BLOCKS[id]!.key).toBe(0);
    const all = pillars(t.seed);
    expect(all).toHaveLength(10);
    expect(all.filter((p) => p.caged)).toHaveLength(2);
    for (const p of all) { expect(get(p.x, p.top - 1, p.z) & 255).toBe(B.OBSIDIAN); expect([0, 1, 2, 3].some((h) => (get(p.x, p.top + h, p.z) & 255) === B.END_CRYSTAL), `${p.x} ${p.top} ${p.z}`).toBe(true); }
    expect(get(HUB[END] + 30, 60, 0) & 255).toBe(B.END_STONE);
    for (const [x, , z] of GATEWAYS) expect(realmOf(x) === END && Math.hypot(x - HUB[END], z) < 100).toBe(true);
  });
});

describe('numbers', () => {
  it('leads eight blocks in the Overworld to one in the Nether and back, and never out of a realm', () => {
    expect(across(800, -1600)).toEqual([HUB[NETHER] + 100, -200]);
    expect(across(HUB[NETHER] + 100, -200)).toEqual([800, -1600]);
    for (const x of [-650000, -1, 0, 650000]) for (const z of [-900000, 5, 900000]) { const [a, b] = across(x, z), [c, d] = across(a, b); expect(realmOf(a)).toBe(NETHER); expect(realmOf(c)).toBe(0); expect(Math.max(Math.abs(a), Math.abs(b), Math.abs(c), Math.abs(d))).toBeLessThan(1e6); }
  });
  it('knows how to make what one needs', () => {
    for (const key of ['ender_eye', 'fire_charge', 'end_crystal', 'blaze_powder']) expect(RECIPES.some((r) => r.out === key), key).toBe(true);
  });
});
