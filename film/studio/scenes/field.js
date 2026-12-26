// And what the arrow was meant for: three heaps of TNT among them, on three beats
import { field, whole, X, Y, Z } from '../castle.js';
const HEAPS = [[0, -26.5, -5.5], [0.6, -32.5, 6.5], [1.2, -38.5, -2.5]], P = [X + 1.5, Y + 7, Z - 10.6];
export default {
  query: 'play=creative&seed=7&time=0.80&x=-310&z=-1360&y=90',
  frames: 108, seed: 67, warm: 60,
  setup(f) {
    whole(f); field(f);
    f.away(X + 0.5, Y + 40, Z);
    f.game.clock = Math.round((0.80 - 0.25) * 24000);
    f.h = f.hero(P[0], P[1], P[2], { item: 'bow', yaw: 0 });
    for (const [x, z] of [[-9, -20], [9, -22], [-12, -38], [12, -40]]) f.put(X + x, Y, Z + z, 'CAMPFIRE');
    for (let x = -2; x <= 2; x++) for (let y = 7; y < 10; y++) for (let z = -12; z <= -9; z++) f.lit(X + x, Y + y, Z + z, 3, 9);
    const r = new f.Rng(12), all = [];
    for (const [, z, x] of HEAPS) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let y = 0; y < (a || b ? 2 : 3); y++) f.put(X + Math.floor(x) + a, Y + y, Z + Math.floor(z) + b, 'BLAST_KEG');
    for (let i = 0; i < 40; i++) { const x = X + r.range(-13, 13), z = Z - 19 - r.range(0, 23); if (HEAPS.some(([, hz, hx]) => Math.hypot(X + hx - x, Z + hz - z) < 2.6)) continue; const m = f.mob(['zombie', 'skeleton', 'zombie', 'moonstruck', 'zombie', 'spider'][i % 6], x, Y, z, { coat: i % 3, seed: r.next() }); f.steer(m, (s) => ({ at: [x, Y, z + s * 1.3], yaw: Math.PI, ground: true })); all.push(m); }
    for (const [, z, x] of HEAPS) for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) for (let y = 0; y < 9; y++) f.lit(X + Math.floor(x) + a, Y + y, Z + Math.floor(z) + b, 4, 11);
    HEAPS.forEach(([t, z, x], i) => f.when(t, () => {
      const at = [X + x, Y + 1, Z + z], fx = Math.floor(x), fz = Math.floor(z);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let y = 0; y < 3; y++) f.put(X + fx + a, Y + y, Z + fz + b, 'AIR');
      for (const [a, b, c, k] of [[0, 0.4, 0, 1.6], [1.6, 0.2, 1.1, 1.0], [-1.6, 1.0, -1.0, 1.1], [0.3, 2.8, 0.3, 0.9]]) f.fireball(at[0] + a, at[1] + b, at[2] + c, 4.6 * k, { light: k > 1.5 ? 4.5 : 0, life: 0.6 + 0.3 * k, glow: 0.5 });
      f.game.fx.embers(...at, 60); f.debris(...at, 16, ['DIRT', 'TURF', 'DIRT', 'PATH'], { out: 0.45, up: 0.7 });
      f.game.audio.play('blast', ...at, 1); f.mark('blast'); f.jolt = t;
      for (const m of all) { const d = Math.hypot(m.body.x - at[0], m.body.z - at[2]); if (!m.dead && d < 8.5) f.blow(m, [at[0], at[2]], 1.5 - d * 0.1, { up: 1.15 - d * 0.07 + r.next() * 0.2, still: true }); }
    }));
  },
  frame(f, s) {
    const d = f.jolt !== undefined ? s - f.jolt : 9, k = d >= 0 ? Math.exp(-d * 6) : 0, n = f.hand(s, 1.2 + k * 9, 1 + k * 9);
    Object.assign(f.h, { draw: -1, pitch: -0.2, swing: 0, yaw: 0 });
    f.cam = { pos: [X + 3.6 - s * 0.2, Y + 1.0, Z - 47.5 - s * 0.4], at: [X + 0.6, Y + 7.6, Z - 20], fov: 64, ...n };
  },
};
