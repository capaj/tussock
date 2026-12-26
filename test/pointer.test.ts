import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Page } from '../src/headset/page.ts';
import { Print } from '../src/headset/print.ts';
import type { Ui } from '../src/ui/ui.ts';
import { Canvas } from './canvas.ts';
import { El, Happening, openPage } from './page.ts';

describe('a hand is the mouse of the page', () => {
  let root: El, slot: El, other: El, sheet: Page, heard: string[];
  /** What the hand points at from now on. */
  const over = (e: El | null) => { vi.spyOn(Print.prototype, 'at').mockReturnValue(e as unknown as Element); sheet.point({ x: 100 + Math.random() * 500, y: 100 }); };
  beforeEach(() => {
    const page = openPage();
    vi.stubGlobal('document', Object.assign(Object.create(page) as object, { styleSheets: [], createElement: (tag: string) => (tag === 'canvas' ? new Canvas() : page.createElement(tag)) }));
    vi.stubGlobal('MutationObserver', class { observe() {} disconnect() {} takeRecords() { return []; } });
    for (const kind of ['MouseEvent', 'PointerEvent', 'WheelEvent', 'Event']) vi.stubGlobal(kind, Happening);
    vi.stubGlobal('HTMLSelectElement', class {});
    root = page.createElement('div'); slot = page.createElement('div'); other = page.createElement('div');
    page.body.append(root); root.append(slot, other);
    heard = [];
    for (const e of [slot, other]) for (const type of ['click', 'dblclick', 'auxclick']) e.addEventListener(type, (h) => heard.push(`${type}${(h as unknown as MouseEvent).shiftKey ? ' across' : ''}${e === other ? ' on the other' : ''}`));
    sheet = new Page({ root } as unknown as Ui);
    over(slot);
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('sends things across when the grip was held as the trigger went down, whatever is told when that comes up', () => {
    sheet.press('left', true, true); sheet.press('left', false, false);
    expect(heard).toEqual(['click across']);
  });
  it('does not when the grip is only closed afterwards, nor the next time', () => {
    sheet.press('left', true, false); sheet.press('left', false, true);
    over(other); sheet.press('left', true, true); sheet.press('left', false, false);
    over(slot); sheet.press('left', true, false); sheet.press('left', false, false);
    expect(heard).toEqual(['click', 'click across on the other', 'click']);
  });
  it('keeps going across until the last button has come up', () => {
    sheet.press('left', true, true); sheet.press('right', true, true); sheet.press('right', false, false); sheet.press('left', false, false);
    expect(heard).toEqual(['auxclick across', 'click across']);
  });
  it('clicks only on what the trigger went down on', () => {
    sheet.press('left', true, false); over(other); sheet.press('left', false, false);
    expect(heard).toEqual([]);
  });
  it('knows two quick clicks on the same thing', () => {
    for (let i = 0; i < 2; i++) { sheet.press('left', true, false); sheet.press('left', false, false); }
    expect(heard).toEqual(['click', 'click', 'dblclick']);
  });
});
