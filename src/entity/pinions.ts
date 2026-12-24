import { clamp } from '../core/math.ts';

/** What the wings of a horse are doing in this frame. */
export interface Spread {
  /** 0 folded .. 1 spread. */
  open: number;
  /** How often they have beaten so far: they are up at a quarter of a beat and down at three quarters. */
  beat: number;
  /** 0 gliding .. 1 beating for all they are worth. */
  flap: number;
  /** 0..1: held away from the flanks, because there are the legs of somebody. */
  hold: number;
}

/** Beats a second when it takes its time, and when it has to work. */
const SLOW = 1.05, FAST = 1.95;
/** Ticks in the air after which it is no longer a leap or a step down, and metres it has to rise in a tick to open them at once. */
const LEAP = 7, OFF = 0.12;

/**
 * The wings of a horse, on every screen for itself: whoever sees how it moves knows what they have to do for that. A leap only stirs them,
 * in the air they carry it. They beat while it climbs and while it stays in one place, and now and then on the way; going down it glides.
 */
export class Pinions {
  open = 0; beat = 0; flap = 0; hold = 0;
  private was: Spread = { open: 0, beat: 0, flap: 0, hold: 0 };
  /** Ticks since it left the ground. */
  private aloft = 0;
  /** How far the wings were in the last picture. */
  heard = NaN;

  settle() { const { open, beat, flap, hold } = this; this.was = { open, beat, flap, hold }; }
  /** One tick later: whether it is in the air, how far it went to the side and up, whether somebody sits on it, and 0..1 how far it stands on its hind legs. */
  move(up: boolean, flat: number, rise: number, ridden: boolean, rears: number) {
    this.aloft = up ? this.aloft + 1 : 0;
    const flies = up && (this.aloft > LEAP || rise > OFF), slow = 1 - clamp(flat / 0.22, 0, 1), wish = flies ? 1 : up ? 0.3 : 0.7 * rears;
    this.open += (wish - this.open) * (wish > this.open ? 0.24 : 0.13);
    // a few strokes and a stretch without any, as long as it neither climbs nor stays where it is
    const cruise = (this.beat * 0.13) % 1 < 0.55 ? 0.42 : 0.1;
    const work = !flies ? 0.5 * rears : rise > 0.03 ? clamp(0.45 + rise * 1.9, 0, 1) : rise < -0.07 ? 0.06 + 0.5 * slow : Math.max(cruise, 0.72 * slow);
    this.flap += (work - this.flap) * 0.14;
    this.beat += (SLOW + (FAST - SLOW) * this.flap) / 20;
    this.hold += ((ridden ? 1 : 0) - this.hold) * 0.16;
  }
  /** Between the last two ticks. */
  at(alpha: number): Spread {
    const { was } = this, mix = (k: keyof Spread) => was[k] + (this[k] - was[k]) * alpha;
    return { open: mix('open'), beat: mix('beat'), flap: mix('flap'), hold: mix('hold') };
  }
}
