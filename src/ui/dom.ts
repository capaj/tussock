import { ITEMS } from '../game/items.ts';
import type { IconSheet } from '../render/icons.ts';
import { bounds, h, headset, svg } from './h.ts';

export { MORE, SOME, bounds, button, ending, h, headset, svg } from './h.ts';

let sheet: IconSheet | null = null, blank = false;
/** Makes the photographed items available to the style sheet. */
export async function useSheet(s: IconSheet) {
  sheet = s;
  // a browser that runs short of memory takes canvases away, and gives them back empty. The page has files of its own, but whoever paints with these needs them again
  s.canvas.addEventListener('contextrestored', () => { blank = true; prints.clear(); large.clear(); });
  const blob = await new Promise<Blob | null>((ok) => s.canvas.toBlob(ok, 'image/webp', 0.94));
  if (blob) document.documentElement.style.setProperty('--sheet', `url(${URL.createObjectURL(blob)})`);
  document.documentElement.style.setProperty('--sheet-size', `${s.cols * 100}% ${(s.canvas.height / s.cell) * 100}%`);
}
/** Furniture is photographed when it is first wanted, a few pieces between two frames. */
let camera: ((keys: string[], large?: boolean) => HTMLCanvasElement[]) | null = null, patient: ((keys: string[], large?: boolean) => () => HTMLCanvasElement[] | null) | null = null;
const shots = new Map<string, string>(), wanted = new Map<string, Set<HTMLElement>>(), ROLL = 12;
/** `later`: without holding anybody up. What that returns is to be called again and again until the pictures are there. */
export function useCamera(take: NonNullable<typeof camera>, later: NonNullable<typeof patient>) { camera = take; patient = later; }
/** Pictures of furniture for whoever paints them on a canvas, what was wanted last at the end. Only so many are kept: hundreds of pieces come in a dozen woods and colours each. */
const prints = new Map<string, HTMLCanvasElement>(), ALBUM = 300;
function paste(key: string, from: HTMLCanvasElement) {
  prints.delete(key); prints.set(key, from);
  if (prints.size > ALBUM) for (const [k, c] of prints) { c.width = c.height = 0; prints.delete(k); break; }
}
/**
 * Where there is a picture of a thing, for whoever paints on a canvas instead of having the page do it: a square of this size on `from`. Furniture has to be photographed for
 * that, which takes a few milliseconds; `now` = false leaves it at null instead when that has not happened yet.
 */
export function pictureOf(key: string, now = true): { from: HTMLCanvasElement; x: number; y: number; size: number } | null {
  const i = sheet?.index.get(key);
  if (blank) { blank = false; sheet?.again(); }
  if (sheet && i !== undefined) return { from: sheet.canvas, x: (i % sheet.cols) * sheet.cell, y: Math.floor(i / sheet.cols) * sheet.cell, size: sheet.cell };
  if (now) shoot(key);
  const own = prints.get(key);
  if (own) paste(key, own);
  return own ? { from: own, x: 0, y: 0, size: own.width } : null;
}
function shoot(key: string) { if (camera && !prints.has(key) && ITEMS.has(key)) paste(key, camera([key])[0]!); }
/** A large picture, if it has been taken. Only the last few are kept, for whoever goes back and forth between them. */
const large = new Map<string, HTMLCanvasElement>(), KEPT = 4;
export const largeOf = (key: string): HTMLCanvasElement | null => large.get(key) ?? null;
function keep(key: string, from: HTMLCanvasElement) { large.delete(key); large.set(key, from); if (large.size > KEPT) large.delete(large.keys().next().value!); }
/** Has pictures of furniture taken without holding anybody up. What comes back is to be called once in every picture until it returns true: then they are there. */
export function expose(keys: readonly string[], big = false): (() => boolean) | null {
  const all = keys.filter((k) => ITEMS.has(k)), film = all.length ? patient?.(all, big) : null;
  return film ? () => { const shots = film(); shots?.forEach((from, i) => { if (big) keep(all[i]!, from); else paste(all[i]!, from); }); return !!shots; } : null;
}
/** What the icons show, for whoever paints them on a canvas. */
const shown = new WeakMap<Element, string>();
export const iconOf = (e: Element) => shown.get(e) ?? null;
/** In a headset nobody sees the icons of the page, and so furniture had no picture taken for them. Now somebody looks at the page again. */
export function catchUp() {
  for (const e of document.querySelectorAll<HTMLElement>('[data-shot]')) if (e.style.backgroundImage === 'none') { const key = e.dataset.shot!; delete e.dataset.shot; setIcon(e, key); }
  for (const e of document.querySelectorAll<HTMLElement>('.icon[data-of]')) { const key = e.dataset.of!; delete e.dataset.of; portrait(e, key); }
}
function develop() {
  // whoever has turned the page meanwhile no longer waits for it
  for (const [key, l] of wanted) { for (const e of l) if (e.dataset.shot !== key || !e.isConnected) l.delete(e); if (!l.size) wanted.delete(key); }
  const keys = [...wanted.keys()].slice(0, ROLL), waits = keys.map((k) => wanted.get(k)!);
  for (const k of keys) wanted.delete(k);
  if (keys.length) camera!(keys).forEach((c, i) => c.toBlob((b) => {
    const key = keys[i]!, url = shots.get(key) ?? (b ? URL.createObjectURL(b) : '');
    shots.set(key, url);
    for (const e of waits[i]!) if (e.dataset.shot === key) e.style.backgroundImage = `url(${url})`;
  }, 'image/webp', 0.94));
  if (wanted.size) requestAnimationFrame(develop);
}
export function setIcon(e: HTMLElement, key: string | null) {
  if (key) shown.set(e, key); else shown.delete(e);
  const { style } = e, i = key ? sheet?.index.get(key) : undefined, own = !!key && i === undefined && !!camera && ITEMS.has(key);
  if (own) { if (e.dataset.shot === key) return; e.dataset.shot = key; style.backgroundSize = '100% 100%'; style.backgroundPosition = '0 0'; } else if (e.dataset.shot) { delete e.dataset.shot; style.backgroundSize = ''; }
  if (own) {
    const url = shots.get(key);
    style.backgroundImage = url ? `url(${url})` : 'none';
    if (url || headset()) return;
    if (!wanted.size) requestAnimationFrame(develop);
    const l = wanted.get(key);
    if (l) l.add(e); else wanted.set(key, new Set([e]));
    return;
  }
  if (i === undefined || !sheet) { style.backgroundImage = 'none'; return; }
  const rows = sheet.canvas.height / sheet.cell;
  style.backgroundImage = '';
  e.style.backgroundPosition = `${((i % sheet.cols) / (sheet.cols - 1)) * 100}% ${rows > 1 ? (Math.floor(i / sheet.cols) / (rows - 1)) * 100 : 0}%`;
}
/** A large picture of one thing. */
export function portrait(e: HTMLElement, key: string) {
  if (e.dataset.of === key) return;
  e.dataset.of = key;
  setIcon(e, key); // the small one until it is there
  if (headset()) return;
  requestAnimationFrame(() => {
    if (e.dataset.of !== key || !camera) return;
    camera([key], true)[0]!.toBlob((b) => {
      if (!b || e.dataset.of !== key) return;
      const url = URL.createObjectURL(b), img = new Image();
      img.onload = () => { if (e.dataset.of === key) { delete e.dataset.shot; e.style.background = `url(${url}) 0 0 / 100% 100%`; } setTimeout(() => URL.revokeObjectURL(url), 30000); };
      img.src = url;
    });
  });
}
/** On a touch screen a window grows until it fills the picture: fingers need all the room there is. */
export function grow(veil: HTMLElement, panel: HTMLElement) {
  const { style } = veil;
  style.fontSize = '';
  if (!document.documentElement.classList.contains('touch')) return;
  style.fontSize = '10px';
  const c = getComputedStyle(veil), all = bounds(), w = all.w - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight), k = Math.min((w - 12) / panel.offsetWidth, (all.h - parseFloat(c.paddingBottom) - 10) / panel.offsetHeight);
  style.fontSize = `${Math.min(24, 10 * k).toFixed(2)}px`;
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
  mic: '<path d="M12 2a3.700 3.700 0 00-3.700 3.700v5.600a3.700 3.700 0 007.400 0V5.700A3.700 3.700 0 0012 2z"/><path d="M5.200 10.300h2v1a4.800 4.800 0 009.600 0v-1h2v1a6.800 6.800 0 01-5.800 6.700v2h3v2H8v-2h3v-2a6.800 6.800 0 01-5.800-6.700z"/><path class="not" d="M4.300 2.600L21.400 19.700l-1.700 1.700L2.600 4.300z"/>',
  voice: '<path d="M2.600 8.700v6.600h4.200l5.700 4.700V4L6.800 8.700z"/><path class="near" d="M15.300 8.600a4.700 4.700 0 010 6.800" fill="none" stroke="currentColor" stroke-width="2.100" stroke-linecap="round"/><path class="far" d="M18.200 5.700a8.800 8.800 0 010 12.600" fill="none" stroke="currentColor" stroke-width="2.100" stroke-linecap="round"/><path class="not" d="M4.300 2.600L21.400 19.700l-1.700 1.700L2.600 4.300z"/>',
  left: '<path d="M16 21.500v-3.800l3.900-5-2-1.700-2.900 2.300V4.600h-2v6.900h-1V3h-2v8.500H9V4H7v7.500H6V6.500H4v10l2 5z"/>',
} as const;
export const glyph = (k: keyof typeof GLYPH, cls = 'glyph') => svg('0 0 24 24', GLYPH[k], cls);
