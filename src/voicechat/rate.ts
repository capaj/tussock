/** Samples to each side that count for a new one, and how finely the places between two samples are told apart. */
const HALF = 8, PHASES = 128;

/** Weights of the samples around a place, for every place between two of them. `cut`: what is higher than this share of all pitches is left out. */
function kernel(cut: number, half: number): Float32Array {
  const t = new Float32Array((PHASES + 1) * half * 2);
  for (let p = 0; p <= PHASES; p++) {
    const row = t.subarray(p * half * 2, (p + 1) * half * 2);
    let sum = 0;
    for (let k = 0; k < half * 2; k++) {
      const d = k - half + 1 - p / PHASES, x = Math.PI * d * cut, w = Math.abs(d) >= half ? 0 : 0.42 + 0.5 * Math.cos((Math.PI * d) / half) + 0.08 * Math.cos((2 * Math.PI * d) / half);
      sum += row[k] = (Math.abs(x) < 1e-6 ? 1 : Math.sin(x) / x) * w;
    }
    for (let k = 0; k < half * 2; k++) row[k]! /= sum; // as loud as before
  }
  return t;
}

/** Reads sound at another pace than it was written: microphones, loudspeakers and Opus all count the samples of a second differently. */
export class Reader {
  /** How far one step goes, in samples. */
  readonly step: number;
  /** Samples that have to be there before and after the place that is read. */
  readonly half: number;
  private readonly table: Float32Array;
  constructor(from: number, to: number) {
    const cut = Math.min(1, to / from) * 0.94;
    this.step = from / to; this.half = Math.ceil(HALF * Math.max(1, from / to)); this.table = kernel(cut, this.half);
  }
  read(l: Float32Array, at: number): number {
    const i = Math.floor(at), { half, table } = this, n = half * 2, row = Math.round((at - i) * PHASES) * n, from = i - half + 1;
    let v = 0;
    for (let k = 0; k < n; k++) v += l[from + k]! * table[row + k]!;
    return v;
  }
}

/** Collects sound as it comes in, at any pace, and hands it out in pieces of the same length at the pace that is wanted. */
export class Resampler {
  private readonly reader: Reader;
  private readonly size: number;
  private readonly line: Float32Array;
  private piece: Float32Array<ArrayBuffer>;
  /** How much of the line is filled, where the next sample is read, and how much of the piece is done. */
  private n: number;
  private at: number;
  private done = 0;
  constructor(from: number, to: number, size: number) {
    this.reader = new Reader(from, to); this.size = size;
    this.line = new Float32Array(8192); this.piece = new Float32Array(size);
    this.n = this.at = this.reader.half;
  }
  put(sound: Float32Array, out: (piece: Float32Array<ArrayBuffer>) => void) {
    const { reader: r, line, size } = this;
    for (let from = 0; from < sound.length; from += 1024) {
      const part = sound.subarray(from, from + 1024);
      line.set(part, this.n);
      this.n += part.length;
      while (this.at + r.half < this.n) {
        this.piece[this.done++] = r.read(line, this.at);
        this.at += r.step;
        if (this.done === size) { const p = this.piece; this.piece = new Float32Array(size); this.done = 0; out(p); }
      }
      const old = Math.max(0, Math.floor(this.at) - r.half);
      line.copyWithin(0, old, this.n);
      this.n -= old; this.at -= old;
    }
  }
}
