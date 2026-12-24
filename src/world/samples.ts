import { BRASS, FINISH, STEEL } from '../data/palette.ts';
import type { Cover } from './covers.ts';
import { Kit, METAL, PLASTER } from './joinery.ts';
import type { ModelBox } from './shapes.ts';

/** What paper, paint and tiles look like before they are on the wall: a roll, a pot, a stack. */
export function sampleOf(c: Cover): ModelBox[] {
  const k = new Kit(c.tint, c.tint), { tex, tint, glow } = c, look = glow ? { glow } : {};
  const stack = (y: number, x: number, z: number, high: number, turn = 0) => k.part(x, y, z, x + 13, y + high, z + 13, tex, tint, turn ? { frame: [Math.cos(turn), 0, Math.sin(turn), 0, 0, 1, 0, 0, -Math.sin(turn), 0, Math.cos(turn), 0] } : {});
  switch (c.kind) {
    case 'wallpaper': // some of it hangs down from the roll
      k.rod([1.4, 13.4, 7.4], [14.6, 13.4, 7.4], 2.3, tex, tint, 12, look);
      k.rod([1.1, 13.4, 7.4], [14.9, 13.4, 7.4], 0.8, PLASTER, 0, 8);
      k.part(1.5, 0.8, 9.3, 14.5, 13.6, 9.6, tex, tint, look);
      break;
    case 'paint':
      k.lathe(8, 8, [[0, 4.5], [0.5, 4.9], [0.9, 4.6], [8.3, 4.6], [8.8, 5], [9.3, 5]], METAL, STEEL, 14);
      k.lathe(8, 8, [[9.3, 4.5], [9.4, 4.4]], PLASTER, tint, 14);
      k.part(8.6, 4.6, 12.3, 10.2, 9.2, 13, PLASTER, tint, { soft: 5 }); k.part(6.9, 6.8, 12.4, 7.9, 9.2, 13, PLASTER, tint, { soft: 5 });
      k.wire([[3, 8.4, 8], [3.4, 12.4, 8], [6, 14.6, 8], [10, 14.6, 8], [12.6, 12.4, 8], [13, 8.4, 8]], 0.28, BRASS);
      break;
    case 'tiles': {
      const one = (x: number, y: number, z: number, i: number) => k.part(x, y, z, x + 6.2, y + 1.3, z + 6.2, PLASTER, c.style && i % 2 ? FINISH + 5 : tint, { soft: 1.5 });
      for (let y = 0; y < 3; y++) for (let i = 0; i < 4; i++) one(1.4 + (i & 1) * 6.7 + (y === 1 ? 0.3 : 0), y * 1.5, 1.4 + (i >> 1) * 6.7, i + (i >> 1) + y);
      k.group([1, 0, 0, 4.6, 0, 0.80, -0.60, 6.6, 0, 0.60, 0.80, 3.6], () => one(0, 0, 0, 0));
      break;
    }
    case 'panelling': k.panel(1.4, 0, 14.6, 16, 9, 2.1); break;
    case 'parquet': stack(0, 1.5, 1.5, 1.3); stack(1.35, 1.2, 1.9, 1.3); stack(2.7, 1.7, 1.4, 1.3); break;
    case 'marble': stack(0, 1.5, 1.5, 2.2); stack(2.3, 1.8, 1.1, 2.2); break;
  }
  return k.done();
}
/** A flat brush with a wooden handle, its bristles still wet. */
export function brushModel(): ModelBox[] {
  const k = new Kit(FINISH);
  k.board(7.1, -1, 7.4, 8.9, 6.4, 8.6, { soft: 5 });
  k.board(6.2, 5.8, 7.2, 9.8, 9.2, 8.8, { soft: 4 });
  k.metal(5.4, 9, 6.9, 10.6, 11.4, 9.1);
  k.part(5.6, 11.4, 7.1, 10.4, 14.4, 8.9, 'thatch', 0, { grain: 1 });
  k.part(5.7, 14.2, 7.2, 10.3, 16.4, 8.8, PLASTER, 0, { tint: 15, soft: 4 });
  return k.done();
}
