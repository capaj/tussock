import { DYES, FINISHES } from '../data/palette.ts';
import { SPECIES } from '../entity/species.ts';
import type { Mob } from '../entity/mobs.ts';
import { Rng } from '../core/math.ts';
import * as B from '../world/blocks.ts';
import { PIECE } from '../world/furniture.ts';
import { CATCH } from './cast.ts';
import type { Stack } from './inventory.ts';
import { UPGRADES, ITEMS, RECIPES, SCOOPED, SMELT, SMELT_SECONDS, TAGS, WINGS, bakes, fits, roasts, rots, smelted, type ItemDef, type Recipe, type Tab } from './items.ts';
import { WARES, price, type Ware } from './joiner.ts';
import { BREWS, BREW_TICKS, STIRS, brewed } from './potions.ts';
import { mends } from './runes.ts';
import { DEALS, RANKS, TITLE } from './trades.ts';

/*
 * Looking things up: every way in which one thing becomes another, whoever or whatever does it. The recipes, the fires, the alembic and the
 * people one trades with know their own rules; here they are laid out side by side, so that one can ask how to come by something and what
 * it is good for.
 */

/** What somebody does with it, in the order in which the ways are shown. */
export const CRAFTS = {
  craft: { name: 'Crafting', icon: 'workbench' },
  join: { name: "Joiner's Bench", icon: 'joiners_bench' },
  bake: { name: 'Kiln and fire', icon: 'kiln' },
  brew: { name: 'Alembic', icon: 'still' },
  knack: { name: 'By hand', icon: 'bucket' },
  dig: { name: 'Digging', icon: 'iron_pick' },
  prey: { name: 'Creatures', icon: 'iron_blade' },
  trade: { name: 'Trading', icon: 'penny' },
  smith: { name: 'Smithing', icon: 'smithing_table' },
  mend: { name: 'Anvil', icon: 'anvil' },
  fuel: { name: 'Fuel', icon: 'coal' },
  rot: { name: 'Compost', icon: 'composter' },
} as const;
export type Craft = keyof typeof CRAFTS;
const ORDER = Object.keys(CRAFTS) as Craft[];

/** The shelves everything lies on. */
export const TABS: [Tab, string][] = [['build', 'Building'], ['home', 'Home'], ['nature', 'Nature'], ['works', 'Machines'], ['gear', 'Gear'], ['food', 'Food'], ['brews', 'Potions'], ['goods', 'Materials'], ['beasts', 'Creatures']];

/** An item or a tag, and how many of it. */
export interface Need { key: string; n: number }
/** What comes out. `odds`: how much of it, where that is not certain. */
export interface Gain extends Stack { odds?: string }
/** One way from some things to others. */
export interface Way {
  craft: Craft;
  /** What goes in, row by row, with null for the places that stay empty. */
  takes: readonly (Need | null)[];
  /** So many side by side. */
  cols: number;
  gives: readonly Gain[];
  /** Where it is done, as things to look at. */
  by: readonly string[];
  /** What else there is to know. */
  says: string;
  recipe?: Recipe;
}

// ------------------------------------------------------------------ the ways

const need = (key: string, n = 1): Need => ({ key, n }), plain = (craft: Craft, takes: Need[], gives: Gain[], says = '', by: string[] = []): Way => ({ craft, takes, cols: Math.min(3, Math.max(1, takes.length)), gives, by, says });

/** Whatever is larger than two by two takes a workbench. */
const large = (r: Recipe) => (r.shapeless ? r.cells.length > 4 : r.w > 2 || r.h > 2);
const crafted = (r: Recipe): Way => ({
  craft: 'craft', takes: r.cells.map((c) => (c ? need(c) : null)), cols: r.shapeless ? (r.cells.length > 4 ? 3 : Math.min(2, r.cells.length)) : r.w, gives: [{ key: r.out, n: r.count, ...(r.lore ? { lore: r.lore } : {}) }], by: large(r) ? ['workbench'] : [],
  says: r.varies ? 'What comes out depends on what goes in' : r.shapeless && r.cells.length > 1 ? 'In any order' : '', recipe: r,
});

/** The fires, slowest first: whatever one of them takes. */
const FIRES: [key: string, id: number][] = [['kiln', B.KILN], ['forge', B.FORGE], ['smoker', B.SMOKER], ['stove_white', B.STOVE]];
function baked(key: string): Way {
  const one = key === '#log' ? 'oak_log' : key, by = FIRES.filter(([, id]) => bakes(id, one)).map(([k]) => k);
  if (roasts(one)) by.push('campfire');
  return plain('bake', [need(key)], [{ key: smelted(one)!, n: 1 }], `${SMELT_SECONDS} seconds in a kiln${by.length > 1 ? `, ${SMELT_SECONDS / 2} in the others` : ''}${roasts(one) ? '. A campfire takes longer, but needs no coal' : ''}`, by);
}

const PICKS = ['', 'any pick', 'a stone pick or a better one', 'an iron pick or a better one', 'a diamond or netherite pick'];
/** What grows on fields and has no shape as an item: what one sees of it, and when. */
const SOIL = 'Put it into tilled soil near water, and ';
const CROPS: readonly (readonly [key: string, voxel: number, says: string])[] = [
  ['seeds', B.crop('wheat', 7), 'Sow it on tilled soil near water, and cut it when it is golden'], ['carrot', B.crop('carrots', 7), `${SOIL}pull them when their tops show`], ['potato', B.crop('potatoes', 7), `${SOIL}dig when the leaves are high`],
  ['beetroot_seeds', B.crop('beetroots', 3), 'Sow it on tilled soil near water, and pull them when their tops show'], ['nether_wart', B.crop('nether_wart', 3), 'Plant it on soul sand and wait until it is dark red and full'],
  ['cocoa_beans', B.crop('cocoa', 2), 'Use it on the side of a trunk, and wait until the pod is orange'], ['berries', B.voxel(B.BERRYBUSH, 3), 'Plant one on turf and wait until it is full'], ['melon', B.MELON, 'Any tool will do, and an axe is the quickest'],
];
/** What is left of a block that does not come away as it is. */
function dug(): Way[] {
  const all: Way[] = [];
  const ways: [b: B.BlockDef, voxel: number, crop?: (typeof CROPS)[number]][] = [...B.BLOCKS.flatMap((b) => { const v = ITEMS.get(b.key)?.voxel; return v !== undefined && (v & 255) === b.id && !PIECE[b.id] ? [[b, v] as [B.BlockDef, number]] : []; }), ...CROPS.map((c): [B.BlockDef, number, typeof c] => [B.BLOCKS[c[1] & 255]!, c[1], c])];
  for (const [b, voxel, crop] of ways) {
    const d = ITEMS.get(b.key), key = crop?.[0] ?? b.key, sums = new Map<string, { least: number; most: number; odds: number }>();
    for (const [k, n, odds = 1] of b.drops(voxel >> 8)) { const s = sums.get(k) ?? { least: 0, most: 0, odds: 0 }; s.most += n; if (odds >= 1) s.least += n; s.odds = Math.max(s.odds, odds); sums.set(k, s); }
    const gives = [...sums].filter(([k]) => crop || k !== key).map(([k, s]): Gain => ({ key: k, n: s.most, ...(s.odds < 1 ? { odds: `${Math.round(s.odds * 100)} %` } : s.least < s.most ? { odds: `${s.least} to ${s.most}` } : {}) }));
    if (gives.length) all.push(plain('dig', [need(key)], gives, crop?.[2] ?? [b.tool === 'blade' ? 'Takes any blade' : b.tier ? `Takes ${PICKS[b.tier]}` : '', d!.hint ?? ''].filter(Boolean).join('. '), b.tool === 'blade' ? ['wood_blade'] : b.tier ? [['', 'wood_pick', 'stone_pick', 'iron_pick', 'aurorite_pick'][b.tier]!] : []));
  }
  return all;
}

/** Creatures leave behind what luck wants. Whoever asks gets to know what came of several hundred of them. */
const TIMES = 400;
function left(): Way[] {
  const all: Way[] = [];
  for (const [kind, s] of Object.entries(SPECIES)) {
    const r = new Rng(7), sums = new Map<string, { times: number; least: number; most: number }>(), coats = s.sizes?.length ?? 4;
    for (let i = 0; i < TIMES; i++) {
      const got = new Map<string, number>();
      for (const [key, n] of s.drops({ kind, coat: i % coats, dye: 0, sheared: false, owner: null } as unknown as Mob, r)) if (n > 0) got.set(key, (got.get(key) ?? 0) + n);
      for (const [key, n] of got) { const q = sums.get(key) ?? { times: 0, least: 99, most: 0 }; q.times++; q.least = Math.min(q.least, n); q.most = Math.max(q.most, n); sums.set(key, q); }
    }
    const gives = [...sums].map(([key, q]): Gain => { const share = q.times / TIMES, least = share < 1 ? 0 : q.least; return { key, n: q.most, odds: share < 0.45 ? `${Math.max(1, Math.round(share * 100))} %` : least === q.most ? `${least}` : `${least} to ${q.most}` }; });
    if (gives.length) all.push(plain('prey', [need(`egg_${kind}`)], gives));
  }
  // the giants give away what they were known for
  all.push(plain('prey', [need('egg_barrow_king')], [{ key: 'crown', n: 1 }], 'Hang three soot skulls over a campfire, and he comes'), plain('prey', [need('egg_dragon')], [{ key: 'dragon_heart', n: 1 }, { key: WINGS, n: 1 }], 'Everybody who fought gets a pair of wings'));
  return all;
}

const fish = CATCH.reduce((n, c) => n + c[1], 0);
/** What one does with one's own hands. */
const KNACKS: [takes: string[], gives: Gain[], says: string][] = [
  [['bucket'], [{ key: 'water_bucket', n: 1 }], 'Use it on still water'], [['bucket'], [{ key: 'magma_bucket', n: 1 }], 'Use it on still magma'],
  [['bucket', 'egg_shagbrow'], [{ key: 'milk_bucket', n: 1 }], 'Use it on a shagbrow, a sporebrow or a goat'], [['bowl', 'egg_sporebrow'], [{ key: 'stew', n: 1 }], 'Use it on a sporebrow'],
  [['vial'], [{ key: 'water_vial', n: 1 }], 'Use it on water'], [['vial', 'bee_nest'], [{ key: 'honey', n: 1 }], 'Use it on a nest or a hive that drips with honey. A campfire below keeps the bees calm'],
  [['shears', 'bee_nest'], [{ key: 'honeycomb', n: 3 }], 'Use them on a nest or a hive that drips with honey. A campfire below keeps the bees calm'], [['shears', 'egg_drumlin'], [{ key: 'wool_white', n: 3, odds: '1 to 3' }], 'Use them on a drumlin. The wool has the colour it wears'],
  ...Object.entries(SCOOPED).map(([key, kind]): [string[], Gain[], string] => [['water_bucket', `egg_${kind}`], [{ key, n: 1 }], 'Use it on one that swims by']),
  [['egg_hen'], [{ key: 'egg', n: 1 }], 'Hens lay one every few minutes'], [['egg_turtle'], [{ key: 'scute', n: 1 }], 'A young one leaves it behind when it grows up'], [['egg_armadillo'], [{ key: 'plate', n: 1 }], 'One that is grown up drops a plate every few minutes'],
  [['egg_goat'], [{ key: 'goat_horn', n: 1 }], 'Get one to ram a tree or a rock instead of you'], [['book', 'lapis'], [{ key: 'rune_book', n: 1 }], 'Lay both on an enchanting table and choose. It costs experience'],
  [['shears', 'pumpkin'], [{ key: 'carved_pumpkin', n: 1 }, { key: 'pumpkin_seeds', n: 4 }], 'Use them on a pumpkin that stands somewhere. The face looks to the side you cut'],
  [['pumpkin_seeds'], [{ key: 'pumpkin', n: 1 }], 'Sow them on tilled soil and leave room beside the stem. It bears again whenever you take the pumpkin'], [['melon_seeds'], [{ key: 'melon', n: 1 }], 'Sow them on tilled soil and leave room beside the stem. It bears again whenever you take the melon'],
  [['rod'], CATCH.map(([key, w]) => ({ key, n: 1, odds: `${w / fish < 0.02 ? (100 * w / fish).toFixed(1) : Math.round(100 * w / fish)} %` })), 'Cast it into water and pull when the float goes under'],
];
/** Where one does them, if not just anywhere. */
const PLACE: Record<string, string> = { rune_book: 'rune_table' };

const dealt = (): Way[] => DEALS.map(({ job, rank, give, get, fine }) => plain('trade', give.map((s) => need(s.key, s.n)), [{ ...get }], `${TITLE[job]}${rank ? `, from ${RANKS[rank]} on` : ''}${fine ? '. Comes enchanted' : ''}`, [job === 'pedlar' ? 'egg_pedlar' : 'egg_settler']));

/** With what an anvil mends a thing. Whoever asks for a tag gets all that goes by it. */
const STUFF = ['#planks', '#stone', 'copper_ingot', 'iron_ingot', 'gold_ingot', 'netherite_ingot', 'aurorite', 'hide', 'twine', 'kite_membrane'];
const mended = (): Way[] => [...ITEMS.values()].flatMap((d) => {
  const by = d.tool || d.armor ? STUFF.find((k) => mends(d.key, sampleOf(k))) : undefined;
  return by ? [plain('mend', [need(d.key), need(by)], [{ key: d.key, n: 1 }], 'Each one mends a quarter. It costs experience', ['anvil'])] : [];
});
const burnt = (d: ItemDef): Way => plain('fuel', [need(d.key)], [], `Burns for ${d.fuel} seconds in a kiln, long enough for ${pieces(d.fuel! / SMELT_SECONDS)}`, ['kiln']);
const pieces = (n: number) => (n < 1 ? 'half a piece' : n < 2 ? 'one piece' : `${Math.floor(n)} pieces`);
const rotten = (d: ItemDef): Way => { const odds = rots(d.key); return plain('rot', [need(d.key)], [{ key: 'bone_meal', n: 1 }], `${odds >= 1 ? 'Always fills' : `Fills in ${Math.round(odds * 100)} of 100 cases`} the bin by one step. Seven steps make one`, ['composter']); };

/** A piece of furniture in one wood and one colour. */
const joined = (w: Ware, finish: number, colour: number): Way => plain('join', price(w, finish, colour).map(([key, n]) => need(key, n)), [{ key: w.key(finish, colour), n: w.makes }], '', ['joiners_bench']);
let makers: Map<string, [Ware, number, number]> | null = null;
/** Which piece an item is, and in which wood and colour. */
export function maker(key: string): [ware: Ware, finish: number, colour: number] | null {
  if (!makers) {
    makers = new Map();
    for (const w of WARES) for (let f = 0; f < (w.finish ? FINISHES.length : 1); f++) for (let c = 0; c < (w.colour ? DYES.length : 1); c++) { const k = w.key(f, c); if (!makers.has(k)) makers.set(k, [w, f, c]); }
  }
  return makers.get(key) ?? null;
}

let known: Way[] | null = null;
/** All of them except those of the joiner, who can make everything in every wood and colour. */
function ways(): readonly Way[] {
  if (known) return known;
  const vials = ['water_vial', 'potion_base', ...BREWS.keys()];
  return (known = [
    ...RECIPES.map(crafted), ...[...Object.keys(SMELT), '#log'].map(baked),
    ...vials.flatMap((v) => [...STIRS].flatMap((by) => { const out = brewed(v, by); return out ? [plain('brew', [need(v), need(by)], [{ key: out, n: 1 }], `${BREW_TICKS / 20} seconds, up to three vials at once. Takes coal`, ['still'])] : []; })),
    ...Array.from(UPGRADES, ([key, out]) => plain('smith', [need('netherite_upgrade'), need(key), need('netherite_ingot')], [{ key: out, n: 1 }], 'Keeps the name, enchantments and wear', ['smithing_table'])),
    ...KNACKS.map(([takes, gives, says]) => plain('knack', takes.map((k) => need(k)), gives, says, PLACE[gives[0]!.key] ? [PLACE[gives[0]!.key]!] : [])),
    ...dug(), ...left(), ...dealt(), ...mended(),
    ...[...ITEMS.values()].filter((d) => d.fuel && d.tab !== 'home').map(burnt), ...[...ITEMS.values()].filter((d) => rots(d.key)).map(rotten),
  ]);
}

// ------------------------------------------------------------------ asking

/** The wood and the colour somebody has in mind. */
export interface Taste { finish: number; colour: number }
const OAK: Taste = { finish: 0, colour: 0 }, sorted = (l: Way[]) => l.sort((a, b) => ORDER.indexOf(a.craft) - ORDER.indexOf(b.craft));

/** Every way to come by something. */
export function sources(key: string): Way[] {
  const own = maker(key), all = ways().filter((w) => w.craft !== 'mend' && w.gives.some((s) => s.key === key));
  return sorted(own ? [joined(...own), ...all] : all);
}
/** Everything it is good for. */
export function uses(key: string, taste: Taste = OAK): Way[] {
  const takes = (w: Way) => w.takes.some((n) => n && fits(n.key, key)), wood = FINISHES.findIndex(([k]) => `${k}_planks` === key), dye = DYES.findIndex(([k]) => `wool_${k}` === key);
  // whoever asks for a certain wood or a certain wool sees what comes out of that
  const pieces = WARES.map((w) => joined(w, w.finish && wood >= 0 ? wood : taste.finish, w.colour && dye >= 0 ? dye : taste.colour)).filter(takes), d = ITEMS.get(key);
  return sorted([...ways().filter(takes), ...pieces, ...(d?.tab === 'home' && d.fuel ? [burnt(d)] : [])]);
}
/** All that is done in one way. */
export const everything = (craft: Craft, taste: Taste = OAK): Way[] => (craft === 'join' ? WARES.map((w) => joined(w, taste.finish, taste.colour)) : ways().filter((w) => w.craft === craft));

// ------------------------------------------------------------------ tags

const KINDS: Record<string, string> = { '#planks': 'Any planks will do', '#log': 'Any log will do', '#wool': 'Any wool will do', '#stone': 'Rubble, slate or basalt will do', '#coal': 'Coal and charcoal will do', '#sand': 'Any sand will do', '#dye': 'Anything that dyes will do', '#flower': 'Any flower will do', '#woodslab': 'Any wooden slab will do' };
/** What to say about a need that several things meet. */
export const anyOf = (key: string): string => KINDS[key] ?? '';
const groups = new Map<string, readonly string[]>();
/** Everything that meets a need. */
export function members(key: string): readonly string[] {
  if (key[0] !== '#') return [key];
  let l = groups.get(key);
  if (!l) groups.set(key, (l = [...ITEMS.keys()].filter(TAGS[key]!)));
  return l;
}
const sampleOf = (key: string) => members(key)[0]!;

/** Which of the needs cannot be met from these stacks, one by one. */
export function lacks(takes: readonly (Need | null)[], stock: readonly (Stack | null)[]): boolean[] {
  const have = new Map<string, number>(), out = takes.map(() => false);
  for (const s of stock) if (s) have.set(s.key, (have.get(s.key) ?? 0) + s.n);
  // whatever asks for something by name comes first, so that a tag never takes it away
  for (const i of takes.map((_, k) => k).filter((k) => takes[k]).sort((a, b) => Number(takes[a]!.key[0] === '#') - Number(takes[b]!.key[0] === '#'))) {
    let left = takes[i]!.n;
    for (const [k, n] of [...have].filter(([k, n]) => n > 0 && fits(takes[i]!.key, k)).sort((a, b) => b[1] - a[1])) { const take = Math.min(left, n); have.set(k, n - take); left -= take; if (!left) break; }
    out[i] = left > 0;
  }
  return out;
}

// ------------------------------------------------------------------ searching

/**
 * What somebody types into the search field: words that all have to be there. `-` comes before what must not be there, `|` between two that are
 * as good, quotes around words that belong together, `@` before a shelf and `#` before a kind of thing, like `#planks`.
 */
export function finder(text: string): (d: ItemDef) => boolean {
  const any = text.toLowerCase().split('|').map((part) => [...part.matchAll(/(-?)([@#]?)(?:"([^"]*)"?|(\S+))/g)].map(([, not, sign, quoted, word]) => ({ not: !!not, sign, word: (quoted ?? word ?? '').trim() })).filter((q) => /[^-@#]/.test(q.word))).filter((l) => l.length); // a lone sign is only the beginning of a word
  if (!any.length) return () => true;
  const hit = (d: ItemDef, sign: string | undefined, word: string) => {
    if (sign === '@') return !!TABS.find(([k]) => k === d.tab)?.[1].toLowerCase().includes(word);
    if (sign === '#') return Object.keys(TAGS).some((t) => t.includes(word) && TAGS[t]!(d.key));
    return d.name.toLowerCase().includes(word) || !!d.also?.toLowerCase().includes(word);
  };
  return (d) => any.some((all) => all.every((q) => hit(d, q.sign, q.word) !== q.not));
}
/** Everything there is on the shelves, furniture aside. Creatures and creative-only interior props stay hidden in survival. */
export const shelved = (creative: boolean): ItemDef[] => TABS.filter(([t]) => t !== 'home' && (creative || t !== 'beasts')).flatMap(([t]) => [...ITEMS.values()].filter((d) => d.tab === t && (creative || !d.creative)));
