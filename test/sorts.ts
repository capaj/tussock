import { ITEMS } from '../src/game/items.ts';
import { COVERS } from '../src/world/covers.ts';
import { PIECE, read } from '../src/world/furniture.ts';

/** One item of every sort: furniture and coverings are built the same way in every wood and every colour. */
export const SORTS = [...new Map([...ITEMS].map(([k, { voxel = 0, cover = 0 }]) => {
  const p = PIECE[voxel & 255], c = COVERS[cover];
  return [p ? `${p.key} ${read(p, voxel >> 8).style}` : c ? `${c.kind} ${c.style}` : k, k] as const;
})).values()];
