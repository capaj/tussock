import { describe, expect, it } from 'vitest';
import { between, few, struck, type Lies } from '../src/headset/print.ts';
import { met, needs, read, wanted, words } from '../src/headset/rules.ts';

const rule = (selectorText: string, cssText = 'color: red') => ({ selectorText, style: { cssText } });
const all = () => true;

describe('the rules a picture of the page needs', () => {
  it('knows what a selector asks for', () => {
    expect(needs('.panel .slot.big > .icon')).toEqual(['.panel', '.slot', '.big', '.icon']);
    expect(needs('#ui button')).toEqual(['#ui', 'button']);
    expect(needs('.vials .slot:nth-child(2)')).toEqual(['.vials', '.slot']);
    expect(needs('.choices[data-k="people"] .chips')).toEqual(['.choices', '.chips']);
    expect(needs('.icon.runed::after')).toEqual(['.icon', '.runed']);
    expect(needs('.one:not(.me, .shut) .go')).toEqual(['.one', '.go']);
    expect(needs('.gate:has(.sure) .one')).toEqual(['.gate', '.one']);
    expect(needs('.beside :is(.finds, .keeps)')).toEqual(['.beside', [['.finds'], ['.keeps']]]);
    expect(needs(':is(.mute, .cut) :is(.glyph, .mark) .not')).toEqual([[['.mute'], ['.cut']], [['.glyph'], ['.mark']], '.not']);
  });
  it('leaves out what only happens under a pointer', () => {
    expect(needs('.btn:hover')).toBeNull();
    expect(needs('#ui :focus-visible')).toBeNull();
    expect(needs('.figure:is(:hover, :focus-visible) span')).toBeNull();
    expect(needs('.one:is(:hover, .on) .go')).toEqual(['.one', [['.on']], '.go']);
    expect(needs('.ear:not(:hover)')).toEqual(['.ear']);
  });
  it('asks for all of it, or for one of several', () => {
    const n = needs('.a :is(.b .c, .d)')!;
    expect(met(n, new Set(['.a', '.d']))).toBe(true);
    expect(met(n, new Set(['.a', '.b']))).toBe(false);
    expect(met(n, new Set(['.a', '.b', '.c']))).toBe(true);
    expect(met(n, new Set(['.b', '.c', '.d']))).toBe(false);
  });
  it('finds the words of some markup', () => {
    expect([...words('<div class="panel sheet"><b>is < and class="no"</b><svg viewBox="0 0 1 1" class="glyph"/></div>')]).toEqual(['div', '.panel', '.sheet', 'b', '.no', 'svg', '.glyph']);
  });
  it('puts together the rules for a page', () => {
    const rules = read([rule('.panel, .tip', 'color: red; animation: 1s rise; background: url("data:image/svg+xml,a;b") 0px 0px'), rule('.lookup'), rule('.panel:hover'), rule('html.worn #ui'), rule('html.touch .panel')], all);
    expect(wanted(rules, words('<div class="panel">'))).toBe('.panel{color: red;background: url("data:image/svg+xml,a;b") 0px 0px}svg:where(:root).worn #ui{color: red}');
  });
  it('asks the screen only what a rule wants to know from it', () => {
    const rules = [{ conditionText: '(orientation: portrait)', cssRules: [rule('.a')] }, { conditionText: 'print', cssRules: [rule('.b')] }];
    expect(wanted(read(rules, (m) => m === 'print'), new Set(['.a', '.b']))).toBe('.b{color: red}');
  });
});

describe('what a hand points at', () => {
  type Seen = Lies['all'][number];
  const box = (el: string, x: number, y: number, w: number, h: number, more: Partial<Seen> = {}): Seen => ({ el: el as unknown as Element, x, y, w, h, solid: true, ...more });
  const panel = box('panel', 0, 0, 400, 300), title = box('title', 10, 10, 200, 30, { solid: false });
  /** Ten rows of 40 pixels, seen through a window that is 100 high and stands at 20, 50. */
  const rows = Array.from({ length: 10 }, (_, i) => box(`row ${i}`, 0, i * 40, 180, 36)), list = (top: number) => box('list', 20, 50, 200, 100, { flow: { top, all: rows } });

  it('is what lies on top', () => {
    const all = [panel, box('slot', 50, 60, 40, 40), box('veil', 60, 60, 340, 240)];
    expect(struck({ top: 0, all }, 55, 70)).toBe('slot');
    expect(struck({ top: 0, all }, 65, 70)).toBe('veil');
    expect(struck({ top: 0, all }, 5, 5)).toBe('panel');
    expect(struck({ top: 0, all }, 400, 5)).toBeNull();
  });
  it('is not what lets a pointer through', () => { expect(struck({ top: 0, all: [panel, title] }, 20, 20)).toBe('panel'); });
  it('is what a list has been scrolled to', () => {
    expect(struck({ top: 0, all: [panel, list(0)] }, 30, 55)).toBe('row 0');
    expect(struck({ top: 0, all: [panel, list(85)] }, 30, 55)).toBe('row 2');
  });
  it('is not what a list hides', () => {
    expect(struck({ top: 0, all: [panel, list(0)] }, 30, 160)).toBe('panel'); // row 2 would be there
    expect(struck({ top: 0, all: [panel, list(0)] }, 210, 60)).toBe('list'); // beside the rows
    expect(struck({ top: 0, all: [panel, list(0)] }, 30, 88)).toBe('list'); // between two of them
  });
});

describe('what a print takes the trouble of', () => {
  it('finds the part of a long list that is to be seen', () => {
    let asked = 0;
    const list = Array.from({ length: 1000 }, (_, i) => ({ i, hidden: i % 2 === 1, getBoundingClientRect: () => { asked++; return { top: Math.floor(i / 20) * 50 } as DOMRect; } })) as unknown as (HTMLElement & { i: number })[];
    const got = between(list, 500, 700) as typeof list;
    expect(got.filter((e) => e.i >= 200 && e.i < 280).length).toBe(40); // rows 10 to 13, without those that are hidden
    expect(got.every((e) => !e.hidden)).toBe(true);
    expect(got.length).toBeLessThan(60);
    expect(asked).toBeLessThan(30);
  });
  it('looks through a short one as it is', () => { const list = [{}, {}] as HTMLElement[]; expect(between(list, 0, 10)).toBe(list); });
  it('paints a place once', () => {
    const at = (x: number, y: number, w = 10, h = 10) => ({ x, y, w, h });
    expect(few([at(0, 0), at(0, 0), at(20, 0)])).toEqual([at(0, 0), at(20, 0)]);
    expect(few([at(5, 5, 2, 2), at(0, 0)])).toEqual([at(0, 0)]);
    expect(few(Array.from({ length: 12 }, (_, i) => at(i * 20, i)))).toEqual([at(0, 0, 230, 21)]);
  });
});
