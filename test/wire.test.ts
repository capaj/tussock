import { describe, expect, it } from 'vitest';
import { DROP, Eye, FALL, MOB, PERSON, Pen, RIDE, ORB, SHOT, SNAPSHOT, getEdits, getPerson, getSnapshot, putDrop, putEdits, putFall, putHead, putMob, putOrb, putPerson, putRide, putShot, putTether, TETHER, type TetherState, type DropState, type MobState, type PersonState, type RideState, type ShotState } from '../src/net/wire.ts';

const person: PersonState = { id: 7, x: -1234.567, y: 71.25, z: 98765.4, vy: -0.42, yaw: 2.5, pitch: -1.1, walked: 512.5, pace: 0.5, eye: 1.62, swing: 0.25, draw: -1, eat: 0.5, health: 13, item: 'iron_blade', aside: 'torch', gear: ['hide_hood', null, null, 'iron_boots'], sneaking: false, flying: true, grounded: false, climbing: true, swimming: false, dead: false, asleep: true, hurt: false, sprinting: true, burning: true, runed: true, runedLeft: true, swingsLeft: true, usesLeft: false, sits: true, pets: true, gliding: true, boosting: false, prone: true, surging: true, ride: 70000, turn: -2.25, push: 1, side: -0.5, raft: 81234, rx: 1.4, rz: -2.05 };
const mob: MobState = { id: 99999, kind: 'cragling', x: 1, y: 2, z: 3, vy: 0.3, yaw: -3, headYaw: 0.4, headPitch: -0.2, stride: 33.25, gait: 1, graze: 0, strike: 0.5, swell: 0, grow: 24000, dye: 5, seed: 0.5, gone: 3, dead: true, hurt: false, sheared: true, keen: false, aloft: true, burning: true, saddled: true, sits: false, begs: true, mad: false, laden: true, packed: true, petted: true, naps: true, waits: true, poor: true, coat: 6, collar: 7, rider: 32, owner: 255, life: 0.5, gift: [10, 250], aim: 32, held: 'wool_red', act: 'fish', high: 0.54 };
const drop: DropState = { id: 5, x: 1, y: 2, z: 3, key: 'iron_pick', n: 1, wear: 200, age: 5999, seed: 0.25, ready: true, by: 32, lore: 2 };
const ride: RideState = { id: 70000, kind: 'pine_boat', x: 4, y: 62.5, z: -9, yaw: 1.5, pitch: -0.5, shake: 0.5, lit: false, riders: [7, 32], row: [1, -0.25] };
const shot: ShotState = { id: 6, kind: 'arrow', x: 1, y: 2, z: 3, vx: 1.5, vy: -0.25, vz: 0, age: 10, seed: 0.75, stuck: true, keep: true, fire: 1, item: 'flask_venom', wild: true };
const returning: ShotState = { id: 8, kind: 'harpoon', x: 1, y: 2, z: 3, vx: 0, vy: 0, vz: 1, age: 3, seed: 0.5, stuck: false, keep: true, home: true, gleam: true };
const ropes: TetherState[] = [{ id: 12, a: { kind: 'mob', id: 99999 }, b: { kind: 'person', id: 32 } }, { id: 13, a: { kind: 'ride', id: 7 }, b: { kind: 'post', x: -4000, y: 70, z: 12 } }];

describe('what goes over the wire', () => {
  it('takes exactly the room it says', () => {
    for (const [size, put] of [[PERSON, (p: Pen) => putPerson(p, person)], [MOB, (p: Pen) => putMob(p, mob)], [DROP, (p: Pen) => putDrop(p, drop)], [FALL, (p: Pen) => putFall(p, { id: 1, x: 1, y: 2, z: 3, v: 9 })], [SHOT, (p: Pen) => putShot(p, shot)], [ORB, (p: Pen) => putOrb(p, { id: 3, x: 1, y: 2, z: 3, n: 7 })], [RIDE, (p: Pen) => putRide(p, ride)], [TETHER, (p: Pen) => putTether(p, ropes[1]!)]] as const) { const p = new Pen(); put(p); expect(p.at).toBe(size); }
  });
  it('brings a person across', () => {
    const p = new Pen();
    putPerson(p, { ...person, glowing: true, poisoned: true });
    const q = getPerson(new Eye(p.done()));
    for (const k of ['x', 'y', 'z', 'vy', 'yaw', 'pitch', 'walked', 'pace', 'eye', 'swing', 'draw', 'eat', 'ride', 'turn', 'push', 'side', 'raft', 'rx', 'rz'] as const) expect(q[k]).toBeCloseTo(person[k], 1);
    expect(q).toMatchObject({ id: 7, glowing: true, slowed: false, poisoned: true, weakened: false, health: 13, item: 'iron_blade', aside: 'torch', runedLeft: true, swingsLeft: true, usesLeft: false, pets: true, sits: true, gliding: true, boosting: false, prone: true, surging: true, gear: person.gear, flying: true, climbing: true, asleep: true, sprinting: true, sneaking: false, dead: false });
  });
  it('brings a full report across', () => {
    const p = new Pen();
    putHead(p, 1234567, 23999, 12, [0.5, 1], [2, 40, 1, 1, 2, 2, 1, 2]);
    putPerson(p, person); putPerson(p, { ...person, id: 8, item: null });
    for (let i = 0; i < 40; i++) putMob(p, { ...mob, id: i, glowing: i === 39 });
    putDrop(p, drop); putFall(p, { id: 1, x: 1, y: 2, z: 3, v: 9 }); putShot(p, shot); putShot(p, returning); putRide(p, ride); putRide(p, { ...ride, id: 1, kind: 'kiln_cart', lit: true, riders: [0, 0] }); putOrb(p, { id: 3, x: 1, y: 2, z: 3, n: 7 });
    for (const r of ropes) putTether(p, r);
    const e = new Eye(p.done());
    expect(e.u8()).toBe(SNAPSHOT);
    const s = getSnapshot(e);
    expect(e.left).toBe(0);
    expect(s).toMatchObject({ tick: 1234567, clock: 23999, days: 12 });
    expect(s.sky[0]).toBeCloseTo(0.5, 2); expect(s.sky[1]).toBe(1);
    expect(s.people.map((q) => [q.id, q.item])).toEqual([[7, 'iron_blade'], [8, null]]);
    expect(s.mobs[39]).toMatchObject({ id: 39, kind: 'cragling', glowing: true, grow: 24000, dye: 5, gone: 3, dead: true, sheared: true, aloft: true, burning: true, saddled: true, sits: false, begs: true, mad: false, laden: true, packed: true, petted: true, waits: true, coat: 6, collar: 7, rider: 32, owner: 255, gift: [10, 250] });
    expect(s.mobs[39]!.life).toBeCloseTo(0.5, 2);
    expect(s.tethers).toEqual(ropes);
    expect(s.drops[0]).toMatchObject({ key: 'iron_pick', wear: 200, by: 32, ready: true, lore: 2 });
    expect(s.orbs).toEqual([{ id: 3, x: 1, y: 2, z: 3, n: 7 }]);
    expect(s.rides[0]).toMatchObject({ id: 70000, kind: 'pine_boat', x: 4, y: 62.5, z: -9, lit: false, riders: [7, 32] });
    expect(s.rides[0]!.yaw).toBeCloseTo(1.5, 3);
    expect(s.rides[0]!.row[1]).toBeCloseTo(-0.25, 2);
    expect(s.rides[1]).toMatchObject({ id: 1, kind: 'kiln_cart', lit: true, riders: [0, 0] });
    expect(s.shots[0]).toMatchObject({ kind: 'arrow', stuck: true, keep: true, fire: 1, item: 'flask_venom' });
    expect([s.shots[0]!.home, s.shots[0]!.gleam].some(Boolean)).toBe(false);
    expect(s.shots[1]).toMatchObject({ kind: 'harpoon', stuck: false, keep: true, home: true, gleam: true });
  });
  it('brings all changes to the world across', () => {
    const edits = new Map([[2147516416, new Map([[5, 0], [262143, 65535]])], [4294967295, new Map([[0, 1]])]]), e = new Eye(putEdits(edits)), back = new Map<number, Map<number, number>>();
    e.u8();
    getEdits(e, back);
    expect(back).toEqual(edits);
  });
});
