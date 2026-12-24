import { ITEMS } from '../game/items.ts';
import type { IconSheet } from '../render/icons.ts';

type Child = Node | string | null | undefined | false;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  for (const k of kids) if (k) e.append(k);
  return e;
}
export const button = (text: string, cls: string, act: () => void): HTMLButtonElement => { const b = h('button', cls, text); b.type = 'button'; b.addEventListener('click', act); return b; };
export function svg(view: string, inner: string, cls = ''): SVGSVGElement { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="${view}" class="${cls}" aria-hidden="true">${inner}</svg>`; return t.content.firstChild as SVGSVGElement; }

let sheet: IconSheet | null = null;
/** Makes the photographed items available to the style sheet. */
export async function useSheet(s: IconSheet) {
  sheet = s;
  const blob = await new Promise<Blob | null>((ok) => s.canvas.toBlob(ok, 'image/webp', 0.94));
  if (blob) document.documentElement.style.setProperty('--sheet', `url(${URL.createObjectURL(blob)})`);
  document.documentElement.style.setProperty('--sheet-size', `${s.cols * 100}% ${(s.canvas.height / s.cell) * 100}%`);
}
export function setIcon(e: HTMLElement, key: string | null) {
  if (!key || !sheet) { e.style.backgroundImage = 'none'; return; }
  const i = sheet.index.get(key) ?? 0, rows = sheet.canvas.height / sheet.cell;
  e.style.backgroundImage = '';
  e.style.backgroundPosition = `${((i % sheet.cols) / (sheet.cols - 1)) * 100}% ${rows > 1 ? (Math.floor(i / sheet.cols) / (rows - 1)) * 100 : 0}%`;
}
export const icon = (key: string): HTMLElement => { const e = h('i', 'icon'); setIcon(e, key); return e; };
export const nameOf = (key: string) => ITEMS.get(key)?.name ?? key;

export const GLYPH = {
  health: '<path d="M12 20.4C5.9 16.2 3 12.7 3 9.1 3 6.3 5.1 4.3 7.7 4.3c1.7 0 3.3.9 4.3 2.4 1-1.500 2.600-2.400 4.300-2.400 2.600 0 4.700 2 4.700 4.800 0 3.600-2.900 7.100-9 11.300z"/>',
  food: '<path d="M4 11h16c0 4.600-2.600 7.600-5.200 8.600V21H9.200v-1.400C6.600 18.600 4 15.600 4 11zm4.600-2.200c-1-1.700.6-2.500-.2-4.300M12 8.800c-1-1.700.6-2.500-.2-4.300M15.400 8.800c-1-1.700.6-2.500-.2-4.300" stroke="currentColor" stroke-width="1.500" stroke-linecap="round" fill-rule="evenodd"/>',
  armor: '<path d="M12 3l7.500 2.600v5.600c0 4.600-3 7.900-7.500 9.800-4.500-1.900-7.500-5.200-7.500-9.800V5.600z"/>',
  air: '<circle cx="9.500" cy="14" r="5.700"/><circle cx="17" cy="7.500" r="3.200"/>',
  hood: '<path d="M4.500 18v-6a7.500 7.500 0 0115 0v6h-4v-5h-7v5z"/>',
  coat: '<path d="M8 4l4 2 4-2 5 3.500-2.200 4.300-1.800-.9V20H7v-9.100l-1.800.9L3 7.500z"/>',
  leggings: '<path d="M6.500 4h11l1 16h-4.700L12 10.500 10.200 20H5.500z"/>',
  boots: '<path d="M5 6h4.600v8.500L11 17v3H3.500v-3L5 15zm9.400 0H19v9l1.500 2v3H13v-3l1.400-2.500z"/>',
  left: '<path d="M16 21.500v-3.800l3.900-5-2-1.700-2.900 2.300V4.600h-2v6.900h-1V3h-2v8.500H9V4H7v7.500H6V6.500H4v10l2 5z"/>',
} as const;
export const glyph = (k: keyof typeof GLYPH, cls = 'glyph') => svg('0 0 24 24', GLYPH[k], cls);
