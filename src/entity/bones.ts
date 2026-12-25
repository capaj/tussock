import * as THREE from 'three';
import type { Bone, Piece, Set } from './flesh.ts';

/** Bones in one body. */
export const MOST = 56;

const local = new THREE.Matrix4(), euler = new THREE.Euler(), quat = new THREE.Quaternion(), vec = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
const rot = new Float32Array(MOST * 6);

/** Works out where every bone of a skeleton is. root places the feet in the world, facing +z. */
export function poseBones(bones: Bone[], root: THREE.Matrix4, out: THREE.Matrix4[], pose: (set: Set) => void) {
  rot.fill(0);
  pose((b, rx, ry, rz, dx = 0, dy = 0, dz = 0) => { const o = b * 6; rot[o] = rx; rot[o + 1] = ry; rot[o + 2] = rz; rot[o + 3] = dx; rot[o + 4] = dy; rot[o + 5] = dz; });
  bones.forEach((b, i) => {
    const o = i * 6;
    vec.set(b.at[0] + rot[o + 3]!, b.at[1] + rot[o + 4]!, b.at[2] + rot[o + 5]!);
    euler.set(rot[o]!, rot[o + 1]!, rot[o + 2]!, 'YXZ');
    local.compose(vec, quat.setFromEuler(euler), one);
    out[i]!.multiplyMatrices(b.parent < 0 ? root : out[b.parent]!, local);
  });
}
/** Where a piece ends up in the world. The matrix is reused by the next call. */
export function place(p: Piece, bones: THREE.Matrix4[]): THREE.Matrix4 {
  vec.set(...p.at);
  euler.set(p.tilt?.[0] ?? 0, p.tilt?.[1] ?? 0, p.tilt?.[2] ?? 0, 'XYZ');
  return local.compose(vec, quat.setFromEuler(euler), one).premultiply(bones[p.bone]!);
}
