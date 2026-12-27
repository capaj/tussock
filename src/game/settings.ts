import { AVATARS, pack, unpack, type Look } from '../entity/look.ts';

export type Tier = 'lowest' | 'low' | 'medium' | 'high' | 'ultra';
export type VrAction = 'buttons' | 'swings';
export interface Settings {
  /** What others call the player. */
  name: string;
  /** What the player looks like, see look.ts, and when they chose that, 0 = never. */
  look: number[];
  since: number;
  quality: Tier | 'auto';
  /** Tier the automatic mode settled on last time. */
  auto: Tier | null;
  fov: number;
  sensitivity: number;
  /** How fast the right stick of a controller turns the view. */
  stick: number;
  invert: boolean;
  bobbing: boolean;
  /** On a touch screen and in a headset: climbs single blocks without a jump. */
  hop: boolean;
  /** In a headset: the stick turns the view smoothly and not by an eighth at a time, … */
  smooth: boolean;
  /** … walking goes to where the left hand points and not to where the player looks, … */
  points: boolean;
  /** … the left hand digs, … */
  lefty: boolean;
  /** … the edges of the view go dark while the stick moves the player, … */
  blinkers: boolean;
  /** How to mine and fight in VR. The old optional swing shortcut was on by default, so it cannot tell us what somebody chose. */
  vrAction: VrAction | null;
  /** … and the interface is that large: what is easy to read on a screen is small in there. `scale` is for the screen. */
  large: number;
  fps: boolean;
  scale: number;
  master: number;
  effects: number;
  ambient: number;
  music: number;
  /** How loud other players are, 1 = as they are. */
  voices: number;
}
export const DEFAULTS: Settings = { name: '', look: [], since: 0, quality: 'auto', auto: null, fov: 74, sensitivity: 1, stick: 1, invert: false, bobbing: true, hop: true, smooth: true, points: false, lefty: false, blinkers: false, vrAction: null, large: 1.2, fps: false, scale: 1, master: 0.8, effects: 1, ambient: 0.8, music: 0.5, voices: 1 };
const KEY = 'tussock.settings';

export function loadSettings(): Settings {
  let s = { ...DEFAULTS };
  try { s = { ...s, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>) }; } catch { /* then as if for the first time */ }
  if (s.vrAction !== 'buttons' && s.vrAction !== 'swings') s.vrAction = null;
  // somebody new looks like one of the ready-made people until they choose for themselves
  if (!Array.isArray(s.look) || !s.look.length) { s.look = pack(AVATARS[Math.floor(Math.random() * AVATARS.length)]!.look); s.since = 0; storeSettings(s); }
  return s;
}
export const lookOf = (s: Settings): Look => unpack(s.look);
/** Keeps a new look. It counts as newer than any before, even if the clock of this computer was turned back. */
export function wear(s: Settings, look: Look) { s.look = pack(look); s.since = Math.max(Date.now(), s.since + 1); storeSettings(s); }
export function storeSettings(s: Settings) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private windows may refuse; the settings then last for this visit */ } }
