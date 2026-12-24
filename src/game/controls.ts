import { clamp } from '../core/math.ts';
import { Pad, fillSoon } from '../ui/touch.ts';
import type { Ui } from '../ui/ui.ts';
import type { Game } from './game.ts';
import { HOTBAR } from './inventory.ts';
import type { Settings } from './settings.ts';

export const KEYS: [string, string][] = [
  ['W A S D', 'Walk'], ['Space', 'Jump, swim up, climb. On a horse: hold it, then let go to leap. On a pegasus: take off and climb'], ['Shift', 'Sneak, never step off an edge. Get out of a boat or cart, get off an animal. On a pegasus in the air: come down'], ['W twice, Ctrl or R', 'Sprint'],
  ['Left mouse', 'Dig, attack. On an animal of your own: tell it to stay, or to come along again'], ['Right mouse', 'Place, use, eat, get in, draw the bow, hold up the shield. On an animal: feed, saddle, ride, put on a rope. On a dog or a cat: stroke it'], ['Middle mouse', 'Pick the block in view'], ['1 to 9, wheel', 'Choose what to hold'],
  ['F', 'Swap your hands. What the left one holds goes on working: a torch gives light, a shield guards. In the satchel: put what is under the pointer into the left hand'],
  ['E', 'Satchel and crafting'], ['Q', 'Drop one, with Ctrl all'], ['Space twice', 'Fly (creative)'],
  ['Elytra', 'Wear them, jump, and press Space once more in the air. Look down to gain speed, up to climb. A firework rocket in your hand and the right mouse button pull you along'], ['F1', 'Hide the interface'], ['F2', 'Save a picture'], ['F3', 'Numbers'], ['F5', 'See yourself from behind, from the front'], ['T', 'Talk (with others)'], ['Tab', 'Who is here, how far off and how good their line is. Click somebody to go there (with others)'], ['Esc', 'Close a window, pause'],
];

export const TOUCHES: [string, string][] = [
  ['Stick', 'Walk'], ['Drag anywhere', 'Look around'], ['Tap', 'Build, use, open, get in, strike. On an animal: feed, saddle, ride, put on a rope. On your dog or cat: choose whether to stroke it, or to have it stay or follow'], ['Keep a finger down', 'Dig. With a bow: draw. With a shield: hold it up. With food: eat, or feed the animal under the finger. On a dog or a cat: stroke it. On your horse: tell it to stay'],
  ['Upper arrow', 'Jump, swim up, climb. On a horse: hold it, then let go to leap. On a pegasus: take off and climb'], ['Upper arrow twice', 'Fly (creative)'], ['Elytra', 'Wear them, jump, and press the upper arrow once more in the air. Look down to gain speed, up to climb. A tap with a firework rocket in your hand pulls you along'], ['Lower arrow', 'Sneak until the next touch. In the air and in water: down. In a boat, a cart or a saddle: get out'], ['Double arrow', 'Sprint'],
  ['Slots', 'Choose what to hold. Keep a finger on one to drop it'], ['The slot to their left', 'Your left hand. Tap it to swap hands: a torch in it gives light while the right hand digs'], ['Three dots', 'Satchel and crafting'], ['Two heads', 'Who is here. Tap somebody to go there (with others)'],
  ['In the satchel', 'Tap to take and put. Drag to move. Twice to send across. Keep a finger down for half, or to put one by one'],
];

/** Browsers refuse the pointer for a good second after Esc (BAN), and some count: Brave 159 allows ten requests in two seconds. All in ms. */
const BAN = 1300, SPAN = 2200, MOST = 8;
/** How long the game tries before the player has to click. */
const PATIENCE = 4000;
/** What still walks while the list of people is open. */
const FEET = /^(Key[WASDR]|Space|Shift(Left|Right)|ControlLeft)$/;

/** Mouse and keyboard. The pointer is captured while playing and free while a window is open. */
export class Controls {
  private readonly down = new Set<string>();
  private readonly canvas: HTMLCanvasElement;
  private readonly game: Game;
  private readonly ui: Ui;
  private readonly settings: Settings;
  /** Without capture, for automated runs: the mouse then steers whenever no window is open. */
  readonly free: boolean;
  /** Some embedded views never hand over the pointer. It then steers uncaptured, and resting it at the edge keeps turning. Every click tries again. */
  private loose = false;
  /** The pointer belongs to the game now, whether the browser has handed it over yet or not. The mouse steers from the first moment. */
  private wanted = false;
  private until = 0;
  private asking = false;
  private readonly asked: number[] = [];
  private turn = 0;
  /** Refusals for which there is no excuse. */
  private refused = 0;
  /** The browser took the pointer away, which starts its second of refusing. */
  private takenAt = -1e9;
  /** When the game itself gave the pointer back, 0 once the browser has confirmed it. Nothing is asked for in between. */
  private leftAt = 0;
  /** Whether the browser wants to see a click or a key first. Not after the game gave the pointer back by itself. */
  private gesture = true;
  /** Raw mouse, where the system offers it. */
  private raw = true;
  /** When Esc last went down, 0 once it is up. Asking earlier is in vain: the rest of the same key press would free the pointer again. */
  private escapeAt = 0;
  private edgeX = 0;
  private edgeY = 0;
  private polled = 0;
  private forwardAt = 0;
  private jumpAt = 0;
  private dash = false;
  private wheel = 0;
  onPicture: () => void = () => {};
  /** Fingers instead of a mouse. Whatever was used last decides, so a tablet with a mouse can do both. */
  touch = false;
  readonly pad: Pad;

  constructor(canvas: HTMLCanvasElement, game: Game, ui: Ui, settings: Settings, free: boolean) {
    this.canvas = canvas; this.game = game; this.ui = ui; this.settings = settings; this.free = free;
    this.pad = new Pad(game, {
      look: (dx, dy) => { if (this.ui.playing) this.look(dx * (game.use.drawing ? 0.6 : 1), dy * (game.use.drawing ? 0.6 : 1)); },
      leap: () => this.leap(performance.now()), view: () => { if (this.ui.playing) game.turnView(); }, people: () => ui.list(true), talk: () => ui.speak(), menu: () => ui.pause(),
      touched: () => { if (this.ui.playing) fillSoon(); },
    });
    ui.mount(this.pad.el, () => game.satchel());
    this.pad.bar(ui.bar, ui.aside);
    this.setTouch(matchMedia('(pointer: coarse)').matches);
    window.addEventListener('pointerdown', (e) => this.setTouch(e.pointerType !== 'mouse'), true);
    window.addEventListener('pointermove', (e) => { if (this.touch && e.pointerType === 'mouse' && (e.movementX || e.movementY)) this.setTouch(false); }, true);
    window.addEventListener('keydown', (e) => this.press(e));
    window.addEventListener('keyup', (e) => { this.down.delete(e.code); if (e.code === 'Escape') { this.escapeAt = 0; this.ask(); } if (e.code === 'Tab') this.ui.tab(false); if (e.code === 'KeyW') this.dash = false; });
    window.addEventListener('blur', () => { this.release(); this.escapeAt = 0; if (!this.free && !this.touch && (this.ui.playing || this.ui.strolling)) this.ui.pause(); });
    window.addEventListener('mousemove', (e) => this.move(e));
    window.addEventListener('mousedown', (e) => this.button(e, true));
    window.addEventListener('mouseup', (e) => this.button(e, false));
    window.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('wheel', (e) => this.roll(e), { passive: false });
    document.addEventListener('pointerlockchange', () => this.changed());
    // where Esc cannot be kept (Brave, Firefox) it ends full screen without ever arriving here, but it was meant for the open window
    document.addEventListener('fullscreenchange', () => {
      if (document.fullscreenElement) return;
      if (this.ui.away()) this.escapeAt = performance.now();
      else if (this.touch && this.ui.playing) this.ui.pause(); // the gesture for going back
    });
    document.addEventListener('mouseleave', () => { this.edgeX = this.edgeY = 0; });
    // Ctrl+W closes the tab and cannot be intercepted; at least ask first
    window.addEventListener('beforeunload', (e) => { if ((this.ui.playing || this.ui.strolling) && (this.down.has('ControlLeft') || this.down.has('ControlRight'))) e.preventDefault(); });
  }

  private setTouch(on: boolean) {
    const u = this.game.use;
    if (on === this.touch && u.touch === on) return;
    this.touch = u.touch = on;
    document.documentElement.classList.toggle('touch', on);
    this.pad.reset();
    this.ui.resize();
    if (on) { if (this.holds) this.letGo(); if (this.ui.playing) this.wanted = true; } else if (this.ui.playing) this.capture();
  }
  private get holds() { return document.pointerLockElement === this.canvas; }
  private get leaving() { return this.leftAt > 0 && performance.now() - this.leftAt < 1000; }
  private escaping(now: number) { return this.escapeAt > 0 && now - this.escapeAt < 1500; }
  get captured() { return this.free || this.loose || this.wanted; }

  capture() {
    document.documentElement.classList.add('playing'); // hides it at once; the interface keeps this true to what is open
    if (this.free) return;
    this.wanted = true;
    this.refused = 0;
    this.until = performance.now() + PATIENCE;
    if (this.touch) fillSoon(); else this.ask();
  }
  /** Gives the pointer back, because something opens. If the player may walk on meanwhile, the keys that are down stay down. */
  letGo(walking = false) {
    if (walking && !this.touch) this.rest(); else this.release();
    document.documentElement.classList.remove('playing');
    this.wanted = this.asking = false;
    this.turn++;
    if (this.holds && !this.leaving) { this.leftAt = performance.now(); document.exitPointerLock(); }
  }
  private ask() {
    const now = performance.now();
    if (this.touch) return;
    if (!this.canvas.requestPointerLock) { this.loose = true; return; }
    if (!this.wanted || this.asking || this.holds || this.leaving || this.escaping(now)) return;
    // only when it can work: every vain request counts against the game
    if (now - this.takenAt < BAN || (this.gesture && navigator.userActivation?.isActive === false)) return;
    while (this.asked.length && now - this.asked[0]! > SPAN) this.asked.shift();
    if (this.asked.length >= MOST) return;
    this.asked.push(now);
    this.asking = this.gesture = true;
    const turn = ++this.turn, over = () => { if (turn === this.turn) this.asking = false; };
    const no = (e: unknown) => {
      if (turn !== this.turn) return;
      this.asking = false;
      if (this.raw && (e as DOMException).name === 'NotSupportedError') { this.raw = false; this.ask(); return; }
      // without focus every browser refuses, and rightly so
      if (navigator.userActivation?.isActive && document.hasFocus() && performance.now() - this.takenAt > BAN + 500 && !/too many/i.test((e as DOMException).message)) this.refused++;
    };
    try {
      const p = this.canvas.requestPointerLock(this.raw ? { unadjustedMovement: true } : undefined) as unknown as Promise<void> | undefined;
      if (p?.then) p.then(over, no); else over();
    } catch { this.raw = false; over(); }
  }
  /** Every frame. In play either the game has the pointer, or it is after it, or the player is told what is missing. */
  private reach(now: number) {
    if (this.free || this.leaving) return;
    if (!this.ui.playing) { if (this.holds) this.letGo(this.ui.strolling); return; } // a window needs the pointer
    if (this.holds) return;
    if (!this.wanted) this.capture();
    if (this.touch) return;
    if (this.loose) return;
    if (this.escaping(now)) { this.until = now + PATIENCE; return; }
    if (this.refused >= 4) { this.loose = true; this.ui.say('The pointer stays free here. Rest it at the edge to keep turning'); }
    else if (now > this.until) { this.letGo(); this.ui.waitForClick(); }
    else if (now - (this.asked.at(-1) ?? -1e9) > 250) this.ask();
  }
  private changed() {
    if (this.holds) {
      this.asking = false;
      if (this.wanted) { this.loose = false; this.refused = 0; } else this.letGo(this.ui.strolling); // a window opened before the answer came
      return;
    }
    const { leaving } = this;
    this.leftAt = 0;
    this.gesture = !leaving;
    if (leaving) { this.ask(); return; } // closed and opened again within a blink
    this.takenAt = performance.now();
    this.release();
    if (this.ui.playing) this.ui.pause();
  }
  private release() { this.down.clear(); this.pad.reset(); this.dash = false; this.rest(); }
  /** The hands stop whatever they do. */
  private rest() { const u = this.game.use; u.digHeld = u.useHeld = u.digPressed = u.usePressed = false; }

  private press(e: KeyboardEvent) {
    const c = e.code;
    if (c === 'Escape') this.escapeAt = performance.now();
    if (c === 'F1' || c === 'F2' || c === 'F3') { e.preventDefault(); if (e.repeat) return; if (c === 'F1') this.ui.bare = !this.ui.bare; else if (c === 'F2') this.onPicture(); else this.ui.numbers = !this.ui.numbers; return; }
    // while a world is open this key must not reload the page
    if (c === 'F5' && this.ui.inWorld && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); if (this.ui.playing && !e.repeat) this.game.turnView(); return; }
    if (c === 'Tab' && (e.altKey || e.ctrlKey || e.metaKey)) return; // on the way to another window
    if (this.ui.key(e)) return;
    if (this.ui.strolling) { if (FEET.test(c)) { e.preventDefault(); if (!e.repeat) this.down.add(c); } return; }
    if (!this.ui.playing || !this.captured) return;
    if (c.startsWith('Alt') || c === 'Space' || c === 'Tab' || e.ctrlKey || c.startsWith('Arrow') || c === 'Slash' || c === 'Quote') e.preventDefault();
    if (e.repeat) return;
    this.down.add(c);
    const g = this.game, p = g.player, now = performance.now();
    if (c === 'KeyW') { if (now - this.forwardAt < 260) this.dash = true; this.forwardAt = now; }
    else if (c === 'Space') this.leap(now);
    else if (c === 'KeyE' || c === 'KeyI') g.satchel();
    else if (c === 'KeyT') { e.preventDefault(); this.ui.speak(); }
    else if (c === 'Tab') this.ui.tab(true);
    else if (c === 'KeyF') g.swapHands();
    else if (c === 'KeyQ') g.letGo(e.ctrlKey);
    else if (c === 'Escape') this.ui.pause(); // in a window the browser frees the pointer by itself, in full screen the key arrives here
    else if (/^Digit[1-9]$/.test(c)) p.inv.selected = Number(c[5]) - 1;
  }
  /** Jumping twice quickly takes off, and lands. */
  private leap(now: number) {
    const p = this.game.player;
    if (p.creative && now - this.jumpAt < 280) { p.flying = !p.flying; if (p.flying) p.body.vy = 0; this.jumpAt = 0; } else { this.jumpAt = now; this.game.input.leap = true; }
  }
  private move(e: MouseEvent) {
    if (this.touch || !this.ui.playing || !this.captured || Math.abs(e.movementX) > 700 || Math.abs(e.movementY) > 700) return; // some browsers report wild jumps
    if (this.loose) { const edge = (at: number, size: number) => { const k = (at / size) * 2 - 1; return Math.sign(k) * Math.max(0, (Math.abs(k) - 0.8) * 5); }; this.edgeX = edge(e.clientX, innerWidth); this.edgeY = edge(e.clientY, innerHeight); }
    const k = 0.0022 * (this.game.use.drawing ? 0.6 : 1);
    this.look(e.movementX * k, e.movementY * k);
  }
  private look(dx: number, dy: number) {
    const p = this.game.player, k = this.settings.sensitivity;
    if (p.dead || this.game.asleep) return;
    p.yaw -= dx * k;
    p.pitch = clamp(p.pitch - dy * k * (this.settings.invert ? -1 : 1), -1.5607, 1.5607);
  }
  private button(e: MouseEvent, on: boolean) {
    if (this.touch) return; // the pad has dealt with it
    const u = this.game.use;
    if (!on) { if (e.button === 0) u.digHeld = false; if (e.button === 2) u.useHeld = false; return; }
    if (!this.ui.playing || !this.captured) return;
    if (e.target instanceof Element && e.target !== this.canvas) return; // it closed a window and does not dig as well
    if (this.loose) this.ask();
    if (e.button === 0) { u.digHeld = true; u.digPressed = true; } else if (e.button === 2) { u.useHeld = true; u.usePressed = true; } else if (e.button === 1) { e.preventDefault(); u.pick(); }
  }
  private roll(e: WheelEvent) {
    if (!this.ui.playing) return;
    e.preventDefault();
    this.wheel += e.deltaMode ? e.deltaY * 40 : e.deltaY;
    const inv = this.game.player.inv;
    while (Math.abs(this.wheel) >= 50) { const s = Math.sign(this.wheel); inv.selected = (inv.selected + s + HOTBAR) % HOTBAR; this.wheel -= s * 100; if (Math.sign(this.wheel) !== s) this.wheel = 0; }
  }

  /** Reads the keys into the player's intentions; called every frame. */
  poll() {
    const d = this.down, i = this.game.input, { playing, strolling } = this.ui, on = playing || strolling, k = (...c: string[]) => on && c.some((x) => d.has(x)), now = performance.now(), dt = Math.min(0.1, (now - this.polled) / 1000);
    this.polled = now;
    this.reach(now);
    if (this.loose && playing && (this.edgeX || this.edgeY)) this.look(this.edgeX * dt * 2.6, this.edgeY * dt * 1.3);
    i.forward = Number(k('KeyW', 'ArrowUp')) - Number(k('KeyS', 'ArrowDown'));
    i.strafe = Number(k('KeyD', 'ArrowRight')) - Number(k('KeyA', 'ArrowLeft'));
    i.jump = k('Space');
    i.sneak = k('ShiftLeft', 'ShiftRight');
    i.sprint = this.dash || k('ControlLeft', 'KeyR');
    i.hop = this.touch && this.settings.hop;
    if (!this.touch || !playing) return;
    const t = this.pad;
    t.update(now);
    i.forward = clamp(i.forward + t.y, -1, 1);
    i.strafe = clamp(i.strafe + t.x, -1, 1);
    i.jump ||= t.jump;
    i.sneak ||= t.sneak;
    i.sprint ||= t.sprint;
  }
}
