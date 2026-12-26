// He runs for his life between the hissing heaps, past the camera, towards the edge and the sun
import { EDGE, HEAPS, Y, Z, terrace } from '../mesa.js';
export default {
  query: 'play=creative&seed=7&time=0.735&x=-30&z=-1250&y=130',
  frames: 156, seed: 17, warm: 30,
  setup(f) {
    terrace(f);
    f.away(EDGE - 60, Y + 70, Z - 60);
    f.h = f.hero(-14, Y, Z + 0.4, { gear: [null, 'elytra', 'iron_leggings', 'iron_boots'], item: 'firesteel', yaw: Math.PI / 2 });
    // some of the kegs are lit already
    const r = new f.Rng(8);
    for (const [x, z, , n] of HEAPS) for (const [a, b] of [[r.int(-1, 1), r.int(-1, 1)], [r.int(-1, 1), z > 0 ? -2 : 2]]) { const X = x + a, W = Z + z + b, y = Y + (Math.abs(b) > 1 ? 1 : n); if (Math.abs(b) > 1) f.put(X, y, W, 'AIR'); f.lit(X, y, W, 14, 8); f.game.things.prime(X, y, W, 400 + r.int(0, 19)); const { m } = f.game.things.falling.at(-1); m.vx = m.vz = 0; m.vy = 0; }
  },
  frame(f, s) {
    const x = -14.6 - Math.max(-1, s + 0.2) * 9, { h } = f, n = f.hand(s, 2.2, 1.6), C = [-26.6, Y + 1.0, Z + 1.75];
    Object.assign(h, { x, y: Y, z: Z + 0.35 + Math.sin(s * 2) * 0.1, yaw: Math.PI / 2, pitch: 0.05 });
    // the camera stands low, and turns after him
    const yaw = f.yawTo(C[0], C[2], x - 0.6, h.z), lag = f.smooth(1.05, 1.5, s);
    // from yaw -1.57 (he comes) over 0 (he passes) to 1.57 (he is gone)
    f.cam = { pos: [C[0] - f.smooth(1.0, 1.9, s) * 1.6, C[1] + lag * 0.25, C[2] - lag * 0.5], yaw: yaw + f.lerp(0, 0.2, lag), pitch: 0.06 + 0.04 * lag, fov: 66, ...n };
  },
};
