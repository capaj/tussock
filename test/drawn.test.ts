import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/math.ts';
import { LOOKS, type BodyKey } from '../src/entity/body.ts';
import { stranger } from '../src/entity/look.ts';
import { MISSILES } from '../src/entity/missiles.ts';
import { Mob } from '../src/entity/mobs.ts';
import { RIDES, STEED } from '../src/entity/rides.ts';
import { SPECIES, type MobKey } from '../src/entity/species.ts';
import { ITEMS } from '../src/game/items.ts';
import type { Fx, Noises, Person } from '../src/game/stage.ts';
import { EchoMobs, EchoRides, EchoThings } from '../src/net/echo.ts';
import type { Link } from '../src/net/link.ts';
import { Peers } from '../src/net/peers.ts';
import { ABSENT, Eye, Pen, getDrop, getMob, getPerson, getRide, getShot, putDrop, putMob, putPerson, putRide, putShot, type MobState, type PersonState } from '../src/net/wire.ts';
import type { BoxRenderer } from '../src/render/boxes.ts';
import type { FrameInfo } from '../src/render/engine.ts';
import type { FurRenderer, Skin } from '../src/render/fur.ts';
import type { ItemBox } from '../src/render/models.ts';
import { Movers } from '../src/render/movers.ts';
import type { Wings } from '../src/render/wings.ts';
import { SORTS } from './sorts.ts';
import { Play } from './workshop.ts';

const KEYS = Object.keys(SPECIES) as MobKey[], rng = new Rng(5), sound = (l: Iterable<number>) => { for (const v of l) if (!Number.isFinite(v)) return false; return true; };

/** A screen that only takes note of what it is asked to show, and of whatever is wrong with it. */
class Screen {
  parts = 0; boxed = 0; far = 0;
  /** Whether anybody is in the picture. */
  sees = true;
  readonly bad = new Set<string>();
  readonly at = new THREE.Vector3();
  private readonly eye = new THREE.Vector3(0.5, 12.6, 0.5);
  private readonly movers = new Movers();
  private now = 100;
  private note(m: THREE.Matrix4, half: readonly number[], more: Iterable<number>, what: string) {
    const e = m.elements;
    this.parts++;
    if (!sound(e) || !sound(more) || !half.every((h) => h > 0)) { this.bad.add(what); return; }
    const reach = (i: number) => Math.abs(e[i]!) * half[0]! + Math.abs(e[i + 4]!) * half[1]! + Math.abs(e[i + 8]!) * half[2]!;
    this.far = Math.max(this.far, Math.hypot(Math.abs(e[12]! - this.at.x) + reach(0), Math.abs(e[13]! - this.at.y) + reach(1), Math.abs(e[14]! - this.at.z) + reach(2)));
  }
  readonly fur = { movers: this.movers, eye: this.eye, mirrored: false, matters: () => this.sees, add: (m: THREE.Matrix4, s: Skin, _l: unknown, seed: number, hurt: number, glow: number, scale: number, _h?: boolean, _f?: boolean, part = 0) => this.note(m, s.half, [...s.root, ...s.tip, ...s.comb, s.fur, s.glow, seed, hurt, glow, scale, part], 'fur') } as unknown as FurRenderer;
  readonly boxes = { movers: this.movers, eye: this.eye, mirrored: false, add: (m: THREE.Matrix4, list: readonly ItemBox[], _l: unknown, o: { part?: number } = {}) => { this.boxed += list.length; this.note(m, [0.5, 0.5, 0.5], [o.part ?? 0, ...list.flatMap((b) => [...b.from, ...b.to, ...(b.color ?? []), ...(b.rot ?? []), b.glow ?? 0, ...(Array.isArray(b.tex) ? b.tex : [b.tex])])], 'boxes'); } } as unknown as BoxRenderer;
  readonly wings = { add: (m: THREE.Matrix4, k: { span: number; chord: number }, _l: unknown, ...more: number[]) => this.note(m, [k.span, k.chord, 0.001], more, 'wings') } as unknown as Wings;
  frame(dt: number): FrameInfo { this.now += dt; this.movers.begin(this.eye); return { dt, now: this.now, eye: this.eye, origin: new THREE.Vector3(), look: new THREE.Vector3(0, 0, 1), planes: new Float64Array(24), mirrors: [] } as unknown as FrameInfo; }
}

/** Whatever the server may ever say about something, exactly as it arrives. */
const sent = <T>(put: (p: Pen, s: T) => void, get: (e: Eye) => T, s: T): T => { const p = new Pen(); put(p, s); return get(new Eye(p.bytes.slice(0, p.at))); }, heard = (s: MobState) => sent(putMob, getMob, s);
const THINGS = [...ITEMS.keys()], part = () => (rng.chance(0.3) ? 0 : rng.chance(0.3) ? 1 : rng.next()), odd = () => rng.chance(0.25);
const state = (kind: MobKey, coat: number, young: boolean, o: Partial<MobState> = {}): MobState => heard({
  id: 7, kind, x: 0.5, y: 11, z: 6.5, vy: 0, yaw: 0.4, headYaw: 0, headPitch: 0, stride: 0, gait: 0, graze: 0, strike: 0, swell: 0, grow: young ? 9000 : 0, dye: 255, seed: 0.3, gone: 0,
  dead: false, hurt: false, sheared: false, keen: true, aloft: false, burning: false, saddled: false, sits: false, begs: false, mad: false, laden: false, packed: false, petted: false, naps: false, waits: false, poor: false, coat, collar: 1, rider: 0, owner: 0, life: 1, gift: [128, 128], aim: 0, held: null, act: 'none', high: 0, ...o });
const anything = (kind: MobKey, coat: number, young: boolean): MobState => state(kind, coat, young, {
  x: 0.5 + rng.range(-0.3, 0.3), y: 11 + (odd() ? rng.range(0, 2) : 0), z: 6.5 + rng.range(-0.3, 0.3), vy: odd() ? rng.range(-1.5, 1) : 0, yaw: rng.range(-3.1, 3.1), headYaw: rng.range(-1.2, 1.2), headPitch: rng.range(-1.2, 1.2), stride: rng.range(0, 400), gait: part(), graze: part(), strike: part(), swell: part(),
  dye: odd() ? rng.int(0, 15) : 255, seed: rng.next(), hurt: odd(), sheared: odd(), keen: odd(), aloft: odd(), burning: odd(), saddled: odd(), sits: odd(), begs: odd(), mad: odd(), laden: odd(), packed: odd(), petted: odd(), waits: odd(), collar: rng.int(0, 15), rider: odd() ? 1 : 0, owner: odd() ? 1 : odd() ? ABSENT : 0, aim: odd() ? 1 : 0, held: odd() ? rng.pick(THINGS) : null });

/** Somebody's computer in a game of several, with nothing but one creature in its world. */
function theirs() {
  const g = new Play(10), who = g.player as unknown as Person, m = new EchoMobs(g, { player: null } as unknown as Link), screen = new Screen();
  g.player.body.put(0.5, 11, 0.5);
  const show = (s: MobState | null) => {
    g.tick++;
    m.follow(s ? [s] : [], (id) => (id === 1 ? who : null), (id) => (id === 1 ? 'Fern' : null));
    if (s) screen.at.set(s.x, s.y, s.z);
    for (const alpha of [0.05, 0.6]) { const f = screen.frame(1 / 60); m.draw(f, screen.fur, screen.wings, alpha); m.carry(f, screen.boxes, alpha); }
  };
  return { show, screen, m };
}

describe('every creature can be seen', () => {
  for (const kind of KEYS) it(kind, () => {
    const coats = LOOKS[kind as BodyKey]?.length ?? (SPECIES[kind].coats ? 6 : 1), { show, screen } = theirs();
    for (let coat = 0; coat < coats; coat++) for (const young of [false, true]) {
      screen.parts = 0;
      show(null); show(state(kind, coat, young));
      expect(screen.parts, `coat ${coat}`).toBeGreaterThan(4);
      for (let i = 0; i < 40; i++) show(anything(kind, coat, young));
      for (let gone = 0; gone < 30; gone += 3) show({ ...anything(kind, coat, young), dead: true, gone });
    }
    expect([...screen.bad]).toEqual([]);
    const { w, h, swims } = SPECIES[kind];
    expect(screen.far, 'nothing of it is somewhere else').toBeLessThan(3 + 1.5 * (w + h) + (swims ? 5 : 0)); // a glance reaches as far as whoever it meets
  });
});

describe('a horse that gallops past', () => {
  it('is heard and raises dust on every screen by itself, and nobody passes that on to the others', () => {
    const g = new Play(10), all = new EchoMobs(g, { player: null } as unknown as Link), screen = new Screen(), own: string[] = [], note = new Proxy({}, { get: (_t, k) => () => { own.push(String(k)); } }) as Fx & Noises;
    for (let i = 0; i < 40; i++) {
      g.tick++;
      all.follow([state('horse', 0, false, { x: 0.5 + i * 0.5, z: 0.5, yaw: Math.PI / 2, stride: i * 0.12, gait: 1 })], () => null, () => null);
      for (const alpha of [0.05, 0.4, 0.75]) all.draw(screen.frame(1 / 60), screen.fur, screen.wings, alpha, note, note);
    }
    expect(new Set(own)).toEqual(new Set(['hoof', 'dust']));
    expect(g.heard).toEqual([]);
  });
  it('is heard behind the back of somebody with a headset on, where nothing is drawn', () => {
    const g = new Play(10), all = new EchoMobs(g, { player: null } as unknown as Link), screen = new Screen(), own: string[] = [], note = new Proxy({}, { get: (_t, k) => () => { own.push(String(k)); } }) as Fx & Noises, show = (s: MobState) => { all.follow([s], (id) => (id === 1 ? (g.player as unknown as Person) : null), () => null); for (const alpha of [0.05, 0.4, 0.75]) all.draw(screen.frame(1 / 60), screen.fur, screen.wings, alpha, note, note); };
    screen.sees = false;
    for (let i = 0; i < 40; i++) { g.tick++; show(state('horse', 0, false, { x: 0.5 + i * 0.5, z: 0.5, yaw: Math.PI / 2, stride: i * 0.12, gait: 1 })); }
    expect(new Set(own).has('hoof')).toBe(true);
    expect(screen.parts).toBe(0);
    show(state('anglerfish', 0, false, { id: 8, aim: 1, swell: 0.5 })); // but the light it sends out is seen
    expect(screen.parts).toBeGreaterThan(0);
  });
});

/** Somebody else in the same world. */
const person = (o: Partial<PersonState> = {}): PersonState => sent(putPerson, getPerson, {
  id: 2, x: 0.5, y: 11, z: 4.5, vy: 0, yaw: 0.3, pitch: 0, walked: 0, pace: 0, eye: 1.62, swing: 0, draw: -1, eat: -1, health: 20, item: null, aside: null, gear: [null, null, null, null], sneaking: false, flying: false, grounded: true, climbing: false, swimming: false, dead: false, asleep: false, hurt: false,
  sprinting: false, burning: false, runed: false, runedLeft: false, swingsLeft: false, usesLeft: false, pets: false, sits: false, gliding: false, boosting: false, prone: false, surging: false, ride: 0, turn: 0, push: 0, side: 0, raft: 0, rx: 0, rz: 0, ...o });
const anybody = (o: Partial<PersonState>) => person({
  x: 0.5 + rng.range(-0.3, 0.3), vy: odd() ? rng.range(-1, 1) : 0, yaw: rng.range(-3.1, 3.1), pitch: rng.range(-1.5, 1.5), walked: rng.range(0, 900), pace: part(), eye: odd() ? 1.27 : 1.62, swing: part(), draw: odd() ? rng.next() : -1, eat: odd() ? rng.next() : -1, sneaking: odd(), flying: odd(), grounded: odd(), climbing: odd(), swimming: odd(),
  dead: odd(), hurt: odd(), sprinting: odd(), burning: odd(), runed: odd(), runedLeft: odd(), swingsLeft: odd(), usesLeft: odd(), pets: odd(), ...o });
/** Everybody but the player, on the screen of the player. */
function others(herd: Mob[] = []) {
  const all = new Peers(), screen = new Screen(), { world } = new Play(10);
  all.greet(2, 'Moss', stranger(4));
  screen.at.set(0.5, 11, 4.5);
  return { all, screen, show: (s: PersonState) => { all.follow([s], 1); for (const k of [0.1, 0.7]) { const f = screen.frame(1 / 60); all.update(f.dt, f.now, k, f.eye, herd, world.get); all.draw(screen.fur, world); all.carry(screen.boxes, screen.fur); } } };
}

describe('every thing can be seen', () => {
  it('in either hand of somebody, whatever they do with it', () => {
    for (const key of SORTS) {
      const { show, screen } = others(), shown = (o: Partial<PersonState>) => { screen.boxed = 0; show(person(o)); return screen.boxed; };
      expect([shown({}), shown({ item: key }) > 0, shown({ aside: key }) > 0], key).toEqual([0, true, true]);
      for (let i = 0; i < 6; i++) show(anybody({ item: key, aside: rng.pick(THINGS) }));
      for (let i = 0; i < 6; i++) show(anybody({ item: rng.pick(THINGS), aside: key }));
      expect([...screen.bad], key).toEqual([]);
      expect(screen.far, key).toBeLessThan(5);
    }
  });
  it('on the ground, and in the air when it was thrown', () => {
    const g = new Play(10), all = new EchoThings(g, { player: null } as unknown as Link), screen = new Screen(), show = () => { const f = screen.frame(1 / 60); screen.boxed = 0; all.draw(f, screen.boxes, screen.fur, 0.4); return screen.boxed; };
    screen.at.set(0.5, 11, 4.5);
    for (const key of THINGS) for (const n of [1, 40]) {
      const drop = sent(putDrop, getDrop, { id: 3, x: 0.5, y: 11, z: 4.5, key, n, wear: 0, age: rng.int(0, 900), seed: rng.next(), ready: true, lore: rng.int(0, 2), by: 0 });
      all.follow([drop], [], [], [], () => null);
      expect(show(), key).toBeGreaterThan(0);
    }
    for (const kind of MISSILES) for (const item of kind === 'flask' ? THINGS.filter((k) => k.startsWith('flask')) : [undefined]) for (const [vx, vy, vz] of [[0, 0, 0], [0.8, 0.2, -0.4], [0, -2, 0]] as const) for (const stuck of [false, true]) {
      all.follow([], [], [sent(putShot, getShot, { id: 4, kind, item, x: 0.5, y: 12, z: 4.5, vx, vy, vz, age: rng.int(0, 200), seed: rng.next(), stuck, keep: true, fire: odd() ? 1 : undefined })], [], () => null);
      expect(show(), kind).toBeGreaterThan(0);
    }
    all.follow([], [], [], [{ id: 5, x: 0.5, y: 11, z: 4.5, n: 7 }], () => null);
    expect(show()).toBeGreaterThan(0);
    expect([...screen.bad]).toEqual([]);
    expect(screen.far).toBeLessThan(5);
  });
  it('to sit in, and everybody on whatever carries them', () => {
    for (const kind of RIDES) {
      const g = new Play(10), all = new EchoRides(g, { player: null } as unknown as Link), { show, screen, all: people } = others();
      show(person({ ride: 9 }));
      for (let i = 0; i < 20; i++) {
        all.hear([sent(putRide, getRide, { id: 9, kind, x: 0.5, y: 11, z: 4.5, yaw: rng.range(-3, 3), pitch: rng.range(-0.7, 0.7), shake: part(), lit: odd(), riders: [2, 0], row: [rng.range(-1, 1), rng.range(-1, 1)] })], (id) => people.all.get(id) ?? null);
        all.tick();
        show(anybody({ ride: 9, turn: rng.range(-3, 3), push: rng.range(-1, 1), side: rng.range(-1, 1) }));
        screen.boxed = 0;
        all.draw(screen.frame(1 / 60), screen.boxes, 0.5);
        expect(screen.boxed, kind).toBeGreaterThan(3);
      }
      expect([...screen.bad], kind).toEqual([]);
    }
    const mounts = KEYS.filter((k) => SPECIES[k].mount);
    expect(mounts.length).toBeGreaterThan(9);
    for (const kind of mounts) {
      const m = new Mob(new Play(10), kind, 0.5, 11, 4.5), { show, screen, all: people } = others([m]);
      show(person({ ride: STEED + m.id }));
      m.rider = people.all.get(2)!; m.saddled = true;
      for (let i = 0; i < 20; i++) { m.stridePrev = m.stride; m.stride += rng.next(); m.gait = part(); show(anybody({ ride: STEED + m.id })); }
      expect([...screen.bad], kind).toEqual([]);
      expect(screen.far, kind).toBeLessThan(4 + SPECIES[kind].h);
    }
  });
});
