import type { Settings } from '../game/settings.ts';
import type { Peers } from '../net/peers.ts';
import { microphones } from '../voicechat/microphone.ts';
import { FAR, NEAR } from '../voicechat/packet.ts';
import { free, keyOf, nameOf } from '../voicechat/taste.ts';
import type { VoiceChat } from '../voicechat/voicechat.ts';
import { button, glyph, h } from './dom.ts';
import { choice } from './h.ts';
import { dot } from './heading.ts';
import type { Sheet } from './windows.ts';

const pct = (v: number) => `${Math.round(v * 100)}%`;
/** The quietest level that is shown, in dB. */
const FLOOR = -70;
const share = (db: number) => `${(Math.max(0, 1 - db / FLOOR) * 100).toFixed(1)}%`;
const row = (label: string, ...kids: (Node | false)[]) => h('div', 'row', h('span', '', label), ...kids);
function range(min: number, max: number, step: number, value: number, label: string, act: (v: number) => void): HTMLInputElement {
  const i = h('input');
  i.type = 'range'; i.min = String(min); i.max = String(max); i.step = String(step); i.value = String(value);
  i.setAttribute('aria-label', label);
  i.addEventListener('input', () => act(Number(i.value)));
  return i;
}

/** V: turns voice chat on, and has everything there is to choose about it. */
export class Parley implements Sheet {
  readonly el: HTMLElement;
  readonly kind = 'voice';
  readonly loose = [];
  private readonly sheet = h('div', 'panel sheet');
  private readonly voice: VoiceChat;
  private readonly peers: Peers;
  private readonly settings: Settings;
  private readonly changed: () => void;
  private readonly shut: () => void;
  /** What was laid out for, and what each part last looked like. */
  private seen = '';
  private crowd = '';
  private readonly state = h('p', 'note');
  private readonly loud = h('b');
  private readonly mark = h('i');
  private readonly people = h('div', 'talkers');
  private readonly mics = h('select', 'text');
  /** Waits for the key the player wants to use. */
  private catching: (() => void) | null = null;

  constructor(voice: VoiceChat, peers: Peers, settings: Settings, changed: () => void, close: () => void) {
    this.voice = voice; this.peers = peers; this.settings = settings; this.changed = changed; this.shut = close;
    this.el = h('div', 'veil', this.sheet);
    this.el.addEventListener('pointerdown', (e) => { if (e.target === this.el) close(); });
    this.mics.setAttribute('aria-label', 'Microphone');
    this.mics.addEventListener('change', () => void voice.listen(this.mics.value));
    if (!voice.no) navigator.mediaDevices.addEventListener('devicechange', this.count);
    this.refresh();
  }

  /** Every picture. */
  refresh(): boolean {
    const { voice: v } = this, seen = [v.no, v.on, v.push, v.keyless, v.barred, v.taste.talk, v.taste.whisper].join('|');
    if (seen !== this.seen) { this.seen = seen; this.build(); }
    if (!v.on) return true;
    const what = v.asks ? 'Your browser asks whether the game may listen. Allow it, and you can talk'
      : v.ill ? `${v.ill}. You can still hear the others`
      : !v.open ? 'Looking for a line to the server'
      : v.live ? (v.live === 2 ? 'You are whispering' : 'The others hear you')
      : v.push ? `Hold ${v.handle} to talk to whoever is near`
      : v.muted ? 'You are muted. Nobody hears you' : 'Just talk, and whoever is near hears you';
    if (this.state.textContent !== what) this.state.textContent = what;
    this.sheet.classList.toggle('ill', !!v.ill);
    this.sheet.classList.toggle('silent', !v.ill && !v.push && v.muted);
    this.loud.style.width = share(v.level);
    this.loud.classList.toggle('on', v.live > 0);
    this.mark.style.left = share(v.taste.level);
    this.meet();
    return true;
  }

  private build() {
    const { voice: v, sheet, settings: s } = this, { keyless } = v, done = button('Done', 'btn main', this.shut), title = h('h2', '', 'Voice chat');
    this.catching?.();
    sheet.classList.toggle('voiceless', !v.on);
    if (v.no) { sheet.replaceChildren(title, h('p', '', `${v.no}.`), h('div', 'acts', done)); return; }
    const about = h('p', '', 'Talk to whoever is near you, through your microphone. The closer you are, the louder you hear each other.');
    if (!v.on && v.barred) { sheet.replaceChildren(title, about, h('p', 'note', 'Your browser has to ask you for the microphone first, and it cannot do that in VR. Choose “Leave VR” in the menu, turn on voice chat there, and come back in.'), h('div', 'acts', done)); return; }
    if (!v.on) {
      sheet.replaceChildren(title, about,
        h('p', 'note', `Voices carry ${FAR} blocks, and ${NEAR} when you whisper. They go through the server, which passes them on to those who are close enough and keeps nothing. Your browser asks for the microphone now, and the game lets go of it when you leave.`),
        h('div', 'acts', button('Not now', 'btn', this.shut), button('Turn on voice chat', 'btn main', () => { v.start(); v.watch(true); void this.count(); })));
      return;
    }
    const key = (what: 'talk' | 'whisper') => { const b = button(nameOf(v.taste[what]), 'btn bind', () => this.bind(b, what)); return b; };
    const mute = button('', 'btn', () => v.mute()), again = button('Try again', 'btn', () => void v.listen());
    mute.append(h('span', 'yes', 'Unmute'), h('span', 'no', 'Mute'));
    mute.classList.add('mute'); again.classList.add('again');
    const said = h('output', '', `${v.taste.level} dB`), much = h('output', '', pct(s.voices));
    sheet.replaceChildren(title, h('div', 'state', this.state, again, !v.push && mute),
      ...(v.worn ? [] : [row('You are heard', choice([['key', keyless ? 'While I hold the button' : 'While I hold a key'], ['talk', 'When I speak']], v.push ? 'key' : 'talk', (c) => v.change({ push: c === 'key' })))]),
      ...(!keyless ? [...(v.push ? [row('Key to talk', key('talk'))] : []), row('Key to whisper', key('whisper'))] : [row('Your voice', choice([['full', 'Normal'], ['low', 'Whisper']], v.low ? 'low' : 'full', (c) => v.whisper(c === 'low')))]),
      row('Microphone', this.mics),
      row('What it hears', h('div', 'meter', this.loud, !v.push && this.mark)),
      ...(v.push ? [] : [row('Speech begins at', range(FLOOR, -10, 1, v.taste.level, 'Speech begins at', (l) => { v.change({ level: l }); said.textContent = `${l} dB`; }), said)]),
      row('Volume of voices', range(0, 2, 0.05, s.voices, 'Volume of voices', (l) => { s.voices = l; much.textContent = pct(l); this.changed(); }), much),
      h('h3', '', 'Who else has it on'), this.people,
      h('div', 'acts', button('Turn off', 'btn', () => v.stop(true)), done));
    this.crowd = '';
    v.watch(true);
    void this.count();
  }

  /** Fills in the microphones there are. */
  private readonly count = async () => {
    const all = await microphones(), { mics } = this, { mic } = this.voice.taste, options: [string, string][] = [['', 'Whichever the system uses'], ...all.map(({ id, name }): [string, string] => [id, name])];
    const text = JSON.stringify(options);
    if (mics.dataset.of !== text) { mics.dataset.of = text; mics.replaceChildren(...options.map(([id, name]) => { const o = h('option', '', name); o.value = id; return o; })); }
    mics.value = options.some(([id]) => id === mic) ? mic : '';
  };

  /** The next key is the one. */
  private bind(b: HTMLElement, what: 'talk' | 'whisper') {
    this.catching?.();
    const { voice: v } = this, other = what === 'talk' ? 'whisper' : 'talk';
    const over = () => { this.catching = null; for (const t of ['keydown', 'mousedown', 'mouseup'] as const) removeEventListener(t, grab, true); b.classList.remove('waits'); b.textContent = nameOf(v.taste[what]); };
    const grab = (e: KeyboardEvent | MouseEvent) => {
      const code = keyOf(e);
      if (!code) { if (e.type === 'mousedown') over(); return; }
      e.preventDefault(); e.stopPropagation();
      if (e.type === 'mouseup' || ('repeat' in e && e.repeat)) return;
      if (code === 'Escape') { over(); return; }
      if (!free(code)) { b.textContent = `${nameOf(code)} is taken`; return; }
      over();
      v.change(code === v.taste[other] ? { [other]: v.taste[what], [what]: code } : { [what]: code });
    };
    for (const t of ['keydown', 'mousedown', 'mouseup'] as const) addEventListener(t, grab, true);
    this.catching = over;
    b.classList.add('waits'); b.textContent = 'Press a key';
  }

  /** Everybody else with voice chat on: how loud they are, and whether they are heard at all. */
  private meet() {
    const { voice: v, peers, people } = this, all = [...peers.names].filter(([id]) => v.has(id)).sort(([, a], [, b]) => a.localeCompare(b)), key = JSON.stringify(all);
    if (key !== this.crowd) {
      this.crowd = key;
      people.replaceChildren(...(all.length ? all.map(([id, name]) => {
        const { volume } = v.ways(id), out = h('output', '', pct(volume)), ear = button('', 'ear', () => v.setWays(id, { mute: !v.ways(id).mute })), e = h('div', 'talker', dot(peers.badge(id)), h('b', '', name), range(0, 2, 0.05, volume, `How loud ${name} is`, (l) => { v.setWays(id, { volume: l }); out.textContent = pct(l); }), out, ear);
        ear.append(glyph('voice'));
        ear.setAttribute('aria-label', `Mute ${name}`);
        e.dataset.id = String(id);
        return e;
      }) : [h('p', 'note', 'Nobody yet. Tell the others to press V.')]));
    }
    for (const e of people.children as HTMLCollectionOf<HTMLElement>) if (e.dataset.id) hears(e, v, Number(e.dataset.id));
  }

  fit() {}
  owe(s: { n: number }) { return s.n; }
  key(e: KeyboardEvent) {
    const { voice: v } = this;
    if (e.target instanceof HTMLSelectElement || e.repeat) return false;
    if (e.code === 'KeyV') this.shut(); else if (e.code === 'KeyM') v.mute(); else if (e.code === 'KeyN') { v.toggle(); } else return false;
    return true;
  }
  close() { this.catching?.(); this.voice.watch(false); if (!this.voice.no) navigator.mediaDevices.removeEventListener('devicechange', this.count); this.el.remove(); }
}

/** Shows on something that stands for somebody whether they speak, whisper, or are muted here. */
export function hears(e: Element, v: VoiceChat, id: number) {
  const how = v.speaks(id), { mute } = v.ways(id);
  e.classList.toggle('mute', mute);
  e.classList.toggle('speaks', how > 0 && !mute);
  e.classList.toggle('hushed', how === 2);
}

/** So many of those who speak are named at once. */
const NAMED = 4;
/** Below the chat: what the player's own microphone does, and whose voices those are. Without voice chat there is nothing. */
export class Mouths {
  readonly el = h('div', 'mouths');
  private seen = '';
  private lost = 0;
  update(v: VoiceChat | null, peers: Peers | undefined, now: number) {
    if (!v?.on || !peers) { if (this.seen) { this.seen = ''; this.el.replaceChildren(); } return; }
    if (v.open) this.lost = now;
    const own = !v.open ? (now - this.lost > 2500 ? 'cut' : '') : v.live === 2 ? 'live hushed' : v.live ? 'live' : v.ill || (!v.push && v.muted) ? 'muted' : '';
    const all = [...peers.names].filter(([id]) => v.speaks(id) && !v.ways(id).mute), seen = JSON.stringify([own, all.map(([id, name]) => [id, name, v.speaks(id)])]);
    if (seen === this.seen) return;
    this.seen = seen;
    this.el.replaceChildren(...(own ? [h('div', `own ${own}`, glyph('mic'), own === 'cut' && h('span', '', 'No line for voices'))] : []),
      ...all.slice(0, NAMED).map(([id, name]) => h('div', v.speaks(id) === 2 ? 'hushed' : '', glyph('voice'), h('span', '', name))), ...(all.length > NAMED ? [h('div', '', h('span', '', `and ${all.length - NAMED} more`))] : []));
  }
}
