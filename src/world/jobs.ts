import { generateChunk } from './gen/generate.ts';
import { Terrain, worldKind } from './gen/terrain.ts';
import { lightChunk } from './light.ts';
import { meshLod } from './lod.ts';
import { meshChunk, type DetailSet, type QuadMesh } from './mesher.ts';

export type Job =
  | { type: 'gen'; id: number; seed: number; flat?: boolean; helix?: boolean; cx: number; cz: number; /** Ruins that are not there, see `Terrain.without`. */ without?: readonly string[] }
  | { type: 'mesh' | 'light'; id: number; seed: number; cx: number; cz: number; H: number; blocks: Uint16Array; climate: Uint8Array; laid?: Int32Array | undefined }
  | { type: 'lod'; id: number; seed: number; flat?: boolean; helix?: boolean; x: number; z: number; size: number; without?: readonly string[] };

let terrain: Terrain | null = null;
const quadBuffers = (m: QuadMesh) => [m.pos.buffer, m.face.buffer, m.light.buffer, m.extra.buffer];
const detailBuffers = (d: DetailSet) => [d.data.buffer, d.tiles.buffer, d.span.buffer];
const lightBuffers = (r: { light: Uint8Array; cool: Uint8Array | null }) => (r.cool ? [r.light.buffer, r.cool.buffer] : [r.light.buffer]);

/** Does one piece of work; also returns which buffers may be handed over instead of copied, and the room that the blocks were in, for the next ones. */
export function work(j: Job): { r: unknown; transfer: ArrayBufferLike[]; room?: Uint16Array } {
  if (j.type === 'gen' || j.type === 'lod') {
    const kind = worldKind(j);
    if (!terrain || terrain.seed !== j.seed >>> 0 || terrain.kind !== kind) terrain = new Terrain(j.seed, kind);
  }
  if (j.type === 'gen') { terrain!.refuse(j.without); const r = generateChunk(terrain!, j.cx, j.cz); return { r, transfer: [r.blocks.buffer, r.biomes.buffer, r.climate.buffer] }; }
  if (j.type === 'light') { const r = lightChunk(j); return { r, room: j.blocks, transfer: [j.blocks.buffer, ...lightBuffers(r)] }; }
  if (j.type === 'mesh') { const r = meshChunk(j); return { r, room: j.blocks, transfer: [j.blocks.buffer, ...quadBuffers(r.solid), ...quadBuffers(r.fluid), ...detailBuffers(r.grass), ...detailBuffers(r.leaves), ...detailBuffers(r.plants), ...detailBuffers(r.sea), r.seaTop.buffer, r.emitters.buffer, ...lightBuffers(r)] }; }
  const { x, z, size, without } = j as Extract<Job, { type: 'lod' }>;
  terrain!.refuse(without);
  const r = meshLod(terrain!, x, z, size);
  return { r, transfer: [...quadBuffers(r.solid), ...quadBuffers(r.fluid)] };
}
