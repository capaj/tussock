import * as THREE from 'three';
import { sources } from '../game/lookup.ts';
import { button, expose, h } from '../ui/dom.ts';
import { LARGEST, hide } from '../ui/h.ts';
import { SHEET, type Ui } from '../ui/ui.ts';
import { leave, written, type Field } from './keyboard.ts';
import { Panel, type Press, type Target } from './panel.ts';
import { Print, RUSH, SHARE } from './print.ts';
import { FINE, Painter } from './things.ts';

/** How wide the sheet is in the room, in metres, unless somebody wants more than fits on it. */
const WIDE = 2.136;
/** Room for an explanation, and for what the pointer carries, in pixels of the page. */
const NOTE = { w: 460, h: 480 }, HAND = 128;
/** How many metres they stand in front of the sheet. */
const NEAR = 0.015, NEARER = 0.02;
/** Milliseconds for which a pointer has to rest before an explanation is printed. */
const REST = 60;
/** So many pictures of furniture may be on their way at once. */
const FILMS = 4;
/** Two clicks within so many milliseconds are one twice. */
const TWICE = 500;
/** Whoever waits for so many milliseconds on something with a name of its own is told that name, as browsers do it. */
const WAITS = 450;
/** So many milliseconds after the last push of the stick a list has come to rest. What flies past the hand before that is none of its business. */
const ROLLS = 120;
/** What lies on the page while somebody has to do with it. */
const OPEN = /(^| )(veil|fit|menu|company|click|options)( |$)/;
/** What lights up under the pointer. */
const ACTS = 'button, .slot, a[href], input, select, .icon[data-key]';
/** Answers hang above whatever is open, and what others say below it. Hardly any of that is wider, in pixels of the page, when nothing is larger than usual. */
const COLUMN = 540;

/** From where to where on the page something reaches, up and down, and only as far as answers would be in its way: a list may lie beside a window and be much taller. What fills the whole page is only there to hold others. */
function reach(e: Element, column: number): [top: number, bottom: number] {
  const { top, bottom, left, right, height } = e.getBoundingClientRect();
  if (!height || right <= (SHEET.w - column) / 2 || left >= (SHEET.w + column) / 2) return [Infinity, -Infinity];
  return height < SHEET.h - 8 ? [top, bottom] : span([...e.children].map((k) => reach(k, column)));
}
const span = (all: readonly [number, number][]): [number, number] => [Math.min(Infinity, ...all.map(([top]) => top)), Math.max(-Infinity, ...all.map(([, bottom]) => bottom))];
const opened = (e: Element) => { const { classList: c } = e; return OPEN.test(e.className) || (c.contains('chat') && c.contains('open')) || (c.contains('load') && !c.contains('out')); };

/** Whatever is open in the interface, on a panel in front of whoever wears the headset. A hand that points at it is the mouse of the page. */
export class Page implements Target {
  readonly panel = new Panel(SHEET.w * FINE, SHEET.h * FINE, WIDE, 10);
  /** What moves with the pointer: the explanation of what is under it, and what it carries. */
  readonly extra: readonly Panel[];
  private readonly note = new Panel(NOTE.w * FINE, NOTE.h * FINE, WIDE, 11);
  private readonly hand = new Panel(HAND * FINE, HAND * FINE, WIDE, 12);
  private readonly ui: Ui;
  private readonly painter = new Painter();
  private readonly print = new Print(this.panel.g, this.painter);
  private readonly said = new Print(this.note.g, this.painter, true, REST);
  private readonly held = new Print(this.hand.g, this.painter, true);
  /** Where the pointer is on the page, null: somewhere else. */
  private at: { x: number; y: number } | null = null;
  private x = 0;
  private y = 0;
  private under: Element | null = null;
  private seen = -1;
  /** How far above and below its middle whatever is open reaches, in metres, and since when that is known. */
  top = 0;
  low = 0;
  private known = -1;
  /** Buttons that are down, as the browser counts them, on what they went down, and whether that was meant to go across. */
  private down = 0;
  private readonly from: (Element | null)[] = [null, null, null];
  private across = false;
  /** Whoever keeps what a pointer usually does from happening has taken hold of it: all of it goes there until the button comes up, wherever the pointer is. */
  private grip: Element | null = null;
  private slides: HTMLInputElement | null = null;
  private last: { el: Element | null; at: number } = { el: null, at: 0 };
  /** What a field offers to choose from. */
  private choice: { list: HTMLElement; of: HTMLSelectElement } | null = null;
  /** Pictures of furniture that are being taken, the oldest first. */
  private readonly films: { readonly name: string; readonly done: () => boolean }[] = [];
  /** What is left of the last push of the stick, and when that was. */
  private rest = 0;
  private rolled = -Infinity;
  /** What something is called, for whoever waits on it. The page of a browser shows that by itself, but only to a mouse. */
  private readonly called = h('div', 'tip');
  private named: Element | null = null;
  private since = 0;
  /** For how many frames there has been no time for pictures of furniture. */
  private busy = 0;
  private size = '';

  /** Whatever takes longer than a picture of the headset may take is done here, before anything is open. */
  constructor(ui: Ui) {
    this.ui = ui; this.extra = [this.note, this.hand]; this.called.hidden = true; ui.root.append(this.called);
    Print.learn(); sources(''); // the first question about recipes collects all of them
  }
  dispose() {
    this.point(null);
    this.choice?.list.remove(); this.called.remove();
    for (const p of [this.print, this.said, this.held]) p.dispose();
    for (const p of [this.panel, ...this.extra]) p.dispose();
  }

  /** Is there anything to see? */
  get open(): boolean { for (const e of this.ui.root.children) if (opened(e)) return true; return false; }
  /** What somebody is writing in. */
  get writes(): Field | null { const f = written(document.activeElement); return f && this.ui.root.contains(f) ? f : null; }

  /** Somebody is pulling at a slider. Nothing may move or grow under their hand meanwhile. */
  get pulls() { return this.slides !== null; }
  /** How large somebody wants the interface. What no longer fits on the sheet makes the sheet itself larger. */
  grow(size: number) { this.panel.wide = WIDE * Math.max(1, size / LARGEST); this.column = COLUMN * Math.min(LARGEST, size); this.known = -1; this.follow(); }
  private column = COLUMN;

  /** Puts it there, with everything that belongs to it. */
  stand(at: THREE.Vector3, turn: THREE.Quaternion) { this.panel.at.copy(at); this.panel.turn.copy(turn); this.follow(); }
  /** What moves with the pointer goes to where the page has it. */
  private follow() {
    const k = this.panel.wide / SHEET.w, put = (p: Panel, x: number, y: number, near: number) => { p.wide = (p.w / FINE) * k; p.turn.copy(this.panel.turn); p.at.set((x - SHEET.w / 2) * k, (SHEET.h / 2 - y) * k, near).applyQuaternion(p.turn).add(this.panel.at); };
    const place = (e: HTMLElement | null) => (e ? [parseFloat(e.style.left) || 0, parseFloat(e.style.top) || 0] as const : [0, 0] as const), [x, y] = place(this.tip), [a, b] = place(this.load);
    put(this.note, x + NOTE.w / 2, y + NOTE.h / 2, NEAR);
    put(this.hand, a + HAND / 2 - this.off, b + HAND / 2 - this.off, NEARER);
  }
  private tip: HTMLElement | null = null;
  private load: HTMLElement | null = null;
  /** From the pointer to the corner of what it carries. */
  private off = 24;

  /** Once for every picture of the headset, after the game has gone on. */
  update(now: number) {
    const start = performance.now(), end = start + (this.print.whole ? SHARE : RUSH), rolls = start - this.rolled < ROLLS, { ui, panel, print, said, held } = this, all: HTMLElement[] = [], { cssText } = ui.root.style;
    let tip: HTMLElement | null = null, load: HTMLElement | null = null;
    if (this.choice && !this.choice.of.isConnected) this.choose(null);
    for (const e of ui.root.children as HTMLCollectionOf<HTMLElement>) if (opened(e)) all.push(e);
    for (const e of all) if (e.classList.contains('veil')) for (const k of e.children as HTMLCollectionOf<HTMLElement>) { if (k.className === 'tip') tip = k; else if (k.classList.contains('carry')) load = k; }
    // another size of the interface
    if (cssText !== this.size) { this.size = cssText; this.painter.forget(); for (const p of [print, said, held]) p.renew(); }
    this.tip = tip && !tip.hidden ? tip : this.names(start) ? this.called : null; this.load = load && !load.hidden && load.style.left ? load : null;
    print.show(all); said.show(this.tip ?? tip ? [this.tip ?? tip!] : []); held.show(load ? [load] : []);
    // what moves with the pointer comes first: there is little to do for it
    if (this.load && held.update(now, end)) { this.hand.changed(); this.off = this.load.offsetWidth / 2; }
    if (this.tip && said.update(now, end)) this.note.changed();
    if (all.length && print.update(now, end)) panel.changed();
    panel.shown = all.length > 0 && print.ready;
    this.note.shown = !!this.tip && panel.shown && !rolls && said.settled;
    this.hand.shown = !!this.load && panel.shown && held.ready;
    if (rolls) { panel.lit.set(0, 0, 0, 0); this.follow(); return; }
    if (print.turn !== this.known) { this.known = print.turn; const [high, deep] = span(all.map((e) => reach(e, this.column))), k = panel.wide / SHEET.w; this.top = Math.max(0, SHEET.h / 2 - high) * k; this.low = Math.max(0, deep - SHEET.h / 2) * k; }
    if (print.turn !== this.seen) this.aim();
    if (this.tip || this.load) this.follow();
    // a single step of that takes long now and then, so it comes when there has been little else to do
    if (performance.now() < start + SHARE / 4 || !(this.busy = (this.busy + 1) % 4)) this.pose();
  }
  /** Is there something under the pointer that has a name, and has somebody waited to hear it? */
  private names(now: number): boolean {
    const { called } = this, el = this.under?.closest<HTMLElement>('[title]') ?? null;
    if (el !== this.named) { this.named = el; this.since = now; }
    if (this.down) this.since = Infinity; // whoever presses it knows
    if (!el?.title || now - this.since < WAITS) { hide(called, true); return false; }
    if (called.textContent !== el.title) called.textContent = el.title;
    hide(called, false);
    const { offsetWidth: w, offsetHeight: t, style } = called, left = `${Math.min(this.x + 16, SHEET.w - w - 8)}px`, top = `${Math.max(8, Math.min(this.y + 14, SHEET.h - t - 8))}px`;
    if (style.left !== left) style.left = left;
    if (style.top !== top) style.top = top;
    return true;
  }

  /** Furniture has its picture taken when somebody is about to see it: a little of that in every frame while there is nothing else to do, and first what has come into view last. */
  private pose() {
    const { films, print, painter: { missing } } = this, end = performance.now() + SHARE / 2;
    if (print.busy) return;
    while (missing.size && films.length < FILMS) {
      const [name, { key, big }] = [...missing].pop()!, done = expose([key], big);
      missing.delete(name);
      if (done) films.push({ name, done });
    }
    for (const f of [...films]) {
      if (f.done()) { films.splice(films.indexOf(f), 1); for (const p of [print, this.said, this.held]) p.again(f.name); }
      if (performance.now() >= end) return;
    }
  }

  // ------------------------------------------------------------ the mouse of the page

  private send(el: EventTarget, type: string, more: PointerEventInit & WheelEventInit = {}): boolean {
    const near = /enter|leave/.test(type), o = { bubbles: !near, cancelable: !near, composed: true, view: window, clientX: this.x, clientY: this.y, screenX: this.x, screenY: this.y, buttons: this.down, shiftKey: this.across, ...more };
    return el.dispatchEvent(type.startsWith('pointer') ? new PointerEvent(type, { pointerId: 1, pointerType: 'mouse', isPrimary: true, ...o }) : type === 'wheel' ? new WheelEvent(type, o) : new MouseEvent(type, o));
  }
  /** Both kinds of events, one after the other. */
  private both(el: EventTarget, what: string, more: PointerEventInit = {}) { this.send(el, `pointer${what}`, more); return this.send(el, `mouse${what}`, more); }

  /** Finds out what is under the pointer, tells the page, and lights it up. */
  private aim() {
    const { at, under: was, print, panel } = this, el = at && print.at(at.x, at.y);
    this.seen = print.turn;
    if (el !== was) {
      this.under = el;
      const line = (e: Element | null) => { const l: Element[] = []; for (let q = e; q && q !== this.ui.root; q = q.parentElement) l.push(q); return l; }, old = line(was), fresh = line(el);
      if (was) { this.both(was, 'out', { relatedTarget: el }); for (const e of old) if (!fresh.includes(e)) this.both(e, 'leave', { relatedTarget: el }); }
      if (el) { this.both(el, 'over', { relatedTarget: was }); for (const e of fresh.reverse()) if (!old.includes(e)) this.both(e, 'enter', { relatedTarget: was }); }
    }
    const act = this.under?.closest(ACTS), lit = act && !act.matches(':disabled, .bare') && !this.slides ? print.place(act) : null;
    if (lit) panel.lit.set(lit.x, lit.y, lit.w, lit.h); else panel.lit.set(0, 0, 0, 0);
  }

  point(at: { readonly x: number; readonly y: number } | null) {
    const x = at ? Math.round(at.x / FINE) : this.x, y = at ? Math.round(at.y / FINE) : this.y, dx = x - this.x, dy = y - this.y;
    if (!at) { if (this.at) { this.at = null; this.aim(); } return; }
    if (this.at && !dx && !dy) return;
    this.at = { x, y }; this.x = x; this.y = y;
    if (performance.now() - this.rolled >= ROLLS) this.aim();
    const to = this.grip ?? this.under;
    if (to) this.both(to, 'move', { movementX: dx, movementY: dy });
    if (this.slides) this.slide();
    if (this.tip || this.load) this.follow();
  }

  press(which: Press, down: boolean, across: boolean) {
    const n = which === 'left' ? 0 : which === 'middle' ? 1 : 2, bit = [1, 4, 2][n]!;
    if (down === !!(this.down & bit)) return;
    // whether it goes across is told when a button goes down, and stays so until it has come up again
    if (down) { this.across = across; this.rolled = -Infinity; this.print.catchUp(); this.aim(); this.push(n, bit); } else { this.lift(n, bit); this.across &&= this.down > 0; }
  }
  private push(n: number, bit: number) {
    const el = this.under;
    this.down |= bit; this.from[n] = el;
    if (this.choice && !(el && this.choice.list.contains(el))) { this.choose(null); this.from[n] = null; return; }
    if (!el) { leave(written(document.activeElement)); return; }
    if (el.closest(':disabled')) return;
    if (!this.send(el, 'pointerdown', { button: n })) this.grip = el;
    if (this.send(el, 'mousedown', { button: n, detail: 1 })) this.enter(el);
    if (n === 2) this.send(el, 'contextmenu', { button: n });
    const f = el.closest('input, select');
    if (n || !f) return;
    if (f instanceof HTMLSelectElement) this.choose(f); else if (f instanceof HTMLInputElement && f.type === 'range') { this.slides = f; this.slide(); this.aim(); }
  }
  private lift(n: number, bit: number) {
    this.down &= ~bit;
    const el = this.under, from = this.from[n] ?? null, to = this.grip ?? el ?? this.ui.root;
    this.from[n] = this.grip = null;
    this.send(to, 'pointerup', { button: n }); this.send(to, 'mouseup', { button: n, detail: 1 });
    if (this.slides && !n) { this.slides.dispatchEvent(new Event('change', { bubbles: true })); this.slides = null; this.aim(); return; }
    // a click belongs to what the button went down on and came up from
    let both: Element | null = from;
    while (both && !both.contains(el)) both = both.parentElement;
    if (!both || !el || !both.isConnected || both === this.ui.root || both.closest(':disabled')) return;
    if (n) { this.send(both, 'auxclick', { button: n, detail: 1 }); return; }
    if (both.closest('a[href]')) { this.ui.say('Take off the headset for that'); return; }
    const now = performance.now(), twice = this.last.el === both && now - this.last.at < TWICE;
    this.last = twice ? { el: null, at: 0 } : { el: both, at: now };
    this.send(both, 'click', { detail: twice ? 2 : 1 });
    if (twice) this.send(both, 'dblclick', { detail: 2 });
  }
  /** A press on a field begins to write there, and one on anything else ends that. */
  private enter(el: Element) {
    const f = written(el), was = written(document.activeElement);
    if (f === was) return;
    leave(was);
    f?.focus();
    try { f?.setSelectionRange(f.value.length, f.value.length); } catch { /* not every kind of field has a caret that can be moved */ }
  }
  /** A slider goes to where the pointer is. */
  private slide() {
    const f = this.slides!, r = f.getBoundingClientRect(), low = Number(f.min || 0), high = Number(f.max || 100), was = f.value;
    f.value = String(low + Math.min(1, Math.max(0, (this.x - r.left - 8) / (r.width - 16))) * (high - low));
    if (f.value !== was) f.dispatchEvent(new Event('input', { bubbles: true }));
  }
  /** Shows what a field offers, or puts that away. */
  private choose(of: HTMLSelectElement | null) {
    const was = this.choice;
    was?.list.remove();
    this.choice = null;
    if (!of || was?.of === of) return;
    const r = of.getBoundingClientRect(), list = h('div', 'options', h('div', '', ...[...of.options].map((o) => button(o.text, o.selected ? 'on' : '', () => { this.choose(null); if (of.value === o.value) return; of.value = o.value; for (const t of ['input', 'change']) of.dispatchEvent(new Event(t, { bubbles: true })); }))));
    list.style.cssText = `left:${r.left}px;width:${r.width}px;top:${r.bottom + 3}px`;
    this.ui.root.append(list);
    const { height } = list.getBoundingClientRect();
    if (r.bottom + height > SHEET.h - 8) list.style.top = `${Math.max(8, r.top - height - 3)}px`;
    this.choice = { list, of };
  }

  scroll(by: number) {
    const { under: el, print } = this;
    if (el && !this.send(el, 'wheel', { deltaY: by / FINE })) return; // somebody has use for it
    const box = print.scroller(el);
    this.rest += by / FINE;
    const whole = Math.trunc(this.rest);
    this.rest -= whole;
    if (box && whole && print.scroll(box, whole)) this.rolled = performance.now();
  }
}
