// Measures frame rates in a few demanding places. Needs a running server (npm run dev or npm run preview).
//   node tools/bench.mjs [--q low,medium,high,ultra,auto] [--size 1920x1080] [--seconds 2.5] [--vsync] [--adapt] [--only herd,lake] [--weather clear|rain|thunder]
// Tiers run one after the other because they share the graphics card. Without --vsync the frame limiter is off,
// which shows how much room there is; a card at its limit then queues frames, so judge the lows with --vsync.
// The automatic resolution is off unless --adapt is given. ANGLE=gl-egl picks another graphics device.
import { open } from './drive.mjs';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const tiers = opt('q', 'medium,high').split(','), [w, h] = opt('size', '1920x1080').split('x').map(Number), seconds = +opt('seconds', 2.5), adapt = args.includes('--adapt'), vsync = args.includes('--vsync'), only = opt('only', '').split(','), weather = opt('weather', 'clear');

// each scene places the player and may return a function that keeps them moving
const SCENES = {
  'meadow, noon': (t) => { hour(t, 0.45); place(t, 315.5, 71, -38.5, 0.6, -0.06); },
  'forest floor': (t) => { place(t, 251, 0, -20, 0.8, 0.02); },
  'above the trees': (t) => { place(t, 315, 96, -38, 0.5, -0.22); },
  'lake, dusk': (t) => { hour(t, 0.735); place(t, 300, 68, -45, 1.57, -0.05); },
  'house, night': (t) => { hour(t, 0.96); place(t, 400, 0, -52, 0.9, 0.0); },
  'magma cave': (t) => { place(t, 386.5, 12.5, -110.5, 0.8, -0.24); },
  'among a herd': (t) => {
    hour(t, 0.38); place(t, 315.5, 0, -38.5, 0.6, -0.08); const m = t.game.mobs; if (window.herd) return; window.herd = true; m.list.length = 0;
    ['shagbrow', 'drumlin', 'drumlin', 'cindertail', 'shagbrow', 'lopkin', 'drumlin', 'shagbrow', 'drumlin', 'lopkin', 'shagbrow', 'drumlin'].forEach((k, i) => { const a = 0.6 + ((i % 5) - 2) * 0.24, d = 3.5 + i * 0.9, x = 315.5 - Math.sin(a) * d, z = -38.5 - Math.cos(a) * d; m.add(k, x, t.world.topSolid(Math.floor(x), Math.floor(z), false) + 1, z, i > 9); });
  },
  'hens and bees': (t) => {
    hour(t, 0.38); place(t, 315.5, 0, -38.5, 0.6, -0.1); const m = t.game.mobs; if (window.yard) return; window.yard = true; m.list.length = 0;
    for (let i = 0; i < 36; i++) { const bee = i % 3 === 2, a = 0.6 + ((i % 7) - 3) * 0.17, d = 2.5 + i * 0.32, x = 315.5 - Math.sin(a) * d, z = -38.5 - Math.cos(a) * d, q = m.add(bee ? 'bee' : 'hen', x, t.world.topSolid(Math.floor(x), Math.floor(z), false) + (bee ? 1.8 : 1), z, i % 5 === 4); q.coat = i % 4; }
    for (const k of ['sparrow', 'robin', 'finch', 'butterfly', 'butterfly', 'bumblebee', 'swallow']) t.game.flock.bring(k, t.game.player, true);
  },
  'settlers at home': (t) => { hour(t, 0.42); place(t, 62.5, 0, 112.5, 0.65, -0.06); crowd(t, ['settler', 'settler', 'settler', 'settler', 'settler', 'settler', 'settler', 'settler', 'iron_golem', 'porter', 'pedlar', 'llama', 'cat', 'cat'], 0.65); },
  'village, noon': (t) => { hour(t, 0.45); place(t, 191.5, 80, 338.5, 0.6, -0.2); },
  'village, night': (t) => { hour(t, 0.0); place(t, 191.5, 80, 338.5, 0.6, -0.2); },
  'village from afar': (t) => { hour(t, 0.0); place(t, 299.5, 112, 495.5, 0.6, -0.16); },
  'creatures of the night': (t) => { hour(t, 0.0); place(t, 84.5, 0, 372.5, 0.6, -0.06); crowd(t, ['zombie', 'skeleton', 'spider', 'witch', 'mummy', 'rimebones', 'mirebones', 'dustbones', 'draugr', 'cave_spider', 'slime', 'lankin', 'moonstruck', 'nightkite', 'zombie', 'skeleton', 'spider', 'sootbones', 'silverfish', 'tidewalker', 'slime', 'zombie', 'skeleton', 'kindler'], 0.6); },
  'a shoal of fish': (t) => { hour(t, 0.45); place(t, 396.5, 56, 456.5, 0.4, 0.0); crowd(t, Array.from({ length: 42 }, (_, i) => ['reef_fish', 'reef_fish', 'char', 'reef_fish', 'trout', 'squid', 'dolphin'][i % 7]), 0.4, 55); },
  'the dragon': (t) => { hour(t, 0.42); place(t, -487.5, 151, 1429.5, 0.05, -0.02); const m = t.game.mobs; if (window.drake) return; window.drake = true; m.list.length = 0; const d = m.add('dragon', -487.5, 148, 1417.5); d.wit.home = [-487.5, 148, 1419.5]; d.tick = () => {}; d.yaw = d.yawPrev = 0.4; for (let i = 0; i < 4; i++) m.giants.cloud(-486 + i, 148, 1423, 3, 99999); },
  'the barrow king': (t) => { hour(t, 0.42); place(t, 84.5, 0, 372.5, 0.6, 0.1); const m = t.game.mobs; if (window.liege) return; window.liege = true; m.list.length = 0; const y = t.world.topSolid(80, 366, false) + 2; m.add('barrow_king', 80.5, y, 366.5); m.add('iron_golem', 86.5, t.world.topSolid(86, 362, false) + 1, 362.5).hurt = () => false; },
  'flying fast': (t) => { hour(t, 0.4); place(t, 315, 92, -38, 0.9, -0.15); return 1.1; },
};

const measure = `async (name, code, seconds) => {
  const t = window.__t, p = t.game.player;
  window.place = (t, x, y, z, yaw, pitch) => { const w = t.world; if (!y) y = w.topSolid(Math.floor(x), Math.floor(z), false) + 1; p.mode = 'creative'; p.flying = true; p.body.put(x, y, z); p.body.vx = p.body.vy = p.body.vz = 0; p.yaw = yaw; p.pitch = pitch; };
  window.hour = (t, day) => { t.game.clock = ((day + 0.75) % 1) * 24000; };
  /** Creatures in a fan in front of the player, once. */
  window.crowd = (t, kinds, yaw, y) => { const m = t.game.mobs, key = kinds.join(); if (window.crowded === key) return; window.crowded = key; m.list.length = 0; m.comers.tick = () => {}; kinds.forEach((k, i) => { const a = yaw + ((i % 7) - 3) * 0.17, d = 3.5 + i * 0.55, x = p.body.x - Math.sin(a) * d, z = p.body.z - Math.cos(a) * d, q = m.add(k, x, y ? y + (i % 5) * 0.6 : t.world.topSolid(Math.floor(x), Math.floor(z), false) + 1, z); if (q.wit) q.wit.stays = true; }); };
  let speed = (0, eval)('(' + code + ')')(t);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  await wait(500);
  for (let i = 0; i < 80 && (t.pool.pending > 0 || t.engine.view.missing > 0); i++) await wait(100);
  if (!name.includes('fly')) (0, eval)('(' + code + ')')(t);
  await wait(400);
  const frames = [], gpu = []; let last = 0, end = performance.now() + seconds * 1000;
  await new Promise((done) => { const f = (now) => { if (last) frames.push(now - last); last = now; gpu.push(t.engine.timer.total); if (speed) { p.body.vx = -Math.sin(p.yaw) * speed; p.body.vz = -Math.cos(p.yaw) * speed; } if (now < end) requestAnimationFrame(f); else done(); }; requestAnimationFrame(f); });
  frames.sort((a, b) => a - b);
  const sum = frames.reduce((a, b) => a + b, 0), at = (q) => frames[Math.min(frames.length - 1, Math.floor(frames.length * q))], slow = frames.slice(Math.floor(frames.length * 0.99));
  return { fps: 1000 * frames.length / sum, low: 1000 * slow.length / slow.reduce((a, b) => a + b, 0), worst: at(1), gpu: gpu.reduce((a, b) => a + b, 0) / gpu.length, size: t.engine.deferred.w + 'x' + t.engine.deferred.h, tier: t.governor.tier };
}`;

for (const q of tiers) {
  const g = await open(`play=survival&seed=7&time=0.45&q=${q}&weather=${weather}`, { w, h, vsync });
  if (!g.ready) { console.log(`${q}: the game did not start`); await g.close(); continue; }
  if (!adapt) await g.page.evaluate(() => { window.__t.governor.tick = () => {}; });
  const device = await g.page.evaluate(() => window.__t.engine.gpuName);
  console.log(`\n${q}, ${w}x${h}, ${/(Radeon[^(,]*|GeForce[^(,]*|Intel[^(,]*|SwiftShader|Apple[^,(]*)/.exec(device)?.[1].trim() ?? device}, loaded in ${(g.loadMs / 1000).toFixed(1)} s`);
  console.log(`${'place'.padEnd(18)}${'fps'.padStart(7)}${'1% low'.padStart(9)}${'worst ms'.padStart(10)}${'gpu ms'.padStart(8)}   drawn at`);
  for (const [name, fn] of Object.entries(SCENES).filter(([n]) => only.some((o) => n.includes(o)))) {
    const r = await g.page.evaluate(`(${measure})(${JSON.stringify(name)}, ${JSON.stringify(fn.toString())}, ${name.includes('fly') ? seconds * 2 : seconds})`);
    console.log(`${name.padEnd(18)}${r.fps.toFixed(0).padStart(7)}${r.low.toFixed(0).padStart(9)}${r.worst.toFixed(1).padStart(10)}${r.gpu.toFixed(1).padStart(8)}   ${r.size}${adapt ? ` ${r.tier}` : ''}`);
  }
  await g.close();
}
