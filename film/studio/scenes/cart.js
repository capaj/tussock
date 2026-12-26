// Hands up: a cart goes over the edge into a hall full of lava. The cart itself runs as it does in the game, at its own speed.
const X = 330, Y = 46, EDGE = -64, FLOOR = 26, DROP = 13;
// the world runs faster on the way down
const rate = (u) => { const k = Math.min(1, Math.max(0, (u - 0.72) / 0.35)); return 1 + 1.15 * k * k * (3 - 2 * k); };
const time = (s) => { let t = 0; const n = 60; for (let i = 0; i < n; i++) t += rate(((i + 0.5) / n) * s) * (s / n); return t; };
export default {
  query: 'play=survival&seed=7&time=0.5&x=315&z=-38',
  frames: 120, seed: 17, warm: 40, time,
  setup(f) {
    const { player: p, game } = f, r = new f.Rng(23), n = (x, y, z) => Math.sin(x * 0.31 + z * 0.17) * 0.9 + Math.sin(y * 0.43 + x * 0.21) * 0.7 + Math.sin(z * 0.29 - y * 0.23) * 0.9 + Math.sin(x * 0.83 + y * 0.71 + z * 0.77) * 0.35;
    // the hall
    const hall = (x, y, z) => Math.hypot((x - X) / 27, (y - 40) / 19, (z + 88) / 29) + n(x, y, z) * 0.07;
    for (let y = FLOOR - 3; y <= 60; y++) for (let z = -122; z <= -54; z++) for (let x = X - 32; x <= X + 32; x++) {
      const k = hall(x, y, z);
      if (z > -62 && Math.abs(x - X) < 7) { if (y >= Y - 3 && y <= Y + 6) f.put(x, y, z, r.next() < 0.25 ? 'STONE' : 'SLATE'); continue; }
      if (k < 1) f.put(x, y, z, y < FLOOR ? 'SLATE' : y === FLOOR ? 'MAGMA' : 'AIR'); else if (k < 1.12) f.put(x, y, z, r.next() < 0.2 ? 'STONE' : r.next() < 0.012 ? 'AURORITE_ORE' : 'SLATE');
    }
    for (let i = 0; i < 26; i++) { const x = X + Math.round(r.range(-22, 22)), z = -88 + Math.round(r.range(-24, 24)), h = Math.round(r.range(0, 5)); if (Math.abs(x - X) > 4) for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (Math.hypot(a, b) < 2.4 - r.next()) for (let y = FLOOR; y <= FLOOR + h - Math.abs(a) - Math.abs(b); y++) f.put(x + a, y, z + b, 'BASALT'); } // islands
    const roof = (x, z) => { let y = 36; while (y < 60 && !(f.world.get(x, y, z) & 255)) y++; return y - 1; };
    for (let i = 0; i < 60; i++) { const x = X + Math.round(r.range(-24, 24)), z = -86 + Math.round(r.range(-24, 24)), y = roof(x, z); if (y < 41 || (Math.abs(x - X) < 3 && z > -72)) continue; const k = r.next(), l = Math.round(r.range(1, 5)); for (let u = 0; u < l; u++) f.put(x, y - u, z, k < 0.45 ? 'GLOWCRYSTAL' : 'SLATE'); if (k < 0.45) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (r.chance(0.6)) f.put(x + a, y, z + b, 'GLOWCRYSTAL'); }
    for (const [x, z] of [[-5, -73], [-6, -73], [-5, -74], [6, -79], [7, -79], [6, -80], [-5, -86], [-6, -86], [-5, -87], [11, -70], [12, -70], [-17, -88], [-18, -88], [18, -96], [4, -108], [5, -108], [-7, -106], [-6, -106]]) for (let y = FLOOR, t = roof(X + x, z); y <= t; y++) f.put(X + x, y, z, 'MAGMA', y === FLOOR ? 0 : 8);
    // the tunnel
    for (let z = -61; z <= -40; z++) for (let x = -2; x <= 2; x++) for (let y = -1; y <= 3; y++) f.put(X + x, Y + y, z, y < 0 ? 'OAK_PLANKS' : Math.abs(x) > 1 ? (r.next() < 0.3 ? 'STONE' : r.next() < 0.06 ? 'AURORITE_ORE' : 'SLATE') : y < 3 ? 'AIR' : 'SLATE');
    for (let z = -61; z <= -40; z += 3) { for (const x of [-1, 1]) for (let y = 0; y <= 1; y++) f.put(X + x, Y + y, z, 'FENCE'); for (let x = -1; x <= 1; x++) f.put(X + x, Y + 2, z, 'OAK_PLANKS'); if ((z + 61) % 6 === 3) f.put(X + 1, Y + 2, z - 1, 'LANTERN', 1); }
    // the track, on stilts
    const way = (z) => (z > EDGE ? Y : z > EDGE - DROP ? Y - (EDGE - z) - 1 : Y - DROP);
    for (let z = -40; z >= -116; z--) {
      const y = way(z), down = z <= EDGE && z > EDGE - DROP, out = z < -61;
      if (out) { for (let x = -1; x <= 1; x++) for (let u = 0; u < 5; u++) f.put(X + x, y + u, z, 'AIR'); for (let x = -1; x <= 1; x++) f.put(X + x, y - 1, z, 'OAK_PLANKS'); if (z % 4 === 0) for (const x of [-1, 1]) for (let u = y - 2; u >= FLOOR - 1; u--) f.put(X + x, u, z, 'OAK_LOG'); if (z % 3 === 0) for (const x of [-1, 1]) { f.put(X + x, y, z, 'FENCE'); f.put(X + x, y + 1, z, (z / 3 + x) % 2 ? 'FENCE' : 'LANTERN'); } }
      f.put(X, y, z, 'RAIL', down ? 5 : 0);
    }
    p.mode = 'survival'; p.flying = false;
    const c = f.c = game.rides.launch('cart', X + 0.5, Y + 0.2, EDGE + 8.5, 0);
    f.stand(X + 0.5, Y, EDGE + 8.5, 0, -0.06);
    f.on = game.rides.mount(c, p);
    game.dress(f.AVATARS[1].look);
    f.hold(null); f.headset(); f.lens = 84;
    return { on: f.on, rail: !!c.rail };
  },
  frame(f, s) {
    const { c, player: p } = f, n = f.hand(s, 2.4, 3), off = f.smooth(0.72, 0.95, s), fall = f.smooth(0.8, 1.2, s);
    if (s < -0.19) { c.rail = { x: X, y: Y, z: EDGE + 8, t: 0.5 }; c.v = 0; } else if (c.v < 0.4) c.v = 0.4;
    p.yaw = 0; p.pitch = f.lerp(-0.03, -0.46, f.smooth(0.6, 0.98, s)) + f.smooth(1.2, 1.6, s) * 0.42;
    const rattle = Math.sin(s * 71) * 0.004 + Math.sin(s * 43) * 0.004;
    f.eye = { y: rattle, dyaw: n.dyaw + 0.05 * Math.sin(s * 1.7), dpitch: n.dpitch, roll: n.roll };
    const up = f.smooth(-0.3, 0.6, s), shake = Math.sin(s * 23) * 0.012 * fall;
    f.hands = [
      { x: 0.25 + 0.05 * up + 0.02 * fall, y: f.lerp(-0.3, -0.1, up) + 0.05 * off + shake, z: f.lerp(-0.46, -0.37, up), yaw: -0.12, pitch: f.lerp(0.45, 1.0, up), roll: -1.4, tilt: 1.0, bare: true },
      { x: -0.25 - 0.05 * up - 0.02 * fall, y: f.lerp(-0.3, -0.11, up) + 0.06 * off - shake, z: f.lerp(-0.46, -0.37, up), yaw: 0.12, pitch: f.lerp(0.45, 0.96, up), roll: 1.4, tilt: 1.0, bare: true },
    ];
  },
};
