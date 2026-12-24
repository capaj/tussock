import { DYES, FINISHES } from '../data/palette.ts';
import type { Game } from '../game/game.ts';
import { mark, stow } from '../game/inventory.ts';
import { item, sample } from '../game/items.ts';
import { SHELVES, WARES, have, make, price, short, type Need, type Shelf, type Ware } from '../game/joiner.ts';
import * as B from '../world/blocks.ts';
import { ID } from '../world/furniture.ts';
import { button, grow, h, icon, nameOf, portrait, setIcon, svg } from './dom.ts';
import type { Sheet } from './windows.ts';

/** The wood and the colour somebody chose last. They keep them from one visit to the next, and whoever builds without counting uses the same. */
export const taste = { finish: 0, colour: 0 };
/** A colour as one sees it on a small field. */
const css = (c: readonly unknown[]) => `rgb(${[2, 3, 4].map((i) => { const v = c[i] as number; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); }).join()})`;

/** Two rows of dabs to choose the wood and the colour by. */
export function dabs(changed: () => void): { el: HTMLElement; show: () => void } {
  const rows = ([['finish', 'Wood', FINISHES], ['colour', 'Colour', DYES]] as const).map(([what, name, list]) => {
    const now = h('b'), all = list.map((c, i) => { const b = button('', 'dab', () => { taste[what] = i; changed(); }); b.style.background = css(c); b.title = c[1]; b.setAttribute('aria-label', c[1]); return b; });
    return { el: h('div', 'dabs', h('span', '', `${name} `, now), ...all), show: () => { now.textContent = list[taste[what]]![1]; all.forEach((b, i) => { b.classList.toggle('on', i === taste[what]); b.setAttribute('aria-pressed', String(i === taste[what])); }); } };
  });
  const show = () => { for (const r of rows) r.show(); };
  show();
  return { el: h('div', 'pots', ...rows.map((r) => r.el)), show };
}

/** Everything that goes by such words. Whoever names a wood or a colour as well gets it in that. */
export function seek(text: string): Ware[] {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean), rest = words.filter((q) => {
    const c = DYES.findIndex((d) => d[1].toLowerCase() === q), f = FINISHES.findIndex((d) => d[1].toLowerCase() === q);
    if (c >= 0) taste.colour = c;
    if (f >= 0) taste.finish = f;
    return c < 0 && f < 0;
  }), dyed = words.length > rest.length;
  return WARES.filter((w) => rest.every((q) => w.words.includes(q)) && (rest.length || !dyed || w.colour || w.finish));
}
/** The item a ware is in the wood and the colour chosen last. */
export const chosen = (w: Ware) => w.key(taste.finish, taste.colour);

const KINDS: Record<string, string> = { '#planks': 'Planks of any kind', '#wool': 'Wool of any colour', '#log': 'Logs of any kind' };
const called = (need: string) => KINDS[need] ?? nameOf(need);

/** The joiner's bench: shelves full of furniture on the left, and on the right the piece one has in mind, with all it takes. */
export class Joinery implements Sheet {
  readonly el: HTMLElement;
  readonly kind = 'joiner';
  readonly loose = [];
  private readonly game: Game;
  private readonly at: readonly [number, number, number];
  private readonly panel = h('div', 'panel joinery');
  private readonly tabs = h('div', 'tabs');
  private readonly shelf = h('div', 'grid shelf');
  private readonly pots: ReturnType<typeof dabs>;
  private readonly find = h('input', 'search');
  private readonly picture = h('i', 'icon');
  private readonly name = h('b');
  private readonly hint = h('p');
  private readonly bill = h('div', 'bill');
  private readonly once: HTMLButtonElement;
  private readonly often: HTMLButtonElement;
  private readonly line = h('p', 'line');
  private slots: { el: HTMLElement; icon: HTMLElement; ware: Ware }[] = [];
  private on: Shelf | null = SHELVES[0]![0];
  private ware: Ware = WARES[0]!;
  private seen = '';
  private moan: [text: string, until: number] = ['', 0];

  constructor(game: Game, at: readonly [number, number, number], close: () => void) {
    this.game = game;
    this.at = at;
    const cross = button('', 'cross-out', close), again = () => { this.pots.show(); this.dye(); };
    cross.setAttribute('aria-label', 'Close');
    cross.append(svg('0 0 24 24', '<path d="M5 5l14 14M19 5L5 19"/>'));
    this.pots = dabs(again);
    for (const [k, name] of SHELVES) { const b = button(name, '', () => { this.on = k; this.find.value = ''; this.fill(); this.choose(this.slots[0]!.ware); }); b.dataset.tab = k; this.tabs.append(b); }
    this.find.placeholder = 'Search';
    this.find.setAttribute('aria-label', 'Search the shelves');
    this.find.addEventListener('input', () => { const { value } = this.find; this.on = value.trim() ? null : SHELVES[0]![0]; this.fill(); this.pots.show(); if (this.slots.length && !this.slots.some((s) => s.ware === this.ware)) this.choose(this.slots[0]!.ware); else this.dye(); });
    this.tabs.append(this.find);
    this.once = button('Make', 'btn main', () => this.work(false));
    this.often = button('As many as possible', 'btn', () => this.work(true));
    this.panel.append(h('h2', '', "Joiner's Bench"), cross, this.tabs, h('div', 'split', h('div', 'main', this.pots.el, this.shelf), h('div', 'side piece', h('div', 'show', this.picture), this.name, this.hint, this.bill, this.line, h('div', 'acts', this.once, this.often))));
    this.el = h('div', 'veil', this.panel);
    this.el.addEventListener('mousedown', (e) => { if (e.target === this.el) close(); });
    this.fill();
    this.choose(this.ware);
  }
  fit() { grow(this.el, this.panel); }

  /** Puts out what stands on the shelf, or what goes by the words in the field. */
  private fill() {
    const list = this.on ? WARES.filter((w) => w.shelf === this.on) : seek(this.find.value);
    for (const b of this.tabs.querySelectorAll('button')) b.classList.toggle('on', b.dataset.tab === this.on);
    this.slots = list.map((ware) => {
      const pic = h('i', 'icon'), el = button('', 'slot', () => this.choose(ware));
      el.append(pic);
      if (ware.makes > 1) el.append(h('span', 'n', String(ware.makes)));
      el.title = ware.name;
      el.setAttribute('aria-label', ware.name);
      el.addEventListener('dblclick', () => this.work(false));
      return { el, icon: pic, ware };
    });
    this.shelf.replaceChildren(...(list.length ? this.slots.map((s) => s.el) : [h('p', 'none', 'Nothing goes by that name')]));
    this.shelf.scrollTop = 0;
    this.dye();
  }
  /** Everything in the wood and the colour chosen now. */
  private dye() {
    for (const { icon, ware } of this.slots) setIcon(icon, chosen(ware));
    this.choose(this.ware);
  }
  private choose(w: Ware) {
    const key = chosen(w);
    this.ware = w;
    portrait(this.picture, key);
    this.name.textContent = w.finish || w.colour ? nameOf(key) : w.name;
    this.hint.textContent = item(key).hint ?? '';
    this.moan = ['', 0];
    this.seen = '';
    this.tally();
  }
  private get cost(): Need[] { return this.game.player.creative ? [] : price(this.ware, taste.finish, taste.colour); }

  /** Shows what it takes and what there is of it, for the piece in mind and for everything on the shelf. */
  private tally() {
    const { player: p } = this.game, { slots } = p.inv, now = `${chosen(this.ware)}|${p.creative}|${slots.map(mark).join()}`;
    if (now === this.seen) return;
    this.seen = now;
    for (const s of this.slots) { s.el.classList.toggle('yes', p.creative || !short(slots, price(s.ware, taste.finish, taste.colour))); s.el.classList.toggle('on', s.ware === this.ware); }
    const { cost, ware } = this, lacks = short(slots, cost);
    this.bill.replaceChildren(...cost.map(([need, n]) => { const there = have(slots, need); return h('div', there < n ? 'lack' : '', icon(sample(need)), h('span', '', called(need)), h('b', '', `${Math.min(there, 999)}/${n}`)); }));
    this.once.textContent = `${p.creative ? 'Take' : 'Make'} ${ware.makes > 1 ? ware.makes : 'one'}`;
    this.once.classList.toggle('no', !!lacks);
    this.often.hidden = p.creative;
    this.often.classList.toggle('no', !!lacks);
  }
  private work(all: boolean) {
    const g = this.game, { player: p } = g, { slots } = p.inv, { cost, ware } = this, key = chosen(ware), out = { key, n: ware.makes }, [x, y, z] = this.at;
    const n = p.creative ? Number(stow(slots, { ...out }) < out.n) : make(slots, cost, out, all ? 64 : 1);
    if (!n) { const s = short(slots, cost); this.moan = [s ? `Not enough: ${called(s[0]).toLowerCase()}` : 'There is no room in your satchel', performance.now() + 2600]; g.audio.ui('dry', 0.5); return; }
    this.moan = ['', 0];
    g.stats.crafted += n * out.n;
    g.audio.play('joinery', x + 0.5, y + 1, z + 0.5, 0.7);
  }

  /** On a touch screen, where nobody can hold a key down, the buttons say the same. */
  key(): boolean { return false; }
  owe(s: { n: number }): number { return s.n; }
  refresh(): boolean {
    const { game: g, at: [x, y, z] } = this, b = g.player.body, n = have(g.player.inv.slots, chosen(this.ware)), bad = performance.now() < this.moan[1], text = bad ? this.moan[0] : n ? `You have ${n}` : '';
    this.tally();
    if (this.line.textContent !== text) this.line.textContent = text;
    this.line.classList.toggle('bad', bad);
    return (g.get(x, y, z) & 255) === ID.joiners_bench && B.BLOCKS[ID.joiners_bench!] !== undefined && Math.hypot(b.x - x - 0.5, b.y + 1 - y, b.z - z - 0.5) < 7;
  }
  close() { this.el.remove(); }
}
