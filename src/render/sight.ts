import * as THREE from 'three';

export const FAR = 3600;

/** Where a picture of the world is taken from, and how much of the world is in it. */
export interface Sight {
  /** Place in the world. */
  readonly eye: THREE.Vector3;
  /** Three directions at right angles, each of length 1. */
  readonly front: THREE.Vector3;
  readonly right: THREE.Vector3;
  readonly up: THREE.Vector3;
  /** The picture as it would hang one metre in front of the eye: how far to the right and up its middle is, and half its width and height. */
  readonly mid: THREE.Vector2;
  readonly half: THREE.Vector2;
  /** What is closer than this is not in it. */
  near: number;
  /** Width and height in pixels. */
  w: number;
  h: number;
  /** Shift of the whole picture by less than a pixel, another one every time: that is how edges become smooth. */
  readonly shake: THREE.Vector2;
  /** Six planes around everything that is in it, relative to the origin of the renderer. */
  readonly planes: Float64Array;
}

export const sight = (): Sight => ({
  eye: new THREE.Vector3(), front: new THREE.Vector3(0, 0, -1), right: new THREE.Vector3(1, 0, 0), up: new THREE.Vector3(0, 1, 0),
  mid: new THREE.Vector2(), half: new THREE.Vector2(1, 1), near: 0.08, w: 1, h: 1, shake: new THREE.Vector2(), planes: new Float64Array(24),
});

const turn = new THREE.Matrix4();
/** From places relative to the eye to the picture. */
export function lens(s: Sight, shaken: boolean, out = new THREE.Matrix4()): THREE.Matrix4 {
  const { front: f, right: r, up: u, mid, half, near } = s, jx = shaken ? s.shake.x : 0, jy = shaken ? s.shake.y : 0;
  out.set(1 / half.x, 0, mid.x / half.x - jx, 0, 0, 1 / half.y, mid.y / half.y - jy, 0, 0, 0, -(FAR + near) / (FAR - near), (-2 * FAR * near) / (FAR - near), 0, 0, -1, 0);
  return out.multiply(turn.set(r.x, r.y, r.z, 0, u.x, u.y, u.z, 0, -f.x, -f.y, -f.z, 0, 0, 0, 0, 1));
}
