import * as THREE from 'three';
import { vnoise } from '../core/lattice.ts';
import { clamp, hash3, smoothstep } from '../core/math.ts';
import type { Get } from '../game/physics.ts';
import * as B from '../world/blocks.ts';
import { G } from './globals.ts';
import { HEADS, Part, cropKind, cropShape, type PlantMesh } from './plants.ts';

/** The wind at a place, as the plants feel it. Coordinates count from the origin of the picture. */
export function windAt(x: number, z: number): [x: number, z: number] {
  const w = G.uWind.value, o = G.uOrigin.value, X = x + o.x, Z = z + o.z, qx = X * 0.045 - w.x * w.w * 0.22, qz = Z * 0.045 - w.y * w.w * 0.22;
  const g = smoothstep(0.18, 0.95, vnoise(qx, qz) * 0.65 + vnoise(qx * 2.7 + 9, qz * 2.7 + 9) * 0.35), k = (0.18 + g * 0.95) * w.z;
  return [w.x * k, w.y * k];
}

const seed = (x: number, y: number, z: number) => {
  const h = hash3(((x & 1023) | ((z & 1023) << 10) | (y << 20)) & 0x0fffffff, 77, 5);
  return [h & 255, (h >> 8) & 255, (h >> 16) & 255, h >>> 24].map((v) => v / 255) as [number, number, number, number];
};
const sway = new THREE.Vector2();
function breeze(x: number, z: number, px: number, pz: number, bend: number, phase: number) {
  const [wx, wz] = windAt(x, z), lean = bend * 0.13 + bend * bend * 0.34 + Math.sin(G.uTime.value * (2.1 + phase * 1.6) + px * 5 + pz * 3.7) * bend * 0.045;
  sway.set(wx * lean, wz * lean);
}
function partGrass(px: number, base: number, pz: number, bend: number, kelp = false) {
  for (let i = 0; i < G.uPushes.value; i++) {
    const b = G.uPush.value[i]!, dy = Math.abs(base - b.y);
    if (b.w <= 0.01 || dy > (kelp ? 1.5 : 1.4)) continue;
    const ex = px - b.x, ez = pz - b.z, l = Math.hypot(ex, ez), k = clamp(1 - l / b.w, 0, 1) * (kelp ? Math.min(1, 1.5 - dy) : 1);
    sway.x += (ex / Math.max(l, 0.05)) * k * bend * 0.75; sway.y += (ez / Math.max(l, 0.05)) * k * bend * 0.75;
  }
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
  const stem = list[Math.abs(Math.floor(which)) % list.length]!, r = seed(x, y, z);
  let [qx, qy, qz] = stem.at, bend = stem.bend;
  if (potted) { qx *= 0.52; qy *= 0.66; qz *= 0.52; bend *= 0.25; }
  const yaw = r[0] * 6.2831853, s = potted ? 1 : 0.85 + 0.32 * r[1], c = Math.cos(yaw), n = Math.sin(yaw), dx = (c * qx - n * qz) * s, dz = (n * qx + c * qz) * s, cx = x + 0.5 - origin.x, cz = z + 0.5 - origin.z, base = y + (potted ? 0.30 : -0.01);
  const px = cx + (potted ? 0 : (r[2] - 0.5) * 0.22) + dx, pz = cz + (potted ? 0 : (r[3] - 0.5) * 0.22) + dz;
  breeze(cx + dx, cz + dz, px, pz, bend, r[1]);
  partGrass(px, base, pz, bend);
  const { x: Dx, y: Dz } = sway;
  o.at.set(origin.x + px + Dx, base + qy * s - Math.min(((Dx * Dx + Dz * Dz) / Math.max(qy + 0.1, 0.1)) * 0.55, qy * 0.8), origin.z + pz + Dz);
  const [ux, uy, uz] = stem.up;
  o.up.set(c * ux - n * uz + Dx * 0.9, uy, n * ux + c * uz + Dz * 0.9).normalize();
  return o;
}

/** Individual plants aren't boxes in the terrain mesh. Pose just the plant a VR tool
 * could touch, as PLANT_VS does, reusing the vertices between triangles and frames. */
const vertices: THREE.Vector3[] = [];
export function plantFaces(mesh: PlantMesh, origin: THREE.Vector3, get: Get, x: number, y: number, z: number, val: number, visit: (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => void) {
  const id = val & 255, st = val >> 8, how = id === B.WHEAT ? cropKind(cropShape(val)) : 0, wheat = how === 1, bush = id === B.BERRYBUSH, kelp = id === B.KELP, stack = kelp || id === B.REED, sea = !!B.UNDERWATER[id];
  const r = seed(x, stack ? 0 : y, z), yaw = wheat ? 0 : how === 8 ? Math.floor(r[0] * 4) * 1.5707963 : how === 9 ? ((st & 56) === 56 ? st >> 6 : st & 3) * -1.5707963 : r[0] * 6.2831853, c = Math.cos(yaw), n = Math.sin(yaw);
  const size = stack || how ? 1 : sea ? 0.86 + r[1] * 0.28 : 0.85 + r[1] * 0.32;
  const cx = x + 0.5 - origin.x, cz = z + 0.5 - origin.z, base = y - (how ? 0.065 : 0.01), scatter = kelp ? 0.16 : stack || how || bush ? 0 : 0.22;
  const top = stack && (get(x, y + 1, z) & 255) !== id, time = G.uTime.value, wx = cx + G.uOrigin.value.x, wz = cz + G.uOrigin.value.z;
  let below = 0;
  if (kelp) while (below < 15 && (get(x, y - 1 - below, z) & 255) === id) below++;
  const { pos, nrm, col, idx } = mesh;
  for (let i = 0; i < pos.length; i += 4) {
    const out = vertices[i / 4] ??= new THREE.Vector3(), part = col[i + 3]!;
    if ((wheat && part === Part.Ear && st < 4) || (bush && part === Part.Berry && st < 2) || (stack && part === Part.Plume && !top) || (kelp && part === Part.Root && below)) { out.y = NaN; continue; }
    let h = pos[i + 1]!, bend = pos[i + 3]!;
    if (wheat) { const g = (st + 1) / 8; h *= 0.2 + 0.8 * g; bend *= g; }
    if (top) { const cut = nrm[i + 3]! / 127; if (part === Part.Stalk) h = Math.min(h, cut); if (part === Part.Plume) h += cut - 1; }
    const growth = bush ? 0.42 + 0.58 * st / 3 : 1, dx = (c * pos[i]! - n * pos[i + 2]!) * size * growth, dz = (n * pos[i]! + c * pos[i + 2]!) * size * growth;
    h *= growth;
    const px = cx + (r[2] - 0.5) * scatter + dx, pz = cz + (r[3] - 0.5) * scatter + dz, high = below + h * size;
    if (kelp) {
      const ph = wx * 0.21 + wz * 0.17, amp = 0.06 * high / (1 + 0.14 * high);
      sway.set(0.032 * Math.min(high, 6) + Math.sin(time * 1.15 - high * 0.72 + ph) * amp + Math.sin(time * 2.1 + high * 1.5 + ph) * bend * 0.14,
        0.018 * Math.min(high, 6) + Math.cos(time * 0.92 - high * 0.65 + wz * 0.24 - wx * 0.15) * amp + Math.cos(time * 1.7 + high * 1.3 - ph) * bend * 0.14);
    } else if (sea) {
      const ph = wx * 0.35 + wz * 0.27;
      sway.set((0.06 + Math.sin(time * 1.35 + ph + h * 1.4) * 0.17) * bend, (0.035 + Math.cos(time * 1.08 + ph * 0.85 + h * 1.2) * 0.17) * bend);
    } else breeze(cx + dx, cz + dz, px, pz, bend, r[1]);
    partGrass(px, kelp ? base + h * size : base, pz, kelp ? Math.max(bend, 0.22) : bend, kelp);
    const drop = kelp ? Math.min(sway.lengthSq() / Math.max(high + 0.4, 0.4) * 0.35, high * 0.15) : Math.min(sway.lengthSq() / Math.max(h + 0.1, 0.1) * 0.55, h * 0.8);
    out.set(origin.x + px + sway.x, base + h * size - drop, origin.z + pz + sway.y);
  }
  for (let i = 0; i < idx.length; i += 3) {
    const a = vertices[idx[i]!]!, b = vertices[idx[i + 1]!]!, c = vertices[idx[i + 2]!]!;
    if (Number.isFinite(a.y + b.y + c.y)) visit(a, b, c);
  }
}
