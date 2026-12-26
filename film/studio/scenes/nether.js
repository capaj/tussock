// The other side: down over a sea of lava, with ghasts that spit fire
const N = 786432, WAY = [[-1, N - 34, 74, -8], [0, N - 6, 69, -7], [0.5, N + 13, 59, -6], [1.0, N + 34, 47, -7], [1.5, N + 57, 40, -5], [2.0, N + 80, 41, -9], [2.6, N + 106, 52, -14]];
export default {
  query: 'play=creative&seed=7&x=786470&z=0&y=80',
  frames: 144, seed: 79, warm: 40,
  setup(f) {
    f.away(N + 40, 92, 0);
    f.h = f.hero(N - 34, 74, -8, { gear: [null, 'elytra', 'iron_leggings', 'iron_boots'], item: null, grounded: false, gliding: true });
    // more lava that falls, close to where he comes through
    for (const [x, z, top] of [[24, 4, 88], [25, 4, 88], [47, -16, 72], [48, -16, 72], [47, -17, 72], [66, 5, 80], [67, 5, 80], [94, -26, 84], [95, -26, 84]]) for (let y = 32; y < top; y++) if (!(f.world.get(N + x, y, z) & 255)) f.put(N + x, y, z, 'MAGMA', 8);
    f.g = [[48, 54, -23, 0.9], [72, 50, 9, 2.2], [101, 47, -15, 1.57]].map(([x, y, z, yaw], i) => {
      const m = f.mob('dirge', N + x, y, z, { seed: 0.2 + i * 0.3 });
      f.steer(m, (s) => ({ at: [N + x, y + Math.sin(s * 2 + i) * 0.5, z], yaw: f.yawTo(N + x, z, ...f.course(WAY, s).at.filter((_, k) => k !== 1)), ground: false })); m.foe = f.player; m.anger = 900;
      const free = (a, b, c) => { for (let u = -2; u <= 2; u++) for (let v = -2; v <= 2; v++) for (let w = -2; w <= 2; w++) if (f.world.get(N + x + a + u, y + b + v, z + c + w) & 255) return false; return true; }; // rock close by would get stripes
      for (let a = -2; a <= 2; a++) for (let b = -3; b <= 5; b++) for (let c = -2; c <= 2; c++) if (free(a, b, c)) f.lit(N + x + a, y + b, z + c, 0, 12);
      return m;
    });
    for (const [x, y, z] of [[38, 53, 3], [52, 46, -13], [70, 44, -1]]) { const m = f.mob('kindler', N + x, y, z, { seed: x * 0.01 }); f.steer(m, (s) => ({ at: [N + x, y + Math.sin(s * 3 + x) * 0.4, z], yaw: f.yawTo(N + x, z, ...f.course(WAY, s).at.filter((_, k) => k !== 1)), ground: false })); m.foe = f.player; m.anger = 900; }
    const spit = (g, from, hit, ahead, side) => f.when(from, () => { // meant for him, and into the lava next to him
      const m = f.g[g], b = m.body, p = f.course(WAY, hit).at, to = [p[0] + ahead, 31.9, p[2] + side], x = b.x, y = b.y + 1.6, z = b.z, n = (hit - from) * 20;
      m.begin(12); m.say('alert');
      f.game.things.shoot({ kind: 'fireball', x, y, z, vx: (to[0] - x) / n, vy: (to[1] - y) / n, vz: (to[2] - z) / n, by: m, damage: 0, keep: false });
      f.game.audio.play('fireball', x, y, z, 1);
      f.when(hit, () => { f.fireball(to[0], to[1] + 1.5, to[2], 7, { light: 2.2, glow: 0.3, n: 30, life: 0.9 }); f.game.fx.embers(to[0], to[1] + 1, to[2], 90); f.game.fx.smoke(to[0], to[1] + 2, to[2], 8); f.game.audio.play('blast', ...to, 0.9); f.jolt = hit; f.mark('blast'); });
    });
    spit(0, 0.25, 0.8, 19, -7); spit(1, 0.7, 1.2, 18, 7); spit(2, 1.05, 1.6, 17, -4);
  },
  frame(f, s, i, k) {
    const c = f.course(WAY, s), b = f.course(WAY, s - 0.075), { h } = f, d = f.jolt !== undefined ? s - f.jolt : 9, j = d >= 0 ? Math.exp(-d * 6) : 0, n = f.hand(s, 2 + j * 9, 2 + j * 6), R = [Math.cos(c.yaw), 0, -Math.sin(c.yaw)], roll = Math.sin(s * 2.6) * 0.22, side = 1.2 - s * 0.8;
    Object.assign(h, { x: c.at[0], y: c.at[1], z: c.at[2], yaw: c.yaw + Math.sin(s * 2.6) * 0.1, pitch: c.pitch * 0.85, boosting: true });
    if (k === 0 && i % 2 === 0) f.engine.fx.wake(c.at[0] - c.dir[0], c.at[1] + 0.4 - c.dir[1], c.at[2] - c.dir[2], c.dir[0] * 0.8, c.dir[1] * 0.8, c.dir[2] * 0.8);
    f.cam = { pos: [b.at[0] - b.dir[0] * 1.1 + R[0] * side, b.at[1] - b.dir[1] * 1.1 + 1.6, b.at[2] - b.dir[2] * 1.1 + R[2] * side], at: [c.at[0] + c.dir[0] * 7, c.at[1] + c.dir[1] * 7 + 1.1, c.at[2] + c.dir[2] * 7], fov: 68, ...n, roll: n.roll + roll * 0.4 };
  },
};
