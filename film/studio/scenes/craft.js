// The workbench as one sees it with a headset on: two diamonds, a stick, and there is the sword
const YAW = 1.12;
export default {
  query: 'play=survival&seed=7&time=0.36&x=315&z=-38&peaceful',
  frames: 204, seed: 29, warm: 30,
  async setup(f) {
    const { player: p, game, world } = f, X = 315.5, Z = -38.5, y = f.top(X, Z) + 1;
    f.stand(X, y, Z, YAW, -0.08);
    game.dress(f.AVATARS[1].look);
    game.mobs.list.length = 0;
    for (const [kind, far, aside, turn] of [['lopkin', 4.6, -2.6, 2.5], ['shagbrow', 5.4, -0.6, 2.7], ['horse', 8.6, -3.6, 0.9]]) {
      const x = X - Math.sin(YAW) * far + Math.cos(YAW) * aside, z = Z - Math.cos(YAW) * far - Math.sin(YAW) * aside, m = f.mob(kind, x, f.top(x, z) + 1, z, { coat: 0, yaw: Math.atan2(X - x, Z - z) + turn - Math.PI });
      m.stray = false; m.halt?.(); f.steer(m, () => ({ at: [x, f.top(x, z) + 1, z], yaw: null, ground: true }));
    }
    const bench = [Math.floor(X - Math.sin(YAW - 0.7) * 1.9), y, Math.floor(Z - Math.cos(YAW - 0.7) * 1.9)];
    f.put(...bench, 'WORKBENCH');
    [null, ['iron_pick', 1], ['bow', 1], ['torch', 23], ['oak_planks', 48], ['bread', 5], ['blast_keg', 12], ['lantern', 3], ['apple', 7], ['aurorite', 2], ['stick', 1], ['arrow', 40], ['rocket', 16], ['iron_ingot', 12], ['gold_ingot', 7], ['rail', 32], ['campfire', 1], ['cart', 1]].forEach((s, i) => { p.inv.slots[i] = s && { key: s[0], n: s[1] }; });
    p.inv.selected = 0;
    f.headset(); f.lens = 60;
    f.window = { yaw: -0.34, far: 1.2, low: 0.07 };
    await f.windows();
    const ok = f.t.ui.open('bench', bench);
    for (let i = 0; i < 30; i++) f.run(16);
    const C = (r, i) => f.cell(r, i);
    f.path = [[-0.5, ...C('store', 4)], [0.1, ...C('store', 0)], [0.24, ...C('store', 0)], [0.38, ...C('craft', 1)], [0.52, ...C('craft', 1)], [0.76, ...C('craft', 4)], [0.86, ...C('craft', 4)], [0.98, ...C('store', 1)], [1.04, ...C('store', 1)], [1.18, ...C('craft', 7)], [1.32, ...C('craft', 7)], [1.54, ...C('made', 0)], [1.68, ...C('made', 0)], [1.84, ...C('hot', 0)], [2.4, ...C('hot', 0)]];
    f.when(0.16, () => f.click('left')); f.when(0.4, () => { f.click('right'); f.mark('one'); }); f.when(0.8, () => { f.click('right'); f.mark('two'); }); f.when(1.0, () => f.click('left')); f.when(1.2, () => { f.click('left'); f.mark('three'); }); f.when(1.6, () => { f.click('left'); f.mark('made'); }); f.when(1.86, () => f.click('left'));
    f.when(2.74, () => { const c = f.engine.cam.pos; f.game.audio.play('sweep', c.x, c.y, c.z, 1); f.mark('swing'); });
    f.when(1.98, () => { f.t.ui.closeWindow(); f.aimAt = null; f.mark('sword'); });
    return { ok, cells: f.path.map((c) => c.slice(1).map(Math.round).join(',')).join(' '), slots: f.t.ui.window?.cells.length };
  },
  frame(f, s) {
    const n = f.hand(s, 1.2, 0.8), up = f.smooth(1.95, 2.15, s);
    f.aimAt = s < 1.98 ? f.path[0].length && at(f, s) : null;
    const near = f.smooth(-0.1, 1.3, s) - f.smooth(1.7, 2.15, s) * 0.9, w = [-Math.sin(YAW + 0.06), -Math.cos(YAW + 0.06)]; // leans in to see better
    f.eye = { x: w[0] * 0.42 * near, y: 0.03 * near, z: w[1] * 0.42 * near, dyaw: n.dyaw - 0.1 + 0.02 * near - 0.05 * f.smooth(1.8, 2.3, s), dpitch: n.dpitch + 0.08 + 0.02 * near, roll: n.roll };
    const swing = f.pose([
      { t: 1.9, x: 0.2, y: -0.3, z: -0.45, yaw: 0, pitch: 0.2, tilt: 0.9 },
      { t: 2.14, x: 0.17, y: -0.17, z: -0.56, yaw: 0.3, pitch: 0.55, roll: 0.15, tilt: 1.15, ease: 'out' },
      { t: 2.44, x: 0.16, y: -0.165, z: -0.57, yaw: 0.25, pitch: 0.6, roll: -0.35, tilt: 1.15 },
      { t: 2.68, x: 0.27, y: -0.07, z: -0.5, yaw: -0.2, pitch: 0.65, roll: -0.45, tilt: 1.3 },
      { t: 2.82, x: -0.04, y: -0.2, z: -0.6, yaw: 0.75, pitch: 0.0, roll: 1.25, tilt: 1.25, ease: 'in' },
      { t: 2.94, x: -0.07, y: -0.22, z: -0.6, yaw: 0.8, pitch: 0.0, roll: 1.35, tilt: 1.2, ease: 'out' },
      { t: 3.22, x: 0.05, y: -0.185, z: -0.58, yaw: 0.4, pitch: 0.34, roll: 0.95, tilt: 1.0 },
      { t: 3.6, x: 0.06, y: -0.18, z: -0.58, yaw: 0.38, pitch: 0.36, roll: 0.9, tilt: 1.0 },
    ], s);
    f.hands = [
      s < 1.98 ? { x: 0.17 + Math.sin(s * 3) * 0.006, y: -0.25 + Math.sin(s * 2.3) * 0.005, z: -0.44, bare: true } : { ...swing, bare: false },
      { x: -0.17 - 0.1 * up, y: -0.21 - 0.22 * up + Math.sin(s * 1.9) * 0.004, z: -0.52, yaw: -1.2, pitch: 0.16, roll: -2.0, bare: true },
    ];
  },
};
const at = (f, s) => { const { path: k } = f; if (s <= k[0][0]) return k[0].slice(1); let i = 0; while (i < k.length - 2 && k[i + 1][0] < s) i++; const a = k[i], b = k[i + 1], q = f.smooth(a[0], b[0], s); return [f.lerp(a[1], b[1], q), f.lerp(a[2], b[2], q)]; };
