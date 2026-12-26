// Out of the cherry trees with the sun behind it, and over the camera
import { clearing } from '../castle.js';
const A = [388, -1132], D = [-0.7413, -0.6712], S = [-D[1], D[0]], at = (u, v = 0) => [A[0] + D[0] * u + S[0] * v, A[1] + D[1] * u + S[1] * v];
const LEAP = 0.8; // seconds until its wings open
export default {
  query: 'play=creative&seed=7&x=375&z=-1140&y=100',
  frames: 126, seed: 21, warm: 70, lead: 12,
  setup(f) {
    const off = (x, z) => Math.abs((x - A[0]) * S[0] + (z - A[1]) * S[1]), on = (x, z) => (x - A[0]) * D[0] + (z - A[1]) * D[1];
    clearing(f, 350, -1172, 396, -1122, (x, z) => off(x, z) < 3.4 && on(x, z) > -6 && on(x, z) < 60);
    f.away(372, 130, -1150);
    f.game.clock = Math.round((0.288 - 0.25) * 24000);
    const r = new f.Rng(8);
    f.foot = 80;
    for (let u = -14; u < 44; u += 0.5) for (let v = -9; v <= 9; v += 0.5) {
      const [x, z] = at(u, v).map(Math.floor), h = f.top(x, z, false);
      if (Math.abs(v) < 3.2) { for (let y = Math.min(h, 79); y <= Math.max(h, 79); y++) f.put(x, y, z, y === 79 ? 'TURF' : y < 79 ? 'DIRT' : 'AIR'); for (let y = 80; y < 84; y++) if (f.world.get(x, y, z) & 255) f.put(x, y, z, 'AIR'); if (v < -1.6 && r.chance(0.2)) f.put(x, 80, z, r.chance(0.6) ? 'TALLGRASS' : 'FLOWER', 1); else if (v > 2.2 && r.chance(0.3)) f.put(x, 80, z, 'TALLGRASS'); }
    }
    const m = f.m = f.mob('pegasus', ...[at(-14)[0], 80, at(-14)[1]], { seed: 0.4 });
    m.saddled = true; m.owner = f.player.name;
    f.run_ = (s) => (s < LEAP ? 1 + s * 13.5 : 1 + LEAP * 13.5 + (s - LEAP) * 15);
    for (let u = -16; u < 46; u += 0.5) for (let v = -2.5; v <= 2.5; v += 0.5) { const [x, z] = at(u, v).map(Math.floor); for (let y = 80; y < 90; y++) f.lit(x, y, z, 15, 8); }
    f.rise = (s) => { const k = Math.max(0, s - LEAP); return k * 3.6 + k * k * 5; };
    f.steer(m, (s) => { const [x, z] = at(f.run_(s)); return { at: [x, 80 + f.rise(s), z], yaw: Math.atan2(-D[0], -D[1]), ground: s < LEAP }; });
    f.h = f.hero(A[0], 80, A[1], { rides: m, item: null, gear: [null, null, 'iron_leggings', 'iron_boots'], turned: 0 });
    f.when(LEAP - 0.02, () => { const b = m.body; f.game.fx.feathers(b.x, b.y + 1.3, b.z, 6, 'hen'); f.game.fx.dust(b.x, b.y, b.z, f.B.TURF, 16); f.game.audio.play('flap', b.x, b.y + 1, b.z, 1); m.say('alert'); f.mark('leap'); });
  },
  frame(f, s, i) {
    const { m, h, game } = f, n = f.hand(s, 2.2, 2), u = f.run_(s), camU = 10.2 + Math.min(s, 0.9) * 7.6 + f.smooth(0.9, 1.5, s) * 1.2, [cx, cz] = at(camU, 1.15 - s * 0.25), [x, z] = at(u), y = 80 + f.rise(s);
    Object.assign(h, { pitch: 0.05, greet: 0 });
    if (i % 3 === 0 && s < LEAP) game.fx.dust(x - D[0] * 0.5, 80.1, z - D[1] * 0.5, f.B.TURF, 2);
    f.cam = { pos: [cx, 80.55 + f.smooth(0.6, 1.4, s) * 0.5, cz], at: [x, y + 1.35 + f.smooth(LEAP, LEAP + 0.5, s) * 0.5, z], fov: 54, ...n };
  },
};
