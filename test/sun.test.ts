import { describe, expect, it } from 'vitest';
import type { Mob } from '../src/entity/mobs.ts';
import { SPECIES, type MobKey } from '../src/entity/species.ts';
import type { Settler } from '../src/entity/wits/folk.ts';
import * as B from '../src/world/blocks.ts';
import { Basin, Workshop } from './workshop.ts';

/** High enough to be out in the open and not in a cave. */
const Y = 64, KINDS = Object.keys(SPECIES) as MobKey[];
/** The zombies and the skeletons that cannot stand the sun, and all the rest. */
const BURN: MobKey[] = ['skeleton', 'rimebones', 'mirebones', 'zombie', 'tidewalker', 'draugr', 'moonstruck'], OTHERS = KINDS.filter((k) => !BURN.includes(k));
/** Enemies that get about on land, and are neither here for the night only nor on their way somewhere. */
const LASTING: MobKey[] = ['spider', 'cave_spider', 'cragling', 'slime', 'magma_slime', 'silverfish', 'witch', 'mummy', 'dustbones', 'sootbones', 'brock_guard', 'razorback', 'grave_boar', 'limpet', 'dust_devil'];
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
  it('sets fire to zombies and skeletons, within a few seconds', () => {
    expect(KINDS.filter((k) => SPECIES[k].burns).sort()).toEqual([...BURN].sort());
    for (const kind of BURN) { const { g } = plain(); expect([kind, lights(g, put(g, kind)) !== null]).toEqual([kind, true]); }
    const { g } = plain(), young = g.mobs.add('zombie', 0.5, Y, 0.5, true);
    young.wit!.stays = true;
    expect(lights(g, young)).not.toBe(null);
  });
  it('burns them until nothing is left, and nobody finds anything there', () => {
    for (const kind of BURN) {
      const { g } = plain(), m = put(g, kind, 0.5, 0);
      m.hp = Math.min(m.hp, 12);
      let out = 0;
      lights(g, m);
      for (let i = 0; i < 500 && !m.dead && !m.lost; i++) { g.live(1); if (!m.burning) out++; }
      expect([kind, m.dead, out, g.things.drops.length + g.things.orbs.length]).toEqual([kind, true, 0, 0]);
    }
  });
  it('takes one from them every second', () => {
    for (const kind of ['zombie', 'skeleton', 'mirebones', 'draugr'] as const) {
      const { g } = plain(), m = put(g, kind);
      lights(g, m);
      const { hp } = m;
      g.live(300);
      expect([kind, hp - m.hp]).toEqual([kind, 15]);
    }
  });
  it('does nothing to anybody else', () => {
    expect(OTHERS).toEqual(expect.arrayContaining([...LASTING, 'nightkite', 'grave_nautilus', 'kindler', 'dirge', 'gnarl', 'delver', 'anglerfish', 'bandit', 'marauder', 'warlock', 'imp', 'war_ox', 'barrow_king', 'dragon', 'wolf', 'puffcap', 'lankin', 'hollow_brock', 'settler', 'iron_golem', 'cat', 'horse', 'bone_horse']));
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
  it('leaves all the other enemies as they are, from the morning to the evening', () => {
    for (const kind of LASTING) {
      const { g } = plain(60), all = [-2, 0, 2].map((z) => g.mobs.add(kind, 21.5, Y, z * 2 + 0.5, false, 0)); // nobody asked these to stay
      let fire = false;
      for (const clock of [60, 700, 3000, 6000, 11000]) { g.clock = clock; g.live(240, () => { for (const m of all) { fire ||= m.burning; m.body.put(21.5, Y, m.body.z); } }); }
      expect([kind, fire, all.every((m) => g.mobs.list.includes(m)), all.map((m) => m.hp)]).toEqual([kind, false, true, all.map((m) => m.full)]);
    }
  });
  it('does not make anybody vanish whom people could still see', () => {
    const { g, p } = plain(1000), all = LASTING.map((kind, i) => g.mobs.add(kind, 27.5, Y, i * 1.5 - 9, false, 0)), was = all.map((m) => [m.body.x, m.body.z] as const);
    g.live(1600, () => all.forEach((m, i) => { m.body.put(was[i]![0], Y, was[i]![1]); m.hp = m.full; }));
    expect(all.filter((m) => !g.mobs.list.includes(m)).map((m) => m.kind)).toEqual([]);
    p.body.put(400.5, Y, 0.5); // far away from everybody they are forgotten, by day as well as at night
    g.live(1);
    expect(g.mobs.list).toEqual([]);
  });
  it('sends those away that only come for the night, alive', () => {
    for (const kind of ['nightkite', 'dirge'] as const) for (const stays of [false, true]) {
      const { g, p } = plain(18000), m = g.mobs.add(kind, 9.5, Y + 16, 0.5);
      m.wit!.stays = stays;
      p.creative = false; g.dim = 11;
      g.live(600, () => p.body.put(0.5, Y, 0.5));
      expect([kind, m.foe === p]).toEqual([kind, true]);
      g.clock = 60; g.dim = 0;
      g.live(60, () => p.body.put(0.5, Y, 0.5)); // what was already on its way may still arrive
      if (stays) { g.live(900); expect([kind, g.mobs.list.includes(m), m.burning, m.hp]).toEqual([kind, true, false, m.full]); continue; }
      const seen = p.hurts.length;
      let near = Infinity, fire = false, foes = 0;
      g.live(1200, () => { p.body.put(0.5, Y, 0.5); if (m.foe) foes++; fire ||= m.burning; if (!g.mobs.list.includes(m)) near = Math.min(near, m.near(p.body)); });
      expect([kind, g.mobs.list.includes(m), near > 110, fire, foes, m.hp, m.dead, p.hurts.length - seen]).toEqual([kind, false, true, false, 0, m.full, false, 0]);
    }
  });
  it('they go straight on, however many people stand around', () => {
    for (const kind of ['nightkite', 'dirge'] as const) for (const n of [1, 3, 4]) for (let run = 0; run < 4; run++) {
      const { g } = plain(60), at = Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 6.283 + run) * 40, Math.sin((i / n) * 6.283 + run) * 40] as const);
      g.people = [];
      for (const [x, z] of at) g.person(x, Y, z).creative = true;
      const m = g.mobs.add(kind, at[0]![0] * 0.4, Y + 16, at[0]![1] * 0.4), path: number[] = [];
      let last = [m.body.x, m.body.z] as const, turned = 0, was: number | null = null;
      for (let i = 0; i < 1500 && g.mobs.list.includes(m); i++) {
        g.live(1);
        if (i % 10) continue;
        const dx = m.body.x - last[0], dz = m.body.z - last[1], a = Math.atan2(dz, dx);
        last = [m.body.x, m.body.z]; path.push(Math.hypot(dx, dz));
        if (was !== null) turned = Math.max(turned, Math.abs(Math.atan2(Math.sin(a - was), Math.cos(a - was))));
        was = a;
      }
      expect([kind, n, g.mobs.list.includes(m), turned < 0.6]).toEqual([kind, n, false, true]);
    }
  });
  it('they are not left hanging in the sky where hardly anybody sees them', () => {
    for (const kind of ['nightkite', 'dirge'] as const) for (const far of [100, 120]) {
      const { g } = plain(60), m = g.mobs.add(kind, far, Y + 20, 0.5);
      g.live(600);
      expect([kind, far, g.mobs.list.includes(m)]).toEqual([kind, far, false]);
    }
    // nor where the world ends
    const { g } = plain(60), m = g.mobs.add('nightkite', 9.5, Y + 16, 0.5);
    (g.world as { loaded: unknown }).loaded = (x: number, z: number) => Math.hypot(x, z) < 70;
    let far = 0;
    for (let i = 0; i < 400 && g.mobs.list.includes(m); i++) { g.live(1); far = Math.hypot(m.body.x, m.body.z); }
    expect([g.mobs.list.includes(m), far > 50, far < 71]).toEqual([false, true, true]);
  });
  it('a fire that somebody else has lit goes out far away as well', () => {
    for (const kind of ['spider', 'bandit', 'mummy'] as const) {
      const { g, p } = plain(6000), m = put(g, kind, 80);
      m.hp = 1000;
      m.hurt(1, p, null, 0, { fire: 100, kind: 'arrow' });
      g.live(1);
      expect([kind, m.burning]).toEqual([kind, true]);
      p.body.put(-20.5, Y, 0.5);
      g.live(300);
      expect([kind, m.burning, m.hp < 998]).toEqual([kind, false, true]);
    }
  });
  it('keeps craglings from starting anything, and ends what they started at night', () => {
    const hits = (g: Workshop, p: ReturnType<typeof plain>['p'], n: number) => { const was = p.hurts.length; g.live(n, () => p.body.put(0.5, Y, 0.5)); return p.hurts.length - was; };
    for (let run = 0; run < 4; run++) {
      const { g, p } = plain(6000), m = put(g, 'cragling', 8.5);
      p.creative = false; g.dim = 0;
      expect([hits(g, p, 600), m.foe]).toEqual([0, null]);
      m.hurt(1, p, null, 0); // one that is struck strikes back, for a while
      g.live(90, () => p.body.put(0.5, Y, 0.5));
      expect(m.foe).toBe(p);
      g.live(1200, () => p.body.put(0.5, Y, 0.5));
      expect([hits(g, p, 300), m.foe]).toEqual([0, null]);
      g.clock = 18000; g.dim = 11; m.body.put(8.5, Y, 0.5);
      expect(hits(g, p, 600)).toBeGreaterThan(1);
      expect(m.foe).toBe(p);
      g.clock = 60; g.dim = 0;
      g.live(1200, () => p.body.put(0.5, Y, 0.5));
      expect([hits(g, p, 600), m.foe, m.hp > 0, g.mobs.list.includes(m)]).toEqual([0, null, true, true]);
    }
  });
  it('does so from the moment it rises until it sets, and not before or after', () => {
    for (const [clock, burns] of [[18000, false], [23461, false], [20, false], [60, true], [300, true], [1000, true], [6000, true], [11900, true], [11960, false], [12600, false]] as const)
      for (const kind of ['zombie', 'skeleton', 'draugr'] as const) { const { g } = plain(clock); expect([clock, kind, lights(g, put(g, kind)) !== null]).toEqual([clock, kind, burns]); }
  });
  it('does not reach those under a tree or a roof, nor those in the water', () => {
    for (const kind of BURN) { const { g } = plain(6000, 14); expect([kind, lights(g, put(g, kind))]).toEqual([kind, null]); }
    const sea = new Workshop(Y, B.STONE, new Basin(10, 40)), diver = sea.person(0.5, 60, 0.5);
    (sea.mobs.comers as unknown as { tick: unknown }).tick = () => {};
    diver.creative = true; sea.clock = 6000;
    const all = (['zombie', 'skeleton', 'tidewalker', 'draugr'] as const).map((k, i) => { const m = sea.mobs.add(k, 3.5 + i * 2, 56, 0.5); m.wit!.stays = true; return m; });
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
    const { g } = plain(1000), all = Array.from({ length: 60 }, (_, i) => g.mobs.add(i % 2 ? 'skeleton' : 'zombie', 26 + (i % 40), Y, Math.floor(i / 8) * 3));
    let burnt = 0;
    g.live(700, () => { burnt = Math.max(burnt, all.filter((m) => m.dead && m.burning).length); });
    expect(burnt).toBeGreaterThan(54); // a few are gone before they catch fire
  });
  it('reaches those as well whom people see from far away, where everything else stands still', () => {
    const { g } = plain(), far = [89, 95, 101].map((x) => put(g, 'zombie', x)), calm = put(g, 'spider', 105), shade = put(g, 'zombie', -124);
    const light = g.world.lightAt; g.world.lightAt = ((x: number, y: number, z: number) => (x < -100 ? { sky: 9, block: 0 } : light.call(g.world, x, y, z))) as never;
    const where = () => [calm, shade].map((m) => [m.body.x, m.body.z, m.yaw]), was = where();
    let seen = 0;
    g.live(700, () => { seen = Math.max(seen, far.filter((m) => m.burning && !m.dead).length); });
    expect([seen, far.map((m) => m.dead), where()]).toEqual([3, [true, true, true], was]);
  });
  it('is no match for a dragon or a king', () => {
    for (const kind of ['dragon', 'barrow_king'] as const) {
      const { g } = plain(), m = g.mobs.add(kind, 0.5, Y + 20, 0.5);
      let fire = false;
      g.live(400, () => { fire ||= m.burning; });
      expect([kind, fire, m.hp]).toEqual([kind, false, m.full]);
    }
  });
  it('does nothing to a zombie either for as long as a flask protects it from fire', () => {
    const { g } = plain(), m = put(g, 'zombie');
    m.dose({ effect: 'fireproof', level: 1, ticks: 300 }, 1, null);
    let fire = false;
    g.live(290, () => { fire ||= m.burning; });
    expect([fire, m.hp]).toEqual([false, m.full]);
    expect(lights(g, m)).not.toBe(null);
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
  it('makes a gnarl stand still until it is dark again, looked at or not', () => {
    for (const sky of [15, 9]) {
      const { g, p } = plain(18000, sky);
      p.creative = false; p.gaze = [0, 1, 0]; // looks at the sky all the time
      for (let y = 0; y < 5; y++) g.put(8, Y + y, 0, B.BIRCH_LOG);
      const m = g.mobs.add('gnarl', 6.5, Y, 0.5), hits = () => { const n = p.hurts.length; g.live(400, () => p.body.put(0.5, Y, 0.5)); return p.hurts.length - n; };
      expect([sky, hits() > 3]).toEqual([sky, true]);
      g.clock = 60;
      g.live(4);
      const { x, z } = m.body, { hp } = m;
      expect([sky, hits(), m.hurt(50, p, null, 0), hits(), m.foe]).toEqual([sky, 0, false, 0, null]);
      expect([sky, m.body.x, m.body.z, m.hp, m.burning, g.mobs.list.includes(m)]).toEqual([sky, x, z, hp, false, true]);
      g.clock = 18000;
      expect([sky, hits() > 3]).toEqual([sky, true]);
      g.clock = 6000; // and without its tree it is nothing, by day as well
      for (let y = 0; y < 5; y++) g.put(8, Y + y, 0, B.AIR);
      g.live(8);
      expect([sky, g.mobs.list.includes(m)]).toEqual([sky, false]);
    }
  });
  it('leaves an iron golem free for others when only a gnarl stands around', () => {
    const { g } = plain(6000), golem = put(g, 'iron_golem'), tree = g.mobs.add('gnarl', 3.5, Y, 0.5);
    for (let y = 0; y < 5; y++) g.put(5, Y + y, 0, B.BIRCH_LOG);
    g.live(5);
    golem.foe = tree; golem.anger = 300; // it was after that one all night
    let busy = 0;
    g.live(300, () => { if (golem.foe === tree) busy++; });
    expect([busy, g.mobs.list.includes(tree)]).toEqual([0, true]);
    const spider = put(g, 'spider', -6.5);
    let after = false;
    g.live(1500, () => { after ||= golem.foe === spider; });
    expect(after).toBe(true);
  });
  it('does not keep a gnarl from moving that somebody has put there', () => {
    const { g, p } = plain(6000), m = put(g, 'gnarl', 6.5);
    p.creative = false; p.gaze = [0, 1, 0];
    g.live(400, () => p.body.put(0.5, Y, 0.5));
    expect([p.hurts.length > 3, m.burning]).toEqual([true, false]);
  });
  it('does not spread from the burning ones to anybody else, only to people and to each other', () => {
    const { g, p } = plain(6000, 9), by = put(g, 'skeleton', -5.5), burns = (kind: MobKey, who: Mob | typeof p) => { const q = put(g, kind, 5.5); q.hurt(1, who, null, 0, { fire: 100, kind: 'arrow' }); g.live(1); const is = q.burning; q.lost = true; g.live(1); return is; };
    expect(OTHERS.filter((k) => burns(k, by))).toEqual([]);
    expect(BURN.filter((k) => burns(k, by))).toEqual(BURN);
    expect(['wolf', 'drumlin', 'spider', 'zombie'].map((k) => burns(k as MobKey, p))).toEqual([true, true, true, true]); // a person with fire on their arrows is another matter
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
  it('sets fire to nobody\'s house: what stands around the burning ones stays as it was', () => {
    const { g } = plain();
    for (let i = -3; i <= 3; i++) for (const [z, id] of [[-2, B.OAK_PLANKS], [2, B.WOOL], [3, B.OAK_LOG]] as const) g.put(i, Y, z, id);
    const was = JSON.stringify([...g.cells]);
    for (const kind of ['zombie', 'skeleton', 'slime', 'kindler', 'magma_slime', 'warlock', 'witch', 'draugr'] as const) put(g, kind);
    g.live(900);
    expect(JSON.stringify([...g.cells])).toBe(was);
  });
});
