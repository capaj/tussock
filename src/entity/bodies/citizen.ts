import { CITIZEN_ROLES, type CitizenRole } from '../../game/citizen_trades.ts';
import type { Skin } from '../../render/fur.ts';
import { BLACK, BRASS, bare, both, breath, coat, felt, forged, tan, type Body, type V3 } from '../flesh.ts';
import { CLOTHS, EYES, SKINS, TINTS } from '../look.ts';
import { cloth, glow, kin, knit, lash, look, walk } from './kin.ts';

const by = <T extends { name: string }>(list: readonly T[], name: string): T => list.find((q) => q.name === name) ?? list[0]!;
const top = (name: string) => by(CLOTHS, name).rgb;

const GOLD_METAL: V3 = [2.3, 1.75, 0.35];
const STEEL: V3 = [1.45, 1.5, 1.62];

interface Style {
  skin: number;
  hair: string;
  eyes: string;
  tunic: V3;
  trim: V3;
  legs: V3;
  beard?: number;
  plait?: boolean;
}

/** 16 crisp modern town uniforms & outfits corresponding 1:1 with CITIZEN_ROLES (coat 0..15). */
const STYLES: readonly Style[] = [
  // 0: Police Officer — deep royal navy uniform & dark slacks
  { skin: 1, hair: 'Dark brown', eyes: 'Blue', tunic: [0.06, 0.13, 0.32], trim: [0.88, 0.72, 0.18], legs: [0.05, 0.08, 0.18] },
  // 1: McDonald's Chef — vibrant McDonald's red polo & golden trim
  { skin: 2, hair: 'Brown', eyes: 'Hazel', tunic: [0.68, 0.07, 0.05], trim: [0.95, 0.76, 0.06], legs: [0.10, 0.10, 0.12] },
  // 2: IKEA Salesman — iconic bright IKEA yellow polo & royal blue collar/jeans
  { skin: 0, hair: 'Blond', eyes: 'Blue', tunic: [0.88, 0.72, 0.06], trim: [0.06, 0.24, 0.64], legs: [0.09, 0.20, 0.42] },
  // 3: Pizza Chef — crisp snow-white double-breasted chef coat & pink/red trim
  { skin: 3, hair: 'Black', eyes: 'Brown', tunic: [0.86, 0.85, 0.82], trim: [0.82, 0.20, 0.42], legs: [0.14, 0.14, 0.16], beard: 0.08 },
  // 4: Bank Teller — sharp charcoal suit, crisp white collar & gold tie
  { skin: 4, hair: 'Black', eyes: 'Brown', tunic: [0.12, 0.13, 0.16], trim: [0.90, 0.89, 0.86], legs: [0.10, 0.11, 0.14] },
  // 5: Toy Store Clerk — cheerful royal blue & colorful toy-shop uniform
  { skin: 1, hair: 'Copper', eyes: 'Green', tunic: [0.10, 0.36, 0.78], trim: [0.92, 0.50, 0.10], legs: [0.14, 0.22, 0.38], plait: true },
  // 6: School Teacher — warm scholarly ochre-brown tweed & cream collar
  { skin: 2, hair: 'Silver', eyes: 'Grey', tunic: [0.42, 0.28, 0.16], trim: [0.86, 0.82, 0.70], legs: [0.22, 0.18, 0.15], beard: 0.12 },
  // 7: Gym Trainer — sleek jet-black tracksuit with electric cyan accent
  { skin: 5, hair: 'Black', eyes: 'Amber', tunic: [0.09, 0.10, 0.12], trim: [0.06, 0.72, 0.82], legs: [0.08, 0.09, 0.11] },
  // 8: Pirate Captain — bold crimson coat, gold trim & dark breeches
  { skin: 3, hair: 'Dark brown', eyes: 'Brown', tunic: [0.56, 0.08, 0.08], trim: [0.88, 0.68, 0.16], legs: [0.12, 0.09, 0.08], beard: 0.18 },
  // 9: Barn Rancher — red plaid shirt & blue denim overalls
  { skin: 1, hair: 'Auburn', eyes: 'Green', tunic: [0.60, 0.14, 0.10], trim: [0.84, 0.72, 0.42], legs: [0.11, 0.24, 0.48], beard: 0.09 },
  // 10: Cafe Barista — crisp cream shirt under forest-green barista apron
  { skin: 4, hair: 'Dark brown', eyes: 'Hazel', tunic: [0.84, 0.78, 0.68], trim: [0.08, 0.38, 0.18], legs: [0.16, 0.15, 0.14], plait: true },
  // 11: Tech Streamer — bright electric-cyan hoodie & dark joggers
  { skin: 0, hair: 'Honey', eyes: 'Blue', tunic: [0.07, 0.62, 0.72], trim: [0.82, 0.20, 0.72], legs: [0.11, 0.12, 0.15] },
  // 12: Lifeguard — bright crimson tee & white sun trim
  { skin: 2, hair: 'Blond', eyes: 'Blue', tunic: [0.74, 0.10, 0.08], trim: [0.92, 0.92, 0.90], legs: [0.68, 0.10, 0.08] },
  // 13: Castle Knight — steel-gray armored surcoat & royal crimson trim
  { skin: 1, hair: 'Black', eyes: 'Grey', tunic: [0.34, 0.36, 0.40], trim: [0.62, 0.08, 0.10], legs: [0.22, 0.24, 0.28], beard: 0.10 },
  // 14: Mansion Mystic — deep gothic violet tailcoat & gold trim
  { skin: 0, hair: 'White', eyes: 'Amber', tunic: [0.26, 0.10, 0.40], trim: [0.84, 0.66, 0.20], legs: [0.12, 0.08, 0.18], beard: 0.14 },
  // 15: Town Neighbor — friendly sky-blue jacket, cream tee & warm khakis
  { skin: 6, hair: 'Black', eyes: 'Brown', tunic: [0.18, 0.46, 0.74], trim: [0.90, 0.86, 0.76], legs: [0.46, 0.38, 0.26], plait: true },
];

/** Builds one Helix's Town NPC body with bespoke uniform, hat/headgear, and lively gestures. */
export function buildCitizen(n: number, schoolWarden = false): Body {
  const idx = n % CITIZEN_ROLES.length;
  const role: CitizenRole = CITIZEN_ROLES[idx]!;
  const who: Style = schoolWarden
    ? { skin: 1, hair: 'Dark brown', eyes: 'Grey', tunic: [0.16, 0.17, 0.22], trim: [0.92, 0.64, 0.10], legs: [0.10, 0.11, 0.14], beard: 0.10 }
    : STYLES[idx]!;
  const k = kin({ hip: 0.76, neck: 1.34, shoulder: [0.275, 0.475], arm: [0.26, 0.27], leg: [0.38, 0.38], stance: 0.110, jaw: [0, 0.045, 0.02] });
  const { b, body, head, jaw } = k;
  const plaits = who.plait ? [1, -1].map((s) => b.bone(head, s * 0.196, 0.140, -0.040)) : [];
  const sk = SKINS[who.skin]!;
  const hair = by(TINTS, who.hair);
  const eyes = by(EYES, who.eyes).rgb;
  const S = (h: V3, m = 1, o: Partial<Skin> = {}): Skin => bare(h, [sk[0] * m, sk[1] * m, sk[2] * m], { rough: 0.55, round: Math.min(...h) * 0.5, ...o });
  const suit = (h: V3, m = 1, o: Partial<Skin> = {}) => cloth(h, who.tunic[0] * m, who.tunic[1] * m, who.tunic[2] * m, o);
  const trim = (h: V3, m = 1, o: Partial<Skin> = {}) => cloth(h, who.trim[0] * m, who.trim[1] * m, who.trim[2] * m, o);
  const pants = (h: V3, m = 1) => cloth(h, who.legs[0] * m, who.legs[1] * m, who.legs[2] * m);
  const H = (h: V3, l: number, o: Partial<Skin> = {}) => coat(h, l, [...hair.root] as V3, [...hair.tip] as V3, { density: 230, clump: 0.7, comb: [0, -0.8, 0], ...o });

  // Trunk: shirt/uniform, collar & belt
  b.put(body, 0, 0.060, 0, pants([0.205, 0.085, 0.130]))
    .put(body, 0, 0.330, 0, suit([0.232, 0.225, 0.148], 1, { cut: [0.05, 0.02, 0] }))
    .put(body, 0, 0.535, 0, suit([0.196, 0.040, 0.124], 0.95))
    .put(body, 0, 0.115, 0, suit([0.238, 0.030, 0.154], 0.75))
    .put(body, 0, 0.572, 0.012, trim([0.105, 0.034, 0.098]));
  b.put(body, 0, 0.160, 0, tan([0.242, 0.022, 0.158], 0.55))
    .put(body, 0.012, 0.160, 0.160, forged([0.028, 0.026, 0.008], BRASS));

  // Friendly expressive face
  b.put(head, 0, 0.205, 0, S([0.196, 0.172, 0.186], 1, { round: 0.06 }))
    .put(head, 0, 0.172, 0.200, S([0.038, 0.042, 0.044], 1.04))
    .add(both((s) => ({ bone: head, at: [s * 0.120, 0.138, 0.172], skin: S([0.052, 0.040, 0.024], 1.05) })))
    .add(both((s) => ({ bone: head, at: [s * 0.206, 0.190, -0.012], skin: S([0.020, 0.046, 0.034], 0.94) })));
  b.add(both((s) => ({ bone: head, at: [s * 0.084, 0.226, 0.184], skin: bare([0.035, 0.026, 0.008], [0.85, 0.83, 0.78], { rough: 0.25 }) })))
    .add(both((s) => ({ bone: head, at: [s * 0.080, 0.226, 0.1905], skin: bare([0.0155, 0.0205, 0.004], [...eyes] as V3, { rough: 0.15 }), tag: 'eye' })))
    .add(both((s) => ({ bone: head, at: [s * 0.080, 0.226, 0.1938], skin: bare([0.007, 0.011, 0.002], BLACK, { rough: 0.08 }), tag: 'eye' })))
    .add(both((s) => ({ bone: head, at: [s * 0.084, 0.226, 0.187], skin: S([0.040, 0.030, 0.011], 0.9), tag: 'lid' })));
  b.add(both((s) => ({ bone: head, at: [s * 0.084, 0.276, 0.187], tilt: [0, 0, s * -0.08], skin: H([0.046, 0.010, 0.010], 0.020, { density: 320, comb: [s * 0.5, 0.2, 0.2] }) })));
  b.put(jaw, 0, -0.004, 0.090, S([0.140, 0.036, 0.092], 0.96))
    .put(jaw, 0, 0.034, 0.168, bare([0.062, 0.006, 0.016], [0.26, 0.055, 0.050], { rough: 0.5 }))
    .put(head, 0, 0.078, 0.170, S([0.080, 0.012, 0.018], 0.88));

  // Hair, plaits & beard
  b.put(head, 0, 0.372, -0.020, H([0.186, 0.016, 0.170], 0.040, { comb: [0, 0.1, -0.4] }))
    .put(head, 0, 0.250, -0.184, H([0.180, 0.120, 0.014], who.plait ? 0.050 : 0.070, { comb: [0, -1, -0.1] }))
    .add(both((s) => ({ bone: head, at: [s * 0.194, 0.290, -0.070], skin: H([0.012, 0.082, 0.110], 0.034, { comb: [0, -1, -0.3] }) })))
    .put(head, 0, 0.360, 0.176, H([0.170, 0.016, 0.014], 0.045, { comb: [0.6, -0.5, 0.2] }));
  plaits.forEach((p, i) => {
    const s = i ? -1 : 1;
    for (let j = 0; j < 4; j++) b.put(p, s * 0.006 * j, -0.030 - j * 0.066, 0.030 + j * 0.006, H([0.030 - j * 0.002, 0.034, 0.028 - j * 0.002], 0.016, { comb: [0, -1.2, 0] }));
    b.put(p, s * 0.022, -0.275, 0.050, trim([0.026, 0.012, 0.024]))
      .put(p, s * 0.024, -0.300, 0.052, H([0.018, 0.018, 0.016], 0.050, { comb: [0, -1.4, 0] }));
  });
  if (who.beard) {
    b.put(jaw, 0, -0.024, 0.150, H([0.128, 0.030, 0.034], who.beard, { density: 200, clump: 0.95, comb: [0, -1.2, 0.25] }))
      .add(both((s) => ({ bone: jaw, at: [s * 0.140, 0.020, 0.060], skin: H([0.012, 0.040, 0.070], who.beard! * 0.6, { density: 200, clump: 0.95, comb: [0, -1.1, 0.1] }) })))
      .put(head, 0, 0.096, 0.194, H([0.080, 0.010, 0.012], 0.040, { density: 230, clump: 0.95, comb: [0, -0.9, 0.3] }));
  }

  // Sleeves, hands, trousers & shoes/boots
  for (const [a, f] of k.arms) {
    b.put(a, 0, -0.110, 0, suit([0.084, 0.150, 0.092], 0.97))
      .put(f, 0, -0.080, 0, suit([0.076, 0.105, 0.084], 0.92))
      .put(f, 0, -0.180, 0, trim([0.080, 0.022, 0.088]))
      .put(f, 0, -0.248, 0.004, S([0.060, 0.056, 0.064], 0.98))
      .put(f, 0, -0.236, 0.066, S([0.022, 0.032, 0.020], 0.94));
  }
  for (const [l, q] of k.legs) {
    b.put(l, 0, -0.185, 0, pants([0.096, 0.200, 0.104]))
      .put(q, 0, -0.090, 0, pants([0.090, 0.110, 0.098], 0.94))
      .put(q, 0, -0.235, 0, tan([0.098, 0.090, 0.108], 0.35))
      .put(q, 0, -0.340, 0.034, tan([0.100, 0.038, 0.140], 0.28))
      .put(q, 0, -0.150, 0, tan([0.104, 0.020, 0.114], 0.45));
  }

  // Bespoke role hats, uniforms, badges & accessories!
  const on = 0.384;
  switch (role) {
    case 'police': // Navy officer peaked cap with gold badge, chest star badge & tie
      b.put(head, 0, on + 0.020, -0.010, cloth([0.214, 0.044, 0.206], 0.05, 0.10, 0.28))
        .put(head, 0, on + 0.068, -0.006, cloth([0.228, 0.026, 0.220], 0.06, 0.14, 0.34))
        .put(head, 0, on - 0.004, 0.218, bare([0.140, 0.010, 0.072], [0.05, 0.05, 0.07], { rough: 0.25 }), [0.14, 0, 0])
        .put(head, 0, on + 0.046, 0.210, forged([0.034, 0.034, 0.010], GOLD_METAL));
      b.put(body, 0.115, 0.415, 0.154, forged([0.038, 0.042, 0.010], GOLD_METAL)) // gold police badge on chest!
        .put(body, 0, 0.370, 0.152, cloth([0.032, 0.140, 0.008], 0.03, 0.05, 0.12)) // dark officer tie
        .add(both((s) => ({ bone: body, at: [s * 0.200, 0.545, 0], skin: forged([0.052, 0.012, 0.036], GOLD_METAL) })));
      break;

    case 'burger_chef': // Iconic McDonald's red cap with bright golden M badge + crisp white/gold kitchen apron!
      b.put(head, 0, on + 0.020, -0.010, cloth([0.208, 0.042, 0.202], 0.72, 0.07, 0.05))
        .put(head, 0, on - 0.004, 0.222, cloth([0.140, 0.010, 0.074], 0.72, 0.07, 0.05), [0.12, 0, 0])
        .put(head, 0, on + 0.034, 0.204, bare([0.056, 0.032, 0.010], [0.98, 0.78, 0.05], { rough: 0.3 })); // golden M cap patch!
      b.put(body, 0, 0.230, 0.156, cloth([0.188, 0.230, 0.010], 0.92, 0.91, 0.88)) // crisp white apron
        .put(body, 0, 0.455, 0.158, bare([0.068, 0.044, 0.010], [0.98, 0.78, 0.05], { rough: 0.3 })) // golden M logo on chest!
        .put(body, 0, 0.160, 0.162, cloth([0.244, 0.024, 0.012], 0.95, 0.76, 0.06));
      break;

    case 'ikea': // Iconic bright IKEA yellow shirt, royal blue collar stripe, pocket & blue name lanyard!
      b.put(body, 0, 0.562, 0.015, cloth([0.135, 0.040, 0.120], 0.06, 0.24, 0.64))
        .add(both((s) => ({ bone: body, at: [s * 0.220, 0.360, 0.010], skin: cloth([0.024, 0.180, 0.142], 0.06, 0.24, 0.64) })))
        .put(body, 0.100, 0.420, 0.156, cloth([0.062, 0.036, 0.010], 0.06, 0.24, 0.64)) // IKEA blue chest badge
        .put(body, 0.100, 0.420, 0.166, bare([0.046, 0.014, 0.004], [0.96, 0.80, 0.08], { rough: 0.3 }))
        .put(body, -0.020, 0.320, 0.154, cloth([0.016, 0.160, 0.006], 0.06, 0.24, 0.64)) // blue lanyard
        .put(body, -0.020, 0.230, 0.158, bare([0.042, 0.052, 0.008], [0.94, 0.94, 0.92], { rough: 0.3 }));
      break;

    case 'pizza_chef': // Tall puffy white pleated chef toque hat, pink-red neckerchief & double-breasted buttons!
      b.put(head, 0, on + 0.024, -0.006, cloth([0.200, 0.050, 0.194], 0.94, 0.93, 0.90))
        .put(head, 0, on + 0.115, -0.006, cloth([0.236, 0.095, 0.226], 0.96, 0.95, 0.93, { round: 0.06 }))
        .put(body, 0, 0.540, 0.140, cloth([0.135, 0.046, 0.036], 0.86, 0.18, 0.36)) // cheerful pink-red chef scarf
        .put(body, 0, 0.210, 0.156, cloth([0.185, 0.190, 0.010], 0.78, 0.14, 0.26)); // pizzeria apron
      for (const dy of [0.33, 0.41, 0.48]) {
        b.add(both((s) => ({ bone: body, at: [s * 0.062, dy, 0.156], skin: forged([0.012, 0.012, 0.006], BRASS) })));
      }
      break;

    case 'banker': // Sharp white dress shirt V, gleaming gold tie, pocket square & round brass glasses
      b.put(body, 0, 0.440, 0.152, cloth([0.072, 0.120, 0.008], 0.94, 0.93, 0.91))
        .put(body, 0, 0.370, 0.158, bare([0.030, 0.155, 0.008], [0.95, 0.76, 0.12], { rough: 0.25 })) // golden tie!
        .put(body, 0.125, 0.445, 0.154, bare([0.036, 0.014, 0.006], [0.95, 0.76, 0.12], { rough: 0.25 }));
      b.add(both((s) => ({ bone: head, at: [s * 0.084, 0.222, 0.204], skin: forged([0.050, 0.006, 0.005], BRASS) })))
        .add(both((s) => ({ bone: head, at: [s * 0.084, 0.180, 0.204], skin: forged([0.050, 0.006, 0.005], BRASS) })))
        .put(head, 0, 0.212, 0.212, forged([0.036, 0.005, 0.005], BRASS));
      break;

    case 'toy_clerk': // Playful red-gold-blue propeller/striped cap & bright colorful toyshop apron!
      b.put(head, 0, on + 0.022, -0.008, cloth([0.208, 0.046, 0.202], 0.82, 0.14, 0.12))
        .put(head, 0, on - 0.004, 0.220, cloth([0.135, 0.010, 0.068], 0.94, 0.74, 0.08), [0.12, 0, 0])
        .put(head, 0, on + 0.078, -0.008, bare([0.036, 0.022, 0.036], [0.96, 0.80, 0.08], { rough: 0.3 }));
      b.put(body, 0, 0.280, 0.156, cloth([0.186, 0.180, 0.010], 0.92, 0.48, 0.08))
        .put(body, 0, 0.340, 0.164, cloth([0.186, 0.034, 0.006], 0.95, 0.80, 0.08))
        .put(body, 0, 0.230, 0.164, cloth([0.186, 0.034, 0.006], 0.82, 0.12, 0.12));
      break;

    case 'teacher': // Scholarly glasses & book satchel, or stern School Warden cap + hi-vis sash + whistle!
      if (schoolWarden) {
        b.put(head, 0, on + 0.020, -0.010, cloth([0.214, 0.044, 0.206], 0.14, 0.15, 0.20))
          .put(head, 0, on - 0.004, 0.220, bare([0.142, 0.010, 0.072], [0.06, 0.06, 0.08], { rough: 0.25 }), [0.14, 0, 0])
          .put(head, 0, on + 0.036, 0.208, forged([0.044, 0.028, 0.010], GOLD_METAL)) // brass warden cap crest
          .put(body, 0, 0.340, 0.156, cloth([0.056, 0.320, 0.010], 0.94, 0.64, 0.08), [0, 0, 0.68]) // bold diagonal hall-warden sash!
          .put(body, 0.115, 0.425, 0.160, forged([0.036, 0.038, 0.010], GOLD_METAL)) // shiny warden badge!
          .put(body, -0.015, 0.410, 0.162, forged([0.018, 0.024, 0.016], STEEL)); // hall whistle!
      } else {
        b.put(body, 0, 0.440, 0.152, cloth([0.070, 0.115, 0.008], 0.92, 0.90, 0.84))
          .put(body, 0, 0.375, 0.158, cloth([0.030, 0.140, 0.008], 0.56, 0.10, 0.14))
          .put(body, -0.258, 0.100, 0.020, tan([0.038, 0.105, 0.120], 0.85))
          .add(both((s) => ({ bone: head, at: [s * 0.084, 0.222, 0.204], skin: forged([0.050, 0.006, 0.005], BRASS) })))
          .add(both((s) => ({ bone: head, at: [s * 0.084, 0.180, 0.204], skin: forged([0.050, 0.006, 0.005], BRASS) })))
          .put(head, 0, 0.212, 0.212, forged([0.036, 0.005, 0.005], BRASS));
      }
      break;

    case 'gym_coach': // Red athletic sweatband, bright cyan chest stripes & whistle!
      b.put(head, 0, 0.320, 0, cloth([0.206, 0.032, 0.198], 0.82, 0.10, 0.10))
        .add(both((s) => ({ bone: body, at: [s * 0.150, 0.340, 0.152], skin: cloth([0.026, 0.210, 0.010], 0.06, 0.78, 0.88) })))
        .put(body, 0, 0.415, 0.156, forged([0.018, 0.024, 0.016], STEEL)); // shiny gym whistle!
      break;

    case 'pirate': // Iconic dark Pirate Tricorn Hat with golden brim + eye-patch & gold coat buttons!
      b.put(head, 0, on + 0.018, -0.008, felt([0.275, 0.018, 0.265], 0.09, 0.08, 0.09))
        .put(head, 0, on + 0.072, -0.010, felt([0.196, 0.064, 0.190], 0.10, 0.09, 0.10))
        .put(head, 0, on + 0.036, 0.194, forged([0.082, 0.022, 0.012], GOLD_METAL))
        .put(head, 0.082, 0.226, 0.198, bare([0.044, 0.032, 0.008], [0.05, 0.05, 0.06], { rough: 0.4 })) // pirate eye-patch!
        .put(body, 0, 0.360, 0.154, cloth([0.058, 0.210, 0.010], 0.90, 0.86, 0.76)) // ruffled white shirt
        .put(body, 0, 0.165, 0.158, cloth([0.246, 0.048, 0.014], 0.76, 0.12, 0.12)); // red captain's sash
      break;

    case 'rancher': { // Golden straw sun hat & blue denim overalls with brass clasps
      const straw = (h: V3) => coat(h, 0.012, [0.22, 0.14, 0.035], [0.82, 0.60, 0.22], { density: 210, clump: 0.3, wool: 0.6, comb: [0.7, 0, 0.3], round: 0.01 });
      b.put(head, 0, on, 0, straw([0.330, 0.012, 0.320]), [0.06, 0, 0.03])
        .put(head, 0, on + 0.060, -0.004, straw([0.180, 0.060, 0.172]))
        .put(head, 0, on + 0.030, -0.004, cloth([0.188, 0.018, 0.180], 0.64, 0.12, 0.10));
      b.put(body, 0, 0.300, 0.152, pants([0.140, 0.135, 0.012], 1.15))
        .add(both((s) => ({ bone: body, at: [s * 0.120, 0.480, 0.115], tilt: [-0.45, 0, 0], skin: pants([0.026, 0.110, 0.010], 1.15) })))
        .add(both((s) => ({ bone: body, at: [s * 0.110, 0.415, 0.164], skin: forged([0.015, 0.015, 0.006], BRASS) })));
      break;
    }

    case 'barista': // Dark cafe flat cap & forest-green barista apron with front pocket
      b.put(head, 0, on + 0.018, -0.010, cloth([0.204, 0.036, 0.198], 0.12, 0.14, 0.12))
        .put(head, 0, on - 0.004, 0.214, cloth([0.125, 0.010, 0.060], 0.10, 0.12, 0.10), [0.12, 0, 0])
        .put(body, 0, 0.240, 0.156, cloth([0.190, 0.250, 0.012], 0.08, 0.38, 0.18))
        .put(body, 0, 0.260, 0.168, cloth([0.110, 0.068, 0.008], 0.06, 0.30, 0.14));
      break;

    case 'gamer': // Bright cyan hoodie strings & glowing cyan/magenta streaming headphones!
      b.add(both((s) => ({ bone: head, at: [s * 0.222, 0.215, -0.005], skin: bare([0.032, 0.066, 0.058], [0.10, 0.10, 0.14], { rough: 0.25 }) })))
        .add(both((s) => ({ bone: head, at: [s * 0.248, 0.215, -0.005], skin: glow([0.010, 0.044, 0.038], s > 0 ? [0.12, 0.90, 1.0] : [0.95, 0.22, 0.82], 3.2), tag: 'glow' })))
        .put(head, 0, 0.392, -0.005, bare([0.215, 0.016, 0.032], [0.10, 0.10, 0.14], { rough: 0.25 }))
        .add(both((s) => ({ bone: body, at: [s * 0.058, 0.435, 0.154], skin: cloth([0.012, 0.095, 0.008], 0.94, 0.94, 0.94) })));
      break;

    case 'lifeguard': // White sun visor + bold white rescue cross emblem on chest!
      b.put(head, 0, 0.336, 0, cloth([0.208, 0.030, 0.200], 0.94, 0.94, 0.92))
        .put(head, 0, 0.330, 0.220, cloth([0.148, 0.010, 0.072], 0.94, 0.94, 0.92), [0.12, 0, 0])
        .put(body, 0, 0.385, 0.154, bare([0.076, 0.024, 0.008], [0.96, 0.96, 0.96], { rough: 0.4 }))
        .put(body, 0, 0.385, 0.154, bare([0.024, 0.076, 0.008], [0.96, 0.96, 0.96], { rough: 0.4 }));
      break;

    case 'knight': // Gleaming silver breastplate, pauldrons, royal crimson cape & helm band!
      b.put(body, 0, 0.340, 0.154, forged([0.210, 0.200, 0.014], STEEL))
        .put(body, 0, 0.340, -0.168, cloth([0.236, 0.360, 0.014], 0.64, 0.07, 0.10))
        .add(both((s) => ({ bone: body, at: [s * 0.245, 0.505, 0], skin: forged([0.068, 0.056, 0.095], STEEL) })))
        .put(head, 0, on + 0.024, -0.006, forged([0.214, 0.054, 0.208], STEEL))
        .put(head, 0, on + 0.092, -0.006, cloth([0.026, 0.062, 0.180], 0.72, 0.08, 0.10));
      break;

    case 'mystic': // Tall gothic top hat with gold band & deep purple cape
      b.put(head, 0, on + 0.006, -0.006, felt([0.265, 0.014, 0.255], 0.09, 0.06, 0.14))
        .put(head, 0, on + 0.098, -0.006, felt([0.175, 0.094, 0.168], 0.10, 0.07, 0.16))
        .put(head, 0, on + 0.032, -0.006, cloth([0.182, 0.022, 0.176], 0.86, 0.66, 0.16))
        .put(body, 0, 0.320, -0.166, cloth([0.236, 0.350, 0.014], 0.28, 0.08, 0.44));
      break;

    case 'neighbor': // Casual open denim jacket over crisp cream tee!
      b.put(body, 0, 0.340, 0.152, cloth([0.095, 0.210, 0.010], 0.92, 0.88, 0.78))
        .put(body, 0, 0.550, 0.012, knit([0.130, 0.038, 0.118], ...top('Cream')));
      break;
  }

  return {
    ...b,
    knot: { bone: head, at: [0, 0, 0] },
    grip: { bone: k.arms[1]![1], at: [0, -0.300, 0.070], size: 0.34 },
    pose: (m, set) => {
      const [s, , busy] = walk(m, k, set, { rate: 3.75, swing: 0.58, bend: 0.85, arms: 0.7 });
      const v = lash(m.strike), t = m.time;
      plaits.forEach((p, i) => set(p, -0.06 * busy + 0.05 * Math.sin(t * 1.7 + i), 0, (i ? -1 : 1) * (0.05 + Math.abs(s) * 0.10 * busy)));
      if (m.graze > 0.01) {
        const z = m.graze, deep = Math.sin(t * 1.15 + m.seed * 6);
        set(k.root, -1.5708 * z, 0, 0, 0, 0.165 * z, -0.16 * z);
        set(k.body, -0.02 * z, 0, 0, 0, 0, 0.012 * deep * z);
        set(head, 0.16 * z, 0.35 * Math.sin(m.seed * 40) * z, 0);
        k.arms.forEach(([a, f], i) => { const d = i ? -1 : 1; set(a, -0.42 * z + 0.02 * deep, d * -0.35 * z, d * 0.05); set(f, -1.15 * z, 0, d * -0.35 * z); });
        k.legs.forEach(([l, q], i) => { set(l, -0.06 * i * z, 0, (i ? -1 : 1) * 0.04); set(q, 0.10 * i * z, 0, 0); });
        return;
      }
      const talk = m.beg * (1 - busy);
      const chat = Math.sin(t * 7.3 + m.seed * 9) * Math.max(0, Math.sin(t * 1.3 + m.seed * 4));
      const wave = Math.max(0, Math.sin(t * 0.25 + m.seed * 37)) ** 24 * (1 - busy) * (1 - m.beg) * (1 - m.sit);
      look(m, k, set, m.beg * 0.08 * Math.sin(t * 1.1 + m.seed * 5), 0.03 * chat * talk + 0.34 * m.sit * (0.85 + 0.15 * Math.sin(t * 1.1)));
      set(jaw, 0.02 + 0.22 * Math.max(0, chat) * talk + 0.35 * m.ire * Math.max(0, Math.sin(t * 9)), 0, 0);
      const lift = Math.max(0, v), blow = Math.max(0, -v) * 2;
      if (v) set(k.body, 0.05 * busy - 0.07 * lift + 0.26 * blow, 0.16 * lift - 0.10 * blow, 0, 0, breath(m) - 0.03 * blow - (k.hip - 0.12) * m.sit);
      if (talk > 0.02 || wave > 0.02 || m.ire > 0.02 || m.held || v) {
        k.arms.forEach(([a, f], i) => {
          const d = i ? -1 : 1;
          const g = talk * (0.55 + 0.35 * Math.sin(t * 2.2 + i * 2.4));
          const w = i && !m.held ? wave : 0;
          const h = m.held && i ? 1 : 0;
          const up = i ? lift : 0, dn = i ? blow : 0;
          set(a, -d * s * 0.42 * busy * (1 - m.ire) - 0.55 * g - 2.05 * w - 2.5 * m.ire - 0.75 * h - 1.10 * up + 0.30 * dn, 0, d * (0.08 + 0.25 * m.ire) - w * 0.35 * d);
          set(f, -0.18 - 0.95 * g - 1.25 * w + 0.6 * m.ire * Math.sin(t * 11 + i) * 0.4 - 0.75 * h - 0.45 * up + 0.55 * dn, 0, -d * 0.35 * g);
        });
      }
    },
  };
}

const citizens = [...Array.from({ length: CITIZEN_ROLES.length }, (_, i) => buildCitizen(i)), buildCitizen(6, true)];
export const CITIZEN_BODIES = { citizen: citizens[0]! };
export const CITIZEN_LOOKS = { citizen: citizens };
