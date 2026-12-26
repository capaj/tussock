import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Door } from '../src/game/door.ts';

const QUEST = 'Mozilla/5.0 (X11; Linux x86_64; Quest 3) AppleWebKit/537.36 (KHTML, like Gecko) OculusBrowser/158.0 Chrome/158.0 VR Safari/537.36', DESK = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0 Safari/537.36';

/** What stands behind the door. What it answers when somebody wants to put it on is in `why`. */
const head = { made: 0, prepared: 0, on: false, busy: false, why: null as string | null, entered: [] as unknown[], changed: () => {}, here: false };
vi.mock('../src/headset/headset.ts', () => ({
  ASKS: { requiredFeatures: ['local-floor'] },
  Headset: class {
    constructor(o: { here: boolean; changed: () => void }) { head.made++; head.here = o.here; head.changed = o.changed; }
    get on() { return head.on; }
    get busy() { return head.busy; }
    prepare(step: (k: number) => void) { head.prepared++; step(0.5); return Promise.resolve(); }
    enter(offered?: unknown) { head.entered.push(offered); if (!head.why) { head.on = head.busy = true; head.changed(); } return Promise.resolve(head.why); }
    leave() { head.on = head.busy = false; head.changed(); return Promise.resolve(); }
  },
}));

/** What a browser has for headsets. */
class Xr extends EventTarget {
  asked = 0;
  has: boolean;
  offers: { ok: (s: unknown) => void; no: () => void }[] = [];
  constructor(has: boolean) { super(); this.has = has; }
  isSessionSupported() { this.asked++; return Promise.resolve(this.has); }
  offerSession = () => new Promise((ok, no) => { this.offers.push({ ok, no: () => no(new Error('gone')) }); });
}

let said: string[], lan: unknown;
/** Opens the page in such a browser. */
async function page(userAgent: string, xr: Xr | null, safe = true) {
  vi.stubGlobal('navigator', { userAgent, ...(xr ? { xr } : {}) });
  vi.stubGlobal('isSecureContext', safe);
  vi.stubGlobal('location', { href: `${safe ? 'https' : 'http'}://192.168.1.20:4270/` });
  vi.stubGlobal('fetch', () => Promise.resolve({ ok: true, json: () => Promise.resolve(lan) }));
  vi.resetModules();
  const { Door } = await import('../src/game/door.ts');
  return new Door({ ui: { say: (t: string) => said.push(t) } } as unknown as ConstructorParameters<typeof Door>[0]);
}
/** Everything that is about to happen has happened. */
const settled = () => new Promise((ok) => setTimeout(ok, 20));
/** Writes down what whoever looks at the button gets to see. */
function watch(door: Door) { const seen: string[] = []; door.onChange = () => { const s = door.state === 'warm' ? `warm ${door.share}` : door.state; if (seen.at(-1) !== s) seen.push(s); }; return seen; }

beforeEach(() => { said = []; lan = { servers: [] }; Object.assign(head, { made: 0, prepared: 0, on: false, busy: false, why: null, entered: [], here: false }); });
afterEach(() => { vi.unstubAllGlobals(); });

describe('the way into the world with a headset on', () => {
  it('stays shut and says nothing where there is no headset, and loads nothing for it', async () => {
    for (const xr of [null, new Xr(false)]) {
      const door = await page(DESK, xr);
      await door.look();
      expect([door.state, door.no, door.here, door.on, door.busy, head.made]).toEqual(['shut', null, false, false, false, 0]);
    }
  });
  it('opens on a computer as soon as a headset is plugged in', async () => {
    const xr = new Xr(false), door = await page(DESK, xr);
    await door.look();
    expect(door.state).toBe('shut');
    xr.has = true;
    xr.dispatchEvent(new Event('devicechange'));
    await settled();
    expect([door.state, head.made, head.prepared, head.here]).toEqual(['open', 1, 0, false]); // there is no hurry on a computer: it prepares everything while it is being put on
    xr.dispatchEvent(new Event('devicechange'));
    await settled();
    expect([head.made, xr.asked]).toEqual([1, 2]);
  });
  it('prepares everything in the browser of a headset before anybody can press the button, even in the dark', async () => {
    const xr = new Xr(false), door = await page(QUEST, xr), seen = watch(door);
    await door.look();
    expect(seen).toEqual(['warm 0', 'warm 0.5', 'open']);
    expect([door.no, door.here, head.here, head.prepared, xr.asked]).toEqual([null, true, true, 1, 0]);
    await door.enter();
    expect([door.state, door.on, door.busy, said]).toEqual(['on', true, true, []]);
    await door.enter(); // a second click while it is on
    expect(head.entered.length).toBe(1);
    await door.leave();
    expect([door.state, door.on]).toEqual(['open', false]);
  });
  it('says why it did not work, and lets them try again', async () => {
    const door = await page(QUEST, new Xr(true));
    await door.look();
    head.why = 'The browser does not find a headset. Is it awake?';
    await door.enter();
    expect([door.state, said]).toEqual(['open', [head.why]]);
    head.why = null;
    await door.enter();
    expect(door.state).toBe('on');
  });
  it('goes through the button of the browser as well, and offers itself there again afterwards', async () => {
    const xr = new Xr(true), door = await page(QUEST, xr), session = { of: 'the browser' };
    await door.look();
    await settled();
    expect(xr.offers.length).toBe(1);
    xr.offers[0]!.ok(session);
    await settled();
    expect([door.state, head.entered]).toEqual(['on', [session]]);
    await door.leave();
    await settled();
    expect(xr.offers.length).toBe(2);
    xr.offers[1]!.no(); // somebody has pressed ours instead
    await settled();
    expect([door.state, said]).toEqual(['open', []]);
  });
  it('leads straight back in for somebody who was in VR on the page before', async () => {
    const xr = new Xr(true), door = await page(QUEST, xr);
    xr.dispatchEvent(new Event('sessiongranted'));
    await door.look();
    expect([door.state, head.entered.length]).toEqual(['on', 1]);
    await door.leave();
    expect(door.state).toBe('open');
  });
  it('tells whoever came without https where there is VR', async () => {
    const door = await page(QUEST, null, false);
    await settled();
    expect(door.no).toMatch(/https.*tussock\.capaj\.workers\.dev/);
    expect([door.state, door.aside]).toEqual(['shut', false]);
    await door.look();
    expect([door.state, head.made]).toEqual(['shut', 0]);
    expect((await page(QUEST, null)).no).toMatch(/update/); // with https it can only be the browser itself
  });
  it('leads to the safe address of a server that has one', async () => {
    lan = { servers: [], safe: true };
    const door = await page(QUEST, null, false);
    let told = 0;
    door.onChange = () => { told++; };
    await settled();
    expect([door.aside, told]).toEqual([true, 1]);
    expect(door.no).toMatch(/Advanced, then Proceed/);
    const desk = await page(DESK, null, false); // nobody at a desk wonders about VR
    await settled();
    expect([desk.aside, desk.no]).toEqual([false, null]);
  });
});
