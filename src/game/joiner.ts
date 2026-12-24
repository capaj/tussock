import { DYES, FINISHES } from '../data/palette.ts';
import { COVERINGS, COVERS_MADE, type CoverKind } from '../world/covers.ts';
import * as F from '../world/furniture.ts';
import { count, stow, take, type Slot, type Stack } from './inventory.ts';
import { fits } from './items.ts';

/*
 * What a joiner has to offer: every piece of furniture and every covering once in each style, and all of it in any wood and any colour. The bench
 * in the world and the shelves of those who build without counting are two views of the same list.
 */

export type Shelf = F.Group | 'surfaces';
/** The shelves, in the order in which one walks past them. */
export const SHELVES: readonly (readonly [Shelf, string])[] = [...(Object.entries(F.GROUPS) as [F.Group, string][]), ['surfaces', 'Walls and floors']];

/** An item, or a tag, and how many of it. */
export type Need = readonly [need: string, n: number];
export interface Ware {
  /** The piece and its style, whatever wood and colour it comes in. */
  id: string;
  name: string;
  shelf: Shelf;
  /** Can one choose the wood, and the colour? */
  finish: boolean;
  colour: boolean;
  /** So many at once. */
  makes: number;
  hint: string;
  /** Everything one may look for it by. */
  words: string;
  cost: readonly Need[];
  /** The item it is in that wood and that colour. */
  key: (finish: number, colour: number) => string;
}

export const WARES: readonly Ware[] = (() => {
  const all: Ware[] = [];
  for (const p of F.PIECES) {
    if (!p.cost.length) continue; // the joiner's bench itself, and the far half of a bed
    if (p.kinds) { p.kinds.forEach((kind, more) => { const key = F.itemOf(p, { more }), name = `“${kind}”`; all.push({ id: key, name, shelf: p.group, finish: false, colour: false, makes: p.makes ?? 1, hint: p.hint, words: `${p.name} ${kind} ${p.also ?? ''} ${F.GROUPS[p.group]}`.toLowerCase(), cost: p.cost, key: () => key }); }); continue; }
    const styles = p.bits.style === undefined ? [null] : p.styles!, colour = p.bits.colour !== undefined;
    styles.forEach((way, style) => {
      const name = way ? `${p.name}, ${way[1].toLowerCase()}` : p.name;
      all.push({ id: way ? `${p.key}_${way[0]}` : p.key, name, shelf: p.group, finish: p.bits.finish !== undefined, colour, makes: p.makes ?? 1, hint: p.hint, words: `${name} ${p.also ?? ''} ${F.GROUPS[p.group]}`.toLowerCase(), cost: p.cost, key: (f, c) => F.itemOf(p, { finish: f, style, colour: c }) });
    });
  }
  for (const [kind, c] of Object.entries(COVERINGS) as [CoverKind, (typeof COVERINGS)[CoverKind]][]) for (const way of c.styles ?? [null]) {
    const name = way ? `${c.name}, ${way[1].toLowerCase()}` : c.name, id = way ? `${kind}_${way[0]}` : kind;
    all.push({ id, name, shelf: 'surfaces', finish: !!c.finish, colour: !!c.colour, makes: COVERS_MADE, hint: c.hint, words: `${name} ${c.also} walls and floors`.toLowerCase(), cost: c.cost, key: (f, d) => (c.finish ? `${id}_${FINISHES[f]![0]}` : c.colour ? `${id}_${DYES[d]![0]}` : id) });
  }
  return all;
})();

/** Woods that grow; the others are painted or stained, on whichever planks one has. */
const GROWN = 4;
/** What one asks for, in that wood and that colour. */
export function price(w: Ware, finish: number, colour: number): Need[] {
  return w.cost.map(([k, n]) => [k === 'planks' ? (w.finish && finish < GROWN ? `${FINISHES[finish]![0]}_planks` : '#planks') : k === 'wool' ? (w.colour ? `wool_${DYES[colour]![0]}` : '#wool') : k === 'log' ? '#log' : k, n]);
}
/** How many things that serve as this there are. */
export const have = (slots: readonly Slot[], need: string): number => count(slots, (k) => fits(need, k));
/** The first thing there is too little of, or null when it can be paid. */
export const short = (slots: readonly Slot[], cost: readonly Need[]): Need | null => cost.find(([k, n]) => have(slots, k) < n) ?? null;
/** Makes something as often as wanted, as long as there is enough for it and room for what comes out. Returns how often that was. */
export function make(slots: Slot[], cost: readonly Need[], out: Stack, most: number, order?: readonly number[]): number {
  let n = 0;
  for (; n < most && !short(slots, cost); n++) {
    const after = slots.map((s) => (s ? { ...s } : null));
    // of the things that serve, those of which there are fewest left go last
    for (const [need, k] of cost) {
      let left = k;
      while (left > 0) {
        const best = [...new Set(after.filter((s) => s && fits(need, s.key)).map((s) => s!.key))].sort((a, b) => count(after, (q) => q === b) - count(after, (q) => q === a))[0]!;
        left -= take(after, (q) => q === best, left);
      }
    }
    if (stow(after, { ...out }, order) > 0) break;
    after.forEach((s, i) => { slots[i] = s; });
  }
  return n;
}
