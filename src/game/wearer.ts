import type { Vector3 } from 'three';
import type { FrameInfo } from '../render/engine.ts';
import type { HandState } from '../render/hand.ts';
import type { Input } from './player.ts';

/** What the buttons are called with which one jumps, sneaks and strikes. */
export interface Names { jump: string; sneak: string; strike: string; /** On a window it does what the right button of a mouse does. */ aside?: string }

/**
 * Somebody who plays with a headset on. They look around with their own head and reach out with their own hands, so the game asks here where those are, instead
 * of the camera and the mouse. See src/headset.
 */
export interface Wearer {
  readonly names: Names;
  /** The hand that does things is here, and points that way. In the world. */
  readonly from: Vector3;
  readonly way: readonly [number, number, number];
  /** The middle between the eyes, in the world. */
  readonly head: Vector3;
  /** Reads the buttons, before anything else happens in a picture. */
  sense(now: number): void;
  /** What the sticks want of the body. */
  lead(input: Input, dt: number, now: number): void;
  /** Puts the camera where the head is, above a body whose feet are at x, y, z and whose eyes are so far above them. */
  look(dt: number, now: number, x: number, y: number, z: number, eye: number): void;
  /** Where one of the fists is. In the world. */
  fist(left: boolean): Vector3;
  /** Both arms and what they hold. */
  draw(f: FrameInfo, hands: readonly HandState[]): void;
  /** Where the tip of the rod is that one of them holds, after they have been drawn. */
  readonly tip: Vector3;
  /** Something is felt in a hand: how strongly, 0..1, and for how many ms. */
  feel(left: boolean, strength: number, ms: number): void;
}
