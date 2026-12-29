import { ITEMS, WINGS, item } from './items.ts';
import { rune } from './runes.ts';
import type { Harm } from './stage.ts';

export interface Stack { key: string; n: number; /** Uses spent, for tools and armour. */ wear?: number; /** Enchantments and a name of its own, as runes.ts writes them. */ lore?: string }
export type Slot = Stack | null;

export const same = (a: Slot, b: Slot) => !!a && !!b && a.key === b.key && (a.wear ?? 0) === (b.wear ?? 0) && (a.lore ?? '') === (b.lore ?? '');
/** The same, or it has only been used since. */
export const used = (now: Slot, then: Slot) => !!now && !!then && now.key === then.key && (now.wear ?? 0) >= (then.wear ?? 0) && (now.lore ?? '') === (then.lore ?? '');
/** Reads differently whenever a slot looks different. */
export const mark = (s: Slot) => (s ? `${s.key}/${s.n}/${s.wear ?? 0}/${s.lore ?? ''}` : '');
/** A stack from its parts, as they travel between computers. */
export const bundle = (key: string, n: number, wear = 0, lore = ''): Stack => ({ key, n, ...(wear ? { wear } : {}), ...(lore ? { lore } : {}) });
export const room = (s: Slot, add: Stack) => (s ? (same(s, add) ? Math.max(0, item(s.key).stack - s.n) : 0) : item(add.key).stack);

/** Puts as much of a stack as fits into the given slots, joining equal stacks first. Returns what is left. */
export function stow(slots: Slot[], add: Stack, order: readonly number[] = slots.map((_, i) => i), allowed: (i: number) => boolean = () => true): number {
  let left = add.n;
  if (boxed(add.key) && SHELLS.has(slots)) return left;
  for (const pass of [true, false]) for (const i of order) {
    if (left <= 0) return 0;
    const s = slots[i] ?? null;
    if (!allowed(i) || !!s !== pass) continue;
    const k = Math.min(left, room(s, add));
    if (k <= 0) continue;
    if (s) s.n += k; else slots[i] = { ...add, n: k };
    left -= k;
  }
  return left;
}
/** Is it a box of its own, with things in it? */
export const boxed = (key: string): boolean => key.startsWith('shulker_box');
/** The insides of such boxes. Nothing of that kind goes into them, or there would be no end to it. */
export const SHELLS = new WeakSet<Slot[]>();
export const count = (slots: readonly Slot[], fits: (key: string) => boolean) => slots.reduce((n, s) => n + (s && fits(s.key) ? s.n : 0), 0);
/** Removes up to n matching items and returns how many were taken. */
export function take(slots: Slot[], fits: (key: string) => boolean, n: number): number {
  let left = n;
  for (let i = 0; i < slots.length && left > 0; i++) {
    const s = slots[i];
    if (!s || !fits(s.key)) continue;
    const k = Math.min(left, s.n);
    s.n -= k;
    left -= k;
    if (s.n <= 0) slots[i] = null;
  }
  return n - left;
}

/** Things that were in the game once, and what one of them is worth now. */
const GONE = new Map<string, [key: string, each: number]>([['compass', ['iron_ingot', 4]]]);
/** A stack from a saved game, which may name something that no longer exists: that turns into what it was made of, or into nothing. */
export function sound(s: Slot): Slot {
  if (!s || !(s.n > 0)) return null;
  const now = GONE.get(s.key);
  return now ? { key: now[0], n: Math.min(s.n * now[1], item(now[0]).stack) } : ITEMS.has(s.key) ? { ...s } : null;
}
export const clean = (slots: Slot[]): Slot[] => slots.map(sound);

/** Wings carry until they have a single use left. They never fall apart. */
export const carries = (s: Slot | undefined): boolean => s?.key === WINGS && (s.wear ?? 0) < item(WINGS).armor!.uses - 1;

export const HOTBAR = 9, BAG = 36;
const HOT_FIRST = [...Array(BAG).keys()];

export class Inventory {
  /** 0..8 hotbar, 9..35 bag. */
  slots: Slot[] = Array(BAG).fill(null);
  armor: Slot[] = Array(4).fill(null);
  /** All Ender chests reach these slots. They never spill on death. */
  ender: Slot[] = Array(27).fill(null);
  /** What the left hand carries, a list of one. */
  left: Slot[] = [null];
  selected = 0;
  /** Set while the left hand is at work: then it is the one that holds, spends and wears things down. */
  lefty = false;

  /** What the right hand holds. */
  get main(): Slot { return this.slots[this.selected] ?? null; }
  /** What the left hand holds. */
  get off(): Slot { return this.left[0] ?? null; }
  set off(s: Slot) { this.left[0] = s; }
  /** What the hand at work holds. */
  get held(): Slot { return this.lefty ? this.off : this.main; }
  set held(s: Slot) { if (this.lefty) this.off = s; else this.slots[this.selected] = s; }
  /** Does something with one hand or the other. */
  using<T>(lefty: boolean, act: () => T): T {
    const was = this.lefty;
    this.lefty = lefty;
    try { return act(); } finally { this.lefty = was; }
  }
  /** Each hand takes what the other one had. */
  swap() { const s = this.off; this.off = this.main; this.slots[this.selected] = s; }

  /** Picks something up; prefers the stacks in the hands, then the hotbar. Returns the rest. */
  add(s: Stack): number { return this.put(s, this.slots, this.left); }
  /** How many of these would not fit. */
  wouldLeave(s: Stack): number { const copy = (l: Slot[]) => l.map((q) => q && { ...q }); return this.put(s, copy(this.slots), copy(this.left)); }
  private put(s: Stack, slots: Slot[], left: Slot[]): number {
    let n = same(slots[this.selected] ?? null, s) ? stow(slots, s, [this.selected]) : s.n;
    if (n && same(left[0] ?? null, s)) n = stow(left, { ...s, n }); // an empty left hand stays empty
    return n && stow(slots, { ...s, n }, HOT_FIRST);
  }
  /** Something has to go back: the very same thing, or else the least worn of those that it may be by now, if need be out of `more` or off their body. Returns how much is missing. */
  owe(s: Stack, more: Slot[] = []): number {
    let { n } = s;
    const all = [this.slots, this.left, more, this.armor].flatMap((l) => l.flatMap((q, i) => (q && used(q, s) ? [{ l, i, q }] : [])));
    for (const { l, i, q } of all.sort((a, b) => (a.q.wear ?? 0) - (b.q.wear ?? 0))) {
      const k = Math.min(q.n, n);
      q.n -= k;
      n -= k;
      if (!q.n) l[i] = null;
    }
    return n;
  }
  /** Uses up some of the held items. */
  spend(n = 1): void {
    const s = this.held;
    if (!s) return;
    s.n -= n;
    if (s.n <= 0) this.held = null;
  }
  /** Wears the held tool down; returns true when it breaks. */
  wear(n = 1): boolean {
    const s = this.held, t = s && item(s.key).tool;
    if (!s || !t) return false;
    const tough = rune(s, 'last');
    let k = 0;
    for (let i = 0; i < n; i++) if (!tough || Math.random() * (tough + 1) < 1) k++;
    if (!k) return false;
    s.wear = (s.wear ?? 0) + k;
    if (s.wear < t.uses) return false;
    this.held = null;
    return true;
  }
  get protection(): number { return this.armor.reduce((n, s) => n + (s ? item(s.key).armor!.points : 0), 0); }
  get knockback(): number { return 1 - this.armor.reduce((n, s) => n + (s?.key.startsWith('netherite_') ? 1 : 0), 0) * 0.1; }
  /** The share of a blow that the enchantments on the armour let through. */
  ward(kind?: Harm): number {
    const more = kind === 'fire' ? 'fireward' : kind === 'blast' ? 'blastward' : kind === 'arrow' ? 'arrowward' : null;
    let n = 0;
    for (const s of this.armor) if (s?.lore) n += rune(s, 'ward') + (more ? 2 * rune(s, more) : 0) + (kind === 'fall' ? 3 * rune(s, 'feather') : 0);
    return 1 - Math.min(20, n) * 0.04;
  }
  /** Armour suffers with its wearer, all but wings, which only wear out in the air. Returns names of pieces that fell apart. */
  hurtArmor(damage: number, only?: number): string[] {
    const lost: string[] = [], k = Math.max(1, Math.floor(damage / 4));
    this.armor.forEach((s, i) => {
      if (!s || s.key === WINGS || (only !== undefined && i !== only)) return;
      const tough = rune(s, 'last');
      if (tough && Math.random() > 0.6 + 0.4 / (tough + 1)) return;
      s.wear = (s.wear ?? 0) + k;
      if (s.wear >= item(s.key).armor!.uses) { lost.push(item(s.key).name); this.armor[i] = null; }
    });
    return lost;
  }
  /** A second in the air wears the wings down a little. Returns true once they no longer carry anybody. */
  strain(): boolean {
    const s = this.armor[1], tough = rune(s, 'last');
    if (s && carries(s) && (!tough || Math.random() * (tough + 1) < 1)) s.wear = (s.wear ?? 0) + 1;
    return !carries(s);
  }
  /** Everything that falls to the ground when its owner dies. The bag is empty afterwards, and what is cursed with vanishing is gone. */
  spill(): Stack[] {
    const all = [...this.slots, ...this.armor, ...this.left].filter((s): s is Stack => !!s && !rune(s, 'vanish'));
    this.slots = Array(BAG).fill(null);
    this.left = [null];
    this.armor = Array(4).fill(null);
    return all;
  }
}

/** Contents of a kiln and what it is doing. Times are in ticks. `id` is the block, where it is not a common kiln, and `xp` the experience in what came out. An alembic counts the brews its coal is good for. */
export interface KilnState { slots: Slot[]; burn: number; burnMax: number; cook: number; id?: number; xp?: number }
export const newKiln = (): KilnState => ({ slots: [null, null, null], burn: 0, burnMax: 0, cook: 0 });
/** Whole points of experience; what is left over counts as a chance. */
export const portion = (xp: number, roll = Math.random()) => Math.floor(xp) + (roll < xp % 1 ? 1 : 0);
