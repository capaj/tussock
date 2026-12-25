import { PIECE } from './packet.ts';

/** How loud 20 ms are at their loudest moment, in dB below the loudest there can be. */
export function loudness(sound: Float32Array): number {
  const part = sound.length / 4;
  let most = 0;
  for (let i = 0; i < 4; i++) { let sum = 0; for (let k = i * part; k < (i + 1) * part; k++) sum += sound[k]! ** 2; most = Math.max(most, sum / part); }
  return Math.max(-90, 10 * Math.log10(most + 1e-12));
}

/** How long it stays open: after the key is up, and after the last word. As in Simple Voice Chat, in pieces. */
const UP = 100 / PIECE, QUIET = 500 / PIECE;
/** So many loud pieces make a word and not a knock, and so many before it are part of it. */
const WORD = 2, BEFORE = 4;

/** Decides which pieces of what the microphone hears are passed on: while a key is held, or as soon as somebody speaks. */
export class Gate {
  /** Whether a key has to be held, and which level counts as speech otherwise, in dB. */
  push = true;
  level = -50;
  muted = false;
  /** The key is down. */
  held = false;
  open = false;
  private left = 0;
  private loud = 0;
  private readonly past: Float32Array[] = [];

  /** What goes out now that this piece has come in, and whether nothing follows for the moment. With a key, nothing from before it went down goes out. */
  hear(piece: Float32Array, db = loudness(piece)): { out: Float32Array[]; last: boolean } {
    const { past } = this;
    this.loud = db >= this.level ? this.loud + 1 : 0;
    const wants = !this.muted && (this.push ? this.held : this.open ? this.loud > 0 : this.loud >= WORD), was = this.open;
    if (wants) this.left = this.push ? UP : QUIET; else if (this.muted) this.left = 0; else this.left--;
    this.open = wants || (was && this.left > 0);
    if (!was && !this.push) { past.push(piece); if (past.length > BEFORE) past.shift(); }
    if (!this.open) { if (this.push || this.muted) past.length = 0; return { out: [], last: was }; }
    return { out: was || this.push ? [piece] : past.splice(0), last: false };
  }
  /** Nothing of what was heard so far counts any more. */
  reset() { this.open = this.held = false; this.left = this.loud = this.past.length = 0; }
}
