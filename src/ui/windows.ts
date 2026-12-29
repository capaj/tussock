import type { Mob } from '../entity/mobs.ts';
import type { Game } from '../game/game.ts';
import { SHOWN, pyrotechnics, repainted, telling } from '../game/fireworks.ts';
import { HOTBAR, SHELLS, boxed as shelled, count, mark, portion, room, same, stow, type KilnState, type Slot, type Stack } from '../game/inventory.ts';
import { UPGRADES, smith, ITEMS, RECIPES, bakeTime, bakes, craft, fits, item, leftover, sample, sturdy, type ItemDef, type Recipe, type Tab } from '../game/items.ts';
import { newSeed } from '../game/player.ts';
import { BREW_TICKS, EFFECT, ESSENCE, PLAIN, STIRS, VIALS, brewed, lasting } from '../game/potions.ts';
import { FEE, LIMIT, NAME, RUNE, RUNES, TOMES, edge, engraved, freed, grind, hammer, offers, open, patched, read, runeName, shelves, titled, type Offer, type Work } from '../game/runes.ts';
import { BOXES, HEAT, STIR, type BoxKind } from '../game/sim.ts';
import { SHELVES, WARES } from '../game/joiner.ts';
import { TABS } from '../game/lookup.ts';
import { RANKS, TITLE, barter, booked, lacking, priced, type Trade } from '../game/trades.ts';
import * as B from '../world/blocks.ts';
import { MORE, SOME, bounds, button, ending, glyph, grow, h, headset, icon, nameOf, svg } from './dom.ts';
import { chosen, dabs, seek } from './joinery.ts';
import { Lookup } from './lookup.ts';
import { paint } from './slot.ts';

export { paint };

export type Kind = 'bag' | 'smith' | 'ender' | 'bench' | 'catalog' | 'sign' | 'waystones' | 'naming' | 'mirror' | 'runes' | 'anvil' | 'whetstone' | 'trade' | 'joiner' | 'voice' | 'helix_events' | BoxKind;
/** Whatever takes the place of the game for a while and leaves the world visible behind it. */
export interface Sheet {
  readonly el: HTMLElement; readonly kind: Kind; readonly loose: Stack[]; fit(): void; owe(s: Stack): number; key(e: KeyboardEvent): boolean; refresh(): boolean; close(): void;
  /** Keys that come before those that close it, even while somebody types. Returns true when one was used. */
  before?(e: KeyboardEvent, typing: boolean): boolean;
  /** What lies on top of it at the moment, or the sheet itself. */
  readonly top?: HTMLElement;
  /** Puts away what lies on top of it, or only its last page. Returns false when there is nothing. */
  uncover?(step?: boolean): boolean;
}
/** `place`: a slot with a purpose of its own, on an enchanting table, an anvil, a grindstone or in an alembic. */
type Role = 'store' | 'hot' | 'left' | 'box' | 'craft' | 'made' | 'input' | 'fuel' | 'done' | 'place' | 'armor' | 'shelf' | 'book';
interface Press { button: number; shiftKey?: boolean }
interface Cell { el: HTMLElement; list: () => Slot[]; i: number; role: Role; seen: string; recipe?: Recipe }

const ARROW = '<path d="M2 9h17V4l11 8-11 8v-5H2z"/>', FLAME = '<path d="M12 2c1 4 6 6.500 6 12a6 6 0 01-12 0c0-2.500 1.200-4 2.300-5.200.3 1.500 1 2.300 1.700 2.600C9.600 8 10.500 5 12 2z"/>';
const TITLES: Record<Kind, string> = { bag: 'Satchel', smith: 'Smithing Table', ender: 'Ender Chest', bench: 'Workbench', kiln: 'Kiln', crate: 'Crate', catalog: 'Everything', sign: 'Sign', waystones: 'Waystones', naming: 'Waystone', mirror: 'Mirror', trade: 'Trade', joiner: "Joiner's Bench", voice: 'Voice chat', helix_events: "Helix's Town Events", desk: 'Desk', nightstand: 'Nightstand', cabinet: 'Cabinet', drawers: 'Chest of Drawers', wardrobe: 'Wardrobe', wall_cupboard: 'Wall Cupboard', counter: 'Kitchen Counter', icebox: 'Icebox', fridge: 'Modern Fridge', stove: 'Cooking Stove', dispenser: 'Dispenser', dropper: 'Dropper', hopper: 'Hopper', crate_cart: 'Cart with a crate', hopper_cart: 'Cart with a hopper', crate_boat: 'Boat with a crate', packs: 'Crates on its back', barrel: 'Barrel', forge: 'Forge', smoker: 'Smokehouse', still: 'Alembic', runes: 'Enchanting Table', anvil: 'Anvil', whetstone: 'Grindstone' };
/** What has to stand there for the window to stay open. */
const STANDS: Partial<Record<Kind, string>> = { bench: 'workbench', smith: 'smithing_table', ender: 'ender_chest', runes: 'rune_table', anvil: 'anvil', whetstone: 'whetstone' };
/** How many slots lie side by side. */
const COLS: Partial<Record<Kind, number>> = { dispenser: 3, dropper: 3, hopper: 5, hopper_cart: 5, packs: 5 };
const matches = (d: ItemDef, what: string) => d.name.toLowerCase().includes(what) || !!d.also?.includes(what);
const boxed = (k: Kind): k is BoxKind => k in BOXES;
/** Those with a fire in them. */
const oven = (k: Kind): boolean => k === 'kiln' || k === 'forge' || k === 'smoker' || k === 'stove';
/** How it sounds when one closes it. */
const SHUTS: Partial<Record<Kind, string>> = { ender: 'crateShut', crate: 'crateShut', crate_cart: 'crateShut', crate_boat: 'crateShut', packs: 'crateShut', barrel: 'crateShut', stove: 'crateShut', desk: 'drawer', nightstand: 'drawer', drawers: 'drawer', cabinet: 'cupboardShut', wardrobe: 'cupboardShut', wall_cupboard: 'cupboardShut', counter: 'cupboardShut', icebox: 'cupboardShut', fridge: 'cupboardShut' };
const wears = (key: string) => { const d = item(key); return !!(d.tool ?? d.armor); };
const levels = (n: number) => `${n} level${n === 1 ? '' : 's'}`;
/** What a recipe makes. */
const made = (r: Recipe): Stack => ({ key: r.out, n: r.count, ...(r.lore ? { lore: r.lore } : {}) });
/** A faint picture of what belongs into an empty slot. */
const ghost = (key: string) => h('span', 'glyph', icon(key));

/** How many of everything lie in the given slots. */
function tally(slots: readonly Slot[]): Map<string, number> { const have = new Map<string, number>(); for (const s of slots) if (s) have.set(s.key, (have.get(s.key) ?? 0) + s.n); return have; }
/** Which items from the given slots would fill a recipe, or null when something is missing. */
export const plan = (r: Recipe, slots: readonly Slot[]): (string | null)[] | null => assign(r, tally(slots));
/** Whether a recipe can be filled, for whoever asks that about all of them. Most need something of which there is nothing at all, and that is found out quickly. */
export function able(slots: readonly Slot[]): (r: Recipe) => boolean {
  const have = tally(slots), keys = [...have.keys()], known = new Map<string, boolean>(), some = (need: string) => { let b = known.get(need); if (b === undefined) known.set(need, (b = keys.some((k) => fits(need, k)))); return b; };
  return (r) => r.cells.every((c) => !c || some(c)) && assign(r, new Map(have)) !== null;
}
/** Takes what a recipe needs from what there is. */
function assign(r: Recipe, have: Map<string, number>): (string | null)[] | null {
  const out: (string | null)[] = r.cells.map(() => null), order = r.cells.map((_, i) => i).filter((i) => r.cells[i]).sort((a, b) => Number(r.cells[a]![0] === '#') - Number(r.cells[b]![0] === '#'));
  for (const i of order) {
    const need = r.cells[i]!;
    let best: string | null = need[0] !== '#' && have.get(need) ? need : null;
    // of what there is of a kind, the one there is most of
    if (need[0] === '#') for (const [k, n] of have) if (n > 0 && fits(need, k) && (best === null || n > have.get(best)!)) best = k;
    if (!best) return null;
    have.set(best, have.get(best)! - 1);
    out[i] = best;
  }
  return out;
}

/** A window with slots: the satchel, a workbench, a kiln, a crate or the creative shelf. */
export class Window implements Sheet {
  readonly el: HTMLElement;
  readonly kind: Kind;
  readonly at: [number, number, number] | null;
  private readonly game: Game;
  private readonly cells: Cell[] = [];
  private carry: Slot = null;
  private readonly hand = h('div', 'slot carry');
  private handSeen = '?';
  private readonly tip = h('div', 'tip');
  private grid: Slot[] = [];
  private readonly wide: number;
  private made: Slot[] = [null];
  private kiln: KilnState | null = null;
  private drag: { button: number; over: Cell[] } | null = null;
  /** The left button is still down after it has taken something or sent it across, and does the same to every slot it comes over. */
  private sweeps = false;
  /** How far the wheel has turned towards the next notch, over which slot and when. */
  private readonly wheel: { by: number; over: Cell | null; at: number } = { by: 0, over: null, at: 0 };
  /** Everything there is, and how to come by it. */
  private readonly lookup: Lookup;
  private lastPick: { cell: Cell; at: number } | null = null;
  private hovered: Cell | null = null;
  private x = 0;
  private y = 0;
  private finger: { id: number; x0: number; y0: number; cell: Cell | null; moved: boolean; long: boolean; drags: boolean; timer: number } | null = null;
  private lastTap: { cell: Cell; at: number } | null = null;
  private readonly panel: HTMLElement;
  /** Names what the finger has picked up, which would hide a label next to it. */
  private readonly what = h('span', 'called');
  private readonly shut: () => void;
  private stockSeen = '';
  private filter = '';
  private tab: Tab | 'all' = 'build';
  private bookEl: HTMLElement | null = null;
  /** The recipes in it, as long as somebody wears a headset: there everything that is new on the page has to be printed. */
  private readonly listed = new Map<Recipe, HTMLElement>();
  /** How many recipes are listed in a headset. */
  private some = SOME;
  private shelfEl: HTMLElement | null = null;
  private guard: HTMLElement | null = null;
  private arrow: HTMLElement | null = null;
  private flame: HTMLElement | null = null;
  /** The enchanting table: what it offers, and for what. */
  private bids: { el: HTMLButtonElement; name: HTMLElement; needs: HTMLElement; price: HTMLElement }[] = [];
  private offered: (Offer | null)[] = [];
  private offeredFor = '';
  /** One line of help or price under the slots. */
  private readonly line = h('p', 'line');
  private naming: HTMLInputElement | null = null;
  private namedFor = '';
  private stirs: [string, HTMLElement][] = [];
  /** Trading: one row for each thing they will ever offer, how far they have got, and when the player last said a word. */
  private wares: readonly Trade[] = [];
  private goods: { el: HTMLButtonElement; cost: HTMLElement[]; got: HTMLElement; note: HTMLElement; seen: string[] }[] = [];
  private readonly standing = h('div', 'standing');
  private asked = 0;
  /** What went wrong, and until when that is worth telling. */
  private moan: [text: string, until: number] = ['', 0];
  private readonly off: (() => void)[] = [];

  constructor(game: Game, kind: Kind, at: [number, number, number] | null, close: () => void) {
    this.game = game;
    this.kind = kind;
    this.at = at;
    this.wide = kind === 'bench' ? 3 : 2;
    this.shut = close;
    const inv = () => game.player.inv.slots, panel = this.panel = h('div', 'panel');
    if (kind === 'bag' || kind === 'bench') this.grid = Array(this.wide * this.wide).fill(null);
    if (kind === 'smith') this.grid = [null, null, null];
    if (kind === 'runes' || kind === 'anvil' || kind === 'whetstone') this.grid = [null, null];
    if (oven(kind) || kind === 'still') this.kiln = game.sim.kiln(...at!);
    this.el = h('div', 'veil', panel, this.hand, this.tip);
    const main = h('div', 'main');
    const cross = button('', 'cross-out', close);
    cross.setAttribute('aria-label', 'Close');
    cross.append(svg('0 0 24 24', '<path d="M5 5l14 14M19 5L5 19"/>'));
    const job = kind === 'trade' ? this.other?.wit?.job : null;
    const role = kind === 'trade' ? this.other?.wit?.roleTitle : null;
    panel.append(h('h2', '', role ?? (job ? TITLE[job] : TITLES[kind]), this.what), cross);

    if (kind === 'catalog') this.catalog(main);
    else if (kind === 'trade') main.append(this.standing, this.line);
    else if (kind === 'runes') main.append(this.table());
    else if (kind === 'anvil') main.append(this.smithy());
    else if (kind === 'ender') main.append(this.block(() => game.player.inv.ender, 0, 27, 9, 'box'), h('div', 'gap'));
    else if (kind === 'smith' || kind === 'whetstone') {
      this.arrow = h('div', 'arrow', svg('0 0 32 24', ARROW));
      main.append(h('div', 'make', h('div', 'grid', ...this.grid.map((_, i) => this.place(i))), this.arrow, this.cell(() => this.made, 0, 'made', 'big')), this.line);
      main.querySelector<HTMLElement>('.grid')!.style.setProperty('--c', kind === 'smith' ? '3' : '1');
    } else if (kind === 'still') main.append(this.alembic());
    else if (boxed(kind) && !oven(kind)) { const c = game.sim.box(kind, at!) ?? [], b = this.block(() => c, 0, c.length, COLS[kind] ?? 9, 'box'); if (COLS[kind]) b.classList.add('hot'); main.append(b, h('div', 'gap')); }
    else if (oven(kind)) {
      const k = this.kiln!, s = () => k.slots;
      this.flame = h('div', 'flame', svg('0 0 24 24', FLAME), svg('0 0 24 24', FLAME, 'fill'));
      this.arrow = h('div', 'arrow', svg('0 0 32 24', ARROW), svg('0 0 32 24', ARROW, 'fill'));
      main.append(h('div', 'make', h('div', '', this.cell(s, 0, 'input'), this.flame, this.cell(s, 1, 'fuel')), this.arrow, this.cell(s, 2, 'done', 'big')));
    } else {
      const g = h('div', 'grid');
      g.style.setProperty('--c', String(this.wide));
      this.grid.forEach((_, i) => g.append(this.cell(() => this.grid, i, 'craft')));
      this.arrow = h('div', 'arrow', svg('0 0 32 24', ARROW));
      const row = h('div', 'make', g, this.arrow, this.cell(() => this.made, 0, 'made', 'big'));
      if (kind === 'bag') { const w = this.armor(); w.style.marginRight = 'auto'; row.prepend(w); }
      main.append(row);
    }
    if (kind !== 'catalog') main.append(this.block(inv, HOTBAR, 27, 9, 'store'), h('div', 'gap'));
    const hot = this.block(inv, 0, HOTBAR, 9, 'hot');
    hot.classList.add('hot');
    main.append(kind === 'catalog' ? h('div', 'both', hot, this.aside()) : hot);
    if (kind === 'bag' || kind === 'bench') panel.append(h('div', 'split', main, this.book())); else if (kind === 'still') panel.append(h('div', 'split', main, this.lore())); else if (kind === 'trade') panel.append(h('div', 'split', this.market(), main)); else panel.append(main);

    const on = <K extends keyof WindowEventMap>(t: K, f: (e: WindowEventMap[K]) => void) => { addEventListener(t, f); this.off.push(() => removeEventListener(t, f)); };
    on('mousemove', (e) => { this.x = e.clientX; this.y = e.clientY; this.follow(); });
    on('mouseup', (e) => this.drop(e));
    this.el.addEventListener('mousedown', (e) => {
      if (e.target !== this.el) return;
      if (this.carry) { const s = this.carry; if (e.button === 2 && s.n > 1) { this.game.toss({ ...s, n: 1 }); s.n--; } else { this.game.toss(s); this.carry = null; } } else close();
    });
    this.el.addEventListener('pointerdown', (e) => this.touch(e));
    on('pointermove', (e) => this.stroke(e));
    on('pointerup', (e) => this.leave(e));
    on('pointercancel', (e) => { if (this.finger?.id === e.pointerId) { clearTimeout(this.finger.timer); this.finger = null; this.drag?.over.forEach((c) => c.el.classList.remove('over')); this.drag = null; } });
    this.off.push(() => clearTimeout(this.finger?.timer));
    this.el.addEventListener('wheel', (e) => this.roll(e), { passive: false });
    this.tip.hidden = true;
    this.lookup = new Lookup({
      creative: game.player.creative, full: kind === 'catalog', aside: game.wearer?.names.aside ?? 'A', stock: () => [...game.player.inv.slots, ...this.grid],
      room: (r) => (!this.crafts ? null : this.holds(r) ? 'yes' : 'bench'), lay: (r, all) => this.fill(r, all), click: () => game.audio.ui('click', 0.3),
      tell: (s, more) => { if (s) this.describe({ el: this.tip, list: () => [s], i: 0, role: 'book', seen: '' }, more); else this.tip.hidden = true; },
    }, this.el, panel);
    panel.append(this.lookup.lens);
    this.el.insertBefore(this.lookup.el, this.hand);
    this.refresh(true);
  }

  fit() { grow(this.el, this.panel); this.lookup.fit(); }
  before(e: KeyboardEvent, typing: boolean) { const c = this.hovered; return this.lookup.key(e, typing, (c && c.list()[c.i]?.key) ?? null); }
  get top() { return this.lookup.busy ? this.lookup.el : this.el; }
  uncover(step = false) { return this.lookup.away(step); }

  // ------------------------------------------------------------ fingers

  private under(x: number, y: number): Cell | null {
    const el = document.elementFromPoint(x, y)?.closest('.slot');
    return el ? this.wired.get(el) ?? null : null;
  }
  /** Tap: take and put. Twice: send across. Drag: move, or share out what is in hand. Rest: half of it, or one by one. */
  private touch(e: PointerEvent) {
    if (e.pointerType === 'mouse' || (this.finger && !e.isPrimary)) return;
    clearTimeout(this.finger?.timer); // the list may have been drawn anew under a finger, which then left unnoticed
    this.finger = null;
    const t = e.target as Element, slot = t.closest('.slot'), cell = slot ? this.wired.get(slot) ?? null : null;
    if (!cell && t !== this.el) { this.tip.hidden = true; return; } // tabs, search fields and the edge of the window
    e.preventDefault(); // no mouse events afterwards
    this.tip.hidden = true;
    this.x = e.clientX; this.y = e.clientY;
    this.finger = { id: e.pointerId, x0: e.clientX, y0: e.clientY, cell, moved: false, long: false, drags: false, timer: window.setTimeout(() => this.rest(), 380) };
  }
  private rest() {
    const f = this.finger, c = f?.cell;
    if (!f || !c || f.moved) return;
    f.long = true;
    if (c.role === 'book') { this.press(c, { button: 0, shiftKey: true }); return; }
    if (c.role === 'made') { this.press(c, { button: 0, shiftKey: true }); return; }
    if (this.carry && c.role !== 'shelf') {
      this.press(c, { button: 2 });
      this.drop({ button: 2 });
      if (this.carry) f.timer = window.setTimeout(() => this.rest(), 230);
      return;
    }
    this.press(c, { button: 2 });
    f.drags = this.carry !== null;
  }
  private stroke(e: PointerEvent) {
    const f = this.finger;
    if (!f || e.pointerId !== f.id) return;
    if (!f.moved) {
      if (Math.hypot(e.clientX - f.x0, e.clientY - f.y0) < 12) return;
      f.moved = true;
      clearTimeout(f.timer);
      const c = f.cell;
      if (c && !f.long && c.role !== 'book' && c.role !== 'shelf') { // those scroll
        const had = this.carry !== null; this.press(c, { button: 0 }); f.drags = !had && this.carry !== null; }
    }
    this.x = e.clientX; this.y = e.clientY;
    const c = this.under(this.x, this.y);
    if (this.drag && c) this.over(c);
    this.follow();
  }
  private leave(e: PointerEvent) {
    const f = this.finger;
    if (!f || e.pointerId !== f.id) return;
    this.finger = null;
    clearTimeout(f.timer);
    const c = this.under(e.clientX, e.clientY);
    if (f.moved) {
      if (this.drag) this.drop(this.drag);
      else if (f.drags && c && c !== f.cell) { this.press(c, { button: 0 }); this.drop({ button: 0 }); }
      else if (f.drags && !c && this.carry && !this.panel.contains(document.elementFromPoint(e.clientX, e.clientY))) { this.game.toss(this.carry); this.carry = null; this.follow(); }
      return;
    }
    if (f.long) return;
    if (!f.cell) { if (this.carry) { this.game.toss(this.carry); this.carry = null; this.follow(); } else this.shut(); return; }
    const q = f.cell, now = performance.now(), twice = this.lastTap?.cell === q && now - this.lastTap.at < 320;
    this.lastTap = twice ? null : { cell: q, at: now };
    if (twice && this.carry && q.role !== 'book' && q.role !== 'shelf') {
      // the first tap took it into the hand
      if (q.role === 'made') { const s = this.carry; this.carry = null; this.back(s); this.takeMade(64); return; }
      const list = q.list();
      if (!list[q.i]) { list[q.i] = this.carry; this.carry = null; this.send(q); this.follow(); return; }
    }
    if (q.role === 'book') this.describe(q);
    this.press(q, { button: 0 });
    this.drop({ button: 0 });
  }

  // ------------------------------------------------------------ building the window

  private cell(list: () => Slot[], i: number, role: Role, extra = ''): HTMLElement {
    const el = h('div', `slot ${extra}`), c: Cell = { el, list, i, role, seen: '?' };
    this.wire(c);
    this.cells.push(c);
    return el;
  }
  /** A slot of an enchanting table, an anvil or a grindstone. */
  private place(i: number, ...inside: Node[]): HTMLElement { const el = this.cell(() => this.grid, i, 'place'); el.append(...inside); return el; }
  private table(): HTMLElement {
    const list = h('div', 'offers');
    for (let i = 0; i < 3; i++) {
      const name = h('b'), needs = h('span', 'needs'), price = h('small'), el = button('', 'offer', () => this.carve(i));
      el.append(svg('0 0 24 24', `<path d="${['M12 4v16M8 9l4-5 4 5', 'M8 4v16M16 4v16M8 9l8 6', 'M12 3v18M6 7l12 10M18 7L6 17'][i]}"/>`, 'sigil'), h('div', '', name, price), needs);
      this.bids.push({ el, name, needs, price });
      list.append(el);
    }
    return h('div', 'station', h('div', 'make', h('div', 'pair', this.place(0, ghost('iron_blade')), this.place(1, ghost(FEE))), list), this.line);
  }
  private smithy(): HTMLElement {
    const name = this.naming = h('input', 'search name');
    name.maxLength = NAME;
    name.setAttribute('aria-label', 'Name');
    this.arrow = h('div', 'arrow', svg('0 0 32 24', ARROW));
    return h('div', 'station', name, h('div', 'make', this.place(0), h('span', 'plus', '+'), this.place(1), this.arrow, this.cell(() => this.made, 0, 'made', 'big')), this.line);
  }
  private alembic(): HTMLElement {
    const s = () => this.kiln!.slots, at = (i: number, key: string) => { const el = this.cell(s, i, 'place'); el.append(ghost(key)); return el; };
    this.flame = h('div', 'flame', svg('0 0 24 24', FLAME), svg('0 0 24 24', FLAME, 'fill'));
    this.arrow = h('div', 'arrow down', svg('0 0 32 24', ARROW), svg('0 0 32 24', ARROW, 'fill'));
    return h('div', 'station', h('div', 'make brew', h('div', 'heat', at(HEAT, 'coal'), this.flame), h('div', 'cook', at(STIR, 'nether_wart'), this.arrow, h('div', 'vials', at(0, 'water_vial'), at(1, 'water_vial'), at(2, 'water_vial')))), this.line);
  }
  /** Whom the player trades with. */
  private get other(): Mob | null { return this.game.mobs.list.find((q) => q.id === this.at![0] && !q.dead) ?? null; }
  /** Everything they will ever offer. Those for which they still have a lot to learn stay out of sight. */
  private market(): HTMLElement {
    const list = h('div', 'offers wares');
    this.wares = this.other?.wit?.wares ?? [];
    this.wares.forEach((t, i) => {
      const el = h('button', 'offer'), cost = t.give.map(() => h('span', 'ware')), got = h('span', 'ware'), note = h('small'), runes = [...read(t.get).runes].flatMap(([k, l], j, all) => [h('span', '', runeName(k, l) + (all[j + 1] ? ',' : '')), ' ']);
      el.type = 'button';
      el.append(h('span', 'cost', ...cost), svg('0 0 32 24', ARROW, 'gives'), got, h('span', 'named', h('b', '', nameOf(t.get.key)), ...(runes.length ? [h('em', '', ...runes)] : []), note));
      // a finger that rests on it means as many as possible, as Shift does
      let rest = 0, done = false;
      const off = () => clearTimeout(rest);
      el.addEventListener('pointerdown', (e) => { done = false; off(); if (e.pointerType !== 'mouse') rest = window.setTimeout(() => { done = true; this.swap(i, true); }, 420); });
      for (const what of ['pointerup', 'pointercancel', 'pointerleave'] as const) el.addEventListener(what, off);
      this.off.push(off);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
      el.addEventListener('click', (e) => { if (!done) this.swap(i, e.shiftKey); done = false; });
      el.addEventListener('mouseenter', (e) => { this.x = e.clientX; this.y = e.clientY; this.describe({ el, list: () => [t.get], i: 0, role: 'shelf', seen: '' }); });
      el.addEventListener('mouseleave', () => { this.tip.hidden = true; });
      this.goods.push({ el, cost, got, note, seen: [] });
      list.append(el);
    });
    return list;
  }
  /** Takes them up on an offer, once or as often as possible. */
  private swap(i: number, all: boolean) {
    const g = this.game, p = g.player, m = this.other, t = m?.wit?.wares[i], complain = (text: string) => { this.moan = [text, performance.now() + 2600]; g.audio.ui('dry', 0.5); };
    if (!m || !t) return;
    const { out, rank } = booked(m.gift), price = p.creative ? [] : priced(t, m.collar & 3), slots = p.inv.slots, trial = slots.map((s) => (s ? { ...s } : null));
    if (t.rank > rank || (out >> i) & 1) { complain('That is sold out for now'); return; }
    const most = barter(trial, t, price, all ? t.uses : 1, this.bagFirst);
    if (!most) { const s = lacking(slots, price); complain(s ? `That costs ${s.n} ${nameOf(s.key)}` : 'There is no room in your satchel'); return; }
    const n = g.link ? most : m.wit!.deal(i, p, most);
    barter(slots, t, price, n, this.bagFirst);
    if (g.link) g.link.trade(m, i, n);
    this.moan = ['', 0];
  }
  /** What stirred into what gives which potion. */
  private lore(): HTMLElement {
    const list = h('div', 'stirs'), row = (key: string, what: string) => { const el = h('div', '', icon(key), h('span', '', what)); el.title = nameOf(key); this.stirs.push([key, el]); list.append(el); };
    for (const key of PLAIN) row(key, 'Plain brew, from water');
    for (const [key, e] of Object.entries(ESSENCE)) if (key !== 'raw_char') row(key, EFFECT[e].name);
    row('bitter_paste', 'Turns good into bad');
    row('thrum_dust', 'Lasts longer');
    row('crystal_shard', 'Stronger');
    row('spore_dust', 'Makes it a flask to throw');
    return h('div', 'side', h('h3', '', 'What goes in'), list);
  }
  private readonly wired = new WeakMap<Element, Cell>();
  private over(c: Cell) {
    if (this.drag?.button === 2) { this.sow(c); return; }
    if (this.drag && !this.drag.over.includes(c) && this.carry && this.takes(c, this.carry) && (!c.list()[c.i] || same(c.list()[c.i] ?? null, this.carry))) { this.drag.over.push(c); c.el.classList.add('over'); }
  }
  private wire(c: Cell) {
    this.wired.set(c.el, c);
    c.el.dataset.role = c.role;
    c.el.addEventListener('mousedown', (e) => { e.preventDefault(); this.press(c, e); });
    c.el.addEventListener('mouseenter', (e) => { this.hovered = c; this.x = e.clientX; this.y = e.clientY; this.describe(c); this.follow(); this.over(c); if (this.sweeps) this.sweep(c, e); });
    c.el.addEventListener('mouseleave', () => { if (this.hovered === c) this.hovered = null; this.tip.hidden = true; });
  }
  private block(list: () => Slot[], from: number, n: number, cols: number, role: Role): HTMLElement {
    const g = h('div', 'grid');
    g.style.setProperty('--c', String(cols));
    for (let i = 0; i < n; i++) g.append(this.cell(list, from + i, role));
    return g;
  }
  private armor(): HTMLElement {
    const w = h('div', 'grid'), names = ['hood', 'coat', 'leggings', 'boots'] as const;
    w.style.setProperty('--c', '2');
    names.forEach((n, i) => { const el = this.cell(() => this.game.player.inv.armor, i, 'armor'); el.append(glyph(n)); w.append(el); });
    this.guard = h('div', 'guard');
    return h('div', 'gear', h('div', '', w, this.guard), this.aside());
  }
  /** What the left hand holds. */
  private aside(): HTMLElement { const el = this.cell(() => this.game.player.inv.left, 0, 'left', 'lefthand'); el.append(glyph('left')); return el; }
  private book(): HTMLElement {
    const find = h('input', 'search');
    find.placeholder = 'Find a recipe';
    find.setAttribute('aria-label', 'Find a recipe');
    find.addEventListener('input', () => { this.filter = find.value.trim().toLowerCase(); this.stockSeen = ''; });
    this.bookEl = h('div', 'book');
    this.bookEl.addEventListener('scroll', () => { if (this.bookEl!.childElementCount === this.some && ending(this.bookEl!)) this.some += MORE; }, { passive: true });
    return h('div', 'side', h('h3', '', 'Recipes'), find, this.bookEl);
  }
  private catalog(main: HTMLElement) {
    const tabs = h('div', 'tabs'), find = h('input', 'search'), show = () => {
      for (const b of tabs.querySelectorAll('button')) b.classList.toggle('on', !this.filter && b.dataset.tab === this.tab);
      // of all that furnishes a house there is one of each, in the wood and the colour chosen above it
      const f = this.filter, home = f ? seek(f) : this.tab === 'home' ? WARES : [], all = [...ITEMS.values()].filter((d) => d.tab !== 'home').flatMap((d): Stack[] => {
        const here = f ? matches(d, f) : d.tab === this.tab;
        if (d.key === 'star' || d.key === 'rocket') return here ? [...(d.key === 'rocket' ? [{ key: d.key, n: 1 }] : []), ...SHOWN().filter((s) => s.key === d.key)] : [];
        if (d.key !== 'rune_book') return here ? [{ key: d.key, n: 1 }] : [];
        return TOMES().filter((_, i) => { const r = RUNE[RUNES[i]!]; return here || (f && (r.name.toLowerCase().includes(f) || r.also.includes(f))); });
      });
      const put = (s: Stack) => { const list = [s], el = h('div', 'slot'), c: Cell = { el, list: () => list, i: 0, role: 'shelf', seen: '' }; paint(el, list[0]!); this.wire(c); return el; }, { scrollTop } = this.shelfEl!, same = seen === `${f}|${this.tab}`;
      this.shelfEl!.replaceChildren(...all.map(put), ...SHELVES.flatMap(([k, name]) => { const l = home.filter((w) => w.shelf === k); return l.length ? [...(f ? [] : [h('h3', '', name)]), ...l.map((w) => put({ key: chosen(w), n: 1 }))] : []; }));
      this.shelfEl!.scrollTop = same ? scrollTop : 0;
      seen = `${f}|${this.tab}`;
      pots.el.hidden = !home.length;
      pots.show();
    }, pots = dabs(() => show());
    let seen = '';
    for (const [k, name] of TABS) { const b = button(name, '', () => { this.tab = k; this.filter = find.value = ''; show(); }); b.dataset.tab = k; tabs.append(b); }
    find.placeholder = 'Search';
    find.setAttribute('aria-label', 'Search items');
    find.addEventListener('input', () => { this.filter = find.value.trim().toLowerCase(); show(); });
    tabs.append(find);
    this.shelfEl = h('div', 'grid shelf many');
    main.append(tabs, pots.el, this.shelfEl, h('div', 'gap'));
    show();
  }

  private listRecipes() {
    const inv = this.game.player.inv.slots, many = headset() ? this.some : Infinity, seen = `${this.filter}|${many}|${[...inv, ...this.grid].map(mark).join()}`;
    if (seen === this.stockSeen) return;
    this.stockSeen = seen;
    const can = able([...inv, ...this.grid]), rows = RECIPES.filter((r) => !this.filter || matches(item(r.out), this.filter)).map((r) => ({ r, small: this.holds(r), ok: can(r) }));
    // what can be made now comes first
    rows.sort((a, b) => Number(b.ok && b.small) - Number(a.ok && a.small));
    const book = this.bookEl!, all = rows.slice(0, many).map(({ r, small, ok }) => {
      const cls = `slot ${ok && small ? 'yes' : 'no'}`, was = this.listed.get(r);
      if (was) { if (was.className !== cls) { was.className = cls; was.remove(); } return was; }
      const list = [made(r)], el = h('div', cls), c: Cell = { el, list: () => list, i: 0, role: 'book', seen: '', recipe: r };
      paint(el, list[0]!); this.wire(c);
      if (headset()) this.listed.set(r, el);
      return el;
    });
    if (!this.listed.size) { book.replaceChildren(...all); return; }
    // only those that can be made now, or no longer, have another place. The others stay where they are, so there is less to be laid out
    const here = new Set(all);
    for (const e of [...book.children] as HTMLElement[]) if (!here.has(e)) e.remove();
    all.forEach((e, i) => { const at = book.children[i] ?? null; if (at !== e) book.insertBefore(e, at); });
  }

  // ------------------------------------------------------------ rules

  private takes(c: Cell, s: Stack): boolean {
    switch (c.role) {
      case 'made': case 'done': case 'shelf': case 'book': return false;
      case 'armor': return item(s.key).armor?.slot === c.i;
      case 'fuel': return !!item(s.key).fuel;
      case 'input': return this.smelts(s.key);
      case 'place':
        if (this.kind === 'smith') return c.i === 0 ? s.key === 'netherite_upgrade' : c.i === 1 ? UPGRADES.has(s.key) : s.key === 'netherite_ingot';
        if (this.kind === 'runes') return c.i ? s.key === FEE : s.key === 'book' || s.key === 'rune_book' || wears(s.key);
        if (this.kind === 'whetstone') return s.key === 'rune_book' || wears(s.key);
        if (this.kind === 'still') return c.i === STIR ? STIRS.has(s.key) : c.i === HEAT ? s.key === 'coal' || s.key === 'charcoal' : VIALS(s.key);
        return true;
      case 'box': return !shelled(s.key) || !SHELLS.has(c.list());
      default: return true;
    }
  }
  /** How many may lie in such a slot. */
  private limit(c: Cell) { return c.role === 'armor' || (c.role === 'place' && this.kind === 'runes' && !c.i) ? 1 : Infinity; }
  /** What was learnt from baking comes with the bread. A server sees to that by itself. */
  private earn(c: Cell) {
    const k = this.kiln;
    if (c.role !== 'done' || !k?.xp || this.game.link) return;
    this.game.player.learn(portion(k.xp));
    k.xp = 0;
  }
  private press(c: Cell, e: Press) {
    // done typing in a search field: the keys belong to the window again
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
    const g = this.game, list = c.list(), s = list[c.i] ?? null, left = e.button === 0, inv = g.player.inv;
    if (e.button === 1) { if (g.player.creative && s) this.carry = { ...s, n: item(s.key).stack }; this.follow(); return; }
    if (c.role === 'book') { this.fill(c.recipe!, !!e.shiftKey); return; }
    if (c.role === 'shelf') {
      if (this.carry) { if (same(this.carry, s) && left) this.carry.n = Math.min(item(s!.key).stack, this.carry.n + 1); else if (!left && this.carry.n > 1) this.carry.n--; else this.carry = null; }
      else if (e.shiftKey) { const full = { ...s!, n: item(s!.key).stack }, free = inv.slots.slice(0, HOTBAR).findIndex((q) => !q); if (free >= 0) inv.slots[free] = full; else inv.held = full; } else this.carry = { ...s!, n: left ? 1 : item(s!.key).stack };
      g.audio.ui('click', 0.35);
      this.follow();
      return;
    }
    if (c.role === 'made') { this.takeMade(e.shiftKey ? 64 : 0); return; }
    if (e.shiftKey) { this.sweeps = left; if (s) this.send(c); return; }
    if (!this.carry) {
      if (!s) return;
      this.sweeps = left;
      this.earn(c);
      if (left || c.role === 'done') { this.carry = s; list[c.i] = null; this.lastPick = { cell: c, at: performance.now() }; } else { const n = Math.ceil(s.n / 2); this.carry = { ...s, n }; s.n -= n; if (!s.n) list[c.i] = null; }
      g.audio.ui('click', 0.3);
      this.follow();
      return;
    }
    if (left && this.lastPick && performance.now() - this.lastPick.at < 280 && this.lastPick.cell === c && !s) { this.gather(); this.lastPick = null; return; }
    if (c.role === 'done') { if (s && same(s, this.carry) && this.carry.n + s.n <= item(s.key).stack) { this.earn(c); this.carry.n += s.n; list[c.i] = null; } return; }
    if (e.button === 2) { this.drag = { button: 2, over: [] }; this.sow(c); return; }
    if (!this.takes(c, this.carry)) return;
    this.drag = { button: e.button, over: [c] };
    c.el.classList.add('over');
  }
  /** Puts as many as there is room for from the hand into a slot. */
  private put(c: Cell, n: number) {
    const held = this.carry!, list = c.list(), s = list[c.i] ?? null, k = Math.min(n, room(s, held), held.n, this.limit(c) - (s?.n ?? 0));
    if (k <= 0) return false;
    if (s) s.n += k; else list[c.i] = { ...held, n: k };
    held.n -= k;
    return true;
  }
  /** The right button lays down one at once, and one more in every slot it comes over, as often as it does. */
  private sow(c: Cell) {
    if (!this.carry || !this.takes(c, this.carry) || !this.put(c, 1)) return;
    if (!this.carry.n) this.carry = null;
    this.game.audio.ui('click', 0.3);
    this.follow();
  }
  /** The left button collects more of what it has taken, and with Shift it sends across whatever it comes over. */
  private sweep(c: Cell, { buttons, shiftKey }: MouseEvent) {
    const held = this.carry, list = c.list(), s = list[c.i] ?? null;
    if (!(buttons & 1)) { this.sweeps = false; return; } // it was let go outside of the page
    if (!s || c.role === 'made' || c.role === 'shelf' || c.role === 'book' || (held && !same(s, held))) return;
    if (shiftKey) this.send(c);
    else if (held && held.n + s.n <= item(s.key).stack) { this.earn(c); held.n += s.n; list[c.i] = null; this.game.audio.ui('click', 0.3); this.follow(); }
  }
  /** The wheel over a slot: down sends one of it across, up fetches one more from there. Lists go on scrolling. */
  private roll(e: WheelEvent) {
    const at = (e.target as Element).closest('.slot'), c = at ? this.wired.get(at) : undefined, w = this.wheel, now = performance.now(), d = e.deltaY || e.deltaX, by = e.deltaMode ? d * 40 : d;
    if (!c || c.role === 'shelf' || c.role === 'book' || e.ctrlKey) return;
    e.preventDefault();
    if (w.over !== c || now - w.at > 500 || by * w.by < 0) w.by = 0;
    w.over = c; w.at = now; w.by += by;
    // one notch of a wheel is one thing, however far that is in this browser; a touch pad comes in small steps
    const n = Math.abs(by) >= 50 ? Math.max(1, Math.round(Math.abs(by) / 120)) : Math.floor(Math.abs(w.by) / 50);
    for (let k = 0; k < n; k++) if (by > 0) this.push(c); else this.pull(c);
    if (n) w.by = 0;
  }
  private push(c: Cell) { if (c.role === 'made') this.takeMade(1); else if (c.list()[c.i]) this.send(c, 1); }
  private pull(c: Cell) {
    const s = c.list()[c.i] ?? null;
    if (!s || c.role === 'made' || c.role === 'done' || room(s, s) <= 0 || s.n >= this.limit(c)) return;
    const from = this.across(c).find((q) => same(q.list()[q.i] ?? null, s));
    if (!from) return;
    const list = from.list(), t = list[from.i]!;
    this.earn(from);
    s.n++;
    if (--t.n <= 0) list[from.i] = null;
    this.game.audio.ui('click', 0.3);
  }
  /** The slots on the other side of one, the last of them first. */
  private across(c: Cell): Cell[] {
    const own = (q: Cell) => q.role === 'store' || q.role === 'hot', far = this.cells.filter((q) => q.role === 'box' || q.role === 'place' || q.role === 'input' || q.role === 'fuel' || q.role === 'done');
    return (!own(c) ? this.cells.filter(own) : far.length ? far : this.cells.filter((q) => own(q) && q.role !== c.role)).reverse();
  }
  private drop(e: Press) {
    const d = this.drag;
    if (e.button === 0) this.sweeps = false;
    if (!d || e.button !== d.button) return;
    this.drag = null;
    for (const c of d.over) c.el.classList.remove('over');
    const held = this.carry;
    if (!held || d.button === 2) return;
    if (d.over.length > 1) { const each = Math.max(1, Math.floor(held.n / d.over.length)); for (const c of d.over) this.put(c, each); }
    else { const c = d.over[0]!, list = c.list(), s = list[c.i] ?? null; if (!s || same(s, held)) this.put(c, held.n); else if (held.n <= this.limit(c)) { list[c.i] = held; this.carry = s; } }
    if (this.carry === held && held.n <= 0) this.carry = null;
    this.game.audio.ui('click', 0.3);
    this.follow();
  }
  /** Double click: collects equal items into the hand. */
  private gather() {
    const held = this.carry!, most = item(held.key).stack;
    for (const c of this.cells) { if (c.role === 'made' || c.role === 'done') continue; const list = c.list(), s = list[c.i]; if (!s || !same(s, held) || held.n >= most) continue; const k = Math.min(s.n, most - held.n); held.n += k; s.n -= k; if (!s.n) list[c.i] = null; }
    this.follow();
  }
  private readonly bagFirst = [...Array(27).keys()].map((i) => i + HOTBAR).concat([...Array(HOTBAR).keys()]);
  /** Shift click: moves a stack to the other side, or only so many of it. */
  private send(c: Cell, most = Infinity) {
    const inv = this.game.player.inv, list = c.list(), s = list[c.i]!, n = Math.min(s.n, most);
    let left = n;
    const to = (l: Slot[], order?: number[]) => { left = stow(l, { ...s, n: left }, order); };
    const hot = [...Array(HOTBAR).keys()], bag = this.bagFirst.slice(0, 27);
    if (this.kind === 'catalog') left = 0;
    else if (c.role !== 'store' && c.role !== 'hot') { this.earn(c); to(inv.slots, c.role === 'done' ? [...hot, ...bag] : this.bagFirst); }
    else if (this.cells.some((q) => q.role === 'place')) {
      // wherever it has a purpose; otherwise across
      for (const q of this.cells) {
        if (q.role !== 'place' || left <= 0 || !this.takes(q, s)) continue;
        const l = q.list(), was = l[q.i] ?? null, k = Math.min(left, this.limit(q) - (was?.n ?? 0), room(was, s));
        if (k <= 0) continue;
        if (was) was.n += k; else l[q.i] = { ...s, n: k };
        left -= k;
      }
      if (left === n) to(inv.slots, c.role === 'hot' ? bag : hot);
    } else {
      const worn = item(s.key).armor;
      const box = this.cells.find((q) => q.role === 'box');
      if (box) to(box.list());
      else if (this.kiln && this.smelts(s.key) && room(this.kiln!.slots[0] ?? null, s)) to(this.kiln!.slots, [0]);
      else if (this.kiln && item(s.key).fuel && room(this.kiln!.slots[1] ?? null, s)) to(this.kiln!.slots, [1]);
      else if (worn && !inv.armor[worn.slot] && this.kind === 'bag') { inv.armor[worn.slot] = { ...s }; left = 0; this.game.audio.ui('equip', 0.6); }
      else if (s.key === 'shield' && !inv.off && this.kind === 'bag') { inv.off = { ...s }; left = 0; this.game.audio.ui('equip', 0.6); }
      else to(inv.slots, c.role === 'hot' ? bag : hot);
    }
    s.n -= n - left;
    if (s.n <= 0) list[c.i] = null;
    this.game.audio.ui('click', 0.3);
  }

  // ------------------------------------------------------------ crafting

  private get crafts() { return this.kind === 'bag' || this.kind === 'bench'; }
  private result(): Recipe | null { return this.crafts ? craft(this.grid.map((s) => s?.key ?? null), this.wide) : null; }
  /** What the grid makes: something from a recipe, a firework from whatever is in it, or one good thing from two worn ones. */
  private product(): Stack | null {
    if (this.kind === 'smith') return smith(this.grid);
    if (this.kind === 'anvil') return this.work()?.out ?? null;
    if (this.kind === 'whetstone') return grind(this.grid[0] ?? null, this.grid[1] ?? null)?.out ?? null;
    if (!this.crafts) return null;
    const r = this.result();
    return pyrotechnics(this.grid) ?? repainted(this.grid) ?? (r ? (r.varies ? null : made(r)) : patched(this.grid));
  }
  private work(): Work | null { return hammer(this.grid[0] ?? null, this.grid[1] ?? null, this.naming!.value, this.game.player.creative); }
  /** Is the work beyond what the player can pay? */
  private get barred() { const p = this.game.player, w = this.kind === 'anvil' && !p.creative ? this.work() : null; return !!w && (w.cost >= LIMIT || w.cost > p.level); }
  /** The enchanting table does its work: the first offer takes one level and one piece of lapis lazuli, the third three of each. */
  private carve(i: number) {
    const g = this.game, p = g.player, o = this.offered[i], s = this.grid[0], fee = this.grid[1] ?? null, n = i + 1;
    if (!o || !s) return;
    if (!p.creative) {
      if (p.level < o.level || (fee?.n ?? 0) < n) { g.audio.ui('dry', 0.5); return; }
      fee!.n -= n;
      if (!fee!.n) this.grid[1] = null;
      p.spend(n);
    }
    this.grid[0] = engraved(s, o.runes);
    p.seed = newSeed();
    const [x, y, z] = this.place3();
    g.audio.play('rune', x, y, z, 0.8);
    g.fx.sparkle(x, y + 0.6, z, 26, [0.9, 0.6, 1.8]);
  }
  /** One piece of work on the anvil: paid for, and hard on the anvil too. */
  private struck(w: Work) {
    const g = this.game, p = g.player, [x, y, z] = this.at!, b = this.grid[1];
    if (!p.creative) p.spend(w.cost);
    this.grid[0] = null;
    if (b && (b.n -= w.eats) <= 0) this.grid[1] = null;
    g.audio.play('anvil', x + 0.5, y + 1, z + 0.5, 0.8);
    g.fx.sparkle(x + 0.5, y + 1.05, z + 0.5, 8, [2, 1.1, 0.4]);
    const v = g.get(x, y, z), s = v >> 8, bad = (s >> 2) & 3;
    if (p.creative || (v & 255) !== B.ANVIL || !g.rng.chance(0.12)) return;
    g.world.set(x, y, z, bad >= 2 ? 0 : B.voxel(B.ANVIL, (s & 3) | ((bad + 1) << 2)));
    if (bad >= 2) { g.audio.shatter('metal', x + 0.5, y + 0.5, z + 0.5); g.fx.dust(x + 0.5, y + 0.6, z + 0.5, v, 24); g.ui.say('The anvil broke'); }
  }
  private smelts(key: string): boolean { return boxed(this.kind) && bakes(BOXES[this.kind], key) !== null; }
  private consume() {
    if (this.kind === 'smith') this.game.audio.play('anvil', ...this.place3(), 0.8);
    if (this.kind === 'anvil') { this.struck(this.work()!); return; }
    if (this.kind === 'whetstone') {
      const g = this.game, [x, y, z] = this.place3(), xp = grind(this.grid[0] ?? null, this.grid[1] ?? null)!.xp;
      this.grid = [null, null];
      g.audio.play('grind', x, y + 0.4, z, 0.8);
      g.fx.sparkle(x, y + 0.5, z, 10, [2, 1.2, 0.5]);
      if (xp) g.things.shed(x, y + 0.7, z, freed(xp, g.rng));
      return;
    }
    this.grid.forEach((s, i) => {
      if (!s) return;
      const rest = leftover(s.key);
      if (--s.n <= 0) this.grid[i] = rest ? { key: rest, n: 1 } : null;
      else if (rest) this.back({ key: rest, n: 1 });
    });
  }
  /** Takes what the grid makes into the hand, or straight into the satchel, up to so many times. */
  private takeMade(most: number) {
    const g = this.game, out = this.product(), again = () => { const s = this.crafts ? this.product() : null; return s?.n === out?.n && same(s, out); };
    if (!out) return;
    if (this.barred) { g.audio.ui('dry', 0.5); return; }
    let made = 0;
    if (most) {
      for (let k = 0; k < most && (!k || again()); k++) {
        const trial = g.player.inv.slots.map((s) => (s ? { ...s } : null));
        if (stow(trial, out, this.bagFirst) > 0) break;
        stow(g.player.inv.slots, out, this.bagFirst);
        this.consume();
        made++;
      }
    } else {
      if (this.carry && (!same(this.carry, out) || this.carry.n + out.n > item(out.key).stack)) return;
      if (this.carry) this.carry.n += out.n; else this.carry = { ...out };
      this.consume();
      made = 1;
    }
    if (made) { g.stats.crafted += made * out.n; if (this.crafts) g.audio.ui('craft', 0.6); }
    this.follow();
  }
  /** Is the grid large enough for it? */
  private holds(r: Recipe) { return r.shapeless ? r.cells.length <= this.wide * this.wide : r.w <= this.wide && r.h <= this.wide; }
  /** Lays out a recipe from what is in the satchel. */
  private fill(r: Recipe, all: boolean) {
    const g = this.game, inv = g.player.inv.slots;
    if (!this.holds(r)) { g.ui.say('This needs a workbench'); return; }
    if (this.result() !== r) this.clearGrid();
    for (let k = 0; k < (all ? 64 : 1); k++) {
      const p = plan(r, inv);
      if (!p) { if (!k && !this.result()) g.ui.say('Something is missing'); break; }
      const spots = p.map((key, i) => ({ key, at: r.shapeless ? i : Math.floor(i / r.w) * this.wide + (i % r.w) })).filter((q): q is { key: string; at: number } => !!q.key);
      if (spots.some(({ key, at }) => { const s = this.grid[at]; return s && (s.key !== key || s.n >= item(key).stack); })) break;
      // one stack is not like the next where something is written on them, or where they are worn
      const left = inv.map((s) => s?.n ?? 0), from = spots.map(({ key, at }) => { const s = this.grid[at], i = inv.findIndex((q, j) => left[j]! > 0 && q!.key === key && (!s || same(q, s))); if (i >= 0) left[i]!--; return i; });
      if (from.includes(-1)) break;
      spots.forEach(({ at }, j) => { const q = inv[from[j]!]!, s = this.grid[at]; if (s) s.n++; else this.grid[at] = { ...q, n: 1 }; if (--q.n <= 0) inv[from[j]!] = null; });
    }
    g.audio.ui('click', 0.35);
  }
  private back(s: Stack) { const left = stow(this.game.player.inv.slots, s, this.bagFirst); if (left > 0) this.game.toss({ ...s, n: left }); }
  private clearGrid() { this.grid.forEach((s, i) => { if (s) { this.back(s); this.grid[i] = null; } }); }

  // ------------------------------------------------------------ showing

  private follow() {
    const seen = mark(this.carry), all = bounds();
    if (seen !== this.handSeen) { this.handSeen = seen; paint(this.hand, this.carry); this.hand.hidden = !this.carry; this.what.textContent = this.carry ? titled(this.carry) : ''; }
    this.hand.style.left = `${this.x}px`;
    this.hand.style.top = `${this.y}px`;
    if (this.carry) this.tip.hidden = true;
    if (!this.tip.hidden) { const r = this.tip.getBoundingClientRect(); this.tip.style.left = `${Math.min(this.x + 16, all.w - r.width - 8)}px`; this.tip.style.top = `${Math.max(8, Math.min(this.y + 14, all.h - r.height - 8))}px`; }
  }
  private describe(c: Cell, more: readonly string[] = []) {
    const s = c.list()[c.i] ?? null;
    if (!s || this.carry) { this.tip.hidden = true; return; }
    const d = item(s.key), lines: string[] = [], sharp = edge(s, null);
    if (d.tool && sturdy(d.tool)) lines.push(`Damage ${d.tool.damage}${sharp ? ` + ${sharp}` : ''}, ${d.tool.rate} blows a second${d.tool.kind === 'blade' || d.tool.kind === 'shears' ? '' : `, digging speed ${d.tool.speed}`}`);
    if (d.food?.hunger) lines.push(`Restores ${d.food.hunger / 2} food`);
    lines.push(...telling(s));
    if (d.armor?.points) lines.push(`Protection ${d.armor.points}`);
    if (d.armor && s.key.startsWith('netherite_')) lines.push('10% less knockback');
    const uses = d.tool?.uses ?? d.armor?.uses;
    if (uses && c.role !== 'book') lines.push(`${uses - (s.wear ?? 0)} of ${uses} uses left`);
    if (d.fuel && this.kiln) lines.push(`Burns for ${d.fuel} seconds${this.kind === 'kiln' ? '' : ' in a kiln, half as long here'}`);
    for (const o of d.dose ?? []) lines.push(`${EFFECT[o.effect].what(o.level)}${o.ticks ? `, for ${lasting(o.ticks)}` : ''}`);
    if (d.hint) lines.push(d.hint);
    lines.push(...more);
    const { runes, name } = read(s), head = h('b', `${runes.size ? 'runic' : ''} ${name ? 'own' : ''}`, titled(s));
    this.tip.replaceChildren(head, ...(name ? [h('p', '', d.name)] : []), ...[...runes].map(([k, l]) => h('p', RUNE[k].curse ? 'rune curse' : 'rune', h('em', '', runeName(k, l)), RUNE[k].what)), ...lines.map((l) => h('p', '', l)));
    if (c.recipe) {
      const r = c.recipe, cols = r.shapeless ? Math.min(3, r.cells.length) : r.w, g = h('div', 'need'), stock = [...this.game.player.inv.slots, ...this.grid].filter((q): q is Stack => !!q).map((q) => ({ ...q }));
      g.style.setProperty('--c', String(cols));
      for (const need of r.cells) { const el = h('span'); if (need) { const have = stock.find((q) => q.n > 0 && fits(need, q.key)); if (have) have.n--; else el.className = 'lack'; el.append(icon(have?.key ?? sample(need))); } g.append(el); }
      this.tip.append(g);
      if (!r.shapeless && (r.w > this.wide || r.h > this.wide)) this.tip.append(h('p', '', 'Needs a workbench'));
    }
    this.tip.hidden = false;
    this.follow();
  }

  /** Number keys, F and Q act on the slot under the pointer. Returns true when the key was used. */
  key(e: KeyboardEvent): boolean {
    const c = this.hovered, inv = this.game.player.inv;
    if (!c || c.role === 'book') return false;
    const list = c.list(), s = list[c.i] ?? null, digit = /^Digit([1-9])$/.exec(e.code);
    if (digit || e.code === 'KeyF') {
      const to = digit ? inv.slots : inv.left, at = digit ? Number(digit[1]) - 1 : 0, other = to[at] ?? null;
      if (c.role === 'shelf') to[at] = { ...s!, n: item(s!.key).stack };
      else if (c.role === 'made') { const r = this.product(); if (r && !other && !this.barred) { to[at] = r; this.consume(); this.game.stats.crafted += r.n; if (this.crafts) this.game.audio.ui('craft', 0.6); } }
      else if ((!other || (this.takes(c, other) && other.n <= this.limit(c))) && !(c.role === 'done' && other)) { this.earn(c); to[at] = s; list[c.i] = other; }
      return true;
    }
    if (e.code === 'KeyQ' && s && c.role !== 'shelf' && c.role !== 'made') { const n = e.ctrlKey ? s.n : 1; this.game.toss({ ...s, n }); s.n -= n; if (s.n <= 0) list[c.i] = null; return true; }
    return false;
  }

  /** Called every frame; only touches what changed. Returns false when the window has to close. */
  refresh(first = false): boolean {
    const g = this.game;
    if (this.naming) this.label();
    this.made[0] = this.product();
    for (const c of this.cells) { const s = c.list()[c.i] ?? null, m = mark(s); if (m !== c.seen) { c.seen = m; paint(c.el, s); const gl = c.el.querySelector<SVGElement>('.glyph'); if (gl) gl.style.display = s ? 'none' : ''; if (this.hovered === c && !first) this.describe(c); } }
    if (this.bookEl) this.listRecipes();
    if (this.guard) { const p = g.player.inv.protection, text = p ? `Protection ${p}` : 'No armour'; if (this.guard.textContent !== text) this.guard.textContent = text; }
    if (this.kiln && this.at) {
      const now = g.sim.kiln(...this.at);
      this.arrow!.style.setProperty('--left', `${100 - (now.cook / (this.kind === 'still' ? BREW_TICKS : bakeTime(boxed(this.kind) ? BOXES[this.kind] : 0))) * 100}%`);
      this.flame!.style.setProperty('--top', `${now.burn > 0 ? 100 - (now.burn / Math.max(1, now.burnMax)) * 92 : 100}%`);
    }
    if (this.kind === 'runes') this.bid(); else if (this.kind === 'anvil') this.price(); else if (this.kind === 'still') this.foresee();
    else if (this.kind === 'smith') this.tell(this.made[0] ? 'Keeps its name, enchantments and wear' : 'Upgrade template  +  diamond gear  +  netherite ingot');
    else if (this.kind === 'whetstone') { const q = grind(this.grid[0] ?? null, this.grid[1] ?? null); this.tell(q ? (q.xp ? 'Takes the enchantments off and sets some experience free' : 'Two worn ones make a better one') : [...this.grid].some((s) => s && [...read(s).runes.keys()].some((k) => RUNE[k].curse)) ? 'No grindstone takes a curse off' : 'Takes enchantments off, or makes one good thing of two worn ones'); }
    this.lookup.update(performance.now());
    if (!this.at) return true;
    const [x, y, z] = this.place3(), b = g.player.body, there = this.kind === 'trade' ? this.haggle() : boxed(this.kind) ? g.sim.box(this.kind, this.at) !== null : B.keyOf(g.get(...this.at)) === STANDS[this.kind];
    return there && Math.hypot(b.x - x, b.y + 1 - y, b.z - z) < 7;
  }

  private tell(text: string, cls = '') { if (this.line.textContent !== text) this.line.textContent = text; if (this.line.className !== `line ${cls}`) this.line.className = `line ${cls}`; }
  /** Shows what the enchanting table offers for what lies on it. */
  private bid() {
    const g = this.game, p = g.player, s = this.grid[0] ?? null, n = shelves(g.get, ...this.at!), fee = this.grid[1]?.n ?? 0, key = `${s ? mark(s) : ''}|${n}|${p.seed}`;
    if (key !== this.offeredFor) { this.offeredFor = key; this.offered = s && open(s) ? offers(p.seed, s.key, n) : []; }
    this.bids.forEach(({ el, name, needs, price }, i) => {
      const o = this.offered[i] ?? null, can = !!o && (p.creative || (p.level >= o.level && fee > i)), first = o && [...o.runes][0], text = first ? `${runeName(...first)}${o!.runes.size > 1 ? ' and more' : ''}` : '';
      el.classList.toggle('none', !o);
      el.classList.toggle('no', !!o && !can);
      el.disabled = !o;
      if (name.textContent !== text) name.textContent = text;
      const cost = o ? (p.creative ? 'Free' : `${i + 1} lapis lazuli and ${levels(i + 1)}`) : '', at = o && !p.creative ? `Level ${o.level}` : '';
      if (price.textContent !== cost) price.textContent = cost;
      if (needs.textContent !== at) needs.textContent = at;
    });
    this.tell(s && !open(s) ? (read(s).runes.size ? 'It is enchanted already' : 'Only an anvil and an enchanted book can do that') : !fee && !p.creative && this.offered.some((o) => o) ? 'Pay with lapis lazuli: it goes into the lower slot' : n ? `${n} of 15 bookshelves nearby${n < 15 ? '. More make stronger offers' : ''}` : 'Bookshelves around the table make stronger offers');
  }
  /** Shows how things stand with whoever the player trades with. Returns false when they are gone or have had enough. */
  private haggle(): boolean {
    const g = this.game, p = g.player, m = this.other, now = performance.now();
    if (!m || m.accepts(null, p) !== 'ask' || m.aim === p || m.wit!.wares !== this.wares) return false; // whoever has forgotten their trade sells nothing
    if (now - this.asked > 5000) { if (this.asked) { if (g.link) g.link.offer(m, '', 'ask'); else m.offer(null, p); } this.asked = now; }
    const { out, rank, way } = booked(m.gift), text = (el: HTMLElement, what: string) => { if (el.textContent !== what) el.textContent = what; };
    m.wit!.wares.forEach((t, i) => {
      const { el, cost, got, note, seen } = this.goods[i]!, price = priced(t, m.collar & 3), gone = !!((out >> i) & 1), short = p.creative ? null : lacking(p.inv.slots, price);
      el.hidden = t.rank > rank;
      el.classList.toggle('none', gone);
      el.classList.toggle('no', !gone && !!short);
      [...price, t.get].forEach((s, k) => { const to = k < price.length ? cost[k]! : got, as = mark(s); if (seen[k] !== as) { seen[k] = as; paint(to, s); } });
      price.forEach((s, k) => cost[k]!.classList.toggle('lack', !p.creative && count(p.inv.slots, (key) => key === s.key) < s.n));
      text(note, gone ? 'Sold out for now' : p.creative ? 'Free' : '');
    });
    const job = m.wit!.job, last = rank >= RANKS.length - 1, how = `${rank}/${way}`;
    if (this.offeredFor !== how) {
      this.offeredFor = how;
      const bar = h('i'), meter = h('span', 'meter', bar);
      bar.style.width = `${way * 100}%`;
      this.standing.replaceChildren(...(job === 'pedlar' ? [h('small', '', 'Comes from far away and soon moves on')] : [h('b', '', RANKS[rank]!), meter, h('small', '', last ? 'Nobody knows the trade better' : `${RANKS[rank + 1]} next`)]));
    }
    if (now < this.moan[1]) this.tell(this.moan[0], 'bad');
    else if (m.collar & 3 && !p.creative) this.tell('Grateful to you, and asks for less than usual', 'ok');
    else this.tell(g.use.gamepad ? 'A takes an offer, Y takes it as often as you can' : headset() ? 'The trigger takes an offer, with the grip held as often as you can' : document.documentElement.classList.contains('touch') ? 'Tap an offer to take it, hold it for as many as you can' : 'Click an offer to take it, with Shift as often as you can');
    return true;
  }
  /** The field for the name follows what lies on the anvil. */
  private label() {
    const s = this.grid[0] ?? null, key = s ? `${s.key}/${s.lore ?? ''}` : '', f = this.naming!;
    if (key === this.namedFor) return;
    this.namedFor = key;
    f.value = s ? titled(s) : '';
    f.disabled = !s;
    f.placeholder = s ? item(s.key).name : 'Lay something on the anvil';
  }
  private price() {
    const w = this.work(), p = this.game.player;
    if (w) this.tell(p.creative ? 'Free' : w.cost >= LIMIT ? 'Too much work for any anvil' : `Costs ${levels(w.cost)}${w.cost > p.level ? `, you have ${p.level}` : ''}`, p.creative || !this.barred ? 'ok' : 'bad');
    else this.tell(this.grid[0] && this.grid[1] ? 'These two do not go together' : 'Add its material, a second one or an enchanted book');
  }
  /** Says what is going to come out of the alembic. */
  private foresee() {
    const [a, b, c] = this.kiln!.slots, vials = [a, b, c].filter((s): s is Stack => !!s), by = this.kiln!.slots[STIR], out = by ? [...new Set(vials.map((s) => brewed(s.key, by.key)))].filter((k): k is string => !!k) : [];
    this.arrow!.classList.toggle('busy', this.kiln!.cook > 0);
    if (out.length) this.tell(this.kiln!.cook || this.kiln!.burn || this.kiln!.slots[HEAT] ? out.map(nameOf).join(', ') : 'Needs coal', 'ok');
    else this.tell(!vials.length ? 'Fill vials with water and put them in' : by ? `${nameOf(by.key)} does nothing to this` : 'Add something from the list');
    for (const [key, el] of this.stirs) { const does = !vials.length || vials.some((s) => brewed(s.key, key) !== null); if (el.classList.contains('no') === does) el.classList.toggle('no', !does); }
  }

  close() {
    for (const f of this.off) f();
    this.lookup.close();
    if (this.carry && this.kind !== 'catalog') this.back(this.carry);
    this.carry = null;
    this.clearGrid();
    const shuts = SHUTS[this.kind];
    if (shuts) this.game.audio.play(shuts, ...this.place3(), 0.7);
    this.game.link?.shut();
    this.el.remove();
  }
  /** The middle of what is open; carts roll about meanwhile. */
  private place3(): [number, number, number] {
    const [x, y, z] = this.at!, r = this.kind === 'trade' ? this.other?.body : boxed(this.kind) && BOXES[this.kind] < 0 ? this.game.rides.bearer(x)?.m : null;
    return r ? [r.x, r.y + 0.5, r.z] : [x + 0.5, y + 0.5, z + 0.5];
  }
  /** What would go back into the satchel if this closed now. */
  get loose(): Stack[] { return this.kind === 'catalog' ? [] : [this.carry, ...this.grid].filter((s): s is Stack => !!s); }
  /** Gives back what never was there; the hand comes first. Returns how much is still missing. */
  owe(s: Stack): number {
    const c = this.carry;
    if (!c || !same(c, s)) return s.n;
    const k = Math.min(c.n, s.n);
    c.n -= k;
    if (!c.n) this.carry = null;
    this.follow();
    return s.n - k;
  }
}
