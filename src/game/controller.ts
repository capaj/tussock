import { clamp } from '../core/math.ts';

/** In the order in which browsers list them, by the names they have on an Xbox controller. LS and RS are the sticks pressed down. */
const KEYS = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', 'Up', 'Down', 'Left', 'Right'] as const;
/** The left stick pushed all the way counts as keys too, for whoever goes from slot to slot with it. */
const PUSHES = ['north', 'south', 'west', 'east'] as const;
export type Key = (typeof KEYS)[number] | (typeof PUSHES)[number];
export interface Stick { x: number; y: number }
/** What a browser tells about a controller, as far as it matters here. */
export type Report = Pick<Gamepad, 'index' | 'mapping' | 'axes'> & { readonly buttons: readonly { readonly value: number }[] };

/** From how far down a key counts as pressed, and up to where it stays so. Only the triggers know anything in between. */
const DOWN = 0.55, UP = 0.4;
/** A stick never quite rests in the middle, and does not always get to the edge. */
const DEAD = 0.15, EDGE = 0.95;
/** How long a key is held until it begins to repeat, and how fast it does then, in ms. */
const WAIT = 340, STEP = 95;

/** Keys and sticks in their usual places. Drivers for Linux put triggers and cross among the sticks, which shows where the browser does not know the controller. */
function arranged({ mapping, axes: a, buttons }: Report): { keys: number[]; axes: readonly number[] } {
  const b = buttons.map((k) => k.value);
  if (mapping === 'standard' || a.length < 8) return { keys: b, axes: a };
  const pulled = (v: number) => (v + 1) / 2, [, , lt = -1, , , rt = -1, x = 0, y = 0] = a;
  return { keys: [...b.slice(0, 6), pulled(lt), pulled(rt), b[6] ?? 0, b[7] ?? 0, b[9] ?? 0, b[10] ?? 0, -y, y, -x, x], axes: [a[0]!, a[1]!, a[3]!, a[4]!] };
}
/** Takes the middle out of a stick, evenly in every direction. Up is positive afterwards. */
function centred(x = 0, y = 0): Stick {
  const d = Math.hypot(x, y), k = d > DEAD ? clamp((d - DEAD) / (EDGE - DEAD), 0, 1) / d : 0;
  return { x: x * k || 0, y: -y * k || 0 };
}

/** An Xbox controller, or any other that a browser arranges like one. If there are several, the one used last counts. */
export class Controller {
  left: Stick = { x: 0, y: 0 };
  right: Stick = { x: 0, y: 0 };
  /** Whether there is one at all. Browsers keep it to themselves until somebody presses a key on it. */
  there = false;
  /** Somebody has just begun to do something with it. */
  woken = false;
  private index = -1;
  private turning = false;
  /** Keys that are down, and when each of them repeats next. */
  private readonly down = new Map<Key, number>();
  private readonly fresh = new Set<Key>();
  /** Keys that have done what they were pressed for, and do nothing more until they are let go. */
  private readonly spent = new Set<Key>();

  /** Takes in what the controllers report. Once a frame. */
  read(all: readonly (Report | null)[], now: number) {
    this.fresh.clear();
    this.woken = false;
    const pads = all.filter((p) => p !== null), at = (p: Report) => { const { keys, axes } = arranged(p); return { p, keys, axes }; };
    const mine = pads.find((p) => p.index === this.index), other = mine && this.busy ? null : pads.map(at).find(({ p, keys }) => p !== mine && keys.some((v) => v >= DOWN)), one = mine ?? pads[0], q = other ?? (one ? at(one) : null);
    this.there = !!q;
    if (!q) { this.index = -1; this.quiet(); return; }
    if (q.p.index !== this.index) { this.quiet(); this.index = q.p.index; }
    const { keys, axes } = q;
    this.left = centred(axes[0], axes[1]);
    this.right = centred(axes[2], axes[3]);
    const { x, y } = this.left, along = Math.abs(y) >= Math.abs(x), set = (k: Key, v: number) => {
      if (v < (this.down.has(k) ? UP : DOWN)) { this.down.delete(k); this.spent.delete(k); } else if (!this.down.has(k)) { this.down.set(k, now + WAIT); this.fresh.add(k); }
    };
    KEYS.forEach((k, i) => set(k, keys[i] ?? 0));
    set('north', along ? y : 0); set('south', along ? -y : 0); set('west', along ? 0 : -x); set('east', along ? 0 : x);
    const turns = Math.hypot(this.right.x, this.right.y) > 0.4;
    this.woken = this.fresh.size > 0 || (turns && !this.turning);
    this.turning = turns;
  }
  /** Something on it is being held right now. */
  get busy() { return this.down.size > 0 || this.turning || this.left.x !== 0 || this.left.y !== 0; }
  /** Has this key just gone down? */
  hit(k: Key) { return this.fresh.has(k) && !this.spent.has(k); }
  held(k: Key) { return this.down.has(k) && !this.spent.has(k); }
  /** The same as `hit`, and then again and again for as long as it stays down. */
  again(k: Key, now: number, step = STEP) {
    if (!this.held(k)) return false;
    if (this.fresh.has(k)) return true;
    if (now < this.down.get(k)!) return false;
    this.down.set(k, now + step);
    return true;
  }
  /** Whatever is down now was meant for something that is over. */
  spend() { for (const k of this.down.keys()) this.spent.add(k); }
  /** Nobody touches it, or it is none of the game's business. */
  quiet() { this.down.clear(); this.fresh.clear(); this.spent.clear(); this.left = { x: 0, y: 0 }; this.right = { x: 0, y: 0 }; this.turning = this.woken = false; }
}

/** All controllers the browser lets the page see. Some only do for pages that came over https. */
export function plugged(): (Gamepad | null)[] { try { return [...(navigator.getGamepads?.() ?? [])]; } catch { return []; } }
