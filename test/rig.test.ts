import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Mover, type Get } from '../src/game/physics.ts';
import { Rig, facing } from '../src/headset/rig.ts';
import * as B from '../src/world/blocks.ts';

const flat: Get = (_x, y) => (y < 0 ? B.STONE : 0), at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const held = (yaw: number, pitch = 0, roll = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ'));
/** Somebody stands in their room, 1.7 m up to their eyes, and in the world at 10, 0, 20. */
function stand() {
  const rig = new Rig(), body = new Mover(0.6, 1.8), eye = at(0, 0, 0);
  body.put(10, 0, 20); body.onGround = true;
  let now = 0;
  const step = (head: THREE.Vector3, gaze = held(0), high = 1.62, get = flat, stays = false, careful = false) => { now += 14; const rose = rig.sense(head, gaze, now); rig.follow(get, body, stays, careful); rig.settle(0.014, body.x, body.y, body.z, high, eye); return rose; };
  const wait = (ms: number, head: THREE.Vector3, high = 1.62) => { let rose = false; for (let t = 0; t < ms; t += 14) rose = step(head, held(0), high) || rose; return rose; };
  step(at(0.5, 1.7, -0.3));
  return { rig, body, eye, step, wait };
}

describe('the room of somebody with a headset', () => {
  it('has their eyes where those of the player are, however tall they are', () => {
    const { rig, eye } = stand();
    expect(eye.x).toBeCloseTo(10); expect(eye.y).toBeCloseTo(1.62); expect(eye.z).toBeCloseTo(20);
    expect(rig.out(at(0.5, 0.7, -0.3), at(0, 0, 0)).y).toBeCloseTo(0.62);
  });
  it('knows which way a head looks', () => {
    for (const [yaw, pitch] of [[0, 0], [1.2, 0.5], [-2.8, -1.1], [3, 1.3]] as const) { const f = facing(held(yaw, pitch)); expect(f.yaw).toBeCloseTo(yaw); expect(f.pitch).toBeCloseTo(pitch); }
    // at their feet, and a little further than straight down
    expect(facing(held(0.7, -1.57)).yaw).toBeCloseTo(0.7);
    expect(facing(held(0.7, -1.7)).yaw).toBeCloseTo(0.7);
    expect(facing(held(0.7, 0.2, 0.4)).yaw).toBeCloseTo(0.7); // the head leans to the side
  });
  it('turns around the head', () => {
    const { rig, body, eye, step } = stand(), spot = at(0.65, 1.7, -0.3);
    step(spot, held(0.3));
    const before = eye.clone(), yaw = rig.yaw;
    rig.turnBy(Math.PI / 4);
    step(spot, held(0.3));
    expect(eye.distanceTo(before)).toBeLessThan(1e-9);
    expect(rig.yaw - yaw).toBeCloseTo(Math.PI / 4);
    expect(body.x).toBe(10);
    // ahead of the player is where they look
    const ahead = rig.out(spot.clone().add(at(0, 0, -1).applyQuaternion(held(0.3))), at(0, 0, 0)).sub(eye);
    expect(ahead.x).toBeCloseTo(-Math.sin(rig.yaw)); expect(ahead.z).toBeCloseTo(-Math.cos(rig.yaw));
    rig.face(-2);
    step(spot, held(0.3));
    expect(rig.yaw).toBeCloseTo(-2);
    expect(eye.distanceTo(before)).toBeLessThan(1e-9);
  });
  it('is walked about in, and the body comes along', () => {
    const { rig, body, eye, step } = stand();
    rig.turnBy(Math.PI / 2); // what is ahead in the room is -x in the world now
    for (let i = 0; i <= 50; i++) step(at(0.5, 1.7, -0.3 - i * 0.02));
    expect(eye.x).toBeCloseTo(9); expect(eye.z).toBeCloseTo(20);
    expect(body.x).toBeCloseTo(9.2); expect(body.px).toBeCloseTo(9.2); expect(body.z).toBeCloseTo(20);
  });
  it('gives way where there is a wall', () => {
    const { body, eye, step } = stand(), wall = (x: number, y: number, z: number) => (y < 0 || z < 19 ? B.STONE : 0);
    for (let i = 0; i <= 80; i++) step(at(0.5 + i * 0.01, 1.7, -0.3 - i * 0.02), held(0), 1.62, wall);
    expect(body.z).toBeGreaterThanOrEqual(19.3); expect(body.z).toBeLessThan(19.4);
    expect(eye.z).toBeGreaterThan(19.05);
    expect(body.x).toBeGreaterThan(10.5); // along it they go on
  });
  it('keeps whoever sneaks from an edge, and nobody else', () => {
    for (const careful of [true, false]) {
      const { body, step } = stand(), edge = (x: number, y: number, z: number) => (y < 0 && z >= 19 ? B.STONE : 0);
      for (let i = 0; i <= 100; i++) step(at(0.5, 1.7, -0.3 - i * 0.02), held(0), 1.62, edge, false, careful);
      if (careful) expect(body.z).toBeGreaterThan(18.69); else expect(body.z).toBeCloseTo(18.2);
    }
  });
  it('lets whoever sits lean, and leaves the body on its chair', () => {
    const { body, eye, step } = stand();
    for (let i = 0; i <= 50; i++) step(at(0.5, 1.7, -0.3 - i * 0.02), held(0), 1.62, flat, true);
    expect(body.z).toBe(20); expect(eye.z).toBeCloseTo(19.4);
  });
  it('goes down with their knees, and does not go down twice', () => {
    const { rig, eye, wait } = stand();
    wait(300, at(0.5, 1.7, -0.3), 1.27);
    expect(rig.low).toBe(false); expect(eye.y).toBeCloseTo(1.27, 2); // with a button
    wait(500, at(0.5, 1.7, -0.3));
    wait(100, at(0.5, 1.3, -0.3));
    expect(rig.low).toBe(true); expect(eye.y).toBeCloseTo(1.22);
    wait(300, at(0.5, 1.3, -0.3), 1.27);
    expect(eye.y).toBeCloseTo(1.22, 2);
    // on the way up the body follows a moment later
    wait(28, at(0.5, 1.69, -0.3), 1.27);
    expect(rig.low).toBe(false); expect(eye.y).toBeCloseTo(1.61, 2);
    wait(300, at(0.5, 1.7, -0.3));
    expect(eye.y).toBeCloseTo(1.62, 2);
    wait(900, at(0.5, 1.7, -0.3), 0.4);
    expect(eye.y).toBeCloseTo(0.4, 2);
    wait(900, at(0.5, 0.6, -0.3), 0.4);
    expect(eye.y).toBeCloseTo(0.15, 2); // never below the ground
  });
  it('notices a hop, but not somebody who gets up', () => {
    const { rig, step, wait } = stand(), up = (from: number, to: number, ms: number) => { for (let t = 0; t <= ms; t += 14) step(at(0.5, from + ((to - from) * t) / ms, -0.3)); };
    expect(rig.hopped).toBe(false);
    up(1.7, 1.9, 150);
    expect(rig.hopped).toBe(true); expect(rig.hopped).toBe(false);
    up(1.9, 1.65, 150); up(1.65, 1.9, 150);
    expect(rig.hopped).toBe(true);
    up(1.9, 1.3, 300); wait(200, at(0.5, 1.3, -0.3)); up(1.3, 1.71, 250);
    expect(rig.hopped).toBe(false);
    up(1.7, 1.85, 900);
    expect(rig.hopped).toBe(false);
  });
  it('grows with somebody who began on a chair', () => {
    const { rig, eye, wait } = stand();
    expect(wait(600, at(0.5, 2.1, -0.3))).toBe(false);
    expect(eye.y).toBeCloseTo(2.02);
    expect(wait(600, at(0.5, 2.1, -0.3))).toBe(true);
    expect(rig.tall).toBeCloseTo(2.1); expect(eye.y).toBeCloseTo(1.62);
  });
});
