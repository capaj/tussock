import { describe, expect, it } from 'vitest';
import { Mob } from '../src/entity/mobs.ts';
import { Inventory } from '../src/game/inventory.ts';
import { GLOW, ITEMS, holds, item } from '../src/game/items.ts';
import * as B from '../src/world/blocks.ts';
import { Play } from './workshop.ts';

const one = (key: string, n = 1) => ({ key, n });

describe('what the left hand carries', () => {
  it('changes places with the right one', () => {
    const inv = new Inventory();
    inv.selected = 3;
    inv.slots[3] = one('iron_pick');
    inv.off = one('torch', 12);
    inv.swap();
    expect([inv.main, inv.off]).toEqual([one('torch', 12), one('iron_pick')]);
    inv.swap(); inv.slots[3] = null; inv.swap();
    expect([inv.main, inv.off]).toEqual([one('torch', 12), null]);
  });
  it('fills up before the satchel does, but never by itself', () => {
    const inv = new Inventory();
    expect(inv.add(one('torch', 5))).toBe(0);
    expect([inv.off, inv.slots[0]]).toEqual([null, one('torch', 5)]);
    inv.slots[0] = null; inv.off = one('torch', 60);
    expect(inv.wouldLeave(one('torch', 10))).toBe(0);
    expect(inv.off).toEqual(one('torch', 60)); // only asked
    expect(inv.add(one('torch', 10))).toBe(0);
    expect([inv.off!.n, inv.slots[0]]).toEqual([64, one('torch', 6)]);
    inv.slots.fill(one('stone', 64)); inv.off = one('torch', 60);
    expect([inv.wouldLeave(one('torch', 10)), inv.add(one('torch', 10)), inv.off!.n]).toEqual([6, 6, 64]);
  });
  it('is spent and worn by the hand at work and nothing else', () => {
    const inv = new Inventory();
    inv.slots[0] = one('stone', 2); inv.off = one('torch', 2);
    inv.using(true, () => inv.spend());
    expect([inv.main!.n, inv.off!.n, inv.lefty]).toEqual([2, 1, false]);
    inv.using(true, () => inv.spend()); inv.spend();
    expect([inv.main!.n, inv.off]).toEqual([1, null]);
    expect(() => inv.using(true, () => { throw new Error('dropped'); })).toThrow('dropped');
    expect(inv.lefty).toBe(false);
  });
  it('falls to the ground with everything else and comes back with a saved game', () => {
    const w = new Play(), p = w.player;
    w.hands(one('iron_pick'), one('torch', 9));
    const s = JSON.parse(JSON.stringify(p.save())) as ReturnType<typeof p.save>, q = new Play().player;
    q.restore(s);
    expect([q.inv.main, q.inv.off]).toEqual([one('iron_pick'), one('torch', 9)]);
    const { off: _, ...old } = s; // from before there was a left hand
    q.restore(old);
    expect(q.inv.off).toBeNull();
    q.restore({ ...s, off: one('something from another version') });
    expect(q.inv.off).toBeNull();
    expect(p.inv.spill()).toEqual([one('iron_pick'), one('torch', 9)]);
    expect(p.inv.off).toBeNull();
  });
  it('knows what gives light, and shows animals either hand', () => {
    for (const key of Object.keys(GLOW)) expect(ITEMS.has(key), key).toBe(true);
    const meat = (key: string) => key === 'bone';
    expect([holds({ holding: 'bone', aside: null }, meat), holds({ holding: 'iron_pick', aside: 'bone' }, meat), holds({ holding: null, aside: 'torch' }, meat)]).toEqual([true, true, false]);
  });
});

describe('a torch in the left hand and a pick in the right one', () => {
  it('digs with the pick for as long as it takes, and the torch stays', () => {
    const w = new Play();
    w.hands(one('iron_pick'), one('torch', 5));
    w.put(0, 12, -2, B.STONE);
    w.face(0, 12, -2);
    w.act(1);
    let swung = 0;
    for (let i = 0; i < 40 && w.id(0, 12, -2) === B.STONE; i++) { w.act(1, { dig: true }); if (w.use.swing) { swung++; expect(w.use.swingsLeft).toBe(false); } }
    expect(w.id(0, 12, -2)).toBe(0);
    expect(swung).toBeGreaterThan(3);
    expect(w.player.inv.main).toEqual({ ...one('iron_pick'), wear: 1 });
    expect(w.player.inv.off).toEqual(one('torch', 5));
  });
  it('digs as fast as with an empty left hand', () => {
    const time = (left: string | null) => { const w = new Play(); w.hands(one('stone_pick'), left ? one(left) : null); w.put(0, 12, -2, B.STONE); w.face(0, 12, -2); let n = 0; while (w.id(0, 12, -2) === B.STONE && n < 200) { w.act(1, { dig: true }); n++; } return n; };
    expect(time('torch')).toBe(time(null));
    expect(time('torch')).toBeLessThan(200);
  });
  it('sets the torch on the wall with the other button, from the left hand', () => {
    const w = new Play();
    w.hands(one('iron_pick'), one('torch', 5));
    w.put(0, 12, -2, B.STONE);
    w.face(0, 12, -2);
    w.act(1, { use: true });
    expect([w.id(0, 12, -1), w.state(0, 12, -1) > 0]).toEqual([B.TORCH, true]);
    expect([w.player.inv.main, w.player.inv.off]).toEqual([one('iron_pick'), one('torch', 4)]);
    expect([w.use.swing > 0, w.use.swingsLeft]).toEqual([true, true]);
  });
  it('does the same for a tap on a phone, and a creative player keeps the torch', () => {
    const w = new Play();
    w.player.mode = 'creative';
    w.hands(one('iron_pick'), one('torch'));
    w.put(0, 12, -2, B.STONE);
    w.face(0, 12, -2);
    w.use.tapped = true;
    w.act(1);
    expect(w.id(0, 12, -1)).toBe(B.TORCH);
    expect([w.use.missed, w.player.inv.off]).toEqual([false, one('torch')]);
  });
});

describe('which hand does it', () => {
  it('builds with the right hand and never puts the left one in between', () => {
    const w = new Play();
    w.hands(one('stone', 3), one('torch', 5));
    w.face(0, 10, -2);
    w.act(1, { use: true });
    expect([w.id(0, 11, -2), w.player.inv.main!.n, w.player.inv.off!.n]).toEqual([B.STONE, 2, 5]);
    // where the player stands nothing fits, and no torch appears instead
    w.face(0, 10, 0);
    w.act(1);
    w.act(6, { use: true });
    expect([w.id(0, 11, 0), w.player.inv.main!.n, w.player.inv.off!.n]).toEqual([0, 2, 5]);
  });
  it('opens a machine instead of setting something against it, whichever hand is full', () => {
    const w = new Play();
    w.put(0, 12, -2, B.DISPENSER);
    w.face(0, 12, -2);
    w.hands(one('iron_pick'), one('torch', 5));
    w.act(1, { use: true });
    expect([w.opened, w.player.inv.off!.n]).toEqual([['dispenser'], 5]);
    w.player.sneaking = true;
    w.use.usePressed = true; w.use.tick();
    expect([w.opened.length, w.player.inv.off!.n, w.id(0, 12, -1)]).toEqual([1, 4, B.TORCH]); // sneaking builds against it
  });
  it('eats with the left hand when the right one holds a tool', () => {
    const w = new Play(), p = w.player;
    p.food = 10;
    w.hands(one('iron_pick'), one('bread', 2));
    w.act(33, { use: true });
    expect([p.food, p.inv.off, p.inv.main]).toEqual([15, one('bread'), one('iron_pick')]);
    w.act(1); // let go
    w.act(5, { use: true });
    expect([w.use.eating > 0, w.use.left, w.use.busy]).toEqual([true, true, true]);
    p.inv.off = one('torch'); // something else in the hand: no more bread
    w.act(1, { use: true });
    expect([w.use.eating, p.food]).toEqual([0, 15]);
  });
  it('goes on eating when the other hand changes', () => {
    const w = new Play(), p = w.player;
    p.food = 10;
    w.hands(one('iron_pick'), one('bread', 2));
    w.act(10, { use: true });
    p.inv.selected = 4;
    w.act(23, { use: true });
    expect(p.food).toBe(15);
  });
  it('holds up a shield on the left, takes blows with it and wears it down', () => {
    const w = new Play(), p = w.player;
    w.hands(one('iron_blade'), one('shield'));
    p.yaw = p.pitch = 0;
    w.act(8, { use: true });
    expect([w.use.guarding > 3, w.use.left]).toEqual([true, true]);
    expect(p.hurt(6, 'a test', { from: [0.5, -3] })).toBe(false);
    expect([p.health, p.inv.off, p.inv.main]).toEqual([20, { ...one('shield'), wear: 6 }, one('iron_blade')]);
    p.inv.off!.wear = item('shield').tool!.uses - 1; p.safe = 0;
    p.hurt(6, 'a test', { from: [0.5, -3] });
    expect([p.inv.off, w.use.guarding]).toEqual([null, 0]);
    p.safe = 0;
    expect(p.hurt(6, 'a test', { from: [0.5, -3] })).toBe(true);
  });
  it('takes arrows from the left hand first', () => {
    const w = new Play(), p = w.player, shoot = () => { w.act(20, { use: true }); w.act(1); };
    p.pitch = 0.6;
    w.hands(one('bow'), one('arrow', 1)); p.inv.slots[20] = one('arrow', 7);
    shoot();
    expect([p.inv.off, p.inv.slots[20], w.things.shots.length]).toEqual([null, one('arrow', 7), 1]);
    shoot();
    expect(p.inv.slots[20]).toEqual(one('arrow', 6));
    w.hands(one('arrow', 3), one('bow')); // and the other way round
    shoot();
    expect([p.inv.main, p.inv.slots[20], p.inv.off!.wear]).toEqual([one('arrow', 2), one('arrow', 6), 1]);
  });
  it('feeds a wolf the bone from the left hand', () => {
    const w = new Play(), wolf = new Mob(w, 'wolf', 0.5, 11, -1.5);
    w.mobs.list.push(wolf);
    w.hands(one('iron_pick'), one('bone', 40));
    for (let i = 0; i < 400 && wolf.owner === null; i++) { w.face(0, 11, -2); const b = wolf.body; b.put(0.5, 11, -1.5); w.act(1, { use: true }); }
    expect(wolf.owner).toBe('fern');
    expect(w.player.inv.off!.n).toBeLessThan(40);
    expect(w.player.inv.main).toEqual(one('iron_pick'));
  });
});
