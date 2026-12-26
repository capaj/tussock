import { Rng, hash3 } from '../../core/math.ts';
import * as B from '../blocks.ts';
import { ID as PIECE } from '../furniture.ts';
import { END, HUB, OUTER } from '../realms.ts';
import { island } from './end.ts';
import type { Hand, Ruin } from './ruins.ts';
import type { Terrain } from './terrain.ts';
import { LEAVE, Works } from './works.ts';

/**
 * The cities of the End: a house on the ground, a tower on top of it, and from there bridges to further houses with towers of their own, high above
 * nothing at all. Now and then a ship lies at anchor in front of one of the bridges. How they grow is the way of the original.
 * Everything is measured in storeys of four blocks: the floor of one is its lowest layer, so that towers, houses and bridges always meet.
 */
export const SPIRES = 320;
/** How far a city may reach from its middle, how high up, and how many buildings in a row lead to the last one. */
export const SPRAWL = 124;
const CEILING = 238, DEPTH = 8, H = 4;
/** Half the width of a tower, of the room on top of it, of a stout tower, and of the hall on top of that. The storeys of a house grow from five on. */
const SHAFT = 3, CROWN = 4, STOUT = 6, HALL = 8, HOUSE = 5;
const DX = [0, 1, 0, -1] as const, DZ = [1, 0, -1, 0] as const;

type Box = readonly [a0: number, k0: number, b0: number, a1: number, k1: number, b1: number];
interface At { a: number; b: number; /** The lowest layer. */ k: number; /** Which way one looks who arrives there. */ d: number }
export type Part =
  | ({ kind: 'house'; storeys: number; /** Where its tower is, to the right and ahead of its middle. */ tower: readonly [number, number] | null; first: boolean } & At)
  | ({ kind: 'tower'; storeys: number; /** For every storey the sides on which one can walk out, as bits. */ doors: number[]; crown: boolean } & At)
  | ({ kind: 'stout'; storeys: number; doors: number[] } & At)
  | ({ kind: 'bridge'; /** Piece by piece: 0 level, 1 steep, 2 gentle. */ way: number[] } & At)
  | ({ kind: 'ship' } & At);
export interface City { f: number; parts: { part: Part; box: Box }[] }

const around = (a: number, b: number, half: number, k0: number, k1: number): Box => [a - half, k0, b - half, a + half, k1, b + half];
const meet = (p: Box, q: Box) => p[0] <= q[3] && q[0] <= p[3] && p[1] <= q[4] && q[1] <= p[4] && p[2] <= q[5] && q[2] <= p[5];

/** Draws up a whole city. `y`: the height of its lowest floor. */
function draw(r: Rng, y: number): City['parts'] {
  const parts: City['parts'] = [];
  let ship = false;
  const add = (part: Part, box: Box) => { parts.push({ part, box }); };
  /** Is there room for everything that has been added since? If not, it goes again. */
  const fits = (since: number): boolean => {
    for (let i = since; i < parts.length; i++) {
      const b = parts[i]!.box;
      if (b[0] < -SPRAWL || b[2] < -SPRAWL || b[3] > SPRAWL || b[5] > SPRAWL || b[4] + y > CEILING || (since && b[1] + y < 8)) { parts.length = since; return false; }
      for (let j = 0; j < since; j++) if (meet(b, parts[j]!.box)) { parts.length = since; return false; }
    }
    return true;
  };
  /** A tower that begins in the top storey of a house. Its bridges and whatever is on top of it follow as long as there is room. */
  const tower = (a: number, b: number, k: number, depth: number, since: number): boolean => {
    const storeys = 4 + r.int(0, 2), doors = [r.int(1, 14), r.int(1, 15), ...Array<number>(storeys - 2).fill(0)];
    let at = r.int(0, 2) === 0 ? 2 : 0;
    for (let s = 3; s < storeys; s++) if (r.chance(0.5)) at = s;
    const stout = !at && depth < 7, top = k + storeys * H, part: Part = { kind: 'tower', a, b, k, d: 0, storeys, doors, crown: !stout };
    add(part, around(a, b, SHAFT, k, top - 1));
    if (!stout) { add({ ...part, storeys: -1 }, around(a, b, CROWN, top, top + 2 * H + 1)); } // only keeps the place free
    if (!fits(since)) return false;
    if (stout) return heavy(a, b, top, depth + 1) || crowned(part, a, b, top);
    if (at) for (let d = 0; d < 4; d++) if (r.chance(0.5) && bridge(a + DX[d]! * (SHAFT + 1), b + DZ[d]! * (SHAFT + 1), k + at * H, d, depth + 1)) doors[at]! |= 1 << d;
    return true;
  };
  /** Where there is no room for more there is always some for a small room. */
  const crowned = (part: Extract<Part, { kind: 'tower' }>, a: number, b: number, top: number): boolean => { part.crown = true; add({ ...part, storeys: -1 }, around(a, b, CROWN, top, top + 2 * H + 1)); return true; };
  const heavy = (a: number, b: number, k: number, depth: number): boolean => {
    const more = r.int(0, 2) ? (r.int(0, 2) ? 2 : 1) : 0, storeys = 3 + more * 2, doors = Array<number>(storeys).fill(0), since = parts.length, top = k + storeys * H;
    const part: Part = { kind: 'stout', a, b, k, d: 0, storeys, doors };
    add(part, around(a, b, STOUT, k, top - 1));
    add({ ...part, storeys: -1 }, around(a, b, HALL, top, top + 2 * H + 1));
    if (!fits(since)) return false;
    for (let m = 1; m <= more; m++) for (let d = 0; d < 4; d++) if (r.chance(0.5) && bridge(a + DX[d]! * (STOUT + 1), b + DZ[d]! * (STOUT + 1), k + m * 2 * H, d, depth + 1)) doors[m * 2]! |= 1 << d;
    return true;
  };
  const bridge = (a: number, b: number, k: number, d: number, depth: number): boolean => {
    if (depth > DEPTH) return false;
    const since = parts.length, way = [0], n = 1 + r.int(0, 3);
    for (let i = 0; i < n; i++) way.push(r.chance(0.5) ? 0 : r.int(1, 2));
    let long = 0, up = 0;
    for (const w of way) { const l = w === 2 ? 8 : 4; add({ kind: 'bridge', a: a + DX[d]! * long, b: b + DZ[d]! * long, k: k + up, d, way: [w] }, span(a, b, k + up, d, long, l, w)); long += l; if (w) up += H; }
    const on = (ahead: number, right = 0): [number, number] => [a + DX[d]! * ahead + DX[(d + 1) & 3]! * right, b + DZ[d]! * ahead + DZ[(d + 1) & 3]! * right];
    if (!ship && r.int(0, 9 - depth) === 0) {
      const [A, C] = on(long + 32 + r.int(0, 9), r.int(-4, 4)), l = span(A, C, k + up, d, 0, 29, 0, 6);
      add({ kind: 'ship', a: A, b: C, k: k + up, d }, [l[0], k + up, l[2], l[3], k + up + 25, l[5]]);
      if (fits(since)) { ship = true; return true; }
      return false;
    }
    if (depth + 1 > DEPTH) { parts.length = since; return false; }
    const [A, C] = on(long + HOUSE), storeys = r.int(1, 3), offset = storeys > 1 ? ([storeys === 2 ? 1 : r.int(0, 1) * 2 - 1, r.int(-1, 1)] as const) : null, top = k + up + storeys * H;
    add({ kind: 'house', a: A, b: C, k: k + up, d, storeys, tower: offset, first: false }, around(A, C, HOUSE + storeys, k + up - 3, top + 2));
    if (!offset) return fits(since);
    const [ta, tb] = on(long + HOUSE + offset[1], offset[0]);
    return tower(ta, tb, top - H, depth + 1, since);
  };
  const span = (a: number, b: number, k: number, d: number, from: number, long: number, w: number, half = 2): Box => {
    const a0 = a + DX[d]! * from, b0 = b + DZ[d]! * from, a1 = a0 + DX[d]! * (long - 1), b1 = b0 + DZ[d]! * (long - 1), x = DZ[d] ? half : 0, z = DX[d] ? half : 0;
    return [Math.min(a0, a1) - x, k - 1, Math.min(b0, b1) - z, Math.max(a0, a1) + x, k + (w ? H : 0) + 3, Math.max(b0, b1) + z];
  };
  const offset = [r.int(0, 1) * 2 - 1, r.int(-1, 1)] as const;
  add({ kind: 'house', a: 0, b: 0, k: 0, d: 0, storeys: 3, tower: offset, first: true }, around(0, 0, HALL, 0, 3 * H + 2));
  // the first tower belongs to this house, whatever else there is
  tower(offset[0], offset[1], 2 * H, 1, 0);
  return parts;
}

/** `i`, `j`: the square of the map. Not every one has an island that is large and even enough. */
export function spireAt(t: Terrain, i: number, j: number, key: string): Ruin | null {
  const seed = hash3(i, 750, j, t.seed), r = new Rng(seed);
  for (let tries = 0; tries < 14; tries++) {
    const x = HUB[END] + i * SPIRES + r.int(0, 88) + r.int(0, 88), z = j * SPIRES + r.int(0, 88) + r.int(0, 88), f = r.int(0, 3);
    if (Math.hypot(x - HUB[END], z) < OUTER + 90) continue;
    let low = Infinity, high = 0;
    for (let b = -8; b <= 8 && low > 0; b += 4) for (let a = -8; a <= 8; a += 4) { const q = island(t, x + a, z + b); if (q.top - q.bottom < 4) { low = 0; break; } low = Math.min(low, q.top); high = Math.max(high, q.top); }
    if (low < 54 || high - low > 4) continue;
    const y = high - 1, parts = draw(new Rng(hash3(i, 751, j, t.seed)), y);
    let reach = 0, top = 0;
    for (const { box: q } of parts) { reach = Math.max(reach, -q[0], -q[2], q[3], q[5]); top = Math.max(top, q[4]); }
    return { kind: 'spire', key, seed, x, y, z, x0: x - reach, y0: y - 12, z0: z - reach, x1: x + reach, y1: y + top, z1: z + reach, plan: { f, parts } satisfies City };
  }
  return null;
}

/** The outlines of a city, for whoever sees it from far away: corners of boxes, in the world. */
export function outline(q: Ruin): Box[] {
  const { f, parts } = q.plan as City, w = new Works(null as never, q.x, q.y, q.z, f), out: Box[] = [];
  const box = (v: Works, a0: number, k0: number, b0: number, a1: number, k1: number, b1: number) => { const x = [v.X(a0, b0), v.X(a1, b1)] as const, z = [v.Z(a0, b0), v.Z(a1, b1)] as const; out.push([Math.min(...x), v.y + k0, Math.min(...z), Math.max(...x) + 1, v.y + k1 + 1, Math.max(...z) + 1]); };
  for (const { part: p, box: b } of parts) {
    if (p.kind === 'ship') { const v = new Works(null as never, w.X(p.a, p.b), q.y + p.k, w.Z(p.a, p.b), (p.d + f) & 3); box(v, -4, 2, 3, 4, 8, 28); box(v, -4, 9, 18, 4, 13, 28); box(v, 0, 9, 10, 0, 23, 10); } else if (p.kind === 'bridge') box(w, b[0], b[1] + (p.way[0] ? 2 : 0), b[2], b[3], b[4] - 3, b[5]); else box(w, b[0], b[1], b[2], b[3], b[4] - (p.kind === 'house' || p.storeys < 0 ? 2 : 0), b[5]);
  }
  return out;
}

const alias = (key: string) => B.ALIASES.get(key)!;
const PURPUR = alias('purpur'), PILLAR = alias('purpur_pillar'), BRICKS = alias('end_bricks'), PANE = alias('glass_magenta'), SLAB = B.cut('purpur', 'slab'), STEP = B.cut('purpur', 'stairs'), RAIL = B.cut('end_brick', 'wall');
/** Rods that stand on something, hang under it, or stick out of it to one side of the world. */
const ROD = B.voxel(B.GLOWCRYSTAL, 3), HANGS = B.voxel(B.GLOWCRYSTAL, 4), OUT = [5, 1, 6, 2] as const;
/** The way up around the middle of a tower, eight half steps to a storey. */
const LOOP = [[-1, 1], [0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0]] as const;
const { max, min, abs } = Math;

export function buildSpire(t: Terrain, q: Ruin, o: Hand) {
  const { f, parts } = q.plan as City, w = new Works(o, q.x, q.y, q.z, f);
  /** Around a place of the city, turned to where one arrives from. */
  const at = (p: At) => new Works(o, w.X(p.a, p.b), q.y + p.k, w.Z(p.a, p.b), (p.d + f) & 3);
  for (const { part, box } of parts) {
    const A = w.X(box[0], box[2]), C = w.Z(box[0], box[2]), E = w.X(box[3], box[5]), G = w.Z(box[3], box[5]);
    if (!o.near(min(A, E) - 4, min(C, G) - 4, max(A, E) + 4, max(C, G) + 4)) continue;
    switch (part.kind) {
      case 'house': house(t, q, at(part), part); break;
      case 'tower': if (part.storeys > 0) shaft(at(part), part); break;
      case 'stout': if (part.storeys > 0) stout(at(part), part); break;
      case 'bridge': bridge(at(part), part.way[0]!); break;
      case 'ship': ship(at(part)); break;
    }
  }
}

/** One storey: its floor, four walls with pillars at the corners, and windows where `window` says so. */
function storey(w: Works, k: number, h: number, window: (along: number, up: number) => boolean) {
  w.box(-h, k, -h, h, k + H - 1, h, (a, y, b) => {
    const A = abs(a), C = abs(b), up = y - k, far = max(A, C);
    if (!up) return far === h || (A + C) % 5 === 0 ? PURPUR : BRICKS;
    if (far < h) return B.AIR;
    if (A === C) return PILLAR;
    const along = A === h ? b : a;
    return window(along, up) ? PANE : up === H - 1 ? PURPUR : BRICKS;
  });
}
/** What is on top of a building: a floor, a parapet with gaps, and a rod on every corner. */
function roof(w: Works, k: number, h: number, tall = 1) {
  w.box(-h, k, -h, h, k + 1 + tall, h, (a, y, b) => {
    const A = abs(a), C = abs(b), up = y - k, far = max(A, C);
    if (!up) return far === h || (A + C) % 5 === 0 ? PURPUR : BRICKS;
    if (A === h && C === h) return up <= tall ? PILLAR : ROD;
    return far === h && up === 1 && (A === h ? C : A) % 2 === (h & 1) ? RAIL : up === 1 || far === h ? B.AIR : LEAVE;
  });
}

function house(t: Terrain, q: Ruin, w: Works, p: Extract<Part, { kind: 'house' }>) {
  const top = p.storeys * H;
  if (p.first) { // down to the rock, and steps in front of the door
    w.box(-HOUSE, -12, -HOUSE, HOUSE, -1, HOUSE, (a, k, b) => (q.y + k >= island(t, w.X(a, b), w.Z(a, b)).top || max(abs(a), abs(b)) === HOUSE ? BRICKS : LEAVE));
    for (let s = 1; s < 5; s++) for (let a = -2; a <= 2; a++) {
      const ground = island(t, w.X(a, -HOUSE - s), w.Z(a, -HOUSE - s)).top - q.y, k = 1 - s;
      for (let y = max(ground, k + 1); y < 4; y++) w.put(a, y, -HOUSE - s, B.AIR);
      if (ground <= k) { for (let y = ground; y < k; y++) w.put(a, y, -HOUSE - s, BRICKS); w.put(a, k, -HOUSE - s, STEP | (w.face(2) << 8)); }
    }
  } else for (let s = 1; s < 4; s++) { const h = HOUSE - 1 - s; w.box(-h, -s, -h, h, -s, h, (a, _k, b) => (max(abs(a), abs(b)) === h ? PURPUR : BRICKS)); } // hangs in the air
  if (!p.first) w.put(0, -4, 0, HANGS);
  for (let s = 0; s < p.storeys; s++) storey(w, s * H, HOUSE + s, s ? (along, up) => up < 3 && abs(along) % 4 !== 0 && abs(along) < HOUSE + s - 1 : (along, up) => up === 2 && abs(along) === 3);
  roof(w, top, HOUSE + p.storeys);
  for (let s = 1; s < p.storeys; s++) if (s === 1) w.flight(-4, 1, -2, 0, H, 2, STEP, PURPUR, 3); else w.flight(5, H + 1, 1, 2, H, 1, STEP, PURPUR, 3);
  for (let s = 0; s < p.storeys; s++) { const h = HOUSE + s - 1; for (const [a, b] of [[h, h], [-h, -h], [h, -h], [-h, h]] as const) if (((a + b) & 2) === 0 || s === 0) w.put(a, s * H + 3, b, HANGS); }
  w.box(-1, 1, -HOUSE, 1, 3, -HOUSE, B.AIR);
  for (const a of [-2, 2]) if (p.first) { w.put(a, 1, -HOUSE - 1, PILLAR); w.put(a, 2, -HOUSE - 1, PILLAR); w.put(a, 3, -HOUSE - 1, ROD); }
  if (p.first) { w.mark('limpet', 3, 1, 3); w.mark('limpet', 3, 1, -3); }
  if (p.storeys > 1) w.mark('limpet', -4, H + 1, 4);
  if (p.storeys > 2) { w.mark('limpet', -5, 2 * H + 1, 5); w.mark('limpet', -5, 2 * H + 1, -5); w.chest(6, 2 * H + 1, 4, 3, 'spire'); w.put(6, 2 * H + 1, -4, B.ALIASES.get('ender_chest')! | (w.face(3) << 8)); }
  if (p.storeys === 1) w.mark('limpet', 0, 1, 2);
}

/** Half steps that wind up around a pillar from one floor to another. */
function winding(w: Works, k: number, storeys: number) {
  for (let y = 0; y <= storeys * H; y++) w.put(0, k + y, 0, y % H === 3 ? ROD : PILLAR);
  for (let n = 0; n < storeys * 8; n++) { const [a, b] = LOOP[n & 7]!, y = k + 1 + (n >> 1); w.put(a, y, b, SLAB | ((n & 1) << 8)); for (let up = 1; up < 4; up++) if (y + up <= k + storeys * H) w.put(a, y + up, b, B.AIR); }
}

function shaft(w: Works, p: Extract<Part, { kind: 'tower' }>) {
  const top = p.storeys * H;
  for (let s = 0; s < p.storeys; s++) {
    const k = s * H;
    w.box(-SHAFT, k, -SHAFT, SHAFT, k + H - 1, SHAFT, (a, y, b) => {
      const A = abs(a), C = abs(b), up = y - k, far = max(A, C);
      if (far < SHAFT) return up || (far < 2 && s) ? B.AIR : PURPUR;
      if (A === C) return PILLAR;
      return !up ? PURPUR : (A === SHAFT ? C : A) === 0 && up < 3 && s > 1 ? PANE : (s & 1 ? A + C + up : A + C) % 5 === 4 ? PURPUR : BRICKS;
    });
  }
  winding(w, 0, p.storeys);
  p.doors.forEach((doors, s) => { for (let d = 0; d < 4; d++) if (doors & (1 << d)) for (let i = -1; i <= 1; i++) for (let up = 1; up < 4; up++) w.put(DX[d]! * SHAFT + DZ[d]! * i, s * H + up, DZ[d]! * SHAFT + DX[d]! * i, B.AIR); });
  if (!p.crown) return;
  // a bright room at the top
  w.box(-CROWN, top, -CROWN, CROWN, top + H - 1, CROWN, (a, y, b) => {
    const A = abs(a), C = abs(b), up = y - top, far = max(A, C);
    if (far < 2) return up ? B.AIR : LEAVE;
    if (!up) return far === CROWN ? PURPUR : BRICKS;
    return far < CROWN ? B.AIR : A === C ? PILLAR : up < 3 && (A === CROWN ? C : A) !== 0 ? PANE : PURPUR;
  });
  w.put(0, top + 1, 0, ROD);
  roof(w, top + H, CROWN);
  for (let y = 1; y < 4; y++) w.put(0, top + H + y, 0, PILLAR);
  w.put(0, top + H + 4, 0, ROD);
  for (let d = 0; d < 4; d++) w.put(DX[d]!, top + H + 3, DZ[d]!, B.voxel(B.GLOWCRYSTAL, OUT[w.face(d)]!));
  w.mark('limpet', 2, top + 1, 2);
}

function stout(w: Works, p: Extract<Part, { kind: 'stout' }>) {
  const top = p.storeys * H, g = STOUT;
  for (let s = 0; s < p.storeys; s++) {
    const k = s * H, h = s ? g : g - 1;
    w.box(-h, k, -h, h, k + H - 1, h, (a, y, b) => {
      const A = abs(a), C = abs(b), up = y - k, far = max(A, C), along = A === h ? C : A;
      if (far < h) return up ? (s && up === 1 && far === 3 ? RAIL : B.AIR) : far < 3 && s ? B.AIR : far < 2 ? LEAVE : BRICKS; // galleries around one tall hall
      if (A === C) return PILLAR;
      return !up ? PURPUR : along === 3 ? PILLAR : up < 3 && along < 3 && s % 2 === 1 ? PANE : BRICKS;
    });
  }
  for (let s = 0; s < p.storeys; s++) {
    const k = s * H, side = s & 1 ? 1 : -1, h = s ? g - 1 : g - 2;
    if (s) w.flight(side * h, k + 1, side * -2, s & 1 ? 2 : 0, H, 1, STEP, PURPUR, 3); else w.flight(-h, 1, 0, 0, H, 1, STEP, PURPUR, 3);
    for (const e of [-1, 1]) { w.put(e * 4, k + 3, e * 4, HANGS); if (s) w.put(e * -3, k + 2, e * 3, ROD); }
    if (s) for (const e of [-1, 1]) if (s < 5 || e > 0) w.mark('limpet', e * (s & 1 ? 4 : -4), k + 1, e * 4);
  }
  p.doors.forEach((doors, s) => { for (let d = 0; d < 4; d++) if (doors & (1 << d)) for (let i = -1; i <= 1; i++) for (let up = 1; up < 4; up++) w.put(DX[d]! * g + DZ[d]! * i, s * H + up, DZ[d]! * g + DX[d]! * i, B.AIR); });
  w.put(0, 1, 0, ROD);
  // the hall at the top
  storey(w, top, HALL, (along, up) => up < 3 && abs(along) % 4 !== 0 && abs(along) < HALL - 1);
  for (let i = 0; i < H; i++) w.put(1 - g, top, 2 + i, i === H - 1 ? STEP | (w.face(2) << 8) : B.AIR); // the last flight comes up here
  for (const a of [-4, 4]) for (const b of [-4, 4]) { w.box(a, top + 1, b, a, top + 3, b, PILLAR); w.put(a, top + 3, b - Math.sign(b), HANGS); }
  roof(w, top + H, HALL, 2);
  for (let y = 1; y < 5; y++) w.put(0, top + H + y, 0, y < 4 ? PILLAR : ROD);
  w.put(1, top + 1, HALL - 1, B.ALIASES.get('ender_chest')! | (w.face(2) << 8));
  w.chest(-1, top + 1, HALL - 1, 2, 'spire'); w.chest(1, top + 1, -HALL + 1, 0, 'spire');
}

function bridge(w: Works, way: number) {
  const long = way === 2 ? 8 : 4;
  for (let i = 0; i < long; i++) {
    /** How far up the floor is here, in halves. */
    const up = way === 2 ? i + 1 : way ? i * 2 + 2 : 0, k = way === 2 ? (up + 1) >> 1 : way ? i + 1 : 0, post = i % 4 === 1;
    for (let a = -2; a <= 2; a++) {
      const side = abs(a) === 2;
      if (side) { w.put(a, k, i, PURPUR); if (way) w.put(a, k - 1, i, PURPUR); w.put(a, k + 1, i, post ? PILLAR : RAIL); if (post) w.put(a, k + 2, i, ROD); } else {
        w.put(a, k, i, way === 2 ? SLAB | ((i & 1) << 8) : way ? STEP | (w.face(2) << 8) : a ? BRICKS : PURPUR);
        if (way) w.put(a, k - 1, i, PURPUR);
        for (let y = k + 1; y < k + 4; y++) w.put(a, y, i, B.AIR);
      }
    }
    if (post || i % 4 === 2) for (let a = -1; a <= 1; a++) w.put(a, k - (way ? 2 : 1), i, a ? SLAB | 256 : PURPUR); // what carries it
  }
}

/** Half the width of a ship at a height, and so far from its bow. */
const hull = (b: number, k: number): number => {
  const far = b < 0 || b > 28 ? -1 : b < 7 ? (b * 5) / 6 : b > 25 ? 4.4 : 5, low = [0.2, 0.45, 0.62, 0.75, 0.85, 0.93, 1][k] ?? 1;
  return k < 0 || b < (6 - k) * 0.9 || (b > 26 && k < 2) ? -1 : Math.round(far * low);
};
/** A ship without water: a hull with a deck and a mast, a cabin with a brewing stand, and below that the room with the wings. */
function ship(w: Works) {
  const DECK = 8, HOLD = 3;
  w.box(-5, 0, 0, 5, DECK, 28, (a, k, b) => {
    const A = abs(a), h = hull(b, k);
    if (A > h) return LEAVE;
    const shell = A === h || k === DECK || A > hull(b, k - 1) || A > hull(b - 1, k) || A > hull(b + 1, k);
    return shell ? (k === DECK && A < h ? BRICKS : k === DECK || k === DECK - 3 || k < 2 ? PURPUR : BRICKS) : b > 17 && k === HOLD ? B.OBSIDIAN : b === 17 ? PURPUR : B.AIR;
  });
  // a rail around the deck, and the bow
  for (let b = 1; b < 18; b++) for (const s of [-1, 1]) { const h = hull(b, DECK), n = hull(b + 1, DECK); for (let a = h; a <= max(h, n); a++) w.put(s * a, DECK + 1, b, b % 5 === 3 ? PILLAR : RAIL); if (b % 5 === 3) w.put(s * h, DECK + 2, b, ROD); }
  for (let k = DECK - 2; k <= DECK + 2; k++) w.put(0, k, 0, PILLAR);
  w.put(0, DECK + 1, -1, PURPUR); w.put(0, DECK + 1, -2, B.voxel(B.GLOWCRYSTAL, 12 | w.face(2)));
  // the cabin at the stern
  w.box(-5, DECK + 1, 18, 5, DECK + 6, 28, (a, k, b) => {
    const A = abs(a), h = hull(b, DECK), up = k - DECK, edge = A === h || b === 18 || b === 28;
    if (A > h) return LEAVE;
    if (up === 5) return PURPUR;
    if (up === 6) return edge ? ((a + b) & 1 ? RAIL : B.AIR) : B.AIR;
    if (!edge) return B.AIR;
    if (b === 18 && A < 2 && up < 4) return B.AIR;
    return (A === h && (b === 18 || b === 28)) || up === 4 ? PILLAR : b !== 18 && up > 1 && up < 4 && (A === h ? b % 4 !== 2 : A % 3 !== 0) ? PANE : PURPUR;
  });
  w.put(-3, DECK + 1, 26, PURPUR); w.put(-3, DECK + 2, 26, B.voxel(B.STILL, 0)); w.mark('brew', -3, DECK + 2, 26);
  for (const a of [-3, 3]) w.put(a, DECK + 4, 23, HANGS);
  // down into the hold, where the wings are
  w.box(-1, DECK, 19, 0, DECK, 23, B.AIR);
  w.flight(0, HOLD + 1, 23, 2, 5, 2, STEP, PURPUR, 3);
  w.box(-1, HOLD + 1, 24, 1, HOLD + 3, 24, B.AIR);
  w.put(0, HOLD + 2, 27, B.voxel(PIECE.display_frame!, w.face(2) | (3 << 2))); w.mark('wings', 0, HOLD + 2, 27);
  w.chest(-2, HOLD + 1, 26, 1, 'spire'); w.chest(2, HOLD + 1, 26, 3, 'spire');
  for (const a of [-3, 3]) w.put(a, DECK - 1, 25, HANGS);
  w.mark('limpet', 2, HOLD + 1, 23);
  // the mast, with a yard and a nest from which somebody keeps watch
  w.box(0, DECK + 1, 10, 0, DECK + 15, 10, PILLAR);
  w.put(0, DECK + 16, 10, ROD);
  w.box(-4, DECK + 8, 10, 4, DECK + 8, 10, (a) => (a ? PURPUR : PILLAR));
  for (const s of [-1, 1]) { w.put(s * 4, DECK + 9, 10, ROD); w.put(s * 4, DECK + 7, 10, HANGS); }
  w.box(-2, DECK + 12, 8, 2, DECK + 13, 12, (a, k, b) => { const e = max(abs(a), abs(b - 10)); return k === DECK + 12 ? (e === 2 ? PURPUR : e ? BRICKS : PILLAR) : e === 2 ? RAIL : e ? B.AIR : PILLAR; });
  w.mark('limpet', 1, DECK + 13, 11); w.mark('limpet', 0, DECK + 1, 14);
  for (let k = DECK + 1; k < DECK + 13; k++) w.put(0, k, 9, B.voxel(B.LADDER, w.face(2)));
}
