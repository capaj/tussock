import { DYES } from '../data/palette.ts';
import { hues } from '../game/fireworks.ts';
import type { Slot } from '../game/inventory.ts';
import { item } from '../game/items.ts';
import { runic } from '../game/runes.ts';
import { h, setIcon } from './dom.ts';

/** A dye as the page shows it. */
export const shade = (c: number) => { const [, , ...rgb] = DYES[c]!; return `rgb(${rgb.map((v) => Math.round(255 * Math.min(1, v * 1.25) ** (1 / 2.2))).join(' ')})`; };

/** Draws a stack into a slot element. */
export function paint(el: HTMLElement, s: Slot) {
  let ic = el.querySelector<HTMLElement>(':scope > .icon');
  if (!ic) { ic = h('i', 'icon'); el.append(ic); }
  setIcon(ic, s?.key ?? null);
  const shines = runic(s);
  ic.classList.toggle('runed', shines);
  if (shines) ic.style.setProperty('--at', ic.style.backgroundPosition);
  el.querySelector(':scope > .n')?.remove();
  el.querySelector(':scope > .wear')?.remove();
  el.querySelector(':scope > .hues')?.remove();
  if (!s) return;
  if (s.key === 'rocket' || s.key === 'star') { const all = hues(s); if (all.length) el.append(h('div', 'hues', ...all.slice(0, 5).map((c) => { const b = h('b'); b.style.background = shade(c); return b; }))); }
  if (s.n > 1) el.append(h('span', 'n', String(s.n)));
  const d = item(s.key), uses = d.tool?.uses ?? d.armor?.uses;
  if (uses && s.wear) { const left = 1 - s.wear / uses, b = h('b'); b.style.width = `${left * 100}%`; b.style.background = `hsl(${left * 95} 60% 52%)`; el.append(h('div', 'wear', b)); }
}
