import * as THREE from 'three';
import { AVATARS, same, type Look } from '../entity/look.ts';
import { HARPOON } from '../data/gear.ts';
import type { BoxRenderer } from '../render/boxes.ts';
import type { FurRenderer } from '../render/fur.ts';
import { COVER, grasp, limbOf, mirrored, shrink, type HandState, type Limb } from '../render/hand.ts';
import { arrowBoxes, bowBoxes, itemModel, type ItemBox } from '../render/models.ts';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), M = () => new THREE.Matrix4();
/** The axes of a model point there in the hand. */
const lies = (x: THREE.Vector3, y: THREE.Vector3, z: THREE.Vector3) => new THREE.Quaternion().setFromRotationMatrix(M().makeBasis(x, y, z));
const [X, Y, Z] = [V(1), V(0, 1), V(0, 0, 1)], not = (v: THREE.Vector3) => v.clone().negate();

/** How large everything in a hand is, compared with what the window shows: there it is held closer to the eye than an arm is long. */
const LIMB = 0.70, TOOL = 0.70;
/** Where the sleeve ends, in sixteenths behind the fist. What is behind that nobody knows, for the headset only sees the hands. */
const CUT = -7.2;
/** A forearm goes on behind the hand in the line in which that points, only a little lower at the elbow. Its y goes to the elbow, x through the back of a right hand, and the thumb is at -z. */
const DIP = 0.2, FORE = lies(X, V(0, -Math.sin(DIP), Math.cos(DIP)), V(0, -Math.cos(DIP), -Math.sin(DIP)));
const ARM = { right: lies(Z, not(Y), X), left: lies(not(Z), not(Y), not(X)) } as const;
/** The fingers close around a rod that points to -z. An edge looks away from the player. */
const ROD = lies(not(Y), not(Z), X), SHIELD = { right: ROD, left: lies(Y, not(Z), not(X)) } as const;
/** What is flat turns its face to them. */
const CARD = lies(X, not(Z), Y);
/** Along the line in which the hand points: a bow, whose arrow leaves towards -x, and whatever has its tip at the top. */
const BOW = lies(Z, Y, not(X)), SPEAR = lies(X, not(Z), Y);

const grip = M(), arm = M(), it = M(), t = M(), q = new THREE.Quaternion(), turned = new THREE.Quaternion(), p = V(), s = V(1, 1, 1), ONE = V(1, 1, 1);
const ARROW = arrowBoxes(), RUNED = { flash: -1 };
type Sleeve = Limb & { fist: ItemBox[] };
const short = ({ boxes, cuff }: Limb): Sleeve => ({ cuff, fist: boxes.filter((b) => b.from[1] >= -1.2), boxes: boxes.flatMap((b) => (b.to[1] <= CUT ? [] : [{ ...b, from: [b.from[0], Math.max(CUT, b.from[1]), b.from[2]] }])) });

/** One of the two hands of somebody who wears a headset: where it is in their room, which way it points, and what they see of it. */
export class Arm {
  readonly left: boolean;
  /** The headset knows where it is. */
  there = false;
  /** The buttons of the controller in it. */
  pad: Gamepad | null = null;
  /** The middle of the fist, and how it is turned. */
  readonly at = V();
  readonly turn = new THREE.Quaternion();
  /** Where the line begins along which it points, which goes to -z from there. */
  readonly tip = V();
  readonly aim = new THREE.Quaternion();
  /** How the forearm lies behind it. */
  readonly fore = new THREE.Quaternion();
  /** The same for windows, but calmer: nobody can hold still far enough to hit a small slot. */
  readonly calm = new THREE.Quaternion();
  /** Where a held torch burns, relative to the head, and how large. */
  readonly flame = new THREE.Vector4();
  /** Where the tip of a rod is, relative to the head. */
  readonly end = V();
  /** The model as actually drawn, relative to the head, before adding any accessories. */
  readonly edge = { at: M(), boxes: [] as ItemBox[] };
  private look: Look = AVATARS[1]!.look;
  /** Open, and closed around a handle. */
  private limbs: [Sleeve, Sleeve] | null = null;
  private bow = { at: 0, boxes: bowBoxes(0) };
  private bare: ItemBox[] | null = null;

  constructor(left: boolean) { this.left = left; }

  /** Pulls something else over it. */
  wear(l: Look) { if (!same(l, this.look)) { this.look = { ...l }; this.limbs = null; } }
  /** The headset has seen it there. `dt` since the last time. */
  seen(at: THREE.Vector3, turn: THREE.Quaternion, tip: THREE.Vector3, aim: THREE.Quaternion, dt: number) {
    this.at.copy(at); this.turn.copy(turn); this.tip.copy(tip); this.aim.copy(aim); this.fore.multiplyQuaternions(aim, FORE);
    // the more it moves, the less it is held back
    const far = this.calm.angleTo(aim);
    if (this.there) this.calm.slerp(aim, 1 - Math.exp(-dt * (14 + 700 * far))); else this.calm.copy(aim);
    this.there = true;
  }
  /** Something is felt in it: how strongly, 0..1, and for how many ms. */
  feel(strength: number, ms: number) { void this.pad?.hapticActuators?.[0]?.pulse(strength, ms)?.catch?.(() => {}); }
  /** Which way it points in the room. */
  way(to: THREE.Vector3, calm = false) { return to.set(0, 0, -1).applyQuaternion(calm ? this.calm : this.aim); }

  /** `near`: from the room to the directions of the world, reckoned from the head. `bare`: without what it holds. `out`: the line of its rod is in the water. */
  draw(h: HandState, near: THREE.Matrix4, boxes: BoxRenderer, fur: FurRenderer, bare: boolean, out: boolean, now: number, physical = false) {
    this.flame.w = 0;
    if (!this.there) return;
    const nod = physical ? 0 : -Math.sin(Math.sqrt(h.swing) * Math.PI) * 0.9;
    grip.multiplyMatrices(near, t.compose(this.at, this.turn, ONE));
    arm.multiplyMatrices(near, t.compose(this.at, this.fore, ONE));
    this.sleeve(h, boxes, fur, !!h.item && !bare && (h.item === 'shield' || /tool|plant/.test(itemModel(h.item).pose)));
    if (h.item && !bare) this.hold(h.item, h, near, boxes, fur, nod, out, now);
  }
  private sleeve(h: HandState, boxes: BoxRenderer, fur: FurRenderer, grips: boolean) {
    const { left } = this, sewn = (closed: boolean) => short(left ? mirrored(limbOf(this.look, closed)) : limbOf(this.look, closed)), { boxes: all, cuff, fist } = (this.limbs ??= [sewn(false), sewn(true)])[grips ? 1 : 0], way = left ? ARM.left : ARM.right;
    it.multiplyMatrices(arm, t.compose(p.set(0, 0, 0), way, s.set(LIMB, LIMB, LIMB)));
    this.edge.at.copy(it); this.edge.boxes = fist;
    boxes.hold(it, all, h.light);
    if (cuff) fur.hold(it.multiplyMatrices(arm, t.compose(p.set(0, 0.128 * LIMB, 0), way, ONE)), shrink(cuff, LIMB), h.light);
  }

  private hold(key: string, h: HandState, near: THREE.Matrix4, boxes: BoxRenderer, fur: FurRenderer, nod: number, out: boolean, now: number) {
    const m = itemModel(key), look = h.runed ? RUNED : undefined, shake = h.eat > 0 ? Math.sin(h.eat * 26) * 0.012 : 0;
    /** Places it in the fist: there, turned like that, so large, and with this point of the model in the middle. */
    const put = (x: number, y: number, z: number, way: THREE.Quaternion, k: number, ox: number, oy: number, oz: number, spin = 0) => {
      q.setFromAxisAngle(X, nod).multiply(way);
      if (spin) q.multiply(turned.setFromAxisAngle(Y, spin));
      return it.multiplyMatrices(grip, t.compose(p.set(x, y, z + shake), q, s.set(k, k, k))).multiply(t.makeTranslation(-ox, -oy, -oz));
    };
    /** The same along the line in which it points. */
    const along = (way: THREE.Quaternion, k: number, ox: number, oy: number, oz: number) => it.multiplyMatrices(near, t.compose(this.at, q.copy(this.aim).multiply(way), s.set(k, k, k))).multiply(t.makeTranslation(-ox, -oy, -oz));

    if (key === 'bow') {
      const d = Math.max(0, h.draw), k = 0.85, trembles = d >= 1 ? Math.sin(now * 40) * 0.0015 : 0;
      if (Math.abs(this.bow.at - d) > 0.02) this.bow = { at: d, boxes: bowBoxes(d) };
      along(BOW, k, 0.5, 0.5, 0.5 + trembles);
      this.edge.at.copy(it); this.edge.boxes = this.bow.boxes;
      boxes.hold(it, this.bow.boxes, h.light, look);
      if (h.draw >= 0) boxes.hold(it.multiply(t.compose(p.set(0.5 + (2.7 + 6 * d) / 16, 0.5, 0.5), turned.setFromAxisAngle(Z, Math.PI / 2), s.set(0.86, 0.86, 0.86))).multiply(t.makeTranslation(-0.5, 0, -0.5)), ARROW, h.light);
      return;
    }
    if (key === HARPOON) along(SPEAR, 0.85, 0.5, 0.1, 0.5);
    else if (key === 'shield') { // on the forearm, and so it stands upright in front of whoever holds that out
      const side = this.left ? -1 : 1;
      q.copy(this.left ? SHIELD.left : SHIELD.right).multiply(turned.setFromAxisAngle(Y, (Math.PI / 2) * side));
      it.multiplyMatrices(arm, t.compose(p.set(0.055 * side, 0, 0), q, s.set(0.54, 0.54, 0.54))).multiply(t.makeTranslation(-0.5, -0.5, -0.35));
    }
    else if (m.pose === 'tool') put(0, 0, 0, ROD, key === 'rocket' ? 0.45 : TOOL, 0.5, grasp(key).at / 16, 0.5, m.turn);
    else if (m.pose === 'block') put(0, -0.135, -0.02, ROD, 0.21, 0.5, 0.5, 0.5, 0.6);
    else if (m.pose === 'plant') put(0, 0, 0.01, ROD, 0.50, 0.5, 0.2, 0.5);
    else if (m.pose === 'lamp') { // hangs from the fist, however that is turned
      it.multiplyMatrices(near, t.compose(this.at, q.setFromAxisAngle(Y, Math.atan2(-p.set(0, -1, 0).applyQuaternion(this.turn).x, -p.z)), s.set(0.4, 0.4, 0.4))).multiply(t.makeTranslation(-0.5, -0.82, -0.5));
    } else put(0, -0.115, -0.02, CARD, 0.27, 0.5, 0.5, 0.5);
    this.edge.at.copy(it); this.edge.boxes = out && key === 'rod' ? (this.bare ??= m.boxes.slice(0, 4)) : m.boxes;
    boxes.hold(it, this.edge.boxes, h.light, look);
    if (key === 'rod') this.end.set(0.5, 1.3, 0.5).applyMatrix4(it);
    if (key === 'torch') { p.set(0.5, 0.66, 0.5).applyMatrix4(it); this.flame.set(p.x, p.y, p.z, 0.17 * it.getMaxScaleOnAxis()); }
    const cover = COVER[key];
    if (cover) { const k = it.getMaxScaleOnAxis(); it.multiply(t.makeTranslation(0.5, 0.985, 0.5)); fur.hold(it.scale(s.set(1 / k, 1 / k, 1 / k)), shrink(cover, k), h.light, key === 'turf'); }
  }
}
