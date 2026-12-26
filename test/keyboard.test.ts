import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KEYS, Keyboard, PAGES, empty, erase, keyAt, letter, put, step, stroke, written, type Field, type Key, type Page } from '../src/headset/keyboard.ts';
import { openCanvas, watch } from './canvas.ts';

/** Something that happens to a field. Node knows neither keys nor writing. */
class Happens { readonly type: string; readonly key?: string; readonly inputType?: string; constructor(type: string, more: object = {}) { this.type = type; Object.assign(this, more); } }
/** A field one can write into. `heard` is what has happened to it, and `wants` are keys that somebody there keeps for themselves. */
class Line {
  type = 'text'; value: string; maxLength: number; placeholder = ''; enterKeyHint = '';
  hidden = false; disabled = false; readOnly = false; isConnected = true;
  selectionStart: number; selectionEnd: number;
  heard: string[] = [];
  readonly wants = new Set<string>();
  /** Does the system tell the page when the field loses its attention? */
  watched = true;
  private readonly ears: (() => void)[] = [];
  constructor(value = '', maxLength = -1) { this.value = value; this.maxLength = maxLength; this.selectionStart = this.selectionEnd = value.length; }
  setRangeText(text: string, from: number, to: number) { this.value = this.value.slice(0, from) + text + this.value.slice(to); this.setSelectionRange(from + text.length, from + text.length); }
  setSelectionRange(a: number, b: number) { this.selectionStart = a; this.selectionEnd = b; }
  addEventListener(_: 'blur', hear: () => void) { this.ears.push(hear); }
  blur() { if (this.watched) this.dispatchEvent(new Happens('blur')); }
  dispatchEvent(e: Happens) { this.heard.push([e.type, e.key ?? e.inputType].filter(Boolean).join(' ')); if (e.type === 'blur') for (const f of this.ears.splice(0)) f(); return !this.wants.has(e.key ?? ''); }
  get field() { return this as unknown as Field; }
  /** The text with the caret in it, or with brackets around what is marked. */
  get shows() { const { value: v, selectionStart: a, selectionEnd: b } = this; return a === b ? `${v.slice(0, a)}|${v.slice(a)}` : `${v.slice(0, a)}[${v.slice(a, b)}]${v.slice(b)}`; }
}
const marked = (value: string, a: number, b = a, most = -1) => { const l = new Line(value, most); l.setSelectionRange(a, b); return l; };

beforeEach(() => { openCanvas(); vi.stubGlobal('HTMLInputElement', Line); for (const k of ['Event', 'InputEvent', 'KeyboardEvent', 'FocusEvent']) vi.stubGlobal(k, Happens); });
afterEach(() => { vi.unstubAllGlobals(); });

describe('writing into a field', () => {
  it('puts letters where the caret is, or in place of what is marked', () => {
    const l = marked('the mill', 4);
    expect([put(l.field, 'old '), l.shows]).toEqual([true, 'the old |mill']);
    const m = marked('the old mill', 4, 7);
    expect([put(m.field, 'n'), m.shows]).toEqual([true, 'the n| mill']);
    expect([...l.heard, ...m.heard]).toEqual(['input insertText', 'input insertText']);
  });
  it('writes no more than there is room for', () => {
    const l = marked('sixteen', 7, 7, 8);
    expect([put(l.field, 'ab'), l.shows]).toEqual([true, 'sixteena|']);
    expect([put(l.field, 'c'), l.shows, l.heard.length]).toEqual([false, 'sixteena|', 1]);
    l.setSelectionRange(0, 3); // what is marked makes room
    expect([put(l.field, 'nine'), l.shows]).toEqual([true, 'nin|teena']);
  });
  it('takes away one letter after the other, or what is marked, or all of it', () => {
    const l = marked('příliš 🐎!', 9);
    expect([erase(l.field), l.shows, erase(l.field), l.shows]).toEqual([true, 'příliš |!', true, 'příliš|!']); // the horse is two of them long
    l.setSelectionRange(1, 6);
    expect([erase(l.field), l.shows]).toEqual([true, 'p|!']);
    l.setSelectionRange(0, 0);
    expect([erase(l.field), l.shows, l.heard.length]).toEqual([false, '|p!', 3]);
    expect([empty(l.field), l.shows, empty(l.field), l.heard.length]).toEqual([true, '|', false, 4]);
  });
  it('moves the caret, and out of what is marked first', () => {
    const l = marked('abcd', 1, 3);
    expect([step(l.field, -1), l.shows, step(l.field, -1), l.shows, step(l.field, -1)]).toEqual([true, 'a|bcd', true, '|abcd', false]);
    l.setSelectionRange(1, 3);
    expect([step(l.field, 1), l.shows, step(l.field, 1), l.shows, step(l.field, 1), l.heard]).toEqual([true, 'abc|d', true, 'abcd|', false, []]);
  });
  it('knows who has other plans with a key', () => {
    const l = new Line('x');
    l.wants.add('Backspace');
    expect([stroke(l.field, 'Enter'), stroke(l.field, 'Backspace'), l.heard]).toEqual([true, false, ['keydown Enter', 'keyup Enter', 'keydown Backspace', 'keyup Backspace']]);
  });
  it('leaves alone what one cannot write into', () => {
    const l = new Line('x');
    expect(written(l as unknown as Element)).toBe(l);
    for (const [k, v] of Object.entries({ hidden: true, disabled: true, readOnly: true, isConnected: false, type: 'range' })) { const m = Object.assign(new Line('x'), { [k]: v }); expect(written(m as unknown as Element), k).toBeNull(); if (k !== 'type') expect([put(m.field, 'y'), erase(m.field), empty(m.field), m.value]).toEqual([false, false, false, 'x']); }
    expect([written(null), written({} as Element)]).toEqual([null, null]);
  });
});

describe('the keys', () => {
  const pages = Object.keys(PAGES) as Page[], lies = (k: Key, high = false, on = pages) => on.map((p) => letter(k, p, high));
  it('all have a place of their own', () => {
    for (const k of KEYS) expect(k.x >= 0 && k.y >= 100 && k.x + k.w <= 1200 && k.y + k.h <= 600, JSON.stringify(k)).toBe(true);
    for (const [i, a] of KEYS.entries()) for (const b of KEYS.slice(i + 1)) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, JSON.stringify([a, b])).toBe(true);
  });
  it('are large enough for a hand that points at them from 0.8 m away', () => { for (const k of KEYS) expect((Math.atan((Math.min(k.w, k.h) / 1200) * 0.8 / 2 / 0.8) * 360) / Math.PI).toBeGreaterThan(2.2); });
  it('are found under the hand, and the gaps belong to the nearest', () => {
    for (const k of KEYS) expect([keyAt(k.x + k.w / 2, k.y + k.h / 2), keyAt(k.x - 1, k.y + 1), keyAt(k.x + k.w + 1, k.y + k.h + 1)]).toEqual([k, k, k]);
    expect([keyAt(-20, 300), keyAt(600, 40)]).toEqual([null, null]);
  });
  it('write one sign each, on every page and with Shift', () => {
    for (const k of KEYS.filter((k) => !k.does)) for (const high of [false, true]) for (const c of lies(k, high)) expect([...c].length, `${JSON.stringify(k)} ${c}`).toBe(1);
    for (const k of KEYS.filter((k) => k.does)) expect(new Set(lies(k))).toEqual(new Set(['']));
    for (const p of pages) { const all = KEYS.filter((k) => !k.does && !k.always).map((k) => letter(k, p, false)); expect(new Set(all).size, p).toBe(all.length); }
  });
  it('have everything one may want to write', () => {
    const on = (l: Page[]) => new Set(KEYS.flatMap((k) => [...lies(k, false, l), ...lies(k, true, l)]));
    const all = on(pages), first = on(['letters']);
    for (let c = 32; c < 127; c++) expect(all, String.fromCharCode(c)).toContain(String.fromCharCode(c));
    for (const c of 'áčďéěíňóřšťúůýžäöüßàâçèêëîïôœùûñåæøìòãõąęćńśźżłőűșț') { expect(all).toContain(c); if (c !== 'ß') expect(all).toContain(c.toUpperCase()); }
    for (const c of "0123456789 .,:-!?'") expect(first, c).toContain(c); // an address, and a plain sentence, without turning a page
    for (const c of 'áčďéěíňóřšťúůýžqwertyuiopasdfghjklzxcvbnm .,') expect(on(['czech']), c).toContain(c); // Czech words as well
  });
});

describe('the keyboard', () => {
  const setup = (l = new Line()) => {
    const kb = new Keyboard(), look = watch(kb.panel), state = { now: 10 };
    const pass = (s: number) => { kb.update((state.now += s)); }, aim = (k: Key) => { kb.point({ x: k.x + k.w / 2, y: k.y + k.h / 2 }); };
    const find = (what: string) => KEYS.find((k) => k.does === what) ?? KEYS.find((k) => letter(k, 'letters', false) === what) ?? KEYS.find((k) => k.x === 0)!;
    const hold = (what: string, across = false) => { aim(find(what)); kb.press('left', true, across); }, let_ = () => { kb.press('left', false, false); };
    const tap = (...all: string[]) => { for (const k of all) { hold(k); let_(); pass(0.02); } };
    pass(0); kb.write(l.field); look();
    return { kb, l, look, state, pass, aim, find, hold, let: let_, tap };
  };

  it('comes and goes with the field, and begins with the letters', () => {
    const { kb, l, tap } = setup(), other = new Line();
    expect(kb.panel.shown).toBe(true);
    tap('signs', 'q'); kb.write(other.field); tap('q'); // it stays as it is on the way to the next line
    expect([l.value, other.value]).toEqual(['@', '@']);
    kb.write(null);
    expect(kb.panel.shown).toBe(false);
    tap('q'); // there is nothing to write into
    kb.write(l.field); tap('q');
    expect([kb.panel.shown, l.value, other.value]).toEqual([true, '@q', '@']);
    l.hidden = true; kb.update(20); // the line for talking hides when it is done
    expect(kb.panel.shown).toBe(false);
  });
  it('writes capital letters with Shift, once or until it is let go', () => {
    const { l, tap, hold } = setup();
    tap('shift', 'f', 'e', 'r', 'n', ' ', 'shift', 'shift', 'a', 'b', ' ', 'c', 'shift', 'd');
    hold('e', true); // as if the other hand held Shift
    expect(l.value).toBe('Fern AB CdE');
  });
  it('turns its pages, and back after a letter from far away', () => {
    const { l, tap } = setup();
    tap('accents', '2', '3', 'a', 'accents', 'q', 'q', 'signs', 'q', 'shift', 'q', 'q', 'signs', 'q');
    expect(l.value).toBe('ěšaîq@„@q');
  });
  it('goes on by itself while backspace is held, by the time it is told', () => {
    const { l, hold, let: let_, pass, aim, find } = setup(new Line('0123456789'));
    hold('back'); expect(l.value).toHaveLength(9);
    for (let i = 0; i < 40; i++) pass(0.01); expect(l.value).toHaveLength(9);
    for (let i = 0; i < 25; i++) pass(0.01); expect(l.value).toHaveLength(6); // after 0.45 s, and then every 0.07 s
    let_(); pass(1); expect(l.value).toHaveLength(6);
    hold('back'); aim(find('q')); pass(1); expect(l.value).toHaveLength(5); // the hand has slipped off
    aim(find('back')); pass(0.01); expect(l.value).toHaveLength(4); // and is back
    let_(); hold('q'); pass(1); pass(1); expect(l.value).toBe('0123q'); // letters come once
  });
  it('does not take away anything in the next line as well', () => {
    const { kb, hold, pass } = setup(new Line('ab')), above = new Line('the line above');
    hold('back'); kb.write(above.field); pass(1); pass(1);
    expect(above.value).toBe('the line above');
  });
  it('tells the page of Enter like a real one, and what became of the field when nobody wanted that key', () => {
    const { l, tap } = setup();
    tap('a'); l.heard = []; tap('enter', 'enter');
    expect(l.heard).toEqual(['keydown Enter', 'keyup Enter', 'change', 'keydown Enter', 'keyup Enter']);
    const m = setup(); m.l.wants.add('Enter').add('Backspace');
    m.tap('a'); m.l.heard = []; m.tap('enter', 'back');
    expect([m.l.value, m.l.heard]).toEqual(['a', ['keydown Enter', 'keyup Enter', 'keydown Backspace', 'keyup Backspace']]);
  });
  it('lets go of the field when it is closed, also where the system tells nobody', () => {
    for (const watched of [true, false]) {
      const { kb, l, tap } = setup();
      l.watched = watched;
      tap('a'); l.heard = []; tap('close');
      expect([kb.panel.shown, l.heard]).toEqual([false, ['change', 'blur']]);
    }
  });
  it('listens to one button only', () => {
    const { kb, l, aim, find, hold } = setup();
    aim(find('q')); kb.press('right', true, false); kb.press('middle', true, false);
    kb.point(null); kb.press('left', true, false);
    expect(l.value).toBe('');
    hold('q'); expect(l.value).toBe('q');
  });
  it('has a pointer for each hand, and neither of them lets go of what the other one holds', () => {
    const { kb, l, find, pass } = setup(new Line('0123456789')), on = (what: string, hand: 0 | 1) => { const k = find(what); kb.point({ x: k.x + 5, y: k.y + 5 }, hand); };
    on('back', 1); on('q', 0);
    expect([kb.panel.lit.x, kb.panel.also.x].map((x) => x - 1)).toEqual([find('q').x, find('back').x]);
    kb.press('left', true, false, 1); expect(l.value).toHaveLength(9);
    kb.press('left', true, false, 0); pass(0.5); kb.press('left', false, false, 0); pass(0.1);
    expect(l.value).toBe('01234567'); // the 9 goes, the q comes, and then the q and the 8 go
    kb.press('left', false, false, 1); pass(1); expect(l.value).toBe('01234567');
    kb.point(null, 1); expect([kb.panel.lit.z > 0, kb.panel.also.z]).toEqual([true, 0]);
  });
  it('lights up what the hand points at without being painted', () => {
    const { kb, look, aim, find } = setup(), k = find('q');
    aim(k);
    expect([kb.panel.lit.x >= k.x, kb.panel.lit.z > 0, look().n]).toEqual([true, true, 0]);
    kb.point(null);
    expect([kb.panel.lit.z, look().n]).toEqual([0, 0]);
  });
  it('is only painted when something has changed', () => {
    const { l, look, pass, tap } = setup();
    for (let i = 0; i < 50; i++) pass(0.02);
    expect(look().n).toBe(0);
    tap('q'); expect(look()).toEqual({ n: 1, text: 'q q' }); // the key, and the line above it all
    pass(0.2); expect(look()).toEqual({ n: 1, text: 'q' }); // it goes dark again
    l.value = 'quiet'; pass(0.02); expect(look().text).toBe('quiet'); // somebody else has written there
  });
  it('says how much room is left, what belongs there, and what Enter does', () => {
    const { l, look, pass, tap } = setup(new Line('the old', 16));
    expect(look().text).toBe('');
    l.enterKeyHint = 'next'; pass(0.02); expect(look().text).toBe('Next');
    tap('q'); expect(look().text).toBe('q 8 left the oldq');
    Object.assign(l, { value: '', placeholder: 'Search' }); l.setSelectionRange(0, 0); pass(1); expect(look().text).toBe('q Search');
    Object.assign(l, { value: 'secret', type: 'password' }); pass(1); expect(look().text).toBe('••••••');
  });
});
