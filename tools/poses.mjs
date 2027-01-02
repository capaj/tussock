// Photographs creatures in a bright studio, one row of the sheet for every set of parameters, to see whether their poses are right.
//   npx vite &  then  node tools/poses.mjs out.png "lineup=settler,settler,pedlar&dist=5" "sit=1" "act=fish&at=0,0.5,1&turn=1.57"
// The first set goes for all rows, and each row may change it. The parameters are those of src/debug.ts, and besides: `say` is written onto the row,
// `high` is how high the camera is, `down` how far it looks down, `floor` the key of the block they stand on, `seat` that of one they sit on, `deep` puts that many cells of water in front of them.
// URL and ANGLE as for the other tools. W and H: the size of one row.
import sharp from 'sharp';
import { open } from './drive.mjs';

const [out, all = '', ...rows] = process.argv.slice(2), W = Number(process.env.W ?? 1500), H = Number(process.env.H ?? 420), X = 400, Y = 168, Z = 400;
const sets = (rows.length ? rows : ['']).map((r) => new URLSearchParams([...new URLSearchParams(all), ...new URLSearchParams(r)]));
const g = await open(`seed=7&x=${X}&z=${Z}&y=${Y + 2}&q=${process.env.Q ?? 'high'}&lineup=settler`, { w: W, h: H, vsync: true });
await g.ev(async () => { window.B = await import('/src/world/blocks.ts'); });
const settled = () => g.page.waitForFunction(() => { const t = window.__t; return t.engine.view.missing === 0 && t.pool.pending === 0 && t.engine.view.arrivals === 0; }, null, { timeout: 30000, polling: 60 }).catch(() => console.log('something is still missing in the picture'));
await settled();
const last = (p, k) => p.getAll(k).at(-1), pictures = [];
let was = '';
for (const p of sets) {
  const flat = Object.fromEntries([...new Set(p.keys())].map((k) => [k, last(p, k)])), stage = [flat.floor, flat.seat, flat.deep, flat.wall].join();
  if (stage !== was) {
    await g.ev(({ world: w }, { x, y, z, floor, seat, deep, wall }) => {
      const { B } = window, id = (k) => { const i = B.BLOCKS.findIndex((b) => b?.key === k); if (i < 0) throw new Error(`no block ${k}`); return i; }, put = (x, y, z, i, s = 0) => w.set(x, y, z, B.voxel(i, s));
      for (let i = -14; i <= 14; i++) for (let k = -12; k <= 8; k++) for (let h = -1; h < 7; h++) { const v = h < 0 || (k === -12 && wall !== 'none') ? id(h < 0 ? floor ?? 'plaster' : 'plaster') : 0; if ((w.get(x + i, y + h, z + k) & 255) !== v) put(x + i, y + h, z + k, v); }
      if (seat) { const [k, s] = seat.split(':'); for (let i = -14; i <= 14; i++) put(x + i, y, z - 5, id(k), Number(s ?? 0)); }
      if (deep) for (let i = -14; i <= 14; i++) for (let k = 0; k < Number(deep); k++) { put(x + i, y - 2, z - 4 + k, id('dirt')); put(x + i, y - 1, z - 4 + k, id('water')); }
    }, { x: X, y: Y, z: Z, floor: flat.floor, seat: flat.seat, deep: flat.deep, wall: flat.wall });
    was = stage;
    await g.wait(300);
    await settled();
  }
  await g.ev((t, { set, x, y, z }) => {
    for (const k of [...t.q.keys()]) if (!['seed', 'x', 'y', 'z', 'q'].includes(k)) t.q.delete(k);
    for (const [k, v] of Object.entries(set)) t.q.set(k, v);
    const { cam } = t.engine, d = Number(set.dist ?? 5);
    cam.pos.set(x + 0.5, y + Number(set.high ?? 1.1), z - 4.5 + d); cam.yaw = 0; cam.pitch = -Number(set.down ?? 0.04); cam.fov = Number(set.fov ?? 42);
    t.q.set('time', set.time ?? '0.40');
  }, { set: flat, x: X, y: Y, z: Z });
  await g.wait(Number(flat.wait ?? 700));
  const png = await g.page.screenshot(), say = flat.say ?? [...new URLSearchParams(rows[pictures.length] ?? '')].map((e) => e.join(' ')).join('   ');
  const text = Buffer.from(`<svg width="${W}" height="26"><rect width="${W}" height="26" fill="#000a"/><text x="8" y="18" font-family="sans-serif" font-size="15" fill="#fff">${say.replace(/[<&]/g, ' ')}</text></svg>`);
  pictures.push(await sharp(png).composite([{ input: text, top: 0, left: 0 }]).png().toBuffer());
}
await sharp({ create: { width: W, height: H * pictures.length, channels: 3, background: '#000' } }).composite(pictures.map((input, i) => ({ input, top: i * H, left: 0 }))).png().toFile(out);
await g.close();
console.log(`${pictures.length} rows in ${out}`);
