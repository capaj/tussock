import { angleDelta, clamp, damp, lerp, smoothstep, TAU } from '../core/math.ts';
import type { Stance } from '../entity/figure.ts';
import type { Look } from '../entity/look.ts';
import type { View } from '../render/engine.ts';
import type { PartLight } from '../render/fur.ts';
import { G } from '../render/globals.ts';
import * as B from '../world/blocks.ts';
import type { Game } from './game.ts';
import { clear, free } from './physics.ts';

/** Where a picture is taken from, and which way. */
export interface Eye { x: number; y: number; z: number; yaw: number; pitch: number; fov: number }
/** What it is about: all of somebody, or their head. */
export type Part = 'whole' | 'head';

/** For each part, in metres: the height in the middle of the picture, how much has to fit in from there upwards and to the sides, how much higher the camera stands, and from how far away it looks best. */
const VIEWS: Record<Part, { y: number; up: number; wide: number; over: number; far: number }> = { whole: { y: 0.95, up: 1.15, wide: 0.62, over: 0.30, far: 4.0 }, head: { y: 1.60, up: 0.47, wide: 0.43, over: 0.05, far: 2.2 } };
/** How far they turn aside from the camera by themselves, and to show what they carry on their back. */
const ASIDE = -0.36, BACK = 2.75;
/** Seconds they show their back for. */
const GLANCE = 2.3;

/**
 * Somebody stands for their picture while they choose what to look like: in the country behind the title, or where the player is, in
 * front of a mirror. Finds a place, and moves the camera and the person.
 */
export class Fitting {
  /** Where their feet are, null as long as there is no place for them. */
  spot: { x: number; y: number; z: number } | null = null;
  /** The camera of the title sees that place. */
  seen = false;
  /** How much further down than usual it has to look, so that they are in the picture down to their boots. */
  private tip = 0;
  /** The choosing goes on. */
  open = false;
  private readonly game: Game;
  /** The camera of the title. `calm` is 1 while somebody stands in its picture: it then keeps almost still. */
  private readonly title: ((now: number, calm: number) => Eye) | null;
  /** Between which shares of the width the picture is not covered by anything. */
  private room: [number, number] = [0, 1];
  private sought = '';
  private part: Part = 'whole';
  /** 0 as far away as the title .. 1 right in front of them. */
  private near = 0;
  /** What the lens is set to: see VIEWS. */
  private lens = { ...VIEWS.whole, mid: 0, back: 1 };
  /** The side on which the camera stands, seen from them (0 = +z), and how far back it can go there. */
  private side = 0;
  private reach = 9;
  /** The mirror in front of them, which should not stand in the picture. */
  private glass: [number, number] | null = null;
  /** Radians somebody turned them by, how fast they go on turning, and whether they come round to the front again. */
  private turned = 0;
  private spin = 0;
  private front = true;
  private held = false;
  private shown = 0;
  private until = 0;
  private head = 0;
  private hello = -99;
  private now = 0;
  private pitch = 0;

  constructor(game: Game, title: Fitting['title'] = null) { this.game = game; this.title = title; }

  // ------------------------------------------------------------ what the interface asks for

  /** Puts this on them. */
  wear(look: Look) { this.game.dress(look); }
  /** Looks at another part of them, from the front. */
  show(part: Part) { if (part !== this.part) { this.part = part; this.front = true; } }
  /** They turn round for a moment, because something on their back has changed. */
  glance() { this.until = this.now + GLANCE; this.front = true; }
  /** Somebody takes hold of them, turns them by so many radians, and lets go again. */
  hold(on: boolean) { this.held = on; if (on) { this.spin = 0; this.turned += this.shown; this.shown = this.until = 0; this.front = false; } }
  turn(by: number, dt: number) { this.turned += by; this.spin = lerp(this.spin, by / Math.max(dt, 0.004), 0.5); }
  /** They raise a hand. */
  greet() { this.hello = this.now; }
  /** What part of the width is free, from 0 to 1. */
  clear(from: number, to: number) {
    const [a] = this.room;
    this.room = [clamp(from, 0, 0.85), clamp(to, 0.15, 1)];
    if (this.glass && Math.abs(this.room[0] - a) > 0.05) this.face(this.toGlass);
  }
  /** Begins or ends the choosing. Whoever stood in front of a mirror is themselves again afterwards. */
  begin(on: boolean) {
    if (!this.title) { if (!on && this.game.model === this) { this.game.model = null; this.game.engine.post.cut(); } return; }
    this.open = on;
    this.part = 'whole';
    this.front = true;
    if (on && !this.spot) this.seek(true);
    if (!this.seen) { this.near = on ? 1 : 0; this.lens.mid = this.mid; this.game.engine.post.cut(); }
  }
  /** Where they are on the screen, in shares of its width and height: left, top, width, height. */
  get frame(): [number, number, number, number] | null {
    const s = this.spot, { cam, outW, outH } = this.game.engine;
    if (!s || !this.seen) return null;
    const t = Math.tan((cam.fov * Math.PI) / 360), at = (y: number) => { const dx = s.x - cam.pos.x, dy = s.y + y - cam.pos.y, dz = s.z - cam.pos.z, sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw), sp = Math.sin(cam.pitch), cp = Math.cos(cam.pitch), flat = -dx * sy - dz * cy, front = Math.max(0.1, flat * cp + dy * sp); return [(((dx * cy - dz * sy) / front / t) * (outH / outW) + cam.shift) * 0.5 + 0.5, 0.5 - ((dy * cp - flat * sp) / front / t) * 0.5] as const; };
    const [x, low] = at(-0.05), [, high] = at(1.98), h = low - high, w = ((h * outH) / outW) * 0.46;
    return [x - w / 2, high, w, h];
  }

  // ------------------------------------------------------------ a place

  private get mid() { return this.room[0] + this.room[1] - 1; }
  /** Looks for level ground in the open where the title has room for somebody, or with `any`, wherever they can be looked at. */
  private seek(any = false): void {
    const { world, get, engine } = this.game, e = this.title!(0, 1), lens = (e.fov * Math.PI) / 360, t = Math.tan(lens), aspect = engine.outW / engine.outH, half = (this.room[1] - this.room[0]) * 0.5, sy = Math.sin(e.yaw), cy = Math.cos(e.yaw), floor = world.topSolid(Math.floor(e.x), Math.floor(e.z), false) + 1;
    let best = -Infinity;
    this.spot = null; this.seen = false;
    /** How good a place is, NaN when nobody can stand there. */
    const ground = (x: number, z: number): [y: number, worth: number] => {
      const X = Math.floor(x), Z = Math.floor(z), y = world.topSolid(X, Z, false) + 1;
      if (!world.loaded(X, Z) || y < 2 || !free(get, x, y, z, 0.7, 2.1) || [B.WATER, B.MAGMA].includes(get(X, y, Z) & 255)) return [y, NaN];
      let rough = 0;
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) rough += Math.min(2, Math.abs(world.topSolid(X + dx, Z + dz, false) + 1 - y));
      return [y, -rough * 0.5 - Math.abs(y - floor) * 0.4 + (world.lightAt(X, y + 1, Z).sky > 13 ? 1.5 : 0)];
    };
    const take = (x: number, y: number, z: number, worth: number, seen: boolean, tip = 0) => { if (!(worth > best)) return; best = worth; this.spot = { x, y, z }; this.seen = seen; this.tip = tip; };
    if (half >= 0.11) for (let d = 3.0; d <= 7.4; d += 0.4) for (let k = -2; k <= 2; k++) {
      const nx = this.mid * 0.92 + k * half * 0.2, right = nx * t * aspect * d, x = e.x - sy * d + cy * right, z = e.z - cy * d - sy * right, [y, worth] = ground(x, z), tip = Math.min(0, lens * 0.88 - e.pitch - Math.atan((e.y - y) / d));
      if (Number.isNaN(worth) || tip < -0.26 || Math.atan((y + 2 - e.y) / d) - e.pitch - tip > lens * 0.9 || !clear(get, e.x, e.y, e.z, x, y + 1.7, z) || !clear(get, e.x, e.y, e.z, x, y + 0.4, z)) continue;
      take(x, y, z, worth - Math.abs(k) * 0.35 - Math.abs(d - 3.8) * 0.6 + tip * 7, true, tip);
    }
    if (any && !this.spot) for (let r = 0; r <= 14; r += 1) for (let a = 0; a < TAU; a += r ? 1.2 / r : TAU) {
      const x = Math.floor(e.x + Math.cos(a) * r) + 0.5, z = Math.floor(e.z + Math.sin(a) * r) + 0.5, [y, worth] = ground(x, z);
      if (!Number.isNaN(worth)) take(x, y, z, worth - r * 0.15 + Math.min(4, this.space(x, y, z, Math.atan2(e.x - x, e.z - z), 4)), false);
    }
    if (any) this.spot ??= { x: e.x, y: floor, z: e.z };
    const s = this.spot as Fitting['spot'];
    if (s) this.face(Math.atan2(e.x - s.x, e.z - s.z));
  }
  /** How far a camera can draw back from somebody in a direction without getting into what grows or hangs at its height. `over`: also over what hides their legs, like a crate or a step in the land. */
  private space(x: number, y: number, z: number, side: number, most: number, over = false): number {
    const { get } = this.game, dx = Math.sin(side), dz = Math.cos(side), Y = Math.floor(y + 1.25), low = over ? 1 : 0.55;
    let r = 0.7;
    for (; r < most; r += 0.1) { const X = x + dx * (r + 0.1), Z = z + dz * (r + 0.1); if (get(Math.floor(X), Y, Math.floor(Z)) & 255 || !free(get, X, y + low, Z, 0.36, 1.7 - low)) break; }
    return r;
  }
  /** The camera comes to stand on that side of them, or as close to it as there is room. Every step back is worth less than the one before: from very close somebody looks odd. */
  private face(side: number) {
    const { x, y, z } = this.spot!, want = VIEWS.whole.far;
    let best = -Infinity;
    for (let i = 0; i <= 9; i++) for (const s of i % 9 ? [1, -1] : [1]) for (const over of [false, true]) {
      const a = side + s * i * 0.349, r = this.space(x, y, z, a, 9, over), d = Math.min(r, want), worth = -1.6 / d - i * 0.03 - (over ? 0.55 : 0) - (this.glass && this.barred(a, d) ? 0.5 : 0);
      if (worth > best) { best = worth; this.side = a; this.reach = r; }
    }
  }
  private get toGlass() { const s = this.spot!, [x, z] = this.glass!; return Math.atan2(x - s.x, z - s.z); }
  /** From this side and distance the mirror would be seen beside them. */
  private barred(side: number, d: number): boolean {
    const s = this.spot!, [mx, mz] = this.glass!, dx = mx - s.x - Math.sin(side) * d, dz = mz - s.z - Math.cos(side) * d, front = -dx * Math.sin(side) - dz * Math.cos(side), right = dx * Math.cos(side) - dz * Math.sin(side), { engine } = this.game;
    if (front < 0.3) return false;
    const half = (Math.max(VIEWS.whole.up, VIEWS.whole.wide / Math.max((this.room[1] - this.room[0]) * (engine.outW / engine.outH), 0.15)) / d) * (engine.outW / engine.outH), at = (0.5 * (this.room[0] + this.room[1])) * 2 - 1 + right / front / half, wide = 0.75 / front / half;
    return at + wide > this.room[0] * 2 - 1 && at - wide < this.room[1] * 2 - 1;
  }
  /** In front of a mirror: they stay where they are, and are looked at from where the mirror hangs. */
  static mirror(game: Game, x: number, z: number): Fitting {
    const f = new Fitting(game), b = game.player.body;
    f.spot = { x: b.x, y: b.y, z: b.z };
    f.open = true;
    f.near = 1;
    f.lens.back = 0.72;
    f.glass = [x, z];
    f.room = [0.34, 1]; // more or less, until the window has been measured
    f.face(f.toGlass);
    return f;
  }

  // ------------------------------------------------------------ every picture

  /** Behind the title: takes the place as soon as the land there has been built, and moves when the window changes its shape. */
  private settle() {
    if (this.open || this.near > 0) return;
    const { engine, world } = this.game, e = this.title!(0, 1), key = `${(engine.outW / engine.outH).toFixed(2)} ${this.room.map((r) => r.toFixed(2)).join()}`;
    if (key === this.sought) return;
    for (const [dx, dz] of [[-9, -9], [9, -9], [-9, 9], [9, 9]] as const) if (!world.loaded(Math.floor(e.x) + dx, Math.floor(e.z) + dz)) return;
    this.sought = key;
    this.seek();
  }

  /** Points the camera. */
  shoot(cam: View, now: number, dt: number) {
    this.now = now;
    if (this.title) this.settle();
    const home = this.title?.(now, this.spot && this.seen ? 1 : 0) ?? null, s = this.spot, l = this.lens, v = VIEWS[this.part], k = 1 - Math.exp(-5.5 * dt), aspect = this.game.engine.outW / this.game.engine.outH;
    if (home && this.seen) home.pitch += this.tip;
    this.near = !this.title ? 1 : this.seen ? clamp(this.near + (this.open ? dt / 1.15 : -dt / 0.95), 0, 1) : this.open ? 1 : 0;
    // they come round to the front by themselves, unless somebody holds them
    if (!this.held) { this.turned += this.spin * dt; this.spin *= Math.exp(-3.2 * dt); }
    if (this.front) { this.spin = 0; this.turned = damp(this.turned, Math.round(this.turned / TAU) * TAU, 5, dt); }
    this.shown = damp(this.shown, now < this.until ? BACK : 0, 5, dt);
    const up = Math.max(v.up, v.wide / Math.max((this.room[1] - this.room[0]) * aspect, 0.15));
    for (const [key, to] of [['y', v.y], ['up', up], ['over', v.over], ['far', (v.far * up) / v.up], ['mid', this.mid], ['back', 1]] as const) l[key] += (to - l[key]) * k;
    if (!s) { if (home) { cam.pos.set(home.x, home.y, home.z); cam.yaw = home.yaw; cam.pitch = home.pitch; cam.fov = home.fov; cam.roll = cam.shift = 0; } return; }

    // everything from the lowest to the highest point has to fit in, and what sticks out towards the camera looks larger
    const d = Math.min(l.far * l.back, this.reach), top = Math.atan((l.up - l.over) / (d - 0.25)), low = Math.atan((l.up + l.over) / (d - 0.25)), fov = top + low, pitch = (top - low) / 2, yaw = this.side, x = s.x + Math.sin(this.side) * d, y = s.y + l.y + l.over, z = s.z + Math.cos(this.side) * d, f = smoothstep(0, 1, this.near), h = home ?? { x, y, z, yaw, pitch, fov: 0 };
    cam.pos.set(lerp(h.x, x, f), lerp(h.y, y, f), lerp(h.z, z, f));
    cam.yaw = h.yaw + angleDelta(h.yaw, yaw) * f;
    cam.pitch = lerp(h.pitch, pitch, f);
    cam.roll = 0;
    cam.shift = l.mid * f; // they stay upright this way, however close they are
    cam.fov = lerp(h.fov, (fov * 180) / Math.PI, f);
    this.pitch = Math.atan2(cam.pos.y - s.y - 1.62, Math.hypot(cam.pos.x - s.x, cam.pos.z - s.z));
    // a lamp beside the camera, so that a face never lies in its own shadow. By day it has to keep up with the sun
    const { sky } = this.game.world.lightAt(Math.floor(s.x), Math.floor(s.y + 1), Math.floor(s.z)), day = (sky / 15) * (1 - G.uNight.value), lit = f * lerp(0.55, 2.0, day), a = this.side + 0.75;
    G.uTorch.value.set(lit * 1.0, lit * 0.86, lit * 0.68, lit > 0.01 ? 6.5 : 0);
    G.uTorchAt.value.set(s.x + Math.sin(a) * 1.9, s.y + 2.3, s.z + Math.cos(a) * 1.9).sub(cam.pos);
  }

  /** In front of a mirror there is some light from all sides, so that colours can be told apart in the dark: a fire and a crystal together are nearly white. */
  fill(l: PartLight) { if (!this.title) { l.warm = Math.max(l.warm, 0.43); l.cool = Math.max(l.cool, 0.41); } }
  /** Where their trunk points, as in Figure. */
  get body() { return this.side + ASIDE + this.turned + this.shown; }
  /** How they stand there: at ease, with an eye on the camera. */
  stance(dt: number): Stance {
    const s = this.spot!, { body, now } = this, off = angleDelta(body, this.side), t = now - this.hello;
    this.head = damp(this.head, Math.abs(off) < 1.75 ? clamp(off, -0.8, 0.8) : 0, 7, dt);
    return {
      x: s.x, y: s.y, z: s.z, dx: 0, dz: 0, vy: 0, yaw: body + this.head - Math.PI, pitch: this.pitch * 0.8, walked: 0, pace: 0, eye: 1.62, swimming: false, sitting: false, flying: false, astride: false, row: 0, climbing: false, grounded: true,
      swing: 0, draw: -1, eat: -1, item: null, aside: null, dead: false, fall: 0, greet: smoothstep(0, 0.35, t) * (1 - smoothstep(1.9, 2.5, t)),
    };
  }
}
