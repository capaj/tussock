import { HIGH, Thing, WIDE, read } from '../cloud/view.ts';
import { h } from '../ui/h.ts';

/** Crisp wide landscape shot of Helix's Blue Modern Villa with IKEA and the town skyline behind it. */
export const HELIX_PHOTO = new URL('./helix.webp', import.meta.url).href;

type Colour = readonly [r: number, g: number, b: number];
const hex = (s: string): Colour => [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4), 16)];
const mix = (a: Colour, b: Colour, t: number): Colour => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const css = (c: Colour) => `rgb(${c.map(Math.round).join(' ')})`;

/** What the light does over a day: from when on (0 = midnight, 0.5 = noon), the sky overhead, the sky above the hills, and what falls on the land. */
const LIGHT: [at: number, high: Colour, low: Colour, light: Colour][] = [
  [0, hex('070b18'), hex('1a2541'), hex('3a4766')], [0.2, hex('0b1124'), hex('2a3152'), hex('404a6b')], [0.235, hex('27315a'), hex('a0626a'), hex('7d6b80')], [0.265, hex('4d6c9c'), hex('f6b67e'), hex('eebf9c')],
  [0.31, hex('4a81ba'), hex('dfdcca'), hex('ffeccd')], [0.5, hex('3878c0'), hex('c3dcec'), hex('ffffff')], [0.68, hex('447fbb'), hex('dadfd2'), hex('ffeccb')],
  [0.735, hex('475890'), hex('f7a062'), hex('e59c6e')], [0.77, hex('292b59'), hex('b86160'), hex('8a6274')], [0.81, hex('0e1430'), hex('39395e'), hex('474c70')], [1, hex('070b18'), hex('1a2541'), hex('3a4766')],
];
/** The colours of everything in broad daylight, see `Thing`. */
const THINGS = ['000000', '3f7d92', 'd8c48c', '7d9a45', '5f8338', '66743f', '5f6b41', 'e6edf1', '8b8a86', 'b4643f', '7a5a3c', '4a7029', '86a245', '37593b', 'e29bbd', 'cc6f35', '5b4431', 'd9d6cb', 'a78558', '6d4b39', '39424a'].map(hex);
/** How much of the air between lies over them. */
const HAZE = [0, 0.02, 0.06, 0.13, 0.25, 0.42, 0.6, 0.76];
const SKIN = hex('d9a47c'), LEGS = hex('3d4658'), GLOW = hex('ffd27d'), COATS = ['cf8a50', '7fbccb', 'd8a043', 'c84a3a', 'ece5d3', '9db165'].map(hex);

/** The day begins at six in the morning. */
const dayOf = (clock: number) => (((clock / 24000 + 0.25) % 1) + 1) % 1;
const grain = (x: number, y: number) => { const n = Math.imul(x * 374761393 + y * 668265263, 1274126177); return ((n ^ (n >>> 15)) & 255) / 255; };

/** What somebody sees first who comes into a world, in the light there is right now. */
export class Window {
  readonly el = h('div', 'window');
  private readonly orb = h('i', 'orb');
  private readonly canvas = h('canvas');
  private readonly still = h('img', 'still');
  private view = '';
  private cells: Uint8Array | null = null;
  private last = '';

  constructor() {
    this.el.setAttribute('aria-hidden', 'true');
    this.canvas.width = WIDE; this.canvas.height = HIGH;
    this.still.alt = ''; this.still.hidden = true;
    this.el.append(this.orb, this.canvas, this.still);
  }

  /** Shows a high-resolution landscape still instead of the pixelated procedural horizon (e.g. Helix's Town). */
  showPhoto(src: string) {
    if (this.still.src !== src) this.still.src = src;
    this.still.hidden = false;
    this.canvas.hidden = true;
    this.orb.hidden = true;
    this.last = '';
  }

  show(view: string, clock: number, players = 0) {
    this.still.hidden = true;
    this.canvas.hidden = false;
    this.orb.hidden = false;
    if (view !== this.view) { this.view = view; this.cells = read(view); this.last = ''; }
    const key = `${Math.round(clock / 60)} ${players}`; // the light changes slowly
    if (key !== this.last) { this.last = key; this.paint(dayOf(clock), Math.min(16, players)); }
  }

  private paint(t: number, players: number) {
    const i = Math.max(1, LIGHT.findIndex(([at]) => at >= t)), a = LIGHT[i - 1]!, b = LIGHT[i]!, k = (t - a[0]) / (b[0] - a[0] || 1), high = mix(a[1], b[1], k), low = mix(a[2], b[2], k), light = mix(a[3], b[3], k), { style } = this.el, { cells } = this;
    style.setProperty('--high', css(high));
    style.setProperty('--low', css(low));
    const day = t > 0.235 && t < 0.765, way = day ? (t - 0.235) / 0.53 : ((t + 0.235) % 1) / 0.47;
    this.orb.className = day ? 'orb sun' : 'orb moon';
    this.orb.style.left = `${(30 + 62 * way).toFixed(1)}%`;
    this.orb.style.top = `${(72 - 58 * Math.sin(way * Math.PI)).toFixed(1)}%`;
    if (!cells) return;
    const c = this.canvas.getContext('2d')!, image = c.createImageData(WIDE, HIGH), { data } = image, lit = (own: Colour): Colour => [own[0] * light[0] / 255, own[1] * light[1] / 255, own[2] * light[2] / 255];
    const put = (x: number, y: number, [r, g, u]: Colour, bright = 1) => { if (x < 0 || y < 0 || x >= WIDE || y >= HIGH) return; const o = ((HIGH - 1 - y) * WIDE + x) * 4; data[o] = r * bright; data[o + 1] = g * bright; data[o + 2] = u * bright; data[o + 3] = 255; };
    const colours = Array.from({ length: 256 }, (_, v): Colour => { const own = THINGS[v >> 3]; if (!own) return low; const l = lit(own); return mix(v >> 3 === Thing.Water ? mix(l, mix(low, high, 0.35), 0.55) : v >> 3 === Thing.Pane && !day && players ? GLOW : l, low, HAZE[v & 7]!); });
    for (let y = 0; y < HIGH; y++) for (let x = 0; x < WIDE; x++) {
      const v = cells[y * WIDE + x]!;
      if (!v) continue;
      const thing = v >> 3, near = 1 - (v & 7) / 8, above = y + 1 < HIGH ? cells[(y + 1) * WIDE + x]! : v, below = y ? cells[(y - 1) * WIDE + x]! : v, leaf = thing >= Thing.Oak && thing <= Thing.Maple;
      let bright = 1.08 + (thing === Thing.Water ? (grain(x >> 3, y) - 0.5) * 0.1 : (grain(x, y) - 0.5) * (leaf ? 0.22 : 0.1)) * near;
      if (above !== v && above >> 3 !== thing) bright += (leaf ? 0.16 : 0.09) * near; // the light falls on what lies on top
      if (leaf && below >> 3 !== thing) bright -= 0.2 * near;
      put(x, y, colours[v]!, bright);
    }
    this.people(players, cells, put, lit);
    c.putImageData(image, 0, 0);
  }
  /** Whoever is there stands on the ground in front. */
  private people(n: number, cells: Uint8Array, put: (x: number, y: number, c: Colour) => void, lit: (c: Colour) => Colour) {
    const free = (x: number): number => { let y = 0; while (y < HIGH && cells[y * WIDE + x]! >> 3 >= Thing.Sand && cells[y * WIDE + x]! >> 3 <= Thing.Earth && (cells[y * WIDE + x]! & 7) < 2) y++; return y; };
    for (let i = 0; i < n; i++) {
      let x = Math.round(WIDE * (0.4 + 0.52 * ((i * 0.618 + 0.3) % 1))), tries = 0;
      while (free(x) < 3 && tries++ < 40) x = x + 3 < WIDE - 4 ? x + 3 : Math.round(WIDE * 0.4);
      const y = free(x) - 1 - (i % 3), coat = lit(COATS[i % COATS.length]!), skin = lit(SKIN), legs = lit(LEGS);
      if (y < 1) continue;
      for (let dx = 0; dx < 3; dx++) for (let dy = 0; dy < 8; dy++) put(x + dx, y + dy, dy < 3 ? legs : dy < 6 ? coat : skin);
    }
  }
}
