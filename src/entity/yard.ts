import * as THREE from 'three';
import { angleDelta, clamp, hash3, smoothstep } from '../core/math.ts';
import { head, headOf } from '../render/blooms.ts';
import type { FrameInfo } from '../render/engine.ts';
import type { FurRenderer, PartLight } from '../render/fur.ts';
import type { Wings } from '../render/wings.ts';
import { inSight } from '../render/worldview.ts';
import * as B from '../world/blocks.ts';
import { calm, critter, drawCritter, type CritterKey, type Pose } from './birds.ts';
import { bloomOf } from './meadow.ts';
import type { Mob } from './mobs.ts';

/** Coats of hens; the last one is a cock. */
export const PLUMES = ['hen', 'russethen', 'greyhen', 'cock'] as const satisfies readonly CritterKey[];
export const COCK = 3;
/** How much bigger than their models they are drawn. */
const HEN = 1.22, CHICK = [1.35, 2.1] as const, BEE = 1.4;
/** What a picture takes over from the one before. */
interface View { now: number; beat: number; pitch: number; roll: number }

const views = new WeakMap<Mob, View>(), P: Pose = calm(), H = head();
const root = new THREE.Matrix4(), turned = new THREE.Matrix4(), euler = new THREE.Euler(), quat = new THREE.Quaternion(), tilt = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), size3 = new THREE.Vector3();

/** Hens and honeybees belong to people, but they are made like the wild birds and insects. */
export function drawYard(m: Mob, f: FrameInfo, fur: FurRenderer, wings: Wings, x: number, y: number, z: number, yaw: number, dist: number, alpha: number, light: PartLight) {
  const mix = (a: number, b: number) => a + (b - a) * alpha, b = m.body, dt = Math.min(0.1, f.dt), fresh = !views.has(m);
  let v = views.get(m);
  if (!v || Math.abs(f.now - v.now) > 0.5) views.set(m, (v = { now: f.now, beat: m.seed, pitch: 0, roll: 0 }));
  v.now = f.now;
  const to = (a: number, goal: number, rate: number) => (fresh ? goal : a + (goal - a) * (1 - Math.exp(-rate * dt)));
  const time = f.now + m.seed * 100, up = mix(m.swellPrev, m.swell), graze = mix(m.grazePrev, m.graze), hurt = m.hurtTime > 0 || m.dead ? 0.7 : 0, fall = m.dead ? Math.min(1, (m.gone + alpha) / 12) : 0;
  const dx = b.x - b.px, dy = b.y - b.py, dz = b.z - b.pz, flat = Math.hypot(dx, dz);
  const seen = (r: number, tall: number) => { const X = x - f.origin.x, Z = z - f.origin.z; return inSight(f, X - r, y - r, Z - r, X + r, y + tall + r, Z + r); };
  P.time = time; P.seed = m.seed; P.beat = v.beat; P.headYaw = m.headYaw; P.headPitch = m.headPitch; P.flare = 0; P.swim = false;

  if (m.kind === 'hen') {
    const chick = m.grow > 0, k = chick ? CHICK[0] + (CHICK[1] - CHICK[0]) * clamp((m.size - 0.55) / 0.45, 0, 1) : HEN, model = critter(chick ? 'chick' : PLUMES[m.coat & 3]!), crow = !chick && m.coat === COCK ? mix(m.strikePrev, m.strike || (m.strikePrev ? 1 : 0)) : 0;
    v.beat = (v.beat + (chick ? 11 : 7.2) * dt) % 1000;
    P.open = m.dead ? 0.35 * fall : up; P.lift = up > 0.6 ? 0.85 : 0.5 * up; P.fly = smoothstep(0.55, 0.95, up); P.flare = 0.3 * P.fly;
    P.stride = (mix(m.stridePrev, m.stride) * (chick ? 0.55 : 1)) / k; P.gait = Math.min(1, mix(m.gaitPrev, m.gait) * 3.2);
    // a peck, another one, a look around
    const q = time * 1.7, beat = q % 1, busy = hash3(Math.floor(q), m.id, 3, 11) / 4294967296 > 0.22 ? 1 : 0;
    P.peck = graze * (0.62 + 0.38 * busy * smoothstep(0, 0.2, beat) * (1 - smoothstep(0.32, 0.55, beat)));
    if (graze > 0.05) { P.headYaw *= 1 - graze; P.headPitch *= 1 - graze; }
    const call = smoothstep(0.06, 0.2, crow) * (1 - smoothstep(0.72, 0.9, crow));
    P.gape = call * (0.75 + 0.25 * Math.sin(time * 38)); P.headPitch -= call * 0.62;
    m.knot.set(0, chick ? 0.1 : 0.37, chick ? 0.05 : 0.14);
    root.makeRotationFromEuler(euler.set(-0.12 * call, yaw, fall * 1.5, 'YXZ')).setPosition(x, y + (m.dead ? fall * model.tall * k * 0.35 : 0), z).scale(size3.setScalar(k));
    m.knot.applyMatrix4(root);
    m.knotted = f.now;
    if (seen(model.reach * k + 0.3, 1)) drawCritter(fur, wings, model, P, root, light, k, dist, hurt, m);
    return;
  }

  // a bee: upright in the air, its feet on whatever flower it works at
  const k = BEE * m.size, model = critter(m.anger > 0 ? 'wrathbee' : m.laden ? 'ladenbee' : 'honeybee'), tall = model.tall * k;
  const bank = -Math.atan((angleDelta(m.yawPrev, m.yaw) * flat) / 0.0245) * 0.5;
  v.pitch = to(v.pitch, m.dead ? fall * 2 : clamp(-Math.atan2(dy, Math.max(flat, 0.03)) * 0.3 + Math.min(0.35, flat * 1.8), -0.8, 0.8) * up, 8);
  v.roll = to(v.roll, m.dead ? fall * 2.6 : clamp(bank, -0.9, 0.9) * up, 8);
  P.open = 1; P.lift = 1; P.fly = m.dead ? 0 : up > 0.35 ? 1 : 0; P.gait = 0; P.stride = 0; P.gape = 0;
  P.peck = graze * (0.55 + 0.45 * Math.sin(time * 5.1) * Math.sin(time * 1.7)); P.headYaw = graze * 0.35 * Math.sin(time * 2.3); P.headPitch = 0;
  let X = x, Y = y + Math.max(0, b.h / 2 - tall) * (m.dead ? 1 - fall : up) + 0.03 * Math.sin(time * 3.1) * up, Z = z;
  quat.identity();
  if (graze > 0.02 && !m.dead) {
    const cx = Math.floor(b.x), cy = Math.floor(b.y + 0.02), cz = Math.floor(b.z), at = m.view(cx, cy, cz), kind = bloomOf(at);
    if (kind >= 0) {
      headOf(cx, cy, cz, kind, (at & 255) === B.POT, Math.floor(m.seed * 97), f.origin, H);
      const h = graze * graze * (3 - 2 * graze);
      X += (H.at.x - X) * h; Y += (H.at.y + 0.004 - Y) * h; Z += (H.at.z - Z) * h;
      quat.slerp(tilt.setFromUnitVectors(UP, H.up), h);
    }
  }
  // it turns around its middle
  root.makeTranslation(X, Y + tall, Z).multiply(turned.makeRotationFromQuaternion(quat)).multiply(turned.makeRotationFromEuler(euler.set(v.pitch, yaw, v.roll, 'YXZ'))).multiply(turned.makeTranslation(0, -tall, 0)).scale(size3.setScalar(k));
  m.knot.set(0, model.tall * 0.55, 0.01).applyMatrix4(root);
  m.knotted = f.now;
  if (seen(model.reach * k + 0.4, 0.6)) drawCritter(fur, wings, model, P, root, light, k, dist, hurt, m);
}
