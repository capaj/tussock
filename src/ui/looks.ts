import { AVATARS, BEARDS, CLOTHS, EYES, FRAMES, HAIRS, HATS, SKINS, TINTS, TWEEDS, WEARS, bit, pack, same, surprise, type Extra, type Look } from '../entity/look.ts';
import type { Part, Sitter } from '../entity/sitter.ts';
import type { Shot, Studio } from '../render/studio.ts';
import { bounds, button, h } from './h.ts';
import type { Sheet } from './windows.ts';

/** Where a look comes from and goes to. */
export interface Wardrobe {
  /** What the player looks like. */
  readonly look: Look;
  /** Keeps what they have chosen, and tells everybody. */
  dress(look: Look): void;
  /** Takes the little pictures. */
  readonly studio: Studio;
}

type Framing = Omit<Shot, 'look'>;
/** How the pictures are taken. */
const HEAD: Framing = { y: 1.60, half: 0.40, turn: 0.42 }, HAIR: Framing = { y: 1.60, half: 0.42, turn: 0.62 }, FACE: Framing = { y: 1.56, half: 0.31, turn: 0.34 }, HAT: Framing = { y: 1.66, half: 0.42, turn: 0.42 }, BODY: Framing = { y: 0.93, half: 1.03, turn: 0.42 };
/** Hats, and everything one has or has not, with the side it shows itself on. */
const BITS: readonly { name: Extra; label: string; shot: Framing; part: Part; face?: boolean; behind?: boolean }[] = [
  { name: 'Freckles', label: 'Freckles', shot: FACE, part: 'head', face: true }, { name: 'Glasses', label: 'Glasses', shot: FACE, part: 'head', face: true }, { name: 'Earrings', label: 'Earrings', shot: { ...FACE, turn: 0.8 }, part: 'head', face: true },
  { name: 'Scarf', label: 'Scarf', shot: { y: 1.28, half: 0.42, turn: 0.3 }, part: 'whole' }, { name: 'Gloves', label: 'Gloves', shot: { y: 0.86, x: 0.05, half: 0.42, turn: 0.5 }, part: 'whole' }, { name: 'Satchel', label: 'Satchel', shot: { y: 0.92, x: 0.06, half: 0.50, turn: -0.55 }, part: 'whole' },
  { name: 'Bedroll', label: 'Bedroll', shot: { y: 1.22, half: 0.46, turn: 2.75 }, part: 'whole', behind: true }, { name: 'Cloak', label: 'Cloak', shot: { y: 1.02, half: 0.60, turn: 2.75 }, part: 'whole', behind: true },
];
const TABS = [['people', 'People'], ['face', 'Face'], ['hair', 'Hair'], ['clothes', 'Clothes'], ['extras', 'Extras']] as const;
type Tab = (typeof TABS)[number][0];
/** What the colour of the upper piece belongs to, for each of the WEARS. */
const TOPS = ['Jumper', 'Jumper', 'Shirt', 'Jumper', 'Tunic', 'Dress', 'Coat'];
/** Radians somebody turns while they are drawn across the height of the screen. */
const TURN = 5;
/** The same with a stick, in a second. */
const WHIRL = 3;
/** Pictures larger than this gain nothing. */
const MOST = 280;

/** A choice with a picture of what the player would look like with it. */
interface Chip { el: HTMLElement; canvas: HTMLCanvasElement; shot: Framing; look: (l: Look) => Look; on: (l: Look) => boolean; asked: string; turn: number }
/** A choice of colour. */
interface Dab { el: HTMLElement; on: (l: Look) => boolean }

/** Bright enough to be told apart on a small dark field, as it looks in the sun. */
const css = (rgb: readonly number[], k = 1.7) => `rgb(${rgb.map((c) => { const v = Math.min(1, c * k); return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); }).join()})`;

/**
 * Puts a look together. On the left everything there is to choose from, each with a picture of the player wearing it, and beside it the player,
 * who can be turned around. In front of a mirror it is a window like any other, behind the title a page of the menu.
 */
export class Looks implements Sheet {
  readonly el: HTMLElement;
  readonly kind = 'mirror';
  readonly loose = [];
  private readonly from: Wardrobe;
  private readonly stage: Sitter;
  private readonly there: () => boolean;
  private now: Look;
  private readonly first: Look;
  private readonly past: Look[] = [];
  private readonly tabs = h('div', 'tabs');
  private readonly page = h('div', 'choices');
  private readonly panel: HTMLElement;
  private readonly undo: HTMLButtonElement;
  private readonly hint = h('div', 'grab', 'Drag to turn around');
  private chips: Chip[] = [];
  private dabs: Dab[] = [];
  /** Labels and parts that depend on what is worn. */
  private more: (() => void)[] = [];
  private ready = false;
  private over = false;

  /** `there`: whether the mirror is still where it was, and the player in front of it. */
  constructor(from: Wardrobe, stage: Sitter, done: () => void, there: () => boolean = () => true) {
    this.from = from; this.stage = stage; this.there = there;
    this.now = this.first = from.look;
    for (const [k, name] of TABS) { const b = button(name, '', () => this.open(k)); b.dataset.k = k; b.setAttribute('role', 'tab'); this.tabs.append(b); }
    this.tabs.setAttribute('role', 'tablist');
    this.undo = button('Undo', 'btn', () => { const l = this.past.pop(); if (l) this.put(l); });
    this.panel = h('div', 'panel looks', h('h2', '', 'Your look'), this.tabs, this.page, h('div', 'acts', this.undo, button('Surprise me', 'btn', () => { this.stage.show('whole'); this.change(surprise(Math.random)); }), button('Done', 'btn main', done)));
    this.el = h('div', 'fit', this.panel, this.hint);
    this.grab();
    void from.studio.warm().then(() => { this.ready = true; });
    this.open('people');
    const step = () => { if (this.over) return; if (this.el.isConnected) { this.measure(); this.develop(); } requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }

  // ------------------------------------------------------------ what a window has to do

  fit() {}
  owe(s: { n: number }) { return s.n; }
  key() { return false; }
  refresh() { return this.there(); }
  close() {
    if (this.over) return;
    this.over = true;
    this.el.remove();
    if (!same(this.now, this.first)) this.from.dress(this.now);
    this.stage.begin(false);
  }

  /** Takes all pictures once more, because the materials look different now. */
  again() { for (const c of this.chips) c.asked = ''; }

  /** Tells the stage how much of the picture is left to it. */
  private measure() { const r = this.panel.getBoundingClientRect(); if (r.width) this.stage.clear(r.right / bounds().w, 1); }

  /** Whoever stands there can be taken hold of and turned. A tap makes them wave. */
  private grab() {
    let id = -1, x = 0, at = 0, way = 0;
    const { el, stage } = this, off = (e: PointerEvent) => { if (e.pointerId !== id) return; id = -1; stage.hold(false); el.classList.remove('gripped'); if (way < 6 && e.type === 'pointerup') stage.greet(); };
    el.addEventListener('pointerdown', (e) => {
      if (id >= 0 || e.button || (e.target !== el && e.target !== this.hint)) return;
      e.preventDefault();
      id = e.pointerId; x = e.clientX; at = e.timeStamp; way = 0;
      try { el.setPointerCapture(id); } catch { /* already lifted */ }
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - x, dt = (e.timeStamp - at) / 1000, near = way < 6;
      x = e.clientX; at = e.timeStamp; way += Math.abs(dx);
      if (way < 6) return;
      if (near) { stage.hold(true); el.classList.add('gripped'); this.hint.classList.add('out'); }
      stage.turn((dx / bounds().h) * TURN, dt);
    });
    // a stick does it as well
    let leans = false;
    el.addEventListener('turn', (e) => {
      const [by, dt] = (e as CustomEvent<[number, number]>).detail;
      if (leans !== (by !== 0)) { leans = !leans; stage.hold(leans); this.hint.classList.add('out'); }
      if (by) stage.turn(by * dt * WHIRL, dt);
    });
    el.addEventListener('pointerup', off);
    el.addEventListener('pointercancel', off);
  }

  // ------------------------------------------------------------ choosing

  private change(next: Look) {
    if (same(next, this.now)) return;
    this.past.push(this.now);
    if (this.past.length > 80) this.past.shift();
    this.put(next);
  }
  private put(l: Look) { this.now = l; this.stage.wear(l); this.mark(); }
  /** Shows what is chosen. */
  private mark() {
    const l = this.now;
    for (const c of [...this.chips, ...this.dabs]) { const on = c.on(l); c.el.classList.toggle('on', on); c.el.setAttribute('aria-pressed', String(on)); }
    for (const f of this.more) f();
    this.undo.disabled = !this.past.length;
  }

  private open(tab: Tab) {
    for (const b of this.tabs.children) { const on = (b as HTMLElement).dataset.k === tab; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }
    this.chips = []; this.dabs = []; this.more = [];
    this.page.replaceChildren(...this[tab]());
    this.page.scrollTop = 0;
    this.page.dataset.k = tab;
    this.stage.show(tab === 'face' || tab === 'hair' ? 'head' : 'whole');
    this.mark();
  }

  private people(): HTMLElement[] {
    return [this.chipsOf('faces', AVATARS.map(({ name, look }) => this.chip(name, HEAD, () => look, (l) => same(l, look), () => this.change(look))))];
  }
  private face(): HTMLElement[] {
    const figure = h('div', 'pick'), beards = this.part('Beard', this.chipsOf('faces', BEARDS.map((name, i) => this.chip(name, FACE, (l) => ({ ...l, beard: i, hat: 0, more: l.more & ~bit('Scarf') }), (l) => l.beard === i, () => this.change({ ...this.now, beard: i })))));
    FRAMES.forEach((name, i) => { const b = button(name, '', () => this.change({ ...this.now, frame: i })); figure.append(b); this.dabs.push({ el: b, on: (l) => l.frame === i }); });
    this.more.push(() => { beards.hidden = this.now.frame === 1; });
    return [this.part('Figure', figure), this.colours('Skin', 'skin', SKINS.map((s, i) => ({ name: `Skin ${i + 1} of ${SKINS.length}`, look: css(s, 1.25) }))), this.colours('Eyes', 'eyes', EYES.map((e) => ({ name: e.name, look: css(e.rgb, 2) }))), beards, this.part('Details', this.chipsOf('faces', this.bits(true)))];
  }
  private hair(): HTMLElement[] {
    return [this.colours('Colour', 'tint', TINTS.map((t) => ({ name: t.name, look: `linear-gradient(140deg, ${css(t.tip, 1.3)} 20%, ${css(t.tip.map((c, i) => (c + t.root[i]!) / 2), 1.2)} 85%)` }))),
      this.part('Cut', this.chipsOf('faces', HAIRS.map((name, i) => this.chip(name, HAIR, (l) => ({ ...l, hair: i, hat: 0 }), (l) => l.hair === i, () => this.change({ ...this.now, hair: i })))))];
  }
  private clothes(): HTMLElement[] {
    const cloth = CLOTHS.map((c) => ({ name: c.name, look: css(c.rgb) })), top = this.colours('', 'top', cloth), legs = this.colours('', 'legs', TWEEDS.map((c) => ({ name: c.name, look: css(c.rgb) }))), say = (e: HTMLElement, t: string) => { e.firstChild!.textContent = t; };
    this.more.push(() => { const w = WEARS[this.now.wear]; say(top, TOPS[this.now.wear]!); say(legs, w === 'Dungarees' ? 'Dungarees' : w === 'Dress' ? 'Stockings' : 'Trousers'); });
    return [this.chipsOf('bodies', WEARS.map((name, i) => this.chip(name, BODY, (l) => ({ ...l, wear: i }), (l) => l.wear === i, () => this.change({ ...this.now, wear: i })))), top, legs, this.colours('Trim, ribbons, scarf', 'trim', cloth)];
  }
  private extras(): HTMLElement[] {
    return [this.part('On the head', this.chipsOf('faces', HATS.map((name, i) => this.chip(name, HAT, (l) => ({ ...l, hat: i, more: l.more & ~bit('Bedroll') }), (l) => l.hat === i, () => { this.stage.show('head'); this.change({ ...this.now, hat: i }); })))), this.part('To take along', this.chipsOf('faces', this.bits(false))), this.colours('Colour', 'trim', CLOTHS.map((c) => ({ name: c.name, look: css(c.rgb) })))];
  }
  /** Whatever one can put on and take off again, on the face or anywhere else. */
  private bits(face: boolean): HTMLElement[] {
    return BITS.filter((b) => !!b.face === face).map(({ name, label, shot, part, behind }) => this.chip(label, shot, (l) => ({ ...l, more: bit(name), hat: 0 }), (l) => (l.more & bit(name)) !== 0, () => {
      this.stage.show(part);
      const more = this.now.more ^ bit(name);
      if (behind && more & bit(name)) this.stage.glance();
      this.change({ ...this.now, more });
    }));
  }

  private part(title: string, ...kids: HTMLElement[]) { return h('section', '', h('h3', '', title), ...kids); }
  private chipsOf(cls: string, kids: HTMLElement[]) { return h('div', `chips ${cls}`, ...kids); }
  private chip(name: string, shot: Framing, look: Chip['look'], on: Chip['on'], pick: () => void): HTMLElement {
    const canvas = h('canvas'), el = button('', 'chip', pick);
    el.append(canvas, h('span', '', name));
    this.chips.push({ el, canvas, shot, look, on, asked: '', turn: 0 });
    return el;
  }
  private colours(title: string, key: 'skin' | 'eyes' | 'tint' | 'top' | 'legs' | 'trim', all: { name: string; look: string }[]): HTMLElement {
    return this.part(title, h('div', 'dabs', ...all.map(({ name, look }, i) => {
      const el = button('', 'dab', () => this.change({ ...this.now, [key]: i }));
      el.style.background = look;
      el.title = name;
      el.setAttribute('aria-label', name);
      this.dabs.push({ el, on: (l) => l[key] === i });
      return el;
    })));
  }

  // ------------------------------------------------------------ pictures

  /** A few pictures per frame, whichever are missing or no longer true. */
  private develop() {
    if (!this.ready) return;
    let left = document.documentElement.classList.contains('touch') ? 1 : 3;
    for (const c of this.chips) {
      if (!left) return;
      const { clientWidth: cw, clientHeight: ch } = c.canvas;
      if (!cw) continue; // not on screen
      const k = Math.min(devicePixelRatio, MOST / cw), w = Math.round(cw * k), t = Math.round(ch * k), look = c.look(this.now), want = `${pack(look).join()} ${w} ${t}`;
      if (want === c.asked) continue;
      const turn = ++c.turn;
      c.asked = want;
      left--;
      void this.from.studio.take({ look, ...c.shot }, w, t).then((d) => {
        if (turn !== c.turn) return; // something newer is on its way
        if (c.canvas.width !== w || c.canvas.height !== t) { c.canvas.width = w; c.canvas.height = t; }
        c.canvas.getContext('2d')!.putImageData(d, 0, 0);
        c.el.classList.add('taken');
      }, () => {});
    }
  }
}

/** Pixels along the edge of a small picture. */
const SMALL = 144;
/** A small picture of somebody. */
export const likeness = ({ studio, look }: Pick<Wardrobe, 'studio' | 'look'>): Promise<ImageData> => studio.warm().then(() => studio.take({ look, ...HEAD }, SMALL, SMALL));
/** The same, for a line in a menu. */
export function portrait(from: Wardrobe): HTMLCanvasElement {
  const c = h('canvas', 'portrait');
  void likeness(from).then((d) => { c.width = c.height = SMALL; c.getContext('2d')!.putImageData(d, 0, 0); }, () => {});
  return c;
}
