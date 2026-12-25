/** Fetches one of the files that voice chat is made of. For up to a minute after an update some places do not have the newest ones yet, so it asks again for a while before it gives up. */
export async function arrived(url: string): Promise<ArrayBuffer> {
  for (let n = 1; ; n++) {
    // the first time from what the browser has kept, but that may be the wrong memory that there is no such file
    try { const r = await fetch(url, n > 1 ? { cache: 'reload' } : {}); if (r.ok) return await r.arrayBuffer(); } catch { /* the line is gone, and may come back */ }
    if (n > 12) throw new Error(`${url} did not arrive`);
    await new Promise((ok) => setTimeout(ok, n * 1000));
  }
}
