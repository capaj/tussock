import { PAD, PW } from './light.ts';

/** A chunk, as far as it matters here. */
export interface VolumeSource { readonly maxY: number; run(column: number, H: number, out: Uint16Array, to: number): void }

/** Copies a chunk plus its 16 block border out of a 3x3 neighbourhood (row major, centre = 4), to `spare` if there is one with enough room. */
export function packVolume(around: readonly VolumeSource[], spare?: Uint16Array): { blocks: Uint16Array; H: number } {
  let top = 0;
  for (const c of around) top = Math.max(top, c.maxY);
  const H = Math.min(256, (Math.ceil((top + 3) / 16) * 16));
  const need = PW * PW * H, out = spare && spare.length >= need ? spare : new Uint16Array(need);
  for (let z = 0; z < PW; z++) {
    const gz = z - PAD + 32, nz = gz >> 5, lz = gz & 31;
    for (let x = 0; x < PW; x++) { const gx = x - PAD + 32; around[nz * 3 + (gx >> 5)]!.run((lz << 5) | (gx & 31), H, out, (z * PW + x) * H); }
  }
  return { blocks: out, H };
}
