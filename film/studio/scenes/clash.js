// The last three beats: its face, his face, and both into one another
const E = -786432, CUTS = [0, 0.4, 0.8], MEET = 1.0;
export default {
  query: `play=creative&seed=7&x=${E}&z=20&y=100`,
  frames: 84, seed: 93, warm: 60,
  setup(f) {
    const { game } = f, { fight } = game.sim.gates;
    f.away(E, 128, 20);
    fight.alive = false; fight.fallen = 0;
    for (const m of game.mobs.list) if (m.kind === 'dragon') m.lost = true;
    for (let x = -10; x <= 10; x++) for (let y = 76; y <= 100; y++) for (let z = -14; z <= 14; z++) if (!(f.world.get(E + x, y, z) & 255)) f.lit(E + x, y, z, 10, 6, 9);
    // the face
    const d = f.d = f.mob('dragon', E, 82, -10, { seed: 0.3 });
    f.steer(d, (s) => (s < CUTS[1] + 0.1 ? { at: [E, 82, -11 + s * 6], yaw: Math.PI, ground: false } : s < CUTS[2] - 0.03 ? { at: [E - 22, 84.4, 6], yaw: -Math.PI / 2, ground: false } : { at: [E - 8.6 + Math.min(1, Math.max(0, (s - CUTS[2] + 0.35) / (MEET - CUTS[2] + 0.35))) ** 2 * 6.2, 84.4, 6], yaw: -Math.PI / 2, ground: false }));
    f.h = f.hero(E, 88, 6, { gear: [null, 'elytra', 'iron_leggings', 'iron_boots'], grounded: false, gliding: false });
    f.when(-0.1, () => { d.begin(34); d.say('alert'); });
    f.when(CUTS[2] - 0.1, () => { d.begin(20); d.say('bite'); });
    f.when(MEET, () => f.mark('meet'));
  },
  frame(f, s, i) {
    const { h, d } = f, part = s < CUTS[1] ? 0 : s < CUTS[2] ? 1 : 2, k = s - CUTS[part], n = f.hand(s, part === 0 ? 5 : 2.5, 4);
    if (part !== f.part) { f.part = part; f.engine.post.cut(); }
    d.foe = f.player; d.anger = 900; d.ire = 1; d.swell = part === 0 ? f.smooth(-0.1, 0.25, s) : 1;
    if (part === 0) {
      d.watch(E + 0.2, 84.6, 4, 10);
      // out of sight behind the camera he already stands the way he is seen next
      Object.assign(h, { x: E + 0.2, y: 88, z: 6, yaw: 0.25, pitch: -0.35, swing: 0.07, gliding: false, item: 'aurorite_blade' });
      const [x, y, z] = d.wit.muzzle;
      f.cam = { pos: [x + 0.9 - k * 0.6, y - 0.65, z + 2.7 - k * 1.2], at: [x, y + 0.1, z - 0.6], fov: 58, ...n, roll: n.roll - 0.08 };
    } else if (part === 1) {
      Object.assign(h, { x: E + 0.2, y: 88 - k * 3.2, z: 6 - k * 2, yaw: 0.25, pitch: -0.35, swing: 0.07 + k * 0.2, gliding: false, item: 'aurorite_blade' });
      f.cam = { pos: [h.x - 1.0, h.y + 0.5, h.z - 2.3 + k * 0.3], at: [h.x + 0.05, h.y + 1.5, h.z], fov: 54, ...n, roll: n.roll + 0.12 };
    } else {
      const q = Math.min(1, Math.max(0, k / (MEET - CUTS[2]))), e = q * q;
      Object.assign(h, { x: E + 6.2 - e * 4.6, y: 87.9 - e * 0.9, z: 6, yaw: Math.PI / 2, pitch: -0.1, swing: f.lerp(0.22, 0.45, q), item: 'aurorite_blade' });
      d.watch(h.x, h.y + 1, h.z, 10);
      f.cam = { pos: [E + 0.9, 86.3, 14.2 - q * 1.6], at: [E + 1.2 - q * 0.3, 87.5, 6], fov: 47, ...n };
    }
  },
};
