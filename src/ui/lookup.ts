import { DYES, FINISHES } from '../data/palette.ts';
import { count, mark, type Slot, type Stack } from '../game/inventory.ts';
import { ITEMS, fits, item, type ItemDef, type Recipe } from '../game/items.ts';
import { WARES, type Ware } from '../game/joiner.ts';
import { CRAFTS, anyOf, everything, finder, lacks, members, shelved, sources, uses, type Craft, type Need, type Way } from '../game/lookup.ts';
import { MORE, SOME, button, ending, h, headset, icon, nameOf, setIcon, svg } from './dom.ts';
import { chosen, seek, taste } from './joinery.ts';
import { paint } from './slot.ts';

/** What the window behind does for whoever looks something up. */
export interface Desk {
  readonly creative: boolean;
  /** The window has a list of everything itself. */
  readonly full: boolean;
  /** In a headset: the button that tells what something is for. */
  readonly aside: string;
  /** Everything there is to craft with. */
  stock(): readonly Slot[];
  /** Can it be laid out here? `bench`: only on a workbench. null: there is nothing here to craft on. */
  room(r: Recipe): 'yes' | 'bench' | null;
  /** Lays it out, once or as often as possible. */
  lay(r: Recipe, all: boolean): void;
  /** Says what something is, next to the pointer, or stops saying it. */
  tell(s: Stack | null, more?: readonly string[]): void;
  click(): void;
}

const KEY = 'tussock.lookup', LENS = '<circle cx="10.500" cy="10.500" r="6.200"/><path d="M15.200 15.200l5.300 5.300"/>', STAR = '<path d="M12 3.200l2.700 5.700 6.200.8-4.600 4.300 1.200 6.200-5.500-3-5.500 3 1.200-6.200L3.100 9.700l6.200-.8z"/>', BACK = '<path d="M14.500 5L7.500 12l7 7"/>', CROSS = '<path d="M5 5l14 14M19 5L5 19"/>', ARROW = '<path d="M2 9h17V4l11 8-11 8v-5H2z"/>';
/** What stays from one window to the next, and what stays for good: whether the list is wanted at all, and what somebody has kept. */
const kept = { shown: true, marks: [] as string[], text: '', top: 0, /** How many are listed in a headset, unless those are all. */ some: SOME, all: false };
/** What a button is called, and which key does the same. Nobody has keys in a headset. */
const keyed = (name: string, key: string) => (headset() ? name : `${name} (${key})`);
let read = false;
function load() {
  if (read) return;
  read = true;
  try { const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as { shown?: unknown; marks?: unknown }; kept.shown = s.shown !== false; if (Array.isArray(s.marks)) kept.marks = s.marks.filter((k): k is string => typeof k === 'string' && ITEMS.has(k)); } catch { /* then as if for the first time */ }
}
function store() { try { localStorage.setItem(KEY, JSON.stringify({ shown: kept.shown, marks: kept.marks })); } catch { /* private windows may refuse */ } }

/** One entry of the list. Furniture is in it once, in the wood and the colour chosen last, and has its picture taken when it comes into view. */
interface Entry { el: HTMLElement; def: ItemDef; ware?: Ware; near: boolean }
interface List { creative: boolean; el: HTMLElement; all: Entry[] }
let shelf: List | null = null;
const HUES = DYES.map((d) => d[1]).join(' '), WOODS = FINISHES.map((d) => d[1]).join(' ');
/** The list is made once and goes from window to window. */
function stocked(creative: boolean): List {
  if (shelf?.creative === creative) return shelf;
  const el = h('div', 'all'), byEl = new Map<Element, Entry>(), eye = new IntersectionObserver((seen) => { for (const s of seen) { const e = byEl.get(s.target)!; e.near = s.isIntersecting; if (e.near) dye(e); } }, { root: el, rootMargin: '30%' });
  const entry = (def: ItemDef, ware?: Ware): Entry => { const e: Entry = { el: h('div', 'slot', h('i', 'icon')), def, ware, near: false }; e.el.dataset.key = def.key; if (ware) { byEl.set(e.el, e); eye.observe(e.el); } else setIcon(e.el.firstChild as HTMLElement, def.key); return e; };
  const goods = shelved(creative), end = goods.findIndex((d) => d.tab === 'beasts'), home = WARES.map((w) => entry({ ...item(chosen(w)), name: w.name, also: `${w.words}${w.finish ? ` ${WOODS}` : ''}${w.colour ? ` ${HUES}` : ''}` }, w));
  const all = [...goods.slice(0, end < 0 ? undefined : end).map((d) => entry(d)), ...home, ...(end < 0 ? [] : goods.slice(end).map((d) => entry(d)))];
  el.append(...all.map((e) => e.el));
  return (shelf = { creative, el, all });
}
/** Furniture follows the wood and the colour somebody has in mind. */
function dye(e: Entry) { const key = chosen(e.ware!); e.el.dataset.key = key; if (e.near) setIcon(e.el.firstChild as HTMLElement, key); }

type How = 'made' | 'used';
interface View { /** null: everything that is done in one way. */ key: string | null; how: How; craft: Craft | null; top: number }
/** Cards that are drawn at once; more of them follow when somebody goes on reading. */
const FEW = 24;
/** Milliseconds for which each of several things that will do is shown. */
const TURN = 1100;
/** Those for which one may lack something. */
const COSTS = new Set<Craft>(['craft', 'join', 'brew', 'trade', 'smith']);

/**
 * Everything there is, beside every window with slots, and how to come by it and what it is good for. Where there is no room beside the window it
 * comes up in front of it.
 */
export class Lookup {
  readonly el = h('div', 'lookup');
  /** Opens it, or puts it away. */
  readonly lens: HTMLButtonElement;
  private readonly desk: Desk;
  private readonly veil: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly finds = h('div', 'finds');
  private readonly field = h('input', 'search');
  private readonly list: List;
  private readonly none = h('p', 'note', 'Nothing goes by that name');
  private readonly keeps = h('div', 'keeps');
  private readonly ways = h('div', 'panel ways');
  private view: View | null = null;
  private past: View[] = [];
  /** The cards of the view: those that are still to come, and where they go. */
  private rest: Way[] = [];
  private readonly cards = h('div', 'cards');
  private turning: { el: HTMLElement; all: readonly string[]; at: number }[] = [];
  private turned = 0;
  private stockSeen = '';
  private over: string | null = null;
  /** The very thing the pointer rests on: what stands there does not change any more. */
  private rests: Element | null = null;
  private timer = 0;
  private rested = false;
  /** In front of the window instead of beside it, and whether somebody asked for the list there. */
  private front = false;
  private listed = false;
  private beside = false;

  constructor(desk: Desk, veil: HTMLElement, panel: HTMLElement) {
    load();
    this.desk = desk; this.veil = veil; this.panel = panel;
    this.list = stocked(desk.creative);
    this.lens = button('', 'lens', () => this.toggle());
    this.lens.append(svg('0 0 24 24', LENS));
    this.lens.title = keyed('Look something up', 'Ctrl+O');
    this.lens.setAttribute('aria-label', 'Look something up');
    const { field } = this;
    field.placeholder = 'Search everything';
    field.setAttribute('aria-label', 'Search everything');
    field.title = '@gear: only from that shelf. #planks: only of that kind. -word: without it. a | b: one or the other';
    field.autocomplete = 'off'; field.spellcheck = false; field.enterKeyHint = 'search';
    field.value = kept.text;
    field.addEventListener('input', () => { kept.text = field.value; kept.some = SOME; this.filter(); this.list.el.scrollTop = 0; });
    field.addEventListener('keydown', (e) => { if (e.key !== 'Enter') return; const first = this.list.all.find((q) => !q.el.hidden); field.blur(); if (first && kept.text.trim()) this.open(first.el.dataset.key!, 'made'); });
    field.addEventListener('contextmenu', (e) => { e.preventDefault(); e.stopPropagation(); field.value = kept.text = ''; this.filter(); field.focus(); });
    this.finds.append(field, this.none, this.list.el, h('p', 'note hint', ...this.hints()));
    this.el.append(this.keeps, this.ways, this.finds);
    this.finds.addEventListener('scroll', () => { if (ending(this.list.el)) this.longer(); }, { capture: true, passive: true });
    this.cards.addEventListener('scroll', () => { if (!this.view) return; this.view.top = this.cards.scrollTop; this.more(); }, { passive: true });
    this.wire();
    this.filter();
    this.mark();
    this.draw();
  }
  private get touch() { return document.documentElement.classList.contains('touch'); }
  private hints(): Node[] {
    const say = (key: string, what: string) => h('span', '', h('kbd', '', key), ` ${what}`);
    return headset() ? [say('Trigger', 'how to make it'), say(this.desk.aside, 'what it is for')] : this.touch ? [say('Tap', 'how to make it'), say('Hold', 'what it is for')] : [say('Click or R', 'how to make it'), say('Right click or U', 'what it is for'), say('A', 'keep it at hand')];
  }

  // ------------------------------------------------------------ pointer and keys

  private thing(e: Event): string | null { return (e.target as Element).closest<HTMLElement>('[data-key]')?.dataset.key ?? null; }
  private wire() {
    const { el } = this;
    el.addEventListener('mouseover', (e) => {
      const at = this.rests = (e.target as Element).closest<HTMLElement>('[data-key]');
      if (this.touch) return;
      this.over = at?.dataset.key ?? null;
      this.desk.tell(this.over ? { key: this.over, n: 1, ...(at!.dataset.lore ? { lore: at!.dataset.lore } : {}) } : null, at?.dataset.more ? [at.dataset.more] : []);
    });
    el.addEventListener('mouseleave', (e) => { if (e.target !== el && !(e.target as Element).matches('[data-key]')) return; this.over = this.rests = null; this.desk.tell(null); }, true);
    el.addEventListener('mousedown', (e) => { if (!(e.target instanceof HTMLInputElement)) { e.preventDefault(); this.field.blur(); } });
    el.addEventListener('click', (e) => { if (this.rested) { this.rested = false; return; } const key = this.thing(e); if (key) this.open(key, 'made'); });
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); const key = this.thing(e); if (key) this.open(key, 'used'); });
    el.addEventListener('keep', (e) => { const key = this.thing(e); if (key) this.keep(key); }); // from a controller
    // a finger that rests on something asks what it is for
    const off = () => clearTimeout(this.timer);
    el.addEventListener('pointerdown', (e) => { off(); this.rested = false; const key = this.thing(e); if (e.pointerType !== 'mouse' && key) this.timer = window.setTimeout(() => { this.rested = true; this.open(key, 'used'); }, 430); });
    for (const t of ['pointerup', 'pointercancel', 'pointerleave'] as const) el.addEventListener(t, off);
    el.addEventListener('scroll', off, { capture: true, passive: true });
  }
  /** Keys that belong to it, wherever the pointer is; `under` is what it points at in the window. Returns true when one was used. */
  key(e: KeyboardEvent, typing: boolean, under: string | null): boolean {
    const { code } = e, over = this.over ?? under;
    if (e.ctrlKey || e.metaKey) {
      if (code === 'KeyF') { if (this.beside && !kept.shown) this.toggle(); else if (!this.beside && !this.front) this.toggle(); this.field.focus(); this.field.select(); return true; }
      if (code === 'KeyO') { if (!e.repeat) this.toggle(); return true; }
      return false;
    }
    if (code === 'Escape' || (!typing && (code === 'KeyE' || code === 'KeyI'))) { if (!this.busy) return false; if (!e.repeat) this.shut(); return true; }
    if (typing || e.altKey) return false;
    if (code === 'Backspace') { if (!this.view) return false; this.back(); return true; }
    if (e.repeat || !over) return false;
    if (code === 'KeyR') this.open(over, 'made'); else if (code === 'KeyU') this.open(over, 'used'); else if (code === 'KeyA') this.keep(over); else return false;
    return true;
  }
  /** Is it all there is to see? */
  get busy() { return !!this.view || this.front; }
  /** Closes the recipes, if there are any on screen, or goes back to those before them. */
  away(step = false): boolean { if (!this.busy) return false; if (step) this.back(); else this.shut(); return true; }

  // ------------------------------------------------------------ the list

  private filter() {
    const f = kept.text.trim(), hits = finder(f);
    if (f) seek(f.replace(/[@#"|-]/g, ' ')); // whoever names a wood or a colour sees furniture in that
    let n = 0, same = 0;
    const { el, all } = this.list, worn = headset(), many = worn ? kept.some : Infinity, listed: HTMLElement[] = [];
    for (const e of all) {
      const on = hits(e.def) && n++ < many;
      if (e.el.hidden === on) e.el.hidden = !on;
      // in a headset those that are not listed are not on the page either: there are so many of them that every window would take longer to open
      if (worn && !on) continue;
      listed.push(e.el);
      if (e.ware) dye(e);
    }
    while (same < listed.length && el.children[same] === listed[same]) same++;
    if (same < el.childElementCount) el.replaceChildren(...listed); else if (same < listed.length) el.append(...listed.slice(same));
    this.none.hidden = n > 0; kept.all = n <= many; this.fresh = true;
  }
  /** Lists more of it, if there is more. */
  private longer() { if (!kept.all) { kept.some += MORE; this.filter(); } }
  /** It may have another length, or another place. */
  private fresh = true;
  private toggle() {
    if (this.beside && !this.desk.full) { kept.shown = !kept.shown; store(); } else if (this.front) { this.shut(); return; } else this.front = this.listed = true;
    this.draw();
  }
  /** Keeps something at hand, or no longer. */
  private keep(key: string) {
    const i = kept.marks.indexOf(key);
    if (i >= 0) kept.marks.splice(i, 1); else kept.marks.push(key);
    store();
    this.desk.click();
    this.mark();
    this.draw();
  }
  private mark() { this.keeps.replaceChildren(h('h3', '', 'Kept'), h('div', 'all', ...kept.marks.filter((key) => this.desk.creative || !ITEMS.get(key)?.creative).map((key) => { const el = h('div', 'slot', icon(key)); el.dataset.key = key; return el; }))); }

  // ------------------------------------------------------------ recipes

  /** Shows how something is made, or what it is good for. */
  open(key: string, how: How) { this.go({ key, how, craft: null, top: 0 }); }
  private go(v: View) {
    const was = this.view;
    if (was && was.key === v.key && was.how === v.how && (was.craft === v.craft || !v.craft)) return;
    if (was) this.past.push(was);
    this.show(v);
    this.desk.click();
  }
  private back() {
    const v = this.past.pop();
    if (v) this.show(v); else if (this.view && this.front && this.listed) this.leave(); else this.shut();
  }
  shut() { this.front = this.listed = false; this.leave(); }
  private leave() { this.view = null; this.past = []; this.turning = []; this.over = null; this.desk.tell(null); this.draw(); }

  private show(v: View) {
    const { key } = v, all = key ? (v.how === 'made' ? sources(key) : uses(key, taste)) : everything(v.craft!, taste), crafts = [...new Set(all.map((w) => w.craft))];
    if (!v.craft || !crafts.includes(v.craft)) v.craft = crafts[0] ?? null;
    this.view = v;
    if (!this.beside) this.front = true;
    this.over = null;
    this.desk.tell(null);
    const tool = (name: string, path: string, cls: string, act: () => void) => { const b = button('', `tool ${cls}`, act); b.append(svg('0 0 24 24', path)); b.title = name; b.setAttribute('aria-label', name); return b; };
    const on = key ? kept.marks.includes(key) : false, star = key ? tool(keyed(on ? 'No longer keep it at hand' : 'Keep it at hand', 'A'), STAR, on ? 'star on' : 'star', () => { this.keep(key); this.show(this.view!); }) : null;
    const head = h('header', '', key ? icon(key) : icon(CRAFTS[v.craft!].icon), h('h2', '', key ? nameOf(key) : CRAFTS[v.craft!].name), star, tool(keyed('Back', 'Backspace'), BACK, 'back', () => this.back()), tool(keyed('Close', 'Esc'), CROSS, 'close', () => this.shut()));
    const side = h('div', 'pick');
    if (key) for (const [how, name] of [['made', 'How to make it'], ['used', 'What it is for']] as const) { const b = button(name, how === v.how ? 'on' : '', () => this.go({ key, how, craft: null, top: 0 })); side.append(b); }
    const tabs = h('div', 'tabs', ...(key ? crafts : []).map((c) => {
      const b = button('', c === v.craft ? 'on' : '', () => { if (c === this.view!.craft) this.go({ key: null, how: 'made', craft: c, top: 0 }); else this.show({ ...this.view!, craft: c, top: 0 }); });
      b.append(icon(CRAFTS[c].icon), h('span', '', CRAFTS[c].name), h('small', '', String(all.filter((w) => w.craft === c).length)));
      b.title = c === v.craft ? `Everything under ${CRAFTS[c].name}` : CRAFTS[c].name;
      return b;
    }));
    this.rest = all.filter((w) => w.craft === v.craft);
    this.turning = [];
    this.stockSeen = this.stock;
    this.cards.replaceChildren(...(all.length ? [] : [this.blank(key!, v.how)]));
    this.ways.replaceChildren(head, h('div', 'sorts', ...(key ? [side] : []), tabs), this.cards);
    this.draw();
    this.more();
    // back to where somebody was reading
    while (this.rest.length && this.cards.scrollHeight < v.top + this.cards.clientHeight) this.more(true);
    this.cards.scrollTop = v.top;
  }
  private get stock() { return this.desk.stock().map(mark).join(); }
  /** Nothing is made of it, or nothing makes it: then at least what is known about it. */
  private blank(key: string, how: How) {
    const d = item(key), found = d.tab === 'nature' || d.key.endsWith('_ore');
    return h('p', 'blank', how === 'used' ? 'Nothing is made from it.' : found ? 'Nobody makes it. It is out there in the world.' : 'Nobody knows how to make it.', ...(d.hint ? [h('br'), d.hint] : []));
  }
  /** The next few cards, as long as somebody is about to see them. */
  private more(all = false) {
    const { cards } = this;
    while (this.rest.length && (all || cards.scrollTop + cards.clientHeight * 2 > cards.scrollHeight - 40)) {
      const some = this.rest.splice(0, FEW), stock = this.desk.stock();
      cards.append(...some.map((w) => this.card(w, stock)));
      all = false;
      if (!cards.clientHeight) break; // not on screen yet
    }
  }
  private slot(s: Stack, cls = ''): HTMLElement { const el = h('div', `slot ${cls}`); paint(el, s); el.dataset.key = s.key; if (s.lore) el.dataset.lore = s.lore; return el; }
  /** One thing that goes in. Where several will do they take turns, those the player has before all others. What somebody asked about stays. */
  private part(n: Need, stock: readonly Slot[], lack: boolean): HTMLElement {
    const has = (k: string) => count(stock, (q) => q === k), { key, how } = this.view!, any = n.key[0] === '#', all = !any ? [n.key] : how === 'used' && key && fits(n.key, key) ? [key] : [...members(n.key)].sort((a, b) => Number(has(b) > 0) - Number(has(a) > 0)), el = this.slot({ key: all[0]!, n: n.n }, lack ? 'lack' : '');
    if (any) el.dataset.more = anyOf(n.key);
    if (all.length > 1) this.turning.push({ el, all, at: 0 });
    return el;
  }
  private card(w: Way, stock: readonly Slot[]): HTMLElement {
    const short = COSTS.has(w.craft) && !this.desk.creative ? lacks(w.takes, stock) : [], grid = h('div', 'grid', ...w.takes.map((n, i) => (n ? this.part(n, stock, !!short[i]) : h('span', 'slot bare')))), { recipe: r } = w, room = r ? this.desk.room(r) : null;
    grid.style.setProperty('--c', String(w.cols));
    const by = h('div', 'by', ...w.by.map((k) => { const el = icon(k); el.dataset.key = k; return el; }));
    const gains = h('div', 'gains', ...w.gives.map((g) => h('div', 'gain', this.slot(g), g.odds ? h('small', '', g.odds) : null)));
    const el = h('div', `way ${w.craft}`, h('div', 'does', grid, h('div', 'over', w.by.length ? by : null, svg('0 0 32 24', ARROW, 'arrow')), gains), w.says ? h('p', '', w.says) : null);
    if (r && room) {
      const miss = short.includes(true), b = button('+', `lay ${room === 'yes' && !miss ? '' : 'no'}`, () => { /* below, where Shift is known */ });
      b.title = room === 'bench' ? 'This needs a workbench' : miss ? 'Something is missing' : headset() ? 'Lay it out, with the grip held as often as possible' : 'Lay it out, with Shift as often as possible';
      b.setAttribute('aria-label', b.title);
      b.addEventListener('click', (e) => { this.desk.lay(r, e.shiftKey); if (room === 'yes' && !miss) this.shut(); });
      el.firstElementChild!.append(b);
    }
    return el;
  }

  // ------------------------------------------------------------ showing

  /** Is there room beside the window? */
  fit() {
    const em = parseFloat(getComputedStyle(this.el).fontSize), wide = this.veil.clientWidth, free = (wide - Math.max(this.panel.offsetWidth, 41 * em)) / 2, cols = Math.min(9, Math.floor((free / em - 3.2) / 2.9));
    this.beside = !this.touch && cols >= 3;
    if (this.beside) { this.front = false; this.el.style.setProperty('--side', `${(cols * 2.9 + 2).toFixed(2)}em`); } else { this.el.style.removeProperty('--side'); if (this.view) this.front = true; }
    (this.beside ? this.el : this.finds).insertBefore(this.keeps, this.beside ? this.ways : this.list.el);
    this.draw();
    this.list.el.scrollTop = kept.top;
  }
  private draw() {
    const { classList: c } = this.el, { beside } = this, open = !!this.view;
    c.toggle('beside', beside);
    c.toggle('front', !beside && this.front);
    c.toggle('open', open);
    this.finds.hidden = beside && (!kept.shown || this.desk.full);
    this.keeps.hidden = !kept.marks.length || (beside && !kept.shown);
    this.ways.hidden = beside ? !open : !this.front;
    if (!open && !beside && this.front) this.ways.replaceChildren(h('header', '', h('h2', '', 'Look something up'), ...this.closer()), h('p', 'blank', headset() ? 'Pull the trigger on something to see how it is made. A shows what it is for.' : this.touch ? 'Tap something to see how it is made. Keep a finger on it to see what it is for.' : 'Click something to see how it is made. Right click to see what it is for.'));
    this.veil.classList.toggle('asks', open || this.front);
    this.lens.classList.toggle('on', beside ? kept.shown : this.front);
    this.fresh = true;
  }
  private closer(): HTMLElement[] { const b = button('', 'tool close', () => this.shut()); b.append(svg('0 0 24 24', CROSS)); b.setAttribute('aria-label', 'Close'); return [b]; }

  /** Every frame. */
  update(now: number) {
    if (!kept.all && !headset()) this.filter(); // somebody has just taken it off
    // a part of it that does not even fill its place could not be scrolled, and nobody would ever see the rest
    if (this.fresh) { this.fresh = false; const { el } = this.list; if (!kept.all && el.clientHeight && el.scrollHeight <= el.clientHeight) this.longer(); }
    if (!this.view) return;
    if (now - this.turned > TURN) {
      this.turned = now;
      for (const t of this.turning) if (t.el.isConnected && t.el !== this.rests) { t.at = (t.at + 1) % t.all.length; const key = t.all[t.at]!; t.el.dataset.key = key; setIcon(t.el.firstChild as HTMLElement, key); }
    }
    if (this.stock !== this.stockSeen) this.show({ ...this.view }); // something came in, or went
  }
  close() { clearTimeout(this.timer); kept.top = this.list.el.scrollTop; if (!kept.top) kept.some = SOME; this.el.remove(); }
}
