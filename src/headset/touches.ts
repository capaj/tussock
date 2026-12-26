import * as THREE from 'three';
import { clamp, damp } from '../core/math.ts';
import { Controller, type Key, type Report } from '../game/controller.ts';
import type { Controls } from '../game/controls.ts';
import type { Game } from '../game/game.ts';
import { HOTBAR } from '../game/inventory.ts';
import type { Input } from '../game/player.ts';
import type { Settings } from '../game/settings.ts';
import type { Ui } from '../ui/ui.ts';
import type { Arm } from './hands.ts';
import type { Press, Target } from './panel.ts';
import type { Rig } from './rig.ts';
import type { Wheel } from './wheel.ts';

/** For whoever would rather turn in steps: how far the view goes with one push of the stick, how far that has to be pushed, and how far it has to come back before the next one counts. */
const LEAP = Math.PI / 4, PUSHED = 0.7, BACK = 0.35;
/** Everybody else turns for as long as they push it: radians a second, so much finer near the middle, and how quickly that begins and ends. Whatever starts or stops at once feels like a blow. */
const TURN = 1.9, FINE = 1.7, BEGINS = 9, ENDS = 20;
/** A stick pushed that far is meant for running, and goes on being so until it comes back this far. */
const RUN = 0.98, WALK = 0.8;
/** Pixels a second a window scrolls with the stick pushed all the way. */
const SCROLL = 1500;
/** How fast the tip of what is in a hand has to move for a blow, how slow for the next one, in metres a second, and how much further than its tip it reaches. */
const SWING = 2.6, REST = 1.3, MARGIN = 0.3;
/** How far a stick is pushed that chooses something from the ring, and how far the hand has to lean after that before it is meant to choose: 1 = to the edge of it. */
const CHOOSES = 0.3, LEANS = 0.3;

const from = new THREE.Vector3(), way = new THREE.Vector3(), tip = new THREE.Vector3();
const none = { value: 0 };

/**
 * What both controllers of a headset have in the places where an Xbox controller has the same: the lower and the upper button of the hand that digs are A and B, those of the
 * other one X and Y, and LB, RB are what the fingers close around.
 */
export function report(main: Gamepad | null, other: Gamepad | null): Report {
  // those with a round pad instead of a stick have it in the first two places
  const key = (p: Gamepad | null, i: number) => p?.buttons[i] ?? none, axis = (p: Gamepad | null, i: number) => p?.axes[p.axes.length > 2 ? i : i - 2] ?? 0;
  return {
    index: 0, mapping: 'standard', axes: [axis(other, 2), axis(other, 3), axis(main, 2), axis(main, 3)],
    buttons: [key(main, 4), key(main, 5), key(other, 4), key(other, 5), key(other, 1), key(main, 1), key(other, 0), key(main, 0), none, none, key(other, 3), key(main, 3)],
  };
}
/** Who digs, and the other one. */
type Hand = 0 | 1;
const HANDS: readonly Hand[] = [0, 1];
/** What the buttons of a hand that points mean on a window: its trigger, its lower button and its grip. And which one stands for Shift. */
const MEANS: readonly [readonly [Key, Press][], readonly [Key, Press][]] = [[['RT', 'left'], ['A', 'right'], ['RB', 'middle']], [['LT', 'left'], ['X', 'right'], ['LB', 'middle']]], SHIFT = ['LB', 'RB'] as const;

/** Where the line of a hand ends on something, in pixels of its canvas, and how far away that is. */
interface Met { t: Target; x: number; y: number; far: number }

export interface Within {
  readonly game: Game; readonly ui: Ui; readonly controls: Controls; readonly settings: Settings;
  readonly rig: Rig; readonly wheel: Wheel;
  /** First the hand that digs, then the other one. */
  readonly arms: () => readonly [Arm, Arm];
  /** What there is to be pointed at right now. */
  readonly targets: () => readonly Target[];
  /** Fills the wheel and puts it in front of the hand. */
  readonly fan: () => void;
  readonly feel: (left: boolean, strength: number, ms: number) => void;
}

/** What the player does with the controllers of a headset. */
export class Touches {
  readonly keys = new Controller();
  private readonly o: Within;
  /** What the keys last meant something for. */
  private scene: unknown = null;
  private sprints = false;
  private ran = false;
  private sneaks = false;
  /** Sneaking lasts for as long as the key is held: in the air, in water, in a seat. */
  private leads = false;
  private armed = true;
  /** How fast the stick is turning the view, in radians a second. */
  spins = 0;
  /** The stick for walking does walk. While the ring is open it chooses there instead, unless somebody has been walking since before that. */
  private walks = true;
  /** Where the hand leaned when a stick chose something from the ring. */
  private leant: { x: number; y: number } | null = null;
  /** Who has the pointer of a window. */
  private points: Hand = 0;
  /** The hand that digs has pointed at the window already. */
  private came = false;
  /** What the line of each hand ends on, and where that is in the room. */
  private readonly over: [Target | null, Target | null] = [null, null];
  readonly spots = [new THREE.Vector3(), new THREE.Vector3()] as const;
  /** What went down on what, and by which hand. It gets to hear when that comes up again, wherever the hand points by then. */
  private readonly down = new Map<Key, readonly [Target, Press, Hand]>();
  private readonly lit: [string, string] = ['', ''];
  /** Where the tip of the thing in the hand was, when, and how fast it has been lately. */
  private readonly was = new THREE.Vector3();
  private wasAt = 0;
  private fast = 0;
  private swings = false;

  constructor(o: Within) { this.o = o; }

  /** Does the line of that hand end on something that can be pressed, and does it press something? */
  on(hand: Hand) { return this.over[hand] !== null; }
  presses(hand: Hand) { for (const [, , who] of this.down.values()) if (who === hand) return true; return false; }

  /** Whatever is down now was meant for something that is over. */
  drop() {
    const u = this.o.game.use;
    this.keys.spend();
    this.release();
    this.sprints = this.ran = this.sneaks = this.leads = false;
    this.spins = 0;
    u.digHeld = u.useHeld = u.digPressed = u.usePressed = false;
    this.o.wheel.close();
  }
  /** `all`: also what a hand holds that has a pointer of its own. */
  private release(all = true) { for (const [key, [t, which, hand]] of this.down) if (all || !t.two) { t.press(which, false, false, hand); this.down.delete(key); } }

  /** Once a picture, before anything else happens in it. */
  sense(now: number, main: Gamepad | null, other: Gamepad | null) {
    const { keys, o: { ui, wheel } } = this;
    keys.read([report(main, other)], now);
    this.page();
    if (!ui.playing) this.browse(); else {
      this.rest([null, null]);
      if (!wheel.panel.shown) this.play(now); else if (main) this.choose(); else wheel.close(); // a controller that goes to sleep has not let go of anything
    }
    if (Math.hypot(keys.left.x, keys.left.y) < BACK) this.walks = !wheel.panel.shown;
    this.page();
  }
  /** Something opens or closes. */
  private page() {
    const { ui } = this.o, scene = ui.playing || (ui.strolling ? 'people' : ui.surface);
    if (scene === this.scene) return;
    this.scene = scene;
    this.points = 0; this.came = false;
    this.drop();
  }

  /** Out in the world. */
  private play(now: number) {
    const { keys: c, o: { game: g, controls, fan, feel, settings } } = this, u = g.use, p = g.player, { inv } = p, choose = (by: number) => { inv.selected = (inv.selected + by + HOTBAR) % HOTBAR; feel(by < 0, 0.2, 12); };
    if (c.hit('Y')) { g.satchel(); return; }
    if (c.hit('B')) { u.digHeld = u.useHeld = false; this.leant = null; fan(); return; }
    if (c.hit('X')) g.swapHands();
    if (c.hit('A')) controls.leap(now);
    // once for every squeeze: many hold on to what they have in their hand
    if (c.hit('LB')) choose(-1);
    if (c.hit('RB')) choose(1);
    if (c.hit('RT')) u.digPressed = true;
    if (c.hit('LT')) u.usePressed = true;
    u.digHeld = c.held('RT');
    u.useHeld = c.held('LT');
    if (c.hit('LS')) { this.sprints = !this.sprints; this.ran = false; }
    if (c.left.y > 0.3) this.ran ||= this.sprints; else if (this.ran) this.sprints = this.ran = false;
    // on foot it stays down until the next press; everywhere else it leads down, or out, for as long as it is held
    if (this.leads || p.flying || p.ride || p.seat || (p.body.wet > 0.4 && !p.body.onGround)) this.sneaks = this.leads = c.held('RS'); else if (c.hit('RS')) this.sneaks = !this.sneaks;
    if (settings.swings) this.swing(now);
  }
  /** Whoever swings what they hold hits with it what it meets, as they would expect. */
  private swing(now: number) {
    const { game: g, rig, arms, feel } = this.o, [arm] = arms(), key = g.player.inv.main?.key, dt = (now - this.wasAt) / 1000, long = key ? 0.6 : 0.1;
    if (!arm.there) { this.wasAt = 0; return; } // wherever it turns up again, it did not swing there
    tip.set(0, 0, -long).applyQuaternion(key ? arm.turn : arm.aim).add(arm.at);
    if (dt > 0 && dt < 0.1) this.fast += (tip.distanceTo(this.was) / dt - this.fast) * (1 - Math.exp(-dt * 45)); else this.fast = 0;
    this.was.copy(tip); this.wasAt = now;
    if (this.fast < REST) this.swings = false;
    if (this.swings || this.fast < SWING) return;
    way.set(0, 0, -1).applyQuaternion(key ? arm.turn : arm.aim).applyQuaternion(rig.spin); rig.out(arm.at, from); // a fist strikes along the arm
    if (!g.use.lash({ x: from.x, y: from.y, z: from.z, d: [way.x, way.y, way.z] }, long + MARGIN)) return;
    this.swings = true;
    arm.struck(now / 1000);
    feel(false, 0.8, 60);
  }

  /** The ring is open for as long as the key is down. One leans towards something with the hand, or pushes a stick there: the thumb that holds the key cannot reach its own one, so the other one does as well. */
  private choose() {
    const { keys: c, o: { wheel, arms, feel }, leant } = this, [arm] = arms(), { panel } = wheel, stick = [c.right, ...(this.walks ? [] : [c.left])].find(({ x, y }) => Math.hypot(x, y) > CHOOSES);
    const at = arm.there ? panel.through(arm.tip, arm.way(way, true)) : null, hand = at && { x: (at.x / panel.w - 0.5) * 2, y: (0.5 - at.y / panel.h) * 2 };
    // what a stick has chosen stays when that goes back to its middle
    if (stick) { wheel.lean(stick.x, stick.y); this.leant = hand ?? { x: 0, y: 0 }; }
    else if (hand && !(leant && Math.hypot(hand.x - leant.x, hand.y - leant.y) < LEANS)) { wheel.lean(hand.x, hand.y); this.leant = null; }
    if (c.held('B')) return;
    if (wheel.choose()) feel(false, 0.4, 20);
    this.armed = false;
  }

  /** In front of something open. */
  private browse() {
    const { keys: c, down, over, spots, lit, o: { ui, arms, targets, feel } } = this, both = arms();
    if (c.hit('B') || c.hit('Y')) { ui.back(); return; }
    const all = targets(), met = both.map((arm) => {
      let best: Met | null = null;
      if (arm.there) for (const t of all) { const at = t.panel.meet(arm.tip, arm.way(way, true)); if (at && (!best || at.far < best.far)) best = { t, ...at }; }
      return best;
    }), alone = (hand: Hand) => (met[hand]?.t.two ? null : met[hand] ?? null);
    // what the other hand holds for Shift does not count: whoever opened a chest with the left hand and now holds its grip wants to click with the right one
    const { points } = this, away: Hand = points ? 0 : 1, busy = [...down].some(([k, [t]]) => !t.two && k !== SHIFT[away]), mine = alone(points), theirs = busy && mine ? null : alone(away), main = points ? theirs : mine;
    // the other hand takes over with its trigger, or when this one hangs down. The one that digs only has to come over the window
    if (theirs && !busy && (!met[points] || c.hit(MEANS[away][0]![0]) || (points && !this.came))) { this.release(false); this.points = away; }
    this.came = !!main;
    const at = HANDS.map((hand) => (hand === this.points || met[hand]?.t.two ? met[hand]! : null));
    this.rest(at);
    for (const hand of HANDS) {
      const a = at[hand];
      if (!a) continue;
      spots[hand].copy(both[hand].way(way, true)).multiplyScalar(a.far).add(both[hand].tip);
      a.t.point(a, hand);
      const l = hand && a.t.two ? a.t.panel.also : a.t.panel.lit, now = l.z ? [l.x, l.y, l.z, l.w].join() : '';
      if (now !== lit[hand]) { lit[hand] = now; if (now) feel(hand === 1, 0.12, 8); }
    }
    for (const [key, [t, which, hand]] of down) if (!c.held(key)) { t.press(which, false, false, hand); down.delete(key); }
    for (const hand of HANDS) {
      const t = over[hand], n = t?.two ? 1 : over[hand ? 0 : 1]?.two ? 2 : 3; // the grip of one hand is Shift for the other one that writes
      if (t) for (const [key, which] of MEANS[hand].slice(0, n)) if (c.hit(key)) { down.set(key, [t, which, hand]); t.press(which, true, c.held(SHIFT[hand]), hand); feel(hand === 1, 0.35, 14); }
    }
  }
  /** The line of each hand rests on that, or on nothing any more. */
  private rest(at: readonly (Met | null)[]) {
    const { over, lit } = this;
    for (const hand of HANDS) {
      const was = over[hand], t = at[hand]?.t ?? null;
      if (t === was) continue;
      over[hand] = t; lit[hand] = '';
      if (was && (was.two || !at.some((a) => a?.t === was))) was.point(null, hand); // a window does not notice when its pointer goes from one hand to the other
    }
  }

  /** What the sticks do for as long as they are pushed. `toward`: how far the hand that points the way is turned away from where the player looks. */
  lead(i: Input, dt: number, toward: number) {
    const { keys: { left, right }, walks, over } = this, { game: g, ui, rig, wheel, settings } = this.o, far = walks ? Math.hypot(left.x, left.y) : 0, c = Math.cos(toward), s = Math.sin(toward);
    if (walks && (ui.playing || ui.strolling)) {
      i.forward = clamp(left.y * c + left.x * s, -1, 1); i.strafe = clamp(left.x * c - left.y * s, -1, 1);
    }
    if (ui.playing) {
      this.runs = far > (this.runs ? WALK : RUN) && left.y > 0.5;
      i.jump = this.keys.held('A');
      i.sneak = this.sneaks || (rig.low && !g.player.flying && !g.player.ride && !g.player.seat);
      i.sprint = this.sprints || this.runs;
      if (wheel.panel.shown || g.asleep || g.player.dead) { this.spins = 0; return; }
      const { x: pushed } = right;
      if (settings.smooth && Math.abs(pushed) < BACK) this.armed = true;
      const x = settings.smooth && !this.armed ? 0 : pushed, push = Math.abs(x);
      if (settings.smooth) {
        const s = damp(this.spins, -Math.sign(x) * push ** FINE * TURN * settings.stick, push ? BEGINS : ENDS, dt);
        this.spins = push || Math.abs(s) > 0.01 ? s : 0;
        if (this.spins) rig.turnBy(this.spins * dt);
        return;
      }
      if (push < BACK) this.armed = true; else if (this.armed && push > PUSHED && push > Math.abs(right.y)) { this.armed = false; rig.turnBy(-Math.sign(x) * LEAP); }
    } else if (right.y || left.y) over.find((t) => t && !t.two)?.scroll(-(Math.abs(right.y) > Math.abs(left.y) ? right.y : left.y) * SCROLL * dt);
  }
  private runs = false;
}
