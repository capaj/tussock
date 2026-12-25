import { FRAME, PIECE, RATE, ahead } from './packet.ts';
import { Reader } from './rate.ts';

/** How long a voice waits before it is heard, in ms: at least, at most, until something is known about its line, and what is added to what the line needs. */
const LEAST = 40, MOST = 240, FIRST = 60, SPARE = 15;
/** Over how many pieces the line is watched, which share of them has to be in time, and how many do not count where somebody begins: they come all at once. */
const WATCHED = 150, INTIME = 0.98, BEGIN = 4;
/** How much later or earlier than needed a voice may be before something is done about it, while it speaks and in a pause, from when on it hurries, and from when on what is old is left out. In ms. */
const LOOSE = 25, CLOSE = 8, HURRY = 100, FAR = 400;
/** Between two changes to a voice that is not in a hurry there are so many pieces without one. */
const CALM = 3;
/** In samples: how long two sounds blend into each other, the shortest and the longest wave of a voice, and how much of the past stays at hand. */
const BLEND = 240, SHORT = 120, WAVE = FRAME - BLEND, PAST = FRAME + 32;
/** How much quieter than the voice a pause is, and how loud a voice may be, 1 = as loud as it gets. Whoever shouts into the microphone is turned down to that. */
const PAUSE = 0.09, LOUD = 0.2;

interface Piece { n: number; pcm: Float32Array }
const power = (s: Float32Array) => { let v = 0; for (const x of s) v += x * x; return Math.sqrt(v / s.length); };

/**
 * One voice on its way to the loudspeakers. The network brings its pieces in fits and starts, so they wait here just as long as it takes for nearly all of them to
 * be in time. When a voice has fallen behind, its pauses get shorter and here and there a single wave of it is left out; when it is too early it is the other way round.
 */
export class Flow {
  private readonly reader: Reader;
  private readonly wait: Piece[] = [];
  /** What is being read, how much of that there is, and where. */
  private readonly line = new Float32Array(PAST + 4 * FRAME);
  private n = 0;
  private at = 0;
  /** It is being heard. Otherwise: when the first of those that wait may begin. */
  private runs = false;
  private due = 0;
  /** What is heard now was made up, because nothing came in time. */
  private made = false;
  /** Whoever speaks has said that nothing follows for now. */
  private ends = true;
  private fresh = 0;
  private calm = 0;
  private speech = 0;
  /** How much of the voice is left after it was turned down. */
  private soft = 1;
  /** The number of the newest piece, and when it was said, by a clock of which only the pace is known. How much later than that the last ones have arrived, and the quickest of them. */
  private newest = -1;
  private said = 0;
  private readonly late: number[] = [];
  private soonest = 0;
  /** How long a piece should wait, in ms. */
  need = FIRST;
  /** For the curious: what was left out and put in so far, in ms, how often a voice broke off, and how long the last piece has waited. */
  readonly tally = { out: 0, in: 0, breaks: 0, waited: 0 };

  /** `rate`: samples a second of the loudspeakers. */
  constructor(rate: number) { this.reader = new Reader(RATE, rate); }

  /** A piece has arrived, or only the news that nothing follows. `n`: its number, `now`: what time it is, in ms. */
  put(n: number, pcm: Float32Array | null, last: boolean, now: number) {
    const d = this.newest < 0 ? 0 : ahead(n, this.newest);
    if (this.newest >= 0 && d <= 0 && d > -500) { this.ends ||= last; return; }
    this.said += d * PIECE;
    if (this.newest < 0 || Math.abs(now - this.said - this.soonest) > 3000) { this.said = now; this.late.length = 0; this.soonest = 0; } // for the first time, or something has set their clock or ours
    this.newest = n;
    if (this.ends) this.fresh = 0;
    this.ends = last;
    if (!pcm) return;
    if (this.fresh++ >= BEGIN || !this.late.length) this.watch(now - this.said);
    this.wait.push({ n, pcm });
    if (this.wait.length > 100) this.wait.shift(); // nobody is listening
    if (!this.runs && this.wait.length === 1) this.due = Math.max(now, this.said + this.soonest + this.need);
  }
  private watch(late: number) {
    const { late: l } = this;
    l.push(late);
    if (l.length > WATCHED) l.shift();
    if (late < this.soonest) this.soonest = late;
    if (l.length % 5) return;
    const s = l.toSorted((a, b) => a - b);
    this.soonest = s[0]!;
    this.need = Math.min(MOST, Math.max(LEAST, s[Math.min(s.length - 1, Math.floor(s.length * INTIME))]! - s[0]! + SPARE));
  }

  /** Fills `out` with what is heard next. Returns false if there is nothing to hear. */
  read(out: Float32Array, now: number): boolean {
    if (!this.runs) {
      if (!this.wait.length || now < this.due) { out.fill(0); return false; }
      this.line.fill(0); this.n = PAST; this.at = PAST - this.reader.half; this.runs = this.made = true; this.calm = 0; // silence comes before it
    }
    const { reader: r } = this;
    for (let i = 0; i < out.length; i++) {
      while (this.at + r.half + 1 >= this.n) if (!this.next(now)) { out.fill(0, i); this.runs = false; return i > 0; }
      out[i] = r.read(this.line, this.at);
      this.at += r.step;
    }
    return true;
  }

  /** Puts what comes next behind what is being read. Returns false if there is nothing any more. */
  private next(now: number): boolean {
    const { wait, line } = this, old = Math.floor(this.at) - PAST + this.reader.half;
    if (old > 0) { line.copyWithin(0, old, this.n); this.n -= old; this.at -= old; }
    let p = wait.shift();
    if (!p) return this.fade();
    const waited = (q: Piece) => now - (this.said - ahead(this.newest, q.n) * PIECE + this.soonest);
    let over = waited(p) - this.need;
    if (over > FAR && wait.length) { // far behind: on with what was said just now
      const { pcm } = p;
      while (wait.length && over > 0) { p = wait.shift()!; over = waited(p) - this.need; this.tally.out += PIECE; }
      p.pcm = blend(pcm, p.pcm);
    }
    const loud = power(p.pcm), from = this.n;
    this.tally.waited = waited(p);
    this.speech = Math.max(loud, this.speech * 0.995);
    this.soften(p.pcm);
    line.set(p.pcm, from);
    this.n += FRAME;
    if (this.made) { for (let i = 0; i < SHORT; i++) line[from + i]! *= i / SHORT; this.made = false; }
    if (this.calm > 0) this.calm--;
    const quiet = loud < this.speech * PAUSE;
    if (Math.abs(over) < (quiet ? CLOSE : LOOSE) || (over > 0 && !wait.length) || (!quiet && this.calm > 0)) return true;
    const w = quiet ? Math.min(WAVE, Math.round(Math.abs(over) * (RATE / 1000))) : wave(p.pcm);
    if (!w) return true;
    this.calm = over > HURRY ? 0 : CALM;
    if (over > 0) { // the beginning goes over into what comes one wave later
      for (let i = 0; i < BLEND; i++) { const k = (i + 0.5) / BLEND; line[from + i] = line[from + i]! * (1 - k) + line[from + w + i]! * k; }
      line.copyWithin(from + BLEND, from + BLEND + w, this.n);
      this.n -= w; this.tally.out += (w / RATE) * 1000;
    } else { // one wave later it begins once more
      line.copyWithin(from + w, from, this.n);
      for (let i = 0; i < BLEND; i++) { const k = (i + 0.5) / BLEND; line[from + w + i] = p.pcm[w + i]! * (1 - k) + p.pcm[i]! * k; }
      this.n += w; this.tally.in += (w / RATE) * 1000;
    }
    return true;
  }
  /** Turns it down as soon as it is too loud, and slowly up again afterwards. */
  private soften(s: Float32Array) {
    const from = this.soft, to = LOUD / Math.max(LOUD, this.speech);
    this.soft = to;
    if (from < 1 || to < 1) for (let i = 0; i < s.length; i++) s[i]! *= i < SHORT ? from + ((to - from) * i) / SHORT : to;
  }
  /** Nothing has come in time: the last wave goes on for a moment and dies away. */
  private fade(): boolean {
    if (this.made) return false;
    const { line, n } = this, w = wave(line.subarray(n - FRAME, n)) || WAVE, step = line[n - 1]! - line[n - w - 1]!;
    for (let i = 0; i < FRAME; i++) line[n + i] = (line[n + i - w]! + (i < w ? step * 0.97 ** i : 0)) * Math.max(0, 1 - i / (FRAME * 0.75));
    this.n += FRAME;
    this.made = true;
    if (!this.ends) this.tally.breaks++;
    return true;
  }
  /** Somebody else speaks from here on. */
  clear() { this.wait.length = this.late.length = 0; this.newest = -1; this.runs = false; this.ends = true; this.need = FIRST; this.soonest = this.speech = 0; this.soft = 1; }
}

/** The beginning of one sound goes over into the other. */
function blend(a: Float32Array, b: Float32Array): Float32Array { const s = b.slice(); for (let i = 0; i < BLEND; i++) { const k = (i + 0.5) / BLEND; s[i] = a[i]! * (1 - k) + b[i]! * k; } return s; }

/** The length of one wave in 20 ms of a voice, in samples, or 0 where it does not repeat itself. */
export function wave(s: Float32Array): number {
  let best = 0.55, at = 0;
  for (let w = SHORT; w <= WAVE; w += 4) {
    let c = 0, a = 1e-9, b = 1e-9;
    for (let i = 0; i < BLEND; i += 4) { const x = s[i]!, y = s[i + w]!; c += x * y; a += x * x; b += y * y; }
    const r = c / Math.sqrt(a * b);
    if (r > best) { best = r; at = w; }
  }
  return at;
}
