import { clamp } from '../core/math.ts';
import type { Mob } from '../entity/mobs.ts';
import type { Game } from '../game/game.ts';
import { item } from '../game/items.ts';
import { WARPS } from '../game/waystones.ts';
import type { VoiceChat } from '../voicechat/voicechat.ts';
import { button, glyph, h, svg } from './dom.ts';

export const ICON = {
  jump: '<path d="M12 2.500l7.500 7.500H15v6.500H9V10H4.500z"/><path d="M5 19h14v2.500H5z"/>',
  sneak: '<path d="M12 16.500L4.500 9H9V2.500h6V9h4.500z"/><path d="M5 19h14v2.500H5z"/>',
  sprint: '<path d="M3 4.500h4.500L14 12l-6.500 7.500H3L9.500 12z"/><path d="M11 4.500h4.500L22 12l-6.500 7.500H11L17.500 12z"/>',
  view: '<circle cx="12" cy="6" r="3.600"/><path d="M5.500 11.200h13v5.600h-2.700V22H8.200v-5.200H5.500z"/>',
  talk: '<path fill-rule="evenodd" d="M3 4h18v12.500h-9.500L7 21v-4.500H3zm4 5v2.600h2.600V9zm3.700 0v2.600h2.600V9zm3.700 0v2.600H17V9z"/>',
  people: '<circle cx="8.400" cy="7.800" r="3.700"/><path d="M1.800 20c0-4.300 2.700-6.900 6.600-6.900s6.600 2.600 6.600 6.900z"/><path d="M14.200 10.600a3.300 3.300 0 100-5.200c.6 1.700.6 3.500 0 5.200zM16.900 20h5.300c0-4.300-2.400-6.900-6.300-6.900-.5 0-.9 0-1.300.1 1.500 1.600 2.300 3.900 2.300 6.800z"/>',
  menu: '<path d="M4 5h16v3H4zm0 5.500h16v3H4zM4 16h16v3H4z"/>',
  pet: '<path d="M12 20.800C5.800 16 2.600 12.700 2.600 8.900c0-2.800 2.100-4.900 4.700-4.900 1.900 0 3.700 1.100 4.700 2.900 1-1.800 2.800-2.900 4.700-2.900 2.600 0 4.700 2.100 4.700 4.900 0 3.800-3.200 7.100-9.400 11.900z"/>',
  stay: '<path fill-rule="evenodd" d="M12 2a7 7 0 00-7 7c0 4.700 7 12.500 7 12.500S19 13.700 19 9a7 7 0 00-7-7zm0 4.400a2.700 2.700 0 110 5.400 2.700 2.700 0 010-5.400z"/>',
  follow: '<ellipse cx="7.800" cy="9.200" rx="3.100" ry="4.700"/><ellipse cx="7.600" cy="16.900" rx="2.200" ry="2"/><ellipse cx="16.200" cy="6.700" rx="3.100" ry="4.700"/><ellipse cx="16.400" cy="14.400" rx="2.200" ry="2"/>',
  more: '<path d="M3 10h4v4H3zm7 0h4v4h-4zm7 0h4v4h-4z"/>',
  events: '<path d="M13 2L4 14h6l-1 8 11-12h-6z"/>',
} as const;
export const touchIcon = (k: keyof typeof ICON) => svg('0 0 24 24', ICON[k], 'mark');
/** Whatever has come up under a finger that was resting on the world does not take it for a tap when that finger is lifted, as browsers would. */
export function ownTaps(el: HTMLElement) {
  let begun = false;
  el.addEventListener('pointerdown', () => { begun = true; }, true);
  el.addEventListener('click', (e) => { if (!begun && e.isTrusted && e.detail) { e.preventDefault(); e.stopPropagation(); } }, true); // neither a controller's nor one made with a key
}

/** How long a finger has to rest before it digs instead of tapping, and how far it may stray meanwhile. */
const REST = 300, STRAY = 11;
/** How long an animal that was touched waits for an answer, how far away it may get meanwhile, and how often a hand goes over it then. */
const PATIENCE = 9000, LEAVES = 8, STROKES = 5;
/** Radians a view turns for every pixel a finger moves. */
const TURN = 0.0046;

type Role = 'stick' | 'look' | 'jump' | 'sneak' | 'sprint' | 'mouth';
interface Finger { role: Role; x0: number; y0: number; x: number; y: number; at: number; moved: boolean; holds: 'dig' | 'use' | null; brief: boolean }
interface Acts { look(dx: number, dy: number): void; leap(): void; view(): void; people(): void; talk(): void; menu(): void; parley(): void; events(): void; touched(): void }

/**
 * The buttons on the screen of a phone or tablet: a stick on the left, jump, sneak and sprint on the right, and the
 * world itself in between. Dragging looks around, a tap builds, uses or strikes what is under the finger, resting it digs.
 */
export class Pad {
  readonly el: HTMLElement;
  /** Where the stick is pushed, each -1..1. */
  x = 0;
  y = 0;
  jump = false;
  sneak = false;
  sprint = false;
  private ran = false;
  private lessons = 3;
  private readonly fingers = new Map<number, Finger>();
  private slot: { id: number; next: number } | null = null;
  private readonly thumb = h('b');
  private readonly stick = h('div', 'stick', this.thumb);
  private readonly ring = svg('0 0 60 60', '<circle cx="30" cy="30" r="26"/><circle class="now" cx="30" cy="30" r="26" pathLength="100" stroke-dasharray="0 100"/>', 'ring');
  /** What one may do with an animal of one's own hangs over its head: which one that is, since when, and what it says. */
  private readonly bubble = h('div', 'bubble');
  private about: Mob | null = null;
  private since = 0;
  private says = '';
  private readonly keys: Record<'jump' | 'sneak' | 'sprint', HTMLElement>;
  /** To be heard: held down, or a tap that mutes. Only there while voice chat is on. */
  private readonly mouth = h('div', 'key mouth', glyph('mic', 'glyph mark'));
  private readonly voice: VoiceChat | null;
  private readonly game: Game;
  private readonly acts: Acts;

  constructor(game: Game, acts: Acts, voice: VoiceChat | null = null) {
    this.game = game;
    this.acts = acts;
    this.voice = voice;
    const key = (k: 'jump' | 'sneak' | 'sprint', label: string) => { const b = h('div', `key ${k}`, touchIcon(k)); b.dataset.role = k; b.setAttribute('role', 'button'); b.setAttribute('aria-label', label); return b; };
    this.keys = { jump: key('jump', 'Jump'), sneak: key('sneak', 'Sneak'), sprint: key('sprint', 'Sprint') };
    const small = (k: 'view' | 'people' | 'talk' | 'menu' | 'events' | null, label: string, act: () => void) => { const b = button('', 'key', act); b.append(k ? touchIcon(k) : glyph('mic', 'glyph mark')); b.setAttribute('aria-label', label); return b; };
    this.mouth.dataset.role = 'mouth'; this.mouth.setAttribute('role', 'button'); this.mouth.setAttribute('aria-label', 'Microphone');
    const tops = h('div', 'tops', game.world?.terrain?.helix && small('events', "Helix's Town Events", acts.events), small('view', 'Change the view', acts.view), game.link && small('people', 'Who is here', acts.people), game.link && small('talk', 'Write', acts.talk), voice && !voice.no && small(null, 'Voice chat', acts.parley), small('menu', 'Pause', acts.menu));
    this.el = h('div', 'pad', this.stick, this.keys.jump, this.keys.sneak, this.keys.sprint, this.mouth, tops, this.ring, this.bubble);
    this.bubble.setAttribute('role', 'menu');
    this.el.addEventListener('pointerdown', (e) => this.press(e));
    this.el.addEventListener('pointermove', (e) => this.move(e));
    this.el.addEventListener('pointerup', (e) => this.lift(e, true));
    this.el.addEventListener('pointercancel', (e) => this.lift(e, false));
  }

  /** The slots at the bottom: a tap takes something in hand, resting on it drops one after the other. A tap on the one beside them swaps the hands. */
  bar(slots: readonly HTMLElement[], aside: HTMLElement) {
    const { inv } = this.game.player, up = (e: PointerEvent) => { if (this.slot?.id === e.pointerId) this.slot = null; };
    slots.forEach((s, i) => s.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') return;
      e.preventDefault();
      inv.selected = i;
      this.slot = { id: e.pointerId, next: performance.now() + 550 };
    }));
    aside.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') return; e.preventDefault(); this.game.swapHands(); });
    addEventListener('pointerup', up);
    addEventListener('pointercancel', up);
  }

  /** Forgets every finger; called when a window opens. */
  reset() {
    const all = [...this.fingers.values()];
    if (all.some((f) => f.brief)) this.sneak = false;
    if (all.some((f) => f.role === 'mouth')) this.voice?.hold('talk', false);
    this.fingers.clear();
    this.slot = null;
    this.x = this.y = 0;
    this.jump = this.sprint = this.ran = false;
    this.game.use.finger = this.game.use.asked = null;
    this.show();
  }

  private press(e: PointerEvent) {
    const at = e.target as HTMLElement;
    if (e.pointerType === 'mouse' || at.closest('.tops, .bubble')) return;
    e.preventDefault(); // no mouse events afterwards, no magnifier, no selection
    if (!this.game.ui.playing) { this.game.ui.away(); return; } // done talking
    if (e.isPrimary && this.fingers.size) { const u = this.game.use; u.digHeld = u.useHeld = false; this.reset(); } // the first finger down: whatever is still listed has left unnoticed
    try { this.el.setPointerCapture(e.pointerId); } catch { /* already lifted */ }
    let role = (at.closest<HTMLElement>('[data-role]')?.dataset.role ?? 'look') as Role;
    if (role === 'look' && ![...this.fingers.values()].some((f) => f.role === 'stick')) {
      const r = this.stick.getBoundingClientRect(), more = r.width * 0.28;
      if (e.clientX < r.right + more && e.clientY > r.top - more && e.clientY < r.bottom + more) role = 'stick';
    }
    const f: Finger = { role, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, at: performance.now(), moved: false, holds: null, brief: false }, p = this.game.player;
    this.fingers.set(e.pointerId, f);
    if (role === 'stick') this.push(f);
    else if (role === 'jump') { this.jump = true; this.acts.leap(); }
    else if (role === 'mouth') { if (this.voice?.push) this.voice.hold('talk', true); else this.voice?.mute(); }
    else if (role === 'sprint') { this.sprint = !this.sprint; this.ran = false; }
    // in the air and in water it leads down for as long as it is held, on the ground it stays down until the next touch
    else if (role === 'sneak') { f.brief = p.flying || !!p.ride || (p.body.wet > 0.4 && !p.body.onGround); this.sneak = f.brief || !this.sneak; }
    this.show();
  }
  private move(e: PointerEvent) {
    const f = this.fingers.get(e.pointerId);
    if (!f) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y;
    if (f.role === 'stick') { f.x = e.clientX; f.y = e.clientY; this.push(f); return; }
    if (!f.moved && !f.holds) {
      if (Math.hypot(e.clientX - f.x0, e.clientY - f.y0) < STRAY) return;
      f.moved = true; // the way so far only decided what this is, so the view does not jump
      f.x = e.clientX; f.y = e.clientY;
      return;
    }
    f.x = e.clientX; f.y = e.clientY;
    this.acts.look(dx * TURN, dy * TURN);
    if (f.holds === 'dig' || this.game.use.finger) this.point(f);
  }
  private lift(e: PointerEvent, really: boolean) {
    const f = this.fingers.get(e.pointerId), u = this.game.use;
    if (!f) return;
    this.fingers.delete(e.pointerId);
    if (f.role === 'stick') this.x = this.y = 0;
    else if (f.role === 'jump') this.jump = false;
    else if (f.role === 'mouth') this.voice?.hold('talk', false);
    else if (f.role === 'sneak') { if (f.brief) this.sneak = false; }
    else if (f.holds) { if (f.holds === 'dig') u.digHeld = false; else u.useHeld = false; u.finger = null; }
    else if (f.role === 'look' && really && !f.moved && !u.digHeld && !u.useHeld) { this.point(f); u.tapped = true; }
    this.show();
    if (really) this.acts.touched();
  }
  private point(f: Finger) { this.game.use.finger = [(f.x / innerWidth) * 2 - 1, 1 - (f.y / innerHeight) * 2]; }

  private push(f: Finger) {
    const r = this.stick.getBoundingClientRect(), reach = r.width * 0.36, x = (f.x - r.x - r.width / 2) / reach, y = (r.y + r.height / 2 - f.y) / reach, d = Math.hypot(x, y), k = d > 1 ? 1 / d : d < 0.16 ? 0 : 1;
    this.x = x * k;
    this.y = y * k;
    this.show();
  }

  /** A finger that rests: feeds or strokes the creature below it, draws the bow, eats, or digs where it is. */
  private rest(f: Finger) {
    const { use: u, player: p } = this.game, { main: held, off } = p.inv;
    this.point(f);
    u.aim();
    if (u.feeds || u.tame) { f.holds = 'use'; u.useHeld = u.usePressed = true; return; }
    u.finger = null;
    if (held && (held.key === 'bow' || held.key === 'shield' || (off?.key === 'shield' && item(held.key).tool?.kind === 'blade') || held.key in WARPS || (item(held.key).food && p.food < 20 && !p.creative))) { f.holds = 'use'; u.useHeld = u.usePressed = true; return; }
    f.holds = 'dig';
    this.point(f);
    u.digHeld = u.digPressed = true;
  }

  /** Keeps the bubble above the animal, and up to date. */
  private ask(now: number) {
    const g = this.game, u = g.use, p = g.player, m = u.asked;
    if (m !== this.about) { this.about = m; this.since = now; this.says = ''; }
    if (m && (now - this.since > PATIENCE || !g.mobs.list.includes(m) || !m.heeds(p) || m.near(p.body) > LEAVES)) u.asked = null;
    const b = m?.body, at = b && u.asked ? g.onScreen(b.x, b.y + b.h * 1.25, b.z) : null;
    this.bubble.classList.toggle('on', !!at);
    if (!m || !at) return;
    const pets = m.accepts(null, p) === 'pet', word = !m.waits ? 'Stay' : m.follows ? 'Follow' : 'Roam', says = `${pets} ${word}`;
    if (says !== this.says) {
      this.says = says;
      const act = (k: 'pet' | 'stay' | 'follow', label: string, does: () => void) => {
        const e = h('div', 'choice', touchIcon(k), h('span', '', label));
        e.setAttribute('role', 'menuitem');
        // a second finger never makes a click, and one thumb may well be on the stick
        e.addEventListener('pointerdown', (q) => q.preventDefault());
        e.addEventListener('pointerup', (q) => { if (!e.contains(document.elementFromPoint(q.clientX, q.clientY))) return; u.asked = null; does(); });
        return e;
      };
      this.bubble.replaceChildren(...(pets ? [act('pet', 'Pet', () => u.fondle(m, STROKES))] : []), act(m.waits ? 'follow' : 'stay', word, () => u.order(m)));
    }
    const { offsetWidth: w, offsetHeight: t } = this.bubble, x = ((at[0] + 1) / 2) * innerWidth, y = ((1 - at[1]) / 2) * innerHeight, left = clamp(x, w / 2 + 10, innerWidth - w / 2 - 10);
    this.bubble.style.transform = `translate(${left.toFixed(1)}px, ${clamp(y, t + 58, innerHeight - 90).toFixed(1)}px) translate(-50%, -100%)`;
    this.bubble.style.setProperty('--tip', `${clamp(x - left, 24 - w / 2, w / 2 - 24).toFixed(1)}px`);
  }

  /** Every frame of play. */
  update(now: number) {
    const g = this.game, u = g.use, p = g.player;
    for (const f of this.fingers.values()) if (f.role === 'look' && !f.moved && !f.holds && now - f.at > REST && !u.digHeld && !u.useHeld && !u.tapped) this.rest(f);
    if (this.slot && now > this.slot.next) { this.slot.next = now + 260; g.letGo(false); }
    if (this.y > 0.3) this.ran ||= this.sprint; else if (this.ran) { this.sprint = this.ran = false; }
    if (this.sneak && p.flying && ![...this.fingers.values()].some((f) => f.role === 'sneak')) this.sneak = false;
    this.ask(now);
    if (u.missed) { u.missed = false; if (this.lessons-- > 0) g.ui.say('Keep your finger down to dig'); }
    this.show();
    const digs = [...this.fingers.values()].find((f) => f.holds === 'dig'), share = digs ? clamp(u.share, 0, 1) : 0;
    this.ring.style.opacity = share > 0 ? '1' : '0';
    if (digs && share > 0) { this.ring.style.transform = `translate(${digs.x.toFixed(0)}px, ${digs.y.toFixed(0)}px) translate(-50%, -50%)`; this.ring.querySelector('.now')!.setAttribute('stroke-dasharray', `${(share * 100).toFixed(0)} 100`); }
  }
  private show() {
    const t = `translate(${(this.x * 72).toFixed(0)}%, ${(-this.y * 72).toFixed(0)}%)`; // the thumb is half as wide as the stick
    if (this.thumb.style.transform !== t) this.thumb.style.transform = t;
    this.keys.jump.classList.toggle('on', this.jump);
    this.keys.sneak.classList.toggle('on', this.sneak);
    this.keys.sprint.classList.toggle('on', this.sprint);
    const v = this.voice, cls = `key mouth${v?.on ? '' : ' none'}${v?.live ? ' on' : ''}${v && (v.ill || (!v.push && v.muted)) ? ' muted' : ''}`;
    if (this.mouth.className !== cls) this.mouth.className = cls;
  }
}

// ------------------------------------------------------------ the whole screen

let wish = true;
export const canFill = () => typeof document.documentElement.requestFullscreen === 'function';
/** Full screen with the picture lying on its side, where the browser allows it. iPhones only offer that from the home screen. */
export async function fill(on: boolean) {
  wish = on;
  if (!on) { if (document.fullscreenElement) await document.exitFullscreen().catch(() => {}); return; }
  if (!canFill()) return;
  try { await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch { wish = false; return; }
  await (screen.orientation as { lock?(o: string): Promise<void> } | undefined)?.lock?.('landscape').catch(() => {});
}
/** A phone has no room to spare, so play goes full screen with the first touch, unless the player left it on purpose. */
export function fillSoon() { if (wish && canFill() && !document.fullscreenElement && navigator.userActivation?.isActive) void fill(true); }

/** Covers a phone held upright: there is no room for a world and two thumbs. */
export function upright(): HTMLElement {
  const b = button('', 'upright', () => { if (canFill()) void fill(true); });
  b.append(svg('0 0 48 48', '<rect x="15" y="4" width="18" height="32" rx="3"/><path d="M8 34c2 6 7 9 14 9m-4-4l4.500 4-4.500 4"/>'), h('b', '', 'Turn your phone on its side'));
  return b;
}
