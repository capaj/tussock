// Out between the pillars, with the dragon of the End right behind
const E = -786432, WAY = [[-1.2, E - 5, 88, -14], [-0.6, E - 3, 82.5, 7], [0, E - 1.5, 79.2, 27], [0.4, E - 0.5, 78.4, 41], [0.8, E + 0.8, 78.2, 55], [1.2, E + 2.4, 79, 69], [1.9, E + 6, 83, 93]];
export default {
  query: `play=creative&seed=7&x=${E}&z=20&y=100`,
  frames: 96, seed: 91, warm: 60,
  setup(f) {
    const { game } = f, { fight } = game.sim.gates;
    f.away(E, 128, 20);
    fight.alive = false; fight.fallen = 0;
    for (const m of game.mobs.list) if (m.kind === 'dragon') m.lost = true;
    f.h = f.hero(E, 80, 0, { gear: [null, 'elytra', 'iron_leggings', 'iron_boots'], item: null, grounded: false, gliding: true });
    const a = f.course(WAY, -1.2), d = f.d = f.mob('dragon', a.at[0], a.at[1], a.at[2] - 12, { seed: 0.3 });
    f.behind = (s) => f.lerp(11.5, 7.6, f.smooth(-0.4, 0.9, s));
    f.steer(d, (s) => { let b = 0; const want = f.behind(s); while (b < 1.2 && Math.hypot(...f.course(WAY, s - b).at.map((v, i) => v - f.course(WAY, s).at[i])) < want) b += 0.01; const c = f.course(WAY, s - b); const R = [Math.cos(c.yaw), 0, -Math.sin(c.yaw)], side = 2.7 + Math.sin(s * 2) * 0.3; return { at: [c.at[0] + R[0] * side, c.at[1] - 1.9 + s * 0.5, c.at[2] + R[2] * side], yaw: c.yaw + 0.14, ground: false }; });
    for (let s = -1; s < 1.6; s += 0.02) { const [x, y, z] = f.course(WAY, s).at.map(Math.floor); for (let a = -3; a <= 5; a++) for (let b = -2; b <= 4; b++) for (let c = -1; c <= 1; c++) if (!(f.world.get(x + a, y + b, z + c) & 255)) f.lit(x + a, y + b, z + c, 9, 6, 9); }
    const crystals = [];
    for (let x = -44; x <= 44; x++) for (let z = -44; z <= 44; z++) for (let y = 74; y < 108; y++) if ((f.world.get(E + x, y, z) & 255) === f.B.END_CRYSTAL) crystals.push([x, y, z]);
    f.boom = (at, x, y, z, size = 7) => f.when(at, () => { f.put(E + x, y, z, 'AIR'); f.fireball(E + x + 0.5, y + 0.6, z + 0.5, size, { light: 3.4, glow: 0.8, n: 34, life: 0.9 }); game.fx.sparkle(E + x + 0.5, y + 1, z + 0.5, 70, [2.6, 0.7, 2.8]); game.fx.burst(E + x + 0.5, y + 1, z + 0.5, [2.2, 0.6, 2.6]); f.debris(E + x + 0.5, y - 1, z + 0.5, 14, ['OBSIDIAN'], { out: 0.5, up: 0.7 }); game.audio.play('blast', E + x, y, z, 1); f.jolt = at; f.mark('blast'); });
    f.when(-0.05, () => { d.begin(30); d.say('alert'); });
    f.boom(0.4, -13, 77, 39, 7); f.boom(0.6, 12, 80, 39, 6);
    return { crystals: crystals.map((c) => c.join(' ')).join(' | ') };
  },
  frame(f, s, i, k) {
    const { h, d, game } = f, c = f.course(WAY, s), a = f.course(WAY, s + 0.118), j = f.jolt !== undefined && s >= f.jolt ? Math.exp(-(s - f.jolt) * 6) : 0, n = f.hand(s, 2 + j * 10, 2 + j * 6), R = [Math.cos(c.yaw), 0, -Math.sin(c.yaw)], roll = Math.sin(s * 3.4 + 0.6) * 0.35;
    Object.assign(h, { x: c.at[0] + R[0] * roll * 0.8, y: c.at[1], z: c.at[2] + R[2] * roll * 0.8, yaw: c.yaw + roll * 0.25, pitch: c.pitch * 0.85, boosting: true });
    if (k === 0 && i % 2 === 0) f.engine.fx.wake(c.at[0] - c.dir[0], c.at[1] + 0.4 - c.dir[1], c.at[2] - c.dir[2], c.dir[0] * 0.8, c.dir[1] * 0.8, c.dir[2] * 0.8);
    d.watch(h.x, h.y + 0.6, h.z, 10); d.foe = f.player; d.anger = 900; d.ire = 1;
    d.swell = f.smooth(0.25, 0.7, s);
    if (k === 0 && s > 0.78) { const [x, y, z] = d.wit.muzzle, t = [h.x + 1.5 - x, h.y - 1.3 - y, h.z - z], l = Math.hypot(...t) || 1, v = 9 + c.speed; for (let q = 0; q < 1; q++) game.fx.breath(x + t[0] / l * 0.7, y + t[1] / l * 0.7, z + t[2] / l * 0.7, t[0] / l * v, t[1] / l * v, t[2] / l * v); }
    f.cam = { pos: [a.at[0] + R[0] * (1.5 - s * 0.7), a.at[1] - 0.25 + s * 0.2, a.at[2] + R[2] * (1.5 - s * 0.7)], at: [f.lerp(h.x, d.body.x, 0.42), f.lerp(h.y + 0.4, d.body.y + 2.8, 0.5), f.lerp(h.z, d.body.z, 0.3)], fov: 60, ...n, roll: n.roll - 0.06 + s * 0.1 };
  },
};
