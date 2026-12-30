import { DurableObject } from 'cloudflare:workers';
import type { Lan } from '../net/wire.ts';
import { PAGE, addressed, changes, feedbackOf, isAddress, orders, searched, wishes, type Change, type Crowd, type Entry, type Founded, type Listing, type Order, type Search, type Trouble, type Wish } from './api.ts';
import { openTurso, saveFeedback, type TursoEnv } from './feedback.ts';
import { handOut } from './files.ts';
import type { House, Town } from './house.ts';
import { Keep } from './keep.ts';
import type { Bucket, Far, Files, Kind, Turnstile } from './platform.ts';
import { Register } from './register.ts';

// The public part of Tussock on Cloudflare: the page with all servers, the game, and the servers themselves. See wrangler.jsonc.

interface Env extends TursoEnv {
  HOUSES: Kind<HouseObject>; REGISTER: Kind<RegisterObject>; ASSETS: Files; ARCHIVES: Bucket;
  /** How often somebody may knock, how often they may found something, and how often they may ask how far away a server is, in a minute. */
  KNOCKS: Turnstile; WISHES: Turnstile; PINGS: Turnstile;
  HOURS_A_DAY: string; AWAKE: string; A_DAY: string; TOTAL: string;
  /** Opens every server, for whoever looks after all of them. Not set = nobody does. */
  KEEPER?: string;
}

const register = (env: Env): Far<RegisterObject> => env.REGISTER.get(env.REGISTER.idFromName('all'));
const house = (env: Env, id: string): Far<HouseObject> => env.HOUSES.get(env.HOUSES.idFromName(id));

/** How new the pages are that are handed out here. It is the same for as long as this program runs. */
let newest = -1;
async function built(env: Env): Promise<number> {
  if (newest < 0) newest = Number(/name="built" content="(\d+)"/.exec(await (await env.ASSETS.fetch('https://tussock/play/')).text())?.[1] ?? 0);
  return newest;
}

// ------------------------------------------------------------------ what stays

/** One server with its world. The game is only loaded where one is played on, and not for everybody who looks at the list. */
export class HouseObject extends DurableObject<Env> {
  private house: Promise<House> | null = null;
  /** The register knows where this one runs. That stays the same for as long as it does. */
  private placed = false;
  private open(): Promise<House> {
    const { env, ctx } = this, town: Town = { found: (e, view) => register(env).found(e, view), rise: (id) => { this.settle(id); return register(env).rise(id); }, news: (e, awake) => register(env).news(e, awake), gone: (id) => register(env).gone(id) };
    return (this.house ??= import('./house.ts').then(({ House }) => new House(ctx.storage, town, () => built(env), env.ARCHIVES, env.KEEPER)).catch((e: unknown) => { this.house = null; throw e; }));
  }
  async fetch(r: Request): Promise<Response> {
    if (!this.house && !new Keep(this.ctx.storage).plan()) return refused(NONE);
    const voice = r.url.endsWith('/voice');
    if (voice && !this.house) return refused('Nobody is here');
    const h = await this.open(), pair = new WebSocketPair();
    if (voice) h.voice(pair[1]); else h.greet(pair[1], from(r));
    return new Response(null, { status: 101, webSocket: pair[0] } as ResponseInit);
  }
  async found(id: string, w: Wish): Promise<Founded | Trouble> {
    await this.ctx.storage.setAlarm(Date.now() + 2 * 86400000);
    const made = await (await this.open()).found(id, w);
    if ('key' in made) this.settle(id);
    return made;
  }
  /** Finds out in which data centre this is, and has it written down. Nobody waits for that. */
  private settle(id: string) {
    if (this.placed) return;
    this.placed = true;
    this.ctx.waitUntil(fetch('https://www.cloudflare.com/cdn-cgi/trace').then((r) => r.text()).then(async (t) => {
      const place = /^colo=([A-Z]{3})$/m.exec(t)?.[1];
      if (!place) throw new Error('no place in the answer');
      await register(this.env).settled(id, place);
    }).catch((e: unknown) => { this.placed = false; console.error('where is this?', e); }));
  }
  /** Somebody wants to know how long their line to this server is. It answers in its sleep. False = there is none here. */
  ping(): boolean {
    const id = new Keep(this.ctx.storage).plan()?.id;
    if (id) this.settle(id);
    return !!id;
  }
  async change(key: string, c: Change): Promise<Entry | Trouble> { return (await this.open()).change(key, c); }
  async people(key: string): Promise<Crowd | Trouble> { return (await this.open()).people(key); }
  async rule(key: string, o: Order): Promise<Crowd | Trouble> { return (await this.open()).rule(key, o); }
  async remove(key: string): Promise<Trouble | null> { return (await this.open()).remove(key); }
  async health(key: string) { return (await this.open()).health(key); }
  async archive() { return (await this.open()).archive(); }
  /** Clears unvisited servers after two days and removes redundant R2 copies after transfers. */
  async alarm() { await (await this.open()).clear(); }
}

/** The list of all of them. There is one. */
export class RegisterObject extends DurableObject<Env> {
  private readonly all = new Register(this.ctx.storage, { hours: Number(this.env.HOURS_A_DAY), awake: Number(this.env.AWAKE), daily: Number(this.env.A_DAY), total: Number(this.env.TOTAL) });
  allow(from: string, id: string) { return this.all.allow(from, id); }
  found(e: Entry, view: string) { this.all.found(e, view); }
  view(id: string) { return this.all.view(id); }
  rise(id: string) { return this.all.rise(id); }
  news(e: Entry, awake: boolean) { return this.all.news(e, awake); }
  settled(id: string, place: string) { this.all.settled(id, place); }
  gone(id: string) { this.all.gone(id); }
  one(id: string) { return this.all.one(id); }
  list(s: Partial<Search>, size: number) { return this.all.list(s, Date.now(), size); }
  hours() { return this.all.hours(); }
  due() { return this.all.due(); }
  archived(id: string, retry: number) { this.all.archived(id, retry); }
}

// ------------------------------------------------------------------ who asks for what

const from = (r: Request) => { const ip = r.headers.get('cf-connecting-ip') ?? ''; return ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip; }; // a home has a whole block of the long kind of addresses
const json = (v: unknown, status = 200, more: Record<string, string> = {}) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...more } });
const trouble = (error: string, status: number) => json({ error } satisfies Trouble, status);
const keyOf = (r: Request) => (r.headers.get('authorization') ?? '').replace(/^Bearer /, '').slice(0, 64);
const BUSY = 'That was a little too often. Wait a minute and try again', NONE = 'There is no server at this address';
/** Whether anybody may read it, from whichever page. */
const OPEN = { 'access-control-allow-origin': '*' };

/** The list changes all the time, and everybody looks at it. A few seconds old is new enough. */
let seen = new Map<string, { at: number; list: Listing }>();
/** Something has changed. A list that was asked for before and is still on its way does not count any more either. */
const stale = () => { seen = new Map(); };
async function listing(env: Env, s: Partial<Search> = {}, size = PAGE): Promise<Listing> {
  const now = Date.now(), key = JSON.stringify([s, size]), known = seen, had = known.get(key);
  if (had && now - had.at < 4000) return had.list;
  const list = await register(env).list(s, size);
  if (known.size >= 200) known.clear();
  known.set(key, { at: now, list });
  return list;
}
async function body(r: Request, limit = 4096): Promise<unknown> {
  // pages from elsewhere cannot send this kind without asking first, and nobody answers them
  if (!r.headers.get('content-type')?.startsWith('application/json')) return null;
  const header = r.headers.get('content-length');
  if (header !== null) {
    const long = Number(header);
    if (!(long > 0 && long <= limit)) return null;
  }
  try {
    const text = await r.text();
    if (!text || text.length > limit) return null;
    return JSON.parse(text);
  } catch { return null; }
}

async function api(r: Request, env: Env, [what, id, more]: string[]): Promise<Response> {
  if (what === 'feedback' && id === undefined) {
    if (r.method !== 'POST') return trouble('That is not possible', 405);
    if (!(await env.WISHES.limit({ key: `feedback:${from(r)}` })).success) return trouble(BUSY, 429);
    const item = feedbackOf(await body(r, 16384));
    if ('error' in item) return trouble(item.error, 400);
    const client = openTurso(env);
    if (!client) return trouble('Feedback is not set up right now', 503);
    try {
      await saveFeedback(client, item, r.headers.get('user-agent') ?? '');
      return json({ ok: true }, 201);
    } finally {
      client.close();
    }
  }
  if (what !== 'servers') return trouble('There is nothing here', 404);
  if (id === undefined) {
    if (r.method === 'GET') return json(await listing(env, searched(new URL(r.url).searchParams)), 200, OPEN);
    if (r.method !== 'POST') return trouble('That is not possible', 405);
    if (!(await env.WISHES.limit({ key: from(r) })).success) return trouble(BUSY, 429);
    const w = wishes(await body(r));
    if ('error' in w) return trouble(w.error, 400);
    const address = addressed(w.name, !w.listed), why = await register(env).allow(from(r), address);
    if (why) return trouble(why, 429);
    const made = await house(env, address).found(address, w);
    if ('error' in made) return trouble(made.error, 409);
    stale();
    return json(made, 201);
  }
  if (!isAddress(id)) return trouble(NONE, 404);
  if (r.method === 'GET' && more === undefined) { const e = await register(env).one(id); return e ? json(e, 200, OPEN) : trouble(NONE, 404); }
  if (r.method === 'GET' && more === 'view') { const v = await register(env).view(id); return v ? new Response(v, { headers: { ...OPEN, 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=31536000, immutable' } }) : trouble(NONE, 404); }
  if (r.method === 'GET' && more === 'ping') return !(await env.PINGS.limit({ key: from(r) })).success ? trouble(BUSY, 429) : (await house(env, id).ping()) ? new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } }) : trouble(NONE, 404);
  if (!(await (more === 'people' ? env.KNOCKS : env.WISHES).limit({ key: from(r) })).success) return trouble(BUSY, 429);
  if (!(await register(env).one(id))) return trouble(NONE, 404);
  if (r.method === 'GET' && more === 'health') { const h = await house(env, id).health(keyOf(r)); return h ? json({ ...h, hours: await register(env).hours() }) : trouble('It sleeps, or it is not yours', 404); }
  if (r.method === 'GET' && more === 'people') { const p = await house(env, id).people(keyOf(r)); return 'error' in p ? trouble(p.error, 403) : json(p); }
  if (r.method === 'POST' && more === 'people') { const o = orders(await body(r)), done = 'error' in o ? o : await house(env, id).rule(keyOf(r), o); stale(); return 'error' in done ? trouble(done.error, done.error.startsWith('Only the owner') ? 403 : 400) : json(done); }
  if (r.method === 'PATCH') { const c = changes(await body(r)), done = 'error' in c ? c : await house(env, id).change(keyOf(r), c); stale(); return 'error' in done ? trouble(done.error, 403) : json(done); }
  if (r.method === 'DELETE') { const no = await house(env, id).remove(keyOf(r)); stale(); return no ? trouble(no.error, 403) : json({}); }
  return trouble('That is not possible', 405);
}

/** A line has to be open before anybody can say on it why it is closed again. */
function refused(why: string): Response {
  const pair = new WebSocketPair(), ws = pair[1];
  ws.accept();
  ws.send(JSON.stringify(['no', why]));
  ws.close(1000, why);
  return new Response(null, { status: 101, webSocket: pair[0] } as ResponseInit);
}

/** The page with all servers, opened at one of them. Whoever gets the link sent sees where it leads to. */
async function invitation(env: Env, url: URL, id: string): Promise<Response> {
  const page = await env.ASSETS.fetch(new URL('/', url).href), e = isAddress(id) ? await register(env).one(id) : null;
  if (!e) return new Response(page.body, { status: 404, headers: page.headers });
  const title = `${e.name} on Tussock`, text = `Join ${e.name}, a ${e.mode} world for up to ${e.most} players. It runs in the browser.`;
  const made = new HTMLRewriter().on('title', { element: (t) => t.setInnerContent(title) })
    .on('meta[property="og:title"]', { element: (t) => t.setAttribute('content', title) }).on('meta[property="og:url"]', { element: (t) => t.setAttribute('content', url.href) })
    .on('meta[name="description"], meta[property="og:description"]', { element: (t) => t.setAttribute('content', text) }).transform(page), headers = new Headers(made.headers);
  headers.delete('etag');
  headers.set('cache-control', 'no-cache');
  if (!e.listed) headers.set('x-robots-tag', 'noindex'); // somebody may put the link where search engines find it, and they make lists as well
  return new Response(made.body, { status: 200, headers });
}

export default {
  async scheduled(_event: unknown, env: Env) {
    const registry = register(env), { ids, retry } = await registry.due();
    for (const id of ids) {
      try { if (await house(env, id).archive()) await registry.archived(id, retry); }
      catch (e) { console.error('Cannot archive world', id, e); }
    }
  },
  async fetch(r: Request, env: Env): Promise<Response> {
    const url = new URL(r.url), [, first, ...rest] = url.pathname.split('/');
    try {
      if (first === 'api') return await api(r, env, rest);
      if (first === 'play' && rest[0] === 'lan') {
        // what the game asks for whoever sent it, see Lan in net/wire.ts
        const { servers } = await listing(env, {}, 40);
        return json({ home: '/', servers: servers.map((e) => ({ id: e.id, name: e.name, host: `${url.host}/s/${e.id}`, port: 0, players: e.players, max: e.most, mode: e.mode, locked: e.locked, dialect: '' })) } satisfies Lan);
      }
      if (first === 's') {
        const [id = '', what] = rest;
        if (what === 'lan') return json({ servers: [] }, 200, OPEN); // whoever knocks only wants to know whether anybody answers
        if (what === 'play' || what === 'voice') {
          if (r.headers.get('upgrade')?.toLowerCase() !== 'websocket') return trouble('Only the game talks to this address', 426);
          if (!isAddress(id)) return refused(NONE);
          // voices are counted on their own, or somebody who talks could not come back into the game so easily
          return (await env.KNOCKS.limit({ key: what === 'play' ? from(r) : `voice ${from(r)}` })).success ? await house(env, id).fetch(r) : refused(BUSY);
        }
        if (what === undefined || what === '') return await invitation(env, url, id);
      }
      return await handOut(env.ASSETS, r);
    } catch (e) { console.error(e); return trouble('Something went wrong here. Try again in a moment', 500); }
  },
};
