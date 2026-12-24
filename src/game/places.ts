/** Packs a voxel position into one safe integer. */
export const pos = (x: number, y: number, z: number) => ((x + 1048576) * 2097152 + (z + 1048576)) * 256 + y;
export const unY = (k: number) => k % 256, unZ = (k: number) => (Math.floor(k / 256) % 2097152) - 1048576, unX = (k: number) => Math.floor(k / 536870912) - 1048576;

/** Facing 0 = +z, 1 = +x, 2 = -z, 3 = -x. */
export const FACING = [[0, 1], [1, 0], [0, -1], [-1, 0]] as const;
/** The six sides in the order of the mesher: +x -x +y -y +z -z. A side and its opposite differ in the last bit. */
export const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]] as const;
/** From a facing to the side it looks to, and back. */
export const SIDE_OF = [4, 0, 5, 1] as const, FACING_OF = [1, 3, 0, 0, 0, 2] as const;

const WINDS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
/** In words, which way that is. North is where z gets smaller. */
export const whither = (dx: number, dz: number) => WINDS[Math.round(((Math.atan2(dx, -dz) / (Math.PI * 2)) * 8 + 8)) % 8]!;
