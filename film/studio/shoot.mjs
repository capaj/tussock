// Films shots of the game. node studio/shoot.mjs <shot>[,<shot>...] [--look] [--size 2560x1440] [--from 3840x2160] [--sub 4] [--at 0,60,...] [--q ultra]
//   --look: small and quick, and only a sheet of pictures (takes/look/<shot>.jpg) instead of a movie
import { spawn } from 'node:child_process';
import { createReadStream, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url)), FILM = dirname(HERE), { chromium } = createRequire(join(FILM, 'game/package.json'))('playwright-core');
const args = process.argv.slice(2), names = args[0].split(','), flag = (n, or) => { const i = args.indexOf(`--${n}`); return i < 0 ? or : args[i + 1] ?? true; }, has = (n) => args.includes(`--${n}`);
const look = has('look'), size = (s) => s.split('x').map(Number), [w, h] = size(flag('size', look ? '960x540' : '2560x1440')), [W, H] = size(flag('from', look ? '960x540' : '3840x2160')), sub = Number(flag('sub', look ? 1 : 4)), GAME = process.env.GAME ?? 'http://127.0.0.1:5399';
mkdirSync(join(FILM, 'takes/look'), { recursive: true });

let sink = null;
const server = createServer((q, a) => {
  const u = new URL(q.url, 'http://x');
  a.setHeader('access-control-allow-origin', '*');
  if (q.method === 'OPTIONS') { a.setHeader('access-control-allow-headers', '*'); a.end(); return; }
  if (u.pathname.endsWith('.js')) { a.setHeader('content-type', 'text/javascript'); a.setHeader('cache-control', 'no-store'); createReadStream(join(HERE, u.pathname)).on('error', () => { a.statusCode = 404; a.end(); }).pipe(a); return; }
  if (u.pathname === '/frame') { const parts = []; q.on('data', (d) => parts.push(d)); q.on('end', () => { void sink(Number(u.searchParams.get('i')), parts).then(() => a.end(), (e) => { a.statusCode = 500; a.end(String(e)); }); }); return; }
  a.statusCode = 404; a.end();
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const post = `http://127.0.0.1:${server.address().port}`;

const encoder = (out, how) => {
  const f = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-r', '60', '-i', '-', ...how, out], { stdio: ['pipe', 'inherit', 'inherit'] });
  return { done: new Promise((ok, no) => f.on('close', (c) => (c ? no(new Error(`ffmpeg ${c}`)) : ok()))), write: async (parts) => { for (const d of parts) if (!f.stdin.write(d)) await new Promise((ok) => f.stdin.once('drain', ok)); }, end: () => f.stdin.end() };
};

const browser = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', headless: true, args: [`--use-angle=${process.env.ANGLE ?? 'vulkan'}`, '--ignore-gpu-blocklist', '--mute-audio', '--disable-frame-rate-limit', '--disable-gpu-vsync', '--js-flags=--expose-gc'] });
let bad = 0;
try {
  for (const name of names) {
    const { default: shot } = await import(join(HERE, 'scenes', `${name}.js`)), t0 = Date.now(), logs = [];
    const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
    page.on('console', (m) => { if (m.type() !== 'debug' && !/404/.test(m.text())) logs.push(`[${m.type()}] ${m.text().slice(0, 600)}`); });
    page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message} ${(e.stack ?? '').split('\n').slice(1, 4).join(' ')}`));
    try {
      await page.addInitScript({ path: join(HERE, 'clock.js') });
      await page.goto(`${GAME}/?${shot.query}&q=${flag('q', 'ultra')}`);
      await page.waitForFunction(() => window.__t?.ready, null, { timeout: 60000, polling: 100 });
      await page.addScriptTag({ type: 'module', content: readFileSync(join(HERE, 'stage.js'), 'utf8') });
      await page.waitForFunction(() => window.film.up, null, { timeout: 10000, polling: 50 });
      const loaded = Date.now() - t0, lead = shot.still ? 0 : shot.lead ?? 12, all = Number(flag('n', shot.still ? 24 : 16)), step = Math.max(1, shot.frames / all), at = flag('at', null), want = at ? at.split(',').map((v) => Number(v) + lead) : look ? Array.from({ length: Math.min(all, shot.frames) }, (_, i) => Math.round(i * step) + lead) : null;
      const out = want ? join(FILM, 'takes/look', `${name}.jpg`) : join(FILM, 'takes', `${name}.mp4`), cols = want ? Math.min(at ? 2 : 4, want.length) : 0;
      const enc = want ? encoder(out, ['-vf', `vflip,scale=${at ? w : 640}:-2,tile=${cols}x${Math.ceil(want.length / cols)}:padding=4,format=yuvj420p`, '-frames:v', '1', '-q:v', '2'])
        : encoder(out, ['-vf', 'vflip,scale=out_color_matrix=bt709:out_range=tv,format=yuv444p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-c:v', 'libx264', '-preset', 'veryfast', '-qp', '8', '-g', '30', '-movflags', '+faststart']);
      const early = new Map();
      let next = 0, line = Promise.resolve();
      sink = (i, parts) => { early.set(want ? want.indexOf(i) : i, parts); return (line = line.then(async () => { while (early.has(next)) { const d = early.get(next); early.delete(next++); await enc.write(d); } })); };
      const r = await page.evaluate(([n, o]) => window.film.shoot(n, o), [name, { w, h, W, H, sub, want, post, seed: shot.seed ?? 1 }]);
      enc.end();
      await enc.done;
      if (!want) writeFileSync(join(FILM, 'takes', `${name}.json`), JSON.stringify(r));
      console.log(`${name}: ${r.frames} pictures, ${loaded} ms loading, ${(r.ms / 1000).toFixed(1)} s filming (${(r.ms / (want ? r.frames : r.frames * sub)).toFixed(1)} ms each), ${r.inner} -> ${r.out} -> ${w}x${h}, ${r.gpu.slice(0, 60)}, ${JSON.stringify(r.spent)}, ${r.heard.length} sounds ${JSON.stringify(r.marks)} ${JSON.stringify(r.facts)}\n  ${out}`);
    } catch (e) { bad++; console.log(`${name} FAILED: ${e.message.slice(0, 1200)}`); }
    if (logs.length) console.log([...new Set(logs)].slice(0, 10).join('\n'));
    await page.close();
  }
} finally { await browser.close(); server.close(); }
process.exit(bad ? 1 : 0);
