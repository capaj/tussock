// The same fight through the headset: a torch in one hand, a sword in the other
import { field, whole, X, Y, Z } from '../castle.js';
const P = [X + 0.5, Z - 22], HITS = [0.4, 0.8, 1.2];
export default {
  query: 'play=survival&seed=7&time=0.80&x=-310&z=-1369&y=74',
  frames: 108, seed: 27, warm: 40,
  setup(f) {
    whole(f); field(f);
    f.game.clock = Math.round((0.80 - 0.25) * 24000);
    f.stand(P[0], Y, P[1], 0, -0.03);
    f.game.dress(f.AVATARS[1].look);
    f.hold('aurorite_blade', 'torch'); f.headset(); f.lens = 70;
    for (const [x, z] of [[-5, -9], [6, -7], [-2, -15]]) f.put(X + x, Y, Z - 22 + z, 'CAMPFIRE');
    const r = new f.Rng(3), foe = (kind, a, near, hit, coat = 0) => { const m = f.mob(kind, P[0], Y, P[1] - 5, { coat, seed: r.next() }), dx = -Math.sin(a), dz = -Math.cos(a); f.steer(m, (s) => { const d = near + Math.max(0, (hit ?? 2.6) - 0.08 - s) * 3.1; return { at: [P[0] + dx * d, Y, P[1] + dz * d], yaw: f.yawTo(dx, dz, 0, 0), ground: true }; }); if (hit !== null) f.when(Math.max(0, hit - 0.42), () => m.begin(14)); return m; };
    const all = [foe('zombie', 0.12, 1.75, HITS[0], 0), foe('skeleton', -0.3, 1.85, HITS[1]), foe('zombie', 0.22, 1.7, HITS[2], 1)];
    for (const [k, a, d] of [['zombie', 0.55, 4.4], ['zombie', -0.62, 4.2], ['skeleton', 0.02, 6], ['moonstruck', 0.36, 7], ['zombie', -0.2, 7.6], ['spider', -0.44, 6.4], ['zombie', 0.75, 6.6]]) foe(k, a, d, null, r.int(0, 2));
    HITS.forEach((t, i) => f.when(t, () => { f.blow(all[i], [P[0] + (i % 2 ? -1.2 : 1.2), P[1]], 1.0, { up: 0.42 }); f.game.audio.play('sweep', P[0], Y + 1.4, P[1] - 1, 0.9); f.jolt = t; f.mark('hit'); }));
  },
  frame(f, s) {
    // what is picked up would fly right into the lens
    const { things } = f.game, off = ({ m }) => Math.hypot(m.x - P[0], m.z - P[1]) > 1.55;
    things.orbs = things.orbs.filter(off); things.drops = things.drops.filter(off);
    const rest = { x: 0.3, y: -0.2, z: -0.42, yaw: 0.05, pitch: 0.25, roll: -0.15, tilt: 1.0 };
    const right = { x: 0.46, y: 0.06, z: -0.3, yaw: -0.75, pitch: 0.35, roll: -0.9, tilt: 1.2 }, left = { x: -0.24, y: -0.16, z: -0.52, yaw: 0.95, pitch: -0.05, roll: 0.75, tilt: 0.75 }, mid = { x: 0.1, y: -0.06, z: -0.68, yaw: 0.15, pitch: 0.05, roll: -0.35, tilt: 0.35 };
    const high = { x: 0.24, y: 0.16, z: -0.32, yaw: 0.05, pitch: 0.9, roll: -0.1, tilt: 1.3 }, low = { x: 0.06, y: -0.34, z: -0.6, yaw: 0.2, pitch: -0.55, roll: 0.1, tilt: 0.2 };
    const keys = [{ t: -0.4, ...rest }, { t: 0.22, ...right, ease: 'io' }, { t: HITS[0], ...mid, ease: 'in' }, { t: HITS[0] + 0.08, ...left, ease: 'lin' }, { t: 0.63, ...left, x: -0.3, ease: 'out' }, { t: HITS[1], ...mid, roll: 0.4, ease: 'in' }, { t: HITS[1] + 0.08, ...right, y: -0.1, ease: 'lin' }, { t: 1.03, ...high, ease: 'io' }, { t: HITS[2], ...mid, y: 0.02, roll: 0, ease: 'in' }, { t: HITS[2] + 0.08, ...low, ease: 'lin' }, { t: 1.6, ...rest, ease: 'io' }];
    const d = f.jolt !== undefined ? s - f.jolt : 9, k = d >= 0 ? Math.exp(-d * 12) * Math.cos(d * 38) : 0, n = f.hand(s, 1.6);
    f.eye = { x: Math.sin(s * 2.4) * 0.03, y: -0.02 * k, z: -s * 0.18, dyaw: n.dyaw + 0.05 * Math.sin(s * 4), dpitch: n.dpitch - 0.03 * k, roll: n.roll + 0.02 * k };
    f.hands = [f.pose(keys, s), { x: -0.34 + Math.sin(s * 3) * 0.012, y: -0.17 + Math.sin(s * 3.7) * 0.012, z: -0.5, yaw: -0.2, pitch: 0.35, roll: 0.15, tilt: 1.0 }];
  },
};
