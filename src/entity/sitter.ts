import { angleDelta, clamp, damp, lerp, smoothstep, TAU } from '../core/math.ts';
import type { Stance } from './figure.ts';
import type { Look } from './look.ts';

/** What a picture is about: all of somebody, or their head. */
export type Part = 'whole' | 'head';
/** For each part, in metres: the height in the middle of the picture, how much has to fit in from there upwards and to the sides, how much higher the camera stands, and from how far away it looks best. */
export const VIEWS: Record<Part, { y: number; up: number; wide: number; over: number; far: number }> = { whole: { y: 0.95, up: 1.15, wide: 0.62, over: 0.30, far: 4.0 }, head: { y: 1.60, up: 0.47, wide: 0.43, over: 0.05, far: 2.2 } };
/** How far they turn aside from the camera by themselves, and to show what they carry on their back. */
const ASIDE = -0.36, BACK = 2.75;
/** Seconds they show their back for. */
const GLANCE = 2.3;

/**
 * Somebody who stands for their picture while they choose what to look like. They can be taken hold of and turned, they wave, and they keep
 * an eye on the camera. Where they stand and who takes the picture is up to others: in the game it is the country behind the title or
 * wherever there is a mirror (game/fitting.ts), on the page with the public servers a stage of its own (site/podium.ts).
 */
export abstract class Sitter {
  protected part: Part = 'whole';
  /** They come round to the front again. */
  protected front = true;
  /** Radians somebody turned them by, how fast they go on turning, and how far they have turned to show their back. */
  private turned = 0;
  private spin = 0;
  private held = false;
  private shown = 0;
  private until = 0;
  private head = 0;
  private hello = -99;
  private now = 0;

  /** Puts this on them. */
  abstract wear(look: Look): void;
  /** What part of the width of the window is not covered by anything, from 0 to 1. */
  abstract clear(from: number, to: number): void;
  /** Begins or ends the choosing. */
  abstract begin(on: boolean): void;

  /** Looks at another part of them, from the front. */
  show(part: Part) { if (part !== this.part) { this.part = part; this.front = true; } }
  /** They turn round for a moment, because something on their back has changed. */
  glance() { this.until = this.now + GLANCE; this.front = true; }
  /** Somebody takes hold of them, turns them by so many radians, and lets go again. */
  hold(on: boolean) { this.held = on; if (on) { this.spin = 0; this.turned += this.shown; this.shown = this.until = 0; this.front = false; } }
  turn(by: number, dt: number) { this.turned += by; this.spin = lerp(this.spin, by / Math.max(dt, 0.004), 0.5); }
  /** They raise a hand. */
  greet() { this.hello = this.now; }

  /** Radians by which their trunk is turned away from the camera. */
  protected get away() { return ASIDE + this.turned + this.shown; }
  /** To be called for every picture. They come round to the front by themselves, unless somebody holds them. */
  protected move(now: number, dt: number) {
    this.now = now;
    if (!this.held) { this.turned += this.spin * dt; this.spin *= Math.exp(-3.2 * dt); }
    if (this.front) { this.spin = 0; this.turned = damp(this.turned, Math.round(this.turned / TAU) * TAU, 5, dt); }
    this.shown = damp(this.shown, now < this.until ? BACK : 0, 5, dt);
  }
  /** How they stand with their feet at x, y, z: at ease, with an eye on the camera, which is on that `side` of them (0 = +z) and looks down at them by `pitch`. */
  protected stand(x: number, y: number, z: number, side: number, pitch: number, dt: number): Stance {
    const body = side + this.away, off = angleDelta(body, side), t = this.now - this.hello;
    this.head = damp(this.head, Math.abs(off) < 1.75 ? clamp(off, -0.8, 0.8) : 0, 7, dt);
    return {
      x, y, z, dx: 0, dz: 0, vy: 0, yaw: body + this.head - Math.PI, pitch: pitch * 0.8, walked: 0, pace: 0, eye: 1.62, swimming: false, sitting: false, flying: false, astride: false, row: 0, climbing: false, grounded: true,
      swing: 0, draw: -1, eat: -1, item: null, aside: null, dead: false, fall: 0, greet: smoothstep(0, 0.35, t) * (1 - smoothstep(1.9, 2.5, t)),
    };
  }
}
