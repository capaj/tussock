import { DYES } from '../data/palette.ts';
import type { Slot, Stack } from './inventory.ts';

/** What a star bursts into, and what has to be mixed in for that. Without any of it, it is a small ball. */
export const BURSTS = [
  { name: 'Small ball', from: null },
  { name: 'Large ball', from: 'ember_rod' },
  { name: 'Star', from: 'gold_nugget' },
  { name: 'Skull', from: 'soot_skull' },
  { name: 'Fountain', from: 'feather' },
] as const;
export interface Star { /** Number in BURSTS. */ shape: number; twinkle: boolean; trail: boolean; /** Numbers of dyes. */ colours: number[]; /** What the sparks turn into before they go out. */ fade: number[] }
/** Gunpowder in it, 1..3, which decides how long it flies, and the stars it goes off with. */
export interface Rocket { flight: number; stars: Star[] }

/** What dyes a star, and with which colour. */
const DYE: Readonly<Record<string, string>> = { flower_0: 'russet', beetroot: 'russet', flower_1: 'indigo', lapis: 'indigo', flower_2: 'white', flower_3: 'ochre', flower_4: 'rose', flower_5: 'rose', flower_6: 'indigo', fern: 'moss', glow_ink: 'teal', coal: 'charcoal', charcoal: 'charcoal', ink: 'charcoal' };
const TWINKLE = 'crystal_shard', TRAIL = 'aurorite', POWDER = 'spore_dust';
/** Colours of one star, stars of one rocket, and rockets made at a time. */
const MOST = 8, STARS = 7, BATCH = 3;
const colour = (key: string) => { const name = DYE[key]; return name === undefined ? -1 : DYES.findIndex(([k]) => k === name); };
export const isDye = (key: string) => key in DYE;
/** A shulker box and a dye: the same box with everything in it, in that colour. */
export function repainted(grid: readonly Slot[]): Stack | null {
  const got = grid.filter((s): s is Stack => !!s), box = got.find((s) => s.key.startsWith('shulker_box')), dye = got.find((s) => s !== box);
  return got.length === 2 && box && dye && isDye(dye.key) ? { ...box, key: `shulker_box_${DYE[dye.key]}`, n: 1 } : null;
}

// ------------------------------------------------------------------ written on a rocket

/** What is in a star or a rocket travels as a short text, the fourth part of what is written on a stack: shape, flags and colours, `-` and the colours it fades to. */
const star = (s: Star) => `${s.shape}${(s.twinkle ? 1 : 0) + (s.trail ? 2 : 0)}${s.colours.join('')}${s.fade.length ? `-${s.fade.join('')}` : ''}`;
const HOW = /^([0-4])([0-3])([0-7]{1,8})(?:-([0-7]{1,8}))?$/;
function unstar(text: string): Star | null {
  const q = HOW.exec(text), all = (t = '') => [...t].map(Number);
  return q && { shape: Number(q[1]), twinkle: !!(Number(q[2]) & 1), trail: !!(Number(q[2]) & 2), colours: all(q[3]), fade: all(q[4]) };
}
/** Only what could have been written here; anything else is nothing at all. */
export function decent(text: string | undefined): string {
  if (!text) return '';
  const [head = '', ...rest] = text.split(','), stars = rest.map(unstar);
  if (/^[1-3]$/.test(head)) return rest.length > STARS || stars.includes(null) || text === '1' ? '' : text;
  return !rest.length && unstar(head) ? head : '';
}
const known = new Map<string, Star | Rocket | null>();
const parse = (text: string): Star | Rocket | null => { let r = known.get(text); if (r === undefined) { const [head = '', ...rest] = text.split(','); if (known.size > 2000) known.clear(); known.set(text, (r = /^[1-3]$/.test(head) ? { flight: Number(head), stars: rest.flatMap((t) => unstar(t) ?? []) } : unstar(head))); } return r; };
const filling = (s: Slot | { lore?: string } | undefined) => decent(s?.lore?.split('|')[3]);
/** What a rocket does. One without anything written on it flies for the shortest time and has no star. */
export const rocketOf = (s: Slot | { lore?: string } | undefined): Rocket => { const r = parse(filling(s)); return r && 'flight' in r ? r : { flight: 1, stars: [] }; };
export const starOf = (s: Slot | { lore?: string } | undefined): Star | null => { const r = parse(filling(s)); return r && 'shape' in r ? r : null; };
/** The same as `filling`, for whoever sends only that. */
export const packed = (r: Rocket): string => (r.flight === 1 && !r.stars.length ? '' : [r.flight, ...r.stars.map(star)].join(','));
export const unpacked = (text: string): Rocket => rocketOf({ lore: `|||${text}` });
const inked = (fire: string) => (fire ? { lore: `|||${fire}` } : {});
export const rocket = (r: Rocket, n = 1): Stack => ({ key: 'rocket', n, ...inked(packed(r)) });
export const starred = (s: Star, n = 1): Stack => ({ key: 'star', n, ...inked(star(s)) });

/** How many ticks a rocket lives, with a little luck in it. One in the hand of somebody on wings pulls for as long. */
export const burns = (flight: number, r: { int(a: number, b: number): number }) => 10 * (flight + 1) + r.int(0, 5) + r.int(0, 6);
/** What its stars do to whoever is right next to them. Without a star it hurts nobody. */
export const bang = (r: Rocket) => (r.stars.length ? 5 + 2 * r.stars.length : 0);
/** How far that reaches. */
export const NEAR = 5;

// ------------------------------------------------------------------ making them

/** What a grid makes of paper, gunpowder, dyes and stars: a star, one that fades, or three rockets. */
export function pyrotechnics(grid: readonly Slot[]): Stack | null {
  const got = grid.filter((s): s is Stack => !!s), many = (key: string) => got.filter((s) => s.key === key).length;
  const powder = many(POWDER), paper = many('paper'), stars = got.filter((s) => s.key === 'star');
  if (paper) {
    if (paper > 1 || powder < 1 || powder > 3 || !stars.length || paper + powder + stars.length !== got.length) return null; // plain ones are in the recipe book
    const all = stars.map(starOf);
    return all.includes(null) || all.length > STARS ? null : rocket({ flight: powder, stars: all as Star[] }, BATCH);
  }
  const dyes = got.map((s) => colour(s.key)).filter((c) => c >= 0);
  if (stars.length) { // dyed once more: that is what it fades to
    const s = stars.length === 1 ? starOf(stars[0]) : null;
    return s && dyes.length && dyes.length <= MOST && dyes.length + 1 === got.length ? starred({ ...s, fade: dyes }) : null;
  }
  if (powder !== 1 || !dyes.length || dyes.length > MOST) return null;
  const shapes = got.flatMap((s) => { const i = BURSTS.findIndex((b) => b.from === s.key); return i > 0 ? [i] : []; }), twinkle = many(TWINKLE), trail = many(TRAIL);
  if (shapes.length > 1 || twinkle > 1 || trail > 1 || powder + dyes.length + shapes.length + twinkle + trail !== got.length) return null;
  return starred({ shape: shapes[0] ?? 0, twinkle: twinkle > 0, trail: trail > 0, colours: dyes, fade: [] });
}

const names = (l: readonly number[]) => [...new Set(l)].map((c) => DYES[c]![1].toLowerCase()).join(', ');
const said = (s: Star) => `${BURSTS[s.shape]!.name}, ${names(s.colours)}${s.fade.length ? `, turns ${names(s.fade)}` : ''}${s.trail ? ', with a trail' : ''}${s.twinkle ? ', twinkles' : ''}`;
/** What there is to know about a rocket or a star, line by line. */
export function telling(s: Stack): string[] {
  if (s.key === 'star') { const q = starOf(s); return q ? [said(q)] : []; }
  if (s.key !== 'rocket') return [];
  const { flight, stars } = rocketOf(s), seen = new Map<string, number>();
  for (const q of stars) seen.set(said(q), (seen.get(said(q)) ?? 0) + 1);
  return [`Flight duration ${flight}`, ...[...seen].map(([t, n]) => (n > 1 ? `${n} times ${t.toLowerCase()}` : t))];
}
/** Colours of a stack that has any of its own, as light. */
export const hues = (s: Slot | { lore?: string } | undefined): number[] => { const q = starOf(s); return q ? q.colours : [...new Set(rocketOf(s).stars.flatMap((t) => t.colours))]; };

/** One of each kind, for whoever has everything. The first one is as plain as they come. */
const SAMPLES: readonly [Star, ...Star[]] = [
  { shape: 0, twinkle: false, trail: false, colours: [2], fade: [] }, { shape: 1, twinkle: true, trail: false, colours: [1], fade: [0] }, { shape: 2, twinkle: false, trail: true, colours: [3], fade: [] },
  { shape: 3, twinkle: false, trail: false, colours: [4], fade: [] }, { shape: 4, twinkle: false, trail: true, colours: [5, 6], fade: [0] },
];
export const [SPARK] = SAMPLES;
export const SHOWN = (): Stack[] => [2, 3].map((flight) => rocket({ flight, stars: [] })).concat(SAMPLES.map((s) => rocket({ flight: 2, stars: [s] })), SAMPLES.map((s) => starred(s)));
