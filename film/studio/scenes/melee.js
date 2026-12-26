// One against all of them: the camera goes round him, and every blow is on a beat
import { field, whole, X, Y, Z } from '../castle.js';
const H = [X + 0.5, Z - 23], HITS = [[0.4, 0.05], [0.8, 2.85], [1.2, 6.283 + 0.7], [1.6, 6.283 + 3.6], [2.0, 6.283 + 4.35]]; // when, and which way he looks then
export default {
  query: 'play=creative&seed=7&time=0.80&x=-310&z=-1370&y=90',
  frames: 150, seed: 23, warm: 40,
  setup(f) {
    whole(f); field(f);
    f.away(X + 0.5, Y + 40, Z);
    f.game.clock = Math.round((0.795 - 0.25) * 24000);
    f.h = f.hero(H[0], Y, H[1], {});
    for (const [x, z] of [[-4, -6], [5, -4], [-6, 3], [4, 6], [0, -11]]) f.put(Math.floor(H[0]) + x, Y, Math.floor(H[1]) + z, 'CAMPFIRE');
    const r = new f.Rng(6), foe = (kind, a, near, hit, coat = 0) => { // `a`: on which side of him
      const m = f.mob(kind, H[0], Y, H[1], { coat, seed: r.next() }), dx = -Math.sin(a), dz = -Math.cos(a);
      f.steer(m, (s) => { const d = near + Math.max(0, (hit ?? 2.3) - 0.12 - s) * 3.0; return { at: [H[0] + dx * d, Y, H[1] + dz * d], yaw: f.yawTo(dx, dz, 0, 0), ground: true }; });
      if (hit !== null) f.when(Math.max(0, hit - 0.5), () => m.begin(16));
      return m;
    };
    const all = [[foe('zombie', 0.05, 1.7, 0.4, 0)], [foe('skeleton', 2.85, 1.75, 0.8)], [foe('zombie', 1.35, 1.75, 1.2, 1), foe('skeleton', 0.7, 1.8, 1.2), foe('moonstruck', 0.1, 1.8, 1.2, 3)], [foe('zombie', 3.6, 1.7, 1.6, 2)], [foe('zombie', 4.35, 1.7, 2.0, 1), foe('skeleton', 3.95, 1.85, 2.0)]]; // the last two come in behind the back of the camera
    for (const [k, a] of [['zombie', -0.5], ['skeleton', 0.45], ['zombie', 0.95], ['zombie', 1.6], ['skeleton', 2.0], ['zombie', 2.4], ['moonstruck', 3.2], ['zombie', 3.0], ['spider', 1.2], ['skeleton', 3.9]]) foe(k, a, 4.9 + r.next() * 2, null, r.int(0, 2));
    for (const [x, z] of [[-5, 1], [-4, -5], [4, -5], [6, 1], [4, 5], [-3, 6]]) { const a = Math.floor(H[0]) + x, b = Math.floor(H[1]) + z; f.put(a, Y, b, 'FENCE'); f.put(a, Y + 1, b, 'LANTERN'); }
    HITS.forEach(([t, a], i) => f.when(t, () => {
      for (const m of all[i]) f.blow(m, H, i === 2 ? 1.05 : 0.95, { up: i === 3 ? 0.62 : i === 4 ? 0.55 : 0.45 });
      f.game.fx.sweep(H[0] - Math.sin(a) * 1.1, Y + 0.95, H[1] - Math.cos(a) * 1.1, a);
      f.game.audio.play('sweep', H[0], Y + 1.2, H[1], 0.9);
      f.jolt = t; f.mark('hit');
    }));
  },
  frame(f, s) {
    const { h } = f;
    // he turns ahead of every blow
    let yaw = HITS[0][1];
    for (let i = 1; i < HITS.length; i++) yaw = f.lerp(yaw, HITS[i][1], f.smooth(HITS[i][0] - 0.26, HITS[i][0] - 0.01, s));
    const on = HITS.find(([t]) => s >= t - 0.13 && s < t + 0.2);
    Object.assign(h, { x: H[0] + (on ? -Math.sin(yaw) * 0.25 : 0), z: H[1] + (on ? -Math.cos(yaw) * 0.25 : 0), yaw, pitch: -0.05, swing: on ? f.clamp((s - on[0] + 0.13) / 0.33, 0.01, 0.99) : 0 });
    const d = f.jolt !== undefined ? s - f.jolt : 9, k = d >= 0 ? Math.exp(-d * 11) : 0, n = f.hand(s, 1.3 + k * 6, 1.2 + k * 8);
    const a = f.lerp(0.62, 3.0, f.smooth(-0.6, 2.5, s)), r = 4.3 - 0.35 * k;
    f.cam = { pos: [H[0] + Math.sin(a) * r, Y + f.lerp(0.75, 1.55, f.smooth(0, 2, s)), H[1] + Math.cos(a) * r], at: [H[0], Y + 1.12, H[1]], fov: 60, ...n };
  },
};
