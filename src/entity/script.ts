import * as THREE from 'three';
import type { Stage } from '../game/stage.ts';
import { unX, unY, unZ } from '../game/places.ts';
import type { BoxRenderer } from '../render/boxes.ts';
import type { FrameInfo } from '../render/engine.ts';
import type { PartLight } from '../render/fur.ts';
import { itemModel, tone, type ItemBox } from '../render/models.ts';
import * as B from '../world/blocks.ts';
import { entityLight } from './body.ts';

/** The writing field of a sign in sixteenths of a block, and how finely letters are cut. */
const WIDE = 14.8, TALL = 7, LINES = 4, PX = 12, SEEN = 26;
const INK = tone('basalt', 0.022, 0.014, 0.009);
const mtx = new THREE.Matrix4(), t = new THREE.Matrix4();
const light: PartLight = { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 };

let pen: CanvasRenderingContext2D | null = null;
/** Turns a text into strokes: flat boxes lying on the plane z = 0, centred on x = 0, with the lower edge at y = 0. */
export function letters(text: string): ItemBox[] {
  const w = Math.round(WIDE * PX), h = Math.round((TALL / LINES) * PX), out: ItemBox[] = [];
  pen ??= Object.assign(document.createElement('canvas'), { width: w, height: h }).getContext('2d', { willReadFrequently: true });
  const c = pen!;
  text.split('\n').slice(0, LINES).forEach((line, row) => {
    if (!line.trim()) return;
    c.clearRect(0, 0, w, h);
    c.font = `600 ${h * 0.86}px Georgia, "Iowan Old Style", "Noto Serif", serif`;
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    c.fillText(line, w / 2, h * 0.74, w - 4);
    const px = c.getImageData(0, 0, w, h).data, done = new Uint8Array(w * h), on = (x: number, y: number) => x < w && y < h && !done[y * w + x] && px[(y * w + x) * 4 + 3]! > 110;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      if (!on(x, y)) continue;
      // the widest run first, then as far down as it stays that wide
      let x1 = x + 1, y1 = y + 1;
      while (on(x1, y)) x1++;
      for (let full = true; full;) { for (let i = x; i < x1 && full; i++) full = on(i, y1); if (full) y1++; }
      for (let j = y; j < y1; j++) done.fill(1, j * w + x, j * w + x1);
      const top = TALL - row * (TALL / LINES);
      out.push({ from: [x / PX - WIDE / 2, top - y1 / PX, -0.05], to: [x1 / PX - WIDE / 2, top - y / PX, 0.06], ...INK });
    }
  });
  return out;
}

/** What people have written on signs, and what roasts over campfires. */
export class Script {
  private readonly game: Stage;
  private readonly cut = new Map<string, ItemBox[]>();
  constructor(game: Stage) { this.game = game; }

  draw(f: FrameInfo, boxes: BoxRenderer) {
    const { sim, world, get } = this.game, far = (x: number, y: number, z: number, most: number) => Math.hypot(x - f.eye.x, y - f.eye.y, z - f.eye.z) > most || !world.loaded(x, z);
    for (const [k, text] of sim.signs) {
      const x = unX(k), y = unY(k), z = unZ(k);
      if (!text || far(x, y, z, SEEN)) continue;
      const v = get(x, y, z), s = v >> 8;
      if ((v & 255) !== B.SIGN) continue;
      let b = this.cut.get(text);
      if (!b) { if (this.cut.size > 300) this.cut.clear(); this.cut.set(text, (b = letters(text))); }
      const wall = (s & 16) !== 0;
      entityLight(world.lightAt(x, y, z), light);
      mtx.makeRotationY(wall ? (s & 3) * (Math.PI / 2) : (s & 15) * (Math.PI / 8)).setPosition(x + 0.5, y, z + 0.5);
      boxes.add(mtx.multiply(t.makeTranslation(0, (wall ? 4.9 : 8.3) / 16, (wall ? 1.6 - 8 : 0.8) / 16)), b, light, { shadow: false });
    }
    for (const [k, l] of sim.fires) {
      const x = unX(k), y = unY(k), z = unZ(k);
      if (far(x, y, z, 48) || (get(x, y, z) & 255) !== B.CAMPFIRE) continue;
      entityLight(world.lightAt(x, y + 1, z), light);
      l.forEach((r, i) => {
        const a = (i * Math.PI) / 2 + 0.5;
        mtx.makeRotationY(a).setPosition(x + 0.5 + Math.sin(a) * 0.3, y + 0.47, z + 0.5 + Math.cos(a) * 0.3);
        boxes.add(mtx.multiply(t.makeRotationX(-Math.PI / 2)).scale(new THREE.Vector3(0.36, 0.36, 0.36)).multiply(t.makeTranslation(-0.5, -0.5, -0.5)), itemModel(r.key).boxes, light);
      });
    }
  }
}
