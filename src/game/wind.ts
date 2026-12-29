import * as B from '../world/blocks.ts';
import { PIECE, read, write } from '../world/furniture.ts';

/**
 * What a gust makes of a block, as in the original: doors, hatches and gates swing, a lever is pulled, a button pressed, and candles go out. Whatever is of
 * iron or held by a signal stays as it is. null = nothing happens to it.
 */
export function blown(v: number): number | null {
  const id = v & 255, s = v >> 8, piece = PIECE[id];
  if (id === B.LEVER) return B.voxel(id, s ^ 8);
  if (id === B.STONE_BUTTON || id === B.WOOD_BUTTON) return s & 8 ? null : B.voxel(id, s | 8);
  if (B.hinged(id)) return B.LOCKED.has(id) || s & B.HELD ? null : B.voxel(id, s ^ 4);
  return piece?.key === 'candles' && read(piece, s).on ? B.voxel(id, write(piece, { on: false }, s)) : null;
}
