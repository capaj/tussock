import { headset } from '../ui/h.ts';
import { read, wanted, words, type Rule } from './rules.ts';
import { BY_HAND, FINE, STEP, kindOf, type Box, type Canvas, type Painter, type Thing } from './things.ts';

/** A place, in pixels of the picture and whole ones. */
interface Spot { x: number; y: number; w: number; h: number }
/** An element that goes into the picture. Its place is told from the beginning of what it is scrolled with. */
interface Part extends Box {
  readonly el: Element; readonly tag: string; readonly up: Part | null;
  /** Its classes and whatever else changes how it looks. */
  readonly look: string; style: string;
  /** What is written in it, null if other parts lie in it, and how much room that needs beyond what it had on the page. */
  inside: string | null; room: number; readonly kids: Part[];
  /** Where its inside begins, behind its border. */
  readonly left: number; readonly top: number;
  /** From where to where it reaches, with all that lies in it. */
  low: number; high: number;
}
/** Something that can be scrolled, seen through its window. */
interface Hatch extends Box { readonly el: Element; readonly flow: Flow; /** How far from its right edge the bar for scrolling is, if there is one. */ readonly bar: number | null }
type Any = Part | Thing | Hatch;
/** Everything that is open there, or all that is scrolled together: in there nothing changes its place when somebody scrolls. */
interface Flow {
  readonly el: HTMLElement; readonly up: Flow | null;
  /** On the page, or in its window. */
  x: number; y: number; w: number; h: number;
  /** How large it was when it was seen last, if it is smaller now: what lies beyond its edge has to go. */
  spent: { w: number; h: number } | null;
  /** How far down somebody has scrolled, and how much there is. */
  top: number; tall: number;
  /** It has to be looked at again, and when somebody has done that last. */
  stale: boolean; looked: number;
  /** Everything in it, the lowest first, and from where to where somebody has looked. */
  all: Any[]; parts: Map<string, Part>; roots: Part[]; low: number; high: number;
  /** What has been printed so far, on what, where on it that begins, and what has changed since. */
  done: Map<string, Part>; plate: Canvas | null; from: number; torn: [low: number, high: number, left: number, right: number] | null;
  /** What is painted over that, and through which window it is seen. null: there is nothing to see of it yet. */
  shown: (Thing | Hatch)[] | null; at: Hatch | null;
  /** All of that together, if it is scrolled: then only this has to be moved. Where on the flow it begins, and which places of it are not true any more. */
  skin: Canvas | null; base: number; raw: Spot[];
  /** When it was printed last. */
  since: number;
}
/** What there is to know about the style of an element, and a number for it. Those with the same classes in the same place have it in common, and asking for it takes long. */
interface Style { readonly id: number; readonly alpha: number; readonly solid: boolean; readonly turn: string; readonly clips: boolean; readonly scrolls: boolean; /** Where a bar for scrolling goes that takes no room for itself, null: nowhere. */ readonly bar: number | null; readonly display: string; readonly left: number; readonly top: number; readonly pad: number; readonly line: number }
/** Somebody goes through a flow, one element after the other. What is still to be looked at has the next one at its end. */
interface Walk { readonly flow: Flow; readonly all: Any[]; readonly parts: Flow['parts']; readonly roots: Part[]; readonly styles: Map<string, Style>; readonly next: { readonly e: HTMLElement; readonly up: Part | null; readonly alpha: number; readonly style: number }[] }
/** A picture that is being made. */
interface Job { readonly flow: Flow; readonly parts: Flow['parts']; readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly img: HTMLImageElement; ready: boolean; bad: boolean }

/** Milliseconds of work for one picture of the headset, and as long as there is something open that cannot be seen yet. What takes longer goes on in the next one. */
export const SHARE = 1.5, RUSH = 3;
/** Lists are painted in strips of this height, in pixels of the picture, so that it can go on in the next picture of the headset. */
const BAND = 128;
/** So many milliseconds lie between two pictures of the same thing at least. */
const PAUSE = 80;
/** Every place of the page that is a multiple of this is a whole pixel of the picture. */
const EVEN = 4;
/** So far a ring around something, or a letter that leans, may reach beyond its edge, in pixels of the page. */
const BRIM = 8;
/** So much more room is given to several lines of text. */
const HAIR = 0.25;
/** Canvases on the page do not say when they change. They are painted again after so many milliseconds. */
const SLOW = 160;
const ASKED: ReadonlySet<string> = new Set<Thing['kind']>(['field', 'slider', 'canvas']);
/** They change a little all the time. */
const SLOWLY: ReadonlySet<string> = new Set<Thing['kind']>(['gauge', 'needle']);
/** What has a panel of its own. */
const APART = /(^| )(tip|carry)( |$)/;
/** Where every element goes: to its place, and nowhere else. And what stands around something without being part of the picture. In there a link is not one, and has no line under it by itself. */
const FIXED = ':where(a){text-decoration-line:underline}._{position:absolute!important;margin:0!important;box-sizing:border-box!important;min-width:0!important;max-width:none!important;min-height:0!important;max-height:none!important;transform:none!important;translate:none!important;grid-area:auto!important}'
  + '.o{overflow:hidden!important}'
  + '.a{left:0!important;top:0!important;width:100%!important;height:100%!important;padding:0!important;border:0!important;background:none!important;box-shadow:none!important;overflow:visible!important}'
  // the grain of the panels costs a good part of every picture, and nobody sees it from over a metre away
  + 'svg.worn{background:none!important;--grain:linear-gradient(rgba(255,249,231,.035),rgba(255,249,231,.035))!important}';

const escape = (text: string) => text.replace(/[&<>]/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : '&gt;'));
/** The page writes its elements in a way that a picture does not understand everywhere. */
const tidy = (html: string) => html.replace(/&nbsp;/g, '&#160;').replace(/<(br|hr|wbr|img|input)\b([^>]*)>/g, '<$1$2/>').replace(/<svg\b/g, '<svg xmlns="http://www.w3.org/2000/svg"');
/** Is there text in it, or something that is part of a line of text? Then it goes into the picture in one piece. */
function flows(e: Element, display: string, inline: (k: Element) => boolean): boolean {
  if (e.childNodes.length > e.childElementCount) for (const n of e.childNodes) if (n.nodeType === 3 && n.nodeValue!.trim()) return true;
  if (/flex|grid/.test(display)) return false;
  for (const k of e.children) if (!/^(svg|canvas|img|input)$/.test(k.localName) && inline(k)) return true;
  return false;
}
/** Those that lie between two heights of the page. None of them lies above the one before, so in a long list they are found by halving it again and again. */
export function between(all: HTMLElement[], low: number, high: number): HTMLElement[] {
  if (all.length < 80) return all;
  const l = all.filter((e) => !e.hidden), first = (y: number) => { let a = 0, b = l.length; while (a < b) { const m = (a + b) >> 1; if (l[m]!.getBoundingClientRect().top < y) a = m + 1; else b = m; } return a; };
  return l.slice(Math.max(0, first(low) - 12), first(high)); // the row before may reach into it
}
const alike = (a: Thing | Hatch, b: Thing | Hatch | undefined) => a === b || (!!b && 'flow' in a && 'flow' in b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h);
const round = (v: number) => Math.round(v * FINE);
/** From where to where a flow is painted for what somebody sees of it, in whole strips. */
const strips = (f: Flow): [low: number, high: number] => (f.up ? [Math.floor(round(f.top) / BAND) * BAND, Math.ceil((round(f.top) + round(f.h)) / BAND) * BAND] : [-Infinity, Infinity]);
/** The page counts in parts of a pixel like these. Without that, the same place would be another one after every bit of scrolling. */
const exact = (v: number) => Math.round(v * 64) / 64;
/** How thick a border of the page is in the picture: there it takes whole pixels, too. */
const edge = (v: number) => (v ? Math.max(1, Math.floor(v * FINE)) / FINE : 0);
/** Does something that is painted by hand, or the ring around it, reach into a place? */
const meets = (s: Spot, x: number, y: number, w: number, h: number) => x - 6 <= s.x + s.w && y - 6 <= s.y + s.h && x + w + 6 >= s.x && y + h + 6 >= s.y;
/** Paints as much of a canvas whose corner lies there as belongs into a place. */
function part(g: Canvas, from: HTMLCanvasElement, x: number, y: number, s: Spot, wide = from.width, tall = from.height) {
  const a = Math.max(s.x, x), b = Math.max(s.y, y), w = Math.min(s.x + s.w, x + wide) - a, h = Math.min(s.y + s.h, y + tall) - b;
  if (w > 0 && h > 0) g.drawImage(from, a - x, b - y, w, h, a, b, w, h);
}
/** A canvas of that size on which everything has moved down by so much. */
function moved(old: Canvas | null, w: number, h: number, by: number): Canvas {
  if (old && old.canvas.width === w && old.canvas.height === h) {
    old.globalCompositeOperation = 'copy'; old.drawImage(old.canvas, 0, by); old.globalCompositeOperation = 'source-over';
    return old;
  }
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = w; c.height = h;
  if (old?.canvas.width === w) g.drawImage(old.canvas, 0, by);
  empty(old);
  return g;
}
const empty = (g: Canvas | null) => { if (g) g.canvas.width = g.canvas.height = 0; };
/** A place that lies in another one is painted with that, and many small ones are one large one. */
export function few(l: readonly Spot[]): Spot[] {
  const all = l.filter((s, i) => !l.some((q, k) => k !== i && s.x >= q.x && s.y >= q.y && s.x + s.w <= q.x + q.w && s.y + s.h <= q.y + q.h && (k < i || s.w * s.h < q.w * q.h)));
  if (all.length <= 10) return all;
  const x = Math.min(...all.map((s) => s.x)), y = Math.min(...all.map((s) => s.y));
  return [{ x, y, w: Math.max(...all.map((s) => s.x + s.w)) - x, h: Math.max(...all.map((s) => s.y + s.h)) - y }];
}

/** All that lies on a page or in a list, the lowest first, and how far down somebody has scrolled. */
export interface Lies { readonly top: number; readonly all: readonly (Box & { readonly el: Element; readonly flow?: Lies })[] }
/** What is hit there: the topmost thing whose box contains the place, also where it is seen through a window for scrolling. */
export function struck(flow: Lies, x: number, y: number): Element | null {
  for (let i = flow.all.length - 1; i >= 0; i--) {
    const b = flow.all[i]!;
    if (b.solid && x >= b.x && y >= b.y && x < b.x + b.w && y < b.y + b.h) return (b.flow && struck(b.flow, x - b.x, y - b.y + b.flow.top)) || b.el;
  }
  return null;
}

/**
 * Makes a picture of a living piece of the page on a canvas, and keeps it true to that. The browser prints everything that rarely changes: it is written down with
 * its places and put into an image. The rest is painted over it by hand. Nothing here takes long at once: the page is looked at a few elements at a time, a print
 * is written, read by the browser and drawn in different frames, and contains only what has changed.
 */
export class Print {
  private readonly g: Canvas;
  /** It begins with the corner of what it shows, wherever on the page that is. */
  private readonly corner: boolean;
  private readonly painter: Painter;
  private roots: Flow[] = [];
  private readonly flows = new Map<Element, Flow>();
  private readonly things = new Map<Element, Thing>();
  private readonly eye = new MutationObserver((l) => this.hear(l));
  private job: Job | null = null;
  private spots: Spot[] = [];
  /** What somebody writes, moves or chooses, and canvases: they do not say when they change, so they are asked. `t`: they are painted by hand, null: they are in the picture. */
  private asked: { el: Element; t: Thing | null; flow: Flow; seen: string }[] = [];
  /** What goes on all the time: how far something in a kiln is, which way an arrow points. All of it is painted at once, together with what gleams. */
  private readonly slow = new Set<Thing>();
  private walk: Walk | null = null;
  private now = 0;
  /** How often the tray had to be cleared while the same places were waiting for it. */
  private tries = 0;
  /** Nothing has changed since then, and only after so many milliseconds of that somebody looks at it. */
  private stirred = 0;
  private readonly patience: number;
  /** Goes up whenever things may have changed their places. */
  turn = 0;
  private static rules: Rule[] = [];
  private static readonly css = new Map<string, string>();
  /** Reads the style sheet. That takes a while, so it is done before somebody waits for a picture. */
  static learn() { Print.css.clear(); Print.rules = [...document.styleSheets].flatMap((s) => { try { return read(s.cssRules, (m) => matchMedia(m).matches); } catch { return []; } }); } // not everybody lets their style sheet be read

  constructor(canvas: Canvas, painter: Painter, corner = false, patience = 0) {
    this.g = canvas; this.painter = painter; this.corner = corner; this.patience = patience;
    // a browser that runs short of memory takes canvases away, and gives them back empty
    canvas.canvas.addEventListener('contextrestored', () => { this.job = null; this.renew(); this.wipe(); });
  }

  /** Is everything that is open to be seen as it is at the moment? */
  get settled() { this.hear(this.eye.takeRecords()); return this.ready && !this.busy && [...this.flows.values()].every((f) => !f.stale && f.shown && !f.torn); }
  /** Is there work left that has been begun? */
  get busy() { return !!this.job || !!this.walk || this.spots.length > 0; }
  /** Is there anything to be seen, and is that all there is? */
  get ready() { return this.roots.some((f) => f.shown); }
  get whole() { for (const f of this.flows.values()) if (!f.shown) return false; return true; }

  /** Shows these, the last one on top. */
  show(all: readonly HTMLElement[]) {
    if (all.length === this.roots.length && all.every((el, i) => this.roots[i]!.el === el)) return;
    this.hear(this.eye.takeRecords());
    this.eye.disconnect();
    const was = this.roots;
    this.roots = all.map((el) => was.find((f) => f.el === el) ?? this.flow(el, null));
    for (const f of was) if (!this.roots.includes(f)) this.drop(f);
    for (const el of all) this.eye.observe(el, { subtree: true, childList: true, characterData: true, attributes: true, attributeOldValue: true, attributeFilter: ['class', 'style', 'hidden', 'disabled', 'data-shot', 'data-key', 'data-of', 'placeholder'] });
    this.wipe();
  }
  /** All of it is to be painted. */
  private wipe() { this.spots = [{ x: 0, y: 0, w: this.g.canvas.width, h: this.g.canvas.height }]; }
  /** Everything may look different, or have another size. */
  renew() { this.walk = null; for (const f of this.flows.values()) { f.stale = true; f.done = new Map(); empty(f.skin); f.skin = null; } this.things.clear(); }
  /** A picture has been taken of something that had none. */
  again(key: string) { for (const t of this.things.values()) if (t.waits === key) this.touch(t); }
  dispose() { this.eye.disconnect(); for (const f of [...this.roots]) this.drop(f); this.roots = []; }

  private flow(el: HTMLElement, up: Flow | null): Flow {
    let f = this.flows.get(el);
    if (!f) this.flows.set(el, (f = { el, up, x: 0, y: 0, w: 0, h: 0, top: 0, tall: 0, stale: true, looked: -Infinity, all: [], parts: new Map(), roots: [], low: 0, high: 0, done: new Map(), plate: null, from: 0, torn: null, shown: null, at: null, skin: null, base: 0, raw: [], since: -Infinity, spent: null }));
    return f;
  }
  private drop(f: Flow) {
    this.flows.delete(f.el);
    for (const q of this.flows.values()) if (q.up === f) this.drop(q);
    this.lose([...f.all, ...(this.walk?.flow === f ? this.walk.all : [])]);
    empty(f.plate); empty(f.skin);
    this.asked = this.asked.filter((q) => q.flow !== f);
    if (this.job?.flow === f) this.job = null;
    if (this.walk?.flow === f) this.walk = null;
  }
  /** These are gone. What lay in a list that has become too short to be scrolled lies in the window now, and is known as something else already. */
  private lose(all: readonly Any[]) { for (const b of all) if ('kind' in b && this.things.get(b.el) === b) this.things.delete(b.el); }
  /** Forgets everything that is scrolled in there and is neither on the page nor to be seen any more. */
  private clear(f: Flow) { const here = new Set([...f.all, ...(f.shown ?? [])].map((b) => ('flow' in b ? b.flow : null))); for (const q of this.flows.values()) if (q.up === f && !here.has(q)) this.drop(q); }
  private flowOf(el: Element | null): Flow | null { for (let e = el; e; e = e.parentElement) { const f = this.flows.get(e); if (f) return f; } return null; }

  // ------------------------------------------------------------ what has changed

  private hear(l: readonly MutationRecord[]) {
    for (const { target, attributeName: what, oldValue: was, addedNodes: [come], removedNodes: [gone] } of l) {
      const el = target instanceof Element ? target : target.parentElement;
      if (!el || (this.corner && what === 'style' && this.roots.some((f) => f.el === el))) continue;
      // some things are written once more although they are there already
      if (what ? el.getAttribute(what) === was : come?.nodeType === 3 && gone?.nodeType === 3 && come.nodeValue === gone.nodeValue && el.childNodes.length === 1) continue;
      const hand = el.closest('.slot, .ware') ?? el.closest(BY_HAND), t = hand && this.things.get(hand);
      // a slot keeps its place whatever lies in it
      if (t && what !== 'hidden' && what !== 'disabled') { if (SLOWLY.has(t.kind)) this.slow.add(t); else this.touch(t); continue; }
      // and what goes on in a window that lies hidden behind another one changes nothing
      if (hand && !t && !hand.checkVisibility({ visibilityProperty: true })) continue;
      const f = this.flowOf(el);
      // what is scrolled may have grown, and everything around it with it
      for (let q = f; q; q = q.up) q.stale = true;
      if (f) this.stirred = this.now;
    }
  }
  /** Something that is painted by hand looks different. */
  private touch(t: Thing) { const f = this.flowOf(t.el.parentElement) ?? this.roots[0]; t.pieces = null; if (f) this.soil(f, t.x, t.y, t.w, t.h, 6); }

  /** Something has changed at this place of a flow. */
  private soil(f: Flow, x: number, y: number, w: number, h: number, more = 0) {
    const a = round(x) - more, b = round(y) - more, s = { x: a, y: b, w: round(x + w) + more - a, h: round(y + h) + more - b };
    if (f.up) { f.raw.push(s); if (f.raw.length > 40) f.raw = few(f.raw); }
    this.bare(f, s);
  }
  /** This place of a flow has to be painted again on the picture, as far as somebody sees it. */
  private bare(f: Flow, s: Spot) {
    let a = s.x, b = s.y, c = a + s.w, d = b + s.h;
    for (let q = f; ; q = q.up) {
      if (!q.up) { const l = round(q.x), t = round(q.y); a += l; c += l; b += t; d += t; break; }
      if (!q.at) return;
      const { at } = q, up = round(q.top), l = round(at.x), t = round(at.y), side = Math.max(0, round(at.bar ?? 0) + 4); // the bar for scrolling may lie beside it
      a = Math.max(a, 0) + l; c = Math.min(c, round(at.w) + side) + l; b = Math.max(b - up, 0) + t; d = Math.min(d - up, round(at.h)) + t;
    }
    a = Math.max(0, a); b = Math.max(0, b); c = Math.min(this.g.canvas.width, c); d = Math.min(this.g.canvas.height, d);
    if (c > a && d > b) this.spots.push({ x: a, y: b, w: c - a, h: d - b });
  }

  /** Something else of a flow is seen now, and the bar beside it stands somewhere else. */
  private window(f: Flow) { this.bare(f, { x: 0, y: round(f.top), w: round(f.w + 12), h: round(f.h) }); }

  // ------------------------------------------------------------ looking at the page

  /** Goes on looking at what has changed. Returns true when there may be more of that. */
  private look(now: number, end: number): boolean {
    // something new is looked at at once, and what keeps changing not more often than anybody needs
    if (!this.walk && now - this.stirred >= this.patience) for (const f of this.flows.values()) if (this.calls(f) && (!f.shown || now - f.looked >= PAUSE)) { f.looked = now; this.enter(f); break; }
    return !!this.walk && this.go(this.walk, end);
  }
  /** Has to be looked at. A list that has just become too short to be scrolled is only kept until the window has been printed without it. */
  private calls(f: Flow) { return f.stale && f.el.isConnected && (!f.up || f.up.all.some((b) => 'flow' in b && b.flow === f)); }
  /** Begins to look at a flow. */
  private enter(f: Flow) {
    const { el, up, top, tall, w, h } = f, box = el.getBoundingClientRect(), alpha = up ? this.fade(el) : 1;
    f.stale = false;
    f.top = up ? el.scrollTop : 0;
    f.w = up ? el.clientWidth : box.width; f.h = up ? el.clientHeight : box.height; f.tall = up ? el.scrollHeight : box.height;
    if (!up && !this.corner) { f.x = box.left; f.y = box.top; }
    if (!up && (f.w < w || f.h < h)) f.spent = { w: Math.max(w, f.spent?.w ?? 0), h: Math.max(h, f.spent?.h ?? 0) };
    // the page scrolls by itself as well, for example to the beginning of a new list
    if (f.top !== top || f.tall !== tall) this.window(f);
    // more than is to be seen, so that not every step of scrolling takes another look
    f.low = up ? f.top - 2 * f.h : -Infinity; f.high = up ? f.top + 3 * f.h : Infinity;
    const y = box.top + el.clientTop - f.top, all = up ? between([...el.children] as HTMLElement[], y + f.low, y + f.high) : [el];
    this.walk = { flow: f, all: [], parts: new Map(), roots: [], styles: new Map(), next: all.reverse().map((e) => ({ e, up: null, alpha, style: 0 })) };
  }
  /** Looks at one element after the other until it is late. Returns true when none is left. */
  private go({ flow: f, all, parts, roots, styles, next }: Walk, end: number): boolean {
    // somebody may have scrolled since the last few of them
    const { el, up } = f, box = el.getBoundingClientRect(), ox = box.left + (up ? el.clientLeft : 0), oy = box.top + (up ? el.clientTop - el.scrollTop : 0);
    const thing = (e: HTMLElement, up: Part | null, kind: Thing['kind'], x: number, y: number, w: number, h: number, alpha: number, solid: boolean) => {
      const within = up?.look ?? '', was = this.things.get(e), same = was && was.kind === kind && was.w === w && was.h === h && was.within === within ? was : null, t = same && same.x === x && same.y === y && same.alpha === alpha ? same : { el: e, within, kind, x, y, w, h, alpha, solid, pieces: same?.pieces ?? null, age: same?.age ?? 0, runed: same?.runed ?? null, waits: same?.waits ?? null };
      this.things.set(e, t); all.push(t);
    };
    const styleOf = (e: Element, cls: string, up: number): Style => {
      const key = `${up} ${e.localName} ${cls} ${e.getAttribute('style') ?? ''} ${(e as HTMLButtonElement).disabled ?? ''}`, was = styles.get(key);
      if (was) return was;
      const s = getComputedStyle(e), over = s.overflowY, px = parseFloat, l: Style = {
        id: styles.size + 1, alpha: Number(s.opacity), solid: s.pointerEvents !== 'none', turn: /^matrix\([^,]+, (?!0,)/.test(s.transform) ? s.transform : '', clips: /auto|scroll/.test(s.overflowX + over), scrolls: /auto|scroll/.test(over), bar: s.scrollbarWidth === 'none' ? null : px(s.paddingRight) < 4 ? 3 : -px(s.paddingRight) / 2,
        display: s.display, left: e.clientLeft, top: e.clientTop, pad: px(s.paddingTop) + px(s.paddingBottom), line: px(s.lineHeight) || 1.2 * px(s.fontSize),
      };
      styles.set(key, l);
      return l;
    };
    const visit = (e: HTMLElement, around: Part | null, alpha: number, up: number) => {
      const cls = e.getAttribute('class') ?? '';
      if (e !== el && APART.test(cls)) return;
      const r = e.getBoundingClientRect();
      let x = exact(r.left - ox), y = exact(r.top - oy), { width: w, height: h } = r, turned = '';
      if (!w || !h || y > f.high || y + h < f.low) return;
      const kind = kindOf(e, cls);
      if (kind === 'slot') { thing(e, around, kind, x, y, w, h, alpha, true); return; }
      const s = styleOf(e, cls, up), a = alpha * s.alpha, { solid } = s, tag = e.localName;
      if (!a || !e.checkVisibility({ visibilityProperty: true })) return;
      if (kind && kind !== 'canvas' && kind !== 'field' && kind !== 'needle') { thing(e, around, kind, x, y, w, h, a, solid); return; }
      // what is turned around its middle is turned in the picture as well
      if (s.turn) { const c = getComputedStyle(e), a = parseFloat(c.width), b = parseFloat(c.height); x += (w - a) / 2; y += (h - b) / 2; w = a; h = b; turned = `;transform:${s.turn}!important`; }
      if (kind === 'needle') { thing(e, around, kind, x, y, w, h, a, solid); return; }
      // that the picture on a canvas has been taken changes nothing about what lies around it
      const p: Part = { el: e, tag, up: around, x, y, w, h, solid, look: ` class="${cls.replace(/ ?\btaken\b/, '')} _${s.clips ? ' o' : ''}"${tag === 'svg' ? ` xmlns="http://www.w3.org/2000/svg" viewBox="${e.getAttribute('viewBox') ?? ''}"` : tag === 'a' ? ' href="#"' : (e as HTMLButtonElement).disabled ? ' disabled=""' : ''}`, style: (e.getAttribute('style') ?? '').replace(/"/g, '&quot;') + turned, inside: null, room: 0, kids: [], left: edge(s.left), top: edge(s.top), low: y, high: y + h };
      (around?.kids ?? roots).push(p); all.push(p);
      for (let q = around; q && (p.low < q.low || p.high > q.high); q = q.up) { q.low = Math.min(q.low, p.low); q.high = Math.max(q.high, p.high); }
      if (turned) p.inside = tidy(e.innerHTML);
      else if (kind) { p.inside = ''; thing(e, around, kind, x, y, w, h, a, solid); }
      else if (tag === 'svg') p.inside = e.innerHTML;
      else if (tag === 'select') p.inside = `<option>${escape((e as unknown as HTMLSelectElement).selectedOptions[0]?.text ?? '')}</option>`;
      else if (e !== el && s.scrolls && e.scrollHeight > e.clientHeight + 1) {
        const g = this.flow(e, f), wide = e.offsetWidth - e.clientWidth - s.left * 2;
        if (g.w !== e.clientWidth || g.h !== e.clientHeight || g.tall !== e.scrollHeight || g.top !== e.scrollTop) g.stale = true;
        all.push({ el: e, flow: g, x: x + s.left, y: y + s.top, w: e.clientWidth, h: e.clientHeight, solid, bar: s.bar && wide > 3 ? wide / 2 : s.bar });
      } else if (flows(e, s.display, (k) => styleOf(k, k.getAttribute('class') ?? '', s.id).display === 'inline')) {
        p.inside = e.childElementCount ? tidy(e.innerHTML) : escape(e.textContent);
        // letters may turn out a hair wider in a picture, which must not make two lines out of one, or another line out of several
        if (h - s.pad < 1.7 * s.line) p.style += ';white-space:nowrap'; else p.room = HAIR;
        if (e.childElementCount) for (const k of e.querySelectorAll<HTMLElement>(BY_HAND)) { const q = k.getBoundingClientRect(), what = kindOf(k, k.className); if (what && q.width) thing(k, p, what, exact(q.left - ox), exact(q.top - oy), q.width, q.height, a * Number(getComputedStyle(k).opacity), false); }
      } else for (let i = e.children.length - 1; i >= 0; i--) next.push({ e: e.children[i] as HTMLElement, up: p, alpha: a, style: s.id });
      parts.set(`${p.tag}${p.look}|${p.style}|${x}|${y}|${w}|${h}|${p.inside}`, p);
    };
    for (let q = next.pop(); q; q = next.pop()) { visit(q.e, q.up, q.alpha, q.style); if (next.length && performance.now() >= end) return false; }
    this.walk = null; this.turn++;
    const here = new Set(all);
    this.lose(f.all.filter((b) => !here.has(b)));
    f.all = all; f.parts = parts; f.roots = roots;
    this.asked = this.asked.filter((q) => q.flow !== f);
    for (const b of all) if ('kind' in b ? ASKED.has(b.kind) : 'tag' in b && b.tag === 'select') this.asked.push({ el: b.el, t: 'kind' in b ? b : null, flow: f, seen: 'kind' in b ? '' : (b.el as HTMLSelectElement).value });
    this.compare(f);
    if (f.torn) this.clear(f); else this.settle(f);
    return true;
  }
  /** How much of something shines through what lies around it. */
  private fade(el: Element): number { let a = 1; for (let e: Element | null = el; e && e.id !== 'ui'; e = e.parentElement) a *= Number(getComputedStyle(e).opacity); return a; }

  /** How much of a flow is printed at once: far more than is seen, so that somebody can scroll for a while. */
  private reach(f: Flow) { return f.up ? Math.min(Math.ceil(f.tall / EVEN), Math.ceil((2.5 * f.h) / EVEN)) * EVEN : Math.ceil(f.h / EVEN) * EVEN; }
  /** Finds out what has to be printed. */
  private compare(f: Flow) {
    const { parts, done } = f, from = f.from, to = from + this.reach(f), torn: NonNullable<Flow['torn']> = [Infinity, -Infinity, Infinity, -Infinity];
    const add = ({ x, y, w, h }: Part) => { if (y - BRIM > to || y + h + BRIM < from) return; torn[0] = Math.min(torn[0], y - BRIM); torn[1] = Math.max(torn[1], y + h + BRIM); torn[2] = Math.min(torn[2], x - BRIM); torn[3] = Math.max(torn[3], x + w + BRIM); };
    if (parts.size) { for (const [k, p] of parts) if (!done.has(k)) add(p); }
    for (const [k, p] of done) if (!parts.has(k)) add(p);
    f.torn = torn[1] > torn[0] ? torn : null;
  }
  /** What is painted by hand is now as it was when somebody looked last. */
  private settle(f: Flow) {
    const was = f.shown, now = f.all.filter((b): b is Thing | Hatch => 'kind' in b || 'flow' in b);
    f.shown = now;
    for (const b of now) if ('flow' in b) b.flow.at = b;
    this.clear(f);
    if (f.spent) { this.soil(f, 0, 0, f.spent.w, f.spent.h, 6); f.spent = null; }
    if (!was) { this.window(f); return; }
    const old = new Map(was.map((b) => [b.el, b])), fresh = new Map(now.map((b) => [b.el, b])), again = (b: Thing | Hatch) => this.soil(f, b.x, b.y, b.w, b.h, 'flow' in b ? 12 : 6); // with the bar beside it
    for (const b of now) if (!alike(b, old.get(b.el))) again(b);
    for (const b of was) if (!alike(b, fresh.get(b.el))) again(b);
  }

  // ------------------------------------------------------------ printing

  /** Starts with the next picture, if one is needed. */
  private begin(now: number) {
    for (const f of this.flows.values()) {
      if (f.stale || f === this.walk?.flow || (!f.parts.size && !f.done.size)) continue;
      const tall = this.reach(f), end = f.from + tall, near = Math.min(f.h * 0.25, 60), low = Math.max(0, f.top - near), high = Math.min(f.tall, f.top + f.h + near), whole = !f.plate || f.plate.canvas.width < round(Math.ceil(f.w / EVEN) * EVEN) || f.plate.canvas.height < round(tall);
      let from = f.from, y0 = Infinity, y1 = -Infinity, x0 = 0, x1 = f.w;
      if (whole || low < f.from || high > end) {
        from = f.up ? Math.max(0, Math.min(Math.floor((f.top - 0.75 * f.h) / EVEN) * EVEN, Math.ceil(f.tall / EVEN) * EVEN - tall)) : 0;
        // what has been printed already moves over, and the rest is missing
        const kept = !whole && from < end && from + tall > f.from;
        y0 = kept && from >= f.from ? end : from; y1 = kept && from < f.from ? f.from : from + tall;
      } else if (now - f.since < PAUSE) continue;
      if (f.torn) { const [a, b, l, r] = f.torn; if (y1 < y0) { x0 = l; x1 = r; } y0 = Math.min(y0, a); y1 = Math.max(y1, b); }
      if (y1 <= y0) continue;
      this.move(f, from, tall, whole);
      x0 = Math.max(0, Math.floor(x0 / EVEN) * EVEN); x1 = Math.min(Math.ceil(f.w / EVEN) * EVEN, Math.ceil(x1 / EVEN) * EVEN);
      y0 = Math.max(from, Math.floor(y0 / EVEN) * EVEN); y1 = Math.min(from + tall, Math.ceil(y1 / EVEN) * EVEN);
      if (x1 <= x0 || y1 <= y0) { f.torn = null; f.done = f.parts; this.settle(f); continue; }
      f.since = now;
      const img = new Image(), job: Job = { flow: f, parts: f.parts, x: x0, y: y0, w: x1 - x0, h: y1 - y0, img, ready: false, bad: false };
      img.onload = () => { job.ready = true; };
      img.onerror = () => { job.ready = job.bad = true; };
      img.src = this.write(job);
      this.job = job;
      return;
    }
  }
  /** Makes room for another piece of a flow. */
  private move(f: Flow, from: number, tall: number, whole: boolean) {
    const { plate } = f;
    if (whole) f.plate = moved(plate, round(Math.ceil(f.w / EVEN) * EVEN), round(tall), round(f.from) - round(from));
    else if (from !== f.from) moved(plate, plate!.canvas.width, plate!.canvas.height, round(f.from) - round(from));
    f.from = from;
  }
  /** Writes down a piece of a flow, with as much of the style sheet as that needs. */
  private write({ flow: f, x, y, w, h }: Job): string {
    const put = (p: Part, ox: number, oy: number): string => {
      if (p.low - BRIM > y + h || p.high + BRIM < y || (!p.kids.length && (p.x - BRIM > x + w || p.x + p.w + BRIM < x))) return '';
      let inside = p.inside ?? '';
      if (p.inside === null) for (const k of p.kids) inside += put(k, p.x + p.left, p.y + p.top);
      return `<${p.tag}${p.look} style="${p.style}${p.style && !p.style.endsWith(';') ? ';' : ''}left:${p.x - ox}px;top:${p.y - oy}px;width:${p.w + p.room}px;height:${p.h}px">${inside}</${p.tag}>`;
    };
    let body = '', open = '', shut = '';
    for (const p of f.roots) body += put(p, 0, 0);
    // selectors ask what something lies in
    const ui = f.el.closest<HTMLElement>('#ui');
    for (let e: Element | null = f.up && f.el; e && e !== ui; e = e.parentElement) { open = `<${e.localName} class="${e.getAttribute('class') ?? ''} _ a">${open}`; shut += `</${e.localName}>`; }
    body = open + body + shut;
    const there = words(body), key = [...there].sort().join(' '), { css } = Print;
    let rules = css.get(key);
    if (rules === undefined) { if (css.size > 80) css.clear(); css.set(key, (rules = wanted(Print.rules, there))); }
    // letters stand on whole pixels, so it has to be laid out as large as it will be seen
    const size = `width="${w * FINE}" height="${h * FINE}"`, text = `<svg xmlns="http://www.w3.org/2000/svg" class="${headset() ? 'worn' : ''}" ${size}><style>${escape(rules + FIXED)}</style><foreignObject ${size}><div xmlns="http://www.w3.org/1999/xhtml" id="ui" class="_" style="${ui?.getAttribute('style') ?? ''};zoom:${FINE};left:${-x}px;top:${-y}px;width:${Math.ceil(f.w)}px;height:${Math.ceil(Math.max(f.tall, f.h))}px">${body}</div></foreignObject></svg>`;
    return `data:image/svg+xml;charset=utf-8,${text.replace(/[\0-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '').replace(/[%#\n\r\t]/g, (c) => (c === '%' ? '%25' : c === '#' ? '%23' : c === '\t' ? '%09' : '%0A'))}`;
  }
  /** The picture has arrived. */
  private develop({ flow: f, parts, x, y, w, h, img, bad }: Job) {
    const g = f.plate!, at = round(y) - round(f.from);
    g.clearRect(round(x), at, round(w), round(h));
    if (!bad) g.drawImage(img, round(x), at, round(w), round(h));
    f.done = parts;
    this.soil(f, x, y, w, h);
    this.compare(f); // somebody may have looked again meanwhile
    if (!f.torn) this.settle(f);
  }

  // ------------------------------------------------------------ painting

  /** Goes on with the work until it is late, by at least one step. Returns true when the picture has changed. */
  update(now: number, end = performance.now() + SHARE): boolean {
    const { job } = this;
    this.now = now;
    this.hear(this.eye.takeRecords());
    // the first time a new print is shown takes as long again
    if (job?.ready) { const start = performance.now(); this.job = null; this.develop(job); if (performance.now() >= Math.min(end, start + SHARE / 4)) return false; }
    this.ask(now);
    const done = this.spots.length > 0 && this.prepare(now, end) && this.cover(now, end);
    if (done) this.paint(now);
    // when that has taken all the time there is, the rest waits for once
    this.waited = !this.waited && performance.now() >= end;
    if (this.waited) return done;
    if (!this.job && !job) this.begin(now);
    end = Math.max(end, performance.now() + SHARE / 4);
    while (this.look(now, end) && performance.now() < end);
    this.ahead(now, end);
    return done;
  }
  private waited = false;
  /** Looks after whatever does not say that it has changed. */
  private ask(now: number) {
    const seen = (f: Flow, t: Thing) => t.y < f.top + f.h && t.y + t.h > f.top;
    for (const q of this.asked) {
      const { t, flow: f } = q, e = q.el as HTMLInputElement, on = document.activeElement === e;
      if (t?.kind === 'canvas' && !seen(f, t)) continue;
      const is = t?.kind === 'canvas' ? `${Math.floor(now / SLOW)}` : t?.kind !== 'field' ? e.value : `${e.value}|${on ? `${e.selectionStart}|${e.selectionEnd}|${now % 1060 < 660}` : ''}`;
      if (is === q.seen) continue;
      q.seen = is;
      if (!t) f.stale = true; else if (f.shown) this.soil(f, t.x, t.y, t.w, t.h, 6);
    }
    const step = Math.floor(now / STEP);
    if (step === this.step) return;
    this.step = step;
    for (const t of this.slow) if (this.things.get(t.el) === t) this.touch(t);
    this.slow.clear();
    for (const f of this.flows.values()) for (const b of f.shown ?? []) if ('runed' in b && b.runed && seen(f, b)) this.soil(f, b.x, b.y, b.w, b.h);
  }
  private step = -1;
  /** Somebody is about to press something, and that has to be what is there now. */
  catchUp() {
    this.hear(this.eye.takeRecords());
    if (this.walk) this.go(this.walk, Infinity);
    for (const f of this.flows.values()) if (this.calls(f)) { this.enter(f); this.go(this.walk!, Infinity); }
  }

  /** Lays out everything that has to be painted, as far as there is time for it. Returns true when all of that is there. */
  private prepare(now: number, end: number): boolean {
    const { painter, spots } = this, { age } = painter;
    this.spots = few(spots);
    for (const f of this.flows.values()) {
      if (!f.shown || (f.up && !f.at)) continue;
      if (f.up) this.room(f);
      const [low, high] = strips(f), all = f.up ? f.raw.filter((s) => s.y < high && s.y + s.h > low) : this.spots, x = f.up ? 0 : round(f.x), y = f.up ? 0 : round(f.y);
      if (!all.length) continue;
      for (const t of f.shown) if ('kind' in t && (!f.up || (t.y * FINE < high && (t.y + t.h) * FINE > low)) && all.some((s) => meets(s, x + round(t.x), y + round(t.y), round(t.w), round(t.h))) && !painter.prepare(t, now, end)) return false;
    }
    // where there was not enough room for it, it is tried once more on an empty tray
    if (painter.age !== age && this.tries++ < 2) return false;
    this.tries = 0;
    return true;
  }
  /** Lays out what will be painted as soon as the print of it is there. */
  private ahead(now: number, end: number) {
    for (const f of this.flows.values()) if (f.torn || !f.shown) for (const t of f.all) if ('kind' in t && t.y < f.top + f.h && t.y + t.h > f.top && !this.painter.prepare(t, now, end)) return;
  }
  /** Makes sure that there is a canvas for what is seen of something that is scrolled, and for as much again around that. */
  private room(f: Flow) {
    const w = round(f.w), see = round(f.h), low = round(f.top), all = round(f.tall) + 1, h = Math.max(see, Math.min(all, round(2.5 * f.h))), old = f.skin?.canvas;
    if (old && old.width === w && old.height === h && low >= f.base && low + see <= f.base + h) return;
    const base = Math.max(0, Math.min(low - Math.round(0.75 * see), all - h)), end = base + h, has = old?.width === w ? [f.base, f.base + old.height] as const : [end, end] as const;
    f.skin = moved(f.skin, w, h, f.base - base);
    f.base = base;
    // what comes from above, and what comes from below
    f.raw = few([...f.raw, { x: 0, y: base, w, h: Math.min(has[0], end) - base }, { x: 0, y: Math.max(has[1], base), w, h: end - Math.max(has[1], base) }].filter((s) => s.h > 0 && s.y < end && s.y + s.h > base));
  }
  /** Paints what is seen of everything that is scrolled, one strip after the other, until it is late. Returns true when all of it is there. */
  private cover(now: number, end: number): boolean {
    let one = false;
    for (const f of this.flows.values()) {
      if (!f.up || !f.shown || !f.at) continue;
      const [low, high] = strips(f), g = f.skin!;
      for (let i = 0; (i = f.raw.findIndex((s) => s.y < high && s.y + s.h > low)) >= 0; one = true) {
        if (one && performance.now() >= end) return false;
        const { x, y, w, h } = f.raw[i]!, top = Math.floor(Math.max(y, low) / BAND) * BAND, a = Math.max(y, top), b = Math.min(y + h, top + BAND);
        f.raw.splice(i, 1, ...[{ x, y, w, h: a - y }, { x, y: b, w, h: y + h - b }].filter((s) => s.h > 0));
        this.lay(g, f, 0, -f.base, { x, y: a - f.base, w, h: b - a }, now);
      }
    }
    return true;
  }
  private paint(now: number) {
    const { spots } = this;
    this.spots = [];
    for (const s of spots) { this.g.clearRect(s.x, s.y, s.w, s.h); for (const f of this.roots) if (f.shown) this.lay(this.g, f, round(f.x), round(f.y), s, now); }
  }
  /** Paints a place of a flow that begins there on a canvas. */
  private lay(g: Canvas, f: Flow, x: number, y: number, s: Spot, now: number) {
    const { plate } = f, own = g === f.skin;
    g.save(); g.beginPath(); g.rect(s.x, s.y, s.w, s.h); g.clip();
    if (own) g.clearRect(s.x, s.y, s.w, s.h);
    if (plate) part(g, plate.canvas, x, y + round(f.from), s, round(f.w), round(this.reach(f)));
    for (const t of f.shown!) {
      const l = x + round(t.x), u = y + round(t.y), w = round(t.w), h = round(t.h);
      if (!meets(s, l, u, w, h)) continue;
      if ('kind' in t) this.painter.paint(g, t, l, u, now); else if (!own) this.through(t, l, u, w, h, s);
    }
    g.restore();
  }
  /** Something that is scrolled, as it is seen through its window there. */
  private through({ flow: f, bar }: Hatch, x: number, y: number, w: number, h: number, s: Spot) {
    const { g } = this, a = Math.max(s.x, x), b = Math.max(s.y, y), c = { x: a, y: b, w: Math.min(s.x + s.w, x + w) - a, h: Math.min(s.y + s.h, y + h) - b }, top = y - round(f.top);
    if (!f.shown || !f.skin) return;
    if (c.w > 0 && c.h > 0) {
      part(g, f.skin.canvas, x, top + f.base, c);
      for (const t of f.shown) if ('flow' in t) this.through(t, x + round(t.x), top + round(t.y), round(t.w), round(t.h), c);
    }
    if (bar === null || c.h <= 0) return;
    const long = Math.max(24, (h * f.h) / f.tall), at = y + ((h - long) * f.top) / Math.max(1, f.tall - f.h);
    g.beginPath(); g.roundRect(x + w + round(bar) - 2, at, 5, long, 2.5); g.fillStyle = 'rgba(236, 229, 211, .28)'; g.fill();
  }

  // ------------------------------------------------------------ for whoever points at it

  /** What lies there, on the page. */
  at(x: number, y: number): Element | null {
    for (let i = this.roots.length - 1; i >= 0; i--) { const f = this.roots[i]!, e = struck(f, x - f.x, y - f.y); if (e) return this.deeper(e, x, y); }
    return null;
  }
  /** Something that went into the picture in one piece may still have several in it. */
  private deeper(e: Element, x: number, y: number): Element {
    for (const k of [...e.children].reverse()) { if (this.flows.has(k) || this.things.has(k)) continue; const r = k.getBoundingClientRect(); if (x >= r.left && y >= r.top && x < r.right && y < r.bottom && k.checkVisibility({ visibilityProperty: true }) && getComputedStyle(k).pointerEvents !== 'none') return this.deeper(k, x, y); }
    return e;
  }
  /** Where something is to be seen, in pixels of the picture. null: nowhere. */
  place(e: Element): Spot | null {
    const r = e.getBoundingClientRect();
    let { left: a, top: b, right: c, bottom: d } = r;
    for (let f = this.flowOf(e.parentElement); f?.up; f = f.up) { const q = f.el.getBoundingClientRect(); a = Math.max(a, q.left); b = Math.max(b, q.top); c = Math.min(c, q.right); d = Math.min(d, q.bottom); }
    return c > a && d > b ? { x: a * FINE, y: b * FINE, w: (c - a) * FINE, h: (d - b) * FINE } : null;
  }
  /** What somebody scrolls who points at this, or the largest there is. */
  scroller(e: Element | null): HTMLElement | null {
    const f = this.flowOf(e);
    if (f?.up) return f.el;
    let best: Flow | null = null;
    for (const q of this.flows.values()) if (q.up && q.at && (!best || q.w * q.h > best.w * best.h)) best = q;
    return best?.el ?? null;
  }
  /** Scrolls it by so many pixels of the page. Returns false when there is nothing left to scroll. */
  scroll(el: HTMLElement, by: number): boolean {
    const f = this.flows.get(el), was = el.scrollTop;
    el.scrollTop += by;
    if (!f || el.scrollTop === was) return false;
    f.top = el.scrollTop; this.turn++;
    if ((f.low > 0 && f.top - f.h < f.low) || (f.high < f.tall && f.top + 2 * f.h > f.high)) f.stale = true;
    this.window(f);
    el.dispatchEvent(new Event('scroll'));
    return true;
  }
}
