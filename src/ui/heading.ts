import { clamp } from '../core/math.ts';
import type { Peer, Peers } from '../net/peers.ts';
import type { VoiceChat } from '../voicechat/voicechat.ts';
import { h, svg } from './dom.ts';
import { NETHER, realmOf } from '../world/realms.ts';
import { northOf, sizeAt, wayTo, type Spot } from './way.ts';

/** Whoever sneaks does not want to be found, and the fallen are nowhere. */
export const seen = (p: Peer) => !p.dead && !p.sneaking;

/** Somebody's dot, in the colour they wear on top. If somebody else already wears that one, it has a hole in the middle. `on` takes the colour instead, to share it. */
export function dot([colour, again]: ReturnType<Peers['badge']>, on?: HTMLElement): HTMLElement {
  const e = h('i', again ? 'dot hollow' : 'dot');
  (on ?? e).style.setProperty('--c', colour);
  return e;
}

/** Degrees shown to each side, and how many the scale has in all: once round and that much more at both ends. */
export const HALF = 60;
const LONG = 360 + 2 * HALF;
/** Closer to home than this one sees it, in metres. */
export const THERE = 4;
export const STONE = '<path d="M8 0 15 8 8 16 1 8Z M8 5 5.5 8 8 11 10.5 8Z" fill-rule="evenodd"/>';
export const HOUSE = '<path d="M8 1.200L.9 7.900h2V14.800h3.700v-4.300h2.800v4.300h3.700V7.900h2z"/>';
interface Mark { el: HTMLElement; badge: string; at: string; cls: string; size: string; rank: string }
/** Where on the glass something stands that is so many degrees to the right, 0 = at its left end, 1 = at the right one. What lies further round stays at the edge. */
export const across = (off: number) => clamp(off / (2 * HALF) + 0.5, 0.012, 0.988);
const along = (off: number) => `translateX(${(across(off) * 100).toFixed(2)}%)`;

/** From here down somebody on foot is below ground, and from there on where most of the diamonds are. */
const BELOW = 56, RICH = 20;
/** What stands beside the compass at that height, or nothing in the open. In the Nether it always does, because of the magma, and nobody finds diamonds there. */
export const depth = (y: number, x = 0): { text: string; rich: boolean } | null => { const at = Math.floor(y + 0.01), realm = realmOf(x); return realm === NETHER || (!realm && at < BELOW) ? { text: `Height ${at}`, rich: !realm && at <= RICH } : null; };

/** The compass above the slots: which way the player looks, a house where they wake up, and a dot for everybody else. Below ground it also tells how high they are. */
export class Heading {
  readonly el: HTMLElement;
  private readonly scale: HTMLElement;
  private readonly stone = h('div', 'home stone here', svg('0 0 16 16', STONE));
  private readonly house = h('div', 'home', svg('0 0 16 16', HOUSE));
  /** How far a horse has gathered itself for a leap. */
  private readonly leap = h('em');
  private readonly level = h('span', 'depth');
  private shown = '';
  private readonly marks = new Map<number, Mark>();
  private turned = '';
  private homeAt = '';
  private homeCls = 'home';
  private drawn = 0;

  constructor() {
    const all: HTMLElement[] = [];
    for (let d = -HALF; d <= 360 + HALF; d += 15) {
      const e = d % 90 ? h('i', d % 45 ? '' : 'long') : h('b', '', 'NESW'[(d / 90 + 4) % 4]!);
      e.style.left = `${((d + HALF) / LONG) * 100}%`;
      all.push(e);
    }
    this.scale = h('div', 'scale', ...all);
    this.el = h('div', 'heading', h('div', 'glass', this.leap, this.scale), this.house, this.stone, h('u'), this.level);
  }

  /** `leap` runs from 0 to 1, and `feet` is how high they stand. */
  update(peers: Peers | null, from: Spot, yaw: number, home: Spot, leap = 0, feet = from.y, voice: VoiceChat | null = null, stone: Spot | null = null) {
    const turned = `translateX(${((-northOf(yaw) / LONG) * 100).toFixed(3)}%)`, here = new Set<number>();
    if (turned !== this.turned) this.scale.style.transform = this.turned = turned;
    if (leap !== this.drawn) { this.drawn = leap; this.leap.style.width = `${(leap * 100).toFixed(1)}%`; }
    const deep = depth(feet, from.x), shown = deep ? `${deep.text}${deep.rich ? '!' : ''}` : '';
    if (shown !== this.shown) { this.shown = shown; this.level.textContent = deep?.text ?? ''; this.level.classList.toggle('rich', !!deep?.rich); }
    const way = wayTo(from, yaw, home), homeAt = along(way.off), homeCls = `home${way.away < THERE || way.away === Infinity ? ' here' : Math.abs(way.off) > HALF ? ' aside' : ''}`;
    if (homeAt !== this.homeAt) this.house.style.transform = this.homeAt = homeAt;
    if (homeCls !== this.homeCls) this.house.className = this.homeCls = homeCls;
    const mark = stone && wayTo(from, yaw, stone);
    const cls = `home stone${!mark || mark.away < 2 || mark.away === Infinity ? ' here' : Math.abs(mark.off) > HALF ? ' aside' : ''}`;
    if (this.stone.className !== cls) this.stone.className = cls;
    if (mark) this.stone.style.transform = along(mark.off);
    for (const p of peers?.all.values() ?? []) {
      if (!seen(p) || realmOf(p.at.x) !== realmOf(from.x)) continue;
      here.add(p.id);
      let m = this.marks.get(p.id);
      if (!m) { m = { el: h('div'), badge: '', at: '', cls: '-', size: '', rank: '' }; this.marks.set(p.id, m); this.el.append(m.el); }
      const badge = peers!.badge(p.id);
      if (badge.join() !== m.badge) { m.badge = badge.join(); m.el.replaceChildren(dot(badge, m.el)); }
      const w = wayTo(from, yaw, p.at), at = along(w.off);
      const cls = `mate${Math.abs(w.off) > HALF ? (w.off < 0 ? ' left' : ' right') : ''}${w.rise ? (w.rise > 0 ? ' up' : ' down') : ''}${voice?.speaks(p.id) ? ' speaks' : ''}`, size = sizeAt(w.away).toFixed(2), rank = String(Math.max(1, 9999 - Math.round(w.away)));
      if (at !== m.at) m.el.style.transform = m.at = at;
      if (cls !== m.cls) m.el.className = m.cls = cls;
      if (size !== m.size) m.el.style.setProperty('--s', (m.size = size));
      if (rank !== m.rank) m.el.style.zIndex = m.rank = rank; // the nearest on top
    }
    for (const [id, m] of this.marks) if (!here.has(id)) { m.el.remove(); this.marks.delete(id); }
  }
}
