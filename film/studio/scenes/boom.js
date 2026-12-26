// The terrace goes up behind him, and he jumps
import { EDGE, HEAPS, Y, Z, goes, terrace } from '../mesa.js';
// the world runs at this share of its speed: slowest while he is in the air
const rate = (u) => { const st = (a, b) => { const k = Math.min(1, Math.max(0, (u - a) / (b - a))); return k * k * (3 - 2 * k); }; return 1 - 0.62 * st(0.12, 0.34) + 0.62 * st(1.05, 1.45); };
const time = (s) => { let t = 0; const n = 60; for (let i = 0; i < n; i++) t += rate(((i + 0.5) / n) * s) * (s / n); return t; };
const WAY = [[-1, EDGE + 9.5, Y, Z + 0.5], [-0.5, EDGE + 5.4, Y, Z + 0.5], [0, EDGE + 0.6, Y, Z + 0.5], [0.18, EDGE - 1.9, Y + 0.35, Z + 0.5], [0.42, EDGE - 5.6, Y + 1.35, Z + 0.5], [0.68, EDGE - 9.9, Y + 1.3, Z + 0.4], [0.95, EDGE - 14.8, Y + 0.2, Z + 0.2], [1.25, EDGE - 21, Y - 1.4, Z - 0.3], [1.6, EDGE - 29.5, Y - 2.2, Z - 1.2], [2.2, EDGE - 46, Y - 2, Z - 3]];
export default {
  query: 'play=creative&seed=7&time=0.722&x=-45&z=-1250&y=130',
  frames: 126, seed: 13, warm: 30, time,
  setup(f) {
    terrace(f);
    f.away(EDGE - 60, Y + 70, Z - 60);
    f.h = f.hero(EDGE + 9, Y, Z + 0.5, { yaw: Math.PI / 2, gear: [null, 'elytra', 'iron_leggings', 'iron_boots'], item: 'aurorite_blade' });
    const order = [[8, 0], [9, 0.05], [6, 0.1], [7, 0.22], [4, 0.34], [5, 0.42], [2, 0.58], [3, 0.7], [0, 0.86], [1, 1.0]];
    for (const [n, at] of order) f.when(at, () => { goes(f, HEAPS[n], { power: 5, kegs: 4, bits: 30, way: [-0.22, 0.05, 0], quiet: at > 0.12 && n % 2 }); f.mark('blast'); f.shock = { s: at, k: n > 5 ? 1 : 0.6 }; });
  },
  frame(f, s) {
    const w = s < 0 ? s : time(s), c = f.course(WAY, w), { h } = f, wings = w > 0.5, q = f.lerp(5.6, 3.2, f.smooth(0, 1.5, s));
    Object.assign(h, { x: c.at[0], y: c.at[1], z: c.at[2], yaw: c.yaw, pitch: wings ? c.pitch * 0.8 : 0.12, grounded: w < 0.02, gliding: wings, boosting: w > 1.0, item: wings ? null : 'aurorite_blade' });
    if (w > 1.0) f.engine.fx.wake(c.at[0] + 0.6, c.at[1] + 0.6, c.at[2], c.dir[0] * 0.8, c.dir[1] * 0.8, c.dir[2] * 0.8);
    const jolt = f.shock && s >= f.shock.s ? f.shock.k * Math.exp(-(s - f.shock.s) * 6) : 0, n = f.hand(s, 1.5 + jolt * 9, 1 + jolt * 9);
    f.cam = { pos: [c.at[0] - q - 0.6 + f.smooth(1.3, 2.1, s) * 3, c.at[1] + f.lerp(0.95, 0.1, f.smooth(-0.1, 0.9, s)), c.at[2] + f.lerp(1.9, -1.5, f.smooth(0.1, 1.9, s))], at: [c.at[0] + 1.1, c.at[1] + f.lerp(1.35, 1.05, f.smooth(0, 0.8, s)), c.at[2]], fov: 64, ...n };
  },
};
