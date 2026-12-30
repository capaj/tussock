import type { Flier } from '../src/entity/flock.ts';
import type { Extra, Mob } from '../src/entity/mobs.ts';
import type { Ride } from '../src/entity/rides.ts';
import type { Post } from '../src/entity/tethers.ts';
import type { Cell } from '../src/game/furnish.ts';
import type { Game } from '../src/game/game.ts';
import { count, type Slot, type Stack } from '../src/game/inventory.ts';
import { Player, noInput } from '../src/game/player.ts';
import { Use } from '../src/game/use.ts';
import { Stage, type Fx, type Noises, type Person, type Steer } from '../src/game/stage.ts';
import { Mover } from '../src/game/physics.ts';
import * as B from '../src/world/blocks.ts';
import { cidx, generateChunk } from '../src/world/gen/generate.ts';
import { Biome, SEA, Terrain } from '../src/world/gen/terrain.ts';
import { Rng } from '../src/core/math.ts';
import { Chunk, chunkKey, type World } from '../src/world/world.ts';
import { Laid } from './sandbox.ts';

/** A piece of land by its place, for those who only want to know where it is. */
export const FLUFF = (cx: number, cz: number) => ({ cx, cz, key: chunkKey(cx, cz) }) as unknown as Chunk & { key: number };

const nothing = new Proxy({}, { get: () => () => {} });

/** Somebody who can stand on things and sit in them. */
export class Dummy implements Person {
  name = 'Dummy';
  readonly body = new Mover(0.6, 1.8);
  dead = false; creative = false; sneaking = false; flying = false; sprinting = false; asleep = false; holding: string | null = null; aside: string | null = null;
  steer: Steer | null = null;
  gaze: [number, number, number] = [0, 0, -1];
  gear: (string | null)[] = [];
  health = 20;
  /** The brews at work in them; nothing puts any there by itself. */
  readonly brews = new Set<string>();
  has(e: string) { return this.brews.has(e) ? 1 : 0; }
  hurts: [number, string][] = [];
  get eyeY() { return this.body.y + 1.62; }
  hurt(n: number, cause: string) { this.hurts.push([n, cause]); return true; }
  shoves = 0;
  shove() { this.shoves++; }
  whisk(x: number, y: number, z: number) { this.body.put(x, y, z); }
  told: string[] = [];
  hear(text: string) { this.told.push(text); }
  learnt = 0;
  doses: [string, number][] = [];
  learn(n: number) { this.learnt += n; }
  dose(d: { effect: string }, share = 1) { this.doses.push([d.effect, share]); }
  paid: string[] = [];
  pay(how: string) { this.paid.push(how); }
  grab() { return 1; }
}

/** Real land for a workshop, as a new world has it. */
export class Land {
  private readonly terrain: Terrain;
  private readonly made = new Map<number, Chunk>();
  constructor(land: number | Terrain) { this.terrain = typeof land === 'number' ? new Terrain(land) : land; }
  chunk(cx: number, cz: number): Chunk {
    const k = chunkKey(cx, cz);
    let c = this.made.get(k);
    if (!c) this.made.set(k, (c = new Chunk(cx, cz, generateChunk(this.terrain, cx, cz))));
    return c;
  }
  get(x: number, y: number, z: number): number { return y < 0 || y > 255 ? 0 : this.chunk(x >> 5, z >> 5).at(cidx(x & 31, y, z & 31)); }
  biomeAt(x: number, z: number): number { return this.chunk(x >> 5, z >> 5).biomes[((z & 31) << 5) | (x & 31)]!; }
  topSolid(x: number, z: number, trees = true): number {
    const c = this.chunk(x >> 5, z >> 5), o = cidx(x & 31, 0, z & 31);
    for (let y = c.maxY; y > 0; y--) { const id = c.at(o + y) & 255; if (B.SOLID[id] && (trees || (!B.IS_LEAF[id] && !B.TREE_TRUNKS.has(id)))) return y; }
    return 0;
  }
}

/** A round sea, `deep` cells down to its bed, with a meadow all around. Its surface is where that of all seas is. */
export class Basin extends Land {
  readonly deep: number;
  readonly reach: number;
  readonly biome: number;
  constructor(deep = 10, reach = 40, biome: number = Biome.Ocean) { super(1); this.deep = deep; this.reach = reach; this.biome = biome; }
  private bed(x: number, z: number) { return Math.hypot(x + 0.5, z + 0.5) < this.reach ? SEA - this.deep - 1 : SEA - 1; }
  override chunk() { return undefined as unknown as Chunk; }
  override get(x: number, y: number, z: number) { if (y < 0 || y > 255) return 0; const bed = this.bed(x, z); return y < bed ? B.STONE : y > bed ? (y < SEA ? B.WATER : 0) : bed === SEA - 1 ? B.TURF : B.SAND; }
  override biomeAt(x: number, z: number) { return this.bed(x, z) === SEA - 1 ? Biome.Meadow : this.biome; }
  override topSolid(x: number, z: number) { return this.bed(x, z); }
}

/** The dice fall the same way in every run. `DICE=5 npm test` tries other ones. */
let dice = Number(process.env.DICE ?? 1) * 1e5;

/** A complete small world without pictures: stone up to `floor`, air above, and everything in it alive. */
export class Workshop extends Stage {
  override readonly rng = new Rng(++dice);
  readonly cells: Map<string, number>;
  readonly laid: Laid;
  readonly fx = nothing as Fx;
  readonly heard: string[] = [];
  readonly audio: Noises;
  people: Dummy[] = [];
  creative = false;
  readonly floor: number;
  constructor(floor = 10, soil: number = B.STONE, land?: Land) {
    const cells = new Map<string, number>(), at = (x: number, y: number, z: number) => (cells.size ? cells.get(`${x},${y},${z}`) : undefined) ?? (land ? land.get(x, y, z) : y === floor ? soil : y < floor ? B.STONE : 0);
    let self: Workshop;
    const laid = new Laid();
    const world = {
      get: at, known: at, laidAt: laid.laidAt, cover: laid.cover, loaded: () => true, chunk: (cx: number, cz: number) => land?.chunk(cx, cz), lightAt: () => ({ sky: 15, block: 0 }), biomeAt: (x: number, z: number) => land?.biomeAt(x, z) ?? Biome.Broadleaf, topSolid: (x: number, z: number, trees?: boolean) => land?.topSolid(x, z, trees) ?? floor, edits: new Map(),
      set: (x: number, y: number, z: number, v: number) => { const before = at(x, y, z); if (before === v) return false; laid.tear(x, y, z, v); cells.set(`${x},${y},${z}`, v); self.sim.changed(x, y, z, v, before); return true; },
    };
    super(world as unknown as World);
    self = this;
    laid.onTorn = (...what) => this.torn(...what);
    this.cells = cells;
    this.laid = laid;
    this.floor = floor;
    this.audio = new Proxy({}, { get: (_t, k) => (name: string) => { this.heard.push(k === 'play' ? name : `${String(k)} ${name}`); } }) as Noises;
  }
  /** Puts a block down with its state; machines start out empty. */
  put(x: number, y: number, z: number, id: number, state = 0) { this.world.set(x, y, z, B.voxel(id, state)); if (id in B.ROOM || B.HEARTHS.has(id)) this.sim.placed(x, y, z, id); }
  id(x: number, y: number, z: number) { return this.get(x, y, z) & 255; }
  state(x: number, y: number, z: number) { return this.get(x, y, z) >> 8; }
  run(n: number, each?: (i: number) => void) { for (let i = 0; i < n; i++) { this.tick++; this.things.tick(); this.sim.tick(); this.rides.tick(); each?.(i); } }
  /** The same with everything that walks. */
  live(n: number, each?: (i: number) => void) { this.run(n, (i) => { this.mobs.tick(); this.tethers.tick(); each?.(i); }); }
  person(x: number, y: number, z: number) { const p = new Dummy(); p.body.put(x, y, z); this.people.push(p); return p; }
}

/** A game without pictures: a workshop with a player in it, whose hands do what the buttons tell them. */
export class Play extends Workshop {
  readonly said: string[] = [];
  readonly opened: string[] = [];
  readonly tossed: Stack[] = [];
  readonly stats = { mined: 0, placed: 0, hunted: 0, crafted: 0, deaths: 0, walked: 0 };
  readonly sound = nothing;
  readonly ui = { say: (t: string) => { this.said.push(t); }, open: (k: string) => { this.opened.push(k); return true; }, write: () => {}, bare: false };
  readonly link = null;
  readonly travelling = false;
  readonly player: Player;
  readonly use: Use;
  constructor(floor = 10, soil: number = B.STONE) {
    super(floor, soil);
    this.player = new Player(this as unknown as Game);
    this.use = new Use(this as unknown as Game);
    this.player.name = 'Fern';
    this.player.body.put(0.5, floor + 1, 0.5);
    this.people = [this.player as unknown as Dummy];
  }
  rivals() { return []; }
  through() { return null; }
  toss(s: Stack) { this.tossed.push(s); }
  picked() {}
  died() {}
  openBox(kind: string) { this.opened.push(kind); }
  fit(at: [number, number, number]) { this.opened.push(`mirror ${at.join()}`); }
  /** The same as in a game somebody plays alone. */
  lay([x, y, z]: Cell, side: number, v: number) { this.world.cover(x, y, z, side, v); }
  exhibit(x: number, y: number, z: number, i: number, s: Stack | null) {
    const { player: p } = this, was = this.sim.exhibit(x, y, z, i, s);
    if (was === undefined) return false;
    if (was && !p.creative && p.inv.wouldLeave(was)) this.toss(was); else if (was && !p.creative) p.inv.add(was);
    if (s && !p.creative) p.inv.spend();
    return true;
  }
  /** Cells in which somebody else sits. */
  readonly seats = new Set<string>();
  taken(at: Cell) { return this.seats.has(at.join()); }
  glide() {}
  spark(x: number, y: number, z: number) { return this.sim.machines.ignite(x, y, z); }
  lieDown(x: number, y: number, z: number) { this.opened.push(`bed ${[x, y, z].join()}`); }
  strike(m: Mob, amount: number, push: number, more?: Extra) { return m.hurt(amount, this.player, [this.player.body.x, this.player.body.z], push, more); }
  offer(m: Mob, s: Stack | null) { return m.offer(s, this.player); }
  hitch(e: Mob | Ride | Post) { return this.tethers.use(this.player, e, this.player.holding) !== null; }
  /** Puts things into the hands. */
  hands(right: Slot, left: Slot) { const { inv } = this.player; inv.slots[inv.selected] = right; inv.off = left; }
  has(key: string) { const { inv } = this.player; return count([...inv.slots, ...inv.left], (k) => k === key); }
  /** Looks at the middle of a block. */
  face(x: number, y: number, z: number) { const { body: b, eyeY } = this.player, dx = x + 0.5 - b.x, dy = y + 0.5 - eyeY, dz = z + 0.5 - b.z; this.player.yaw = Math.atan2(-dx, -dz); this.player.pitch = Math.atan2(dy, Math.hypot(dx, dz)); }
  /** Looks at a point, wherever the player stands. */
  aim(x: number, y: number, z: number) { this.face(x - 0.5, y - 0.5, z - 0.5); }
  /** Lets the hands and the body do their work for a while. */
  act(n: number, how: { dig?: boolean; use?: boolean; sneak?: boolean } = {}) {
    const u = this.use;
    u.digPressed ||= !!how.dig; u.usePressed ||= !!how.use;
    for (let i = 0; i < n; i++) { u.digHeld = !!how.dig; u.useHeld = !!how.use; this.tick++; this.player.tick({ ...noInput(), sneak: !!how.sneak }); this.mobs.tick(); u.tick(); this.things.tick(); }
    u.digHeld = u.useHeld = false;
  }
}

/** Somebody stands in real land and looks at the birds. */
export const outing = (land: Land, x: number, z: number) => { const w = new Workshop(10, B.STONE, land); return { w, p: w.person(x + 0.5, land.topSolid(x, z, false) + 1, z + 0.5) }; };
/** Lets birds and insects live for a while, and nothing else. */
export const wander = (w: Workshop, n: number, each?: (f: Flier) => void) => { for (let i = 0; i < n; i++) { w.tick++; w.things.tick(); w.flock.tick(); if (each) for (const f of w.flock.list) each(f); } };
