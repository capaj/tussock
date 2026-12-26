import { afterEach, describe, expect, it, vi } from 'vitest';
import { CLOTHS, COLOURS, stranger } from '../src/entity/look.ts';
import { Peers } from '../src/net/peers.ts';
import { beside, type Host } from '../src/game/landing.ts';
import { Mover, free, sense } from '../src/game/physics.ts';
import { depth } from '../src/ui/heading.ts';
import { Roll } from '../src/ui/roll.ts';
import { lineOf, metres, northOf, sizeAt, wayTo, yonder } from '../src/ui/way.ts';
import * as B from '../src/world/blocks.ts';
import { END, HUB, NETHER } from '../src/world/realms.ts';
import { type El, openPage } from './page.ts';
import { Sandbox } from './sandbox.ts';

const here = { x: 10, y: 64, z: -20 }, by = (x: number, y: number, z: number) => ({ x: here.x + x, y: here.y + y, z: here.z + z });

describe('the compass', () => {
  it('knows the way to somebody from wherever one looks', () => {
    expect(wayTo(here, 0, by(0, 0, -30))).toEqual({ off: 0, away: 30, rise: 0 }); // north, straight ahead
    expect(wayTo(here, 0, by(5, 0, 0)).off).toBeCloseTo(90);
    expect(wayTo(here, 0, by(-5, 0, 0)).off).toBeCloseTo(-90);
    expect(Math.abs(wayTo(here, 0, by(0, 0, 5)).off)).toBeCloseTo(180);
    for (const yaw of [-7, -2, 0.4, 3, 40]) { // whatever is where the view goes is straight ahead, and a turn to the left moves it to the right
      const ahead = by(-Math.sin(yaw) * 12, 0, -Math.cos(yaw) * 12);
      expect(wayTo(here, yaw, ahead).off).toBeCloseTo(0);
      expect(wayTo(here, yaw + 0.5, ahead).off).toBeCloseTo(28.65, 1);
    }
  });
  it('tells how high somebody is who is below ground, and where most of the diamonds are', () => {
    expect([200, 64, 56].map(depth)).toEqual([null, null, null]);
    expect([55.9, 43, 21, 20.5, 11, 0].map((y) => depth(y))).toEqual([['Height 55', false], ['Height 43', false], ['Height 21', false], ['Height 20', true], ['Height 11', true], ['Height 0', true]].map(([text, rich]) => ({ text, rich })));
  });
  it('turns like a compass: north, east, south, west to the right', () => {
    expect([0, -Math.PI / 2, -Math.PI, -Math.PI * 1.5, -Math.PI * 4].map((yaw) => Math.round(northOf(yaw)) % 360)).toEqual([0, 90, 180, 270, 0]);
    expect(northOf(0.1)).toBeCloseTo(354.27, 1);
  });
  it('shows when somebody is far above or below', () => {
    expect(wayTo(here, 0, by(0, 30, -10)).rise).toBe(1);
    expect(wayTo(here, 0, by(0, -30, -10)).rise).toBe(-1);
    expect(wayTo(here, 0, by(0, 3, -1)).rise).toBe(0); // a few steps up
    expect(wayTo(here, 0, by(0, 30, -300)).rise).toBe(0); // the next hill
    expect(wayTo(here, 0, by(0, 30, -40)).away).toBe(50);
  });
  it('points to nobody in another world, but says where they are', () => {
    const there = by(HUB[NETHER], 0, 0), end = by(HUB[END], 0, 0);
    expect([wayTo(here, 0, there).away, wayTo(there, 0, end).away, wayTo(end, 0, here).away]).toEqual([Infinity, Infinity, Infinity]);
    expect(wayTo(there, 0, by(HUB[NETHER], 0, -30))).toEqual({ off: 0, away: 30, rise: 0 });
    expect([here, there, end].map((s) => yonder(s.x))).toEqual(['in the Overworld', 'in the Nether', 'in the End']);
    expect([depth(80, there.x), depth(12, there.x), depth(40, end.x)]).toEqual([{ text: 'Height 80', rich: false }, { text: 'Height 12', rich: false }, null]);
  });
  it('draws those far away smaller, but never too small to see', () => {
    const sizes = [0, 10, 24, 50, 100, 200, 400, 5000].map(sizeAt);
    expect(sizes.slice(0, 3)).toEqual([1, 1, 1]);
    for (let i = 3; i < 7; i++) expect(sizes[i]!).toBeLessThan(sizes[i - 1]!);
    expect(sizes[7]).toBeCloseTo(0.42);
  });
  it('gives a dozen people a colour each', () => {
    expect(new Set(CLOTHS.map((c) => c.dot)).size).toBe(CLOTHS.length);
    const all = new Peers(), wears = (id: number, top: number) => all.greet(id, `P${id}`, { ...stranger(id), top });
    for (let i = 0; i < COLOURS; i++) wears(i + 1, i);
    expect(new Set(Array.from({ length: COLOURS }, (_, i) => all.badge(i + 1)[0])).size).toBe(COLOURS);
    wears(40, 3);
    expect([all.badge(4), all.badge(40)]).toEqual([[CLOTHS[3]!.dot, false], [CLOTHS[3]!.dot, true]]); // a ring instead of a dot
    all.dress(40, { ...stranger(1), top: 9 });
    expect(all.badge(40)[0]).toBe(CLOTHS[9]!.dot);
  });
  it('puts distances and lines into words and bars', () => {
    expect([0.4, 45.6, 999.2, 1530].map(metres)).toEqual(['0 m', '46 m', '999 m', '1.5 km']);
    expect([-1, 1, 60, 61, 150, 300, 301, 9000].map(lineOf)).toEqual([0, 4, 4, 3, 3, 2, 1, 1]);
  });
});

describe('a place beside somebody', () => {
  const host = (more: Partial<Host> = {}): Host => ({ x: 0.5, y: 11, z: 0.5, yaw: 0, flying: false, ...more }), box = (w: Sandbox, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, v: number) => { for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) w.set(x, y, z, v); };
  const roomy = (w: Sandbox, at: readonly number[]) => free(w.get, at[0]!, at[1]!, at[2]!, 0.6, 1.8);
  const off = (at: readonly number[], h = host()) => Math.hypot(at[0]! - h.x, at[2]! - h.z);

  it('is two steps in front of them on open ground, whichever way they look', () => {
    const w = new Sandbox();
    for (const yaw of [0, 1, 2.2, 3.1, -2, -0.7]) {
      const at = beside(w.get, host({ yaw }))!;
      expect(at[1]).toBeCloseTo(11, 5);
      expect(off(at)).toBeGreaterThan(1.4); expect(off(at)).toBeLessThan(2.9);
      expect((-Math.sin(yaw) * (at[0] - 0.5) - Math.cos(yaw) * (at[2] - 0.5)) / off(at)).toBeGreaterThan(0.8);
    }
  });
  it('is never on the other side of a wall or a window', () => {
    for (const v of [B.STONE, B.GLASS, B.PANE]) {
      const w = new Sandbox();
      box(w, -6, 11, -1, 6, 13, -1, v);
      const at = beside(w.get, host())!;
      expect(at[2]).toBeGreaterThan(0);
      expect(roomy(w, at)).toBe(true);
    }
  });
  it('is on the same side of a fence if possible', () => {
    const w = new Sandbox(), oak = [...B.FENCES][0]!;
    box(w, -6, 11, -1, 6, 11, -1, oak);
    expect(beside(w.get, host())![2]).toBeGreaterThan(0);
    box(w, -6, 11, 1, 6, 13, 1, B.STONE); // a passage between a fence and a wall
    const at = beside(w.get, host())!;
    expect(Math.floor(at[2])).toBe(0);
  });
  it('is further along in a narrow tunnel, and nowhere at the bottom of a shaft', () => {
    const w = new Sandbox(30);
    box(w, 0, 11, -8, 0, 12, 8, 0);
    const at = beside(w.get, host())!;
    expect([Math.floor(at[0]), at[1]]).toEqual([0, 11]);
    expect(at[2]).toBeLessThan(0);
    const s = new Sandbox(30);
    box(s, 0, 11, 0, 0, 30, 0, 0);
    expect(beside(s.get, host())).toBeNull();
    const c = new Sandbox(); // a closet in the middle of a field
    box(c, -1, 11, -1, 1, 13, 1, B.STONE); box(c, 0, 11, 0, 0, 12, 0, 0);
    expect(beside(c.get, host())).toBeNull();
  });
  it('is not over the edge of a cliff', () => {
    const w = new Sandbox(-1);
    box(w, -4, 10, 0, 4, 10, 6, B.STONE);
    const at = beside(w.get, host())!; // they look out over the abyss
    expect(at[1]).toBe(11);
    expect(at[2]).toBeGreaterThan(0);
    const p = new Sandbox(-1);
    box(p, 0, 0, 0, 0, 10, 0, B.STONE); // on top of a pillar there is room for one
    expect(beside(p.get, host())).toBeNull();
  });
  it('is on dry land rather than in the water, and in the water rather than in magma', () => {
    const w = new Sandbox();
    box(w, -6, 9, -6, 6, 10, -1, B.WATER);
    const at = beside(w.get, host())!, m = new Mover(0.6, 1.8);
    m.put(...at); sense(w.get, m, 0);
    expect(m.wet).toBe(0);
    const lake = new Sandbox();
    box(lake, -9, 4, -9, 9, 10, 9, B.WATER);
    const swims = beside(lake.get, host({ y: 9.8 }))!;
    m.put(...swims); sense(lake.get, m, 0);
    expect(m.wet).toBeGreaterThan(0.3); expect(m.wet).toBeLessThan(1.2); // the head is above the water
    const hot = new Sandbox();
    box(hot, -6, 10, -6, 6, 10, 6, B.MAGMA);
    hot.set(0, 10, 0, B.STONE); hot.set(2, 10, 1, B.STONE);
    const only = beside(hot.get, host())!;
    expect(only.map(Math.floor)).toEqual([2, 11, 1]);
    hot.set(2, 10, 1, B.MAGMA);
    expect(beside(hot.get, host())).toBeNull();
  });
  it('is under the ice with somebody who dives there', () => {
    const w = new Sandbox();
    box(w, -9, 4, -9, 9, 9, 9, B.WATER);
    box(w, -9, 10, -9, 9, 10, 9, B.ICE);
    for (const y of [5, 6, 7.3, 8.15]) {
      const at = beside(w.get, host({ y }))!;
      expect(at[1] + 1.8).toBeLessThanOrEqual(10.0001);
      expect(roomy(w, at)).toBe(true);
    }
  });
  it('keeps clear of cactuses and of other people', () => {
    const w = new Sandbox(), first = beside(w.get, host())!, others = [{ x: first[0], y: first[1], z: first[2] }], second = beside(w.get, host(), others)!;
    expect(Math.hypot(second[0] - first[0], second[2] - first[2])).toBeGreaterThan(0.8);
    const thorns = new Sandbox();
    box(thorns, -4, 11, -4, 4, 11, 4, B.CACTUS);
    thorns.set(0, 11, 0, 0); thorns.set(1, 11, 2, 0); // a gap behind them
    expect(beside(thorns.get, host())!.map(Math.floor)).toEqual([1, 11, 2]);
  });
  it('is on the ground below whoever jumps or falls, and in the air beside whoever flies', () => {
    const w = new Sandbox();
    expect(beside(w.get, host({ y: 12.2 }))![1]).toBeCloseTo(11, 5);
    expect(beside(w.get, host({ y: 60 }))![1]).toBeCloseTo(11, 5);
    expect(beside(w.get, host({ y: 60.3, flying: true }))![1]).toBeCloseTo(60.3, 5);
  });
  it('fits on steps, slabs and under low ceilings', () => {
    const w = new Sandbox();
    box(w, -6, 11, -6, 6, 11, -1, B.SLABS[0]!);
    const at = beside(w.get, host())!;
    expect(roomy(w, at)).toBe(true);
    expect(at[1]).toBeLessThanOrEqual(11.5);
    const low = new Sandbox();
    box(low, -6, 12, -6, 6, 12, -1, B.STONE); // in front one could only crawl
    expect(beside(low.get, host())![2]).toBeGreaterThan(0);
  });
});

describe('the list of players', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const fake = (owner: boolean, barred: string[] = []) => {
    const peers = new Peers(), acts: [string, unknown][] = [];
    peers.greet(1, 'Heron', stranger(0));
    peers.greet(2, 'Moss', stranger(1));
    const link = {
      id: 1, owner, barred, peers, pings: new Map([[1, 12], [2, 24]]), welcome: { world: 'Hollow Hill' },
      kick: (id: number) => acts.push(['kick', id]),
      ban: (id: number) => acts.push(['ban', id]),
      pardon: (name: string) => acts.push(['pardon', name]),
    };
    const game = { link, player: { body: { x: 0, y: 64, z: 0 } }, engine: { cam: { yaw: 0 } }, use: { gamepad: false, touch: false } };
    return { game, link, acts };
  };

  it('shows kick, ban and unban only to the owner, with confirmation before acting', () => {
    openPage();
    const guest = fake(false, ['Ash']);
    const guestRoll = new Roll(guest.game as never, null, () => {}, () => {});
    const gEl = guestRoll.el as unknown as El;
    expect([gEl.querySelectorAll('.kick').length, gEl.querySelectorAll('.ban').length, (gEl.querySelector('.barred') as El).hidden]).toEqual([0, 0, true]);
    guestRoll.dispose();

    const owned = fake(true, ['Ash']), visited: number[] = [];
    const roll = new Roll(owned.game as never, null, (id) => visited.push(id), () => {});
    const el = roll.el as unknown as El;
    const kicks = el.querySelectorAll('.kick:not(.hide)'), bans = el.querySelectorAll('.ban:not(.hide)'), pardons = el.querySelectorAll('.pardon');
    expect([kicks.length, bans.length, pardons.length]).toEqual([1, 1, 1]);
    // first click asks, clicking ban cancels kick, second click acts
    kicks[0]!.click();
    expect([kicks[0]!.textContent, owned.acts]).toEqual(['Kick?', []]);
    bans[0]!.click();
    expect([kicks[0]!.textContent, bans[0]!.textContent, owned.acts]).toEqual(['Kick', 'Ban?', []]);
    bans[0]!.click();
    expect(owned.acts).toEqual([['ban', 2]]);
    // unban acts immediately
    pardons[0]!.click();
    expect(owned.acts).toEqual([['ban', 2], ['pardon', 'Ash']]);
    // keyboard navigation reaches kick, ban and unban, and ignores key repeat on Enter
    roll.key('ArrowDown');
    roll.key('ArrowRight');
    roll.key('Enter', true);
    expect([kicks[0]!.textContent, owned.acts.length]).toEqual(['Kick', 2]);
    roll.key('Enter');
    expect([kicks[0]!.textContent, owned.acts.length]).toEqual(['Kick?', 2]);
    roll.key('Enter');
    expect(owned.acts.at(-1)).toEqual(['kick', 2]);
    roll.key('ArrowDown');
    roll.key('Enter');
    expect(owned.acts.at(-1)).toEqual(['pardon', 'Ash']);
    expect(visited).toEqual([]);
    roll.dispose();
  });
});
