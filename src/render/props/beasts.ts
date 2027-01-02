import type { ItemBox } from '../models.ts';
import { ASH, BONE, BRASS, DARK, HIDE, IRON, OAK, cm, dyed, ring, rod, round } from './kit.ts';

/** For those who look after animals. */

const grain = dyed('plaster', 0.72, 0.47, 0.16), husk = dyed('plaster', 0.50, 0.30, 0.09), milk = dyed('plaster', 0.95, 0.92, 0.84), bristle = dyed('weave', 0.20, 0.13, 0.07), straw = dyed('weave', 0.74, 0.54, 0.20);
/** `n` grains, a little further apart than one would think, so that one can see them from afar. */
const grains = (n: number, wide: number, high: number): ItemBox[] => Array.from({ length: n }, (_, i) => { const a = i * 2.4, r = Math.sqrt((i + 0.3) / n) * wide; return cm(Math.cos(a) * r, ((i * 7) % n) / n * high + 0.9, Math.sin(a) * r, 2.3, 1.7, 1.7, i % 3 ? grain : husk, [0.4 * Math.sin(i * 3), i * 1.3, 0.4 * Math.cos(i * 5)]); });

export const STABLE: Record<string, ItemBox[]> = {
  // a wooden bowl with a heap of grain in it, for the crook of an arm
  beast_bowl: [
    ...round(0, 1.2, 0, 9.5, 2.4, OAK), ...ring(12.6, 6.4, 10, 2.2, 9.4, OAK).map((b) => ({ ...b })), ...ring(13.7, 11.2, 10, 3, 2, DARK), ...round(0, 8.2, 0, 11.6, 3, husk), ...round(0, 10.2, 0, 8.2, 2.6, grain), ...round(0, 12, 0, 4.6, 1.8, grain),
    ...grains(9, 8.5, 2).map((b) => ({ ...b, from: [b.from[0], b.from[1] + 1.66, b.from[2]] as ItemBox['from'], to: [b.to[0], b.to[1] + 1.66, b.to[2]] as ItemBox['to'] })),
  ],
  // what flies out of a hand, and what of it lies on the ground then
  beast_grain: grains(9, 9, 9), beast_grains: grains(11, 17, 0),
  // a brush for the coat with a strap for the hand: y goes into the coat, x is its long side
  beast_brush: [
    cm(0, 0, 0, 24, 3.6, 12, ASH), cm(0, 0, 0, 27, 3.2, 8, ASH), cm(0, 2.2, 0, 23, 1.2, 10.6, DARK), ...[-9, -4.5, 0, 4.5, 9].flatMap((x) => [-3.4, 0, 3.4].map((z) => cm(x, 5, z, 3.9, 5, 3, bristle, [0, 0, x * 0.012]))),
    cm(0, -9.2, 0, 5.4, 1.2, 14.6, HIDE), cm(0, -4.6, 6.8, 5.4, 9.6, 1.2, HIDE), cm(0, -4.6, -6.8, 5.4, 9.6, 1.2, HIDE), cm(0, -1.2, 6.9, 3, 1.6, 1.8, BRASS), cm(0, -1.2, -6.9, 3, 1.6, 1.8, BRASS),
  ],
  // three legs never wobble
  beast_stool: [...round(0, 28, 0, 16, 4, OAK), ...round(0, 30.2, 0, 14.4, 0.6, ASH), ...[0, 1, 2].map((i) => { const a = (i / 3) * Math.PI * 2 + 0.5; return rod([Math.cos(a) * 9, 27, Math.sin(a) * 9], [Math.cos(a) * 15.5, 0.6, Math.sin(a) * 15.5], 3.6, DARK); })],
  // a pail of staves with two hoops, and what is in it already
  beast_pail: [...round(0, 1.5, 0, 11.5, 2, OAK), ...ring(13, 14, 10, 1.9, 27, OAK), ...ring(13.9, 6, 10, 0.9, 2.4, IRON), ...ring(13.9, 21.5, 10, 0.9, 2.4, IRON), cm(13.6, 29, 0, 2, 5, 5, DARK), cm(-13.6, 29, 0, 2, 5, 5, DARK)],
  beast_milk: [...round(0, 0, 0, 12.2, 1, milk), cm(3.5, 0.7, -2, 4, 0.8, 3.4, BONE), cm(-4, 0.6, 3, 3, 0.7, 2.6, BONE), cm(-1, 0.7, -5, 2.4, 0.8, 2.4, BONE)],
  // a thin jet that goes down from the fist, one metre of it
  beast_jet: [cm(0, 50, 0, 3.4, 100, 3.4, milk)],
  // what large ones get: a handful of hay
  beast_hay: [...Array.from({ length: 16 }, (_, i) => rod([Math.cos(i * 2.4) * 2.4, -15 - (i % 3) * 2, Math.sin(i * 2.4) * 2.4], [Math.cos(i * 1.7) * 6.5, 15 + (i % 4) * 3, Math.sin(i * 1.7) * 6.5], 1.3, i % 4 ? straw : dyed('moss', 0.30, 0.34, 0.08)))],
};
