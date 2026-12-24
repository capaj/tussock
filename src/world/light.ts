import { ABSORB, EMIT_COOL, IS_LEAF, OPAQUE, lightWarm } from './blocks.ts';

/** Padding around a chunk when it is lit and meshed: light and baked rays reach at most this far. */
export const PAD = 16;
export const PW = 32 + PAD * 2;

let queue = new Int32Array(1 << 20);

/**
 * Flood fills sky light and the two block light channels (warm fire, cool crystal) through a padded volume.
 * Layout is column major: index = (z * PW + x) * H + y.
 */
export function floodLight(blocks: Uint16Array, H: number, sky: Uint8Array, warm: Uint8Array, cool: Uint8Array) {
  const N = PW * PW * H;
  sky.fill(0, 0, N);
  warm.fill(0, 0, N);
  cool.fill(0, 0, N);
  const floor = new Int16Array(PW * PW); // lowest y that still sees the open sky at full strength
  let tail = 0;
  const wq: number[] = [], cq: number[] = [];
  for (let c = 0; c < PW * PW; c++) {
    const o = c * H;
    let l = 15, full = H;
    for (let y = H - 1; y >= 0; y--) {
      const v = blocks[o + y]!, id = v & 255;
      if (id !== 0) {
        if (OPAQUE[id] && !IS_LEAF[id]) l = 0;
        else if (ABSORB[id]) l = Math.max(0, l - ABSORB[id]!);
        const w = lightWarm(v);
        if (w) { warm[o + y] = w; wq.push(o + y); }
        if (EMIT_COOL[id]) { cool[o + y] = EMIT_COOL[id]!; cq.push(o + y); }
      }
      if (l === 15) full = y;
      sky[o + y] = l;
      if (l === 0 && y < full - 1 && !hasLightBelow(blocks, o, y)) break;
    }
    floor[c] = full;
  }
  // seed only cells that can actually light a darker neighbour
  for (let z = 0; z < PW; z++) for (let x = 0; x < PW; x++) {
    const c = z * PW + x, o = c * H;
    let hi = floor[c]!;
    if (x > 0) hi = Math.max(hi, floor[c - 1]!);
    if (x < PW - 1) hi = Math.max(hi, floor[c + 1]!);
    if (z > 0) hi = Math.max(hi, floor[c - PW]!);
    if (z < PW - 1) hi = Math.max(hi, floor[c + PW]!);
    hi = Math.min(H - 1, hi);
    for (let y = hi; y >= 0; y--) {
      if (sky[o + y]! > 1) { if (tail >= queue.length - 8) grow(); queue[tail++] = o + y; } else if (y < floor[c]!) break;
    }
  }
  spread(blocks, H, sky, tail);
  if (wq.length) { while (wq.length > queue.length - 8) grow(); queue.set(wq); spread(blocks, H, warm, wq.length); }
  if (cq.length) { while (cq.length > queue.length - 8) grow(); queue.set(cq); spread(blocks, H, cool, cq.length); }
}

/** The column scan may stop early in solid ground, but emitters below still have to be found. */
function hasLightBelow(blocks: Uint16Array, o: number, y: number) {
  for (let k = y; k >= 0; k--) { const v = blocks[o + k]!, id = v & 255; if (EMIT_COOL[id] || lightWarm(v)) return true; }
  return false;
}

function grow() {
  const q = new Int32Array(queue.length * 2);
  q.set(queue);
  queue = q;
}

function spread(blocks: Uint16Array, H: number, light: Uint8Array, tail: number) {
  const DX = H, DZ = H * PW, last = PW - 1;
  let head = 0;
  while (head < tail) {
    if (tail > queue.length - 8) {
      if (head > queue.length >> 1) { queue.copyWithin(0, head, tail); tail -= head; head = 0; } else grow();
    }
    const i = queue[head++]!, l = light[i]! - 1;
    if (l <= 0) continue;
    const c = (i / H) | 0, y = i - c * H, x = c & last, z = c >> 6;
    if (x > 0) tail = visit(blocks, light, i - DX, l, tail);
    if (x < last) tail = visit(blocks, light, i + DX, l, tail);
    if (z > 0) tail = visit(blocks, light, i - DZ, l, tail);
    if (z < last) tail = visit(blocks, light, i + DZ, l, tail);
    if (y > 0) tail = visit(blocks, light, i - 1, l, tail);
    if (y < H - 1) tail = visit(blocks, light, i + 1, l, tail);
  }
}

function visit(blocks: Uint16Array, light: Uint8Array, j: number, l: number, tail: number): number {
  if (light[j]! >= l) return tail;
  const id = blocks[j]! & 255;
  if (id !== 0) {
    if (OPAQUE[id] && !IS_LEAF[id]) return tail;
    l -= ABSORB[id]!;
    if (l <= 0 || light[j]! >= l) return tail;
  }
  light[j] = l;
  queue[tail++] = j;
  return tail;
}
