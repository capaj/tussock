import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { droplets, rainfall } from '../src/audio/synth.ts';
import { SOUNDS } from '../src/audio/voices.ts';
import { Rng } from '../src/core/math.ts';
import type { Stack } from '../src/game/inventory.ts';
import { HARPOON, inscribed, type RuneKey } from '../src/game/runes.ts';
import { Climes, DRY, RAIN, SKIES, SNOW, Weather, isSky, shelters, wished, type Sky } from '../src/game/weather.ts';
import { Eye, Pen, SNAPSHOT, STATE, getSnapshot, putPerson, type FromClient, type FromServer, type PersonState, type Snapshot } from '../src/net/wire.ts';
import { boltShape } from '../src/render/weather.ts';
import type { Guest } from '../src/server/guest.ts';
import { hire } from '../src/server/hire.ts';
import { Realm, type RealmOptions } from '../src/server/realm.ts';
import * as B from '../src/world/blocks.ts';
import { Biome, Terrain, newColumn } from '../src/world/gen/terrain.ts';
import { cidx } from '../src/world/gen/generate.ts';
import { WorkerPool } from '../src/world/pool.ts';
import { chunkKey } from '../src/world/world.ts';
import { Play, Workshop } from './workshop.ts';

const Y = 11;
/** A plain whose roofs count, in a land of this kind, under this sky. */
function under<W extends Workshop>(g: W, sky: Sky, biome: number = Biome.Meadow): W {
  g.world.topSolid = (x, z) => { for (let y = 40; y >= 0; y--) if (B.SOLID[g.get(x, y, z) & 255]) return y; return 0; };
  (g.world as { biomeAt: unknown }).biomeAt = () => biome;
  g.weather.set(sky, true);
  (g.mobs.comers as unknown as { tick: unknown }).tick = () => {};
  return g;
}
const roof = (g: Workshop, r = 4) => { for (let x = -r; x <= r; x++) for (let z = -r; z <= r; z++) g.put(x, Y + 5, z, B.STONE); };
/** Every bolt that strikes. */
const bolts = (g: Workshop) => { const all: [number, number, number][] = [], was = g.fx; (g as { fx: unknown }).fx = new Proxy({}, { get: (_t, k) => (k === 'bolt' ? (x: number, y: number, z: number) => { all.push([x, y, z]); } : (was as unknown as Record<string | symbol, unknown>)[k]) }); return all; };

describe('the weather', () => {
  it('lets it rain for as long as the original, and stay dry as long', () => {
    const wet: number[] = [], dry: number[] = [];
    for (let seed = 1; seed < 40; seed++) {
      const w = new Weather(seed);
      let since = 0, was = false, first = true;
      for (let i = 0; i < 600000; i++) { w.tick(); since++; if (w.raining !== was) { if (!first) (was ? wet : dry).push(since); first = false; since = 0; was = w.raining; } }
    }
    expect(wet.length).toBeGreaterThan(60);
    expect([Math.min(...wet) >= 12000, Math.max(...wet) <= 24000]).toEqual([true, true]);
    expect([Math.min(...dry) >= 12000, Math.max(...dry) <= 180000]).toEqual([true, true]);
  });
  it('comes for the first time within half an hour or so', () => {
    for (let seed = 1; seed < 200; seed++) { const w = new Weather(seed); let i = 0; while (!w.raining && i < 50000) { w.tick(); i++; } expect(i).toBeGreaterThanOrEqual(8000); expect(i).toBeLessThanOrEqual(40000); }
  });
  it('closes the sky before the first drop falls, and opens it after the last one', () => {
    const w = new Weather(1), seen: number[] = [];
    w.raining = true;
    for (let i = 0; i < 700; i++) { w.tick(); if (w.falling > 0 && !seen.length) seen.push(w.closed); }
    expect(seen[0]).toBeGreaterThan(0.4);
    expect([w.closed, w.falling, w.wet, w.wild]).toEqual([1, 1, true, false]);
    let last = 1;
    w.set('clear');
    for (let i = 0; i < 200; i++) { w.tick(); expect(w.closed).toBeLessThanOrEqual(last); last = w.closed; }
    expect([w.closed, w.falling, w.wet]).toEqual([0, 0, false]);
  });
  it('is a thunderstorm only while it rains, and takes more of the light then', () => {
    const w = new Weather(1), shade = () => Math.round(w.shade * 15);
    expect(shade()).toBe(15);
    w.set('rain', true);
    expect([w.wild, w.shade < 0.75, w.shade > 0.6]).toEqual([false, true, true]);
    w.set('thunder', true);
    expect([w.wild, w.shade < 0.55]).toEqual([true, true]);
    w.raining = false; // it may go on thundering by itself, and nobody notices
    for (let i = 0; i < 800; i++) w.tick();
    expect([w.thundering, w.wild, w.black]).toEqual([true, false, 0]);
  });
  it('is over after a night of sleep, and stays away for a while', () => {
    const w = new Weather(3);
    w.set('thunder', true); w.pass();
    expect([w.closed, w.black, w.raining, w.thundering]).toEqual([0, 0, false, false]);
    for (let i = 0; i < 11999; i++) { w.tick(); if (w.raining) throw new Error(`rain after ${i}`); }
    // but nobody who sleeps under a clear sky puts the rain off
    const v = new Weather(3), u = new Weather(3);
    for (let i = 0; i < 5000; i++) { v.tick(); u.tick(); }
    v.pass();
    expect(v.save()).toEqual(u.save());
  });
  it('is kept with the world, and old worlds have a clear sky', () => {
    const w = new Weather(5), v = new Weather(6);
    w.set('thunder', true);
    for (let i = 0; i < 300; i++) w.tick();
    v.restore(JSON.parse(JSON.stringify(w.save())));
    expect(v.save()).toEqual(w.save());
    for (let i = 0; i < 1000; i++) { w.tick(); v.tick(); }
    expect([v.closed, v.black]).toEqual([w.closed, w.black]);
    const old = new Weather(7);
    old.restore(undefined);
    expect([old.closed, old.raining]).toEqual([0, false]);
    old.restore({ rain: true, thunder: false, next: ['x', -5], sky: [NaN, 7] } as never);
    for (let i = 0; i < 10; i++) old.tick();
    expect([Number.isFinite(old.closed), old.black]).toEqual([true, 0]);
  });
  it('is asked for in words', () => {
    expect(['/weather rain', '/WEATHER Clear ', '/weather storm', '/weather snow', '/weather sunny'].map(wished)).toEqual(['rain', 'clear', 'thunder', 'rain', 'clear']);
    expect(['/weather', '/weather frogs'].map(wished)).toEqual(['', '']);
    expect(['nice weather', '/weatherman', 'say /weather rain'].map(wished)).toEqual([null, null, null]);
    expect([SKIES.every(isSky), isSky('fog'), isSky(null)]).toEqual([true, false, false]);
  });
});

describe('what comes down', () => {
  it('is snow where the land is white, nothing over the dunes, and rain elsewhere', () => {
    const t = new Terrain(7), climes = new Climes(t), c = newColumn(), seen = new Map<string, number>();
    for (let x = -1500; x < 2200; x += 64) for (let z = -1500; z < 2200; z += 64) {
      t.sample(x, z, c);
      const k = climes.kind(x, c.h + 1, z, c.biome), name = `${Object.keys(Biome).find((b) => Biome[b as keyof typeof Biome] === c.biome)} ${['dry', 'rain', 'snow'][k]}`;
      seen.set(name, (seen.get(name) ?? 0) + 1);
    }
    const of = (b: string) => [...seen.keys()].filter((k) => k.startsWith(`${b} `)).sort();
    expect([of('Snowfield'), of('Dunes'), of('Canyon'), of('Meadow'), of('Alpine')]).toEqual([['Snowfield snow'], ['Dunes dry'], ['Canyon dry'], ['Meadow rain'], ['Alpine rain', 'Alpine snow']]);
  });
  it('is kept off by roofs, glass and leaves, but not by fences, doors and flowers', () => {
    expect([B.STONE, B.GLASS, B.WATER, B.OAK_LEAVES].map(shelters)).toEqual([true, true, true, true]);
    expect([0, B.TORCH, B.SNOW_LAYER].map(shelters)).toEqual([false, false, false]);
  });
  it('makes only those wet who are out in the open', () => {
    const g = under(new Workshop(), 'rain'), p = g.person(0.5, Y, 0.5);
    expect([g.skies.at(0, Y + 2, 0), g.skies.soaks(p.body)]).toEqual([RAIN, true]);
    roof(g);
    expect([g.skies.at(0, Y + 2, 0), g.skies.soaks(p.body), g.skies.at(0, Y + 6, 0), g.skies.over(0, Y, 0)]).toEqual([DRY, false, RAIN, RAIN]);
    const snow = under(new Workshop(), 'rain', Biome.Snowfield), q = snow.person(0.5, Y, 0.5);
    expect([snow.skies.at(0, Y + 2, 0), snow.skies.soaks(q.body)]).toEqual([SNOW, false]);
    const dunes = under(new Workshop(), 'thunder', Biome.Dunes);
    expect(dunes.skies.at(0, Y + 2, 0)).toBe(DRY);
    expect(under(new Workshop(), 'clear').skies.at(0, Y + 2, 0)).toBe(DRY);
  });
  it('lies on what people have built, one layer deep, and not under a roof, next to a lamp or on what stands there by nature', () => {
    const g = under(new Workshop(), 'rain', Biome.Snowfield), { world: w } = g;
    g.person(0.5, Y, 0.5);
    const mine = new Map<number, number>(), build = (x: number, y: number, z: number) => { g.put(x, y, z, B.STONE); mine.set(cidx(x, y, z), B.STONE); };
    w.edits.set(chunkKey(0, 0), mine);
    build(3, Y, 3); build(5, Y, 5); build(5, Y + 4, 5); build(7, Y, 7);
    w.lightAt = ((x: number) => ({ sky: 15, block: x === 7 ? 13 : 0 })) as unknown as typeof w.lightAt;
    for (let i = 0; i < 49 * 8 * 30; i++) { g.tick++; g.skies.tick(); }
    expect([g.id(3, Y + 1, 3), g.id(3, Y + 2, 3), g.id(5, Y + 1, 5), g.id(5, Y + 5, 5), g.id(7, Y + 1, 7), g.id(9, Y, 9)]).toEqual([B.SNOW_LAYER, 0, 0, B.SNOW_LAYER, 0, 0]);
  });
});

describe('lightning', () => {
  it('strikes now and then in a thunderstorm, and never without one, nor where it does not rain', () => {
    const count = (sky: Sky, biome: number = Biome.Meadow) => { const g = under(new Workshop(), sky, biome), all = bolts(g); g.person(0.5, Y, 0.5); const { weather: w } = g; for (let i = 0; i < 24000; i++) { g.tick++; w.set(sky, true); g.skies.tick(); } return all.length; };
    const n = count('thunder'); // 256 chunks around somebody, one in 100000 for each of them in a tick
    expect(n).toBeGreaterThan(35); expect(n).toBeLessThan(95);
    expect([count('rain'), count('clear'), count('thunder', Biome.Dunes), count('thunder', Biome.Snowfield)]).toEqual([0, 0, 0, 0]);
  });
  it('comes no more often to those who are together', () => {
    const g = under(new Workshop(), 'thunder'), all = bolts(g);
    for (let i = 0; i < 6; i++) g.person(i, Y, 0.5);
    for (let i = 0; i < 24000; i++) { g.weather.set('thunder', true); g.skies.tick(); }
    expect(all.length).toBeLessThan(95);
  });
  it('hurts those who stand out in the open and sets them on fire, but nobody under a roof', () => {
    const g = under(new Workshop(), 'thunder'), p = g.person(0.5, Y, 0.5), far = g.person(9.5, Y, 0.5), horse = g.mobs.add('horse', 1.5, Y, 1.5), { hp } = horse;
    g.skies.strike(0.5, Y, 0.5);
    expect(p.hurts).toEqual([[5, 'lightning']]);
    expect([far.hurts, hp - horse.hp]).toEqual([[], 5]);
    roof(g);
    p.hurts.length = 0;
    g.skies.strike(0.5, Y + 6, 0.5);
    expect(p.hurts).toEqual([]);
  });
  it('goes for whoever is out in the open where it comes down', () => {
    const g = under(new Workshop(), 'thunder'), all = bolts(g), p = g.person(4.3, Y, 4.6);
    expect(g.skies.discharge(4, 4)).toBe(true);
    expect(all[0]).toEqual([4.3, Y, 4.6]);
    expect(p.hurts.length).toBe(1);
    g.skies.discharge(20, 20);
    expect(all[1]).toEqual([20.5, Y, 20.5]);
  });
  it('breaks nothing and burns nothing down', () => {
    const g = under(new Workshop(10, B.TURF), 'thunder');
    g.put(0, Y, 0, B.OAK_LOG); g.put(1, Y, 0, B.OAK_LEAVES); g.put(0, Y, 1, B.CRATE);
    const before = [...g.cells];
    for (let i = 0; i < 40; i++) { g.skies.strike(0.5, Y + 1, 0.5); g.live(5); }
    expect([...g.cells]).toEqual(before);
  });
  it('makes a hollow brock out of a pig, except where it is peaceful or the pig belongs to somebody', () => {
    const after = (peaceful: boolean, owner: string | null) => { const g = under(new Workshop(), 'thunder'); (g as { peaceful: boolean }).peaceful = peaceful; const m = g.mobs.add('pig', 0.5, Y, 0.5); m.owner = owner; g.skies.strike(0.5, Y, 0.5); return g.mobs.list.filter((q) => !q.dead && !q.lost).map((q) => q.kind); };
    expect([after(false, null), after(true, null), after(false, 'fern')]).toEqual([['hollow_brock'], ['pig'], ['pig']]);
  });
  it('changes the colour of a sporebrow, and back', () => {
    const g = under(new Workshop(), 'thunder'), m = g.mobs.add('sporebrow', 0.5, Y, 0.5, false, 0), coats: number[] = [];
    for (let i = 0; i < 2; i++) { m.hp = 500; g.skies.strike(0.5, Y, 0.5); coats.push(m.coat); }
    expect(coats).toEqual([1, 0]);
  });
  it('has the same shape on every screen, and reaches from the clouds to the ground', () => {
    const a = boltShape(77), b = boltShape(77), main = a.filter((s) => s.bright === 1);
    expect(a).toEqual(b);
    expect(boltShape(78)).not.toEqual(a);
    expect([main[0]!.from[1], main.at(-1)!.to]).toEqual([190, [0, 0, 0]]);
    expect(a.length).toBeGreaterThan(main.length + 40);
    for (const s of a) expect([...s.from, ...s.to].every(Number.isFinite)).toBe(true);
  });
});

describe('the sound of it', () => {
  it('has no gap and no click in it that would silence everything else', () => {
    for (const make of [rainfall, droplets, SOUNDS.thunder!, SOUNDS.thunderFar!]) for (const seed of [5, 82, 12]) {
      const a = make(new Rng(seed));
      let most = 0, wrong = 0;
      for (const v of a) { if (!Number.isFinite(v)) wrong++; most = Math.max(most, Math.abs(v)); }
      expect([wrong, most > 0.2, most < 2]).toEqual([0, true, true]);
    }
  });
});

describe('rain', () => {
  const out = (sky: Sky) => { const g = under(new Workshop(), sky); g.person(-8.5, Y, 0.5).creative = true; return g; };
  it('puts out whoever burns, and the sun sets fire to nobody in it', () => {
    const left = (sky: Sky, covered = false) => { const g = out(sky), m = g.mobs.add('horse', 0.5, Y, 0.5); if (covered) roof(g, 12); m.hp = 500; m.ignite(400); g.live(12); return m.burning; };
    expect([left('clear'), left('rain'), left('rain', true)]).toEqual([true, false, true]);
    const lit = (sky: Sky) => { const g = out(sky), m = g.mobs.add('zombie', 0.5, Y, 0.5); m.wit!.stays = true; g.clock = 6000; for (let i = 0; i < 400; i++) { g.live(1); if (m.burning) return true; } return false; };
    expect([lit('clear'), lit('rain'), lit('thunder')]).toEqual([true, false, false]);
  });
  it('hurts lankins, who look for a roof, and leaves everybody else alone', () => {
    const g = out('rain'), m = g.mobs.add('lankin', 6.5, Y, 0.5);
    roof(g, 5); g.clock = 18000; g.dim = 11;
    const { hp } = m;
    g.live(400);
    expect([m.dead, m.hp < hp || !m.drenched]).toEqual([false, true]);
    expect(m.drenched).toBe(false);
    for (const kind of ['settler', 'wolf', 'horse', 'spider', 'skeleton', 'bandit', 'slime'] as const) { const w = out('rain'), q = w.mobs.add(kind, 0.5, Y, 8.5); w.clock = 6000; if (q.wit) q.wit.stays = true; w.live(300); expect([kind, q.dead, q.hp]).toEqual([kind, false, q.full]); }
  });
  it('keeps fields wet, without any water near them', () => {
    const wet = (sky: Sky, covered = false) => { const g = out(sky), { sim } = g; g.put(0, 10, 0, B.TILLED); if (covered) roof(g); return (sim as unknown as { moist(x: number, y: number, z: number): boolean }).moist(0, 10, 0); };
    expect([wet('clear'), wet('rain'), wet('rain', true)]).toEqual([false, true, false]);
  });
});

describe('a harpoon in bad weather', () => {
  const thing = (runes: Partial<Record<RuneKey, number>>): Stack => inscribed({ key: HARPOON, n: 1 }, { runes: new Map(Object.entries(runes) as [RuneKey, number][]) });
  const toss = (s: Stack, sky: Sky, before: (w: Play) => void = () => {}) => { const w = under(new Play(), sky); w.hands(s, null); w.act(6); before(w); w.aim(0.5, Y + 1.2, -7); w.act(1, { use: true }); return w; };
  it('with Riptide pulls its owner through the rain as it does through water', () => {
    const way = (sky: Sky, covered = false) => { const w = toss(thing({ surge: 2 }), sky, (g) => { if (covered) roof(g, 6); }); return w.player.surging > 0; };
    expect([way('clear'), way('rain'), way('thunder'), way('rain', true)]).toEqual([false, true, true, false]);
  });
  it('with Channeling calls down lightning on whomever it hits, in a thunderstorm and out in the open only', () => {
    const struck = (sky: Sky, runes: Partial<Record<RuneKey, number>>, covered = false) => {
      let all: unknown[] = [];
      const w = toss(thing(runes), sky, (g) => { all = bolts(g); const m = g.mobs.add('horse', 0.5, Y, -7); m.hp = 500; if (covered) for (let x = -3; x <= 3; x++) for (let z = -12; z <= 3; z++) g.put(x, Y + 6, z, B.STONE); });
      w.act(30);
      return all.length;
    };
    expect([struck('thunder', { channel: 1 }), struck('rain', { channel: 1 }), struck('thunder', { loyal: 1 }), struck('thunder', { channel: 1 }, true)]).toEqual([1, 0, 0, 0]);
  });
});

describe('the weather of a server', () => {
  const options: RealmOptions = { name: 'Testing', seed: 7, mode: 'creative', peaceful: true, duel: true, most: 4 };
  let pool: WorkerPool;
  beforeAll(() => { pool = new WorkerPool(2, () => hire()); });
  afterAll(() => pool.dispose());
  const join = (r: Realm, name: string) => {
    const heard: FromServer[] = [], seen: { last: Snapshot | null } = { last: null };
    const g: Guest = r.enter(name, { backlog: 0, ping: -1, me: `browser of ${name}`, probe: () => Promise.resolve(true), close: () => {}, send: (d) => { if (typeof d === 'string') heard.push(JSON.parse(d) as FromServer); else { const e = new Eye(d); if (e.u8() === SNAPSHOT) seen.last = getSnapshot(e); } } });
    const state = (more: Partial<PersonState> = {}) => { const p = new Pen(), [x, y, z] = r.spawn; p.u8(STATE); putPerson(p, { id: 0, x, y, z, vy: 0, yaw: 0, pitch: 0, walked: 0, pace: 0, eye: 1.62, swing: 0, draw: -1, eat: -1, health: 20, item: null, aside: null, gear: [null, null, null, null], sneaking: false, flying: false, grounded: true, climbing: false, swimming: false, dead: false, asleep: false, hurt: false, sprinting: false, burning: false, runed: false, runedLeft: false, swingsLeft: false, usesLeft: false, ...more } as PersonState); r.hear(g, p.done()); };
    const say = (m: FromClient) => r.hear(g, JSON.stringify(m));
    state(); say(['here']);
    return { g, heard, seen, say, state, told: () => heard.filter((m) => m[0] === 'say').map((m) => m.slice(1)) };
  };
  it('is the same for everybody, also for those who come later', () => {
    const r = new Realm(pool, options), a = join(r, 'Fern');
    a.say(['say', '/weather thunder']);
    expect(a.told()).toEqual([[null, 'Fern asked for a thunderstorm']]);
    for (let i = 0; i < 400; i++) r.step();
    const [closed, black] = a.seen.last!.sky;
    expect([closed, black]).toEqual([1, 1]);
    const b = join(r, 'Moss'), welcome = b.heard.find((m) => m[0] === 'welcome')![1] as { sky: number[] };
    expect(welcome.sky).toEqual([1, 1]);
  });
  it('can be chosen in creative worlds only, and nobody else reads what was asked for', () => {
    const r = new Realm(pool, { ...options, mode: 'survival' }), a = join(r, 'Fern'), b = join(r, 'Moss');
    a.say(['say', '/weather thunder']);
    expect([a.told().length, b.told().length, r.weather.raining]).toEqual([1, 0, false]);
    expect(a.told()[0]![1]).toContain('Only creative');
    const c = new Realm(pool, options), d = join(c, 'Fern');
    d.say(['say', '/weather frogs']);
    expect([c.weather.raining, d.told()]).toEqual([false, [[null, 'Say /weather clear, /weather rain, /weather thunder']]]);
    d.say(['say', 'nice weather today']);
    expect(d.told().at(-1)).toEqual(['Fern', 'nice weather today']);
  });
  it('is kept while nobody is there, and clears up once everybody has slept, by day as well', () => {
    const r = new Realm(pool, options), a = join(r, 'Fern');
    r.weather.set('thunder', true);
    const again = new Realm(pool, options);
    again.restore(JSON.parse(JSON.stringify(r.save())));
    expect([again.weather.wild, again.weather.save()]).toEqual([true, r.weather.save()]);
    r.clock = 5000;
    a.state({ asleep: true });
    for (let i = 0; i < 70; i++) r.step();
    expect([r.weather.closed, r.weather.raining, a.heard.some((m) => m[0] === 'morning')]).toEqual([0, false, true]);
  });
});
