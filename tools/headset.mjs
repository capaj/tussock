// The game for two eyes and two hands without having to put anything on: Chrome with a headset that is only emulated. Presses every button, moves the body once and tells what does not work any more.
//   npm install --no-save iwer; npx vite &  then  node tools/headset.mjs [picture]
// URL and ANGLE as for the other tools. `picture` takes docs/headset.jpg instead. Whether a real headset keeps up, whether everything can be read in it and whether anybody feels sick, only a real one can tell.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { open } from './drive.mjs';

const picture = process.argv[2] === 'picture', [w, h] = picture ? [1600, 900] : [1200, 640], out = join(dirname(dirname(fileURLToPath(import.meta.url))), 'docs', 'headset.jpg');
let iwer;
try { iwer = readFileSync(createRequire(import.meta.url).resolve('iwer/build/iwer.min.js'), 'utf8'); } catch { console.error('The emulator is missing: npm install --no-save iwer'); process.exit(1); }
/** While somebody wears it, the browser of a headset gives the page behind it no pictures, lets its clocks run once a second and says that it is hidden. Much of what could go wrong goes wrong because of that. */
const init = `{
  const raf = requestAnimationFrame.bind(window), caf = cancelAnimationFrame.bind(window), later = setTimeout.bind(window), due = new Map(); let n = 0, asleep = false;
  window.requestAnimationFrame = (f) => { const id = ++n, go = (now) => { if (asleep) due.set(id, raf(go)); else { due.delete(id); f(now); } }; due.set(id, raf(go)); return id; };
  window.cancelAnimationFrame = (id) => { caf(due.get(id)); due.delete(id); };
  window.setTimeout = (f, ms = 0, ...a) => later(() => (asleep ? later(f, 1000 - (performance.now() % 1000), ...a) : f(...a)), ms);
  for (const [k, seen, hidden] of [['hidden', false, true], ['visibilityState', 'visible', 'hidden']]) Object.defineProperty(document, k, { configurable: true, get: () => (asleep ? hidden : seen) });
  window.__raf = raf;
  ${iwer.replaceAll('globalThis.requestAnimationFrame(', 'window.__raf(')};
  const d = window.__headset = new IWER.XRDevice(IWER.metaQuest3, { stereoEnabled: ${!picture}, frameClearEnabled: false });
  if (${picture}) d.fovy = 1.18;
  d.controllers.left.connected = d.controllers.right.connected = true; d.installRuntime({ forceInstall: true });
  d.position.set(0, 1.6, 0); d.controllers.right.position.set(0.22, 1.28, -0.42); d.controllers.left.position.set(-0.22, 1.28, -0.42);
  const { xr } = navigator, ask = xr.requestSession.bind(xr), sleep = (v) => { asleep = v; document.dispatchEvent(new Event('visibilitychange')); };
  xr.requestSession = async (...a) => { const s = await ask(...a); sleep(true); s.addEventListener('end', () => later(() => sleep(false), 50)); return s; };
}`;
const g = await open(picture ? 'play=survival&vr&seed=7&time=0.38&peaceful&x=315.5&z=-38.5' : 'play=creative&vr&seed=7&x=0&z=0&time=0.5&q=low&peaceful', { w, h, init, vsync: true, angle: process.env.ANGLE ?? 'vulkan' }), { wait } = g;
/** Puts the head or a hand somewhere in the room, in metres, and turns it: to the left, up, and onto its left side, in degrees. */
const pose = (what, at, yaw = 0, pitch = 0, roll = 0) => g.page.evaluate(([what, at, ...by]) => {
  const d = window.__headset, o = what === 'head' ? d : d.controllers[what], [[a, A], [b, B], [c, C]] = by.map((v) => [Math.sin((v * Math.PI) / 360), Math.cos((v * Math.PI) / 360)]);
  o.position.set(...at); o.quaternion.set(A * b * C + a * B * c, a * B * C - A * b * c, A * B * c - a * b * C, A * B * C + a * b * c);
}, [what, at, yaw, pitch, roll]);
const key = (hand, name, v) => g.page.evaluate(([hand, name, v]) => window.__headset.controllers[hand].updateButtonValue(name, v), [hand, name, v]);
const tap = async (hand, name, ms = 90) => { await key(hand, name, 1); await wait(ms); await key(hand, name, 0); await wait(260); };
const stick = (hand, x, y) => g.page.evaluate(([hand, x, y]) => window.__headset.controllers[hand].updateAxes('thumbstick', x, y), [hand, x, y]);

// ------------------------------------------------------------ putting it on

await g.ev((t) => {
  const { engine: e, door } = t, go = document.body.appendChild(document.createElement('button'));
  // the emulator takes the canvas as large as it is in that moment for its own picture
  e.resize = function () { this.winW = this.outW = innerWidth; this.winH = this.outH = innerHeight; this.renderer.setSize(innerWidth, innerHeight, false); }; e.resize();
  go.id = 'go'; go.style.cssText = 'position:fixed;top:0;right:0;width:9em;height:3em;z-index:99'; go.onclick = () => { go.remove(); void door.enter(); };
  void door.look();
});
await g.page.waitForFunction(() => window.__t.door.state === 'open', null, { timeout: 45000, polling: 100 });
await g.page.click('#go');
await g.page.waitForFunction(() => window.__t.door.on, null, { timeout: 20000, polling: 100 });
await g.ev((t, [w, h]) => { t.engine.renderer.setSize(w, h, false); }, [w, h]);

const point = async (selector, minSiblings = 0) => {
  await pose('right', [0.2, 1.3, -0.44]);
  const [yaw, pitch] = await g.ev((t, [selector, minSiblings]) => {
    const { panel: p } = t.door.head.around.page, V = p.at.constructor, b = [...document.querySelectorAll(selector)].find((e) => e.offsetParent && e.parentElement.children.length > minSiblings).getBoundingClientRect(), page = document.getElementById('ui'), wide = page.offsetWidth, k = p.wide / wide, hand = window.__headset.controllers.right.position;
    const d = new V((b.x + b.width / 2 - wide / 2) * k, (page.offsetHeight / 2 - b.y - b.height / 2) * k, 0).applyQuaternion(p.turn).add(p.at).sub(new V(hand.x, hand.y, hand.z)).normalize();
    return [Math.atan2(-d.x, -d.z), Math.asin(d.y)].map((v) => (v * 180) / Math.PI);
  }, [selector, minSiblings]);
  await pose('right', [0.2, 1.3, -0.44], yaw, pitch);
};

// A fresh headset needs a deliberate choice. Back can't skip it and the same squeeze can't dig.
await g.page.waitForFunction(() => window.__t.ui.surface?.querySelector('.vr-action.buttons') && window.__t.door.head.around.page.panel.shown, null, { polling: 100 });
await tap('right', 'b-button');
if (await g.ev(({ ui }) => ui.playing)) throw Error('Back skipped the VR controls');
if (process.env.VR_MENU) {
  await wait(1200);
  const png = await g.ev(({ door }) => door.head.around.page.panel.canvas.toDataURL());
  await sharp(Buffer.from(png.split(',')[1], 'base64')).trim().toFile(process.env.VR_MENU);
}
await point('.vr-action.buttons');
await wait(400); await tap('right', 'trigger');
if (!await g.ev(({ ui, game }) => ui.playing && !game.use.digHeld && JSON.parse(localStorage.getItem('tussock.settings')).vrAction === 'buttons')) throw Error('Choosing VR buttons failed');
await pose('right', [0.22, 1.28, -0.42]);

if (picture) { // a meadow by the water, animals that stand still for it, and an open satchel
  await g.page.evaluate(async () => {
    const { AVATARS } = await import('/src/entity/look.ts'), { game: g } = window.__t, { player: p, mobs, world } = g, { x: X, z: Z } = p.body, yaw = 1.25;
    g.dress(AVATARS[1].look); p.yaw = yaw;
    [['iron_pick', 1], ['iron_blade', 1], ['bow', 1], ['torch', 23], ['oak_planks', 48], ['bread', 5], ['rubble', 64], ['lantern', 3], ['apple', 7], ['oak_sapling', 4], ['flower_1', 9], ['arrow', 40], ['glass', 16], ['wool_teal', 12], ['crate', 2], ['fence', 11], ['campfire', 1], ['roof_tile_stairs', 20], ['sign', 3]].forEach(([key, n], i) => { p.inv.slots[i] = { key, n }; });
    mobs.list.length = 0;
    for (const [kind, far, aside, turn] of [['lopkin', 5.4, -4.7, 2.5], ['shagbrow', 5.8, -2.1, 2.6], ['horse', 8.4, -5.2, 0.9]]) {
      const x = X - Math.sin(yaw) * far + Math.cos(yaw) * aside, z = Z - Math.cos(yaw) * far - Math.sin(yaw) * aside, m = mobs.add(kind, x, world.topSolid(Math.floor(x), Math.floor(z), false) + 1, z, false, 0);
      m.stray = false; m.tick = () => {};
      for (const o of [m, m.body]) for (const k of ['yaw', 'yawPrev', 'head', 'headPrev']) if (typeof o[k] === 'number') o[k] = Math.atan2(x - X, z - Z) + turn;
    }
  });
  await pose('head', [0, 1.6, 0], -12, -6); await wait(900); await tap('left', 'y-button'); await wait(1500);
  await pose('head', [0, 1.6, 0], 1, -8); await pose('left', [-0.19, 1.38, -0.5], -72, 12, -115); await pose('right', [0.2, 1.3, -0.44]);
  // the hand points at the eighth thing in the satchel
  await point('.slot:nth-child(8)', 20);
  await wait(2500);
  await g.page.addStyleTag({ content: 'body > canvas, canvas#view { position: fixed !important; inset: 0 !important; z-index: 2147483646 !important }' }); // the page lies over it otherwise
  await wait(100);
  await sharp(await g.page.screenshot()).resize(1600, 900).jpeg({ quality: 88 }).toFile(out);
  console.log(out);
  await g.close(); process.exit(0);
}

// ------------------------------------------------------------ every button, both sticks and the body

let bad = 0;
const ok = (what, good, more) => { if (!good) bad++; console.log(good ? '  ok  ' : 'WRONG ', what, good ? '' : JSON.stringify(more)); };
const now = () => g.ev(({ game: { player: p, use }, ui, engine }) => ({ at: [p.body.x, p.body.y, p.body.z], eye: engine.cam.pos.toArray(), yaw: p.yaw, slot: p.inv.selected, main: p.inv.main?.key, off: p.inv.off?.key, playing: ui.playing, window: ui.windowKind, hit: use.hit && [use.hit.x, use.hit.y, use.hit.z] }));
const block = (at, up) => g.ev(({ world }, [x, y, z]) => world.get(x, y, z) & 255, [at[0], at[1] + up, at[2]]), tall = (s) => s.eye[1] - s.at[1];
await g.ev(({ world, game: { player: p } }) => { // a place without trees, high above everything
  const x = Math.floor(p.body.x), z = Math.floor(p.body.z), y = 120, { inv } = p;
  for (let i = -14; i <= 14; i++) for (let k = -14; k <= 14; k++) world.set(x + i, y, z + k, 1);
  p.body.put(x + 0.5, y + 1, z + 0.5); p.flying = false; p.yaw = 0; inv.slots.fill(null); inv.slots[0] = { key: 'stone', n: 64 }; inv.slots[1] = { key: 'iron_pick', n: 1 }; inv.selected = 0; inv.off = { key: 'torch', n: 5 };
});
await wait(700);
let a = await now(), b;
ok('the eyes are as high above the ground as always', Math.abs(tall(a) - 1.62) < 0.02, tall(a));
await stick('left', 0, -1); await wait(500); await stick('left', 0, 0); await wait(300); b = await now();
ok('the left stick walks', b.at[2] < a.at[2] - 1 && Math.abs(b.at[0] - a.at[0]) < 0.3, [a.at, b.at]);
for (const [side, x] of [['right', 1], ['left', -1]]) { a = await now(); await stick('right', x, 0); await wait(250); b = await now(); await stick('right', 0, 0); await wait(150); ok(`the right one turns to the ${side}`, (a.yaw - b.yaw) * x > 0.15 && (a.yaw - b.yaw) * x < 0.7, b.yaw - a.yaw); }
a = await now(); await key('right', 'a-button', 1); await wait(180); b = await now(); await key('right', 'a-button', 0); await wait(700); ok('A jumps', b.at[1] > a.at[1] + 0.3, b.at);
await tap('right', 'thumbstick'); b = await now(); ok('the right stick sneaks when it is pressed', tall(b) < 1.5, tall(b)); await tap('right', 'thumbstick');
await tap('right', 'squeeze'); a = await now(); await tap('left', 'squeeze'); b = await now(); ok('the grips take the next and the last thing', a.slot === 1 && b.slot === 0, [a.slot, b.slot]);
await tap('left', 'x-button'); a = await now(); ok('X changes hands', a.main === 'torch' && a.off === 'stone', a); await tap('left', 'x-button');
await pose('right', [0.2, 1.3, -0.4], 0, -40); await wait(250); a = await now(); ok('a hand points at a block', !!a.hit, a.hit);
await tap('left', 'trigger', 120); ok('the left trigger builds', await block(a.hit, 1) === 1); await tap('right', 'trigger'); ok('the right one digs it away again', await block(a.hit, 1) === 0);
await pose('right', [0.2, 1.3, -0.4]); await key('right', 'b-button', 1); await wait(400); b = await now(); await stick('right', 0, -1); await wait(350); await key('right', 'b-button', 0); await wait(300); await stick('right', 0, 0); a = await now();
ok('B opens the ring, and the menu is up in it', b.playing && !a.playing, [b.playing, a.playing]); await tap('right', 'b-button'); ok('B closes the menu', (await now()).playing);
await tap('left', 'y-button'); b = await now(); await tap('left', 'y-button'); a = await now(); ok('Y opens and closes the satchel', !!b.window && a.playing, [b.window, a.playing]);
a = await now(); for (let i = 1; i <= 10; i++) { await pose('head', [0, 1.6, -0.1 * i]); await wait(30); } await wait(200); b = await now();
ok('a metre on real feet is one in the world', Math.abs(Math.hypot(b.eye[0] - a.eye[0], b.eye[2] - a.eye[2]) - 1) < 0.03, [a.eye, b.eye]);
await pose('head', [0, 1.05, -1]); await wait(400); b = await now(); ok('who goes down on their knees sneaks', tall(b) < 1.2, tall(b));
await pose('head', [0, 1.6, -1]); await wait(400); for (const y of [1.64, 1.7, 1.76, 1.8, 1.76, 1.68, 1.6]) { await pose('head', [0, y, -1]); await wait(16); }
a = await now(); let top = 0; for (let i = 0; i < 12; i++) { await wait(30); top = Math.max(top, (await now()).at[1]); } ok('a hop is a jump', top > 121.4, top);
// Change modes from the headset itself. A trigger over the target leaves it untouched.
// A downward stroke has to bring the pick down onto the stone.
await pose('head', [0, 1.6, 0]); await wait(650);
await g.ev(({ game: { player: p }, world, door }) => {
  p.body.put(0.5, 121, 0.5); p.yaw = 0; p.inv.selected = 1;
  door.head.rig.begin(); world.set(0, 121, -1, 1);
});
const lowerPick = async () => {
  for (const y of [1.21, 1.11]) { await pose('right', [0.1, y, -0.46], 0, -30); await wait(25); }
  await wait(400);
};
await pose('right', [0.1, 1.32, -0.46], 0, -30); await wait(650); await lowerPick();
ok('swinging in button mode leaves the block alone', await block([0, 121, -1], 0) === 1);
await g.ev(({ ui }) => { ui.pause(); [...ui.surface.querySelectorAll('button')].find((b) => b.textContent === 'Settings').click(); });
await wait(450); await point('.vr-action.swings'); await wait(450); await tap('right', 'trigger');
ok('Settings switches to hand swings', await g.ev(({ ui }) => ui.surface.querySelector('.vr-action.swings').getAttribute('aria-pressed') === 'true'));
await tap('right', 'b-button'); await tap('right', 'b-button');
await pose('right', [0.1, 1.32, -0.46], 0, -30); await wait(650); await tap('right', 'trigger', 250);
ok('the trigger cannot mine in swing mode', await block([0, 121, -1], 0) === 1);
await lowerPick();
ok('the pickaxe mines on contact', await block([0, 121, -1], 0) === 0);
await pose('right', [-0.56, 1.23, -0.46], 0, -45); await wait(300);
await g.ev(({ game }) => {
  const { player: p, mobs } = game; game.peaceful = false;
  p.inv.slots[1] = { key: 'iron_blade', n: 1 };
  const m = mobs.add('zombie', 0.5, 121, -0.46);
  m.tick = () => {}; m.hp = m.full;
});
await wait(600);
const hurt = () => g.ev(({ game: { mobs } }) => { const m = mobs.list.find((m) => m.kind === 'zombie'); return m.hp < m.full; });
ok('a stationary blade leaves the enemy unharmed', !await hurt());
for (const x of [-0.38, -0.2, -0.02, 0.16]) { await pose('right', [x, 1.23, -0.46], 0, -45); await wait(18); }
await wait(400);
ok('a sword cuts sideways across the enemy', await hurt());
await g.ev((t) => t.door.leave()); await wait(600); ok('and it comes off again', await g.ev((t) => !t.door.on && !t.engine.eyes));
console.log(bad ? `${bad} of them did not work` : 'all of it works');
await g.close();
process.exit(bad ? 1 : 0);
