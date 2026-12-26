// Three looks before the storm: 0.6 s, 0.6 s, 0.4 s, with a little of each before and after it
import { field, whole, X, Y, Z } from '../castle.js';
const P = [X + 0.5, Z - 24], CUTS = [0, 0.6, 1.2];
export default {
  query: 'play=creative&seed=7&time=0.80&x=-310&z=-1370&y=90',
  frames: 108, seed: 53, warm: 40,
  setup(f) {
    whole(f); field(f);
    f.away(X + 0.5, Y + 40, Z);
    f.game.clock = Math.round((0.80 - 0.25) * 24000);
    for (const [x, z] of [[-4, -4], [5, -6], [-7, 2], [7, 3], [1, -14]]) f.put(X + x, Y, Z - 24 + z, 'CAMPFIRE');
    for (const [x, z] of [[-2, 3], [3, 3], [-3, -2], [3, -10]]) { f.put(X + x, Y, Z - 24 + z, 'FENCE'); f.put(X + x, Y + 1, Z - 24 + z, 'LANTERN'); }
    f.z = f.mob('zombie', P[0], Y, P[1] - 5, { coat: 0, seed: 0.62 });
    f.steer(f.z, (s) => ({ at: [P[0], Y, P[1] - 5 + s * 0.8], yaw: Math.PI, ground: true }));
    f.s = f.mob('skeleton', P[0] + 5, Y, P[1] - 5, { seed: 0.2 });
    f.steer(f.s, () => ({ at: [P[0] + 5, Y, P[1] - 5], yaw: Math.PI + 0.25, ground: true }));
    const r = new f.Rng(4);
    for (let i = 0; i < 16; i++) { const x = P[0] + r.range(-7, 9), z = P[1] - 9 - r.range(0, 7), m = f.mob(['zombie', 'skeleton', 'zombie', 'moonstruck'][i % 4], x, Y, z, { coat: i % 3, seed: r.next() }); f.steer(m, (s) => ({ at: [x, Y, z + s * 1.2], yaw: Math.PI, ground: true })); }
    f.h = f.hero(P[0] - 5, Y, P[1] + 1, { yaw: 0.35, aside: 'shield' });
    f.when(0.3, () => f.s.begin(26));
    f.when(0.02, () => { f.z.say('alert'); });
    f.when(0.62, () => f.game.audio.play('draw', P[0] + 5, Y + 1.5, P[1] - 5, 1));
  },
  frame(f, s) {
    const n = f.hand(s, 1.2), i = s < CUTS[1] ? 0 : s < CUTS[2] ? 1 : 2, k = s - CUTS[i];
    if (i !== f.now0) { f.now0 = i; f.engine.post.cut(); }
    f.s.foe = f.player; f.s.anger = 900; f.z.watch(P[0] + 0.3, Y + 1.1, P[1], 10); f.s.watch(P[0] + 5.3, Y + 1.5, P[1] - 1, 10);
    Object.assign(f.h, { swing: 0, pitch: -0.03 });
    if (i === 0) f.cam = { pos: [P[0] + 0.36, Y + 1.24, P[1] - 3.75 + k * 0.3], at: [P[0] + 0.02, Y + 1.62, P[1] - 5 + s * 0.8], fov: 40, ...n };
    else if (i === 1) f.cam = { pos: [P[0] + 5.75 - k * 0.12, Y + 1.36, P[1] - 2.95], at: [P[0] + 5.05, Y + 1.5, P[1] - 5], fov: 42, ...n };
    else f.cam = { pos: [P[0] - 5.75 + k * 0.1, Y + 1.5, P[1] - 0.75], at: [P[0] - 5, Y + 1.62, P[1] + 1], fov: 30, ...n };
  },
};
