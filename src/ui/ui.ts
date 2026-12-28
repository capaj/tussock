import './style.css';
import './looks.css';
import type { Controls } from '../game/controls.ts';
import type { Fitting } from '../game/fitting.ts';
import type { Game } from '../game/game.ts';
import { HOTBAR, mark, same, take, type Stack } from '../game/inventory.ts';
import { GLOW } from '../game/items.ts';
import { EFFECT, badge, lasting, strength } from '../game/potions.ts';
import { WARM } from '../game/waystones.ts';
import { titled } from '../game/runes.ts';
import { Chat, Tags } from './company.ts';
import { FULL_AIR } from '../game/player.ts';
import { Steed } from '../entity/rides.ts';
import { button, catchUp, glyph, h, icon, nameOf, svg } from './dom.ts';
import { LARGEST, SHEET, hide } from './h.ts';
import { deathMenu, lostMenu, pauseMenu, titleMenu, vrActionMenu, type Gone, type Host } from './menus.ts';
import { ownTaps, touchIcon, upright } from './touch.ts';
import { Dial } from './dial.ts';
import { Finder } from './finder.ts';
import { Heading } from './heading.ts';
import { Looks } from './looks.ts';
import { Mouths, Parley } from './parley.ts';
import { Roll } from './roll.ts';
import { Naming, Stones } from './stones.ts';
import { Joinery } from './joinery.ts';
import { Window, paint, type Kind, type Sheet } from './windows.ts';
import { Writing } from './writing.ts';
import * as B from '../world/blocks.ts';

interface Bar { el: HTMLElement; now: HTMLElement; trail: HTMLElement }
/** How long Tab has to be down to count as held, in ms. */
const HELD = 350;

/** Tells somebody who does not see this page what is written on it in passing. */
export interface Crier { say(text: string): void; gained(key: string, n: number): void; chat(name: string | null, text: string): void }
export { SHEET };

/** Everything drawn on top of the world. */
export class Ui {
  readonly root: HTMLElement;
  /** Interface hidden with F1. */
  bare = false;
  /** Technical read-out toggled with F3. */
  numbers = false;
  private game!: Game;
  private controls!: Controls;
  private host!: Host;
  private started = false;
  private window: Sheet | null = null;
  private readonly dial = new Dial();
  /** The way through all of this with a controller. */
  readonly finder = new Finder();
  private menu: HTMLElement | null = null;
  private veil: HTMLElement | null = null;
  private readonly hud = h('div', 'hud');
  private readonly slots: HTMLElement[] = [];
  private readonly hot = h('div', 'hot');
  private readonly seen: string[] = [];
  /** What the left hand holds, beside the slots of the right one. Without fingers it only shows when there is something to see, or to put there. */
  readonly aside = h('div', 'slot lefthand', glyph('left'), h('kbd', '', 'F'));
  private asideSeen = '?';
  /** `steed` takes the place of the one for food while the player rides. */
  private readonly bars: Record<'health' | 'food' | 'armor' | 'air' | 'steed', Bar>;
  private readonly stats = h('div', 'bars');
  private readonly arc: SVGCircleElement;
  /** Extra hearts, on top of the bar for health. */
  private readonly gold = h('i', 'gold');
  private readonly heading = new Heading();
  /** Experience, beneath the compass: a share of the next level, and between health and food how many there are. */
  private readonly share = h('b');
  private readonly levels = h('span');
  private readonly xp = h('div', 'xp', this.heading.el, h('div', 'track', this.share), this.levels);
  private readonly brews = h('div', 'effects');
  /** One of the giants, while the player has to do with it: what it is called, and how much of it is left. */
  private readonly giant = { name: h('span'), now: h('b'), trail: h('u') };
  private readonly rival = h('div', 'giant', this.giant.name, h('div', 'track', this.giant.trail, this.giant.now));
  /** Helix's Town HUD button & live event banner — only created and mounted on Helix's Town. */
  private helixHud: { btn: HTMLButtonElement; banner: HTMLElement; title: HTMLElement; detail: HTMLElement; bar: HTMLElement } | null = null;
  private helixSheetMod: Promise<typeof import('./helix_events.ts')> | null = null;
  private helixSeen = '';
  private brewsSeen = '';
  private readonly held = h('div', 'held');
  private heldKey = '';
  private heldFor = 0;
  private readonly feed = h('div', 'feed');
  private readonly says = h('div', 'says');
  private readonly talk = new Chat();
  private readonly tags = new Tags();
  private readonly mouths = new Mouths();
  /** Everybody who is here. Open only when nothing else is. */
  private roll: Roll | null = null;
  /** Since when Tab is down, 0 = it is not. */
  private tabbed = 0;
  private readonly facts = h('pre', 'numbers');
  private readonly rate = h('div', 'fps');
  private readonly gains = new Map<string, { el: HTMLElement; n: number; at: number }>();
  private crier: Crier | null = null;
  factsText: () => string = () => '';

  constructor(root: HTMLElement) {
    this.root = root;
    document.documentElement.classList.toggle('touch', matchMedia('(pointer: coarse)').matches);
    document.addEventListener('gesturestart', (e) => e.preventDefault()); // iPhones zoom no matter what the page says
    const bar = (kind: 'health' | 'food' | 'armor' | 'air', cls: string): Bar => { const now = h('b'), trail = h('u'); return { el: h('div', `bar ${cls}`, glyph(kind), h('div', 'track', trail, now)), now, trail }; };
    this.bars = { armor: bar('armor', 'armorbar'), air: bar('air', 'airbar right'), health: bar('health', 'health'), food: bar('food', 'foodbar right'), steed: bar('health', 'steedbar right') };
    this.bars.health.now.after(this.gold);
    this.stats.append(this.bars.armor.el, this.bars.air.el, this.bars.health.el, this.bars.food.el, this.bars.steed.el);
    const { hot } = this;
    for (let i = 0; i < HOTBAR; i++) { const s = h('div', 'slot'); hot.append(s); this.slots.push(s); this.seen.push('?'); }
    const cross = svg('0 0 24 24', '<circle class="dot" cx="12" cy="12" r="1.7"/><circle class="arc" cx="12" cy="12" r="8" pathLength="100" stroke-dasharray="0 100"/>');
    this.arc = cross.querySelector('.arc')!;
    this.hud.append(h('div', 'cross', cross), this.feed, this.says, h('div', 'low', this.held, this.stats, this.xp, hot, this.aside, this.dial.el), this.rival, this.brews, this.mouths.el);
    this.hud.hidden = true;
    root.append(this.tags.el, this.hud, this.talk.el, this.facts, this.rate, this.finder.legend, upright());
    this.facts.hidden = true;
    this.rate.hidden = true;
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }
  attach(game: Game, controls: Controls, host: Host) {
    this.game = game; this.controls = controls; this.host = host;
    // Mount Helix's Town event HUD elements only on Helix's Town (never created on Normal/Flat worlds).
    if (game.world?.terrain?.helix && !this.helixHud) {
      const btn = button('', 'helix-btn', () => this.helixEvents());
      btn.append(svg('0 0 24 24', '<path d="M13 2L4 14h6l-1 8 11-12h-6z"/>', 'glyph'), h('span', '', 'Events'), h('kbd', '', 'H'));
      const title = h('b'), detail = h('span'), bar = h('i');
      const banner = h('div', 'helix-banner', h('div', 'helix-banner-top', title, h('kbd', '', 'H')), detail, h('div', 'helix-banner-track', bar));
      banner.hidden = true;
      this.hud.append(btn, banner);
      this.helixHud = { btn, banner, title, detail, bar };
    }
    this.resize();
  }
  /** The player has put on a headset, or taken it off. */
  wear(crier: Crier | null) {
    const { classList: c } = document.documentElement;
    this.crier = crier;
    c.toggle('worn', !!crier);
    if (!crier && this.menu?.classList.contains('vr-choice')) this.show(pauseMenu(this.host));
    // hands that point are no fingers on a screen
    if (crier) c.remove('touch'); else { if (this.game.use.touch) c.add('touch'); catchUp(); }
    for (const f of this.root.querySelectorAll('input')) f.inputMode = crier ? 'none' : '';
    this.resize();
  }
  get worn() { return this.crier !== null; }
  resize() {
    // a phone is held close but touched with thumbs, so its measure is the hand and not the picture
    const { worn } = this, s = this.host?.settings, u = worn ? Math.min(LARGEST, s?.large ?? 1) : (s?.scale ?? 1) * (document.documentElement.classList.contains('touch') ? 0.9 * Math.min(1.6, Math.max(0.8, Math.min(innerHeight / 400, innerWidth / 800))) : Math.min(2.2, Math.max(0.66, Math.min(innerHeight / 860, innerWidth / 1180))));
    this.root.style.setProperty('--u', String(u));
    this.window?.fit();
  }
  /** Lays the buttons for fingers under everything else, and the one for the satchel next to the slots. */
  mount(pad: HTMLElement, satchel: () => void) {
    const more = button('', 'slot more', satchel);
    more.append(touchIcon('more'));
    more.setAttribute('aria-label', 'Satchel and crafting');
    this.hot.append(more);
    this.hud.prepend(pad);
  }
  get bar(): readonly HTMLElement[] { return this.slots; }

  /** The player is in the world and no window is in the way. */
  get playing() { return this.started && !this.window && !this.menu && !this.veil && !this.talk.open && !this.roll; }
  /** Only the list of people is open: the mouse is free, but the feet may go on. */
  get strolling() { return this.roll !== null; }
  /** Somebody writes to everybody, below what has been said so far. */
  get talking() { return this.talk.open; }
  get inWorld() { return this.started; }
  get windowKind(): Kind | null { return this.window?.kind ?? null; }

  // ------------------------------------------------------------ menus

  private show(menu: HTMLElement | null) { this.menu?.remove(); this.menu = menu; if (menu) { this.unveil(); this.root.append(menu); } }
  private unveil() { this.veil?.remove(); this.veil = null; }
  title(news = '') { this.started = false; this.hud.hidden = true; this.show(titleMenu(this.host, news)); }
  start() { this.started = true; this.hud.hidden = false; this.show(null); this.controls.capture(); }
  pause() {
    if (!this.started || this.menu || this.window || this.talk.open) return;
    this.list(false, false);
    this.controls.letGo();
    this.game.paused = true;
    this.show(pauseMenu(this.host));
  }
  /** Also covers a session offered by the browser or handed over by the app. No Back or Escape past an unanswered choice. */
  chooseVrAction() {
    this.controls.letGo();
    this.game.paused = true;
    this.show(vrActionMenu(this.host));
  }
  resume() {
    if (this.worn && !this.host.settings.vrAction && this.menu?.classList.contains('vr-choice')) return;
    this.show(null); this.game.paused = false; this.controls.capture();
  }
  /** The browser wants a click before it hands over the pointer. */
  waitForClick() {
    if (!this.playing) return;
    const v = h('div', 'click', h('div', '', this.worn ? 'Pull the trigger to go on' : 'Click or press a key to go on'));
    this.game.paused = true;
    v.addEventListener('click', () => this.goOn());
    this.veil = v;
    this.root.append(v);
  }
  goOn() { if (!this.veil) return; this.unveil(); this.game.paused = false; this.controls.capture(); }
  /** The server is gone, perhaps before there was anything on screen. */
  lost(o: Gone) {
    if (this.controls) { this.talk.cancel(); this.closeWindow(false); this.list(false, false); this.controls.letGo(); this.game.paused = true; }
    this.started = false; this.hud.hidden = true; this.show(lostMenu(o));
  }
  died(cause: string) {
    this.closeWindow(false);
    this.list(false, false);
    this.controls.letGo();
    this.show(deathMenu(cause, this.game.days, () => { this.show(null); this.game.respawn(); this.controls.capture(); }, () => this.host.quit(), this.host.away !== null));
  }

  /** Something takes the place of the game for a while. Returns false when it cannot do so now. */
  private lay(make: (shut: () => void) => Sheet): boolean {
    if (this.window || this.menu || this.game.player.dead) return false;
    this.list(false, false);
    this.controls.letGo();
    this.window = make(() => this.closeWindow());
    ownTaps(this.window.el);
    this.root.append(this.window.el);
    this.window.fit();
    return true;
  }
  open(kind: Kind, at: [number, number, number] | null = null): boolean { return this.lay((shut) => (kind === 'joiner' ? new Joinery(this.game, at!, shut) : new Window(this.game, kind, at, shut))); }
  /** Opens a sign to write on. */
  write(at: [number, number, number]) { this.lay((shut) => new Writing(this.game, at, shut)); }
  /** All waystones the player remembers, from the one they stand at, or with what carries them there from anywhere. */
  stones(at: number | null, by: string | null = null) { this.lay((shut) => new Stones(this.game, at, by, (k) => { this.closeWindow(false); this.christen(k); }, shut)); }
  /** Asks what a waystone is to be called. */
  christen(k: number) { this.lay((shut) => new Naming(this.game, k, shut)); }
  /** In front of the mirror at this place the player changes what they look like. */
  fit(stage: Fitting, [x, y, z]: [number, number, number]): boolean {
    const { game } = this, b = game.player.body;
    return this.lay((shut) => new Looks(this.host, stage, shut, () => (game.get(x, y, z) & 255) === B.MIRROR && Math.hypot(b.x - x - 0.5, b.y + 1 - y, b.z - z - 0.5) < 8));
  }
  /** H: Helix's Town events panel (only exists and lazy-loads on Helix's Town). */
  helixEvents() {
    if (!this.helixHud || !this.game?.events || this.window || this.menu || this.game.player.dead) return;
    this.helixSheetMod ??= import('./helix_events.ts');
    void this.helixSheetMod.then(({ HelixEventsSheet }) => {
      if (!this.helixHud || !this.game?.events || this.window || this.menu || this.game.player.dead) return;
      this.lay((shut) => new HelixEventsSheet(this.game, shut));
    });
  }
  /** V: everything about voice chat, or why there is none. */
  parley() {
    const { voice } = this.host;
    if (this.window || this.menu || this.game.player.dead) return;
    if (!voice) { this.say('You are on your own here. Voice chat is for playing together'); return; }
    this.lay((shut) => new Parley(voice, this.game.link!.peers, this.host.settings, () => this.host.changed(), shut));
  }
  /** Things in the hand or on the crafting grid of an open window. */
  holding(): Stack[] { return this.window?.loose ?? []; }
  /** Somebody else was quicker: what was taken from a crate, or picked up, was no longer there. Returns how much of it the player has used up already. */
  owe(s: Stack): number {
    const left = this.window?.owe(s) ?? s.n, inv = this.game.player.inv;
    let more = left;
    // the very same thing first, then whatever goes by that name
    const lists = [inv.slots, inv.left];
    for (const l of lists) l.forEach((q, i) => { if (!q || more <= 0 || !same(q, s)) return; const k = Math.min(q.n, more); q.n -= k; more -= k; if (!q.n) l[i] = null; });
    for (const l of lists) if (more > 0) more -= take(l, (key) => key === s.key, more);
    return more;
  }
  private closeWindow(capture = true) {
    if (!this.window) return;
    this.window.close();
    this.window = null;
    if (capture) this.controls.capture();
  }

  /** Closes the open window, the line for talking or the list, if there is one. */
  away(): boolean {
    if (this.talk.open) this.talk.cancel(); else if (this.window) { if (!this.window.uncover?.()) this.closeWindow(); } else if (this.roll) this.list(false); else return false;
    return true;
  }

  /** What is open, for whoever has to find their way through it without a pointer. The list of people sees to that itself. */
  get surface(): HTMLElement | null { return this.root.querySelector('.load:not(.out)') ? null : this.talk.open ? this.talk.el : this.window?.top ?? this.window?.el ?? this.menu; }
  /** One step back: out of a window, or to the page of a menu that was there before. */
  back() { if (!this.window?.uncover?.(true) && !this.away()) this.menu?.dispatchEvent(new Event('back')); }
  /** The same keys as on a keyboard, for the list of people. */
  pick(code: 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight' | 'Enter' | 'KeyX') { this.roll?.key(code); }

  /** Keys while something is open. Returns true when the game should not see them. */
  key(e: KeyboardEvent): boolean {
    if (this.talk.open) { this.talk.key(e); return true; }
    if (this.roll) {
      const { code } = e, out = code === 'Tab' || code === 'Escape' || code === 'KeyE' || code === 'KeyI';
      if (!out && code !== 'KeyT' && code !== 'KeyV' && !this.roll.key(code, e.repeat)) return false;
      e.preventDefault();
      if (!e.repeat) { if (out) this.list(false); else if (code === 'KeyT') this.speak(); else if (code === 'KeyV') this.parley(); }
      return true;
    }
    const typing = e.target instanceof HTMLInputElement && e.target.type !== 'range';
    if (this.window) {
      if (this.window.before?.(e, typing)) { e.preventDefault(); return true; }
      if (e.code === 'Escape' || ((e.code === 'KeyE' || e.code === 'KeyI') && !typing)) { e.preventDefault(); if (!e.repeat) this.closeWindow(); return true; }
      if (!typing && this.window.key(e)) e.preventDefault();
      return true;
    }
    if (this.menu) { if (e.code === 'Escape' && !e.repeat) { if (!this.started) this.menu.dispatchEvent(new Event('back')); else if (this.game.paused) this.resume(); } return true; }
    if (!this.veil) return false;
    if (e.code === 'Escape') { if (!e.repeat) this.pause(); return true; }
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || /^(Control|Alt|Meta|F\d)/.test(e.code)) return true;
    this.goOn();
    return !/^(Key[WASD]|Arrow|Space|Shift)/.test(e.code); // walking on may start with the same key
  }

  // ------------------------------------------------------------ messages

  chat(name: string | null, text: string) { this.talk.add(name, text); this.crier?.chat(name, text); }
  /** T: says something to everybody, or asks a creative world for other weather. */
  speak() {
    const { link } = this.game;
    this.list(false, false);
    if ((!link && !this.game.creative) || !this.playing) return;
    this.controls.letGo();
    this.talk.ask((text) => { if (text) { if (link) link.send(['say', text]); else this.game.order(text); } this.controls.capture(); });
  }
  /** Tab: a tap opens the list of everybody here until the next one, holding the key shows it for as long. */
  tab(down: boolean) {
    const now = performance.now();
    if (down) { this.list(true); this.tabbed = now; return; }
    if (this.tabbed && now - this.tabbed > HELD) this.list(false);
    this.tabbed = 0;
  }
  /** Opens or closes the list of everybody here. Choosing somebody brings the player to them. */
  list(on: boolean, capture = true) {
    if (on) {
      if (!this.game.link || !this.playing) return;
      this.roll = new Roll(this.game, this.host.voice, (id) => { this.list(false); this.game.visit(id); }, () => this.list(false));
      this.root.append(this.roll.el);
      this.controls.letGo(true);
    } else if (this.roll) {
      this.roll.dispose();
      this.roll.el.remove();
      this.roll = null;
      if (capture) this.controls.capture();
    }
  }

  say(text: string) {
    this.crier?.say(text); // which knows by itself what can still be read there
    if ([...this.says.children].some((c) => c.textContent === text)) return;
    const d = h('div', '', text);
    this.says.append(d);
    if (this.says.children.length > 4) this.says.firstChild!.remove();
    setTimeout(() => d.remove(), 4200);
  }
  gained(key: string, n: number) {
    this.crier?.gained(key, n);
    const old = this.gains.get(key), now = performance.now();
    if (old && now - old.at < 2600 && old.el.isConnected) { old.n += n; old.at = now; old.el.lastChild!.textContent = `${old.n} ${nameOf(key)}`; old.el.style.animation = 'none'; void old.el.offsetWidth; old.el.style.animation = 'feed 3.2s -.2s forwards'; return; }
    const el = h('div', '', icon(key), h('span', '', `${n} ${nameOf(key)}`)), g = { el, n, at: now };
    this.gains.set(key, g);
    this.feed.append(el);
    if (this.feed.children.length > 6) this.feed.firstChild!.remove();
    const gone = () => { if (performance.now() - g.at >= 3150) { el.remove(); if (this.gains.get(key) === g) this.gains.delete(key); } else setTimeout(gone, 400); };
    setTimeout(gone, 3200);
  }

  // ------------------------------------------------------------ every frame

  /** What is in the blood, and for how much longer. */
  private effects() {
    const all = [...this.game.player.effects], seen = all.map(([e, s]) => `${e}${s.level}${Math.ceil(s.left / 20)}`).join();
    if (seen === this.brewsSeen) return;
    this.brewsSeen = seen;
    const kids = this.brews.children as HTMLCollectionOf<HTMLElement>;
    if (all.length !== kids.length || all.some(([e, s], i) => kids[i]!.dataset.e !== `${e}${s.level}`)) {
      this.brews.replaceChildren(...all.map(([e, s]) => { const d = h('div', EFFECT[e].bad ? 'bad' : '', icon(badge(e)), h('span', '', `${EFFECT[e].name}${strength(s.level)}`), h('b')); d.dataset.e = `${e}${s.level}`; return d; }));
    }
    all.forEach(([, s], i) => { kids[i]!.lastChild!.textContent = lasting(s.left + 19); kids[i]!.classList.toggle('ends', s.left < 200); });
  }

  private level(b: Bar, share: number) { const w = `${Math.round(share * 1000) / 10}%`; if (b.now.style.width !== w) { b.now.style.width = w; b.trail.style.width = w; } }

  private updateHelixHud() {
    const hud = this.helixHud, ev = this.game?.events;
    if (!hud || !ev) return;
    const v = ev.view(this.game.player.name), a = v.active;
    const sec = a ? Math.max(0, Math.ceil(a.ticksLeft / 20)) : 0;
    const sig = a ? `${a.id}|${a.banner}|${a.detail}|${sec}|${a.accent}` : 'idle';
    if (sig === this.helixSeen) return;
    this.helixSeen = sig;
    hud.btn.classList.toggle('active', !!a);
    hud.banner.hidden = !a;
    if (a) {
      const mm = Math.floor(sec / 60), ss = String(sec % 60).padStart(2, '0');
      hud.banner.style.setProperty('--accent', a.accent);
      hud.title.textContent = `${a.banner}  ·  ${mm}:${ss}`;
      hud.detail.textContent = a.detail;
      hud.bar.style.width = `${Math.max(0, Math.min(100, (a.ticksLeft / Math.max(1, a.totalTicks)) * 100)).toFixed(1)}%`;
    }
  }

  private giants(at: { x: number; y: number; z: number }) {
    const who = this.game.mobs.rival(at);
    this.rival.classList.toggle('on', !!who);
    if (!who) return;
    const { spec, hp, full } = who, { name, now, trail } = this.giant, w = `${Math.round((Math.max(0, hp) / full) * 1000) / 10}%`;
    if (name.textContent !== spec.name) { name.textContent = spec.name; this.rival.style.setProperty('--c', spec.boss!); }
    if (now.style.width !== w) now.style.width = trail.style.width = w;
  }

  update(dt: number, fps: number) {
    const s = this.host.settings;
    document.documentElement.classList.toggle('playing', this.playing);
    hide(this.rate, !s.fps || this.numbers);
    if (s.fps) this.rate.textContent = `${Math.round(fps)}`;
    hide(this.facts, !this.numbers);
    if (this.numbers) this.facts.textContent = this.factsText();
    if (!this.started) return;
    this.hud.classList.toggle('off', this.bare || this.window?.kind === 'mirror');
    const { link } = this.game, now = performance.now();
    this.tags.el.hidden = this.talk.el.hidden = this.bare;
    if (link && !this.bare) this.tags.update(link.peers, this.game.engine, this.game.world, now / 1000, this.host.voice);
    this.mouths.update(this.host.voice, link?.peers, now);
    this.roll?.update(now);
    this.hud.classList.toggle('front', this.game.angle === 2);
    this.hud.classList.toggle('aims', this.game.use.drawing > 0 || this.game.use.calling > 0);
    if (this.window && !this.window.refresh()) this.closeWindow();
    if (this.worn) return; // whoever wears a headset has the rest on their wrist
    const p = this.game.player, inv = p.inv;
    for (let i = 0; i < HOTBAR; i++) {
      const q = inv.slots[i] ?? null, m = mark(q), on = i === inv.selected;
      if (m !== this.seen[i]) { this.seen[i] = m; paint(this.slots[i]!, q); }
      if (this.slots[i]!.classList.contains('on') !== on) this.slots[i]!.classList.toggle('on', on);
    }
    const { main, off } = inv, seen = `${mark(off)}|${!off && !!main && (main.key in GLOW || main.key === 'shield')}`;
    if (seen !== this.asideSeen) { this.asideSeen = seen; paint(this.aside, off); this.aside.classList.toggle('full', !!off); this.aside.classList.toggle('wants', seen.endsWith('true')); }
    const key = main ? `${main.key}/${main.lore ?? ''}` : '';
    if (key !== this.heldKey) { this.heldKey = key; this.heldFor = key ? 1.8 : 0; if (main) this.held.textContent = titled(main); }
    this.heldFor -= dt;
    this.held.classList.toggle('on', this.heldFor > 0);
    this.dial.update(this.game, dt);
    const mob = p.ride instanceof Steed ? p.ride.mob : null, leaps = !!mob && mob.kind === 'horse' && mob.guided;
    const { pos, yaw } = this.game.engine.cam, home = p.home ? { x: p.home[0] + 0.5, y: p.home[1], z: p.home[2] + 0.5 } : { x: p.spawn[0], y: p.spawn[1], z: p.spawn[2] };
    this.heading.update(link?.peers ?? null, { x: pos.x, y: pos.y - 1.6, z: pos.z }, yaw, home, leaps ? p.charge : 0, p.body.y, this.host.voice, p.bearing);
    this.giants(pos);
    this.updateHelixHud();
    this.stats.style.visibility = p.creative ? 'hidden' : '';
    this.stats.classList.toggle('riding', !!mob);
    this.xp.classList.toggle('free', p.creative);
    if (mob) { this.level(this.bars.steed, mob.hp / mob.full); this.bars.steed.el.classList.toggle('weak', mob.hp <= mob.full * 0.25); }
    this.effects();
    if (!p.creative) {
      const share = `${Math.floor(p.bar * 1000) / 10}%`, level = p.level ? String(p.level) : '', gold = `${Math.ceil(p.extra) * 5}%`;
      if (this.share.style.width !== share) this.share.style.width = share;
      if (this.levels.textContent !== level) this.levels.textContent = level;
      if (this.gold.style.width !== gold) this.gold.style.width = gold;
      this.bars.health.el.classList.toggle('sick', p.has('venom') > 0);
      this.level(this.bars.health, Math.ceil(p.health) / 20);
      this.level(this.bars.food, p.food / 20);
      this.level(this.bars.armor, inv.protection / 20);
      this.level(this.bars.air, p.air / FULL_AIR);
      this.bars.armor.el.classList.toggle('gone', inv.protection === 0);
      this.bars.air.el.classList.toggle('gone', p.air >= FULL_AIR);
      this.bars.health.el.classList.toggle('weak', p.health <= 5);
      this.bars.food.el.classList.toggle('weak', p.food <= 5);
    }
    const { use } = this.game, r = use.calling ? use.calling / WARM : use.busy ? 1 : use.ready, d = `${(r * 100).toFixed(0)} 100`;
    if (this.arc.getAttribute('stroke-dasharray') !== d) { this.arc.setAttribute('stroke-dasharray', d); this.arc.style.opacity = r >= 1 ? '0' : '1'; }
  }
}
export { button };
