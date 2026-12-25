/** How many reports may wait at most. */
const MOST = 6;
/** In ticks: how long a report nobody needed waits until it is left out, at first and at most, and after how long without a gap that takes only half as long again. */
const SOON = 40, LATE = 1280, FORGET = 600;

/**
 * Reports that are made twenty times a second on one computer and used twenty times a second on another. Their clocks know nothing of each other, and the network brings
 * nothing for a while and then two at once. If a report is missing when its turn comes, whatever it is about stands still for a moment. But each one that waits here
 * makes everything a twentieth of a second older. So no more of them wait than the line needs: one that has been left over for a while is left out, and each time there
 * was a gap after all, that while gets longer.
 */
export class Reserve<T> {
  private readonly waiting: T[] = [];
  /** How much was left over in all the ticks since there was nothing. */
  private spare = 0;
  private patience = SOON;
  /** Ticks without a gap, and whether there is none right now. */
  private smooth = 0;
  private flowing = false;
  /** Ticks this computer was too slow for, so that nothing it could have used was there yet. */
  private owed = 0;

  put(s: T) {
    this.waiting.push(s);
    if (this.waiting.length > MOST) this.waiting.shift(); // nobody uses them, for instance because the page is out of sight
  }

  /** Once a tick. `held`: this computer was held up, so more may have come than it knows of. Returns nothing if there is nothing new. */
  take(held: boolean): T | undefined {
    const { waiting } = this;
    if (!held) { waiting.splice(0, Math.min(this.owed, waiting.length - 1)); this.owed = 0; } // the world went on while the picture stood still
    const next = waiting.shift();
    if (next === undefined) {
      this.spare = 0;
      if (held) this.owed++; else if (this.flowing) { this.flowing = false; this.smooth = 0; this.patience = Math.min(LATE, this.patience * 2); }
      return undefined;
    }
    this.flowing = true;
    if (++this.smooth % FORGET === 0) this.patience = Math.max(SOON, this.patience / 2);
    if (held) return next;
    this.spare = waiting.length ? this.spare + waiting.length ** 2 : 0; // the more are left over, the sooner one of them goes
    if (this.spare > this.patience) { waiting.shift(); this.spare = 0; }
    return next;
  }
}
