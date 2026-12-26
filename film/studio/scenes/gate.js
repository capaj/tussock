// A gate as big as they get, out in the lake. It comes to life, and he is already on his way in
const G = [-262, 63, -1262], W = 15, H = 17, LIT = 0.4;
const WAY = [[-1, -196, 84, -1258], [0, -222, 78.5, -1260.5], [0.4, -231, 76, -1261.2], [0.9, -243, 73.6, -1261.5], [1.3, -254, 72.6, -1261.5], [1.52, -261.5, 72.2, -1261.5], [2.0, -280, 71.5, -1261.5]];
export default {
  query: 'play=creative&seed=7&time=0.735&x=-250&z=-1262&y=110',
  frames: 108, seed: 73, warm: 40,
  setup(f) {
    f.away(-240, 150, -1262);
    f.game.clock = Math.round((0.738 - 0.25) * 24000);
    const [x, y, z] = G, a = z - ((W + 1) >> 1);
    f.y = y;
    // an island of black stone, and the frame on it
    for (let u = -6; u <= 6; u++) for (let v = -13; v <= 13; v++) { const r = Math.hypot(u / 5.2, v / 12) + Math.sin(u * 1.3 + v * 0.7) * 0.12; if (r < 1) for (let k = -12; k <= (r < 0.72 ? 1 : 0); k++) f.put(x + u, y + k, z + v, (u * 7 + v * 3 & 7) < 2 ? 'MAGMA_ROCK' in f.B ? 'MAGMA_ROCK' : 'OBSIDIAN' : 'BASALT'); }
    for (let k = 0; k <= H + 1; k++) for (let v = 0; v <= W + 1; v++) if (!k || !v || k === H + 1 || v === W + 1) f.put(x, y + 1 + k, a + v, 'OBSIDIAN');
    for (let k = 1; k <= H; k++) for (let v = 1; v <= W; v++) f.put(x, y + 1 + k, a + v, 'AIR');
    f.h = f.hero(-196, 84, -1258, { gear: [null, 'elytra', 'iron_leggings', 'iron_boots'], item: null, grounded: false, gliding: true });
    f.when(LIT - 0.02, () => { f.game.fx.bolt(x + 1, y + H + 3, z, 11); f.game.audio.play('thunder', x, y + H, z, 1); });
    f.when(LIT, () => {
      f.lit0 = f.game.sim.gates.kindle(x, y + 2, z) || f.game.sim.gates.kindle(x, y + 1, z);
      for (let n = 0; n < 46; n++) { const q = f.game.rng, k = n % 4; f.game.fx.sparkle(x + 1, y + 2 + (k === 0 ? 0 : k === 1 ? H : q.next() * H), k > 1 ? (k === 2 ? a : a + W + 1) : a + q.next() * W, 5, [1.3, 0.4, 2.6]); }
      f.mark('lit'); f.jolt = LIT;
    });
  },
  frame(f, s, i, k) {
    const c = f.course(WAY, s), b = f.course(WAY, s - 0.12), { h } = f, d = f.jolt !== undefined ? s - f.jolt : 9, j = d >= 0 ? Math.exp(-d * 6) : 0, n = f.hand(s, 1.8 + j * 7, 2 + j * 6), R = [Math.cos(c.yaw), 0, -Math.sin(c.yaw)];
    Object.assign(h, { x: c.at[0], y: c.at[1], z: c.at[2], yaw: c.yaw, pitch: c.pitch * 0.85, boosting: s > LIT });
    if (s > LIT && k === 0) f.engine.fx.wake(c.at[0] + 0.8, c.at[1] + 0.4, c.at[2], c.dir[0] * 0.8, c.dir[1] * 0.8, c.dir[2] * 0.8);
    const lag = f.lerp(3.4, 2.2, f.smooth(0.6, 1.5, s));
    f.cam = { pos: [b.at[0] - b.dir[0] * lag + R[0] * 0.9, b.at[1] + f.lerp(1.4, 0.7, f.smooth(0, 1.3, s)), b.at[2] - b.dir[2] * lag + R[2] * 0.9], at: [G[0], f.lerp(G[1] + 9.5, c.at[1] + 0.6, f.smooth(0.3, 1.4, s)), G[2] + 0.5], fov: 66 + 10 * f.smooth(0.7, 1.6, s), ...n };
  },
  done(f) { console.log('lit', f.lit0); },
};
