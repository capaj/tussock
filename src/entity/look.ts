/**
 * What somebody looks like: a handful of small whole numbers, so that it fits into a message, a save and the settings of a
 * browser. Nothing in here draws anything, the server knows these lists as well. See clothes.ts for how it is sewn together.
 */
export interface Look {
  /** 0 a man, 1 a woman. */
  frame: number;
  skin: number;
  eyes: number;
  hair: number;
  tint: number;
  beard: number;
  wear: number;
  /** Colours: of what is worn on top, of the trousers or stockings, and of a scarf, a sash or a ribbon. */
  top: number;
  legs: number;
  trim: number;
  hat: number;
  /** One bit for each of the EXTRAS. */
  more: number;
}

type RGB = [number, number, number];

/** Wool and linen: the colour in linear light, and the same bright enough for a dot on the compass. */
export const CLOTHS: readonly { name: string; rgb: RGB; dot: string }[] = [
  { name: 'Ember', rgb: [0.42, 0.10, 0.045], dot: '#f0703a' }, { name: 'Ochre', rgb: [0.36, 0.24, 0.05], dot: '#f2c136' }, { name: 'Moss', rgb: [0.11, 0.20, 0.055], dot: '#a3cc4a' }, { name: 'Lake', rgb: [0.055, 0.10, 0.30], dot: '#5b8cff' },
  { name: 'Foxglove', rgb: [0.26, 0.055, 0.16], dot: '#e04fb0' }, { name: 'Cream', rgb: [0.40, 0.37, 0.31], dot: '#f6ecd2' }, { name: 'Slate', rgb: [0.055, 0.055, 0.062], dot: '#9aa3ad' }, { name: 'Heather', rgb: [0.17, 0.085, 0.30], dot: '#a877ff' },
  { name: 'Rowanberry', rgb: [0.30, 0.030, 0.035], dot: '#f0394a' }, { name: 'Fern', rgb: [0.05, 0.24, 0.14], dot: '#35cf86' }, { name: 'Rose', rgb: [0.46, 0.19, 0.20], dot: '#ff9fae' }, { name: 'Teal', rgb: [0.055, 0.20, 0.23], dot: '#38c8d6' },
  { name: 'Snow', rgb: [0.66, 0.65, 0.62], dot: '#ffffff' }, { name: 'Bark', rgb: [0.135, 0.066, 0.032], dot: '#b67c48' }, { name: 'Midnight', rgb: [0.024, 0.036, 0.092], dot: '#4c63c4' }, { name: 'Coal', rgb: [0.017, 0.017, 0.019], dot: '#59606a' },
];
/** As many of them are handed out to people who never chose one, so that everybody can be told apart. */
export const COLOURS = 12;

/** Trousers and stockings. */
export const TWEEDS: readonly { name: string; rgb: RGB }[] = [
  { name: 'Twill', rgb: [0.155, 0.115, 0.078] }, { name: 'Charcoal', rgb: [0.046, 0.046, 0.052] }, { name: 'Denim', rgb: [0.045, 0.078, 0.155] }, { name: 'Olive', rgb: [0.092, 0.102, 0.042] },
  { name: 'Stone', rgb: [0.27, 0.25, 0.215] }, { name: 'Plum', rgb: [0.125, 0.038, 0.068] }, { name: 'Sand', rgb: [0.37, 0.275, 0.165] }, { name: 'Rust', rgb: [0.21, 0.068, 0.028] },
];
/** The brighter side of the skin, from light to dark. */
export const SKINS: readonly RGB[] = [[0.70, 0.485, 0.37], [0.605, 0.375, 0.255], [0.50, 0.275, 0.168], [0.425, 0.238, 0.128], [0.330, 0.166, 0.082], [0.215, 0.102, 0.052], [0.122, 0.057, 0.032], [0.063, 0.031, 0.020]];
/** Hair from the root to the tip. The last few do not grow like that. */
export const TINTS: readonly { name: string; root: RGB; tip: RGB }[] = [
  { name: 'Black', root: [0.012, 0.009, 0.008], tip: [0.075, 0.055, 0.045] }, { name: 'Dark brown', root: [0.022, 0.011, 0.007], tip: [0.120, 0.062, 0.032] }, { name: 'Brown', root: [0.035, 0.018, 0.010], tip: [0.20, 0.105, 0.052] }, { name: 'Chestnut', root: [0.045, 0.016, 0.008], tip: [0.28, 0.105, 0.042] },
  { name: 'Auburn', root: [0.060, 0.021, 0.009], tip: [0.40, 0.155, 0.055] }, { name: 'Copper', root: [0.110, 0.032, 0.008], tip: [0.66, 0.220, 0.055] }, { name: 'Honey', root: [0.100, 0.055, 0.020], tip: [0.50, 0.310, 0.120] }, { name: 'Blond', root: [0.160, 0.095, 0.035], tip: [0.72, 0.500, 0.220] },
  { name: 'Silver', root: [0.20, 0.19, 0.18], tip: [0.66, 0.64, 0.61] }, { name: 'White', root: [0.42, 0.41, 0.40], tip: [0.92, 0.91, 0.89] }, { name: 'Rose', root: [0.25, 0.050, 0.090], tip: [0.80, 0.270, 0.380] }, { name: 'Sea', root: [0.010, 0.090, 0.100], tip: [0.070, 0.420, 0.440] }, { name: 'Violet', root: [0.050, 0.020, 0.120], tip: [0.300, 0.140, 0.560] },
];
const NATURAL = 10;
export const EYES: readonly { name: string; rgb: RGB }[] = [{ name: 'Brown', rgb: [0.090, 0.036, 0.013] }, { name: 'Hazel', rgb: [0.170, 0.105, 0.030] }, { name: 'Green', rgb: [0.060, 0.200, 0.070] }, { name: 'Blue', rgb: [0.060, 0.180, 0.420] }, { name: 'Grey', rgb: [0.190, 0.235, 0.270] }, { name: 'Amber', rgb: [0.360, 0.160, 0.025] }];

export const FRAMES = ['Man', 'Woman'] as const;
export const HAIRS = ['Bald', 'Cropped', 'Tousled', 'Parted', 'Swept back', 'Bob', 'Long', 'Ponytail', 'Bun', 'Plaits', 'Curls'] as const;
export const BEARDS = ['None', 'Stubble', 'Moustache', 'Short beard', 'Full beard', 'Long beard'] as const;
export const WEARS = ['Traveller', 'Jumper', 'Shirt', 'Dungarees', 'Tunic', 'Dress', 'Long coat'] as const;
export const HATS = ['None', 'Straw hat', 'Felt hat', 'Knitted cap', 'Headscarf', 'Wreath'] as const;
export const EXTRAS = ['Satchel', 'Bedroll', 'Gloves', 'Scarf', 'Glasses', 'Freckles', 'Earrings', 'Cloak'] as const;
export type Extra = (typeof EXTRAS)[number];
export const bit = (e: Extra) => 1 << EXTRAS.indexOf(e);
export const has = (l: Look, e: Extra) => (l.more & bit(e)) !== 0;

/** How many choices there are for each of the numbers, in the order in which they travel. */
export const CHOICES: Readonly<Record<keyof Look, number>> = { frame: FRAMES.length, skin: SKINS.length, eyes: EYES.length, hair: HAIRS.length, tint: TINTS.length, beard: BEARDS.length, wear: WEARS.length, top: CLOTHS.length, legs: TWEEDS.length, trim: CLOTHS.length, hat: HATS.length, more: 1 << EXTRAS.length };
const FIELDS = Object.keys(CHOICES) as (keyof Look)[];

const of = (frame: number, skin: number, eyes: number, hair: (typeof HAIRS)[number], tint: string, beard: (typeof BEARDS)[number], wear: (typeof WEARS)[number], top: string, legs: string, trim: string, hat: (typeof HATS)[number], ...more: Extra[]): Look => ({
  frame, skin, eyes, hair: HAIRS.indexOf(hair), tint: TINTS.findIndex((t) => t.name === tint), beard: BEARDS.indexOf(beard), wear: WEARS.indexOf(wear), top: CLOTHS.findIndex((c) => c.name === top), legs: TWEEDS.findIndex((c) => c.name === legs), trim: CLOTHS.findIndex((c) => c.name === trim), hat: HATS.indexOf(hat), more: more.reduce((n, e) => n | bit(e), 0),
});
/** People to start from. */
export const AVATARS: readonly { name: string; look: Look }[] = [
  { name: 'Juniper', look: of(1, 1, 2, 'Plaits', 'Copper', 'None', 'Traveller', 'Fern', 'Twill', 'Ochre', 'None', 'Satchel', 'Gloves', 'Freckles') },
  { name: 'Rowan', look: of(0, 2, 0, 'Tousled', 'Auburn', 'None', 'Traveller', 'Teal', 'Twill', 'Rowanberry', 'None', 'Satchel', 'Bedroll', 'Gloves') },
  { name: 'Saffi', look: of(1, 6, 0, 'Curls', 'Black', 'None', 'Dress', 'Ochre', 'Plum', 'Rowanberry', 'None', 'Earrings') },
  { name: 'Bram', look: of(0, 1, 3, 'Cropped', 'Copper', 'Full beard', 'Dungarees', 'Cream', 'Denim', 'Rowanberry', 'Straw hat') },
  { name: 'Maren', look: of(1, 0, 3, 'Long', 'Blond', 'None', 'Long coat', 'Midnight', 'Stone', 'Rowanberry', 'None', 'Scarf', 'Gloves') },
  { name: 'Tarek', look: of(0, 4, 0, 'Swept back', 'Black', 'Short beard', 'Tunic', 'Rowanberry', 'Sand', 'Ochre', 'None', 'Satchel') },
  { name: 'Odile', look: of(1, 2, 4, 'Bun', 'Silver', 'None', 'Dress', 'Heather', 'Charcoal', 'Cream', 'None', 'Glasses', 'Scarf') },
  { name: 'Emeka', look: of(0, 7, 0, 'Cropped', 'Black', 'Stubble', 'Jumper', 'Ember', 'Charcoal', 'Cream', 'None') },
  { name: 'Wren', look: of(1, 3, 0, 'Bob', 'Black', 'None', 'Dungarees', 'Rose', 'Denim', 'Cream', 'None') },
  { name: 'Anselm', look: of(0, 1, 4, 'Swept back', 'White', 'Long beard', 'Long coat', 'Slate', 'Olive', 'Ember', 'Felt hat', 'Gloves') },
  { name: 'Tamsin', look: of(1, 4, 1, 'Ponytail', 'Dark brown', 'None', 'Shirt', 'Snow', 'Olive', 'Lake', 'None', 'Bedroll') },
  { name: 'Joss', look: of(0, 0, 2, 'Parted', 'Honey', 'None', 'Jumper', 'Lake', 'Stone', 'Snow', 'None', 'Glasses') },
];

const fits = (v: unknown, n: number): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < n;
export const pack = (l: Look): number[] => FIELDS.map((k) => l[k]);
/** Reads a look from somewhere that cannot be trusted; whatever does not exist becomes what `or` has there. */
export function unpack(from: unknown, or: Look = AVATARS[1]!.look): Look {
  const list = Array.isArray(from) ? from : [], l = { ...or };
  FIELDS.forEach((k, i) => { if (fits(list[i], CHOICES[k])) l[k] = list[i]; });
  return l;
}
export const same = (a: Look, b: Look) => FIELDS.every((k) => a[k] === b[k]);

/** Somebody nobody has seen before. `r` gives numbers from 0 to 1. */
export function surprise(r: () => number): Look {
  const any = (n: number) => Math.min(n - 1, Math.floor(r() * n)), often = (p: number) => r() < p, frame = any(2), skin = any(SKINS.length), top = any(CLOTHS.length);
  const hair = frame ? 3 + any(8) : often(0.12) ? 0 : often(0.85) ? 1 + any(4) : 6 + any(5), wear = frame ? any(WEARS.length) : [0, 1, 2, 3, 4, 6][any(6)]!;
  let more = 0;
  for (const [e, p] of [['Satchel', 0.3], ['Bedroll', 0.2], ['Gloves', 0.4], ['Scarf', 0.2], ['Glasses', 0.2], ['Freckles', skin < 3 ? 0.35 : 0.05], ['Earrings', frame ? 0.35 : 0.08], ['Cloak', 0.12]] as const) if (often(p)) more |= bit(e);
  return { frame, skin, eyes: skin > 4 && often(0.8) ? 0 : any(EYES.length), hair, tint: often(0.9) ? (skin > 4 ? any(3) : any(NATURAL)) : NATURAL + any(TINTS.length - NATURAL), beard: often(0.5) ? 0 : 1 + any(BEARDS.length - 1), wear, top, legs: any(TWEEDS.length), trim: (top + 1 + any(CLOTHS.length - 1)) % CLOTHS.length, hat: often(0.65) ? 0 : 1 + any(HATS.length - 1), more };
}
/** One of the people to start from, but in a colour of their own: for everybody who has not chosen yet. */
export const stranger = (n: number): Look => ({ ...AVATARS[n % AVATARS.length]!.look });
