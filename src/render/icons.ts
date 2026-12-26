import * as THREE from 'three';
import { ITEMS } from '../game/items.ts';
import { BoxRenderer, type Pose } from './boxes.ts';
import { itemModel, type ItemModel } from './models.ts';
import { placed } from '../world/shapes.ts';

/** Camera that fits a model into its cell. */
function framing(m: ItemModel): THREE.Matrix4 {
  const turn = new THREE.Matrix4();
  if (m.pose === 'tool') turn.makeRotationFromEuler(new THREE.Euler(0.12, -0.42, -0.72, 'ZYX'));
  else if (m.pose === 'plant' || m.pose === 'lamp') turn.makeRotationFromEuler(new THREE.Euler(0.24, -0.5, 0, 'XYZ'));
  else if (m.pose === 'flat') turn.makeRotationFromEuler(new THREE.Euler(0.42, -0.5, 0, 'XYZ'));
  else turn.makeRotationFromEuler(new THREE.Euler(0.5, -Math.PI / 4, 0, 'XYZ'));
  const lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate(), v = new THREE.Vector3(), c = new THREE.Vector3(), h = new THREE.Vector3(), e = new THREE.Euler(), q = new THREE.Quaternion();
  for (const { from, to, rot, frame } of m.boxes) {
    c.set(from[0] + to[0], from[1] + to[1], from[2] + to[2]).divideScalar(32); h.set(to[0] - from[0], to[1] - from[1], to[2] - from[2]).divideScalar(32);
    q.setFromEuler(e.set(rot?.[0] ?? 0, rot?.[1] ?? 0, rot?.[2] ?? 0));
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? h.x : -h.x, i & 2 ? h.y : -h.y, i & 4 ? h.z : -h.z).applyQuaternion(q).add(c);
      if (frame) { const p = placed(frame, v.x * 16, v.y * 16, v.z * 16); v.set(p[0] / 16, p[1] / 16, p[2] / 16); }
      v.applyMatrix4(turn);
      lo.min(v); hi.max(v);
    }
  }
  const k = Math.min(2.5, 1.74 / Math.max(hi.x - lo.x, hi.y - lo.y)), mid = lo.add(hi).multiplyScalar(0.5);
  return new THREE.Matrix4().makeScale(k, k, -k * 0.35).multiply(new THREE.Matrix4().makeTranslation(-mid.x, -mid.y, -mid.z)).multiply(turn);
}

const pose = (key: string): Pose => { const m = itemModel(key); return { boxes: m.boxes, view: framing(m) }; };

/** Rows that are drawn at once. */
const STRIP = 8;
export interface IconSheet { canvas: HTMLCanvasElement; cell: number; cols: number; index: Map<string, number>; /** Takes all of them once more. */ again(): void }

/** Photographs every item once; the interface shows cut-outs of the resulting sheet. What furnishes a house comes in so many woods and colours that its pictures are only taken when somebody looks at them. */
export function iconSheet(r: THREE.WebGLRenderer, cell: number): IconSheet {
  const keys = [...ITEMS.values()].filter((d) => d.tab !== 'home').map((d) => d.key), cols = 16, index = new Map(keys.map((k, i) => [k, i]));
  const canvas = document.createElement('canvas'), strip = document.createElement('canvas'), some = STRIP * cols;
  canvas.width = cols * cell;
  canvas.height = Math.ceil(keys.length / cols) * cell;
  const g = canvas.getContext('2d')!, s = strip.getContext('2d')!;
  // drawn at twice the size and scaled down, which smooths the edges; a few rows at a time, because phones refuse pictures as large as all of them
  const again = () => {
    g.imageSmoothingQuality = 'high';
    for (let i = 0; i < keys.length; i += some) {
      const big = BoxRenderer.icons(r, keys.slice(i, i + some).map(pose), cell * 2, cols);
      strip.width = big.width;
      strip.height = big.height;
      s.putImageData(big, 0, 0);
      g.drawImage(strip, 0, (i / cols) * cell, big.width / 2, big.height / 2);
    }
  };
  again();
  return { canvas, cell, cols, index, again };
}

/** Takes pictures of some more of them, each on a sheet of its own. */
export const photograph = (r: THREE.WebGLRenderer, keys: readonly string[], cell: number): HTMLCanvasElement[] => { const cols = Math.min(keys.length, 6); return cut(BoxRenderer.icons(r, keys.map(pose), cell * 2, cols), keys.length, cols, cell); };
/** The same without holding anybody up: what comes back is to be called again and again until it returns the pictures, and does only a little each time. */
export function photographLater(r: THREE.WebGLRenderer, keys: readonly string[], cell: number): () => HTMLCanvasElement[] | null {
  const cols = Math.min(keys.length, 6), poses: Pose[] = [];
  let sheet: () => ImageData | null = () => null;
  // a piece of furniture is put together, set down in front of the camera, and only then photographed
  const steps = [...keys.flatMap((k) => [() => { itemModel(k); }, () => { poses.push(pose(k)); }]), () => { sheet = BoxRenderer.iconsLater(r, poses, cell * 2, cols); }];
  return () => { const step = steps.shift(), big = step ? step() : sheet(); return big ? cut(big, keys.length, cols, cell) : null; };
}
function cut(big: ImageData, n: number, cols: number, cell: number): HTMLCanvasElement[] {
  const strip = document.createElement('canvas');
  strip.width = big.width;
  strip.height = big.height;
  strip.getContext('2d')!.putImageData(big, 0, 0);
  return Array.from({ length: n }, (_, i) => {
    const c = document.createElement('canvas'), g = c.getContext('2d')!;
    c.width = c.height = cell;
    g.imageSmoothingQuality = 'high';
    g.drawImage(strip, (i % cols) * cell * 2, Math.floor(i / cols) * cell * 2, cell * 2, cell * 2, 0, 0, cell, cell);
    return c;
  });
}
