// The first thing one sees: the sun over the lake, and one's own hands
const P = [-329.5, -1289.5], YAW = -2.12;
export default {
  query: 'play=survival&seed=7&time=0.27&x=-330&z=-1290&y=72',
  frames: 192, seed: 3, warm: 60,
  setup(f) {
    f.game.clock = Math.round((0.274 - 0.25) * 24000);
    // a small landing stage towards the sun
    let y = 90; while (y > 40 && !f.B.WET[f.world.get(-330, y, -1290) & 255] && !f.B.SOLID[f.world.get(-330, y, -1290) & 255]) y--;
    const top = f.y = y + 1, dx = -Math.sin(YAW), dz = -Math.cos(YAW), seen = new Set();
    for (let d = -6; d <= 7; d += 0.4) for (let e = -1.2; e <= 1.2; e += 0.4) seen.add(`${Math.floor(P[0] + dx * d - dz * e)},${Math.floor(P[1] + dz * d + dx * e)}`);
    for (const k of seen) { const [x, z] = k.split(',').map(Number); f.put(x, top, z, 'OAK_PLANKS'); for (let u = 1; u < 6; u++) f.put(x, top + u, z, 'AIR'); }
    for (const [d, e] of [[6.6, -1.5], [6.6, 1.5], [2.2, 1.7], [2.2, -1.7]]) { const x = Math.floor(P[0] + dx * d - dz * e), z = Math.floor(P[1] + dz * d + dx * e); for (let u = -4; u <= 1; u++) f.put(x, top + u, z, 'OAK_LOG'); f.put(x, top + 2, z, 'LANTERN'); }
    f.stand(P[0], top + 1, P[1], YAW, 0.05);
    f.game.dress(f.AVATARS[1].look);
    f.hold(null); f.headset(); f.lens = 70;
    f.when(1.6, () => { f.hold(null, 'torch'); const c = f.engine.cam.pos; f.game.audio.play('pop', c.x, c.y - 0.3, c.z, 0.8); f.mark('torch'); });
    f.when(2.0, () => { f.hold('aurorite_pick', 'torch'); const c = f.engine.cam.pos; f.game.audio.play('pop', c.x, c.y - 0.3, c.z, 0.8); f.mark('pick'); });
    return { top, under: f.world.get(-330, y, -1290) & 255 };
  },
  frame(f, s) {
    const n = f.hand(s, 1.5, 0.9), up = f.smooth(0.05, 0.75, s), turn = f.smooth(0.7, 1.25, s), grip = f.smooth(1.4, 1.6, s), pick = f.smooth(1.85, 2.0, s), lift = f.smooth(2.25, 2.7, s);
    f.eye = { x: 0, y: 0, z: -0.12 * f.smooth(0, 3.2, s), dyaw: n.dyaw + 0.03 * Math.sin(s * 0.8), dpitch: n.dpitch - 0.13 * f.smooth(0.3, 0.9, s) + 0.11 * f.smooth(1.9, 2.6, s), roll: n.roll };
    const sway = Math.sin(s * 2.2) * 0.008;
    f.hands = [
      { x: 0.2 - 0.05 * pick + 0.02 * lift, y: f.lerp(-0.62, -0.2, up) + sway - 0.075 * pick + 0.05 * lift, z: -0.52 - 0.1 * pick, yaw: 0.25 - 0.1 * pick, pitch: 0.55 - 0.15 * turn + 0.12 * lift, roll: f.lerp(-0.2, -1.5, turn) * (1 - pick) - 0.2 * pick, tilt: 1.0 + 0.1 * pick, bare: s < 1.99 },
      { x: -0.2 - 0.05 * grip, y: f.lerp(-0.62, -0.2, up) - sway + 0.03 * lift, z: -0.52, yaw: -0.25 + 0.1 * grip, pitch: 0.55 - 0.15 * turn, roll: f.lerp(0.2, 1.5, turn) * (1 - grip) + 0.1 * grip, tilt: 1.0, bare: s < 1.59 },
    ];
  },
};
