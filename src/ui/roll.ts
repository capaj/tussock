import type { Game } from '../game/game.ts';
import type { VoiceChat } from '../voicechat/voicechat.ts';
import { button, glyph, h, headset, svg } from './dom.ts';
import { dot, seen } from './heading.ts';
import { hears } from './parley.ts';
import { lineOf, metres, wayTo, yonder } from './way.ts';

const ARROW = '<path d="M12 3l7.500 17L12 16.200 4.500 20z"/>', BARS = [0, 1, 2, 3].map((i) => `<path d="M${2 + i * 5.4} ${17 - i * 5}h3.600V22H${2 + i * 5.4}z"/>`).join('');
/** From how many people on they stand in two columns. */
const MANY = 11;
/** For how many ms one has to make up one's mind about kicking or banning somebody. */
const SURE = 4000;

interface Row { id: number; el: HTMLButtonElement; /** Mutes them, if they have voice chat on. */ ear: HTMLButtonElement; kick: HTMLButtonElement | null; ban: HTMLButtonElement | null; arrow: SVGSVGElement; where: HTMLElement; line: HTMLElement; ms: HTMLElement; seen: string; /** Nothing keeps the player from going there. */ open: boolean }

/** Everybody who is here, how far off they are and how good their line is. Choosing somebody takes the player there; the owner can also kick, ban and unban. */
export class Roll {
  readonly el: HTMLElement;
  private readonly panel: HTMLElement;
  private readonly head = h('h3');
  private readonly list = h('div', 'rows');
  private readonly barred = h('div', 'barred');
  private readonly note = h('p', 'note');
  private readonly game: Game;
  private readonly voice: VoiceChat | null;
  private readonly go: (id: number) => void;
  private rows: Row[] = [];
  private pardons: { name: string; btn: HTMLButtonElement }[] = [];
  private names = '';
  private chosen = 0;
  /** 0 = go there, 1 = kick, 2 = ban (only for the owner). */
  private col: 0 | 1 | 2 = 0;
  private sure: { btn: HTMLButtonElement; label: string; timer: number } | null = null;
  private renewed = -Infinity;

  constructor(game: Game, voice: VoiceChat | null, go: (id: number) => void, close: () => void) {
    this.game = game; this.voice = voice; this.go = go;
    this.barred.hidden = true;
    this.panel = h('div', 'panel roll', this.head, this.list, this.barred, this.note);
    this.el = h('div', 'company', this.panel);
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
    const g = this.game, link = g.link!, { names, all, looks } = link.peers, p = g.player, key = JSON.stringify([[...names].map(([id, name]) => [id, name, looks.get(id)?.top]), link.owner, link.barred]);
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
    this.calm();
    const g = this.game, link = g.link!, me = link.id, owner = link.owner, all = [...link.peers.names].sort(([a, m], [b, n]) => Number(b === me) - Number(a === me) || m.localeCompare(n));
    const wasId = this.chosen > 0 && this.chosen < this.rows.length ? this.rows[this.chosen]?.id : undefined;
    const wasBarred = this.chosen >= this.rows.length ? this.pardons[this.chosen - this.rows.length]?.name : undefined;
    const acts = owner && all.length > 1;
    this.rows = all.map(([id, name]) => {
      const el = h('button', id === me ? 'one me' : 'one'), arrow = svg('0 0 24 24', ARROW, 'point'), where = h('span'), ms = h('em'), line = h('span', 'wire', svg('0 0 24 24', BARS), ms), ear = button('', 'ear', () => this.mute(id));
      const makeAct = (label: string, cls: string, run: () => void) => {
        const b = button(label, id === me ? `act ${cls} hide` : `act ${cls}`, () => this.ask(b, label, run));
        b.tabIndex = -1;
        if (id === me) { b.disabled = true; b.setAttribute('aria-hidden', 'true'); } else b.setAttribute('aria-label', `${label} ${name}`);
        return b;
      };
      const kick = acts ? makeAct('Kick', 'kick', () => link.kick(id)) : null;
      const ban = acts ? makeAct('Ban', 'ban', () => link.ban(id)) : null;
      const r: Row = { id, el, ear, kick, ban, arrow, where, line, ms, seen: '', open: false };
      el.type = 'button';
      el.tabIndex = -1; // the space bar goes on jumping
      el.append(dot(link.peers.badge(id)), h('b', '', name), h('span', 'where', arrow, where), line, h('span', 'go', id === me ? '' : 'Go there'));
      if (id !== me) el.addEventListener('click', () => { if (r.open) this.go(id); });
      ear.append(glyph('voice'));
      ear.tabIndex = -1;
      ear.setAttribute('aria-label', `Mute ${name}`);
      return r;
    });
    this.list.replaceChildren(...this.rows.map((r) => h('div', 'spot', r.el, r.ear, r.kick, r.ban)));
    this.list.style.setProperty('--rows', String(Math.ceil(all.length / 2)));
    this.list.classList.toggle('many', !acts && all.length >= MANY);
    this.panel.classList.toggle('owned', acts);

    this.pardons = [];
    this.barred.hidden = !owner || !link.barred.length;
    if (!this.barred.hidden) {
      const items = link.barred.map((name) => {
        const btn = button('Unban', 'act pardon', () => link.pardon(name));
        btn.tabIndex = -1;
        btn.setAttribute('aria-label', `Unban ${name}`);
        this.pardons.push({ name, btn });
        return h('div', 'out-one', h('b', '', name), btn);
      });
      this.barred.replaceChildren(h('h3', '', 'Banned'), h('div', 'out', ...items));
    } else this.barred.replaceChildren();

    this.head.textContent = `${link.welcome.world}, ${all.length} here`;
    this.note.textContent = all.length < 2
      ? 'Nobody else is here yet'
      : g.use.gamepad
        ? acts
          ? `Choose somebody with the cross. A acts${this.voice?.on ? ', X mutes' : ''}, left and right pick Kick or Ban`
          : `Choose somebody with the cross and go there with A${this.voice?.on ? '. X mutes them' : ''}`
        : headset()
          ? acts ? 'Point at somebody to go there, or kick or ban them' : 'Point at somebody and pull the trigger to go there'
          : g.use.touch
            ? acts ? 'Tap somebody to go there, or kick or ban them' : 'Tap somebody to go there'
            : acts ? 'Click somebody to go there, or kick or ban them' : 'Click somebody to go there, or choose with the arrow keys and Enter';

    const next = wasId !== undefined ? this.rows.findIndex((r) => r.id === wasId) : wasBarred !== undefined ? this.rows.length + this.pardons.findIndex((p) => p.name === wasBarred) : -1;
    this.choose(next >= 1 && (wasBarred === undefined || next >= this.rows.length) ? next : 0, next >= 1 ? this.col : 0);
  }
  private ask(btn: HTMLButtonElement, label: string, run: () => void) {
    if (this.sure?.btn === btn) { this.calm(); run(); return; }
    this.calm();
    btn.textContent = `${label}?`;
    btn.classList.add('sure');
    this.sure = { btn, label, timer: window.setTimeout(() => this.calm(), SURE) };
  }
  private calm() {
    if (!this.sure) return;
    clearTimeout(this.sure.timer);
    this.sure.btn.textContent = this.sure.label;
    this.sure.btn.classList.remove('sure');
    this.sure = null;
  }
  private choose(i: number, col: 0 | 1 | 2 = 0) {
    this.chosen = i;
    this.col = i >= 1 && i < this.rows.length && this.rows[i]!.kick ? col : 0;
    this.rows.forEach((r, k) => {
      const on = k === i && r.id !== this.game.link!.id;
      r.el.classList.toggle('on', on && this.col === 0);
      r.kick?.classList.toggle('on', on && this.col === 1);
      r.ban?.classList.toggle('on', on && this.col === 2);
    });
    this.pardons.forEach((p, j) => p.btn.classList.toggle('on', this.rows.length + j === i));
    if (i >= 1 && i < this.rows.length) this.rows[i]?.el.scrollIntoView({ block: 'nearest' });
    else if (i >= this.rows.length) this.pardons[i - this.rows.length]?.btn.scrollIntoView({ block: 'nearest' });
  }

  /** The player does not want to hear them, or does again. */
  private mute(id: number) { const { voice: v } = this; if (v?.on && v.has(id)) v.setWays(id, { mute: !v.ways(id).mute }); }

  /** Arrow keys, Enter, and X from a controller. Returns false for all others. */
  key(code: string, repeat = false): boolean {
    const total = this.rows.length - 1 + this.pardons.length, step = code === 'ArrowDown' ? 1 : code === 'ArrowUp' ? -1 : 0;
    if (step) { if (total > 0) this.choose(this.chosen ? ((this.chosen - 1 + step + total) % total) + 1 : step > 0 ? 1 : total, 0); return true; } // the first one is the player
    const side = code === 'ArrowRight' ? 1 : code === 'ArrowLeft' ? -1 : 0;
    const r = this.chosen >= 1 && this.chosen < this.rows.length ? this.rows[this.chosen] : null;
    if (side && r?.kick) { this.choose(this.chosen, ((this.col + side + 3) % 3) as 0 | 1 | 2); return true; }
    if (code === 'KeyX' && r && this.voice?.on) { if (!repeat) this.mute(r.id); return true; }
    if (code !== 'Enter' && code !== 'NumpadEnter') return false;
    if (repeat) return true;
    if (r) {
      if (this.col === 1) r.kick?.click();
      else if (this.col === 2) r.ban?.click();
      else if (r.open) this.go(r.id);
    } else if (this.chosen >= this.rows.length) {
      this.pardons[this.chosen - this.rows.length]?.btn.click();
    }
    return true;
  }
  dispose() { this.calm(); }
}
