// Makes the pictures that people hang on their walls: photographs places in the game and paints over them, and draws the rest.
//   npx vite &  then  node tools/pictures.mjs [numbers …]
// URL and ANGLE as for the other tools. The photographs stay in .cache/pictures, so that `KEEP=1` can paint them again without the game.
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { PICTURES } from '../src/data/pictures.ts';
import { drawn } from './drawings.mjs';
import { mixColours, paint } from './painter.mjs';

const SIZE = 1024, OUT = 512, root = dirname(dirname(fileURLToPath(import.meta.url))), cache = join(root, '.cache', 'pictures'), out = join(root, 'public', 'textures', 'pictures');

// ------------------------------------------------------------------ places

// what is built there runs in the page, with the world t.world, the blocks B, the furniture F, the first free height at(x, z) and the place s
const helpers = `const W = t.world, put = (x, y, z, key, look = {}) => { const p = F.pieceOf(key), id = F.ID[key]; W.set(x, y, z, B.voxel(id, F.fresh(p, look))); if (p.tall) W.set(x, y + 1, z, B.voxel(id, F.fresh(p, { ...look, up: true }))); }, luck = (k) => () => (k = (k * 16807) % 2147483647) / 2147483647, ahead = (d, e) => [Math.floor(s.x + 0.5 - Math.sin(s.yaw) * d + Math.cos(s.yaw) * e), Math.floor(s.z + 0.5 - Math.cos(s.yaw) * d - Math.sin(s.yaw) * e)];`;
const level = (under) => `const y = at(s.x, s.z); for (let d = -2; d < 9; d++) for (let e = -5; e <= 5; e++) { const [x, z] = ahead(d, e); for (let h = 0; h < 5; h++) W.set(x, y + h, z, 0); for (const h of [1, 2]) W.set(x, y - h, z, B.voxel(B.${under}, 0)); }`;
const crystals = `const rnd = luck(5); for (let i = 0, n = 0; i < 9000 && n < 70; i++) { const x = s.x - 8 - Math.floor(rnd() * 32), y = 12 + Math.floor(rnd() * 14), z = s.z - 16 + Math.floor(rnd() * 32); if (W.get(x, y, z)) continue; if ([[0, -1, 0], [0, 1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]].some(([a, h, b]) => { const u = W.get(x + a, y + h, z + b) & 255; return u && u !== B.LAVA && u !== B.WATER && u !== B.GLOWCRYSTAL; })) { W.set(x, y, z, B.voxel(B.GLOWCRYSTAL, 0)); n++; } }`;
const flowers = (kinds, much = 0.7) => `const rnd = luck(3); for (let a = -30; a <= 30; a++) for (let b = -30; b <= 30; b++) { const X = s.x + a, Z = s.z + b, y = at(X, Z); if ((W.get(X, y - 1, Z) & 255) === B.TURF && Math.hypot(a, b) > 1.5 && rnd() < ${much}) W.set(X, y, Z, B.voxel(B.FLOWER, ${JSON.stringify(kinds)}[Math.floor(rnd() * ${kinds.length})])); }`;
const jetty = `for (let i = 0; i < 17; i++) { const z = s.z - 4 - i; for (const k of [0, 1]) W.set(s.x + k, 65, z, B.voxel(B.OAK_PLANKS, 0)); if (i % 4 === 0) for (const k of [-1, 2]) { for (let h = 0; h < 6; h++) W.set(s.x + k, 65 - h, z, B.voxel(B.OAK_LOG, 0)); W.set(s.x + k, 66, z, B.voxel(B.FENCE, 0)); if (i % 8 === 0) W.set(s.x + k, 67, z, B.voxel(B.LANTERN, 0)); } }`;
const posts = `for (const [a, b] of [[-3, -7], [2, -11], [-6, -15], [5, -19], [-1, -24], [4, -8]]) { let y = 70; while (y > 56 && !(W.get(s.x + a, y, s.z + b) & 255)) y--; for (let h = y - 4; h < 67; h++) W.set(s.x + a, h, s.z + b, B.voxel(B.OAK_LOG, 0)); W.set(s.x + a, 67, s.z + b, B.voxel(B.LANTERN, 0)); }`;
const lit = `const w = []; for (let x = s.x - 34; x < s.x - 4; x++) for (let z = s.z - 14; z < s.z + 14; z++) for (let y = 62; y < 90; y++) if ([B.PANE, B.GLASS].includes(W.get(x, y, z) & 255)) w.push([x, y, z]); const cx = w.reduce((a, p) => a + p[0], 0) / w.length, cz = w.reduce((a, p) => a + p[2], 0) / w.length; for (const [x, y, z] of w) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Z = z + b; if (Math.hypot(X - cx, Z - cz) < Math.hypot(x - cx, z - cz) && !W.get(X, y, Z)) W.set(X, y, Z, B.voxel(B.LANTERN, 0)); }`;
const room = (inside) => `const X = s.x, Y = 180, Z = s.z; for (let a = -4; a <= 4; a++) for (let b = -1; b <= 7; b++) for (let h = -1; h <= 4; h++) W.set(X + a, Y + h, Z + b, Math.abs(a) === 4 || b === -1 || b === 7 || h === -1 || h === 4 ? B.voxel(h === -1 ? B.OAK_PLANKS : B.PLASTER, 0) : 0); for (const b of [2, 3]) for (const h of [1, 2]) W.set(X + 4, Y + h, Z + b, B.voxel(B.GLASS, 0)); ${inside} t.engine.cam.pos.set(X + 0.5 + s.at[0], Y + s.at[1], Z + s.at[2]);`;

const LAND = { brushes: [44, 22, 12, 7, 4], care: 0.095, reach: 1.15 }, FACE = { brushes: [36, 18, 9, 5, 3], care: 0.075 }, VIVID = { rich: 1.3 };
/** By the number of the picture. Creatures stand in a line across the view (`line`), as in the inspection view of the game; `fly` puts small ones into the air. */
const PLACES = {
  0: { x: -1172, z: 199, yaw: 4.71, h: 3, pitch: 0.05, time: 0.29, fov: 60, paint: LAND, mix: { rich: 1.2, lift: 0.28, contrast: 1.12 } },
  1: { x: 140, z: 1200, yaw: 0, h: 1.7, time: 0.36, fov: 60, paint: LAND, mix: { rich: 1.25, lift: 0.18 } },
  2: { x: -804, z: -260, yaw: 3.14, h: 1.5, pitch: -0.02, time: 0.40, fov: 46, line: { lineup: 'drumlin,drumlin,drumlin', dist: 5.6, gap: 1.7, turn: '0.9,0.3,-0.8', graze: '0,0,1', look: '0.3,0,-0.3' }, mix: { rich: 1.2, lift: 0.1 } },
  3: { x: -1040, z: -20, yaw: 3.14, h: 3, time: 0.4, fov: 60, paint: LAND, mix: { rich: 1.35 } },
  4: { x: 200, z: 560, yaw: 0.25, h: 2.6, time: 0.755, fov: 58, make: jetty, paint: LAND, mix: { rich: 1.15, lift: 0.22 } },
  5: { x: -393, z: 989, yaw: 1.57, h: 1.7, pitch: 0.02, time: 0.39, fov: 56, paint: LAND, mix: { lift: 0.08 } },
  6: { x: -600, z: -200, yaw: 2.62, h: 1.3, time: 0.70, fov: 44, line: { lineup: 'horse,horse', dist: 5.4, gap: 1.35, turn: '0.9,-0.75', coat: '0,2', look: '0.25,-0.2', nod: '-0.05,0.12' }, mix: { rich: 1.15 } },
  7: { x: -484, z: 956, yaw: 3.0, h: 1.5, pitch: -0.05, time: 0.37, fov: 56, make: flowers([0, 0, 0, 0, 0, 0, 0, 0, 1, 2], 0.9), paint: LAND, mix: { rich: 1.3, lift: 0.2 } },
  8: { x: 200, z: 560, yaw: 4.19, h: 3, time: 0.33, fov: 60, cover: 0.42, paint: LAND, mix: { rich: 1.5, contrast: 1.15 } },
  9: { x: -520, z: 1000, yaw: 3.14, h: 3, time: 0.7, fov: 60, paint: LAND, mix: { rich: 1.15 } },
  10: { x: -1060, z: 1060, yaw: 0, h: 2, time: 0.775, fov: 60, make: posts, paint: LAND, mix: { rich: 1.2, lift: 0.3 } },
  11: { x: 1020, z: 140, yaw: 2.09, h: 0.5, pitch: -0.13, time: 0.36, fov: 25, line: { lineup: 'frog', dist: 1.9, gap: 1, turn: 0.45, coat: 0, look: 0.1 }, make: level('MOSSY_RUBBLE'), paint: FACE },
  12: { x: 580, z: 540, yaw: 0.52, h: 2, time: 0.735, fov: 60, paint: LAND, mix: { rich: 1.25 } },
  13: { x: -860, z: 100, yaw: 1.57, h: 0.8, pitch: 0.06, time: 0.35, fov: 40, make: level('SNOW'), line: { lineup: 'wolf,wolf', dist: 3.4, gap: 1.5, turn: '0.5,-0.35', coat: '0,1', look: '0.3,-0.3', nod: '-0.15,-0.05' }, mix: { rich: 1.35, lift: 0.05 } },
  14: { x: 1020, z: 140, yaw: 2.09, h: 2, time: 0.75, fov: 60, paint: LAND, mix: { rich: 1.2, lift: 0.12 } },
  15: { x: -484, z: 956, yaw: 3.14, h: 0.62, pitch: -0.08, time: 0.36, fov: 34, make: `const y = at(s.x, s.z), rnd = luck(9); for (let d = 1; d < 12; d++) for (let e = -5; e <= 5; e++) { const [x, z] = ahead(d, e); if (d === 1 && e) continue; W.set(x, at(x, z), z, B.voxel(B.FLOWER, [1, 5, 1, 4][Math.floor(rnd() * 4)])); }`, fly: { small: 'bufftail,honeybee', dist: 1.15, gap: 0.42, up: -0.16, turn: 0.9, fly: 1, lift: 1, flap: 0.5 }, paint: FACE, mix: { rich: 1.25, lift: 0.1 } },
  16: { x: 386, z: -111, yaw: 1.57, y: 14.5, pitch: 0.02, time: 0.4, fov: 66, make: crystals, paint: LAND, mix: { rich: 1.2, lift: 0.2 } },
  17: { x: -393, z: 989, yaw: 1.57, h: 1.7, time: 0.86, fov: 56, make: lit, paint: LAND, mix: { rich: 1.2, lift: 0.35 } },
  18: { x: -860, z: 100, yaw: 1.57, h: 5, pitch: 0.05, time: 0.272, fov: 54, paint: LAND, mix: { rich: 1.45, lift: 0.1 } },
  19: { x: -393, z: 989, yaw: 1.57, h: 1.85, pitch: -0.17, time: 0.36, fov: 31, line: { lineup: 'cat', dist: 3.4, gap: 1, turn: 0.4, coat: 1, sit: 1, look: 0.25 }, make: `for (const [a, b] of [[-3, 0], [-4, 1], [-4, -1]]) W.set(s.x + a, at(s.x + a, s.z + b), s.z + b, B.voxel(B.BARREL, 1));`, paint: FACE },
  20: { x: 580, z: -40, yaw: 1.57, h: 1.2, time: 0.36, fov: 40, line: { lineup: 'panda,panda', dist: 4.2, gap: 1.2, turn: '0.5,-0.6', sit: '1,0' }, mix: { rich: 1.25, lift: 0.1 } },
  21: { x: -600, z: -200, yaw: 3.14, y: 181, pitch: -0.25, time: 0.298, fov: 37, at: [-0.5, 1.8, 0.75], make: room(`put(X, Y, Z + 3, 'table', { finish: 4, more: 1 }); put(X - 1, Y, Z + 3, 'table', { finish: 4, more: 1 }); put(X, Y + 1, Z + 3, 'fruit_bowl', { style: 0, colour: 6 }); put(X - 1, Y + 1, Z + 3, 'tea_set', { colour: 6, facing: 2 });`), paint: FACE, mix: { rich: 1.15, lift: 0.1 } },
  22: { x: -600, z: -200, yaw: 3.24, y: 181, pitch: -0.14, time: 0.30, fov: 52, at: [0.1, 1.55, 0.5], make: room(`put(X + 2, Y, Z + 5, 'armchair', { facing: 2, colour: 6, finish: 4 }); put(X + 3, Y, Z + 6, 'floor_lamp', { on: true, style: 0, colour: 1 }); for (const a of [0, -1]) for (const h of [0, 1]) put(X + a, Y + h, Z + 6, 'bookcase', { facing: 2, finish: 4, more: 4 + ((a + 2 + h * 2) % 4) }); for (const a of [-1, 0, 1]) for (const b of [3, 4]) put(X + a, Y, Z + b, 'rug', { style: 0, colour: 3 }); put(X + 1, Y, Z + 6, 'houseplant', { style: 1, colour: 2 }); put(X - 2, Y, Z + 6, 'cabinet', { facing: 2, finish: 4 }); put(X - 2, Y + 1, Z + 6, 'table_lamp', { on: true, style: 1, colour: 1 });`), paint: FACE, mix: { rich: 1.1, lift: 0.1 } },
  23: { x: -600, z: -200, yaw: 2.62, y: 186.5, time: 0.70, fov: 30, make: `for (let a = -6; a <= 6; a++) for (let b = -6; b <= 6; b++) W.set(s.x + a, 184, s.z + b, B.voxel(B.STONE, 0));`, line: { lineup: 'settler', dist: 2.6, gap: 1, turn: 0.5, coat: 3, look: -0.2, nod: 0 }, paint: FACE, mix: { rich: 1.05 } },
  24: { x: 580, z: -40, yaw: 1.57, h: 1.5, time: 0.36, fov: 30, line: { lineup: 'pedlar', dist: 2.6, gap: 1, turn: -0.5, coat: 0, look: 0.2, nod: 0 }, paint: FACE, mix: { rich: 1.1 } },
};

/** Photographs places one after another. */
async function photograph(numbers) {
  const { open } = await import('./drive.mjs');
  for (const flying of [false, true]) {
    const list = numbers.filter((n) => !!PLACES[n].fly === flying);
    if (!list.length) continue;
    const first = PLACES[list[0]], g = await open(`seed=7&x=${first.x}&z=${first.z}&q=high&${flying ? new URLSearchParams({ ...first.fly, air: 1 }) : 'lineup=horse&dist=9000'}`, { w: SIZE, h: SIZE });
    await g.ev(async () => { window.B = await import('/src/world/blocks.ts'); window.F = await import('/src/world/furniture.ts'); });
    const settled = () => g.page.waitForFunction(() => {
      const t = window.__t, s = window.__place, c = t.engine.cam;
      if (s.y === undefined && !s.stood) { const y = t.world.topSolid(s.x, s.z, false); if (y > 0) { c.pos.y = y + 1 + s.h; s.stood = true; } return false; }
      return t.engine.view.missing === 0 && t.pool.pending === 0 && t.engine.view.arrivals === 0;
    }, null, { timeout: 15000, polling: 60 }).catch(() => console.log('something is still missing in the picture'));
    for (const n of list) {
      const s = PLACES[n];
      await g.ev((t, s) => { // everybody else goes far away
        const { cam, sky } = t.engine; cam.pos.set(s.x + 0.5, s.y ?? 130, s.z + 0.5); cam.yaw = s.yaw; cam.pitch = s.pitch ?? 0; cam.fov = s.fov; sky.cover = s.cover ?? 0.235; sky.setTime(s.time);
        if (!s.fly) { for (const k of [...t.q.keys()]) if (!['seed', 'x', 'z', 'q'].includes(k)) t.q.delete(k); t.q.set('lineup', 'horse'); t.q.set('dist', '9000'); }
        window.__place = s;
      }, { ...s, paint: undefined });
      await settled();
      if (s.make) { await g.page.evaluate(`(() => { const t = window.__t, s = window.__place, { B, F } = window, at = (x, z) => t.world.topSolid(x, z, false) + 1; ${helpers} ${s.make} })()`); await g.wait(400); await settled(); }
      if (s.line) await g.ev((t, l) => { for (const [k, v] of Object.entries(l)) t.q.set(k, String(v)); }, s.line);
      await g.wait(1000);
      await g.shot(join(cache, `${n}.png`));
    }
    await g.close();
  }
}

// ------------------------------------------------------------------ all of them

const asked = process.argv.slice(2).map(Number), numbers = PICTURES.map((_, i) => i).filter((i) => !asked.length || asked.includes(i));
await mkdir(cache, { recursive: true });
await mkdir(out, { recursive: true });
const places = numbers.filter((n) => PLACES[n] && !(process.env.KEEP && existsSync(join(cache, `${n}.png`))));
if (places.length) await photograph(places);
let bytes = 0;
for (const n of numbers) {
  const s = PLACES[n], d = s ? null : await drawn(n, SIZE);
  if (!s && !d) { console.log(`nobody has made "${PICTURES[n]}" yet`); continue; }
  const raw = s ? await sharp(join(cache, `${n}.png`)).removeAlpha().resize(SIZE, SIZE).raw().toBuffer() : d.raw, p = Float32Array.from(raw, (v) => v / 255);
  const look = s ? { ...(s.paint ?? { brushes: [40, 20, 10, 6, 3.5], care: 0.085 }) } : d.paint, done = look ? paint(mixColours(p, s ? { ...VIVID, ...s.mix } : { rich: 1, contrast: 1, warm: 0 }), SIZE, SIZE, { seed: n + 1, ...look }) : p;
  const { size } = await sharp(Buffer.from(Uint8Array.from(done, (v) => v * 255 + 0.5)), { raw: { width: SIZE, height: SIZE, channels: 3 } }).resize(OUT, OUT, { kernel: 'lanczos3' }).avif({ quality: 66, effort: 5 }).toFile(join(out, `${n}.avif`));
  bytes += size;
}
console.log(`${numbers.length} pictures, ${(bytes / 1e6).toFixed(2)} MB`);
