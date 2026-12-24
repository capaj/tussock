import { describe, expect, it } from 'vitest';
import type { MobKey } from '../src/entity/species.ts';
import { STROKE } from '../src/game/use.ts';
import { nooks } from '../src/entity/nook.ts';
import * as B from '../src/world/blocks.ts';
import { ID, PIECE, write } from '../src/world/furniture.ts';
import { otherHalf } from '../src/game/furnish.ts';
import { Play, Workshop } from './workshop.ts';

const Y = 11, one = (key: string, n = 1) => ({ key, n });
/** The player looks at a pet of their own. */
const meet = (kind: MobKey = 'wolf', z = -1.8) => { const w = new Play(), p = w.player, m = w.mobs.add(kind, 0.5, Y, z); w.clock = 6000; m.owner = 'fern'; m.hp = m.full; const look = () => w.face(m.body.x - 0.5, m.body.y + m.body.h * 0.6 - 0.5, m.body.z - 0.5); look(); return { w, p, m, look }; };

describe('stroking a dog or a cat', () => {
  it('takes a right click, whatever is in the hand', () => {
    for (const kind of ['wolf', 'cat'] as const) for (const held of [null, one('iron_blade'), one('oak_planks', 9), one('bow')]) {
      const { w, m } = meet(kind);
      w.hands(held, held && one('torch'));
      w.act(1, { use: true });
      expect([kind, held?.key, w.use.petting > 0, w.use.left, m.sits]).toEqual([kind, held?.key, true, !!held, false]); // the other hand does it when this one is full
      w.act(8);
      expect([m.fondled > 0, m.hp, m.sits]).toEqual([true, m.full, false]);
      w.act(STROKE * 2);
      expect([w.use.petting, w.player.inv.main]).toEqual([0, held]);
      w.act(40);
      expect(m.fondled).toBe(0);
    }
  });
  it('goes on for as long as the button is down, and builds nothing when the pet walks away', () => {
    const { w, m, look } = meet();
    w.hands(one('oak_planks', 9), null);
    for (let i = 0; i < 200; i++) { look(); w.use.usePressed ||= i === 0; w.act(1, { use: true }); w.use.usePressed = false; if (i > 10) expect([w.use.petting > 0, m.fondled > 0]).toEqual([true, true]); }
    m.body.put(0.5, Y, -9.5);
    w.player.pitch = -0.9;
    for (let i = 0; i < 30; i++) { w.use.useHeld = true; w.tick++; w.use.tick(); }
    expect([w.use.petting, w.player.inv.main]).toEqual([0, one('oak_planks', 9)]);
  });
  it('brings it closer, and it looks at whoever does it', () => {
    const { w, p, m, look } = meet('cat', -2.3);
    for (let i = 0; i < 60; i++) { look(); w.use.usePressed = i === 0; w.use.useHeld = true; w.tick++; w.mobs.tick(); w.use.tick(); }
    const d = Math.hypot(m.body.x - p.body.x, m.body.z - p.body.z);
    expect(d).toBeLessThan(1.8);
    expect(Math.cos(m.yaw - Math.atan2(p.body.x - m.body.x, p.body.z - m.body.z))).toBeGreaterThan(0.8);
  });
  it('turns it round when it was on its way to somewhere else', () => {
    for (const kind of ['wolf', 'cat'] as const) {
      const { w, p, m, look } = meet(kind);
      m.go(0.5, Y, -14.5); m.yaw = Math.PI;
      for (let i = 0; i < 60; i++) { look(); w.use.usePressed = i === 0; w.use.useHeld = true; w.tick++; w.mobs.tick(); w.use.tick(); }
      const d = Math.hypot(m.body.x - p.body.x, m.body.z - p.body.z);
      expect([kind, d < 1.8, w.use.petting > 0, Math.cos(m.yaw - Math.atan2(p.body.x - m.body.x, p.body.z - m.body.z)) > 0.8]).toEqual([kind, true, true, true]);
    }
  });
  it('is said once how to do that', () => {
    const { w, look } = meet();
    for (let i = 0; i < 3; i++) { look(); w.act(1, { use: true }); w.act(40); }
    expect(w.said.filter((t) => t.includes('left click makes it stay')).length).toBe(1);
  });
  it('is nothing for a wild wolf, nor for one that is after somebody', () => {
    const { w, m } = meet();
    m.owner = null;
    w.act(3, { use: true });
    expect(w.use.petting).toBe(0);
    m.owner = 'fern'; m.foe = w.mobs.add('zombie', 6.5, Y, 6.5); m.anger = 300;
    w.hands(one('iron_blade'), one('shield'));
    w.act(5, { use: true });
    expect([w.use.petting, w.use.guarding > 0]).toEqual([0, true]);
  });
  it('stops for a blow, and for whatever else the hands are needed for', () => {
    const { w, m } = meet();
    w.act(4, { use: true });
    expect(w.use.petting).toBeGreaterThan(0);
    w.act(1, { dig: true });
    expect([w.use.petting, m.waits]).toEqual([0, true]);
  });
  it('is what a finger does as well that rests on it, or touches one of somebody else', () => {
    for (const mine of [true, false]) {
      const { w, m } = meet();
      if (!mine) m.owner = 'moss';
      w.use.touch = true; w.through = (() => w.player.look()) as unknown as typeof w.through;
      w.hands(one('iron_blade'), null);
      w.use.finger = [0, 0];
      if (mine) { w.use.aim(); expect(w.use.tame).toBe(true); w.act(8, { use: true }); } else { w.use.tapped = true; w.act(8); }
      expect([w.use.petting > 0, m.fondled > 0, m.hp, w.use.asked]).toEqual([true, true, m.full, null]);
    }
  });
  it('is for everybody, but only its human gives orders', () => {
    const w = new Workshop(), p = w.person(0.5, Y, 0.5), other = w.person(2.5, Y, 1.5), m = w.mobs.add('wolf', 1.5, Y, 0.5);
    other.name = 'Moss'; m.owner = 'dummy'; m.hp = m.full;
    expect([m.accepts(null, p), m.accepts(null, other)]).toEqual(['pet', 'pet']);
    expect([m.order(other), m.waits, m.order(p), m.waits]).toEqual([false, false, true, true]);
    m.hp = 5;
    expect(m.accepts(one('raw_beef'), p) ?? m.accepts(one('rotten_meat'), p)).toBe('heal'); // food comes first
  });
  it('works with a strange cat for those who tread softly, and one that has settled down stays there', () => {
    const w = new Workshop(), p = w.person(0.5, Y, 0.5), m = w.mobs.add('cat', 2.0, Y, 0.5);
    w.clock = 6000; p.sneaking = true;
    w.live(20);
    expect(m.offer(null, p)).toBe(true);
    w.live(5);
    expect([m.fondled > 0, m.owner, m.fear]).toEqual([true, null, 0]);
    p.sneaking = false;
    w.live(60); // and now they stamp about
    expect(m.fear > 0 || Math.hypot(m.body.x - 0.5, m.body.z - 0.5) > 4).toBe(true);
    const own = w.mobs.add('cat', 0.5, Y, 2.0);
    own.owner = 'dummy'; own.sits = true; own.resume({ ...own.save(), sits: true, wit: { lounge: 300 } });
    expect(own.offer(null, p)).toBe(true);
    expect(own.save().nap).toBeGreaterThan(200);
  });
});

describe('a place to sleep', () => {
  /** A pet and the one it belongs to, with something for it at x = 3. */
  const home = (kind: MobKey, v: number, more?: (w: Workshop) => void) => {
    const w = new Workshop(), p = w.person(0.5, Y, 0.5), m = w.mobs.add(kind, 1.5, Y, 1.5);
    w.clock = 6000; m.owner = 'dummy'; w.put(3, Y, 0, v & 255, v >> 8); more?.(w);
    return { w, p, m };
  };
  /** Lives on until it lies down for a nap, or not. */
  const waits = (w: Workshop, m: { naps: boolean }, most = 5000) => { for (let i = 0; i < most && !m.naps; i++) w.live(1); return m.naps; };
  it('is a basket for dogs and for cats', () => {
    for (const kind of ['wolf', 'cat'] as const) {
      const { w, p, m } = home(kind, ID.pet_basket!);
      expect(waits(w, m), kind).toBe(true);
      w.live(60);
      expect([m.sits, m.naps, Math.floor(m.body.x), Math.floor(m.body.z)], kind).toEqual([true, true, 3, 0]);
      expect(m.waits, kind).toBe(false); // nobody has told it to
      const s = JSON.parse(JSON.stringify(m.save())) as ReturnType<typeof m.save>, again = new Workshop(), q = again.mobs.add(kind, s.x, s.y, s.z);
      expect(s.nap, kind).toBeGreaterThan(0);
      again.person(0.5, Y, 0.5); again.put(3, Y, 0, ID.pet_basket!); q.resume(s); again.live(5);
      expect([q.sits, q.naps, q.owner], kind).toEqual([true, true, 'dummy']);
      p.body.put(16.5, Y, 0.5);
      let n = 0; while (n < 2100 && (m.naps || m.sits)) { w.live(1); n++; }
      expect([n < 2100, kind === 'cat' || n < 40], `${kind} comes along`).toEqual([true, true]); // a cat only when it has slept enough
      expect(w.id(3, Y, 0)).toBe(ID.pet_basket);
    }
  });
  it('is a rug before the fire, but only while it burns', () => {
    const hearth = (on: boolean) => (w: Workshop) => { w.put(4, Y, 0, ID.fireplace!, write(PIECE[ID.fireplace!]!, { on })); };
    const { w, m } = home('wolf', ID.rug!, hearth(true));
    expect(waits(w, m)).toBe(true);
    const cold = home('wolf', ID.rug!, hearth(false));
    expect(waits(cold.w, cold.m, 2500)).toBe(false);
  });
  it('is for cats the sofa too, but not for dogs', () => {
    const { w, m } = home('cat', ID.sofa!);
    expect(waits(w, m)).toBe(true);
    expect(m.body.y).toBeGreaterThan(Y + 0.3);
    const dog = home('wolf', ID.sofa!);
    expect(waits(dog.w, dog.m, 2500)).toBe(false);
  });
  it('is nothing for those that belong to nobody, and for one at a time', () => {
    const wild = home('wolf', ID.pet_basket!); wild.m.owner = null; wild.p.creative = true;
    expect(waits(wild.w, wild.m, 2500)).toBe(false);
    const { w, m } = home('wolf', ID.pet_basket!), other = w.mobs.add('wolf', 1.5, Y, -0.5); other.owner = 'dummy';
    for (let i = 0; i < 4000; i++) { w.live(1); if (m.naps && other.naps) expect(Math.hypot(m.body.x - other.body.x, m.body.z - other.body.z)).toBeGreaterThan(0.7); }
  });
  it('lets them get up when somebody takes it away', () => {
    const { w, m } = home('cat', B.voxel(ID.armchair!, 0));
    expect(waits(w, m)).toBe(true);
    w.live(40);
    w.world.set(3, Y, 0, 0); w.live(30);
    expect([m.naps, m.sits]).toEqual([false, false]);
  });
});

describe('telling an animal of one\'s own to stay', () => {
  const click = (w: Play, look: () => void) => { look(); w.act(1, { dig: true }); };
  it('takes a left click, whatever is in the hand, and never hurts it', () => {
    for (const kind of ['wolf', 'cat', 'parrot', 'horse', 'donkey', 'mule', 'llama', 'pack_llama'] as const) for (const held of [null, one('iron_blade'), one('bone', 3), one('apple', 3)]) {
      const { w, m, look } = meet(kind);
      w.hands(held && { ...held }, null);
      click(w, look);
      expect([kind, held?.key, m.waits, m.hp, w.player.inv.main]).toEqual([kind, held?.key, true, m.full, held]);
      const { x, z } = m.body;
      w.live(300);
      expect([kind, m.waits, Math.hypot(m.body.x - x, m.body.z - z) < 1]).toEqual([kind, true, true]);
      m.body.put(0.5, Y, -1.8);
      click(w, look);
      expect([kind, m.waits, m.sits, m.hp]).toEqual([kind, false, false, m.full]);
    }
  });
  it('is said aloud each time', () => {
    const { w, look } = meet(), horse = meet('horse');
    click(w, look); click(w, look);
    expect(w.said).toEqual(['The wolf stays here', 'The wolf comes along']);
    click(horse.w, horse.look); click(horse.w, horse.look);
    expect(horse.w.said).toEqual(['The horse stays here', 'The horse goes where it likes']);
  });
  it('works through grass, and digs nothing while the button is still down', () => {
    const { w, m, look } = meet();
    w.world.set(0, Y, -1, B.TALLGRASS);
    look();
    w.act(1, { dig: true });
    expect(m.waits).toBe(true);
    m.body.put(9.5, Y, 9.5);
    for (let i = 0; i < 60; i++) { w.use.digHeld = true; w.player.pitch = -1.2; w.tick++; w.use.tick(); }
    expect([w.get(0, Y, -1) & 255, w.get(0, Y - 1, 0) & 255]).toEqual([B.TALLGRASS, B.STONE]);
  });
  it('leaves other people\'s animals and wild ones as they were', () => {
    for (const owner of [null, 'moss']) {
      const { w, m, look } = meet();
      m.owner = owner; m.hp = m.full;
      w.use.rest = 100;
      click(w, look);
      expect([m.waits, m.hp < m.full]).toEqual([false, true]);
    }
  });
  it('is not what a blow in a fight means: that goes for the enemy behind it, or past it', () => {
    const { w, m, look } = meet(), foe = w.mobs.add('zombie', 0.5, Y, -2.6);
    w.hands(one('iron_blade'), null);
    foe.body.h = m.body.h; // seen from here, exactly behind it
    look(); w.use.rest = 100; w.use.digPressed = true; w.use.tick();
    expect([m.waits, m.hp, foe.hp < foe.full]).toEqual([false, m.full, true]);
    foe.body.put(8.5, Y, 8.5);
    look(); w.use.digPressed = true; w.use.tick();
    expect([m.waits, m.hp]).toEqual([false, m.full]);
    for (let i = 0; i < 40; i++) w.use.tick();
    look(); w.use.digPressed = true; w.use.tick();
    expect([m.waits, m.hp]).toEqual([true, m.full]);
  });
  it('carries further than an arm, but not through a wall, past an enemy or across a meadow', () => {
    const at = (z: number, build: (w: Play) => void = () => {}) => { const { w, m, look } = meet('wolf', z), hp = m.hp; build(w); look(); w.use.rest = 100; w.use.digPressed = w.use.digHeld = true; w.use.tick(); return { waits: m.waits, whole: m.hp === hp, w }; };
    expect(at(-4.8)).toMatchObject({ waits: true, whole: true });
    expect(at(-7.5).waits).toBe(false);
    expect(at(-4.8, (w) => { for (let y = 0; y < 3; y++) w.put(0, Y + y, -3, B.STONE); }).waits).toBe(false);
    expect(at(-4.8, (w) => w.put(0, Y, -3, B.TALLGRASS)).waits).toBe(true);
    for (const z of [-3.8, -5.6]) expect(at(-4.8, (w) => { w.mobs.add('zombie', 0.5, Y, z); }).waits).toBe(false);
    // the block behind it stays whole
    const { w } = at(-3.4, (v) => v.put(0, Y, -5, B.TURF));
    for (let i = 0; i < 80; i++) { w.use.digHeld = true; w.use.tick(); }
    expect(w.get(0, Y, -5) & 255).toBe(B.TURF);
  });
  it('lasts: it is there after a night away, and on a saved horse that was ridden somewhere', () => {
    for (const kind of ['wolf', 'cat', 'horse'] as const) {
      const { w, p, m } = meet(kind);
      m.order(w.people[0]!);
      const again = w.mobs.add(kind, 0.5, Y, 4.5);
      again.resume(m.save());
      w.live(1);
      expect([kind, again.waits, again.sits]).toEqual([kind, true, true]);
      p.body.put(12.5, Y, 0.5);
      w.live(200);
      expect(Math.hypot(again.body.x - 0.5, again.body.z - 4.5)).toBeLessThan(1);
    }
  });
  it('makes a cat stay that had only sat down because it liked to', () => {
    const { w, m, look } = meet('cat');
    m.resume({ ...m.save(), sits: true, wit: { lounge: 300 } }); m.owner = 'fern';
    w.live(1);
    expect([m.sits, m.waits]).toEqual([true, false]);
    click(w, look);
    expect([m.sits, m.waits]).toEqual([true, true]);
    w.live(400);
    expect(m.sits).toBe(true);
  });
  it('gets stroked without getting up', () => {
    const { w, m, look } = meet();
    click(w, look); look();
    w.act(8, { use: true });
    expect([m.waits, m.sits, m.fondled > 0]).toEqual([true, true, true]);
  });
});

describe('a dog or a cat that stays near something soft', () => {
  const oak = B.BY_KEY.get('oak_stairs')!.id, rubble = B.BY_KEY.get('rubble_stairs')!.id;
  /** Lets it look for a place, and says where it ended up. */
  const send = (kind: 'wolf' | 'cat', build: (w: Play) => void) => { const { w, m } = meet(kind); build(w); m.order(w.people[0]!); const set = !m.sits; w.live(260); return { w, m, set, x: m.body.x, y: m.body.y - Y, z: m.body.z }; };
  it('lies down on a bed, on wool, on a rug, and on a sofa made of stairs', () => {
    for (const kind of ['wolf', 'cat'] as const) for (const [what, high, build] of [
      ['bed', 0.55, (w: Play) => { w.put(4, Y, -2, B.BED); w.put(4, Y, -1, B.BED, 4); }],
      ['wool', 1, (w: Play) => w.put(4, Y, -2, B.WOOL)],
      ['rug', 0.06, (w: Play) => w.put(4, Y, -2, B.CARPET)],
      ...[0, 1, 2, 3].map((s) => [`sofa ${s}`, 0.5, (w: Play) => { for (const d of [0, 1]) w.put(4 + (s & 1 ? 0 : d), Y, -2 + (s & 1 ? d : 0), oak, s); }] as const),
    ] as const) {
      const { m, set, x, y, z, w } = send(kind, build);
      expect([kind, what, set, m.sits, m.waits]).toEqual([kind, what, true, true, true]);
      expect(Math.abs(y - high), `${kind} ${what} ${y}`).toBeLessThan(0.08);
      expect(x > 3.9 && x < 6.1 && z > -2.1 && z < 0.1, `${kind} ${what} ${x} ${z}`).toBe(true);
      const at = [x, z];
      w.live(200);
      expect([m.body.x, m.body.z]).toEqual(at); // and does not slip off
    }
  });
  const piece = (key: string, facing = 0) => B.voxel(ID[key]!, write(PIECE[ID[key]!]!, { facing }));
  it('sleeps in its basket, on a sofa, in an armchair and on a bed from the bench', () => {
    for (const kind of ['wolf', 'cat'] as const) for (const facing of [0, 1, 2, 3]) for (const key of ['pet_basket', 'sofa', 'armchair', 'bed_foot']) {
      const { m, w, set, x, z } = send(kind, (q) => { const v = piece(key, facing), h = otherHalf(v); q.world.set(4, Y, -2, v); if (h) q.world.set(4 + h.at[0], Y, -2 + h.at[2], h.v); });
      expect([kind, key, facing, set, m.sits, m.waits, m.naps]).toEqual([kind, key, facing, true, true, true, true]);
      if (key !== 'bed_foot') expect([key, Math.floor(x), Math.floor(z)]).toEqual([key, 4, -2]);
      w.live(200);
      expect([key, facing, m.body.x, m.body.z]).toEqual([key, facing, x, z]);
      // down on the seat, not on its arms, and as wide as before when it gets out again
      const y = m.body.y - Y, p = w.people[0]!, wide = m.spec.w;
      expect([kind, key, facing, y > 0.05 && y < 0.6]).toEqual([kind, key, facing, true]);
      m.order(p); p.body.put(14.5, Y, 4.5);
      w.live(300);
      expect([kind, key, facing, m.waits, Math.hypot(m.body.x - 14.5, m.body.z - 4.5) < 8, m.body.w]).toEqual([kind, key, facing, false, true, wide]);
    }
  });
  it('would rather go to its basket than lie down on the rug in front of it, and a dog leaves the chairs to people', () => {
    for (const kind of ['wolf', 'cat'] as const) {
      const { x, z } = send(kind, (w) => { w.world.set(2, Y, -2, piece('rug')); w.world.set(5, Y, -2, piece('pet_basket')); });
      expect([kind, Math.floor(x), Math.floor(z)]).toEqual([kind, 5, -2]);
      const { set } = send(kind, (w) => { w.world.set(3, Y, -2, piece('chair')); w.world.set(3, Y, -3, piece('table')); });
      expect([kind, set]).toEqual([kind, kind === 'cat']);
    }
  });
  it('is still there the next day, and stays when somebody takes the cushion away', () => {
    for (const kind of ['wolf', 'cat'] as const) {
      const basket = (w: Play) => w.world.set(4, Y, -2, piece('pet_basket')), { m } = send(kind, basket), s = JSON.parse(JSON.stringify(m.save())) as ReturnType<typeof m.save>;
      const { w, m: again, look } = meet(kind);
      basket(w); again.resume(s); again.body.put(s.x, s.y, s.z);
      w.live(3500);
      expect([kind, again.sits, again.naps, again.waits, Math.floor(again.body.x)]).toEqual([kind, true, true, true, 4]);
      w.world.set(4, Y, -2, 0); w.live(20);
      expect([kind, again.sits, again.waits, again.body.y]).toEqual([kind, true, true, Y]);
      again.body.put(0.5, Y, -1.8); look();
      w.act(1, { dig: true });
      expect([kind, again.sits, again.waits, again.naps]).toEqual([kind, false, false, false]);
    }
  });
  it('stays where it already sleeps when it is told to', () => {
    const { w, m } = meet(), p = w.people[0]!;
    w.world.set(2, Y, -2, piece('pet_basket'));
    for (let i = 0; i < 4000 && !m.naps; i++) w.live(1);
    expect([m.naps, m.waits]).toEqual([true, false]);
    m.order(p);
    p.body.put(14.5, Y, 0.5);
    w.live(2500);
    expect([m.naps, m.sits, m.waits, Math.floor(m.body.x)]).toEqual([true, true, true, 2]);
    p.body.put(2.5, Y, 0.5);
    m.order(p); w.live(5);
    expect([m.naps, m.sits, m.waits]).toEqual([false, false, false]);
  });
  it('turns its back to that of the sofa', () => {
    for (const s of [0, 1, 2, 3]) {
      const { m, w } = send('wolf', (q) => q.put(4, Y, -2, oak, s)), [n] = nooks(w.get, m.body, m.body.w);
      expect(Math.cos(m.yaw - n!.yaw!)).toBeGreaterThan(0.9);
    }
  });
  it('sits down right there when there is nothing, or none it can get to', () => {
    for (const build of [() => {}, (w: Play) => w.put(12, Y, -2, B.BED), (w: Play) => { w.put(4, Y, -2, B.WOOL); for (let x = 3; x < 6; x++) for (let z = -3; z < 0; z++) if (x !== 4 || z !== -2) for (let y = 0; y < 3; y++) w.put(x, Y + y, z, B.STONE); }]) {
      const { set, x, z } = send('wolf', build);
      expect([set, Math.hypot(x - 0.5, z + 1.8) < 0.5]).toEqual([false, true]);
    }
  });
  it('knows a sofa from a staircase, and from stairs of stone', () => {
    const { w, m } = meet(), up = nooks(w.get, m.body, 0.6).length, back = [[0, -1], [-1, 0], [0, 1], [1, 0]] as const;
    expect(up).toBe(0);
    for (const s of [0, 1, 2, 3]) {
      const v = new Play(), [bx, bz] = back.find(([x, z]) => { const t = new Play(); t.put(0, Y, 0, oak, s); const [n] = nooks(t.get, { x: 0.5, y: Y, z: 0.5 }, 0.6); return Math.sign(Math.round((0.5 - n!.x) * 9)) === x && Math.sign(Math.round((0.5 - n!.z) * 9)) === z; })!;
      for (let i = 0; i < 4; i++) { v.put(bx * i, Y + i, bz * i, oak, s); if (i) v.put(bx * i, Y + i - 1, bz * i, B.STONE); }
      v.put(bx * 4, Y + 3, bz * 4, B.STONE);
      expect(nooks(v.get, { x: 0.5, y: Y, z: 0.5 }, 0.6)).toEqual([]);
      const wall = new Play();
      wall.put(0, Y, 0, oak, s); for (let y = 0; y < 3; y++) wall.put(bx, Y + y, bz, B.STONE);
      expect(nooks(wall.get, { x: 0.5, y: Y, z: 0.5 }, 0.6).length).toBe(1);
      const cold = new Play(); cold.put(0, Y, 0, rubble, s);
      expect(nooks(cold.get, { x: 0.5, y: Y, z: 0.5 }, 0.6)).toEqual([]);
    }
  });
  it('leaves a place alone that is taken, and gets up again for a second click on its way', () => {
    const { w, m } = meet(), p = w.people[0]!, cat = w.mobs.add('cat', 4.5, Y + 1, -1.5);
    w.put(4, Y, -2, B.WOOL); cat.owner = 'moss'; cat.sits = true;
    m.order(p);
    expect(m.sits).toBe(true);
    m.order(p); w.mobs.list = [m];
    m.order(p); w.live(5);
    expect([m.sits, m.waits]).toEqual([false, true]);
    m.order(p);
    expect([m.sits, m.waits]).toEqual([false, false]);
    w.live(100);
    expect(m.sits).toBe(false);
  });
});

describe('a finger on an animal of one\'s own', () => {
  const phone = (kind: MobKey = 'wolf') => { const s = meet(kind); s.w.use.touch = true; s.w.through = (() => s.w.player.look()) as unknown as typeof s.w.through; return { ...s, tap: () => { s.look(); s.w.use.finger = [0, 0]; s.w.use.tapped = true; s.w.act(1); } }; };
  it('asks what it is to do, whatever is in the hand', () => {
    for (const held of [null, one('iron_blade'), one('oak_planks', 9)]) {
      const { w, m, tap } = phone();
      w.hands(held, null);
      tap();
      expect([w.use.asked === m, m.waits, w.use.petting, m.hp]).toEqual([true, false, 0, m.full]);
      w.act(20);
      expect(w.use.asked).toBe(m); // there is time
      tap();
      expect([w.use.asked, w.use.petting, w.player.inv.main]).toEqual([null, 0, held]);
    }
  });
  it('is answered by stroking it for a while, or by an order', () => {
    const { w, m, tap } = phone();
    tap(); w.use.asked = null; w.use.fondle(m, 5);
    w.act(STROKE * 4);
    expect([w.use.petting > 0, m.fondled > 0]).toEqual([true, true]);
    w.act(STROKE * 2);
    expect(w.use.petting).toBe(0);
    w.use.order(m);
    expect([m.waits, m.follows]).toEqual([true, true]);
    w.use.order(m);
    expect(m.waits).toBe(false);
  });
  it('makes it stand still and look, for as long as that takes and no longer', () => {
    const { w, m, tap } = phone(), p = w.people[0]!;
    m.go(3.5, Y, -4.5, 300);
    tap();
    const x = m.body.x, z = m.body.z;
    for (let i = 0; i < 150; i++) { w.act(1); w.live(1); }
    expect([w.use.asked === m, Math.hypot(m.body.x - x, m.body.z - z) < 0.3]).toEqual([true, true]);
    expect(Math.cos(m.yaw - Math.atan2(p.body.x - m.body.x, p.body.z - m.body.z))).toBeGreaterThan(0.9);
    w.use.asked = null; w.live(40);
    m.go(3.5, Y, -4.5, 300); w.live(30);
    expect(Math.hypot(m.body.x - x, m.body.z - z)).toBeGreaterThan(0.4);
    const other = meet(); other.m.owner = 'moss'; other.m.listen(other.w.people[0]!); // not its human
    expect((other.m as unknown as { ears: number }).ears).toBe(0);
  });
  it('reaches one further away, which comes over to be stroked if it is not told to stay', () => {
    const { w, m, tap } = phone();
    m.body.put(0.5, Y, -4.6);
    tap();
    expect(w.use.asked).toBe(m);
    w.use.asked = null; w.use.fondle(m, 5);
    for (let i = 0; i < 90; i++) { w.act(1); w.live(1); }
    expect([w.use.petting > 1, m.near(w.player.body) < 2.1]).toEqual([true, true]);
    const far = phone();
    far.m.body.put(0.5, Y, -4.6); far.w.use.order(far.m);
    far.w.use.fondle(far.m, 5);
    expect([far.w.use.petting, far.w.said.at(-1)]).toEqual([0, 'Go closer to pet it']);
  });
  it('still feeds it, gets onto a horse, and builds nothing when one thinks better of it', () => {
    const { w, m, tap } = phone();
    m.hp = 5; w.hands(one('raw_beef', 2), null);
    tap();
    expect([w.use.asked, m.hp > 5]).toEqual([null, true]);
    m.hp = m.full; w.hands(one('oak_planks', 9), null);
    m.love = 0; tap();
    expect(w.use.asked).toBe(m);
    w.player.pitch = -1.2; w.use.finger = [0, 0]; w.use.tapped = true; w.act(1);
    expect([w.use.asked, w.player.inv.main]).toEqual([null, one('oak_planks', 9)]);
    const horse = phone('horse');
    horse.m.saddled = true;
    horse.tap();
    expect([horse.w.use.asked, horse.m.rider === horse.w.people[0]]).toEqual([null, true]);
    const other = phone('horse');
    other.look(); other.w.use.finger = [0, 0]; other.w.act(1, { dig: true }); // a finger that rests
    expect([other.w.use.asked === other.m, other.m.hp]).toEqual([true, other.m.full]);
  });
});
