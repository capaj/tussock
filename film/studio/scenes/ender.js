// Two eyes in the dark wood. Then closer. Then here
import { X, Y, Z } from '../castle.js';
const HOPS = [[0.0, 11.5, 0.05], [0.4, 6.4, -0.16], [0.8, 3.2, 0.12], [1.2, 1.02, 0.0]];
export default {
  query: 'play=survival&seed=7&time=0.86&x=-352&z=-1392&y=80',
  frames: 108, seed: 31, warm: 40,
  setup(f) {
    f.game.clock = Math.round((0.86 - 0.25) * 24000);
    // the darkest place between the trees with some room in front of it
    const px = -352, pz = -1392;
    f.o = [px + 0.5, f.top(px, pz, false) + 1, pz + 0.5];
    for (let d = -1; d < 14; d++) for (let e = -2; e <= 2; e++) { const x = px + e, z = pz - d, y = f.o[1] - 1; for (let k = 0; k < 5; k++) { const id = f.world.get(x, y + 1 + k, z) & 255; if (id && Math.abs(e) < 2) f.put(x, y + 1 + k, z, 'AIR'); } f.put(x, y, z, 'LITTER'); f.put(x, y - 1, z, 'DIRT'); }
    f.stand(f.o[0], f.o[1], f.o[2], 0, 0.1);
    f.game.dress(f.AVATARS[1].look);
    f.hold('aurorite_blade', 'torch'); f.headset(); f.lens = 66;
    const m = f.m = f.mob('lankin', f.o[0], f.o[1], f.o[2] - 11.5, { seed: 0.4 });
    f.hop = HOPS[0];
    f.steer(m, () => ({ at: [f.o[0] + f.hop[2] * f.hop[1], f.o[1], f.o[2] - f.hop[1]], yaw: Math.PI, ground: true }));
    HOPS.slice(1).forEach((h, i) => f.when(h[0], () => {
      const puff = () => { const b = m.body; for (const k of [0.6, 1.4, 2.2]) f.game.fx.sparkle(b.x, f.o[1] + k, b.z, 14, [0.9, 0.3, 2.2]); };
      puff(); f.hop = h; m.body.put(f.o[0] + h[2] * h[1], f.o[1], f.o[2] - h[1]); puff();
      f.game.audio.play('blink', m.body.x, f.o[1] + 1.5, m.body.z, 1);
      if (i === 1) { m.foe = f.player; m.anger = 900; m.say('alert'); }
      f.jolt = h[0]; f.mark('blink');
    }));
    m.wit.stays = true;
  },
  frame(f, s) {
    const b = f.m.body, d = f.jolt !== undefined ? s - f.jolt : 9, k = d >= 0 ? Math.exp(-d * 7) : 0, last = f.smooth(1.18, 1.26, s), n = f.hand(s, 1.2 + k * 3 + last * 7, 1 + last * 9);
    if (s > 0.8) { f.m.anger = 900; f.m.watch(f.o[0], f.o[1] + 1.75, f.o[2], 10); }
    const yaw = f.yawTo(f.o[0], f.o[2], b.x, b.z) * 0.6;
    f.eye = { x: 0, y: 0, z: 0.22 * f.smooth(0.8, 1.3, s), dyaw: n.dyaw + yaw, dpitch: n.dpitch + 0.2 * f.smooth(0.8, 1.0, s) + 0.26 * f.smooth(1.18, 1.3, s) - 0.02, roll: n.roll };
    f.hands = [{ x: 0.3, y: -0.24 + 0.06 * last, z: -0.42 + 0.06 * last, yaw: 0.1, pitch: 0.2 + 0.3 * last, roll: -0.2, tilt: 1.0 }, { x: -0.32, y: -0.14 + 0.03 * k, z: -0.46, yaw: -0.2, pitch: 0.4, roll: 0.15, tilt: 1.0 }];
  },
};
