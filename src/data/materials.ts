import raw from './materials.json' with { type: 'json' };

export interface Material {
  name: string;
  /** Blocks covered by one repeat of the texture. */
  tile: number;
  /** 1 when every block shows its own random crop of the texture. */
  perBlock: number;
  /** Parallax depth in metres. */
  parallax: number;
  metal: number;
  /** Average linear albedo. */
  mean: number[];
  rough: number;
}

export const MATERIALS = raw as Material[];
const index = new Map(MATERIALS.map((m, i) => [m.name, i]));

/** Texture array layer of a material. */
export function mat(name: string): number {
  const i = index.get(name);
  if (i === undefined) throw new Error(`unknown material ${name}`);
  return i;
}
