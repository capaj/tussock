import * as THREE from 'three';
import { damp } from '../core/math.ts';
import { AVATARS, CLOTHS, SKINS, WEARS, has, same, type Look } from '../entity/look.ts';
import { VIEW_PROJ, type BoxRenderer } from './boxes.ts';
import type { FurRenderer, PartLight, Skin } from './fur.ts';
import { bowBoxes, itemModel, nockAt, tone, type ItemBox } from './models.ts';

export interface HandState {
  item: string | null;
  /** It is enchanted. */
  runed: boolean;
  /** 0..1 progress of a swing, 0 = at rest. */
  swing: number;
  pace: number;
  walked: number;
  /** 0..1 while eating, -1 otherwise. */
  eat: number;
  /** 0..1 while drawing a bow, -1 otherwise. */
  draw: number;
  spectral?: boolean;
  /** Holds up a shield. */
  guard: boolean;
  /** 0..1 on the way through one stroke along the back of a pet, -1 otherwise. */
  pet: number;
  /** Out of the way, because the other hand draws a bow. */
  away: boolean;
  /** Turning speed of the view in radians per second. */
  turnX: number;
  turnY: number;
  /** Vertical speed of the body. */
  lift: number;
  light: PartLight;
}

/** What the player sees of themselves: a forearm along +y with the fist at the origin, in sixteenths, and the fleece at its cuff. */
export interface Limb { boxes: ItemBox[]; cuff: Skin | null }
/** Sewn from the same cloth as the body others see, see clothes.ts. A fist that grips a handle has its thumb and the tips of its fingers on the side of the palm, -z. */
export function limbOf(l: Look, grips = false): Limb {
  const wear = WEARS[l.wear]!, top = CLOTHS[l.top]!.rgb, trim = CLOTHS[l.trim]!.rgb, light = SKINS[l.skin]!, slim = l.frame === 1 ? 0.86 : 1, gloves = has(l, 'Gloves'), boxes: ItemBox[] = [];
  const cloth = (tex: string, [r, g, b]: readonly number[], scale: number, k = 1) => ({ ...tone(tex, r! * k, g! * k, b! * k), scale }), hide = (k: number) => cloth('leather', [0.29, 0.135, 0.062], 2.2, k), skin = cloth('weave', [light[0] * 0.94, light[1] * 0.91, light[2] * 0.89], 36), hand = gloves ? hide(1) : skin;
  const round = (y0: number, y1: number, w: number, look: Pick<ItemBox, 'tex' | 'color' | 'scale'>) => { boxes.push({ from: [-w * slim, y0, -w * 0.96 * slim], to: [w * slim, y1, w * 0.96 * slim], ...look }); };
  if (wear === 'Shirt') { round(-13, -4.7, 1.25, cloth('weave', top, 7)); round(-5.0, -4.0, 1.38, cloth('weave', top, 7, 1.1)); round(-4.6, -0.9, 1.06, skin); } // rolled up
  else if (wear === 'Dress') { round(-13, -6.4, 1.40, cloth('weave', top, 7)); round(-6.7, -6.3, 1.46, cloth('weave', trim, 7)); round(-6.4, -0.9, 1.06, skin); }
  else {
    round(-13, -2.0, 1.25, wear === 'Tunic' || wear === 'Long coat' ? cloth('weave', top, 7) : cloth('knit', top, 5.5));
    if (wear === 'Tunic') round(-2.7, -1.9, 1.34, cloth('weave', trim, 7)); else if (wear === 'Long coat') round(-4.0, -1.8, 1.40, cloth('weave', top, 7, 0.8)); else if (wear !== 'Traveller') round(-2.8, -1.7, 1.31, cloth('knit', top, 5.5, 0.76));
  }
  round(-2.4, -0.9, gloves ? 1.0 : 0.96, gloves ? hide(0.58) : skin);
  if (gloves && (wear === 'Shirt' || wear === 'Dress')) round(-2.5, -1.6, 1.14, hide(0.86));
  round(-1.2, 0.35, 1.12, hand);
  for (let i = 0; i < 4; i++) boxes.push({ from: [(-1.14 + i * 0.575) * slim, 0.2, -1.1 * slim], to: [(-0.59 + i * 0.575) * slim, [1.02, 1.2, 1.16, 0.96][i]!, 1.08 * slim], ...hand });
  if (grips) {
    for (let i = 0; i < 4; i++) boxes.push({ from: [(-1.10 + i * 0.575) * slim, -0.55, -1.34 * slim], to: [(-0.63 + i * 0.575) * slim, [0.90, 1.08, 1.04, 0.84][i]!, -1.0 * slim], ...hand });
    boxes.push({ from: [-1.5 * slim, -0.6, -1.42 * slim], to: [-0.95 * slim, 0.95, -0.5 * slim], rot: [-0.1, 0, 0.12], ...hand });
  } else boxes.push({ from: [-1.5 * slim, -0.7, 0.2 * slim], to: [-0.95 * slim, 0.75, 1.25 * slim], rot: [0.1, 0, 0.25], ...hand });
  return { boxes, cuff: wear === 'Traveller' ? { half: [0.080 * slim, 0.022, 0.077 * slim], round: 0.016, fur: 0.030, density: 420, wool: 0.75, clump: 0.6, root: [0.42, 0.37, 0.28], tip: [0.86, 0.80, 0.68], second: [0.8, 0.8, 0.8], pattern: 0, comb: [0, 0.1, 0], rough: 0.7, layer: -1, glow: 0 } : null };
}
/** The same limb as a mirror shows it. */
export const mirrored = ({ boxes, cuff }: Limb): Limb => ({ cuff, boxes: boxes.map((b) => ({ ...b, from: [-b.to[0], b.from[1], b.from[2]], to: [-b.from[0], b.to[1], b.to[2]], ...(b.rot ? { rot: [b.rot[0], -b.rot[1], -b.rot[2]] } : {}) })) });
/** Turf keeps its grass when it is carried around. Lengths are in blocks. */
const lawn = (root: [number, number, number], tip: [number, number, number], fur: number, density: number): Skin => ({ half: [0.505, 0.02, 0.505], round: 0.02, fur, density, wool: 0, clump: 0.35, root, tip, second: tip, pattern: 0, comb: [0.12, 0, 0.1], rough: 0.8, layer: -1, glow: 0 });
export const COVER: Record<string, Skin> = { turf: lawn([0.016, 0.042, 0.003], [0.095, 0.185, 0.014], 0.185, 40), snowturf: lawn([0.6, 0.66, 0.75], [0.86, 0.88, 0.92], 0.05, 34) };
const shrunk = new Map<Skin, Skin>();
/** The same coat on a smaller body; strands are measured in metres, so the matrix must not scale them. */
export function shrink(s: Skin, k: number): Skin {
  let o = shrunk.get(s);
  if (!o || Math.abs(o.half[0] - s.half[0] * k) > 1e-4) shrunk.set(s, (o = { ...s, half: [s.half[0] * k, s.half[1] * k, s.half[2] * k], round: s.round * k, fur: s.fur * k, density: s.density / k }));
  return o;
}
const FOV = 58;
/** How a fist holds something by its handle, which runs along the knuckles and comes out beside the thumb: radians by which it leans forward, its size, and how far up the handle the middle of the fist is, in sixteenths. */
interface Grasp { lean: number; size: number; at: number }
const TOOL: Grasp = { lean: 0.36, size: 0.56, at: 1.84 }, STEM: Grasp = { lean: 0.16, size: 0.40, at: 1.92 };
const GRASP: Record<string, Partial<Grasp>> = {
  blade: { lean: 0.42, at: -0.3 }, // the guard lies on the fist
  harpoon: { lean: 0.5, at: 1.3 }, rod: { lean: 0.5 }, shears: { lean: 0.85, at: 3.2 }, bone: { at: 5.4 }, arrow: { at: 5 }, spectral_arrow: { at: 5 }, ember_rod: { at: 4.5 }, rocket: { size: 0.37 }, glowcrystal: { at: -3.4 }, bow: { lean: 0.22, size: 0.62, at: 5.5 }, // the arrow lies on the fist
};
export const grasp = (key: string): Grasp => ({ ...(itemModel(key).pose === 'plant' ? STEM : TOOL), ...GRASP[key.endsWith('_blade') ? 'blade' : key] });
/** The fist itself: the forearm comes from the lower right corner and points a little to the left, so that an edge leads towards what is in the middle of the picture. Radians by which it rolls inwards, points to the left, and rises. */
const ROLL = -0.10, YAW = 0.45, RISE = 0.20;
/** Is the broadest part of a thing a thin plate at the bottom? */
const low = (l: ItemBox[]) => { let most = 0, top = 16; for (const b of l) { const a = (b.to[0] - b.from[0]) * (b.to[2] - b.from[2]); if (a > most) { most = a; top = b.to[1]; } } return top < 6; };

const M = () => new THREE.Matrix4(), V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const all = M(), arm = M(), it = M(), cuff = M(), t = M(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = V(0, 0, 0), s = V(1, 1, 1), HALF = M().makeRotationY(Math.PI);

/** One of the player's own hands and what it holds. The left one does everything as a mirror would show the right one. */
export class Hand {
  /** 1 for the right hand, -1 for the left one. */
  private readonly side: 1 | -1;
  private look: Look = AVATARS[1]!.look;
  /** Open for the palm, and closed around a handle. */
  private limbs: [Limb, Limb] | null = null;
  private shown: string | null = null;
  /** 1 = raised, 0 = lowered out of sight while swapping items. */
  private up = 0;
  private swayX = 0;
  private swayY = 0;
  private bounce = 0;
  private eating = 0;
  private drawing = 0;
  private guarding = 0;
  private petting = 0;
  /** The line of the rod is out; then it hangs from its tip, which is here in view space. */
  cast = false;
  readonly tip = new THREE.Vector3(0.3, 0.27, -1.25);
  /** How much higher a flat thing has to be held, or the hand comes through it. */
  private raise = 0;
  private bare: ItemBox[] | null = null;
  /** Where a held torch burns in view space, and how large. */
  readonly flame = new THREE.Vector4();
  private runed = false;
  private bow: ItemBox[] = bowBoxes(0);
  private bowAt = 0;

  constructor(left = false) { this.side = left ? -1 : 1; }

  private pose(m: THREE.Matrix4, x: number, y: number, z: number, rx: number, ry: number, rz: number, k = 1) { return m.compose(p.set(x * this.side, y, z), q.setFromEuler(e.set(rx, ry * this.side, rz * this.side, 'YXZ')), s.set(k, k, k)); }

  /** Pulls something else over it. */
  wear(l: Look) { if (!same(l, this.look)) { this.look = { ...l }; this.limbs = null; } }

  update(dt: number, h: HandState, boxes: BoxRenderer, fur: FurRenderer, aspect: number) {
    const f = 1 / Math.tan((FOV * Math.PI) / 360);
    this.flame.w = 0;
    VIEW_PROJ.value.set(f / aspect, f);
    const { side } = this, pose = this.pose.bind(this);
    if (h.item !== this.shown) { this.up -= dt * 7; if (this.up <= 0) { this.up = 0; this.shown = h.item; this.raise = this.shown && this.shown !== 'bow' && low(itemModel(this.shown).boxes) ? 0.075 : 0; } } else this.up = Math.max(0, Math.min(1, this.up + dt * (h.away ? -6 : 5.5)));
    if (h.item === this.shown) this.runed = h.runed;
    const look = this.runed ? RUNED : undefined;
    this.swayX = damp(this.swayX, Math.max(-1, Math.min(1, h.turnX * 0.16 * side)), 12, dt);
    this.swayY = damp(this.swayY, Math.max(-1, Math.min(1, h.turnY * 0.16)), 12, dt);
    this.bounce = damp(this.bounce, Math.max(-1, Math.min(1, h.lift * 1.6)), 10, dt);
    this.eating = damp(this.eating, h.eat >= 0 ? 1 : 0, 14, dt);
    this.drawing = damp(this.drawing, h.draw >= 0 ? 1 : 0, 14, dt);
    this.guarding = damp(this.guarding, h.guard ? 1 : 0, 16, dt);
    this.petting = damp(this.petting, h.pet >= 0 && !this.shown ? 1 : 0, 11, dt);
    if (side < 0 && !this.shown && this.petting < 0.01) return; // an empty left hand hangs down
    // the palm runs from the brow over the neck to the back, comes off and goes round again
    const P = this.petting, u = Math.max(0, h.pet), down = 0.68, on = u < down ? u / down : 1 - (u - down) / (1 - down), slide = on * on * (3 - 2 * on), off = u < down ? 0 : Math.sin((Math.PI * (u - down)) / (1 - down)), below = side < 0 && !this.shown ? (1 - P) * 0.6 : 0;

    const w = h.walked * 2.05 + (side < 0 ? Math.PI : 0), bob = h.pace, ease = 1 - (1 - this.up) ** 2, root = Math.sqrt(h.swing), sw = Math.sin(root * Math.PI), s2 = Math.sin(root * Math.PI * 2), s3 = Math.sin(h.swing * Math.PI), s4 = Math.sin(h.swing * h.swing * Math.PI);
    const wide = Math.min(1, aspect / 1.6), ahead = Math.PI / 2 + YAW * wide, tool = !this.shown || itemModel(this.shown).pose === 'tool';
    // the whole arm turns around the elbow, below and right of the view
    pose(all,
      (0.375 * wide + Math.sin(w) * 0.016 * bob + this.swayX * 0.045 - sw * (tool ? 0.17 : 0.10)) * (1 - this.eating * 0.62) - this.drawing * 0.20 * wide - this.guarding * 0.25 * wide ** 3 - P * (0.24 + slide * 0.05),
      -0.262 - Math.abs(Math.cos(w)) * 0.017 * bob - (1 - ease) * (tool ? 1 : 0.55) - this.guarding * 0.055 - this.swayY * 0.035 - this.bounce * 0.05 + s2 * 0.07 + this.eating * (0.06 + (h.eat > 0 ? Math.abs(Math.sin(h.eat * 26)) * 0.022 : 0)) + this.drawing * 0.16 - below + P * (0.13 + slide * 0.07 + off * 0.05),
      -0.74 - s3 * (tool ? 0.16 : 0.10) + this.eating * 0.12 + this.drawing * 0.10 - P * (0.10 + slide * 0.20),
      -sw * (tool ? 0.62 : 0.35) - Math.sin(w * 2) * 0.012 * bob, this.swayX * 0.10 + sw * 0.18 + this.eating * 0.35, s4 * 0.24 + this.swayX * 0.05);

    if (!this.shown) {
      pose(t, 0.0, 0.0, 0, -0.98 - P * (0.42 + 0.14 * slide), 0.42 - P * 0.20, 0.42 - P * 0.30);
      arm.multiplyMatrices(all, t);
      this.limb(arm, h.light, boxes, fur, 0.98);
      return;
    }
    const m = itemModel(this.shown), bowed = this.shown === 'bow', rise = RISE + sw * (tool ? 0.46 : 0.25) + s4 * 0.12; // in a blow the wrist goes further than the arm, and the elbow stays below the picture
    if (bowed) {
      if (Math.abs(this.bowAt - Math.max(0, h.draw)) > 0.02) { this.bowAt = Math.max(0, h.draw); this.bow = bowBoxes(this.bowAt); }
      // drawn, it stands upright and points where the player looks
      const d = this.drawing, shake = h.draw >= 1 ? Math.sin(h.walked * 90 + performance.now() * 0.04) * 0.002 : 0, g = grasp('bow'), roll = ROLL + 0.20 * d, turned = (yaw: number) => ahead + (Math.PI / 2 + yaw - ahead) * d;
      pose(t, shake, -0.04 * d, 0, roll, turned(0.07), -(g.lean - 0.27 * d), g.size);
      it.multiplyMatrices(all, t);
      if (side > 0) it.multiply(HALF); // the string is on the side of the arm
      boxes.hold(it.multiply(M().makeTranslation(-0.5, -g.at / 16, -0.5)), this.bow, h.light, look);
      if (h.draw >= 0) boxes.hold(it.multiply(t.makeTranslation(nockAt(this.bowAt) / 16, 0.5, 0.5)).multiply(t.makeRotationZ(Math.PI / 2)).multiply(t.makeScale(0.8, 0.8, 0.8)).multiply(t.makeTranslation(-0.5, 0, -0.5)), itemModel(h.spectral ? 'spectral_arrow' : 'arrow').boxes, h.light);
      pose(t, shake, -0.04 * d, 0, roll, turned(0.65 * wide), rise + 0.16 * d - Math.PI / 2);
      arm.multiplyMatrices(all, t);
      this.limb(arm, h.light, boxes, fur, 1, true);
      return;
    }
    if (this.shown === 'shield') { const d = this.guarding; pose(t, (-0.045 - 0.015 * d) * wide, 0.02, -0.085, 0.05, 0.62 - 0.42 * d, 0.10 - 0.10 * d, 0.50); it.multiplyMatrices(all, t).multiply(HALF).multiply(M().makeTranslation(-0.5, -0.5, -0.5)); }
    else if (m.pose === 'tool' || m.pose === 'plant') { const g = grasp(this.shown); pose(t, 0, 0, 0, ROLL, ahead, -g.lean, g.size); it.multiplyMatrices(all, t).multiply(t.makeRotationY((m.turn ?? 0) + (side < 0 ? Math.PI : 0))).multiply(t.makeTranslation(-0.5, -g.at / 16, -0.5)); } // edges lead in the left hand as well
    else if (m.pose === 'block') { pose(t, -0.012, 0.122 + this.raise, -0.03, 0.10 + this.raise * 3, 0.72, 0, 0.235); it.multiplyMatrices(all, t).multiply(M().makeTranslation(-0.5, -0.5, -0.5)); }
    else if (m.pose === 'lamp') { pose(t, -0.014, 0.112, -0.035, 0.06, 0.62, 0, 0.34); it.multiplyMatrices(all, t).multiply(M().makeTranslation(-0.5, -0.36, -0.5)); }
    else { pose(t, -0.012, 0.118, -0.04, 0.12, 0.5, 0.08, 0.30); it.multiplyMatrices(all, t).multiply(M().makeTranslation(-0.5, -0.5, -0.5)); }
    boxes.hold(it, this.cast && this.shown === 'rod' ? (this.bare ??= m.boxes.slice(0, 4)) : m.boxes, h.light, look);
    if (this.shown === 'rod') this.tip.set(0.5, 1.3, 0.5).applyMatrix4(it);
    if (this.shown === 'torch') { p.set(0.5, 0.66, 0.5).applyMatrix4(it); this.flame.set(p.x, p.y, p.z, 0.17 * it.getMaxScaleOnAxis()); }
    const cover = COVER[this.shown];
    if (cover) { t.makeTranslation(0.5, 0.985, 0.5); cuff.multiplyMatrices(it, t); const k = cuff.getMaxScaleOnAxis(); fur.hold(cuff.scale(V(1 / k, 1 / k, 1 / k)), shrink(cover, k), h.light, this.shown === 'turf'); }
    const grips = m.pose === 'tool' || m.pose === 'plant' || this.shown === 'shield';
    if (grips) pose(t, 0, 0, 0, ROLL, ahead, rise - Math.PI / 2); else pose(t, 0.015, -0.015, 0.0, -0.72, 0.36, 0.40);
    arm.multiplyMatrices(all, t);
    this.limb(arm, h.light, boxes, fur, 1, grips);
  }

  private limb(m: THREE.Matrix4, l: PartLight, boxes: BoxRenderer, fur: FurRenderer, k: number, grips = false) {
    const sewn = (g: boolean) => (this.side < 0 ? mirrored(limbOf(this.look, g)) : limbOf(this.look, g)), a = m.clone().scale(V(k, k, k)), mine = (this.limbs ??= [sewn(false), sewn(true)])[grips ? 1 : 0];
    boxes.hold(a, mine.boxes, l);
    if (!mine.cuff) return;
    cuff.multiplyMatrices(a, M().makeTranslation(0, -0.128, 0));
    fur.hold(cuff, mine.cuff, l);
  }
}
const RUNED = { flash: -1 };
