import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Room } from '../src/game/launch.ts';
import type { Server } from '../src/headset/lobby.ts';

const QUEST = 'Mozilla/5.0 (X11; Linux x86_64; Quest 3) AppleWebKit/537.36 (KHTML, like Gecko) OculusBrowser/158.0 Chrome/158.0 VR Safari/537.36', DESK = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0 Safari/537.36';

/** What stands behind the door, see gateway.test.ts. */
const head = { entered: [] as unknown[], on: false, why: null as string | null };
vi.mock('../src/headset/headset.ts', () => ({
  Headset: class {
    get on() { return head.on; }
    get busy() { return head.on; }
    prepare(step: (k: number) => void) { step(0.5); return Promise.resolve(); }
    enter(offered?: unknown) { head.entered.push(offered); head.on = !head.why; return Promise.resolve(head.why); }
  },
}));

let kept: Map<string, string>;
/** Opens the page in such a browser, at such an address. What it keeps for as long as its tab is open stays. */
async function open(userAgent: string, search: string, xr = true) {
  vi.stubGlobal('navigator', { userAgent, ...(xr ? { xr: new EventTarget() } : {}) });
  vi.stubGlobal('location', { href: `https://tussock.example/play/${search}`, host: 'tussock.example', pathname: '/play/', search, protocol: 'https:' });
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } });
  vi.stubGlobal('isSecureContext', true);
  vi.resetModules();
  return import('../src/game/launch.ts');
}
beforeEach(() => { kept = new Map(); head.entered = []; head.on = false; head.why = null; });

describe('the app of the headset', () => {
  it('is one when its address says so, and stays one on the pages after that', async () => {
    expect((await open(QUEST, '?app')).isApp()).toBe(true);
    const { isApp, launch } = await open(QUEST, '');
    expect(isApp()).toBe(true);
    expect(launch.app).toBe(true);
  });
  it('is none in a browser, wherever that runs, and none without VR', async () => {
    expect((await open(QUEST, '')).isApp()).toBe(false);
    expect((await open(DESK, '?app')).isApp()).toBe(false);
    expect((await open(QUEST, '?app', false)).isApp()).toBe(false);
  });
  it('leads everybody back to its room, and the browser to the page with all servers', async () => {
    const t = { host: 'tussock.example/s/fern', name: 'Fern', password: '', home: '/' }, app = await open(QUEST, '?app');
    app.isApp();
    expect(app.homeOf(t)).toBe('/play/?app');
    kept.clear();
    const page = await open(QUEST, '');
    page.isApp();
    expect(page.homeOf(t)).toBe('/s/fern');
    expect(page.homeOf({ ...t, home: undefined })).toBe(undefined);
  });
  it('hands the headset over to the world as soon as that is ready, and tells how far it is', async () => {
    const { launch, RAISED } = await open(QUEST, '?app'), told: number[] = [], worn = {} as XRSession;
    launch.room = { tell: (k) => told.push(k), hand: () => worn, fail: () => {} } as Partial<Room> as Room;
    const { Door } = await import('../src/game/door.ts'), door = new Door({ ui: { say: () => {} } } as unknown as ConstructorParameters<typeof Door>[0]);
    await door.look();
    expect(told).toEqual([RAISED + (1 - RAISED) / 2]);
    expect(head.entered).toEqual([worn]);
    expect(launch.room).toBe(null);
    expect(door.on).toBe(true);
  });
  it('leaves the page alone if they have taken it off meanwhile', async () => {
    const { launch } = await open(QUEST, '?app');
    launch.room = { tell: () => {}, hand: () => null, fail: () => {} } as Partial<Room> as Room;
    const { Door } = await import('../src/game/door.ts'), door = new Door({ ui: { say: () => {} } } as unknown as ConstructorParameters<typeof Door>[0]);
    await door.look();
    expect(head.entered).toEqual([]);
    expect(door.state).toBe('open');
  });
});

describe('the board in its room', () => {
  it('offers the servers one can go to right away', async () => {
    await open(QUEST, '?app');
    const { open: free, about, laid } = await import('../src/headset/lobby.ts'), s = (name: string, players: number, locked = false) => ({ name, players, max: 8, mode: 'survival', locked }) as Server;
    expect(free([s('a', 2), s('full', 8), s('secret', 0, true), s('b', 0)]).map((s) => s.name)).toEqual(['a', 'b']);
    expect(about(s('a', 2))).toBe('Survival, 2 of 8 here');
    expect(about(s('b', 0))).toBe('Survival, nobody here right now');
    const rows = laid([{ text: 'one', kind: 'main' }, { text: 'two', kind: 'head' }, { text: 'three' }], 100);
    expect(rows[0]!.y).toBe(100);
    for (let i = 1; i < rows.length; i++) expect(rows[i]!.y).toBeGreaterThan(rows[i - 1]!.y + rows[i - 1]!.h);
  });
});

describe('what the app keeps for when there is no network', () => {
  const ROOT = 'https://tussock.example/play/';
  /** A browser with an empty box, and a site that hands out whatever is in `site`. */
  function browser(site: Map<string, string>) {
    const on = new Map<string, (e: unknown) => void>(), box = new Map<string, Response>(), asked: string[] = [], state = { online: true };
    const cache = { match: (k: string) => Promise.resolve(box.get(k)?.clone()), put: (k: string, r: Response) => { box.set(k, r); return Promise.resolve(); }, delete: (k: { url: string }) => Promise.resolve(box.delete(k.url)), keys: () => Promise.resolve([...box.keys()].map((url) => ({ url }))) };
    runInNewContext(readFileSync('public/sw.js', 'utf8'), {
      location: { href: `${ROOT}sw.js`, origin: 'https://tussock.example' }, URL, Promise, caches: { open: () => Promise.resolve(cache) }, skipWaiting: () => {}, clients: { claim: () => {} },
      addEventListener: (k: string, f: (e: unknown) => void) => on.set(k, f),
      fetch: (r: { url: string }) => { asked.push(r.url); if (!state.online) return Promise.reject(new TypeError('no network')); const t = site.get(r.url), a = new Response(t ?? '', { status: t === undefined ? 404 : 200 }); Object.defineProperty(a, 'type', { value: 'basic' }); const { clone } = a; a.clone = () => { const c = clone.call(a); Object.defineProperty(c, 'type', { value: 'basic' }); return c; }; return Promise.resolve(a); },
    });
    /** What a page gets that asks for this. Null: the browser fetches it by itself. */
    const get = async (path: string, more: object = {}) => {
      let answer: Promise<Response> | null = null;
      const later: Promise<unknown>[] = [];
      on.get('fetch')!({ request: { url: ROOT + path, method: 'GET', mode: 'cors', headers: new Headers(), ...more }, respondWith: (p: Promise<Response>) => { answer = p; }, waitUntil: (p: Promise<unknown>) => later.push(p) });
      const text = answer && await (answer as Promise<Response>).then((r) => r.text(), () => 'nothing');
      await Promise.all(later);
      return text;
    };
    return { get, box, asked, state };
  }
  const page = { mode: 'navigate' };
  it('begins without a network once it has been there', async () => {
    const { get, state } = browser(new Map([[`${ROOT}?app`, 'page 1'], [`${ROOT}assets/a.js`, 'a'], [`${ROOT}textures/x.webp`, 'x']]));
    for (const [p, more] of [['?app', page], ['assets/a.js'], ['textures/x.webp']] as const) await get(p, more);
    state.online = false;
    expect(await get('?app', page)).toBe('page 1');
    expect(await get('', page)).toBe('page 1');
    expect(await get('assets/a.js')).toBe('a');
    expect(await get('textures/x.webp')).toBe('x');
    expect(await get('textures/y.webp')).toBe('nothing');
  });
  it('asks for the page every time, so that nobody plays an old one, and clears away its files', async () => {
    const site = new Map([[`${ROOT}?app`, 'page 1'], [`${ROOT}assets/a.js`, 'a'], [`${ROOT}textures/x.webp`, 'x']]), { get, box, asked } = browser(site);
    await get('?app', page); await get('assets/a.js'); await get('textures/x.webp'); await get('assets/a.js');
    expect(asked.filter((u) => u.endsWith('a.js')).length).toBe(1);
    await get('?app', page);
    expect(box.has(`${ROOT}assets/a.js`)).toBe(true);
    site.set(`${ROOT}?app`, 'page 2');
    expect(await get('?app', page)).toBe('page 2');
    expect(box.has(`${ROOT}assets/a.js`)).toBe(false);
    expect(box.has(`${ROOT}textures/x.webp`)).toBe(true);
  });
  it('keeps its hands off everything else', async () => {
    const { get, box } = browser(new Map([[`${ROOT}lan`, '{}']]));
    expect(await get('lan')).toBe(null);
    expect(await get('x', { method: 'POST' })).toBe(null);
    expect(await get('../api/servers')).toBe(null);
    expect(await get('missing.js')).toBe('');
    expect(box.size).toBe(0);
  });
});
