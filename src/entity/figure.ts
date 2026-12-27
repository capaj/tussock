import type { Matrix4 } from 'three';
import { angleDelta, clamp, damp, lerp, TAU } from '../core/math.ts';
import type { Perch } from './rides.ts';
import type { Look } from './look.ts';
import { Wanderer, still, type Act } from './wanderer.ts';

/** Everything about a person that decides how their body moves, at one moment between two ticks. */
export interface Stance {
  x: number; y: number; z: number;
  /** Movement within the last tick. */
  dx: number; dz: number; vy: number;
  /** Direction of the view: 0 looks towards -z. */
  yaw: number; pitch: number;
  walked: number;
  pace: number;
  /** Height of the eyes, lower when sneaking. */
  eye: number;
  swimming: boolean; sitting: boolean; flying: boolean;
  /** Sits on the back of an animal, and what that back does. */
  astride: boolean;
  perch?: Perch | null;
  /** Where the chair points that they sit on, as an angle; whoever sits on a stool turns with their eyes. */
  rests?: number | null;
  /** What the chair does that rocks with them: takes everybody and everything on it from where it would be to where it is. */
  rocks?: Matrix4 | null;
  /** 0..1 how hard they row. */
  row: number; climbing: boolean; grounded: boolean;
  /** The rest as in Act. */
  runed?: boolean; runedLeft?: boolean;
  swing: number; draw: number; eat: number; swingsLeft?: boolean; usesLeft?: boolean; pets?: boolean;
  item: string | null; aside?: string | null;
  dead: boolean;
  /** Radians it has toppled over. */
  fall: number;
  /** 0..1 how much they raise a hand to say hello. */
  greet?: number;
  /** Lies in the air on open wings, perhaps behind a rocket, or crawls through a gap. */
  gliding?: boolean; boosting?: boolean; prone?: boolean;
  /** Turns about their own length like a drill, behind a harpoon that drags them along. */
  surging?: boolean;
  /** Optional uniform body scale (default 1; altered during Shrink & Grow Ray). */
  scale?: number;
}
/** Radians a second at which such a drill turns. */
const DRILL = 24;

/** A body that follows its person: the trunk trails the feet and lets the head turn a little further. */
export class Figure {
  readonly wanderer: Wanderer;
  /** Where the trunk points, null until it is seen for the first time. */
  turn: number | null = null;
  /** How far they lean over the neck of a horse that runs. */
  private crouch = 0;
  /** Swings about after every turn, and which way it is going. */
  private sway = 0;
  private swing = 0;
  private lastTurn = 0;
  /** How fast the wings are opening and bending just now, and whether they carried somebody a moment ago. */
  private opens = 0;
  private bends = 0;
  private glided = false;
  /** How far they have turned behind a harpoon. */
  private spun = 0;
  private readonly act: Act = still();
  constructor(look?: Look) { this.wanderer = new Wanderer(look); }

  /** `shown` is false while the body is nowhere in the world; its movement then only goes on. */
  update(dt: number, now: number, s: Stance, shown = true) {
    const a = this.act, look = s.yaw + Math.PI, speed = s.sitting ? 0 : Math.hypot(s.dx, s.dz), on = s.perch ?? null, soars = !!s.gliding && !s.dead, drills = !!s.surging && !s.dead, lies = soars || drills || (!!s.prone && !s.dead);
    const firm = on?.heading ?? s.rests ?? (lies ? look : null); // whoever rides sits the way the animal points
    this.turn ??= look;
    if (firm !== null) this.turn += angleDelta(this.turn, firm) * (1 - Math.exp(-16 * dt));
    else if (speed > 0.02 || s.swing > 0 || s.draw >= 0 || s.eat >= 0 || s.pets) {
      let off = speed > 0.02 ? angleDelta(look, Math.atan2(s.dx, s.dz)) : 0;
      if (Math.abs(off) > 1.75) off -= Math.sign(off) * Math.PI; // walking backwards
      this.turn += angleDelta(this.turn, look + clamp(off, -0.8, 0.8)) * (1 - Math.exp(-11 * dt));
    }
    const twist = angleDelta(this.turn, look);
    if (firm === null && Math.abs(twist) > 0.85) this.turn = look - Math.sign(twist) * 0.85;
    a.walked = s.walked; a.time = now; a.y = s.y; a.pace = s.pace;
    a.speed = damp(a.speed, speed, 9, dt);
    a.headYaw = clamp(twist, -0.85, 0.85);
    a.tipped = damp(a.tipped, lies ? 1 : 0, drills ? 22 : lies ? 6.5 : 11, dt);
    if (lies) { a.tip = soars || drills ? Math.PI / 2 - s.pitch : 1.52; a.crawl = damp(a.crawl, soars || drills ? 0 : 1, 9, dt); } else if (a.tipped < 0.02) a.tipped = a.crawl = 0;
    a.headPitch = lerp(-s.pitch * 0.92, lerp(-0.88, -1.05 - s.pitch * 0.5, a.crawl), a.tipped);
    const scale = s.scale ?? 1;
    a.sneak = clamp((1.62 - s.eye / scale) / 0.35, 0, 1) * (1 - a.tipped);
    this.fan(dt, s, soars, soars && speed > 0.02 ? angleDelta(Math.atan2(s.dx, s.dz), look) : 0);
    if (drills) { a.bank = (this.spun += DRILL * dt); a.pulled = damp(a.pulled, 1, 20, dt); } else if (this.spun) { this.spun = 0; a.bank = angleDelta(0, a.bank); } // whoever comes out of it does not turn all the way back
    a.swim = damp(a.swim, s.swimming ? 1 : 0, 7, dt);
    a.fly = damp(a.fly, s.flying ? 1 : 0, 7, dt);
    a.climb = damp(a.climb, s.climbing ? 1 : 0, 10, dt);
    a.sit = s.sitting ? 1 : damp(a.sit, 0, 14, dt);
    if (s.sitting) a.astride = s.astride ? 1 : 0;
    a.post = on ? 0.055 * on.trot * Math.max(0, Math.sin(on.stride * TAU)) : 0; // up with one pair of legs, down with the other
    this.crouch = damp(this.crouch, on ? 0.05 * on.trot + 0.40 * on.run : 0, 5, dt);
    a.crouch = this.crouch + (on ? clamp(-on.tip * 0.75, -0.25, 0.5) : 0); // when the horse rears they lean towards its neck
    a.row = damp(a.row, s.row, 6, dt);
    a.air = s.grounded || s.flying || s.climbing || s.swimming || lies ? 0 : s.vy || -0.01;
    a.swing = s.swing; a.draw = s.draw; a.eat = s.eat;
    a.pets = damp(a.pets ?? 0, s.pets ? 1 : 0, 9, dt);
    a.swingsLeft = !!s.swingsLeft; a.usesLeft = !!s.usesLeft;
    a.item = s.dead ? null : s.item;
    a.aside = (!s.dead && s.aside) || null;
    a.runed = !!s.runed; a.runedLeft = !!s.runedLeft;
    a.shut = s.dead || undefined;
    a.greet = s.greet ?? 0;
    // hair, skirts and cloaks stay behind when somebody turns, and then swing back past the middle
    if (dt > 0) {
      const push = clamp((angleDelta(this.lastTurn, this.turn + a.headYaw * 0.5) / dt) * 0.10, -0.75, 0.75);
      for (let left = Math.min(dt, 0.1); left > 1e-4; left -= 0.02) { const h = Math.min(left, 0.02); this.swing += ((push - this.sway) * 95 - this.swing * 9) * h; this.sway += this.swing * h; }
    }
    this.lastTurn = this.turn + a.headYaw * 0.5;
    a.sway = this.sway;
    if (shown) this.wanderer.pose(s.x, s.y, s.z, this.turn, s.fall, a, on, s.rocks ?? null, scale);
  }

  /** The wings: they open with a beat, fold up in a dive, and bend under whoever pulls up. `off` is how far to the left of its way the body looks: it leans into that turn. */
  private fan(dt: number, s: Stance, soars: boolean, off: number) {
    const a = this.act, flat = Math.hypot(s.dx, s.dz), v = Math.hypot(flat, s.vy);
    a.bank = damp(a.bank, clamp(off * 1.4, -1.1, 1.1) * Math.min(1, flat / 0.35), 5, dt);
    a.pulled = damp(a.pulled, soars && s.boosting ? 1 : 0, 9, dt);
    if (soars && !this.glided) this.bends = 9; // the first beat
    this.glided = soars;
    const open = soars ? 1 - (s.vy < 0 ? 0.82 * Math.pow(-s.vy / v, 1.5) : 0) : 0, flex = soars ? 0.12 + clamp((s.pitch - Math.atan2(s.vy, flat)) * 0.55, -0.16, 0.42) * Math.min(1, v / 0.6) : 0;
    for (let left = Math.min(dt, 0.1); left > 1e-4; left -= 0.02) {
      const h = Math.min(left, 0.02);
      this.opens += ((open - a.open) * 85 - this.opens * 12.5) * h; a.open += this.opens * h;
      this.bends += ((flex - a.flex) * 110 - this.bends * 12) * h; a.flex += this.bends * h;
    }
  }
}
