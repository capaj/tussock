import { Rng, clamp } from '../core/math.ts';
import { count, stow, take, type Slot, type Stack } from './inventory.ts';
import { draw, engraved } from './runes.ts';

/** What somebody does for a living; pedlars go from place to place. */
export const JOBS = ['farmer', 'fisher', 'smith', 'scribe', 'weaver', 'mason', 'healer', 'hunter', 'butcher'] as const;
/** The first so many of them are the trades one can be born with, in the order of the coats of the settlers. The others are only learned at a block. This number has to stay what it is, or all of them would do something else from one day to the next. */
export const RUSTIC = 8;
export type Job = (typeof JOBS)[number] | 'pedlar';
export const TITLE: Record<Job, string> = { farmer: 'Farmer', fisher: 'Fisher', smith: 'Smith', scribe: 'Scribe', weaver: 'Weaver', mason: 'Mason', healer: 'Healer', hunter: 'Hunter', butcher: 'Butcher', pedlar: 'Pedlar' };
/** How far they have got, and how much experience that takes. */
export const RANKS = ['Novice', 'Apprentice', 'Journeyman', 'Expert', 'Master'] as const, STEPS = [0, 10, 70, 150, 250] as const;
export const COIN = 'penny';

export interface Trade {
  /** What it costs, one or two things. */
  give: Stack[];
  get: Stack;
  /** How many times until they have to restock, what they learn from it, and from which rank on they offer it. */
  uses: number;
  xp: number;
  rank: number;
}

/**
 * What each of them deals in, rank by rank: `20 wheat = penny`. A star behind the last thing means that it is enchanted. Everything
 * except that is sold for pennies or bought with them. The quantities are those people know from other places. What begins with a plus
 * is only offered by those who learned their trade at a block, in a village, and what begins with a minus only by all the others: they were
 * there before, and nobody should have other things to sell all of a sudden.
 */
const LISTS: Record<Exclude<Job, 'pedlar'>, readonly (readonly string[])[]> = {
  farmer: [
    ['20 wheat = penny', '+26 potato = penny', '+22 carrot = penny', '+15 beetroot = penny', '-26 berries = penny', '1 penny = 6 bread'],
    ['+6 pumpkin = penny', '-16 apple = penny', '+1 penny = 4 pumpkin_pie', '1 penny = 4 apple', '-1 penny = 3 berry_tart'],
    ['+4 melon = penny', '-12 egg = penny', '+3 penny = 18 cookie', '3 penny = 5 honey', '-32 seeds = penny'],
    ['1 penny = cake', '2 penny = 5 roast_hare'], ['+3 penny = 3 golden_carrot', '+4 penny = 3 glistering_melon', '8 penny = aurora_apple', '6 honeycomb = penny'],
  ],
  fisher: [
    ['20 twine = penny', '10 coal = penny', '1 penny + 6 raw_trout = 6 roast_trout'], ['15 raw_trout = penny', '1 penny + 6 raw_char = 6 roast_char', '2 penny = campfire'], ['13 raw_char = penny', '7 penny = rod*', '3 penny = char_bucket'],
    ['6 reef_fish = penny', '5 penny = reef_bucket'], ['4 pufferfish = penny', '6 penny = oak_crate_boat'],
  ],
  smith: [
    ['15 coal = penny', '4 penny = iron_hood', '3 penny = stone_axe'], ['4 iron_ingot = penny', '7 penny = iron_leggings', '3 penny = bucket', '+36 penny = bell'], ['30 flint = penny', '5 penny = shield', '9 penny = iron_axe*'],
    ['1 aurorite = penny', '11 penny = iron_pick*', '12 penny = iron_blade*'], ['19 penny = aurorite_boots*', '24 penny = aurorite_pick*', '26 penny = aurorite_blade*'],
  ],
  scribe: [
    ['24 paper = penny', '9 penny = bookshelf', '8 penny + 1 book = rune_book*'], ['4 book = penny', '1 penny = lantern', '14 penny + 1 book = rune_book*'], ['5 ink = penny', '1 penny = 4 glass', '4 penny = clock'],
    ['3 glow_ink = penny', '20 penny + 1 book = rune_book*'], ['28 penny + 1 book = rune_book*', '3 penny = mirror'],
  ],
  weaver: [
    ['18 wool_white = penny', '2 penny = shears', '6 hide = penny'], ['12 feather = penny', '1 penny = 4 carpet_russet', '1 penny = 4 carpet_indigo', '1 penny = 2 wool_teal'], ['3 penny = bed', '7 penny = hide_coat', '26 flint = penny'],
    ['3 penny = 2 rope', '5 penny = wolf_coat', '3 limpet_shell = 2 penny'], ['6 penny = saddle', '9 penny = harness'],
  ],
  mason: [
    ['10 clay_lump = penny', '1 penny = 10 fired_brick'], ['20 stone = penny', '1 penny = 4 ashlar', '1 penny = 4 basalt'], ['16 sandstone = penny', '1 penny = 4 redrock', '1 penny = 8 roof_tile'],
    ['12 slate = penny', '1 penny = 8 roof_slate', '1 penny = 8 plaster'], ['1 penny = 2 glowcrystal', '4 penny = copper_block'],
  ],
  healer: [
    ['32 rotten_meat = penny', '1 penny = 2 thrum_dust'], ['3 gold_ingot = penny', '1 penny = lapis', '9 vial = penny'], ['4 spider_eye = penny', '4 penny = glowcrystal', '4 penny = potion_mend'],
    ['4 scute = penny', '5 penny = flicker_pearl', '5 penny = potion_renew'], ['6 penny = flask_weak', '3 penny = flask_mend', '-22 mushroom = penny', '+22 nether_wart = penny'],
  ],
  hunter: [
    ['32 stick = penny', '1 penny = 16 arrow', '1 penny + 10 gravel = 10 flint'], ['26 flint = penny', '2 penny = bow', '7 raw_pork = penny'], ['14 twine = penny', '1 penny = 5 roast_pork', '10 raw_beef = penny'],
    ['24 feather = penny', '10 penny = bow*', '4 raw_hare = penny'], ['8 hide = penny', '14 penny = bow*', '12 bone = penny'],
  ],
  butcher: [
    ['14 raw_poultry = penny', '4 raw_hare = penny', '7 raw_pork = penny', '1 penny = hare_stew'], ['15 coal = penny', '1 penny = 8 roast_poultry', '1 penny = 5 roast_pork'], ['10 raw_beef = penny', '7 raw_mutton = penny'],
    ['64 kelp = penny', '1 penny = 4 roast_beef'], ['10 berries = penny', '1 penny = 5 roast_mutton'],
  ],
};
/** What pedlars pay for, what one gets nowhere else so easily, and what they pick up on their way. */
const BUYS = ['3 bread = penny', 'water_vial = penny', 'milk_bucket = 2 penny', '2 wheat = penny', 'spider_eye = 3 penny', '4 roast_beef = penny', '4 baked_potato = penny'];
const RARITIES = ['1 penny = 4 spore_dust', '5 penny = nautilus_shell', '4 penny = resin', '2 penny = glowcrystal', '6 penny = 4 ice', '6 penny = flicker_pearl', '6 penny = tadpole_bucket', '5 penny = axolotl_bucket', '6 penny = iron_pick*', '5 penny = limpet_shell', '4 penny = goat_horn', '4 penny = rope', '5 penny = potion_owl', '6 penny = gust'];
const FINDS = ['1 penny = flower_0', '1 penny = flower_1', '1 penny = flower_2', '1 penny = flower_3', '1 penny = flower_4', '1 penny = flower_5', '1 penny = seeds', '1 penny = beetroot_seeds', '1 penny = pumpkin_seeds', '1 penny = melon_seeds', '1 penny = pumpkin', '5 penny = oak_sapling', '5 penny = birch_sapling', '5 penny = pine_sapling', '5 penny = blossom_sapling', '5 penny = maple_sapling', '3 penny = cactus', '1 penny = 2 moss', '1 penny = 8 sand', '1 penny = 8 redsand', '1 penny = mushroom', '1 penny = fern', '1 penny = 3 reed', '1 penny = 3 berries', '5 penny = reef_bucket', '1 penny = 4 clay', '1 penny = 2 ochre'];

const bare = (line: string) => line.replace(/^[+-]/, '');
const stack = (text: string): Stack => { const [a, b] = text.trim().split(' '); return b ? { key: b, n: Number(a) } : { key: a!, n: 1 }; };
/** One line of a list. Enchantments come from the seed, so that everybody sees the same ones. */
function parse(line: string, rank: number, seed: number): Trade {
  const [from, to] = bare(line).split(' = ') as [string, string], fine = to.endsWith('*'), give = from.split(' + ').map(stack), sells = give[0]!.key === COIN;
  let get = stack(fine ? to.slice(0, -1) : to);
  if (fine) {
    const book = get.key === 'rune_book', key = book ? 'book' : get.key, r = new Rng(seed);
    let runes = draw(r, key, 8 + rank * 5, book);
    for (let i = 0; i < 20 && !runes.size; i++) runes = draw(r, key, 10 + rank * 5, book);
    get = engraved({ key, n: 1 }, runes);
  }
  const dear = fine || /_(coat|leggings|hood|boots|bucket|boat)$/.test(get.key) || ['bow', 'shield', 'saddle', 'harness', 'bed', 'mirror', 'aurora_apple'].includes(get.key);
  return { give, get, rank, uses: !sells ? 16 : dear ? 3 : 12, xp: (sells ? [1, 5, 10, 15, 30] : [2, 10, 20, 30, 30])[rank]! };
}
/** Everything anybody deals in, for whoever wants to look it up: who, from which rank on, and whether it comes enchanted. */
export const DEALS: readonly { job: Job; rank: number; give: Stack[]; get: Stack; fine: boolean }[] = [...Object.entries(LISTS) as [Job, readonly (readonly string[])[]][], ['pedlar', [[...BUYS, ...RARITIES, ...FINDS]]] as [Job, string[][]]].flatMap(([job, ranks]) => ranks.flatMap((lines, rank) => lines.map((line) => {
  const [from, to] = bare(line).split(' = ') as [string, string], fine = to.endsWith('*');
  return { job, rank, give: from.split(' + ').map(stack), get: stack(fine ? to.slice(0, -1) : to), fine };
})));
const known = new Map<string, readonly Trade[]>();
/** Up to so many lines of each rank, always in the same order: what somebody offers never changes, only how much of it they show. */
const EACH = 2;
/** Everything somebody will ever offer. `seed`: 0..1, the same on every computer to one part in 255. `learned`: at a block, in a village. */
export function trades(job: Job, seed: number, learned = false): readonly Trade[] {
  const s = Math.floor(seed * 255 + 1e-6), key = `${job}${s}${learned ? '+' : ''}`, was = known.get(key);
  if (was) return was;
  const r = new Rng((s * 7919 + job.length * 104729 + job.charCodeAt(0) * 131 + 17) >>> 0), some = (list: readonly string[], n: number) => { const left = [...list]; return Array.from({ length: Math.min(n, left.length) }, () => left.splice(r.int(0, left.length - 1), 1)[0]!); };
  const seedOf = () => r.int(1, 0x7ffffffe);
  // the first line of each rank is something they buy, so that nobody needs a penny to begin with
  const all = job === 'pedlar'
    ? [...some(BUYS, 2).map((l) => ({ ...parse(l, 0, seedOf()), uses: 6 })), ...some(RARITIES, 3).map((l) => ({ ...parse(l, 0, seedOf()), uses: 5 })), ...some(FINDS, 4).map((l) => ({ ...parse(l, 0, seedOf()), uses: 8 }))]
    : LISTS[job].flatMap((lines, rank) => { const list = lines.filter((l) => !l.startsWith(learned ? '-' : '+')).map(bare), buys = list.filter((l) => l.endsWith('penny')), first = rank < 3 && buys.length ? some(buys, 1) : []; return [...first, ...some(list.filter((l) => !first.includes(l)), EACH - first.length)].map((l) => parse(l, rank, seedOf())); });
  known.set(key, all);
  return all;
}

/**
 * How things stand with one of them, small enough to travel with it: which offers are sold out (10 bits), their rank (3), and how far it is
 * to the next one (3).
 */
export interface Books { out: number; rank: number; way: number }
export const booked = ([lo, hi]: readonly [number, number]): Books => ({ out: lo | ((hi & 3) << 8), rank: clamp((hi >> 2) & 7, 0, 4), way: ((hi >> 5) & 7) / 7 });
export const entry = ({ out, rank, way }: Books): [number, number] => [out & 255, ((out >> 8) & 3) | (rank << 2) | (Math.round(clamp(way, 0, 1) * 7) << 5)];
/** What they ask of somebody they are grateful to: less of the first thing, by a fifth for each time. */
export const priced = (t: Trade, thanks: number): Stack[] => t.give.map((s, i) => (i || !thanks ? s : { ...s, n: Math.max(1, Math.round(s.n * (1 - 0.2 * Math.min(3, thanks)))) }));
/** What is missing of a price, or null when it can be paid. */
export const lacking = (slots: readonly Slot[], price: readonly Stack[]): Stack | null => price.find((s) => count(slots, (k) => k === s.key) < s.n) ?? null;
/** Pays for an offer and takes what it brings, up to so many times, as long as there is enough to pay with and room for it. Returns how often that was. */
export function barter(slots: Slot[], t: Trade, price: readonly Stack[], most: number, order?: readonly number[]): number {
  let n = 0;
  for (; n < most && !lacking(slots, price); n++) {
    const after = slots.map((s) => (s ? { ...s } : null));
    for (const s of price) take(after, (k) => k === s.key, s.n);
    if (stow(after, { ...t.get }, order) > 0) break;
    after.forEach((s, i) => { slots[i] = s; });
  }
  return n;
}
