// Low over the lake with friends, towards the castle, in the last light of the day
import { whole } from '../castle.js';
const WAY = [[-1, -96, 94, -1252], [-0.4, -116, 82, -1258], [0, -134, 74, -1264], [0.5, -156, 67.2, -1273], [1.0, -178, 66.0, -1284], [1.5, -200, 66.2, -1295], [2.0, -222, 69.5, -1305], [2.5, -243, 77, -1313], [3.1, -266, 88, -1321]];
const CREW = [['Rowan', 0, 0, 0, 0], ['Juniper', -2.3, 0.4, 0.9, 1.3], ['Tarek', 2.5, 0.7, 2.2, 2.7], ['Maren', -4.5, 1.2, 3.0, 4.1]]; // to the right, up, ahead, and what sets them apart
export default {
  query: 'play=creative&seed=7&time=0.722&x=-190&z=-1290&y=110',
  frames: 168, seed: 71, warm: 40,
  setup(f) {
    whole(f);
    f.away(-190, 150, -1290);
    f.game.clock = Math.round((0.722 - 0.25) * 24000);
    f.crew = CREW.map(([who]) => f.friend(who, -96, 94, -1252, { gear: [null, 'elytra', 'iron_leggings', 'iron_boots'], grounded: false, gliding: true }));
  },
  frame(f, s, i, k) {
    const c = f.course(WAY, s), b = f.course(WAY, s - 0.09), R = [Math.cos(c.yaw), 0, -Math.sin(c.yaw)];
    f.crew.forEach((h, n) => {
      const [, x, y, z, q] = CREW[n], w = f.course(WAY, s + z * 0.022), sway = Math.sin(s * 2.1 + q * 1.7), r = [Math.cos(w.yaw), 0, -Math.sin(w.yaw)], side = x + sway * 0.35, at = [w.at[0] + r[0] * side, Math.max(65.2, w.at[1] + y + Math.sin(s * 2.7 + q) * 0.25), w.at[2] + r[2] * side];
      Object.assign(h, { x: at[0], y: at[1], z: at[2], yaw: w.yaw + sway * 0.1, pitch: w.pitch * 0.85, boosting: true });
      if (k === 0 && i % 2 === n % 2) f.engine.fx.wake(at[0] - w.dir[0], at[1] + 0.5 - w.dir[1], at[2] - w.dir[2], w.dir[0] * 0.8, w.dir[1] * 0.8, w.dir[2] * 0.8);
      if (k === 0 && at[1] < 67 && i % 3 === n % 3 && i > 0) f.game.fx.splash(at[0], 63.9, at[2], 6);
    });
    const n = f.hand(s, 2.2, 2.2), lag = f.lerp(4.2, 5.0, f.smooth(0, 2.2, s)), side = f.lerp(2.1, 1.0, f.smooth(0.2, 2.2, s));
    f.cam = { pos: [b.at[0] - b.dir[0] * (lag - 3.5) + R[0] * side, Math.max(65.3, b.at[1] - b.dir[1] * 2 + f.lerp(2.0, 1.25, f.smooth(-0.2, 1.2, s))), b.at[2] - b.dir[2] * (lag - 3.5) + R[2] * side], at: [c.at[0] + c.dir[0] * 7, c.at[1] + 1.0 + c.dir[1] * 3, c.at[2] + c.dir[2] * 7], fov: 60, ...n, roll: n.roll + c.bend * 0.5 - 0.05 };
  },
};
