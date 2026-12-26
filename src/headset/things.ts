import { iconOf, largeOf, pictureOf } from '../ui/dom.ts';

// What is painted by hand over a picture of the page: whatever changes all the time, like slots, bars and what somebody writes, and what such a picture cannot
// show, like canvases. Places are in pixels of the page, and `FINE` makes pixels of the picture out of them.

export type Canvas = CanvasRenderingContext2D;
/** Pixels of the picture for each one of the page. */
export const FINE = 1.25;

export interface Box { readonly x: number; readonly y: number; readonly w: number; readonly h: number; /** A pointer does not go through it. */ readonly solid: boolean }
export type Kind = 'slot' | 'icon' | 'portrait' | 'canvas' | 'field' | 'slider' | 'words' | 'gauge' | 'needle' | 'bars';
export interface Thing extends Box {
  readonly el: HTMLElement; readonly kind: Kind; readonly alpha: number;
  /** The classes of what it lies in: an offer nobody can pay for has pale things in it. */
  readonly within: string;
  /** What it is put together from, null as long as nobody has looked, and when that was. */
  pieces: Piece[] | null; age: number;
  /** Where it gleams, if it is enchanted, and what in it still has to have its picture taken. */
  runed: Spot | null; waits: string | null;
}
interface Spot { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
/** A part of the tray, and where that goes: in pixels of the picture, from the corner of the thing. */
interface Piece { readonly from: Spot; readonly x: number; readonly y: number; readonly w: number; readonly h: number; readonly alpha: number }

const has = (cls: string, what: string) => ` ${cls} `.includes(` ${what} `);
/** How something is painted by hand. null: it goes into the picture with everything else. */
export function kindOf(el: Element, cls: string): Kind | null {
  if (has(cls, 'slot') || has(cls, 'ware')) return 'slot';
  if (has(cls, 'icon')) return el.hasAttribute('data-of') ? 'portrait' : 'icon';
  switch (el.localName) { case 'canvas': return 'canvas'; case 'output': return 'words'; case 'input': return (el as HTMLInputElement).type === 'range' ? 'slider' : 'field'; }
  if ((has(cls, 'arrow') || has(cls, 'flame')) && el.childElementCount > 1) return 'gauge';
  if (has(cls, 'point')) return 'needle';
  return has(cls, 'meter') || (has(cls, 'line') && el.firstElementChild?.localName === 'b') ? 'bars' : null;
}
/** Everything of that kind, for whoever wants to know what a change belongs to. */
export const BY_HAND = '.icon, canvas, output, input, .arrow, .flame, .point, .meter, .line';

/** Small pictures that are needed again and again, side by side on one canvas: from there they go wherever they belong in no time. */
class Tray {
  readonly canvas = document.createElement('canvas');
  /** Goes up when it was full and has been cleared. */
  age = 1;
  private readonly g: Canvas;
  private readonly all = new Map<string, Spot>();
  private x = 0;
  private y = 0;
  private tall = 0;
  constructor(w: number, h: number) { this.canvas.width = w; this.canvas.height = h; this.g = this.canvas.getContext('2d')!; this.canvas.addEventListener('contextrestored', () => this.clear()); }
  private clear() { this.all.clear(); this.g.clearRect(0, 0, this.canvas.width, this.canvas.height); this.x = this.y = this.tall = 0; this.age++; }
  find(key: string): Spot | undefined { return this.all.get(key); }
  get(key: string, w: number, h: number, paint: (g: Canvas) => void): Spot {
    const { g, canvas } = this, old = this.all.get(key);
    if (old) return old;
    if (this.x + w > canvas.width) { this.x = 0; this.y += this.tall + 1; this.tall = 0; }
    if (this.y + h > canvas.height) this.clear();
    const s = { x: this.x, y: this.y, w, h };
    this.x += w + 1; this.tall = Math.max(this.tall, h);
    this.all.set(key, s);
    g.save(); g.translate(s.x, s.y); g.beginPath(); g.rect(0, 0, w, h); g.clip(); g.imageSmoothingQuality = 'high'; paint(g); g.restore();
    return s;
  }
}

/** Letters as the style sheet wants them. */
interface Letters { readonly name: string; readonly font: string; readonly size: number; readonly fill: string; /** How far they reach above the line and below it. */ readonly up: number; readonly low: number }
/** How the slots of one kind look, wherever they lie. */
interface Look { readonly name: string; readonly fill: string; readonly lines: string; readonly round: number; readonly alpha: number; readonly em: number; icon: { x: number; y: number; w: number; alpha: number; raised: boolean } | null; n: Letters | null }

const px = (v: string) => parseFloat(v) || 0, clear = (colour: string) => colour === 'transparent' || colour.endsWith(', 0)');
const LINE = /(rgba?\([^)]*\)) (-?[\d.]+)px (-?[\d.]+)px ([\d.]+)px (-?[\d.]+)px( inset)?/g;
/** Steps in which the gleam goes over whatever is enchanted, and milliseconds for each of them: every one hands the whole picture to the graphics chip again. */
const STEPS = 35;
export const STEP = 125;
/** How large the gleam is painted, whatever size it is shown at. */
const GLEAM = 32;

export class Painter {
  /** Furniture that has had no picture taken so far, what is wanted last at the end. Large pictures have a name of their own. */
  readonly missing = new Map<string, { readonly key: string; readonly big: boolean }>();
  private readonly tray = new Tray(2048, 1024);
  private looks = new WeakMap<Element, Map<string, Look>>();
  private letters = new WeakMap<Element, { readonly cls: string; readonly l: Letters }>();
  /** Long names are slow to look for, so all of them have a short one as well. */
  private readonly names = new Map<string, string>();

  get age() { return this.tray.age; }
  private name(long: string) { let s = this.names.get(long); if (!s) this.names.set(long, (s = `${this.names.size}`)); return s; }
  /** Everything may look different now. */
  forget() { this.looks = new WeakMap(); this.letters = new WeakMap(); }

  // ------------------------------------------------------------ small pictures

  private measure(e: Element): Letters {
    const s = getComputedStyle(e), size = px(s.fontSize) * FINE, font = `${s.fontStyle} ${s.fontWeight} ${size}px ${s.fontFamily}`, g = this.tray.canvas.getContext('2d')!;
    g.font = font;
    const m = g.measureText('0');
    return { name: this.name(`${font}|${s.color}`), font, size, fill: s.color, up: m.fontBoundingBoxAscent, low: m.fontBoundingBoxDescent };
  }
  /** The same for a field, which is asked for them again and again. */
  private write(e: Element): Letters {
    const cls = `${e.className}|${e.parentElement!.className}`, was = this.letters.get(e), l = was?.cls === cls ? was.l : this.measure(e);
    if (l !== was?.l) this.letters.set(e, { cls, l });
    return l;
  }
  private want(key: string, big = false) { const name = big ? `${key} large` : key; this.missing.delete(name); this.missing.set(name, { key, big }); this.lacks = name; }
  /** A thing, with a shadow under it if it lies in a slot. null: it has no picture yet. */
  private thing(key: string, size: number, how: 'flat' | 'raised' | 'grey', drop = 0): Spot | null {
    const p = pictureOf(key, false);
    if (!p) { this.want(key); return null; }
    return this.tray.get(`${key}|${size}|${how}`, size, size + 3, (g) => {
      const put = (y: number) => g.drawImage(p.from, p.x, p.y, p.size, p.size, 0, y, size, size);
      if (how === 'raised') { put(drop); g.globalCompositeOperation = 'source-in'; g.fillStyle = 'rgba(0, 0, 0, .45)'; g.fillRect(0, 0, size, size + 3); g.globalCompositeOperation = 'source-over'; }
      if (how === 'grey') g.filter = 'grayscale(1)';
      put(0);
    });
  }
  /** An empty slot. */
  private frame({ name, fill, lines, round }: Look, w: number, h: number): Spot | null {
    if (!name) return null;
    return this.tray.get(`${name}|${w}|${h}`, w, h, (g) => {
      g.beginPath(); g.roundRect(0, 0, w, h, round); g.clip();
      g.fillStyle = fill; g.fillRect(0, 0, w, h);
      g.fillStyle = '#000';
      // what lies around a hole throws its shadow into it. It stands so far off to the side that nothing but the shadow is seen
      const far = 4 * w;
      for (const [, colour, x, y, soft, wide, inset] of [...lines.matchAll(LINE)].reverse()) {
        if (!inset) continue;
        const k = Number(wide) * FINE;
        g.shadowColor = colour!; g.shadowBlur = Number(soft) * FINE; g.shadowOffsetX = far + Number(x) * FINE; g.shadowOffsetY = Number(y) * FINE;
        g.beginPath(); g.rect(-far - w, -h, 3 * w, 3 * h); g.roundRect(k - far, k, w - 2 * k, h - 2 * k, Math.max(0, round - k)); g.fill('evenodd');
      }
    });
  }
  /** How many there are. */
  private number(text: string, { name, font, fill, up, low }: Letters): Spot {
    const key = `${text}|${name}`, was = this.tray.find(key), g = this.tray.canvas.getContext('2d')!;
    if (was) return was;
    g.font = font;
    const w = Math.ceil(g.measureText(text).width) + 8, h = Math.ceil(up + low) + 8;
    return this.tray.get(key, w, h, (g) => {
      g.font = font; g.textBaseline = 'alphabetic';
      const at = 4 + up;
      g.shadowColor = '#000'; g.shadowBlur = 4 * FINE; g.shadowOffsetY = 2 * FINE; g.fillText(text, 4, at);
      g.shadowColor = 'transparent'; g.fillStyle = '#000';
      for (const [x, y] of [[0, 1], [1, 0], [-1, 0], [0, -1]] as const) g.fillText(text, 4 + x * FINE, at + y * FINE);
      g.fillStyle = fill; g.fillText(text, 4, at);
    });
  }
  /** What is enchanted gleams along its outline. */
  private gleam(key: string, step: number): Spot | null {
    const p = pictureOf(key, false);
    return p && this.tray.get(`${key}|gleam|${step}`, GLEAM, GLEAM, (g) => {
      g.drawImage(p.from, p.x, p.y, p.size, p.size, 0, 0, GLEAM, GLEAM);
      g.globalCompositeOperation = 'source-in';
      // the same as in the style sheet: a band of light at 112 degrees, over three times as wide as the thing, which wanders from right to left
      const wide = 3.2 * GLEAM, x = (1.18 - (1.36 * step) / STEPS) * (GLEAM - wide), a = (112 * Math.PI) / 180, l = (wide * Math.sin(a) + GLEAM * Math.abs(Math.cos(a))) / 2, dx = Math.sin(a) * l, dy = -Math.cos(a) * l;
      const band = g.createLinearGradient(x + wide / 2 - dx, GLEAM / 2 - dy, x + wide / 2 + dx, GLEAM / 2 + dy);
      for (const [k, c] of [[0.36, 'rgba(140, 92, 255, .2)'], [0.46, 'rgba(162, 114, 255, .82)'], [0.51, 'rgba(148, 210, 255, .86)'], [0.56, 'rgba(162, 114, 255, .82)'], [0.66, 'rgba(140, 92, 255, .2)']] as const) band.addColorStop(k, c);
      g.fillStyle = band; g.fillRect(0, 0, GLEAM, GLEAM);
    });
  }

  // ------------------------------------------------------------ slots and icons

  /** All slots with the same classes in the same place look the same, so the page is asked only once. */
  private look(el: HTMLElement): Look {
    const up = el.parentElement!, cls = `${up.className}|${el.className}`;
    let all = this.looks.get(up), l = all?.get(cls);
    if (!all) this.looks.set(up, (all = new Map()));
    if (!l) { const s = getComputedStyle(el), { backgroundColor: fill, boxShadow: lines } = s, round = px(s.borderTopLeftRadius) * FINE; all.set(cls, (l = { name: clear(fill) && !lines.includes('inset') ? '' : this.name(`${fill}|${lines}|${round}`), fill, lines, round, alpha: Number(s.opacity), em: px(s.fontSize) * FINE, icon: null, n: null })); }
    return l;
  }
  private lacks: string | null = null;
  /** Looks at what lies in it, and lays out the pictures for that. All of them have to be there before the first one is used, or the tray would be copied each time. Returns false when it is too late for that. */
  prepare(t: Thing, now: number, end: number): boolean {
    // what has just been taken off the page is still to be seen until there is a new print of it
    if ((t.kind !== 'slot' && t.kind !== 'icon') || !t.el.isConnected) return true;
    if (!t.pieces || t.age !== this.tray.age) { if (performance.now() >= end) return false; this.compose(t); }
    if (t.runed) this.gleam(this.key(t), Math.floor(now / STEP) % STEPS);
    return true;
  }
  private compose(t: Thing) {
    const { el, kind } = t, { age } = this.tray, out: Piece[] = [], w = Math.round(t.w * FINE), h = Math.round(t.h * FINE), put = (from: Spot | null, x: number, y: number, alpha = 1, wide = from?.w ?? 0, tall = from?.h ?? 0) => { if (from) out.push({ from, x: Math.round(x), y: Math.round(y), w: wide, h: tall, alpha }); };
    t.runed = null; this.lacks = null;
    if (kind === 'icon') {
      const key = iconOf(el);
      if (key) put(this.thing(key, w, getComputedStyle(el).filter === 'none' ? 'flat' : 'raised', 2), 0, 0);
      if (key && has(el.className, 'runed')) t.runed = { x: 0, y: 0, w, h };
    } else {
      const l = this.look(el);
      put(this.frame(l, w, h), 0, 0, l.alpha);
      for (const k of el.children as HTMLCollectionOf<HTMLElement>) {
        const cls = k.getAttribute('class') ?? '';
        if (has(cls, 'icon')) {
          // furniture in a long list only has a name until somebody sees it
          const key = el.getAttribute('data-key') ?? iconOf(k);
          if (!key) continue;
          // right between two pixels it takes the first one, whichever slot is asked: the page counts a little differently in each of them
          if (!l.icon) { const s = getComputedStyle(k), a = k.getBoundingClientRect(), b = el.getBoundingClientRect(), at = (v: number) => Math.round(v * FINE - 0.05); l.icon = { x: at(a.left - b.left), y: at(a.top - b.top), w: Math.round(a.width * FINE), alpha: Number(s.opacity), raised: s.filter !== 'none' }; }
          const { x, y, w: size, alpha, raised } = l.icon;
          put(this.thing(key, size, raised ? 'raised' : 'flat', l.em * 0.12), x, y, l.alpha * alpha);
          if (has(cls, 'runed')) t.runed = { x, y, w: size, h: size };
        } else if (cls === 'n') {
          const { size, up, low } = (l.n ??= this.measure(k)), s = this.number(k.textContent, l.n);
          put(s, w - size * 0.3 - s.w + 4, h - size * 0.68 - (up + low) / 2 - 4, l.alpha);
        } else if (cls === 'wear') {
          const b = k.firstElementChild as HTMLElement, wide = Math.round(w * 0.76), tall = Math.round(l.em * 0.2), full = (wide * px(b.style.width)) / 100;
          put(this.tray.get(`wear|${b.style.background}|${wide}|${tall}`, wide, tall, (g) => {
            g.beginPath(); g.roundRect(0, 0, wide, tall, tall / 2); g.clip(); g.fillStyle = 'rgba(0, 0, 0, .7)'; g.fillRect(0, 0, wide, tall);
            g.beginPath(); g.roundRect(0, 0, full, tall, tall / 2); g.fillStyle = b.style.background; g.fill();
          }), w * 0.12, h * 0.92 - tall, l.alpha);
        } else if (cls === 'hues') {
          const all = ([...k.children] as HTMLElement[]).map((b) => b.style.background), r = l.em * 0.25, step = l.em * 0.62;
          put(this.tray.get(`hues|${all.join()}|${r}`, Math.ceil(step * all.length + 8), Math.ceil(r * 2 + 8), (g) => all.forEach((c, i) => {
            const at = 4 + r + i * step;
            g.beginPath(); g.arc(at, 4 + r, r + FINE, 0, 7); g.fillStyle = 'rgba(0, 0, 0, .65)'; g.shadowColor = 'rgba(255, 246, 220, .5)'; g.shadowBlur = l.em * 0.35; g.fill();
            g.shadowColor = 'transparent'; g.beginPath(); g.arc(at, 4 + r, r, 0, 7); g.fillStyle = c; g.fill();
          })), l.em * 0.3 - 4, l.em * 0.3 - 4, l.alpha);
        } else if (has(cls, 'glyph') && k.style.display !== 'none') {
          const inner = k.querySelector('.icon'), key = inner && iconOf(inner), s = getComputedStyle(k), size = Math.round(w * (inner ? 0.68 : 0.56)), at = Math.round((w - size) / 2);
          if (s.display === 'none') continue;
          put(key ? this.thing(key, size, 'grey') : inner ? null : this.tray.get(`${k.innerHTML}|${size}`, size, size, (g) => { g.fillStyle = s.color; sign(g, k, size, size); }), at, at, l.alpha * Number(s.opacity));
        }
      }
    }
    t.pieces = out; t.age = age; t.waits = this.lacks; // if the tray has been cleared meanwhile, the first ones are gone
  }

  // ------------------------------------------------------------ onto the picture

  /** Paints it with its corner there. */
  paint(g: Canvas, t: Thing, x: number, y: number, now: number) {
    const w = Math.round(t.w * FINE), h = Math.round(t.h * FINE);
    g.globalAlpha = t.alpha;
    if (t.kind === 'slot' || t.kind === 'icon') {
      const { canvas } = this.tray;
      if (t.age === this.tray.age) for (const { from: f, x: dx, y: dy, w: dw, h: dh, alpha } of t.pieces ?? []) { g.globalAlpha = t.alpha * alpha; g.drawImage(canvas, f.x, f.y, f.w, f.h, x + dx, y + dy, dw, dh); }
      if (t.runed) this.shine(g, t, t.runed, x, y, now);
    } else { this.lacks = null; g.save(); this[t.kind](g, t.el, x, y, w, h, now); g.restore(); t.waits = this.lacks; }
    g.globalAlpha = 1;
  }
  private key(t: Thing) { return (t.kind === 'icon' ? iconOf(t.el) : t.el.dataset.key ?? iconOf(t.el.querySelector(':scope > .icon')!)) ?? ''; }
  private shine(g: Canvas, t: Thing, at: Spot, x: number, y: number, now: number) {
    const f = this.gleam(this.key(t), Math.floor(now / STEP) % STEPS);
    if (!f) return;
    g.globalAlpha = t.alpha; g.globalCompositeOperation = 'screen';
    g.drawImage(this.tray.canvas, f.x, f.y, f.w, f.h, x + at.x, y + at.y, at.w, at.w);
    g.globalCompositeOperation = 'source-over';
  }

  private portrait(g: Canvas, el: HTMLElement, x: number, y: number, w: number, h: number) {
    const key = el.dataset.of!, from = largeOf(key), small = from ? null : pictureOf(key, false);
    if (!from) this.want(key, true);
    g.shadowColor = 'rgba(0, 0, 0, .35)'; g.shadowBlur = w * 0.03; g.shadowOffsetY = w * 0.043; g.imageSmoothingQuality = 'high';
    if (from) g.drawImage(from, x, y, w, h); else if (small) g.drawImage(small.from, small.x, small.y, small.size, small.size, x, y, w, h);
  }
  private canvas(g: Canvas, el: HTMLElement, x: number, y: number, w: number, h: number) {
    const from = el as HTMLCanvasElement, s = getComputedStyle(el), up = getComputedStyle(el.parentElement!), own = px(s.borderTopLeftRadius) * FINE, round = up.overflow === 'hidden' ? px(up.borderTopLeftRadius) * FINE : 0;
    if (!from.width || !from.height) return;
    g.beginPath(); g.roundRect(x, y, w, h, own || [round, round, 0, 0]); g.clip(); g.imageSmoothingQuality = 'high';
    g.drawImage(from, x, y, w, h);
  }
  private words(g: Canvas, el: HTMLElement, x: number, y: number, w: number, h: number) {
    const l = this.write(el);
    g.font = l.font; g.fillStyle = l.fill; g.textAlign = 'right';
    g.fillText(el.textContent, x + w, stands(l, y, h));
  }
  /** What somebody has written, with a caret where they go on, or what the field is for. */
  private field(g: Canvas, el: HTMLElement, x: number, y: number, w: number, h: number, now: number) {
    const f = el as HTMLInputElement, l = this.write(f), s = getComputedStyle(f), left = px(s.paddingLeft) * FINE, room = w - left - px(s.paddingRight) * FINE, writes = document.activeElement === f, middle = s.textAlign === 'center', text = f.type === 'password' ? '•'.repeat(f.value.length) : f.value;
    if (writes) {
      const round = px(s.borderTopLeftRadius) * FINE;
      if (has(f.className, 'line')) { g.beginPath(); g.roundRect(x, y, w, h, round); g.fillStyle = s.backgroundColor; g.fill(); }
      g.beginPath(); g.roundRect(x - 1, y - 1, w + 2, h + 2, round + 1); g.strokeStyle = '#cf8a50'; g.lineWidth = 2 * FINE; g.stroke();
    }
    g.beginPath(); g.rect(x + left - 1, y, room + 2, h); g.clip();
    g.font = l.font;
    const upTo = (n: number | null) => g.measureText(text.slice(0, n ?? text.length)).width, wide = upTo(null), at = upTo(f.selectionEnd), line = stands(l, y, h);
    // the end of a long line is where somebody writes
    const from = x + left + (wide > room ? Math.min(0, Math.max(room - wide, room * 0.8 - at)) : middle ? (room - wide) / 2 : 0);
    if (writes && f.selectionStart !== f.selectionEnd) { const a = upTo(f.selectionStart); g.fillStyle = 'rgba(56, 112, 190, .62)'; g.fillRect(from + a, line - l.up, at - a, l.up + l.low); }
    if (text) { g.fillStyle = l.fill; g.fillText(text, from, line); } else if (f.placeholder) { g.fillStyle = getComputedStyle(f, '::placeholder').color; g.textAlign = middle ? 'center' : 'left'; g.fillText(f.placeholder, middle ? x + w / 2 : x + left, line); }
    if (writes && now % 1060 < 660) { g.fillStyle = l.fill; g.fillRect(Math.round(from + at - 1), line - l.up, 2, l.up + l.low); }
  }
  private slider(g: Canvas, el: HTMLElement, x: number, y: number, w: number, h: number) {
    const f = el as HTMLInputElement, low = Number(f.min || 0), share = (Number(f.value) - low) / (Number(f.max || 100) - low || 1), tall = 8 * FINE, r = 8 * FINE, at = x + r + (w - 2 * r) * share, top = y + (h - tall) / 2, accent = getComputedStyle(f).accentColor;
    g.beginPath(); g.roundRect(x + 0.5, top + 0.5, w - 1, tall - 1, tall / 2); g.fillStyle = '#3b3b3b'; g.fill(); g.strokeStyle = '#858585'; g.lineWidth = 1; g.stroke();
    g.beginPath(); g.roundRect(x, top, at - x, tall, tall / 2); g.fillStyle = accent === 'auto' ? '#cf8a50' : accent; g.fill();
    g.beginPath(); g.arc(at, y + h / 2, r, 0, 7); g.fill();
  }
  /** An arrow or a flame that fills up. */
  private gauge(g: Canvas, el: HTMLElement, x: number, y: number, w: number, h: number) {
    const [base, full] = el.children as HTMLCollectionOf<HTMLElement>, down = has(el.className, 'down'), share = (name: string) => (el.style.getPropertyValue(name) ? px(el.style.getPropertyValue(name)) / 100 : 0);
    g.translate(x + w / 2, y + h / 2);
    if (down) { g.rotate(Math.PI / 2); [w, h] = [h, w]; }
    g.translate(-w / 2, -h / 2);
    g.fillStyle = getComputedStyle(base!).color; sign(g, base!, w, h);
    g.beginPath(); g.rect(0, h * share('--top'), w * (1 - share('--left')), h); g.clip();
    g.fillStyle = getComputedStyle(full!).color; sign(g, full!, w, h);
  }
  /** A small arrow that points the way. */
  private needle(g: Canvas, el: HTMLElement, x: number, y: number, w: number, h: number) {
    const { visibility, transform } = el.style;
    if (visibility === 'hidden') return;
    g.translate(x + w / 2, y + h / 2); g.rotate((px(transform.replace('rotate(', '')) * Math.PI) / 180); g.translate(-w / 2, -h / 2);
    g.fillStyle = getComputedStyle(el).fill; sign(g, el, w, h);
  }
  /** Bars that say how much there is of something. */
  private bars(g: Canvas, el: HTMLElement, x: number, y: number, w: number, h: number) {
    const all = el.getBoundingClientRect();
    if (getComputedStyle(el).overflowY === 'hidden') { g.beginPath(); g.roundRect(x, y, w, h, Math.min(w, h) / 2); g.clip(); }
    for (const e of [el, ...el.children]) {
      const r = e === el ? all : e.getBoundingClientRect(), s = getComputedStyle(e), wide = Math.min(r.width * FINE, w), tall = r.height * FINE, round = Math.min(tall, wide) / 2;
      if (clear(s.backgroundColor) || !wide) continue;
      g.beginPath(); g.roundRect(x + (r.left - all.left) * FINE, y + (r.top - all.top) * FINE, wide, tall || h, round); g.fillStyle = s.backgroundColor; g.fill();
    }
  }
}

/** Where a line of letters stands that the page puts in the middle of a box. */
const stands = ({ up, low }: Letters, y: number, h: number) => Math.round(y + (h + up - low - 1) / 2);
/** Fills in a sign of the page, as large as it fits in there. */
function sign(g: Canvas, svg: Element, w: number, h: number) {
  const [, , vw = 24, vh = 24] = (svg.getAttribute('viewBox') ?? '').split(' ').map(Number), k = Math.min(w / vw, h / vh);
  g.save(); g.translate((w - vw * k) / 2, (h - vh * k) / 2); g.scale(k, k);
  for (const p of svg.querySelectorAll('path')) g.fill(new Path2D(p.getAttribute('d')!));
  g.restore();
}
