import type { Game } from '../game/game.ts';
import { item } from '../game/items.ts';
import { unX, unY, unZ } from '../game/places.ts';
import { DEAREST, HERE, LONGEST, PER_POINT, WARPS, away } from '../game/waystones.ts';
import { button, grow, h, svg } from './dom.ts';
import { choice, headset } from './h.ts';
import { metres, wayTo, yonder, type Spot } from './way.ts';
import type { Sheet } from './windows.ts';

const ARROW = '<path d="M12 3l7.500 17L12 16.200 4.500 20z"/>', CROSS = '<path d="M6 6l12 12M18 6L6 18"/>', PEN = '<path d="M4 20l1-4.500L16.500 4a2 2 0 013 0l.5.500a2 2 0 010 3L8.500 19z"/>';
/** From how many of them on somebody may want to look for one by its name. */
const MANY = 7;
/** For how many ms one has to make up one's mind about striking one off the list. */
const SURE = 3500;
const place = (k: number): Spot => ({ x: unX(k) + 0.5, y: unY(k), z: unZ(k) + 0.5 });

interface Row { k: number; name: string; el: HTMLElement; to: HTMLButtonElement; arrow: SVGSVGElement; far: HTMLElement; cost: HTMLElement; bin: HTMLButtonElement; seen: string; /** The player can pay for it. */ open: boolean }

/** All waystones the player remembers: by which name, how far off, and what it costs to go there. Choosing one takes them there. */
export class Stones implements Sheet {
  readonly el: HTMLElement;
  readonly kind = 'waystones';
  readonly loose = [];
  /** The closest first, or by name: as they left it. */
  private static order: 'near' | 'name' = 'near';
  private readonly title = h('h2');
  private readonly panel: HTMLElement;
  private readonly sorts: HTMLElement;
  private readonly search = h('input', 'search');
  private readonly list = h('div', 'rows gates');
  private readonly note = h('p', 'note');
  private readonly game: Game;
  /** The one they stand at, or what they hold up instead. */
  private readonly at: number | null;
  private readonly by: string | null;
  private readonly shut: () => void;
  private rows: Row[] = [];
  private chosen = -1;
  private known = '';
  private renewed = -Infinity;

  constructor(game: Game, at: number | null, by: string | null, name: (k: number) => void, shut: () => void) {
    this.game = game; this.at = at; this.by = by; this.shut = shut;
    const { stones } = game.sim, head = h('header', '', this.title);
    if (at !== null && stones.owns(game.player, at)) { const pen = button('', 'tool', () => name(at)); pen.append(svg('0 0 24 24', PEN)); pen.title = 'Give it another name'; pen.setAttribute('aria-label', pen.title); head.append(pen); }
    const { search } = this;
    search.type = 'search'; search.placeholder = 'Search'; search.autocomplete = 'off'; search.spellcheck = false; search.setAttribute('aria-label', 'Search for a waystone');
    search.addEventListener('input', () => this.build());
    this.sorts = h('div', 'sorts', choice([['near', 'Nearest'], ['name', 'A to Z']], Stones.order, (o) => { Stones.order = o; this.build(); }), search);
    const cross = button('', 'cross-out', shut);
    cross.append(svg('0 0 24 24', CROSS));
    cross.setAttribute('aria-label', 'Close');
    this.panel = h('div', 'panel stones', head, h('h3', '', 'Where do you want to go?'), this.sorts, this.list, this.note, cross);
    this.el = h('div', 'veil', this.panel);
    this.el.addEventListener('pointerdown', (e) => { if (e.target === this.el) shut(); });
    this.refresh();
    if (this.rows.length >= MANY && !game.use.touch && !game.use.gamepad && !headset()) requestAnimationFrame(() => search.focus());
  }

  /** Those they could go to, and what they are called. */
  private others(): [k: number, name: string][] { const { sim, player } = this.game; return sim.stones.of(player).filter(([k]) => (this.at === null ? away(player.body, k) > HERE : k !== this.at)).map(([k, s]) => [k, s.name]); }
  private build() {
    const { game: g } = this, b = g.player.body, was = this.rows[this.chosen]?.k, all = this.others(), what = this.search.value.trim().toLowerCase(), far = new Map(all.map(([k]) => [k, away(b, k)]));
    const some = all.filter(([, n]) => n.toLowerCase().includes(what)).sort(([i, m], [k, n]) => (Stones.order === 'name' ? m.localeCompare(n) : 0) || far.get(i)! - far.get(k)!);
    this.rows = some.map(([k, name]) => {
      const to = h('button', 'one'), arrow = svg('0 0 24 24', ARROW, 'point'), away = h('span'), cost = h('em'), bin = button('', 'tool bin', () => this.strike(r)), r: Row = { k, name, el: h('div', 'gate', to, bin), to, arrow, far: away, cost, bin, seen: '', open: false };
      to.type = 'button';
      to.append(h('b', '', name), h('span', 'where', arrow, away), cost, h('span', 'go', 'Go there'));
      to.addEventListener('click', () => this.go(r));
      this.offer(r);
      return r;
    });
    this.list.replaceChildren(...(some.length ? this.rows.map((r) => r.el) : [h('p', 'blank', all.length ? 'None of them is called that' : 'You do not remember any other waystone yet. Some stand in villages and beside the paths to homesteads, others out in the open. Use one once and you will remember it. You can also build your own.')]));
    this.sorts.hidden = all.length < 2;
    this.search.hidden = all.length < MANY;
    this.panel.classList.toggle('none', !all.length);
    this.choose(this.rows.findIndex((r) => r.k === was));
    this.renewed = -Infinity;
  }
  private go(r: Row) { if (!r.open) { this.game.ui.say(`You need ${this.game.price(r.k, this.by)} XP to go there`); return; } this.shut(); this.game.warp(r.k, this.by); }
  private choose(i: number) { this.chosen = i; this.rows.forEach((r, k) => r.to.classList.toggle('on', k === i)); this.rows[i]?.el.scrollIntoView({ block: 'nearest' }); }

  /** The cross at the end of a line. */
  private offer(r: Row) { r.bin.replaceChildren(svg('0 0 24 24', CROSS)); r.bin.classList.remove('sure'); r.bin.title = `Take ${r.name} off the list`; r.bin.setAttribute('aria-label', r.bin.title); }
  /** Forgets one of them, once they have been asked. */
  private strike(r: Row) {
    if (r.bin.classList.contains('sure')) { this.game.forget(r.k); return; }
    for (const q of this.rows) if (q !== r && q.bin.classList.contains('sure')) this.offer(q);
    r.bin.replaceChildren('Forget it?');
    r.bin.classList.add('sure');
    setTimeout(() => { if (r.bin.classList.contains('sure')) this.offer(r); }, SURE);
  }

  /** Up, down and Enter go through the list, also while somebody types. */
  before(e: KeyboardEvent): boolean {
    const n = this.rows.length, step = e.code === 'ArrowDown' ? 1 : e.code === 'ArrowUp' ? -1 : 0;
    if (step) { if (n) this.choose(this.chosen < 0 ? (step > 0 ? 0 : n - 1) : (this.chosen + step + n) % n); return true; }
    if ((e.code !== 'Enter' && e.code !== 'NumpadEnter') || e.target instanceof HTMLButtonElement) return false;
    const r = this.rows[this.chosen] ?? (this.search.value.trim() && n === 1 ? this.rows[0] : undefined);
    if (r && !e.repeat) this.go(r);
    return true;
  }
  key() { return false; }
  fit() { grow(this.el, this.panel); }
  owe(s: { n: number }) { return s.n; }
  /** Every frame, though four times a second is enough for the eye. */
  refresh(): boolean {
    const { game: g, at } = this, { stones } = g.sim, p = g.player, b = p.body, now = performance.now();
    if (at === null) { if (p.inv.main?.key !== this.by && p.inv.off?.key !== this.by) return false; } else if (!stones.knows(p, at) || away(b, at) > HERE) return false;
    if (now - this.renewed < 250) return true;
    const known = JSON.stringify(this.others());
    if (known !== this.known) { this.known = known; this.build(); }
    this.renewed = now;
    this.title.textContent = at === null ? item(this.by!).name : stones.all.get(at)!.name;
    const have = p.points, free = p.creative || !!WARPS[this.by ?? '']?.free;
    this.note.textContent = free ? '' : `You have ${have} XP. Every ${PER_POINT} blocks cost 1 XP, and no way costs more than ${DEAREST}.`;
    for (const r of this.rows) {
      const w = wayTo(b, g.engine.cam.yaw, place(r.k)), cost = g.price(r.k, this.by), open = cost <= have, there = w.away < Infinity, far = there ? metres(w.away) : yonder(unX(r.k)), seen = `${Math.round(w.off)}/${far}/${cost}/${open}`;
      if (seen === r.seen) continue;
      r.seen = seen;
      r.open = open;
      r.arrow.style.transform = `rotate(${Math.round(w.off)}deg)`;
      r.arrow.style.visibility = there ? '' : 'hidden';
      r.far.textContent = far;
      r.cost.textContent = cost ? `${cost} XP` : 'Free';
      r.to.classList.toggle('shut', !open);
    }
    return true;
  }
  close() { this.el.remove(); }
}

/** What a waystone is to be called. */
export class Naming implements Sheet {
  readonly el: HTMLElement;
  readonly kind = 'naming';
  readonly loose = [];
  private readonly game: Game;
  private readonly k: number;
  private readonly line = h('input', 'line');
  constructor(game: Game, k: number, close: () => void) {
    this.game = game; this.k = k;
    const { stones } = game.sim, { line } = this;
    line.value = stones.all.get(k)?.name ?? stones.someName(); // a server has not said yet what it calls a new one
    line.maxLength = LONGEST; line.autocomplete = 'off'; line.spellcheck = false; line.enterKeyHint = 'done';
    line.setAttribute('aria-label', 'Name of the waystone');
    line.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); close(); } });
    this.el = h('div', 'veil writing', h('div', 'panel', h('h2', '', 'What is this waystone called?'), h('div', 'board plate', line), h('div', 'acts', button('Another name', 'btn', () => { line.value = stones.someName(); }), button('Done', 'btn main', close))));
    this.el.addEventListener('pointerdown', (e) => { if (e.target === this.el) close(); });
    requestAnimationFrame(() => { line.focus(); line.select(); });
  }
  fit() {}
  owe(s: { n: number }) { return s.n; }
  key() { return false; }
  refresh() { const { game: g, k } = this; return g.sim.stones.foot(unX(k), unY(k), unZ(k)) === k && away(g.player.body, k) < HERE; }
  close() { this.game.christen(this.k, this.line.value); this.el.remove(); }
}
