import * as THREE from 'three';
import { ITEMS } from '../game/items.ts';
import { BoxRenderer } from './boxes.ts';
import { itemModel, type ItemModel } from './models.ts';
import { placed } from '../world/shapes.ts';

/** Camera that fits a model into its cell. */
function framing(m: ItemModel): THREE.Matrix4 {
  const turn = new THREE.Matrix4();
  if (m.pose === 'tool') turn.makeRotationFromEuler(new THREE.Euler(0.12, -0.42, -0.72, 'ZYX'));
  else if (m.pose === 'plant' || m.pose === 'lamp') turn.makeRotationFromEuler(new THREE.Euler(0.24, -0.5, 0, 'XYZ'));
  else if (m.pose === 'flat') turn.makeRotationFromEuler(new THREE.Euler(0.42, -0.5, 0, 'XYZ'));
  else turn.makeRotationFromEuler(new THREE.Euler(0.5, -Math.PI / 4, 0, 'XYZ'));
  const lo = new THREE.Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate(), v = new THREE.Vector3(), e = new THREE.Euler();
  for (const b of m.boxes) for (let i = 0; i < 8; i++) {
    const c = [0, 1, 2].map((k) => (b.from[k]! + b.to[k]!) / 32), h = [0, 1, 2].map((k) => (b.to[k]! - b.from[k]!) / 32);
    v.set(i & 1 ? h[0]! : -h[0]!, i & 2 ? h[1]! : -h[1]!, i & 4 ? h[2]! : -h[2]!).applyEuler(e.set(b.rot?.[0] ?? 0, b.rot?.[1] ?? 0, b.rot?.[2] ?? 0)).add(new THREE.Vector3(c[0], c[1], c[2]));
    if (b.frame) { const p = placed(b.frame, v.x * 16, v.y * 16, v.z * 16); v.set(p[0] / 16, p[1] / 16, p[2] / 16); }
    v.applyMatrix4(turn);
    lo.min(v); hi.max(v);
  }
  const k = Math.min(2.5, 1.74 / Math.max(hi.x - lo.x, hi.y - lo.y)), mid = lo.add(hi).multiplyScalar(0.5);
  return new THREE.Matrix4().makeScale(k, k, -k * 0.35).multiply(new THREE.Matrix4().makeTranslation(-mid.x, -mid.y, -mid.z)).multiply(turn);
}

/** Rows that are drawn at once. */
const STRIP = 8;
export interface IconSheet { canvas: HTMLCanvasElement; cell: number; cols: number; index: Map<string, number> }

/** Photographs every item once; the interface shows cut-outs of the resulting sheet. What furnishes a house comes in so many woods and colours that its pictures are only taken when somebody looks at them. */
export function iconSheet(r: THREE.WebGLRenderer, cell: number): IconSheet {
  const keys = [...ITEMS.values()].filter((d) => d.tab !== 'home').map((d) => d.key), cols = 16, index = new Map(keys.map((k, i) => [k, i]));
  const canvas = document.createElement('canvas'), strip = document.createElement('canvas'), some = STRIP * cols;
  canvas.width = cols * cell;
  canvas.height = Math.ceil(keys.length / cols) * cell;
  const g = canvas.getContext('2d')!, s = strip.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  // drawn at twice the size and scaled down, which smooths the edges; a few rows at a time, because phones refuse pictures as large as all of them
  for (let i = 0; i < keys.length; i += some) {
    const big = BoxRenderer.icons(r, keys.slice(i, i + some).map((k) => { const m = itemModel(k); return { boxes: m.boxes, view: framing(m) }; }), cell * 2, cols);
    strip.width = big.width;
    strip.height = big.height;
    s.putImageData(big, 0, 0);
    g.drawImage(strip, 0, (i / cols) * cell, big.width / 2, big.height / 2);
  }
  return { canvas, cell, cols, index };
}

/** Takes pictures of some more of them, each on a sheet of its own. */
export function photograph(r: THREE.WebGLRenderer, keys: readonly string[], cell: number): HTMLCanvasElement[] {
  const cols = Math.min(keys.length, 6), strip = document.createElement('canvas'), big = BoxRenderer.icons(r, keys.map((k) => { const m = itemModel(k); return { boxes: m.boxes, view: framing(m) }; }), cell * 2, cols);
  strip.width = big.width;
  strip.height = big.height;
  strip.getContext('2d')!.putImageData(big, 0, 0);
  return keys.map((_, i) => {
    const c = document.createElement('canvas'), g = c.getContext('2d')!;
    c.width = c.height = cell;
    g.imageSmoothingQuality = 'high';
    g.drawImage(strip, (i % cols) * cell * 2, Math.floor(i / cols) * cell * 2, cell * 2, cell * 2, 0, 0, cell, cell);
    return c;
  });
}
