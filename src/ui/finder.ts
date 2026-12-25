import { h } from './dom.ts';

/** What one does to a thing in a window: take or put all of it, half of it or one by one, or send it across. */
export type Deed = 'all' | 'half' | 'send';

/** Everything that can be chosen. B closes a window, so the cross in its corner is left out, and so is whoever stands behind the title: a line in the menu says the same. */
const SPOTS = ':is(button, input, select, a[href], .slot):not(:disabled, .carry, .cross-out, .figure)';
/** Where somebody begins, the best place first. */
const FIRST = ['.gates .one:not(.shut)', '.cards .lay:not(.no)', '.cards .slot[data-key]', '.list > .btn.main', '.voiceless .btn.main', '.board .line', '.chat .text', '[data-role=box], [data-role=place], [data-role=input]', '[data-role=store]', '.shelf .slot.on, .shelf .slot', '.finds .slot', '.choices .chip.on, .choices .chip', '.world .what', SPOTS.replace('input', 'input[type=range]')];
/** What belongs together. LT and RT go from one of these to the next. */
const GROUPS = '.tabs, .gates, .pots, .grid, .book, .all, .cards, .offers, .pick, .chips, .dabs, .acts, .worlds, .list, .row';
const writes = (e: Element | null): e is HTMLInputElement => e instanceof HTMLInputElement && e.type !== 'range';

/** Finds the way through menus and windows for whoever has a controller and no pointer. What they are at is framed, and hears of it as it would from a mouse. */
export class Finder {
  /** Says at the edge of the picture which key does what. */
  readonly legend = h('div', 'legend');
  private root: HTMLElement | null = null;
  private at: HTMLElement | null = null;
  /** The sheet it lies on, and where it was seen last. */
  private sheet: Element | null = null;
  private x = 0;
  private y = 0;
  private told = '';
  /** Nobody has moved yet. Until then the best place may still turn up, in a list that takes a moment to arrive. */
  private resting = true;
  /** Where somebody was before something else came to lie on top. */
  private readonly before = new WeakMap<HTMLElement, HTMLElement>();

  /** Every frame: `root` is what lies on top, or null when there is nothing to choose from. */
  look(root: HTMLElement | null) {
    if (root !== this.root) {
      if (this.root && this.at) this.before.set(this.root, this.at);
      this.leave(); this.root = root; this.sheet = null;
      const e = root && this.before.get(root);
      if (e?.isConnected && this.shown(e)) { this.resting = false; this.go(e, false); }
    }
    if (!root) { this.tell([]); return; }
    // lists are drawn anew when something in them changes, and menus turn their pages
    const gone = !this.at?.isConnected || !this.shown(this.at);
    if (gone && !this.sheet?.isConnected) this.resting = true;
    if (this.resting) { const e = this.first(root); if (e !== this.at) this.go(e, false); } else if (gone) this.go(this.nearest(this.spots()), false);
    this.tell(this.keys(root));
  }
  /** Somebody else took over. */
  leave() { this.at?.classList.remove('found'); this.at?.dispatchEvent(new MouseEvent('mouseleave')); this.at = null; }

  private shown(e: Element) { return e.checkVisibility({ visibilityProperty: true }); }
  private spots(): HTMLElement[] { return [...this.root!.querySelectorAll<HTMLElement>(SPOTS)].filter((e) => this.shown(e)); }
  private first(root: HTMLElement) { for (const what of FIRST) { const e = [...root.querySelectorAll<HTMLElement>(what)].find((q) => this.shown(q)); if (e) return e; } return this.spots()[0] ?? null; }
  /** What has to be scrolled to see all of it. */
  private scroller(e: Element | null): HTMLElement | null {
    for (let p = e?.parentElement; p && this.root!.contains(p); p = p.parentElement) if (p.scrollHeight > p.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(p).overflowY)) return p;
    return null;
  }
  /** Is it scrolled out of sight? */
  private hidden(r: DOMRect, box: HTMLElement | null) { if (!box) return false; const b = box.getBoundingClientRect(), y = (r.top + r.bottom) / 2; return y < b.top || y > b.bottom; }
  private nearest(all: HTMLElement[]) {
    let best: HTMLElement | null = null, least = Infinity;
    for (const e of all) { const r = e.getBoundingClientRect(), d = Math.hypot((r.left + r.right) / 2 - this.x, (r.top + r.bottom) / 2 - this.y) + (this.hidden(r, this.scroller(e)) ? 1e4 : 0); if (d < least) { least = d; best = e; } }
    return best;
  }

  private go(e: HTMLElement | null, scroll = true) {
    if (e !== this.at) this.leave();
    if (writes(document.activeElement) && document.activeElement !== e) document.activeElement.blur();
    if (!e) return;
    this.at = e;
    if (e.matches('.board .line')) e.focus(); // there is nothing to do there but write
    this.sheet = e.closest('.sheet, .column, .looks, .veil');
    e.classList.add('found');
    const box = scroll ? this.scroller(e) : null;
    if (box) { const b = box.getBoundingClientRect(), r = e.getBoundingClientRect(), edge = Math.min(r.height * 0.4, 24); box.scrollTop += Math.min(0, r.top - edge - b.top) || Math.max(0, r.bottom + edge - b.bottom); }
    this.point();
  }
  /** Things that wait for a mouse to come by get one. */
  private point() {
    const e = this.at!, r = e.getBoundingClientRect(), o = { clientX: (this.x = (r.left + r.right) / 2), clientY: (this.y = (r.top + r.bottom) / 2), bubbles: true };
    e.dispatchEvent(new MouseEvent('mouseenter', { ...o, bubbles: false }));
    e.dispatchEvent(new MouseEvent('mouseover', o));
    e.dispatchEvent(new MouseEvent('mousemove', o));
  }

  /** One step in a direction: to whatever comes next there. */
  step(dx: number, dy: number) {
    const { at } = this;
    if (!this.root || !at) return;
    this.resting = false;
    if (dx && at instanceof HTMLInputElement && at.type === 'range') { if (dx > 0) at.stepUp(); else at.stepDown(); at.dispatchEvent(new Event('input', { bubbles: true })); return; }
    if (dx && at instanceof HTMLSelectElement) { const to = at.selectedIndex + Math.sign(dx); if (to >= 0 && to < at.length) { at.selectedIndex = to; at.dispatchEvent(new Event('change')); } return; }
    const all = this.spots(), own = this.scroller(at), from = at.getBoundingClientRect();
    this.x = (from.left + from.right) / 2; this.y = (from.top + from.bottom) / 2;
    if (this.hidden(from, own)) { const b = own!.getBoundingClientRect(); this.y = Math.min(b.bottom - 8, Math.max(b.top + 8, this.y)); this.go(this.nearest(all)); return; } // it was scrolled away
    let best: HTMLElement | null = null, least = Infinity;
    for (const e of all) {
      if (e === at) continue;
      const r = e.getBoundingClientRect(), mx = (r.left + r.right) / 2 - this.x, my = (r.top + r.bottom) / 2 - this.y;
      // how far ahead it is, and how far to the side
      const ahead = dx ? dx * mx : dy * my, gap = dx ? (dx > 0 ? r.left - from.right : from.left - r.right) : dy > 0 ? r.top - from.bottom : from.top - r.bottom;
      if (ahead < 2 || gap < -Math.min(dx ? r.width : r.height, dx ? from.width : from.height) / 2) continue;
      const aside = dx ? Math.max(0, r.top - from.bottom, from.top - r.bottom) : Math.max(0, r.left - from.right, from.left - r.right), box = this.scroller(e);
      if (box !== own && !box?.contains(at) && this.hidden(r, box)) continue;
      // going sideways means staying in the same line, as long as there is anything in it
      const d = Math.max(0, gap) + aside * (dx ? 6 : 2.5) + Math.abs(dx ? my : mx) * 0.35 + (dx && aside > 0 ? 400 : 0) + (dy && own && box !== own ? 300 : 0); // and up or down to the end of a list
      if (d < least) { least = d; best = e; }
    }
    if (best) this.go(best); else if (dy) this.scroll(dy * from.height);
  }
  /** On to the next group of things, or back to the one before. */
  leap(by: number) {
    if (!this.root) return;
    this.resting = false;
    const all = this.spots().filter((e) => !this.hidden(e.getBoundingClientRect(), this.scroller(e))), of = (e: Element) => e.closest(GROUPS) ?? e, groups = [...new Set(all.map(of))], i = this.at ? groups.indexOf(of(this.at)) : 0, to = groups[(i + by + groups.length) % groups.length];
    if (to) this.go(all.find((e) => of(e) === to && e.classList.contains('on')) ?? all.find((e) => of(e) === to)!);
  }
  /** The tab beside the one that is open. */
  tab(by: number) {
    const all = [...(this.root?.querySelectorAll<HTMLElement>('.tabs button') ?? [])], i = all.findIndex((b) => b.classList.contains('on'));
    all[(i + by + all.length) % all.length]?.click();
  }
  scroll(px: number) { const box = this.scroller(this.at) ?? [...(this.root?.querySelectorAll<HTMLElement>('.sheet, .column, .book, .shelf, .wares, .choices') ?? [])].find((e) => e.scrollHeight > e.clientHeight + 1); if (box) box.scrollTop += px; }
  /** Turns whoever is being dressed. */
  turn(x: number, dt: number) { const { root } = this; (root?.matches('.fit') ? root : root?.querySelector('.fit'))?.dispatchEvent(new CustomEvent('turn', { detail: [x, dt] })); }

  act(what: Deed) {
    const e = this.at;
    if (!e?.isConnected) return;
    this.resting = false;
    if (e.matches('.chat .text')) { if (what === 'all') e.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true })); return; }
    if (e instanceof HTMLSelectElement) return;
    if (e instanceof HTMLInputElement) { if (what === 'all' && writes(e)) e.focus(); return; }
    const mouse = (type: string, more: MouseEventInit = {}) => e.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: this.x, clientY: this.y, ...more }));
    if (e.matches('[data-key]')) { mouse(what === 'all' ? 'click' : what === 'half' ? 'contextmenu' : 'keep'); return; }
    if (!e.matches('button, a')) { const o = { button: what === 'half' ? 2 : 0, shiftKey: what === 'send' }; mouse('mousedown', o); mouse('mouseup', o); return; }
    if (what === 'all') e.click();
    else if (what === 'send') mouse(e.matches('.wares .offer, .lay') ? 'click' : 'dblclick', { shiftKey: true });
  }

  /** Done writing. Returns false when nobody was, or when that is all there is to do here. */
  rest(): boolean {
    const e = document.activeElement;
    if (!writes(e) || e.closest('.writing, .chat')) return false;
    e.blur();
    return true;
  }

  // ------------------------------------------------------------ saying so

  /** What there is to press now. */
  private keys(root: HTMLElement): [key: string, what: string][] {
    const e = this.at, role = e?.dataset.role, full = !!root.querySelector('.carry:not([hidden])'), out: [string, string][] = [];
    if (role === 'book') out.push(['A', 'Lay out'], ['Y', 'As many as possible']);
    else if (role === 'made') out.push(['A', 'Take'], ['Y', 'As many as possible']);
    else if (role === 'shelf') out.push(['A', full ? 'Put back' : 'Take one'], ...(full ? [] : [['X', 'A stack'], ['Y', 'Into a slot']] as [string, string][]));
    else if (role) out.push(...(full ? [['A', 'Put down'], ['X', 'Put one']] : (e!.querySelector<HTMLElement>(':scope > .icon')?.style.backgroundImage ?? 'none') !== 'none' ? [['A', 'Take'], ['X', 'Half'], ['Y', 'Send across']] : []) as [string, string][]);
    else if (e?.matches('[data-key]')) out.push(['A', 'How to make it'], ['X', 'What it is for'], ['Y', 'Keep at hand']);
    else if (e?.matches('.lay')) out.push(['A', 'Lay out'], ['Y', 'As many as possible']);
    else if (e?.matches('.wares .offer')) out.push(['A', 'Trade'], ['Y', 'As often as possible']);
    else if (e?.matches('.joinery .shelf .slot')) out.push(['A', 'Choose'], ['Y', 'Make']);
    else if (e?.matches('.chat .text')) out.push(['A', 'Send']);
    else if (writes(e)) out.push(['A', 'Write']);
    else if (e?.matches('[type=range], select')) out.push(['◀ ▶', 'Change']);
    else if (e) out.push(['A', 'Choose']);
    if (root.querySelector('.tabs button')) out.push(['LB RB', 'Pages']);
    if (!root.matches('.dead, .lost') && !root.querySelector('.column')) out.push(['B', root.matches('.menu, .lookup') ? 'Back' : 'Close']);
    return out;
  }
  private tell(keys: [string, string][]) {
    const text = keys.join('|');
    if (text === this.told) return;
    this.told = text;
    this.legend.replaceChildren(...keys.map(([k, what]) => h('span', '', ...k.split(' ').map((q) => h('kbd', `key${q}`, q)), what)));
  }
}
