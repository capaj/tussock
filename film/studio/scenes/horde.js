// Night. They come out of the wood, and one stands before the gate
import { field, whole, X, Y, Z } from '../castle.js';
const GATE = Z - 14;
export default {
  query: 'play=creative&seed=7&time=0.80&x=-310&z=-1370&y=90',
  frames: 156, seed: 21, warm: 90,
  setup(f) {
    whole(f); field(f);
    f.away(X + 0.5, Y, GATE - 5); // they are after the player, who is not to be seen
    f.player.flying = false; f.player.safe = Infinity;
    f.game.clock = Math.round((0.805 - 0.25) * 24000);
    f.h = f.hero(X + 0.5, Y, GATE - 5, { yaw: 0, pitch: 0 });
    for (let a = -3; a <= 3; a++) for (let b = 0; b <= 3; b++) for (let c = -3; c <= 4; c++) f.lit(X + a, Y + b, GATE - 5 + c, 0, 11, 2);
    const r = new f.Rng(4), kinds = ['zombie', 'zombie', 'skeleton', 'zombie', 'spider', 'zombie', 'moonstruck'];
    f.pack = [];
    for (let n = 0; n < 46; n++) {
      const x = X + 0.5 + r.range(-11, 11), z = GATE - 13.5 - r.range(0, 20), m = f.mob(kinds[n % kinds.length], x, Y, z, { coat: n % 3, seed: r.next(), yaw: Math.PI });
      f.pack.push(f.steer(m, (s) => ({ at: [x + Math.sin(s * 0.7 + n) * 0.25, Y, z + (s + 0.4) * (2.5 + (n % 5) * 0.22)], yaw: Math.PI, ground: true })));
    }
    for (const [x, z] of [[-6, -9], [6, -12], [-9, -20], [8, -24], [-3, -17], [3, -27], [-4, -31]]) f.put(X + x, Y, GATE + z, 'CAMPFIRE');
  },
  frame(f, s) {
    const { h } = f, up = f.smooth(1.2, 1.6, s), n = f.hand(s, 1.4);
    h.yaw = 0; h.greet = 0; h.draw = -1; h.swing = 0.125 * up; h.pitch = f.lerp(0.1, -0.02, up);
    const u = f.smooth(-0.4, 2.2, s);
    f.cam = { pos: [X + 0.5 + f.lerp(2.9, 1.5, u), Y + f.lerp(0.75, 1.5, u), GATE - 5 + f.lerp(4.6, 3.1, u)], at: [X + 0.2, Y + 1.7, GATE - 14], fov: 52, ...n };
  },
};
