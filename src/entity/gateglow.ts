import * as THREE from 'three';
import type { Sound } from '../audio/audio.ts';
import { TAU, damp, hash3, smoothstep } from '../core/math.ts';
import { HEALS } from '../game/endfight.ts';
import { pos } from '../game/places.ts';
import { VIOLET } from '../game/violet.ts';
import type { BoxRenderer } from '../render/boxes.ts';
import type { Effects } from '../render/effects.ts';
import type { FrameInfo } from '../render/engine.ts';
import type { PartLight } from '../render/fur.ts';
import { G } from '../render/globals.ts';
import { tone, type ItemBox } from '../render/models.ts';
import { AT_HOME, END_CRYSTAL, END_GATEWAY, END_PORTAL, NETHER_PORTAL, PASSAGES } from '../world/blocks.ts';
import { END, realmOf } from '../world/realms.ts';
import type { World } from '../world/world.ts';
import { lightOn } from './body.ts';

/** Something of a portal, or a crystal of the End: which cell, what stands there, how far off, since when it is known, and when it was last seen. */
interface Spot { x: number; y: number; z: number; v: number; far: number; since: number; seen: number; light: PartLight }

const FAR = 170, NEAR = 30;
/** The light of crystals, and that around a portal and all over the End. No block knows of more than one kind of cold light, so whichever is close decides for all. */
const COLD = [0.22, 0.80, 1.0] as const, GATE = [0.60, 0.20, 1.35] as const, PINK = [0.95, 0.55, 1.10] as const, AROUND = 44;
/** For how many seconds a gateway shows from afar where it has opened. */
const SHOWS = 10;
const GLASS = tone('ice', 0.86, 0.80, 0.92), HEART = tone('plaster', 1, 0.30, 0.78), RAY = tone('plaster', 1, 0.36, 0.86);
/** The twelve edges of a cube. */
const cage = (r: number, w: number): ItemBox[] => [-r, r].flatMap((a) => [-r, r].flatMap((b): ItemBox[] => [
  { from: [-r - w, a - w, b - w], to: [r + w, a + w, b + w], ...GLASS }, { from: [a - w, -r - w, b - w], to: [a + w, r + w, b + w], ...GLASS }, { from: [a - w, b - w, -r - w], to: [a + w, b + w, r + w], ...GLASS },
]));
const OUTER = cage(6.2, 0.55), INNER = cage(4.6, 0.45), CORE: ItemBox[] = [{ from: [-2.7, -2.7, -2.7], to: [2.7, 2.7, 2.7], ...HEART, glow: 5 }];
/** A ray one metre long, along z. */
const BEAM: ItemBox[] = [0, 0.785].map((a) => ({ from: [-1.1, -1.1, 0], to: [1.1, 1.1, 16], ...RAY, glow: 5, rot: [0, 0, a] }));
const PILLAR: ItemBox[] = [0, 0.785].map((a) => ({ from: [-2.4, 0, -2.4], to: [2.4, 16, 2.4], ...RAY, glow: 5, rot: [0, a, 0] }));
const M = new THREE.Matrix4(), T = new THREE.Matrix4(), TIP = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 1, 1).normalize(), new THREE.Vector3(0, 1, 0)));
const Z = new THREE.Vector3(0, 0, 1), D = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(1, 1, 1), P = new THREE.Vector3();

/** What floats, shines and sounds at portals, and the crystals of the End with the rays that heal the dragon. */
export class Gateglow {
  private readonly all = new Map<number, Spot>();
  private realm = -1;
  private readonly world: World;
  private readonly fx: Effects;
  private readonly sound: Pick<Sound, 'hum'>;
  /** Where the dragon is that the crystals heal, if there is one. */
  private readonly healed: () => { x: number; y: number; z: number } | null;
  constructor(world: World, fx: Effects, sound: Gateglow['sound'], healed: Gateglow['healed']) { this.world = world; this.fx = fx; this.sound = sound; this.healed = healed; fx.more.push((f, puff) => this.glow(f, puff)); }

  private gather(f: FrameInfo) {
    for (const t of f.view.active) {
      if (t.level || !t.emitters.length) continue;
      const e = t.emitters;
      for (let i = 0; i < e.length; i += 4) {
        const v = e[i + 3]! - AT_HOME, id = v & 255;
        if (v < 0 || (id !== END_CRYSTAL && !PASSAGES.has(id))) continue;
        const x = t.x + e[i]!, y = e[i + 1]!, z = t.z + e[i + 2]!, far = Math.hypot(x + 0.5 - f.eye.x, y + 0.5 - f.eye.y, z + 0.5 - f.eye.z);
        if (far > (id === NETHER_PORTAL || id === END_PORTAL ? NEAR + 30 : FAR)) continue;
        const at = pos(x, y, z);
        let c = this.all.get(at);
        if (!c || (c.v & 255) !== id) this.all.set(at, (c = { x, y, z, v, far, since: f.now, seen: 0, light: { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 } }));
        c.far = far; c.seen = f.now; c.v = v;
      }
    }
    for (const [k, c] of this.all) if (c.seen !== f.now) this.all.delete(k);
  }

  draw(f: FrameInfo, boxes: BoxRenderer) {
    this.gather(f);
    const now = f.now, dragon = this.healed();
    let nearest: Spot | null = null, best = 1e9;
    const realm = realmOf(f.eye.x), hue = realm === END ? PINK : [...this.all.values()].some((c) => c.far < AROUND && (c.v & 255) === NETHER_PORTAL) ? GATE : COLD, C = G.uCool.value;
    if (realm !== this.realm) C.set(hue[0], hue[1], hue[2]); else C.set(damp(C.x, hue[0], 2, f.dt), damp(C.y, hue[1], 2, f.dt), damp(C.z, hue[2], 2, f.dt));
    this.realm = realm;
    for (const c of this.all.values()) {
      const id = c.v & 255;
      if (id === NETHER_PORTAL && c.far < 16) { nearest = !nearest || c.far < nearest.far ? c : nearest; continue; }
      if (id === END_GATEWAY) {
        const age = now - c.since, k = smoothstep(0, 0.6, age) * smoothstep(SHOWS, SHOWS - 2, age);
        if (k <= 0) continue;
        M.makeRotationY(now * 0.6).scale(P.set(k, 230 - c.y, k)).setPosition(c.x + 0.5, c.y + 1, c.z + 0.5);
        lightOn(this.world, c.x + 0.5, c.y + 1.5, c.z + 0.5, c.light);
        boxes.add(M, PILLAR, c.light, { shadow: false });
        continue;
      }
      if (id !== END_CRYSTAL) continue;
      const x = c.x + 0.5, y = c.y + 0.92 + 0.12 * Math.sin(now * 2.3 + c.x * 0.7), z = c.z + 0.5, turn = now * 1.1 + ((hash3(c.x, c.y, c.z) & 255) / 255) * TAU, shadow = c.far < 40;
      lightOn(this.world, x, y, z, c.light);
      boxes.add(M.makeRotationY(turn).multiply(TIP).setPosition(x, y, z), OUTER, c.light, { shadow });
      boxes.add(M.makeRotationY(-turn * 1.3).multiply(TIP).setPosition(x, y, z), INNER, c.light, { shadow });
      boxes.add(M.makeRotationY(turn * 1.7).multiply(TIP).setPosition(x, y, z), CORE, c.light, { shadow: false });
      if (dragon) { const d = Math.hypot(dragon.x - x, dragon.y - y, dragon.z - z); if (d < best && d < HEALS) { best = d; D.set(dragon.x - x, dragon.y - y, dragon.z - z); P.set(x, y, z); T.compose(P, Q.setFromUnitVectors(Z, D.normalize()), S.set(1, 1, d)); } }
    }
    if (best < HEALS) { const k = 0.8 + 0.2 * Math.sin(now * 17); boxes.add(M.copy(T).multiply(new THREE.Matrix4().makeRotationZ(now * 3)).scale(P.set(k, k, 1)), BEAM, { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 }, { shadow: false }); }
    if (nearest) this.sound.hum(3e9, 'gate', nearest.x + 0.5, nearest.y + 0.5, nearest.z + 0.5, 0.34, 1, 2.2);
  }

  private glow(f: FrameInfo, puff: boolean) {
    const now = f.now, r = Math.random;
    for (const c of this.all.values()) {
      const id = c.v & 255, x = c.x + 0.5, y = c.y + 0.5, z = c.z + 0.5;
      if (id === END_CRYSTAL) { this.fx.halo(f, x, y + 0.42, z, 1.9 + 0.08 * Math.sin(now * 3.1 + c.x), [1, 0.34, 0.86], 0.34, 0.4); continue; }
      if (id === END_GATEWAY) { this.fx.halo(f, x, y, z, 2.4, [0.7, 0.3, 1], 0.36, 0.4); if (puff && c.far < 60 && r() < 0.3) this.fx.sparkle(x, y, z, 1, VIOLET); continue; }
      if (c.far > NEAR || !puff) continue;
      if (id === END_PORTAL) { if (r() < 0.03) this.fx.sparkle(x, c.y + 0.9, z, 1, [0.35, 0.9, 1.1]); continue; }
      if (r() < 0.10) { // they come out of both sides of it
        const along = c.v >> 8 & 1, side = (r() < 0.5 ? -1 : 1) * (0.2 + 0.5 * r()), u = r() - 0.5;
        this.fx.sparkle(x + (along ? side : u), y + r() - 0.5, z + (along ? u : side), 1, VIOLET);
      }
    }
  }
}
