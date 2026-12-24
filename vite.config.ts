import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig, type Connect, type Plugin } from 'vite';
import type { Ears } from './src/server/lan.ts';

/** Browsers cannot look around the local network, so the page asks whoever sent it. The first question starts the listening. */
function lan(): Plugin {
  let ears: Ears | null = null;
  const answer: Connect.NextHandleFunction = (_, a) => {
    void (async () => {
      if (!ears) { const { Ears } = await import('./src/server/lan.ts'); ears ??= new Ears(null, () => { ears = null; }); await new Promise((ok) => setTimeout(ok, 250)); }
      a.setHeader('content-type', 'application/json');
      a.setHeader('cache-control', 'no-store');
      a.end(JSON.stringify({ servers: ears?.list() ?? [] }));
    })();
  };
  return { name: 'tussock-lan', configureServer: (s) => { s.middlewares.use('/lan', answer); }, configurePreviewServer: (s) => { s.middlewares.use('/lan', answer); } };
}

/** Writes into the built page when the newest of its sources was changed. That tells a server whether somebody comes with an older page than its own. */
function stamp(): Plugin {
  let root = '';
  const newest = (path: string): number => { if (!existsSync(path)) return 0; const s = statSync(path); return s.isDirectory() ? Math.max(s.mtimeMs, ...readdirSync(path).map((f) => newest(join(path, f)))) : s.mtimeMs; };
  return {
    name: 'tussock-stamp', apply: 'build', configResolved: (c) => { root = c.root; },
    transformIndexHtml: () => [{ tag: 'meta', attrs: { name: 'built', content: String(Math.round(Math.max(...['src', 'public', 'index.html', 'package-lock.json'].map((f) => newest(join(root, f)))))) }, injectTo: 'head' }],
  };
}

export default defineConfig({
  base: './',
  server: { port: 5173 },
  build: { target: 'es2023', chunkSizeWarningLimit: 1500 },
  worker: { format: 'es' },
  plugins: [lan(), stamp()],
});
