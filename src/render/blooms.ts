import * as THREE from 'three';
import { vnoise } from '../core/lattice.ts';
import { clamp, hash3, smoothstep } from '../core/math.ts';
import { G } from './globals.ts';
import { HEADS } from './plants.ts';

/** The wind at a place, as the plants feel it. Coordinates count from the origin of the picture. */
export function windAt(x: number, z: number): [x: number, z: number] {
  const w = G.uWind.value, o = G.uOrigin.value, X = x + o.x, Z = z + o.z, qx = X * 0.045 - w.x * w.w * 0.22, qz = Z * 0.045 - w.y * w.w * 0.22;
  const g = smoothstep(0.18, 0.95, vnoise(qx, qz) * 0.65 + vnoise(qx * 2.7 + 9, qz * 2.7 + 9) * 0.35), k = (0.18 + g * 0.95) * w.z;
  return [w.x * k, w.y * k];
}

/** A place on a flower, and which way is up there. */
export interface Head { at: THREE.Vector3; up: THREE.Vector3 }
export const head = (): Head => ({ at: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0) });

/**
 * Finds the head of a wildflower while it sways in the wind; the shader bends the plants in the very same way (see
 * PLANT_VS in detail.ts). `which` picks one of the stems, `kind` is the state of the flower block, `potted` one in a pot.
 */
export function headOf(x: number, y: number, z: number, kind: number, potted: boolean, which: number, origin: THREE.Vector3, o: Head): Head {
  const list = HEADS[kind];
  if (!list?.length) { o.at.set(x + 0.5, y + 0.4, z + 0.5); o.up.set(0, 1, 0); return o; }
  const stem = list[Math.abs(Math.floor(which)) % list.length]!, h = hash3(((x & 1023) | ((z & 1023) << 10) | (y << 20)) & 0x0fffffff, 77, 5), r = [h & 255, (h >> 8) & 255, (h >> 16) & 255, h >>> 24].map((v) => v / 255) as [number, number, number, number];
  let [qx, qy, qz] = stem.at, bend = stem.bend;
  if (potted) { qx *= 0.52; qy *= 0.66; qz *= 0.52; bend *= 0.25; }
  const yaw = r[0] * 6.2831853, s = potted ? 1 : 0.85 + 0.32 * r[1], c = Math.cos(yaw), n = Math.sin(yaw), dx = (c * qx - n * qz) * s, dz = (n * qx + c * qz) * s, cx = x + 0.5 - origin.x, cz = z + 0.5 - origin.z, base = y + (potted ? 0.30 : -0.01);
  const [wx, wz] = windAt(cx + dx, cz + dz), px = cx + (potted ? 0 : (r[2] - 0.5) * 0.22) + dx, pz = cz + (potted ? 0 : (r[3] - 0.5) * 0.22) + dz;
  const lean = bend * 0.13 + bend * bend * 0.34 + Math.sin(G.uTime.value * (2.1 + r[1] * 1.6) + px * 5 + pz * 3.7) * bend * 0.045;
  let Dx = wx * lean, Dz = wz * lean;
  for (const b of G.uPush.value) {
    if (b.w <= 0.01 || Math.abs(base - b.y) > 1.4) continue;
    const ex = px - b.x, ez = pz - b.z, l = Math.hypot(ex, ez), k = clamp(1 - l / b.w, 0, 1);
    Dx += (ex / Math.max(l, 0.05)) * k * bend * 0.75; Dz += (ez / Math.max(l, 0.05)) * k * bend * 0.75;
  }
  o.at.set(origin.x + px + Dx, base + qy * s - Math.min(((Dx * Dx + Dz * Dz) / Math.max(qy + 0.1, 0.1)) * 0.55, qy * 0.8), origin.z + pz + Dz);
  const [ux, uy, uz] = stem.up;
  o.up.set(c * ux - n * uz + Dx * 0.9, uy, n * ux + c * uz + Dz * 0.9).normalize();
  return o;
}
