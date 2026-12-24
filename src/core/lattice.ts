/** The lattice behind the smooth noise of the shaders: 256 x 256 bytes, the same everywhere. */
export const LATTICE = new Uint8Array(65536);
for (let i = 0, s = 0x2545f491; i < LATTICE.length; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; LATTICE[i] = s >>> 24; }

/** `vnoise` of the shaders, 0..1. */
export function vnoise(x: number, y: number): number {
  const X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), x0 = X & 255, x1 = (X + 1) & 255, y0 = (Y & 255) << 8, y1 = ((Y + 1) & 255) << 8;
  return (LATTICE[y0 | x0]! * (1 - u) * (1 - v) + LATTICE[y0 | x1]! * u * (1 - v) + LATTICE[y1 | x0]! * (1 - u) * v + LATTICE[y1 | x1]! * u * v) / 255;
}
/** How lush the grass is at a place, 0..1: `turfPatch` of the shaders. */
export const lush = (x: number, z: number) => { const X = x - Math.floor(x / 4096) * 4096, Z = z - Math.floor(z / 4096) * 4096; return vnoise(X * 0.055, Z * 0.055) * 0.45 + vnoise(X * 0.21 + 3.1, Z * 0.21 + 3.1) * 0.33 + vnoise(X * 0.9, Z * 0.9) * 0.22; };
