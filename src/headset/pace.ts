/**
 * What a headset gives up that cannot keep up, one step after the other: first what is seen from the corner of the eye, then how much there is of whatever is small, and how fine the
 * picture is.
 */
export interface Step { /** How fine, 1 = as the headset likes it. */ readonly fine: number; /** How blunt the edges are, 0..1. */ readonly blunt: number; /** How much there is of grass, leaves and fur, and how far one sees, 0..1. */ readonly plenty: number }
export const STEPS: readonly Step[] = [{ fine: 1, blunt: 0.35, plenty: 1 }, { fine: 1, blunt: 0.7, plenty: 0.8 }, { fine: 0.92, blunt: 1, plenty: 0.6 }, { fine: 0.84, blunt: 1, plenty: 0.4 }, { fine: 0.76, blunt: 1, plenty: 0.2 }, { fine: 0.68, blunt: 1, plenty: 0 }];

/** For so long pictures are counted, in ms, and that share of them may come too late. While the world is being built it is a larger one, for that passes. */
const SPAN = 1500, LATE = 0.08, BUSY = 0.35;
/** A headset can also deliver a steady stream below its refresh rate, without any individual interval missing a whole frame. */
const DRIFT = 0.035;
/** If a picture keeps the program busy for so much of its time, and most of those are like that which come too late, then it is not the graphics chip that is too slow. */
const OWN = 0.8, MOSTLY = 0.6;
/** Nobody notices a few that come too late. */
const FINE = 0.012;
/** So long it has to go well before more is tried, in ms, and how much longer after every time that this was too much. */
const CALM = 9000, LONGER = 2.5, MOST = 240000;

/**
 * Watches whether the pictures come in time. A headset shows the last one again when there is no new one, and that makes people sick: so what has to give way is the picture, and
 * never the time.
 */
export class Pace {
  /** Which of the steps it is at, */
  at: number;
  /** and how many of them the picture itself has gone along with. A blurred one would be of no use to a processor that is too slow. */
  private less: number;
  private sum = 0;
  private n = 0;
  private late = 0;
  /** Those of them that the processor was too slow for. */
  private own = 0;
  /** Excess time in refresh intervals among the remaining frames, and how often the CPU used most of the budget. */
  private drift = 0;
  private occupied = 0;
  private calm = 0;
  /** How long it has to go well before the step above this one is tried. */
  private readonly wait = STEPS.map(() => CALM);
  /** What comes before the next count tells nothing about this step. */
  private fresh = true;
  /** Shortest time between two pictures, for headsets that do not tell how many they want. */
  private due = 0;
  private quick = Infinity;
  /** All pictures so far: how many, how many of them came too late, and how long they took. */
  private readonly all = { n: 0, late: 0, ms: 0, work: 0 };

  constructor(at = 1) { this.at = this.less = at; }
  get step(): Step { const { plenty } = STEPS[this.at]!, { fine, blunt } = STEPS[this.less]!; return { fine, blunt, plenty }; }
  /** How it went, for whoever wonders afterwards. null: it was too short to tell. */
  get told(): string | null { const { n, late, ms, work } = this.all; return ms < 10000 ? null : `${Math.round((n * 1000) / ms)} pictures a second, ${Math.round((late * 100) / n)} % of them late, ${(work / n).toFixed(1)} ms of work for each, ${Math.round(this.step.fine * 100)} % of the full size`; }

  /** `ms`: since the last picture, which has kept the program busy for `work` of them. `rate`: how many a second the headset wants, 0 = it does not tell. Returns whether the step has changed. */
  tick(ms: number, rate: number, busy: boolean, work = 0): boolean {
    if (!(ms > 0) || ms > 400) return false; // it was lying on the table
    this.quick = Math.min(this.quick, ms);
    const due = rate ? 1000 / rate : this.due || ms;
    this.sum += ms; this.n++; this.all.ms += ms; this.all.n++; this.all.work += work;
    if (ms > due * 1.5) { this.late++; this.all.late++; if (work > due * OWN) this.own++; }
    else if (rate) {
      // Short and long intervals cancel out. A single hitch is already counted above and cannot skew this average.
      this.drift += ms / due - 1;
      if (work > due * OWN) this.occupied++;
    }
    if (this.sum < SPAN) return false;
    const regular = this.n - this.late, drift = this.drift / Math.max(regular, 1), share = this.late / this.n, { fresh } = this;
    const missed = share > (busy ? BUSY : LATE), slow = missed ? this.own > this.late * MOSTLY : this.occupied > regular * MOSTLY;
    this.sum = this.n = this.late = this.own = this.drift = this.occupied = 0;
    this.due = this.due ? Math.max(this.quick, Math.min(this.due * 1.02, 1000 / 60)) : this.quick; this.quick = Infinity;
    this.fresh = false;
    if (fresh) return false;
    if (missed || drift > (busy ? BUSY : DRIFT)) {
      this.calm = 0;
      const last = STEPS.length - 1, at = Math.min(last, this.at + 1), less = slow ? this.less : Math.min(last, this.less + 1);
      if (at === this.at && less === this.less) return false;
      this.wait[at] = Math.min(MOST, this.wait[at]! * LONGER);
      return this.go(at, less);
    }
    this.calm = share <= FINE && drift <= FINE ? this.calm + SPAN : 0;
    return this.at > 0 && this.calm >= this.wait[this.at]! && this.go(this.at - 1, Math.max(0, this.less - 1));
  }
  private go(at: number, less: number) { this.at = at; this.less = less; this.calm = 0; this.fresh = true; return true; }
}
