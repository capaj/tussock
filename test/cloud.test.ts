import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MobSave } from '../src/entity/mobs.ts';
import { PAGE, addressed, changes, isAddress, named, orders, searched, searching, wishes, type Entry, type Founded, type Wish } from '../src/cloud/api.ts';
import { ARCHIVE_AFTER, Archive } from '../src/cloud/archive.ts';
import { handOut } from '../src/cloud/files.ts';
import { House, type Pace, type Town } from '../src/cloud/house.ts';
import { Keep } from '../src/cloud/keep.ts';
import type { Bucket, Socket, Storage, Value } from '../src/cloud/platform.ts';
import { Register } from '../src/cloud/register.ts';
import { start } from '../src/cloud/hills.ts';
import { HIGH, Thing, WIDE, read, written } from '../src/cloud/view.ts';
import { sleepers, thin, without } from '../src/cloud/thin.ts';
import site, { HouseObject, RegisterObject } from '../src/cloud/worker.ts';
import { DIALECT, EDITS, Eye, Pen, SNAPSHOT, STATE, getEdits, getSnapshot, putPerson, type FromClient, type FromServer, type PersonState, type Snapshot } from '../src/net/wire.ts';
import type { RealmSave } from '../src/server/realm.ts';
import { FAR, KNOCK, LAST, TALK } from '../src/voicechat/packet.ts';
import * as B from '../src/world/blocks.ts';
import { findings } from '../src/world/gen/ruins.ts';
import { homesteadAt } from '../src/world/gen/structures.ts';
import { Terrain } from '../src/world/gen/terrain.ts';
import { hamletIn, villageIn } from '../src/world/gen/villages.ts';
import { chunkKey } from '../src/world/world.ts';

vi.mock('cloudflare:workers', () => ({ DurableObject: class { readonly ctx: unknown; readonly env: unknown; constructor(ctx: unknown, env: unknown) { this.ctx = ctx; this.env = env; } } }));

/** The database of an object, as Cloudflare has it. `fails`: as if it could not be written to right now. */
function storage() {
  let db = new DatabaseSync(':memory:');
  const s = {
    fails: false, alarm: 0, writes: 0,
    sql: {
      exec(q: string, ...values: Value[]) {
        if (!/^SELECT/.test(q)) { s.writes++; if (s.fails) throw new Error('no space left'); }
        const args = values.map((v) => (v instanceof ArrayBuffer ? new Uint8Array(v) : v)), p = db.prepare(q), rows = (/\?\d/.test(q) ? p.all(Object.fromEntries(args.map((v, i) => [`?${i + 1}`, v]))) : p.all(...args)) as Record<string, Value | Uint8Array>[];
        return { toArray: () => rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v instanceof Uint8Array ? v.slice().buffer : v]))) as Record<string, Value>[] };
      },
    },
    transactionSync<T>(f: () => T): T { db.exec('BEGIN'); try { const v = f(); db.exec('COMMIT'); return v; } catch (e) { db.exec('ROLLBACK'); throw e; } },
    deleteAll: () => { db = new DatabaseSync(':memory:'); return Promise.resolve(); },
    setAlarm: (at: number) => { s.alarm = at; return Promise.resolve(); },
    deleteAlarm: () => { s.alarm = 0; return Promise.resolve(); },
  };
  return s satisfies Storage;
}

class TestBucket implements Bucket {
  objects = new Map<string, ArrayBuffer>();
  reads = 0;
  async put(key: string, bytes: ArrayBuffer) { this.objects.set(key, bytes); return { key }; }
  async get(key: string) {
    this.reads++;
    const bytes = this.objects.get(key);
    return bytes ? { arrayBuffer: async () => bytes } : null;
  }
  async delete(key: string) { this.objects.delete(key); }
}

/** A browser at the other end of the line. */
class Page {
  readonly heard: FromServer[] = [];
  readonly edits = new Map<number, Map<number, number>>();
  last: Snapshot | null = null;
  snapshots = 0;
  code = 0;
  why = '';
  answers = true;
  private readonly on = new Map<string, ((e: never) => void)[]>();
  readonly socket: Socket = {
    accept: () => {}, close: (code = 1005, reason = '') => { this.code ||= code; this.why ||= reason; }, send: (d) => this.receive(d as string | Uint8Array),
    addEventListener: (what: string, f: (e: never) => void) => { this.on.set(what, [...(this.on.get(what) ?? []), f]); },
  };
  constructor(h: House, name: string, o: { me?: string; password?: string; key?: string; from?: string; dialect?: string } = {}) {
    h.greet(this.socket, o.from ?? '1.2.3.4');
    this.say(['hello', { dialect: o.dialect ?? DIALECT, name, password: o.password ?? '', me: o.me ?? `browser of ${name}`, look: [], since: 0, ...(o.key ? { key: o.key } : {}) }]);
  }
  private receive(d: string | Uint8Array) {
    if (typeof d === 'string') { const m = JSON.parse(d) as FromServer | ['ping', number]; if (m[0] === 'ping') { if (this.answers) queueMicrotask(() => this.raw(JSON.stringify(['pong', m[1]]))); } else this.heard.push(m); return; }
    const e = new Eye(d.slice()), what = e.u8();
    if (what === EDITS) getEdits(e, this.edits); else if (what === SNAPSHOT) { this.last = getSnapshot(e); this.snapshots++; }
  }
  raw(data: string | ArrayBuffer) { for (const f of this.on.get('message') ?? []) f({ data } as never); }
  say(m: FromClient) { this.raw(JSON.stringify(m)); }
  hang(code = 1001) { for (const f of this.on.get('close') ?? []) f({ code, reason: '' } as never); }
  stand(x: number, y: number, z: number, more: Partial<PersonState> = {}) {
    const p = new Pen();
    p.u8(STATE);
    putPerson(p, { id: 0, x, y, z, vy: 0, yaw: 0, pitch: 0, walked: 0, pace: 0, eye: 1.62, swing: 0, draw: -1, eat: -1, health: 20, item: null, aside: null, gear: [null, null, null, null], ...more } as PersonState);
    this.raw(p.done().buffer as ArrayBuffer);
  }
  got<K extends FromServer[0]>(kind: K) { return this.heard.filter((m): m is Extract<FromServer, [K, ...unknown[]]> => m[0] === kind); }
  get welcome() { return this.got('welcome')[0]?.[1]; }
  get no() { return this.got('no')[0]?.[1]; }
}

/** The second line of a page, for voices. */
class Throat {
  readonly heard: Uint8Array[] = [];
  code = 0;
  private readonly on = new Map<string, ((e: never) => void)[]>();
  constructor(h: House, word: string) {
    h.voice({ accept: () => {}, close: (code = 1005) => { this.code ||= code; }, send: (d) => { this.heard.push((d as Uint8Array).slice()); }, addEventListener: (what: string, f: (e: never) => void) => { this.on.set(what, [...(this.on.get(what) ?? []), f]); } });
    this.raw(word); this.raw(Uint8Array.of(KNOCK).buffer);
  }
  raw(data: string | ArrayBuffer) { for (const f of this.on.get('message') ?? []) f({ data } as never); }
  talk(flags = 0) { this.raw(Uint8Array.of(TALK, flags, 0, 1, 0, 9, 9, 9).buffer); }
  hang() { for (const f of this.on.get('close') ?? []) f({ code: 1001, reason: '' } as never); }
  /** Whose voices came. */
  get voices() { return this.heard.filter((d) => d[0] === TALK).map((d) => d[4]!); }
}

const QUICK: Pace = { save: 200, soon: 40, last: 250, silent: 60000, loading: 60000, idle: 60000, news: 400, stir: 40 };
const WISH: Wish = { name: 'Hollow Hill', mode: 'survival', peaceful: true, duel: false, most: 4, listed: true, voice: true, password: '', seed: '7' };
const until = async (what: () => unknown, ms = 12000) => { const end = Date.now() + ms; while (!what()) { if (Date.now() > end) throw new Error(`waited in vain for ${what}`); await new Promise((ok) => setTimeout(ok, 10)); } };
const names = (h: House) => (h as unknown as { realm: { guests: Map<number, { name: string }> } | null }).realm && [...(h as unknown as { realm: { guests: Map<number, { name: string }> } }).realm.guests.values()].map((g) => g.name);

describe('a public server', () => {
  const open: House[] = [];
  /** What the register was told, and what it says to those who want to wake up. */
  const town = () => { const t = { news: [] as [Entry, boolean][], view: '', gone: [] as string[], why: '', tired: '' }; return Object.assign(t, { hall: { found: (e, view) => { t.news.push([e, false]); t.view = view; return Promise.resolve(); }, rise: () => Promise.resolve(t.why), news: (e, up) => { t.news.push([e, up]); return Promise.resolve(up ? t.tired : ''); }, gone: (id) => { t.gone.push(id); return Promise.resolve(); } } satisfies Town }); };
  const found = async (w: Partial<Wish> = {}, pace: Partial<Pace> = {}) => {
    const s = storage(), t = town(), bucket = new TestBucket(), again = () => { const h = new House(s, t.hall, () => Promise.resolve(5), bucket, 'the master key', { ...QUICK, ...pace }); open.push(h); return h; }, h = again(), made = (await h.found('hollow-hill-abc234', { ...WISH, ...w })) as Founded;
    return { s, t, h, again, bucket, ...made };
  };
  const asleep = (h: House) => names(h) === null;
  afterEach(async () => { for (const h of open.splice(0)) await h.remove('the master key'); });

  it('comes into being with a place to start and a view, and costs nothing until somebody comes', async () => {
    const { t, h, key } = await found();
    expect(key).toMatch(/^[0-9a-f]{32}$/);
    const [e, up] = t.news[0]!;
    expect(up).toBe(false);
    expect(e).toMatchObject({ id: 'hollow-hill-abc234', name: 'Hollow Hill', players: 0, seen: 0, locked: false, most: 4 });
    expect(read(t.view)).not.toBeNull();
    expect(JSON.stringify(e)).not.toContain(key);
    expect(Object.keys(e)).not.toContain('seed');
    expect(asleep(h)).toBe(true);
    expect(await h.found('hollow-hill-abc234', WISH)).toEqual({ error: expect.stringContaining('already') });
  });

  it('keeps builds, inventory and player names through sleep, archival and concurrent joins', async () => {
    const { t, h, again, s, bucket, key } = await found();
    const a = new Page(h, 'Fern');
    await until(() => a.welcome);
    expect(a.welcome).toMatchObject({ world: 'Hollow Hill', seed: 7, mode: 'survival', peaceful: true, duel: false });
    const [sx, sy, sz] = a.welcome!.spawn, x = Math.floor(sx), z = Math.floor(sz);
    a.stand(sx, sy, sz);
    a.say(['here']);
    await until(() => a.last);
    const world = (h as unknown as { realm: { world: { loaded(x: number, z: number): boolean; get(x: number, y: number, z: number): number; topSolid(x: number, z: number, t?: boolean): number } } }).realm.world;
    await until(() => world.loaded(x + 1, z));
    const y = world.topSolid(x + 1, z, false) + 1;
    a.stand(sx, y, sz);
    a.say(['set', 1, x + 1, y, z, B.CRATE, world.get(x + 1, y, z)]); // grass may grow there
    a.say(['keep', { x: sx, y, z: sz, yaw: 1, pitch: 0, health: 17, food: 20, saturation: 5, air: 300, slots: [{ key: 'bone', n: 3 }], armor: [], selected: 0, flying: false, home: null }]);
    await until(() => a.got('sets').some((m) => m[1] === 1 && m[2].includes(B.CRATE)));
    const b = new Page(h, 'Moss');
    await until(() => b.welcome && a.got('join').length);
    expect(b.welcome!.people.map((p) => p[1]).sort()).toEqual(['Fern', 'Moss']);
    expect([...b.edits.values()].some((m) => [...m.values()].includes(B.CRATE))).toBe(true);
    await until(() => t.news.some(([e, up]) => up && e.players === 2));
    a.hang(); b.hang(1006);
    await until(() => asleep(h));
    expect(t.news.at(-1)).toEqual([expect.objectContaining({ players: 0, name: 'Hollow Hill' }), false]);
    expect(t.news.at(-1)![0].seen).toBeGreaterThan(0);

    const keep = new Keep(s), before = keep.world(), due = keep.plan()!.seen + ARCHIVE_AFTER;
    expect(await h.archive(due - 1)).toBe(false);
    expect(await h.archive(due)).toBe(true);
    expect(keep.world()).toEqual({ save: null, edits: new Map() });
    expect(bucket.objects.size).toBe(1);
    const back = again();
    await back.change(key, { name: 'New Hill' });
    const intruder = new Page(back, 'fern', { me: 'somebody else' });
    await until(() => intruder.no);
    expect(bucket.reads).toBe(0);
    const c = new Page(back, 'fern', { me: 'browser of Fern' }), d = new Page(back, 'Moss');
    await until(() => c.welcome && d.welcome);
    expect(c.welcome!.world).toBe('New Hill');
    expect(bucket.reads).toBe(1);
    expect(keep.world()).toEqual(before);
    expect(await back.archive(Date.now() + ARCHIVE_AFTER)).toBe(false);
    await back.clear();
    expect(bucket.objects.size).toBe(0);
    expect(c.welcome!.you).toMatchObject({ health: 17, slots: expect.arrayContaining([expect.objectContaining({ key: 'bone', n: 3 })]) });
    expect([...c.edits.values()].some((m) => [...m.values()].includes(B.CRATE))).toBe(true);
  }, 30000);

  it('keeps the local save if a player arrives during upload and removes archives on owner deletion', async () => {
    const { h, s, bucket, key } = await found(), a = new Page(h, 'Fern');
    await until(() => a.welcome);
    a.hang();
    await until(() => asleep(h));
    const keep = new Keep(s), before = keep.world(), put = bucket.put.bind(bucket);
    let joined: Page;
    bucket.put = async (k, bytes) => { joined = new Page(h, 'Moss'); return put(k, bytes); };
    expect(await h.archive(Date.now() + ARCHIVE_AFTER)).toBe(false);
    expect(keep.world()).toEqual(before);
    await until(() => joined.welcome);
    joined!.hang();
    await until(() => asleep(h));
    await h.clear();
    expect(bucket.objects.size).toBe(0);
    bucket.put = put;
    expect(await h.archive(Date.now() + ARCHIVE_AFTER)).toBe(true);
    expect(await h.remove(key)).toBeNull();
    expect(bucket.objects.size).toBe(0);
    expect(keep.plan()).toBeNull();
  });

  it('refuses to start a blank world when an archive is missing, then retries on the next join', async () => {
    const { h, bucket, t } = await found(), a = new Page(h, 'Fern');
    await until(() => a.welcome);
    a.hang();
    await until(() => asleep(h));
    expect(await h.archive(Date.now() + ARCHIVE_AFTER)).toBe(true);
    const [[key, bytes]] = [...bucket.objects];
    bucket.objects.clear();
    const b = new Page(h, 'Fern');
    await until(() => b.no);
    expect(b.no).toContain('could not be loaded');
    expect(t.news.at(-1)![1]).toBe(false);
    expect(asleep(h)).toBe(true);
    bucket.objects.set(key, bytes);
    const c = new Page(h, 'Fern');
    await until(() => c.welcome);
    expect(bucket.reads).toBe(2);
  });

  it('adds up for how long everybody was there, also over a sleep', async () => {
    const { t, h, again } = await found(), played = () => t.news.at(-1)![0].played;
    expect(played()).toBe(0);
    const a = new Page(h, 'Fern'), b = new Page(h, 'Moss');
    await until(() => a.welcome && b.welcome);
    const from = Date.now();
    await until(() => Date.now() - from > 2300);
    a.hang(); b.hang();
    const took = Date.now() - from;
    await until(() => asleep(h));
    const first = played();
    expect(first).toBeGreaterThan(2 * (took - 1300)); // two people, and it looks once a second
    expect(first).toBeLessThan(2 * (took + 1300));
    const c = new Page(again(), 'Fern');
    await until(() => c.welcome);
    await until(() => played() > first);
  }, 20000);

  it('gives a name to whoever came with it first, on whatever computer the others are', async () => {
    const { h, key } = await found();
    const a = new Page(h, 'Fern');
    await until(() => a.welcome);
    a.hang();
    const thief = new Page(h, 'FERN', { me: 'another browser' });
    await until(() => thief.no);
    expect(thief.no).toContain('Somebody else plays as FERN here');
    const back = new Page(h, 'Fern');
    await until(() => back.welcome);
    // the owner can give it to somebody else, for instance after they have lost their browser
    const owner = new Page(h, 'Heron', { key });
    await until(() => owner.welcome);
    owner.say(['say', '/free fern']);
    back.hang();
    const other = new Page(h, 'Fern', { me: 'another browser' });
    await until(() => other.welcome);
    expect(owner.got('say').at(-1)![2]).toContain('gets the name');
    // and need not ask themselves: they are here with their telephone now
    owner.hang();
    const phone = new Page(h, 'Heron', { me: 'the telephone of Heron', key });
    await until(() => phone.welcome);
  });

  it('asks for the password, but not its owner', async () => {
    const { h, t, key } = await found({ password: 'heather' });
    expect(t.news[0]![0].locked).toBe(true);
    const a = new Page(h, 'Fern'), b = new Page(h, 'Moss', { password: 'nettle' }), c = new Page(h, 'Lark', { password: 'heather' }), d = new Page(h, 'Wren', { key });
    await until(() => a.no && b.no && c.welcome && d.welcome);
    expect(a.no).toBe('This server asks for a password');
    expect(b.no).toBe('That is not the password');
    expect([a.code, b.code]).toEqual([1000, 1000]);
    expect(await h.change('something else', { password: '' })).toEqual({ error: expect.stringContaining('owner') });
    expect(await h.change(key, { password: '', name: '  New \n name ', most: 16, listed: false })).toMatchObject({ locked: false, name: 'New name', most: 16, listed: false });
    const e = new Page(h, 'Otter');
    await until(() => e.welcome);
    expect(e.welcome!.world).toBe('New name');
  });

  it('obeys its owner, and nobody else', async () => {
    const { h, key } = await found();
    const owner = new Page(h, 'Heron', { key, from: '9.9.9.9' }), a = new Page(h, 'Fern', { from: '5.5.5.5' }), b = new Page(h, 'Moss', { from: '6.6.6.6' });
    await until(() => owner.welcome && a.welcome && b.welcome);
    for (const p of [owner, a, b]) p.say(['here']);
    a.say(['say', '/kick Moss']);
    await until(() => b.got('say').length);
    expect(b.got('say')[0]!.slice(1)).toEqual(['Fern', '/kick Moss']); // that was only talk
    owner.say(['say', '/kick moss']);
    expect([b.code, b.why]).toEqual([4000, expect.stringContaining('sent you away')]);
    const again = new Page(h, 'Moss', { from: '6.6.6.6' });
    await until(() => again.welcome);
    owner.say(['say', '/ban Moss']);
    expect(again.code).toBe(4000);
    const later = [new Page(h, 'Moss', { from: '7.7.7.7' }), new Page(h, 'Mole', { from: '6.6.6.6', me: 'a new browser' })];
    await until(() => later.every((p) => p.no));
    for (const p of later) expect(p.no).toContain('does not let you in');
    owner.say(['say', '/pardon Moss']);
    const last = new Page(h, 'Moss', { from: '6.6.6.6' });
    await until(() => last.welcome);
    owner.say(['say', '/help']);
    expect(owner.got('say').at(-1)![2]).toContain('/ban');
    owner.say(['say', '/list']);
    expect(owner.got('say').at(-1)![2].split(', ').sort()).toEqual(['Fern', 'Heron', 'Moss']);
    expect(a.got('say').some((m) => m[2].startsWith('/') && m[1] === 'Heron')).toBe(false);
  });

  it('lets the owner kick, ban and unban straight from the player list and through the site', async () => {
    const { h, key } = await found();
    const owner = new Page(h, 'Heron', { key, from: '9.9.9.9' }), a = new Page(h, 'Fern', { from: '5.5.5.5' }), b = new Page(h, 'Moss', { from: '6.6.6.6' });
    await until(() => owner.welcome && a.welcome && b.welcome);
    expect([owner.welcome!.owner, owner.welcome!.barred, a.welcome!.owner, a.welcome!.barred]).toEqual([true, [], undefined, undefined]);
    // nobody else may kick or ban
    a.say(['kick', b.welcome!.id]);
    a.say(['ban', b.welcome!.id]);
    expect(b.code).toBe(0);
    // the owner cannot kick or ban themselves or another owner
    const co = new Page(h, 'Lark', { key, from: '8.8.8.8' });
    await until(() => co.welcome);
    owner.say(['kick', owner.welcome!.id]);
    owner.say(['ban', co.welcome!.id]);
    expect([owner.code, co.code]).toEqual([0, 0]);
    // kicking and banning through the player list
    owner.say(['kick', b.welcome!.id]);
    expect([b.code, b.why]).toEqual([4000, expect.stringContaining('sent you away')]);
    const back = new Page(h, 'Moss', { from: '6.6.6.6' });
    await until(() => back.welcome);
    owner.say(['ban', back.welcome!.id]);
    expect([back.code, back.why]).toEqual([4000, expect.stringContaining('does not let you in')]);
    expect(owner.got('barred').at(-1)![1]).toEqual(['Moss']);
    expect(co.got('barred').at(-1)![1]).toEqual(['Moss']);
    owner.say(['say', '/bans']);
    expect(owner.got('say').at(-1)![2]).toBe('Moss');
    // even from a brand new browser and address, a banned name is kept out until pardoned
    const alias = new Page(h, 'moss', { from: '7.7.7.7', me: 'brand new' });
    await until(() => alias.no);
    expect(alias.no).toContain('does not let you in');
    owner.say(['pardon', 'Moss']);
    expect(owner.got('barred').at(-1)![1]).toEqual([]);
    const ok = new Page(h, 'Moss', { from: '6.6.6.6' });
    await until(() => ok.welcome);
    // and through the HTTP endpoints of the owner
    expect(await h.people('wrong')).toEqual({ error: expect.stringContaining('owner') });
    expect(await h.rule('wrong', { act: 'kick', name: 'Fern' })).toEqual({ error: expect.stringContaining('owner') });
    expect(await h.people(key)).toEqual({ online: [{ name: 'Heron', owner: true }, { name: 'Lark', owner: true }, { name: 'Fern' }, { name: 'Moss' }], banned: [] });
    expect(await h.rule(key, { act: 'kick', name: 'Fern' })).toEqual({ online: [{ name: 'Heron', owner: true }, { name: 'Lark', owner: true }, { name: 'Moss' }], banned: [] });
    expect(a.code).toBe(4000);
    // banning somebody who has already left works too, even without a browser id
    const ghost = new Page(h, 'Wren', { me: '', from: '' });
    await until(() => ghost.welcome);
    ghost.hang();
    expect(await h.rule(key, { act: 'ban', name: 'Wren' })).toEqual({ online: [{ name: 'Heron', owner: true }, { name: 'Lark', owner: true }, { name: 'Moss' }], banned: ['Wren'] });
    expect(owner.got('barred').at(-1)![1]).toEqual(['Wren']);
    // empty address on one banned player must not ban everybody else without an address
    const innocent = new Page(h, 'Robin', { me: '', from: '' });
    await until(() => innocent.welcome);
    // unbanning works even while the server sleeps, without waking it
    for (const p of [owner, co, ok, innocent]) p.hang();
    await until(() => asleep(h));
    expect(await h.people(key)).toEqual({ online: [], banned: ['Wren'] });
    expect(await h.rule(key, { act: 'pardon', name: 'Wren' })).toEqual({ online: [], banned: [] });
    expect(asleep(h)).toBe(true);
  });

  it('is full when it is full, and does not wake up when the register says no', async () => {
    const { h, t } = await found({ most: 4 });
    t.why = 'Too many servers';
    const early = new Page(h, 'Early');
    await until(() => early.no);
    expect(early.no).toBe('Too many servers');
    expect(asleep(h)).toBe(true);
    t.why = '';
    const four = ['A', 'B', 'C', 'D'].map((n) => new Page(h, n));
    await until(() => four.every((p) => p.welcome));
    const fifth = new Page(h, 'E');
    await until(() => fifth.no);
    expect(fifth.no).toBe('The server is full');
    t.tired = 'That was it for today';
    await until(() => asleep(h));
    for (const p of four) expect([p.code, p.why]).toEqual([4000, 'That was it for today']);
  });

  it('cuts lines that have gone quiet so that they can come back, and gives up the places of those who do nothing', async () => {
    const { h } = await found({}, { silent: 1700, loading: 1700 });
    const a = new Page(h, 'Fern'), b = new Page(h, 'Moss');
    b.answers = false;
    await until(() => a.welcome && b.welcome);
    await until(() => b.code);
    expect([b.code, a.code]).toEqual([1001, 0]);
    const { h: i } = await found({}, { idle: 1200 }), c = new Page(i, 'Fern'), d = new Page(i, 'Moss');
    await until(() => c.welcome && d.welcome);
    let yaw = 0;
    const [x, y, z] = c.welcome!.spawn, turn = setInterval(() => { d.stand(x, y, z, { yaw: (yaw += 0.1) }); c.stand(x, y, z); }, 100);
    for (const p of [c, d]) { p.stand(x, y, z); p.say(['here']); }
    await until(() => c.code);
    clearInterval(turn);
    expect([c.code, d.code]).toEqual([4000, 0]);
    expect(c.why).toContain('not moved');
  }, 20000);

  /** Somebody who is in the world and has turned voice chat on. */
  const talker = async (h: House, name: string, o: ConstructorParameters<typeof Page>[2] = {}) => {
    const p = new Page(h, name, o);
    await until(() => p.welcome);
    const [x, y, z] = p.welcome!.spawn;
    p.stand(x, y, z); p.say(['here']); p.say(['voice']);
    await until(() => p.got('voice').length);
    return Object.assign(p, { throat: new Throat(h, p.got('voice')[0]![1]), at: [x, y, z] as const });
  };
  it('lets people talk over a second line, to whoever stands near enough', async () => {
    const { h } = await found(), a = await talker(h, 'Fern'), b = await talker(h, 'Moss'), id = a.welcome!.id;
    expect([a.welcome!.voices, b.welcome!.voices]).toEqual([[], [id]]);
    await until(() => a.got('voices').at(-1)?.[1]?.length === 2);
    a.throat.talk();
    expect([b.throat.voices, a.throat.voices]).toEqual([[id], []]);
    expect(b.throat.heard[0]).toEqual(Uint8Array.of(KNOCK)); // that is how a page knows that its line is open
    const [x, y, z] = b.at;
    b.stand(x + FAR + 8, y, z); // more than one step at a time is allowed to nobody, but whoever is not believed is put back
    await until(() => b.last && a.last);
    const far = new Throat(h, 'some word'); expect(far.code).toBe(4000);
    // the line goes with whoever leaves
    a.hang(); await until(() => b.got('voices').at(-1)?.[1]?.length === 1);
    expect(a.throat.code).toBe(4000);
    a.throat.talk(LAST); expect(b.throat.voices).toEqual([id]);
    b.throat.hang(); await until(() => b.got('voices').at(-1)?.[1]?.length === 0);
    expect(b.code).toBe(0); // and whoever hangs up is still in the world
  });
  it('has no voice chat if its owner does not want it, and has it if nobody has ever said anything about it', async () => {
    const { h, t, key, s, again } = await found({ voice: false }), a = new Page(h, 'Fern');
    expect(t.news[0]![0].voice).toBe(false);
    await until(() => a.welcome);
    expect(a.welcome!.voices).toBe(null);
    a.say(['voice']); await until(() => a.got('voice').length); expect(a.got('voice')[0]![1]).toBe('');
    expect(await h.change(key, { voice: true })).toMatchObject({ voice: true });
    expect(a.got('voices').at(-1)![1]).toEqual([]);
    const b = await talker(h, 'Moss');
    expect(b.throat.code).toBe(0);
    expect(await h.change(key, { voice: false })).toMatchObject({ voice: false });
    expect([b.throat.code, b.code, b.got('voices').at(-1)![1]]).toEqual([4000, 0, null]);
    for (const p of [a, b]) p.hang();
    await until(() => asleep(h));
    // servers from before there was voice chat say nothing about it
    const k = new Keep(s), plan = k.plan()!; expect(plan.voice).toBe(false); delete plan.voice; k.note(plan);
    const c = new Page(again(), 'Lark');
    await until(() => c.welcome); expect(c.welcome!.voices).toEqual([]);
    expect(await open.at(-1)!.change(key, { name: 'Hollow' })).toMatchObject({ voice: true });
    expect([wishes({ name: 'a' }), wishes({ name: 'a', voice: false }), changes({}), changes({ voice: false }), changes({ voice: 'no' })]).toMatchObject([{ voice: true }, { voice: false }, {}, { voice: false }, {}]);
    expect(changes({ voice: 'no' })).toEqual({});
  });
  it('lets whoever sits by the fire and talks stay longer, but not for ever', async () => {
    const { h } = await found({}, { idle: 1100 }), a = await talker(h, 'Fern'), b = await talker(h, 'Moss'), since = Date.now();
    const talk = setInterval(() => a.throat.talk(), 50);
    await until(() => b.code); // who only listens has to go
    expect(a.code).toBe(0);
    await until(() => a.code);
    clearInterval(talk);
    expect(Date.now() - since).toBeGreaterThan(4 * 1100 - 200);
    expect(a.why).toContain('not moved');
  }, 20000);
  it('does not wake up for a voice', async () => { const { h } = await found(), t = new Throat(h, 'some word'); expect([t.code, asleep(h)]).toEqual([1000, true]); });

  it('sends pages of another version to load the right one', async () => {
    const { h } = await found();
    const a = new Page(h, 'Fern', { dialect: 'old' });
    await until(() => a.no);
    expect(a.got('no')[0]![2]).toBe('version');
  });

  it('goes on when it cannot be written down, and tries again', async () => {
    const { s, h, again } = await found();
    const a = new Page(h, 'Fern');
    await until(() => a.welcome);
    a.say(['here']);
    await until(() => a.last);
    s.fails = true;
    const quiet = console.error; console.error = () => {};
    a.hang();
    await new Promise((ok) => setTimeout(ok, 1500));
    expect(asleep(h)).toBe(false);
    s.fails = false;
    await until(() => asleep(h));
    console.error = quiet;
    const b = new Page(again(), 'Fern');
    await until(() => b.welcome);
    expect(b.welcome!.clock).toBeGreaterThan(1000);
  });

  it('is gone for good when its owner takes it away, and by itself when nobody ever came', async () => {
    const { h, t, key, again } = await found();
    const a = new Page(h, 'Fern');
    await until(() => a.welcome);
    expect(await h.remove('something else')).toEqual({ error: expect.stringContaining('owner') });
    expect(await h.remove(key)).toBe(null);
    expect([a.code, a.why]).toEqual([4000, expect.stringContaining('taken away')]);
    expect(t.gone).toEqual(['hollow-hill-abc234']);
    const b = new Page(again(), 'Fern');
    await until(() => b.no);
    expect(b.no).toContain('no server at this address');
    const other = await found();
    await other.h.clear();
    expect(other.t.gone).toHaveLength(1);
    const used = await found(), c = new Page(used.h, 'Fern');
    await until(() => c.welcome);
    c.hang();
    await until(() => asleep(used.h));
    await used.h.clear();
    expect(used.t.gone).toHaveLength(0);
  });
});

describe('what a public server keeps', () => {
  it('preserves both tables across transfer errors, corruption and an interrupted restore', async () => {
    const s = storage(), keep = new Keep(s, 7), bucket = new TestBucket(), archive = new Archive(s, bucket);
    keep.found({ id: 'a' } as never);
    keep.save({ save: () => ({ name: 'Grüße 🐺 你好' }), world: { edits: new Map([[4_000_000_000, new Map([[1, 0]])]]), dirtyEdits: new Set([4_000_000_000]) } } as never, keep.plan()!);
    const before = keep.world(), put = bucket.put.bind(bucket);
    bucket.put = async () => { throw new Error('offline'); };
    await expect(archive.put('a', () => true)).rejects.toThrow('offline');
    expect(keep.world()).toEqual(before);
    expect(archive.archived).toBe(false);
    await archive.cleanup();
    bucket.put = put;
    await archive.put('a', () => true);
    await archive.cleanup();
    const [[key, bytes]] = [...bucket.objects];
    bucket.objects.set(key, bytes.slice(0, -1));
    await expect(archive.restore()).rejects.toThrow('Invalid world archive');
    bucket.objects.set(key, bytes);
    s.sql.exec("CREATE TRIGGER fail BEFORE INSERT ON rest BEGIN SELECT RAISE(ABORT, 'out of space'); END");
    await expect(archive.restore()).rejects.toThrow('out of space');
    expect(archive.archived).toBe(true);
    expect(keep.world()).toEqual({ save: null, edits: new Map() });
    s.sql.exec('DROP TRIGGER fail');
    await archive.restore();
    expect(keep.world()).toEqual(before);
    await archive.cleanup();
    expect(bucket.objects.size).toBe(0);
  });
  it('leaves no trace of those who only try addresses', () => { const s = storage(); expect(new Keep(s).plan()).toBe(null); expect(s.writes).toBe(0); });
  it('puts a long world back together, wherever it was cut', () => {
    const s = storage(), k = new Keep(s, 7), said = 'Grüße aus dem Tal 🏔️🐺, 你好', realm = (text: string, dirty: number[]) => ({ save: () => ({ name: text }), world: { edits: new Map([[4_000_000_000, new Map([[262143, 65535], [5, 0]])], [9, new Map([[1, 2]])]]), dirtyEdits: new Set(dirty) } }) as never;
    k.found({ id: 'a' } as never);
    k.save(realm(said.repeat(3), [4_000_000_000, 9]), { id: 'a' } as never);
    expect(k.world().save!.name).toBe(said.repeat(3));
    const before = s.writes, r = realm('short', [9]);
    k.save(r, { id: 'b' } as never);
    expect(k.world().save!.name).toBe('short');
    expect(k.plan()!.id).toBe('b');
    expect(k.world().edits).toEqual(new Map([[4_000_000_000, new Map([[262143, 65535], [5, 0]])], [9, new Map([[1, 2]])]]));
    expect(s.writes - before).toBe(1 + Math.ceil(16 / 7) + 2); // the one piece of land that was changed, the text, the end of the old one and the plan
    expect((r as { world: { dirtyEdits: Set<number> } }).world.dirtyEdits.size).toBe(0);
  });
  it('forgets the herds nobody has seen for longest, but nobody who belongs to somebody, lives in a house or where people have built', () => {
    const t = new Terrain(7), sheep = (more: Partial<MobSave> = {}): MobSave => ({ kind: 'drumlin', x: 0, y: 70, z: 0, yaw: 0, hp: 8, dye: 0, sheared: false, grow: 0, rest: 0, seed: 0.5, ...more });
    let house = 0;
    for (let i = 0; !house; i++) { const h = homesteadAt(t, i, 0); if (h) house = chunkKey(h.x >> 5, h.z >> 5); }
    const free = (i: number) => chunkKey(3000 + i * 7, 3000), herds: [number, MobSave[]][] = [[free(0), [sheep(), sheep()]], [free(1), [sheep(), sheep({ owner: 'fern' })]], [house, [sheep(), sheep()]], [free(2), [sheep(), sheep()]], [free(3), [sheep(), sheep()]], [free(4), [sheep(), sheep()]]];
    const save = { mobs: { chunks: herds.map(([k]) => k), mobs: [], asleep: herds } } as unknown as RealmSave;
    expect(thin(save, t, () => false, 12)).toBe(save);
    const s = thin(save, t, (k) => k === free(2), 11);
    expect(s.mobs.asleep.map(([k]) => k)).toEqual([free(1), house, free(2), free(4)]);
    expect(s.mobs.chunks).toEqual([free(1), house, free(2), free(4)]);
    expect(sleepers(s)).toBe(8);
  });
  it('leaves the pens of villages alone, those of the first day as well as those of today', () => {
    for (const at of [hamletIn, villageIn]) {
      const t = new Terrain(7), q = [-3, -2, -1, 0, 1, 2].flatMap((i) => [-3, -2, -1, 0, 1, 2].map((j) => at(t, i, j))).find((q) => q && findings(t, q).marks.some((m) => m.what === 'beast'))!;
      const pens = [...new Set(findings(t, q).marks.filter((m) => m.what === 'beast').map((m) => chunkKey(m.x >> 5, m.z >> 5)))];
      const save = { mobs: { chunks: pens, mobs: [], asleep: pens.map((k) => [k, [{ kind: 'pig' }]]) } } as unknown as RealmSave;
      expect(thin(save, new Terrain(7), () => false, 0).mobs.chunks).toEqual(pens); // nobody has told it yet which villages this world does without
    }
  });
  it('forgets what people had with them, how they looked, and what the waystones know about them', () => {
    const save = { clock: 5, people: [['fern', 1], ['ash', 2]], numbers: [['fern', 1], ['ash', 2]], looks: [['ash', [], 1]], slept: [['fern', 3]], sim: { signs: [[1, 'Hello']], stones: [[7, 'Fern Hill', 'fern', ['fern', 'ash']], [8, 'Ash End', 'ash', ['ash']], [9, 'Moss Mere', null, []]] } } as unknown as RealmSave;
    expect(without(save, new Set(['fern']))).toEqual({ clock: 5, people: [['ash', 2]], numbers: [['ash', 2]], looks: [['ash', [], 1]], slept: [], sim: { signs: [[1, 'Hello']], stones: [[7, 'Fern Hill', null, ['ash']], [8, 'Ash End', 'ash', ['ash']], [9, 'Moss Mere', null, []]] } });
    const { stones: _, ...sim } = save.sim; // from before there were any
    expect(without({ ...save, sim }, new Set(['ash'])).sim.stones).toEqual([]);
  });
});

describe('the register of public servers', () => {
  const HOUR = 3600000, NOW = Date.UTC(2026, 11, 25, 6), entry = (id: string, more: Partial<Entry> = {}): Entry => ({ id, name: id, mode: 'survival', peaceful: false, duel: true, locked: false, most: 8, listed: true, voice: true, players: 0, clock: 0, days: 0, made: NOW, seen: 0, played: 0, place: '', ...more });
  const make = (more = {}) => new Register(storage(), { hours: 3, awake: 2, daily: 2, total: 5, ...more });
  /** There is a new one, and it says at once how it is. */
  const rises = (r: Register, e: Entry, awake: boolean) => { r.found(e, `the view from ${e.id}`); r.news(e, awake, NOW); };
  it('lists the liveliest first, and not those that want to stay among themselves or nobody has been to for a month', () => {
    const r = make();
    rises(r, entry('quiet', { seen: NOW - HOUR }), false);
    rises(r, entry('busy', { players: 3, seen: NOW }), true);
    rises(r, entry('secret', { listed: false, players: 2 }), true);
    rises(r, entry('old', { made: NOW - 1000 * HOUR, seen: NOW - 900 * HOUR }), false);
    expect(r.list({}, NOW).servers.map((e) => e.id)).toEqual(['busy', 'quiet']);
    expect(r.list({}, NOW)).toMatchObject({ total: 4, playing: 5 });
    expect(r.one('secret', NOW)!.players).toBe(2);
    expect(r.one('nobody', NOW)).toBe(null);
    expect([r.view('busy'), r.view('nobody')]).toEqual(['the view from busy', '']);
    r.gone('busy');
    expect(r.news(entry('busy', { players: 3, seen: NOW }), true, NOW)).toBe(''); // its last word was still on the way
    expect(r.list({}, NOW).servers.map((e) => e.id)).toEqual(['quiet']);
    expect(r.one('busy', NOW)).toBe(null);
  });
  it('gives the list out page by page, without losing anybody or showing them twice', () => {
    const r = make({ total: 99 });
    for (let i = 0; i < 45; i++) rises(r, entry(`s${i}`, { seen: NOW }), false); // all of them come out the same
    const pages = [1, 2, 3].map((page) => r.list({ page }, NOW));
    expect(pages.map((l) => [l.page, l.pages, l.open, l.servers.length])).toEqual([[1, 3, 45, PAGE], [2, 3, 45, PAGE], [3, 3, 45, 5]]);
    expect(new Set(pages.flatMap((l) => l.servers.map((e) => e.id))).size).toBe(45);
    expect(r.list({ page: 9 }, NOW)).toEqual(pages[2]); // it has become shorter in the meantime
    const rest = r.list({ page: 3, not: ['s0', 's1', 's2', 's3', 's4', 'nobody'] }, NOW);
    expect([rest.page, rest.pages, rest.open]).toEqual([2, 2, 40]);
    expect(rest.servers.map((e) => e.id)).not.toContain('s3');
    expect(make().list({ page: 4 }, NOW)).toMatchObject({ servers: [], page: 1, pages: 1, open: 0, places: [] });
  });
  it('goes by the people who are there, by all the hours that were played, or by how near it is to somebody', () => {
    const r = make({ total: 99 }), order = (s: Parameters<Register['list']>[0], now = NOW) => r.list(s, now).servers.map((e) => e.id).join(' ');
    rises(r, entry('a', { players: 1, played: 90 * HOUR, seen: NOW }), true);
    rises(r, entry('b', { players: 5, played: HOUR, seen: NOW }), true);
    rises(r, entry('c', { played: 100 * HOUR, seen: NOW - HOUR }), false);
    rises(r, entry('d', { seen: NOW - 2 * HOUR }), false);
    r.settled('a', 'FRA'); r.settled('b', 'IAD'); r.settled('c', 'FRA'); r.settled('nobody', 'SIN');
    expect(order({})).toBe('b a c d');
    expect(order({ sort: 'played' })).toBe('c a b d');
    expect(order({ sort: 'ping', near: ['FRA', 'IAD'] })).toBe('a c b d'); // nobody knows where d is
    expect(order({ sort: 'ping', near: ['IAD', 'FRA'] })).toBe('b a c d');
    expect(order({ sort: 'ping', near: ['IAD'] })).toBe('b a c d');
    expect(r.list({}, NOW).places).toEqual([{ place: 'FRA', id: 'a' }, { place: 'IAD', id: 'b' }]);
    expect(r.one('c', NOW)).toMatchObject({ place: 'FRA', played: 100 * HOUR });
    r.news(entry('c', { played: 101 * HOUR, seen: NOW }), false, NOW); // a server does not know itself where it is
    expect(r.one('c', NOW)).toMatchObject({ place: 'FRA', played: 101 * HOUR });
  });
  it('still knows the servers from before it asked for all of that', () => {
    const s = storage(), { played: _, place: __, ...old } = entry('old', { seen: NOW });
    s.sql.exec("CREATE TABLE houses (id TEXT PRIMARY KEY, entry TEXT NOT NULL, listed INTEGER NOT NULL, players INTEGER NOT NULL, last INTEGER NOT NULL, up INTEGER NOT NULL, view TEXT NOT NULL DEFAULT '')");
    s.sql.exec('INSERT INTO houses (id, entry, listed, players, last, up) VALUES (?, ?, 1, 0, ?, 0)', 'old', JSON.stringify(old), NOW);
    for (let i = 0; i < 2; i++) expect(new Register(s, { hours: 3, awake: 2, daily: 2, total: 5 }).list({ sort: 'played' }, NOW).servers).toEqual([{ ...old, played: 0, place: '' }]);
    expect(new Register(s, { hours: 3, awake: 2, daily: 2, total: 5 }).due(NOW + ARCHIVE_AFTER).ids).toEqual(['old']);
  });
  it('archives visited worlds after 14 days, frees creation capacity, and ignores a late completion after a join', async () => {
    const r = make({ total: 3 }), due = NOW + 14 * 24 * HOUR;
    r.found(entry('new'), '');
    r.found(entry('private', { listed: false, seen: NOW }), '');
    r.found(entry('other', { seen: NOW }), '');
    expect(r.due(due - 1).ids).toEqual([]);
    const batch = r.due(due);
    expect(batch.ids.sort()).toEqual(['other', 'private']);
    expect(r.due(due + 1).ids).toEqual([]);
    expect(await r.allow('a', 'test', due)).toContain('no room');
    r.archived('private', batch.retry);
    expect(await r.allow('a', 'test', due)).toBe('');
    expect(r.one('private', due)?.seen).toBe(NOW);
    expect(r.due(batch.retry).ids).toEqual(['other']);
    r.rise('private', due);
    r.news(entry('private', { seen: due }), false, due);
    r.archived('private', batch.retry);
    expect(await r.allow('a', 'again', due)).toContain('no room');
    expect(r.due(due + ARCHIVE_AFTER).ids).toContain('private');
  });
  it('does not believe forever that a server is awake that never said good night', () => {
    const r = make({ awake: 1 });
    rises(r, entry('lost', { players: 3 }), true);
    expect(r.rise('other', NOW + 60000)).toContain('Too many servers');
    expect(r.rise('lost', NOW + 60000)).toBe(''); // it may always come back itself
    expect(r.one('lost', NOW + HOUR)!.players).toBe(0);
    expect(r.rise('other', NOW + HOUR)).toBe('');
  });
  it('counts the hours of a day, and lets nobody play on when they are used up', () => {
    const r = make({ awake: 9 });
    rises(r, entry('a'), false); rises(r, entry('b'), false);
    expect(r.rise('a', NOW)).toBe(''); expect(r.rise('b', NOW)).toBe('');
    let t = NOW, said = '';
    for (; !said && t < NOW + 5 * HOUR; t += 60000) { said = r.news(entry('a', { players: 1 }), true, t); r.news(entry('b', { players: 1 }), true, t); }
    expect((t - NOW) / HOUR).toBeCloseTo(1.5, 1); // two of them, three hours together
    expect(said).toContain('open again in 17 hours');
    expect(r.rise('c', t)).toContain('open again');
    expect(r.hours()[0]).toEqual(['2026-12-25', 3]);
    expect(r.rise('c', NOW + 24 * HOUR)).toBe('');
  });
  it('lets one person found only so many servers a day, and keeps no address', async () => {
    const s = storage(), r = new Register(s, { hours: 3, awake: 2, daily: 2, total: 3 });
    expect([await r.allow('1.2.3.4', 'k', NOW), await r.allow('1.2.3.4', 'l', NOW), await r.allow('5.6.7.8', 'm', NOW)]).toEqual(['', '', '']);
    expect(await r.allow('1.2.3.4', 'n', NOW)).toContain('tomorrow');
    r.gone('l'); // it was not what they wanted
    expect([await r.allow('1.2.3.4', 'n', NOW), await r.allow('1.2.3.4', 'o', NOW)]).toEqual(['', expect.stringContaining('tomorrow')]);
    expect(await r.allow('1.2.3.4', 'o', NOW + 24 * HOUR)).toBe('');
    expect(JSON.stringify(s.sql.exec('SELECT * FROM founders').toArray())).not.toContain('1.2.3.4');
    for (const id of ['a', 'b', 'c']) r.found(entry(id), '');
    expect(await r.allow('9.9.9.9', 'd', NOW)).toContain('no room');
  });
});

describe('the public site', () => {
  /** All of it, as Cloudflare puts it together. `before` and `after`: what happens until an object does something, and until its answer has arrived. */
  const opened = () => {
    vi.stubGlobal('fetch', async () => new Response('colo=PRG\n'));
    vi.stubGlobal('HTMLRewriter', class { on() { return this; } transform(r: Response) { return r; } });
    const objects = new Map<string, object>(), before: Record<string, () => Promise<unknown>> = {}, after: typeof before = {}, free = { limit: async () => ({ success: true }) };
    const kind = (Of: typeof HouseObject | typeof RegisterObject) => ({ idFromName: (n: string) => n, get: (n: string) => {
      const o = objects.get(n) ?? new Of({ storage: storage(), waitUntil: () => {} } as never, env as never);
      objects.set(n, o);
      return new Proxy(o, { get: (_, what: string) => async (...a: unknown[]) => { await before[what]?.(); const answer = await (o as Record<string, (...a: unknown[]) => unknown>)[what]!(...a); await after[what]?.(); return answer; } });
    } });
    const env = { HOUSES: kind(HouseObject), REGISTER: kind(RegisterObject), ASSETS: { fetch: async () => new Response('<title></title>') }, ARCHIVES: new TestBucket(), KNOCKS: free, WISHES: free, PINGS: free, HOURS_A_DAY: '9', AWAKE: '9', A_DAY: '9', TOTAL: '9' };
    const ask = (path: string, method = 'GET', body?: object, key = '') => site.fetch(new Request(`https://tussock${path}`, { method, headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, ...(body ? { body: JSON.stringify(body) } : {}) }), env as never);
    /** The names in every list there is. */
    const lists = async () => { const l = await Promise.all(['/api/servers', '/api/servers?sort=ping&near=PRG', '/api/servers?sort=played', '/play/lan'].map(async (p) => ((await (await ask(p)).json()) as { servers: Entry[] }).servers.map((e) => e.name).join())); return [...new Set(l)]; };
    return { ask, lists, before, after, found: async (w: object) => (await (await ask('/api/servers', 'POST', w)).json()) as Founded };
  };
  afterEach(() => { vi.unstubAllGlobals(); });

  it('has a hidden server in no list from its first moment on, and leads to it by its link alone', async () => {
    const { ask, lists, found } = opened(), hidden = await found({ name: 'Hollow Hill', listed: false }), open = await found({ name: 'Moor' });
    expect([hidden.id, open.id]).toEqual([expect.stringMatching(/^hollow-hill-[a-z2-9]{11}$/), expect.stringMatching(/^moor-[a-z2-9]{6}$/)]);
    expect(await lists()).toEqual(['Moor']);
    expect(await (await ask(`/api/servers/${hidden.id}`)).json()).toMatchObject({ name: 'Hollow Hill', listed: false });
    const page = async (id: string) => { const a = await ask(`/s/${id}`); return [a.status, a.headers.get('x-robots-tag')]; };
    expect([await page(hidden.id), await page(open.id)]).toEqual([[200, 'noindex'], [200, null]]);
    expect((await ask(`/api/servers/${hidden.id}`, 'PATCH', { listed: true }, open.key)).status).toBe(403); // somebody else's key
    expect(await lists()).toEqual(['Moor']);
    expect((await ask(`/api/servers/${hidden.id}`, 'PATCH', { listed: true }, hidden.key)).status).toBe(200);
    expect((await lists())[0]!.split(',').sort()).toEqual(['Hollow Hill', 'Moor']);
    expect(await page(hidden.id)).toEqual([200, null]);
  });
  it('takes a server that hides out of the list at once, even if somebody is looking at it just then', async () => {
    const { ask, lists, before, after, found } = opened(), { id, key } = await found({ name: 'Moor' });
    expect(await lists()).toEqual(['Moor']);
    let read = () => {}, late: Promise<Response> | null = null;
    // one looks while the server is about to hide, and the list of another one is on its way for longer than all of that
    before.change = async () => { await lists(); const slow = new Promise<void>((ok) => { read = ok; }); after.list = () => slow; late = ask('/api/servers?page=2'); await new Promise((ok) => setTimeout(ok, 5)); delete after.list; };
    expect(await (await ask(`/api/servers/${id}`, 'PATCH', { listed: false }, key)).json()).toMatchObject({ listed: false });
    expect(await lists()).toEqual(['']);
    read(); await late;
    expect(((await (await ask('/api/servers?page=2')).json()) as { servers: Entry[] }).servers).toEqual([]);
  });
});

describe('the files of the public site', () => {
  const site = { fetch: async (r: Request | string) => { const there = String(r).endsWith('/old.js'); return new Response(there ? 'here' : null, { status: there ? 200 : 404, headers: { 'cache-control': 'public, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } }); } };
  it('stay in the browser for good, but not that one of them was missing', async () => {
    const old = await handOut(site, 'https://tussock/play/assets/old.js'), fresh = await handOut(site, 'https://tussock/play/assets/fresh.js');
    expect([old.status, old.headers.get('cache-control'), await old.text()]).toEqual([200, 'public, max-age=31536000, immutable', 'here']);
    expect([fresh.status, fresh.headers.get('cache-control'), fresh.headers.get('x-content-type-options')]).toEqual([404, 'no-store', 'nosniff']);
  });
});

describe('what somebody asks for', () => {
  it('makes something of every name', () => {
    expect(named('  A \u0000\n  valley\u202e ')).toBe('A valley');
    expect(named('x'.repeat(99))).toHaveLength(32);
    expect(addressed('Jiří & Anežka’s Údolí!')).toMatch(/^jiri-anezka-s-udoli-[a-z2-9]{6}$/);
    expect(addressed('世界')).toMatch(/^world-[a-z2-9]{6}$/);
    expect(addressed('Hollow Hill', true)).toMatch(/^hollow-hill-[a-z2-9]{11}$/); // nothing else keeps strangers out of a hidden one
    for (const n of ['Hollow Hill', '---', 'W'.repeat(32)]) for (const hidden of [false, true]) expect(isAddress(addressed(n, hidden))).toBe(true);
    for (const n of ['../x', 'A', 'a--b', '', 'x'.repeat(50), 5]) expect(isAddress(n)).toBe(false);
  });
  it('takes nothing on trust', () => {
    expect(wishes(null)).toEqual({ error: expect.any(String) });
    expect(wishes({ name: 'A', mode: 'god', most: 5000, password: 7, seed: { a: 1 } })).toEqual({ name: 'A', mode: 'survival', peaceful: false, duel: false, most: 8, listed: true, voice: true, password: '', seed: '' });
    expect(changes({ most: 99, listed: 'no', password: 'x' })).toEqual({ password: 'x' });
    expect(changes({ name: '   ' })).toEqual({ error: expect.any(String) });
    expect(orders({ act: 'ban', name: '  Moss  ' })).toEqual({ act: 'ban', name: 'Moss' });
    expect(orders({ act: 'drop', name: 'Moss' })).toEqual({ error: expect.any(String) });
    expect(orders({ act: 'kick', name: '   ' })).toEqual({ error: expect.any(String) });
  });
  it('reads from an address what somebody wants to see of the list, and leaves out what goes without saying', () => {
    const all = { sort: 'players', page: 1, near: [], not: [] } as const, read = (q: string) => searched(new URLSearchParams(q));
    expect(read('')).toEqual(all);
    expect(searching(all)).toBe('');
    expect(read('sort=age&page=-3&near=fra.<b>&not=../x')).toEqual(all);
    for (const page of ['0', 'x', 'Infinity', '1e99', '']) expect(read(`page=${page}`).page).toBe(1);
    const s = { sort: 'ping', page: 3, near: ['VIE', 'FRA'], not: ['hollow-hill-abc234', 'moor-x'] } as const;
    expect(read(searching(s))).toEqual(s);
    expect(read(`near=${'FRA.'.repeat(500)}VIE`).near).toEqual(['FRA', 'VIE']);
  });
  it('shows the same hills for the same seed, and others for another', () => {
    const of = (seed: number) => start(seed).view, a = of(7), cells = read(a)!, things = new Set([...cells].map((v) => v >> 3));
    expect(of(7)).toBe(a);
    expect(of(8)).not.toBe(a);
    expect(cells).toHaveLength(WIDE * HIGH);
    expect(written(cells)).toBe(a);
    expect(Math.max(...things)).toBeLessThanOrEqual(Thing.Pane);
    expect(things.size).toBeGreaterThan(5); // something to see
    expect(cells.subarray(0, WIDE).every((v) => v > 0)).toBe(true); // ground under the feet
    expect(cells.subarray(-WIDE).filter((v) => v === 0).length).toBeGreaterThan(WIDE / 3); // and a sky above
    for (const s of ['', 'x', `${a}5`]) expect(read(s)).toBeNull();
  });
});
