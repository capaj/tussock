import { Rng } from '../core/math.ts';
import type { SoundKind } from '../world/blocks.ts';
import { birdsong, buzz } from './birdsong.ts';
import { drone } from './household.ts';
import { instrument, midi, pianoKey, type Voice } from './records.ts';
import { EVENTS, RATE, cricket, crumble, droplets, filter, frog, hoof, key, knock, loop, note, owl, put, rainfall, song, touch, type Mouth, type Wave } from './synth.ts';
import { SOUNDS, speak } from './voices.ts';

const shaped = (a: Wave, f: (t: number) => number) => { for (let i = 0; i < a.length; i++) a[i]! *= f(i / RATE); return a; };
/** What never stops in the background: each of them is a loop. */
const AIR: Record<string, () => Wave> = {
  wind: () => loop(9, new Rng(12), (a) => filter(filter(a, 'low', 620, 0.6), 'high', 90, 0.6)),
  leaves: () => loop(8, new Rng(13), (a) => shaped(filter(a, 'band', 4600, 0.45), (t) => 0.55 + 0.45 * Math.sin(t * 2.1) * Math.sin(t * 0.77 + 1))),
  water: () => loop(7, new Rng(14), (a) => shaped(filter(filter(a, 'low', 1500, 0.6), 'high', 260, 0.6), (t) => 0.75 + 0.25 * Math.sin(t * 3.7) * Math.sin(t * 5.3))),
  deep: () => loop(9, new Rng(15), (a) => filter(filter(a, 'low', 130, 1.2), 'low', 180, 0.7)),
  /** The air past wings. */
  rush: () => loop(6, new Rng(16), (a) => shaped(filter(filter(a, 'band', 760, 0.5), 'high', 170, 0.6), (t) => 0.82 + 0.18 * Math.sin((t * Math.PI * 2) / 3) * Math.sin((t * Math.PI * 2) / 2 + 1))),
  /** Rain on the land, and close by. */
  rain: () => rainfall(new Rng(12)), drops: () => droplets(new Rng(82)),
};
const by = (make: (kind: SoundKind, r: Rng) => Wave) => (kind: string, k: string) => make(kind as SoundKind, new Rng(Number(k) * 131 + 17));

/** The first word of a name says what kind of sound it is, the others which one. */
const MAKERS: Record<string, (a: string, b: string, c: string) => Wave | undefined> = {
  step: by(touch), hoof: by(hoof), dig: by(knock), break: by(crumble), put: by(put),
  sound: (name, k) => SOUNDS[name]?.(new Rng(Number(k) * 77 + 5)),
  voice: (who, what, k) => speak(who, what as Mouth, new Rng(Number(k) * 919 + 3)),
  bird: (who, what, k) => birdsong(who, what, Number(k)),
  hum: (kind) => drone(kind) ?? buzz(kind),
  /** What the music in the background is played on, and the piano that stands in somebody's room. */
  felt: (n) => key(midi(Number(n)), new Rng(Number(n))), piano: (n) => pianoKey(Number(n)), note: (voice, n) => note(voice, Number(n), new Rng(9)), record: (voice, n) => instrument(voice as Voice, Number(n)),
  song: (k) => song(Number(k) * 37 + 1), owl: (k) => owl(Number(k) + 2), cricket: (k) => cricket(Number(k) + 9), frog: (k) => frog(Number(k) + 1), drip: (k) => EVENTS.drip!(new Rng(Number(k) * 29 + 7)),
  air: (what) => AIR[what]?.(),
};

/** Works out a sound. The same name always stands for the same one. null: there is none of that name. */
export function made(name: string): Wave | null {
  const [what = '', a = '', b = '', c = ''] = name.split(':');
  try { return MAKERS[what]?.(a, b, c) ?? null; } catch (e) { console.error(name, e); return null; }
}
