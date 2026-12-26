import { clamp } from '../core/math.ts';
import { BONE, COPPER, DIM, LINE, box, font, part, ready, sign, words } from './brush.ts';
import { Panel, type Press, type Target } from './panel.ts';

// ------------------------------------------------------------------ writing into a field of the page

export type Field = HTMLInputElement | HTMLTextAreaElement;
/** What has the attention of the page, if one can write into it. */
export const written = (e: Element | null): Field | null => ((e instanceof HTMLInputElement && /^(text|search|password|url|tel)$/.test(e.type)) || (typeof HTMLTextAreaElement !== 'undefined' && e instanceof HTMLTextAreaElement)) && open(e) ? e : null;
/** Chat hides its field when it is done, and windows take theirs away. */
const open = (f: Field) => f.isConnected && !f.hidden && !f.disabled && !f.readOnly;
const span = (f: Field): [number, number] => { const a = f.selectionStart ?? f.value.length; return [a, f.selectionEnd ?? a]; };
/** Replaces a piece of the text as somebody at a real keyboard would, so that whoever waits for that hears of it. */
function change(f: Field, text: string, from: number, to: number, how: string): boolean {
  f.setRangeText(text, from, to, 'end');
  f.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: how, data: text || null }));
  return true;
}
/** Writes at the caret, in place of what is marked, and only as much as there is room for. */
export function put(f: Field, text: string): boolean {
  const [a, b] = span(f), room = f.maxLength < 0 ? Infinity : f.maxLength - f.value.length + b - a, some = text.slice(0, Math.max(0, room));
  return some !== '' && open(f) && change(f, some, a, b, 'insertText');
}
/** Takes away what is marked, or the letter before the caret. */
export function erase(f: Field): boolean {
  const [a, b] = span(f), from = a < b ? a : a - ([...f.value.slice(0, a)].pop()?.length ?? 0);
  return from < b && open(f) && change(f, '', from, b, 'deleteContentBackward');
}
export const empty = (f: Field): boolean => f.value !== '' && open(f) && change(f, '', 0, f.value.length, 'deleteContent');
/** Moves the caret by one letter, or to the end of what is marked. */
export function step(f: Field, by: -1 | 1): boolean {
  const [a, b] = span(f), to = a < b ? (by < 0 ? a : b) : clamp(a + by, 0, f.value.length);
  if (a === b && to === a) return false;
  f.setSelectionRange(to, to);
  return true;
}
/** Nobody writes there any more. A page that lies behind a headset does not have the attention of the system, and then it does not hear of that by itself. */
export function leave(f: Field | null) {
  let heard = false;
  f?.addEventListener('blur', () => { heard = true; }, { once: true });
  f?.blur();
  if (!heard) f?.dispatchEvent(new FocusEvent('blur'));
}
/** A key of a real keyboard goes down and up. True when nobody had other plans with it. */
export function stroke(f: Field, key: string): boolean {
  const o = { key, code: key, bubbles: true, cancelable: true }, free = f.dispatchEvent(new KeyboardEvent('keydown', o));
  f.dispatchEvent(new KeyboardEvent('keyup', o));
  return free;
}

// ------------------------------------------------------------------ where the keys are

/** What stands on the keys that do not stay the same. The Czech page keeps the letters, and only the digits and signs make room, as on a Czech keyboard. The last one has all the others. */
export const PAGES = {
  letters: ['1234567890', "qwertyuiop-:", "asdfghjkl'", 'zxcvbnm!?'],
  signs: ['1234567890', '@#&%+=*/()-:', `[]{}<>"_;'`, '\\|~^$€`!?'],
  czech: ['óěščřžýáíé', 'qwertyuiopúň', 'asdfghjklů', 'zxcvbnmďť'],
  far: ['äöüßàâçèêë', 'îïôœùûñåæøìò', 'ãõőűășțþðł', 'ąęćńśźżľĺ'],
} as const;
/** The signs that come out with Shift. */
const MORE = ['1234567890', '„“”‘’«»…–·°§', '£¥¢©®™±×÷½', '♥★♪→←↑↓¡¿'] as const;
export type Page = keyof typeof PAGES;
type Deed = 'back' | 'enter' | 'shift' | 'signs' | 'accents' | 'left' | 'right' | 'clear' | 'close';
/** A key: where it is on the canvas, and what it does. The others write what stands at that place of a page, or always the same. */
export interface Key { x: number; y: number; w: number; h: number; row: number; i: number; does?: Deed; always?: string }

const W = 1200, H = 600, PAD = 16, TOP = 104, UNIT = (W - 2 * PAD) / 12, TALL = 96, GAP = 8;
/** From left to right, in twelfths of the width: a number stands for so many keys that write, and what is alone for a gap. */
const ROWS: readonly (readonly (number | [Deed | '' | ',' | '.' | ' ', number])[])[] = [
  [10, ['back', 2]],
  [12],
  [['', 0.5], 10, ['enter', 1.5]],
  [['shift', 1.5], 9, ['shift', 1.5]],
  [['signs', 1.25], ['accents', 1.25], ['left', 1], [',', 1], [' ', 3], ['.', 1], ['right', 1], ['clear', 1.25], ['close', 1.25]],
];
/** All keys. They stay where they are on every page. */
export const KEYS: readonly Key[] = ROWS.flatMap((row, r) => {
  const all: Key[] = [];
  let at = 0, i = 0;
  const edge = (k: number) => Math.round(PAD + k * UNIT) + GAP / 2; // whole pixels, or seams would show between them
  const add = (wide: number, more: Partial<Key>) => { all.push({ x: edge(at), y: TOP + r * TALL + GAP / 2, w: edge(at + wide) - edge(at) - GAP, h: TALL - GAP, row: r, i: -1, ...more }); at += wide; };
  for (const k of row) {
    if (typeof k === 'number') { for (let n = 0; n < k; n++) add(1, { i: i++ }); continue; }
    const [what, wide] = k;
    if (what === '') at += wide; else add(wide, what === ',' || what === '.' || what === ' ' ? { always: what } : { does: what });
  }
  return all;
});
/** The key at a place on the canvas. The gaps between them belong to the nearest. */
export const keyAt = (x: number, y: number): Key | null => KEYS.find((k) => Math.abs(x - k.x - k.w / 2) <= (k.w + GAP) / 2 && Math.abs(y - k.y - k.h / 2) <= (k.h + GAP) / 2) ?? null;
/** What a key writes. */
export function letter(k: Key, page: Page, high: boolean): string {
  if (k.does || k.always) return k.always ?? '';
  const c = (page === 'signs' && high ? MORE : PAGES[page])[k.row]![k.i]!;
  return high && c !== 'ß' ? c.toUpperCase() : c;
}

// ------------------------------------------------------------------ the keyboard

const SIGN = {
  back: '<path fill-rule="evenodd" d="M8 4.500h12.500a2 2 0 012 2v11a2 2 0 01-2 2H8L1.500 12zm3.700 3.300l-1.500 1.500 2.700 2.700-2.700 2.700 1.500 1.500 2.700-2.700 2.700 2.700 1.500-1.500-2.700-2.700 2.700-2.700-1.500-1.500-2.700 2.700z"/>',
  enter: '<path d="M18.500 4.500h3V15H9.800v4.300L2.500 13.500l7.300-5.800V12h8.700z"/>',
  shift: '<path d="M12 2.800l8.800 9.400H16V18H8v-5.800H3.200z"/>',
  lock: '<path d="M12 2.800l8.800 9.400H16V17H8v-4.800H3.200zM8 18.800h8v2.400H8z"/>',
  left: '<path d="M15.500 4.500v15L6.500 12z"/>',
  right: '<path d="M8.500 4.500v15l9-7.500z"/>',
  close: '<path d="M5.600 3.500L12 9.900l6.400-6.400 2.100 2.100L14.100 12l6.400 6.400-2.100 2.100L12 14.100l-6.400 6.400-2.100-2.100L9.900 12 3.500 5.600z"/>',
} as const;
/** What the page expects of Enter, in its own words. */
const ENTER: Readonly<Record<string, string>> = { send: 'Send', search: 'Search', done: 'Done', next: 'Next', go: 'Go' };
/** How long a key stays lit, how long it has to be held until it goes on by itself, and how fast it does, in seconds. */
const FLASH = 0.13, HOLD = 0.45, AGAIN = 0.07;
const GOES_ON: readonly (Deed | undefined)[] = ['back', 'left', 'right'];
/** What a hand does there: which key its line rests on, which one it has pressed and not let go of yet, and when that goes on by itself. */
interface Finger { over: Key | null; down: Key | null; again: number }

/** Keys in the air for whoever wears a headset: the one of the system must not come up there. It writes into the fields of the page as a real one would. */
export class Keyboard implements Target {
  readonly panel = new Panel(W, H, 0.8, 4);
  /** One writes with both hands, as with a real one. */
  readonly two = true;
  private field: Field | null = null;
  /** What was in the field when the page last heard that it had changed. */
  private told = '';
  private page: Page = 'letters';
  private shift: 'off' | 'once' | 'lock' = 'off';
  private readonly hands: readonly [Finger, Finger] = [{ over: null, down: null, again: 0 }, { over: null, down: null, again: 0 }];
  /** The keys that went down just now, and when they go dark again. */
  private readonly lit = new Map<Key, number>();
  private now = 0;
  /** What each key looked like when it was painted, and the line above them. */
  private readonly was = new Map<Key | null, string>();

  /** The keys are painted before anybody wants to write, and then only what is different. */
  constructor() {
    const { g } = this.panel, all = [...Object.values(PAGES), MORE].flat().join('');
    this.panel.lost = () => { this.was.clear(); this.paint(); };
    this.paint();
    ready(g, [font(42, 500)], all + all.toUpperCase()); ready(g, [font(28, 600), font(38)]);
  }

  /** Into this one, or into none any more, and then it goes away. May be called as often as one likes. */
  write(field: Field | null) {
    if (field === this.field) return;
    this.settle();
    if (field && !this.panel.shown) { this.page = 'letters'; this.shift = 'off'; }
    this.field = field; this.told = field?.value ?? '';
    for (const f of this.hands) f.down = null;
    this.panel.shown = !!field;
    if (field) this.paint(); else { this.point(null); this.point(null, 1); }
  }

  point(at: { readonly x: number; readonly y: number } | null, hand: 0 | 1 = 0) {
    const f = this.hands[hand], k = at && keyAt(at.x, at.y), lit = hand ? this.panel.also : this.panel.lit;
    if (k === f.over) return;
    f.over = k;
    if (k) lit.set(k.x + 1, k.y + 1, k.w - 2, k.h - 2); else lit.set(0, 0, 0, 0);
  }
  press(which: Press, down: boolean, across: boolean, hand: 0 | 1 = 0) {
    if (which !== 'left') return;
    const f = this.hands[hand];
    f.down = down ? f.over : null;
    if (!f.down) return;
    f.again = this.now + HOLD;
    this.tap(f.down, across);
  }
  scroll() {}

  /** Every picture, with the time in seconds. */
  update(now: number) {
    this.now = now;
    const { field, lit } = this;
    if (!field) return;
    if (!open(field)) { this.write(null); return; }
    // a hand that trembles across the edge of the key goes on as soon as it is back
    for (const f of this.hands) if (f.down && f.down === f.over && GOES_ON.includes(f.down.does) && now >= f.again) { f.again = now + AGAIN; this.tap(f.down, false); }
    for (const [k, dark] of lit) if (now >= dark) lit.delete(k);
    this.paint();
  }

  private tap(k: Key, across: boolean) {
    const f = this.field;
    if (!f) return;
    this.lit.set(k, this.now + FLASH);
    const { shift, page } = this, text = letter(k, page, across || shift !== 'off');
    if (text) {
      put(f, text);
      if (text === ' ') return;
      if (shift === 'once') this.shift = 'off';
      if (page === 'far') this.page = 'letters'; // where one of these is wanted, ordinary letters follow
    } else if (k.does === 'back') { if (stroke(f, 'Backspace')) erase(f); } else if (k.does === 'left' || k.does === 'right') step(f, k.does === 'left' ? -1 : 1);
    else if (k.does === 'shift') this.shift = shift === 'off' ? 'once' : shift === 'once' ? 'lock' : 'off';
    else if (k.does === 'signs') this.page = page === 'letters' ? 'signs' : 'letters';
    else if (k.does === 'accents') this.page = page === 'czech' ? 'far' : 'czech';
    else if (k.does === 'clear') empty(f);
    else if (k.does === 'enter') { if (stroke(f, 'Enter')) this.settle(); } else if (k.does === 'close') { this.write(null); leave(f); }
  }
  /** Fields tell what has become of them when somebody is done with them. */
  private settle() { const f = this.field; if (f && f.value !== this.told) { this.told = f.value; f.dispatchEvent(new Event('change', { bubbles: true })); } }

  // ------------------------------------------------------------ its looks

  private paint() {
    const { panel: { g }, field, page, shift, lit, was } = this;
    let touched = false;
    const show = (k: Key | null, look: string, x: number, y: number, w: number, h: number, draw: () => void) => {
      if (was.get(k) === look) return;
      was.set(k, look); touched = true;
      part(g, x, y, w, h, () => { this.ground(); draw(); });
    };
    if (!was.size) this.ground();
    for (const k of KEYS) {
      const { does } = k, high = shift !== 'off', on = does === 'shift' ? shift : '', hint = does === 'enter' ? ENTER[field?.enterKeyHint ?? ''] ?? '' : '';
      const text = does === 'signs' ? (page === 'letters' ? '#+=' : page === 'czech' ? '123' : 'abc') : does === 'accents' ? (page === 'czech' ? 'äöü' : 'ěšč') : does === 'clear' ? 'Clear' : hint || letter(k, page, high);
      show(k, `${text}|${on}|${lit.has(k)}`, k.x - 2, k.y - 2, k.w + 4, k.h + 4, () => this.key(k, text, on, lit.has(k)));
    }
    const [a, b] = field ? span(field) : [0, 0];
    show(null, field ? [field.value, a, b, field.placeholder, field.type].join('\n') : '', PAD - 2, 10, W - 2 * PAD + 4, TOP - 14, () => { if (field) this.line(field, a, b); });
    if (touched) this.panel.changed();
  }
  private ground() {
    const { g } = this.panel, fill = g.createLinearGradient(0, 0, 0, H);
    fill.addColorStop(0, 'rgba(38, 43, 32, .97)'); fill.addColorStop(1, 'rgba(27, 31, 23, .97)');
    box(g, 1, 1, W - 2, H - 2, 28, fill, LINE);
  }
  private key(k: Key, text: string, on: string, lit: boolean) {
    const { g } = this.panel, { x, y, w, h, does } = k, bright = lit || does === 'enter' || on === 'lock', cx = x + w / 2, cy = y + h / 2, ink = bright ? '#1c1208' : on === 'once' ? '#f0b985' : BONE;
    box(g, x, y, w, h, 11, lit ? '#e8ab74' : bright ? COPPER : does ? 'rgba(10, 12, 8, .5)' : 'rgba(236, 229, 211, .1)', on === 'once' ? COPPER : 'rgba(236, 229, 211, .13)', on === 'once' ? 4 : 2);
    const mark = does === 'shift' ? (on === 'lock' ? 'lock' : 'shift') : does;
    if (!text && mark && mark in SIGN) { sign(g, SIGN[mark as keyof typeof SIGN], cx, cy, 44, ink); return; }
    if (text === ' ') { g.fillStyle = lit ? ink : 'rgba(236, 229, 211, .3)'; g.fillRect(cx - 90, cy + 12, 180, 4); return; }
    g.font = font(does ? 30 : 42, does ? 600 : 500); g.textAlign = 'center'; g.textBaseline = 'middle';
    words(g, text, cx, cy + 2, ink);
  }
  /** What has been written so far, for the field itself may be somewhere else. */
  private line(f: Field, a: number, b: number) {
    const { g } = this.panel, x = PAD + 4, y = 16, w = W - 2 * x, h = 76, mid = y + h / 2 + 2, text = f.type === 'password' ? '•'.repeat(f.value.length) : f.value, left = f.maxLength < 0 ? Infinity : f.maxLength - f.value.length;
    box(g, x, y, w, h, 14, 'rgba(10, 12, 8, .6)', LINE);
    g.textBaseline = 'middle'; g.textAlign = 'right'; g.font = font(28, 600);
    if (left <= 9) words(g, left ? `${left} left` : 'Full', x + w - 20, mid, left ? DIM : '#e58671');
    const room = w - 48 - (left <= 9 ? 100 : 0), wide = (n: number) => g.measureText(text.slice(0, n)).width;
    g.beginPath(); g.rect(x + 18, y + 4, room + 12, h - 8); g.clip();
    g.font = font(38, 400); g.textAlign = 'left';
    // as much as fits, with the caret in view
    const at = wide(b), from = x + 24 - clamp(at - room * 0.8, 0, Math.max(0, wide(text.length) + 6 - room));
    if (a < b) { const start = wide(a); g.fillStyle = 'rgba(207, 138, 80, .5)'; g.fillRect(from + start, y + 14, at - start, h - 28); }
    if (text) words(g, text, from, mid, BONE); else words(g, f.placeholder, from + 8, mid, 'rgba(236, 229, 211, .4)');
    g.fillStyle = '#f0b985'; g.fillRect(from + at, y + 15, 4, h - 30);
  }
}
