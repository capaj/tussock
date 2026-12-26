import * as THREE from 'three';
import { GLOW, HARPOON } from '../data/gear.ts';
import type { BoxRenderer } from '../render/boxes.ts';
import type { FurRenderer, PartLight } from '../render/fur.ts';
import { COVER, grasp, shrink } from '../render/hand.ts';
import { arrowBoxes, bowBoxes, itemModel, type ItemBox } from '../render/models.ts';
import { ARM_L, ARM_R, HAND, HAND_L } from './clothes.ts';
import { pulls, type Act, type Wanderer } from './wanderer.ts';

const mtx = new THREE.Matrix4(), t = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3(), UPRIGHT = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)), DOWN = new THREE.Matrix4().makeRotationX(Math.PI);
const ARROW = arrowBoxes();
/** The bow of everybody who has ever held one, and how far it was drawn when they were last seen with it. */
const bows = new WeakMap<Wanderer, { at: number; boxes: ItemBox[] }>();

/** Puts into the hands of somebody what they hold. After `pose`, for that is what moves the hands. */
export function carry(who: Wanderer, boxes: BoxRenderer, fur: FurRenderer, light: PartLight, hidden: boolean) {
  const a = who.act;
  for (const f of who.flames) f.w = 0;
  const pets = (a?.pets ?? 0) > 0.4;
  if (a?.item && !(pets && !a.usesLeft)) bear(who, a, a.item, false, boxes, fur, light, hidden);
  if (a?.aside && !(pets && a.usesLeft)) bear(who, a, a.aside, true, boxes, fur, light, hidden);
}
/** One of them. The left hand holds everything the way a mirror would show the right one. */
function bear(who: Wanderer, a: Act, key: string, left: boolean, boxes: BoxRenderer, fur: FurRenderer, light: PartLight, hidden: boolean) {
  const m = itemModel(key), hand = who.bones[left ? HAND_L : HAND]!, part = hidden && !boxes.mirrored ? 0 : who.parts(boxes.movers)[left ? ARM_L : ARM_R]!, look = { hidden, flash: (left ? a.runedLeft : a.runed) ? -1 : 0, part }, side = left ? -1 : 1, uses = !!a.usesLeft === left;
  const at = (x: number, y: number, z: number, rx: number, ry: number, rz: number, k: number) => t.compose(v.set(x * side, y, z), q.setFromEuler(e.set(rx, ry * side, rz * side, 'XYZ')), s.set(k, k, k));
  if (key === 'bow') {
    const d = uses ? Math.max(0, a.draw) : 0, k = 0.78;
    let bow = bows.get(who);
    if (!bow || Math.abs(bow.at - d) > 0.02) bows.set(who, (bow = { at: d, boxes: bowBoxes(d) }));
    mtx.multiplyMatrices(hand, UPRIGHT).multiply(at(0, 0, 0, 0, 0, 0, k)).multiply(t.makeTranslation(-0.5, -0.5, -0.5));
    boxes.add(mtx, bow.boxes, light, look);
    if (uses && a.draw >= 0) { mtx.multiplyMatrices(hand, t.makeTranslation(0, ((2.7 + 6 * d) / 16) * k, 0)).multiply(DOWN).multiply(at(0, 0, 0, 0, 0, 0, 0.72)).multiply(t.makeTranslation(-0.5, 0, -0.5)); boxes.add(mtx, ARROW, light, look); }
    return;
  }
  mtx.copy(hand);
  if (pulls(key)) mtx.multiply(at(0, 0.005, 0.01, 1.22 + 1.75 * a.pulled * a.tipped, (-Math.PI / 2) * side, 0, key === HARPOON ? 0.80 : 0.62)).multiply(t.makeTranslation(-0.5, -0.115, -0.5)); // points to where it pulls
  else if (m.pose === 'tool') mtx.multiply(at(0, 0.005, 0.01, 1.22, (-Math.PI / 2) * side, 0, 0.80)).multiply(t.makeRotationY(m.turn ?? 0)).multiply(t.makeTranslation(-0.5, -grasp(key).at / 16, -0.5)); // blades point forward in both
  else if (key === 'shield') mtx.multiply(uses && a.draw >= 0 ? at(0.02, -0.05, 0.10, Math.PI / 2, 0, 0, 0.72) : at(-0.07, 0.04, 0.02, 0.26, -Math.PI / 2, 0, 0.72)).multiply(t.makeTranslation(-0.5, -0.5, -0.35)); // held up in front, or hanging outside the arm
  else if (m.pose === 'block') mtx.multiply(at(0, -0.035, 0.175, 0.28, 0.6, 0, 0.27)).multiply(t.makeTranslation(-0.5, -0.5, -0.5));
  else if (m.pose === 'lamp') mtx.multiply(at(0, 0.02, 0.145, 1.0, 0.4, 0, 0.42)).multiply(t.makeTranslation(-0.5, -0.36, -0.5));
  else if (m.pose === 'plant') mtx.multiply(at(0, 0.01, 0.065, key in GLOW ? 1.10 : 0.85, 0, 0, 0.62)).multiply(t.makeTranslation(-0.5, -0.22, -0.5));
  else mtx.multiply(at(0, -0.02, 0.135, 0.3, 0.9, 0, 0.36)).multiply(t.makeTranslation(-0.5, -0.5, -0.5));
  boxes.add(mtx, m.boxes, light, look);
  if (key === 'torch') { v.set(0.5, 0.66, 0.5).applyMatrix4(mtx); who.flames[left ? 1 : 0].set(v.x, v.y, v.z, 0.17 * mtx.getMaxScaleOnAxis()); }
  const cover = COVER[key];
  if (cover) { const k = mtx.getMaxScaleOnAxis(); mtx.multiply(t.makeTranslation(0.5, 0.985, 0.5)).scale(s.set(1 / k, 1 / k, 1 / k)); fur.add(mtx, shrink(cover, k), light, 0.4, 0, 1, 1, hidden, false, part); }
}
