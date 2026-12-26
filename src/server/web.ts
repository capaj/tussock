import { createHash } from 'node:crypto';
import { createServer, type IncomingMessage, type RequestListener, type Server } from 'node:http';
import { createServer as createSafe } from 'node:https';
import { readFile, readdir } from 'node:fs/promises';
import { createServer as createFront, type Server as Front, type Socket } from 'node:net';
import { extname, join, relative, sep } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import type { FromServer, Lan } from '../net/wire.ts';
import { cut, greeting } from './greeting.ts';
import type { Guest, Line } from './guest.ts';
import type { Realm } from './realm.ts';
import type { Seal } from './seal.ts';

const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.bin': 'application/octet-stream', '.ktx2': 'image/ktx2', '.woff2': 'font/woff2' };

/** The built game: address -> file. Only what is listed here is ever handed out. */
export type Site = Map<string, string>;
export async function siteOf(dir: string): Promise<Site> {
  const site: Site = new Map();
  for (const e of await readdir(dir, { recursive: true, withFileTypes: true })) if (e.isFile()) { const p = join(e.parentPath, e.name); site.set(`/${relative(dir, p).split(sep).join('/')}`, p); }
  return site;
}

/** How new the built game is, see tussock-stamp in vite.config.ts. 0 = it does not say. */
export async function ageOf(site: Site): Promise<number> { return Number(/name="built" content="(\d+)"/.exec(await readFile(site.get('/index.html')!, 'utf8'))?.[1] ?? 0); }

/** Pages from the open internet have no business with a server at home; browsers say where a page came from. */
export function homely(origin: string | undefined, host: string | undefined): boolean {
  if (!origin || origin === 'null') return true;
  let o: URL;
  try { o = new URL(origin); } catch { return false; }
  const n = o.hostname;
  return o.host === host || n === 'localhost' || !n.includes('.') && !n.startsWith('[') || /\.(local|lan|home|internal|localhost)$/.test(n) || /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)[\d.]+$/.test(n) || /^\[(::1|f[cd]|fe80)/.test(n);
}

/** Hands out the game itself and the list of servers, and opens the line for those who want to play. */
export class Door {
  readonly http: Front;
  /** The same over a safe line, at the same port. Browsers want one before they hand out a headset or the microphone. */
  private readonly safe: Server | null;
  private readonly wss: WebSocketServer;
  private readonly realm: Realm;
  private readonly password: string;
  private readonly alive = new Map<WebSocket, boolean>();
  /** Per line: since when an answer is due, 0 = none is, and how long they usually take, in ms. */
  private readonly echoes = new Map<WebSocket, { since: number; took: number }>();
  private readonly clock: NodeJS.Timeout;
  private readonly pulse: NodeJS.Timeout;
  private readonly built: number;
  private readonly ready: Promise<unknown>;
  private wrong = 0;

  /** `built`: how new the pages are that are handed out here. */
  constructor(realm: Realm, site: Site, password: string, lan: (host: string) => Lan, built = 0, seal: Seal | null = null) {
    this.realm = realm; this.password = password; this.built = built;
    const files = new Map<string, Promise<{ body: Buffer; tag: string }>>(), load = async (file: string) => { const body = await readFile(file); return { body, tag: `"${createHash('sha1').update(body).digest('base64url')}"` }; };
    const take = (file: string) => { let made = files.get(file); if (!made) { files.set(file, (made = load(file))); made.catch(() => files.delete(file)); } return made; };
    // all of it before the door opens: the next version may be built into the same folder while this one still runs
    this.ready = Promise.allSettled([...site.values()].map(take));
    const answer: RequestListener = (q, a) => {
      const path = decode((q.url ?? '/').split('?')[0]!), at = path === '/' ? '/index.html' : path;
      if (q.method !== 'GET' && q.method !== 'HEAD') { a.writeHead(405).end(); return; }
      if (at === '/lan') { a.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify({ ...lan((q.headers.host ?? 'localhost').replace(/:\d+$/, '')), ...(this.safe ? { safe: true } : {}) } satisfies Lan)); return; }
      const file = site.get(at);
      if (!file) { a.writeHead(404, { 'content-type': 'text/plain' }).end('Not here'); return; }
      take(file).then(({ body, tag }) => {
        // everybody comes back at once after a restart. Whoever still has a file is only told that it is good
        const keep = { etag: tag, 'cache-control': at.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' };
        if (q.headers['if-none-match']?.includes(tag)) { a.writeHead(304, keep).end(); return; }
        a.writeHead(200, { ...keep, 'content-type': TYPES[extname(at)] ?? 'application/octet-stream', 'content-length': body.length, 'x-content-type-options': 'nosniff' }).end(q.method === 'HEAD' ? undefined : body);
      }, () => a.writeHead(500).end());
    };
    const open = createServer(answer);
    this.safe = seal && createSafe(seal, answer);
    this.http = this.safe ? this.sort(open, this.safe) : open;
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 262144, perMessageDeflate: false });
    for (const s of [open, this.safe]) s?.on('upgrade', (q: IncomingMessage, socket: Socket, head: Buffer) => {
      if (!homely(q.headers.origin, q.headers.host) || this.wss.clients.size > realm.most * 2 + 32) { socket.end('HTTP/1.1 403 Forbidden\r\nconnection: close\r\n\r\n'); return; }
      this.wss.handleUpgrade(q, socket, head, (ws) => { if (q.url === '/voice') this.voice(ws); else this.greet(ws); });
    });
    this.pulse = setInterval(() => { for (const ws of this.alive.keys()) { if (this.alive.get(ws) === false) { ws.terminate(); continue; } this.alive.set(ws, false); this.call(ws); } }, 4000);
    this.clock = setInterval(() => { for (const ws of this.wss.clients) this.call(ws); }, 1000);
  }

  /** Everybody knocks at the same port. Whoever wants a safe line says so with the very first byte. */
  private sort(open: Server, safe: Server): Front {
    // neither of them listens itself, and it is that which starts the clocks for whoever never finishes a request
    for (const s of [open, safe]) { s.setTimeout(60000); s.emit('listening'); }
    safe.on('tlsClientError', () => { /* every browser hangs up the first time, until somebody has told it that they know this server */ });
    return createFront({ noDelay: true }, (s: Socket) => {
      const away = () => s.destroy();
      s.on('error', away);
      s.setTimeout(60000, away); // browsers open lines for later, and forget about some of them
      s.once('data', (b: Buffer) => {
        s.off('error', away); s.setTimeout(0, away);
        s.pause(); s.unshift(b);
        (b[0] === 0x16 ? safe : open).emit('connection', s);
        process.nextTick(() => s.resume());
      });
    });
  }

  /** Asks for a sign of life, one at a time. Browsers answer by themselves, however busy the game is. */
  private call(ws: WebSocket) { const e = this.echoes.get(ws); if (!e || e.since || ws.readyState !== ws.OPEN) return; e.since = performance.now(); ws.ping(); }

  /** A second line for somebody who is inside already, for voices. Browsers only hand out the microphone to pages from https or from their own computer. */
  private voice(ws: WebSocket) {
    const { earshot } = this.realm, ear = earshot.meet({ send: (d) => { if (ws.readyState === ws.OPEN) ws.send(d); }, close: (why) => { ws.close(4000, cut(why)); setTimeout(() => ws.terminate(), 2000); } });
    ws.on('error', () => ws.terminate());
    ws.on('close', () => { if (ear) earshot.over(ear); });
    ws.on('message', (data, binary) => { const b = Array.isArray(data) ? Buffer.concat(data) : data instanceof ArrayBuffer ? new Uint8Array(data) : data; if (ear && b.length < 1024) earshot.hear(ear, binary ? b : b.toString()); });
  }

  private greet(ws: WebSocket) {
    const echo = { since: 0, took: -1 };
    let guest: Guest | null = null, gone = false, asked = false;
    const line = {
      me: '',
      send: (d: string | Uint8Array) => { if (ws.readyState === ws.OPEN) ws.send(d); },
      // 4000: on purpose. Nobody may be left to answer, so the line is cut soon after
      close: (why: string) => { ws.close(4000, cut(why)); setTimeout(() => ws.terminate(), 2000); },
      get backlog() { return ws.bufferedAmount; },
      // a line that has gone quiet shows for how long
      get ping() { return echo.since ? Math.max(echo.took, performance.now() - echo.since) : echo.took; },
      probe: () => new Promise<boolean>((ok) => {
        if (ws.readyState !== ws.OPEN) { ok(false); return; }
        const end = (v: boolean) => { clearTimeout(t); ws.off('pong', yes); ok(v); }, yes = () => end(true), t = setTimeout(() => end(false), 1500);
        ws.on('pong', yes);
        ws.ping();
      }),
    } satisfies Line;
    const no = (why: string, what?: 'version') => { ws.send(JSON.stringify((what ? ['no', why, what] : ['no', why]) satisfies FromServer)); ws.close(1000, cut(why)); };
    const late = setTimeout(() => ws.close(1000, 'No greeting'), 5000);
    this.alive.set(ws, true);
    this.echoes.set(ws, echo);
    this.call(ws);
    ws.on('pong', () => {
      this.alive.set(ws, true);
      if (!echo.since) return;
      const took = performance.now() - echo.since;
      echo.took = echo.took < 0 ? took : echo.took + (took - echo.took) * 0.3;
      echo.since = 0;
    });
    ws.on('error', () => ws.terminate());
    ws.on('close', (code) => { gone = true; clearTimeout(late); this.alive.delete(ws); this.echoes.delete(ws); if (guest) this.realm.leave(guest, code === 1006 ? 'the connection broke off' : ''); });
    ws.on('message', (data, binary) => {
      this.alive.set(ws, true);
      const b = Array.isArray(data) ? Buffer.concat(data) : data instanceof ArrayBuffer ? new Uint8Array(data) : data;
      try {
        if (guest) { this.realm.hear(guest, binary ? b : b.toString()); return; }
        const o = binary ? null : greeting(b.toString(), this.built);
        if (!o) return;
        clearTimeout(late);
        if ('no' in o) { no(o.no, o.what); return; }
        line.me = o.me;
        const come = async () => { const g = await this.realm.admit(o.name, line, o.like); if (typeof g === 'string') { if (!gone) no(g); return; } guest = g; if (gone) this.realm.leave(g); };
        if (asked) return;
        asked = true;
        if (this.password && o.password !== this.password) { this.wrong++; setTimeout(() => { this.wrong--; if (!gone) no(o.password ? 'That is not the password' : 'This server asks for a password'); }, Math.min(20, this.wrong) * 500); return; }
        void come();
      } catch (e) { console.error('message from a player:', e); }
    });
  }

  async listen(port: number): Promise<void> { await this.ready; return new Promise((ok, bad) => { this.http.once('error', bad); this.http.listen(port, () => { this.http.off('error', bad); ok(); }); }); }
  close() { clearInterval(this.pulse); clearInterval(this.clock); for (const ws of this.wss.clients) ws.close(1001, 'The server has stopped'); this.http.close(); }
}
const decode = (s: string) => { try { return decodeURIComponent(s); } catch { return ''; } };
