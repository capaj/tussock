import { describe, expect, it } from 'vitest';
import type { Mob } from '../src/entity/mobs.ts';
import { SPECIES, type MobKey } from '../src/entity/species.ts';
import type { Settler } from '../src/entity/wits/folk.ts';
import * as B from '../src/world/blocks.ts';
import { Basin, Workshop } from './workshop.ts';

const Y = 11, KINDS = Object.keys(SPECIES) as MobKey[];
/** Whoever is out to harm people, and all the rest. The dragon is the one enemy that lives in the sun. */
const ENEMIES = KINDS.filter((k) => SPECIES[k].hostile && k !== 'dragon'), OTHERS = KINDS.filter((k) => !SPECIES[k].hostile);
/** A plain, somebody on it whom nobody can harm, and nobody comes by who was not asked to. */
const plain = (clock = 6000, sky = 15) => {
  const g = new Workshop(Y - 1), p = g.person(-8.5, Y, 0.5);
  (g.mobs.comers as unknown as { tick: unknown }).tick = () => {};
  p.creative = true;
  g.clock = clock;
  g.world.lightAt = () => ({ sky, block: 0 }) as never;
  return { g, p };
};
const put = (g: Workshop, kind: MobKey, x = 0.5, coat?: number): Mob => { const m = g.mobs.add(kind, x, Y, 0.5, false, coat); if (m.wit) m.wit.stays = true; return m; };
/** Ticks until it is on fire, or null if that does not happen. */
const lights = (g: Workshop, m: Mob, n = 220) => { for (let i = 0; i < n && !m.dead && !m.lost; i++) { g.live(1); if (m.burning) return i; } return null; };

describe('the sun', () => {
  it('sets fire to every enemy there is, within a few seconds', () => {
    expect(ENEMIES.length).toBe(38);
    for (const kind of ENEMIES) { const { g } = plain(); expect([kind, lights(g, put(g, kind)) !== null]).toEqual([kind, true]); }
  });
  it('burns them until nothing is left, and nobody finds anything there', () => {
    for (const kind of ENEMIES) {
      if (SPECIES[kind].boss || kind === 'witch') continue; // both have a test of their own
      const { g } = plain(), m = put(g, kind, 0.5, 0);
      m.hp = Math.min(m.hp, 12);
      let out = 0;
      lights(g, m);
      for (let i = 0; i < 500 && !m.dead && !m.lost; i++) { g.live(1); if (!m.burning) out++; }
      expect([kind, m.dead, out, g.things.drops.length + g.things.orbs.length]).toEqual([kind, true, 0, 0]);
    }
  });
  it('takes one from them every second', () => {
    for (const kind of ['zombie', 'cragling', 'bandit', 'razorback', 'war_ox'] as const) {
      const { g } = plain(), m = put(g, kind);
      lights(g, m);
      const { hp } = m;
      g.live(400);
      expect([kind, hp - m.hp]).toEqual([kind, Math.min(hp, 20)]);
    }
  });
  it('does nothing to anybody else', () => {
    expect(OTHERS).toEqual(expect.arrayContaining(['wolf', 'puffcap', 'lankin', 'hollow_brock', 'settler', 'iron_golem', 'cat', 'horse', 'bone_horse']));
    for (const kind of OTHERS) { const { g } = plain(); expect([kind, lights(g, put(g, kind))]).toEqual([kind, null]); }
    // not to wolves either that were after somebody a moment ago
    const { g, p } = plain(18000), pack = [0, 1, 2].map((i) => put(g, 'wolf', 4.5 + i));
    p.creative = false; g.dim = 11;
    for (const m of pack) m.stray = true;
    g.live(200);
    expect(pack.some((m) => m.foe === p)).toBe(true);
    g.clock = 60; g.dim = 0;
    let fire = false;
    g.live(400, () => { fire ||= pack.some((m) => m.burning || m.hp < m.full); });
    expect(fire).toBe(false);
  });
  it('does so from the moment it rises until it sets, and not before or after', () => {
    for (const [clock, burns] of [[18000, false], [23461, false], [20, false], [60, true], [300, true], [1000, true], [6000, true], [11900, true], [11960, false], [12600, false]] as const)
      for (const kind of ['zombie', 'spider', 'cragling'] as const) { const { g } = plain(clock); expect([clock, kind, lights(g, put(g, kind)) !== null]).toEqual([clock, kind, burns]); }
  });
  it('does not reach those under a tree or a roof, nor those in the water', () => {
    for (const kind of ENEMIES) { const { g } = plain(6000, 14); expect([kind, lights(g, put(g, kind))]).toEqual([kind, null]); }
    const sea = new Workshop(Y, B.STONE, new Basin(10, 40)), diver = sea.person(0.5, 60, 0.5);
    (sea.mobs.comers as unknown as { tick: unknown }).tick = () => {};
    diver.creative = true; sea.clock = 6000;
    const all = (['zombie', 'skeleton', 'tidewalker', 'anglerfish', 'grave_nautilus'] as const).map((k, i) => { const m = sea.mobs.add(k, 3.5 + i * 2, 56, 0.5); m.wit!.stays = true; return m; });
    const lit = new Set<string>();
    let dry = 0; // somebody who floats up may leap out of it for a moment
    sea.live(200, () => { diver.body.put(0.5, 60, 0.5); for (const m of all) if (m.body.wet <= 0.2) dry++; else if (m.burning) lit.add(m.kind); });
    expect([dry < 50, [...lit]]).toEqual([true, []]);
  });
  it('puts itself out in water, and goes on for a while in the shade', () => {
    const { g } = plain(), m = put(g, 'zombie');
    lights(g, m);
    g.live(40);
    g.world.lightAt = () => ({ sky: 4, block: 0 }) as never;
    g.live(20);
    expect(m.burning).toBe(true);
    g.live(150);
    expect(m.burning).toBe(false);
    g.world.lightAt = () => ({ sky: 15, block: 0 }) as never;
    lights(g, m);
    expect(m.burning).toBe(true);
    for (let x = -12; x <= 12; x++) for (let z = -12; z <= 12; z++) for (let y = 0; y < 2; y++) g.put(x, Y + y, z, B.WATER);
    g.live(5);
    expect(m.burning).toBe(false);
  });
  it('shows everybody how they end: nobody who burns just vanishes', () => {
    const { g } = plain(1000), all = Array.from({ length: 60 }, (_, i) => g.mobs.add(i % 2 ? 'spider' : 'zombie', 26 + (i % 40), Y, Math.floor(i / 8) * 3));
    let burnt = 0;
    g.live(700, () => { burnt = Math.max(burnt, all.filter((m) => m.dead && m.burning).length); });
    expect(burnt).toBeGreaterThan(54); // a few are gone before they catch fire
  });
  it('reaches those as well whom people see from far away, where everything else stands still', () => {
    const { g } = plain(), far = [89, 95, 101].map((x) => put(g, 'zombie', x)), calm = put(g, 'drumlin', 105), shade = put(g, 'zombie', -124);
    const light = g.world.lightAt; g.world.lightAt = ((x: number, y: number, z: number) => (x < -100 ? { sky: 9, block: 0 } : light.call(g.world, x, y, z))) as never;
    const where = () => [calm, shade].map((m) => [m.body.x, m.body.z, m.yaw]), was = where();
    let seen = 0;
    g.live(700, () => { seen = Math.max(seen, far.filter((m) => m.burning && !m.dead).length); });
    expect([seen, far.map((m) => m.dead), where()]).toEqual([3, [true, true, true], was]);
  });
  it('does not mind who has been won over', () => {
    for (const tame of [false, true]) {
      const { g, p } = plain(), m = put(g, 'grave_nautilus');
      if (tame) m.befriend(p);
      expect([tame, lights(g, m) !== null]).toEqual([tame, !tame]);
    }
  });
  it('is no match for a dragon', () => {
    const { g } = plain(), m = g.mobs.add('dragon', 0.5, Y + 40, 0.5);
    g.live(400);
    expect([m.burning, m.hp]).toEqual([false, m.full]);
  });
  it('outlasts whatever a witch drinks against it', () => {
    const { g } = plain(), m = put(g, 'witch');
    let sips = 0, was = false;
    for (let i = 0; i < 3000 && !m.dead; i++) { g.live(1); const has = m.has('fireproof') > 0; if (has && !was) sips++; was = has; }
    expect([m.dead, sips > 0]).toEqual([true, true]);
  });
  it('gives those back their own mind who were bitten, at once and without a scratch', () => {
    const { g } = plain(23000), m = put(g, 'settler', 0.5, 5);
    g.live(5);
    const k = g.mobs.become(m, 'moonstruck');
    g.live(100);
    expect(g.mobs.list.map((q) => q.kind)).toEqual(['moonstruck']);
    g.clock = 60;
    let fire = false;
    g.live(3, () => { fire ||= k.burning; });
    const back = g.mobs.list[0]!;
    expect([g.mobs.list.length, back.kind, back.coat, fire, back.hp === back.full, (back.wit as Settler).down]).toEqual([1, 'settler', 5, false, true, false]);
  });
  it('leaves those alone who are being cured already', () => {
    const { g, p } = plain(23000), m = g.mobs.become(put(g, 'settler', 0.5, 5), 'moonstruck');
    g.world.lightAt = () => ({ sky: 0, block: 14 }) as never;
    m.dose({ effect: 'weak', level: 1, ticks: 1800 }, 1, null);
    g.live(2);
    expect(m.offer({ key: 'aurora_apple', n: 1 }, p)).toBe(true);
    g.clock = 60;
    g.world.lightAt = () => ({ sky: 15, block: 0 }) as never;
    let fire = false;
    g.live(400, () => { fire ||= m.burning; });
    expect([fire, m.kind, g.mobs.list.includes(m), m.hp]).toEqual([false, 'moonstruck', true, m.full]);
  });
  it('burns old wood that walks. In the shade it falls apart in the morning', () => {
    for (const [sky, burnt] of [[15, true], [9, false]] as const) {
      const { g } = plain(60, sky);
      for (let y = 0; y < 5; y++) g.put(3, Y + y, 0, B.BIRCH_LOG);
      const m = g.mobs.add('gnarl', 0.5, Y, 0.5);
      let fire = false;
      g.live(900, () => { fire ||= m.burning; });
      expect([sky, fire, m.dead, g.mobs.list.includes(m)]).toEqual([sky, burnt, burnt, false]);
    }
  });
  it('does not spread from the enemies to wolves, animals and settlers, only to people and to each other', () => {
    const { g, p } = plain(6000, 9), by = put(g, 'skeleton', -5.5), burns = (kind: MobKey, who: Mob | typeof p) => { const q = put(g, kind, 5.5); q.hurt(1, who, null, 0, { fire: 100, kind: 'arrow' }); g.live(1); const is = q.burning; q.lost = true; g.live(1); return is; };
    expect(OTHERS.filter((k) => burns(k, by))).toEqual([]);
    expect(['zombie', 'spider', 'bandit', 'skeleton'].map((k) => burns(k as MobKey, by))).toEqual([true, true, true, true]);
    expect(['wolf', 'drumlin', 'zombie'].map((k) => burns(k as MobKey, p))).toEqual([true, true, true]); // a person with fire on their arrows is another matter
    // a zombie in the sun goes for whoever stands in the shade
    for (const who of ['iron_golem', 'person'] as const) {
      const { g, p } = plain(1000), m = put(g, 'zombie'), q = who === 'person' ? null : put(g, who, 1.9);
      g.world.lightAt = ((x: number) => ({ sky: x > 1.2 ? 9 : 15, block: 0 })) as never;
      let blows = 0, passed = 0;
      p.creative = who !== 'person';
      (p as { hurt: unknown }).hurt = (_n: number, _c: string, o: { fire?: number }) => { blows++; if (o.fire) passed++; return true; };
      for (let i = 0; i < 1200; i++) {
        m.hp = 1e6; m.body.put(0.5, Y, 0.5);
        if (q) { q.hp = q.full; q.body.put(1.9, Y, 0.5); } else p.body.put(1.6, Y, 0.5);
        g.live(1);
        if (q && q.hurtTime >= 9) blows++;
        if (q?.burning) passed++;
      }
      expect([who, m.burning, blows > 5, passed > 0]).toEqual([who, true, true, who === 'person']);
    }
  });
  it('sets fire to nothing but the enemies: what stands around them stays as it was', () => {
    const { g } = plain();
    for (let i = -3; i <= 3; i++) for (const [z, id] of [[-2, B.OAK_PLANKS], [2, B.WOOL], [3, B.OAK_LOG]] as const) g.put(i, Y, z, id);
    const was = JSON.stringify([...g.cells]);
    for (const kind of ['zombie', 'skeleton', 'slime', 'kindler', 'magma_slime', 'warlock', 'witch'] as const) put(g, kind);
    g.live(900);
    expect(JSON.stringify([...g.cells])).toBe(was);
  });
});
