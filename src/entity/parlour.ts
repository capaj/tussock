import * as THREE from 'three';
import type { Sound } from '../audio/audio.ts';
import { damp } from '../core/math.ts';
import { DYES } from '../data/palette.ts';
import type { Cell } from '../game/furnish.ts';
import { pos } from '../game/places.ts';
import type { Stage } from '../game/stage.ts';
import type { BoxRenderer } from '../render/boxes.ts';
import type { Effects } from '../render/effects.ts';
import type { FrameInfo } from '../render/engine.ts';
import type { PartLight } from '../render/fur.ts';
import { G, LAMPS } from '../render/globals.ts';
import { tone, voxelBoxes, type ItemBox, type V3 } from '../render/models.ts';
import { AT_HOME } from '../world/blocks.ts';
import { ASIDE } from '../world/covers.ts';
import { ID, PIECE, read, type Look, type PieceKey } from '../world/furniture.ts';
import { bulbs, wicks } from '../world/pieces/lamps.ts';
import { way } from '../world/pieces/piece.ts';
import { lightOn } from './body.ts';

/** Something about the house that moves, burns, shines or runs. */
interface Thing {
  key: PieceKey;
  /** The cell it belongs to, and where the lower corner of that comes to lie when it stands on a table. */
  cx: number; cy: number; cz: number;
  x: number; y: number; z: number;
  id: number;
  v: Look;
  far: number;
  /** A number between 0 and 1 of its own. */
  seed: number;
  was: Memory;
}
/** What is remembered of it: since when it has been switched on, and the last beat and stroke one has heard of it. */
interface Memory { on: boolean; since: number; seen: number; beat: number; stroke: number }

/** A rocking chair that is not at rest: how far it swings, 0..1, how long it has been still again, and which half of a swing one has heard last. */
interface Rocker { cell: Cell; v: number; swing: number; idle: number; taken: boolean; beat: number }
/** Its runners are part of a circle: how high the middle of that is above the floor and how far in front of the middle of the cell, in blocks. How fast it swings, and how far at most. */
const HUB = 16.85 / 16, FORE = -0.4 / 16, PACE = 2.3, SWING = 0.115;

const part = (from: V3, to: V3, look: Pick<ItemBox, 'tex' | 'color'>, rot?: V3): ItemBox => ({ from, to, scale: 2, ...look, ...(rot ? { rot } : {}) });
const BLACK = tone('basalt', 0.02, 0.018, 0.02), BRASS: Pick<ItemBox, 'tex' | 'color' | 'sheen'> = { ...tone('metal', 0.74, 0.49, 0.17), sheen: 0.24 }, PAPER = tone('plaster', 0.72, 0.66, 0.52), GROOVE = tone('plaster', 0.11, 0.105, 0.12);
/** Hands of a clock, pointing upwards from the middle of the dial. */
const HOUR = [part([-0.3, -0.7, 0], [0.3, 2.7, 0.14], BLACK), part([-0.55, 1.5, 0], [0.55, 2.2, 0.13], BLACK, [0, 0, 0.785])], MINUTE = [part([-0.17, -0.9, 0.2], [0.17, 4.2, 0.32], BLACK), part([-0.42, -0.42, 0.18], [0.42, 0.42, 0.5], BRASS)];
/** A rod with a disc of brass at its end, hanging from the origin. */
const wheel = (y: number, r: number, z: number, look: Pick<ItemBox, 'tex' | 'color' | 'sheen'>) => Array.from({ length: 6 }, (_, i) => part([-r * 0.268, y - r, -z - i * 0.004], [r * 0.268, y + r, z + i * 0.004], look, [0, 0, (i * Math.PI) / 6]));
const PENDULUM = [part([-0.16, -8, -0.08], [0.16, 0, 0.08], BRASS), ...wheel(-8.05, 1.5, 0.2, BRASS), ...wheel(-8.05, 0.62, 0.36, BRASS)];
/** What lies on a record that turns: half the label is paler, and light catches in the grooves. */
const DISC = [part([-1.15, 0, -0.34], [1.15, 0.035, 0.34], PAPER), ...[0.2, 1.7, 3.3, 4.9].map((a, i) => ({ ...part([1.55, 0, -0.13], [3.85 - (i % 2) * 0.7, 0.02, 0.13], GROOVE), frame: [Math.cos(a), 0, Math.sin(a), 0, 0, 1, 0, 0, -Math.sin(a), 0, Math.cos(a), 0] }))];
/** Notes that float out of a horn: one with a flag, and two under a beam. */
const QUAVERS = ([[0.74, 0.49, 0.17], [0.10, 0.40, 0.42], [0.62, 0.16, 0.20], [0.22, 0.24, 0.62]] as V3[]).flatMap((c) => {
  const ink = { ...tone('plaster', ...c), glow: 5 }, head = (x: number) => part([x - 0.75, -0.5, -0.25], [x + 0.75, 0.5, 0.25], ink, [0, 0, 0.4]), stem = (x: number) => part([x + 0.42, 0, -0.14], [x + 0.72, 3.4, 0.14], ink);
  return [[head(0), stem(0), part([0.55, 2.5, -0.14], [1.75, 3, 0.14], ink, [0, 0, -0.7])], [head(-1.1), stem(-1.1), head(1.3), stem(1.3), part([-0.68, 2.9, -0.15], [2.02, 3.7, 0.15], ink, [0, 0, 0.06])]];
});
const FISHES = ([[[0.86, 0.26, 0.03], [0.85, 0.82, 0.74]], [[0.05, 0.16, 0.62], [0.88, 0.66, 0.06]], [[0.66, 0.05, 0.06], [0.75, 0.72, 0.7]], [[0.88, 0.70, 0.07], [0.03, 0.03, 0.04]], [[0.06, 0.46, 0.42], [0.72, 0.24, 0.34]]] as [V3, V3][]).map(([a, b]) => {
  const back = tone('clay', ...a), band = tone('clay', ...b), eye = tone('basalt', 0.012, 0.012, 0.014);
  return {
    body: [part([-0.5, -0.85, -1.3], [0.5, 0.8, 1.1], back), part([-0.42, -0.6, 0.9], [0.42, 0.55, 1.75], back), part([-0.53, -0.88, -0.1], [0.53, 0.83, 0.45], band), part([-0.52, -0.9, -1.1], [0.52, -0.42, 0.9], band), part([-0.09, 0.7, -0.9], [0.09, 1.45, 0.35], band, [-0.12, 0, 0]), part([-0.46, 0.05, 1.05], [0.46, 0.36, 1.36], eye), ...[-1, 1].map((s) => part([s > 0 ? 0.4 : -1.15, -0.42, -0.05], [s > 0 ? 1.15 : -0.4, -0.28, 0.6], band, [0, 0, s * -0.5]))],
    tail: [part([-0.16, -0.42, -0.8], [0.16, 0.42, 0.2], back), part([-0.08, -0.95, -1.75], [0.08, 0.95, -0.7], band)],
  };
});

/** Air that rises in a tank. Not a sprite: those lie behind the water and are not seen. */
const BUBBLES = [0.1, 0.145, 0.2].map((r) => [part([-r, -r, -r], [r, r, r], { ...tone('plaster', 0.72, 0.86, 0.92) })]);

const W = new THREE.Matrix4(), M = new THREE.Matrix4(), T = new THREE.Matrix4(), R = new THREE.Matrix4();
const WARM = [1, 0.58, 0.25] as const, FIRE = [1, 0.43, 0.13] as const;
/** So far does one hear each of these, and how loud it is close by. */
const HUMS: Partial<Record<PieceKey, readonly [kind: string, reach: number, vol: number, most: number]>> = { fireplace: ['hearth', 1.5, 0.55, 11], sink: ['tap', 1.1, 0.34, 8], washbasin: ['tap', 1, 0.3, 8], aquarium: ['tank', 0.8, 0.26, 6], gramophone: ['shellac', 1.4, 0.10, 9], stove: ['pot', 1, 0.4, 7] };

/** Fires, clocks, fish, records, water and steam: what goes on in a house by itself. */
export class Parlour {
  private readonly game: Stage;
  private readonly fx: Effects;
  private readonly sound: Sound;
  private list: Thing[] = [];
  private readonly memory = new Map<number, Memory>();
  private readonly light: PartLight = { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 };
  private swept = 0;
  constructor(game: Stage, fx: Effects, sound: Sound) { this.game = game; this.fx = fx; this.sound = sound; fx.more.push((f, puff) => this.glow(f, puff)); }

  private gather(f: FrameInfo) {
    this.list = [];
    for (const t of f.view.active) {
      if (t.level || !t.emitters.length || Math.hypot(Math.max(t.x - f.eye.x, 0, f.eye.x - t.x - 32), Math.max(t.z - f.eye.z, 0, f.eye.z - t.z - 32)) > 64) continue;
      const e = t.emitters;
      for (let i = 0; i < e.length; i += 4) {
        const k = e[i + 3]! - AT_HOME;
        if (k < 0) continue;
        const x = t.x + e[i]!, y = e[i + 1]!, z = t.z + e[i + 2]!, far = Math.hypot(x + 0.5 - f.eye.x, y + 0.5 - f.eye.y, z + 0.5 - f.eye.z), id = k & 255, piece = PIECE[id];
        if (!piece || far > 64) continue;
        const cx = Math.round(x), cy = Math.ceil(y - 1e-3), cz = Math.round(z), at = pos(cx, cy, cz), v = read(piece, k >> 8);
        let was = this.memory.get(at);
        if (!was) this.memory.set(at, (was = { on: v.on, since: -1e9, seen: 0, beat: -1, stroke: -2 }));
        if (was.on !== v.on) { was.on = v.on; was.since = f.now; }
        was.seen = f.now;
        this.list.push({ key: piece.key as PieceKey, cx, cy, cz, x, y, z, id, v, far, seed: ((((cx * 0.37 + cz * 0.61 + cy * 0.17) % 1) + 1) % 1), was });
      }
    }
    this.list.sort((a, b) => a.far - b.far);
    if (f.now - this.swept > 5) { this.swept = f.now; for (const [k, m] of this.memory) if (f.now - m.seen > 4) this.memory.delete(k); }
  }
  /** Where a point of the piece, in sixteenths, comes to lie. */
  private at(t: Thing, px: number, py: number, pz: number): V3 { const [dx, dz] = way(t.v.facing, px / 16 - 0.5, pz / 16 - 0.5); return [t.x + 0.5 + dx, t.y + py / 16, t.z + 0.5 + dz]; }
  /** Puts the origin of a part there and turns it with the piece. */
  private place(t: Thing, px: number, py: number, pz: number) { return M.makeRotationY((t.v.facing * Math.PI) / 2).setPosition(...this.at(t, px, py, pz)); }
  /** Does the same thing hang below it? Then all that is seen of this one is the cord. */
  private cord(t: Thing) { return (this.game.get(t.cx, t.cy - 1, t.cz) & 255) === t.id; }

  // ------------------------------------------------------------ chairs that rock

  private readonly rockers = new Map<number, Rocker>();
  private readonly loose = new Map<number, ItemBox[]>();
  /** Lets the rocking chairs swing in which somebody sits, and those in which somebody has just sat. */
  rock(dt: number, now: number, sitters: readonly Cell[]) {
    const { rockers } = this, { world, get } = this.game, aside = (c: Cell, on: boolean) => world.cover(...c, ASIDE, on ? 1 : 0);
    for (const r of rockers.values()) r.taken = false;
    for (const cell of sitters) {
      if ((get(...cell) & 255) !== ID.rocking_chair) continue;
      let r = rockers.get(pos(...cell));
      if (!r) rockers.set(pos(...cell), (r = { cell, v: 0, swing: 0, idle: 0, taken: true, beat: 0 }));
      r.taken = true; r.idle = 0; aside(cell, true);
    }
    for (const [k, r] of rockers) {
      r.v = get(...r.cell);
      if ((r.v & 255) !== ID.rocking_chair) { aside(r.cell, false); rockers.delete(k); continue; }
      r.swing = damp(r.swing, r.taken ? 1 : 0, r.taken ? 1.4 : 0.8, dt);
      if (!r.taken && r.swing < 0.03) { r.swing = 0; aside(r.cell, false); if ((r.idle += dt) > 0.7) rockers.delete(k); } // until the picture of the house has it again
      const n = Math.floor((now * PACE) / Math.PI);
      if (n !== r.beat) { r.beat = n; if (r.swing > 0.2) this.sound.play('rocks', r.cell[0] + 0.5, r.cell[1], r.cell[2] + 0.5, 0.22 * r.swing, n & 1 ? 1 : 0.88); }
    }
  }
  /** How far a chair leans forward at that moment. */
  leans(cell: Cell, now: number): number { const r = this.rockers.get(pos(...cell)); return r ? SWING * r.swing * Math.sin(now * PACE) : 0; }
  /** What that does to everything on it: it rolls on its runners. Null where nothing rocks. The matrix is good until the next call. */
  rocks(cell: Cell, now: number): THREE.Matrix4 | null {
    const r = this.rockers.get(pos(...cell)), a = this.leans(cell, now), [x, y, z] = cell;
    if (!r) return null;
    const turn = (read(PIECE[r.v & 255]!, r.v >> 8).facing * Math.PI) / 2;
    return W.makeTranslation(x + 0.5, y + HUB, z + 0.5).multiply(R.makeRotationY(turn)).multiply(T.makeTranslation(0, 0, FORE + HUB * a)).multiply(R.makeRotationX(a)).multiply(T.makeTranslation(0, 0, -FORE)).multiply(R.makeRotationY(-turn)).multiply(T.makeTranslation(-x - 0.5, -y - HUB, -z - 0.5));
  }

  // ------------------------------------------------------------ what has a shape

  /** `part` is how much of the next tick has gone by. */
  draw(f: FrameInfo, boxes: BoxRenderer, part: number, still: boolean) {
    this.gather(f);
    const { world, clock, days } = this.game, { light } = this, now = f.now, time = clock + part, secs = (days * 24000 + time) / 20;
    for (const r of this.rockers.values()) {
      const [x, y, z] = r.cell, m = this.rocks(r.cell, now);
      if (!m || Math.hypot(x - f.eye.x, y - f.eye.y, z - f.eye.z) > 90) continue;
      let b = this.loose.get(r.v);
      if (!b) this.loose.set(r.v, (b = voxelBoxes(r.v)));
      m.multiply(T.makeTranslation(x, y, z)); boxes.add(m, b, lightOn(world, x + 0.5, y, z + 0.5, light), { part: boxes.movers.one(r, m, 1.6) });
    }
    let hums = 0;
    for (const t of this.list) {
      const { v, far, was } = t;
      const lit = () => lightOn(world, t.cx + 0.5, t.cy, t.cz + 0.5, light);
      switch (t.key) {
        case 'wall_clock':
          if (far < 28) { lit(); this.hands(t, boxes, 8, 8, 1.95, 1, time); }
          if (far < 4.5 && !still) this.beat(t, now, 0.14);
          break;
        case 'grandfather_clock':
          if (v.up) { if (far < 28) { lit(); this.hands(t, boxes, 8, 7.9, 10.82, 0.86, time); } if (!still) this.strike(t, clock); break; }
          if (far < 30) { lit(); boxes.add(this.place(t, 8, 18, 6.9).multiply(R.makeRotationZ(0.165 * Math.sin(Math.PI * (now + t.seed)))), PENDULUM, light); }
          if (far < 10 && !still) this.beat(t, now, 0.4);
          break;
        case 'aquarium': if (far < 26) { lit(); this.fish(t, boxes, now); if (far < 12) this.bubbles(t, boxes, now); } break;
        case 'gramophone':
          if (!v.on) break;
          if (far < 20) { lit(); boxes.add(this.place(t, 8, 6.29, 8.4).multiply(R.makeRotationY(-8.17 * now)), DISC, light, { shadow: false }); }
          if (far < 24 && !still) this.notes(t, boxes, f, now);
          if (far < 34 && !still) { const [x, y, z] = this.at(t, 8, 14, 11); this.sound.record(-pos(t.cx, t.cy, t.cz) * 2 - 1, v.more, secs, x, y, z, 0.8); }
          break;
      }
      // water, fire and the like are heard for as long as they go on; the nearest come first
      const hum = HUMS[t.key];
      if (hum && far < hum[3] && !still && hums < 6 && (v.on || t.key === 'aquarium')) { const [x, y, z] = this.at(t, 8, 8, 8); hums++; this.sound.hum(-pos(t.cx, t.cy, t.cz) * 2, hum[0], x, y, z, hum[2] * Math.min(1, (hum[3] - far) / 3), 0.96 + 0.08 * t.seed, hum[1]); }
      if (was.stroke === -2) was.stroke = -1;
    }
  }
  private hands(t: Thing, boxes: BoxRenderer, px: number, py: number, pz: number, size: number, time: number) {
    const h = (time / 1000 + 6) % 24;
    for (const [hand, a] of [[HOUR, (h % 12) / 12], [MINUTE, h % 1]] as const) boxes.add(this.place(t, px, py, pz).multiply(R.makeRotationZ(-a * Math.PI * 2)).multiply(T.makeScale(size, size, size)), hand, this.light, { shadow: false });
  }
  /** The pendulum goes through the middle once a second, and that is when one hears it. */
  private beat(t: Thing, now: number, vol: number) {
    const n = Math.floor(now + t.seed), { was } = t;
    if (n === was.beat) return;
    if (was.beat >= 0) this.sound.play('tock', ...this.at(t, 8, 8, 8), vol, n & 1 ? 1 : 0.86);
    was.beat = n;
  }
  /** Six strokes when the sun rises, and six when it sets. */
  private strike(t: Thing, clock: number) {
    const c = clock % 12000, n = c < 6 * 34 ? Math.floor(c / 34) : -1, { was } = t;
    if (n >= 0 && n !== was.stroke && was.stroke !== -2) this.sound.play('gong', ...this.at(t, 8, 8, 8), 0.8, 1);
    was.stroke = n;
  }
  /** Every tank has its own fish, but where another one adjoins they swim over a little. */
  private fish(t: Thing, boxes: BoxRenderer, now: number) {
    const { get } = this.game, j = PIECE[t.id]!.joint!(t.v, (dx, dy, dz) => get(t.cx + dx, t.cy + dy, t.cz + dz), t.id);
    const lo = (bit: number) => (j & bit ? -1.5 : 3), hi = (bit: number) => (j & bit ? 17.5 : 13), x0 = lo(2), x1 = hi(1), z0 = lo(8), z1 = hi(4);
    for (let i = 0; i < 3; i++) {
      const s = t.seed * 60 + i * 2.1, w = 0.62 + 0.13 * ((s * 7) % 1), u = 0.47 + 0.17 * ((s * 3) % 1), size = 0.92 + 0.3 * ((s * 5) % 1);
      const x = (q: number) => (x0 + x1) / 2 + ((x1 - x0) / 2) * Math.sin(q * w + s), z = (q: number) => (z0 + z1) / 2 + ((z1 - z0) / 2) * Math.sin(q * u + s * 1.7), y = 7.6 + 2.6 * Math.sin(now * 0.31 + s * 2.3) + 0.25 * Math.sin(now * 2.1 + s);
      const dx = x(now + 0.12) - x(now - 0.12), dz = z(now + 0.12) - z(now - 0.12), pace = Math.hypot(dx, dz), kind = FISHES[Math.floor((s * 11) % 1 * FISHES.length)]!;
      M.makeRotationY(Math.atan2(dx, dz) + 0.09 * Math.sin(now * 7 + s)).setPosition(...this.at(t, x(now), y, z(now)));
      M.multiply(T.makeScale(size, size, size));
      boxes.add(M, kind.body, this.light, { shadow: false });
      boxes.add(M.multiply(T.makeTranslation(0, 0, -1.3 / 16)).multiply(R.makeRotationY((0.25 + 0.22 * Math.min(1, pace)) * Math.sin(now * (6 + 3 * Math.min(1, pace)) + s))), kind.tail, this.light, { shadow: false });
    }
  }
  /** A string of bubbles from the pump in the corner. */
  private bubbles(t: Thing, boxes: BoxRenderer, now: number) {
    for (let i = 0; i < 9; i++) { const u = (now * 0.42 + i / 9 + ((i * 0.618) % 0.1)) % 1; boxes.add(M.makeRotationY(i + now).setPosition(...this.at(t, 12.6 + 0.4 * Math.sin(u * 14 + i * 2), 3.2 + 10.1 * u, 3 + 0.4 * Math.cos(u * 11 + i))), BUBBLES[(i * 5) % 3]!, this.light, { shadow: false }); }
  }
  /** Notes float out of the horn, one after the other. */
  private notes(t: Thing, boxes: BoxRenderer, f: FrameInfo, now: number) {
    const gap = 0.95, life = 2.5, first = now / gap + t.seed, [fx, fz] = way(t.v.facing, 0, 1), [mx, my, mz] = this.at(t, 8, 14.2, 11.5), yaw = Math.atan2(f.eye.x - mx, f.eye.z - mz);
    for (let i = 0; i < life / gap; i++) {
      const n = Math.floor(first) - i, age = (first - n) * gap, q = age / life;
      if (q >= 1 || now - age < t.was.since) continue;
      const side = Math.sin(n * 2.4) * 0.16 * q + 0.06 * Math.sin(age * 4 + n), k = 0.85 * Math.min(1, age * 5) * Math.min(1, (1 - q) * 3), out = 0.08 + 0.34 * q;
      M.makeRotationY(yaw).setPosition(mx + fx * out + fz * side, my + 0.05 + 0.75 * q, mz + fz * out - fx * side).multiply(R.makeRotationZ(0.2 * Math.sin(age * 3.1 + n))).multiply(T.makeScale(k, k, k));
      boxes.add(M, QUAVERS[((n * 5) % QUAVERS.length + QUAVERS.length) % QUAVERS.length]!, this.light, { shadow: false });
    }
  }

  // ------------------------------------------------------------ what shines, drips and rises

  private glow(f: FrameInfo, puff: boolean) {
    const { fx } = this, now = f.now, chance = (p: number) => puff && Math.random() < p;
    for (const t of this.list) {
      const { v, far, seed } = t, near = far < 16;
      /** A lamp whose shade colours its light. */
      const lamp = (y: number, z: number, size: number, a: number, dye = 0) => { const c = DYES[dye]!; fx.halo(f, ...this.at(t, 8, y, z), size, dye ? [WARM[0] * (0.5 + 0.6 * c[2]), WARM[1] * (0.5 + 0.6 * c[3]), WARM[2] * (0.5 + 0.9 * c[4])] : WARM, a, seed); };
      switch (t.key) {
        case 'fireplace': if (v.on) this.hearth(f, t, puff); break;
        case 'candles': case 'chandelier': {
          if (!v.on || (t.key === 'chandelier' && this.cord(t))) break;
          const all = wicks(t.key === 'candles' ? v : null), big = t.key === 'candles';
          if (far < 40) all.forEach((p, i) => fx.flame(f, ...this.at(t, p[0], p[1] + 0.25, p[2]), big ? 0.075 : 0.055, seed + i * 0.23));
          if (big) lamp(8.6, 8, 0.34 + 0.07 * v.more + 0.012 * Math.sin(now * 9 + seed * 40), 0.4); else lamp(9, 8, 1.15 + 0.02 * Math.sin(now * 8 + seed * 40), 0.3);
          break;
        }
        case 'table_lamp': if (v.on) lamp(10.6, 8, 0.72, 0.28, v.colour); break;
        case 'floor_lamp': if (v.on && v.up) lamp(9.4, 8, 0.95, 0.3, v.colour); break;
        case 'wall_lamp': if (v.on) lamp(10.7, 5.5, 0.66, 0.28, v.colour); break;
        case 'pendant': if (v.on && !this.cord(t)) lamp(v.style ? 5.4 : 3.6, 8, 0.9, 0.28, v.style ? v.colour : 0); break;
        case 'paper_lantern': if (v.on && !this.cord(t)) lamp(6.6, 8, 0.95, 0.28, v.colour); break;
        case 'fairy_lights':
          if (!v.on || v.style === 3 || far > 48) break;
          bulbs().forEach((p, i) => { const d = DYES[v.style === 1 ? [2, 1, 4, 6, 3, 5][i]! : 0]!, c = v.style === 1 ? [0.3 + d[2] * 1.3, 0.12 + d[3] * 1.3, 0.05 + d[4] * 1.4] as const : WARM; fx.halo(f, ...this.at(t, ...p), 0.17, c, 0.5 + 0.4 * Math.sin(now * (1.1 + ((i * 0.37) % 0.9)) + i * 2.1 + seed * 40), seed); });
          break;
        case 'stove':
          if (!v.on) break;
          fx.halo(f, ...this.at(t, 8, 8.3, 14.2), 0.42 + 0.01 * Math.sin(now * 7), FIRE, 0.4, seed);
          if (near && chance(0.5)) fx.steam(...this.at(t, 4.4, 20.9, 9.6), 0.02, 0.9);
          break;
        case 'sink': if (v.on && near) this.trickle(f, t, 8, 18.4, 11.9, 6.5, 5); break;
        case 'washbasin': if (v.on && near) this.trickle(f, t, 8, 16.4, 12.7, 4.4, 4); break;
        case 'tub': {
          if (!v.on || !near) break;
          if (!v.up && now - t.was.since < 3.3) this.trickle(f, t, 8, 14.7, 9.8, 12.2, 16);
          if (chance(0.3)) fx.steam(...this.at(t, 4 + Math.random() * 8, 10, 4 + Math.random() * 10), 0.05, 1);
          break;
        }
        case 'tea_set': if (far < 9) { if (chance(0.16)) fx.steam(...this.at(t, 11.5, 4.4, 7.3), 0.008, 0.5); if (chance(0.10)) fx.steam(...this.at(t, 4.4, 1.9, 11.4), 0.02, 0.45); if (chance(0.10)) fx.steam(...this.at(t, 11.2, 1.9, 11.2), 0.02, 0.45); } break;
      }
    }
  }
  private hearth(f: FrameInfo, t: Thing, puff: boolean) {
    const { fx } = this, { get } = this.game, now = f.now, { seed } = t, up = Math.min(1, (now - t.was.since) / 0.9), j = PIECE[t.id]!.joint!(t.v, (dx, dy, dz) => get(t.cx + dx, t.cy + dy, t.cz + dz), t.id);
    // tongues at the back and along the logs, on into the next one where the fire is wider
    const row: [x: number, y: number, z: number, size: number][] = [[8, 4.4, 6.6, 0.215], [5.7, 4, 7, 0.165], [10.3, 4.2, 6.8, 0.18], [6.9, 3.4, 9.2, 0.11], [9.3, 3.2, 9.4, 0.095]];
    if (j & 2) row.push([3.4, 4.1, 6.7, 0.2], [1, 4.3, 7, 0.185], [2, 3.3, 9.3, 0.1]);
    if (j & 1) row.push([12.7, 4.3, 6.8, 0.19], [15, 4, 6.7, 0.17], [13.8, 3.3, 9.3, 0.105]);
    if (t.far < 60) row.forEach(([x, y, z, s], i) => fx.flame(f, ...this.at(t, x, y, z), s * up * (0.94 + 0.09 * Math.sin(now * 5.1 + i * 1.9 + seed * 30)), seed + i * 0.27, 0.62));
    fx.halo(f, ...this.at(t, 8, 6, 9.5), (0.82 + 0.05 * Math.sin(now * 8.3 + seed * 40) + 0.03 * Math.sin(now * 13.7)) * up, FIRE, 0.42, seed);
    if (puff && t.far < 18 && Math.random() < 0.22) fx.glint(...this.at(t, (j & 2 ? 1 : 4.5) + Math.random() * ((j & 1 ? 15 : 11.5) - (j & 2 ? 1 : 4.5)), 5, 7 + Math.random() * 4));
  }
  /** Water that falls from a tap, and the spray where it lands. */
  private trickle(f: FrameInfo, t: Thing, px: number, from: number, to: number, pz: number, n: number) {
    const l = this.game.world.lightAt(t.cx, t.cy, t.cz), sky = Math.pow(l.sky / 15, 1.6), warm = l.block / 15;
    for (let i = 0; i < n; i++) { const u = (f.now * 3.1 + i / n) % 1, q = u * (0.55 + 0.45 * u); this.fx.bead(f, ...this.at(t, px + 0.12 * Math.sin(i * 5 + f.now * 9), from + (to - from) * q, pz + 0.12 * Math.cos(i * 7 + f.now * 8)), 0.016 + 0.006 * ((i * 0.37) % 1), 1.1 + u, sky, warm); }
    if (Math.random() < f.dt * 40) this.fx.spray(...this.at(t, px + Math.random() - 0.5, to + 0.3, pz + Math.random() - 0.5));
  }

  /** Fire throws a light that moves about the room: the nearest hearths get what lamps are left. */
  shine(now: number, eye: { x: number; y: number; z: number }) {
    let n = G.uLamps.value;
    for (const t of this.list) {
      if (n >= LAMPS || t.far > 12) break;
      if (t.key !== 'fireplace' || !t.v.on) continue;
      const [x, y, z] = this.at(t, 8, 7, 19), s = t.seed * 40, k = Math.min(1, (12 - t.far) / 4) * Math.min(1, (now - t.was.since) / 0.9) * (0.20 + 0.055 * Math.sin(now * 9.3 + s) * Math.sin(now * 4.1 + s) + 0.03 * Math.sin(now * 17 + s));
      G.uLampAt.value[n]!.set(x + 0.02 * Math.sin(now * 7) - eye.x, y + 0.03 * Math.sin(now * 5.3) - eye.y, z - eye.z, 5.5);
      G.uLampHue.value[n++]!.set(2.6, 1.05, 0.30).multiplyScalar(k);
    }
    G.uLamps.value = n;
  }
}
