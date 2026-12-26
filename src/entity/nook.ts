import { angleDelta, clamp } from '../core/math.ts';
import { solidBoxes, type Get } from '../game/physics.ts';
import type { Stage } from '../game/stage.ts';
import * as B from '../world/blocks.ts';
import { ID, PIECE, read, type PieceKey } from '../world/furniture.ts';
import { way } from '../world/pieces/piece.ts';
import { berthAt, berthOf, clash, clearOf, takenAround, type Berth } from './berth.ts';
import type { Mob } from './mobs.ts';
import { standable } from './path.ts';

/**
 * Where a dog or a cat makes itself comfortable: in a basket, on a bed, a sofa or whatever people build one from, on wool or on a rug.
 * x, y and z are where its feet are then, `cell` is the height of the cell a path leads to, `yaw` which way it looks there if that
 * matters, and `block` is what makes it comfortable. It can sleep on whatever is `soft`. The more it is `fond` of it, the more often it
 * goes there unasked.
 */
export interface Nook { x: number; y: number; z: number; cell: number; yaw: number | null; block: readonly [x: number, y: number, z: number, id: number]; soft: boolean; fond: number }

/** Blocks to every side. */
const REACH = 7;
/**
 * How fond a cat is of it: whatever is warm, whatever belongs to somebody, and above all whatever has just been brushed. By how many
 * blocks worse than a bed it is for one that is told to stay, none for what is too hard to stay on. And whether a dog lies there as well:
 * they are modest, and go by themselves only where they are meant to.
 */
type Place = readonly [fond: number, worse: number | null, dogs?: boolean];
const LIKES: Partial<Record<PieceKey, Place>> = { sofa: [3, 0, true], armchair: [3, 0, true], bed_foot: [2, 0, true], bed_head: [1, 0.5, true], pouf: [2, 1], chair: [1, 2], rocking_chair: [1, 2], stool: [1, 2], bench: [1, null] };
const PLACES = new Map<number, Place>([
  [B.BED, [2, 0, true]], [B.WOOL, [0, 1, true]], ...[B.CRATE, B.BARREL, B.WORKBENCH, B.KILN, B.SMOKER, B.FORGE, B.STOVE].map((id): [number, Place] => [id, [1, null]]),
  ...Object.entries(LIKES).map(([k, p]): [number, Place] => [ID[k]!, p]),
]);
const HEATS = new Set<number>([ID.fireplace!, ID.stove!]), MATS = new Set<number>([ID.rug!, B.CARPET]);
/** Wooden stairs: a seat with a back to lean on, and which way that is, by their state. */
const STAIRS = new Set(B.STAIRS.filter((id) => B.BLOCKS[id]!.sound === 'wood'));
const BACK = Array.from({ length: 4 }, (_, s) => { const b = B.BLOCKS[B.STAIRS[0]!]!.model!(s, () => 0)[1]!; return [Math.sign(b.from[0] + b.to[0] - 16), Math.sign(b.from[2] + b.to[2] - 16)] as const; });

/** Does a fire burn in a hearth nearby? */
function warm(get: Get, x: number, y: number, z: number): boolean {
  for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++) { const v = get(x + dx, y, z + dz), id = v & 255; if (HEATS.has(id) && read(PIECE[id]!, v >> 8).on) return true; }
  return false;
}
/** How high whatever stands there is in its middle: the seat of a chair, not its back. */
const lap = (get: Get, x: number, y: number, z: number, v: number) => solidBoxes(get, x, y, z, v).reduce((h, b) => (b[0] < 0.5 && b[3] > 0.5 && b[2] < 0.5 && b[5] > 0.5 ? Math.max(h, b[4]) : h), 0);
/** How far that back comes forward from the middle of the block, whose front is at `fx`, `fz`. */
const back = (get: Get, x: number, y: number, z: number, v: number, seat: number, fx: number, fz: number) => solidBoxes(get, x, y, z, v).reduce((k, b) => {
  if (b[4] < seat + 0.3 || (fx ? b[2] > 0.5 || b[5] < 0.5 : b[0] > 0.5 || b[3] < 0.5)) return k;
  return Math.max(k, fx > 0 ? b[3] - 0.5 : fx < 0 ? 0.5 - b[0] : fz > 0 ? b[5] - 0.5 : 0.5 - b[2]);
}, -0.5);

/** All of them around somebody who is so wide, the best first. */
export function nooks(get: Get, at: { x: number; y: number; z: number }, wide: number, cat = true): Nook[] {
  const X = Math.floor(at.x), Y = Math.floor(at.y + 0.1), Z = Math.floor(at.z), all: [Nook, number][] = [], solid = (x: number, y: number, z: number) => !!B.SOLID[get(x, y, z) & 255];
  for (let y = Y - 1; y <= Y + 1; y++) for (let z = Z - REACH; z <= Z + REACH; z++) for (let x = X - REACH; x <= X + REACH; x++) {
    const v = get(x, y, z), id = v & 255, s = v >> 8, mat = MATS.has(id), stairs = STAIRS.has(id) && !(s & 4), basket = id === ID.pet_basket, place = PLACES.get(id);
    if (!(mat || stairs || basket || (place && (cat || place[2]))) || solid(x, y + 1, z)) continue;
    const n: Nook = { x: x + 0.5, y, z: z + 0.5, cell: y + 1, yaw: null, block: [x, y, z, id], soft: true, fond: 0 };
    let worse = 0;
    if (mat) { const fire = warm(get, x, y, z); n.y += lap(get, x, y, z, v); n.cell = y; n.fond = fire ? 4 : 0; worse = fire ? 1 : 3; }
    else if (stairs) {
      const [bx, bz] = BACK[s & 3]!, behind = get(x + bx, y + 1, z + bz), up = STAIRS.has(behind & 255) && ((behind >> 8) & 7) === (s & 7);
      // stairs that lead somewhere are stairs, and nobody sits down on them
      if (up || (solid(x + bx, y, z + bz) && !solid(x + bx, y + 1, z + bz)) || solid(x - bx, y, z - bz)) continue;
      const out = wide / 2 + 0.02;
      n.x -= bx * out; n.y += 0.5; n.z -= bz * out; n.yaw = Math.atan2(-bx, -bz); n.fond = cat ? 2 : 0;
    } else {
      const p = PIECE[id], seat = p?.seat;
      n.y += seat ? seat.y / 16 : lap(get, x, y, z, v);
      if (seat && p.bits.facing !== undefined) { // not up against the back
        const { facing } = read(p, s), [fx, fz] = way(facing, 0, 1), out = Math.max((seat.z - 8) / 16, back(get, x, y, z, v, seat.y / 16, fx, fz) + wide / 2 + 0.02);
        n.x += fx * out; n.z += fz * out; n.yaw = (facing * Math.PI) / 2;
      }
      if (basket) { n.fond = 8; worse = -4; } else { n.fond = cat ? place![0] : 0; n.soft = place![1] !== null; worse = place![1] ?? 0; }
    }
    all.push([n, Math.hypot(n.x - at.x, n.z - at.z) + worse]);
  }
  return all.filter(([, d]) => d < REACH + 2).sort((a, b) => a[1] - b[1]).map(([n]) => n);
}

/** How wide a pet is that squeezes in between the arms of a chair. Once it lies there, it stays there: see `supple` in physics.ts. */
const NARROW = 0.45;
const near = (q: { x: number; y: number; z: number }, n: Nook) => Math.hypot(q.x - n.x, q.y - n.y, q.z - n.z);

/** Lets a pet lie down: where it is told to stay, or now and then because it likes to, in its basket, on a rug before the fire or, if it is a cat, wherever it pleases. */
export class Nap {
  /** Ticks for which it still lies there because it likes to. */
  left = 0;
  /** Its human told it to: it is on its way to a place for that, or stays there until they want it to come along. */
  sent = false;
  /** Ticks until it likes to again. */
  private wish: number;
  private goal: Nook | null = null;
  /** Ticks until it settles for where it is by then, and for which it has been in the right place already. */
  private patience = 0;
  private still = 0;
  private at: Nook | null = null;
  private readonly m: Mob;
  private readonly g: Stage;
  private readonly cat: boolean;
  constructor(m: Mob, g: Stage, cat: boolean) { this.m = m; this.g = g; this.cat = cat; this.wish = g.rng.int(200, 900); }

  /** Is on its way to such a place. */
  get drawn() { return this.goal !== null; }
  /** It is on its way to something soft, not just out of somebody's way. */
  get cosy() { return !!this.goal?.soft; }
  /** What it is going to take up there. */
  get claim(): Berth | null { const { goal: n } = this; return n && berthAt(this.m, n.x, n.y, n.z, n.yaw, n.soft); }
  /** For how long it lies there yet, -1 = until its human wants it to come along: to be kept with the world. */
  get lasts() { return this.sent && this.m.naps ? -1 : this.left; }
  /** Lies down where it is for as long as that. */
  rest(ticks: number, soft = true) { const { m } = this; m.halt(); m.sits = true; m.naps = soft; this.sent = ticks < 0; this.left = Math.max(0, ticks); }
  /** Gets up, or forgets where it wanted to go. */
  end() { const { m } = this; if (this.goal) m.fit(); if (this.left || this.sent) m.sits = false; m.naps = this.sent = false; this.left = 0; this.goal = this.at = null; }
  /** Stays because it was told to. Returns whether it goes to a better place for that than the one where it is. */
  stay(): boolean {
    const { m, g } = this, b = m.body;
    if (this.left) { this.left = 0; this.sent = true; return false; } // it was about to anyway
    this.end();
    this.sent = true;
    let tries = 3;
    if (!g.tethers.of(m) && b.wet <= 0.2) for (const n of nooks(g.get, b, b.w, this.cat)) {
      if (!n.soft || this.taken(n)) continue;
      if (this.set(n)) return true;
      if (!--tries) break;
    }
    const n = g.tethers.of(m) || b.wet > 0.2 ? null : this.aside();
    if (n && this.set(n)) return true;
    m.halt();
    return false;
  }
  /** The closest place on the ground where it is in nobody's way, null when it is not anyway. */
  private aside(): Nook | null {
    const { m, g } = this, b = m.body, here = berthAt(m, b.x, b.y, b.z, m.yaw), all = takenAround(g, m, b, 7, false);
    if (!here || clearOf(all, here)) return null;
    const X = Math.floor(b.x), Y = Math.floor(b.y + 0.1), Z = Math.floor(b.z);
    let best = Infinity, found: Nook | null = null;
    for (let y = Y - 1; y <= Y + 1; y++) for (let z = Z - 3; z <= Z + 3; z++) for (let x = X - 3; x <= X + 3; x++) {
      const d = Math.hypot(x + 0.5 - b.x, (y - b.y) * 2, z + 0.5 - b.z);
      if (d >= best || standable(g.get, x, y, z, 0, 1) !== 0 || !clearOf(all, berthAt(m, x + 0.5, y, z + 0.5, null)!)) continue;
      best = d; found = { x: x + 0.5, y, z: z + 0.5, cell: y, yaw: null, block: [x, y - 1, z, g.get(x, y - 1, z) & 255], soft: false, fond: 0 };
    }
    return found;
  }
  /** One tick of lying there. Returns false once it has had enough, and then it stands. */
  lies(): boolean {
    const { m, at, g } = this, b = m.body;
    if (!this.left && !this.sent) return false;
    // somebody has pushed it off, or taken its cushion away
    const lost = b.wet > 0.2 || (!!at && (Math.hypot(at.x - b.x, at.z - b.z) > 0.9 || Math.abs(at.y - b.y) > 0.6 || (g.get(at.block[0], at.block[1], at.block[2]) & 255) !== at.block[3])) || (!this.sent && (g.tick + m.id) % 10 === 0 && this.evicted());
    if (this.sent && m.sits) { if (lost) { this.at = null; m.naps = false; } } else if (!m.sits || lost || !--this.left) { this.end(); return false; }
    if (!at || lost) return true;
    const dx = at.x - b.x, dz = at.z - b.z;
    if (Math.hypot(dx, dz) > 0.05) { b.vx += dx * 0.06; b.vz += dz * 0.06; }
    if (at.yaw !== null) m.face(b.x + Math.sin(at.yaw), b.z + Math.cos(at.yaw), 0.12);
    return true;
  }
  /** Sets out for such a place when it feels like it, `soon` if the time is right. Returns its speed, -1 when it has nothing of the kind in mind. */
  seek(soon = false): number {
    if (this.goal) return this.approach();
    if (soon) this.wish = Math.min(this.wish, 60);
    if (--this.wish > 0) return -1;
    this.wish = this.g.rng.int(400, 1500);
    const n = this.choose();
    return n && this.set(n) ? this.approach() : -1;
  }
  /** One tick on its way there. Returns its speed, -1 when it has given up. */
  approach(): number {
    const { m, g } = this, b = m.body, n = this.goal!, dx = n.x - b.x, dz = n.z - b.z, d = Math.hypot(dx, dz) || 1e-6, over = b.y - n.y, turn = n.yaw === null ? 0 : angleDelta(m.yaw, n.yaw);
    m.begs = false;
    if (--this.patience <= 0 || g.tethers.of(m) || ((g.tick + m.id) % 10 === 0 && this.taken(n))) { // cannot get there, or somebody was faster
      this.goal = null; m.halt(); m.fit();
      if (this.sent) m.sits = true;
      return this.sent ? 0 : -1;
    }
    if (over > -0.25 && over < 0.3 && d < 0.75) { // the last bit it shuffles into place
      m.halt();
      b.w = Math.min(b.w, NARROW);
      const k = Math.min(1, 0.05 / d);
      b.vx = dx * k; b.vz = dz * k;
      m.yaw += clamp(turn, -0.3, 0.3);
      if (d > 0.02 || Math.abs(turn) > 0.1 || !b.onGround || (over > 0.05 && ++this.still < 10)) return 0;
      b.vx = b.vz = 0; m.fit();
      this.goal = null; this.at = n; m.sits = true; m.naps = n.soft;
      if (!this.sent) this.left = g.rng.int(600, 2000);
      return 0;
    }
    if (b.onGround && over > 0 && over < 0.95 && d < 0.8) { const a = n.yaw ?? Math.atan2(dx, dz); m.halt(); m.lean = [Math.sin(a), Math.cos(a)]; return m.spec.walk * 0.7; } // came over the back of the sofa
    if (!m.walking) {
      if (b.onGround) m.go(n.x, n.cell, n.z, 300);
      if (!m.walking && d < 1.8) { m.lean = [dx / d, dz / d]; m.face(n.x, n.z, 0.3); } // a path ends one step before its goal
    }
    return m.spec.walk * (this.sent ? 1.6 : 1.3);
  }
  /** Sets out for it, if there is a way. */
  private set(n: Nook): boolean {
    if (near(this.m.body, n) > 0.7 && !this.m.finds(n.x, n.cell, n.z)) return false;
    this.goal = n; this.patience = 240; this.still = 0;
    return true;
  }
  /** Somebody who lives here wants to go to bed where it lies. */
  private evicted(): boolean { const { m, g } = this, own = berthOf(m); return !!own && g.mobs.list.some((q) => { const bed = q !== m && !q.sits && !q.nap && m.near(q.body) < 3 ? q.wit?.claim : null; return !!bed && !!clash(bed, own); }); }
  /** Does somebody sit or lie there already, or is about to? */
  private taken(n: Nook): boolean {
    const { m, g } = this;
    return g.people.some((p) => near(p.body, n) < (p.asleep ? 2 : 0.9)) || g.mobs.list.some((q) => q !== m && !q.dead && ((q.sits && near(q.body, n) < 0.8) || (!!q.nap?.goal && near(q.nap.goal, n) < 0.8)))
      || !this.roomy(n);
  }
  /** Is there enough room between all the others? People have been looked at already. */
  private roomy(n: Nook): boolean { const { m, g } = this, own = berthAt(m, n.x, n.y, n.z, n.yaw, n.soft); return !own || clearOf(takenAround(g, m, n, 4, false), own); }
  private choose(): Nook | null {
    const { m, g } = this, who = m.master, all = nooks(g.get, m.body, m.body.w, this.cat).filter((n) => n.fond && (!who || near(who.body, n) < 9) && !this.taken(n));
    let roll = g.rng.next() * all.reduce((k, n) => k + n.fond, 0);
    return all.find((n) => (roll -= n.fond) <= 0) ?? null;
  }
}
