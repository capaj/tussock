// What the picture for both eyes of a headset costs, without anybody wearing one: the game draws it into a texture as large as that of a Quest 3, with the renderer that only headsets use.
//   npm run bench:vr -- [--quest | --wired] [--at close,near,middle,far] [--rounds 3]
// Needs no running server: it builds this folder into a temporary one and hands that out itself. It runs in Chrome on this computer, with ANGLE and CHROME as for the other tools, and with --quest
// on the headset itself, see quest.mjs. --wired takes the finer setting of a headset on a computer's cable. --at: how far away the animals stand. To compare two versions, run it in two checkouts.
// Hands and panels are not in it, and neither is what a Quest saves by drawing the edges of the view more coarsely.
import { rmSync } from 'node:fs';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, preview } from 'vite';
import { STEPS } from '../src/headset/pace.ts';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(`--${k}`); return i < 0 ? d : args[i + 1]; };
const quest = args.includes('--quest'), wired = args.includes('--wired'), rounds = +opt('rounds', 3), at = opt('at', 'middle').split(',');
/** Where the animals stand: how far away the first of them is, how much farther each one after it, and the angle between two. */
const PLACES = { close: [1.25, 0.9, 0.62], near: [2.2, 0.5, 0.42], middle: [4.5, 1.3, 0.3], far: [9, 2, 0.16] };
/** What is left out in turn, by the names of the materials. What was behind it is drawn then, so this tells what there would be to gain, and not what it takes by itself. */
const PARTS = {
  animals: ['bodies', 'fur shells', 'guard hairs', 'guard hairs, close', 'fleece, close', 'creature boxes'],
  'ground nearby': ['terrain', 'loose boxes'], 'land far away': ['distant terrain'], 'grass, plants, leaves': ['grass', 'plants', 'leaves'], water: ['water'], sky: ['dome'],
};
const QUEST = 'Mozilla/5.0 (X11; Linux x86_64; Quest 3) AppleWebKit/537.36 (KHTML, like Gecko) OculusBrowser/158.0.0.0 Chrome/158.0.0.0 VR Safari/537.36';

/** Runs in the page: stops the game, and from then on draws nothing but the pictures it is asked for. */
async function stage(t, STEPS) {
  const { engine: e, game, world, pool, door: { head } } = t, { eyes } = head, r = e.renderer, px = new Uint8Array(4), nap = (ms) => new Promise((ok) => setTimeout(ok, ms));
  // what a Quest 3 told on 2027-01-01: the size for one eye, where its lens looks and how wide, and how far apart the eyes are
  const W = 1680, H = 1760, MID = [0.26864, -0.23123], HALF = [1.10774, 1.19692], APART = 0.063;
  const EYE = [314.9, world.topSolid(314, -39, false) + 2.7, -38.4], YAW = 1.974, PITCH = -0.03, hidden = new Set();
  let now = 0, rt = null;
  // as if somebody put it on, up to the point where the headset has to say where the floor is: that chooses the setting and makes the shaders
  e.gl.makeXRCompatible = async () => {}; void head.enter({ addEventListener() {}, requestReferenceSpace: () => new Promise(() => {}) });
  while (!head.warm) await nap(50);
  if (head.bad) throw new Error(head.bad);
  window.requestAnimationFrame = () => 0; await nap(100);
  e.post.final.u.uFade.value = 1; game.flock.list.length = 0;
  const like = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v?.clone ? v.clone() : ArrayBuffer.isView(v) ? v.slice() : v])), each = [0, 1].map((i) => ({ sight: like(eyes.both), x: 0, y: 0, i }));
  e.eyes = eyes; eyes.cut = true; eyes.last.length = 0; eyes.each.length = 0; eyes.each.push(...each);
  eyes.gaze = () => {
    const c = e.cam, cos = Math.cos(PITCH); c.pos.set(...EYE); c.yaw = YAW; c.pitch = PITCH; c.roll = 0;
    e.look.set(-Math.sin(YAW) * cos, Math.sin(PITCH), -Math.cos(YAW) * cos); e.right.set(Math.cos(YAW), 0, -Math.sin(YAW)); e.up.crossVectors(e.right, e.look);
    for (const o of each) { const s = o.sight; o.x = o.i * s.w; s.eye.copy(c.pos).addScaledVector(e.right, (o.i - 0.5) * APART); s.front.copy(e.look); s.right.copy(e.right); s.up.copy(e.up); s.mid.set(o.i ? MID[0] : -MID[0], MID[1]); s.half.set(...HALF); s.near = 0.05; }
  };
  const { take } = eyes;
  eyes.take = function (scene, own) { take.call(this, scene, own); const c = this.stage.children; if (hidden.size) c.splice(0, c.length, ...c.filter((o) => !hidden.has(o.material.name.replace(' for two eyes', '')))); };
  const draw = () => { e.render(1 / 72, (now += 1 / 72)); r.setRenderTarget(null); }, sync = () => r.readRenderTargetPixels(rt, rt.width >> 2, rt.height >> 1, 1, 1, px); // whoever reads a point has to wait until all is drawn
  window.__bench = {
    /** One of the steps in which a headset gives something up when it cannot keep up. */
    step(k) {
      const { fine, plenty } = STEPS[k], w = Math.round(W * fine), h = Math.round(H * fine); eyes.plenty = plenty;
      if (rt?.width !== w * 2) { rt?.dispose(); rt = new e.shadows.atlas.constructor(w * 2, h, { samples: 4, type: 1009, minFilter: 1003, magFilter: 1003, resolveDepthBuffer: false }); }
      for (const o of each) { o.sight.w = w; o.sight.h = h; }
      eyes.target = rt; draw(); sync();
      return `${w * 2}x${h}`;
    },
    hide(names) { hidden.clear(); for (const n of names) hidden.add(n); },
    /** Four animals with long fur, side by side. */
    herd([first, more, apart]) {
      const { mobs } = game; mobs.list.length = 0;
      ['shagbrow', 'drumlin', 'lopkin', 'horse'].forEach((kind, i) => {
        const a = YAW + (i - 1.5) * apart, d = first + i * more, x = EYE[0] - Math.sin(a) * d, z = EYE[2] - Math.cos(a) * d, m = mobs.add(kind, x, world.topSolid(Math.floor(x), Math.floor(z), false) + 1, z, false, 0, 0.17 + 0.09 * i);
        for (const o of [m, m.body]) for (const k of ['yaw', 'yawPrev', 'head', 'headPrev']) if (typeof o[k] === 'number') o[k] = a + 1.2;
      });
    },
    /** Goes on until the land is complete. */
    async settle() {
      for (let i = 0, still = 0; i < 1500 && still < 20; i++) { pool.pump(24); draw(); sync(); still = pool.pending || e.view.missing ? 0 : still + 1; await nap(still ? 1 : 8); }
      return { chip: e.gpuName, lost: e.gl.isContextLost(), error: e.gl.getError(), missing: e.view.missing };
    },
    /** How long a picture takes, in ms. `only`: what is drawn for each eye, without sky, shadows and the search for what is in view, which both eyes share. */
    time(only) {
      if (only) e.prepare = () => ({ origin: e.origin });
      const go = (n) => { const from = performance.now(); for (let i = 0; i < n; i++) draw(); sync(); return (performance.now() - from) / n; };
      try { go(1); return go(Math.max(3, Math.min(60, Math.round(200 / go(2))))); } finally { delete e.prepare; }
    },
  };
  window.__bench.step(1);
}

const med = (v) => { const a = [...v].sort((x, y) => x - y), k = a.length >> 1; return a.length % 2 ? a[k] : (a[k - 1] + a[k]) / 2; };
/** Every case there and back again, so that a chip that grows warm or slow favours none of them. */
async function turns(cases, one) {
  const all = cases.map(() => []);
  for (let r = 0; r < rounds * 2; r++) for (let i = 0; i < cases.length; i++) { const k = r % 2 ? cases.length - 1 - i : i; all[k].push(await one(cases[k])); }
  return all.map(med);
}

async function run(g) {
  const way = g.ready && (await g.ev(async ({ door }) => { for (let i = 0; i < 900 && door.state !== 'open'; i++) await new Promise((ok) => setTimeout(ok, 100)); return door.state === 'open' || door.no; }));
  if (way !== true) throw new Error(way || 'The game did not start');
  await g.ev(stage, STEPS);
  for (const place of at) {
    const [first, more] = PLACES[place], sizes = [];
    await g.ev((_, where) => window.__bench.herd(where), PLACES[place]);
    const is = await g.ev(() => window.__bench.settle());
    if (is.lost || is.error || is.missing) throw new Error(`Something is wrong with the picture: ${JSON.stringify(is)}`);
    console.log(`\n${is.chip}, ${wired ? 'finer setting for a headset on a computer' : 'setting of a Quest'}, four animals ${first} to ${(first + 3 * more).toFixed(1)} m away`);
    const ms = await turns([...STEPS.keys()], async (k) => { sizes[k] = await g.ev((_, step) => window.__bench.step(step), k); return g.ev(() => window.__bench.time()); });
    console.log('step'.padEnd(20), 'both eyes'.padStart(10), 'ms'.padStart(8), 'fps'.padStart(6));
    ms.forEach((v, k) => console.log(`${k + 1}${k === 0 ? ' (finest)' : k === 1 ? ' (to begin with)' : ''}`.padEnd(20), sizes[k].padStart(10), v.toFixed(1).padStart(8), (1000 / v).toFixed(0).padStart(6)));
    await g.ev(() => window.__bench.step(1));
    const [all, ...less] = await turns([[], ...Object.values(PARTS)], (names) => g.ev((_, n) => { window.__bench.hide(n); try { return window.__bench.time(true); } finally { window.__bench.hide([]); } }, names));
    console.log(`\nAt step 2 what is drawn for each eye takes ${all.toFixed(1)} ms of that. How much less it is without`);
    Object.keys(PARTS).forEach((k, i) => { const gain = all - less[i]; console.log(k.padEnd(31), gain.toFixed(1).replace('-0.0', '0.0').padStart(8), 'ms', `${Math.round((100 * gain) / all) || 0} %`.padStart(6)); });
  }
}

const dir = await mkdtemp(join(tmpdir(), 'tussock-bench-')); process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
const stopped = new Promise((_, no) => { for (const s of ['SIGINT', 'SIGTERM']) process.once(s, () => no(new Error('Stopped'))); });
let server, g;
try {
  await build({ logLevel: 'warn', build: { outDir: dir, emptyOutDir: true } });
  server = await preview({ logLevel: 'warn', build: { outDir: dir }, preview: { host: '127.0.0.1', port: 5390 } });
  const { open } = await import(quest ? './quest.mjs' : './drive.mjs');
  g = await open(`play=creative&vr&seed=7&time=0.45&peaceful&weather=clear&x=314.9&z=-38.4&q=${wired ? 'high' : 'low'}`, { url: server.resolvedUrls.local[0], w: 640, h: 360, ...(wired ? { init: 'navigator.xr.isSessionSupported = async () => true;' } : { agent: QUEST }) });
  await Promise.race([run(g), stopped]);
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { await g?.close(); await server?.close(); }
process.exit();
