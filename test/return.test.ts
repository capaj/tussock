import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { get } from 'node:https';
import { connect, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { WebSocket as Line, WebSocketServer } from 'ws';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { stranger } from '../src/entity/look.ts';
import { abroad, address, book, doorOf, lineTo, move, over, start, tear, ticket, type Ticket } from '../src/net/join.ts';
import { forget, keep, keyTo, mine } from '../src/net/keys.ts';
import { Link, Refusal } from '../src/net/link.ts';
import { DIALECT, type FromServer } from '../src/net/wire.ts';
import { Bans } from '../src/server/bans.ts';
import { hire } from '../src/server/hire.ts';
import { Realm } from '../src/server/realm.ts';
import { seal } from '../src/server/seal.ts';
import { Door, ageOf, siteOf } from '../src/server/web.ts';
import { WorkerPool } from '../src/world/pool.ts';

const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, String(v)); }, removeItem: (k: string) => { m.delete(k); } }; };
/** A page at an address; `went` collects where it is sent, `shows` what is left in the address bar. */
function page(address: string) {
  const u = new URL(address), went: string[] = [], bar = { shows: u.pathname + u.search + u.hash };
  vi.stubGlobal('location', { protocol: u.protocol, host: u.host, hash: u.hash, search: u.search, pathname: u.pathname, href: address, replace: (to: string) => { went.push(to); } });
  vi.stubGlobal('history', { replaceState: (_: unknown, __: string, to: string) => { bar.shows = to; } });
  return { went, bar, q: u.searchParams };
}
const fern: Ticket = { host: '192.168.1.20:4270', name: 'Fern', password: '' };

describe('the way back into a game', () => {
  beforeEach(() => { vi.stubGlobal('sessionStorage', store()); vi.stubGlobal('localStorage', store()); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('stays open until the player leaves, however often the page starts over', () => {
    const { q } = page('http://192.168.1.20:4270/');
    expect(ticket(q)).toBeNull();
    book({ ...fern, back: true, tries: 1 });
    for (let i = 0; i < 3; i++) expect(ticket(q)).toMatchObject({ ...fern, back: true, tries: 1 });
    tear();
    expect(ticket(q)).toBeNull();
    sessionStorage.setItem('tussock.join', '{half');
    expect(ticket(q)).toBeNull();
  });
  it('leads over the page of the server itself, with everything the player had typed', () => {
    const t: Ticket = { host: 'box:4270', name: 'Bär & Co', password: 'über #1 &key=?+ %20', back: true, tries: 2, built: 1234 }, to = over(t);
    // nothing secret in the part that browsers send along
    expect(to.split('#')[0]).toBe('http://box:4270/?join=box%3A4270&name=B%C3%A4r+%26+Co');
    const there = page(to);
    expect(ticket(there.q)).toEqual(t);
    expect(there.bar.shows).toBe('/'); // copied by somebody else, the address must not turn them into this player
  });
  it('believes nobody who sends players to a third place', () => {
    const there = page('http://box:4270/?join=elsewhere:1&name=Fern#over&key=secret');
    expect(ticket(there.q)).toMatchObject({ host: 'box:4270', name: 'Fern', password: 'secret', back: false, tries: 0 });
  });
  it('is the address, if that names a server', () => {
    book(fern);
    expect(ticket(page('http://localhost:5173/?join=box:4270&name=Moss').q)).toEqual({ host: 'box:4270', name: 'Moss', password: '' });
    expect(ticket(page('http://localhost:5173/').q)).toEqual(fern);
  });
  it('starts the same page over if it is the right one, and otherwise goes to the one that is', () => {
    const here = page('http://192.168.1.20:4270/?x=1');
    move(fern);
    expect(here.went).toEqual(['/']);
    expect(ticket(here.q)).toEqual(fern);
    const other = page('http://192.168.1.99:4270/');
    move(fern);
    expect(other.went).toEqual([over(fern)]);
    expect(ticket(other.q)).toBeNull(); // whoever comes back to this page later has not asked for anything
    start(fern);
    expect(other.went.at(-1)).toBe('/');
    expect(ticket(other.q)).toEqual(fern);
    const plain = page('http://box/'); // port 80 does not show in addresses
    move({ ...fern, host: 'box:80' });
    expect(plain.went).toEqual(['/']);
  });
});

describe('the page of a server at home that came over a safe line', () => {
  beforeEach(() => { vi.stubGlobal('sessionStorage', store()); vi.stubGlobal('localStorage', store()); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('goes on that way', () => {
    page('https://192.168.1.20:4270/');
    expect([lineTo(fern.host), lineTo(fern.host, 'voice'), doorOf(fern.host), abroad(fern.host)]).toEqual(['wss://192.168.1.20:4270/play', 'wss://192.168.1.20:4270/voice', 'https://192.168.1.20:4270/lan', false]);
    expect(over({ ...fern, back: true }).split('/?')[0]).toBe('https://192.168.1.20:4270');
  });
  it('takes players to every other one over the page of that, because browsers allow it no other line', () => {
    const here = page('https://192.168.1.20:4270/'), box = { ...fern, host: 'box:4270' };
    expect([lineTo(box.host), abroad(box.host), abroad('example.com/s/moor-abc123')]).toEqual(['ws://box:4270/play', true, true]);
    move(box);
    expect(here.went[0]).toMatch(/^http:\/\/box:4270\/\?join=box%3A4270/);
  });
  it('is where the other one leads whoever wants to go on with a headset', () => {
    const here = page('http://192.168.1.20:4270/'), t: Ticket = { ...fern, password: 'über #1', back: true, tries: 1 }, to = over(t, true);
    expect(over(t).split('/?')[0]).toBe('http://192.168.1.20:4270');
    expect(to.split('/?')[0]).toBe('https://192.168.1.20:4270');
    expect(here.went).toEqual([]);
    const there = page(to);
    expect(ticket(there.q)).toMatchObject(t);
    expect(there.bar.shows).toBe('/');
  });
});

describe('the way to a public server', () => {
  const at = 'example.com/s/moor-abc123', moss: Ticket = { host: at, name: 'Moss', password: 'über #1' };
  beforeEach(() => { vi.stubGlobal('sessionStorage', store()); vi.stubGlobal('localStorage', store()); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('is the link somebody was sent, whatever else hangs on it', () => {
    for (const text of [at, `https://${at}`, ` https://${at}/ `, `https://${at}#owner=0123456789`, `https://${at}?from=mail`]) expect(address(text, 4270), text).toBe(at);
    expect(['box', 'http://192.168.1.20:5000/?join=x', 'two words', ''].map((t) => address(t, 4270))).toEqual(['box:4270', '192.168.1.20:5000', null, null]);
  });
  it('is a safe line, except on the computer of whoever tries it out', () => {
    expect([lineTo(at), doorOf(at)]).toEqual([`wss://${at}/play`, `https://${at}/lan`]);
    expect([lineTo('127.0.0.1:8799/s/moor'), doorOf('127.0.0.1:8799/s/moor')]).toEqual(['ws://127.0.0.1:8799/s/moor/play', 'http://127.0.0.1:8799/s/moor/lan']);
    expect([lineTo('box:4270'), lineTo('http://box:4270/?x=1'), doorOf('box:4270')]).toEqual(['ws://box:4270/play', 'ws://box:4270/play', 'http://box:4270/lan']);
  });
  it('leads over the page of its own site, and back to all the others', () => {
    const lan = page('http://192.168.1.20:4270/'), to = over(moss);
    expect([abroad(at), abroad('box:4270')]).toEqual([true, false]);
    move(moss);
    expect(lan.went).toEqual([to]);
    expect(to.split('#')[0]).toBe('https://example.com/play/?join=example.com%2Fs%2Fmoor-abc123&name=Moss');
    const there = page(to);
    expect(ticket(there.q)).toMatchObject({ ...moss, home: '/' });
    // it goes in there itself, but nowhere else: browsers allow such a page no other line
    expect([abroad(at), abroad('elsewhere.com/s/moor-abc123'), abroad('box:4270')]).toEqual([false, true, true]);
    move(moss);
    expect(there.went).toEqual(['/play/']);
    expect(ticket(page('https://example.com/play/?join=elsewhere.com/s/moor&name=Moss#over&key=secret').q)).toMatchObject({ host: 'example.com' });
  });
  it('opens a new tab when played inside another site\'s frame', () => {
    const inside = page('https://html-classic.itch.zone/html/123/index.html'), opened: unknown[][] = [];
    vi.stubGlobal('window', { self: {}, top: {}, open: (...a: unknown[]) => { opened.push(a); return {}; } });
    move(moss);
    expect(opened).toEqual([[over(moss), '_blank', 'noopener']]);
    expect(inside.went).toEqual([]);
    vi.stubGlobal('window', { self: {}, top: {}, open: () => null });
    move(moss);
    expect(inside.went).toEqual([over(moss)]);
  });
  it('shows the key of an owner to nobody but the site it is for', () => {
    page('https://example.com/play/');
    keep({ id: 'fell', name: 'Fell', key: 'k0' }); keep({ id: 'moor-abc123', name: 'Moor', key: 'k1' }); keep({ id: 'moor-abc123', name: 'Moorland', key: 'k1' });
    expect(mine().map((m) => m.name)).toEqual(['Moorland', 'Fell']);
    expect([at, 'example.com/s/unknown', 'elsewhere.com/s/moor-abc123', 'example.com', 'box:4270'].map(keyTo)).toEqual(['k1', '', '', '', '']);
    forget('moor-abc123');
    expect(keyTo(at)).toBe('');
    localStorage.setItem('tussock.servers', '{half');
    expect(mine()).toEqual([]);
  });
});

describe('the door of a server', () => {
  const BUILT = 1700000000000;
  let dir = '', pool: WorkerPool, realm: Realm, door: Door, at = '';
  const say = (hello: Record<string, unknown>) => new Promise<FromServer>((ok, bad) => {
    const ws = new WebSocket(`ws://${at}/play`);
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => ws.send(JSON.stringify(['hello', { dialect: DIALECT, name: 'Fern', password: 'moss', me: 'a', ...hello }]));
    ws.onmessage = (e) => { if (typeof e.data !== 'string') return; ok(JSON.parse(e.data as string) as FromServer); ws.close(); };
    ws.onerror = () => bad(new Error('no line'));
  });
  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'tussock-'));
    await mkdir(join(dir, 'assets'));
    await writeFile(join(dir, 'index.html'), `<meta name="built" content="${BUILT}"><script src="./assets/a-1.js"></script>`);
    await writeFile(join(dir, 'assets', 'a-1.js'), 'console.log(1)');
    await writeFile(join(dir, 'grass.bin'), 'green');
    await writeFile(join(dir, 'late.bin'), 'asked for late');
    pool = new WorkerPool(1, () => hire());
    realm = new Realm(pool, { name: 'Testing', seed: 7, mode: 'survival', peaceful: true, duel: true, most: 4 });
    const site = await siteOf(dir);
    door = new Door(realm, site, 'moss', () => ({ servers: [] }), await ageOf(site));
    await door.listen(0);
    at = `127.0.0.1:${(door.http.address() as AddressInfo).port}`;
  });
  afterAll(async () => { door.close(); pool.dispose(); await rm(dir, { recursive: true, force: true }); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('speaks to browsers over a safe line as well, at the same place', async () => {
    const own = seal(['127.0.0.1']), site = await siteOf(dir), two = new Door(realm, site, 'moss', () => ({ servers: [] }), BUILT, own);
    await two.listen(0);
    const { port } = two.http.address() as AddressInfo, there = `127.0.0.1:${port}`;
    const ask = (path: string) => new Promise<[number | undefined, string]>((ok, bad) => { get(`https://${there}${path}`, { ca: own.cert, agent: false }, (r) => { let text = ''; r.setEncoding('utf8').on('data', (d: string) => { text += d; }).on('end', () => ok([r.statusCode, text])); }).on('error', bad); });
    const [plain, safe, lan, grass] = await Promise.all([fetch(`http://${there}/grass.bin`).then((r) => r.text()), ask('/'), ask('/lan'), ask('/grass.bin')]);
    expect(plain).toBe('green');
    expect(safe).toEqual([200, expect.stringContaining(`content="${BUILT}"`)]);
    expect(grass).toEqual([200, 'green']);
    // only such a server says that it has one: whoever knocks at another with https gets no answer
    expect([JSON.parse(lan[1]), await (await fetch(`http://${at}/lan`)).json()]).toEqual([{ servers: [], safe: true }, { servers: [] }]);
    const hello = await new Promise<FromServer>((ok, bad) => {
      const ws = new Line(`wss://${there}/play`, { ca: own.cert });
      ws.on('open', () => ws.send(JSON.stringify(['hello', { dialect: DIALECT, name: 'Fern', password: 'moss', me: 'b' }])));
      ws.on('message', (d, binary) => { if (binary) return; ok(JSON.parse(String(d)) as FromServer); ws.close(); });
      ws.on('error', bad);
    });
    expect(hello[0]).toBe('welcome');
    // somebody who does not trust the certificate hangs up, and somebody else says nothing at all. That is nobody's end
    await expect(new Promise((ok, bad) => { get(`https://${there}/`, { agent: false }, ok).on('error', bad); })).rejects.toThrow(/self.signed/);
    const silent = connect(port, '127.0.0.1'); await new Promise((ok) => silent.once('connect', ok)); silent.destroy();
    // and nobody who hangs up politely is kept waiting for a goodbye, whether they have said something or not
    for (const word of ['', '\x16', '\x16\x03\x01']) { const s = connect(port, '127.0.0.1'); s.resume(); await new Promise((ok) => s.once('connect', ok)); s.end(word); await new Promise((ok) => s.once('close', ok)); }
    expect(await ask('/grass.bin')).toEqual([200, 'green']);
    two.close();
  });
  it('sends no file twice to a browser that still has it', async () => {
    const first = await fetch(`http://${at}/grass.bin`), tag = first.headers.get('etag')!;
    expect([first.status, await first.text(), first.headers.get('cache-control')]).toEqual([200, 'green', 'no-cache']);
    const again = await fetch(`http://${at}/grass.bin`, { headers: { 'if-none-match': tag } });
    expect([again.status, await again.text(), again.headers.get('etag')]).toEqual([304, '', tag]);
    expect((await fetch(`http://${at}/grass.bin`, { headers: { 'if-none-match': '"of old"' } })).status).toBe(200);
    expect((await fetch(`http://${at}/`)).headers.get('etag')).not.toBe(tag);
    expect((await fetch(`http://${at}/assets/a-1.js`)).headers.get('cache-control')).toMatch(/immutable/);
    const head = await fetch(`http://${at}/`, { method: 'HEAD' }); // the question a waiting page asks
    expect([head.status, await head.text()]).toEqual([200, '']);
  });
  it('goes on with the files it started with while the next version is built into the same folder', async () => {
    await rm(join(dir, 'late.bin'));
    await writeFile(join(dir, 'assets', 'a-1.js'), 'console.log(2)');
    const [late, js] = await Promise.all(['late.bin', 'assets/a-1.js'].map((f) => fetch(`http://${at}/${f}`)));
    expect([late!.status, await late!.text(), await js!.text()]).toEqual([200, 'asked for late', 'console.log(1)']);
  });
  it('sends pages of another version, and older ones of its own, to fetch the right one', async () => {
    expect(await say({ dialect: 'before' })).toEqual(['no', expect.stringMatching(/^This server runs another version/), 'version']);
    expect(await say({ built: BUILT - 1 })).toEqual(['no', expect.stringMatching(/newer version/), 'version']);
    expect(await say({ built: BUILT - 1, password: 'wrong' })).toHaveLength(3); // first the right page, then the rest
    expect(realm.guests.size).toBe(0);
  });
  it('lets in pages as new as its own or newer, and those that do not know how new they are', async () => {
    for (const built of [BUILT, BUILT + 1, 0, undefined, 'yesterday']) expect((await say({ built }))[0], String(built)).toBe('welcome');
  });
  it('says only once and for all why somebody else may not come in', async () => {
    expect(await say({ password: 'wrong' })).toEqual(['no', 'That is not the password']);
    expect(await say({ name: '#!' })).toHaveLength(2);
  });
  it('tells a player on the way in what to do about a refusal', async () => {
    vi.stubGlobal('document', { querySelector: () => ({ content: String(BUILT - 5) }) });
    const why = (host: string, password = 'moss') => Link.open(host, 'Fern', password, { look: stranger(0), since: 0 }, () => {}).then(() => 'in', (e: unknown) => { expect(e).toBeInstanceOf(Refusal); return (e as Refusal).kind; });
    expect(await why(at)).toBe('version');
    vi.stubGlobal('document', { querySelector: () => null });
    expect(await why(at, 'wrong')).toBe('no');
    expect(await why('127.0.0.1:1')).toBe('away');
    expect(await why('not an address')).toBe('no');
    // servers from before there was a third word, and one that stops while somebody is coming in
    const old = new WebSocketServer({ port: 0 }), stops = new WebSocketServer({ port: 0 }), port = (s: WebSocketServer) => (s.address() as AddressInfo).port;
    old.on('connection', (ws) => ws.on('message', () => ws.send(JSON.stringify(['no', 'This server runs another version of the game. Open its own address in the browser instead']))));
    stops.on('connection', (ws) => ws.on('message', () => ws.close(1001, 'The server has stopped')));
    expect(await why(`127.0.0.1:${port(old)}`)).toBe('version');
    expect(await why(`127.0.0.1:${port(stops)}`)).toBe('away');
    old.close(); stops.close();
  });
  it('lets the local owner kick, ban and pardon players, and keeps bans with the world', async () => {
    const b = new Bans();
    b.bar('Moss', ['browser-m', '192.168.1.9']);
    expect([b.has(['browser-m'], 'Other'), b.has(['x', '192.168.1.9'], 'Other'), b.has([], 'MOSS'), b.has(['x', '192.168.1.8'], 'Fern'), b.list()]).toEqual([true, true, true, false, ['Moss']]);
    const copy = new Bans();
    copy.restore(b.save());
    expect([copy.list(), copy.has(['browser-m']), copy.pardon('moss'), copy.list()]).toEqual([['Moss'], true, true, []]);
    copy.restore([null, [5, []], ['  ', ['x']], ['Ash', ['m1', 7]]] as unknown);
    expect([copy.list(), copy.has(['m1'])]).toEqual([['Ash'], true]);

    const open = (name: string, me: string, headers: Record<string, string> = {}) => new Promise<{ ws: Line; heard: FromServer[]; closed: Promise<[number, string]> }>((ok, bad) => {
      const ws = new Line(`ws://${at}/play`, { headers }), heard: FromServer[] = [];
      let done!: (v: [number, string]) => void;
      const closed = new Promise<[number, string]>((r) => { done = r; });
      ws.on('close', (code, r) => done([code, r.toString()]));
      ws.on('open', () => ws.send(JSON.stringify(['hello', { dialect: DIALECT, name, password: 'moss', me }])));
      ws.on('message', (d, binary) => {
        if (binary) return;
        const m = JSON.parse(String(d)) as FromServer;
        heard.push(m);
        if (m[0] === 'welcome' || m[0] === 'no') ok({ ws, heard, closed });
      });
      ws.on('error', bad);
    });
    const host = await open('Heron', 'host-browser'), guest = await open('Moss', 'guest-browser', { 'x-forwarded-for': '192.168.1.25' });
    expect([host.heard[0]![0], (host.heard[0] as Extract<FromServer, ['welcome', unknown]>)[1]]).toEqual(['welcome', expect.objectContaining({ owner: true, barred: [] })]);
    const gw = (guest.heard[0] as Extract<FromServer, ['welcome', unknown]>)[1];
    expect(gw.owner).toBeUndefined();
    // a remote guest cannot kick or ban
    guest.ws.send(JSON.stringify(['ban', (host.heard[0] as Extract<FromServer, ['welcome', unknown]>)[1].id]));
    guest.ws.send(JSON.stringify(['kick', (host.heard[0] as Extract<FromServer, ['welcome', unknown]>)[1].id]));
    await new Promise((r) => setTimeout(r, 40));
    expect(host.ws.readyState).toBe(Line.OPEN);
    // the local owner kicks and then bans the guest
    host.ws.send(JSON.stringify(['kick', gw.id]));
    expect(await guest.closed).toEqual([4000, expect.stringContaining('sent you away')]);
    const back = await open('Moss', 'guest-browser', { 'x-forwarded-for': '192.168.1.25' });
    expect(back.heard[0]![0]).toBe('welcome');
    host.ws.send(JSON.stringify(['ban', (back.heard[0] as Extract<FromServer, ['welcome', unknown]>)[1].id]));
    expect(await back.closed).toEqual([4000, expect.stringContaining('does not let you in')]);
    await new Promise((r) => setTimeout(r, 30));
    expect(host.heard.filter((m) => m[0] === 'barred').at(-1)).toEqual(['barred', ['Moss']]);
    // banned guest cannot come back with another name in the same browser or the same name in another browser
    const refused1 = await open('Mole', 'guest-browser', { 'x-forwarded-for': '192.168.1.25' });
    const refused2 = await open('Moss', 'other-browser', { 'x-forwarded-for': '192.168.1.26' });
    expect([refused1.heard[0], refused2.heard[0]]).toEqual([['no', expect.stringContaining('does not let you in')], ['no', expect.stringContaining('does not let you in')]]);
    // bans survive world save and restore
    const saved = JSON.parse(JSON.stringify(realm.save())), fresh = new Realm(pool, { name: 'Testing', seed: 7, mode: 'survival', peaceful: true, duel: true, most: 4 });
    fresh.restore(saved);
    expect(fresh.bans.list()).toEqual(['Moss']);
    // pardoning through the player list or terminal lets them back in
    host.ws.send(JSON.stringify(['pardon', 'Moss']));
    await new Promise((r) => setTimeout(r, 30));
    expect(host.heard.filter((m) => m[0] === 'barred').at(-1)).toEqual(['barred', []]);
    const allowed = await open('Moss', 'guest-browser', { 'x-forwarded-for': '192.168.1.25' });
    expect(allowed.heard[0]![0]).toBe('welcome');
    // terminal ban & pardon work too
    expect(door.ban('Moss').ok).toBe(true);
    expect(await allowed.closed).toEqual([4000, expect.stringContaining('does not let you in')]);
    expect(door.pardon('Moss').ok).toBe(true);
    host.ws.close();
    await host.closed;
  });
});
