import type { Fx, Noises } from '../../game/stage.ts';
import type { Act } from '../acts.ts';
import type { Motion, V3 } from '../flesh.ts';
import { BEASTS } from './clips/beasts.ts';
import { CRAFTS } from './clips/craft.ts';
import { FIELDS } from './clips/field.ts';
import { HOMES } from './clips/home.ts';
import { PLAYS } from './clips/play.ts';
import { RESTS } from './clips/rest.ts';
import { SOCIALS } from './clips/social.ts';
import { TABLES } from './clips/table.ts';
import { PONDS } from './clips/water.ts';
import { WOODS } from './clips/woods.ts';
import type { Stance } from './stance.ts';

/*
 * What everything that people do looks and sounds like. The server only says what somebody is at; everybody's own computer knows how that goes. A clip
 * gets the stance they would have anyway, standing, walking or sitting, and changes what it has to: somebody who carries something keeps walking.
 */

/** A moment in what somebody does. */
export interface Beat {
  m: Motion;
  /** Seconds on a clock that never stops, for each of them another one unless the clip says `clock`, and since they began with this. */
  t: number; since: number;
  /** 0..1: how far they have got with this round of it, and how many rounds there were before. */
  u: number; n: number;
  /** 0..1, for each of them another number that never changes. */
  seed: number;
  /** 0..1: how much they sit, and how much they walk. */
  sit: number; busy: number;
  /** How many metres ahead of them it is, if it is something further away, see errands.ts; and how high the water there is, seen from their feet. */
  far: number; level: number;
}
/** Where somebody is who makes a noise or lets chips fly. */
export interface Scene {
  fx: Fx; audio: Noises;
  /** What they have in their hands, how many rounds there were before, the number that is theirs, and the rest as in Beat. */
  held: string | null; n: number; seed: number; far: number; level: number;
  /** Where in the world something is `side` metres to their left, `up` above their feet and `ahead` of them. */
  at(side: number, up: number, ahead: number): V3;
  /** Where their left (0) or right (1) hand is. */
  hand(i: 0 | 1): V3;
  /** What stands there. */
  voxel(side: number, up: number, ahead: number): number;
  /** The way they look: x and z. */
  ahead: [number, number];
}
export interface Clip {
  /** Seconds one round takes, if it goes round and round. Otherwise only `since` and `t` count. */
  round?: number;
  /** The rounds follow the clock that never stops, which is the same for all of them, and not the moment they began: whoever plays, dances or claps is in step with the others. */
  clock?: boolean;
  /** What they have in their hands only says what it is about, and is not to be seen like that: the clip shows something of its own instead, if anything. */
  bare?: boolean;
  pose(s: Stance, b: Beat): void;
  /** What is to be heard or seen at which moment of each round, 0..1, or after how many seconds if it does not go round. */
  cues?: readonly (readonly [at: number | ((b: Beat) => number), play: (e: Scene) => void])[];
}

export const CLIPS: Partial<Record<Act, Clip>> = { ...WOODS, ...PONDS, ...FIELDS, ...BEASTS, ...CRAFTS, ...TABLES, ...HOMES, ...RESTS, ...SOCIALS, ...PLAYS };
