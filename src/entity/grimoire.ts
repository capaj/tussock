import * as THREE from 'three';
import { TAU, angleDelta, clamp, damp, hash3, lerp, saturate, smoothstep } from '../core/math.ts';
import { pos } from '../game/places.ts';
import { library } from '../game/runes.ts';
import type { Stage } from '../game/stage.ts';
import type { BoxRenderer } from '../render/boxes.ts';
import type { Effects } from '../render/effects.ts';
import type { FrameInfo } from '../render/engine.ts';
import type { PartLight } from '../render/fur.ts';
import { tone, type ItemBox, type V3 } from '../render/models.ts';
import { AT_HOME, RUNE_TABLE } from '../world/blocks.ts';
import { lightOn } from './body.ts';

/** The book over an enchanting table: how far it is open, 0..1, where it points and wants to point, which page it is at, how fast it turns them and to which. */
interface Book {
  x: number; y: number; z: number;
  far: number;
  seen: number;
  open: number;
  yaw: number; to: number;
  page: number; pace: number; want: number;
  /** The bookshelves it draws from, and when it last looked for them. */
  shelves: ReturnType<typeof library>;
  looked: number;
  bones: THREE.Matrix4[];
}

type Look = Pick<ItemBox, 'tex' | 'color' | 'sheen'>;
const part = (from: V3, to: V3, look: Look, rot?: V3): ItemBox => ({ from, to, scale: 2, ...look, ...(rot ? { rot } : {}) });
const LEATHER = tone('leather', 0.20, 0.058, 0.028), GOLDEN: Look = { ...tone('metal', 0.80, 0.52, 0.15), sheen: 0.3 }, PAPER = tone('plaster', 0.76, 0.66, 0.45), EDGE = tone('plaster', 0.56, 0.46, 0.29), INK = tone('plaster', 0.050, 0.030, 0.075), RIBBON = tone('wool', 0.46, 0.035, 0.03);
/** How thick the pages lie on either side, in sixteenths of a block. */
const THICK = 0.92;
/** Lines nobody can read. `up`: on the upper side of the paper. */
const script = (salt: number, y: number): ItemBox[] => Array.from({ length: 7 }, (_, row) => {
  const out: ItemBox[] = [], z = -3.5 + row * 1.08;
  for (let x = 0.85 + (row ? 0 : 0.9), i = 0; x < 4.7; i++) { const w = 0.22 + ((hash3(salt, row, i) & 7) / 7) * 0.75; if (x + w < 5.1) out.push(part([x, Math.min(0, y), z - 0.17], [x + w, Math.max(0, y), z + 0.17], INK)); x += w + 0.3; }
  return out;
}).flat();
/** One half of it, lying open to the right of the spine. The other one is its mirror image. */
const half = (salt: number, near: boolean): ItemBox[] => [
  part([0, -0.55, -5.1], [6.1, 0, 5.1], LEATHER), part([0.1, 0, -4.55], [5.66, 0.6, 4.55], EDGE), part([0.05, 0.55, -4.5], [5.55, THICK, 4.5], PAPER),
  ...[-5.2, 3.9].map((z) => part([4.9, -0.7, z], [6.22, 0.1, z + 1.3], GOLDEN)), part([2.2, -0.74, -0.95], [4.1, -0.3, 0.95], GOLDEN, [0, 0.785, 0]),
  ...(near ? [part([0.8, -0.64, -4.25], [5.3, -0.4, -3.95], GOLDEN), part([0.8, -0.64, 3.95], [5.3, -0.4, 4.25], GOLDEN), part([5, -0.64, -3.95], [5.3, -0.4, 3.95], GOLDEN), part([0.8, -0.64, -3.95], [1.1, -0.4, 3.95], GOLDEN), ...script(salt, THICK + 0.03).map((b) => ({ ...b, from: [b.from[0], THICK - 0.05, b.from[2]] as V3 }))] : []),
];
const mirrored = (boxes: ItemBox[]): ItemBox[] => boxes.map((b) => ({ ...b, from: [-b.to[0], b.from[1], b.from[2]], to: [-b.from[0], b.to[1], b.to[2]], ...(b.rot ? { rot: [b.rot[0], -b.rot[1], -b.rot[2]] as V3 } : {}) }));
const LEAF = (salt: number, near: boolean): ItemBox[] => [part([0.05, -0.035, -4.42], [5.45, 0.035, 4.42], PAPER), ...(near ? [...script(salt, 0.06), ...script(salt + 1, -0.06)] : [])];
/** Right half, left half, two loose pages and the spine; the second set is for whoever stands far away. */
const PARTS = [true, false].map((near) => [half(3, near), mirrored(half(4, near)), LEAF(5, near), LEAF(7, near), [part([-1, -0.62, -5.1], [1, -0.02, 5.1], LEATHER), ...(near ? [part([-0.28, 0, 4.4], [0.28, 0.09, 6.3], RIBBON)] : [])]]);
const BONES = [0, 1, 2, 3, 4] as const;

const M = new THREE.Matrix4(), T = new THREE.Matrix4(), R = new THREE.Matrix4();
/** So far away people may stand for it to open, and how long a sign is on its way to it, in seconds. */
const NEAR = 3, FLIGHT = 1.9;

/** The books that float above enchanting tables: they turn slowly and shut, open towards whoever comes close, leaf through themselves, and draw signs out of the bookshelves around them. */
export class Grimoire {
  private readonly game: Stage;
  private readonly fx: Effects;
  /** Everybody there is. */
  private readonly folk: () => Iterable<{ x: number; y: number; z: number }>;
  private readonly books = new Map<number, Book>();
  private readonly light: PartLight = { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 };
  constructor(game: Stage, fx: Effects, folk: Grimoire['folk']) { this.game = game; this.fx = fx; this.folk = folk; fx.more.push((f) => this.glow(f)); }

  private gather(f: FrameInfo) {
    for (const t of f.view.active) {
      if (t.level || !t.emitters.length) continue;
      const e = t.emitters;
      for (let i = 0; i < e.length; i += 4) {
        if (e[i + 3]! < AT_HOME || ((e[i + 3]! - AT_HOME) & 255) !== RUNE_TABLE) continue;
        const x = t.x + e[i]!, y = e[i + 1]!, z = t.z + e[i + 2]!, far = Math.hypot(x + 0.5 - f.eye.x, y + 1 - f.eye.y, z + 0.5 - f.eye.z), at = pos(x, y, z);
        if (far > 56) continue;
        let b = this.books.get(at);
        if (!b) { const turn = (hash3(x, y, z) / 4294967296) * TAU; this.books.set(at, (b = { x, y, z, far, seen: 0, open: 0, yaw: turn, to: turn, page: 0, pace: 0, want: 0, shelves: [], looked: -1e9, bones: BONES.map(() => new THREE.Matrix4()) })); }
        b.far = far; b.seen = f.now;
      }
    }
    for (const [k, b] of this.books) if (b.seen !== f.now) this.books.delete(k);
  }

  /** Opens towards the nearest person, or turns on by itself. */
  private stir(b: Book, dt: number) {
    let near = NEAR, who: { x: number; z: number } | null = null;
    for (const p of this.folk()) { const d = Math.hypot(p.x - b.x - 0.5, p.y - b.y, p.z - b.z - 0.5); if (d < near) { near = d; who = p; } }
    if (who) {
      b.to = Math.atan2(who.x - b.x - 0.5, who.z - b.z - 0.5);
      // now and then it leafs on, or back
      if (b.open < 0.5 || Math.random() < dt / 2) { const n = Math.floor(Math.random() * 4) - Math.floor(Math.random() * 4); if (Math.abs(b.want + n - b.page) < 6) b.want += n; }
    } else b.to += 0.4 * dt;
    b.open = saturate(b.open + (who ? 2 : -2) * dt);
    b.yaw += angleDelta(b.yaw, b.to) * (1 - Math.exp(-10 * dt));
    b.pace = damp(b.pace, clamp((b.want - b.page) * 8, -4, 4), 30, dt);
    b.page += b.pace * dt;
  }

  draw(f: FrameInfo, boxes: BoxRenderer) {
    this.gather(f);
    const now = f.now;
    for (const b of this.books.values()) {
      this.stir(b, Math.min(f.dt, 0.1));
      const open = smoothstep(0, 1, b.open), rise = Math.PI / 2 - (1.25 + 0.09 * Math.sin(now * 0.9 + b.x)) * open, apart = (0.1 + (THICK + 0.02) * Math.sin(rise)) / 16, lift = (THICK * Math.cos(rise) + 0.04) / 16, set = PARTS[b.far < 14 ? 0 : 1]!, [right, left, one, two, spine] = b.bones as [THREE.Matrix4, THREE.Matrix4, THREE.Matrix4, THREE.Matrix4, THREE.Matrix4];
      M.makeRotationY(b.yaw).setPosition(b.x + 0.5, b.y + 0.95 + 0.022 * Math.sin(now * 2 + b.z), b.z + 0.5).multiply(R.makeRotationX(0.15 + 0.15 * open));
      right.copy(M).multiply(T.makeTranslation(apart, 0, 0)).multiply(R.makeRotationZ(rise));
      left.copy(M).multiply(T.makeTranslation(-apart, 0, 0)).multiply(R.makeRotationZ(-rise));
      // two pages are never quite at rest: one about to leave the right side, one just come to the left
      for (const [leaf, shift] of [[one, 0.25], [two, 0.75]] as const) { const u = smoothstep(0, 1, saturate((((b.page + shift) % 1) + 1) % 1 * 1.6 - 0.3)); leaf.copy(M).multiply(T.makeTranslation(0, lift, 0)).multiply(R.makeRotationZ(lerp(rise + 0.02, Math.PI - rise - 0.02, u))); }
      spine.copy(M).multiply(T.makeScale(Math.max(0.12, apart * 16 + 0.45), 1, 1));
      lightOn(this.game.world, b.x + 0.5, b.y + 1, b.z + 0.5, this.light);
      // the table's own light is blue, which makes paper look ill: up here most of it is that of a candle
      this.light.warm = Math.max(this.light.warm, this.light.cool * 0.85); this.light.cool *= 0.25;
      const no = boxes.movers.of(b, b.bones, BONES, 0.6);
      set.forEach((s, i) => boxes.add(b.bones[i]!, s, this.light, { part: no[i], shadow: i < 2 && b.far < 30 }));
    }
  }

  private glow(f: FrameInfo) {
    const now = f.now;
    for (const b of this.books.values()) {
      if (b.far < 40) this.fx.halo(f, b.x + 0.5, b.y + 1.12, b.z + 0.5, 0.62 + 0.02 * Math.sin(now * 2.3 + b.x), [0.42, 0.30, 1], 0.10 + 0.10 * b.open, 0.4);
      if (b.far > 24) continue;
      if (now - b.looked > 1) { b.looked = now; b.shelves = library(this.game.get, b.x, b.y, b.z); }
      for (const [dx, dy, dz] of b.shelves) {
        const h = hash3(b.x + dx, b.y + dy, b.z + dz), every = 2.4 + ((h & 255) / 255) * 3.2, t = now / every + ((h >>> 8) & 255) / 255, n = Math.floor(t), u = ((t - n) * every) / FLIGHT;
        if (u >= 1) continue;
        // it leaves the side of the shelf that faces the table, rises a little and sinks into the book
        const s = hash3(n, h & 1023, 7), j = (k: number) => ((s >>> k) & 255) / 255 - 0.5, go = u * u * (3 - 2 * u), near = 1 - 0.56 / Math.max(Math.abs(dx), Math.abs(dz)), sx = dx * near + j(0) * 0.7 * (Math.abs(dx) === 2 ? 0.1 : 1), sy = dy + 0.5 + j(8) * 0.7, sz = dz * near + j(16) * 0.7 * (Math.abs(dz) === 2 ? 0.1 : 1);
        this.fx.glyph(f, b.x + 0.5 + sx * (1 - go), b.y + lerp(sy, 1.05, go) + 0.42 * Math.sin(Math.PI * u) * (1 - 0.4 * dy), b.z + 0.5 + sz * (1 - go), 0.062 * (1 - 0.45 * go), s >>> 24, smoothstep(0, 0.12, u) * smoothstep(1, 0.9, u));
      }
    }
  }
}
