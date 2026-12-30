import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Entry } from '../src/cloud/api.ts';
import { El, openPage, page } from './page.ts';

/** What the page has asked the servers for: how, where, and with what. */
let asked: { method: string; path: string; body: Record<string, unknown> }[] = [];
const ID = 'amberstead-abcdefghijk', KEY = 'the key of its owner';

class Dialog extends El { showModal() {} close() { if (this.isConnected) { this.meet('close'); this.remove(); } } }
class Canvas extends El { getContext() { return { createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData: () => {} }; } }

beforeEach(() => {
  asked = [];
  const { createElement } = openPage();
  vi.stubGlobal('document', { ...page, body: page.body, documentElement: page.documentElement, createElement: (tag: string) => (tag === 'dialog' ? new Dialog(tag) : tag === 'canvas' ? new Canvas(tag) : createElement(tag)) });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('location', { origin: 'https://tussock', host: 'tussock' });
  vi.stubGlobal('fetch', async (path: string, { method, body }: { method: string; body?: string }) => {
    asked.push({ method, path, body: JSON.parse(body ?? '{}') as Record<string, unknown> });
    return { status: 200, json: async () => (method === 'POST' ? { id: ID, key: KEY } : method === 'PATCH' ? { ...place, ...JSON.parse(body!) as object } : { online: [], banned: [] }) };
  });
});
afterEach(() => { vi.unstubAllGlobals(); });

const place: Entry = { id: ID, name: 'Amberstead', mode: 'survival', peaceful: false, duel: false, locked: false, most: 8, listed: true, voice: true, players: 0, clock: 0, days: 0, made: 1, seen: 1, played: 0, place: '' };
const sheets = () => import('../src/site/sheets.ts');
const sheet = () => page.body.querySelectorAll('dialog').at(-1)!;
const press = (name: string) => sheet().querySelectorAll('button').find((b) => b.textContent === name)!.click();
const means = () => sheet().querySelector('.means')!.textContent;
const secret = () => sheet().querySelectorAll('input').find((i) => i.type === 'password')!;
const send = async () => { sheet().querySelector('form')!.meet('submit'); await vi.waitFor(() => expect(asked.some((a) => a.method !== 'GET')).toBe(true)); await new Promise((ok) => setTimeout(ok, 0)); };

describe('a hidden server', () => {
  it('is public unless somebody asks for more, and says what either means', async () => {
    (await sheets()).create(() => {});
    expect(means()).toContain('Everybody may find it');
    press('Hidden');
    expect([means(), secret().placeholder]).toEqual([expect.stringContaining('Only its link'), expect.stringContaining('the link is enough')]);
    press('Public');
    expect([means(), secret().placeholder]).toEqual([expect.stringContaining('Everybody may find it'), expect.stringContaining('everybody may come in')]);
    await send();
    expect(asked.at(-1)).toMatchObject({ method: 'POST', path: '/api/servers', body: { listed: true } });
    expect(sheet().textContent).not.toContain('hidden');
  });
  it('is hidden from the very first moment, and its owner gets the only way in', async () => {
    (await sheets()).create(() => {});
    press('Hidden');
    await send();
    expect(asked.at(-1)).toMatchObject({ method: 'POST', body: { listed: false } });
    expect(sheet().textContent).toContain('Your server is hidden');
    expect(sheet().querySelectorAll('input').map((i) => i.value)).toContain(`https://tussock/s/${ID}`);
  });
  it('can be made of a public one later, and the other way round', async () => {
    const { manage } = await sheets(), m = { id: ID, name: place.name, key: KEY };
    let now: Entry | null = null;
    manage(place, m, (e) => { now = e; });
    press('Hidden');
    expect(means()).toContain('old links still work'); // it was in the list, so who knows
    await send();
    expect(asked.at(-1)).toMatchObject({ method: 'PATCH', path: `/api/servers/${ID}`, body: { listed: false } });
    expect(now).toMatchObject({ listed: false });
    asked = [];
    manage(now!, m, (e) => { now = e; });
    expect(means()).toContain('Only its link');
    press('Public');
    await send();
    expect(asked.at(-1)!.body).toEqual({ listed: true });
  });
  it('sends what the fields say now, and not what they said when it did not work', async () => {
    const { manage } = await sheets();
    manage(place, { id: ID, name: place.name, key: KEY }, () => {});
    const works = fetch;
    vi.stubGlobal('fetch', async () => ({ status: 429, json: async () => ({ error: 'That was a little too often' }) }));
    press('Hidden');
    secret().value = 'heather';
    sheet().querySelector('form')!.meet('submit');
    await vi.waitFor(() => expect(sheet().textContent).toContain('too often'));
    vi.stubGlobal('fetch', works);
    secret().value = '';
    await send();
    expect(asked.at(-1)!.body).toEqual({ listed: false });
  });
  it('says about the password what is true: with one it stays, and without one the link is enough', async () => {
    const { manage } = await sheets(), m = { id: ID, name: place.name, key: KEY };
    manage({ ...place, locked: true, listed: false }, m, () => {});
    press('Public'); press('Hidden');
    expect(secret().placeholder).toBe('Stays as it is');
    press('Remove');
    expect(secret().placeholder).toContain('the link is enough');
    press('Public');
    expect(secret().placeholder).toContain('everybody may come in');
    await send();
    expect(asked.at(-1)!.body).toEqual({ listed: true, password: '' });
  });
});
