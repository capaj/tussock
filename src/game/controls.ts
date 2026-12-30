import { clamp } from '../core/math.ts';
import { Pad, fillSoon } from '../ui/touch.ts';
import type { Ui } from '../ui/ui.ts';
import { keyOf } from '../voicechat/taste.ts';
import type { VoiceChat } from '../voicechat/voicechat.ts';
import { Controller, plugged } from './controller.ts';
import type { Game } from './game.ts';
import { HOTBAR } from './inventory.ts';
import type { Settings, VrAction } from './settings.ts';

export const KEYS: [string, string][] = [
  ['W A S D', 'Walk'], ['Space', 'Jump, swim up, climb. On a horse: hold it, then let go to leap. On a pegasus: take off and climb'], ['Shift', 'Sneak, never step off an edge. Get out of a boat or cart, get off an animal. On a pegasus in the air: come down'], ['W twice, Ctrl or R', 'Sprint'],
  ['Left mouse', 'Dig, attack. On an animal of your own: tell it to stay, or to come along again'], ['Right mouse', 'Place, use, eat, get in, draw the bow, hold up the shield. On an animal: feed, saddle, ride, put on a rope. On a dog or a cat: stroke it'], ['Middle mouse', 'Pick the block in view'], ['1 to 9, wheel', 'Choose what to hold'],
  ['F', 'Swap your hands. What the left one holds goes on working: a torch gives light, a shield guards. In the satchel: put what is under the pointer into the left hand'],
  ['E', 'Satchel and crafting. The list beside it knows every recipe'], ['Recipes', 'With the pointer over something, in any window: R shows how it is made, U what it is good for, A keeps it at hand. Ctrl and F searches the list, Ctrl and O puts it away'],
  ['In a window', 'Shift and a click sends across. Draw with the right button held to put one into every slot you cross, with the left one to share out what you hold or to gather more of it, with Shift and the left one to send all of them across. The wheel moves them one by one'],
  ['Waystone', 'Use it once to remember it. From then on, use any of them to travel to the others. Sneak and use your own to give it another name'], ['Nether portal', 'A frame of obsidian, at least 4 wide and 5 high. Light it inside with a firesteel, then stand in it'], ['Q', 'Drop one, with Ctrl all'], ['Space twice', 'Fly (creative)'],
  ['Elytra', 'Wear them, jump, and press Space once more in the air. Look down to gain speed, up to climb. A firework rocket in your hand and the right mouse button pull you along'], ['F1', 'Hide the interface'], ['F2', 'Save a picture'], ['F3', 'Numbers'], ['F5', 'See yourself from behind, from the front'], ['T', 'Write to everybody (with others)'], ['V', 'Voice chat: turn it on, choose the microphone, make somebody louder or mute them (when playing together)'], ['C, X', 'Hold to talk, hold to whisper, once voice chat is on'], ['M, N', 'Mute yourself, turn voice chat off and on'], ['Tab', 'Who is here, how far off and how good their line is. Click somebody to go there (with others)'], ['Esc', 'Close a window, pause'],
];

export const TOUCHES: [string, string][] = [
  ['Stick', 'Walk'], ['Drag anywhere', 'Look around'], ['Tap', 'Build, use, open, get in, strike. On an animal: feed, saddle, ride, put on a rope. On your dog or cat: choose whether to stroke it, or to have it stay or follow'], ['Keep a finger down', 'Dig. With a bow: draw. With a shield: hold it up. With food: eat, or feed the animal under the finger. On a dog or a cat: stroke it. On your horse: tell it to stay'],
  ['Upper arrow', 'Jump, swim up, climb. On a horse: hold it, then let go to leap. On a pegasus: take off and climb'], ['Upper arrow twice', 'Fly (creative)'], ['Elytra', 'Wear them, jump, and press the upper arrow once more in the air. Look down to gain speed, up to climb. A tap with a firework rocket in your hand pulls you along'], ['Lower arrow', 'Sneak until the next touch. In the air and in water: down. In a boat, a cart or a saddle: get out'], ['Double arrow', 'Sprint'],
  ['Slots', 'Choose what to hold. Keep a finger on one to drop it'], ['The slot to their left', 'Your left hand. Tap it to swap hands: a torch in it gives light while the right hand digs'], ['Three dots', 'Satchel and crafting'], ['Two heads', 'Who is here. Tap somebody to go there (with others)'], ['Microphone', 'Voice chat. Once it is on, the large one on the right mutes you, or is held to talk (when playing together)'],
  ['In the satchel', 'Tap to take and put. Drag to move. Twice to send across. Keep a finger down for half, or to put one by one'],
  ['Recipes', 'The magnifier in the satchel, and in every window with slots, opens the list of all things. Tap one to see how it is made, keep a finger on it to see what it is good for'],
  ['Waystone', 'Tap it once to remember it. From then on, tap any of them to travel to the others, or to give one of your own another name'],
  ['Nether portal', 'A frame of obsidian, at least 4 wide and 5 high. Tap it inside with a firesteel in your hand, then stand in it'],
];

export const PRESSES: [string, string][] = [
  ['Left stick', 'Walk. Press it to sprint'], ['Right stick', 'Look around. Press it to pick the block in view'], ['RT', 'Dig, attack. On an animal of your own: tell it to stay, or to come along again'], ['LT', 'Place, use, eat, get in, draw the bow, hold up the shield. On an animal: feed, saddle, ride, put on a rope. On a dog or a cat: stroke it'],
  ['A', 'Jump, swim up, climb. On a horse: hold it, then let go to leap. On a pegasus: take off and climb'], ['A twice', 'Fly (creative)'], ['B', 'Sneak until you press it again. In the air and in water: down. In a boat, a cart, a saddle or a seat: get out'], ['X', 'Swap your hands. What the left one holds goes on working: a torch gives light, a shield guards'], ['Y', 'Satchel and crafting'],
  ['LB and RB', 'Choose what to hold'], ['Cross down', 'Drop one, hold it for more'], ['Cross up', 'See yourself from behind, from the front'], ['Cross right', 'Write to everybody (with others)'], ['Cross left', 'Hold it to talk, or mute yourself, once voice chat is on. That is in the menu (when playing together)'], ['View', 'Who is here. Go there with A, mute somebody with X (with others)'], ['Menu', 'Pause'],
  ['Elytra', 'Wear them, jump, and press A once more in the air. Look down to gain speed, up to climb. A firework rocket in your hand and LT pull you along'],
  ['In the satchel', 'Go from slot to slot with the cross or the left stick, and on to the next group with LT and RT. A takes and puts, X does so with half or with one, Y sends across, LB and RB turn the pages, the right stick scrolls, B closes'],
  ['Recipes', 'The list of all things lies beside the satchel, a few groups on with RT. A shows how something is made, X what it is good for, Y keeps it at hand, B goes back'],
  ['Waystone', 'Use it once to remember it. From then on, use any of them to travel to the others. Sneak and use your own to give it another name'], ['Nether portal', 'A frame of obsidian, at least 4 wide and 5 high. Light it inside with a firesteel, then stand in it'],
];

/** With a headset on. For those who play with the left hand the two change places. */
const HANDS = (mode: VrAction | null): [string, string][] => [
  ...(mode === 'buttons' ? [] : [['Mining and fighting', mode === 'swings' ? 'Swing your right hand. Your tool must touch the block or enemy. Punch with an empty fist.' : 'Choose the trigger or physical swings when you enter VR. You can switch in Settings.'] as [string, string]]),
  ['Left stick', 'Walk. Press it, or push it all the way, to sprint'], ['Right stick', 'To the side: turn. Press it to sneak, and again to stop'], ['Right trigger', (mode === 'buttons' ? 'Hold to mine, tap to attack. ' : '') + 'Tell a pet to stay or follow you'],
  ['Left trigger', 'Place, use, eat, get in, draw the bow, hold up the shield. On an animal: feed, saddle, ride, put on a rope. On a dog or a cat: stroke it'],
  ['A', 'Jump, swim up, climb. On a horse: hold it, then let go to leap. On a pegasus: take off and climb'], ['A twice', 'Fly (creative)'], ['B', 'Hold it for a ring of other things to do. Lean towards one with your hand, or push a stick there, and let go'], ['X', 'Swap your hands. In the left one a torch gives light, a shield guards'], ['Y', 'Satchel and crafting'],
  ['Grips', 'Choose what to hold'], ['Your body', 'Crouch down to sneak, hop to jump'], ['Your wrist', 'Look at the back of the left one: it shows what you carry, how you are, and the way home'],
  ['Meta button', 'Hold it to begin anew where you stand: which way is ahead, and how tall you are'], ['In a window', 'Point with the right hand. The trigger clicks and draws like the left mouse button, A like the right mouse button. Hold the left grip to send things across. The right stick scrolls, or moves what is in a slot across one by one. B closes'],
  ['Recipes', 'In the list beside the satchel the trigger shows how something is made, A what it is good for. The star keeps it at hand'],
  ['Waystone', 'Use it once to remember it. From then on, use any of them to travel to the others. Sneak and use your own to give it another name'], ['Nether portal', 'A frame of obsidian, at least 4 wide and 5 high. Light it inside with a firesteel, then stand in it'],
];
const ACROSS: Record<string, string> = { left: 'right', right: 'left', Left: 'Right', Right: 'Left', A: 'X', X: 'A', B: 'Y', Y: 'B' };
/** For those who dig with their left hand the two controllers have changed places. */
export const hands = (lefty: boolean, mode: VrAction | null = 'buttons'): [string, string][] => (lefty ? HANDS(mode).map((l) => l.map((t) => t.replace(/\b([Ll]eft|[Rr]ight|[ABXY])\b(?! mouse)/g, (w) => ACROSS[w]!)) as [string, string]) : HANDS(mode));

/** Browsers refuse the pointer for a good second after Esc (BAN), and some count: Brave 159 allows ten requests in two seconds. All in ms. */
const BAN = 1300, SPAN = 2200, MOST = 8;
/** How long the game tries before the player has to click. */
const PATIENCE = 4000;
/** Radians a second the view turns with the right stick pushed all the way, how much faster it gets when that lasts, and after how many seconds. */
const TURN = 2.7, HURRY = 0.6, LONG = 0.35;
/** So much finer it is near the middle. */
const FINE = 1.9;
/** How long a controller has to lie still before a finger or a hand on the mouse takes over, in ms. Phones are held by the edges of their screens. */
const LAID = 400;
/** What still walks while the list of people is open. */
const FEET = /^(Key[WASDR]|Space|Shift(Left|Right)|ControlLeft)$/;

/** Mouse and keyboard, fingers, and a controller. The pointer is captured while playing and free while a window is open. */
export class Controls {
  private readonly down = new Set<string>();
  private readonly canvas: HTMLCanvasElement;
  private readonly game: Game;
  private readonly ui: Ui;
  private readonly settings: Settings;
  /** Without capture, for automated runs: the mouse then steers whenever no window is open. */
  readonly free: boolean;
  private readonly voice: VoiceChat | null;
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
  /** A controller has the say. The buttons for fingers are gone for as long, and nobody needs the pointer. */
  gamepad = false;
  readonly controller = new Controller();
  /** When it was last in use, and for how long the view has been turning at full speed. */
  private stirred = -1e9;
  /** The browser has shown it to the page, so it is no news any more. */
  private known = false;
  private whirl = 0;
  private sneaks = false;
  /** Sneaking lasts for as long as the key is held, as it does on a keyboard. */
  private leads = false;
  private sprints = false;
  private ran = false;
  private dropping = 0;
  /** This click only took over. */
  private took = false;
  /** The key for talking is down on the controller. */
  private talks = false;
  /** What the keys last meant something for: the world, the list of people, or something that is open. */
  private scene: unknown = null;

  constructor(canvas: HTMLCanvasElement, game: Game, ui: Ui, settings: Settings, free: boolean, voice: VoiceChat | null = null) {
    this.canvas = canvas; this.game = game; this.ui = ui; this.settings = settings; this.free = free; this.voice = voice;
    this.pad = new Pad(game, {
      look: (dx, dy) => { if (this.ui.playing) this.look(dx * (game.use.drawing ? 0.6 : 1), dy * (game.use.drawing ? 0.6 : 1)); },
      leap: () => this.leap(performance.now()), view: () => { if (this.ui.playing) game.turnView(); }, people: () => ui.list(true), talk: () => ui.speak(), menu: () => ui.pause(), parley: () => ui.parley(), events: () => ui.helixEvents(),
      touched: () => { if (this.ui.playing) fillSoon(); },
    }, voice);
    ui.mount(this.pad.el, () => game.satchel());
    this.pad.bar(ui.bar, ui.aside);
    this.setTouch(matchMedia('(pointer: coarse)').matches);
    window.addEventListener('pointerdown', (e) => {
      const mouse = e.pointerType === 'mouse';
      if (this.gamepad && (mouse || (this.ui.playing && performance.now() - this.stirred > LAID))) { this.took = mouse && this.ui.playing; this.setGamepad(false); }
      this.setTouch(!mouse);
    }, true);
    window.addEventListener('pointermove', (e) => { if (this.gamepad && e.pointerType === 'mouse' && Math.hypot(e.movementX, e.movementY) > 2 && (this.holds || !this.ui.playing) && performance.now() - this.stirred > LAID) this.setGamepad(false); if (this.touch && e.pointerType === 'mouse' && (e.movementX || e.movementY)) this.setTouch(false); }, true);
    window.addEventListener('keydown', (e) => this.press(e));
    window.addEventListener('keyup', (e) => { this.speak(e, false); this.down.delete(e.code); if (e.code === 'Escape') { this.escapeAt = 0; this.ask(); } if (e.code === 'Tab') this.ui.tab(false); if (e.code === 'KeyW') this.dash = false; });
    window.addEventListener('blur', () => { this.voice?.letGo(); this.release(); this.escapeAt = 0; if (!this.free && !this.touch && !this.worn && (this.ui.playing || this.ui.strolling)) this.ui.pause(); });
    window.addEventListener('mousemove', (e) => this.move(e));
    window.addEventListener('mousedown', (e) => this.button(e, true));
    window.addEventListener('mouseup', (e) => this.button(e, false));
    window.addEventListener('auxclick', (e) => { if (this.speak(e, null)) e.preventDefault(); });
    window.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('wheel', (e) => this.roll(e), { passive: false });
    document.addEventListener('pointerlockchange', () => { this.changed(); this.lockKeys(); });
    // where Esc cannot be kept (Brave, Firefox) it ends full screen without ever arriving here, but it was meant for the open window
    document.addEventListener('fullscreenchange', () => {
      if (document.fullscreenElement) { if (!this.touch) this.lockKeys(); return; }
      if (this.ui.away()) this.escapeAt = performance.now();
      else if (this.touch && this.ui.playing) this.ui.pause(); // the gesture for going back
    });
    document.addEventListener('mouseleave', () => { this.edgeX = this.edgeY = 0; });
    // The browser may close the tab without sending W. Ask first if the modifier is still down.
    window.addEventListener('beforeunload', (e) => {
      const command = this.holds && (this.down.has('MetaLeft') || this.down.has('MetaRight'));
      const control = (this.ui.playing || this.ui.strolling) && (this.down.has('ControlLeft') || this.down.has('ControlRight'));
      if (command || control) e.preventDefault();
    });
  }

  /** Each full-screen keyboard lock replaces the last. Keep Escape for menus, but only take W with the pointer. */
  private lockKeys() {
    if (!document.fullscreenElement) return;
    const keys = ['Escape', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'KeyR', 'KeyN', 'KeyT'];
    if (this.holds) keys.push('KeyW');
    void (navigator as { keyboard?: { lock(keys: string[]): Promise<void> } }).keyboard?.lock?.(keys).catch(() => {});
  }

  private setTouch(on: boolean) {
    const u = this.game.use;
    if (on === this.touch && u.touch === (on && !this.gamepad)) return;
    this.touch = on;
    u.touch = on && !this.gamepad;
    document.documentElement.classList.toggle('touch', on);
    this.pad.reset();
    this.ui.resize();
    if (on) { if (this.holds) this.letGo(); if (this.ui.playing) this.wanted = true; } else if (this.ui.playing) this.capture();
  }
  /** A controller takes over, or somebody else does. */
  private setGamepad(on: boolean) {
    const u = this.game.use;
    if (on === this.gamepad) return;
    this.gamepad = u.gamepad = on;
    u.touch = this.touch && !on;
    document.documentElement.classList.toggle('gamepad', on);
    this.drop();
    this.ui.resize();
    if (on) { if (!this.ui.playing) this.controller.spend(); this.ui.goOn(); } else { this.ui.finder.leave(); if (this.ui.playing && !this.touch) this.capture(); }
  }
  /** Whoever wears a headset has neither mouse nor keyboard, and the browser thinks that nobody looks at the page. */
  private get worn() { return this.game.wearer !== null; }
  private get holds() { return document.pointerLockElement === this.canvas; }
  private get leaving() { return this.leftAt > 0 && performance.now() - this.leftAt < 1000; }
  private escaping(now: number) { return this.escapeAt > 0 && now - this.escapeAt < 1500; }
  get captured() { return this.free || this.loose || this.wanted; }

  capture() {
    document.documentElement.classList.add('playing'); // hides it at once; the interface keeps this true to what is open
    if (this.free || this.worn) return;
    this.wanted = true;
    this.refused = 0;
    this.until = performance.now() + PATIENCE;
    if (this.touch) fillSoon(); else if (!this.gamepad) this.ask();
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
    if (this.touch || this.gamepad) return;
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
    if (this.touch || this.gamepad) return;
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
  private release() { this.drop(); this.controller.spend(); }
  private drop() { this.down.clear(); this.pad.reset(); this.dash = this.sneaks = this.sprints = this.ran = false; this.rest(); }
  /** The hands stop whatever they do. */
  private rest() { const u = this.game.use; u.digHeld = u.useHeld = u.digPressed = u.usePressed = false; }

  /** Talking goes on while a window is open, but not while somebody writes. Returns whether this is one of the keys for it. */
  private speak(e: KeyboardEvent | MouseEvent, down: boolean | null): boolean {
    const v = this.voice, key = keyOf(e), what = v?.on && key ? (key === v.taste.talk ? 'talk' : key === v.taste.whisper ? 'whisper' : null) : null;
    if (!v || !what || (down && (!this.ui.inWorld || (e.target instanceof HTMLInputElement && e.target.type !== 'range')))) return false;
    if (down !== null) v.hold(what, down);
    return true;
  }
  private press(e: KeyboardEvent) {
    const c = e.code;
    if (this.holds && e.metaKey && (c === 'KeyW' || e.key === 'w' || e.key === 'W')) { e.preventDefault(); return; }
    if (this.speak(e, true)) { e.preventDefault(); return; }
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
    if (this.gamepad && !this.touch) this.setGamepad(false); // and with a key the browser hands over the pointer as well
    this.down.add(c);
    const g = this.game, p = g.player, now = performance.now();
    if (c === 'KeyW') { if (now - this.forwardAt < 260) this.dash = true; this.forwardAt = now; }
    else if (c === 'Space') this.leap(now);
    else if (c === 'KeyE' || c === 'KeyI') g.satchel();
    else if (c === 'KeyT') { e.preventDefault(); this.ui.speak(); }
    else if (c === 'KeyV') this.ui.parley();
    else if (c === 'KeyH') this.ui.helixEvents();
    else if (c === 'KeyM') this.voice?.mute();
    else if (c === 'KeyN') this.voice?.toggle();
    else if (c === 'Tab') this.ui.tab(true);
    else if (c === 'KeyF') g.swapHands();
    else if (c === 'KeyQ') g.letGo(e.ctrlKey);
    else if (c === 'Escape') this.ui.pause(); // in a window the browser frees the pointer by itself, in full screen the key arrives here
    else if (/^Digit[1-9]$/.test(c)) p.inv.selected = Number(c[5]) - 1;
  }
  /** Jumping twice quickly takes off, and lands. */
  leap(now: number) {
    const p = this.game.player;
    if (p.creative && now - this.jumpAt < 280) { p.flying = !p.flying; if (p.flying) p.body.vy = 0; this.jumpAt = 0; } else { this.jumpAt = now; this.game.input.leap = true; }
  }
  private move(e: MouseEvent) {
    if (this.touch || this.gamepad || !this.ui.playing || !this.captured || Math.abs(e.movementX) > 700 || Math.abs(e.movementY) > 700) return; // some browsers report wild jumps
    if (this.loose) { const edge = (at: number, size: number) => { const k = (at / size) * 2 - 1; return Math.sign(k) * Math.max(0, (Math.abs(k) - 0.8) * 5); }; this.edgeX = edge(e.clientX, innerWidth); this.edgeY = edge(e.clientY, innerHeight); }
    const k = 0.0022 * (this.game.use.drawing ? 0.6 : 1);
    this.look(e.movementX * k, e.movementY * k);
  }
  private look(dx: number, dy: number, k = this.settings.sensitivity) {
    const p = this.game.player;
    if (p.dead || this.game.asleep) return;
    p.yaw -= dx * k;
    p.pitch = clamp(p.pitch - dy * k * (this.settings.invert ? -1 : 1), -1.5607, 1.5607);
  }
  private button(e: MouseEvent, on: boolean) {
    if (this.speak(e, on)) { e.preventDefault(); return; } // or the browser turns back to the last page
    if (this.touch || this.worn) return; // the pad or the controllers have dealt with it
    const u = this.game.use, took = on && this.took;
    if (on) this.took = false;
    if (!on) { if (e.button === 0) u.digHeld = false; if (e.button === 2) u.useHeld = false; return; }
    if (!this.ui.playing || !this.captured) return;
    if (e.target instanceof Element && e.target !== this.canvas) return; // it closed a window and does not dig as well
    if (took) return;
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

  // ------------------------------------------------------------ the controller

  /** What it is up to. Called for every picture, even while the game rests and is drawn less often: a short press must not get lost. */
  sense(now: number) {
    if (this.game.wearer) { this.game.wearer.sense(now); return; }
    const c = this.controller, was = c.there, { ui } = this, here = this.touch ? !document.hidden : document.hasFocus();
    c.read(here ? plugged() : [], now); // it may be meant for another window
    if (!c.there) {
      if (here) this.known = false;
      this.call(false);
      if (!this.gamepad || !here) return;
      if (was) { if (ui.playing) { ui.pause(); ui.say('The controller is gone'); } this.setGamepad(false); }
      else if (now - this.stirred > 2000) this.setGamepad(false); // it went while nobody was looking
      return;
    }
    this.turnPage();
    this.call(this.gamepad && ui.playing && c.held('Left'));
    if (c.busy) this.stirred = now;
    // browsers show it once a key was pressed on it, by which time a short press is over already
    if (c.woken || !this.known) { this.known = true; window.dispatchEvent(new Event('controller')); if (!this.gamepad) this.setGamepad(true); }
    if (!this.gamepad) return;
    if (ui.playing) { ui.finder.look(null); this.play(now); } else {
      this.sneaks = this.leads = this.sprints = false;
      if (ui.strolling) this.choose(now); else this.browse(now);
    }
    this.turnPage();
  }
  /** Holds the key for talking, or mutes and unmutes where none has to be held. */
  private call(on: boolean) {
    const { voice: v } = this;
    if (on === this.talks) return;
    this.talks = on;
    if (!v?.on) { if (on && v && !v.no) this.ui.say('Voice chat is off. Turn it on in the menu'); } else if (v.push) v.hold('talk', on); else if (on) v.mute();
  }
  /** Something opens or closes: whatever is still down was meant for what was there before. */
  private turnPage() {
    const { ui } = this, scene = ui.playing || (ui.strolling ? 'people' : ui.surface);
    if (scene !== this.scene) { this.scene = scene; this.controller.spend(); }
  }
  /** Out in the world. */
  private play(now: number) {
    const c = this.controller, g = this.game, u = g.use, p = g.player, { inv } = p;
    if (c.hit('Menu')) { this.ui.pause(); return; }
    if (c.hit('Y')) { g.satchel(); return; }
    if (c.hit('View')) { this.ui.list(true); return; }
    if (c.hit('Right')) { this.ui.speak(); return; }
    if (c.hit('Up')) g.turnView();
    if (c.hit('X')) g.swapHands();
    if (c.hit('RS')) u.pick();
    if (c.hit('A')) this.leap(now);
    if (c.again('LB', now)) inv.selected = (inv.selected + HOTBAR - 1) % HOTBAR;
    if (c.again('RB', now)) inv.selected = (inv.selected + 1) % HOTBAR;
    if (c.hit('Down')) { g.letGo(false); this.dropping = now + 550; } else if (c.held('Down') && now > this.dropping) { g.letGo(false); this.dropping = now + 260; }
    if (c.hit('RT')) u.digPressed = true;
    if (c.hit('LT')) u.usePressed = true;
    u.digHeld = c.held('RT');
    u.useHeld = c.held('LT');
    if (c.hit('LS')) { this.sprints = !this.sprints; this.ran = false; }
    if (c.left.y > 0.3) this.ran ||= this.sprints; else if (this.ran) this.sprints = this.ran = false;
    // on foot it stays down until the next press; everywhere else it leads down, or out, for as long as it is held
    // (and still until it is let go, once that has brought them to their feet)
    if (this.leads || p.flying || p.ride || p.seat || (p.body.wet > 0.4 && !p.body.onGround)) this.sneaks = this.leads = c.held('B'); else if (c.hit('B')) this.sneaks = !this.sneaks;
  }
  /** With the list of people open. The left stick goes on walking. */
  private choose(now: number) {
    const c = this.controller, { ui } = this;
    if (c.hit('B') || c.hit('View') || c.hit('Menu')) ui.back();
    else if (c.hit('A')) ui.pick('Enter');
    else if (c.hit('X')) ui.pick('KeyX');
    else if (c.again('Up', now)) ui.pick('ArrowUp');
    else if (c.again('Down', now)) ui.pick('ArrowDown');
    else if (c.again('Left', now)) ui.pick('ArrowLeft');
    else if (c.again('Right', now)) ui.pick('ArrowRight');
  }
  /** Through windows and menus. */
  private browse(now: number) {
    const c = this.controller, { finder, surface } = this.ui;
    finder.look(surface);
    if (!surface) return;
    if (c.again('Up', now) || c.again('north', now)) finder.step(0, -1);
    else if (c.again('Down', now) || c.again('south', now)) finder.step(0, 1);
    else if (c.again('Left', now) || c.again('west', now)) finder.step(-1, 0);
    else if (c.again('Right', now) || c.again('east', now)) finder.step(1, 0);
    else if (c.hit('A')) finder.act('all');
    else if (c.hit('X')) finder.act('half');
    else if (c.hit('Y')) finder.act('send');
    else if (c.hit('LB')) finder.tab(-1);
    else if (c.hit('RB')) finder.tab(1);
    else if (c.again('LT', now, 220)) finder.leap(-1);
    else if (c.again('RT', now, 220)) finder.leap(1);
    else if (c.hit('B') || c.hit('Menu')) { if (!finder.rest()) this.ui.back(); }
  }
  /** What the sticks do for as long as they are pushed. */
  private lean(dt: number) {
    const { left, right } = this.controller, i = this.game.input, { ui } = this, far = Math.hypot(right.x, right.y);
    if (ui.playing || ui.strolling) {
      i.forward = clamp(i.forward + left.y, -1, 1);
      i.strafe = clamp(i.strafe + left.x, -1, 1);
    }
    if (ui.playing) {
      i.jump ||= this.controller.held('A');
      i.sneak ||= this.sneaks;
      i.sprint ||= this.sprints;
      this.whirl = far > 0.95 ? this.whirl + dt : 0;
      const k = far ** (FINE - 1) * TURN * dt * (this.game.use.drawing ? 0.6 : 1), fast = 1 + HURRY * clamp((this.whirl - LONG) / 0.4, 0, 1);
      if (far) this.look(right.x * k * fast, -right.y * k * 0.7, this.settings.stick);
    } else if (ui.surface) {
      if (right.y) ui.finder.scroll(-right.y * innerHeight * 1.6 * dt);
      ui.finder.turn(right.x, dt);
    }
  }

  /** Reads the keys into the player's intentions; called every frame. */
  poll() {
    const d = this.down, i = this.game.input, { playing, strolling } = this.ui, on = playing || strolling, k = (...c: string[]) => on && c.some((x) => d.has(x)), now = performance.now(), dt = Math.min(0.1, (now - this.polled) / 1000);
    this.polled = now;
    if (this.game.wearer) { i.forward = i.strafe = 0; i.jump = i.sneak = i.sprint = false; i.hop = this.settings.hop; this.game.wearer.lead(i, dt, now); return; }
    this.reach(now);
    if (this.loose && playing && (this.edgeX || this.edgeY)) this.look(this.edgeX * dt * 2.6, this.edgeY * dt * 1.3);
    i.forward = Number(k('KeyW', 'ArrowUp')) - Number(k('KeyS', 'ArrowDown'));
    i.strafe = Number(k('KeyD', 'ArrowRight')) - Number(k('KeyA', 'ArrowLeft'));
    i.jump = k('Space');
    i.sneak = k('ShiftLeft', 'ShiftRight');
    i.sprint = this.dash || k('ControlLeft', 'KeyR');
    i.hop = this.touch && this.settings.hop;
    if (this.gamepad) { this.lean(dt); return; }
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
