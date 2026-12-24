import { Rng } from './math.ts';

const G2 = new Float64Array(64);
for (let i = 0; i < 32; i++) {
  G2[i * 2] = Math.cos((i / 32) * Math.PI * 2 + 0.1);
  G2[i * 2 + 1] = Math.sin((i / 32) * Math.PI * 2 + 0.1);
}

/** Seeded gradient noise. All functions return values close to -1..1. */
export class Noise {
  private readonly p = new Uint8Array(512);
  /** Derivatives written by the last n2d call. */
  dx = 0;
  dy = 0;

  constructor(seed: number) {
    const r = new Rng(seed);
    const p = this.p;
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(r.next() * (i + 1));
      const t = p[i]!;
      p[i] = p[j]!;
      p[j] = t;
    }
    for (let i = 0; i < 256; i++) p[i + 256] = p[i]!;
  }

  n2(x: number, y: number): number {
    const p = this.p;
    const fx = Math.floor(x), fy = Math.floor(y);
    const X = fx & 255, Y = fy & 255;
    x -= fx;
    y -= fy;
    const a = p[X]! + Y, b = p[X + 1]! + Y;
    const g00 = (p[a]! & 31) * 2, g10 = (p[b]! & 31) * 2, g01 = (p[a + 1]! & 31) * 2, g11 = (p[b + 1]! & 31) * 2;
    const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10);
    const n00 = G2[g00]! * x + G2[g00 + 1]! * y;
    const n10 = G2[g10]! * (x - 1) + G2[g10 + 1]! * y;
    const n01 = G2[g01]! * x + G2[g01 + 1]! * (y - 1);
    const n11 = G2[g11]! * (x - 1) + G2[g11 + 1]! * (y - 1);
    const nx0 = n00 + u * (n10 - n00), nx1 = n01 + u * (n11 - n01);
    return (nx0 + v * (nx1 - nx0)) * 1.5;
  }

  /** n2 that also leaves the analytic gradient in dx, dy. */
  n2d(x: number, y: number): number {
    const p = this.p;
    const fx = Math.floor(x), fy = Math.floor(y);
    const X = fx & 255, Y = fy & 255;
    x -= fx;
    y -= fy;
    const a = p[X]! + Y, b = p[X + 1]! + Y;
    const g00 = (p[a]! & 31) * 2, g10 = (p[b]! & 31) * 2, g01 = (p[a + 1]! & 31) * 2, g11 = (p[b + 1]! & 31) * 2;
    const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10);
    const du = 30 * x * x * (x * (x - 2) + 1), dv = 30 * y * y * (y * (y - 2) + 1);
    const ax = G2[g00]!, ay = G2[g00 + 1]!, bx = G2[g10]!, by = G2[g10 + 1]!;
    const cx = G2[g01]!, cy = G2[g01 + 1]!, ex = G2[g11]!, ey = G2[g11 + 1]!;
    const va = ax * x + ay * y, vb = bx * (x - 1) + by * y, vc = cx * x + cy * (y - 1), vd = ex * (x - 1) + ey * (y - 1);
    const k = va - vb - vc + vd;
    this.dx = 1.5 * (ax + u * (bx - ax) + v * (cx - ax) + u * v * (ax - bx - cx + ex) + du * (v * k + vb - va));
    this.dy = 1.5 * (ay + u * (by - ay) + v * (cy - ay) + u * v * (ay - by - cy + ey) + dv * (u * k + vc - va));
    return 1.5 * (va + u * (vb - va) + v * (vc - va) + u * v * k);
  }

  n3(x: number, y: number, z: number): number {
    const p = this.p;
    const fx = Math.floor(x), fy = Math.floor(y), fz = Math.floor(z);
    const X = fx & 255, Y = fy & 255, Z = fz & 255;
    x -= fx;
    y -= fy;
    z -= fz;
    const u = x * x * x * (x * (x * 6 - 15) + 10), v = y * y * y * (y * (y * 6 - 15) + 10), w = z * z * z * (z * (z * 6 - 15) + 10);
    const A = p[X]! + Y, AA = p[A]! + Z, AB = p[A + 1]! + Z, B = p[X + 1]! + Y, BA = p[B]! + Z, BB = p[B + 1]! + Z;
    const x1 = x - 1, y1 = y - 1, z1 = z - 1;
    const a = grad3(p[AA]!, x, y, z), b = grad3(p[BA]!, x1, y, z), c = grad3(p[AB]!, x, y1, z), d = grad3(p[BB]!, x1, y1, z);
    const e = grad3(p[AA + 1]!, x, y, z1), f = grad3(p[BA + 1]!, x1, y, z1), g = grad3(p[AB + 1]!, x, y1, z1), h = grad3(p[BB + 1]!, x1, y1, z1);
    const ab = a + u * (b - a), cd = c + u * (d - c), ef = e + u * (f - e), gh = g + u * (h - g);
    const l = ab + v * (cd - ab), m = ef + v * (gh - ef);
    return l + w * (m - l);
  }

  fbm2(x: number, y: number, octaves: number, gain = 0.5): number {
    let s = 0, a = 1, t = 0;
    for (let i = 0; i < octaves; i++) {
      s += a * this.n2(x, y);
      t += a;
      a *= gain;
      const nx = x * 1.62 + y * 1.17 + 17.3;
      y = y * 1.62 - x * 1.17 + 5.1;
      x = nx;
    }
    return s / t;
  }
}

function grad3(h: number, x: number, y: number, z: number): number {
  switch (h & 15) {
    case 0: return x + y;
    case 1: return -x + y;
    case 2: return x - y;
    case 3: return -x - y;
    case 4: return x + z;
    case 5: return -x + z;
    case 6: return x - z;
    case 7: return -x - z;
    case 8: return y + z;
    case 9: return -y + z;
    case 10: return y - z;
    case 11: return -y - z;
    case 12: return y + x;
    case 13: return -y + z;
    case 14: return y - x;
    default: return -y - z;
  }
}
