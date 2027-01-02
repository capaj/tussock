import type { Matrix4 } from 'three';
import { mat, tone } from '../data/materials.ts';
import type { Skin } from '../render/fur.ts';
import type { Card } from '../render/wings.ts';
import { lerp } from '../core/math.ts';
import type { Act } from './acts.ts';
import type { Shape } from './bodies/stance.ts';
import type { Deed, Phase } from './fade.ts';
import type { Spread } from './pinions.ts';

/** What bodies are made of: bones, boxes with fur on them, and the ways to move them. */

export type V3 = [number, number, number];

export interface Bone { parent: number; at: V3 }
export interface Piece { bone: number; at: V3; tilt?: V3; skin: Skin; tag?: Tag }
/** `coat` takes on the colour of a dye; the others only show on animals that are saddled, tame or angry, or out hunting at night, and on people who blink. A `hem` gives way to the legs. An arrow is on the string (`nock`) while a bow is drawn, a `crop` is there until it is shorn off, the `last` of two of them until the dye says otherwise, and what is `held` as long as there is something to hold. A `rug` has the colour of the dye and is not there without one, `packs` hang on both sides of a beast of burden. A `web` is stretched between two ribs of a wing. A `flask` is in a hand while its owner is angry, or about to throw it. A `hat` is taken off in bed. A `gown` hangs down from the hips, and `lap` is what shows of it instead while its owner sits, or where a knee stretches it. */
export type Tag = 'coat' | 'eye' | 'glow' | 'saddle' | 'tame' | 'mad' | 'gleam' | 'lid' | 'hem' | 'nock' | 'crop' | 'last' | 'held' | 'calm' | 'rug' | 'packs' | 'web' | 'flask' | 'hat' | 'gown' | 'lap';

/** Everything the animation needs to know about a creature in this frame. */
export interface Motion {
  /** Distance walked, drives the gait. For a horse it counts whole rounds of its legs. */
  stride: number;
  /** 0 standing .. 1 full speed. */
  gait: number;
  /** When the hooves of a horse come down, as shares of a stride, while that is not yet what its speed asks for. */
  falls?: readonly number[];
  /** Radians per second it turns by, and metres per second it moves to its left. */
  veer: number;
  side: number;
  /** 0..1 how much it is in the air rather than on the ground, and how fast it rises there. */
  aloft: number;
  rise: number;
  /** Radians by which its nose points down on its way through the air or the water. */
  tilt: number;
  time: number;
  headYaw: number;
  headPitch: number;
  /** 0..1 head down, eating; a wolf sits down instead. */
  graze: number;
  /** 0..1 progress of an attack, 0 = none. */
  strike: number;
  /** Vertical speed while airborne, 0 on the ground. */
  air: number;
  /** 0..1 how hard a wet wolf shakes itself. */
  swell: number;
  sheared: boolean;
  /** Dye index of the wool, -1 = natural. */
  dye: number;
  seed: number;
  saddled: boolean;
  tame: boolean;
  /** Dye index of the collar. */
  collar: number;
  mad: boolean;
  /** 0..1 how angry it looks, and how much it sits. */
  ire: number;
  sit: number;
  /** People only: 0..1 how much they have got used to standing around. */
  idle?: number;
  /** How many metres above its feet it sits: 0 is on the ground. See acts.ts for the rest. */
  seat?: number;
  /** Has something in its hands. */
  held: boolean;
  /** People only: what that is, what they are doing, how much of that is to be seen yet (0..1), and for how many seconds they have been at it. */
  thing?: string | null;
  act?: Act;
  into?: number;
  since?: number;
  /** All of that in case they have only just changed over to it: what they did before still shows beneath. The oldest comes first, and what they do now last. */
  deeds?: readonly Deed[];
  /** What they have had in their hands of late, the oldest first, while their arms still make way for it. Left out when it has been `thing` for a while. */
  grips?: readonly Phase<string | null>[];
  /** How high the water in front of them is, seen from their feet, in metres. Only known while they have to do with it. */
  level?: number;
  /** Carries crates. */
  packed?: boolean;
  /** Its eyes shine in the dark. */
  gleam: boolean;
  /** 0..1 how nicely it asks for something, or how curious it is. */
  beg: number;
  /** 0..1 how much it enjoys being stroked. */
  bliss?: number;
  /** 0..1 how well it feels. */
  mood: number;
  /** Has its eyes closed for longer than a blink. */
  shut?: boolean;
  /** 0..1 how far a pet that sits has lain down to sleep. */
  nap?: number;
  /** 0..1 how far one of the giants has got with dying, which takes them a while. */
  fade?: number;
  /** What the wings of a horse are doing, if it has any. */
  wings?: Spread;
}

/** Stands there and does nothing. */
export const STILL: Motion = { stride: 0, gait: 0, veer: 0, side: 0, aloft: 0, rise: 0, tilt: 0, time: 0, headYaw: 0, headPitch: 0, graze: 0, strike: 0, air: 0, swell: 0, sheared: false, dye: -1, seed: 0, saddled: false, tame: false, collar: 0, mad: false, ire: 0, sit: 0, held: false, gleam: false, beg: 0, mood: 1 };

/** A collar of rope: a ring in the plane across the neck, in which y points to the nape and z to the head. How wide it is depends on the fur of this bone that it goes around, see collar.ts. */
export interface Band {
  bone: number; at: V3; tilt?: V3;
  /** Radians by which the neck gets wider towards the trunk. */
  flare: number;
  radius: number;
  /** Half the size of the tag. */
  tag: V3;
}
/** Feathers that grow from a bone, on the left (1) or on the right of a body. */
export interface Plume { bone: number; side: 1 | -1; card: Card }
/** How such feathers lie: how far their ends bend up, 0..1 how far they are spread, how narrow they have become by sliding over each other, and by which angle they are swept back. */
export interface Fan { bend: number; spread: number; narrow: number; sweep: number }
export interface Body {
  bones: Bone[];
  pieces: Piece[];
  pose: (m: Motion, set: Set) => void;
  /** The feathers of its wings, and how those of a sheet lie. */
  plumes?: Plume[];
  fan?: (m: Motion, sheet: number) => Fan;
  /** The bones that carry something, found out when it is drawn for the first time. */
  used?: readonly number[];
  /** What it wears when it is tame. */
  band?: Band;
  /** Where a rope goes around the neck. */
  knot?: { bone: number; at: V3 };
  /** Where the thing is that it holds, and how large. */
  grip?: { bone: number; at: V3; size: number };
  /** People: what came out of the last pose, and with it where everything is that they hold or work with. */
  shape?: Shape;
}
/** A thing that goes along with a bone: where it is there and how large, and whether it has to be told apart from the ground because it moves. */
export interface Thing { key: string; bone: number; at: Matrix4; moves: boolean }
/** Turns a bone (x, y, z in the order YXZ) and shifts it. */
export type Set = (bone: number, rx: number, ry: number, rz: number, dx?: number, dy?: number, dz?: number) => void;

// ------------------------------------------------------------------ builders

export const BLACK: V3 = [0.012, 0.011, 0.012];
const base: Skin = { half: [0.1, 0.1, 0.1], round: 0.02, fur: 0, density: 220, wool: 0, clump: 0.5, root: [0.2, 0.2, 0.2], tip: [0.5, 0.5, 0.5], second: [0.8, 0.8, 0.8], pattern: 0, comb: [0, -0.4, 0], rough: 0.6, layer: -1, glow: 0 };
export const coat = (half: V3, fur: number, root: V3, tip: V3, o: Partial<Skin> = {}): Skin => ({ ...base, half, fur, root, tip, round: Math.min(...half) * 0.45, ...o });
export const bare = (half: V3, color: V3, o: Partial<Skin> = {}): Skin => ({ ...base, half, density: 1, root: color, tip: color, round: Math.min(...half) * 0.35, ...o });
export const eye = (h: number): Skin => bare([h * 0.5, h * 1.12, h * 1.05], [0.006, 0.005, 0.005], { rough: 0.10, round: h * 0.48, density: 0.22 });
export const both = (f: (s: 1 | -1) => Piece): Piece[] => [f(1), f(-1)];

export class Builder {
  bones: Bone[] = [];
  pieces: Piece[] = [];
  /** Pieces from here on are details. */
  from = 1e9;
  bone(parent: number, x: number, y: number, z: number) { this.bones.push({ parent, at: [x, y, z] }); return this.bones.length - 1; }
  put(bone: number, x: number, y: number, z: number, skin: Skin, tilt?: V3, tag?: Piece['tag']) { this.pieces.push({ bone, at: [x, y, z], skin, tilt, tag }); return this; }
  add(p: Piece[]) { this.pieces.push(...p); return this; }
  /** Whatever is put on in here is too small to be seen from afar. */
  fine(f: () => void) { this.from = this.pieces.length; f(); return this; }
}

/**
 * Stiff legs in diagonal pairs; four bones from `first`, `high` above the ground: left fore, right fore, left hind, right hind. The pair that
 * carries turns by just as much as the animal gets ahead, at a walk as well as at a run (there up to `reach`), so that its feet stay where they
 * are. The other pair is lifted past it, and the back sinks a little whenever the legs are spread.
 */
export const trot = (m: Motion, first: number, rate: number, reach: number, high: number, set: Set) => {
  const p = m.stride * rate, busy = Math.min(1, m.gait * 4), a = busy * lerp(Math.min(0.66, 1 / (high * rate)), reach, m.gait), lift = busy * high * (0.10 + 0.08 * m.gait);
  for (let i = 0; i < 4; i++) { const s = i === 0 || i === 3 ? 1 : -1; set(first + i, s * Math.sin(p) * a - (m.air ? (i < 2 ? -0.5 : 0.5) : 0), 0, 0, 0, lift * Math.max(0, -s * Math.cos(p))); }
  set(0, 0, 0, 0, 0, -high * (1 - Math.cos(Math.sin(p) * a)) * (1 - 0.7 * m.gait));
};
export const breath = (m: Motion) => Math.sin(m.time * 1.7 + m.seed * 6) * 0.006;

// ------------------------------------------------------------------ cloth, leather and metal

export const tan = (half: V3, k = 1, o: Partial<Skin> = {}): Skin => bare(half, tone('leather', 0.105 * k, 0.037 * k, 0.013 * k).color as V3, { layer: mat('leather'), wool: 3.4, round: Math.min(...half) * 0.4, ...o });
export const felt = (half: V3, r: number, g: number, bl: number, o: Partial<Skin> = {}): Skin => bare(half, tone('wool', r, g, bl).color as V3, { layer: mat('wool'), wool: 2.4, round: Math.min(...half) * 0.4, ...o });
export const forged = (half: V3, c: V3 = [1.85, 1.86, 1.92]): Skin => bare(half, c, { layer: mat('metal'), wool: 0.9, round: Math.min(...half) * 0.4 });
export const BRASS: V3 = [2.7, 1.16, 0.6];
/** A seat with flaps, a blanket and stirrups. `y` is the height of the back above the bone, `w` half the width of the barrel. */
export function saddle(b: Builder, bone: number, y: number, w: number, z: number, k: number) {
  const on = (x: number, h: number, d: number, s: Skin, tilt?: V3) => b.put(bone, x, y + h, z + d, s, tilt, 'saddle');
  on(0, 0.004, 0, felt([w * 0.97, 0.022, 0.29 * k], 0.30, 0.055, 0.045)).put(bone, 0, y + 0.012, z, felt([w * 0.985, 0.018, 0.020 * k], 0.62, 0.50, 0.28), undefined, 'saddle');
  for (const s of [1, -1]) { on(s * w, -0.15 * k, 0, felt([0.020, 0.15 * k, 0.29 * k], 0.30, 0.055, 0.045)); on(s * (w + 0.008), -0.285 * k, 0, felt([0.018, 0.018, 0.295 * k], 0.62, 0.50, 0.28)); }
  on(0, 0.050 * k, 0.01, tan([w * 0.66, 0.040 * k, 0.215 * k], 1.1));
  on(0, 0.105 * k, 0.185 * k, tan([w * 0.34, 0.055 * k, 0.040 * k], 0.8), [-0.25, 0, 0]);          // pommel
  on(0, 0.100 * k, -0.195 * k, tan([w * 0.56, 0.055 * k, 0.036 * k], 0.8), [0.35, 0, 0]);          // cantle
  on(0, 0.165 * k, 0.200 * k, forged([0.022 * k, 0.018 * k, 0.026 * k], BRASS));
  for (const s of [1, -1]) {
    on(s * (w + 0.022), -0.11 * k, 0.015, tan([0.016, 0.145 * k, 0.150 * k], 1.0));
    on(s * (w + 0.040), -0.235 * k, 0.035, tan([0.008, 0.130 * k, 0.018 * k], 0.55));
    on(s * (w + 0.044), -0.385 * k, 0.035, forged([0.012, 0.012, 0.062 * k])).put(bone, s * (w + 0.044), y - 0.340 * k, z + 0.035 + 0.055 * k, forged([0.010, 0.045 * k, 0.008]), undefined, 'saddle').put(bone, s * (w + 0.044), y - 0.340 * k, z + 0.035 - 0.055 * k, forged([0.010, 0.045 * k, 0.008]), undefined, 'saddle');
  }
}
/** Straps around the belly. */
export const girth = (b: Builder, bone: number, y: number, low: number, w: number, z: number) => { b.put(bone, 0, low, z, tan([w, 0.010, 0.030], 0.5), undefined, 'saddle'); for (const s of [1, -1]) b.put(bone, s * w, (y + low) / 2, z, tan([0.010, (y - low) / 2, 0.030], 0.5), undefined, 'saddle'); };
