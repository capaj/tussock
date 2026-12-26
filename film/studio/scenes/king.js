// The barrow king above the field, and three mouths that spit
import { field, whole, X, Y, Z } from '../castle.js';
const P = [X + 0.5, Z - 19], K = [X + 2.1, Z - 26.2];
export default {
  query: 'play=creative&seed=7&time=0.80&x=-310&z=-1370&y=90',
  frames: 108, seed: 47, warm: 60,
  setup(f) {
    whole(f); field(f);
    f.away(X + 0.5, Y + 40, Z);
    f.game.clock = Math.round((0.80 - 0.25) * 24000);
    for (const [x, z] of [[-6, -7], [6, -8], [-9, -14], [9, -15]]) f.put(X + x, Y, Z - 19 + z, 'CAMPFIRE');
    for (const [x, z] of [[-3, 2], [4, 2]]) { f.put(X + x, Y, Z - 19 + z, 'FENCE'); f.put(X + x, Y + 1, Z - 19 + z, 'LANTERN'); }
    f.h = f.hero(P[0], Y, P[1], { aside: 'shield' });
    const k = f.k = f.mob('barrow_king', K[0], Y + 2.7, K[1], {});
    k.wit.stays = true;
    f.steer(k, (s) => ({ at: [K[0] + Math.sin(s * 1.1) * 0.5, Y + 2.7 + Math.sin(s * 2.1) * 0.3, K[1] + f.smooth(0, 1.6, s) * 1.6], yaw: Math.PI, ground: false }));
    f.when(0, () => { f.game.fx.bolt(K[0] - 5, Y, K[1] - 9, 5); f.game.audio.play('thunder', K[0], Y + 20, K[1], 1); k.say('howl'); f.mark('bolt'); });
    const spit = (t, side, to) => { f.when(t - 0.3, () => k.begin(12)); f.when(t, () => { const b = k.body, x = b.x + side, y = b.y + 2.8, z = b.z + 0.7, d = Math.hypot(to[0] - x, to[1] - y, to[2] - z), v = 1.05; f.game.things.shoot({ kind: 'skull', x, y, z, vx: ((to[0] - x) / d) * v, vy: ((to[1] - y) / d) * v, vz: ((to[2] - z) / d) * v, by: k, damage: 0, keep: false }); f.game.audio.play('spat', x, y, z, 0.9); f.mark('spit'); }); const b0 = [K[0], Y + 5.6, K[1] + 1], far = Math.hypot(to[0] - b0[0], to[1] - b0[1], to[2] - b0[2]) / 1.05 / 20; f.when(t + far, () => { f.fireball(to[0], Y + 0.4, to[2], 2.8, { light: 1.7, glow: 0.35 }); f.game.audio.play('blast', to[0], Y, to[2], 0.8); f.jolt = t + far; f.mark('hit'); }); };
    spit(0.02, -1, [P[0] - 3.6, Y, P[1] - 3.6]); spit(0.42, 1, [P[0] + 4.6, Y, P[1] - 4.2]); spit(0.82, 0, [P[0] - 2.1, Y, P[1] - 1.4]);
    for (let x = -2; x <= 5; x++) for (let z = -12; z <= -3; z++) for (let y = 2; y < 8; y++) f.lit(X + x, Y + y, Z - 19 + z, 3, 9, 5);
  },
  frame(f, s) {
    const d = f.jolt !== undefined ? s - f.jolt : 9, k = d >= 0 ? Math.exp(-d * 7) : 0, n = f.hand(s, 1.5 + k * 8, 1 + k * 8);
    Object.assign(f.h, { yaw: 0.06, pitch: 0.25, swing: 0 });
    f.k.watch(P[0], Y + 1.4, P[1], 10);
    f.cam = { pos: [P[0] + 0.55 + s * 0.1, Y + 0.42, P[1] + 2.5 - s * 0.2], at: [P[0] + 0.85, Y + 2.75, P[1] - 4.5], fov: 68, ...n };
  },
};
