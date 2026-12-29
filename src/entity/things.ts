import * as THREE from 'three';
import type { Rng } from '../core/math.ts';
import { bang, burns, unpacked } from '../game/fireworks.ts';
import { sound, type Stack } from '../game/inventory.ts';
import type { Fx, Harm, Noises, Person, Stage } from '../game/stage.ts';
import { item } from '../game/items.ts';
import { BREWS, EFFECT, type Brew, type Dose, type EffectKey } from '../game/potions.ts';
import { edge, rune, runic } from '../game/runes.ts';
import { RAIN } from '../game/weather.ts';
import { Mover, free, moveBy, rayBox, raycast, sense, solids, type Get, type Hit } from '../game/physics.ts';
import { SIDES } from '../game/places.ts';
import { VIOLET } from '../game/violet.ts';
import { findings, nearestHold } from '../world/gen/ruins.ts';
import { realmOf } from '../world/realms.ts';
import * as B from '../world/blocks.ts';
import type { BoxRenderer } from '../render/boxes.ts';
import type { FrameInfo } from '../render/engine.ts';
import type { FurRenderer, PartLight } from '../render/fur.ts';
import { COVER, shrink } from '../render/hand.ts';
import { flightBoxes, itemModel, tone, voxelBoxes, type ItemBox } from '../render/models.ts';
import { lightOn } from './body.ts';
import { Mob } from './mobs.ts';
import { FALLS, type Missile } from './missiles.ts';
import { Ride } from './rides.ts';
import { called } from './species.ts';
import type { Limb } from './wit.ts';

export interface Drop { id: number; m: Mover; s: Stack; age: number; wait: number; seed: number; /** Ticks since somebody reached for it, or -1, and who. */ taken: number; by: Person | null }
export interface Falling { id: number; m: Mover; v: number; /** Ticks until a lit keg goes off. */ fuse?: number; /** Where it began to fall. */ top?: number }
/** A block that a piston moves from this cell one step in direction d. */
export interface Slide { x: number; y: number; z: number; v: number; d: number; age: number }
/** A grain of experience. */
export interface Orb { id: number; m: Mover; n: number; age: number }
/** What the harm is put down to when it hits somebody, and what kind of harm that is. */
const HITS: Record<Missile, [cause: string, kind: Harm, sound: string]> = { stone: ['a thrown stone', 'arrow', 'rockHit'], arrow: ['an arrow', 'arrow', 'arrowHit'], flask: ['a flask', 'magic', 'smash'], bolt: ['a crossbow bolt', 'arrow', 'arrowHit'], harpoon: ['a harpoon', 'arrow', 'arrowHit'], ember: ['a burning ember', 'fire', 'hiss'], fireball: ['a fireball', 'fire', 'hiss'], snowball: ['a snowball', 'arrow', 'snowHit'], iceball: ['a ball of ice', 'arrow', 'snowHit'], spit: ['spittle', 'arrow', 'spat'], gust: ['a gust of wind', 'arrow', 'gust'], pearl: ['a pearl', 'arrow', 'smash'], skull: ['a skull', 'magic', 'rockHit'], orb: ['a drifting orb', 'magic', 'smash'], breath: ['the breath of a dragon', 'magic', 'hiss'], rocket: ['a firework rocket', 'blast', 'rockHit'], eye: ['an eye of ender', 'magic', 'smash'] };
/** Those that stay where they hit. */
const STICKS = new Set<Missile>(['arrow', 'bolt', 'harpoon']);
export interface Shot { id: number; kind: Missile; /** What one gets for pulling it out again. */ back?: Stack; /** There are enchantments on it. */ gleam?: boolean; /** How eagerly it comes back to whoever threw it, 1..3, and whether it is on its way. */ loyal?: number; home?: boolean; /** Which flask, or the one whose contents are on an arrow. */ item?: string; /** What it does besides hurting. */ dose?: Dose; /** Whom it turns after. */ after?: Mob | Person; /** How big a blast it goes off with; that never harms the ground. */ blast?: number; /** Ticks it sets somebody alight for. */ fire?: number; /** How hard it throws somebody back. */ push?: number; /** What is in a rocket, the tick of its life after which it goes off, and whether it goes straight ahead because something aimed it. */ fill?: string; fuse?: number; aimed?: boolean; /** Something at its side holds it back, and it has got away from whoever lit it. */ held?: boolean; off?: boolean; x: number; y: number; z: number; px: number; py: number; pz: number; vx: number; vy: number; vz: number; by: Mob | Person | null; damage: number; age: number; stuck: boolean; keep: boolean; seed: number }

const LIFE = 6000, SLIDE = 2, LINGER = 8;
/** For how many ticks something flies into the pocket of whoever picks it up. */
export const POCKETED = 4;
/** For how many ticks lit TNT swells before it goes off. */
const SWELLS = 10;
/** Experience comes in grains of these sizes, and how far somebody draws them in. */
const GRAINS = [73, 37, 17, 7, 3, 1], PULL = 8;
const GRAIN: ItemBox[] = [0, 0.785].map((a) => ({ from: [5, 5, 5], to: [11, 11, 11], ...tone('plaster', 0.62, 0.72, 0.12), glow: 5, rot: [a, a * 1.3, a] }));
/** Shots that fly point first with their size, and how big the others look. */
const SLIM = new Map<Missile, number>([['arrow', 0.85], ['bolt', 0.85], ['harpoon', 0.62], ['rocket', 0.62]]), SIZE: Partial<Record<Missile, number>> = { ember: 0.3, fireball: 0.75, snowball: 0.22, iceball: 0.3, spit: 0.16, gust: 0.5, pearl: 0.3, skull: 0.6, orb: 0.34, breath: 0.7, eye: 0.3 };
const glows = (c: [number, number, number], k: number, n = 2): ItemBox[] => Array.from({ length: n }, (_, i) => ({ from: [3.5 - i, 3.5 - i, 3.5 - i], to: [12.5 + i, 12.5 + i, 12.5 + i], ...tone('plaster', ...c), glow: k, rot: [i * 0.785, i * 0.6, i * 0.785] }));
const cube = (tex: string, k = 1): ItemBox[] => [{ from: [3, 3, 3], to: [13, 13, 13], ...tone(tex, k, k, k) }, { from: [2, 5, 5], to: [14, 11, 11], ...tone(tex, k, k, k) }, { from: [5, 2, 5], to: [11, 14, 11], ...tone(tex, k, k, k) }, { from: [5, 5, 2], to: [11, 11, 14], ...tone(tex, k, k, k) }];
const LOOK: Partial<Record<Missile, ItemBox[]>> = {
  ember: glows([1.0, 0.36, 0.05], 7), fireball: [...glows([1.0, 0.3, 0.04], 6), ...cube('basalt')], snowball: cube('snow'), iceball: cube('ice'), spit: cube('plaster', 0.9), orb: glows([0.72, 0.5, 1.0], 4), breath: glows([1.0, 0.13, 0.55], 5),
  gust: [0, 0.6, 1.2].map((r) => ({ from: [1, 6 + r * 1.5, 1], to: [15, 7.2 + r * 1.5, 15], ...tone('ice', 0.75, 0.85, 0.95), rot: [0, r * 2, 0] })),
  skull: [{ from: [3, 4, 3], to: [13, 13, 13], ...tone('plaster', 0.07, 0.065, 0.065) }, { from: [4.4, 2.2, 6], to: [11.6, 4.4, 12.6], ...tone('plaster', 0.06, 0.055, 0.055) }, ...[4.6, 9.2].map((x): ItemBox => ({ from: [x, 7.2, 12.6], to: [x + 2.2, 9.8, 13.3], ...tone('plaster', 0.4, 0.75, 1), glow: 5 }))],
};
/** Arrows and bolts by what is on them. */
const SHAFTS = new Map<string | undefined, ItemBox[]>();
const shaft = (on?: string): ItemBox[] => { let b = SHAFTS.get(on); if (!b) SHAFTS.set(on, (b = flightBoxes(tint({ item: on })))); return b; };
/** The colour of what an arrow is dipped in, if anything. */
export const tint = ({ item: on }: { item?: string }): [number, number, number] | undefined => { const c = on === 'spectral_arrow' ? EFFECT.glowing.color : EFFECT[BREWS.get(on ?? '')?.effect as EffectKey]?.color; return c && [...c]; };
const look = (a: { kind: Missile; item?: string }): ItemBox[] => LOOK[a.kind] ?? (a.kind === 'arrow' || a.kind === 'bolt' ? shaft(a.item) : a.kind === 'stone' ? boxesOf(B.RUBBLE) : itemModel(a.kind === 'flask' ? a.item ?? 'water_vial' : a.kind === 'pearl' ? 'flicker_pearl' : a.kind === 'eye' ? 'ender_eye' : a.kind).boxes);
/** Those that can be struck in flight. */
export const BATS: ReadonlySet<Missile> = new Set<Missile>(['fireball', 'orb', 'gust']);
/** Those that go to pieces wherever they hit. */
export const breaks = (a: { kind: Missile }) => a.kind === 'flask' || a.kind === 'pearl';
/** What people throw besides flasks, by the key of the item. */
export const LOBS: Record<string, { kind: Missile; damage?: number; keep?: boolean }> = { egg: { kind: 'flask' }, flicker_pearl: { kind: 'pearl' }, gust: { kind: 'gust', damage: 1 }, snowball: { kind: 'snowball' }, harpoon: { kind: 'harpoon', damage: 8, keep: true }, ender_eye: { kind: 'eye', keep: true } };
/** Can somebody throw this? */
export const lobbed = (key: string) => key in LOBS || BREWS.get(key)?.vessel === 'flask';
/** What becomes of a thing that somebody throws. One that is worth fetching keeps its wear and its enchantments, and falls to pieces with its last throw. */
export function thrown(s: Stack, fetch: boolean): Pick<Shot, 'kind' | 'item' | 'damage' | 'keep' | 'back' | 'gleam' | 'loyal'> {
  const how = LOBS[s.key], uses = item(s.key).tool?.uses ?? Infinity, loyal = rune(s, 'loyal');
  return { kind: how?.kind ?? 'flask', item: s.key, damage: how?.damage ?? 0, keep: fetch && !!how?.keep && (s.wear ?? 0) < uses, ...(how?.keep ? { back: { ...s, n: 1 } } : {}), ...(runic(s) ? { gleam: true } : {}), ...(loyal ? { loyal } : {}) };
}
/** Ticks for which a loyal one stays where it hit. */
const STAYS = 5;
/** How far a flask reaches when it bursts. */
const BURST = 4;
/** For how many ticks a shot flies on that meets nothing. */
export const lasts = (a: { kind: Missile }) => (a.kind === 'gust' ? 60 : a.kind === 'ember' ? 100 : 400);
/** How far off a wall a gust bursts. */
const OFF = 0.25;
/** The world as a shot meets it: it goes through grass, flowers, torches and open gates, and a gust through End Crystals as well. */
const open = (a: { kind: Missile }, get: Get): Get => { const hard = solids(get); return a.kind === 'gust' ? (x, y, z) => { const v = hard(x, y, z); return (v & 255) === B.END_CRYSTAL ? 0 : v; } : hard; };
const mtx = new THREE.Matrix4(), t = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3();
const light: PartLight = { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 };
/** Feels its way for whichever rocket moves just now. */
const nose = new Mover(0.25, 0.25);
const voxels = new Map<number, ItemBox[]>();
const boxesOf = (v: number) => { let b = voxels.get(v); if (!b) voxels.set(v, (b = voxelBoxes(v))); return b; };

/** What one gets for pulling it out of wherever it stuck. */
export const picked = (a: { kind: Missile; back?: Stack; item?: string }): Stack => a.back ?? { key: a.item === 'spectral_arrow' ? a.item : a.kind === 'harpoon' ? 'harpoon' : 'arrow', n: 1 };
export const ammunition = (s?: Stack | null) => s?.key === 'arrow' || s?.key === 'spectral_arrow';
/** The bow, dispenser and server all create the same projectile. A hit spends it, a miss can be recovered. */
export function arrow(key?: string): Pick<Shot, 'kind' | 'item' | 'dose'> {
  return key === 'spectral_arrow' ? { kind: 'arrow', item: key, dose: { effect: 'glowing', ticks: 200, level: 1 } } : { kind: 'arrow' };
}
/** Close enough to a person to be picked up in passing. */
export const reaches = (d: Drop, who: Person) => { const b = who.body, m = d.m; return !who.dead && Math.abs(m.x - b.x) < 1.3 && Math.abs(m.z - b.z) < 1.3 && m.y > b.y - 0.75 && m.y < b.y + b.h + 0.5; };
export const within = (a: Shot, who: Person) => { const b = who.body; return !who.dead && Math.abs(a.x - b.x) < 1 && Math.abs(a.z - b.z) < 1 && a.y > b.y - 0.6 && a.y < b.y + 2.2; };

export interface DropSave { x: number; y: number; z: number; s: Stack; age: number }

/** Loose things in the world: items on the ground, falling blocks, arrows and thrown stones. */
export class Things {
  drops: Drop[] = [];
  falling: Falling[] = [];
  shots: Shot[] = [];
  slides: Slide[] = [];
  orbs: Orb[] = [];
  /** Which pile went into which one lately, by their numbers. Whoever is far behind still sees both. */
  private readonly joined = new Map<number, number>();
  private next = 1;
  protected readonly game: Stage;
  constructor(game: Stage) { this.game = game; }

  /** Leaves a stack lying around. Without a push it hops a little. Whoever throws the same dice gets the same hop. */
  drop(x: number, y: number, z: number, stack: Stack, push?: [number, number, number], wait = 10, dice = this.game.rng): Drop {
    const d = this.loose(this.next++, x, y, z, stack, push, wait, dice);
    this.drops.push(d);
    if (this.drops.length > 400) this.drops.shift();
    return d;
  }
  protected loose(id: number, x: number, y: number, z: number, stack: Stack, push: [number, number, number] | undefined, wait: number, r: Rng): Drop {
    const m = new Mover(0.25, 0.25);
    m.put(x, y, z);
    if (push) [m.vx, m.vy, m.vz] = push; else { m.vx = r.range(-0.08, 0.08); m.vy = 0.2; m.vz = r.range(-0.08, 0.08); }
    return { id, m, s: { ...stack }, age: 0, wait, seed: r.next(), taken: -1, by: null };
  }
  /** Experience springs out and looks for somebody. */
  shed(x: number, y: number, z: number, n: number) {
    const r = this.game.rng;
    for (let left = Math.floor(n); left > 0;) {
      const k = GRAINS.find((g) => g <= left)!, m = new Mover(0.2, 0.2);
      left -= k;
      m.put(x + r.range(-0.15, 0.15), y, z + r.range(-0.15, 0.15));
      m.vx = r.range(-0.1, 0.1); m.vy = r.range(0.12, 0.26); m.vz = r.range(-0.1, 0.1);
      this.orbs.push({ id: this.next++, m, n: k, age: 0 });
    }
    while (this.orbs.length > 200) { const [a, c] = this.orbs.splice(0, 2); this.orbs.push({ ...c!, n: Math.min(60000, c!.n + a!.n) }); }
  }
  /** Lets go of a block that lost its footing. */
  fall(x: number, y: number, z: number, v: number) { const m = new Mover(0.98, 0.98); m.put(x + 0.5, y, z + 0.5); this.falling.push({ id: this.next++, m, v, top: y }); }
  /** A lit keg: it hops, hisses and goes off. */
  prime(x: number, y: number, z: number, fuse: number) {
    const m = new Mover(0.98, 0.98), r = this.game.rng, a = r.next() * 6.283;
    m.put(x + 0.5, y, z + 0.5);
    m.vx = Math.sin(a) * 0.02; m.vy = 0.2; m.vz = Math.cos(a) * 0.02;
    this.falling.push({ id: this.next++, m, v: B.BLAST_KEG, fuse });
    this.game.audio.play('fuse', x + 0.5, y + 0.8, z + 0.5, 0.8);
  }
  /** A piston moves this block one step on; the cells themselves are looked after elsewhere. */
  slide(x: number, y: number, z: number, v: number, d: number) { this.slides = this.slides.filter((s) => s.age < SLIDE || s.x + SIDES[s.d]![0] !== x || s.y + SIDES[s.d]![1] !== y || s.z + SIDES[s.d]![2] !== z); this.slides.push({ x, y, z, v, d, age: 0 }); }
  /** What lies there under this number, or the pile it has become part of. */
  lying(id: number): Drop | undefined {
    for (let to = this.joined.get(id); to !== undefined; to = this.joined.get(id)) id = to;
    return this.drops.find((d) => d.id === id);
  }
  /** Something has been taken away as a whole. */
  gone(d: Drop) { this.drops = this.drops.filter((q) => q !== d); }
  shoot(shot: Omit<Shot, 'id' | 'px' | 'py' | 'pz' | 'age' | 'stuck' | 'seed'>): Shot { const a = { ...shot, id: this.next++, px: shot.x, py: shot.y, pz: shot.z, age: 0, stuck: false, seed: this.game.rng.next() }; this.shots.push(a); return a; }

  /** Lets a rocket go: upwards, faster and faster, or straight ahead if something aims it. */
  loft(x: number, y: number, z: number, fire: string, by: Person | null, aim?: readonly [number, number, number]) {
    const r = this.game.rng, sway = () => (r.next() - r.next()) * 0.0023, [vx, vy, vz] = aim ? aim.map((k) => k * 0.5 + (r.next() - r.next()) * 0.0086) : [sway(), 0.05, sway()];
    this.shoot({ kind: 'rocket', x, y, z, vx: vx!, vy: vy!, vz: vz!, by, damage: 0, keep: false, fill: fire, fuse: burns(unpacked(fire).flight, r), ...(aim && { aimed: true }) });
    this.game.audio.play('rocket', x, y, z, 1);
  }
  /** One tick in the life of a rocket. A wall slows it down only as long as it is in the way; a star in it goes off at the first touch, and so does every rocket that meets somebody. */
  private soar(a: Shot): boolean {
    const g = this.game;
    if (!g.world.loaded(Math.floor(a.x), Math.floor(a.z))) return true;
    if (!a.aimed) { if (!a.held) { a.vx *= 1.15; a.vz *= 1.15; } a.vy += 0.04; }
    const len = Math.hypot(a.vx, a.vy, a.vz), d = unit(a), wall = raycast(solids(g.get), a.x, a.y, a.z, d[0], d[1], d[2], len), reach = wall ? wall.t : len;
    const by = a.by?.body, gap = by && (by.w + 0.25) / 2 + 1;
    a.off ||= !by || Math.abs(by.x - a.x) > gap! + Math.abs(a.vx) || Math.abs(by.z - a.z) > gap! + Math.abs(a.vz) || a.y > by.y + by.h + 1 || a.y + a.vy + 1.25 < by.y;
    const meets = (m: Limb) => { const r = m.w / 2 + 0.3; return rayBox(a.x, a.y, a.z, d[0], d[1], d[2], m.x - r, m.y - 0.3, m.z - r, m.x + r, m.y + m.h + 0.3, m.z + r) < reach; };
    const met = g.mobs.list.some((m) => !m.dead && (a.off || m !== a.by) && (meets(m.body) || m.wit?.limbs.some(meets))) || g.people.some((p) => !p.dead && (a.off || p !== a.by) && meets(p.body));
    nose.put(a.x, a.y - 0.125, a.z);
    moveBy(g.get, nose, a.vx, a.vy, a.vz);
    a.x = nose.x; a.y = nose.y + 0.125; a.z = nose.z;
    a.held = nose.hitSide;
    if (!met && !(wall && bang(unpacked(a.fill ?? ''))) && a.age <= (a.fuse ?? 0)) return true;
    g.salute(a.x, a.y, a.z, a.fill ?? '', [a.vx, a.vy, a.vz], a.by instanceof Mob ? null : a.by);
    return false;
  }

  /** Can somebody strike that? A gust only if a creature has sent it. */
  strikes(a: Shot, by: Person): boolean { return BATS.has(a.kind) && a.by !== null && a.by !== by && (a.kind !== 'gust' || a.by instanceof Mob); }
  /** Somebody strikes a ball of fire, or a gust, back to where it came from. A drifting orb simply bursts. */
  bat(a: Shot, by: Person, [x, y, z]: readonly [number, number, number]): boolean {
    if (!this.strikes(a, by)) return false;
    if (a.kind === 'orb') { this.shots = this.shots.filter((q) => q !== a); this.splinter(a, a.x, a.y, a.z, [x, y, z], this.game.fx); this.game.audio.play('smash', a.x, a.y, a.z, 0.6); return true; }
    const v = a.kind === 'gust' ? 1.5 : Math.max(0.7, Math.hypot(a.vx, a.vy, a.vz));
    a.vx = x * v; a.vy = y * v; a.vz = z * v; a.by = by; a.age = 0; delete a.after;
    this.game.audio.play('knock', a.x, a.y, a.z, 0.7);
    return true;
  }

  tick() {
    this.tickDrops();
    this.tickFalling();
    this.tickShots();
    this.tickSlides();
    this.tickOrbs();
  }
  /** Bodies that give way to moving blocks. People elsewhere see to themselves. */
  protected movable(): Mover[] { const g = this.game; return [...g.people.filter((p) => p.grab && !p.dead && !g.rides.of(p)).map((p) => p.body), ...g.mobs.list.filter((m) => !m.dead).map((m) => m.body), ...this.drops.map((d) => d.m), ...g.rides.list.filter((r) => !r.rail).map((r) => r.m)]; }
  protected tickSlides() {
    if (!this.slides.length) return;
    const g = this.game, all = this.slides.some((s) => s.age < SLIDE) ? this.movable() : [];
    for (const s of this.slides) {
      if (++s.age > SLIDE) continue;
      const [dx, dy, dz] = SIDES[s.d]!, k = s.age / SLIDE, x = s.x + dx * k, y = s.y + dy * k, z = s.z + dz * k;
      for (const m of all) {
        const r = m.w / 2, e = 1e-3;
        if (m.x + r <= x + e || m.x - r >= x + 1 - e || m.y + m.h <= y + e || m.y >= y + 1 - e || m.z + r <= z + e || m.z - r >= z + 1 - e) continue;
        const far = Math.min(0.62, dx > 0 ? x + 1 - m.x + r : dx < 0 ? m.x + r - x : dy > 0 ? y + 1 - m.y : dy < 0 ? m.y + m.h - y : dz > 0 ? z + 1 - m.z + r : m.z + r - z) + 0.001, ground = m.onGround;
        moveBy(g.get, m, dx * far, dy * far, dz * far);
        m.onGround = ground || dy > 0;
        if (dy > 0) { m.vy = Math.max(0, m.vy); m.fallen = 0; }
      }
    }
    this.slides = this.slides.filter((s) => s.age < LINGER);
  }

  private tickOrbs() {
    const g = this.game;
    for (const o of this.orbs) {
      const m = o.m;
      o.age++;
      m.px = m.x; m.py = m.y; m.pz = m.z;
      if (!g.world.loaded(Math.floor(m.x), Math.floor(m.z))) continue;
      sense(g.get, m);
      if (m.hot > 0.05) { o.age = LIFE; continue; }
      if (m.wet > 0) { m.vy = m.vy * 0.9 + 0.008; m.vx *= 0.94; m.vz *= 0.94; } else m.vy -= 0.03;
      const who = g.nearest(m), b = who.body, dx = b.x - m.x, dy = b.y + b.h * 0.5 - m.y, dz = b.z - m.z, d = Math.hypot(dx, dy, dz);
      if (!who.dead && d < PULL) {
        if (d < 1.15 && o.age > 8) { who.learn(o.n); o.age = LIFE; continue; }
        const k = ((1 - d / PULL) ** 2 * 0.12) / (d || 1);
        m.vx += dx * k; m.vy += dy * k + 0.012; m.vz += dz * k;
      }
      moveBy(g.get, m, m.vx, m.vy, m.vz);
      const drag = m.onGround ? 0.7 : 0.97;
      m.vx *= drag; m.vz *= drag; m.vy *= 0.97;
    }
    if (g.tick % 20 === 0) for (let i = 0; i < this.orbs.length; i++) for (let j = i + 1; j < this.orbs.length; j++) {
      const a = this.orbs[i]!, c = this.orbs[j]!;
      if (a.age >= LIFE || c.age >= LIFE || a.n + c.n > 60000 || Math.abs(a.m.x - c.m.x) + Math.abs(a.m.y - c.m.y) + Math.abs(a.m.z - c.m.z) > 0.7) continue;
      a.n += c.n;
      c.age = LIFE;
    }
    this.orbs = this.orbs.filter((o) => o.age < LIFE && o.m.y > -30);
  }

  /** One tick of the way into somebody's pocket. */
  protected pocket(d: Drop) {
    const { m } = d, b = d.by!.body;
    d.taken++;
    m.x += (b.x - m.x) * 0.45; m.y += (b.y + 0.9 - m.y) * 0.45; m.z += (b.z - m.z) * 0.45;
  }
  /** One tick of falling, rolling and floating about. Returns true if it burns up. */
  protected drift({ m, s }: Drop): boolean {
    const { get } = this.game;
    sense(get, m);
    const floats = m.hot > 0 && (s.key === 'ancient_debris' || (s.key.startsWith('netherite_') && s.key !== 'netherite_upgrade'));
    if (m.wet > 0 || floats) { m.vy += Math.max(m.wet, m.hot) > 0.2 ? 0.012 : -0.01; m.vx *= 0.94; m.vz *= 0.94; m.vy *= 0.9; } else m.vy -= 0.04;
    if (m.hot > 0.05 && !floats) return true;
    moveBy(get, m, m.vx, m.vy, m.vz);
    const under = m.onGround ? B.BLOCKS[get(Math.floor(m.x), Math.floor(m.y - 0.1), Math.floor(m.z)) & 255]!.slip : 1;
    m.vx *= 0.98 * under; m.vz *= 0.98 * under; m.vy *= 0.98;
    return false;
  }
  private tickDrops() {
    const g = this.game;
    for (const d of this.drops) {
      const m = d.m;
      d.age++;
      if (d.wait > 0) d.wait--;
      m.px = m.x; m.py = m.y; m.pz = m.z;
      if (d.taken >= 0) { this.pocket(d); continue; }
      if (!g.world.loaded(Math.floor(m.x), Math.floor(m.z))) continue;
      if (this.drift(d)) { d.age = LIFE; g.audio.play('hiss', m.x, m.y, m.z, 0.4); g.fx.smoke(m.x, m.y + 0.2, m.z, 3); continue; }
      // walk over it to pick it up
      if (!d.wait) for (const who of g.people) {
        if (!who.grab || !reaches(d, who)) continue;
        const left = who.grab(d.s);
        if (left > 0) d.s.n = left; else { d.taken = 0; d.by = who; break; }
      }
    }
    // equal things lying together become one pile
    if (g.tick % 20 === 0) for (let i = 0; i < this.drops.length; i++) {
      const a = this.drops[i]!;
      if (a.taken >= 0 || a.age >= LIFE) continue;
      for (let j = i + 1; j < this.drops.length; j++) {
        const c = this.drops[j]!;
        if (c.taken >= 0 || c.age >= LIFE || c.s.key !== a.s.key || c.s.wear || a.s.wear || c.s.lore !== a.s.lore || a.s.n + c.s.n > item(a.s.key).stack || Math.abs(a.m.x - c.m.x) + Math.abs(a.m.y - c.m.y) + Math.abs(a.m.z - c.m.z) > 1) continue;
        a.s.n += c.s.n;
        c.age = LIFE;
        this.joined.set(c.id, a.id);
        if (this.joined.size > 200) this.joined.delete(this.joined.keys().next().value!);
      }
    }
    this.drops = this.drops.filter((d) => d.age < LIFE && d.taken < POCKETED && d.m.y > -30);
  }

  /** An anvil comes down on whoever stands there. */
  private crush(f: Falling, m: Mover) {
    const g = this.game, deep = (f.top ?? m.y) - m.y, harm = Math.min(40, Math.floor(deep) * 2 - 2), under = (b: Mover) => Math.abs(b.x - m.x) < (b.w + 0.98) / 2 && Math.abs(b.z - m.z) < (b.w + 0.98) / 2 && b.y < m.y + 1 && b.y + b.h > m.y;
    g.audio.play('anvil', m.x, m.y, m.z, Math.min(0.9, 0.25 + deep * 0.08));
    if (harm <= 0) return;
    for (const p of g.people) if (!p.dead && under(p.body)) p.hurt(harm, 'a falling anvil');
    for (const q of g.mobs.list) if (!q.dead && under(q.body)) q.hurt(harm, null, null, 0);
  }
  private tickFalling() {
    const g = this.game, lit: Mover[] = [];
    this.falling = this.falling.filter((f) => {
      const m = f.m;
      m.px = m.x; m.py = m.y; m.pz = m.z;
      if (f.fuse !== undefined) {
        if (!g.world.loaded(Math.floor(m.x), Math.floor(m.z))) return true;
        sense(g.get, m);
        m.vy -= 0.04;
        moveBy(g.get, m, m.vx, m.vy, m.vz);
        const k = m.onGround ? 0.7 : 0.98;
        m.vx *= k; m.vy *= 0.98; m.vz *= k;
        if (f.fuse % 4 === 0) g.fx.smoke(m.x, m.y + 1.15, m.z, 1);
        if (--f.fuse > 0) { f.v = B.voxel(B.BLAST_KEG, (Math.floor(f.fuse / 5) % 2 ? 0 : 1) | (Math.max(0, SWELLS - f.fuse) << 1)); return m.y > -20; }
        lit.push(m);
        return false;
      }
      m.vy = (m.vy - 0.04) * 0.98;
      moveBy(g.get, m, m.vx, m.vy, m.vz);
      m.vx *= 0.98; m.vz *= 0.98;
      if (!m.onGround && m.y > -10) return true;
      const x = Math.floor(m.x), y = Math.floor(m.y + 0.07), z = Math.floor(m.z), at = g.get(x, y, z); // tilled soil, paths and pumpkins are a little lower than a block
      if (m.y <= -10) return false;
      if (g.sim.passable(at)) { if (at && B.KIND[at & 255] !== 4) g.breakBlock(x, y, z, { drops: true, quiet: true }); g.world.set(x, y, z, f.v); } else g.dropBlock(x, y, z, f.v);
      if ((f.v & 255) === B.ANVIL) this.crush(f, m); else g.audio.step(B.BLOCKS[f.v & 255]!.sound, m.x, m.y, m.z, 0.6);
      g.fx.dust(m.x, m.y, m.z, f.v, 8);
      return false;
    });
    for (const m of lit) g.explode(m.x, m.y + 0.06, m.z, 4, 'TNT');
  }

  /** Whoever threw it, as long as they are there and alive. */
  private thrower(a: Shot): Person | undefined { return this.game.people.find((p) => p === a.by && !p.dead); }
  /** A loyal harpoon has done what it was thrown for. */
  private turnsBack(a: Shot): boolean {
    if (!this.thrower(a)) return false;
    a.stuck = false; a.home = true; a.age = 0;
    this.game.audio.play('recall', a.x, a.y, a.z, 1);
    return true;
  }
  /** One tick on its way back, straight through everything. As long as nobody has room for it, it goes around them. */
  private homing(a: Shot): boolean {
    const who = this.thrower(a), k = a.loyal ?? 1;
    if (!who) { if (a.keep) this.drop(a.x, a.y, a.z, picked(a)); return false; }
    if (within(a, who) && (!a.keep || (who.grab && !who.grab(picked(a))))) return false;
    const b = who.body, turn = a.age * 0.22 + a.seed * 6.283, dx = b.x + Math.cos(turn) * 0.8 - a.x, dy = b.y + b.h * 0.6 - a.y, dz = b.z + Math.sin(turn) * 0.8 - a.z, l = Math.hypot(dx, dy, dz) || 1;
    a.vx = a.vx * 0.94 + (dx / l) * 0.05 * k; a.vy = a.vy * 0.94 + (dy / l) * 0.05 * k; a.vz = a.vz * 0.94 + (dz / l) * 0.05 * k;
    const v = Math.hypot(a.vx, a.vy, a.vz), far = Math.min(1, l / (v || 1)); // no further than that
    a.vx *= far; a.vy *= far; a.vz *= far;
    a.x += a.vx; a.y += a.vy + dy * 0.015 * k; a.z += a.vz;
    if (a.age % 2 === 0 && B.WET[this.game.get(Math.floor(a.x), Math.floor(a.y), Math.floor(a.z)) & 255]) this.game.fx.bubbles(a.x, a.y, a.z, 1);
    return true;
  }
  /** Where an eye of ender is drawn to. */
  private readonly drawn = new WeakMap<Shot, readonly [number, number, number]>();
  /** One tick of an eye of ender: it drifts towards the closest stronghold, up into the air as long as that is far, and down once it is right below. Then it comes down again, or breaks. */
  private seek(a: Shot): boolean {
    const g = this.game, t = g.world.terrain;
    let to = this.drawn.get(a);
    if (!to) {
      const hold = t && !realmOf(a.x) ? nearestHold(t, a.x, a.z) : null, gate = hold && (findings(t, hold).marks.find((m) => m.what === 'gate') ?? hold), dx = gate ? gate.x + 0.5 - a.x : 0, dz = gate ? gate.z + 0.5 - a.z : 0, d = Math.hypot(dx, dz);
      to = !gate ? [a.x, a.y + 2, a.z] : d > 12 ? [a.x + (dx / d) * 12, a.y + 8, a.z + (dz / d) * 12] : [gate.x + 0.5, gate.y, gate.z + 0.5];
      this.drawn.set(a, to);
      a.vx = a.vy = a.vz = 0;
    }
    a.x += a.vx; a.y += a.vy; a.z += a.vz;
    const dx = to[0] - a.x, dz = to[2] - a.z, far = Math.hypot(dx, dz), flat = Math.hypot(a.vx, a.vz), k = far < 1 ? 0.8 : 1, v = (flat + (far - flat) * 0.0025) * k;
    a.vx = far > 1e-3 ? (dx / far) * v : 0; a.vz = far > 1e-3 ? (dz / far) * v : 0;
    a.vy = a.vy * k + ((a.y < to[1] ? 1 : -1) - a.vy * k) * 0.015;
    if (a.age % 2 === 0) g.fx.sparkle(a.x, a.y, a.z, 1, VIOLET);
    if (a.age < 80 && g.world.loaded(Math.floor(a.x), Math.floor(a.z))) return true;
    if (a.keep && !g.rng.chance(0.2)) { this.drop(a.x, a.y, a.z, picked(a), [0, 0, 0], 10); return false; }
    g.audio.shatter('glass', a.x, a.y, a.z);
    g.fx.sparkle(a.x, a.y, a.z, 24, [0.4, 1.5, 0.9]);
    return false;
  }
  /** Whom a shot may hit. */
  protected get marks(): readonly Person[] { return this.game.people; }
  /** Does it end at this one? The dead are not in its way. */
  protected stops(q: Mob | Person): boolean { return !q.dead; }
  /** What is in the way of a shot in this tick: a wall, somebody, a bird, or for a gust a boat, a cart or a block that falls. Everything else flies past those. */
  protected ahead(a: Shot, len: number): { d: [number, number, number]; hit: Hit | null; who: Mob | Person | null; what: Ride | Falling | null; best: number; bird: ReturnType<Stage['flock']['struck']> } {
    const g = this.game, gust = a.kind === 'gust', d = unit(a), hit = raycast(open(a, g.get), a.x, a.y, a.z, ...d, len), reach = hit ? hit.t : len;
    // whoever is in the way first
    let best = reach, who = null as Mob | Person | null, what = null as Ride | Falling | null;
    const giant = a.by instanceof Mob && !!a.by.spec.boss; // it never gets in the way of what it spits
    const near = (m: Limb) => { const r = m.w / 2 + 0.15; return rayBox(a.x, a.y, a.z, d[0], d[1], d[2], m.x - r, m.y - 0.1, m.z - r, m.x + r, m.y + m.h + 0.1, m.z + r); };
    const test = (m: Limb, id: Mob | Person) => { if ((id === a.by && (a.age < 6 || giant)) || (id instanceof Mob && id.rider && id.rider === a.by && a.age < 6)) return; const k = near(m); if (k < best) { best = k; who = id; } };
    for (const m of g.mobs.list) if (this.stops(m) && m !== (a.by instanceof Mob ? a.by.on : null)) { test(m.body, m); for (const l of m.wit?.limbs ?? []) test(l, m); }
    for (const p of this.marks) if (this.stops(p)) test(p.body, p);
    if (gust) for (const q of [...g.rides.list, ...this.falling]) { const k = q instanceof Ride && a.age < 6 && q.riders.some((p) => p && p === a.by) ? Infinity : near(q.m); if (k < best) { best = k; who = null; what = q; } }
    return { d, hit, who, what, best, bird: a.kind === 'flask' || a.by instanceof Mob ? null : g.flock.struck(a.x, a.y, a.z, d[0], d[1], d[2], best) };
  }
  /** The air, or the water, slows a shot down, and it falls. Returns whether it is in the water. */
  protected brake(a: Shot): boolean {
    const wet = B.WET[this.game.get(Math.floor(a.x), Math.floor(a.y), Math.floor(a.z)) & 255] === 1, down = FALLS[a.kind], k = a.kind === 'harpoon' ? 0.99 : a.kind === 'gust' ? 1 : wet ? 0.6 : down ? 0.99 : 1;
    a.vx *= k; a.vy = a.vy * k - down; a.vz *= k;
    return wet;
  }
  /** A shot meets a wall: it is there now, and everybody sees and hears it. Returns whether it stays there. */
  protected thud(a: Shot, d: readonly [number, number, number], hit: Hit, fx: Fx, audio: Noises): boolean {
    const gust = a.kind === 'gust', back = hit.t - (gust ? 0 : breaks(a) ? 0.05 : 0.02), f = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]][hit.face]!;
    a.x += d[0] * back; a.y += d[1] * back; a.z += d[2] * back;
    if (gust) { a.x += f[0]! * OFF; a.y += f[1]! * OFF; a.z += f[2]! * OFF; return false; } // the rest is up to `whirl`
    if (breaks(a)) { this.shards(a, a.x, a.y, a.z, fx, audio); return false; }
    audio.play(HITS[a.kind][2], a.x, a.y, a.z, 0.7);
    if (B.stationOf(hit.v) === 'bell') { const { x, y, z } = hit; fx.toll(x, y, z); audio.play('bell', x + 0.5, y + 0.5, z + 0.5, 1); this.game.sim.posts.heard(x, y, z); }
    if (STICKS.has(a.kind)) fx.peck(a.x, a.y, a.z, f[0]!, f[1]!, f[2]!, hit.v, 5); else this.splinter(a, a.x, a.y, a.z, [-f[0]!, -f[1]!, -f[2]!], fx);
    return STICKS.has(a.kind);
  }
  private tickShots() {
    const g = this.game;
    this.shots = this.shots.filter((a) => {
      a.age++;
      a.px = a.x; a.py = a.y; a.pz = a.z;
      if (a.kind === 'rocket') return this.soar(a);
      if (a.kind === 'eye') return this.seek(a);
      if (a.home) return this.homing(a);
      if (a.stuck) {
        if (a.loyal && a.age >= STAYS && this.turnsBack(a)) return true;
        if (a.keep && g.people.some((who) => who.grab && within(a, who) && !who.grab(picked(a)))) return false;
        if (a.age % 20 === 0 && !raycast(open(a, g.get), a.x - a.vx * 0.2, a.y - a.vy * 0.2, a.z - a.vz * 0.2, ...unit(a), 0.6)) { a.stuck = false; a.age = 0; a.vx = a.vy = a.vz = 0; } // it falls, however long it has been in there
        return a.age < 1200;
      }
      const len = Math.hypot(a.vx, a.vy, a.vz);
      if (len > 1e-4) {
        const { d, hit, who, what, best, bird } = this.ahead(a, len);
        if (bird) {
          const X = a.x + d[0] * bird.t, Y = a.y + d[1] * bird.t, Z = a.z + d[2] * bird.t;
          g.flock.hit(bird.f, a.by, a.vx, a.vy, a.vz);
          g.audio.play('arrowHit', X, Y, Z, 0.5);
          if (a.loyal) { a.x = X; a.y = Y; a.z = Z; a.vx *= -0.01; a.vy *= -0.1; a.vz *= -0.01; if (this.turnsBack(a)) return true; }
          if (a.keep && a.back) { const { x, y, z, u, v, w } = bird.f.plan; this.drop(x, y, z, a.back, [u, v, w], 6); }
          return false;
        }
        if (who) {
          const X = a.x + d[0] * best, Y = a.y + d[1] * best, Z = a.z + d[2] * best, q = who;
          if (breaks(a)) { this.shards(a, X, Y, Z, g.fx, g.audio); this.burst(a, X, Y, Z, q); return false; }
          const from: [number, number] = [a.x - d[0] * 3, a.z - d[2] * 3], [, kind, noise] = HITS[a.kind], hurt = a.kind === 'arrow' || a.kind === 'bolt' ? Math.ceil(len * a.damage) : a.damage + edge(a.back, q instanceof Mob ? q.spec : null);
          if (q instanceof Mob) {
            if (q.wit?.dodges(a)) return true;
            const hit = q.hurt(hurt, a.by, from, a.push ?? 0.4, { fire: a.fire, kind });
            if (hit && a.dose) q.dose(a.dose, 1, a.by);
          } else this.wound(q, a, hurt, from);
          if (a.kind !== 'gust') g.audio.play(noise, X, Y, Z, 0.7);
          if (rune(a.back, 'channel')) g.skies.channel(q, a.by instanceof Mob ? null : a.by);
          if (a.loyal) { a.x = X; a.y = Y; a.z = Z; a.vx *= -0.01; a.vy *= -0.1; a.vz *= -0.01; if (this.turnsBack(a)) return true; }
          if (a.keep && a.back) this.drop(X, Y, Z, a.back, [-d[0] * 0.08, 0.12, -d[2] * 0.08], 6);
          this.splinter(a, X, Y, Z, d, g.fx);
          this.spatter(a, X, Y, Z);
          return false;
        }
        if (what) { if (what instanceof Ride) g.rides.strike(what, a.damage, a.by instanceof Mob ? null : a.by); this.spatter(a, a.x + d[0] * best, a.y + d[1] * best, a.z + d[2] * best); return false; }
        if (hit && (hit.v & 255) === B.END_CRYSTAL && !(a.by instanceof Mob)) { g.sim.gates.crack(hit.x, hit.y, hit.z, a.by); if (a.back) this.drop(a.x, a.y, a.z, a.back); return false; }
        if (hit) {
          const stays = this.thud(a, d, hit, g.fx, g.audio);
          if (breaks(a)) { this.burst(a, a.x, a.y, a.z, null); return false; }
          if (a.y < 40) g.din(a.x, a.y, a.z, 1.2, a.by);
          if (!stays) { this.spatter(a, a.x, a.y, a.z); return false; }
          if (a.fire && !(a.by instanceof Mob)) g.sim.machines.ignite(hit.x, hit.y, hit.z);
          a.stuck = true;
          a.age = 0;
          return true;
        }
        a.x += a.vx; a.y += a.vy; a.z += a.vz;
        if (a.kind === 'pearl') { const X = Math.floor(a.x), Y = Math.floor(a.y), Z = Math.floor(a.z), who = this.thrower(a); if (who && (g.get(X, Y, Z) & 255) === B.END_GATEWAY) { g.sim.gates.drawn(who, X, Y, Z); return false; } }
      }
      const wet = this.brake(a);
      if (a.fire && a.age % 5 === 0 && g.skies.at(a.x, a.y, a.z) === RAIN) delete a.fire;
      if (wet) { delete a.fire; if (a.age % 2 === 0) g.fx.bubbles(a.x, a.y, a.z, 1); if (a.kind === 'ember' || a.kind === 'fireball') { g.audio.play('hiss', a.x, a.y, a.z, 0.4); return false; } }
      if (a.after) this.turn(a, a.after);
      if ((a.kind === 'fireball' || a.kind === 'skull') && a.age % 2 === 0) g.fx.smoke(a.x, a.y, a.z, 1);
      if (a.kind === 'breath') g.fx.breath(a.x, a.y, a.z, 0, 0, 0);
      return a.age < lasts(a) && a.y > -20 && a.y < 320;
    });
  }

  /** It keeps to whoever it is meant for. */
  private turn(a: Shot, q: Mob | Person) {
    const b = q.body, v = Math.hypot(a.vx, a.vy, a.vz), dx = b.x - a.x, dy = b.y + b.h * 0.6 - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz) || 1, k = 0.12;
    if (q.dead) return;
    a.vx += ((dx / d) * v - a.vx) * k; a.vy += ((dy / d) * v - a.vy) * k; a.vz += ((dz / d) * v - a.vz) * k;
  }
  /** What a shot that does not stay whole does to whatever is around. */
  private spatter(a: Shot, x: number, y: number, z: number) {
    if (a.blast) this.game.burst(x, y, z, a.blast, a.kind === 'skull' ? 'a bursting skull' : 'a fireball', a.by);
    if (a.kind === 'gust') this.whirl(a, x, y, z, this.game.fx, this.game.audio); else if (a.kind === 'breath') this.game.mobs.giants.cloud(x, y, z, 3, 280);
  }
  /** A gust bursts: it is seen and heard, and carries off everybody around, or only `whom`. One that a creature has thrown leaves doors and switches alone. */
  protected whirl(a: Shot, x: number, y: number, z: number, fx: Fx, audio: Noises, whom?: readonly (Mob | Person | Ride)[]) {
    fx.poof(x, y - 0.3, z, 0.5, 0.6, 0.9);
    audio.play(HITS.gust[2], x, y, z);
    this.game.puff(x, y, z, a.by, whom);
    if (!(a.by instanceof Mob)) this.game.rattle(x, y, z);
  }
  /** What is seen of it then. */
  private splinter(a: Shot, x: number, y: number, z: number, d: readonly number[], fx: Fx) {
    if (a.kind === 'stone') fx.peck(x, y, z, -d[0]!, 0.4, -d[2]!, B.STONE, 14);
    else if (a.kind === 'snowball' || a.kind === 'iceball') fx.peck(x, y, z, -d[0]!, 0.4, -d[2]!, a.kind === 'iceball' ? B.ICE : B.SNOW, 12);
    else if (a.kind === 'spit') fx.splash(x, y, z, 0.15);
    else if (a.kind === 'ember') fx.smoke(x, y, z, 3);
    else if (a.kind === 'orb') fx.sparkle(x, y, z, 8, [0.9, 0.5, 1.4]);
    else if (a.kind === 'breath') fx.burst(x, y, z, [1.0, 0.25, 0.65]);
  }
  /** What is seen and heard of a flask, an egg or a pearl that breaks. */
  protected shards(a: Shot, x: number, y: number, z: number, fx: Fx, audio: Noises) {
    if (a.item === 'egg') { for (let i = 0; i < 3; i++) fx.crumbs(x, y, z, 'egg'); audio.play('egg', x, y, z, 0.7); return; }
    if (a.kind === 'pearl') { fx.sparkle(x, y + 0.3, z, 14, [0.5, 0.25, 1.5]); audio.play('blink', x, y, z, 0.8); return; }
    const brew = BREWS.get(a.item ?? '');
    fx.burst(x, y, z, brew ? [...EFFECT[brew.effect].color] : [0.4, 0.6, 0.9]);
    audio.play('smash', x, y, z, 0.9);
  }
  /** A shot found a person. */
  protected wound(who: Person, a: Shot, amount: number, from: [number, number]) {
    const [cause, kind] = HITS[a.kind];
    if (amount <= 0) { const l = Math.hypot(a.vx, a.vz) || 1; who.shove((a.vx / l) * 0.18, 0.1, (a.vz / l) * 0.18); return; }
    if (who.hurt(amount, cause, { from, push: a.push ?? 0.35, kind, fire: a.fire }) && a.dose) who.dose(a.dose, 1, a.by instanceof Mob ? called(a.by.kind) : a.by?.name ?? '');
    if (a.by) this.game.mobs.rally(who, a.by);
  }
  /** A flask breaks: whatever was in it takes hold of everybody around, the closer the more. */
  private burst(a: Shot, x: number, y: number, z: number, hit: Mob | Person | null) {
    if (a.item === 'egg') { this.hatch(a, x, y, z, hit); return; }
    if (a.kind === 'pearl') { this.flicker(a, x, y, z); return; }
    const g = this.game, brew = BREWS.get(a.item ?? ''), by = a.by instanceof Mob ? called(a.by.kind) : a.by?.name ?? '';
    if (brew) for (const q of [...g.mobs.list, ...g.people]) {
      const b = q.body, d = Math.hypot(b.x - x, Math.max(0, b.y - y, y - b.y - b.h), b.z - z), share = q === hit ? 1 : 1 - d / BURST;
      if (q.dead || share <= 0) continue;
      if (q instanceof Mob) q.dose(brew.dose, share, a.by); else if (this.touches(q, a, brew)) q.dose(brew.dose, share, by);
    }
  }
  /** Whoever threw the pearl is where it broke, and a little the worse for it. */
  protected flicker(a: Shot, x: number, y: number, z: number) {
    const g = this.game, { by } = a;
    if (!by || by instanceof Mob || by.dead) return;
    const spot = free(g.get, x, y, z, 0.6, 1.8) ? [x, y, z] as const : [a.px, a.py, a.pz] as const;
    by.whisk(spot[0], spot[1], spot[2]);
    by.hurt(5, 'a flicker pearl', { through: true, kind: 'fall' });
    if (!g.peaceful && g.rng.chance(0.05)) g.mobs.add('glimmermite', x, y, z);
  }
  /** An egg breaks. Now and then a chick was in it, and once in a long while four. */
  private hatch(a: Shot, x: number, y: number, z: number, hit: Mob | Person | null) {
    const g = this.game, r = g.rng, [X, Y, Z] = free(g.get, x, y, z, 0.24, 0.4) ? [x, y, z] : [a.px, a.py, a.pz];
    if (hit instanceof Mob) hit.hurt(0, a.by, [a.px, a.pz], 0.2);
    if (r.chance(1 / 8)) for (let n = r.chance(1 / 32) ? 4 : 1; n > 0; n--) g.mobs.add('hen', X!, Y!, Z!, true);
  }
  /** May the contents of a flask do something to this person? */
  protected touches(_who: Person, _a: Shot, _brew: Brew): boolean { return true; }

  /** alpha: how far the current moment lies between the last two ticks. */
  draw(f: FrameInfo, boxes: BoxRenderer, fur: FurRenderer, alpha: number) {
    const g = this.game, w = g.world;
    const lit = (x: number, y: number, z: number) => lightOn(w, x, y, z, light);
    for (const d of this.drops) {
      const m = d.m, x = m.px + (m.x - m.px) * alpha, y = m.py + (m.y - m.py) * alpha, z = m.pz + (m.z - m.pz) * alpha;
      if (Math.hypot(x - f.eye.x, y - f.eye.y, z - f.eye.z) > 56) continue;
      const model = itemModel(d.s.key), age = d.age + alpha, shrinking = d.taken >= 0 ? Math.max(0.2, 1 - (d.taken + alpha) / POCKETED) : 1, k = (model.pose === 'block' ? 0.27 : model.pose === 'tool' ? 0.5 : 0.38) * shrinking, n = d.s.n > 32 ? 4 : d.s.n > 16 ? 3 : d.s.n > 1 ? 2 : 1;
      lit(x, y + 0.4, z);
      const spin = age * 0.05 + d.seed * 6.28, hover = Math.sin(age * 0.1 + d.seed * 6.28) * 0.05 + 0.16;
      for (let i = 0; i < n; i++) {
        mtx.compose(p.set(x + Math.sin(i * 2.4) * 0.09 * i * 0.6, y + hover + i * 0.045, z + Math.cos(i * 2.4) * 0.09 * i * 0.6), q.setFromEuler(e.set(0, spin + i * 0.2, model.pose === 'tool' ? -0.5 : 0)), s.set(k, k, k)).multiply(t.makeTranslation(-0.5, model.pose === 'block' ? -0.3 : -0.35, -0.5));
        const part = boxes.movers.one(d, mtx, 0.4);
        boxes.add(mtx, model.boxes, light, { flash: runic(d.s) ? -1 : 0, part });
        const cover = i === n - 1 ? COVER[d.s.key] : undefined;
        if (cover) { t.makeTranslation(0.5, 0.985, 0.5); mtx.multiply(t).scale(s.set(1 / k, 1 / k, 1 / k)); fur.add(mtx, shrink(cover, 0.27 * shrinking), light, d.seed, 0, 1, 1, false, false, part); }
      }
    }
    for (const o of this.orbs) {
      const m = o.m, x = m.px + (m.x - m.px) * alpha, y = m.py + (m.y - m.py) * alpha, z = m.pz + (m.z - m.pz) * alpha;
      if (Math.hypot(x - f.eye.x, y - f.eye.y, z - f.eye.z) > 48) continue;
      const age = o.age + alpha, k = (0.1 + 0.03 * Math.log2(o.n + 1)) * (0.88 + 0.12 * Math.sin(age * 0.35 + o.id));
      lit(x, y + 0.2, z);
      mtx.compose(p.set(x, y + 0.14 + Math.sin(age * 0.12 + o.id) * 0.03, z), q.setFromEuler(e.set(age * 0.05, age * 0.09 + o.id, 0)), s.set(k, k, k)).multiply(t.makeTranslation(-0.5, -0.5, -0.5));
      boxes.add(mtx, GRAIN, light, { shadow: false, seed: (o.id * 0.37) % 1, part: boxes.movers.one(o, mtx, 0.15) });
    }
    for (const b of this.falling) {
      const m = b.m, x = m.px + (m.x - m.px) * alpha, y = m.py + (m.y - m.py) * alpha, z = m.pz + (m.z - m.pz) * alpha, keg = (b.v & 255) === B.BLAST_KEG;
      lit(x, y + 0.5, z);
      const swells = keg ? b.v >> 9 : 0, big = swells ? 1 + 0.3 * Math.min(1, (swells + alpha) / SWELLS) ** 4 : 1;
      mtx.makeScale(big, big, big).setPosition(x - big / 2, y - (big - 1) / 2, z - big / 2);
      boxes.add(mtx, boxesOf(keg ? B.BLAST_KEG : b.v), light, { flash: keg && (b.v >> 8) & 1 ? 0.75 : 0, part: boxes.movers.one(b, mtx, 1) });
    }
    for (const b of this.slides) {
      const [dx, dy, dz] = SIDES[b.d]!, k = Math.min(1, (b.age + alpha) / SLIDE), c = k < 1 ? 1 : 0.998, o = (1 - c) / 2;
      if (k >= 1 && b.age > 3 && (g.get(b.x + dx, b.y + dy, b.z + dz) & 255) === 0) continue;
      lit(b.x + (k > 0.5 ? dx : 0), b.y + (k > 0.5 ? dy : 0), b.z + (k > 0.5 ? dz : 0));
      mtx.makeScale(c, c, c).setPosition(b.x + dx * k + o, b.y + dy * k + o, b.z + dz * k + o);
      boxes.add(mtx, boxesOf(b.v), light, { shadow: false, part: boxes.movers.one(b, mtx, 1) });
    }
    for (const a of this.shots) {
      const x = a.px + (a.x - a.px) * alpha, y = a.py + (a.y - a.py) * alpha, z = a.pz + (a.z - a.pz) * alpha;
      lit(x, y, z);
      const slim = SLIM.get(a.kind);
      if (slim) { dir.set(a.vx, a.vy, a.vz); if (a.home) dir.negate(); /* with its handle first */ if (dir.lengthSq() < 1e-6) dir.set(0, -1, 0); mtx.compose(p.set(x, y, z), q.setFromUnitVectors(UP, dir.normalize()), s.set(slim, slim, slim)).multiply(t.makeTranslation(-0.5, a.stuck ? -0.86 : -0.9, -0.5)); }
      else if (a.kind === 'flask') mtx.compose(p.set(x, y, z), q.setFromEuler(e.set(a.age * 0.34 + alpha * 0.34, a.seed * 6, 0)), s.set(0.55, 0.55, 0.55)).multiply(t.makeTranslation(-0.5, -0.5, -0.5));
      else { const k = SIZE[a.kind] ?? 0.26, turn = a.age + alpha; mtx.compose(p.set(x, y, z), a.kind === 'skull' ? q.setFromEuler(e.set(0, Math.atan2(a.vx, a.vz), 0)) : q.setFromEuler(e.set(turn * 0.3 + a.seed * 6, turn * 0.23, 0)), s.set(k, k, k)).multiply(t.makeTranslation(-0.5, -0.5, -0.5)); }
      boxes.add(mtx, look(a), light, { shadow: a.kind !== 'gust', flash: a.gleam ? -1 : 0, part: boxes.movers.one(a, mtx, 0.5) });
    }
  }

  save(): DropSave[] { return this.drops.filter((d) => d.taken < 0).map((d) => ({ x: d.m.x, y: d.m.y, z: d.m.z, s: d.s, age: d.age })); }
  restore(list: DropSave[]) {
    for (const d of list) {
      const s = sound(d.s);
      if (s) { this.drop(d.x, d.y, d.z, s, [0, 0, 0]); this.drops[this.drops.length - 1]!.age = d.age; }
    }
  }
}
const unit = (a: { vx: number; vy: number; vz: number }): [number, number, number] => { const l = Math.hypot(a.vx, a.vy, a.vz) || 1; return [a.vx / l, a.vy / l, a.vz / l]; };
