import * as THREE from 'three';
import { entityLight } from '../entity/body.ts';
import type { BoxRenderer } from '../render/boxes.ts';
import type { PartLight } from '../render/fur.ts';
import { tone, type ItemBox } from '../render/models.ts';
import * as B from '../world/blocks.ts';
import type { Game } from './game.ts';
import type { Stack } from './inventory.ts';
import { Mover, fluidLevel, moveBy } from './physics.ts';
import { draw, engraved, rune } from './runes.ts';
import { RAIN } from './weather.ts';

const FLOAT: ItemBox[] = [{ from: [-1.6, -1.6, -1.6], to: [1.6, 0.2, 1.6], ...tone('plaster', 0.85, 0.8, 0.7) }, { from: [-1.6, 0.2, -1.6], to: [1.6, 1.8, 1.6], ...tone('plaster', 0.7, 0.05, 0.03) }, { from: [-0.4, 1.8, -0.4], to: [0.4, 4, 0.4], ...tone('plaster', 0.7, 0.05, 0.03) }];
const mtx = new THREE.Matrix4();
const light: PartLight = { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 };
/** What bites, how often, and how much a lucky rod changes about that. */
export const CATCH: readonly [key: string, weight: number, luck: number][] = [['raw_trout', 48, 0], ['raw_char', 24, 0], ['pufferfish', 7, 0], ['reef_fish', 3, 0], ['reed', 3, -0.25], ['twine', 4, -0.25], ['stick', 3, -0.3], ['bowl', 2, -0.3], ['bone', 2, -0.25], ['hide', 2, -0.25], ['vial', 1.5, -0.25], ['book', 0.7, 0.8], ['bow', 0.5, 0.8], ['aurorite', 0.4, 0.8], ['rune_book', 1, 0.8], ['rod', 0.5, 0.8]];

/** A fishing line. Only whoever holds the rod sees the float; what they catch is there for everybody. */
export class Cast {
  private readonly game: Game;
  private m: Mover | null = null;
  /** Ticks until something bites, and how long it stays on the hook. */
  private wait = 0;
  private bite = 0;
  private wet = false;
  /** Where the line is fastened: at the tip of the rod and on top of the float. */
  readonly tip = new THREE.Vector3();
  readonly end = new THREE.Vector3();
  constructor(game: Game) { this.game = game; }
  get out() { return this.m !== null; }
  /** The rod, and whether the left hand holds it. */
  private get rod(): Stack | undefined { const { main, off } = this.game.player.inv; return (main?.key === 'rod' ? main : off) ?? undefined; }
  get left() { return this.game.player.inv.main?.key !== 'rod'; }

  /** Throws the line out from there and that way, or brings it in. Returns how much the rod suffers. */
  pull(from: { readonly x: number; readonly y: number; readonly z: number }, way: readonly [number, number, number]): number {
    const g = this.game, p = g.player, was = this.m;
    if (!was) {
      const m = (this.m = new Mover(0.2, 0.2)), k = 0.85;
      m.put(from.x + way[0] * 0.5, from.y - 0.1, from.z + way[2] * 0.5);
      m.vx = way[0] * k; m.vy = way[1] * k + 0.12; m.vz = way[2] * k;
      this.wait = this.bite = 0;
      this.wet = false;
      g.audio.play('cast', p.body.x, p.eyeY, p.body.z, 0.6);
      return 0;
    }
    this.m = null;
    g.audio.play('reel', p.body.x, p.eyeY, p.body.z, 0.5);
    if (this.bite <= 0) return this.wet ? 0 : 1;
    const s = this.luck(), dx = p.body.x - was.x, dy = p.eyeY - was.y, dz = p.body.z - was.z, l = Math.hypot(dx, dy, dz);
    g.things.drop(was.x, was.y + 0.3, was.z, s, [dx * 0.095, dy * 0.095 + Math.sqrt(l) * 0.085, dz * 0.095], 10);
    g.fx.splash(was.x, was.y + 0.1, was.z, 0.5);
    p.learn(g.rng.int(1, 6));
    return 1;
  }
  private luck(): Stack {
    const r = this.game.rng, l = rune(this.rod, 'luck'), odds = CATCH.map(([key, w, by]) => [key, w * (1 + by * l)] as const);
    let k = r.next() * odds.reduce((n, c) => n + c[1], 0);
    const key = odds.find(([, w]) => (k -= w) <= 0)?.[0] ?? 'raw_trout';
    if (key === 'rune_book') { const runes = draw(r, 'book', r.int(20, 30), true); return runes.size ? engraved({ key: 'book', n: 1 }, runes) : { key: 'book', n: 1 }; }
    if (key !== 'bow' && key !== 'rod') return { key, n: 1 };
    const s = { key, n: 1, wear: r.int(10, key === 'bow' ? 300 : 50) }, runes = r.chance(0.4 + 0.2 * l) ? draw(r, key, r.int(14, 26), true) : null;
    return runes?.size ? engraved(s, runes) : s;
  }
  /** Ticks until the next bite. */
  private patience(from: number, to: number): number { return Math.max(24, this.game.rng.int(from, to) - 90 * rune(this.rod, 'lure')); }

  tick(held: boolean) {
    const { m, game: g } = this, r = g.rng;
    if (!m) return;
    const body = g.player.body;
    if (!held || Math.hypot(m.x - body.x, m.y - body.y, m.z - body.z) > 32) { this.m = null; return; }
    m.px = m.x; m.py = m.y; m.pz = m.z;
    const x = Math.floor(m.x), y = Math.floor(m.y), z = Math.floor(m.z), v = g.get(x, y, z), deep = (v & 255) === B.WATER ? y + fluidLevel(g.get, x, y, z, v) - m.y : 0;
    if (deep > 0) {
      if (!this.wet) { this.wet = true; g.fx.splash(m.x, m.y + deep, m.z, 0.3); g.audio.play('plop', m.x, m.y, m.z, 0.5); this.wait = this.patience(100, 520); }
      m.vx *= 0.75; m.vz *= 0.75;
      m.vy = m.vy * 0.7 + (deep - 0.14) * 0.14;
      if (this.bite > 0) { m.vy -= 0.025; if (--this.bite === 0) this.wait = this.patience(120, 480); }
      else if ((this.wait -= g.rng.chance(0.25) && g.skies.at(m.x, m.y + 1, m.z) === RAIN ? 2 : 1) <= 0) { // fish bite sooner in the rain
        this.bite = r.int(18, 30); m.vy -= 0.12; g.fx.splash(m.x, m.y + deep, m.z, 0.55); g.fx.bubbles(m.x, m.y, m.z, 6); g.audio.play('plop', m.x, m.y, m.z, 1); }
      else if (this.wait < 40 && this.wait % 5 === 0) { const w = this.wait * 0.07, t = this.wait * 0.9; g.fx.bubbles(m.x + Math.sin(t) * w, m.y + deep - 0.1, m.z + Math.cos(t) * w, 2); } // it circles closer
    } else { m.vy -= 0.035; m.vx *= 0.97; m.vz *= 0.97; if (m.onGround) m.vx = m.vz = 0; }
    moveBy(g.get, m, m.vx, m.vy, m.vz);
  }

  /** The line itself hangs between the ends, see cords.ts. */
  get slack() { return this.tip.distanceTo(this.end) * (this.wet ? 1.0004 : 1.004); }
  draw(boxes: BoxRenderer, k: number) {
    const { m, end: b } = this;
    if (!m) return;
    const w = this.game.world;
    b.set(m.px + (m.x - m.px) * k, m.py + (m.y - m.py) * k, m.pz + (m.z - m.pz) * k);
    entityLight(w.lightAt(Math.floor(b.x), Math.floor(b.y + 0.5), Math.floor(b.z)), light);
    mtx.makeTranslation(b.x, b.y, b.z);
    boxes.add(mtx, FLOAT, light, { part: boxes.movers.one(this, mtx, 0.3) });
    b.y += 0.24;
  }
}
