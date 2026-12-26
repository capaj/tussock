import { clamp } from '../core/math.ts';
import { hues } from '../game/fireworks.ts';
import type { Stack } from '../game/inventory.ts';
import { item } from '../game/items.ts';
import { runic } from '../game/runes.ts';
import { expose, pictureOf } from '../ui/dom.ts';
import { shade } from '../ui/slot.ts';

// The look of the interface for whoever paints on a canvas while the game goes on: its colours, letters, signs, bars and pictures of things. Nothing in here
// measures the page or reads a picture back, because both would hold up the game.

export type Canvas = CanvasRenderingContext2D;

/** Colours of the page, see base.css and style.css. */
export const BONE = '#ece5d3', DIM = 'rgba(236, 229, 211, .66)', LINE = 'rgba(236, 229, 211, .2)', COPPER = '#cf8a50', EDGE = 'rgba(12, 14, 10, .86)', PILL = 'rgba(16, 19, 13, .74)', ILL = 'rgba(64, 20, 15, .8)';

let faces: readonly [string, string] | null = null;
/** Letters like those of the page. A canvas does not know what its style sheet calls them, so that is looked up, once. */
export function font(size: number, weight = 400, serif = false, italic = false): string {
  if (!faces) { const all = getComputedStyle(document.documentElement), of = (name: string, or: string) => all.getPropertyValue(name).trim() || or; faces = [of('--sans', 'sans-serif'), of('--serif', 'serif')]; }
  return `${italic ? 'italic ' : ''}${weight} ${size}px ${faces[serif ? 1 : 0]}`;
}

/** Letters of a kind and size that nobody has used yet take a few milliseconds. Whoever will need them in the middle of the game asks for them while nobody looks. */
export const ready = (g: Canvas, fonts: readonly string[], text = 'Ab 0') => { for (const f of fonts) { g.font = f; g.measureText(text); } };

/** Paints one part of a canvas anew and leaves the rest alone. */
export function part(g: Canvas, x: number, y: number, w: number, h: number, paint: () => void) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.clearRect(x, y, w, h);
  paint();
  g.restore();
}
/** A box with round corners, and a fine line along the inside of its edge. */
export function box(g: Canvas, x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient, line = '', wide = 2) {
  g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill();
  if (!line) return;
  g.beginPath(); g.roundRect(x + wide / 2, y + wide / 2, w - wide, h - wide, Math.max(0, r - wide / 2)); g.strokeStyle = line; g.lineWidth = wide; g.stroke();
}
/** A line of text. `edge`: how wide its dark outline is, which it needs where there is no box behind it. */
export function words(g: Canvas, text: string, x: number, y: number, fill: string, edge = 0) {
  if (edge) { g.lineWidth = edge; g.lineJoin = 'round'; g.strokeStyle = EDGE; g.strokeText(text, x, y); }
  g.fillStyle = fill; g.fillText(text, x, y);
}
/** A title in front of the world, on a soft shadow like those of the page. */
export function title(g: Canvas, text: string, x: number, y: number) {
  g.shadowColor = '#000'; g.shadowBlur = 14; words(g, text, x, y, 'rgba(12, 14, 10, .9)', 5);
  g.shadowBlur = 5; g.shadowOffsetY = 2; words(g, text, x, y, BONE);
  g.shadowColor = 'transparent'; g.shadowBlur = g.shadowOffsetY = 0;
}
/** As much of a text as fits in there. */
export function short(g: Canvas, text: string, w: number): string {
  if (g.measureText(text).width <= w) return text;
  let n = text.length;
  while (n > 1 && g.measureText(`${text.slice(0, n)}…`).width > w) n--;
  return `${text.slice(0, n).trimEnd()}…`;
}
/** Breaks a text into lines. `wide` measures one, and the first line is shorter by `lead`. Words longer than a whole line are broken as well. */
export function wrap(text: string, w: number, lead: number, wide: (text: string) => number): string[] {
  const lines: string[] = [];
  let line = '', room = w - lead;
  const end = () => { lines.push(line); line = ''; room = w; };
  for (let word of text.split(/\s+/).filter(Boolean)) {
    if (line && wide(`${line} ${word}`) <= room) { line += ` ${word}`; continue; }
    if (line || (room < w && wide(word) > room && wide(word) <= w)) end();
    while (wide(word) > room) { let n = word.length - 1; while (n > 1 && wide(word.slice(0, n)) > room) n--; line = word.slice(0, n); word = word.slice(n); end(); }
    line = word;
  }
  if (line || !lines.length) end();
  return lines;
}
/** Breaks what stands in the middle of something into as few lines as possible, which are about as long as each other. Null when a word is wider than that. */
export function even(text: string, w: number, wide: (text: string) => number): string[] | null {
  const longest = Math.max(...text.split(/\s+/).map(wide)), all = wrap(text, w, 0, wide);
  if (longest > w) return null;
  if (all.length > 1) for (let less = Math.max(longest, wide(text) / all.length); less < w; less += 12) { const l = wrap(text, less, 0, wide); if (l.length === all.length) return l; }
  return all;
}

interface Stroke { path: Path2D; kind: string; wide: number; full: boolean; rule: CanvasFillRule }
const signs = new Map<string, Stroke[]>();
/** The signs of the page are written as SVG. A canvas wants paths, which are made once. */
function strokes(sign: string): Stroke[] {
  let all = signs.get(sign);
  if (!all) signs.set(sign, (all = [...sign.matchAll(/<(path|circle|ellipse)\s([^>]*)>/g)].map(([, shape, about = '']) => {
    const of = (name: string) => new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(about)?.[1] ?? '', n = (name: string) => Number(of(name)), path = new Path2D(of('d'));
    if (shape !== 'path') path.ellipse(n('cx'), n('cy'), n('r') || n('rx'), n('r') || n('ry'), 0, 0, Math.PI * 2);
    return { path, kind: of('class'), wide: of('stroke') ? n('stroke-width') || 1 : 0, full: of('fill') !== 'none', rule: of('fill-rule') === 'evenodd' ? 'evenodd' : 'nonzero' };
  })));
  return all;
}
/** Draws a sign of the page around this middle. `but`: which of its parts are left out, by their class. `edge` is as with words. */
export function sign(g: Canvas, what: string, x: number, y: number, size: number, colour: string, but: readonly string[] = ['not'], edge = 0, view = 24) {
  const k = size / view;
  g.save(); g.translate(x - size / 2, y - size / 2); g.scale(k, k); g.lineCap = g.lineJoin = 'round';
  for (const s of strokes(what)) {
    if (but.includes(s.kind)) continue;
    if (edge) { g.strokeStyle = EDGE; g.lineWidth = edge / k + s.wide; g.stroke(s.path); }
    g.fillStyle = g.strokeStyle = colour;
    if (s.full) g.fill(s.path, s.rule);
    if (s.wide) { g.lineWidth = s.wide; g.stroke(s.path); }
  }
  g.restore();
}

/** Somebody's dot, as on the page. With a hole in it if somebody else wears the same colour. */
export function spot(g: Canvas, [colour, again]: readonly [string, boolean], x: number, y: number, r: number) {
  const round = (size: number, fill: string) => { g.beginPath(); g.arc(x, y, size, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); };
  round(r * 1.36, EDGE); round(r, colour);
  if (again) round(r * 0.5, '#0f120c');
}

/** Furniture has its picture taken when somebody wants to paint it for the first time: what is still to come, and what is being photographed, the oldest first. So many of them may be at once. */
const wanted = new Set<string>(), films: { readonly key: string; readonly done: () => boolean }[] = [], FILMS = 4;
/** For so many ms in one picture. */
const SHARE = 1;
/** Is there a picture of it already? If not, there will be one soon, see `develop`. */
export const known = (key: string) => { if (pictureOf(key, false)) return true; if (!films.some((f) => f.key === key)) wanted.add(key); return false; };
/** In every picture that has a moment left: a little of that, because all of it at once would hold up the game. True: whatever was painted without it is to be painted again. */
export function develop(): boolean {
  const end = performance.now() + SHARE;
  for (const key of wanted) {
    if (films.length >= FILMS) break;
    const done = expose([key]);
    wanted.delete(key);
    if (done) films.push({ key, done });
  }
  let there = false;
  for (const f of [...films]) {
    if (f.done()) { films.splice(films.indexOf(f), 1); there = true; }
    if (performance.now() >= end) break;
  }
  return there;
}
/** Where pictures of enchanted things get their shimmer, before they go where they belong. Large enough for the graphics chip to take it on. */
let bench: Canvas | null = null;
const BENCH = 288;
/** A picture of a thing. */
export function thing(g: Canvas, key: string, x: number, y: number, size: number, shines = false) {
  const p = known(key) && pictureOf(key, false);
  if (!p) return;
  let { from, x: at, y: down } = p;
  if (shines) {
    if (!bench) { const c = document.createElement('canvas'); c.width = c.height = BENCH; bench = c.getContext('2d')!; }
    const glow = bench.createLinearGradient(p.size * 0.1, p.size * 0.12, p.size * 0.78, p.size * 0.4);
    for (const [k, c] of [[0, 'rgba(140, 92, 255, .2)'], [0.34, 'rgba(140, 92, 255, .24)'], [0.46, 'rgba(168, 120, 255, .74)'], [0.52, 'rgba(176, 232, 255, .86)'], [0.58, 'rgba(168, 120, 255, .74)'], [0.7, 'rgba(140, 92, 255, .24)'], [1, 'rgba(140, 92, 255, .2)']] as const) glow.addColorStop(k, c);
    bench.globalCompositeOperation = 'copy'; bench.drawImage(from, at, down, p.size, p.size, 0, 0, p.size, p.size);
    bench.globalCompositeOperation = 'source-atop'; bench.fillStyle = glow; bench.fillRect(0, 0, p.size, p.size);
    from = bench.canvas; at = down = 0;
  }
  g.shadowColor = 'rgba(0, 0, 0, .5)'; g.shadowBlur = size * 0.05; g.shadowOffsetY = size * 0.04;
  g.drawImage(from, at, down, p.size, p.size, x, y, size, size);
  g.shadowColor = 'transparent'; g.shadowBlur = g.shadowOffsetY = 0;
}
/** What lies in a slot of this size: the thing, how many there are, how worn it is, and what a firework goes off with. */
export function stack(g: Canvas, s: Stack, x: number, y: number, size: number) {
  thing(g, s.key, x + size * 0.08, y + size * 0.08, size * 0.84, runic(s));
  if (s.key === 'rocket' || s.key === 'star') hues(s).slice(0, 5).forEach((c, i) => {
    g.beginPath(); g.arc(x + size * (0.15 + i * 0.165), y + size * 0.15, size * 0.075, 0, Math.PI * 2);
    g.fillStyle = shade(c); g.strokeStyle = EDGE; g.lineWidth = size * 0.05; g.stroke(); g.fill();
  });
  if (s.n > 1) { g.font = font(Math.round(size * 0.43), 700); g.textAlign = 'right'; g.textBaseline = 'alphabetic'; words(g, String(s.n), x + size * 0.95, y + size * 0.93, '#fffaf0', size * 0.12); }
  const { tool, armor } = item(s.key), uses = tool?.uses ?? armor?.uses;
  if (uses && s.wear) {
    const left = clamp(1 - s.wear / uses, 0, 1), w = size * 0.78, h = Math.max(4, size * 0.085), at = x + size * 0.11, down = y + size * 0.95 - h;
    box(g, at - 1.5, down - 1.5, w + 3, h + 3, h, 'rgba(0, 0, 0, .78)');
    box(g, at, down, Math.max(h, w * left), h, h / 2, `hsl(${left * 95} 62% 52%)`);
  }
}

/** Light from above on whatever has been painted between these two heights. */
function shine(g: Canvas, x: number, y: number, w: number, h: number, light: number) {
  const s = g.createLinearGradient(0, y, 0, y + h);
  s.addColorStop(0, `rgba(255, 255, 255, ${light})`); s.addColorStop(0.46, 'rgba(255, 255, 255, 0)'); s.addColorStop(0.54, 'rgba(0, 0, 0, 0)'); s.addColorStop(1, 'rgba(0, 0, 0, .24)');
  g.fillStyle = s; g.fillRect(x, y, w, h);
}
/** How full something is. `back`: from the right. `trail` shows in white what has just been lost, `gold` lies on top of it all, and `cuts` is how many pieces it is cut into. */
export function bar(g: Canvas, x: number, y: number, w: number, h: number, share: number, colour: string, { back = false, trail = 0, gold = 0, cuts = 10 } = {}) {
  const fill = (k: number, c: string) => { const l = w * clamp(k, 0, 1); if (l > 0) { g.fillStyle = c; g.fillRect(back ? x + w - l : x, y, l, h); } };
  g.save();
  box(g, x - 1.5, y - 1.5, w + 3, h + 3, h * 0.28 + 1.5, 'rgba(12, 14, 10, .7)');
  g.beginPath(); g.roundRect(x, y, w, h, h * 0.28); g.clip();
  fill(trail, 'rgba(255, 240, 220, .85)'); fill(share, colour); fill(gold, '#f0c03c');
  shine(g, x, y, w, h, 0.3);
  g.fillStyle = 'rgba(12, 14, 10, .82)';
  for (let i = 1; i < cuts; i++) g.fillRect(Math.round(x + (w * i) / cuts) - 1.5, y, 3, h);
  g.restore();
}
