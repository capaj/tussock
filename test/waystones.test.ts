import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mob } from '../src/entity/mobs.ts';
import type { Game } from '../src/game/game.ts';
import { free } from '../src/game/physics.ts';
import { FACING, pos, unX, unY, unZ } from '../src/game/places.ts';
import { furnish, isPoor, neglect } from '../src/game/homes.ts';
import { craft } from '../src/game/items.ts';
import { DEAREST, HERE, LONGEST, WARM, away, christened, doorstep, fare, type Doorstep } from '../src/game/waystones.ts';
import { Naming, Stones } from '../src/ui/stones.ts';
import { ownTaps } from '../src/ui/touch.ts';
import * as B from '../src/world/blocks.ts';
import { cidx } from '../src/world/gen/generate.ts';
import { homesteadAt } from '../src/world/gen/structures.ts';
import { SEA, Terrain } from '../src/world/gen/terrain.ts';
import { chunkKey } from '../src/world/world.ts';
import { openPage, page, type El } from './page.ts';
import { Land, Play, Workshop, type Dummy } from './workshop.ts';

const Y = 11;
/** A workshop that remembers who was told about which waystone. */
class Quarry extends Workshop {
  readonly marks: [k: number, who: string[]][] = [];
  override marked(k: number, who: readonly string[]) { this.marks.push([k, [...who]]); }
  somebody(name: string, x = 0.5, z = 0.5) { const p = this.person(x, Y, z); p.name = name; return p; }
  /** Puts one up that nobody has anything to do with. */
  stone(x: number, z: number, facing = 0, y = Y) { this.world.set(x, y, z, B.voxel(B.WAYSTONE, facing)); this.world.set(x, y + 1, z, B.voxel(B.WAYSTONE, facing | 8)); return pos(x, y, z); }
  get stones() { return this.sim.stones; }
}
const names = (w: Quarry, p: Dummy) => w.stones.of(p).map(([, s]) => s.name).sort();

describe('waystones', () => {
  it('are known at once to whoever puts one up, and to everybody else once they touch it', () => {
    const w = new Quarry(), ada = w.somebody('Ada'), ben = w.somebody('Ben'), k = w.stone(5, 5);
    w.sim.placed(5, Y, 5, B.WAYSTONE, ada);
    expect([w.stones.knows(ada, k), w.stones.owns(ada, k), w.stones.knows(ben, k), w.marks]).toEqual([true, true, false, [[k, ['ada']]]]);
    expect(w.stones.wake(ben, k)).toMatchObject({ owner: 'ada', known: new Set(['ada', 'ben']) });
    expect([w.stones.knows(ben, k), w.stones.owns(ben, k), w.marks.at(-1)]).toEqual([true, false, [k, ['ben']]]);
    w.stones.wake(ben, k); // which tells nobody anything new
    expect(w.marks.length).toBe(2);
    expect(w.stones.wake(ben, pos(6, Y, 5))).toBeNull();
    expect([w.stones.foot(5, Y, 5), w.stones.foot(5, Y + 1, 5), w.stones.foot(5, Y + 2, 5)]).toEqual([k, k, null]);
  });
  it('get their name from whoever was there first, or from anybody in a creative world', () => {
    const w = new Quarry(), ada = w.somebody('Ada'), ben = w.somebody('Ben'), k = w.stone(5, 5);
    w.stones.wake(ben, k); w.stones.wake(ada, k);
    expect([w.stones.owns(ada, k), w.stones.rename(ada, k, 'Mine')]).toEqual([false, false]);
    w.marks.length = 0;
    expect([w.stones.rename(ben, k, '  The   old\nmill '), names(w, ada), w.marks]).toEqual([true, ['The old mill'], [[k, ['ben', 'ada']]]]);
    expect([w.stones.rename(ben, k, ' \t'), names(w, ben)]).toEqual([false, ['The old mill']]);
    ada.creative = true;
    expect([w.stones.rename(ada, k, 'Mine'), names(w, ben)]).toEqual([true, ['Mine']]);
  });
  it('have names that are short and clean, and each its own', () => {
    expect([christened('Home'), christened('\u0000\u0007 '), christened('x'.repeat(90)).length, christened(`${'y'.repeat(LONGEST - 1)} z`).length]).toEqual(['Home', '', LONGEST, LONGEST - 1]);
    const w = new Quarry(), p = w.somebody('Ada');
    for (let i = 0; i < 1500; i++) w.stones.hear(p, pos(i, Y, 0), w.stones.someName(), false);
    expect(new Set(names(w, p)).size).toBe(1500);
    expect(Math.max(...names(w, p).map((n) => n.length))).toBeLessThanOrEqual(LONGEST);
  });
  it('are gone for everybody when one is broken, whichever half it was', () => {
    for (const h of [0, 1]) {
      const w = new Quarry(), ada = w.somebody('Ada'), ben = w.somebody('Ben'), k = w.stone(5, 5), other = w.stone(9, 5);
      for (const p of [ada, ben]) for (const q of [k, other]) w.stones.wake(p, q);
      w.marks.length = 0;
      w.breakBlock(5, Y + h, 5, { drops: true });
      w.run(2);
      expect([w.id(5, Y, 5), w.id(5, Y + 1, 5), w.things.drops.map((d) => [d.s.key, d.s.n])]).toEqual([0, 0, [['waystone', 1]]]);
      expect([w.marks, w.stones.of(ada).length, w.stones.of(ben).length, w.stones.all.has(k)]).toEqual([[[k, ['ada', 'ben']]], 1, 1, false]);
    }
  });
  it('keep their name while one only turns or grows over', () => {
    const w = new Quarry(), ada = w.somebody('Ada'), k = w.stone(5, 5);
    w.stones.wake(ada, k); w.stones.rename(ada, k, 'Home');
    w.world.set(5, Y, 5, B.voxel(B.WAYSTONE, 1 | 4));
    expect(names(w, ada)).toEqual(['Home']);
  });
  it('can be struck off by one person without the others noticing', () => {
    const w = new Quarry(), ada = w.somebody('Ada'), ben = w.somebody('Ben'), k = w.stone(5, 5);
    w.stones.wake(ada, k); w.stones.wake(ben, k);
    w.marks.length = 0;
    w.stones.forget(ada, k); w.stones.forget(ada, k);
    expect([names(w, ada).length, names(w, ben).length, w.marks]).toEqual([0, 1, [[k, ['ada']]]]);
    w.stones.wake(ada, k);
    expect([names(w, ada), w.stones.owns(ada, k)]).toEqual([names(w, ben), true]); // it is still theirs
  });
  it('are saved with everything that belongs to them, and whatever is no name becomes one', () => {
    const w = new Quarry(), ada = w.somebody('Ada'), k = w.stone(5, 5), v = new Quarry();
    w.stones.wake(ada, k); w.stones.rename(ada, k, 'Home'); w.stone(9, 9);
    v.stones.restore(JSON.parse(JSON.stringify(w.stones.save())));
    expect([...v.stones.all]).toEqual([...w.stones.all]);
    expect(v.stones.all.get(k)).toEqual({ name: 'Home', owner: 'ada', known: new Set(['ada']) });
    v.stones.restore([[pos(1, 2, 3), '\n', 5, ['ada', 7]], ['x', 'Nowhere', null, []], [pos(4, 5, 6), 'No list', null, 'ada']] as never);
    expect(v.stones.all.size).toBe(3);
    expect(v.stones.all.get(pos(1, 2, 3))).toEqual({ name: expect.stringMatching(/\w/), owner: null, known: new Set(['ada']) });
  });
  it('know which one is closest to somebody', () => {
    const w = new Quarry(), ada = w.somebody('Ada'), [a, b] = [w.stone(5, 5), w.stone(-40, 5)];
    expect(w.stones.nearest(ada)).toBeNull();
    w.stones.wake(ada, b);
    expect(w.stones.nearest(ada)).toBe(b);
    w.stones.wake(ada, a);
    expect(w.stones.nearest(ada)).toBe(a);
    ada.body.put(-30, Y, 5);
    expect(w.stones.nearest(ada)).toBe(b);
  });
  it('are made from what one brings home from the depths', () => {
    const at = (rows: string, of: Record<string, string>) => craft([...rows].map((c) => of[c] ?? null), 3)?.out;
    expect(at(' S SWSOOO', { S: 'ashlar', W: 'warp_stone', O: 'basalt' })).toBe('waystone');
    expect(at('CPCPMPCPC', { C: 'crystal_shard', P: 'flicker_pearl', M: 'penny' })).toBe('warp_stone');
    expect([at('CIC F PPP', { C: 'copper_ingot', I: 'ink', F: 'flicker_pearl', P: 'paper' }), at('CICPPP   ', { C: 'copper_ingot', I: 'ink', P: 'paper' })]).toEqual(['warp_scroll', 'return_scroll']);
  });
});

describe('what a journey costs', () => {
  it('is a point for every hundred blocks, rounded down, and never more than twenty-seven', () => {
    const from = { x: 0.5, y: Y, z: 0.5 };
    expect([0, 99, 100, 199, 200, 2699, 2700, 90000].map((x) => fare(from, pos(x, Y, 0)))).toEqual([0, 0, 1, 1, 2, 26, DEAREST, DEAREST]);
    expect([away(from, pos(3, Y, 4)), away(from, pos(0, Y + 7, 0))]).toEqual([5, 7]);
  });
  it('goes from the level one has reached into the ones before', () => {
    const { player: p } = new Play();
    p.learn(72);
    expect([p.level, p.bar, p.points]).toEqual([6, 0, 72]);
    p.lose(4);
    expect([p.level, p.points, p.bar]).toEqual([5, 68, expect.closeTo(13 / 17, 6)]);
    p.learn(4);
    expect([p.level, p.points]).toEqual([6, 72]);
    for (const [had, lost] of [[1, 1], [500, 27], [1395, 27], [5000, 1], [30, 0]] as const) { const q = new Play().player; q.learn(had); q.lose(lost); expect([had, q.points]).toEqual([had, had - lost]); q.learn(lost); expect(q.points).toBe(had); }
    p.lose(9999);
    expect([p.level, p.bar, p.points]).toEqual([0, 0, 0]);
  });
});

/** Which way somebody looks who stands there. */
const ahead = (d: { yaw: number }) => [Math.round(-Math.sin(d.yaw)), Math.round(-Math.cos(d.yaw))].map((v) => v || 0);

describe('arriving at a waystone', () => {
  const wall = (w: Workshop, x: number, z: number, h = 3) => { for (let i = 0; i < h; i++) w.put(x, Y + i, z, B.STONE); };
  const fine = (w: Workshop, d: Doorstep, wide = 0.6, tall = 1.8) => { expect(free(w.get, d.x, d.y, d.z, wide, tall)).toBe(true); expect(free(w.get, d.x, d.y - 0.1, d.z, wide, 0.1)).toBe(false); };

  it('puts one in front of it, with the world before their eyes', () => {
    for (const f of [0, 1, 2, 3]) {
      const w = new Quarry(), k = w.stone(5, 5, f), d = w.stones.landing(k);
      expect(d).toMatchObject({ x: 5.5 + FACING[f]![0], z: 5.5 + FACING[f]![1] });
      expect([d.y, ahead(d)]).toEqual([expect.closeTo(Y, 3), [...FACING[f]!]]);
      expect(d).toMatchObject({ ...doorstep(k, B.voxel(B.WAYSTONE, f)), y: d.y }); // as was promised while nobody knew what is there
      fine(w, d);
    }
  });
  it('finds another side when somebody has built or stands there', () => {
    const w = new Quarry(), k = w.stone(5, 5);
    const first = w.stones.landing(k, [{ x: 5.5, y: Y, z: 6.5 }]);
    expect([first.x === 5.5 && first.z === 6.5, Math.hypot(first.x - 5.5, first.z - 6.5) < 1.6]).toEqual([false, true]);
    fine(w, first);
    for (const x of [4, 5, 6]) wall(w, x, 6);
    const aside = w.stones.landing(k);
    expect(Math.abs(aside.x - 5.5)).toBeCloseTo(1, 5);
    fine(w, aside);
    wall(w, 4, 5); wall(w, 6, 5);
    const behind = w.stones.landing(k);
    expect([behind.z < 5, ahead(behind)]).toEqual([true, [0, -1]]);
    fine(w, behind);
    for (const x of [4, 5, 6]) wall(w, x, 4);
    const above = w.stones.landing(k);
    expect([above.x, above.z, above.y > Y + 1.5]).toEqual([5.5, 5.5, true]);
    w.put(5, Y + 3, 5, B.STONE); w.put(5, Y + 2, 5, B.STONE);
    expect(w.stones.landing(k)).toEqual(doorstep(k, w.get(5, Y, 5))); // walled in altogether: they will have to dig
  });
  it('lets nobody fall down a cliff or into magma', () => {
    const w = new Quarry(), k = w.stone(5, 5);
    for (let z = 6; z < 9; z++) for (let x = 2; x < 9; x++) for (let y = 0; y < Y; y++) w.put(x, y, z, 0);
    const d = w.stones.landing(k);
    expect(d.z).toBeLessThan(6);
    fine(w, d);
    const hot = new Quarry(), q = hot.stone(5, 5);
    for (const x of [4, 5, 6]) hot.put(x, Y - 1, 6, B.MAGMA);
    const e = hot.stones.landing(q);
    expect(hot.id(Math.floor(e.x), Y - 1, Math.floor(e.z))).toBe(B.STONE);
  });
  it('waits for the land, and until then only knows where the front is', () => {
    const w = new Quarry(), k = w.stone(5, 5, 1);
    for (const z of [4, 5, 6]) wall(w, 6, z);
    w.world.loaded = () => false;
    expect([w.stones.there(k), w.stones.landing(k)]).toEqual([false, doorstep(k, w.get(5, Y, 5))]);
    w.world.loaded = () => true;
    expect([w.stones.there(k), w.stones.landing(k).x]).toEqual([true, expect.not.closeTo(6.5, 1)]);
  });
});

describe('the animals of whoever travels', () => {
  const party = () => {
    const w = new Quarry(), ada = w.somebody('Ada'), ben = w.somebody('Ben', 3.5), near = w.stone(0, 3), far = w.stone(300, 5, 2);
    w.stones.wake(ada, near); w.stones.wake(ada, far);
    const add = (kind: Parameters<typeof w.mobs.add>[0], x: number, z: number, owner: string | null = null) => { const m = w.mobs.add(kind, x, Y, z); m.owner = owner; return m; };
    return { w, ada, ben, far, add };
  };
  const at = (m: Mob, k: number) => Math.hypot(m.body.x - unX(k) - 0.5, m.body.z - unZ(k) - 0.5);

  it('come along when they are led, ridden or follow, and nobody else does', () => {
    const { w, ada, ben, add } = party(), led = add('shagbrow', 2.5, 0.5), dog = add('wolf', -1.5, 0.5, 'ada'), sits = add('wolf', -2.5, 0.5, 'ada'), horse = add('horse', 0.5, -1.5, 'ada');
    const wild = add('wolf', 1.5, -2.5), hers = add('wolf', 1.5, -3.5, 'ben'), lost = add('cat', 0.5, 40.5, 'ada'), cow = add('shagbrow', 3.5, 2.5);
    w.tethers.use(ada, led, 'rope'); w.tethers.use(ben, cow, 'rope');
    expect(sits.order(ada)).toBe(true);
    const who = () => new Set(w.stones.company(ada));
    expect(who()).toEqual(new Set([led, dog]));
    horse.saddled = true; horse.rider = ada;
    expect(who()).toEqual(new Set([led, dog, horse]));
    horse.rider = ben; led.body.put(12, Y, 0.5);
    expect(who()).toEqual(new Set([dog]));
    expect([wild, hers, lost].some((m) => who().has(m))).toBe(false);
  });
  it('arrive at its sides, the same as ever, and on the same rope', () => {
    const { w, ada, far, add } = party(), led = add('shagbrow', 2.5, 0.5), dog = add('wolf', -1.5, 0.5, 'ada'), stays = add('shagbrow', 2.5, -2.5);
    led.hp = 7; w.tethers.use(ada, led, 'rope');
    const along = w.stones.company(ada), seeds = along.map((m) => m.seed);
    const d = w.stones.landing(far);
    expect(w.tethers.part(ada, along)).toBe(0);
    ada.body.put(d.x, d.y, d.z);
    w.stones.bring(ada, along, far);
    w.live(3);
    const there = w.mobs.list.filter((m) => seeds.includes(m.seed));
    expect(there.map((m) => [m.kind, m.owner, m.hp]).sort()).toEqual([['shagbrow', null, 7], ['wolf', 'ada', dog.hp]]);
    for (const m of there) { expect(at(m, far)).toBeLessThan(5.5); expect(free(w.get, m.body.x, m.body.y + 0.01, m.body.z, m.body.w, m.body.h)).toBe(true); expect(Math.hypot(m.body.x - d.x, m.body.z - d.z)).toBeGreaterThan(0.7); }
    expect(w.tethers.all(ada).map((t) => (w.tethers.other(t, ada) as Mob).seed)).toEqual([led.seed]);
    expect(w.mobs.list.filter((m) => m.kind === 'shagbrow').length).toBe(2);
    expect(w.mobs.list).toContain(stays);
    w.live(60); // and the rope holds
    expect([w.tethers.all(ada).length, w.things.drops.length]).toEqual([1, 0]);
  });
  it('are put where there is room as soon as the land has come up', () => {
    const { w, ada, far, add } = party(), led = add('shagbrow', 2.5, 0.5);
    w.tethers.use(ada, led, 'rope');
    for (const i of [-1, 0, 1]) for (let h = 0; h < 3; h++) w.put(300 + i, Y + h, 4, B.STONE); // in front of it, where the way ends for all anybody knows
    const loaded = w.world.loaded, laid: unknown[] = [], { lay } = w.mobs;
    w.world.loaded = (x: number) => x < 200;
    w.mobs.lay = (s) => { laid.push(s); };
    const along = w.stones.company(ada), d = w.stones.landing(far);
    ada.body.put(d.x, d.y, d.z);
    w.stones.bring(ada, along, far);
    w.live(5);
    expect([w.mobs.list.length, laid.length]).toEqual([0, 1]); // it waits with the piece of land it belongs to
    w.world.loaded = loaded; w.mobs.lay = lay;
    for (const s of laid) w.mobs.lay(s as Parameters<typeof lay>[0]);
    w.live(2);
    const [m] = w.mobs.list;
    expect(free(w.get, m!.body.x, m!.body.y + 0.01, m!.body.z, m!.body.w, m!.body.h)).toBe(true);
    expect([at(m!, far) < 5.5, w.tethers.all(ada).length]).toEqual([true, 1]);
  });
});

describe('waystones of old', () => {
  /** Real land as nobody has seen it yet, which remembers what changes in it. */
  const wilds = (seed: number) => {
    const land = new Land(seed), w = new Quarry(10, B.STONE, land), edits = new Map<number, Map<number, number>>(), { set } = w.world;
    const note = (x: number, y: number, z: number, v: number) => { const c = chunkKey(x >> 5, z >> 5); let e = edits.get(c); if (!e) edits.set(c, (e = new Map())); e.set(cidx(x & 31, y, z & 31), v); };
    Object.assign(w.world, { seed, terrain: new Terrain(seed), edits, set: (x: number, y: number, z: number, v: number) => { const done = set(x, y, z, v); if (done) note(x, y, z, v); return done; } });
    /** So much of it comes up, and is looked at. */
    const look = (r: number, cx = 0, cz = 0) => { for (let j = -r; j < r; j++) for (let i = -r; i < r; i++) w.stones.arrive({ cx: cx + i, cz: cz + j } as never); for (let i = 0; i < 20; i++) { w.tick++; w.stones.tick(); } return [...w.stones.all.keys()]; };
    return { w, land, look };
  };

  it('stand on firm, level ground beside homes and out in the open, a few hundred blocks apart', () => {
    let all = 0, open = 0;
    for (const seed of [7, 21]) {
      const { w, land, look } = wilds(seed), found = look(28);
      const wild = (k: number) => w.get(unX(k), unY(k) - 1, unZ(k)) !== land.get(unX(k), unY(k) - 1, unZ(k)); // whoever put those up laid stones around them
      all += found.length;
      open += found.filter(wild).length;
      for (const k of found) {
        const [x, y, z] = [unX(k), unY(k), unZ(k)];
        expect(w.get(x, y, z) & 255).toBe(B.WAYSTONE);
        expect([(w.get(x, y, z) >> 8) & 12, (w.get(x, y + 1, z) >> 8) & 12]).toEqual([4, 12]); // both halves, overgrown
        expect(B.SOLID[w.get(x, y - 1, z) & 255]).toBe(1);
        expect(y).toBeGreaterThan(SEA - 1);
        expect(w.stones.all.get(k)).toMatchObject({ owner: null, known: new Set() });
        const d = w.stones.landing(k);
        expect(free(w.get, d.x, d.y, d.z, 0.6, 1.8)).toBe(true);
      }
      const near = found.filter(wild).map((k) => Math.min(...found.filter((q) => q !== k).map((q) => Math.hypot(unX(q) - unX(k), unZ(q) - unZ(k)))));
      expect(Math.min(...near)).toBeGreaterThan(100); // nobody needs two of them within sight
    }
    // 3.2 km² each
    expect(all).toBeGreaterThan(30); expect(all).toBeLessThan(90);
    expect(open).toBeGreaterThan(5); expect(open).toBeLessThan(all - 5);
  });
  it('are there once: broken ones stay away, and where somebody has built none appears', () => {
    const one = wilds(7), found = one.look(28), [k] = found, [x, y, z] = [unX(k!), unY(k!), unZ(k!)];
    one.w.breakBlock(x, y, z, { drops: true });
    expect(one.look(28).length).toBe(found.length - 1);
    const two = wilds(7);
    two.w.world.set(x + 2, y, z + 1, B.CRATE);
    expect(two.look(28)).not.toContain(k);
    expect(two.w.stones.all.size).toBe(found.length - 1);
  });
  it('do not come up through somebody who stands there, nor through an animal', () => {
    const [k] = wilds(7).look(28), at = [unX(k!) + 0.5, unY(k!), unZ(k!) + 0.5] as const;
    for (const who of [(w: Quarry) => w.somebody('Ada'), (w: Quarry) => w.mobs.add('hen', ...at)]) {
      const { w, look } = wilds(7), { body } = who(w);
      body.put(...at);
      expect(look(28)).not.toContain(k);
      body.put(at[0] + 9, at[1], at[2]);
      for (let i = 0; i < 20; i++) { w.tick++; w.stones.tick(); }
      expect([...w.stones.all.keys()]).toContain(k);
    }
  });
  it('stand beside homes no matter how long people have been living there, unless there is something new outside', () => {
    const bare = wilds(7).look(28).sort(), { w, look } = wilds(7), t = new Terrain(7), fenced = wilds(7);
    let homes = 0, poor = 0;
    for (let j = -4; j < 4; j++) for (let i = -4; i < 4; i++) {
      const s = homesteadAt(t, i, j);
      if (!s) continue;
      const [x, y, z] = [s.x + (s.w >> 1), s.y, s.z + s.d], set = (...a: [number, number, number, number]) => w.world.set(...a);
      homes++; if (isPoor(s)) poor++;
      for (const a of (isPoor(s) ? neglect : furnish)(s, w.get).sets) set(...a);
      for (const h of [0, 1]) set(x, y + h, z - 1, B.voxel(B.DOOR, (h * 8) | 4)); // somebody has gone out
      set(x + 1, y - 2, z, B.TURF); set(x - 3, y - 1, z + 3, B.DIRT); set(x - 1, y, z + 3, B.AIR); set(x - 4, y, z + 4, B.TALLGRASS); // grass spreads, a sheep has some of it
      set(x - 4, y, z + 1, B.SNOW_LAYER); set(x - 2, y - 1, z + 2, B.DIRT); // the last one right where a waystone may stand
      fenced.w.world.set(x - 4, y, z + 3, B.FENCE);
    }
    expect([homes > 25, poor > 2, bare.length > 15]).toEqual([true, true, true]);
    expect(look(28).sort()).toEqual(bare);
    const open = bare.filter((k) => ![-4, -3, -2, -1, 0, 1, 2, 3].some((j) => [-4, -3, -2, -1, 0, 1, 2, 3].some((i) => { const s = homesteadAt(t, i, j); return !!s && Math.hypot(s.x - unX(k), s.z - unZ(k)) < 20; })));
    expect(open.length).toBeLessThan(bare.length - 5);
    expect(fenced.look(28).sort()).toEqual(open);
  });
});

describe('what carries one to a waystone from anywhere', () => {
  /** Somebody with a warp stone or a scroll in their hand. */
  const holding = (key: string, n = 1) => {
    const w = new Play(), lists: unknown[][] = [], ways: unknown[][] = [];
    Object.assign(w.ui, { stones: (...a: unknown[]) => { lists.push(a); }, christen: () => {} });
    Object.assign(w, { warp: (...a: unknown[]) => { ways.push(a); } });
    w.hands({ key, n }, null);
    w.player.pitch = 1; // at the sky
    const put = (x: number, z: number) => { w.world.set(x, Y, z, B.voxel(B.WAYSTONE, 0)); w.world.set(x, Y + 1, z, B.voxel(B.WAYSTONE, 8)); const k = pos(x, Y, z); w.sim.stones.wake(w.player as never, k); return k; };
    /** The button goes down and stays there for so long. */
    const press = (ticks: number) => { w.use.usePressed = true; for (let i = 0; i < ticks; i++) { w.act(1); w.use.useHeld = true; } };
    return { w, lists, ways, put, press };
  };
  it('has to be held up for a while, and then asks where to', () => {
    const { w, lists, ways, put } = holding('warp_stone');
    put(60, 0);
    w.act(WARM, { use: true });
    expect([w.use.calling > 0, lists]).toEqual([true, []]);
    w.act(3, { use: false });
    expect([w.use.calling, lists]).toEqual([0, []]); // let go too early
    w.use.usePressed = true;
    for (let i = 0; i < WARM + 60; i++) { w.use.useHeld = true; w.tick++; w.use.tick(); }
    expect([lists, ways, w.use.calling]).toEqual([[[null, 'warp_stone']], [], 0]); // and asks once, however long the button stays down
  });
  it('is interrupted by a blow, but not by one from before', () => {
    const { w, lists, put } = holding('warp_scroll'), { player: p } = w, on = (n: number) => { for (let i = 0; i < n; i++) { w.use.useHeld = true; w.tick++; p.tick({ forward: 0, strafe: 0, jump: false, sneak: false, sprint: false } as never); w.use.tick(); } };
    put(60, 0);
    p.hurt(1, 'a test');
    w.use.usePressed = true; on(WARM + 3);
    expect(lists.length).toBe(1);
    w.use.useHeld = false; w.act(30);
    w.use.usePressed = true; on(10);
    expect(w.use.calling).toBeGreaterThan(5);
    p.hurt(1, 'a test'); on(1);
    expect(w.use.calling).toBe(0);
    on(WARM * 2);
    expect(lists.length).toBe(1);
  });
  it('does nothing for whoever does not remember any', () => {
    const { w, lists } = holding('warp_stone');
    w.act(WARM * 2, { use: true });
    expect([lists, w.use.calling, w.said.filter((t) => t.includes('do not remember any waystone')).length]).toEqual([[], 0, 1]);
  });
  it('brings one straight to the closest one with a return scroll, unless they are there already', () => {
    const { w, lists, ways, put } = holding('return_scroll', 3), hold = () => { w.use.usePressed = true; for (let i = 0; i < WARM + 5; i++) { w.use.useHeld = true; w.tick++; w.use.tick(); } w.use.useHeld = false; w.act(2); };
    put(200, 0); const k = put(60, 0);
    hold();
    expect([lists, ways]).toEqual([[], [[k, 'return_scroll']]]);
    w.player.body.put(60.5, Y, HERE - 2);
    hold();
    expect([ways.length, w.said.at(-1)]).toEqual([1, 'You are at your closest waystone already']);
  });
});

describe('the list of waystones', () => {
  let now = 0;
  beforeEach(() => { openPage(); now = 1000; vi.spyOn(performance, 'now').mockImplementation(() => now); });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });
  /** Somebody who knows a few of them, at the first or with something in their hand. */
  const list = (by: string | null = null, near = 0) => {
    const w = new Play(), { player: p, sim: { stones } } = w, went: unknown[][] = [], named: unknown[][] = [];
    const [here, ...others] = ([[0, 'Home'], [150, 'Otter Mill'], [900, 'Amber Fell'], [420, 'Heron Mill'], [5000, 'Zither End']] as const).map(([x, n]) => { const k = pos(x, Y, near && !x ? near : -2); w.put(x, Y, near && !x ? near : -2, B.WAYSTONE); stones.wake(p as never, k); stones.rename(p as never, k, n); return k; });
    Object.assign(w, { engine: { cam: { yaw: 0 } }, price: (k: number, how: string | null) => (how === 'warp_scroll' ? 0 : fare(p.body, k)), warp: (...a: unknown[]) => { went.push(a); }, forget: (k: number) => stones.forget(p as never, k), christen: (...a: unknown[]) => { named.push(a); } });
    if (by) w.hands({ key: by, n: 1 }, null);
    let shut = false;
    const sheet = new Stones(w as unknown as Game, by ? null : here!, by, () => {}, () => { shut = true; }), el = sheet.el as unknown as El;
    page.body.append(el);
    const tick = () => { now += 300; return sheet.refresh(); }, names = () => el.querySelectorAll('.gate').map((g) => g.querySelector('b')!.textContent), row = (n: string) => el.querySelectorAll('.gate').find((g) => g.querySelector('b')!.textContent === n)!;
    return { w, p, stones, here: here!, others, el, sheet, went, named, tick, names, row, get shut() { return shut; }, key: (code: string) => sheet.before({ code, target: page.body } as unknown as KeyboardEvent) };
  };
  const write = (el: El, text: string) => { const f = el.querySelector('.search')!; f.value = text; f.meet('input'); };

  it('has all but the one somebody stands at, the closest first or by name', () => {
    const q = list();
    expect(q.names()).toEqual(['Otter Mill', 'Heron Mill', 'Amber Fell', 'Zither End']);
    const [near, name] = q.el.querySelector('.pick')!.children;
    name!.click();
    expect(q.names()).toEqual(['Amber Fell', 'Heron Mill', 'Otter Mill', 'Zither End']);
    near!.click();
    write(q.el, ' MILL'); expect(q.names()).toEqual(['Otter Mill', 'Heron Mill']);
    write(q.el, 'nowhere'); expect([q.names(), q.el.querySelector('.blank')!.textContent]).toEqual([[], 'None of them is called that']);
  });
  it('takes nobody anywhere they cannot pay for', () => {
    const q = list();
    q.p.learn(4); q.tick();
    expect(q.el.querySelectorAll('.one').map((e) => [e.classList.contains('shut'), e.querySelector('em')!.textContent])).toEqual([[false, '1 XP'], [false, '4 XP'], [true, '9 XP'], [true, '27 XP']]);
    q.row('Amber Fell').querySelector('.one')!.click();
    expect([q.went, q.shut, q.w.said.at(-1)]).toEqual([[], false, 'You need 9 XP to go there']);
    q.row('Heron Mill').querySelector('.one')!.click();
    expect([q.went, q.shut]).toEqual([[[q.others[2], null]], true]);
  });
  it('goes by keys as well', () => {
    const q = list(); q.p.learn(500); q.tick();
    q.key('ArrowDown'); q.key('ArrowDown'); q.key('ArrowUp'); q.key('ArrowUp'); // round to the last one
    expect(q.el.querySelectorAll('.on').at(-1)!.querySelector('b')!.textContent).toBe('Zither End');
    q.key('Enter');
    expect(q.went).toEqual([[q.others[3], null]]);
    const v = list(); v.p.learn(500); v.tick();
    write(v.el, 'amber'); v.tick(); v.key('Enter'); // the only one that is left
    expect(v.went).toEqual([[v.others[1], null]]);
    expect(list().key('KeyE')).toBe(false); // which closes it
  });
  it('asks before it forgets one', () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const q = list(), bin = (n: string) => q.row(n).querySelector('.bin')!;
    bin('Otter Mill').click();
    expect([q.stones.of(q.p as never).length, bin('Otter Mill').textContent]).toEqual([5, 'Forget it?']);
    bin('Heron Mill').click(); // only one at a time
    expect([bin('Otter Mill').textContent, bin('Heron Mill').textContent]).toEqual(['', 'Forget it?']);
    vi.advanceTimersByTime(5000);
    expect(bin('Heron Mill').textContent).toBe('');
    bin('Heron Mill').click(); bin('Heron Mill').click(); q.tick();
    expect(q.names()).toEqual(['Otter Mill', 'Amber Fell', 'Zither End']);
  });
  it('closes when somebody walks away, or no longer holds what it came from', () => {
    const q = list();
    expect(q.tick()).toBe(true);
    q.p.body.put(0.5, Y, HERE + 1);
    expect(q.tick()).toBe(false);
    const v = list('warp_stone', 4);
    expect([v.tick(), v.names()]).toEqual([true, ['Otter Mill', 'Heron Mill', 'Amber Fell', 'Zither End']]); // they are at home already
    v.p.body.put(0.5, Y, 40.5); v.tick();
    expect(v.names()[0]).toBe('Home');
    v.w.hands(null, null);
    expect(v.tick()).toBe(false);
    const s = list('warp_scroll'); s.tick();
    expect(s.el.querySelectorAll('em').map((e) => e.textContent)).toEqual(Array(4).fill('Free'));
  });
  it('keeps the name somebody gives a waystone, however they leave', () => {
    const q = list(), n = new Naming(q.w as unknown as Game, q.here, () => n.close()), el = n.el as unknown as El, line = el.querySelector('.line')!;
    expect(line.value).toBe('Home');
    el.querySelectorAll('.btn')[0]!.click();
    expect([line.value === 'Home', line.value]).toEqual([false, expect.stringMatching(/^\w+ \w+$/)]);
    line.value = 'Harbour';
    line.meet('keydown', { key: 'Enter' });
    expect(q.named).toEqual([[q.here, 'Harbour']]);
  });
  it('is not chosen from by the finger that has held up a warp stone until now', () => {
    const el = page.createElement('div'), b = page.createElement('button'), got: string[] = [];
    el.append(b); page.body.append(el);
    ownTaps(el as unknown as HTMLElement);
    b.addEventListener('click', () => got.push('click'));
    b.meet('click');
    expect(got).toEqual([]);
    b.click(); b.meet('click', { detail: 0 }); // a controller, and Enter on it
    expect(got.length).toBe(2);
    b.meet('pointerdown'); b.meet('click');
    expect(got.length).toBe(3);
  });
});
