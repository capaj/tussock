import type { Game } from '../game/game.ts';
import { pos } from '../game/places.ts';
import { LINES, WIDTH } from '../game/sim.ts';
import * as B from '../world/blocks.ts';
import { button, h } from './dom.ts';
import type { Sheet } from './windows.ts';

/** A sign to write on: four short lines. */
export class Writing implements Sheet {
  readonly el: HTMLElement;
  readonly kind = 'sign';
  readonly loose = [];
  private readonly game: Game;
  private readonly at: [number, number, number];
  private readonly lines: HTMLInputElement[];
  constructor(game: Game, at: [number, number, number], close: () => void) {
    this.game = game;
    this.at = at;
    const was = (game.sim.signs.get(pos(...at)) ?? '').split('\n');
    this.lines = Array.from({ length: LINES }, (_, i) => {
      const f = h('input', 'line');
      f.value = was[i] ?? ''; f.maxLength = WIDTH; f.autocomplete = 'off'; f.spellcheck = false; f.enterKeyHint = i < LINES - 1 ? 'next' : 'done';
      f.setAttribute('aria-label', `Line ${i + 1}`);
      return f;
    });
    this.lines.forEach((f, i) => f.addEventListener('keydown', (e) => {
      const next = this.lines[i + 1];
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (next) next.focus(); else close(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); next?.focus(); }
      else if (e.key === 'ArrowUp' || (e.key === 'Backspace' && !f.value)) { if (i) e.preventDefault(); this.lines[i - 1]?.focus(); }
    }));
    const board = h('div', 'board', ...this.lines);
    this.el = h('div', 'veil writing', h('div', 'panel', h('h2', '', 'Sign'), board, h('div', 'acts', button('Done', 'btn main', close))));
    this.el.addEventListener('pointerdown', (e) => { if (e.target === this.el) close(); });
    requestAnimationFrame(() => this.lines[Math.max(0, was.length - 1)]?.focus());
  }
  fit() {}
  owe(s: { n: number }) { return s.n; }
  key() { return false; }
  refresh() { const [x, y, z] = this.at, b = this.game.player.body; return (this.game.get(x, y, z) & 255) === B.SIGN && Math.hypot(b.x - x - 0.5, b.y + 1 - y, b.z - z - 0.5) < 8; }
  close() { this.game.write(...this.at, this.lines.map((f) => f.value).join('\n')); this.el.remove(); }
}
