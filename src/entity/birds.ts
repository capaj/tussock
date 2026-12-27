import * as THREE from 'three';
import type { FurRenderer, PartLight, Skin } from '../render/fur.ts';
import { Sheet, type Card, type Wings } from '../render/wings.ts';
import { bare, both, Builder, coat, eye, place, poseBones, usedBones, type Bone, type Piece, type Set, type V3 } from './body.ts';

/** How something small that flies holds itself in this frame. */
export interface Pose {
  time: number;
  seed: number;
  /** 0 folded .. 1 spread wings. */
  open: number;
  /** Phase of the wing beat in turns, and how far the wings swing. */
  beat: number;
  lift: number;
  /** 0 on its feet .. 1 in the air. */
  fly: number;
  /** 0..1 brakes before it lands: upright, tail spread, feet first. */
  flare: number;
  headYaw: number;
  headPitch: number;
  /** 0..1 beak on the ground, or under water. */
  peck: number;
  /** 0..1 open beak. */
  gape: number;
  /** Metres walked, and 0..1 how fast. */
  stride: number;
  gait: number;
  /** On the water. */
  swim: boolean;
}
export const calm = (): Pose => ({ time: 0, seed: 0, open: 0, beat: 0, lift: 0, fly: 0, flare: 0, headYaw: 0, headPitch: 0, peck: 0, gape: 0, stride: 0, gait: 0, swim: false });

interface Leaf { bone: number; side: 1 | -1; at: V3; tilt?: V3; card: Card; part: 'arm' | 'hand' | 'tail' | 'wing' | 'hind' }
/** Something small with wings. Its feet are at the origin and it looks towards +z. */
export interface Critter {
  bones: Bone[];
  pieces: Piece[];
  /** Those from here on are too small to be seen from afar. */
  fine: number;
  leaves: Leaf[];
  /** The bones that carry something, found out when it is drawn for the first time. */
  used?: readonly number[];
  pose: (m: Pose, set: Set, form: Form) => void;
  /** Metres from the middle to the end of the spread wings, and how high the middle is above the feet. */
  reach: number;
  tall: number;
  /** Colours of the feathers it loses. */
  tones?: V3[];
}
/** What the pose says about the sheets: how far the ends bend up, and how far hand and tail are spread. */
interface Form { bend: number; hand: number; tail: number; wing: number; hind: number }

const BLACK: V3 = [0.012, 0.011, 0.012], WHITE: V3 = [0.86, 0.84, 0.78];
const mul = (c: V3, k: number): V3 => [c[0] * k, c[1] * k, c[2] * k];

// ------------------------------------------------------------------ birds

/** The build and the colours of a bird. Lengths in metres. */
interface Fowl {
  /** Half extents. */
  body: V3;
  head: V3;
  /** Length of legs and feet. */
  leg: number;
  foot: number;
  /** Where the legs are along the body, towards the head. */
  stand?: number;
  /** Length, width and height of the beak; a hooked one bends down at the end. */
  beak: V3;
  hook?: number;
  /** Length and width; how far it leans while standing and in flight, and how far it is folded back in flight. */
  neck?: { long: number; wide: number; up: number; fly: number; fold?: number };
  /** Length of arm and hand, and how deep the wing is. */
  wing: V3;
  quills?: number;
  point?: number;
  notch?: number;
  /** Length, half width, feathers, shape and angle of the tail. */
  tail: [number, number, number, number, number];
  /** How upright it sits. */
  upright: number;
  plume?: number;
  back: V3;
  belly: V3;
  breast?: V3;
  crown?: V3;
  face?: V3;
  throat?: V3;
  /** Flight feathers, small feathers, markings. */
  quill: V3;
  cover: V3;
  spot: V3;
  look?: number;
  tailMark?: number;
  tailTone?: V3;
  bill: V3;
  feet: V3;
  iris?: V3;
  /** Both eyes look ahead. */
  owl?: boolean;
  more?: (b: Builder, at: { body: number; head: number; tail: number }, o: Fowl) => void;
  /** Its wings hang in a shallow V when it soars. */
  vee?: number;
  /** How far the ends of the folded wings are lifted from the line of the body. */
  lift?: number;
  /** 0..1 how far the tail is spread in flight. */
  fan?: number;
  /** The tail stands upright like a sail, always spread this far. */
  sail?: number;
  /** Feathers per 0.1 m. */
  dense?: number;
}

function bird(o: Fowl): Critter {
  const b = new Builder(), [w, h, l] = o.body, fur = o.plume ?? Math.min(0.022, w * 0.26), dense = o.dense ?? Math.max(230, 28 / Math.max(w, 0.03)), n = o.neck, z0 = (o.stand ?? -0.05) * l;
  const root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, o.leg + h * 0.85, z0), base = n ? b.bone(body, 0, h * 0.35, l * 0.78 - z0) : body, bend = n ? b.bone(base, 0, n.long * 0.5, 0) : body, head = n ? b.bone(bend, 0, n.long * 0.5, 0) : b.bone(body, 0, h * 0.72, l * 0.66 - z0), jaw = b.bone(head, 0, -o.beak[2] * 0.4, o.head[2]);
  const hips = [1, -1].map((s) => b.bone(body, s * w * 0.55, -h * 0.55, 0)), feet = hips.map((i) => b.bone(i, 0, -o.leg - h * 0.30, 0)), tail = b.bone(body, 0, h * 0.36, -l * 0.86 - z0);
  const roll = [1, -1].map((s) => b.bone(body, s * (w * 0.86 + fur * 0.5), h * 0.30, l * 0.46 - z0)), arms = roll.map((i) => b.bone(i, 0, 0, 0)), hands = arms.map((i, k) => b.bone(i, (k ? -1 : 1) * o.wing[0], 0, 0));
  const soft: Partial<Skin> = { density: dense, clump: 0.62, comb: [0, -0.35, -0.95], round: Math.min(w, h, l) * 0.62 }, lay = (half: V3, c: V3, p: Partial<Skin> = {}, len = fur): Skin => coat(half, len, mul(c, 0.42), c, { ...soft, round: Math.min(...half) * 0.62, ...p });
  // body: a dark back over a pale belly, the breast as a bib in front of both
  b.put(body, 0, 0, -z0, lay([w, h, l], o.back, { pattern: 1, second: o.belly }));
  if (o.breast) b.put(body, 0, -h * 0.20, l * 0.42 - z0, lay([w * 0.93, h * 0.84, l * 0.60], o.breast, { comb: [0, -0.7, -0.6] }));
  b.put(body, 0, h * 0.12, -l * 0.88 - z0, lay([w * 0.62, h * 0.60, l * 0.30], o.back, { pattern: 1, second: o.belly }));
  hips.forEach((i) => b.put(i, 0, 0, 0, lay([w * 0.30, h * 0.42, l * 0.24], o.belly, { comb: [0, -0.9, -0.2] })));
  if (n) {
    const skin = o.breast ?? o.throat ?? o.crown ?? o.back;
    b.put(base, 0, n.long * 0.24, 0, lay([n.wide * 1.12, n.long * 0.30, n.wide * 1.15], skin, { comb: [0, -0.95, -0.1] })).put(bend, 0, n.long * 0.24, 0, lay([n.wide * 0.94, n.long * 0.32, n.wide * 0.98], o.crown ?? skin, { comb: [0, -0.95, -0.1] }));
  } else b.put(body, 0, h * 0.62, l * 0.52 - z0, lay([w * 0.72, h * 0.52, l * 0.36], o.breast && !o.crown ? o.back : (o.crown ?? o.back), { pattern: o.breast ? 1 : 0, second: o.throat ?? o.breast ?? o.back, comb: [0, -0.8, -0.5] }));
  // head: crown, face, throat
  const [hw, hh, hl] = o.head;
  b.put(head, 0, hh * 0.35, 0, lay(o.head, o.crown ?? o.back, o.owl ? {} : { pattern: o.face || o.throat ? 1 : 0, second: o.throat ?? o.face ?? o.back }));
  if (o.face && !o.owl) b.add(both((s) => ({ bone: head, at: [s * hw * 0.30, hh * 0.12, hl * 0.16], skin: lay([hw * 0.76, hh * 0.52, hl * 0.86], o.face!, {}, fur * 0.7) })));
  b.fine(() => {
    const [bl, bw, bt] = o.beak, k = o.hook ? 0.72 : 1, up = hh * 0.16;
    b.put(head, 0, up + bt * 0.35, hl + (bl * k) / 2, bare([bw / 2, bt * 0.42, (bl * k) / 2 + hl * 0.12], o.bill, { rough: 0.5, round: Math.min(bw, bt) * 0.2 }));
    if (o.hook) b.put(head, 0, up - bt * 0.05 - o.hook * 0.5, hl + bl * 0.80, bare([bw * 0.36, bt * 0.30 + o.hook * 0.5, bl * 0.18], mul(o.bill, 0.7), { rough: 0.45, round: bw * 0.12 }), [0.35, 0, 0]);
    else b.put(head, 0, up + bt * 0.22, hl + bl * 0.95, bare([bw * 0.30, bt * 0.24, bl * 0.16], mul(o.bill, 0.75), { rough: 0.5, round: bw * 0.1 }));
    b.put(jaw, 0, up - bt * 0.02, bl * 0.40, bare([bw * 0.42, bt * 0.20, bl * 0.42], mul(o.bill, 0.85), { rough: 0.5, round: bt * 0.08 }));
    const e = Math.max(0.0085, hh * (o.owl ? 0.36 : 0.225));
    if (o.owl) {
      b.add(both((s) => ({ bone: head, at: [s * hw * 0.46, hh * 0.40, hl * 0.80], skin: lay([hw * 0.44, hh * 0.62, hl * 0.26], o.face ?? o.back, { comb: [s * 0.5, 0.2, 0.2] }, fur * 0.8) })));
      b.add(both((s) => ({ bone: head, at: [s * hw * 0.46, hh * 0.44, hl * 1.06 + fur * 0.5 - e * 0.45], skin: bare([e, e, e], o.iris ?? [0.75, 0.42, 0.03], { rough: 0.10, round: e }) })));
      b.add(both((s) => ({ bone: head, at: [s * hw * 0.46, hh * 0.44, hl * 1.06 + fur * 0.5 + e * 0.03], skin: bare([e * 0.62, e * 0.62, e * 0.62], [0.004, 0.004, 0.004], { rough: 0.04, round: e * 0.62 }) })));
    } else {
      if (o.iris) b.add(both((s) => ({ bone: head, at: [s * (hw + fur * 0.35 - e * 0.62), hh * 0.52, hl * 0.36], skin: bare([e * 1.4, e * 1.4, e * 1.4], o.iris!, { rough: 0.3, round: e * 1.4 }) })));
      b.add(both((s) => ({ bone: head, at: [s * (hw + fur * 0.35), hh * 0.52, hl * 0.36], skin: { ...eye(e), half: [e * 0.72, e, e], round: e * 0.9 } })));
    }
    if (!o.sail) b.put(tail, 0, -0.0015, -o.tail[0] * 0.44, bare([o.tail[1] * 0.42, 0.0016 + o.tail[0] * 0.009, o.tail[0] * 0.40], mul(o.tailTone ?? o.quill, 0.9), { rough: 0.7, round: 0.0015 })); // closed feathers lie on each other
    o.more?.(b, { body, head, tail }, o);
    const t = Math.min(0.0125, Math.max(0.0042, o.leg * 0.055)), f = o.foot;
    feet.forEach((i, k) => {
      b.put(hips[k]!, 0, -o.leg * 0.5 - h * 0.28, 0, bare([t, o.leg * 0.5 + h * 0.06, t], o.feet, { rough: 0.55 }));
      b.put(i, 0, t * 0.6, f * 0.28, bare([t * 0.62, t * 0.62, f * 0.50], o.feet, { rough: 0.55 })).put(i, 0, t * 0.6, -f * 0.30, bare([t * 0.60, t * 0.60, f * 0.22], o.feet, { rough: 0.55 }));
      for (const s of [1, -1]) b.put(i, s * f * 0.24, t * 0.6, f * 0.22, bare([t * 0.60, t * 0.60, f * 0.40], o.feet, { rough: 0.55 }), [0, s * 0.52, 0]);
    });
  });
  // wings: two sheets of feathers each, and the muscle in front that they grow from
  const [inner, outer, deep] = o.wing, look = o.look ?? 0, count = o.quills ?? 8, sheet = (kind: number, span: number, chord: number, num: number): Card => ({ sheet: kind, span, chord, n: num, a: o.quill, b: o.cover, c: o.spot, look, point: o.point ?? 0.4, notch: o.notch ?? 0 });
  const arm = sheet(Sheet.Arm, inner, deep, Math.max(5, Math.round(count * 0.9))), hand = sheet(Sheet.Hand, outer, deep * 0.98, count), leaves: Leaf[] = [];
  ([1, -1] as const).forEach((s, k) => {
    leaves.push({ bone: arms[k]!, side: s, at: [0, 0.002, 0], card: arm, part: 'arm' }, { bone: hands[k]!, side: s, at: [0, 0, 0], card: hand, part: 'hand' });
    b.pieces.splice(k, 0, { bone: arms[k]!, at: [s * inner * 0.46, 0, deep * 0.10], skin: lay([inner * 0.50, Math.max(0.005, deep * 0.055), deep * 0.13], o.cover, { comb: [s * 0.2, 0, -0.9] }, fur * 0.7) });
  });
  const [tl, tw, tn, ts] = o.tail;
  leaves.push({ bone: tail, side: 1, at: [0, 0, 0], tilt: [0, Math.PI / 2, 0], part: 'tail', card: { sheet: Sheet.Tail, span: tl, chord: tw, n: tn, a: o.tailTone ?? o.quill, b: o.back, c: o.spot, look: o.tailMark ?? 0, point: ts, notch: 0 } });
  return {
    bones: b.bones, pieces: b.pieces, fine: b.from + 2, leaves, reach: inner + outer + w, tall: o.leg + h, tones: [o.back, o.breast ?? o.belly, o.belly, o.cover, o.quill],
    pose: (m, set, form) => {
      const stand = 1 - m.fly, a = m.beat * 6.2831853, up = Math.sin(a), down = Math.cos(a), bow = m.peck * (m.swim ? 1.15 : n ? 0.42 : 0.62), breathe = Math.sin(m.time * 2.1 + m.seed * 6) * 0.012 * stand;
      const nose = -o.upright * stand * (1 - m.peck) * (m.swim ? 0.1 : 1) - m.flare * 0.95 * m.fly - 0.06 * m.fly + bow, waddle = m.gait * Math.sin(m.stride * 6.2831853 * (0.16 / Math.max(o.leg, 0.03)));
      set(body, nose + breathe, 0, waddle * 0.05, 0, (m.swim ? -o.leg - h * 0.42 : 0) - m.peck * o.leg * (m.swim ? -0.4 : 0.22) + -up * m.lift * m.open * 0.10 * h, m.swim ? h * bow * 0.5 : 0);
      if (n) { // a neck stands up like an S and reaches out in flight
        const bobbing = m.gait * Math.sin(m.stride * 6.2831853 * (0.32 / Math.max(o.leg, 0.03))) * 0.13, lean = (n.up * 0.6 + bobbing) * stand + n.fly * m.fly - nose, reach_ = m.peck * (m.swim ? 0.9 : 1.75);
        set(base, lean + reach_ * 0.75, m.headYaw * 0.25, 0); set(bend, -n.up * 1.1 * stand * (1 - m.peck) + reach_ * 0.35 - (n.fold ?? 0) * m.fly, m.headYaw * 0.25, 0);
        set(head, (n.up * 0.5 * stand) * (1 - m.peck) - (n.fly - (n.fold ?? 0)) * m.fly + m.headPitch - reach_ * 0.35 + m.peck * 0.5 - bobbing, m.headYaw * 0.6, 0);
      } else set(head, -nose * 0.92 + m.headPitch + m.peck * (m.swim ? 0.2 : 1.05) - 0.10 * m.fly * (1 - m.flare), m.headYaw, 0, 0, 0, m.gait * Math.max(0, Math.sin(m.stride * 6.2831853 * (0.32 / Math.max(o.leg, 0.03)))) * hl * 0.35);
      set(jaw, m.gape * 0.62, 0, 0);
      const swing = m.stride * 6.2831853 * (0.16 / Math.max(o.leg, 0.03));
      hips.forEach((i, k) => {
        const s = Math.sin(swing + k * Math.PI) * 0.62 * m.gait, tuck = m.fly * (1 - m.flare);
        set(i, -nose * (1 - tuck) + s * stand + tuck * (o.leg > h * 1.4 ? 1.45 : 1.15) - m.flare * 0.75 * m.fly, 0, 0, 0, tuck * h * (o.leg > h * 1.4 ? 0.1 : 0.35), 0);
        set(feet[k]!, -s * stand + tuck * 0.9 + m.flare * 0.3 * m.fly, 0, 0);
      });
      // folded wings lie along the flanks with their front edge down, the hands under the arms
      const f = 1 - m.open, shut = f * f * (3 - 2 * f), rest = (o.vee ?? 0.10) * m.open, brake = m.flare * m.fly;
      const stroke = m.lift * (0.92 * up + 0.10), whip = m.lift * 0.78 * Math.sin(a - 0.95), flex = m.lift * Math.max(0, down) * 0.55;
      for (const [k, s] of [1, -1].entries()) {
        set(roll[k]!, (o.lift ?? 0) * shut, 0, s * 0.16 * shut, s * (w * 0.14 + fur * 0.42) * shut, -h * 0.34 * shut, 0);
        set(arms[k]!, shut * 1.5708 - brake * 0.55 + m.lift * down * 0.12, s * (shut * 1.5208 + flex * 0.30 - brake * 0.25), s * (stroke + rest + brake * 0.25) * m.open);
        set(hands[k]!, 0, s * (flex * 0.95 + shut * 0.035), s * (whip - m.lift * 0.10 - rest * 0.4) * m.open, -s * inner * 0.52 * shut, -0.0035 * shut, -deep * 0.02 * shut);
      }
      form.bend = m.open * (0.10 - m.lift * down * 0.30) * (1 - brake * 0.4); form.hand = m.open; form.tail = Math.max(0.05 * stand, m.fly * ((o.fan ?? 0.30) * (1 - m.flare) + m.flare), m.open * (o.notch ?? 0) * 0.85 * (1 - Math.min(1, m.lift)), o.sail ?? 0);
      set(tail, o.tail[4] * stand - nose * 0.30 * m.fly + brake * 0.45 + Math.sin(m.time * 1.3 + m.seed * 20) ** 8 * 0.18 * stand - (m.gape > 0 ? 0.10 * m.gape : 0), 0, o.sail ? 1.5708 : 0);
    },
  };
}

const song = (o: Partial<Fowl> & Pick<Fowl, 'back' | 'belly' | 'quill' | 'cover' | 'spot' | 'bill' | 'feet'>, k = 1): Critter => {
  const f: Fowl = { body: [0.043, 0.045, 0.066], head: [0.035, 0.033, 0.036], leg: 0.040, foot: 0.036, beak: [0.030, 0.014, 0.014], wing: [0.080, 0.128, 0.082], quills: 8, point: 0.35, tail: [0.108, 0.018, 7, 0, -0.10], upright: 0.52, plume: 0.013, ...o };
  const z = (v: number[]) => v.map((q) => q * k);
  return bird({ ...f, body: z(f.body) as V3, head: z(f.head) as V3, leg: f.leg * k, foot: f.foot * k, beak: z(f.beak) as V3, hook: f.hook && f.hook * k, wing: z(f.wing) as V3, tail: [f.tail[0] * k, f.tail[1] * k, f.tail[2], f.tail[3], f.tail[4]], plume: f.plume! * Math.min(1.5, k) });
};
const LEG: V3 = [0.20, 0.10, 0.06], DARKBILL: V3 = [0.030, 0.026, 0.026];

export const BIRDS = {
  robin: () => song({ back: [0.175, 0.125, 0.062], belly: [0.74, 0.70, 0.62], breast: [0.70, 0.175, 0.022], face: [0.70, 0.185, 0.026], throat: [0.70, 0.175, 0.022], quill: [0.115, 0.082, 0.045], cover: [0.165, 0.120, 0.062], spot: [0.26, 0.18, 0.09], bill: DARKBILL, feet: LEG }),
  tit: () => song({ back: [0.17, 0.235, 0.085], belly: [0.84, 0.66, 0.075], breast: [0.86, 0.68, 0.07], crown: [0.045, 0.165, 0.56], face: [0.86, 0.87, 0.84], throat: [0.030, 0.035, 0.075], quill: [0.055, 0.125, 0.30], cover: [0.065, 0.18, 0.46], spot: [0.86, 0.88, 0.86], look: 1, bill: [0.045, 0.045, 0.055], feet: [0.11, 0.14, 0.20], beak: [0.018, 0.013, 0.013], tail: [0.095, 0.017, 7, -0.06, -0.10],
    more: (b, at) => { b.add(both((s) => ({ bone: at.head, at: [s * 0.0335, 0.020, 0.004], skin: coat([0.006, 0.0045, 0.032], 0.006, [0.010, 0.016, 0.05], [0.020, 0.040, 0.13], { density: 520 }) }))); } }, 0.92),
  finch: () => song({ back: [0.235, 0.115, 0.055], belly: [0.62, 0.42, 0.33], breast: [0.60, 0.265, 0.155], face: [0.58, 0.245, 0.135], crown: [0.155, 0.205, 0.285], throat: [0.60, 0.265, 0.155], quill: [0.045, 0.038, 0.034], cover: [0.075, 0.075, 0.085], spot: [0.88, 0.87, 0.82], look: 1, tailTone: [0.035, 0.032, 0.034], tailMark: 7, bill: [0.20, 0.22, 0.27], feet: LEG, beak: [0.026, 0.018, 0.018], tail: [0.118, 0.019, 7, -0.12, -0.08], upright: 0.46 }),
  sparrow: () => song({ back: [0.27, 0.155, 0.072], belly: [0.52, 0.47, 0.40], breast: [0.50, 0.45, 0.38], crown: [0.24, 0.115, 0.055], face: [0.66, 0.63, 0.56], throat: [0.022, 0.018, 0.016], quill: [0.115, 0.076, 0.045], cover: [0.29, 0.155, 0.070], spot: [0.72, 0.66, 0.54], look: 1, bill: [0.040, 0.034, 0.032], feet: LEG, beak: [0.024, 0.019, 0.019], upright: 0.40 }),
  blackbird: () => song({ back: [0.016, 0.014, 0.014], belly: [0.020, 0.017, 0.016], quill: [0.019, 0.016, 0.015], cover: [0.018, 0.015, 0.015], spot: [0.05, 0.042, 0.038], bill: [0.88, 0.40, 0.022], iris: [0.88, 0.45, 0.03], feet: [0.055, 0.040, 0.034], beak: [0.036, 0.012, 0.013], tail: [0.130, 0.020, 8, 0.05, 0.06], upright: 0.32, leg: 0.046, foot: 0.040 }, 1.42),
  thrush: () => song({ back: [0.155, 0.098, 0.054], belly: [0.60, 0.52, 0.41], breast: [0.42, 0.29, 0.16], quill: [0.105, 0.068, 0.040], cover: [0.140, 0.090, 0.050], spot: [0.32, 0.22, 0.13], bill: [0.22, 0.14, 0.05], feet: [0.12, 0.08, 0.06], beak: [0.034, 0.012, 0.013], tail: [0.130, 0.020, 8, 0.05, 0.06], upright: 0.34, leg: 0.046, foot: 0.040 }, 1.36),
  crossbill: () => song({ back: [0.34, 0.052, 0.026], belly: [0.55, 0.105, 0.045], breast: [0.62, 0.095, 0.038], crown: [0.62, 0.085, 0.032], face: [0.52, 0.085, 0.035], quill: [0.050, 0.030, 0.024], cover: [0.115, 0.044, 0.030], spot: [0.24, 0.10, 0.06], bill: [0.050, 0.042, 0.038], feet: [0.10, 0.070, 0.055], beak: [0.028, 0.018, 0.020], hook: 0.007, upright: 0.42, tail: [0.092, 0.018, 7, -0.16, -0.06] }, 1.12),
  bunting: () => song({ back: [0.62, 0.55, 0.45], belly: WHITE, breast: [0.88, 0.85, 0.78], crown: [0.80, 0.66, 0.46], face: [0.86, 0.78, 0.64], throat: WHITE, quill: [0.030, 0.026, 0.024], cover: [0.84, 0.82, 0.76], spot: [0.84, 0.82, 0.76], look: 5, tailTone: [0.036, 0.030, 0.028], tailMark: 7, bill: [0.62, 0.36, 0.08], feet: [0.026, 0.022, 0.022], beak: [0.022, 0.016, 0.016], upright: 0.36 }, 1.06),
  kingfisher: () => song({ back: [0.014, 0.33, 0.52], belly: [0.74, 0.25, 0.045], breast: [0.76, 0.255, 0.04], crown: [0.018, 0.21, 0.37], face: [0.72, 0.24, 0.05], throat: [0.86, 0.82, 0.74], quill: [0.018, 0.115, 0.22], cover: [0.016, 0.21, 0.38], spot: [0.05, 0.46, 0.62], bill: [0.022, 0.022, 0.026], feet: [0.70, 0.14, 0.04], beak: [0.080, 0.013, 0.015], head: [0.040, 0.038, 0.044], leg: 0.026, wing: [0.075, 0.110, 0.080], tail: [0.055, 0.017, 6, 0, 0], tailTone: [0.012, 0.19, 0.46], upright: 0.78 }, 1.12),
  woodpecker: () => song({ back: [0.018, 0.016, 0.017], belly: [0.72, 0.66, 0.56], breast: [0.74, 0.68, 0.58], crown: [0.55, 0.030, 0.020], face: [0.82, 0.79, 0.72], throat: [0.80, 0.76, 0.68], quill: [0.022, 0.019, 0.020], cover: [0.020, 0.018, 0.019], spot: [0.84, 0.82, 0.76], look: 2, tailTone: [0.020, 0.018, 0.018], bill: [0.055, 0.052, 0.055], feet: [0.055, 0.050, 0.050], beak: [0.044, 0.013, 0.014], tail: [0.098, 0.017, 6, 0.42, 0.22], upright: 0.35, leg: 0.026,
    more: (b, at) => { b.put(at.body, 0, -0.034, -0.052, coat([0.030, 0.020, 0.030], 0.012, [0.25, 0.012, 0.010], [0.62, 0.032, 0.020], { density: 420, comb: [0, -0.4, -0.9] })); } }, 1.34),
  swallow: () => song({ body: [0.036, 0.036, 0.066], head: [0.032, 0.029, 0.033], leg: 0.018, foot: 0.022, beak: [0.013, 0.013, 0.007], wing: [0.070, 0.215, 0.066], quills: 9, point: 1, tail: [0.165, 0.017, 6, -0.95, 0], upright: 0.55, back: [0.020, 0.040, 0.135], belly: [0.82, 0.74, 0.64], breast: [0.80, 0.72, 0.62], crown: [0.018, 0.036, 0.125], throat: [0.42, 0.075, 0.028], face: [0.030, 0.045, 0.12], quill: [0.020, 0.022, 0.034], cover: [0.018, 0.034, 0.105], spot: [0.05, 0.07, 0.14], bill: BLACK, feet: BLACK, vee: 0.02, fan: 0.62 }),
  crow: () => bird({ body: [0.090, 0.092, 0.150], head: [0.062, 0.060, 0.072], leg: 0.105, foot: 0.082, beak: [0.085, 0.028, 0.034], hook: 0.006, wing: [0.200, 0.330, 0.190], quills: 9, point: 0.25, notch: 0.75, tail: [0.215, 0.036, 9, 0.12, 0.04], upright: 0.30, plume: 0.020, back: [0.014, 0.014, 0.019], belly: [0.013, 0.013, 0.016], quill: [0.014, 0.014, 0.019], cover: [0.016, 0.017, 0.026], spot: [0.030, 0.034, 0.055], bill: [0.016, 0.015, 0.016], feet: [0.016, 0.015, 0.016] }),
  magpie: () => bird({ body: [0.074, 0.076, 0.122], head: [0.053, 0.051, 0.060], leg: 0.086, foot: 0.066, beak: [0.062, 0.022, 0.026], hook: 0.004, wing: [0.150, 0.210, 0.155], quills: 9, point: 0.1, tail: [0.345, 0.030, 9, 0.62, 0.02], upright: 0.36, plume: 0.017, back: [0.014, 0.014, 0.018], belly: WHITE, breast: [0.014, 0.014, 0.018], crown: [0.014, 0.014, 0.019], throat: [0.014, 0.014, 0.018], quill: [0.016, 0.040, 0.115], cover: [0.016, 0.034, 0.080], spot: [0.84, 0.83, 0.79], look: 5, tailTone: [0.012, 0.038, 0.037], bill: BLACK, feet: BLACK,
    more: (b, at) => { b.add(both((s) => ({ bone: at.body, at: [s * 0.050, 0.045, 0.020], skin: coat([0.030, 0.030, 0.070], 0.014, [0.42, 0.41, 0.38], WHITE, { density: 300, comb: [0, -0.3, -0.9] }) }))); } }),
  gull: () => bird({ body: [0.096, 0.094, 0.170], head: [0.062, 0.058, 0.074], leg: 0.100, foot: 0.078, beak: [0.078, 0.022, 0.028], hook: 0.007, wing: [0.265, 0.430, 0.170], quills: 10, point: 0.92, tail: [0.150, 0.044, 9, 0, 0.02], upright: 0.16, plume: 0.017, back: [0.40, 0.44, 0.48], belly: [0.88, 0.87, 0.84], breast: [0.88, 0.87, 0.84], crown: [0.88, 0.87, 0.84], throat: [0.88, 0.87, 0.84], quill: [0.55, 0.58, 0.61], cover: [0.40, 0.44, 0.48], spot: [0.020, 0.020, 0.022], look: 3, tailTone: [0.86, 0.85, 0.82], tailMark: 0, bill: [0.86, 0.52, 0.045], iris: [0.80, 0.66, 0.20], feet: [0.72, 0.36, 0.30], vee: 0.16,
    more: (b, at) => { b.put(at.head, 0, 0.002, 0.140, bare([0.0100, 0.0075, 0.0085], [0.62, 0.05, 0.03], { rough: 0.3 })); } }),
  heron: () => bird({ body: [0.110, 0.115, 0.215], head: [0.044, 0.042, 0.076], leg: 0.440, foot: 0.115, stand: -0.10, beak: [0.165, 0.024, 0.030], neck: { long: 0.44, wide: 0.034, up: 0.75, fly: 1.95, fold: 2.65 }, wing: [0.360, 0.500, 0.300], quills: 10, point: 0.12, notch: 0.45, tail: [0.150, 0.048, 9, 0, 0.0], upright: 0.42, plume: 0.022, back: [0.105, 0.130, 0.170], belly: [0.42, 0.44, 0.45], breast: [0.52, 0.53, 0.52], crown: [0.80, 0.80, 0.77], throat: [0.82, 0.82, 0.79], quill: [0.032, 0.036, 0.046], cover: [0.125, 0.155, 0.200], spot: [0.12, 0.14, 0.17], tailTone: [0.11, 0.135, 0.17], bill: [0.78, 0.46, 0.06], iris: [0.82, 0.62, 0.06], feet: [0.30, 0.24, 0.12],
    more: (b, at) => { b.add(both((s) => ({ bone: at.head, at: [s * 0.030, 0.036, -0.030], tilt: [0.25, s * -0.12, 0], skin: coat([0.010, 0.010, 0.070], 0.012, BLACK, [0.028, 0.030, 0.040], { density: 300, comb: [0, -0.2, -1] }) }))); b.put(at.head, 0, 0.010, -0.150, coat([0.006, 0.005, 0.065], 0.010, BLACK, [0.028, 0.030, 0.040], { density: 300, comb: [0, -0.3, -1] }), [0.35, 0, 0]); b.put(at.body, 0, -0.080, 0.200, coat([0.034, 0.075, 0.030], 0.055, [0.50, 0.50, 0.49], [0.84, 0.84, 0.82], { density: 210, clump: 0.95, comb: [0, -1.1, 0.2] })); } }),
  hawk: () => bird({ body: [0.098, 0.106, 0.155], head: [0.063, 0.060, 0.070], leg: 0.075, foot: 0.086, beak: [0.040, 0.026, 0.032], hook: 0.016, wing: [0.300, 0.440, 0.260], quills: 9, point: 0.05, notch: 0.95, tail: [0.225, 0.052, 11, 0, 0.30], lift: 0.22, upright: 0.62, plume: 0.022, back: [0.125, 0.070, 0.036], belly: [0.58, 0.46, 0.32], breast: [0.215, 0.125, 0.068], crown: [0.150, 0.088, 0.048], quill: [0.215, 0.150, 0.095], cover: [0.130, 0.074, 0.040], spot: [0.060, 0.036, 0.022], look: 2, tailTone: [0.33, 0.20, 0.115], tailMark: 2, bill: [0.040, 0.038, 0.042], iris: [0.62, 0.36, 0.05], feet: [0.78, 0.56, 0.08], vee: 0.28 }),
  vulture: () => bird({ body: [0.120, 0.126, 0.185], head: [0.054, 0.052, 0.064], leg: 0.095, foot: 0.100, beak: [0.055, 0.028, 0.036], hook: 0.022, wing: [0.380, 0.540, 0.330], quills: 9, point: 0, notch: 1, tail: [0.215, 0.060, 10, 0.1, 0.24], lift: 0.20, upright: 0.52, plume: 0.028, back: [0.034, 0.024, 0.019], belly: [0.044, 0.032, 0.026], breast: [0.050, 0.036, 0.028], crown: [0.46, 0.085, 0.060], face: [0.48, 0.095, 0.065], throat: [0.42, 0.075, 0.055], quill: [0.150, 0.120, 0.100], cover: [0.038, 0.027, 0.021], spot: [0.085, 0.065, 0.052], bill: [0.72, 0.62, 0.46], feet: [0.52, 0.32, 0.24], vee: 0.36 }),
  owl: () => bird({ body: [0.098, 0.116, 0.118], head: [0.092, 0.074, 0.072], leg: 0.050, foot: 0.064, beak: [0.030, 0.020, 0.034], hook: 0.014, wing: [0.230, 0.330, 0.230], quills: 9, point: 0, notch: 0.35, tail: [0.150, 0.048, 9, 0, 0.42], lift: 0.30, upright: 0.76, plume: 0.026, back: [0.170, 0.100, 0.052], belly: [0.56, 0.44, 0.31], breast: [0.44, 0.31, 0.19], crown: [0.180, 0.108, 0.058], face: [0.52, 0.40, 0.27], quill: [0.165, 0.100, 0.055], cover: [0.185, 0.112, 0.062], spot: [0.50, 0.38, 0.25], look: 2, tailMark: 2, bill: [0.45, 0.38, 0.22], iris: [0.72, 0.36, 0.02], feet: [0.42, 0.34, 0.24], owl: true,
    more: (b, at) => { b.add(both((s) => ({ bone: at.head, at: [s * 0.062, 0.112, 0.010], tilt: [0.1, 0, s * -0.35], skin: coat([0.013, 0.026, 0.010], 0.016, [0.08, 0.045, 0.024], [0.22, 0.13, 0.07], { density: 260, comb: [0, 0.8, 0] }) }))); } }),
  snowowl: () => bird({ body: [0.104, 0.122, 0.124], head: [0.090, 0.072, 0.072], leg: 0.052, foot: 0.070, beak: [0.028, 0.019, 0.032], hook: 0.013, wing: [0.260, 0.380, 0.240], quills: 9, point: 0.1, notch: 0.35, tail: [0.150, 0.050, 9, 0, 0.42], lift: 0.30, upright: 0.74, plume: 0.030, back: [0.82, 0.81, 0.77], belly: [0.88, 0.87, 0.84], breast: [0.87, 0.86, 0.82], crown: [0.86, 0.85, 0.81], face: [0.90, 0.89, 0.86], quill: [0.84, 0.83, 0.80], cover: [0.86, 0.85, 0.82], spot: [0.25, 0.22, 0.19], look: 2, tailMark: 0, bill: [0.045, 0.040, 0.040], iris: [0.86, 0.60, 0.04], feet: [0.84, 0.82, 0.77], owl: true }),
  drake: () => bird(duck({ back: [0.36, 0.33, 0.29], belly: [0.60, 0.58, 0.54], breast: [0.160, 0.062, 0.030], crown: [0.010, 0.105, 0.052], throat: [0.012, 0.115, 0.058], bill: [0.70, 0.56, 0.08], more: (b, at) => { b.put(at.head, 0, -0.030, -0.006, coat([0.041, 0.0085, 0.041], 0.008, [0.5, 0.5, 0.48], WHITE, { density: 320 })); b.put(at.body, 0, 0.040, -0.200, coat([0.022, 0.016, 0.022], 0.016, BLACK, BLACK, { density: 240, comb: [0, 0.6, -0.4] }), [0.7, 0, 0]); } })),
  duck: () => bird(duck({ back: [0.250, 0.165, 0.090], belly: [0.46, 0.345, 0.215], breast: [0.335, 0.215, 0.115], crown: [0.180, 0.115, 0.062], throat: [0.50, 0.385, 0.25], bill: [0.55, 0.26, 0.055] })),
  goose: () => bird({ body: [0.130, 0.132, 0.245], head: [0.056, 0.052, 0.074], leg: 0.110, foot: 0.105, stand: 0.0, beak: [0.074, 0.040, 0.042], neck: { long: 0.30, wide: 0.046, up: 0.42, fly: 1.45 }, wing: [0.340, 0.500, 0.250], quills: 10, point: 0.45, notch: 0.35, tail: [0.150, 0.058, 11, 0, 0.0], upright: 0.12, plume: 0.022, back: [0.200, 0.158, 0.122], belly: [0.62, 0.57, 0.50], breast: [0.33, 0.27, 0.215], crown: [0.160, 0.122, 0.094], throat: [0.170, 0.130, 0.100], quill: [0.050, 0.043, 0.040], cover: [0.255, 0.225, 0.200], spot: [0.45, 0.40, 0.35], tailTone: [0.080, 0.065, 0.055], tailMark: 6, bill: [0.80, 0.35, 0.11], feet: [0.78, 0.36, 0.13] }),
  duckling: () => bird({ body: [0.044, 0.046, 0.058], head: [0.038, 0.036, 0.040], leg: 0.032, foot: 0.036, beak: [0.030, 0.020, 0.012], wing: [0.022, 0.022, 0.026], quills: 5, tail: [0.022, 0.010, 5, 0, -0.4], upright: 0.14, plume: 0.020, back: [0.24, 0.155, 0.040], belly: [0.90, 0.60, 0.070], breast: [0.90, 0.60, 0.070], crown: [0.22, 0.140, 0.036], face: [0.90, 0.61, 0.080], throat: [0.92, 0.64, 0.10], quill: [0.30, 0.21, 0.07], cover: [0.30, 0.21, 0.07], spot: [0.5, 0.4, 0.15], bill: [0.10, 0.085, 0.080], feet: [0.12, 0.10, 0.09] }),
  hen: () => bird(hen({ back: [0.80, 0.77, 0.70], belly: WHITE, breast: [0.86, 0.83, 0.76], crown: [0.84, 0.81, 0.74], quill: [0.80, 0.77, 0.70], cover: [0.84, 0.81, 0.74], spot: [0.60, 0.56, 0.48], tailTone: [0.82, 0.79, 0.72] })),
  russethen: () => bird(hen({ back: [0.300, 0.105, 0.030], belly: [0.42, 0.185, 0.065], breast: [0.375, 0.145, 0.045], crown: [0.42, 0.170, 0.050], quill: [0.230, 0.080, 0.026], cover: [0.320, 0.115, 0.034], spot: [0.42, 0.20, 0.075], tailTone: [0.060, 0.034, 0.022] })),
  greyhen: () => bird(hen({ back: [0.150, 0.150, 0.158], belly: [0.33, 0.33, 0.33], breast: [0.215, 0.215, 0.222], crown: [0.60, 0.59, 0.56], quill: [0.085, 0.085, 0.092], cover: [0.160, 0.160, 0.168], spot: [0.60, 0.59, 0.56], look: 2, tailMark: 2, tailTone: [0.085, 0.085, 0.092] })),
  cock: () => bird(hen({ body: [0.125, 0.132, 0.190], neck: { long: 0.205, wide: 0.060, up: 0.10, fly: 0.85 }, leg: 0.135, foot: 0.100, tail: [0.250, 0.060, 11, 0.40, 0.95], sail: 1, dense: 300, back: [0.360, 0.080, 0.018], belly: [0.020, 0.018, 0.018], breast: [0.024, 0.021, 0.022], crown: [0.66, 0.270, 0.040], throat: [0.62, 0.240, 0.035], quill: [0.180, 0.055, 0.016], cover: [0.340, 0.070, 0.016], spot: [0.010, 0.038, 0.030], look: 6, tailTone: [0.009, 0.030, 0.023], upright: 0.26, more: (b, at) => { comb(b, at.head, 1.7); // a cape of long golden feathers, and sickles that arch over the tail
    b.put(at.body, 0, 0.075, 0.060, coat([0.098, 0.064, 0.090], 0.050, [0.30, 0.085, 0.012], [0.74, 0.330, 0.050], { density: 230, clump: 0.9, comb: [0, -0.7, -1.0] })); b.put(at.body, 0, 0.070, -0.140, coat([0.092, 0.052, 0.062], 0.052, [0.26, 0.070, 0.012], [0.64, 0.220, 0.032], { density: 230, clump: 0.9, comb: [0, -1.1, -0.7] }));
    // the bone of the tail lies on its side: its x points up
    for (const [side, long, out] of [[1, 1, 0.5], [-1, 0.94, 0.5], [1, 0.72, 1.1], [-1, 0.68, 1.1]] as const) for (let i = 0, u = 0, z = -0.03; i < 8; i++) { const t = (i + 0.5) / 8, a = 0.62 - 2.55 * t, d = (0.46 * long) / 8; u += Math.sin(a) * d * 0.5; z -= Math.cos(a) * d * 0.5; b.put(at.tail, u, side * (0.012 + 0.030 * out * t), z, bare([0.018 * (1 - 0.55 * t * t), 0.0030, d * 0.62], [0.010, 0.036, 0.028], { rough: 0.30, round: 0.0028 }), [0, -a, 0]); u += Math.sin(a) * d * 0.5; z -= Math.cos(a) * d * 0.5; } } })),
  chick: () => bird({ body: [0.050, 0.052, 0.058], head: [0.041, 0.040, 0.041], leg: 0.036, foot: 0.036, beak: [0.018, 0.013, 0.013], wing: [0.026, 0.024, 0.030], quills: 5, tail: [0.022, 0.010, 5, 0, -0.5], upright: 0.16, plume: 0.022, back: [0.95, 0.50, 0.07], belly: [0.98, 0.64, 0.17], breast: [0.98, 0.58, 0.10], crown: [0.96, 0.51, 0.07], face: [0.98, 0.56, 0.09], throat: [0.98, 0.62, 0.14], quill: [0.86, 0.47, 0.09], cover: [0.93, 0.50, 0.08], spot: [0.96, 0.64, 0.24], bill: [0.74, 0.36, 0.07], feet: [0.74, 0.38, 0.09] }),
} satisfies Record<string, () => Critter>;
export type BirdKey = keyof typeof BIRDS;
/** The red comb on top and the lappets under the beak. */
function comb(b: Builder, head: number, k = 1) {
  const red: V3 = [0.60, 0.020, 0.018], skin = (half: V3) => bare(half, red, { rough: 0.62, round: Math.min(...half) * 0.9 });
  for (const [z, h, tip] of [[0.040, 0.012, -0.25], [0.018, 0.018, 0], [-0.006, 0.020, 0.2], [-0.030, 0.015, 0.5]] as const) b.put(head, 0, 0.058 + h * k * 0.5, z * (0.8 + 0.2 * k), skin([0.0062, h * k, 0.0105 * (0.7 + 0.3 * k)]), [-tip, 0, 0]);
  b.put(head, 0, 0.058, 0.004, skin([0.0072, 0.009, 0.046]));
  b.add(both((s) => ({ bone: head, at: [s * 0.017, -0.034 - 0.012 * k, 0.050], tilt: [0.1, 0, s * 0.10], skin: skin([0.0058, 0.016 * k, 0.0125 * (0.6 + 0.4 * k)]) }))).add(both((s) => ({ bone: head, at: [s * 0.0535, 0.012, 0.026], skin: skin([0.0055, 0.019, 0.020]) })));
}
function hen(o: Partial<Fowl>): Fowl {
  return { body: [0.118, 0.122, 0.172], head: [0.050, 0.048, 0.052], leg: 0.105, foot: 0.088, stand: 0.02, beak: [0.038, 0.022, 0.024], neck: { long: 0.150, wide: 0.054, up: 0.16, fly: 0.85 }, wing: [0.165, 0.150, 0.165], quills: 8, point: 0, tail: [0.165, 0.052, 9, 0.18, 0.72], sail: 0.75, dense: 330, upright: 0.10, plume: 0.021, bill: [0.62, 0.38, 0.12], iris: [0.62, 0.22, 0.03], feet: [0.68, 0.42, 0.12], back: [0, 0, 0], belly: [0, 0, 0], quill: [0, 0, 0], cover: [0, 0, 0], spot: [0, 0, 0], more: (b, at) => comb(b, at.head), ...o };
}
function duck(o: Partial<Fowl>): Fowl {
  return { body: [0.104, 0.094, 0.182], head: [0.050, 0.050, 0.060], leg: 0.062, foot: 0.080, stand: -0.05, beak: [0.074, 0.046, 0.022], neck: { long: 0.110, wide: 0.044, up: 0.20, fly: 1.35 }, wing: [0.190, 0.290, 0.150], quills: 9, point: 0.6, tail: [0.095, 0.044, 9, 0.25, -0.18], upright: 0.16, plume: 0.018, quill: [0.155, 0.120, 0.090], cover: [0.215, 0.170, 0.130], spot: [0.030, 0.085, 0.42], look: 4, tailTone: [0.56, 0.52, 0.46], feet: [0.80, 0.30, 0.045], back: [0, 0, 0], belly: [0, 0, 0], bill: [0, 0, 0], ...o };
}

// ------------------------------------------------------------------ insects

const clear = (sheet: number, span: number, chord: number, skin: V3 = [0.55, 0.50, 0.42], vein: V3 = [0.040, 0.028, 0.018]): Card => ({ sheet, span, chord, n: 0, a: skin, b: vein, c: vein, look: 0, point: 0, notch: 0 });

interface Bumble { half: V3; fur: number; chest: V3[]; tail: V3[]; face: V3; wing: V3 }
/** Bees and bumblebees. Size 1 is about 0.2 m long. */
function bee(o: Bumble, wax = false, load = 1, stare?: V3): Critter {
  const b = new Builder(), [w, h, l] = o.half, fur = o.fur, root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, h * 1.5, 0), rear = b.bone(body, 0, 0, -l * 0.30), head = b.bone(body, 0, -h * 0.10, l * 0.42), wings = [1, -1].map((s) => b.bone(body, s * w * 0.55, h * 0.85, l * 0.10)), legs = [1, -1].flatMap((s) => [0.22, 0.05, -0.12].map((z) => b.bone(body, s * w * 0.60, -h * 0.75, l * z)));
  const hair = (half: V3, c: V3, len: number, comb: V3, d = 900): Skin => coat(half, len, mul(c, 0.40), c, { density: d, clump: 0.55, comb, round: Math.min(...half) * 0.72 });
  // chest: rings of fur one behind the other, front to back
  o.chest.forEach((c, i) => { const k = o.chest.length, z = l * (0.34 - (i + 0.5) * (0.52 / k)); b.put(body, 0, 0, z, hair([w * (0.86 + 0.14 * Math.sin(((i + 0.5) / k) * Math.PI)), h * (0.88 + 0.12 * Math.sin(((i + 0.5) / k) * Math.PI)), l * (0.30 / k)], c, fur, [0, 0.1, i ? -0.4 : 0.5])); });
  // belly: every ring a little smaller than the one before
  o.tail.forEach((c, i) => { const k = o.tail.length, q = i / Math.max(1, k - 1), s = 1.02 - 0.55 * q * q; b.put(rear, 0, -h * 0.10 * q, -l * (0.10 + 0.74 * ((i + 0.5) / k)), hair([w * s, h * s * 0.98, l * (0.44 / k)], c, wax ? fur * 0.45 : fur * (0.8 - 0.15 * q), [0, -0.15, -0.9])); });
  b.put(head, 0, 0, l * 0.12, hair([w * 0.66, h * 0.66, l * 0.13], o.face, fur * 0.6, [0, 0.1, 0.4]));
  b.fine(() => {
    b.add(both((s) => ({ bone: head, at: [s * (w * 0.60 + fur * 0.28), h * 0.12, l * 0.19], tilt: [0, s * 0.30, 0], skin: bare([w * 0.17, h * 0.44, l * 0.105], stare ?? [0.016, 0.011, 0.009], { rough: 0.10, round: w * 0.165 }) })));
    b.add(both((s) => ({ bone: head, at: [s * w * 0.24, h * 0.72, l * 0.33], tilt: [0.45, 0, s * -0.38], skin: bare([w * 0.028, h * 0.34, w * 0.028], BLACK, { rough: 0.5 }) })));
    b.add(both((s) => ({ bone: head, at: [s * w * 0.52, h * 0.98, l * 0.33 + h * 0.46], tilt: [0.35, s * 0.42, 0], skin: bare([w * 0.030, w * 0.030, h * 0.40], BLACK, { rough: 0.5 }) })));
    legs.forEach((i, k) => { const s = k < 3 ? 1 : -1, back = k % 3 === 2; b.put(i, s * w * 0.12, -h * 0.26, 0, bare([w * 0.075, h * 0.34, w * 0.075], [0.022, 0.016, 0.013], { rough: 0.5 }), [0, 0, s * 0.45]).put(i, s * w * 0.30, -h * 0.70, -l * 0.02, bare([w * 0.055, h * 0.28, w * 0.055], [0.022, 0.016, 0.013], { rough: 0.5 }), [0.2, 0, s * -0.10]); if (back) b.put(i, s * w * 0.20, -h * 0.42, -l * 0.02, hair([w * 0.13 * load, h * 0.24 * (0.6 + 0.4 * load), l * 0.055 * load], [0.85, 0.46, 0.05], fur * 0.35, [0, -0.4, -0.2])); });
    b.put(rear, 0, -h * 0.10, -l * 0.90, bare([w * 0.05, h * 0.05, l * 0.05], [0.010, 0.008, 0.008], { rough: 0.3 }));
  });
  const fore = clear(Sheet.Bee, o.wing[0], o.wing[2]), hind = clear(Sheet.Bee, o.wing[1], o.wing[2] * 0.72), leaves: Leaf[] = [];
  ([1, -1] as const).forEach((s, k) => { leaves.push({ bone: wings[k]!, side: s, at: [0, 0, 0], card: fore, part: 'wing' }, { bone: wings[k]!, side: s, at: [0, -0.002, -l * 0.10], tilt: [0, s * 0.42, 0], card: hind, part: 'hind' }); });
  return {
    bones: b.bones, pieces: b.pieces, fine: b.from, leaves, reach: o.wing[0] + w, tall: h * 1.5,
    pose: (m, set, form) => {
      const f = m.fly, busy = 1 - f, hum = Math.sin(m.time * 31 + m.seed * 9) * 0.02 * (1 - busy * 0.6), crawl = m.stride * 60;
      set(body, -0.16 * f + m.headPitch * 0.4 + m.peck * 0.30, 0, hum, 0, h * 0.10 * Math.sin(m.time * 5.3 + m.seed * 20) * f + hum * 0.02 - busy * h * 0.12, 0);
      set(rear, 0.30 * f - 0.12 * busy + Math.sin(m.time * 3.1 + m.seed * 11) * 0.05 + 0.10 * m.peck, 0, 0); set(head, 0.18 * f + m.peck * 0.45 + m.headPitch * 0.4, m.headYaw * 0.5, 0);
      wings.forEach((i, k) => set(i, 0, 0, 0)); void wings;
      legs.forEach((i, k) => { const s = k < 3 ? 1 : -1, z = k % 3; set(i, f * (0.55 + z * 0.22) + Math.sin(crawl + z * 2.1 + (s > 0 ? 0 : 3.14)) * 0.35 * m.gait, 0, s * (0.10 - 0.22 * f)); });
      form.bend = 0.04; form.wing = f;
    },
  };
}
const TAR: V3 = [0.026, 0.017, 0.012];
const HONEYBEE: Bumble = { half: [0.046, 0.043, 0.120], fur: 0.016, chest: [[0.62, 0.40, 0.14], [0.50, 0.30, 0.10]], tail: [[0.62, 0.30, 0.045], TAR, [0.74, 0.36, 0.045], TAR, [0.66, 0.32, 0.05], TAR], face: [0.34, 0.20, 0.08], wing: [0.125, 0.085, 0.052] };
export const BEES = {
  honeybee: () => bee(HONEYBEE, true, 0.7),
  /** On its way home with pollen. */
  ladenbee: () => bee(HONEYBEE, true, 2.1),
  /** Somebody was at its honey. */
  wrathbee: () => bee(HONEYBEE, true, 0.7, [0.62, 0.016, 0.010]),
  bufftail: () => bee({ half: [0.066, 0.062, 0.140], fur: 0.032, chest: [[0.85, 0.50, 0.045], TAR, TAR], tail: [TAR, [0.86, 0.52, 0.05], TAR, [0.82, 0.77, 0.66], [0.86, 0.82, 0.72]], face: [0.040, 0.028, 0.018], wing: [0.140, 0.095, 0.062] }),
  redtail: () => bee({ half: [0.064, 0.060, 0.134], fur: 0.031, chest: [[0.030, 0.021, 0.015], TAR, TAR], tail: [TAR, TAR, TAR, [0.74, 0.155, 0.020], [0.80, 0.19, 0.025]], face: [0.030, 0.020, 0.014], wing: [0.135, 0.092, 0.060] }),
  carder: () => bee({ half: [0.058, 0.055, 0.124], fur: 0.034, chest: [[0.66, 0.285, 0.060], [0.70, 0.31, 0.065], [0.60, 0.25, 0.055]], tail: [[0.40, 0.22, 0.09], [0.24, 0.135, 0.065], [0.50, 0.29, 0.12], [0.30, 0.17, 0.08], [0.54, 0.32, 0.14]], face: [0.30, 0.16, 0.06], wing: [0.128, 0.088, 0.058] }),
} satisfies Record<string, () => Critter>;

interface Flutter { sp: number; span: number; body: V3; hairs: V3; antennae?: 'comb'; }
function butterfly(o: Flutter): Critter {
  const b = new Builder(), s0 = o.span, root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, s0 * 0.16, 0), wings = [1, -1].map((s) => b.bone(body, s * s0 * 0.028, s0 * 0.045, 0)), t = s0 * 0.050;
  b.put(body, 0, 0, s0 * 0.02, coat([t * 0.92, t * 0.95, s0 * 0.145], s0 * 0.050, mul(o.hairs, 0.4), o.hairs, { density: 620, comb: [0, 0.1, -0.7], round: t * 0.7 }));
  b.put(body, 0, -t * 0.1, -s0 * 0.24, coat([t * 0.62, t * 0.62, s0 * 0.17], s0 * 0.022, mul(o.body, 0.4), o.body, { density: 620, comb: [0, 0, -0.9], round: t * 0.5 }));
  b.fine(() => {
    b.put(body, 0, t * 0.1, s0 * 0.20, coat([t * 0.66, t * 0.62, t * 0.6], s0 * 0.020, mul(o.hairs, 0.4), o.hairs, { density: 620, round: t * 0.4 }));
    b.add(both((s) => ({ bone: body, at: [s * t * 0.62, t * 0.18, s0 * 0.215], skin: bare([t * 0.26, t * 0.40, t * 0.40], [0.030, 0.018, 0.012], { rough: 0.18, round: t * 0.24 }) })));
    for (const s of [1, -1]) {
      if (o.antennae) for (let i = 0; i < 4; i++) b.put(body, s * t * (0.5 + i * 0.42), t * (0.9 + i * 0.5), s0 * (0.24 + i * 0.024), bare([t * 0.42 * (1 - i * 0.2), 0.0022, t * 0.10], o.body, { rough: 0.6 }), [0, s * 0.5, s * 0.5]);
      else b.put(body, s * t * 0.95, t * 1.35, s0 * 0.335, bare([0.0016, 0.0016, s0 * 0.135], BLACK, { rough: 0.5 }), [-0.42, s * 0.30, 0]).put(body, s * t * 1.75, t * 2.45, s0 * 0.460, bare([0.0036, 0.0036, s0 * 0.020], BLACK, { rough: 0.5 }), [-0.42, s * 0.30, 0]);
      for (const z of [0.09, 0.0, -0.08]) b.put(body, s * t * 1.1, -s0 * 0.095, s0 * z, bare([0.0016, s0 * 0.060, 0.0016], BLACK, { rough: 0.5 }), [z * 3, 0, s * 0.42]);
    }
  });
  const card = (sheet: number): Card => ({ sheet, span: s0 * (sheet === Sheet.Fore ? 1 : 0.94), chord: s0 * 0.92, n: 0, a: [1, 1, 1], b: [1, 1, 1], c: [1, 1, 1], look: o.sp, point: 0, notch: 0 }), leaves: Leaf[] = [];
  ([1, -1] as const).forEach((s, k) => { leaves.push({ bone: wings[k]!, side: s, at: [0, 0.0015, s0 * 0.05], card: card(Sheet.Fore), part: 'wing' }, { bone: wings[k]!, side: s, at: [0, -0.0015, -s0 * 0.02], card: card(Sheet.Hind), part: 'hind' }); });
  return {
    bones: b.bones, pieces: b.pieces, fine: b.from, leaves, reach: s0, tall: s0 * 0.16,
    pose: (m, set, form) => { // beats between almost closed above and a little below level
      const a = m.beat * 6.2831853, up = 0.5 + 0.5 * Math.sin(a), angle = m.fly > 0.5 ? -0.30 + 1.62 * up * m.lift + 0.35 * (1 - m.lift) : 1.46 - 1.40 * m.open;
      set(body, (m.fly > 0.5 ? -0.25 + 0.16 * Math.cos(a) * m.lift : 0) + m.headPitch * 0.3, 0, 0, 0, m.fly * s0 * 0.16 * Math.cos(a) * m.lift, 0);
      wings.forEach((i, k) => set(i, 0, (k ? -1 : 1) * (m.fly > 0.5 ? 0.10 * Math.cos(a) : 0.04), (k ? -1 : 1) * angle));
      form.bend = m.fly > 0.5 ? -0.22 * Math.cos(a) * m.lift : 0.02; form.wing = 1;
    },
  };
}
export const BUTTERFLIES = {
  brimstone: () => butterfly({ sp: 0, span: 0.150, body: [0.12, 0.11, 0.06], hairs: [0.72, 0.68, 0.36] }),
  white: () => butterfly({ sp: 1, span: 0.150, body: [0.10, 0.10, 0.10], hairs: [0.62, 0.62, 0.58] }),
  tortoiseshell: () => butterfly({ sp: 2, span: 0.138, body: [0.045, 0.030, 0.022], hairs: [0.30, 0.17, 0.07] }),
  peacock: () => butterfly({ sp: 3, span: 0.152, body: [0.030, 0.022, 0.020], hairs: [0.26, 0.12, 0.05] }),
  blue: () => butterfly({ sp: 4, span: 0.108, body: [0.09, 0.10, 0.16], hairs: [0.45, 0.55, 0.85] }),
  swallowtail: () => butterfly({ sp: 5, span: 0.185, body: [0.05, 0.042, 0.022], hairs: [0.55, 0.46, 0.16] }),
  milkweed: () => butterfly({ sp: 6, span: 0.178, body: [0.022, 0.019, 0.018], hairs: [0.05, 0.045, 0.045] }),
  moonmoth: () => butterfly({ sp: 7, span: 0.190, body: [0.72, 0.72, 0.64], hairs: [0.88, 0.88, 0.80], antennae: 'comb' }),
  moth: () => butterfly({ sp: 8, span: 0.120, body: [0.20, 0.145, 0.09], hairs: [0.36, 0.265, 0.17], antennae: 'comb' }),
} satisfies Record<string, () => Critter>;

function dragonfly(c: V3, dark: V3, chest: V3): Critter {
  const b = new Builder(), root = b.bone(-1, 0, 0, 0), body = b.bone(root, 0, 0.035, 0), rear = b.bone(body, 0, 0.004, -0.030), wings = [1, -1].map((s) => b.bone(body, s * 0.010, 0.019, 0.004)), sheen = { rough: 0.22 };
  b.put(body, 0, 0, 0.002, coat([0.0165, 0.0180, 0.030], 0.0045, mul(chest, 0.4), chest, { density: 700, round: 0.010 }));
  for (let i = 0; i < 8; i++) b.put(rear, 0, -0.0006 * i, -0.012 - i * 0.0228, bare([0.0074 - 0.00035 * i + (i > 5 ? 0.0014 : 0), 0.0072 - 0.00035 * i, 0.0112], i % 2 ? c : mul(c, 0.72), sheen)).put(rear, 0, 0.0005 - 0.0006 * i, -0.0228 - i * 0.0228, bare([0.0078 - 0.00035 * i, 0.0076 - 0.00035 * i, 0.0018], dark, sheen));
  b.fine(() => {
    b.put(body, 0, 0.001, 0.040, bare([0.0110, 0.0105, 0.0085], dark, sheen)); b.add(both((s) => ({ bone: body, at: [s * 0.0105, 0.0055, 0.0435], skin: bare([0.0100, 0.0112, 0.0102], [c[0] * 0.5 + 0.02, c[1] * 0.5 + 0.02, c[2] * 0.5 + 0.01], { rough: 0.07, round: 0.0085 }) })));
    for (const s of [1, -1]) for (const z of [0.022, 0.012, 0.002]) b.put(body, s * 0.011, -0.021, z, bare([0.0014, 0.0115, 0.0014], BLACK, { rough: 0.5 }), [-0.5, 0, s * 0.35]);
  });
  const fore = clear(Sheet.Dragon, 0.148, 0.036, [0.62, 0.62, 0.58], [0.030, 0.022, 0.016]), hind = clear(Sheet.Dragon, 0.140, 0.044, [0.62, 0.62, 0.58], [0.030, 0.022, 0.016]), leaves: Leaf[] = [];
  ([1, -1] as const).forEach((s, k) => { leaves.push({ bone: wings[k]!, side: s, at: [0, 0, 0.012], tilt: [0, s * -0.10, 0], card: fore, part: 'wing' }, { bone: wings[k]!, side: s, at: [0, 0, -0.014], tilt: [0, s * 0.10, 0], card: hind, part: 'hind' }); });
  return { bones: b.bones, pieces: b.pieces, fine: b.from, leaves, reach: 0.16, tall: 0.035, pose: (m, set, form) => { set(body, -0.05 * m.fly, 0, 0, 0, 0.004 * Math.sin(m.time * 6 + m.seed * 9) * m.fly, 0); set(rear, 0.04 + 0.05 * Math.sin(m.time * 2.3 + m.seed * 7), 0.05 * Math.sin(m.time * 1.7), 0); form.bend = 0.03; form.wing = m.fly; } };
}
export const DRAGONFLIES = {
  darter: () => dragonfly([0.62, 0.060, 0.022], [0.10, 0.018, 0.012], [0.34, 0.16, 0.06]),
  hawker: () => dragonfly([0.030, 0.24, 0.62], [0.014, 0.016, 0.020], [0.16, 0.30, 0.07]),
  emerald: () => dragonfly([0.030, 0.42, 0.20], [0.012, 0.040, 0.030], [0.05, 0.30, 0.16]),
} satisfies Record<string, () => Critter>;

export const CRITTERS = { ...BIRDS, ...BEES, ...BUTTERFLIES, ...DRAGONFLIES };
export type CritterKey = keyof typeof CRITTERS;
const built = new Map<CritterKey, Critter>();
export function critter(key: CritterKey): Critter { let c = built.get(key); if (!c) built.set(key, (c = CRITTERS[key]())); return c; }

// ------------------------------------------------------------------ drawing

const pool = Array.from({ length: 24 }, () => new THREE.Matrix4()), sheet = new THREE.Matrix4(), turn = new THREE.Matrix4(), euler = new THREE.Euler(), form: Form = { bend: 0, hand: 1, tail: 0, wing: 1, hind: 1 };
const MIRROR = new THREE.Matrix4().makeScale(-1, 1, 1);

/** Poses it and hands its parts to the renderers. `root` puts its feet into the world; `dist` is how far away the camera is. */
export function drawCritter(fur: FurRenderer, wings: Wings, k: Critter, m: Pose, root: THREE.Matrix4, light: PartLight, scale: number, dist: number, hurt: number, who: object) {
  poseBones(k.bones, root, pool, (set) => k.pose(m, set, form));
  const no = fur.movers.of(who, pool, (k.used ??= usedBones(k.pieces, k.leaves)), k.reach * scale * 2);
  const near = dist < k.reach * scale * 75 + 2, last = near ? k.pieces.length : k.fine;
  for (let i = 0; i < last; i++) { const p = k.pieces[i]!; fur.add(place(p, pool), p.skin, light, (m.seed + i * 0.137) % 1, hurt, 1, scale, false, !near || i >= k.fine, no[p.bone], who); }
  for (const q of k.leaves) {
    const { card } = q, glass = card.sheet >= Sheet.Bee;
    sheet.copy(pool[q.bone]!);
    if (q.at[0] || q.at[1] || q.at[2]) sheet.multiply(turn.makeTranslation(q.at[0], q.at[1], q.at[2]));
    if (q.tilt) sheet.multiply(turn.makeRotationFromEuler(euler.set(q.tilt[0], q.tilt[1], q.tilt[2], 'XYZ')));
    if (glass) { clearWing(wings, q, m, light); continue; }
    if (q.side < 0) sheet.multiply(MIRROR);
    wings.add(sheet, card, light, form.bend, q.part === 'tail' ? form.tail : form.hand, m.seed, 1, hurt, no[q.bone]);
  }
}
/** Wings that beat hundreds of times a second are a blur between two edges; at rest they lie over the back. */
function clearWing(wings: Wings, q: Leaf, m: Pose, light: PartLight) {
  const s = q.side, late = q.part === 'hind' ? 0.35 : 0, bee = q.card.sheet === Sheet.Bee, at = turn, put = (up: number, back: number, a: number) => { blur.copy(sheet).multiply(at.makeRotationFromEuler(euler.set(0, s * back, s * up, 'YXZ'))); if (s < 0) blur.multiply(MIRROR); wings.add(blur, q.card, light, form.bend, 1, m.seed, a); };
  if (m.fly < 0.5) { if (bee) put(0.10, 1.10 + late * 0.2, 1); else put(0.04 + 0.03 * Math.sin(m.time * 1.1 + m.seed * 9), 0, 1); return; }
  const n = 4, half = bee ? 1.05 : 0.62, mid = bee ? 0.35 : 0.12;
  for (let i = 0; i < n; i++) { const f = ((i + ((m.time * 61.8 + q.side * 0.31 + late) % 1)) / n) * Math.PI, c = Math.cos(f); put(mid + c * half, bee ? 0.15 - Math.sin(f) * 0.25 : 0, bee ? 0.42 : 0.46); }
}
const blur = new THREE.Matrix4();
