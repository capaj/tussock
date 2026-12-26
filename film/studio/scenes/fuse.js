// One spark is enough. First person: firesteel, a hiss, and then a look at how many there are
import { EDGE, HEAPS, Y, Z, terrace } from '../mesa.js';
export default {
  query: 'play=survival&seed=7&time=0.722&x=-14&z=-1250&y=112',
  frames: 150, seed: 14, warm: 40,
  setup(f) {
    terrace(f);
    const X = -20.5;
    // one heap right in front
    for (const [x, y, z] of [[0, 0, 0], [1, 0, 0], [0, 0, -1], [1, 0, -1], [0, 1, -1], [0, 1, 0], [-1, 0, -1], [-1, 0, 0]]) f.put(-23 + x, Y + y, Z + z, 'BLAST_KEG');
    f.stand(X, Y, Z + 0.4, Math.PI / 2 + 0.12, -0.32);
    f.game.dress(f.AVATARS[1].look);
    f.hold('firesteel', null); f.headset(); f.lens = 70;
    const at = [-23, Y + 1, Z];
    f.lit(...at, 13, 9);
    for (const t of [0.4, 0.8]) f.when(t, () => { f.game.fx.embers(-21.9, Y + 1.5, Z + 0.45, 22); f.game.audio.play('strikeSteel', -22, Y + 1.5, Z, 1); f.mark('spark'); });
    f.when(0.82, () => { f.put(...at, 'AIR'); f.game.things.prime(...at, 400); const { m } = f.game.things.falling.at(-1); m.vx = m.vz = 0; m.vy = 0.1; f.mark('lit'); });
  },
  frame(f, s) {
    const n = f.hand(s, 1.3), look = f.smooth(1.05, 1.75, s);
    const strike = [0.4, 0.8].reduce((a, t) => { const d = s - t; return a + (d > -0.12 && d < 0.22 ? Math.sin(((d + 0.12) / 0.34) * Math.PI) : 0); }, 0);
    f.eye = { x: 0, y: 0, z: 0, dyaw: n.dyaw + f.lerp(0, 0.22, look), dpitch: n.dpitch + look * 0.36, roll: n.roll };
    f.hands = [{ x: 0.2 - strike * 0.05, y: -0.17 - strike * 0.03 - look * 0.12, z: -0.5 - strike * 0.12 + look * 0.1, yaw: 0.25, pitch: 0.12 - strike * 0.3, roll: -0.2, tilt: 0.7 }, { x: -0.27, y: -0.24 - look * 0.02, z: -0.42 - look * 0.05, yaw: -0.3, pitch: 0.1 + look * 0.5, roll: 0.3, bare: true }];
  },
};
