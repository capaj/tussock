import type { Game } from '../game/game.ts';
import type { VoiceChat } from '../voicechat/voicechat.ts';
import { button, glyph, h, headset, svg } from './dom.ts';
import { dot, seen } from './heading.ts';
import { hears } from './parley.ts';
import { lineOf, metres, wayTo, yonder } from './way.ts';

const ARROW = '<path d="M12 3l7.500 17L12 16.200 4.500 20z"/>', BARS = [0, 1, 2, 3].map((i) => `<path d="M${2 + i * 5.4} ${17 - i * 5}h3.600V22H${2 + i * 5.4}z"/>`).join('');
/** From how many people on they stand in two columns. */
const MANY = 11;

interface Row { id: number; el: HTMLButtonElement; /** Mutes them, if they have voice chat on. */ ear: HTMLButtonElement; arrow: SVGSVGElement; where: HTMLElement; line: HTMLElement; ms: HTMLElement; seen: string; /** Nothing keeps the player from going there. */ open: boolean }

/** Everybody who is here, how far off they are and how good their line is. Choosing somebody takes the player there. */
export class Roll {
  readonly el: HTMLElement;
  private readonly head = h('h3');
  private readonly list = h('div', 'rows');
  private readonly note = h('p', 'note');
  private readonly game: Game;
  private readonly voice: VoiceChat | null;
  private readonly go: (id: number) => void;
  private rows: Row[] = [];
  private names = '';
  private chosen = 0;
  private renewed = -Infinity;

  constructor(game: Game, voice: VoiceChat | null, go: (id: number) => void, close: () => void) {
    this.game = game; this.voice = voice; this.go = go;
    this.el = h('div', 'company', h('div', 'panel roll', this.head, this.list, this.note));
    // on mousedown, like the windows: whatever comes later would already meet the world
    this.el.addEventListener('mousedown', (e) => { e.preventDefault(); if (e.target === this.el) close(); });
    this.update(0);
  }

  /** Four times a second is enough for the eye. */
  update(now: number) {
    const { voice: v } = this;
    if (v?.on) for (const { id, ear } of this.rows) if (v.has(id)) hears(ear, v, id);
    if (now - this.renewed < 250) return;
    this.renewed = now;
    this.list.classList.toggle('voiced', !!v?.on);
    const g = this.game, link = g.link!, { names, all, looks } = link.peers, p = g.player, key = JSON.stringify([...names].map(([id, name]) => [id, name, looks.get(id)?.top]));
    if (key !== this.names) { this.names = key; this.build(); }
    for (const r of this.rows) {
      r.ear.style.visibility = v?.has(r.id) ? '' : 'hidden';
      const q = all.get(r.id), ms = link.pings.get(r.id) ?? -1, w = q && wayTo(p.body, g.engine.cam.yaw, q.at), far = q && w ? (w.away === Infinity ? yonder(q.at.x) : metres(w.away)) : '';
      const where = r.id === link.id ? 'you' : !q || !w ? 'on the way here' : q.dead ? 'has fallen' : !seen(q) ? 'hidden' : q.now.asleep ? `${far}, asleep` : far, turn = q && w && seen(q) && w.away < Infinity ? Math.round(w.off) : null;
      const fresh = `${where}/${turn}/${ms}`;
      if (fresh === r.seen) continue;
      r.seen = fresh;
      r.where.textContent = where;
      r.arrow.style.visibility = turn === null ? 'hidden' : '';
      if (turn !== null) r.arrow.style.transform = `rotate(${turn}deg)`;
      r.ms.textContent = ms < 0 ? '…' : `${ms} ms`;
      r.line.className = `wire l${lineOf(ms)}`;
      r.open = !!q && !q.dead;
      r.el.classList.toggle('shut', !r.open);
    }
  }
  private build() {
    const g = this.game, link = g.link!, me = link.id, all = [...link.peers.names].sort(([a, m], [b, n]) => Number(b === me) - Number(a === me) || m.localeCompare(n)), was = this.rows[this.chosen]?.id;
    this.rows = all.map(([id, name]) => {
      const el = h('button', id === me ? 'one me' : 'one'), arrow = svg('0 0 24 24', ARROW, 'point'), where = h('span'), ms = h('em'), line = h('span', 'wire', svg('0 0 24 24', BARS), ms), ear = button('', 'ear', () => this.mute(id)), r: Row = { id, el, ear, arrow, where, line, ms, seen: '', open: false };
      el.type = 'button';
      el.tabIndex = -1; // the space bar goes on jumping
      el.append(dot(link.peers.badge(id)), h('b', '', name), h('span', 'where', arrow, where), line, h('span', 'go', id === me ? '' : 'Go there'));
      if (id !== me) el.addEventListener('click', () => { if (r.open) this.go(id); });
      ear.append(glyph('voice'));
      ear.tabIndex = -1;
      ear.setAttribute('aria-label', `Mute ${name}`);
      return r;
    });
    this.list.replaceChildren(...this.rows.map((r) => h('div', 'spot', r.el, r.ear)));
    this.list.style.setProperty('--rows', String(Math.ceil(all.length / 2)));
    this.list.classList.toggle('many', all.length >= MANY);
    this.head.textContent = `${link.welcome.world}, ${all.length} here`;
    this.note.textContent = all.length < 2 ? 'Nobody else is here yet' : g.use.gamepad ? `Choose somebody with the cross and go there with A${this.voice?.on ? '. X mutes them' : ''}` : headset() ? 'Point at somebody and pull the trigger to go there' : g.use.touch ? 'Tap somebody to go there' : 'Click somebody to go there, or choose with the arrow keys and Enter';
    this.choose(Math.max(0, this.rows.findIndex((r) => r.id === was)));
  }
  private choose(i: number) { this.chosen = i; this.rows.forEach((r, k) => r.el.classList.toggle('on', k === i && r.id !== this.game.link!.id)); if (i) this.rows[i]?.el.scrollIntoView({ block: 'nearest' }); }

  /** The player does not want to hear them, or does again. */
  private mute(id: number) { const { voice: v } = this; if (v?.on && v.has(id)) v.setWays(id, { mute: !v.ways(id).mute }); }

  /** Arrow keys, Enter, and X from a controller. Returns false for all others. */
  key(code: string): boolean {
    const n = this.rows.length - 1, step = code === 'ArrowDown' ? 1 : code === 'ArrowUp' ? -1 : 0;
    if (step) { if (n > 0) this.choose(this.chosen ? ((this.chosen - 1 + step + n) % n) + 1 : step > 0 ? 1 : n); return true; } // the first one is the player
    const r = this.chosen ? this.rows[this.chosen] : null;
    if (code === 'KeyX' && r && this.voice?.on) { this.mute(r.id); return true; }
    if (code !== 'Enter' && code !== 'NumpadEnter') return false;
    if (r?.open) this.go(r.id);
    return true;
  }
}
