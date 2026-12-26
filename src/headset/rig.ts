import * as THREE from 'three';
import { angleDelta, clamp, damp, smoothstep } from '../core/math.ts';
import { free, type Get, type Mover } from '../game/physics.ts';

/** How high the eyes of somebody who stands are above their feet in the game, in metres. */
const EYES = 1.62;
/** So far the head may be from the middle of the body before that comes along. Whoever sits or rides can lean further. */
const LEAN = 0.2, SWAY = 0.6;
/** How far somebody goes down who wants to sneak, and how far they are still down when they do not any more. */
const DOWN = 0.36, UP = 0.27;
/** A hop: the head goes up by that much within so many ms, to above where it usually is. */
const RISE = 0.1, WITHIN = 250, ABOVE = 0.06;
/** Whoever is that much taller for so many ms was sitting before, and has got up. */
const TALLER = 0.12, STANDING = 1000;

const UPRIGHT = new THREE.Vector3(0, 1, 0), F = new THREE.Vector3(), U = new THREE.Vector3(), V = new THREE.Vector3();

/** Which way something looks that is held like that, as yaw and pitch of a player. */
export function facing(q: THREE.Quaternion): { yaw: number; pitch: number } {
  F.set(0, 0, -1).applyQuaternion(q); U.set(0, 1, 0).applyQuaternion(q);
  // of somebody who looks at their feet or straight up, the crown of the head tells which way they stand
  const flat = Math.hypot(F.x, F.z), k = smoothstep(0.35, 0.12, flat), x = F.x * U.y - U.x * F.y, z = F.z * U.y - U.z * F.y, l = Math.hypot(x, z) || 1, f = flat || 1;
  return { yaw: Math.atan2(-((F.x / f) * (1 - k) + (x / l) * k), -((F.z / f) * (1 - k) + (z / l) * k)), pitch: Math.asin(clamp(F.y, -1, 1)) };
}

/**
 * Where in the world the room lies in which somebody with a headset stands. The sticks move the body, and the room goes along with it. In the room they walk, lean,
 * crouch and turn around on their own feet, and there it is the body that comes along.
 */
export class Rig {
  /** Where the head is in the room, and how it is held. */
  readonly head = new THREE.Vector3();
  readonly gaze = new THREE.Quaternion();
  /** How high it is while they stand, 0 = nobody knows yet. */
  tall = 0;
  /** They have gone down on their own knees. */
  low = false;
  /** Which way they look in the world. */
  yaw = 0;
  pitch = 0;
  /** How the room is turned, and where its corner (0, 0, 0) lies in the world. */
  turn = 0;
  readonly spin = new THREE.Quaternion();
  readonly origin = new THREE.Vector3();
  /** From the room to the directions of the world, but reckoned from the head. */
  readonly near = new THREE.Matrix4();
  /** The place on the floor of the room that is above the feet of the body. */
  private readonly mid = new THREE.Vector2();
  /** How much lower the eyes are than those of somebody who stands, because the body sneaks, swims or lies. */
  private drop = 0;
  /** It is that low because they are. */
  private own = false;
  /** Since when they have been taller, and where the head was a moment ago. */
  private since = 0;
  private readonly was: { at: number; y: number }[] = [];
  private armed = false;
  private hop = false;

  /** They stand here now, and that tall. */
  begin() { this.tall = Math.max(this.head.y, 0.5); this.mid.set(this.head.x, this.head.z); this.since = 0; this.low = this.armed = this.hop = false; this.was.length = 0; }

  /** Takes in where the head is. Returns whether they have just got up from a chair, which makes the picture jump. */
  sense(head: THREE.Vector3, gaze: THREE.Quaternion, now: number): boolean {
    let rose = false;
    this.head.copy(head); this.gaze.copy(gaze);
    if (!this.tall) this.begin();
    const { was } = this, { y } = head;
    if (y < this.tall + TALLER) this.since = 0; else if (!this.since) this.since = now; else if (now - this.since > STANDING) { this.tall = y; this.since = 0; rose = true; }
    this.low = this.tall - y > (this.low ? UP : DOWN);
    was.push({ at: now, y });
    while (now - was[0]!.at > WITHIN) was.shift();
    if (y < this.tall + ABOVE / 2) this.armed = true; else if (this.armed && y > this.tall + ABOVE && y - Math.min(...was.map((w) => w.y)) > RISE) { this.armed = false; this.hop = true; }
    this.look();
    return rose;
  }
  /** Have they hopped since somebody last asked? */
  get hopped() { const h = this.hop; this.hop = false; return h; }
  private look() {
    const { yaw, pitch } = facing(Q.multiplyQuaternions(this.spin, this.gaze));
    this.yaw += angleDelta(this.yaw, yaw); this.pitch = pitch;
  }

  /** Turns the room around the head, to the left. That stays where it is. */
  turnBy(a: number) {
    const { head: h, mid: m } = this, x = h.x - m.x, z = h.z - m.y, c = Math.cos(a), s = Math.sin(a);
    m.set(h.x - (c * x - s * z), h.z - (s * x + c * z));
    this.turn += a;
    this.spin.setFromAxisAngle(UPRIGHT, this.turn);
    this.yaw += a;
  }
  /** Turns it so that they look that way. */
  face(yaw: number) { this.turnBy(angleDelta(this.yaw, yaw)); }

  /** How far the head is from above the feet, along the axes of the world. */
  private get off() { return V.set(this.head.x - this.mid.x, 0, this.head.z - this.mid.y).applyQuaternion(this.spin); }
  /** The middle moves towards the head by so much. */
  private shift(x: number, z: number) { const c = Math.cos(this.turn), s = Math.sin(this.turn); this.mid.x += c * x - s * z; this.mid.y += s * x + c * z; }
  /**
   * The body goes where the head goes, or with `stays` it does not. Where something is in its way, the room gives way instead: nobody gets their head into a wall. Whoever
   * sneaks does not step off an edge.
   */
  follow(get: Get, b: Mover, stays: boolean, careful: boolean) {
    const most = stays ? SWAY : LEAN, o = this.off, far = Math.hypot(o.x, o.z);
    if (far <= most) return;
    let x = o.x * (1 - most / far), z = o.z * (1 - most / far);
    const can = (dx: number, dz: number) => free(get, b.x + dx, b.y, b.z + dz, b.w, b.h) && !(careful && b.onGround && free(get, b.x + dx, b.y - 0.6, b.z + dz, b.w, 0.55));
    const go = (dx: number, dz: number) => { b.x += dx; b.px += dx; b.z += dz; b.pz += dz; this.shift(dx, dz); x -= dx; z -= dz; };
    if (!stays) { if (can(x, z)) go(x, z); else if (can(x, 0)) go(x, 0); else if (can(0, z)) go(0, z); }
    if (x || z) this.shift(x, z);
  }

  /** Lays the room around a body whose feet are there and whose eyes are so far above them. `eye` receives where the head is in the world. */
  settle(dt: number, x: number, y: number, z: number, high: number, eye: THREE.Vector3) {
    if (this.low) this.own = true; else if (high > EYES - 0.02) this.own = false;
    this.drop = damp(this.drop, this.own && high > 1.2 ? 0 : high - EYES, 16, dt);
    const { head: h } = this;
    this.origin.set(-this.mid.x, 0, -this.mid.y).applyQuaternion(this.spin);
    this.origin.x += x; this.origin.z += z;
    this.origin.y = Math.max(y + EYES - this.tall + this.drop, y + 0.15 - h.y);
    this.near.makeRotationY(this.turn).multiply(M.makeTranslation(-h.x, -h.y, -h.z));
    this.out(h, eye);
  }
  /** From the room into the world. */
  out(v: THREE.Vector3, to: THREE.Vector3) { return to.copy(v).applyQuaternion(this.spin).add(this.origin); }
}
const Q = new THREE.Quaternion(), M = new THREE.Matrix4();
