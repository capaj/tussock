import { GLYPH } from '../ui/dom.ts';
import { ICON } from '../ui/touch.ts';
import { BONE, DIM, LINE, even, font, sign, thing, words } from './brush.ts';
import { Panel } from './panel.ts';

/** Something to do from the wheel. */
export interface Spoke {
  name: string;
  /** What stands for it: a sign like those below, or the key of a thing. */
  glyph?: string;
  item?: string;
  /** It cannot be done right now, but it is still where it always is. */
  off?: boolean;
  act(): void;
}

/** Signs for what one does from a wheel, drawn like those of the page. */
export const SIGNS = {
  write: ICON.talk, people: ICON.people, menu: ICON.menu, talk: GLYPH.mic, mute: GLYPH.mic.replace(' class="not"', ''),
  drop: '<path d="M12 1.200l4.700 2.400L12 6 7.300 3.600zM6.600 4.800l4.800 2.500v5L6.600 9.800zM17.400 4.800l-4.800 2.500v5l4.800-2.500z"/><path d="M12 23l-5.600-5.800h3.900v-3.400h3.400v3.400h3.900z"/>',
  heap: '<path d="M12 0.4l2.820 1.440L12 3.28l-2.820-1.440zM8.76 2.56l2.880 1.500v3l-2.880-1.500zM15.24 2.56l-2.880 1.500v3l2.880-1.500zM8.4 6.1l2.820 1.440L8.4 8.98l-2.820-1.440zM5.16 8.26l2.880 1.500v3l-2.880-1.500zM11.64 8.26l-2.880 1.500v3l2.880-1.500zM15.6 6.1l2.820 1.440L15.6 8.98l-2.820-1.440zM12.36 8.26l2.880 1.500v3l-2.880-1.500zM18.84 8.26l-2.880 1.500v3l2.880-1.500z"/><path d="M12 23.600l-5.600-5.800h3.900v-3.600h3.400v3.600h3.900z"/>',
  pick: '<path d="M2.500 8V2.500H8v2.300H4.800V8zM16 2.500h5.500V8h-2.300V4.800H16zM2.500 16h2.300v3.200H8v2.300H2.500zM19.200 16h2.300v5.500H16v-2.300h3.200z"/><path d="M12 6.300l4.600 2.400L12 11.100 7.400 8.700zM6.700 9.900l4.700 2.500v5.100L6.700 15zM17.300 9.900l-4.700 2.500v5.100l4.700-2.500z"/>',
  around: '<path d="M6.500 21.500V9.700a5.200 5.200 0 0110.400 0v4.800" fill="none" stroke="currentColor" stroke-width="3.200"/><path d="M16.900 21.500l-5.600-7.500h11.200z"/>',
} as const;

/** The canvas, and on it the middle, the hole there and the edge of the ring. */
const SIZE = 768, MID = SIZE / 2, HOLE = 164, EDGE = 356;
/** How far something has to lean before it means one of them, and how far back it may come without letting go of it. A bit past the border the last one still counts. */
const LEANS = 0.35, RESTS = 0.22, STICKS = 0.12;

/** Which of `n` spokes lies in that direction, -1 = none. The first one is at the top and the others follow like the hours of a clock. `was`: the one that has been meant until now. */
export function spokeAt(x: number, y: number, n: number, was = -1): number {
  if (n < 1 || Math.hypot(x, y) < (was < 0 ? LEANS : RESTS)) return -1;
  const at = ((Math.atan2(x, y) / (Math.PI * 2)) * n + n) % n, from = Math.abs(at - was);
  return was >= 0 && was < n && Math.min(from, n - from) < 0.5 + STICKS ? was : Math.round(at) % n;
}

/** A ring of things to do. It opens around a point while a button is held, leaning towards one of them lights that up, and letting go does it. */
export class Wheel {
  readonly panel = new Panel(SIZE, SIZE, 0.42, 6);
  private all: readonly Spoke[] = [];
  private at = -1;
  constructor() {
    this.panel.lost = () => { this.paint(); };
    // once with everything there is, for the first letters and signs take a few milliseconds
    this.open(Object.values(SIGNS).map((glyph) => ({ name: 'Ab', glyph, act: () => {} }))); this.lean(0, 1); this.close();
  }

  open(all: readonly Spoke[]) { this.all = all; this.at = -1; this.paint(); this.panel.shown = true; }
  /** -1..1 each, to the right and up. Near the middle it means nothing. */
  lean(x: number, y: number) {
    const at = spokeAt(x, y, this.all.length, this.at);
    if (at !== this.at) { this.at = at; this.paint(); }
  }
  /** Does what is lit up. False when there is nothing, or when that cannot be done now. */
  choose(): boolean {
    const spoke = this.all[this.at];
    this.close();
    if (!spoke || spoke.off) return false;
    spoke.act();
    return true;
  }
  close() { this.panel.shown = false; this.all = []; this.at = -1; }

  paint() {
    const { all, at, panel: { g } } = this, n = all.length, turn = (Math.PI * 2) / n;
    g.clearRect(0, 0, SIZE, SIZE);
    g.lineJoin = 'round';
    all.forEach((s, i) => {
      const on = i === at, way = i * turn - Math.PI / 2, far = EDGE + (on && !s.off ? 8 : 0), round = 12, gap = 5 + round;
      // the gaps between them are as wide outside as inside
      const side = (r: number) => turn / 2 - Math.asin(gap / r);
      const piece = () => { g.beginPath(); g.arc(MID, MID, far - round, way - side(far - round), way + side(far - round)); g.arc(MID, MID, HOLE + round, way + side(HOLE + round), way - side(HOLE + round), true); g.closePath(); };
      const fill = on && !s.off ? '#cf8a50' : on ? '#363c2c' : '#22271c';
      piece(); g.lineWidth = round * 2 + 4; g.strokeStyle = on && !s.off ? '#f0b985' : LINE; g.stroke();
      piece(); g.lineWidth = round * 2; g.strokeStyle = g.fillStyle = fill; g.stroke(); g.fill();
      const r = (HOLE + far) / 2, x = MID + Math.cos(way) * r, y = MID + Math.sin(way) * r;
      if (s.item) { g.globalAlpha = s.off ? 0.3 : 1; thing(g, s.item, x - 58, y - 58, 116); g.globalAlpha = 1; } else if (s.glyph) sign(g, s.glyph, x, y, 94, s.off ? '#66675a' : on ? '#1c1208' : BONE);
    });
    g.beginPath(); g.arc(MID, MID, HOLE - 14, 0, Math.PI * 2); g.fillStyle = '#14180f'; g.fill(); g.lineWidth = 2; g.strokeStyle = LINE; g.stroke();
    const spoke = all[at];
    if (spoke) {
      const wide = (text: string) => g.measureText(text).width, room = 262;
      let size = 48, lines: string[] | null = null;
      for (; !lines || lines.length > 3; size -= 4) { g.font = font(size, 500, true); lines = size > 24 ? even(spoke.name, room, wide) : [spoke.name]; }
      g.textAlign = 'center'; g.textBaseline = 'middle';
      lines.forEach((l, i, { length }) => words(g, l, MID, MID + (i - (length - 1) / 2) * (size + 4) * 1.15 + 2, spoke.off ? DIM : BONE));
    }
    this.panel.changed();
  }
}
