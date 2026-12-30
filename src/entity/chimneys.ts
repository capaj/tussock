import type { Effects } from '../render/effects.ts';
import type { FrameInfo } from '../render/engine.ts';
import { ruinsIn } from '../world/gen/ruins.ts';
import { flues } from '../world/gen/villages.ts';
import type { World } from '../world/world.ts';

/** So far away one still sees the smoke of a village, and so many of its chimneys at most smoke at a time: the closest ones. */
const FAR = 110, MOST = 16;
/** After how many seconds, or metres, one looks again which ones they are. */
const AGAIN = 2, STEP = 12;

/** The smoke over the villages. It belongs to the picture only: nobody but this screen knows about it. */
export class Chimneys {
  private readonly world: World;
  private readonly fx: Pick<Effects, 'plume'>;
  private list: { x: number; y: number; z: number; far: number }[] = [];
  private since = -1e9;
  private x = 0;
  private z = 0;
  constructor(world: World, fx: Pick<Effects, 'plume' | 'more'>) { this.world = world; this.fx = fx; fx.more.push((f, puff) => { if (puff) this.rise(f); }); }

  /** Ten times a second. */
  rise(f: Pick<FrameInfo, 'now' | 'eye'>) {
    const { x, z } = f.eye;
    if (Math.abs(f.now - this.since) > AGAIN || Math.hypot(x - this.x, z - this.z) > STEP) { this.since = f.now; this.x = x; this.z = z; this.look(x, f.eye.y, z); }
    for (const c of this.list) this.fx.plume(c.x + 0.5, c.y + 1.05, c.z + 0.5, Math.min(1, c.far / 60));
  }
  /** Those that still stand and draw: nobody has taken away their top or put a lid on it. */
  private look(x: number, y: number, z: number) {
    const { world } = this, { terrain } = world;
    this.list = [];
    if (!terrain) return;
    for (const q of ruinsIn(terrain, Math.floor(x - FAR), Math.floor(z - FAR), Math.floor(x + FAR), Math.floor(z + FAR), 'village')) for (const [a, b, c] of flues(q)) {
      const far = Math.hypot(a - x, b - y, c - z);
      if (far < FAR && world.get(a, b, c) & 255 && !(world.get(a, b + 1, c) & 255)) this.list.push({ x: a, y: b, z: c, far });
    }
    if (this.list.length > MOST) this.list = this.list.sort((a, b) => a.far - b.far).slice(0, MOST);
  }
}
