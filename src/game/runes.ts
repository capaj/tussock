import { Rng } from '../core/math.ts';
import { HARPOON } from '../data/gear.ts';
import * as B from '../world/blocks.ts';
import { ID, PIECE, read as looks } from '../world/furniture.ts';
import type { Species } from '../entity/species.ts';
import { decent } from './fireworks.ts';
import type { Slot, Stack } from './inventory.ts';
import { GEAR, WINGS, item, mended, type ItemDef } from './items.ts';

export { HARPOON };

// ------------------------------------------------------------------ the enchantments

/**
 * Enchantments, which this game used to call runes: names, levels, costs and effects are those of the original, the keys are what worlds have
 * written on their things. New ones go to the end, for everything is written in this order.
 */
export const RUNES = ['deft', 'last', 'bounty', 'gentle', 'keen', 'shove', 'scorch', 'spoils', 'force', 'flame', 'buffet', 'endless', 'ward', 'feather', 'fireward', 'blastward', 'arrowward', 'breath', 'diver', 'stride', 'mend', 'lure', 'luck', 'smite', 'bane', 'sweep', 'vanish', 'loyal', 'impale', 'surge', 'channel', 'soul'] as const;
export type RuneKey = (typeof RUNES)[number];
export interface RuneDef {
  name: string;
  /** Highest level. */
  most: number;
  /** How often it turns up; rare ones cost more on an anvil. */
  weight: number;
  /** Strength of magic a level needs: from, more per level, and how far above that it may still appear. */
  need: [from: number, each: number, span: number];
  on: (d: ItemDef) => boolean;
  /** What takes it from a book as well, though a table never puts it there. */
  taught?: (d: ItemDef) => boolean;
  /** Which others it does not tolerate. */
  not?: readonly RuneKey[];
  what: string;
  also: string;
  /** Never offered by an enchanting table: it is found, fished up or bought. */
  found?: boolean;
  /** Nobody wants it, and no grindstone takes it off. */
  curse?: boolean;
}
const uses = (d: ItemDef) => !!(d.tool ?? d.armor), kind = (...k: string[]) => (d: ItemDef) => !!d.tool && k.includes(d.tool.kind), digs = kind('pick', 'axe', 'shovel', 'hoe'), axe = kind('axe'), worn = (...at: number[]) => (d: ItemDef) => !!d.armor && d.key !== WINGS && (!at.length || at.includes(d.armor.slot));
const spear = (d: ItemDef) => d.key === HARPOON, sword = (d: ItemDef) => kind('blade')(d) && !spear(d);
const WARDS = ['ward', 'fireward', 'blastward', 'arrowward'] as const, EDGES = ['keen', 'smite', 'bane', 'impale'] as const;
export const RUNE: Record<RuneKey, RuneDef> = {
  deft: { name: 'Efficiency', most: 5, weight: 10, need: [1, 10, 50], on: (d) => digs(d) || kind('shears')(d), what: 'Digs faster', also: 'deftness' },
  last: { name: 'Unbreaking', most: 3, weight: 5, need: [5, 8, 50], on: uses, what: 'Wears out more slowly', also: 'endurance durability' },
  bounty: { name: 'Fortune', most: 3, weight: 2, need: [15, 9, 50], on: digs, not: ['gentle'], what: 'More from every vein', also: 'bounty' },
  gentle: { name: 'Silk Touch', most: 1, weight: 1, need: [15, 0, 50], on: digs, not: ['bounty'], what: 'Blocks come out whole', also: 'gentle touch' },
  keen: { name: 'Sharpness', most: 5, weight: 10, need: [1, 11, 20], on: sword, taught: axe, not: EDGES, what: 'Hits everybody harder', also: 'keen edge damage' },
  shove: { name: 'Knockback', most: 2, weight: 5, need: [5, 20, 50], on: sword, what: 'Throws enemies back', also: 'shove' },
  scorch: { name: 'Fire Aspect', most: 2, weight: 2, need: [10, 20, 50], on: sword, what: 'Sets enemies on fire', also: 'scorch burning' },
  spoils: { name: 'Looting', most: 3, weight: 2, need: [15, 9, 50], on: sword, what: 'Creatures leave more behind', also: 'spoils' },
  force: { name: 'Power', most: 5, weight: 10, need: [1, 10, 15], on: kind('bow'), what: 'Arrows hit harder', also: 'force' },
  flame: { name: 'Flame', most: 1, weight: 2, need: [20, 0, 30], on: kind('bow'), what: 'Arrows burn', also: 'fire arrows' },
  buffet: { name: 'Punch', most: 2, weight: 2, need: [12, 20, 25], on: kind('bow'), what: 'Arrows throw enemies back', also: 'buffet knockback' },
  endless: { name: 'Infinity', most: 1, weight: 1, need: [20, 0, 30], on: kind('bow'), not: ['mend'], what: 'One arrow is enough', also: 'endless quiver' },
  ward: { name: 'Protection', most: 4, weight: 10, need: [1, 11, 11], on: worn(), not: WARDS, what: 'Softens every blow', also: 'ward' },
  feather: { name: 'Feather Falling', most: 4, weight: 5, need: [5, 6, 6], on: worn(3), what: 'Softens falls', also: 'featherfall' },
  fireward: { name: 'Fire Protection', most: 4, weight: 5, need: [10, 8, 8], on: worn(), not: WARDS, what: 'Softens fire and magma', also: 'fire ward' },
  blastward: { name: 'Blast Protection', most: 4, weight: 2, need: [5, 8, 8], on: worn(), not: WARDS, what: 'Softens blasts', also: 'blast ward' },
  arrowward: { name: 'Projectile Protection', most: 4, weight: 5, need: [3, 6, 6], on: worn(), not: WARDS, what: 'Softens arrows and stones', also: 'arrow ward' },
  breath: { name: 'Respiration', most: 3, weight: 2, need: [10, 10, 30], on: worn(0), what: 'Air lasts longer under water', also: 'long breath' },
  diver: { name: 'Aqua Affinity', most: 1, weight: 2, need: [1, 0, 40], on: worn(0), what: 'Digs under water as fast as on land', also: 'divers hand' },
  soul: { name: 'Soul Speed', most: 3, weight: 1, need: [10, 10, 15], on: worn(3), found: true, what: 'Runs faster on soul sand and soul soil, wearing the boots down', also: 'brock barter bastion' },
  stride: { name: 'Depth Strider', most: 3, weight: 2, need: [10, 10, 15], on: worn(3), what: 'Walks and swims faster in water', also: 'water stride' },
  mend: { name: 'Mending', most: 1, weight: 2, need: [25, 0, 50], on: uses, not: ['endless'], what: 'Experience repairs it', also: 'repair', found: true },
  lure: { name: 'Lure', most: 3, weight: 2, need: [15, 9, 50], on: kind('rod'), what: 'Fish bite sooner', also: 'bait' },
  luck: { name: 'Luck of the Sea', most: 3, weight: 2, need: [15, 9, 50], on: kind('rod'), what: 'Better things on the hook', also: 'luck of the lake' },
  smite: { name: 'Smite', most: 5, weight: 5, need: [5, 8, 20], on: sword, taught: axe, not: EDGES, what: 'Hits the undead much harder', also: 'zombie skeleton damage' },
  bane: { name: 'Bane of Arthropods', most: 5, weight: 5, need: [5, 8, 20], on: sword, taught: axe, not: EDGES, what: 'Hits spiders and insects much harder and slows them down', also: 'spider bug damage' },
  sweep: { name: 'Sweeping Edge', most: 3, weight: 2, need: [5, 9, 15], on: sword, what: 'One wide blow hurts everybody around the enemy more', also: 'sweep' },
  vanish: { name: 'Curse of Vanishing', most: 1, weight: 1, need: [25, 0, 25], on: uses, what: 'Is gone for good when its owner dies', also: 'curse', found: true, curse: true },
  loyal: { name: 'Loyalty', most: 3, weight: 5, need: [12, 7, 24], on: spear, not: ['surge'], what: 'Comes back after every throw', also: 'return trident' },
  impale: { name: 'Impaling', most: 5, weight: 2, need: [1, 8, 20], on: spear, not: EDGES, what: 'Hits whatever lives in the water much harder', also: 'fish trident damage' },
  surge: { name: 'Riptide', most: 3, weight: 2, need: [17, 7, 19], on: spear, not: ['loyal'], what: 'Thrown in water or in the rain, it pulls you along', also: 'trident swim' },
  channel: { name: 'Channeling', most: 1, weight: 1, need: [25, 0, 25], on: spear, not: ['surge'], what: 'In a thunderstorm, lightning strikes whomever it hits', also: 'trident lightning storm' },
};
export const isRune = (k: string): k is RuneKey => k in RUNE;
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
export const runeName = (k: RuneKey, level: number) => RUNE[k].name + (RUNE[k].most > 1 ? ` ${ROMAN[level] ?? level}` : '');

// ------------------------------------------------------------------ what is written on a thing

/** Enchantments, how often it lay on an anvil, a name of its own, what a firework goes off with, and which things are packed into it. A stack carries all that as one short text: enchantments|times|name|fire|pack. */
export interface Lore { runes: ReadonlyMap<RuneKey, number>; worked: number; name: string; /** See fireworks.ts. */ fire: string; /** What a shulker box holds is kept under this name, see Sim.packed. */ pack: string }
const PLAIN: Lore = { runes: new Map(), worked: 0, name: '', fire: '', pack: '' }, known = new Map<string, Lore>(), PACK = /^[a-z0-9]{6,14}$/;
export const NAME = 28;
/** Enchantments that are known to be there, but not which. */
export const UNREAD = '?';

export function read(s: Slot | { lore?: string }): Lore {
  const text = s?.lore;
  if (!text || text === UNREAD) return PLAIN;
  let l = known.get(text);
  if (!l) {
    const [marks = '', worked = '', name = '', fire, pack = ''] = text.split('|');
    l = { runes: new Map(marks.split('.').flatMap((m) => { const q = /^([a-z]+)(\d)$/.exec(m); return q && isRune(q[1]!) ? [[q[1] as RuneKey, Number(q[2])] as const] : []; })), worked: Number(worked) || 0, name, fire: decent(fire), pack: PACK.test(pack) ? pack : '' };
    if (known.size > 3000) known.clear();
    known.set(text, l);
  }
  return l;
}
export function write(l: { runes?: ReadonlyMap<RuneKey, number>; worked?: number; name?: string; fire?: string; pack?: string }): string | undefined {
  const marks = RUNES.filter((k) => l.runes?.get(k)).map((k) => `${k}${l.runes!.get(k)}`).join('.');
  return `${marks}|${l.worked || ''}|${l.name ?? ''}|${l.fire ?? ''}|${l.pack ?? ''}`.replace(/\|+$/, '') || undefined;
}
/** The same stack with something else written on it. */
export function inscribed(s: Stack, l: Parameters<typeof write>[0]): Stack { const { lore: _, ...bare } = s, lore = write(l); return lore ? { ...bare, lore } : bare; }
export const wordy = (name: string) => name.replace(/[\p{C}|]/gu, '').replace(/\s+/g, ' ').trim().slice(0, NAME);
/** Text from outside is only taken as it would have been written here. */
export function proper(text: unknown): string | undefined {
  if (typeof text !== 'string' || !text || text.length > 260) return undefined;
  const { runes, worked, name, fire, pack } = read({ lore: text });
  return write({ runes: new Map([...runes].map(([k, l]) => [k, Math.min(Math.max(1, l), RUNE[k].most)])), worked: Math.min(worked, 40), name: wordy(name), fire, pack });
}
/** Level of an enchantment on a thing, 0 = none. A book only carries them. */
export const rune = (s: Slot | undefined, k: RuneKey): number => (s?.lore && s.key !== 'rune_book' ? read(s).runes.get(k) ?? 0 : 0);
export const runic = (s: Slot | { lore?: string } | undefined): boolean => !!s?.lore && s.lore[0] !== '|';
export const titled = (s: Stack): string => read(s).name || item(s.key).name;
/** A book with a single enchantment. */
export const tome = (k: RuneKey, level = RUNE[k].most): Stack => inscribed({ key: 'rune_book', n: 1 }, { runes: new Map([[k, level]]) });

const clash = (a: RuneKey, b: RuneKey) => a !== b && (!!RUNE[a].not?.includes(b) || !!RUNE[b].not?.includes(a));
/** Can it be on such a thing at all, if only out of a book? */
export const bears = (key: string, k: RuneKey) => key === 'rune_book' || RUNE[k].on(item(key)) || !!RUNE[k].taught?.(item(key));

// ------------------------------------------------------------------ what they do in a fight

/** What the enchantments of a weapon add to its damage. Against people, and whoever else is nothing in particular, only the first one helps. */
export function edge(s: Slot | undefined, foe: Pick<Species, 'undead' | 'bug' | 'swims'> | null): number {
  if (!s?.lore) return 0;
  const keen = rune(s, 'keen');
  return (keen ? 0.5 + 0.5 * keen : 0) + 2.5 * ((foe?.undead ? rune(s, 'smite') : 0) + (foe?.bug ? rune(s, 'bane') : 0) + (foe?.swims ? rune(s, 'impale') : 0));
}
/** For how many ticks a spider or an insect can hardly move after a blow with this. */
export const crippled = (s: Slot | undefined, foe: Pick<Species, 'bug'> | null, r: Rng): number => { const n = foe?.bug ? rune(s, 'bane') : 0; return n ? 20 + r.int(0, 10 * n) : 0; };
/** The longest that may be. */
export const CRIPPLED = 70;
/** What a wide blow does to those around the one it was meant for, before what `edge` adds: `force` is what the blow itself did without it. */
export const swept = (s: Slot | undefined, force: number): number => { const n = rune(s, 'sweep'); return 1 + (n ? force * (n / (n + 1)) : 0); };
/** Can one strike a wide blow with it? */
export const sweeps = (s: Slot | undefined): boolean => !!s && sword(item(s.key));

// ------------------------------------------------------------------ experience

/** Points it takes to get from this level to the next. */
export const needed = (level: number) => (level < 16 ? 2 * level + 7 : level < 31 ? 5 * level - 38 : 9 * level - 158);
/** Points it takes to get there from nothing. */
export const earned = (level: number) => (level < 17 ? level * (level + 6) : level < 32 ? 2.5 * level * level - 40.5 * level + 360 : 4.5 * level * level - 162.5 * level + 2220);

// ------------------------------------------------------------------ enchanting table

/** How willingly a material takes on enchantments: tools made of it, and armour. Whatever is made of something else hardly does. */
const WILLING: Record<string, readonly [tool: number, armor: number]> = { wood: [15, 15], stone: [5, 5], copper: [13, 8], iron: [14, 9], gold: [22, 25], aurorite: [10, 10], netherite: [15, 15], hide: [15, 15], turtle: [9, 9] };
const willing = (key: string) => WILLING[key.split('_')[0]!]?.[item(key).armor ? 1 : 0] ?? 1;
/** Wings, shears, shields and lighters take enchantments only from a book. */
const taken = kind('pick', 'axe', 'shovel', 'hoe', 'blade', 'bow', 'rod');
/** Can an enchanting table do anything with it? */
export const open = (s: Slot): boolean => !!s && !read(s).runes.size && (s.key === 'book' || taken(item(s.key)) || worn()(item(s.key)));
/** What one pays with, apart from levels. */
export const FEE = 'lapis';

export interface Offer { /** Level the player needs. */ level: number; runes: Map<RuneKey, number>; }

/** Picks enchantments for a thing with a given strength of magic; `all`: also those no table offers. */
export function draw(r: Rng, key: string, strength: number, all = false): Map<RuneKey, number> {
  const got = new Map<RuneKey, number>(), e = willing(key), d = item(key);
  let power = strength + 1 + r.int(0, Math.floor(e / 4)) + r.int(0, Math.floor(e / 4));
  power = Math.max(1, Math.round(power * (1 + (r.next() + r.next() - 1) * 0.15)));
  // of each that fits, the highest level this much magic is enough for
  let list = RUNES.flatMap((k) => {
    const q = RUNE[k], [from, each, span] = q.need;
    if (k === 'soul' || (q.found && !all) || !(key === 'book' || q.on(d))) return [];
    for (let l = q.most; l >= 1; l--) { const low = from + each * (l - 1); if (power >= low && power <= low + span) return [[k, l] as const]; }
    return [];
  });
  while (list.length) {
    let w = r.next() * list.reduce((n, [k]) => n + RUNE[k].weight, 0);
    const [k, l] = list.find(([q]) => (w -= RUNE[q].weight) < 0) ?? list[0]!;
    got.set(k, l);
    if (r.next() * 50 >= power + 1) break;
    power = Math.floor(power / 2); // another one is less and less likely, but no weaker
    list = list.filter(([q]) => q !== k && !clash(q, k));
  }
  if (key === 'book' && got.size > 1) got.delete([...got.keys()][r.int(0, got.size - 1)]!); // paper holds less
  return got;
}
/** The three offers for a thing. The same seed gives the same offers, so taking it out and putting it back changes nothing. */
export function offers(seed: number, key: string, shelves: number): (Offer | null)[] {
  const n = Math.min(15, shelves), r = new Rng(seed), base = () => r.int(1, 8) + (n >> 1) + r.int(0, n);
  let salt = seed;
  for (const c of key) salt = (Math.imul(salt ^ c.charCodeAt(0), 16777619) >>> 0) || 1;
  return [Math.max(1, Math.floor(base() / 3)), Math.floor((base() * 2) / 3) + 1, Math.max(base(), n * 2)].map((level, i) => {
    if (level < i + 1) return null;
    const runes = draw(new Rng((salt + i * 7919) >>> 0), key, level);
    return runes.size ? { level, runes } : null;
  });
}
/** What such an offer makes of the thing. */
export const engraved = (s: Stack, runes: ReadonlyMap<RuneKey, number>): Stack => inscribed({ ...s, key: s.key === 'book' ? 'rune_book' : s.key, n: 1 }, { ...read(s), runes });

/** Does it hold enough books to be of any help? */
const learned = (v: number) => (v & 255) === B.BOOKSHELF || ((v & 255) === ID.bookcase && looks(PIECE[v & 255]!, v >> 8).more >= 3);
/** Where bookshelves and well filled bookcases stand two blocks away from a table, with nothing in between. */
export function library(get: (x: number, y: number, z: number) => number, x: number, y: number, z: number): [dx: number, dy: number, dz: number][] {
  const all: [number, number, number][] = [];
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== 2) continue;
    for (const dy of [0, 1]) if (learned(get(x + dx, y + dy, z + dz)) && !B.SOLID[get(x + Math.trunc(dx / 2), y + dy, z + Math.trunc(dz / 2)) & 255]) all.push([dx, dy, dz]);
  }
  return all;
}
/** How many of them count: more than fifteen make no difference. */
export const shelves = (...at: Parameters<typeof library>): number => Math.min(15, library(...at).length);

// ------------------------------------------------------------------ anvil and grindstone

const span = (key: string) => { const d = item(key); return d.tool?.uses ?? d.armor?.uses ?? 0; };
const ODD: Record<string, (k: string) => boolean> = { [WINGS]: (k) => k === 'kite_membrane', shield: (k) => k.endsWith('_planks'), shears: (k) => k === 'iron_ingot', firesteel: (k) => k === 'iron_ingot', bow: (k) => k === 'twine', rod: (k) => k === 'twine' };
/** Does this material mend that thing? */
export function mends(key: string, by: string): boolean {
  if (ODD[key]) return ODD[key](by);
  const m = key.split('_')[0]!, from = m === 'hide' ? 'hide' : GEAR.find((g) => g.key === m)?.from;
  return !!span(key) && !!from && (from === '#planks' ? by.endsWith('_planks') : from === '#stone' ? by === 'rubble' || by === 'mossy_rubble' || by === 'slate' || by === 'basalt' || by === 'blackstone' : from === by);
}
const dear = (k: RuneKey) => { const w = RUNE[k].weight; return w >= 10 ? 1 : w >= 5 ? 2 : w >= 2 ? 4 : 8; };
/** Dearer work than this no anvil takes on. */
export const LIMIT = 40;
export interface Work { out: Stack; /** Levels. */ cost: number; /** How many of the second thing it takes. */ eats: number }

/** What an anvil makes of two things and a name, or null. `free`: any enchantment goes on anything. */
export function hammer(a: Slot, b: Slot, name: string | null, free = false): Work | null {
  if (!a) return null;
  const was = read(a), runes = new Map(was.runes), most = span(a.key), said = name === null ? was.name : wordy(name), named = said === item(a.key).name ? '' : said;
  let cost = 0, eats = 0, wear = a.wear ?? 0, worked = was.worked;
  if (b) {
    const other = read(b);
    if (most && wear && mends(a.key, b.key)) {
      for (const step = Math.ceil(most / 4); eats < b.n && wear > 0; eats++) { wear = Math.max(0, wear - step); cost++; }
    } else if ((b.key === a.key && (most || a.key === 'rune_book') && a.n === 1) || (b.key === 'rune_book' && other.runes.size && a.n === 1 && (most || a.key === 'rune_book'))) {
      let changed = false;
      eats = 1;
      if (b.key === a.key && most && wear) { wear = Math.max(0, wear - (most - (b.wear ?? 0)) - Math.floor(most * 0.12)); cost += 2; changed = true; }
      for (const [k, l] of other.runes) {
        if (!free && !bears(a.key, k)) continue;
        const against = [...runes.keys()].filter((q) => clash(q, k)).length;
        if (against) { cost += against; continue; }
        const have = runes.get(k) ?? 0, now = Math.min(RUNE[k].most, have === l ? l + 1 : Math.max(have, l));
        if (now !== have) { runes.set(k, now); changed = true; }
        cost += now * (b.key === 'rune_book' ? Math.max(1, dear(k) >> 1) : dear(k));
      }
      if (!changed) return null;
    } else return null;
    cost += 2 ** was.worked - 1 + (2 ** other.worked - 1);
    worked = Math.max(was.worked, other.worked) + 1;
  }
  if (named !== was.name) { cost += 1; if (!b) cost = Math.min(LIMIT - 1, cost + (2 ** was.worked - 1)); } else if (!b) return null;
  const { wear: _, ...bare } = a;
  return { out: inscribed({ ...bare, ...(wear ? { wear } : {}) }, { runes, worked, name: named, fire: was.fire, pack: was.pack }), cost, eats };
}

/** A grindstone takes enchantments off, except curses, and joins two worn things into one. Returns what comes out and the least experience that is set free. */
export function grind(a: Slot, b: Slot): { out: Stack; xp: number } | null {
  if (!a || !b) {
    const s = a ?? b, l = read(s);
    if (!s || s.n !== 1 || ![...l.runes.keys()].some((k) => !RUNE[k].curse)) return null;
    const left = cursed(s);
    return { out: inscribed({ ...s, key: s.key === 'rune_book' && !left.size ? 'book' : s.key }, { runes: left, worked: left.size, name: l.name, fire: l.fire }), xp: worth(s) };
  }
  const most = span(a.key);
  if (a.key !== b.key || !most) return null;
  const wear = Math.max(0, most - (most - (a.wear ?? 0)) - (most - (b.wear ?? 0)) - Math.floor(most * 0.05)), left = new Map([...cursed(a), ...cursed(b)]);
  return { out: inscribed({ key: a.key, n: 1, ...(wear ? { wear } : {}) }, { runes: left, worked: left.size, name: read(a).name }), xp: worth(a) + worth(b) };
}
const cursed = (s: Slot) => new Map([...read(s).runes].filter(([k]) => RUNE[k].curse));
/** Two worn things joined by hand lose everything that was written on them, except curses. */
export function patched(grid: readonly Slot[]): Stack | null { const m = mended(grid), left = new Map(grid.flatMap((s) => [...cursed(s)])); return m && left.size ? inscribed(m, { runes: left }) : m; }
/** Half of what it took to put them there. */
const worth = (s: Stack) => Math.ceil([...read(s).runes].reduce((n, [k, l]) => n + (RUNE[k].curse ? 0 : RUNE[k].need[0] + RUNE[k].need[1] * (l - 1)), 0) / 2);
/** What a grindstone really sets free: at least that much, and up to twice as much. */
export const freed = (xp: number, r: Rng): number => (xp ? xp + r.int(0, xp - 1) : 0);
/** Nobody can set more than that free at once, not even with two blades or a book that hold all they can. */
export const MOST_FREED = 1000;

/** Everything an enchanted book can hold, for whoever has everything. */
export const TOMES = (): Stack[] => RUNES.map((k) => tome(k));
