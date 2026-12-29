import { MATERIALS, mat } from './materials.ts';

/** Dye colours, also used to tint wool, beds and whatever else is upholstered. */
export const DYES = [
  ['white', 'White', 0.86, 0.86, 0.84], ['ochre', 'Ochre', 0.75, 0.42, 0.08], ['russet', 'Russet', 0.46, 0.10, 0.05], ['rose', 'Rose', 0.80, 0.30, 0.38],
  ['moss', 'Moss', 0.20, 0.33, 0.07], ['teal', 'Teal', 0.05, 0.33, 0.36], ['indigo', 'Indigo', 0.08, 0.11, 0.42], ['charcoal', 'Charcoal', 0.05, 0.05, 0.06],
] as const;

/** What a joiner can do to wood: four kinds as they grew, a stain, two paints and a black polish. Colours are linear, the last number says how it shines, see PALETTE. */
export const FINISHES = [
  ['oak', 'Oak', 0.393, 0.200, 0.080, 0], ['birch', 'Birch', 0.640, 0.465, 0.262, 0], ['pine', 'Pine', 0.500, 0.250, 0.085, 0], ['blossom', 'Cherry', 0.255, 0.066, 0.031, 0.40],
  ['walnut', 'Walnut', 0.105, 0.047, 0.023, 0.42], ['white', 'White', 0.780, 0.750, 0.680, 1.42], ['sage', 'Sage', 0.255, 0.335, 0.235, 1.46], ['ebony', 'Ebony', 0.0150, 0.0135, 0.0125, 0.26],
] as const;

export type Shade = [r: number, g: number, b: number, sheen: number];
/**
 * What the `tint` of a box stands for: a colour that multiplies the material, and what was done to the surface.
 * Sheen 0 leaves it as the material is, up to 1 it is polished or varnished to that roughness, above 1 it is painted and only a hint of the grain is left, or glazed (up to GLOSSY above 1) and hardly anything is.
 */
export const PAINTED = 0.3, GLAZED = 0.12, GLOSSY = 0.25;
export const PALETTE: Shade[] = Array.from({ length: 92 }, () => [1, 1, 1, 0]);
const set = (i: number, r: number, g: number, b: number, sheen = 0) => { PALETTE[i] = [r, g, b, sheen]; };
/** The same for a colour one wants to end up with on a certain material. */
const onto = (i: number, material: string, r: number, g: number, b: number, sheen = 0) => {
  const k = sheen <= 1 ? 1 : sheen < 1 + GLOSSY ? GLAZED : PAINTED, m = MATERIALS[mat(material)]!.mean.map((c) => 0.5 * (1 - k) + c * k); set(i, r / m[0]!, g / m[1]!, b / m[2]!, sheen);
};
set(1, 0.95, 0.50, 0.30); // copper
set(2, 0.78, 0.79, 0.82); // iron
set(3, 0.21, 0.41, 0.135); // cactus ribs
set(4, 0.085, 0.20, 0.06); // and the grooves between them
set(5, 0.62, 0.40, 0.20); // lamp glass without light
set(6, 0.27, 0.28, 0.31); // blackened iron
set(7, 2.15, 0.6, 0.025); // honey
set(8, 1.05, 0.46, 0.05); // resin
set(9, 1.25, 0.30, 0.16); // red paint on wood
/** Dyed cloth, eight in a row. */
export const DYED = 10;
DYES.forEach((d, i) => set(DYED + i, d[2] / 0.72, d[3] / 0.72, d[4] / 0.72));
/** The palette's colours of metal that is not beaten but polished: silver behind glass, and copper. */
export const SILVER = 18, POLISHED = 19;
set(SILVER, 0.62, 0.67, 0.65); // the glass of mirrors
set(POLISHED, 0.82, 0.40, 0.21); // and the edge around it
/** Finishes of fine wood, eight in a row. */
export const FINISH = 20;
FINISHES.forEach((f, i) => onto(FINISH + i, 'fine_wood', f[2], f[3], f[4], f[5]));
/** Metal without dents. */
export const BRASS = 28, STEEL = 29, CHROME = 30, GOLD = 31;
onto(BRASS, 'metal', 0.72, 0.47, 0.165, 0.24);
onto(STEEL, 'metal', 0.045, 0.045, 0.048, 0.34);
onto(CHROME, 'metal', 0.60, 0.61, 0.63, 0.13);
onto(GOLD, 'metal', 0.80, 0.50, 0.13, 0.33);
/** Glazed ware and enamel, eight in a row; the first one is white porcelain. */
export const GLAZE = 32;
DYES.forEach((d, i) => onto(GLAZE + i, 'plaster', i ? d[2] * 0.92 : 0.82, i ? d[3] * 0.92 : 0.815, i ? d[4] * 0.92 : 0.79, 1.10));
/** Leaves of plants in pots, on leather. */
export const LEAFY = 40, LEAFDARK = 41, LEAFPALE = 42;
onto(LEAFY, 'leather', 0.060, 0.170, 0.026, 0.42);
onto(LEAFDARK, 'leather', 0.022, 0.082, 0.020, 0.50);
onto(LEAFPALE, 'leather', 0.200, 0.330, 0.085, 0.45);
/** Paper, cane, fired clay, polished stone. */
export const PAGE = 43, CANE = 44, CLAY = 45, NERO = 46, SOOT = 47, ROSY = 48, VERDE = 49, WAX = 50;
onto(PAGE, 'plaster', 0.76, 0.70, 0.57);
onto(CANE, 'wicker', 0.47, 0.27, 0.105);
onto(CLAY, 'plaster', 0.47, 0.185, 0.085);
onto(NERO, 'marble', 0.022, 0.022, 0.025, 0.10);
onto(SOOT, 'stone', 0.030, 0.027, 0.025);
onto(ROSY, 'marble', 0.62, 0.36, 0.31, 0.12);
onto(VERDE, 'marble', 0.075, 0.150, 0.105, 0.12);
onto(WAX, 'plaster', 0.80, 0.74, 0.60, 0.38);
/** Clear glass, cut like crystal; charred wood; the shellac of records. */
export const CLEAR = 51, CHAR = 52, SHELLAC = 53;
onto(CLEAR, 'ice', 0.62, 0.66, 0.68, 0.05);
onto(CHAR, 'oak_bark', 0.022, 0.018, 0.016);
onto(SHELLAC, 'plaster', 0.012, 0.012, 0.013, 1.22);
/** Whitewash: plaster by itself is a warm grey, and white dye does not change that. */
export const LIME = 54;
onto(LIME, 'plaster', 0.80, 0.785, 0.75);
/** Waxed red paper around a stick of what blows up. */
export const WRAPPER = 55;
onto(WRAPPER, 'plaster', 0.50, 0.040, 0.024, 0.52);
/** Tanned and dyed leather, eight in a row like the cloth, but darker as hides are. */
export const HIDE = 56;
([[0.56, 0.49, 0.38], [0.36, 0.165, 0.050], [0.175, 0.034, 0.022], [0.40, 0.15, 0.15], [0.048, 0.098, 0.034], [0.018, 0.092, 0.104], [0.024, 0.032, 0.110], [0.022, 0.020, 0.020]] as const).forEach((c, i) => onto(HIDE + i, 'leather', c[0], c[1], c[2], 0.46));
/** What grows in the Nether: crimson and warped, each on the ground, as a trunk and as a cap. */
export const CRIMSON = 64, WARPED = 65, STEMS = 66, CAPS = 68;
onto(CRIMSON, 'moss', 0.300, 0.018, 0.022);
onto(WARPED, 'moss', 0.022, 0.215, 0.190);
onto(STEMS, 'pine_bark', 0.175, 0.040, 0.062);
onto(STEMS + 1, 'pine_bark', 0.030, 0.165, 0.160);
onto(CAPS, 'wart', 0.330, 0.010, 0.012);
onto(CAPS + 1, 'wart', 0.012, 0.250, 0.235);
/** Of the End: bricks of its stone, the plants on its islands, the trim and the eyes of the frames, and what the dragon leaves behind. */
export const PALE = 70, CHORUS = 71, BLOOM = 72, JADE = 73, IRIS = 74, SHELL = 75, WARDED = 76;
onto(PALE, 'ashlar', 0.690, 0.700, 0.430);
onto(CHORUS, 'wart', 0.215, 0.095, 0.235);
onto(BLOOM, 'wart', 0.560, 0.420, 0.590);
onto(JADE, 'end_stone', 0.060, 0.215, 0.165);
onto(IRIS, 'crystal', 0.070, 0.300, 0.190);
onto(SHELL, 'obsidian', 0.010, 0.006, 0.016, 0.30);
onto(WARDED, 'metal', 0.105, 0.112, 0.122, 0.42);
/** Blackstone as it was found, as masonry and as masonry that has cracked; and the shells of what lives in the cities of the End, and the window glass there. */
export const BLACKSTONE = 77, BLACKBRICK = 78, BLACKRUBBLE = 79, VIOLET = 80, MAGENTA = 81;
onto(BLACKSTONE, 'stone', 0.040, 0.033, 0.040);
onto(BLACKBRICK, 'ashlar', 0.041, 0.034, 0.042);
onto(BLACKRUBBLE, 'rubble', 0.036, 0.030, 0.036);
onto(VIOLET, 'plaster', 0.300, 0.165, 0.300, 0.52);
set(MAGENTA, 0.62, 0.10, 0.53); // light that has come through it
/** The bronze grain of debris, folded black metal, soil and carved stone. */
export const DEBRIS = 82, ALLOY = 83, SOIL = 84, CARVED = 85;
onto(DEBRIS, 'pine_bark', 0.18, 0.082, 0.060, 0.38);
onto(ALLOY, 'metal', 0.083, 0.065, 0.088, 0.24);
onto(SOIL, 'dirt', 0.097, 0.065, 0.057);
onto(CARVED, 'ashlar', 0.32, 0.335, 0.36, 0.34);
/** Pumpkins and melons: their skins, what the light shows through in a face, and the dark in one without a light; and dry stalks. */
export const RIND = 86, DARKRIND = 87, PALERIND = 88, FLESH = 89, HOLLOW = 90, STALK = 91;
onto(RIND, 'plaster', 0.62, 0.205, 0.022, 0.36);
onto(DARKRIND, 'plaster', 0.030, 0.105, 0.022, 0.40);
onto(PALERIND, 'plaster', 0.215, 0.345, 0.085, 0.40);
onto(FLESH, 'plaster', 0.95, 0.62, 0.20);
onto(HOLLOW, 'plaster', 0.030, 0.011, 0.003);
onto(STALK, 'pine_bark', 0.150, 0.165, 0.052);
