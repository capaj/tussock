/** What a clockwork drives. */
export interface Works {
  /** One twentieth of a second in the world. `now`: what the clock says. */
  tick(now: number): void;
  /** Bits of land that wait to be raised, and raises the most urgent one of them. */
  readonly waiting: number;
  raise(): void;
  /** How many people are here. */
  readonly crowd: number;
}
/** Somebody whose page reports once in a twentieth of a second of its own time: how far that has come. */
export interface Pulse { at: number }

/** In ms: between two ticks, how much sooner one may come if there is an occasion, how long there is rest after each piece of work, and what a bit of land takes. */
const BEAT = 50, EARLY = 5, REST = 5, BIT = 12;
/** How long a tick that is due waits for a word from somebody: with few people here, and with many, who say something all the time. */
const WAIT = 8, LONGER = 20, FEW = 2;
/** Bits of land in a second: some in any case, more for everybody who is here, and only a few while the ticks cannot keep up. */
const LAND = 10, EACH = 2, SLOW = 2;
/** After how much silence somebody's time does not count any more, how much of what they are behind they make up with each report, and how far people may be ahead of the clock, all in ms. */
const AWAY = 1000, PULL = 2, LEAD = 3000;

/**
 * Keeps the time of a world that has a single thread for everything. The clock of the platform only moves when something comes in from outside, never gets past a
 * timer that is overdue, and may leave out the time that work takes, until it leaps ahead by a second or two. But every page reports at a steady pace, so most of
 * their reports together tell what time it really is. That is why the players' words drive this, and a timer only steps in where they are silent. And as whatever is
 * sent to them leaves only while nothing is going on, there is rest after each piece of work, for which the clock is good enough.
 */
export class Clockwork {
  /** Ticks so far, how late they come, and how much time was lost altogether because the whole house was held up, in ms. */
  ticks = 0;
  late = 0;
  lost = 0;
  /** What time it is as far as anybody can tell, and when the next tick is due. */
  time = 0;
  due = 0;
  private readonly works: Works;
  private runs = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private rings = Infinity;
  /** From when on the next piece of work may be done, by the clock. `busy`: the last one is over, but nobody knows yet since when. */
  private free = 0;
  private busy = false;
  /** Timers have to do for now, as nobody says anything. */
  private silent = false;
  /** How many bits of land may be raised by now. */
  private ration = 0;
  /** Everybody who reports, whose time is furthest first, and that of the one in the middle. */
  private pulses: Pulse[] = [];
  private felt = 0;

  constructor(works: Works) { this.works = works; }

  start(now: number) {
    this.stop();
    this.time = this.due = this.free = now; this.ticks = this.late = this.lost = this.ration = this.felt = 0; this.pulses = []; this.busy = this.silent = false; this.runs = true;
    this.ring(now + REST, now);
  }
  stop() { clearTimeout(this.timer); this.rings = Infinity; this.runs = false; }

  /** Somebody has said something. `who`: it was a report of theirs. */
  readonly heard = (who: Pulse | null) => {
    if (!this.runs) return;
    let now = Date.now();
    if (now >= this.rings) { clearTimeout(this.timer); this.rings = Infinity; now = Date.now(); }
    if (who) this.feel(who);
    if (this.busy) { this.busy = false; this.free = now + REST; }
    this.silent = false;
    this.go(now);
  };
  /** Nobody has said anything for a while. Or the last piece of work took so long that this comes late: where many people are, their words get another chance to come first. */
  private readonly rung = () => {
    const now = Date.now();
    this.rings = Infinity;
    if (this.busy && !this.silent && this.works.crowd > FEW) { this.silent = true; this.ring(now + 4 * REST, now); return; }
    if (this.busy) { this.busy = false; this.free = now; }
    this.go(now);
  };
  private ring(at: number, now: number) {
    if (Math.abs(at - this.rings) < 2) return;
    clearTimeout(this.timer);
    this.rings = at;
    this.timer = setTimeout(this.rung, at - now);
  }
  /** Half of the people cannot be wrong: neither a page that is slow nor one that cheats makes a difference to the one in the middle. */
  private feel(who: Pulse) {
    const { pulses, time } = this;
    if (who.at >= time - AWAY) { who.at += BEAT; who.at += Math.min(PULL, Math.max(0, time - who.at)); } else { who.at = time; if (!pulses.includes(who)) pulses.push(who); }
    pulses.sort((a, b) => b.at - a.at);
    while (pulses.at(-1)!.at < time - AWAY) pulses.pop();
    this.felt = pulses[(pulses.length - 1) >> 1]!.at;
  }

  /** Does the next piece of work, if it is time: a tick, or a bit of land between two of them. */
  private go(now: number) {
    const { works } = this, few = works.crowd <= FEW;
    this.time = Math.max(now, Math.min(now + LEAD, this.felt));
    this.due = Math.min(this.due, this.time + BEAT + EARLY); // whoever was ahead of the clock may have left
    if (now >= this.free) {
      if (this.room(0)) { this.ration--; this.busy = true; works.raise(); } else if (this.time >= this.due - EARLY) this.tick(now);
      if (!this.runs) return;
    }
    const rest = this.busy ? 2 * REST : Math.max(0, this.free - now);
    this.ring(now + (this.room(rest) && (few || !this.busy) ? rest : Math.max(rest, this.due - this.time + (few ? WAIT : LONGER))), now);
  }
  private tick(now: number) {
    let late = this.time - this.due;
    if (late > 1000) { this.lost += late; this.due = this.time; late = 0; } // the world does not hurry after what it has missed
    this.due += BEAT; this.busy = true; this.ticks++;
    this.late += (late - this.late) * 0.05;
    this.ration = Math.min(3, this.ration + ((late > BEAT ? SLOW : LAND + EACH * this.works.crowd) * BEAT) / 1000);
    this.works.tick(now);
  }
  /** Is there time for a bit of land in so many ms? What has waited for long gets its turn even if the next tick has to wait. */
  private room(wait: number) { return this.works.waiting > 0 && this.ration >= 1 && (this.due - this.time - wait >= BIT || this.ration >= 3); }
}
