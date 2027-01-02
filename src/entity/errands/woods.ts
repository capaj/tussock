import * as B from '../../world/blocks.ts';
import type { Doer, Errand, Steps } from '../errands.ts';
import type { Haunt, Place } from '../haunts.ts';
import type { Spot } from '../wit.ts';

/**
 * Cutting wood, and looking for whatever else grows around a village. Trees, bushes and flowers stay where they are: all of it is only there to be seen
 * and heard, and the logs they carry home are as much part of the play as the axe.
 */

/** Ticks that one round of each of these takes, see bodies/clips/woods.ts. */
const BLOW = 35, SPLIT = 68, SAW = 23, LOG = 64, PLUCK = 58, TOES = 56, STOOP = 34;
/** How far they go for it. */
const FAR = 42;

/** Takes the logs on their shoulder to where others lie already, or else to a place beside the house, and puts them down there. */
function* stow(d: Doer): Steps {
  const { r } = d, pile = d.find('pile', 30);
  if (pile && (yield* d.to(pile, 1.1))) { yield* d.act('stack', LOG * r.int(2, 4), { to: pile.on }); d.drop(); return; }
  const y = d.yard();
  if (y && (yield* d.go(y.at, 0.4, 1.1))) yield* d.act('stack', LOG * r.int(2, 4), { to: y.to });
  d.drop();
}
/** Where the crown of a tree hangs so low that they can reach up into it. */
const low = (d: Doer, [x, y, z]: Spot) => B.IS_LEAF[d.g.get(x, y + 2, z) & 255] === 1 || B.IS_LEAF[d.g.get(x, y + 3, z) & 255] === 1;
/** What grows there, and what ends up in the basket when they pick it. */
const WILD: readonly (readonly [Haunt, string])[] = [['berry', 'berries'], ['mushroom', 'mushroom'], ['fern', 'fern'], ['flower', 'flower_0']];

export const WOODS: readonly Errand[] = [
  {
    name: 'fell', on: 'day', rest: 3600,
    urge: (d) => (d.has('trunk', FAR) ? (d.job === null ? 1.6 : 1) : 0),
    *run(d) {
      const { r } = d, p = d.find('trunk', FAR, { fit: (q) => d.beside(q.on) !== null });
      if (!p) return;
      d.take('iron_axe');
      if (!(yield* d.to(p))) return;
      yield* d.act('chop', BLOW * r.int(7, 13), { to: p.on, turn: 0.42 });
      yield* d.act('stoop', STOOP, { with: null });
      d.take(null, 'tote');
      yield* stow(d);
    },
  },
  {
    name: 'split', on: 'day', rest: 3600,
    urge: (d) => (d.has('trunk', FAR) || d.has('pile', FAR) ? 0.9 : 0.3),
    *run(d) {
      const { r } = d, pile = d.find('pile', 24), y = d.yard(pile?.on ?? d.home, 6);
      if (!y) return;
      d.take('iron_axe');
      if (!(yield* d.go(y.at, 0.3))) return;
      yield* d.act('split', SPLIT * r.int(5, 9), { to: y.to });
      yield* d.act('stoop', STOOP, { with: null });
      d.take(null, 'tote');
      yield* stow(d);
    },
  },
  {
    name: 'saw', on: 'day', rest: 3600,
    urge: (d) => (d.has('trunk', FAR) || d.has('pile', FAR) ? 0.8 : 0.3),
    *run(d) {
      const { r } = d, y = d.yard(d.find('pile', 24)?.on ?? d.home, 6);
      if (!y || !(yield* d.go(y.at, 0.3))) return;
      for (let i = r.int(2, 4); i > 0; i--) { yield* d.act('saw', SAW * r.int(9, 15), { to: y.to }); yield* d.act('stretch', r.int(50, 70)); }
    },
  },
  {
    name: 'forage', on: 'day',
    urge: (d) => (WILD.some(([k]) => d.has(k, FAR)) ? 1.5 : 0),
    *run(d) {
      const { r } = d, [kind, what] = r.pick(WILD.filter(([k]) => d.has(k, FAR)));
      d.take(what, 'basket');
      let from = d.home, found = 0;
      for (let i = r.int(3, 6), vain = 0; i > 0 && vain < 4; i--) {
        const p = d.find(kind, i > 4 ? FAR : 20, { from, among: 4 });
        if (!p) break;
        if (!(yield* d.to(p))) { vain++; i++; continue; }
        yield* d.act('forage', PLUCK * r.int(2, 5), { to: p.on });
        from = p.on; found++;
      }
      if (found) yield* keep(d);
    },
  },
  {
    name: 'pick', on: 'day', rest: 3600,
    urge: (d) => (d.has('trunk', FAR) ? 0.8 : 0),
    *run(d) {
      const { r } = d, under = (p: Place) => d.beside(p.on, (at) => low(d, at));
      d.take('apple', 'basket');
      let found = 0;
      for (let i = r.int(2, 4); i > 0; i--) {
        const p = d.find('trunk', FAR, { fit: (q) => under(q) !== null }), at = p && under(p);
        if (!at) break;
        if (!(yield* d.go(at, 0.35))) continue;
        yield* d.act('pick', TOES * r.int(3, 6), { to: p.on });
        found++;
      }
      if (found) yield* keep(d);
    },
  },
  {
    name: 'smell', on: 'day', wet: false, rest: 1800,
    urge: (d) => (d.has('flower', 24) ? 0.5 : 0),
    *run(d) {
      const p = d.find('flower', 24);
      if (p && (yield* d.to(p))) { yield* d.act('smell', 100, { to: p.on }); yield* d.wait(d.r.int(40, 120)); }
    },
  },
];
/** Takes a full basket to a chest or a barrel. */
function* keep(d: Doer): Steps {
  const p = d.find('store', 30);
  if (p && (yield* d.to(p))) yield* d.act('stoop', STOOP, { to: p.on, with: null });
  d.drop();
}
