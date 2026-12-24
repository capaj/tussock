import { createSocket, type Socket } from 'node:dgram';
import { networkInterfaces } from 'node:os';
import { CALL, MOST_PEOPLE, type Call, type Found } from '../net/wire.ts';

/** This computer's addresses in local networks, the most useful first. */
export function addresses(): { address: string; reach: string }[] {
  const out: { address: string; reach: string; rank: number }[] = [];
  for (const [name, l] of Object.entries(networkInterfaces())) for (const i of l ?? []) {
    if (i.family !== 'IPv4' || i.internal) continue;
    const a = i.address.split('.').map(Number), m = i.netmask.split('.').map(Number);
    out.push({ address: i.address, reach: a.map((v, k) => (v & m[k]!) | (~m[k]! & 255)).join('.'), rank: /^(docker|br-|veth|virbr|vmnet|vboxnet|tun|tap)/.test(name) ? 1 : 0 });
  }
  return out.sort((a, b) => a.rank - b.rank);
}
/** Of several ways to the same server the one that works from most places. */
const rank = (host: string) => (host.startsWith('127.') ? 0 : /^172\.(1[7-9]|2\d|3[01])\./.test(host) ? 1 : 2);

const short = (v: unknown, n: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= n;
const count = (v: unknown, most: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= most;
/** A call as it came in from the network, or null if it is something else. */
export function readCall(data: Uint8Array): Call | null {
  if (data.length > 1024) return null;
  try {
    const m = JSON.parse(new TextDecoder().decode(data)) as { tussock?: unknown } & Partial<Record<keyof Call, unknown>>;
    if (m?.tussock !== 1 || !short(m.id, 40) || !short(m.name, 40) || !count(m.port, 65535) || !m.port || !count(m.players, MOST_PEOPLE) || !count(m.max, MOST_PEOPLE) || !short(m.dialect, 16) || (m.mode !== 'survival' && m.mode !== 'creative')) return null;
    return { id: m.id, name: m.name, port: m.port, players: m.players, max: m.max, mode: m.mode, locked: m.locked === true, dialect: m.dialect };
  } catch { return null; }
}

/** Hears servers call out in the local network, and lets one call out itself. */
export class Ears {
  private readonly socket: Socket;
  private readonly port: number;
  private readonly heard = new Map<string, Found & { at: number }>();
  private readonly own: (() => Call) | null;
  private timer: NodeJS.Timeout | null = null;
  private ready = false;
  /** `own` describes the server that calls; without it this only listens. */
  constructor(own: (() => Call) | null = null, trouble: (text: string) => void = () => {}, port = CALL) {
    this.own = own; this.port = port;
    this.socket = createSocket({ type: 'udp4', reuseAddr: true });
    this.socket.on('message', (data, from) => {
      const c = readCall(data);
      if (!c) { if (own && data.length < 64 && data.toString() === '{"tussock":"who"}') this.call(); return; }
      const old = this.heard.get(c.id), fresh = old && Date.now() - old.at < 4000;
      if (!old && this.heard.size >= 64) return;
      this.heard.set(c.id, { ...c, host: fresh && rank(old.host) > rank(from.address) ? old.host : from.address, at: Date.now() });
    });
    this.socket.on('error', (e) => { this.stop(); trouble(e.message); });
    this.socket.bind(port, () => {
      this.ready = true;
      this.socket.setBroadcast(true);
      if (!own) this.socket.unref();
      if (own) { this.call(); this.timer = setInterval(() => this.call(), 1500); } else this.shout('{"tussock":"who"}');
    });
  }
  private call() { this.shout(JSON.stringify({ tussock: 1, ...this.own!() })); }
  private shout(text: string) { if (this.ready) for (const to of new Set(['255.255.255.255', '127.255.255.255', ...addresses().map((a) => a.reach)])) this.socket.send(text, this.port, to, () => { /* a network that is down hears nothing */ }); }
  /** Servers that called within the last few seconds. */
  list(): Found[] {
    for (const [id, f] of this.heard) if (Date.now() - f.at > 5000) this.heard.delete(id);
    return [...this.heard.values()].map(({ at: _, ...f }) => f).sort((a, b) => a.name.localeCompare(b.name));
  }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null; if (this.ready) { this.ready = false; this.socket.close(); } }
}
