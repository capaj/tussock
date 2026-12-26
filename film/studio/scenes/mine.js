// First person with headset hands: a pick against a diamond, deep down, with lava behind the rock
const BEAT = 0.4;
export default {
  query: 'play=survival&seed=7&time=0.5&x=315&z=-38',
  frames: 108, seed: 5, warm: 40,
  setup(f) {
    const { player: p } = f, X = 330, Y = 34, Z = -60;
    const rng = new f.Rng(11), n = (x, y, z) => Math.sin(x * 0.9 + z * 0.5) * 0.8 + Math.sin(y * 1.1 + x * 0.4) * 0.6 + Math.sin(z * 0.8 - y * 0.7) * 0.8;
    // a hall in the rock; to the left it goes on to a place where lava falls
    for (let y = -7; y <= 9; y++) for (let z = -26; z <= 9; z++) for (let x = -26; x <= 14; x++) {
      const hall = Math.hypot(x / 9, (y - 0.5) / 4.6, (z + 2) / 7), side = Math.hypot((x + 12) / 11, (y - 0.5) / 6.2, (z + 12) / 10), r = Math.min(hall, side) + n(x, y, z) * 0.07;
      if (r < 1) f.put(X + x, Y + y, Z + z, 'AIR'); else if (r < 1.7) f.put(X + x, Y + y, Z + z, rng.next() < 0.22 ? 'STONE' : rng.next() < 0.05 ? 'COAL_ORE' : 'SLATE');
    }
    for (let z = -26; z <= 9; z++) for (let x = -26; x <= 14; x++) for (let y = -7; y <= -2; y++) { const pit = Math.hypot((x + 13) / 8, (z + 13) / 7) + n(x, 0, z) * 0.06 < 1; f.put(X + x, Y + y, Z + z, pit ? (y > -4 ? 'AIR' : y === -4 ? 'MAGMA' : 'SLATE') : 'SLATE'); }
    for (const [x, z, h] of [[-17, -19, 7], [-9, -21, 6], [-18, -14, 6]]) for (let y = -4; y <= h; y++) f.put(X + x, Y + y, Z + z, 'MAGMA', y === -4 ? 0 : 8);
    // the wall in front of one's nose, with what glitters in it
    for (let y = -2; y <= 5; y++) for (let x = -2; x <= 7; x++) for (let z = -5; z <= -2; z++) if (n(x, y, z) * 0.3 + (z + 3) * 0.5 - (x < 0 ? 0.5 : 0) < 0.75) f.put(X + x, Y + y, Z + z, rng.next() < 0.2 ? 'STONE' : 'SLATE');
    f.face = [X, Y, Z - 2];
    for (let y = -1; y <= 4; y++) for (let x = -1; x <= 6; x++) f.put(X + x, Y + y, Z - 2, (x * 5 + y * 3 & 7) < 2 ? 'STONE' : 'SLATE');
    for (const [x, y] of [[0, 0], [1, 1], [3, 0], [2, -1], [4, 2]]) f.put(X + x, Y + y, Z - 2, 'AURORITE_ORE');
    for (let y = -1; y <= 6; y++) for (let x = -7; x <= -2; x++) for (let z = -8; z <= 0; z++) f.put(X + x, Y + y, Z + z, 'AIR'); f.put(X, Y, Z - 3, 'AURORITE_ORE'); f.put(X, Y, Z - 4, 'SLATE');
    for (const [x, z] of [[-6, -7], [-11, -4]]) { f.put(X + x, Y - 1, Z + z, 'LANTERN'); }
    f.stand(X + 0.75, Y - 1, Z + 0.55, 0.46, -0.04);
    f.game.dress(f.AVATARS[1].look);
    f.hold('aurorite_pick', 'torch');
    f.headset(); f.lens = 74;
    const [bx, by, bz] = f.face;
    f.when(BEAT * 1, () => { f.peck(bx, by, bz, [0, 0, 1], 0.3, 18); f.mark('hit'); });
    f.when(BEAT * 2, () => { f.peck(bx, by, bz, [0, 0, 1], 0.62, 22); f.mark('hit'); });
    f.when(BEAT * 3, () => { f.smash(bx, by, bz); f.game.fx.sparkle(bx + 0.5, by + 0.5, bz + 0.9, 16, [0.6, 2.0, 2.4]); f.mark('break'); });
  },
  frame(f, s) {
    const hit = BEAT, up = { x: 0.36, y: 0.0, z: -0.42, yaw: 0.2, pitch: 0.6, roll: -0.2, tilt: 1.3 }, down = { x: 0.1, y: -0.16, z: -0.82, yaw: 0.22, pitch: -0.08, roll: -0.05, tilt: 0.22 }, back = { x: 0.2, y: -0.15, z: -0.68, yaw: 0.2, pitch: 0.1, roll: -0.1, tilt: 0.55 };
    const keys = [{ t: -0.4, ...back }];
    for (let k = 1; k <= 3; k++) keys.push({ t: k * hit - 0.13, ...up, ease: 'io' }, { t: k * hit, ...down, ease: 'in' }, { t: k * hit + 0.07, ...back, ease: 'out' });
    keys.push({ t: 3 * hit + 0.45, x: 0.32, y: -0.24, z: -0.5, yaw: 0.1, pitch: 0.2, tilt: 1.1 });
    const jolt = [1, 2, 3].reduce((a, k) => { const d = s - k * hit; return d >= 0 ? a + Math.exp(-d * 16) * Math.cos(d * 60) * (k === 3 ? 1.8 : 1) : a; }, 0), h = f.hand(s, 1.2);
    f.eye = { y: -0.006 * jolt, z: -s * 0.09, dyaw: h.dyaw, dpitch: h.dpitch - jolt * 0.014, roll: h.roll + jolt * 0.008 };
    f.hands = [f.pose(keys, s), { x: -0.36 + Math.sin(s * 2.1) * 0.01, y: -0.17 + Math.sin(s * 2.7) * 0.01, z: -0.55, yaw: -0.15, pitch: 0.3, roll: 0.12, tilt: 1.05 }];
  },
};
