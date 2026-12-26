// The logo of Meta Horizon for a dark ground (only the ink of its letters is white) and the word Store beside it: node model/store.mjs out.png <height in pixels>
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(new URL('../game/package.json', import.meta.url))('playwright-core');
const [out, high] = [process.argv[2], Number(process.argv[3] ?? 96)], svg = readFileSync('ref/Meta_Horizon_logo.svg', 'utf8').replace(/<\?xml[^>]*>/, '').replaceAll(/#1c2b33/gi, '#ffffff');
const font = readFileSync('deps/fonts/Figtree.ttf').toString('base64'), b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true }), p = await b.newPage({ viewport: { width: 2560, height: 400 } });
await p.setContent(`<style>@font-face{font-family:F;font-weight:300 900;src:url(data:font/ttf;base64,${font})}body{margin:0;background:transparent}#a{display:inline-flex;align-items:center;padding:20px}svg{height:${high}px;width:auto;display:block}i{font:530 ${high * 1.185}px/1 F;color:#fff;margin-left:${high * 0.34}px;letter-spacing:-.015em;transform:translateY(.024em)}</style><div id=a>${svg}<i>Store</i></div>`);
await p.waitForTimeout(300);
await p.locator('#a').screenshot({ path: out, omitBackground: true });
await b.close();
