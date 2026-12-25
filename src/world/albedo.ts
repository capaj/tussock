import { MATERIALS } from '../data/materials.ts';
import * as B from './blocks.ts';

/** Linear albedo per block, split into the top face and the rest. */
export const ALBEDO = new Float32Array(256 * 6);
for (const b of B.BLOCKS) {
  const top = MATERIALS[b.tex[2]!]!.mean, side = MATERIALS[b.tex[0]!]!.mean;
  const turf = b.id === B.TURF || b.id === B.TALLGRASS;
  for (let k = 0; k < 3; k++) {
    ALBEDO[b.id * 6 + k] = turf ? [0.105, 0.14, 0.045][k]! : top[k]!;
    ALBEDO[b.id * 6 + 3 + k] = b.id === B.WOOL ? 0.5 : side[k]!;
    b.mean[k] = turf ? [0.12, 0.18, 0.035][k]! : top[k]!;
  }
}
