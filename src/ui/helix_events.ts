import type { Game } from '../game/game.ts';
import { HELIX_EVENTS, type HelixEventView } from '../game/helix_events.ts';
import { button, h, svg } from './dom.ts';
import type { Sheet } from './windows.ts';

const fmtTime = (ticks: number) => {
  const s = Math.max(0, Math.ceil(ticks / 20));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** In-game Helix's Town Events panel (only openable on the Helix's Town map). */
export class HelixEventsSheet implements Sheet {
  readonly el: HTMLElement;
  readonly kind = 'helix_events' as const;
  readonly loose = [];
  private readonly panel = h('div', 'panel sheet helix-sheet');
  private readonly status = h('div', 'helix-active');
  private readonly grid = h('div', 'helix-grid');
  private readonly note = h('p', 'note');
  private readonly restoreBtn: HTMLButtonElement;
  private readonly cards = new Map<string, HTMLButtonElement>();
  private readonly game: Game;
  private readonly shut: () => void;
  private seen = '';

  constructor(game: Game, close: () => void) {
    this.game = game;
    this.shut = close;
    this.restoreBtn = button('Restore Town', 'btn', () => { game.helixEvent('reset'); });
    const done = button('Done', 'btn main', close);

    for (const ev of HELIX_EVENTS) {
      const badge = h('span', 'helix-ico', svg('0 0 24 24', ev.icon));
      badge.style.setProperty('--accent', ev.accent);
      const card = button('', 'helix-card', () => {
        if (this.currentView().active) return;
        game.helixEvent('start', ev.id);
        close();
      });
      card.dataset.event = ev.id;
      card.append(badge, h('span', 'helix-meta', h('b', '', ev.name), h('small', '', ev.tagline)));
      this.cards.set(ev.id, card);
      this.grid.append(card);
    }

    this.panel.append(
      h('h2', '', "Helix's Town Events"),
      this.note,
      this.status,
      this.grid,
      h('div', 'acts', this.restoreBtn, done),
    );
    this.el = h('div', 'veil', this.panel);
    this.el.addEventListener('pointerdown', (e) => { if (e.target === this.el) close(); });
    this.refresh();
  }

  private currentView(): HelixEventView {
    return this.game.events!.view(this.game.player.name);
  }

  fit() {}
  owe(s: { n: number }) { return s.n; }
  key(e: KeyboardEvent): boolean {
    if (e.code === 'KeyH' && !e.repeat) { this.shut(); return true; }
    return false;
  }
  close() { this.el.remove(); }

  refresh(): boolean {
    if (!this.game.events) return false;
    const v = this.currentView(), a = v.active;
    const sig = a
      ? `${a.id}|${a.phase}|${a.banner}|${a.detail}|${Math.ceil(a.ticksLeft / 20)}|${JSON.stringify(a.actions ?? [])}|${v.dirtyBlocks}`
      : `idle|${v.dirtyBlocks}`;
    if (sig === this.seen) return true;
    this.seen = sig;

    const busy = a !== null;
    this.note.textContent = busy
      ? `${a.name} is in progress — all other events are blocked until it finishes or is stopped.`
      : 'Trigger a Helix adventure across town! Only one event can run at a time.';

    this.status.hidden = !busy;
    if (a) {
      this.status.style.setProperty('--accent', a.accent);
      const pct = Math.max(0, Math.min(100, (a.ticksLeft / Math.max(1, a.totalTicks)) * 100));
      const bar = h('div', 'helix-bar', h('b'));
      (bar.firstChild as HTMLElement).style.width = `${pct.toFixed(1)}%`;
      const actionRow = a.actions?.length
        ? h('div', 'helix-actions', ...a.actions.map((act) => button(act.label, `btn${act.active ? ' main' : ''}`, () => this.game.helixEvent('act', act.key))))
        : null;
      const stop = button('Stop Event', 'btn helix-stop', () => this.game.helixEvent('stop'));
      this.status.replaceChildren(
        h('div', 'helix-active-head', h('b', '', `${a.banner} (${fmtTime(a.ticksLeft)})`), stop),
        h('p', '', `${a.detail} — started by ${a.startedBy}`),
        bar,
        ...(actionRow ? [actionRow] : []),
      );
    }

    for (const [id, btn] of this.cards) {
      btn.disabled = busy;
      btn.classList.toggle('running', a?.id === id);
      btn.title = busy ? (a?.id === id ? 'Currently running' : 'Blocked while another event is in progress') : 'Click to trigger event';
    }
    this.restoreBtn.hidden = busy || v.dirtyBlocks === 0;
    return true;
  }
}
