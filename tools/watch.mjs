// Follows somebody in a real village while they do something, and puts what there is to see onto a sheet: one row for each errand.
//   npx vite &  then  node tools/watch.mjs out.png fell forage fish@day=0.5 …
// An errand is named as in src/entity/errands; `work:smith` is what somebody does for a living, `night` how they sleep, `free` whatever they feel like. After @ come
// settings for that row, with & between them: day (0 midnight, 0.5 noon), n (how many pictures), every (seconds between them), from (the first picture after so many
// seconds of something to be seen), dist, up, side (where the camera is, in metres and radians), who (the number of the person), only (an act to wait for), beds=0 (at
// night, as if somebody lay in every bed: they sit down somewhere instead), then (another time of day just before the first picture: that is how they get up).
// VILLAGE=x,z is where the village is. URL, ANGLE and Q as for the other tools. W and H: the size of one picture. FILM=folder keeps every picture as a file.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';
import { open } from './drive.mjs';

const [out, ...rows] = process.argv.slice(2), W = Number(process.env.W ?? 400), H = Number(process.env.H ?? 400), [X, Z] = (process.env.VILLAGE ?? '424,-2816').split(',').map(Number);
const g = await open(`play=creative&seed=7&peaceful&time=0.4&weather=clear&q=${process.env.Q ?? 'medium'}&x=${X}&z=${Z}`, { w: W, h: H, vsync: true });
if (!g.ready) { console.log('the game did not start'); await g.close(); process.exit(1); }
const settled = () => g.page.waitForFunction(() => { const t = window.__t; return t.engine.view.missing === 0 && t.pool.pending === 0 && t.engine.view.arrivals === 0; }, null, { timeout: 30000, polling: 60 }).catch(() => console.log('something is still missing in the picture'));
await g.ev(async (t, { X, Z }) => {
  const [{ ALL }, { JOBS }, { tradeOf }, { Rng }] = await Promise.all([import('/src/entity/errands/all.ts'), import('/src/game/trades.ts'), import('/src/entity/wits/folk.ts'), import('/src/core/math.ts')]);
  const { game, world } = t, p = game.player, w = (window.watch = { ALL, JOBS, tradeOf, m: null, since: 0, dist: 3.4, up: 1.7, side: 0.9, seen: 0, run: false });
  t.governor.tick = () => {}; t.ui.bare = true; game.settings && (game.settings.gui = false);
  p.mode = 'creative'; p.flying = true; p.body.put(X + 0.5, world.topSolid(X, Z, false) + 9, Z + 0.5);
  game.mobs.comers.tick = () => {};
  const clear = (a, b) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.ceil(d * 5); for (let i = 1; i < n; i++) { const k = i / n, v = world.get(Math.floor(a[0] + (b[0] - a[0]) * k), Math.floor(a[1] + (b[1] - a[1]) * k), Math.floor(a[2] + (b[2] - a[2]) * k)) & 255; if (v && v !== window.B.TALLGRASS && v !== window.B.WHEAT) return false; } return true; };
  const inner = game.advance.bind(game);
  /** Time flies until there is something to be seen. */
  game.advance = (held) => { inner(held); if (w.m) { const busy = () => (w.only ? w.m.act === w.only : w.m.act !== 'none' && !['tote', 'basket', 'pail', 'yoke', 'crate'].includes(w.m.act)) || (w.night && (w.m.sits || w.m.wit.lying)); for (let i = 0; i < w.fast && !w.seen && !busy(); i++) { game.tick++; game.mobs.tick(); game.tethers.tick(); w.waited++; } if (!w.seen && busy()) w.seen = game.tick; } };
  const view = game.view.bind(game);
  game.view = (dt, now) => {
    const { m } = w;
    if (m) { // behind a shoulder of theirs, wherever one sees them from there; the feet of sleepers are where they are, and all the rest is behind
      const b = m.body, a = game.acc, lies = m.wit.lying, back = lies ? 0.95 : 0, x = b.px + (b.x - b.px) * a - Math.sin(m.yaw) * back, y = b.py + (b.y - b.py) * a, z = b.pz + (b.z - b.pz) * a - Math.cos(m.yaw) * back, high = lies ? 0.2 : m.sits ? 0.55 : 1.0, head = [x, y + high + 0.3, z], far = w.seen ? w.dist : w.dist + 2;
      if (w.at === undefined || w.lay !== lies || !clear(head, w.eye ?? head)) {
        w.lay = lies;
        let best = null;
        for (const s of [w.side, -w.side, w.side * 1.6, -w.side * 1.6, 0.2, 2.6, 3.6]) for (const d of [far, far * 0.75, far * 0.55]) for (const up of [w.up, w.up + 1]) { const eye = [x + Math.sin(m.yaw + s) * d, y + up, z + Math.cos(m.yaw + s) * d]; if (clear(head, eye)) { best = [s + m.yaw, d, up]; break; } if (best) break; }
        w.at = best ?? [w.side + m.yaw, far, w.up + 1.5];
      }
      const [s, d, up] = w.at, eye = (w.eye = [x + Math.sin(s) * d, y + up, z + Math.cos(s) * d]), dx = x - eye[0], dy = y + high - eye[1], dz = z - eye[2];
      const q = p.body; q.put(eye[0], eye[1] - 1.62, eye[2]); q.vx = q.vy = q.vz = 0; p.yaw = Math.atan2(-dx, -dz); p.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    }
    view(dt, now);
    if (m) { const { cam } = t.engine; cam.pos.set(...w.eye); }
  };
}, { X, Z });
await g.ev(async () => { window.B = await import('/src/world/blocks.ts'); });
await settled();
await g.wait(700);
const sheet = [];
for (const row of rows) {
  const [what, set = ''] = row.split('@'), o = Object.fromEntries(new URLSearchParams(set)), n = Number(o.n ?? 8), every = Number(o.every ?? 0.5);
  const found = await g.ev(({ game }, { what, o }) => {
    const w = window.watch, folk = game.mobs.list.filter((m) => m.kind === 'settler' && !m.dead), [kind, job] = what.split(':'), e = w.ALL.find((e) => e.name === what);
    game.clock = ((Number(o.day ?? (kind === 'night' ? 0.9 : 0.45)) + 0.75) % 1) * 24000;
    const all = folk.filter((m) => (e ? !m.grow === (e.on !== 'child') : kind === 'work' ? !m.grow && !m.wit.jobless && w.JOBS[w.tradeOf(m)] === job : true)), m = o.who ? folk[Number(o.who) % folk.length] : all.find((m) => m !== w.m) ?? all[0];
    if (!m) return null;
    Object.assign(w, { m, at: undefined, eye: undefined, seen: 0, waited: 0, fast: 14, night: kind === 'night', only: o.only ?? '', dist: Number(o.dist ?? 4), up: Number(o.up ?? 2.1), side: Number(o.side ?? 0.9) });
    for (const q of folk) { q.wit.stop?.(); if (o.beds === '0') { q.wit.resting = q.wit.lodging = () => null; if (q.wit.lying) q.wit.rise(); } }
    if (e) { m.wit.left = 0; m.wit.begin(e); } else if (kind === 'work') { const site = m.wit.workplace(); if (site) { m.wit.start(m.wit.labour(site, 2400)); m.wit.site = site; m.wit.plan = 'work'; m.wit.left = 3600; } }
    return `${m.id} ${m.grow ? 'child' : m.wit.jobless ? 'without a trade' : w.JOBS[w.tradeOf(m)]}`;
  }, { what, o });
  if (!found) { console.log(`${what}: nobody does that here`); continue; }
  const ok = await g.page.waitForFunction(() => window.watch.seen > 0, null, { timeout: 30000, polling: 20 }).then(() => true, () => false);
  const state = () => g.ev(({ game }) => { const { m, waited, seen } = window.watch; return { act: m.act, held: m.held, doing: m.wit.doing, sits: m.sits, lies: m.wit.lying, at: [m.body.x, m.body.y, m.body.z].map((v) => +v.toFixed(1)), waited, since: seen ? game.tick - seen : -1 }; });
  if (!ok) { console.log(`${what}: there was nothing to be seen`, JSON.stringify(await state())); continue; }
  await g.ev(() => { window.watch.at = undefined; });
  await settled();
  await g.wait(Number(o.from ?? 0.4) * 1000);
  if (o.then) await g.ev(({ game }, at) => { game.clock = ((at + 0.75) % 1) * 24000; }, Number(o.then));
  const shots = [], said = [];
  for (let i = 0; i < n; i++) {
    const t0 = Date.now(), s = await state(), png = await g.page.screenshot({ type: 'png' });
    said.push(s.act);
    const text = Buffer.from(`<svg width="${W}" height="20"><rect width="${W}" height="20" fill="#000a"/><text x="6" y="15" font-family="sans-serif" font-size="13" fill="#fff">${i ? '' : `${what} (${found}) `}${s.act}${s.held ? ` with ${s.held}` : ''} ${(s.since / 20).toFixed(1)} s</text></svg>`);
    const picture = await sharp(png).composite([{ input: text, top: 0, left: 0 }]).png().toBuffer();
    shots.push(picture);
    if (process.env.FILM) { await mkdir(process.env.FILM, { recursive: true }); await writeFile(join(process.env.FILM, `${what.replace(/\W/g, '_')}_${String(i).padStart(3, '0')}.png`), picture); }
    await g.wait(Math.max(0, every * 1000 - (Date.now() - t0)));
  }
  console.log(`${what} (${found}), after ${((await state()).waited / 20).toFixed(0)} s: ${said.join(' ')}`);
  sheet.push(shots);
}
const wide = Math.max(1, ...sheet.map((r) => r.length));
if (sheet.length) await sharp({ create: { width: W * wide, height: H * sheet.length, channels: 3, background: '#000' } }).composite(sheet.flatMap((r, j) => r.map((input, i) => ({ input, left: i * W, top: j * H })))).png().toFile(out);
await g.close();
console.log(`${sheet.length} rows in ${out}`);
