// In the sunken city something comes out of the ground. It has heard you
const W = [172.5, 14, -841.5];
export default {
  query: 'play=creative&seed=7&time=0.5&x=186&z=-842&y=22',
  frames: 108, seed: 43, warm: 30,
  async setup(f) {
    f.away(W[0] + 14, 22, W[2]);
    await f.settle(20000);
    // the floor under it
    let y = 40; while (y > 5 && !(f.B.SOLID[f.world.get(Math.floor(W[0]), y - 1, Math.floor(W[2])) & 255] && !(f.world.get(Math.floor(W[0]), y, Math.floor(W[2])) & 255))) y--;
    f.y = y;
    const m = f.m = f.mob('delver', W[0], y, W[2], { yaw: Math.PI / 2 });
    f.steer(m, null);
    const wit = m.wit, live = wit.live.bind(wit);
    delete wit.move; wit.stays = true;
    wit.rising = 28;
    f.floor = y;
    for (let x = -5; x <= 6; x++) for (let z = -5; z <= 5; z++) for (let k = 0; k < 6; k++) f.lit(Math.floor(W[0]) + x, y + k, Math.floor(W[2]) + z, 0, 2, 13);
    for (const [a, b] of [[4, -4], [5, 4], [1, -5]]) { f.put(Math.floor(W[0]) + a, y, Math.floor(W[2]) + b, 'LANTERN', 2); }
    f.when(0.8, () => { // its voice
      const c = f.cam.pos, from = [W[0] + 0.6, y + 2.0, W[2]], d = [c[0] - from[0], c[1] + 0.35 - from[1], c[2] - from[2]], l = Math.hypot(...d), u = d.map((v) => v / l), a = [-u[2], 0, u[0]], b = [u[1] * a[2], u[2] * a[0] - u[0] * a[2], -u[1] * a[0]];
      f.game.audio.play('boom', ...from, 1); f.jolt = 0.8; f.mark('boom');
      for (let i = 1; i < 12; i++) f.when(0.8 + i * 0.012, () => { const r = 0.12 + i * 0.075, k = (i / 11) * (l - 0.3); for (let j = 0; j < 14; j++) { const q = (j / 14) * f.TAU + i * 0.3; f.game.fx.sparkle(...from.map((v, n) => v + u[n] * k + (a[n] * Math.cos(q) + b[n] * Math.sin(q)) * r), 1, [0.35, 2.2, 1.9]); } });
    });
    return { floor: y, around: [[-6, 0], [6, 0], [0, 6], [0, -6]].map(([a, b]) => f.world.get(Math.floor(W[0]) + a, y, Math.floor(W[2]) + b) & 255) };
  },
  frame(f, s) {
    const { m } = f, n = f.hand(s, 1.4);
    m.watch(W[0] + 8, f.y + 1.2, W[2] + 0.5, 10); m.yaw = Math.PI / 2;
    const d = f.jolt !== undefined ? s - f.jolt : 9, roar = 0.35 * f.smooth(0.42, 0.6, s) + (d >= 0 ? Math.exp(-d * 4) : 0), q = f.hand(s, 1.2 + roar * 9, 1 + roar * 11);
    f.cam = { pos: [W[0] + 3.5 - f.smooth(0.35, 0.8, s) * 0.8, f.y + 0.42, W[2] + 0.5], at: [W[0], f.y + f.lerp(1.6, 1.95, f.smooth(0, 0.6, s)), W[2]], fov: 70, cave: 1, ...q };
  },
};
