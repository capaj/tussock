import { STATE, type FromServer } from '../net/wire.ts';
import { cut } from '../server/greeting.ts';
import type { Ear, Earshot, Throat } from '../server/earshot.ts';
import type { Guest, Line } from '../server/guest.ts';
import type { Pulse } from './clockwork.ts';
import type { Socket } from './platform.ts';

/** How long the longest message of a player may be. */
const MOST = 262144;

/**
 * The line to somebody's browser. The platform neither asks for signs of life nor says how much is still on its way, so the page itself has to answer:
 * whatever was sent before a question has arrived once the answer to it is here.
 */
export class Wire implements Line, Pulse {
  me = '';
  /** A mark for the address of their computer. */
  from = '';
  /** Who it turned out to be, and whether the house belongs to them. */
  guest: Guest | null = null;
  owner = false;
  /** When something last came from there. */
  heard = Date.now();
  /** How far their own time has come, see clockwork.ts. */
  at = 0;
  over = false;
  onText: (data: string | Uint8Array) => void = () => {};
  onOver: (code: number) => void = () => {};
  /** Whatever it was: something came in, and was dealt with. `who`: it was a report about them. */
  onHeard: (who: Pulse | null) => void = () => {};
  private readonly ws: Socket;
  private sent = 0;
  private arrived = 0;
  private asked = 0;
  private took = -1;
  private readonly open: { n: number; at: number; sent: number }[] = [];
  private readonly waiting: { n: number; tell: (alive: boolean) => void }[] = [];

  constructor(ws: Socket) {
    this.ws = ws;
    ws.binaryType = 'arraybuffer';
    ws.accept();
    ws.addEventListener('message', ({ data }) => {
      this.heard = Date.now();
      if (!this.over) this.take(data);
      this.onHeard(typeof data !== 'string' && data.byteLength > 1 && new Uint8Array(data, 0, 1)[0] === STATE ? this : null);
    });
    ws.addEventListener('close', ({ code }) => this.gone(code));
    ws.addEventListener('error', () => this.gone(1006));
  }

  private take(data: string | ArrayBuffer) {
    if ((typeof data === 'string' ? data.length : data.byteLength) > MOST) { this.end(1009, 'Too much at once'); return; }
    if (typeof data === 'string' && data.startsWith('["pong",')) { this.answer(Number(data.slice(8, -1))); return; }
    try { this.onText(typeof data === 'string' ? data : new Uint8Array(data)); } catch (e) { console.error('message from a player:', e); }
  }
  send(d: string | Uint8Array) {
    if (this.over) return;
    this.sent += d.length;
    try { this.ws.send(d); } catch { this.gone(1006); }
  }
  tell(m: FromServer) { this.send(JSON.stringify(m)); }
  /** Asks for a sign of life. */
  call(now: number) { if (this.open.length > 30) this.open.shift(); this.open.push({ n: ++this.asked, at: now, sent: this.sent }); this.tell(['ping', this.asked]); }
  private answer(n: number) {
    const i = this.open.findIndex((q) => q.n === n);
    if (i < 0) return;
    const { at, sent } = this.open[i]!, took = Math.max(0, this.heard - at);
    this.took = this.took < 0 ? took : this.took + (took - this.took) * 0.3;
    this.arrived = sent;
    this.open.splice(0, i + 1);
    for (const w of this.waiting.splice(0)) if (w.n <= n) w.tell(true); else this.waiting.push(w);
  }
  get backlog() { return this.sent - this.arrived; }
  /** A line that has gone quiet shows for how long. */
  get ping() { const first = this.open[0]; return first && this.took >= 0 ? Math.max(this.took, Date.now() - first.at) : this.took; }
  probe(): Promise<boolean> {
    if (this.over) return Promise.resolve(false);
    return new Promise((ok) => {
      const t = setTimeout(() => ok(false), 2000);
      this.call(Date.now());
      this.waiting.push({ n: this.asked, tell: (v) => { clearTimeout(t); ok(v); } });
    });
  }

  /** On purpose: their page does not come back by itself. */
  close(why: string) { this.end(4000, why); }
  /** 1001: their page waits for a moment and comes back in. */
  end(code: number, why: string) { if (this.over) return; try { this.ws.close(code, cut(why)); } catch { /* it is gone already */ } this.gone(code); }
  refuse(why: string, what?: 'version') { this.tell(what ? ['no', why, what] : ['no', why]); this.end(1000, why); }
  private gone(code: number) { if (this.over) return; this.over = true; for (const w of this.waiting.splice(0)) w.tell(false); this.onOver(code); }
}

/** The second line of somebody who is inside, which only carries voices. `heard`: whatever comes in moves the clock on, a voice like everything else. */
export function tube(ws: Socket, earshot: Earshot, heard: () => void) {
  let ear: Ear | null = null, over = false;
  const gone = () => { if (over) return; over = true; if (ear) earshot.over(ear); };
  const line: Throat = {
    send: (d) => { if (!over) try { ws.send(d); } catch { gone(); } },
    close: (why) => { if (over) return; try { ws.close(4000, cut(why)); } catch { /* it is gone already */ } gone(); },
  };
  ws.binaryType = 'arraybuffer';
  ws.accept();
  ear = earshot.meet(line);
  ws.addEventListener('message', ({ data }) => {
    if (ear && !over && (typeof data === 'string' ? data.length : data.byteLength) < 1024) try { earshot.hear(ear, typeof data === 'string' ? data : new Uint8Array(data)); } catch (e) { console.error('voice of a player:', e); }
    heard();
  });
  ws.addEventListener('close', gone);
  ws.addEventListener('error', gone);
}
