import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CLIPS, type Scene } from '../src/entity/bodies/clips.ts';
import { FOLK_LOOKS, dressed } from '../src/entity/bodies/folk.ts';
import type { Mob } from '../src/entity/mobs.ts';
import { JOBLESS, Settler, tradeOf } from '../src/entity/wits/folk.ts';
import type { Game } from '../src/game/game.ts';
import { ITEMS } from '../src/game/items.ts';
import { pos } from '../src/game/places.ts';
import { TOOLS, teaches } from '../src/game/posts.ts';
import { DEALS, JOBS, RUSTIC, TITLE, trades } from '../src/game/trades.ts';
import { Window } from '../src/ui/windows.ts';
import * as B from '../src/world/blocks.ts';
import { openPage, page, type El } from './page.ts';
import { Play, Workshop } from './workshop.ts';

const Y = 11, BUTCHER = 10, HUNTER = 8, mind = (m: Mob) => m.wit as Settler, job = (m: Mob) => JOBS[tradeOf(m)] ?? null;
const again = (g: Workshop, m: Mob) => { const s = JSON.parse(JSON.stringify(m.save())); g.mobs.remove([m]); return g.mobs.wake(s)!; };
/** A meadow in the morning. Nobody comes by who was not asked to. */
const calm = <T extends Workshop>(g: T) => { (g.mobs.comers as unknown as { tick: unknown }).tick = () => {}; g.clock = 3000; return g; };
const meadow = () => { const g = calm(new Workshop(Y - 1, B.TURF)), p = g.person(20.5, Y, 20.5); return { g, p }; };
/** Somebody of a village: `dye` says what they do, see JOBLESS. */
const settler = (g: Workshop, x: number, z: number, dye = JOBLESS) => { const m = g.mobs.add('settler', x + 0.5, Y, z + 0.5, false, 3); mind(m).home = [x, Y, z]; mind(m).enroll(); m.dye = dye; return m; };
const smoker = (g: Workshop, x: number, z: number) => { g.put(x, Y, z, B.SMOKER); return pos(x, Y, z); };
const fletching = (g: Workshop, x: number, z: number) => { g.world.set(x, Y, z, B.station('fletching_table', 0)); return pos(x, Y, z); };
/** Somebody who learned to be a hunter at a smokehouse when that was still possible, as an older world remembers them. */
const veteran = (g: Workshop, post: number) => { const m = settler(g, 0, 0, HUNTER); mind(m).post = post; return again(g, m); };

describe('trades', () => {
  it('stay what they are for everybody there has ever been', () => {
    const was = ['farmer', 'fisher', 'smith', 'scribe', 'weaver', 'mason', 'healer', 'hunter'];
    for (let coat = 0; coat < 16; coat++) expect([coat, JOBS[tradeOf({ coat, dye: 0 })]]).toEqual([coat, was[coat % 8]]);
    for (let dye = 1; dye <= 8; dye++) expect([dye, JOBS[tradeOf({ coat: 5, dye })]]).toEqual([dye, was[dye - 1]]);
    expect([tradeOf({ coat: 5, dye: JOBLESS }), JOBS[tradeOf({ coat: 5, dye: BUTCHER })], RUSTIC]).toEqual([-1, 'butcher', 8]);
    for (let coat = 0; coat < 16; coat++) expect(dressed(coat, coat % 8, false)).toBe(FOLK_LOOKS.settler[coat]);
  });
});

describe('a butcher', () => {
  it('deals in meat, for as much as people know from other places', () => {
    const lines = DEALS.filter((d) => d.job === 'butcher').map((d) => `${d.rank}: ${d.give.map((s) => `${s.n} ${s.key}`).join(' + ')} = ${d.get.n} ${d.get.key}`);
    expect(lines).toEqual(expect.arrayContaining([
      '0: 14 raw_poultry = 1 penny', '0: 4 raw_hare = 1 penny', '0: 7 raw_pork = 1 penny', '0: 1 penny = 1 hare_stew', '1: 15 coal = 1 penny', '1: 1 penny = 8 roast_poultry', '1: 1 penny = 5 roast_pork',
      '2: 10 raw_beef = 1 penny', '2: 7 raw_mutton = 1 penny', '4: 10 berries = 1 penny',
    ]));
    const seen = new Set<string>();
    for (let s = 0; s < 256; s++) { const l = trades('butcher', s / 255, true); expect([0, 1, 2, 3, 4].map((r) => l.filter((t) => t.rank === r).length)).toEqual([2, 2, 2, 2, 2]); for (const t of l) seen.add(`${t.give[0]!.key} ${t.get.key}`); }
    expect(seen.size).toBe(lines.length); // everything on the list is for sale somewhere
  });
  it('learns the trade at a smokehouse, and a hunter only at a fletching table', () => {
    expect([TOOLS.butcher, TOOLS.hunter, JOBS[teaches(B.voxel(B.SMOKER, 5))], TITLE.butcher]).toEqual([['smoker'], ['fletching_table'], 'butcher', 'Butcher']);
    const { g } = meadow(), m = settler(g, 0, 0), k = smoker(g, 5, 2);
    for (let i = 0; i < 900 && mind(m).jobless; i++) g.live(1);
    expect([m.dye, job(m), mind(m).job, mind(m).post, mind(m).roleTitle]).toEqual([BUTCHER, 'butcher', 'butcher', k, null]);
    expect(mind(m).wares.length).toBe(10);
  });
  it('is still one after the world was put away, and gone without the smokehouse only if nobody has bought anything', () => {
    for (const traded of [false, true]) {
      const { g, p } = meadow(), k = smoker(g, 3, 1), m = settler(g, 0, 0);
      g.live(500);
      expect(job(m)).toBe('butcher');
      if (traded) expect(mind(m).deal(0, p)).toBe(1);
      const back = again(g, m);
      expect([job(back), mind(back).post, mind(back).wares]).toEqual(['butcher', k, mind(m).wares]);
      g.live(20);
      expect([job(back), mind(back).post]).toEqual(['butcher', k]);
      g.world.set(3, Y, 1, 0);
      g.live(10);
      expect([traded, job(back), back.dye]).toEqual([traded, traded ? 'butcher' : null, traded ? BUTCHER : JOBLESS]);
    }
  });
  it('is one again after a night as one of the dead', () => {
    const { g } = meadow(), m = settler(g, 0, 0, BUTCHER), back = g.mobs.become(g.mobs.become(m, 'moonstruck'), 'settler');
    expect(job(back)).toBe('butcher');
  });
  it('chops away at the smokehouse, gets new goods there and changes nothing', () => {
    const { g, p } = meadow(), touched: number[] = [];
    smoker(g, 3, 1);
    const m = settler(g, 0, 0), set = g.world.set.bind(g.world);
    g.live(500);
    (g.world as unknown as { set: unknown }).set = (x: number, y: number, z: number, v: number) => { touched.push(v); return set(x, y, z, v); };
    mind(m).deal(0, p, 3);
    const { used } = mind(m) as unknown as { used: number[] };
    expect(used[0]).toBe(3);
    g.clock = 6100; g.heard.length = 0;
    let chops = 0;
    for (let i = 0; i < 20000 && (chops <= 100 || used === (mind(m) as unknown as { used: number[] }).used); i++) g.live(1, () => { if (m.act === 'cleave' && m.held === 'iron_blade' && m.near({ x: 3.5, y: Y, z: 1.5 }) < 1.6) chops++; }); // when they go to work is a matter of luck
    expect(chops > 100).toBe(true);
    const heard: string[] = [], silent = new Proxy({}, { get: () => () => {} }) as Scene['fx'], audio = new Proxy({}, { get: (_t, k) => (name: string) => { heard.push(`${String(k)} ${name}`); } }) as Scene['audio'];
    for (const [, play] of CLIPS.cleave!.cues!) play({ fx: silent, audio, held: 'iron_blade', n: 0, seed: 0.3, far: 1, level: 0, at: (x, y, z) => [x, y, z], hand: () => [0, 1, 0], voxel: () => 0, ahead: [0, 1] });
    expect(heard).toContain('dig wood'); // every screen plays that for itself
    expect((mind(m) as unknown as { used: number[] }).used.some(Boolean)).toBe(false);
    expect(touched).toEqual([]);
  });
  it('wears a red kerchief and a white apron, whoever it is', () => {
    const plain = (n: number, poor: boolean) => dressed(n, -1, poor).pieces.length;
    for (const poor of [false, true]) for (let n = 0; n < 16; n++) {
      const b = dressed(n, 8, poor), more = b.pieces.slice(-15), sum = (c: readonly number[]) => c[0]! + c[1]! + c[2]!;
      expect([n, b.pieces.length - plain(n, poor)]).toEqual([n, 15]);
      expect(b).toBe(dressed(n, 8, poor));
      for (const t of [2, 7, -1]) expect(b).not.toBe(dressed(n, t, poor));
      const [kerchief, , , , , apron] = more, [r, green, blue] = kerchief!.skin.root;
      expect([n, r! > green! * (poor ? 1.3 : 3), r! > blue! * (poor ? 1.3 : 3), sum(apron!.skin.root) > sum(kerchief!.skin.root) * 1.5]).toEqual([n, true, true, true]);
      for (const { at, skin } of more) expect([...at, ...skin.half, ...skin.root].every(Number.isFinite) && skin.half.every((h) => h > 0)).toBe(true);
    }
  });
  it('gives away something roasted when a band has been driven off', () => {
    const { g, p } = meadow(), m = settler(g, 0, 0, BUTCHER);
    p.body.put(4.5, Y, 0.5);
    (g.mobs.raids as unknown as { win(a: object): void }).win({ home: [0, Y, 0], bell: null, wave: 3, pause: 0, left: 900, band: [], beaten: 0, alone: 0 });
    expect(g.things.drops.map((d) => d.s.key)).toEqual(['roast_pork']);
    expect(ITEMS.has('roast_pork') && m.collar > 0).toBe(true);
  });
});

describe('a hunter who learned the trade at a smokehouse, back when one could', () => {
  it('keeps it, works on there and gets new goods, though nobody has bought anything yet', () => {
    const { g } = meadow(), k = smoker(g, 3, 1), m = veteran(g, k), { wares } = mind(m), o = settler(g, 6, 0), w = mind(m) as unknown as { used: number[]; period: number };
    g.live(400);
    expect([mind(o).jobless, mind(o).post]).toEqual([true, null]); // the smokehouse is taken
    g.mobs.remove([o]); // who likes to talk, and takes others from their work
    w.used = [16];
    g.clock = 6100;
    for (let i = 0; i < 20000 && w.used.some(Boolean); i++) g.live(1);
    expect([job(m), mind(m).post, w.used.some(Boolean)]).toEqual(['hunter', k, false]);
    expect(mind(m).wares).toBe(wares);
    g.world.set(3, Y, 1, 0); // as ever
    g.live(10);
    expect(job(m)).toBe(null);
  });
  it('and moves to a fletching table as soon as there is one, so that somebody else can be the butcher', () => {
    const { g } = meadow(), k = smoker(g, 3, 1), m = veteran(g, k), { wares } = mind(m);
    g.live(300);
    expect(mind(m).post).toBe(k);
    const table = fletching(g, -4, 2);
    g.live(200);
    expect(mind(m).post).toBe(table);
    const o = settler(g, 6, 0);
    g.live(900);
    expect([job(m), mind(m).post, job(o), mind(o).post]).toEqual(['hunter', table, 'butcher', k]);
    expect(mind(m).wares).toBe(wares);
    g.live(300);
    expect([mind(m).post, mind(o).post]).toEqual([table, k]);
  });
  it('but nobody who has another trade can do it there', () => {
    const { g } = meadow(), k = smoker(g, 3, 1), m = settler(g, 0, 0, 4), h = settler(g, 6, 0, HUNTER);
    mind(m).post = k;
    g.live(20);
    expect(job(m)).toBe(null); // a scribe at a smokehouse
    g.live(700);
    expect([job(m), mind(m).post, job(h), mind(h).post]).toEqual(['butcher', k, 'hunter', null]); // and no hunter goes there now who was not there before
  });
});

describe('the window of a butcher', () => {
  beforeEach(() => { openPage(); vi.spyOn(performance, 'now').mockImplementation(() => 9000); });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  it('says who it is and sells what it shows', () => {
    const g = calm(new Play(Y - 1, B.TURF)), m = settler(g, 2, 0, BUTCHER), { slots } = g.player.inv;
    g.live(2);
    const { wares } = mind(m), i = wares.findIndex((t) => t.rank === 0 && t.get.key === 'penny'), [price] = wares[i]!.give;
    slots[0] = { key: price!.key, n: price!.n * 2 };
    const win = new Window(g as unknown as Game, 'trade', [m.id, -1, 0], () => {}), el = win.el as unknown as El;
    page.body.append(el);
    expect(win.refresh()).toBe(true);
    const rows = el.querySelectorAll('.offer');
    expect([el.querySelector('h2')!.textContent, rows.length, rows.filter((r) => !r.hidden).length]).toEqual(['Butcher', 10, 2]);
    rows[i]!.meet('click');
    expect([slots.find((s) => s?.key === price!.key)?.n, slots.find((s) => s?.key === 'penny')?.n]).toEqual([price!.n, 1]);
  });
});
