import type { Sound } from '../audio/audio.ts';
import { between } from '../game/physics.ts';
import { lineTo } from '../net/join.ts';
import type { Link } from '../net/link.ts';
import { MOST_PEOPLE } from '../net/wire.ts';
import type { World } from '../world/world.ts';
import ears from './ears.ts?worker&url';
import { arrived } from './files.ts';
import { Microphone } from './microphone.ts';
import type { FromWorker, How, ToEars, ToWorker } from './orders.ts';
import { carries } from './packet.ts';
import { loadTaste, nameOf, setWays, storeTaste, waysOf, type Ways } from './taste.ts';
import thread from './worker.ts?worker&url';

/** Whoever has just spoken will soon speak again: for so long their way to the loudspeakers stays open, in ms. */
const LINGER = 10000;
/** How often it is looked up what stands between the player and somebody who speaks, in ms. */
const LOOKS = 200;
/** How long the server may take to send a word, and the longest pause between two tries to get a line, in ms. */
const LATE = 9000, PAUSE = 15000;

/** Somebody else who has voice chat on: which of the ears they speak into, and what lies on the way from there to the player's. */
interface Seat { n: number; how: How; low: boolean; spoke: number; on: boolean; looked: number; wall: number; gain: GainNode; dull: BiquadFilterNode; at: PannerNode }

/** Why nobody can talk here, in a sentence. Null = they can. `host`: the address of the server. */
function obstacle(voices: number[] | null, host: string): string | null {
  if (!isSecureContext) return `Browsers only hand out the microphone to pages with https, and this one came without. ${host === location.host ? `Open https://${host} instead. Your browser will warn you, because it does not know this server: choose Advanced, and go on` : 'Voice chat works on the public servers'}`;
  if (!voices) return 'Whoever runs this server has switched voice chat off';
  if (typeof AudioWorkletNode === 'undefined' || typeof WebAssembly === 'undefined' || !navigator.mediaDevices) return 'This browser is too old for voice chat';
  return null;
}

/**
 * Talking to whoever is near. Off until the player turns it on: until then nothing is loaded and nobody is asked for a microphone.
 * The voices have a line and a thread of their own, see worker.ts. From there they come out at the ears of the game, and this puts them where people stand.
 */
export class VoiceChat {
  readonly taste = loadTaste();
  /** Why it is not possible, as a sentence. */
  no: string | null;
  /** The player has it on, and there is a line to the server. */
  on = false;
  open = false;
  /** What is the matter with the microphone, null = nothing. */
  ill: string | null = null;
  /** The browser is asking whether the game may listen. */
  asks = false;
  /** Without a key: nobody hears the player. */
  muted = true;
  /** What they say is on its way to others right now. */
  live: How = 0;
  /** How loud the microphone is, in dB, while `watch` is on. */
  level = -90;
  /** Whispers without a key for it, for those who have none. */
  low = false;
  /** Somebody wears a headset. All keys in their hands are needed for other things. */
  worn = false;
  /** The browser hands out the microphone without asking the player. */
  private free = false;
  private others = new Set<number>();
  private readonly seats = new Map<number, Seat>();
  private readonly held = new Set<string>();
  private how: How = 0;
  private dead = false;
  /** Whether a key has to be held, as the worker knows it. */
  private pushed = false;
  private worker: Worker | null = null;
  /** What the worker is told as soon as it is there. */
  private readonly orders: [ToWorker, Transferable[]][] = [];
  /** Each time it is turned on. */
  private turn = 0;
  private ears: AudioWorkletNode | null = null;
  private mic: Microphone | null = null;
  private timer = 0;
  private tries = 0;
  /** It was on before, and goes on again as soon as there is any sound. `back`: the page came back by itself. */
  private waits: { back: boolean } | null = null;
  private readonly link: Link;
  private readonly host: string;
  private readonly sound: Sound;
  private readonly world: World;
  private readonly say: (text: string) => void;

  /** `host`: the address of the server. */
  constructor(link: Link, host: string, sound: Sound, world: World, say: (text: string) => void) {
    this.link = link; this.host = host; this.sound = sound; this.world = world; this.say = say;
    this.no = obstacle(link.welcome.voices, host);
    this.crowd(link.welcome.voices);
    link.onVoice = (word) => { if (this.on && word) this.tell({ line: lineTo(host, 'voice'), word }); };
    link.onVoices = (who) => { this.no = obstacle(who, host); if (this.no && this.on) { this.stop(); say(this.no); } this.crowd(who); };
  }

  // ------------------------------------------------------------ on and off

  /** The world is on screen. Whoever had it on the last time has it on again, unless the browser would ask for the microphone once more. Returns what there is to say. */
  async arrive(back: boolean): Promise<'news' | 'again' | null> {
    const { taste: t } = this;
    if (this.no) return null;
    try { const p = await navigator.permissions.query({ name: 'microphone' as PermissionName }), look = () => { this.free = p.state === 'granted'; }; look(); p.onchange = look; } catch { /* not every browser tells */ }
    if (this.on || this.no) return null;
    if (!t.on) { if (t.told) return null; t.told = true; storeTaste(t); return 'news'; }
    if (this.free) this.waits = { back };
    return this.free ? null : 'again';
  }
  /** The browser would have to ask, and a headset can only show the question by leaving the world. Whoever wears one is not thrown out like that. */
  get barred() { return this.worn && !this.free; }

  /** Turns it on. Only a click or a key makes a browser hand out the microphone. */
  start(back = false) {
    if (this.no || this.on || this.barred) return;
    const { sound, taste: t } = this;
    this.waits = null;
    sound.resume();
    const way = sound.mouths;
    if (!way) { this.say('There is no sound here, and so no voices either'); return; }
    this.on = t.on = t.told = true;
    storeTaste(t);
    this.muted = !(back && t.open);
    this.tries = 0;
    const turn = ++this.turn, mine = () => this.on && this.turn === turn, fail = (e: unknown) => { console.error('voice chat:', e); if (mine()) this.fail(); };
    this.how = -1 as How;
    this.gate(); this.press();
    void this.listen();
    Promise.all([arrived(thread), arrived(ears).then(() => way.ctx.audioWorklet.addModule(ears))]).then(() => {
      if (!mine()) return;
      const worker = (this.worker = new Worker(thread, { type: 'module' }));
      worker.onmessage = ({ data }: MessageEvent<FromWorker>) => { if (this.worker === worker) this.hear(data); };
      worker.onerror = (e) => fail(e.message);
      for (const [m, move] of this.orders.splice(0)) worker.postMessage(m, move);
      const node = (this.ears = new AudioWorkletNode(way.ctx, 'ears', { numberOfInputs: 0, numberOfOutputs: MOST_PEOPLE, outputChannelCount: Array<number>(MOST_PEOPLE).fill(1) })), { port1, port2 } = new MessageChannel();
      node.port.postMessage({ port: port2 } satisfies ToEars, [port2]);
      this.tell({ ears: port1 }, port1);
      this.sit();
      this.dial();
    }).catch(fail);
  }
  private fail() { this.stop(); this.say('Voice chat could not be loaded. Load the page again and give it another try'); }

  /** Puts an end to it and lets go of the microphone. `wish`: the player wants it that way, and it stays off the next time as well. */
  stop(wish = false) {
    const { worker } = this;
    this.waits = null;
    if (wish) { this.taste.on = false; storeTaste(this.taste); }
    if (!this.on) return;
    clearTimeout(this.timer);
    if (worker) { this.tell({ line: null, word: '' }); setTimeout(() => worker.terminate(), 300); } // hangs up properly
    this.worker = null;
    this.orders.length = 0;
    this.mic?.close(); this.mic = null;
    for (const s of this.seats.values()) this.leave(s);
    this.seats.clear(); this.held.clear();
    this.ears?.disconnect(); this.ears = null;
    this.on = this.open = this.asks = false;
    this.live = 0; this.ill = null;
  }
  toggle() { if (this.on) { this.stop(true); this.say('Voice chat is off'); } else if (this.no) this.say(this.no); else { this.start(); if (this.on) this.say(`Voice chat is on. ${this.advice}`); } }
  /** There are fingers or a controller, and no keys to choose from. */
  get keyless() { const { classList: c } = document.documentElement; return this.worn || c.contains('touch') || c.contains('gamepad'); }
  /** What there is to hold for whoever is only heard while they do. */
  get handle() { const { classList: c } = document.documentElement; return c.contains('gamepad') ? 'the cross to the left' : c.contains('touch') ? 'the microphone on the right' : nameOf(this.taste.talk); }
  /** How one is heard. */
  get advice() { return this.push ? `Hold ${this.handle} to talk` : this.muted ? 'You are still muted' : 'Just talk'; }

  // ------------------------------------------------------------ the microphone

  /** Opens the microphone, or another one. */
  async listen(id = this.taste.mic) {
    if (!this.on) return;
    if (id !== this.taste.mic) { this.taste.mic = id; storeTaste(this.taste); }
    this.mic?.close();
    const mic = (this.mic = new Microphone()), { port1, port2 } = new MessageChannel(), mine = () => this.mic === mic;
    this.asks = true; this.ill = null;
    this.tell({ mouth: port1 }, port1);
    try { await mic.open(id, port2, () => { this.free = true; if (mine()) this.asks = false; }, () => { if (mine()) void this.listen(''); }); } catch (e) { if (mine()) { this.ill = (e as Error).message; this.live = 0; this.say(`${this.ill}. You can still hear the others`); } }
    if (mine()) this.asks = false;
  }
  /** After somebody called, or whatever else puts it to sleep. */
  wake() { this.mic?.wake(); }
  /** Whether a key has to be held. On a screen for fingers and in a headset there is none to spare. */
  get push() { return !this.worn && (this.taste.push ?? !document.documentElement.classList.contains('touch')); }
  change(c: Partial<Pick<VoiceChat['taste'], 'push' | 'level' | 'talk' | 'whisper'>>) { Object.assign(this.taste, c); storeTaste(this.taste); this.held.clear(); this.gate(); this.press(); }
  /** M: from here on nobody hears the player, or everybody does again. */
  mute(on = !this.muted) {
    if (!this.on) return;
    if (this.push) { this.say(`You are only heard while you hold ${this.handle}`); return; }
    this.muted = on;
    this.taste.open = !on;
    storeTaste(this.taste);
    this.gate();
  }
  whisper(on: boolean) { this.low = on; this.press(); }
  /** Somebody looks at how loud the microphone is. */
  watch(on: boolean) { this.level = -90; this.tell({ meter: on }); }
  private gate() { this.pushed = this.push; this.tell({ push: this.pushed, level: this.taste.level, muted: this.dead || (!this.pushed && this.muted) }); }
  /** One of the keys for talking goes down or up. */
  hold(what: 'talk' | 'whisper', down: boolean) { if (down === this.held.has(what)) return; if (down) this.held.add(what); else this.held.delete(what); this.press(); }
  letGo() { this.held.clear(); this.press(); }
  private press() {
    const low = (this.low && this.keyless) || this.held.has('whisper'), how: How = this.push && !this.held.size ? 0 : low ? 2 : 1;
    if (how !== this.how) this.tell({ hold: (this.how = how) });
  }

  // ------------------------------------------------------------ the line

  private tell(m: ToWorker, ...move: Transferable[]) { if (this.worker) this.worker.postMessage(m, move); else if (this.on) this.orders.push([m, move]); }
  /** Asks the server for the word that opens a line. */
  private dial() { clearTimeout(this.timer); this.link.send(['voice']); this.timer = window.setTimeout(() => this.lost(), LATE); }
  private lost() { this.open = false; clearTimeout(this.timer); this.timer = window.setTimeout(() => this.dial(), Math.min(PAUSE, 500 * 2 ** this.tries++)); }
  private hear(m: FromWorker) {
    if ('line' in m) { if (m.line) { this.open = true; this.tries = 0; clearTimeout(this.timer); } else this.lost(); }
    else if ('live' in m) this.live = m.live;
    else if ('level' in m) this.level = m.level;
    else if ('who' in m) { const s = this.seats.get(m.who); if (s) { s.how = m.how; if (m.how) s.low = m.how === 2; s.spoke = performance.now(); this.place(m.who, s); } }
    else if ('failed' in m) { console.error('voice chat:', m.failed); this.fail(); }
  }

  // ------------------------------------------------------------ the others

  /** Whether they have voice chat on, whether they speak right now, and how the player wants to hear them. */
  has(id: number) { return this.others.has(id); }
  speaks(id: number): How { return this.seats.get(id)?.how ?? 0; }
  private key(id: number) { return `${this.host}/${this.link.peers.names.get(id) ?? ''}`; }
  ways(id: number) { return waysOf(this.taste, this.key(id)); }
  setWays(id: number, change: Partial<Ways>) { setWays(this.taste, this.key(id), change); storeTaste(this.taste); if ('mute' in change) this.hush(); }
  /** Whoever the player does not want to hear is not even sent to them. */
  private hush() { this.tell({ hush: [...this.others].filter((id) => this.ways(id).mute) }); }

  private crowd(who: number[] | null) { this.others = new Set(who?.filter((id) => id !== this.link.id)); this.sit(); }
  /** Finds an ear for everybody who has it on, and frees those of whoever has gone. */
  private sit() {
    const way = this.sound.mouths;
    if (!this.ears || !way) return;
    for (const [id, s] of this.seats) if (!this.others.has(id)) { this.leave(s); this.seats.delete(id); }
    const taken = new Set([...this.seats.values()].map((s) => s.n));
    for (const id of this.others) {
      if (this.seats.has(id)) continue;
      let n = 0;
      while (taken.has(n)) n++;
      if (n >= MOST_PEOPLE) break;
      taken.add(n);
      const c = way.ctx, gain = c.createGain(), dull = c.createBiquadFilter(), at = c.createPanner();
      dull.type = 'lowpass'; dull.Q.value = -3; dull.frequency.value = 20000;
      at.panningModel = 'HRTF'; at.rolloffFactor = 0; // how loud they are is worked out in `place`
      gain.connect(dull).connect(at);
      this.seats.set(id, { n, how: 0, low: false, spoke: -Infinity, on: false, looked: -Infinity, wall: 0, gain, dull, at });
    }
    this.tell({ seats: [...this.seats].map(([id, s]) => [id, s.n]) });
    this.hush();
  }
  private leave(s: Seat) { if (s.on) this.ears?.disconnect(s.gain, s.n); s.at.disconnect(); s.on = false; }

  /** Once a picture: everybody sounds from where they stand. */
  update(dead: boolean) {
    if (this.waits && this.sound.ready) { this.start(this.waits.back); return; }
    if (!this.on) return;
    if (dead !== this.dead || this.push !== this.pushed) { this.dead = dead; this.gate(); }
    this.press(); // a finger may have taken over from the mouse
    for (const [id, s] of this.seats) this.place(id, s);
  }
  private place(id: number, s: Seat) {
    const way = this.sound.mouths, p = this.link.peers.all.get(id), now = performance.now(), on = s.how > 0 || now - s.spoke < LINGER, fresh = on && !s.on;
    if (!way || !this.ears) return;
    if (!on) { if (s.on) this.leave(s); return; }
    const { ctx, to } = way, ear = this.sound.at, t = ctx.currentTime, { gain } = s.gain;
    let loud = 0;
    if (p) {
      const { x, z } = p.at, y = p.at.y + p.now.eye, { volume, mute } = this.ways(id);
      if (now - s.looked > LOOKS) { s.looked = now; s.wall = between((a, b, c) => this.world.get(a, b, c), ear.x, ear.y, ear.z, x, y, z); }
      loud = mute ? 0 : (carries(Math.hypot(x - ear.x, y - ear.y, z - ear.z), s.low) * volume) / (1 + 0.12 * s.wall); // the server may not know yet that they are muted
      s.at.positionX.value = x; s.at.positionY.value = y; s.at.positionZ.value = z;
    }
    const pitch = s.wall ? 900 + 5000 / (1 + 1.2 * s.wall) : 20000; // walls let the low notes through
    if (!fresh) { gain.setTargetAtTime(loud, t, 0.04); s.dull.frequency.setTargetAtTime(pitch, t, 0.08); return; }
    gain.cancelScheduledValues(0); gain.value = loud;
    s.dull.frequency.cancelScheduledValues(0); s.dull.frequency.value = pitch;
    s.at.connect(to);
    this.ears.connect(s.gain, s.n);
    s.on = true;
  }
}
