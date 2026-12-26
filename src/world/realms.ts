/**
 * The Nether and the End are parts of the same grid of blocks as everything else, only so far away that nobody ever walks there.
 * What is saved, sent, lit and simulated by place works there as it does at home, and somebody who goes through a portal just moves a long way.
 */
export const OVERWORLD = 0, NETHER = 1, END = 2;
export type Realm = 0 | 1 | 2;
export const REALM_NAMES = ['The Overworld', 'The Nether', 'The End'] as const;
/** By which the dragon of the End is known among all others. */
export const END_DRAGON = 'end';

/** From so far east on it is the Nether, and from as far west on the End. */
const EDGE = 655360;
/** Where the middle of each lies along x. Multiples of what noise and shaders repeat after, so that nothing changes at a seam. */
export const HUB = [0, 786432, -786432] as const;
/** One step in the Nether is as good as so many up here. */
export const STRIDE = 8;

export const realmOf = (x: number): Realm => (x >= EDGE ? NETHER : x < -EDGE ? END : OVERWORLD);
/** Coordinates as people there would name them. */
export const local = (x: number): number => x - HUB[realmOf(x)];
/** As far out as portals take anybody. */
const RIM = 600000, within = (v: number) => Math.max(-RIM, Math.min(RIM, v));
/** Where one comes out, or goes in, on the other side of a portal in the Overworld or in the Nether. */
export const across = (x: number, z: number): [x: number, z: number] => (realmOf(x) === NETHER ? [within((x - HUB[NETHER]) * STRIDE), within(z * STRIDE)] : [HUB[NETHER] + Math.floor(x / STRIDE), Math.floor(z / STRIDE)]);

/** The Nether has a floor and a roof, both of rock that nobody can break, and up to this height its caves are full of magma. */
export const ROOF = 127, LAVA = 31;
/** The place of obsidian on which one arrives in the End: its middle, and how far it reaches. */
export const PLATFORM = { x: HUB[END] + 100, y: 48, z: 0, r: 2 } as const;
/** How far from the middle of the End its other islands begin, and in how wide a circle the gateways that lead there stand. */
export const OUTER = 1000, RING = 96, RING_Y = 75;
/** The gateways in the order of the clock. */
export const GATEWAYS: readonly (readonly [number, number, number])[] = Array.from({ length: 20 }, (_, i) => [HUB[END] + Math.floor(RING * Math.cos((i * Math.PI) / 10)), RING_Y, Math.floor(RING * Math.sin((i * Math.PI) / 10))] as const);

/** The same numbers in an order that depends on the world. */
export function shuffled(n: number, seed: number): number[] {
  const order = Array.from({ length: n }, (_, i) => i);
  let h = seed >>> 0;
  for (let i = n - 1; i > 0; i--) { h = (Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0; const j = (h >>> 8) % (i + 1), k = order[i]!; order[i] = order[j]!; order[j] = k; }
  return order;
}
/** The pillars of the End: where they stand, how thick and how high they are, and whether there is a cage around the crystal. */
export interface Pillar { x: number; z: number; r: number; top: number; caged: boolean }
const SPOTS = [[42, 0], [33, 24], [12, 39], [-13, 39], [-34, 24], [-42, -1], [-34, -25], [-13, -40], [12, -40], [33, -25]] as const;
const PILLARS = new Map<number, Pillar[]>();
export function pillars(seed: number): readonly Pillar[] {
  let all = PILLARS.get(seed);
  if (!all) {
    const order = shuffled(10, seed);
    all = SPOTS.map(([x, z], i) => { const k = order[i]!; return { x: HUB[END] + x, z, r: 2 + Math.floor(k / 3), top: 76 + k * 3, caged: k === 1 || k === 2 }; });
    PILLARS.set(seed, all);
  }
  return all;
}
