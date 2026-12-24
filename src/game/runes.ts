import { Rng } from '../core/math.ts';
import * as B from '../world/blocks.ts';
import { ID, PIECE, read as looks } from '../world/furniture.ts';
import { decent } from './fireworks.ts';
import type { Slot, Stack } from './inventory.ts';
import { GEAR, WINGS, item, type ItemDef } from './items.ts';

// ------------------------------------------------------------------ the runes

export const RUNES = ['deft', 'last', 'bounty', 'gentle', 'keen', 'shove', 'scorch', 'spoils', 'force', 'flame', 'buffet', 'endless', 'ward', 'feather', 'fireward', 'blastward', 'arrowward', 'breath', 'diver', 'stride', 'mend', 'lure', 'luck'] as const;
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
  /** Which others it does not tolerate. */
  not?: readonly RuneKey[];
  what: string;
  also: string;
  /** Never offered by a rune table. */
  found?: boolean;
}
const uses = (d: ItemDef) => !!(d.tool ?? d.armor), arms = (d: ItemDef) => uses(d) && d.key !== WINGS, kind = (...k: string[]) => (d: ItemDef) => !!d.tool && k.includes(d.tool.kind), digs = kind('pick', 'axe', 'shovel', 'hoe'), worn = (...at: number[]) => (d: ItemDef) => !!d.armor && d.key !== WINGS && (!at.length || at.includes(d.armor.slot));
const WARDS = ['ward', 'fireward', 'blastward', 'arrowward'] as const;
export const RUNE: Record<RuneKey, RuneDef> = {
  deft: { name: 'Deftness', most: 5, weight: 10, need: [1, 10, 50], on: (d) => digs(d) || kind('shears')(d), what: 'Digs faster', also: 'efficiency' },
  last: { name: 'Endurance', most: 3, weight: 5, need: [5, 8, 50], on: uses, what: 'Wears out more slowly', also: 'unbreaking durability' },
  bounty: { name: 'Bounty', most: 3, weight: 2, need: [15, 9, 50], on: digs, not: ['gentle'], what: 'More from every vein', also: 'fortune' },
  gentle: { name: 'Gentle Touch', most: 1, weight: 1, need: [15, 0, 50], on: digs, not: ['bounty'], what: 'Blocks come out whole', also: 'silk touch' },
  keen: { name: 'Keen Edge', most: 5, weight: 10, need: [1, 11, 20], on: kind('blade', 'axe'), what: 'Hits harder', also: 'sharpness damage' },
  shove: { name: 'Shove', most: 2, weight: 5, need: [5, 20, 50], on: kind('blade'), what: 'Throws enemies back', also: 'knockback' },
  scorch: { name: 'Scorch', most: 2, weight: 2, need: [10, 20, 50], on: kind('blade'), what: 'Sets enemies on fire', also: 'fire aspect' },
  spoils: { name: 'Spoils', most: 3, weight: 2, need: [15, 9, 50], on: kind('blade'), what: 'Creatures leave more behind', also: 'looting' },
  force: { name: 'Force', most: 5, weight: 10, need: [1, 10, 15], on: kind('bow'), what: 'Arrows hit harder', also: 'power' },
  flame: { name: 'Fire Arrows', most: 1, weight: 2, need: [20, 0, 30], on: kind('bow'), what: 'Arrows burn', also: 'flame' },
  buffet: { name: 'Buffet', most: 2, weight: 2, need: [12, 20, 25], on: kind('bow'), what: 'Arrows throw enemies back', also: 'punch knockback' },
  endless: { name: 'Endless Quiver', most: 1, weight: 1, need: [20, 0, 30], on: kind('bow'), not: ['mend'], what: 'One arrow is enough', also: 'infinity' },
  ward: { name: 'Ward', most: 4, weight: 10, need: [1, 11, 11], on: worn(), not: WARDS, what: 'Softens every blow', also: 'protection' },
  feather: { name: 'Featherfall', most: 4, weight: 5, need: [5, 6, 6], on: worn(3), what: 'Softens falls', also: 'feather falling' },
  fireward: { name: 'Fire Ward', most: 4, weight: 5, need: [10, 8, 8], on: worn(), not: WARDS, what: 'Softens fire and magma', also: 'fire protection' },
  blastward: { name: 'Blast Ward', most: 4, weight: 2, need: [5, 8, 8], on: worn(), not: WARDS, what: 'Softens blasts', also: 'blast protection' },
  arrowward: { name: 'Arrow Ward', most: 4, weight: 5, need: [3, 6, 6], on: worn(), not: WARDS, what: 'Softens arrows and stones', also: 'projectile protection' },
  breath: { name: 'Long Breath', most: 3, weight: 2, need: [10, 10, 30], on: worn(0), what: 'Air lasts longer under water', also: 'respiration' },
  diver: { name: 'Diver’s Hand', most: 1, weight: 2, need: [1, 0, 40], on: worn(0), what: 'Digs under water as fast as on land', also: 'aqua affinity' },
  stride: { name: 'Water Stride', most: 3, weight: 2, need: [10, 10, 15], on: worn(3), what: 'Walks and swims faster in water', also: 'depth strider' },
  mend: { name: 'Mending', most: 1, weight: 2, need: [25, 0, 50], on: uses, not: ['endless'], what: 'Experience repairs it', also: 'mending repair', found: true },
  lure: { name: 'Lure', most: 3, weight: 2, need: [15, 9, 50], on: kind('rod'), what: 'Fish bite sooner', also: 'lure' },
  luck: { name: 'Luck of the Lake', most: 3, weight: 2, need: [15, 9, 50], on: kind('rod'), what: 'Better things on the hook', also: 'luck of the sea' },
};
export const isRune = (k: string): k is RuneKey => k in RUNE;
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V'];
export const runeName = (k: RuneKey, level: number) => RUNE[k].name + (RUNE[k].most > 1 ? ` ${ROMAN[level] ?? level}` : '');

// ------------------------------------------------------------------ what is written on a thing

/** Runes, how often it lay on an anvil, a name of its own, and what a firework goes off with. A stack carries all that as one short text: runes|times|name|fire. */
export interface Lore { runes: ReadonlyMap<RuneKey, number>; worked: number; name: string; /** See fireworks.ts. */ fire: string }
const PLAIN: Lore = { runes: new Map(), worked: 0, name: '', fire: '' }, known = new Map<string, Lore>();
export const NAME = 28;
/** Runes that are known to be there, but not which. */
export const UNREAD = '?';

export function read(s: Slot | { lore?: string }): Lore {
  const text = s?.lore;
  if (!text || text === UNREAD) return PLAIN;
  let l = known.get(text);
  if (!l) {
    const [marks = '', worked = '', name = '', fire] = text.split('|');
    l = { runes: new Map(marks.split('.').flatMap((m) => { const q = /^([a-z]+)(\d)$/.exec(m); return q && isRune(q[1]!) ? [[q[1] as RuneKey, Number(q[2])] as const] : []; })), worked: Number(worked) || 0, name, fire: decent(fire) };
    if (known.size > 3000) known.clear();
    known.set(text, l);
  }
  return l;
}
export function write(l: { runes?: ReadonlyMap<RuneKey, number>; worked?: number; name?: string; fire?: string }): string | undefined {
  const marks = RUNES.filter((k) => l.runes?.get(k)).map((k) => `${k}${l.runes!.get(k)}`).join('.');
  return `${marks}|${l.worked || ''}|${l.name ?? ''}|${l.fire ?? ''}`.replace(/\|+$/, '') || undefined;
}
/** The same stack with something else written on it. */
export function inscribed(s: Stack, l: Parameters<typeof write>[0]): Stack { const { lore: _, ...bare } = s, lore = write(l); return lore ? { ...bare, lore } : bare; }
export const wordy = (name: string) => name.replace(/[\p{C}|]/gu, '').replace(/\s+/g, ' ').trim().slice(0, NAME);
/** Text from outside is only taken as it would have been written here. */
export function proper(text: unknown): string | undefined {
  if (typeof text !== 'string' || !text || text.length > 260) return undefined;
  const { runes, worked, name, fire } = read({ lore: text });
  return write({ runes: new Map([...runes].map(([k, l]) => [k, Math.min(Math.max(1, l), RUNE[k].most)])), worked: Math.min(worked, 40), name: wordy(name), fire });
}
/** Level of a rune on a thing, 0 = none. A book only carries them. */
export const rune = (s: Slot | undefined, k: RuneKey): number => (s?.lore && s.key !== 'rune_book' ? read(s).runes.get(k) ?? 0 : 0);
export const runic = (s: Slot | { lore?: string } | undefined): boolean => !!s?.lore && s.lore[0] !== '|';
export const titled = (s: Stack): string => read(s).name || item(s.key).name;
/** A book with a single rune. */
export const tome = (k: RuneKey, level = RUNE[k].most): Stack => inscribed({ key: 'rune_book', n: 1 }, { runes: new Map([[k, level]]) });

const clash = (a: RuneKey, b: RuneKey) => a !== b && (!!RUNE[a].not?.includes(b) || !!RUNE[b].not?.includes(a));
export const bears = (key: string, k: RuneKey) => key === 'rune_book' || RUNE[k].on(item(key));

// ------------------------------------------------------------------ experience

/** Points it takes to get from this level to the next. */
export const needed = (level: number) => (level < 16 ? 2 * level + 7 : level < 31 ? 5 * level - 38 : 9 * level - 158);

// ------------------------------------------------------------------ rune table

/** How willingly a material takes on runes. */
const WILLING: Record<string, number> = { wood: 15, stone: 5, copper: 16, iron: 11, aurorite: 10, hide: 15 };
const willing = (key: string) => WILLING[key.split('_')[0]!] ?? 1;
/** Can a rune table do anything with it? Wings take runes only from a book. */
export const open = (s: Slot): boolean => !!s && !read(s).runes.size && (s.key === 'book' || arms(item(s.key)));

export interface Offer { /** Level the player needs. */ level: number; runes: Map<RuneKey, number>; }

/** Picks runes for a thing with a given strength of magic. */
export function draw(r: Rng, key: string, strength: number, all = false): Map<RuneKey, number> {
  const got = new Map<RuneKey, number>(), e = willing(key), d = item(key);
  let power = strength + 1 + r.int(0, Math.floor(e / 4)) + r.int(0, Math.floor(e / 4));
  power = Math.max(1, Math.round(power * (1 + (r.next() + r.next() - 1) * 0.15)));
  const fitting = (p: number) => RUNES.flatMap((k) => {
    const q = RUNE[k], [from, each, span] = q.need;
    if ((q.found && !all) || !(key === 'book' || q.on(d)) || got.has(k) || [...got.keys()].some((g) => clash(g, k))) return [];
    for (let l = q.most; l >= 1; l--) { const low = from + each * (l - 1); if (p >= low && p <= low + span) return [[k, l] as const]; }
    return [];
  });
  for (let list = fitting(power); list.length; list = fitting(power)) {
    let w = r.next() * list.reduce((n, [k]) => n + RUNE[k].weight, 0);
    const [k, l] = list.find(([q]) => (w -= RUNE[q].weight) < 0) ?? list[0]!;
    got.set(k, l);
    if (r.next() * 50 >= power + 1) break;
    power = Math.floor(power / 2);
  }
  if (key === 'book' && got.size > 1) got.delete([...got.keys()][r.int(0, got.size - 1)]!); // paper holds less
  return got;
}
/** The three offers for a thing. The same seed gives the same offers, so taking it out and putting it back changes nothing. */
export function offers(seed: number, key: string, shelves: number): (Offer | null)[] {
  const n = Math.min(15, shelves), r = new Rng(seed), base = r.int(1, 8) + (n >> 1) + r.int(0, n);
  let salt = seed;
  for (const c of key) salt = (Math.imul(salt ^ c.charCodeAt(0), 16777619) >>> 0) || 1;
  return [Math.max(1, Math.floor(base / 3)), Math.floor((base * 2) / 3) + 1, Math.max(base, n * 2)].map((level, i) => {
    if (level < i + 1) return null;
    const runes = draw(new Rng((salt + i * 7919) >>> 0), key, level);
    return runes.size ? { level, runes } : null;
  });
}
/** What such an offer makes of the thing. */
export const engraved = (s: Stack, runes: ReadonlyMap<RuneKey, number>): Stack => inscribed({ ...s, key: s.key === 'book' ? 'rune_book' : s.key, n: 1 }, { ...read(s), runes });

/** Does it hold enough books to be of any help? */
const learned = (v: number) => (v & 255) === B.BOOKSHELF || ((v & 255) === ID.bookcase && looks(PIECE[v & 255]!, v >> 8).more >= 3);
/** Bookshelves and well filled bookcases two blocks away, with nothing in between. */
export function shelves(get: (x: number, y: number, z: number) => number, x: number, y: number, z: number): number {
  let n = 0;
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== 2) continue;
    for (const dy of [0, 1]) if (learned(get(x + dx, y + dy, z + dz)) && !B.SOLID[get(x + Math.trunc(dx / 2), y + dy, z + Math.trunc(dz / 2)) & 255]) n++;
  }
  return Math.min(15, n);
}

// ------------------------------------------------------------------ anvil and whetstone

const span = (key: string) => { const d = item(key); return d.tool?.uses ?? d.armor?.uses ?? 0; };
const ODD: Record<string, (k: string) => boolean> = { [WINGS]: (k) => k === 'kite_membrane', shield: (k) => k.endsWith('_planks'), shears: (k) => k === 'iron_ingot', firesteel: (k) => k === 'iron_ingot', bow: (k) => k === 'twine', rod: (k) => k === 'twine' };
/** Does this material mend that thing? */
export function mends(key: string, by: string): boolean {
  if (ODD[key]) return ODD[key](by);
  const m = key.split('_')[0]!, from = m === 'hide' ? 'hide' : GEAR.find((g) => g.key === m)?.from;
  return !!span(key) && !!from && (from === '#planks' ? by.endsWith('_planks') : from === '#stone' ? by === 'rubble' || by === 'mossy_rubble' || by === 'slate' || by === 'basalt' : from === by);
}
const dear = (k: RuneKey) => { const w = RUNE[k].weight; return w >= 10 ? 1 : w >= 5 ? 2 : w >= 2 ? 4 : 8; };
/** Dearer work than this no anvil takes on. */
export const LIMIT = 40;
export interface Work { out: Stack; /** Levels. */ cost: number; /** How many of the second thing it takes. */ eats: number }

/** What an anvil makes of two things and a name, or null. `free`: any rune goes on anything. */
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
        if ((!free && !bears(a.key, k)) || [...runes.keys()].some((q) => clash(q, k))) { cost++; continue; }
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
  return { out: inscribed({ ...bare, ...(wear ? { wear } : {}) }, { runes, worked, name: named, fire: was.fire }), cost, eats };
}

/** A whetstone takes runes off and joins two worn things into one. Returns what comes out and the experience set free. */
export function grind(a: Slot, b: Slot): { out: Stack; xp: number } | null {
  if (!a || !b) {
    const s = a ?? b;
    if (!s || s.n !== 1 || !read(s).runes.size) return null;
    return { out: inscribed({ ...s, key: s.key === 'rune_book' ? 'book' : s.key }, { name: read(s).name }), xp: worth(s) };
  }
  const most = span(a.key);
  if (a.key !== b.key || !most) return null;
  const wear = Math.max(0, most - (most - (a.wear ?? 0)) - (most - (b.wear ?? 0)) - Math.floor(most * 0.05));
  return { out: { key: a.key, n: 1, ...(wear ? { wear } : {}) }, xp: worth(a) + worth(b) };
}
const worth = (s: Stack) => Math.ceil([...read(s).runes].reduce((n, [k, l]) => n + RUNE[k].need[0] + RUNE[k].need[1] * (l - 1), 0) * 0.6);

/** Everything a book of runes can hold, for whoever has everything. */
export const TOMES = (): Stack[] => RUNES.map((k) => tome(k));
