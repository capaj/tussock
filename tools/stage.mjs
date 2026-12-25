// Takes the picture behind those who choose what to look like on the page with the public servers: a deck at a lake, the far shore out of focus.
//   npx vite &  then  node tools/stage.mjs
// URL and ANGLE as for the other tools. src/site/podium.ts moves the picture along with its lens, so it has to be taken the way it says there.
import { stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { open } from './drive.mjs';

/** Size of the photograph, which is taken `FINER` times as large. */
const W = 2560, H = 1440, FINER = 2, FOV = 55, out = join(dirname(dirname(fileURLToPath(import.meta.url))), 'src', 'site', 'stage.avif');
/** How high the camera is above the planks, how far away from it they stand, and how wide its lens is open, in metres. `SHARP`: how much of that nobody sees, so that the planks around their feet stay sharp. */
const EYE = 1.25, FAR = 4, LENS = 0.056, SHARP = 0.035;
/** How far up the picture reaches, for each metre of distance. */
const UP = 0.29;
/** At this time of day, with the camera turned like this, the sun shines from where the lamp of the portraits is: see STUDIO in src/render/fur.ts. */
const TIME = 0.375, YAW = 1.0568, SUN = [0.471, 0.882];
const X = -1072, Z = 1046, WATER = 64;

const g = await open(`seed=7&x=${X}&z=${Z}&y=${WATER + 2}&q=ultra`, { w: W * FINER, h: H * FINER, vsync: true });
await g.ev(async () => { window.B = await import('/src/world/blocks.ts'); });
const settled = () => g.page.waitForFunction(() => { const t = window.__t; return t.engine.view.missing === 0 && t.pool.pending === 0 && t.engine.view.arrivals === 0; }, null, { timeout: 20000, polling: 60 }).catch(() => console.log('something is still missing in the picture'));
await g.ev((t, s) => { const { cam, sky } = t.engine; cam.pos.set(s.x + 0.5, s.y, s.z + 0.5); cam.yaw = s.yaw; cam.pitch = 0; cam.fov = s.fov; sky.setTime(s.time); }, { x: X, y: WATER + 1 + EYE, z: Z, yaw: YAW, fov: FOV, time: TIME });
await g.wait(200);
await settled();
await g.ev(({ world: w }, { x, z, y, sun: [a, b] }) => {
  const { B } = window, put = (x, y, z, id) => w.set(x, y, z, B.voxel(id, 0));
  // the trees behind the camera would throw their shadows on the deck
  for (let t = -2; t < 90; t++) for (let k = -40; k <= 40; k++) { const X = Math.round(x + a * t + b * k), Z = Math.round(z + b * t - a * k); for (let h = y + 2; h < y + 48; h++) if (w.get(X, h, Z)) w.set(X, h, Z, 0); }
  for (let i = -8; i <= 2; i++) for (let k = -6; k <= 2; k++) {
    for (let h = 1; h < 6; h++) w.set(x + i, y + h, z + k, 0);
    put(x + i, y, z + k, B.BIRCH_PLANKS);
    if ((i === -8 || i === 2) && (k + 6) % 4 === 0 || (k === -6 || k === 2) && (i + 8) % 4 === 0) for (let h = 1; h < 7; h++) put(x + i, y - h, z + k, B.PINE_LOG);
  }
  put(x - 7, y + 1, z - 6, B.FENCE); put(x - 7, y + 2, z - 6, B.FENCE); put(x - 7, y + 3, z - 6, B.LANTERN);
}, { x: X, z: Z, y: WATER, sun: SUN });
await g.wait(400);
await settled();
await g.wait(1600);
const png = await g.page.screenshot();
await g.close();

// out of focus the way a lens does it: discs of light, the larger the further something is from where they stand. All that matters lies on the ground or far away
const raw = await sharp(png).removeAlpha().resize(W, H, { kernel: 'lanczos3' }).raw().toBuffer(), light = Float32Array.from(raw, (v) => (v / 255) ** 2.2), f = H / 2 / Math.tan((FOV * Math.PI) / 360), top = Math.round(H / 2 - UP * f), rows = H - top, done = Buffer.alloc(W * rows * 3);
for (let y = 0; y < rows; y++) {
  const below = (y + top + 0.5 - H / 2) / f, r = (LENS / 2) * f * Math.max(0, Math.abs(1 / FAR - Math.max(below, 0) / EYE) - SHARP), n = Math.max(1, Math.ceil(r * r * 1.6)), taps = Array.from({ length: n }, (_, i) => [Math.cos(i * 2.39996) * r * Math.sqrt((i + 0.5) / n), Math.sin(i * 2.39996) * r * Math.sqrt((i + 0.5) / n)].map(Math.round));
  for (let x = 0; x < W; x++) {
    let a = 0, b = 0, c = 0;
    for (const [dx, dy] of taps) { const i = (Math.min(H - 1, Math.max(0, y + top + dy)) * W + Math.min(W - 1, Math.max(0, x + dx))) * 3; a += light[i]; b += light[i + 1]; c += light[i + 2]; }
    const o = (y * W + x) * 3;
    done[o] = (a / n) ** (1 / 2.2) * 255 + 0.5; done[o + 1] = (b / n) ** (1 / 2.2) * 255 + 0.5; done[o + 2] = (c / n) ** (1 / 2.2) * 255 + 0.5;
  }
}
await sharp(done, { raw: { width: W, height: rows, channels: 3 } }).avif({ quality: 66, effort: 6 }).toFile(out);
console.log(`${W} x ${rows}, ${((await stat(out)).size / 1024).toFixed(0)} KB, ${(W / 2 / f).toFixed(3)} to every side, ${(H / 2 / f).toFixed(3)} down for each metre`);
