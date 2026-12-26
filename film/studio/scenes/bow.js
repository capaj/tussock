// On the wall above the gate: a burning arrow, drawn and loosed
import { field, whole, X, Y, Z } from '../castle.js';
const P = [X + 1.5, Y + 7, Z - 10.6], LOOSE = 1.0;
export default {
  query: 'play=creative&seed=7&time=0.80&x=-310&z=-1350&y=90',
  frames: 84, seed: 61, warm: 40,
  setup(f) {
    whole(f); field(f);
    f.away(X + 0.5, Y + 40, Z);
    f.game.clock = Math.round((0.80 - 0.25) * 24000);
    f.h = f.hero(P[0], P[1], P[2], { item: 'bow', yaw: 0.0 });
    f.put(X + 3, Y + 7, Z - 9, 'LANTERN'); f.put(X - 1, Y + 8, Z - 12, 'LANTERN'); f.put(X + 3, Y + 8, Z - 12, 'LANTERN'); f.put(X + 1, Y + 6, Z - 13, 'LANTERN');
    for (let x = -2; x <= 2; x++) for (let y = 7; y < 10; y++) for (let z = -12; z <= -9; z++) f.lit(X + x, Y + y, Z + z, 3, 11);
    f.game.fx.more.push((q) => { if (f.now < LOOSE) { const [x, y, z] = f.tip(); f.game.fx.flame(q, x, y - 0.1, z, 0.17, 0.3, 1); f.game.fx.halo(q, x, y, z, 0.5, [1, 0.45, 0.12], 0.4); } });
    f.tip = () => { const k = f.h.draw < 0 ? 0 : f.h.draw, p = f.h.pitch, reach = 0.98 - 0.32 * k; return [P[0] + 0.24, P[1] + 1.38 + Math.sin(p) * reach, P[2] - Math.cos(p) * reach]; };
    f.when(0.05, () => f.game.audio.play('draw', ...P, 1));
    f.when(LOOSE, () => { const [x, y, z] = f.tip(); f.game.audio.play('bow', x, y, z, 1); f.game.things.shoot({ kind: 'arrow', x, y, z, vx: 0.25, vy: -0.42, vz: -2.6, by: null, damage: 0, keep: false, fire: 200 }); f.mark('loose'); f.jolt = LOOSE; });
  },
  frame(f, s) {
    const d = f.jolt !== undefined ? s - f.jolt : 9, k = d >= 0 ? Math.exp(-d * 12) : 0, n = f.hand(s, 1 + k * 5);
    Object.assign(f.h, { draw: s < LOOSE ? f.lerp(0.05, 1, f.smooth(-0.1, 0.6, s)) : -1, pitch: -0.14, swing: 0, yaw: 0 });
    f.cam = { pos: [P[0] + 0.5 - s * 0.08, P[1] + 1.52, P[2] - 2.15 + 0.15 * s], at: [P[0] - 0.02, P[1] + 1.4, P[2]], fov: 37, ...n };
  },
};
