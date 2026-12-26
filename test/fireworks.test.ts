import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math.ts';
import { DYES } from '../src/data/palette.ts';
import { BURSTS, NEAR, SHOWN, bang, decent, hues, packed, pyrotechnics, rocket, rocketOf, starOf, starred, telling, unpacked, type Rocket, type Star } from '../src/game/fireworks.ts';
import { same, sound, type Slot, type Stack } from '../src/game/inventory.ts';
import { RECIPES, craft, item } from '../src/game/items.ts';
import { hammer, proper, read, runic, titled } from '../src/game/runes.ts';
import * as B from '../src/world/blocks.ts';
import { LIGHTS, leaving } from '../src/render/bursts.ts';
import { Workshop } from './workshop.ts';

const Y = 11;
const dye = (name: string) => DYES.findIndex(([k]) => k === name);
const ball = (more: Partial<Star> = {}): Star => ({ shape: 0, twinkle: false, trail: false, colours: [dye('russet')], fade: [], ...more });
/** What lies on the bench, one thing a slot. */
const bench = (...keys: (string | Stack)[]): Slot[] => Array.from({ length: 9 }, (_, i) => { const k = keys[i]; return k === undefined ? null : typeof k === 'string' ? { key: k, n: 1 } : k; });
/** Notes every rocket that goes off: where, with what in it, and how fast it still was. */
const watch = (w: Workshop) => { const all: [number, number, number, string, number, number, number][] = []; (w as unknown as { fx: unknown }).fx = new Proxy({}, { get: (_t, k) => (...a: never[]) => { if (k === 'stars') all.push(a as never); } }); return all; };

describe('firework stars', () => {
  it('are made of gunpowder and dye, and of whatever gives them a shape, a trail or a twinkle', () => {
    const of = (...keys: string[]) => starOf(pyrotechnics(bench(...keys)));
    expect(of('spore_dust', 'flower_0')).toEqual(ball());
    expect(of('coal', 'glow_ink', 'spore_dust', 'glow_ink')!.colours).toEqual([dye('charcoal'), dye('teal'), dye('teal')]); // in their order, and as often as they were put in
    expect(BURSTS.map((b) => (b.from ? of('fern', b.from, 'spore_dust')!.shape : 0))).toEqual([0, 1, 2, 3, 4]);
    expect(of('fern', 'crystal_shard', 'spore_dust', 'aurorite', 'feather')).toEqual({ shape: 4, twinkle: true, trail: true, colours: [dye('moss')], fade: [] });
    expect(pyrotechnics(bench('spore_dust', 'fern'))).toMatchObject({ key: 'star', n: 1 });
  });
  it('need exactly one of everything but the dyes', () => {
    for (const keys of [['fern'], ['spore_dust'], ['spore_dust', 'spore_dust', 'fern'], ['spore_dust', 'fern', 'feather', 'ember_rod'], ['spore_dust', 'fern', 'aurorite', 'aurorite'], ['spore_dust', 'fern', 'crystal_shard', 'crystal_shard'], ['spore_dust', 'fern', 'stone'], ['spore_dust', 'feather']]) expect(pyrotechnics(bench(...keys)), keys.join()).toBeNull();
    expect(pyrotechnics(bench())).toBeNull();
  });
  it('turn into the colours they are dyed with once more', () => {
    const s = pyrotechnics(bench(starred(ball({ shape: 2, trail: true })), 'flower_1', 'fern'))!;
    expect(starOf(s)).toEqual(ball({ shape: 2, trail: true, fade: [dye('indigo'), dye('moss')] }));
    expect(starOf(pyrotechnics(bench(s, 'coal')))!.fade).toEqual([dye('charcoal')]); // the last dye counts
    expect(pyrotechnics(bench(s, s, 'coal'))).toBeNull();
    expect(pyrotechnics(bench(s))).toBeNull();
  });
  it('tell what is in them', () => {
    expect(telling(starred(ball({ shape: 3, twinkle: true, trail: true, fade: [2] })))).toEqual(['Skull, russet, turns ochre, with a trail, twinkles'.replace('russet', DYES[dye('russet')]![1].toLowerCase()).replace('ochre', DYES[2]![1].toLowerCase())]);
    expect(telling(rocket({ flight: 2, stars: [ball(), ball(), ball({ shape: 1 })] }))).toEqual(['Flight duration 2', expect.stringMatching(/^2 times small ball/), expect.stringMatching(/^Large ball/)]);
    expect(telling({ key: 'rocket', n: 1 })).toEqual(['Flight duration 1']);
    expect(telling({ key: 'coal', n: 1 })).toEqual([]);
    expect(hues(rocket({ flight: 1, stars: [ball({ colours: [3, 1] }), ball({ colours: [1, 4] })] }))).toEqual([3, 1, 4]);
  });
});

describe('firework rockets', () => {
  it('come three at a time from paper and one to three heaps of gunpowder', () => {
    for (const n of [1, 2, 3]) {
      const r = craft(['paper', ...Array<string>(n).fill('spore_dust'), ...Array<null>(8 - n).fill(null)], 3)!;
      expect([r.out, r.count, rocketOf(r)]).toEqual(['rocket', 3, { flight: n, stars: [] }]);
      expect(craft(['paper', 'spore_dust', ...Array<string | null>(2).fill(null).map((_, i) => (i < n - 1 ? 'spore_dust' : null))], 2)?.out).toBe('rocket'); // it fits into a satchel
    }
    expect(craft(['paper', 'spore_dust', 'spore_dust', 'spore_dust', 'spore_dust', null, null, null, null], 3)?.out).not.toBe('rocket');
  });
  it('take up to seven stars, just as they are', () => {
    const stars = Array.from({ length: 7 }, (_, i) => ball({ colours: [i], shape: i % 5 })), all = stars.map((s) => starred(s));
    expect(pyrotechnics(bench('paper', 'spore_dust', ...all))).toEqual(rocket({ flight: 1, stars }, 3));
    expect(rocketOf(pyrotechnics(bench('paper', 'spore_dust', 'spore_dust', 'spore_dust', ...all.slice(0, 5))))).toEqual({ flight: 3, stars: stars.slice(0, 5) });
    expect(pyrotechnics(bench('paper', ...all))).toBeNull(); // no gunpowder
    expect(pyrotechnics(bench('paper', 'paper', 'spore_dust', all[0]!))).toBeNull();
    expect(pyrotechnics(bench('paper', 'spore_dust', all[0]!, 'fern'))).toBeNull();
    expect(pyrotechnics(bench('paper', 'spore_dust', { key: 'star', n: 1 }))).toBeNull(); // a star with nothing written on it is none
  });
  it('are in the recipe book, and in the catalogue with something in them', () => {
    expect(RECIPES.filter((r) => r.out === 'rocket' && !r.varies).map((r) => rocketOf(r).flight)).toEqual([1, 2, 3]);
    expect(RECIPES.filter((r) => r.varies && !r.out.startsWith('shulker_box')).map((r) => r.out).sort()).toEqual(['rocket', 'star']);
    for (const s of SHOWN()) expect([s.lore, sound(s)], s.lore).toEqual([proper(s.lore), s]);
    expect(new Set(SHOWN().flatMap((s) => (s.key === 'star' ? [starOf(s)!.shape] : [])))).toEqual(new Set([0, 1, 2, 3, 4]));
    expect([item('rocket').name, item('star').name, item('rocket').stack]).toEqual(['Firework Rocket', 'Firework Star', 64]);
  });
  it('keep what is written on them, next to a name, and only what makes sense', () => {
    const r: Rocket = { flight: 3, stars: [ball({ shape: 4, twinkle: true, colours: [1, 2, 3, 4, 5, 6, 7, 0], fade: [7, 6] }), ball()] }, s = rocket(r, 5);
    expect(unpacked(packed(r))).toEqual(r);
    expect(packed({ flight: 1, stars: [] })).toBe('');
    expect([rocket({ flight: 1, stars: [] }), rocket({ flight: 2, stars: [] })]).toEqual([{ key: 'rocket', n: 1 }, { key: 'rocket', n: 1, lore: '|||2' }]);
    const named = hammer(s, null, 'Good night')!.out;
    expect([titled(named), rocketOf(named), runic(named), read(named).fire]).toEqual(['Good night', r, false, packed(r)]);
    expect([same(s, rocket(r)), same(s, rocket({ ...r, flight: 2 })), same(s, { key: 'rocket', n: 1 })]).toEqual([true, false, false]);
    expect(proper(s.lore)).toBe(s.lore);
    for (const odd of ['4', '0,1', '2,912', '1,002,', 'x', '2,00-9', '1,000000000000', `1${',001'.repeat(8)}`, '1', '2|3', '__proto__']) expect([decent(odd), rocketOf({ lore: `|||${odd}` }).stars.length], odd).toEqual(['', 0]);
    for (const good of ['2', '3', '1,002', '2,1377,4101-23', '002', '4301234567-76543210']) expect(decent(good), good).toBe(good);
  });
});

describe('a rocket on its way', () => {
  it('climbs faster and faster, and comes ten, twenty or thirty blocks high at least', () => {
    for (const flight of [1, 2, 3]) {
      const w = new Workshop(), all = watch(w), ticks = new Map<number, number>();
      for (let i = 0; i < 150; i++) w.things.loft(i * 40 + 0.5, Y, 0.5, packed({ flight, stars: [ball()] }), null); // a sway may take one several blocks aside
      for (const s of w.things.shots) ticks.set(Math.round((s.x - 0.5) / 40), s.fuse! + 1);
      w.run(90);
      expect(all).toHaveLength(150);
      // it starts with 0.05 blocks a tick, and every tick makes it 0.04 faster
      for (const [x, y] of all) { const n = ticks.get(Math.round((x - 0.5) / 40))!; expect(y - Y, `${n} ticks`).toBeCloseTo(0.05 * n + 0.02 * n * (n + 1), 6); }
      const n = [...ticks.values()];
      expect([Math.min(...n) - 1 >= 10 * (flight + 1), Math.max(...n) - 1 <= 10 * (flight + 1) + 11, new Set(n).size > 8]).toEqual([true, true, true]);
    }
  });
  it('bursts at the first ceiling with a star in it, and waits for its time without one', () => {
    const go = (fire: string) => { const w = new Workshop(), all = watch(w); for (let x = -3; x <= 3; x++) for (let z = -3; z <= 3; z++) w.put(x, Y + 5, z, B.STONE); w.things.loft(0.5, Y, 0.5, fire, null); let n = 0; while (!all.length && n < 80) { w.run(1); n++; } return { n, y: all[0]![1] }; };
    const lit = go('1,002'), plain = go('');
    expect(lit.n).toBeLessThan(18);
    expect(plain.n).toBeGreaterThanOrEqual(20);
    for (const q of [lit, plain]) { expect(q.y).toBeGreaterThan(Y + 3.5); expect(q.y).toBeLessThan(Y + 5); }
  });
  it('bursts at whoever is in its way', () => {
    const w = new Workshop(), all = watch(w), kite = w.mobs.add('drumlin', 0.5, Y + 6, 0.5);
    w.things.loft(0.5, Y, 0.5, '1,002', null);
    w.run(16, () => { kite.body.put(0.5, Y + 6, 0.5); });
    expect(all).toHaveLength(1);
    expect(kite.hp).toBeLessThan(kite.full);
  });
  it('flies straight ahead out of a dispenser, with everything that is in it', () => {
    const w = new Workshop(), all = watch(w), r: Rocket = { flight: 2, stars: [ball({ shape: 1 }), ball()] };
    w.put(0, Y, 0, B.DISPENSER, 0);
    w.sim.crate(0, Y, 0)[0] = rocket(r, 2);
    w.put(-1, Y, 0, B.LEVER, 2);
    w.sim.machines.fire(0, Y, 0, w.get(0, Y, 0));
    const [s] = w.things.shots;
    expect([s!.kind, s!.vx > 0.45, w.sim.crate(0, Y, 0)[0]!.n]).toEqual(['rocket', true, 1]);
    w.run(20);
    expect(s!.x).toBeCloseTo(1.2 + 20 * 0.5, 0);
    expect(Math.abs(s!.y - Y - 0.5)).toBeLessThan(0.6); // it neither falls nor climbs
    w.run(40);
    expect([all.length, all[0]![3]]).toEqual([1, packed(r)]);
  });
});

describe('a rocket that bursts', () => {
  const at = (n: number, d: number, wall = false) => {
    const w = new Workshop(), p = w.person(0.5 + d, Y, 0.5);
    if (wall) for (let y = Y; y < Y + 5; y++) for (let z = -3; z <= 3; z++) w.put(1, y, z, B.STONE);
    w.salute(0.5, Y + 0.5, 0.5, packed({ flight: 1, stars: Array<Star>(n).fill(ball()) }), [0, 0, 0], null);
    return p.hurts[0]?.[0] ?? 0;
  };
  it('hurts by its stars, less with every step away, and not at all behind a wall', () => {
    expect(at(0, 0.3)).toBe(0);
    for (const n of [1, 7]) for (const d of [0, 1.5, 3, 4.8]) expect(at(n, d), `${n} stars, ${d} m`).toBeCloseTo((5 + 2 * n) * Math.sqrt(1 - Math.hypot(d, 0.5) / NEAR), 5);
    expect(at(7, 5.2)).toBe(0);
    expect(at(7, 2.5, true)).toBe(0);
    expect([bang({ flight: 1, stars: [] }), bang({ flight: 1, stars: [ball()] })]).toEqual([0, 7]);
  });
  it('says whose it was', () => {
    const w = new Workshop(), p = w.person(0.5, Y, 0.5), q = w.person(1.5, Y, 0.5);
    p.name = 'Fern';
    w.salute(0.5, Y + 0.5, 0.5, '1,002', [0, 0, 0], p);
    expect([p.hurts[0]![1], q.hurts[0]![1]]).toEqual(['a firework rocket', 'a firework rocket from Fern']);
  });
  it('hurts whoever it pulled along with all its might, wherever its sparks are', () => {
    const w = new Workshop(), p = w.person(0.5, Y, 0.5);
    w.salute(0.5, Y + 3, 0.5, '1,002', [0, 0, 0], p, p);
    expect(p.hurts).toEqual([[7, 'a firework rocket']]);
  });
  it('leaves every block where it is', () => {
    const w = new Workshop(), before = w.cells.size;
    for (let i = 0; i < 20; i++) w.salute(0.5, Y + 0.2, 0.5, `3${',101'.repeat(7)}`, [0, 0, 0], null);
    expect(w.cells.size).toBe(before);
  });
});

describe('sparks', () => {
  const of = (shape: number, v: [number, number, number] = [0, 0, 0]) => leaving(ball({ shape }), v, new Rng(4)), fast = (l: readonly (readonly number[])[]) => l.map((v) => Math.hypot(...(v as [number, number, number])));
  const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
  it('are as many and as fast as in the original', () => {
    expect([0, 1, 2, 4].map((k) => of(k).length)).toEqual([98, 386, 121, 70]);
    expect(mean(fast(of(0)))).toBeCloseTo(0.25, 1);
    expect(mean(fast(of(1)))).toBeCloseTo(0.5, 1);
    expect(Math.max(...fast(of(2)))).toBeLessThanOrEqual(0.51);
  });
  it('fly evenly in all directions out of a ball', () => {
    for (const k of [0, 1]) for (const i of [0, 1, 2]) expect(Math.abs(mean(of(k).map((v) => v[i]!))), `shape ${k}`).toBeLessThan(0.02);
  });
  it('show a star and a face that are the same on both sides, and upright', () => {
    for (const k of [2, 3]) {
      const l = of(k);
      expect(Math.abs(mean(l.map((v) => v[0]))) + Math.abs(mean(l.map((v) => v[2])))).toBeLessThan(0.02);
      expect(Math.max(...l.map((v) => v[1]))).toBeGreaterThan(0.45);
    }
    // a face is flat, a star is one from everywhere
    const flat = (k: number) => { const l = of(k), way = (a: number) => Math.max(...l.map((v) => Math.abs(v[0] * Math.cos(a) + v[2] * Math.sin(a)))), all = Array.from({ length: 36 }, (_, i) => way((i * Math.PI) / 36)); return Math.min(...all) / Math.max(...all); };
    expect(flat(3)).toBeLessThan(0.4);
    expect(flat(2)).toBeGreaterThan(0.4);
  });
  it('shoot upwards out of a fountain, and go on with the rocket', () => {
    const up = of(4), on = of(4, [1, 0, 0]);
    expect(Math.min(...up.map((v) => v[1]))).toBeGreaterThanOrEqual(0);
    expect(mean(on.map((v) => v[0])) - mean(up.map((v) => v[0]))).toBeCloseTo(0.5, 1);
  });
  it('have a light for every dye', () => { expect(LIGHTS).toHaveLength(DYES.length); });
});
