// Takes screenshots of the running game: node tools/shot.mjs out.png "seed=7&x=0&z=0" [w] [h] [settle seconds]
import { chromium } from 'playwright-core';
const [out, query, W = '1600', H = '900', settle = '1.5'] = process.argv.slice(2);
const base = process.env.URL ?? 'http://localhost:5173/';
const b = await chromium.launch({ executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', headless: true, args: [`--use-angle=${process.env.ANGLE ?? 'gl'}`, '--ignore-gpu-blocklist', '--disable-frame-rate-limit', '--disable-gpu-vsync', '--mute-audio'] });
const p = await b.newPage({ viewport: { width: +W, height: +H } });
const logs = [];
p.on('console', (m) => { if (m.type() !== 'debug') logs.push(`[${m.type()}] ${m.text()}`); });
p.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`));
await p.goto(`${base}?${query}`);
const ok = await p.waitForFunction(() => window.__t && window.__t.engine.view.missing === 0 && window.__t.pool.pending === 0 && window.__t.engine.view.arrivals === 0 && window.__t.engine.view.active.length > 4, null, { timeout: 40000, polling: 200 }).then(() => true, () => false);
await p.waitForTimeout(+settle * 1000);
if (process.env.EVAL) console.log('eval', JSON.stringify(await p.evaluate(process.env.EVAL)));
const st = await p.evaluate(async () => {
  const t = window.__t; if (!t) return null; const e = t.engine; e.timer.enabled = true; const n = 90, a = performance.now(); for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame); const ms = (performance.now() - a) / n;
  return { gpu: e.gpuName, frameMs: +ms.toFixed(2), calls: e.renderer.info.render.calls, tris: e.renderer.info.render.triangles, active: e.view.active.length, visible: e.view.visible.length, gpuMs: Object.fromEntries([...e.timer.ms].map(([k, v]) => [k, +v.toFixed(2)])), total: +e.timer.total.toFixed(2) };
}).catch((e) => String(e));
await p.screenshot({ path: out });
console.log(ok ? 'settled' : 'NOT settled', JSON.stringify(st));
for (const l of logs.slice(0, 14)) console.log(l.slice(0, 1500));
await b.close();
