import { generateChunk } from './gen/generate.ts';
import { Terrain } from './gen/terrain.ts';
import { meshLod } from './lod.ts';
import { lightChunk, meshChunk, type DetailSet, type QuadMesh } from './mesher.ts';

export type Job =
  | { type: 'gen'; id: number; seed: number; bare: string; cx: number; cz: number }
  | { type: 'mesh' | 'light'; id: number; seed: number; bare: string; cx: number; cz: number; H: number; blocks: Uint16Array; climate: Uint8Array }
  | { type: 'lod'; id: number; seed: number; bare: string; x: number; z: number; size: number };

let terrain: Terrain | null = null;
const quadBuffers = (m: QuadMesh) => [m.pos.buffer, m.face.buffer, m.light.buffer, m.extra.buffer];
const detailBuffers = (d: DetailSet) => [d.data.buffer, d.tiles.buffer, d.span.buffer];
const lightBuffers = (r: { light: Uint8Array; cool: Uint8Array | null }) => (r.cool ? [r.light.buffer, r.cool.buffer] : [r.light.buffer]);

/** Does one piece of work; also returns which buffers may be handed over instead of copied. */
export function work(j: Job): { r: unknown; transfer: ArrayBufferLike[] } {
  if (!terrain || terrain.seed !== j.seed >>> 0 || terrain.bare !== j.bare) terrain = new Terrain(j.seed, j.bare);
  if (j.type === 'gen') { const r = generateChunk(terrain, j.cx, j.cz); return { r, transfer: [r.blocks.buffer, r.biomes.buffer, r.climate.buffer] }; }
  if (j.type === 'light') { const r = lightChunk(j); return { r, transfer: lightBuffers(r) }; }
  if (j.type === 'mesh') { const r = meshChunk(j); return { r, transfer: [...quadBuffers(r.solid), ...quadBuffers(r.fluid), ...detailBuffers(r.grass), ...detailBuffers(r.leaves), ...detailBuffers(r.plants), r.emitters.buffer, ...lightBuffers(r)] }; }
  const { x, z, size } = j as Extract<Job, { type: 'lod' }>, r = meshLod(terrain, x, z, size);
  return { r, transfer: [...quadBuffers(r.solid), ...quadBuffers(r.fluid)] };
}
