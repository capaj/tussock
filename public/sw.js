// Only for the game as an app on a headset: keeps what it has fetched, so that it begins without a network as well, for the worlds somebody has on their own. What is online comes first. Only files with a mark of their content in their name are not asked for twice.
const BOX = 'tussock', PAGE = new URL('./', location.href).href;
addEventListener('install', () => skipWaiting());
addEventListener('activate', (e) => e.waitUntil(clients.claim()));
addEventListener('fetch', (e) => {
  const { request: r } = e, url = new URL(r.url);
  if (r.method !== 'GET' || url.origin !== location.origin || !url.href.startsWith(PAGE) || url.pathname.endsWith('/lan') || r.headers.has('range')) return;
  e.respondWith(answer(r, url, e));
});
async function answer(r, url, e) {
  const box = await caches.open(BOX), page = r.mode === 'navigate', key = page ? PAGE : url.origin + url.pathname, marked = url.pathname.includes('/assets/');
  if (marked) { const kept = await box.match(key); if (kept) return kept; }
  try {
    const a = await fetch(r);
    if (!a.ok || a.type !== 'basic') return a;
    if (page) {
      // a newer game has other files, and the old ones would only lie around
      const [was, is] = await Promise.all([box.match(key).then((k) => k?.text()), a.clone().text()]);
      if (was !== undefined && was !== is) for (const k of await box.keys()) if (k.url.includes('/assets/')) await box.delete(k);
    }
    e.waitUntil(box.put(key, a.clone()).catch(() => { /* there is no room for it */ }));
    return a;
  } catch (x) {
    const kept = await box.match(key);
    if (kept) return kept;
    throw x;
  }
}
