import type { Rng } from '../src/core/math.ts';
import { pack, stranger } from '../src/entity/look.ts';
import { Game } from '../src/game/game.ts';
import type { Stack } from '../src/game/inventory.ts';
import type { Breaking } from '../src/game/stage.ts';
import { EchoFlock, EchoMobs, EchoRides, EchoTethers, EchoThings } from '../src/net/echo.ts';
import { Link } from '../src/net/link.ts';
import { Pen, STATE, putPerson, type FromClient, type FromServer, type PersonState, type Snapshot } from '../src/net/wire.ts';
import type { Guest } from '../src/server/guest.ts';
import type { Realm } from '../src/server/realm.ts';
import { Ui } from '../src/ui/ui.ts';
import { Play } from './workshop.ts';

export const ME = 1, FERN = 2;
export const person = (id: number, x: number, y: number, z: number, o: Partial<PersonState> = {}): PersonState => ({ id, x, y, z, vy: 0, yaw: 0, pitch: 0, walked: 0, pace: 0, eye: 1.62, swing: 0, draw: -1, eat: -1, health: 20, item: null, aside: null, gear: [null, null, null, null], sneaking: false, flying: false, grounded: true, climbing: false, swimming: false, dead: false, asleep: false, hurt: false, sprinting: false, burning: false, runed: false, runedLeft: false, swingsLeft: false, usesLeft: false, pets: false, sits: false, gliding: false, boosting: false, prone: false, surging: false, ride: 0, turn: 0, push: 0, side: 0, raft: 0, rx: 0, rz: 0, ...o });

/** One player's computer. What it says goes into `said`, and what the server says is put straight into its ears. */
export function computer(id = ME) {
  const said: FromClient[] = [], shown: [string, number][] = [], noticed: string[] = [];
  /** What the player sees and hears, from here and from the server. */
  const senses = new Proxy({}, { get: (_t, k) => (name: unknown) => { noticed.push(typeof name === 'string' ? name : String(k)); } });
  const ws = { readyState: 1, send: (d: string | Uint8Array) => { if (typeof d === 'string') said.push(JSON.parse(d) as FromClient); } };
  const g = Object.assign(new Play(10), { follow() {}, settled: false, asleep: 0, picked: (key: string, n: number) => { shown.push([key, n]); }, sound: senses, shake() {}, engine: { fx: senses, touchShadows() {} } });
  const link = new (Link as unknown as new (...a: unknown[]) => Link)(ws, { id, people: [[ME, 'Moss', pack(stranger(0))], [FERN, 'Fern', pack(stranger(1))]] }, new Map());
  const inside = link as unknown as { game: unknown; receive(d: string | ArrayBuffer): void; reserve: { put(s: Snapshot): void }; sync(): void };
  Object.assign(g.ui, { chat() {}, owe: (...a: Parameters<Ui['owe']>) => Ui.prototype.owe.call({ game: g } as unknown as Ui, ...a), holding: () => [] });
  Object.assign(g.world, { apply: (x: number, y: number, z: number, v: number) => { g.cells.set(`${x},${y},${z}`, v); return true; } });
  g.mobs = new EchoMobs(g, link); g.things = new EchoThings(g, link); g.rides = new EchoRides(g, link); g.tethers = new EchoTethers(g); g.flock = new EchoFlock(g);
  inside.game = g;
  Object.assign(g, { link });
  let clock = 100;
  return {
    g, link, said, shown, noticed, inside,
    /** How much they still have to give back. */
    owes: (key: string) => link.owed({ key, n: 1 }),
    has: (key: string) => g.has(key),
    lying: () => g.things.drops.filter((d) => d.taken < 0).map((d) => [d.id, d.s.n]),
    flying: () => g.things.drops.filter((d) => d.taken >= 0).map((d) => d.id),
    hear: (m: FromServer) => inside.receive(JSON.stringify(m)),
    /** The same as in a real game. */
    dig: (x: number, y: number, z: number, o: Breaking = { drops: true, skill: {} }) => Game.prototype.breakBlock.call(g as unknown as Game, x, y, z, o),
    toss: (s: Stack) => Game.prototype.toss.call(Object.assign(g, { wearer: null }) as unknown as Game, s),
    /** A tick, with a report or without. Returns which tick of the server the report was about. */
    tick: (s: Partial<Snapshot> | null = {}) => { if (s) inside.reserve.put({ tick: ++clock, clock: 0, days: 0, sky: [0, 0], people: [], mobs: [], drops: [], falling: [], shots: [], rides: [], orbs: [], tethers: [], ...s }); g.tick++; link.step(); return clock; },
  };
}
export type Computer = ReturnType<typeof computer>;

/** Some computers on slow lines, and the server they all talk to. Everything arrives in order, but after so many ticks. */
export function network(r: Realm, out: ReadonlyMap<number, (string | Uint8Array)[]>, guests: readonly Guest[], lag: () => number) {
  let clock = 0;
  const line = <T>() => { const l: { at: number; d: T }[] = []; let last = 0; return { put: (d: T) => { last = Math.max(last, clock + lag()); l.push({ at: last, d }); }, get: () => { const n: T[] = []; while (l.length && l[0]!.at <= clock) n.push(l.shift()!.d); return n; } }; };
  // the land is the same everywhere, and every computer has its own idea of what has changed about it
  const X = Math.floor(r.spawn[0]), Z = Math.floor(r.spawn[2]), soil = Array.from({ length: 256 }, (_, y) => r.get(X, y, Z));
  const players = guests.map((guest) => {
    const c = computer(guest.id), at = (x: number, y: number, z: number) => c.g.cells.get(`${x},${y},${z}`) ?? soil[y] ?? 0;
    Object.assign(c.g.world, { get: at, known: at, set: (x: number, y: number, z: number, v: number) => { const before = at(x, y, z); if (v === before) return false; c.g.cells.set(`${x},${y},${z}`, v); c.link.changed(x, y, z, v, before); return true; } });
    c.g.player.body.put(guest.body.x, guest.body.y, guest.body.z);
    return { guest, c, body: c.g.player.body, /** What else the server hears about them. */ pose: {} as Partial<PersonState>, up: line<string | Uint8Array>(), down: line<string | Uint8Array>() };
  });
  return {
    players,
    /** Changes a block on the server and on every screen. */
    put: (x: number, y: number, z: number, v: number) => { r.world.set(x, y, z, v); for (const p of players) p.c.g.cells.set(`${x},${y},${z}`, v); },
    /** One tick for everybody. `act`: what the player does once everything has moved. */
    round: (act: (p: (typeof players)[number], i: number) => void = () => {}) => {
      clock++;
      for (const p of players) for (const d of p.up.get()) r.hear(p.guest, d);
      r.step();
      for (const { guest, down } of players) for (const d of out.get(guest.id)!.splice(0)) down.put(d);
      players.forEach((p, i) => {
        const { c } = p, had = c.said.length;
        for (const d of p.down.get()) c.inside.receive(typeof d === 'string' ? d : d.slice().buffer);
        c.g.tick++; c.link.step(); c.g.flock.tick();
        act(p, i);
        for (const m of c.said.slice(had)) p.up.put(JSON.stringify(m));
        const bytes = new Pen();
        bytes.u8(STATE); putPerson(bytes, person(0, p.body.x, p.body.y, p.body.z, p.pose));
        p.up.put(bytes.done().slice());
      });
    },
  };
}
export const slow = (rng: Rng, from: number, to: number) => () => rng.int(from, to);
