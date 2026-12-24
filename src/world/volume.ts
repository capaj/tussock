import { PAD, PW } from './light.ts';

export interface VolumeSource { blocks: Uint16Array; maxY: number }

/** Copies a chunk plus its 16 block border out of a 3x3 neighbourhood (row major, centre = 4). */
export function packVolume(around: VolumeSource[]): { blocks: Uint16Array; H: number } {
  let top = 0;
  for (const c of around) top = Math.max(top, c.maxY);
  const H = Math.min(256, (Math.ceil((top + 3) / 16) * 16));
  const out = new Uint16Array(PW * PW * H);
  for (let z = 0; z < PW; z++) {
    const gz = z - PAD + 32, nz = gz >> 5, lz = gz & 31;
    for (let x = 0; x < PW; x++) {
      const gx = x - PAD + 32, src = around[nz * 3 + (gx >> 5)]!.blocks, s = ((lz << 5) | (gx & 31)) << 8;
      out.set(src.subarray(s, s + H), (z * PW + x) * H);
    }
  }
  return { blocks: out, H };
}
