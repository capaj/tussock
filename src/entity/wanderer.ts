import * as THREE from 'three';
import type { BoxRenderer } from '../render/boxes.ts';
import type { FurRenderer, PartLight } from '../render/fur.ts';
import type { Movers } from '../render/movers.ts';
import { GLOW } from '../game/items.ts';
import { HARPOON } from '../game/runes.ts';
import { COVER, shrink } from '../render/hand.ts';
import type { Perch } from './rides.ts';
import { arrowBoxes, bowBoxes, itemModel, type ItemBox } from '../render/models.ts';
import { place, poseBones, type Set } from './body.ts';
import { ARM_L, ARM_R, BONES, CLOAK, FAN, FLAP_L, FLAP_R, HAND, HAND_L, HEAD, HIPS, LEG_L, LEG_R, PLAIT_L, PLAIT_R, RIBS, SKIRT, TAIL, TRAIN, WING, dressed, frameOf, giveWay, spanned, type Outfit } from './clothes.ts';
import { AVATARS, same, type Look } from './look.ts';

/** What the person playing is doing, as far as it shows from outside. */
export interface Act {
  /** There are enchantments on what they hold, in the right hand and in the left. */
  runed?: boolean;
  runedLeft?: boolean;
  walked: number;
  /** 0 standing .. 1 running. */
  pace: number;
  time: number;
  /** Relative to the body; pitch is positive when looking down. */
  headYaw: number;
  headPitch: number;
  /** Horizontal speed in blocks per tick. */
  speed: number;
  /** Eased 0..1. */
  sneak: number;
  swim: number;
  fly: number;
  climb: number;
  /** In a boat or a cart, and how hard they row. */
  sit: number;
  row: number;
  /** The seat is the back of an animal. Metres they rise from it, and radians they lean over its neck. */
  astride: number;
  post: number;
  crouch: number;
  /** Height, moves the hands on a ladder. */
  y: number;
  /** Vertical speed while falling or jumping, 0 otherwise. */
  air: number;
  /** 0..1 progress of a swing, 0 = at rest. */
  swing: number;
  /** 0..1 while drawing a bow or eating, -1 otherwise. */
  draw: number;
  eat: number;
  item: string | null;
  /** What the left hand carries. */
  aside?: string | null;
  /** It is the left arm that swings, and the left hand that eats, draws the bow or holds up the shield. */
  swingsLeft?: boolean;
  usesLeft?: boolean;
  /** 0..1 how far they bend down to a dog or a cat to stroke it, with the hand that is at work and empty for that long. */
  pets?: number;
  /** Radians by which everything that hangs swings to the side after a turn. */
  sway: number;
  /** 0..1 how much they raise a hand to say hello. */
  greet: number;
  /** Eyes closed for good, or never. Otherwise they blink. */
  shut?: boolean;
  /** 0..1 how far they have tipped over to lie in the air on open wings, or on their belly in a gap where they `crawl`, the radians that takes, and how far they roll over to their left. */
  tipped: number;
  tip: number;
  bank: number;
  crawl: number;
  /** Wings: 0 folded .. 1 wide open, and radians by which they bend up under the weight they carry. */
  open: number;
  flex: number;
  /** 0..1 a rocket pulls them along by one arm. */
  pulled: number;
}
/** Somebody who just stands there. */
export const still = (): Act => ({ walked: 0, pace: 0, time: 0, headYaw: 0, headPitch: 0, speed: 0, sneak: 0, swim: 0, fly: 0, climb: 0, sit: 0, astride: 0, post: 0, crouch: 0, row: 0, y: 0, air: 0, swing: 0, draw: -1, eat: -1, item: null, aside: null, sway: 0, greet: 0, tipped: 0, tip: 0, bank: 0, crawl: 0, open: 0, flex: 0, pulled: 0 });

/** Height of the back of an animal above the feet of whoever sits on it, were they to stand. */
const SADDLE = 0.75;
/** Height of the middle of the chest, around which somebody tips over, when they stand, when they lie in the air, and when they crawl. */
const CHEST = 1.05, HOVERS = 0.32, CRAWLS = 0.16;

// ------------------------------------------------------------------ movement

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** Does it pull along whoever holds it? */
const pulls = (key: string | null | undefined) => key === 'rocket' || key === HARPOON;
/** How far an arm comes up for what the hand holds: lamps are carried high. */
const lift = (key: string | null | undefined) => (key ? (key in GLOW ? -1.02 : -0.30) : 0);

/** How far what hangs around the legs is open, as the tangent of an angle: a closed skirt, the right and the left tail of a coat, and all of them to the sides. */
interface Ease { along: number[]; aside: number; /** Radians between two ribs of a wing. */ web: number }

function stance(a: Act, set: Set, ease: Ease, skirted: boolean) {
  const pets = (a.pets ?? 0) * (1 - a.sit), p = a.walked * 2.66, run = Math.min(1, a.speed / 0.28), step = Math.sin(p) * (skirted ? 0.66 : 0.86) * a.pace * (1 - a.tipped), breath = Math.sin(a.time * 1.7) * 0.5 + 0.5, wave = Math.sin(a.time * 1.1);
  // the trunk leans into whatever it does
  const rides = a.sit * a.astride, post = a.post * rides, stroke = Math.min(1, a.speed / 0.09), lean = a.crouch * rides + 0.52 * a.sneak + 0.40 * pets * (1 - a.sneak) + a.swim * (0.18 + 1.05 * stroke) + a.fly * 0.95 * Math.min(1, a.speed / 0.7) + 0.13 * run * a.pace * (1 - a.sneak);
  const root = Math.sqrt(a.swing), s1 = Math.sin(root * Math.PI), s2 = Math.sin(a.swing * Math.PI), blow = a.swingsLeft ? -1 : 1, twist = Math.sin(root * Math.PI * 2) * 0.24 * blow;
  set(HIPS, lean, twist, 0, 0, -0.05 * a.sneak + Math.abs(Math.cos(p)) * 0.035 * a.pace + post, -0.06 * a.sneak);
  set(HEAD, a.headPitch - lean, a.headYaw - twist, 0);
  // legs: walking, crouched, swimming, climbing, in the air
  const flutter = Math.sin(a.time * 9) * 0.32 * a.swim, rung = Math.sin(a.y * 5.2) * 0.55 * a.climb, jump = a.air ? 0.42 : 0, trail = lean * (a.swim + a.fly) * 0.92, drop = -0.05 * a.sneak + Math.abs(Math.cos(p)) * 0.035 * a.pace;
  let legR = step * (1 - 0.55 * a.sneak) + 0.38 * a.sneak + trail + flutter - rung - 0.45 * a.climb - jump, legL = -step * (1 - 0.55 * a.sneak) - 0.50 * a.sneak + trail - flutter + rung - 0.45 * a.climb + jump;
  // on wings the legs trail behind; on the belly everything moves along the ground, and one leg is drawn up while the arm across from it reaches ahead
  const soar = a.tipped * (1 - a.crawl), creep = a.tipped * a.crawl, kick = Math.sin(a.time * 5.3), pull = Math.sin(p);
  legR += soar * (0.11 + 0.045 * kick) + creep * 0.04; legL += soar * (0.11 - 0.045 * kick) + creep * 0.04;
  const apart = 0.02 + 0.045 * soar + 0.20 * creep;
  set(LEG_R, legR, 0, -apart + 0.15 * creep * pull, 0, drop, -0.06 * a.sneak);
  set(LEG_L, legL, 0, apart + 0.15 * creep * pull, 0, drop, -0.06 * a.sneak);
  // arms swing against the legs, carry something, or work
  const spread = 0.055 + 0.03 * breath + 0.30 * a.fly + (a.air ? Math.min(0.9, Math.max(0, -a.air) * 1.3) : 0), stay = -lean * 0.75, upR = lift(a.item), upL = lift(a.aside);
  const R = [upR - step * (a.item ? 0.45 : 0.85) + 0.03 * wave + stay, 0, -spread], L = [upL + step * (a.aside ? 0.45 : 0.85) - 0.03 * wave + stay, 0, spread];
  if (a.swim > 0.01) { const t = a.time * 4.4; R[0] = mix(R[0]!, -1.7 + 1.25 * Math.sin(t) * stroke - lean * 0.6, a.swim * (a.item ? 0.35 : 0.9)); L[0] = mix(L[0]!, -1.7 - 1.25 * Math.sin(t) * stroke - lean * 0.6, a.swim * (a.aside ? 0.35 : 0.9)); }
  if (a.climb > 0.01) { R[0] = mix(R[0]!, -2.25 + 0.42 * Math.sin(a.y * 5.2), a.climb); L[0] = mix(L[0]!, -2.25 - 0.42 * Math.sin(a.y * 5.2), a.climb); }
  if (a.sit > 0.01) {
    legR = legL = mix(0, mix(-1.42, -0.62 - 0.20 * a.crouch + 2.4 * post, a.astride), a.sit);
    for (const [leg, s] of [[LEG_R, -1], [LEG_L, 1]] as const) set(leg, legR, mix(0, s * mix(0.16, 0.30, a.astride), a.sit), a.sit * a.astride * s * 0.52, 0, post);
    const t = a.time * 5.2, reins = rides * (0.9 * a.crouch - post * 1.5); // the hands stay above the neck, whatever the trunk does
    for (const [arm, up] of [[R, upR], [L, upL]] as const) arm[0] = mix(arm[0]!, (up && a.row < 0.1 ? up - 0.35 : -0.75 + Math.sin(t) * 0.42 * a.row) - reins, a.sit);
  }
  if (a.tipped > 0.01) {
    for (const [arm, s] of [[R, -1], [L, 1]] as const) { const reach = -2.98 - 0.10 * Math.max(0, -s * Math.cos(p)) * a.pace; arm[0] = mix(arm[0]!, mix(0.16 + 0.03 * s * kick, reach, a.crawl), a.tipped); arm[2] = mix(arm[2]!, s * mix(0.46 + 0.02 * wave, 0.46 + 0.34 * s * pull, a.crawl), a.tipped); }
    const [arm, s] = pulls(a.aside) && !pulls(a.item) ? [L, 1] : [R, -1], k = a.pulled * soar; // stretched out ahead
    arm[0] = mix(arm[0]!, -Math.PI + 0.16, k); arm[2] = mix(arm[2]!, s * 0.10, k);
  }
  // one hand does something, perhaps with the help of the other
  const [busy, idle, k] = a.usesLeft ? [L, R, -1] : [R, L, 1], put = (arm: number[], x: number, y: number, z: number) => { arm[0] = x; arm[1] = y; arm[2] = z; };
  if (a.draw >= 0 && (a.usesLeft ? a.aside : a.item) === 'shield') put(busy, -1.30 + a.headPitch * 0.6 - lean, 0.30 * k, 0.05 * k);
  else if (a.draw >= 0) { const up = -Math.PI / 2 + a.headPitch - lean; put(busy, up, a.headYaw + 0.06 * k, 0); put(idle, up + 0.10, a.headYaw - (0.62 - 0.22 * a.draw) * k, 0); }
  else if (a.eat >= 0) put(busy, -1.42 + 0.10 * Math.abs(Math.sin(a.eat * 26)) - lean * 0.5, 0.52 * k, 0.1 * k);
  if (pets > 0.01) { const t = a.time * 7, far = -1.42 + Math.min(1.1, Math.max(-0.4, a.headPitch)) * 0.8 - lean * 0.7; put(busy, mix(busy[0]!, far + 0.17 * Math.sin(t), pets), mix(busy[1]!, (0.20 + 0.10 * Math.cos(t)) * k, pets), mix(busy[2]!, 0.04 * k, pets)); }
  if (a.greet > 0.01) { R[0] = mix(R[0]!, -0.12, a.greet); R[2] = mix(R[2]!, -2.62 + 0.30 * Math.sin(a.time * 9.5), a.greet); }
  const strikes = a.swingsLeft ? L : R;
  put(strikes, strikes[0]! - (s1 * 1.25 + s2 * 0.45 - (a.headPitch * 0.5) * s1), strikes[1]! + s1 * 0.28 * blow, strikes[2]! + s2 * -0.22 * blow);
  set(ARM_R, R[0]!, R[1]!, R[2]!);
  set(ARM_L, L[0]!, L[1]!, L[2]!);
  hang(a, set, ease, lean, legR, legL, run, p);
  unfold(a, set, ease, run, p);
}

/** Wings hang down the back like a cloak that is split in the middle. When they open, they become a fan, with its first rib out to the side and its last one along the leg. */
function unfold(a: Act, set: Set, ease: Ease, run: number, p: number) {
  const o = a.open, fall = Math.min(1, Math.max(0, -a.air) * 1.3), fast = Math.min(1, Math.max(0, a.speed - 0.7)), idle = Math.sin(a.time * 1.3 + 0.6), gust = Math.sin(a.time * 23) * 0.012 * (0.4 + fast) * o;
  const first = mix(0.25 + 0.32 * a.sneak + 0.20 * fall + 0.03 * run, 1.76 - 0.30 * fast, o), last = mix(-0.16 + 0.10 * a.sneak + 0.10 * fall, 0.30, o), step = (first - last) / (RIBS - 1);
  const back = mix(0.15 + 0.34 * run * a.pace + 0.22 * a.sneak + 0.40 * fall + 0.75 * a.sit + 0.015 * idle + 0.035 * Math.sin(p * 2) * a.pace, 0.30, Math.min(1, o * 1.4));
  ease.web = step;
  for (const [bone, s] of [[FAN, -1], [FAN + WING, 1]] as const) {
    set(bone, back + 0.02 * s * Math.sin(p) * a.pace, s * (a.flex * o + gust), s * first + a.sway * 0.12 * (1 - o));
    for (let i = 1; i < RIBS; i++) { const bend = s * (mix(-0.10, 0.075, o) + (i % 2 ? 1 : -1) * mix(0.26, 0.15, o) + gust * 1.6 * Math.sin(a.time * 9 - i)); set(bone + i * 2 - 1, 0, bend, (-s * step) / 2); set(bone + i * 2, 0, bend, -s * step); }
  }
}

/** Long hair, skirts and cloaks: they hang down from whatever they are tied to, trail behind whoever runs, and fly up when somebody falls. */
function hang(a: Act, set: Set, ease: Ease, lean: number, legR: number, legL: number, run: number, p: number) {
  const fall = Math.min(1, Math.max(0, -a.air) * 1.3), hop = Math.sin(p * 2) * a.pace, side = Math.sin(p) * a.pace, idle = Math.sin(a.time * 1.3 + 0.6), afloat = a.swim * Math.sin(a.time * 2.1) * 0.10;
  // hair lies on the back when the head or the trunk is bent forward, and hangs free when the head is thrown back. Whoever flies has the wind from ahead, which presses it down again
  const soar = a.tipped * (1 - a.crawl), rest = Math.max(lean * 0.95, a.headPitch * 0.75, 0), blown = mix(0.50 * run + 1.15 * fall + 0.05 * idle + 0.13 * hop, -0.12 + 0.05 * Math.sin(a.time * 11) + 0.03 * Math.sin(a.time * 17.3), soar) + 0.35 * Math.abs(a.sway) + afloat;
  set(TAIL, rest - a.headPitch + blown, 0, a.sway * 1.1 + 0.10 * side + 0.03 * idle);
  for (const [bone, s] of [[PLAIT_R, -1], [PLAIT_L, 1]] as const) set(bone, -a.headPitch * 0.9 + 0.10 * run + 0.9 * fall - s * a.sway * 0.8 + 0.11 * Math.sin(p * 2 + s) * a.pace + 0.03 * idle, 0, s * (0.06 + 0.35 * fall + 0.10 * run) + 0.06 * side);
  // the front of a skirt goes along with the leg that pushes against it, and its back with the other one; on a horse it lies over the back of the animal
  const sits = a.sit, puff = 0.42 * fall * (1 - sits), room = 0.02, down = lean * (a.swim + a.fly) * 0.92;
  ease.aside = Math.tan(puff * 0.8 + 0.52 * sits * a.astride);
  for (const [i, bone, r, l] of [[0, SKIRT, legR, legL], [1, FLAP_R, legR, legR], [2, FLAP_L, legL, legL]] as const) {
    const front = mix(Math.min(down, Math.min(r, l) + room) - puff, r, sits), back = mix(Math.max(down, Math.max(r, l) - room) + puff + 0.10 * run * a.pace, mix(r, 0.55, a.astride), sits);
    ease.along[i] = Math.tan((back - front) / 2);
    set(bone, (front + back) / 2 - lean, 0, a.sway * 0.10 + 0.012 * idle);
  }
  // a cloak lies on the back, and lifts off with the wind of whoever is fast
  const wind = Math.min(1.25, 0.62 * Math.min(1.4, a.speed / 0.28) * (1 - sits) + 1.1 * fall + sits * a.astride * (0.25 + 0.45 * a.crouch)), beat = Math.sin(a.time * (2 + 7 * wind));
  set(CLOAK, 0.05 + wind * 0.72 + 0.04 * hop + 0.012 * idle + afloat, 0, a.sway * 0.30 + 0.02 * side);
  set(TRAIN, 0.02 + wind * 0.38 + (0.03 + 0.10 * wind) * beat + 0.45 * sits * a.astride + afloat, 0, a.sway * 0.25);
}

// ------------------------------------------------------------------ drawing

const root = new THREE.Matrix4(), mtx = new THREE.Matrix4(), t = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), s = new THREE.Vector3(), UPRIGHT = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)), DOWN = new THREE.Matrix4().makeRotationX(Math.PI);

/** Seconds between two chances to blink, and for how long the eyes stay closed. */
const BLINK = 2.7, SHUT = 0.13;
/** Metres from which on buttons and buckles are left out. */
const FINE = 22;
const eyelids = (time: number, seed: number) => { const t = time / BLINK + seed * 7, n = Math.floor(t), r = Math.abs(Math.sin(n * 12.9898 + seed * 78.2) * 43758.5453) % 1, at = (t - n) * BLINK - r * 1.8; return r > 0.25 && ((at > 0 && at < SHUT) || (r > 0.8 && at > 0.28 && at < 0.28 + SHUT)); };
let count = 0;

/** The player as others would see them; in the first person only the shadow shows. */
export class Wanderer {
  /** Where a torch burns in the right hand and in the left one, in the world, and how large. */
  readonly flames = [new THREE.Vector4(), new THREE.Vector4()] as const;
  /** The right hand and the left one, in the world. */
  readonly hand = new THREE.Vector3();
  readonly left = new THREE.Vector3();
  /** The top of the left shoulder, and where the body points: 0 = towards +z. */
  readonly shoulder = new THREE.Vector3();
  heading = 0;
  private readonly bones = Array.from({ length: BONES }, () => new THREE.Matrix4());
  private readonly wardrobe = new Map<string, Outfit>();
  private worn: Outfit;
  private act: Act | null = null;
  private bow: ItemBox[] = bowBoxes(0);
  private bowAt = 0;
  private wears: Look;
  /** Sets the coats of different people apart, and makes them blink at different times. */
  private readonly seed = (0.31 + count++ * 0.38196601125) % 1;
  private readonly ease: Ease = { along: [0, 0, 0], aside: 0, web: 0 };
  constructor(look: Look = AVATARS[1]!.look) { this.wears = { ...look }; this.worn = this.dress(''); }

  get look(): Look { return this.wears; }
  /** Changes how they look. */
  set look(l: Look) {
    if (same(l, this.wears)) return;
    this.wears = { ...l };
    this.wardrobe.clear();
  }
  private dress(key: string): Outfit {
    let o = this.wardrobe.get(key);
    if (!o) this.wardrobe.set(key, (o = dressed(key.split(',').map((k) => k || null), this.wears)));
    return (this.worn = o);
  }

  /** Feet at x, y, z, facing `yaw` (0 = towards +z), fallen over by `fall` radians, and perhaps `on` the back of an animal or in a chair that `rocks`. */
  pose(x: number, y: number, z: number, yaw: number, fall: number, act: Act, on: Perch | null = null, rocks: THREE.Matrix4 | null = null) {
    this.act = act;
    root.makeRotationY(yaw);
    if (on) root.premultiply(t.makeRotationFromEuler(e.set(on.tip * 0.5, on.heading, on.roll * 0.8, 'YXZ')).multiply(mtx.makeRotationY(-on.heading))).multiply(t.makeTranslation(0, -SADDLE, 0)); // the hips go along with it, the trunk makes up for half of its tilt
    root.setPosition(on ? v.set(x + on.x, y + on.y + SADDLE, z + on.z).add(s.setFromMatrixPosition(root)) : v.set(x, y, z));
    if (act.tipped > 0.001) root.multiply(t.makeTranslation(0, mix(CHEST, mix(HOVERS, CRAWLS, act.crawl), act.tipped), 0)).multiply(t.makeRotationFromEuler(e.set(act.tip * act.tipped, -act.bank * act.tipped, 0, 'XYZ'))).multiply(t.makeTranslation(0, -CHEST, 0));
    if (fall) root.multiply(t.makeRotationZ(fall));
    if (rocks) root.premultiply(rocks);
    poseBones(frameOf(this.wears).bones, root, this.bones, (set) => stance(act, set, this.ease, this.worn.skirted));
    this.hand.setFromMatrixPosition(this.bones[HAND]!);
    this.left.setFromMatrixPosition(this.bones[HAND_L]!);
    this.shoulder.set(0.36, 0.02, 0).applyMatrix4(mtx.copy(this.bones[HIPS]!).setPosition(0, 0, 0)).add(v.setFromMatrixPosition(this.bones[ARM_L]!)).add(s.set(-0.36, 0, 0).applyMatrix4(mtx));
    this.heading = yaw;
  }

  /** The numbers of the bones in the picture, see movers.ts. */
  private parts(movers: Movers) { return movers.of(this, this.bones, this.worn.used, 1.8); }

  draw(fur: FurRenderer, gear: readonly (string | null)[], light: PartLight, hurt: number, hidden: boolean) {
    const { pieces, from } = this.dress(gear.map((k) => k ?? '').join()), unseen = hidden && !fur.mirrored, far = unseen || this.hand.distanceToSquared(fur.eye) > FINE * FINE, no = unseen ? null : this.parts(fur.movers), shut = !!this.act && (this.act.shut ?? eyelids(this.act.time, this.seed));
    for (let i = 0; i < (far ? from : pieces.length); i++) {
      const p = pieces[i]!;
      if (p.tag !== 'lid' || (shut && !far)) fur.add(place(p, this.bones), p.tag === 'hem' ? giveWay(p, this.ease.along[p.bone - SKIRT]!, this.ease.aside) : p.tag === 'web' ? spanned(p, this.ease.web) : p.skin, light, (this.seed + i * 0.13715) % 1, hurt, 1, 1, hidden, i >= from, no?.[p.bone]);
    }
  }

  /** What the hands hold. */
  carry(boxes: BoxRenderer, fur: FurRenderer, light: PartLight, hidden: boolean) {
    const a = this.act;
    for (const f of this.flames) f.w = 0;
    const pets = (a?.pets ?? 0) > 0.4;
    if (a?.item && !(pets && !a.usesLeft)) this.bear(a, a.item, false, boxes, fur, light, hidden);
    if (a?.aside && !(pets && a.usesLeft)) this.bear(a, a.aside, true, boxes, fur, light, hidden);
  }
  /** One of them. The left hand holds everything the way a mirror would show the right one. */
  private bear(a: Act, key: string, left: boolean, boxes: BoxRenderer, fur: FurRenderer, light: PartLight, hidden: boolean) {
    const m = itemModel(key), hand = this.bones[left ? HAND_L : HAND]!, part = hidden && !boxes.mirrored ? 0 : this.parts(boxes.movers)[left ? ARM_L : ARM_R]!, look = { hidden, flash: (left ? a.runedLeft : a.runed) ? -1 : 0, part }, side = left ? -1 : 1, uses = !!a.usesLeft === left;
    const at = (x: number, y: number, z: number, rx: number, ry: number, rz: number, k: number) => t.compose(v.set(x * side, y, z), q.setFromEuler(e.set(rx, ry * side, rz * side, 'XYZ')), s.set(k, k, k));
    if (key === 'bow') {
      const d = uses ? Math.max(0, a.draw) : 0, k = 0.78;
      if (Math.abs(this.bowAt - d) > 0.02) { this.bowAt = d; this.bow = bowBoxes(d); }
      mtx.multiplyMatrices(hand, UPRIGHT).multiply(at(0, 0, 0, 0, 0, 0, k)).multiply(t.makeTranslation(-0.5, -0.5, -0.5));
      boxes.add(mtx, this.bow, light, look);
      if (uses && a.draw >= 0) { mtx.multiplyMatrices(hand, t.makeTranslation(0, ((2.7 + 6 * d) / 16) * k, 0)).multiply(DOWN).multiply(at(0, 0, 0, 0, 0, 0, 0.72)).multiply(t.makeTranslation(-0.5, 0, -0.5)); boxes.add(mtx, ARROW, light, look); }
      return;
    }
    mtx.copy(hand);
    if (pulls(key)) mtx.multiply(at(0, 0.005, 0.01, 1.22 + 1.75 * a.pulled * a.tipped, (-Math.PI / 2) * side, 0, key === HARPOON ? 0.80 : 0.62)).multiply(t.makeTranslation(-0.5, -0.115, -0.5)); // points to where it pulls
    else if (m.pose === 'tool') mtx.multiply(at(0, 0.005, 0.01, 1.22, (-Math.PI / 2) * side, 0, 0.80)).multiply(t.makeTranslation(-0.5, -0.115, -0.5)); // blades point forward in both
    else if (key === 'shield') mtx.multiply(uses && a.draw >= 0 ? at(0.02, -0.05, 0.10, Math.PI / 2, 0, 0, 0.72) : at(-0.07, 0.04, 0.02, 0.26, -Math.PI / 2, 0, 0.72)).multiply(t.makeTranslation(-0.5, -0.5, -0.35)); // held up in front, or hanging outside the arm
    else if (m.pose === 'block') mtx.multiply(at(0, -0.035, 0.175, 0.28, 0.6, 0, 0.27)).multiply(t.makeTranslation(-0.5, -0.5, -0.5));
    else if (m.pose === 'lamp') mtx.multiply(at(0, 0.02, 0.145, 1.0, 0.4, 0, 0.42)).multiply(t.makeTranslation(-0.5, -0.36, -0.5));
    else if (m.pose === 'plant') mtx.multiply(at(0, 0.01, 0.065, key in GLOW ? 1.10 : 0.85, 0, 0, 0.62)).multiply(t.makeTranslation(-0.5, -0.22, -0.5));
    else mtx.multiply(at(0, -0.02, 0.135, 0.3, 0.9, 0, 0.36)).multiply(t.makeTranslation(-0.5, -0.5, -0.5));
    boxes.add(mtx, m.boxes, light, look);
    if (key === 'torch') { v.set(0.5, 0.66, 0.5).applyMatrix4(mtx); this.flames[left ? 1 : 0].set(v.x, v.y, v.z, 0.17 * mtx.getMaxScaleOnAxis()); }
    const cover = COVER[key];
    if (cover) { const k = mtx.getMaxScaleOnAxis(); mtx.multiply(t.makeTranslation(0.5, 0.985, 0.5)).scale(s.set(1 / k, 1 / k, 1 / k)); fur.add(mtx, shrink(cover, k), light, 0.4, 0, 1, 1, hidden, false, part); }
  }
}
const ARROW = arrowBoxes();
