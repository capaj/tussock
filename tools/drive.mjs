// Opens the running game in headless Chrome for automated play. Used by the scripts next to it.
import { chromium } from 'playwright-core';

export async function open(query, { w = 1280, h = 720, angle = process.env.ANGLE ?? 'gl', url = process.env.URL ?? 'http://localhost:5173/', vsync = false, init = '', agent } = {}) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME ?? '/usr/bin/google-chrome', headless: true,
    args: [`--use-angle=${angle}`, '--ignore-gpu-blocklist', '--mute-audio', '--autoplay-policy=no-user-gesture-required', ...(vsync ? [] : ['--disable-frame-rate-limit', '--disable-gpu-vsync'])],
  });
  const page = await browser.newPage({ viewport: { width: w, height: h }, ...(agent ? { userAgent: agent } : {}) }), logs = [];
  page.on('console', (m) => { if (m.type() !== 'debug' && !/404/.test(m.text())) logs.push(`[${m.type()}] ${m.text().slice(0, 900)}`); });
  page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}\n${(e.stack ?? '').split('\n').slice(1, 4).join('\n')}`));
  if (init) await page.addInitScript({ content: init });
  const t0 = Date.now();
  await page.goto(`${url}?${query}`);
  const ready = await page.waitForFunction(() => window.__t?.ready, null, { timeout: 45000, polling: 100 }).then(() => true, () => false);
  return {
    page, browser, logs, ready, loadMs: Date.now() - t0,
    /** Runs code in the page; `t` is the game's handle. */
    ev: (fn, arg) => page.evaluate(`((t, a) => (${fn})(t, a))(window.__t, ${JSON.stringify(arg) ?? 'undefined'})`),
    wait: (ms) => page.waitForTimeout(ms),
    shot: (path) => page.screenshot({ path }),
    async close() { await browser.close(); if (logs.length) console.log(logs.slice(0, 16).join('\n')); },
  };
}
