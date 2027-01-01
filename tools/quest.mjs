// Opens the game in the browser of a Quest that is connected by cable, for the scripts next to it. Nobody has to wear it: it may lie asleep on the table.
// It has to allow USB debugging, its browser has to have been opened once since it was switched on, and `adb` has to be installed here. Only a tab of our own is used, behind those that are
// there, and it is closed again.
import { execFileSync } from 'node:child_process';

const PORT = 9238, LONG = 120000;
const adb = (...a) => execFileSync(process.env.ADB ?? 'adb', a, { encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'pipe'] }).trim(), nap = (ms) => new Promise((ok) => setTimeout(ok, ms));
/** A page that nobody sees gets no pictures, and its clocks run once a second. Those of a worker go on as ever. */
const init = `{
  const w = new Worker(URL.createObjectURL(new Blob(['onmessage = ({ data: [id, ms] }) => setTimeout(() => postMessage(id), ms)'], { type: 'text/javascript' }))), due = new Map(), old = clearTimeout.bind(window); let n = 1e6;
  w.onmessage = ({ data }) => { const f = due.get(data); due.delete(data); f?.(); };
  window.setTimeout = (f, ms = 0, ...a) => { const id = ++n; due.set(id, () => f(...a)); w.postMessage([id, ms]); return id; }; window.clearTimeout = (id) => { if (!due.delete(id)) old(id); };
  window.requestAnimationFrame = (f) => setTimeout(() => f(performance.now()), 6); window.cancelAnimationFrame = clearTimeout;
}`;

/** A line to the browser or to one of its tabs: sends an order and waits for the answer. */
async function line(path, heard = () => {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/devtools/${path}`), open = new Map(); let n = 0;
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('The browser of the headset does not answer. Open it there once')); });
  ws.onmessage = ({ data }) => { const m = JSON.parse(data), o = open.get(m.id); if (!o) { heard(m); return; } open.delete(m.id); clearTimeout(o.late); if (m.error) o.no(new Error(m.error.message)); else o.ok(m.result); };
  return { send: (method, params = {}) => new Promise((ok, no) => { const id = ++n; open.set(id, { ok, no, late: setTimeout(() => { open.delete(id); no(new Error(`${method} takes too long`)); }, LONG) }); ws.send(JSON.stringify({ id, method, params })); }), close: () => ws.close() };
}

/** Like `open` in drive.mjs. `url`: where the game is on this computer. */
export async function open(query, { url }) {
  const { port } = new URL(url), logs = [], t0 = Date.now(), undo = [];
  const close = async () => { for (const f of undo.splice(0).reverse()) await Promise.resolve().then(f).catch(() => {}); if (logs.length) console.log(logs.slice(0, 16).join('\n')); };
  try { adb('get-state'); } catch (e) { throw new Error(e.code === 'ENOENT' ? 'This needs adb, the Android platform tools' : 'No headset is connected, or it has not allowed USB debugging'); }
  try {
    adb('forward', `tcp:${PORT}`, 'localabstract:chrome_devtools_remote'); undo.push(() => adb('forward', '--remove', `tcp:${PORT}`));
    adb('reverse', `tcp:${port}`, `tcp:${port}`); undo.push(() => adb('reverse', '--remove', `tcp:${port}`));
    const all = await line('browser'); undo.push(() => all.close());
    // asleep it refuses to open an ordinary tab
    const { targetId } = await all.send('Target.createTarget', { url: 'about:blank', background: true }); undo.push(() => all.send('Target.closeTarget', { targetId }));
    const tab = await line(`page/${targetId}`, ({ method, params: p }) => {
      if (method === 'Runtime.exceptionThrown') logs.push(`[pageerror] ${(p.exceptionDetails.exception?.description ?? p.exceptionDetails.text).slice(0, 900)}`);
      else if (method === 'Runtime.consoleAPICalled' && /error|warning/.test(p.type)) logs.push(`[${p.type}] ${p.args.map((a) => a.value ?? a.description).join(' ').slice(0, 900)}`);
    }); undo.push(() => tab.close());
    const run = async (expression) => { const r = await tab.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }), e = r.exceptionDetails; if (e) throw new Error(e.exception?.description ?? e.text); return r.result.value; };
    await tab.send('Runtime.enable'); await tab.send('Page.enable'); await tab.send('Page.addScriptToEvaluateOnNewDocument', { source: init });
    await tab.send('Page.navigate', { url: `http://127.0.0.1:${port}/?${query}` });
    let ready = false; while (!ready && Date.now() - t0 < LONG) { await nap(500); ready = await run('!!window.__t?.ready').catch(() => false); }
    return { logs, ready, loadMs: Date.now() - t0, close, ev: (fn, arg) => run(`((t, a) => (${fn})(t, a))(window.__t, ${JSON.stringify(arg) ?? 'undefined'})`), wait: nap };
  } catch (e) { await close(); throw e; }
}
