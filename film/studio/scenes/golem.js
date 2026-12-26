// A friend made of iron clears the way: they fly over the camera
import { field, whole, X, Y, Z } from '../castle.js';
const G = [X + 0.5, Z - 21.5];
export default {
  query: 'play=creative&seed=7&time=0.80&x=-310&z=-1370&y=90',
  frames: 84, seed: 29, warm: 40,
  setup(f) {
    whole(f); field(f);
    f.away(X + 0.5, Y + 40, Z);
    f.game.clock = Math.round((0.795 - 0.25) * 24000);
    for (const [x, z] of [[-4, 2], [4, 2], [-5, -3], [5, -3]]) { f.put(X + x, Y, Z - 22 + z, 'FENCE'); f.put(X + x, Y + 1, Z - 22 + z, 'LANTERN'); }
    for (const [x, z] of [[-6, -1], [6, 0]]) f.put(X + x, Y, Z - 22 + z, 'CAMPFIRE');
    for (let x = -3; x <= 3; x++) for (let z = -5; z <= 2; z++) for (let y = 0; y < 5; y++) f.lit(X + x, Y + y, Z - 22 + z, 2, 12);
    const g = f.g = f.mob('iron_golem', G[0], Y, G[1], {});
    f.steer(g, (s) => ({ at: [G[0], Y, G[1] + 2.4 - f.clamp((s + 0.7) / 0.95, 0, 1) * 2.4], yaw: 0, ground: true }));
    const r = new f.Rng(2), foes = [['zombie', 0.78, 0], ['skeleton', -0.72, 0], ['zombie', 1.25, 1], ['skeleton', -1.2, 0]].map(([k, a, coat]) => { const m = f.mob(k, G[0], Y, G[1] - 4, { coat, seed: r.next() }), dx = -Math.sin(a), dz = -Math.cos(a); return f.steer(m, (s) => { const d = 1.7 + Math.max(0, 0.34 - s) * 3; return { at: [G[0] + dx * d, Y, G[1] + dz * d], yaw: f.yawTo(dx, dz, 0, 0), ground: true }; }); });
    f.when(0, () => g.begin(16));
    f.when(0.4, () => { foes.forEach((m, i) => f.blow(m, G, 0.7 + i * 0.1, { up: 0.62 + i * 0.1 })); f.game.audio.play('clank', G[0], Y + 1.4, G[1], 1); f.jolt = 0.4; f.mark('hit'); });
  },
  frame(f, s) {
    const d = f.jolt !== undefined ? s - f.jolt : 9, k = d >= 0 ? Math.exp(-d * 8) : 0, n = f.hand(s, 1.3 + k * 10, 1 + k * 9);
    f.g.watch(G[0] + 0.4, Y + 1.2, G[1] - 6, 10);
    f.cam = { pos: [G[0] + 0.25, Y + 0.3, G[1] - 3.5 + f.smooth(0.3, 1.4, s) * 0.9], at: [G[0], Y + 1.75, G[1]], fov: 68, ...n };
  },
};
