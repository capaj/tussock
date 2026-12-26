import type { Game } from '../game/game.ts';
import { h, svg } from './dom.ts';

const CLOCK = `<circle class="rim" cx="50" cy="50" r="46"/><clipPath id="dial"><circle cx="50" cy="50" r="40"/></clipPath><g clip-path="url(#dial)"><g class="turn"><path class="day" d="M0 0h100v50H0z"/><path class="night" d="M0 50h100v50H0z"/><path class="dusk" d="M0 47h100v6H0z"/><circle class="sun" cx="50" cy="26" r="9"/><path class="moon" d="M54 66a9 9 0 100 16 10.500 10.500 0 010-16z"/><g class="star"><circle cx="30" cy="66" r="1.300"/><circle cx="72" cy="62" r="1.100"/><circle cx="68" cy="80" r="1.500"/><circle cx="36" cy="82" r="1"/></g></g></g><path class="mark" d="M50 6l5 9H45z"/>`;

/** How far a clock has turned, in degrees. At noon the sun is at the top. */
export const spun = (day: number) => -(day - 0.5) * 360;
/** What is written next to it. */
export const hour = ({ day, days }: { day: number; days: number }) => { const m = Math.floor(day * 24 * 60), two = (n: number) => String(n).padStart(2, '0'); return `Day ${days + 1}, ${two(Math.floor(m / 60))}:${two(m % 60)}`; };

/** What a clock in the hand shows, next to the slots. */
export class Dial {
  readonly el = h('div', 'dial');
  private readonly turn: SVGGElement;
  private readonly text = h('span');
  /** Degrees, and the same as it was last drawn. */
  private at = NaN;
  private turned = '';

  constructor() {
    const s = svg('0 0 100 100', CLOCK);
    this.turn = s.querySelector('.turn')!;
    this.el.append(s, this.text);
    this.el.hidden = true;
  }

  update(g: Game, dt: number) {
    const { main, off: aside } = g.player.inv, off = main?.key !== 'clock' && aside?.key !== 'clock';
    if (off !== this.el.hidden) { this.el.hidden = off; this.at = NaN; }
    if (off) return;
    const want = spun(g.day), left = ((((want - this.at + 180) % 360) + 360) % 360) - 180;
    this.at = Number.isNaN(this.at) ? want : this.at + left * Math.min(1, dt * 7);
    const turned = `rotate(${this.at.toFixed(1)} 50 50)`, text = hour(g);
    if (turned !== this.turned) this.turn.setAttribute('transform', (this.turned = turned));
    if (this.text.textContent !== text) this.text.textContent = text;
  }
}
