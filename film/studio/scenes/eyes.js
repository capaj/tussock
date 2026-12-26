// The twelfth eye
const P = [369, 15, -1319];
export default {
  query: 'play=creative&seed=7&x=369&z=-1312&y=18',
  frames: 60, seed: 83, warm: 30,
  async setup(f) {
    f.player.mode = 'survival';
    const all = [];
    for (let x = -5; x <= 5; x++) for (let y = -3; y <= 3; y++) for (let z = -5; z <= 5; z++) { const v = f.world.get(P[0] + x, P[1] + y, P[2] + z); if ((v & 255) === f.B.END_FRAME) all.push([P[0] + x, P[1] + y, P[2] + z, v]); }
    const mid = [0, 2].map((i) => all.reduce((a, q) => a + q[i], 0) / all.length), near = all.reduce((a, q) => (q[2] > a[2] + 0.5 || (q[2] > a[2] - 0.5 && Math.abs(q[0] - mid[0]) < Math.abs(a[0] - mid[0])) ? q : a));
    for (const q of all) f.world.set(q[0], q[1], q[2], q === near ? f.B.voxel(f.B.END_FRAME, (q[3] >> 8) & 3) : f.B.voxel(f.B.END_FRAME, ((q[3] >> 8) & 3) | 4));
    f.near = near;
    let y = near[1]; const z = near[2] + 1.9;
    while (y > 4 && !(f.B.SOLID[f.world.get(near[0], y - 1, Math.floor(z)) & 255])) y--;
    f.stand(near[0] + 0.5, y, z, 0, -0.42);
    f.game.dress(f.AVATARS[1].look);
    f.hold('ender_eye'); f.headset(); f.lens = 72;
    f.when(0.4, () => { f.hold(null); f.world.set(near[0], near[1], near[2], f.B.voxel(f.B.END_FRAME, ((near[3] >> 8) & 3) | 4)); f.game.audio.play('eyeSet', near[0] + 0.5, near[1] + 1, near[2] + 0.5, 1); f.game.fx.sparkle(near[0] + 0.5, near[1] + 1.1, near[2] + 0.5, 14, [0.5, 2.0, 1.3]); f.mark('eye'); f.jolt = 0.4; });
    return { all: all.length, near, y, mid };
  },
  frame(f, s) {
    const d = f.jolt !== undefined ? s - f.jolt : 9, k = d >= 0 ? Math.exp(-d * 6) : 0, n = f.hand(s, 1.4 + k * 6, 1 + k * 6), go = f.smooth(-0.1, 0.38, s), away = f.smooth(0.42, 0.62, s), dive = f.smooth(0.6, 1.0, s);
    f.eye = { x: 0, y: 0.05 - dive * 0.3, z: -0.1 * go - 0.9 * dive, dyaw: n.dyaw, dpitch: n.dpitch - 0.1 * dive, roll: n.roll };
    f.hands = [{ x: f.lerp(0.3, 0.05, go) + away * 0.25, y: f.lerp(-0.12, -0.42, go) - away * 0.12, z: f.lerp(-0.45, -0.95, go) + away * 0.3, yaw: 0.1, pitch: f.lerp(0.5, -0.35, go), roll: 0, tilt: 0.9, bare: s > 0.4 }, { x: -0.36, y: -0.34, z: -0.5, yaw: -0.2, pitch: 0.3, roll: 0.2, tilt: 1, bare: true }];
  },
};
