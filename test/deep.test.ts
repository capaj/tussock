import { describe, expect, it } from 'vitest';
import type { Mob } from '../src/entity/mobs.ts';
import { SPECIES, type MobKey } from '../src/entity/species.ts';
import * as B from '../src/world/blocks.ts';
import { Play, Workshop, type Dummy } from './workshop.ts';

const Y = 11, TRUNK = [...B.TREE_TRUNKS][0]!;
const apart = (p: { body: { x: number; z: number } }, q: { body: { x: number; z: number } }) => Math.hypot(p.body.x - q.body.x, p.body.z - q.body.z);
const scene = (kind: MobKey, x = 6, coat = 0) => { const g = new Workshop(Y - 1), p = g.person(0.5, Y, 0.5); g.clock = 18000; const m = g.mobs.add(kind, x + 0.5, Y, 0.5, false, coat); m.wit!.stays = true; return { g, p, m }; };
/** Turns somebody's eyes to a creature, or away from it. */
const eye = (p: Dummy, m: Mob, k = 1) => { const dx = m.body.x - p.body.x, dy = m.body.y + m.body.h * 0.6 - p.eyeY, dz = m.body.z - p.body.z, d = Math.hypot(dx, dy, dz); p.gaze = [(dx / d) * k, (dy / d) * k, (dz / d) * k]; };

describe('fire and stone that live', () => {
  it('a kindler gathers fire and throws three embers one after the other', () => {
    const { g, p, m } = scene('kindler', 8), at: number[] = [], seen = new Set<object>();
    let most = 0;
    g.live(260, (i) => { p.body.put(0.5, Y, 0.5); most = Math.max(most, m.swell); for (const s of g.things.shots) if (!seen.has(s)) { seen.add(s); expect(s.kind).toBe('ember'); at.push(i); } });
    expect(at.length).toBeGreaterThanOrEqual(3);
    expect(at[0]!).toBeGreaterThan(50);
    expect(at[2]! - at[0]!).toBeLessThan(20);
    if (at[3]) expect(at[3] - at[2]!).toBeGreaterThan(80);
    expect(most).toBeGreaterThan(0.8);
    expect(p.hurts.length).toBeGreaterThan(0);
  });
  it('snow and water are bad for a kindler, magma is not', () => {
    const { g, p, m } = scene('kindler', 4);
    m.hurt(0, p, null, 0, { kind: 'arrow' });
    expect(m.hp).toBe(m.full - 3);
    p.creative = true;
    m.appease();
    for (let x = 2; x < 8; x++) for (let z = -3; z < 4; z++) for (let y = Y; y < Y + 4; y++) g.put(x, y, z, B.WATER);
    g.live(60);
    expect(m.hp).toBeLessThan(m.full - 4);
  });
  it('a dirge dies of its own fire when somebody strikes it back', () => {
    const { g, p, m } = scene('dirge', 26);
    m.body.put(26, Y + 9, 0.5);
    for (let i = 0; i < 500 && !g.things.shots.length; i++) g.live(1);
    const ball = g.things.shots[0]!;
    expect(ball.kind).toBe('fireball');
    for (let i = 0; i < 80 && Math.hypot(ball.x - p.body.x, ball.y - p.eyeY, ball.z - p.body.z) > 3; i++) g.live(1);
    const to = [m.body.x - ball.x, m.body.y + m.body.h / 2 - ball.y, m.body.z - ball.z], d = Math.hypot(...to as [number, number, number]);
    expect(g.things.bat(ball, p, [to[0]! / d, to[1]! / d, to[2]! / d])).toBe(true);
    expect(g.things.bat(ball, p, [0, 1, 0])).toBe(false); // it is theirs now
    m.body.vx = m.body.vy = m.body.vz = 0;
    for (let i = 0; i < 120 && !m.dead; i++) { m.body.vx = m.body.vy = m.body.vz = 0; const b = m.body, l = Math.hypot(b.x - ball.x, b.y + 2 - ball.y, b.z - ball.z) || 1, v = Math.hypot(ball.vx, ball.vy, ball.vz); ball.vx = ((b.x - ball.x) / l) * v; ball.vy = ((b.y + 2 - ball.y) / l) * v; ball.vz = ((b.z - ball.z) / l) * v; g.live(1); }
    expect(m.dead).toBe(true);
  });
  it('a limpet is safe in its shell, and lifts people off the ground', () => {
    const { g, p, m } = scene('limpet', 7);
    p.creative = true;
    g.live(20);
    m.swell = 0;
    expect(m.hurt(10, p, null, 0)).toBe(true);
    expect(m.hp).toBeCloseTo(m.full - 2, 5);
    p.creative = false;
    m.hurtTime = 0;
    let doses = 0;
    for (let i = 0; i < 700 && !doses; i++) { g.live(1); doses = p.doses.filter((d) => d[0] === 'lift').length; }
    expect(m.swell).toBeGreaterThan(0.8);
    expect(doses).toBeGreaterThan(0);
    m.hurtTime = 0;
    const hp = m.hp;
    m.hurt(10, p, null, 0);
    expect(m.hp).toBeCloseTo(hp - 10, 5);
    expect([m.body.x, m.body.z].map(Math.floor)).toEqual([7, 0]);
  });
  it('a dust devil sends arrows back', () => {
    const { g, p, m } = scene('dust_devil', 8);
    p.creative = true;
    let back = 0;
    for (let i = 0; i < 40; i++) { const b = m.body; g.things.shoot({ kind: 'arrow', x: b.x - 3, y: b.y + 0.9, z: b.z, vx: 1.5, vy: 0.05, vz: 0, by: p, damage: 4, keep: false }); g.live(3); if (g.things.shots.some((s) => s.by === m)) back++; g.live(12); }
    expect(m.hp).toBe(m.full);
    expect(back).toBeGreaterThan(20);
  });
});

describe('the badger folk', () => {
  it('leave people alone who wear gold, and nobody else', () => {
    for (const gold of [true, false]) for (const coat of [0, 1]) {
      const { g, p, m } = scene('brock', 7, coat);
      p.gear = gold ? [null, 'gold_coat', null, null] : [null, 'iron_coat', null, null];
      g.live(400, () => p.body.put(0.5, Y, 0.5));
      expect([gold, coat, m.foe === null, p.hurts.length === 0]).toEqual([gold, coat, gold, gold]);
    }
  });
  it('look at a gold ingot for six seconds and give something for it', () => {
    const { g, p, m } = scene('brock', 2);
    p.gear = ['gold_hood', null, null, null];
    p.holding = 'gold_ingot';
    expect(m.accepts({ key: 'gold_ingot', n: 5 }, p)).toBe('give');
    expect(m.offer({ key: 'gold_ingot', n: 5 }, p)).toBe(true);
    expect([p.paid, m.held]).toEqual([['one'], 'gold_ingot']);
    expect(m.offer({ key: 'gold_ingot', n: 4 }, p)).toBe(false);
    g.live(100);
    expect(g.things.drops).toHaveLength(0);
    g.live(30);
    expect(m.held).toBe(null);
    expect(g.things.drops).toHaveLength(1);
  });
  it('pick up gold somebody drops', () => {
    const { g, p, m } = scene('brock', 5);
    p.gear = ['gold_hood', null, null, null];
    p.body.put(0.5, Y, 6.5);
    g.things.drop(2.5, Y + 0.5, 0.5, { key: 'gold_ingot', n: 2 }, [0, 0, 0]);
    let held = 0;
    for (let i = 0; i < 600; i++) { const was = m.held; g.live(1); if (m.held && !was) held++; }
    expect(held).toBe(2);
    expect(g.things.drops.some((d) => d.s.key === 'gold_ingot')).toBe(false);
  });
  it('take golden carrots and glistering melons as well', () => {
    for (const key of ['golden_carrot', 'glistering_melon']) {
      const { g, p, m } = scene('brock', 5);
      p.gear = ['gold_hood', null, null, null];
      p.body.put(0.5, Y, 6.5);
      g.things.drop(2.5, Y + 0.5, 0.5, { key, n: 1 }, [0, 0, 0]);
      g.live(500);
      expect([m.wit!.freight, g.things.drops.length]).toEqual([{ key, n: 1 }, 0]);
    }
  });
  it('keep other things made of gold, the way they are, until somebody wins them back', () => {
    const { g, p, m } = scene('brock', 5);
    p.gear = ['gold_hood', null, null, null];
    p.body.put(0.5, Y, 6.5);
    g.things.drop(2.5, Y + 0.5, 0.5, { key: 'gold_blade', n: 1, wear: 7 }, [0, 0, 0]);
    g.things.drop(2.5, Y + 0.5, 1.5, { key: 'gold_nugget', n: 3 }, [0, 0, 0]);
    g.live(500);
    expect([m.wit!.freight, m.held, g.things.drops.map((d) => d.s.key)]).toEqual([{ key: 'gold_blade', n: 1, wear: 7 }, null, ['gold_nugget']]);
    const again = scene('brock').g.mobs.wake(m.save())!;
    expect(again.wit!.freight).toEqual({ key: 'gold_blade', n: 1, wear: 7 });
    m.hurt(99, p, null, 0);
    expect(g.things.drops.some((d) => d.s.key === 'gold_blade' && d.s.wear === 7)).toBe(true);
  });
  it('do not like it when somebody opens a chest or breaks gold near them', () => {
    const { g, p, m } = scene('brock', 5), wall = () => { for (let y = Y; y < Y + 3; y++) for (let z = -4; z < 5; z++) g.put(3, y, z, B.STONE); }, calm = () => { m.appease(); g.live(3); };
    p.gear = ['gold_hood', null, null, null];
    g.put(1, Y, 0, B.CRATE);
    g.put(1, Y, 2, B.KILN);
    g.world.set(-1, Y, 0, B.ALIASES.get('gold_block')!);
    g.guard(1, Y, 2, p);
    expect(m.foe).toBe(null);
    g.guard(1, Y, 0, p);
    expect(m.foe).toBe(p);
    calm(); wall(); m.body.put(5.5, Y, 0.5);
    g.guard(1, Y, 0, p); // nobody has seen that
    expect(m.foe).toBe(null);
    g.breakBlock(-1, Y, 0, { drops: false }); // but this is heard
    expect(m.foe).toBe(p);
    calm(); p.creative = true;
    g.guard(1, Y, 0, p);
    expect(m.foe).toBe(null);
  });
  it('stand by each other, whatever somebody wears', () => {
    const { g, p, m } = scene('brock', 4), other = g.mobs.add('brock', 8.5, Y, 3.5, false, 1), guard = g.mobs.add('brock_guard', 9.5, Y, 0.5);
    p.gear = ['gold_hood', null, null, null];
    m.hurt(1, p, null, 0);
    g.live(2);
    expect([m.foe, other.foe, guard.foe]).toEqual([p, p, p]);
  });
  it('the hollow ones do no harm until somebody strikes one', () => {
    const { g, p, m } = scene('hollow_brock', 4), other = g.mobs.add('hollow_brock', 9.5, Y, 3.5);
    g.live(300, () => p.body.put(0.5, Y, 0.5));
    expect([p.hurts.length, m.foe]).toEqual([0, null]);
    m.body.put(4.5, Y, 0.5); other.body.put(9.5, Y, 3.5); // they may have wandered off
    m.hurt(1, p, null, 0);
    g.live(200, () => p.body.put(0.5, Y, 0.5));
    expect(other.foe).toBe(p);
    expect(p.hurts.length).toBeGreaterThan(0);
  });
});

describe('what walks in the depths', () => {
  it('a heron walks over magma as over stone, and only there it is quick', () => {
    const { g, p, m } = scene('ember_heron', 0);
    for (let x = -4; x < 24; x++) for (let z = -4; z < 5; z++) g.put(x, Y - 1, z, B.MAGMA);
    p.body.put(-8, Y, 0.5);
    m.saddled = true;
    expect(m.offer(null, p)).toBe(true);
    expect(m.rider).toBe(p);
    p.steer = { forward: 1, strafe: 0, yaw: -Math.PI / 2 };
    const run = (n: number) => { const x = m.body.x; g.live(n); return ((m.body.x - x) / n) * 20; };
    run(30);
    const warm = run(50);
    for (let i = 0; i < 200 && m.body.x < 26; i++) g.live(1);
    run(80);
    const cold = run(40);
    expect(m.hp).toBe(m.full);
    expect(m.body.y).toBeGreaterThan(Y - 0.6);
    expect(warm).toBeGreaterThan(4);
    expect(cold).toBeLessThan(warm * 0.6);
    expect(cold).toBeGreaterThan(1);
  });
  it('herons stand about on magma, in peaceful worlds as well, but there without riders', () => {
    for (const peaceful of [false, true]) {
      const g = new Workshop(Y - 1, B.MAGMA), p = g.person(0.5, Y, 0.5), met = new Set<string>();
      let herons = 0, riders = 0;
      p.creative = p.flying = true;
      (g as { peaceful: boolean }).peaceful = peaceful;
      for (let x = -3; x < 5; x++) for (let z = -3; z < 5; z++) g.put(x, Y - 1, z, B.STONE);
      for (let i = 0; i < 40; i++) { // one heron in 25 carries somebody
        g.live(160, () => { for (const m of g.mobs.list) { met.add(m.kind); if (m.kind === 'ember_heron') { herons = Math.max(herons, g.mobs.list.filter((q) => q.kind === m.kind).length); if (m.bears) riders++; } } });
        g.mobs.list.length = 0;
      }
      expect(herons).toBeGreaterThan(1);
      expect(herons).toBeLessThan(9);
      expect(riders > 0).toBe(!peaceful);
      if (peaceful) expect([...met].filter((k) => SPECIES[k as MobKey].hostile)).toEqual([]);
    }
  });
  it('a gnarl moves only while nobody looks at it', () => {
    const { g, p, m } = scene('gnarl', 12);
    for (let y = Y; y < Y + 5; y++) g.put(14, y, 4, TRUNK);
    eye(p, m, -1);
    g.live(24, () => eye(p, m, -1));
    expect(apart(m, p)).toBeLessThan(11.5);
    eye(p, m);
    g.live(12, () => eye(p, m)); // slides to a halt
    expect(apart(m, p)).toBeGreaterThan(4);
    const { x, z } = m.body, { stride, headYaw } = m;
    g.live(80, () => eye(p, m));
    expect([m.body.x, m.body.z, m.stride, m.headYaw]).toEqual([x, z, stride, headYaw]);
    // it goes on as soon as somebody turns away, and stops with its arm in the air
    g.live(160, () => { p.body.put(0.5, Y, 0.5); eye(p, m, -1); });
    const hits = p.hurts.length;
    expect(hits).toBeGreaterThan(1);
    g.live(160, () => { p.body.put(0.5, Y, 0.5); eye(p, m); });
    expect(p.hurts.length).toBe(hits);
    // nothing hurts it, until its tree falls
    for (let i = 0; i < 40; i++) { m.hurtTime = 0; expect(m.hurt(50, p, null, 0)).toBe(false); g.live(1, () => eye(p, m)); }
    expect([m.hp, m.dead]).toEqual([m.full, false]);
    for (let y = Y; y < Y + 5; y++) g.put(14, y, 4, B.AIR);
    g.live(8);
    expect(g.mobs.list).not.toContain(m);
    expect(g.things.drops.some((d) => d.s.key === 'resin')).toBe(true);
  });
  it('a razorback tosses people into the air', () => {
    const { g, p } = scene('razorback', 6);
    let up = 0;
    p.shove = (_x?: number, y?: number) => { up = Math.max(up, y ?? 0); };
    g.live(160, () => p.body.put(0.5, Y, 0.5));
    expect(up).toBeGreaterThan(0.3);
  });
});

describe('the one below', () => {
  it('gives three warnings before it comes, and only where it is hushed', () => {
    for (const hushed of [true, false]) {
      const g = new Workshop(Y - 1), p = g.person(0.5, Y, 0.5);
      g.mobs.comers.hushed = () => hushed;
      let came = 0;
      for (let i = 0; i < 6000 && !came; i++) { if (i % 10 === 0) g.din(p.body.x, Y, p.body.z, 2, p); g.live(1); if (g.mobs.list.some((m) => m.kind === 'delver')) came = i; }
      expect(came > 0).toBe(hushed);
      expect(p.told.length).toBe(hushed ? 3 : 0);
      if (came) expect(came).toBeGreaterThan(480);
    }
  });
  it('hears steps but not somebody who sneaks', () => {
    for (const sneaking of [false, true]) {
      const g = new Workshop(Y - 1), p = g.person(0.5, Y, 0.5);
      p.sneaking = sneaking;
      let n = 0;
      g.live(200, () => { p.body.put(p.body.x + 0.2, Y, 0.5); p.body.onGround = true; n = Math.max(n, g.dins.length); });
      expect(n > 0).toBe(!sneaking);
    }
  });
  it('comes out of the ground, goes for whoever is loud, and leaves when it has been quiet', () => {
    const { g, p, m } = scene('delver', 9);
    m.wit!.stays = false;
    p.sneaking = true;
    g.live(60);
    expect(m.swell).toBeGreaterThan(0.3);
    expect(m.swell).toBeLessThan(0.7);
    g.live(60);
    expect(m.swell).toBe(0);
    for (let i = 0; i < 6; i++) { g.din(p.body.x, Y, p.body.z, 1.5, p); g.live(10); }
    expect(m.foe).toBe(p);
    g.live(200, () => p.body.put(0.5, Y, 0.5));
    expect(p.hurts.some((h) => h[0] === 16)).toBe(true);
    p.creative = true;
    g.live(1700);
    expect(g.mobs.list).not.toContain(m);
  });
  it('reaches people behind a wall with its voice', () => {
    const { g, p, m } = scene('delver', 9);
    g.live(115);
    for (let y = Y; y < Y + 6; y++) for (let a = -3; a < 4; a++) for (const [x, z] of [[-3, a], [4, a], [a, -3], [a, 4]] as const) g.put(x, y, z, B.STONE);
    for (let i = 0; i < 400; i++) { if (i % 10 === 0) g.din(0.5, Y, 0.5, 2, p); p.body.put(0.5, Y, 0.5); g.live(1); }
    expect(m.foe).toBe(p);
    expect(p.hurts.some((h) => h[0] === 10)).toBe(true);
    expect(g.id(4, Y, 0)).toBe(B.STONE);
  });
  it('noise is what one does far below, not up in the light', () => {
    const g = new Workshop(70), h = new Workshop(20);
    for (const w of [g, h]) { const p = w.person(0.5, w.floor + 1, 0.5); w.breakBlock(2, w.floor, 0, { by: p } as never); }
    expect([g.dins.length, h.dins.length > 0]).toEqual([0, true]);
  });
});

describe('a lilt', () => {
  it('comes for a snowball, wears a harness and flies where its rider looks', () => {
    const { g, p, m } = scene('lilt', 14);
    m.body.put(14, Y + 5, 0.5);
    p.holding = 'snowball';
    g.live(300);
    expect(apart(m, p)).toBeLessThan(6.5);
    expect(m.offer({ key: 'saddle', n: 1 }, p)).toBe(false);
    expect(m.offer({ key: 'harness', n: 1 }, p)).toBe(true);
    p.holding = null;
    expect(m.offer(null, p)).toBe(true);
    expect(m.rider).toBe(p);
    const { y } = m.body;
    p.steer = { forward: 0, strafe: 0, yaw: 0, leap: 1 };
    g.live(60);
    expect(m.body.y).toBeGreaterThan(y + 5);
    p.steer = { forward: 1, strafe: 0, yaw: -Math.PI / 2 }; p.gaze = [1, 0, 0];
    const { x } = m.body;
    g.live(80);
    expect(m.body.x).toBeGreaterThan(x + 8);
    expect(p.body.y).toBeGreaterThan(m.body.y + 3);
    p.gaze = [0.8, -0.6, 0];
    const high = m.body.y;
    g.live(40);
    expect(m.body.y).toBeLessThan(high - 2);
  });
  it('lets people stand on its back, and takes them along', () => {
    const g = new Play(Y - 1), { player: p } = g, m = g.mobs.add('lilt', 0.5, Y + 30, 0.5), feet = () => [p.body.x - m.body.x, p.body.y - m.body.y, p.body.z - m.body.z] as const;
    m.saddled = true; m.wit!.stays = true;
    expect(g.offer(m, null)).toBe(true);
    g.act(20);
    expect(p.ride).not.toBe(null);
    // gets off high up in the air
    g.rides.alight(p);
    g.act(60);
    expect([p.ride, p.health, m.rider, p.body.onGround]).toEqual([null, 20, null, true]);
    expect(feet()[1]).toBeCloseTo(m.deck, 1);
    expect(m.body.y).toBeGreaterThan(Y + 28);
    // somebody else takes the reins, and whoever stands there comes along without moving their feet
    p.body.put(m.body.x + 1.4, m.body.y + m.deck, m.body.z - 1.2);
    g.act(3);
    const q = g.person(0.5, Y + 36, 0.5), at = feet(), { x } = m.body, { walked } = p;
    q.creative = true; m.rider = q; q.steer = { forward: 1, strafe: 0, yaw: -Math.PI / 2 }; q.gaze = [0.9, 0.42, 0];
    g.act(100);
    expect(m.body.x).toBeGreaterThan(x + 12);
    for (const [i, v] of feet().entries()) expect(Math.abs(v - at[i]!)).toBeLessThan(0.4);
    expect([p.walked - walked < 0.5, p.pace < 0.1, p.health]).toEqual([true, true, 20]);
    // one step too far
    m.rider = null;
    p.body.put(m.body.x + 3, m.body.y + m.deck, m.body.z);
    g.act(20);
    expect(feet()[1]).toBeLessThan(m.deck - 3);
    // and it is soft to fall on, while a small one carries nobody
    p.body.put(m.body.x, m.body.y + m.deck + 20, m.body.z);
    g.act(80);
    expect([p.health, Math.abs(feet()[1] - m.deck) < 0.1]).toEqual([20, true]);
    m.grow = 100; m.fit();
    expect(m.deck).toBe(0);
  });
  it('grows out of a dry one that is put into water', () => {
    const g = new Workshop(Y - 1), p = g.person(0.5, Y, 0.5);
    expect(g.hatch('dry_lilt', [2.5, Y, 0.5])).toBe(true);
    const m = g.mobs.list[0]!;
    expect([m.kind, m.grow > 0, m.body.w < 1.2]).toEqual(['lilt', true, true]);
    m.body.put(9.5, Y + 2, 0.5);
    g.live(200);
    expect(apart(m, p)).toBeLessThan(5); // follows people about
  });
});
