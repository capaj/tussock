import { Figure } from '../entity/figure.ts';
import type { Look } from '../entity/look.ts';
import { Sitter, VIEWS } from '../entity/sitter.ts';
import type { Studio } from '../render/studio.ts';

/** Pixels from top to bottom beyond which a picture gains nothing. */
const TALL = 1600;
/** Seconds that a picture may take, and how many in a row may take longer before they get smaller. */
const LONG = 1 / 38, PATIENCE = 24;
/** What is behind them has been photographed (tools/stage.mjs) straight ahead, from as high above the ground as the lens is that shows all of them. This is how far it reaches up and to every side for each metre of distance. */
const STAGE = { up: 0.29, wide: 0.925 };

/** The stage of the page with the public servers. Whoever tries something on stands on a deck at a lake, and only they and their shadow are really there. */
export class Podium extends Sitter {
  private readonly studio: Studio;
  private readonly canvas: HTMLCanvasElement;
  private readonly stage: HTMLElement;
  private readonly figure = new Figure();
  /** What the lens is set to, null = nothing has been seen yet. */
  private lens: { y: number; up: number; over: number; far: number } | null = null;
  private before = 0;
  private open = false;
  /** Pixels of the picture for each of the page's: fewer on a machine that has a hard time with them. */
  private fine = 1;
  private late = 0;

  /** `canvas` is the one that the renderer of the studio draws on, `stage` the photograph behind it. */
  constructor(studio: Studio, canvas: HTMLCanvasElement, stage: HTMLElement) { super(); this.studio = studio; this.canvas = canvas; this.stage = stage; }

  wear(look: Look) { this.figure.wanderer.look = look; }
  /** The page gives it the room that is left. */
  clear() {}
  begin(on: boolean) {
    if (on === this.open) return;
    this.open = on;
    this.part = 'whole'; this.front = true; this.lens = null;
    if (on) requestAnimationFrame((at) => { this.before = at; this.draw(at); });
  }

  private readonly draw = (at: number) => {
    if (!this.open) return;
    requestAnimationFrame(this.draw);
    const took = (at - this.before) / 1000, dt = Math.min(took, 0.1), now = at / 1000, { clientWidth: cw, clientHeight: all } = this.canvas, { clientHeight: ch, offsetLeft } = this.canvas.parentElement!;
    this.before = at;
    if (!cw || !ch) return;
    this.late = took > LONG && took < 0.5 ? this.late + 1 : Math.max(0, this.late - 0.5);
    if (this.late > PATIENCE && this.fine > 0.4) { this.fine *= 0.8; this.late = 0; }
    // twice as fine as an ordinary screen: hair is thinner than its pixels
    const k = Math.min(Math.max(devicePixelRatio, 2), TALL / all) * this.fine, w = Math.round(cw * k), h = Math.round(all * k);
    if (this.canvas.width !== w || this.canvas.height !== h) this.studio.fit(w, h);
    this.move(now, dt);
    const v = VIEWS[this.part], up = Math.max(v.up, (v.wide * ch) / cw), to = { y: v.y, up, over: v.over, far: (v.far * up) / v.up }, l = (this.lens ??= { ...to }), s = 1 - Math.exp(-5.5 * dt);
    for (const i of ['y', 'up', 'over', 'far'] as const) l[i] += (to[i] - l[i]) * s;
    // everything on the photograph is far away, so it only grows and shifts with the lens. It has to cover the window, not just the canvas
    const x = offsetLeft + cw / 2, metre = Math.max((ch * l.far) / (2 * l.up), Math.max(x, innerWidth - x) / STAGE.wide);
    this.stage.style.transform = `translate(${(x - STAGE.wide * metre).toFixed(1)}px, ${((ch * (l.up - l.over)) / (2 * l.up) - STAGE.up * metre).toFixed(1)}px) scale(${((2 * STAGE.wide * metre) / this.stage.offsetWidth).toFixed(4)})`;
    this.figure.turn = this.away;
    this.figure.update(dt, now, this.stand(0, 0, 0, 0, Math.atan2(l.y + l.over - 1.62, l.far), dt));
    const more = l.up * (all / ch - 1); // the canvas reaches further down than they have to fit in
    this.studio.film(this.figure.wanderer, { y: l.y - more, up: l.up + more, over: l.over + more, far: l.far }, w, h, now);
  };
}
