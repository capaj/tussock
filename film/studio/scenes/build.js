// A castle builds itself in the evening light, with the red cliffs behind the lake; then the sun goes down, and its windows light up
import { grow, X, Y, Z } from '../castle.js';
const BUILT = 1.75, LENGTH = 240; // seconds until the last block, pictures
const DAY = [[-0.2, 0.711], [0, 0.712], [0.9, 0.7165], [1.75, 0.724], [2.25, 0.7355], [2.75, 0.7455], [3.25, 0.7515], [3.75, 0.756], [4.3, 0.761]]; // hours that pass while one looks
export default {
  query: 'play=creative&seed=7&time=0.70&x=-340&z=-1347&y=100',
  frames: LENGTH, seed: 9, warm: 20,
  setup(f) {
    f.away(X, 170, Z - 30);
    f.castle = grow(f);
    f.castle.to(0.02);
    return { blocks: f.castle.all.length };
  },
  frame(f, s, i, k) {
    const all = LENGTH / 60, q = f.clamp((s - 0.08) / (BUILT - 0.12), 0, 1);
    if (k === 0) f.castle.to(q * q * (3 - 2 * q) * 0.35 + q * 0.65);
    f.game.clock = (glide(DAY, s) - 0.25) * 24000;
    if (k === 0) f.engine.sky.ready = false; // clouds in the light of this very moment, not of a second ago
    const u = f.smooth(-0.3, all + 0.5, s), a = f.lerp(1.95, 1.05, u), r = f.lerp(46, 66, u), h = f.lerp(5, 27, f.smooth(-0.2, 2.6, s)), n = f.hand(s, 0.6);
    f.cam = { pos: [X - Math.sin(a) * r, Y + h, Z + 4 - Math.cos(a) * r], at: [X + 2, Y + f.lerp(6, 22, f.smooth(-0.2, 2.2, s)), Z], fov: 58, ...n };
  },
};

/** A smooth way through the given moments. */
const glide = (k, s) => { let i = 0; while (i < k.length - 2 && s > k[i + 1][0]) i++; const m = (j) => (j <= 0 || j >= k.length - 1 ? 0.02 : (k[j + 1][1] - k[j - 1][1]) / (k[j + 1][0] - k[j - 1][0])), h = k[i + 1][0] - k[i][0], q = (s - k[i][0]) / h, a = q * q, b = a * q; return (2 * b - 3 * a + 1) * k[i][1] + (b - 2 * a + q) * h * m(i) + (3 * a - 2 * b) * k[i + 1][1] + (b - a) * h * m(i + 1); };
