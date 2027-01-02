import { Rng, clamp, damp, smoothstep } from '../core/math.ts';
import type { SoundKind } from '../world/blocks.ts';
import { Biome, habitat } from '../world/gen/biomes.ts';
import { realmOf } from '../world/realms.ts';
import { Bench } from './bench.ts';
import { Music } from './music.ts';
import { DULL, lasts, score, type Note } from './records.ts';
import { RATE, room, type Mouth } from './synth.ts';

export interface Around {
  x: number; y: number; z: number; yaw: number;
  biome: number;
  /** 0..1 how open the sky is above. */
  open: number;
  /** 0 day .. 1 night. */
  night: number;
  /** 0..1 how much running or open water is near. */
  water: number;
  submerged: boolean;
  /** Metres above the sea. */
  height: number;
  /** Speed in metres per second, for the rush of air. */
  speed: number;
  /** 0..1 how loud the air rushes past open wings. */
  glide: number;
  /** 0..1 how much rain and snow comes down around here, and how much of a storm there is. */
  rain: number;
  snow: number;
  storm: number;
}

/** How many ways everything, every creature and every bird has to sound. */
const VARIANTS = 5, CRIES = 4, SONGS = 4;
/** What soon happens to something that somebody walks on or digs in. */
const NEXT: Partial<Record<string, readonly string[]>> = { step: ['dig', 'break', 'put'], dig: ['break'] };

/** Sounds that carry farther than others, and how far. */
export const FAR: Record<string, number> = { blast: 12, fuse: 5, pistonIn: 5, pistonOut: 5, horn: 26, hornHigh: 26, hornLow: 26, boom: 14, fireball: 9, rise: 30, thunder: 70, thunderFar: 90, rocket: 8, starBurst: 18, largeBurst: 24, starBurstFar: 24, largeBurstFar: 30, twinkle: 12, twinkleFar: 18, flap: 9, beat: 5, clank: 5, spell: 6, gong: 7, bell: 15 };
/** How far the giants and those up in the sky are heard when they raise their voices, and otherwise. */
const VAST: Partial<Record<string, readonly [number, number]>> = { dragon: [40, 14], barrow_king: [20, 9], pegasus: [16, 3] };

/** Plays synthesised sounds in space. Silent until the browser allows audio, which takes a first click. */
export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private muffle!: BiquadFilterNode;
  private effects!: GainNode;
  private ambient!: GainNode;
  private people!: GainNode;
  private echo!: GainNode;
  private readonly bench = new Bench((name) => (name.startsWith('record:') ? DULL : RATE));
  private readonly rng = new Rng(4711);
  private readonly loops: { gain: GainNode; tone: BiquadFilterNode }[] = [];
  private playing = 0;
  private choir = 3;
  private insect = 2;
  private drip = 5;
  private music: Music | null = null;
  volume = { master: 0.8, effects: 1, ambient: 0.8, music: 0.5, voices: 1 };
  /** Where the ears are. */
  at = { x: 0, y: 0, z: 0 };

  /** Must be called from a click or key press the first time. */
  resume() {
    if (this.ctx) { if (this.ctx.state !== 'running') void this.ctx.resume(); return; }
    if (this.broken) return;
    try { this.build(new AudioContext({ latencyHint: 'interactive', sampleRate: RATE })); } catch (e) { this.broken = true; this.ctx = null; console.warn('Playing without sound:', e); }
  }
  /** The browser waits for a finger, a mouse or a key before it lets anything be heard. */
  get waits() { return this.ctx?.state === 'suspended'; }
  private broken = false;
  private build(c: AudioContext) {
    this.master = c.createGain();
    this.muffle = c.createBiquadFilter();
    this.muffle.type = 'lowpass';
    this.muffle.frequency.value = 20000;
    const squeeze = c.createDynamicsCompressor();
    squeeze.threshold.value = -14; squeeze.ratio.value = 5; squeeze.attack.value = 0.004; squeeze.release.value = 0.18;
    this.effects = c.createGain();
    this.ambient = c.createGain();
    this.people = c.createGain();
    this.echo = c.createGain();
    const hall = c.createConvolver(), [l, r] = room(2.2, 1.6, 5), ir = c.createBuffer(2, l.length, RATE);
    ir.copyToChannel(l, 0); ir.copyToChannel(r, 1);
    hall.buffer = ir;
    this.echo.gain.value = 0;
    for (const loud of [this.effects, this.people]) { loud.connect(this.muffle); loud.connect(this.echo); }
    this.ambient.connect(this.muffle);
    this.echo.connect(hall).connect(this.muffle);
    this.muffle.connect(this.master).connect(squeeze).connect(c.destination);
    this.background(c);
    this.music = new Music(c, this.master, this.bench);
    this.ctx = c;
    this.levels();
    this.bench.open(c);
  }
  levels() {
    if (!this.ctx) return;
    const v = this.volume;
    this.master.gain.value = v.master;
    this.effects.gain.value = v.effects;
    this.ambient.gain.value = v.ambient;
    this.people.gain.value = v.voices;
    this.music!.level(v.music);
  }
  /** Silences everything while the game is paused in the background. */
  hush(on: boolean) { if (this.ctx) { if (on) void this.ctx.suspend(); else void this.ctx.resume(); } }

  /** One of several that sound a little different: any of them, but one that is there if there is any. Then another one is made for the next time. */
  private some(name: string, many: number): string {
    const k = this.rng.int(0, many - 1), { bench } = this;
    let there = '', missing = '';
    for (let i = 0; i < many; i++) { const one = `${name}:${(k + i) % many}`; if (bench.get(one)) there ||= one; else missing ||= one; }
    if (there && missing) bench.soon(missing);
    return there || missing;
  }

  /** `at`: when, by the clock of the sound; 0 = right now. */
  private emit(b: AudioBuffer, x: number, y: number, z: number, vol: number, rate: number, bus: GainNode, reach = 3, at = 0) {
    const c = this.ctx!, d = Math.hypot(x - this.at.x, y - this.at.y, z - this.at.z);
    if (vol <= 0.004 || d > 60 * Math.max(1, reach / 3) || this.playing > 40) return;
    const s = c.createBufferSource(), g = c.createGain(), p = c.createPanner();
    s.buffer = b;
    s.playbackRate.value = rate;
    g.gain.value = vol;
    p.panningModel = 'equalpower';
    p.distanceModel = 'inverse';
    p.refDistance = reach;
    p.rolloffFactor = 1.25;
    p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z;
    s.connect(g).connect(p).connect(bus);
    this.playing++;
    s.onended = () => { this.playing--; p.disconnect(); };
    s.start(at);
  }
  get ready() { return this.ctx?.state === 'running'; }
  /** Where the voices of other players go, see voicechat.ts: under water and in caves they sound like everything else there. Null until there is any sound. */
  get mouths(): { ctx: AudioContext; to: AudioNode } | null { return this.ctx && { ctx: this.ctx, to: this.people }; }
  private vary() { return this.rng.range(0.92, 1.09); }

  /** `rate` is how high it sounds; without it no two are quite alike, except that a bell always has the same note. `after`: so many seconds from now. */
  play(name: string, x: number, y: number, z: number, vol = 1, rate?: number, after = 0) {
    if (!this.ready) return;
    const { bench, effects } = this;
    if (name.startsWith('piano_')) { bench.ask(`piano:${clamp(Number(name.slice(6)) || 60, 21, 108)}`, (b) => this.emit(b, x, y, z, vol, 1, effects, 7)); return; }
    if (name.startsWith('note_')) { const [, voice = '', n = ''] = name.split('_'); bench.ask(`note:${voice}:${clamp(Number(n) || 0, 0, 24)}`, (b) => this.emit(b, x, y, z, vol, 1, effects, 7)); return; }
    const high = rate ?? (name === 'bell' ? 1 : this.vary()), at = after > 0 ? this.ctx!.currentTime + after : 0;
    bench.ask(this.some(`sound:${name}`, VARIANTS), (b) => this.emit(b, x, y, z, vol, high, effects, FAR[name] ?? 3, at));
  }
  /** Interface sounds sit in the middle of the head. */
  ui(name: string, vol = 0.6) { this.play(name, this.at.x, this.at.y, this.at.z, vol); }
  private material(what: string, kind: SoundKind, x: number, y: number, z: number, vol: number, rate = 1) {
    if (!this.ready) return;
    const high = this.vary() * rate;
    this.bench.ask(this.some(`${what}:${kind}`, VARIANTS), (b) => this.emit(b, x, y, z, vol, high, this.effects));
    for (const next of NEXT[what] ?? []) this.bench.soon(`${next}:${kind}:0`);
  }
  step(kind: SoundKind, x: number, y: number, z: number, vol: number) { this.material('step', kind, x, y, z, vol); }
  hoof(kind: SoundKind, x: number, y: number, z: number, vol: number) { this.material('hoof', kind, x, y, z, vol); }
  dig(kind: SoundKind, x: number, y: number, z: number, vol = 0.42) { this.material('dig', kind, x, y, z, vol, 0.9); }
  shatter(kind: SoundKind, x: number, y: number, z: number) { this.material('break', kind, x, y, z, 0.85); }
  place(kind: SoundKind, x: number, y: number, z: number, vol = 0.7) { this.material('put', kind, x, y, z, vol, 0.92); }
  voice(who: string, what: Mouth, x: number, y: number, z: number, pitch = 1) {
    if (!this.ready) return;
    const high = clamp(pitch, 0.6, 1.7) * this.vary(), far = VAST[who]?.[what === 'howl' || what === 'alert' || what === 'death' ? 0 : 1] ?? (what === 'howl' ? 20 : what === 'alert' ? (who === 'cock' ? 18 : 7) : who === 'cock' || who === 'hen' || who === 'chick' ? 3 : 4);
    this.bench.ask(this.some(`voice:${who}:${what}`, CRIES), (b) => this.emit(b, x, y, z, what === 'idle' || what === 'purr' ? 0.55 : 0.85, high, this.effects, far));
  }

  // ------------------------------------------------------------ birds and insects

  /** A bird of this kind is around: soon its voice will be needed. */
  rehearse(who: string) { for (let i = 0; i < SONGS; i++) this.bench.soon(`bird:${who}:song:${i}`); for (const i of [0, 1]) this.bench.soon(`bird:${who}:call:${i}`); }
  /** A bird says something: a song, a call, or the noise of its wings. Returns how many seconds that takes. */
  bird(who: string, what: 'song' | 'call' | 'wings' | 'drum', which: number, x: number, y: number, z: number, vol: number, reach: number, pitch = 1): number {
    const name = `bird:${who}:${what}:${which % SONGS}`, b = this.bench.get(name);
    if (!b) this.bench.soon(name); else if (this.ready) this.emit(b, x, y, z, vol, pitch * this.rng.range(0.97, 1.03), this.ambient, reach);
    return b ? b.duration / pitch : 0.8;
  }
  private readonly hums = new Map<number, { src: AudioBufferSourceNode; gain: GainNode; at: PannerNode; kept: boolean }>();
  /** Something small hums at a place for as long as this is called in every picture. `reach`: what is part of a house is heard from farther away than a fly. */
  hum(id: number, kind: string, x: number, y: number, z: number, vol: number, rate: number, reach = 0) {
    if (!this.ready) return;
    const c = this.ctx!;
    let h = this.hums.get(id);
    if (!h) {
      if (this.hums.size >= (reach ? 13 : 7)) return;
      const b = this.bench.get(`hum:${kind}`);
      if (!b) { this.bench.soon(`hum:${kind}`); return; }
      const src = c.createBufferSource(), gain = c.createGain(), at = c.createPanner();
      src.buffer = b; src.loop = true;
      gain.gain.value = 0;
      at.panningModel = 'equalpower'; at.distanceModel = 'inverse'; at.refDistance = reach || 0.8; at.rolloffFactor = 1.5;
      src.connect(gain).connect(at).connect(reach ? this.effects : this.ambient);
      src.start(0, this.rng.next() * b.duration * 0.95);
      this.hums.set(id, (h = { src, gain, at, kept: true }));
    }
    h.kept = true;
    h.at.positionX.value = x; h.at.positionY.value = y; h.at.positionZ.value = z;
    h.gain.gain.setTargetAtTime(vol, c.currentTime, 0.06);
    h.src.playbackRate.setTargetAtTime(rate, c.currentTime, 0.05);
  }
  private quieten(c: AudioContext) {
    for (const [id, h] of this.hums) {
      if (h.kept) { h.kept = false; continue; }
      h.gain.gain.setTargetAtTime(0, c.currentTime, 0.05);
      h.src.onended = () => h.at.disconnect();
      h.src.stop(c.currentTime + 0.3);
      this.hums.delete(id);
    }
    for (const [id, d] of this.discs) {
      if (d.kept) { d.kept = false; continue; }
      d.out.gain.setTargetAtTime(0, c.currentTime, 0.04);
      setTimeout(() => d.at.disconnect(), 400);
      this.discs.delete(id);
    }
  }

  // ------------------------------------------------------------ records

  private readonly discs = new Map<number, Disc>();
  /**
   * A gramophone at a place plays a record for as long as this is called in every picture. The record turns with the world:
   * `s` is how many seconds that has been going on, so everybody hears the same, and two of them side by side do not get into each other's way.
   */
  record(id: number, which: number, s: number, x: number, y: number, z: number, vol: number) {
    if (!this.ready) return;
    const c = this.ctx!, { notes, length } = score(which), t = s % length;
    let d = this.discs.get(id);
    if (d && d.which !== which) { d.at.disconnect(); this.discs.delete(id); d = undefined; }
    if (!d) {
      if (this.discs.size >= 3) return;
      // a horn has neither low nor high notes, but a ring of its own in between
      const out = c.createGain(), low = c.createBiquadFilter(), ring = c.createBiquadFilter(), high = c.createBiquadFilter(), at = c.createPanner();
      low.type = 'highpass'; low.frequency.value = 170; ring.type = 'peaking'; ring.frequency.value = 1350; ring.Q.value = 0.8; ring.gain.value = 5; high.type = 'lowpass'; high.frequency.value = 4300;
      out.gain.value = vol;
      at.panningModel = 'equalpower'; at.distanceModel = 'inverse'; at.refDistance = 4; at.rolloffFactor = 1.35;
      out.connect(low).connect(ring).connect(high).connect(at).connect(this.effects);
      this.discs.set(id, (d = { which, out, at, from: Infinity, next: 0, kept: true }));
      for (const n of notes) this.bench.soon(tone(n));
    }
    d.kept = true;
    d.at.positionX.value = x; d.at.positionY.value = y; d.at.positionZ.value = z;
    d.out.gain.setTargetAtTime(vol, c.currentTime, 0.08);
    const now = c.currentTime, off = d.from === Infinity ? Infinity : ((((now - d.from - t) % length) + length * 1.5) % length) - length / 2;
    if (Math.abs(off) > 0.35) { d.from = now - t; d.next = notes.findIndex((n) => n.at >= t); if (d.next < 0) { d.next = 0; d.from += length; } }
    for (;;) {
      const n = notes[d.next]!, at = d.from + n.at;
      if (at > now + 0.3) break;
      if (at > now - 0.06) this.pluck(d, n, Math.max(at, now));
      if (++d.next >= notes.length) { d.next = 0; d.from += length; }
    }
  }
  private pluck(d: Disc, n: Note, at: number) {
    const c = this.ctx!, there = this.bench.get(tone(n)), s = c.createBufferSource(), g = c.createGain();
    if (!there) { this.bench.ask(tone(n), () => this.pluck(d, n, Math.max(at, c.currentTime)), (at - c.currentTime) * 1000 + 60); return; }
    s.buffer = there;
    if (lasts(n.voice)) { const e = Math.min(n.s, 3.2); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(n.vel, at + 0.035); g.gain.linearRampToValueAtTime(n.vel * 0.82, at + Math.max(0.05, e - 0.05)); g.gain.linearRampToValueAtTime(0, at + e + 0.04); s.connect(g).connect(d.out); s.start(at); s.stop(at + e + 0.06); return; }
    g.gain.setValueAtTime(n.vel, at);
    if (n.s < 1) g.gain.setTargetAtTime(0, at + n.s, 0.05);
    s.connect(g).connect(d.out);
    s.start(at);
    if (n.s < 1) s.stop(at + n.s + 0.4);
  }

  // ------------------------------------------------------------ surroundings

  private background(c: AudioContext) {
    for (const what of ['wind', 'leaves', 'water', 'deep', 'rush', 'rain', 'drops']) {
      const s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter();
      s.loop = true; g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 9000;
      s.connect(f).connect(g).connect(this.ambient);
      this.bench.ask(`air:${what}`, (b) => { s.buffer = b; s.start(0, this.rng.next() * 4); }, Infinity);
      this.loops.push({ gain: g, tone: f });
    }
  }

  update(dt: number, s: Around) {
    const c = this.ctx;
    if (!c) return;
    this.at = { x: s.x, y: s.y, z: s.z };
    const L = c.listener, fx = -Math.sin(s.yaw), fz = -Math.cos(s.yaw);
    if (L.positionX) { L.positionX.value = s.x; L.positionY.value = s.y; L.positionZ.value = s.z; L.forwardX.value = fx; L.forwardY.value = 0; L.forwardZ.value = fz; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; } else { L.setPosition(s.x, s.y, s.z); L.setOrientation(fx, 0, fz, 0, 1, 0); }
    if (!this.ready) return;
    this.quieten(c);
    const t = performance.now() / 1000, k = (now: number, want: number) => damp(now, want, 1.6, dt), gust = 0.62 + 0.38 * Math.sin(t * 0.31) * Math.sin(t * 0.13 + 2), high = smoothstep(20, 90, s.height), home = habitat(s.biome), wood = [Biome.Broadleaf, Biome.Birchwood, Biome.Blossom, Biome.Maple, Biome.Taiga].includes(home as 3) ? 1 : home === Biome.Meadow || home === Biome.Marsh ? 0.45 : 0.08;
    const [wind, leaves, water, deep, rush, rain, drops] = this.loops as [Loop, Loop, Loop, Loop, Loop, Loop, Loop];
    wind.gain.gain.value = k(wind.gain.gain.value, s.open * (0.10 + 0.30 * high + 0.06 * s.snow + 0.30 * s.storm) * gust + (s.glide ? 0 : Math.min(0.3, Math.max(0, s.speed - 7) * 0.03)));
    wind.tone.frequency.value = 500 + 900 * gust * (0.5 + high);
    leaves.gain.gain.value = k(leaves.gain.gain.value, s.open * wood * (0.10 + 0.14 * s.storm) * gust);
    water.gain.gain.value = k(water.gain.gain.value, s.water * (s.submerged ? 0.1 : 0.22));
    deep.gain.gain.value = k(deep.gain.gain.value, (1 - s.open) * 0.55 + (s.submerged ? 0.5 : 0));
    // under a roof rain sounds duller, but one hears it drumming; deep below there is nothing of it
    const heard = smoothstep(0.02, 0.5, s.open), out = smoothstep(0.55, 1, s.open), dry = s.submerged ? 0.25 : 1;
    rain.gain.gain.value = k(rain.gain.gain.value, s.rain * heard * (0.05 + 0.13 * out + 0.05 * s.storm) * dry);
    rain.tone.frequency.value = k(rain.tone.frequency.value, 900 + 6600 * out);
    drops.gain.gain.value = k(drops.gain.gain.value, s.rain * heard * (0.24 - 0.10 * out) * dry);
    drops.tone.frequency.value = k(drops.tone.frequency.value, 1500 + 5500 * out);
    rush.gain.gain.value = damp(rush.gain.gain.value, s.glide * 1.15, 7, dt);
    rush.tone.frequency.value = 700 + 5200 * s.glide;
    this.muffle.frequency.value = damp(this.muffle.frequency.value, s.submerged ? 520 : 20000, 9, dt);
    this.echo.gain.value = damp(this.echo.gain.value, (1 - s.open) * 0.45 + 0.02, 2, dt);
    // voices of the land
    const r = this.rng, day = 1 - s.night, calm = s.rain + s.snow < 0.35;
    const near = (name: string, vol: number, lo: number, hi: number, up: number) => { const a = r.range(0, 6.28), d = r.range(lo, hi), high = r.range(0.95, 1.06); this.bench.ask(name, (b) => this.emit(b, s.x + Math.cos(a) * d, s.y + up, s.z + Math.sin(a) * d, vol, high, this.ambient, 9), 2000); };
    if ((this.choir -= dt) <= 0) { this.choir = r.range(5, 16) / (0.3 + wood); if (day > 0.6 && s.open > 0.4 && wood > 0.2 && (calm || r.chance(0.25))) { const id = r.int(0, 8) + s.biome * 3; near(`song:${id}`, 0.4, 34, 60, 7); } else if (day < 0.3 && s.open > 0.4 && wood > 0.5 && r.chance(0.12)) near(`owl:${s.biome}`, 0.5, 20, 40, 9); }
    if ((this.insect -= dt) <= 0) { this.insect = r.range(0.5, 1.5); if (day < 0.4 && s.open > 0.3 && wood > 0.2 && calm) { const id = r.int(0, 3); near(`cricket:${id}`, 0.5, 5, 16, 0); } if (home === Biome.Marsh && r.chance(day < 0.5 ? 0.5 : 0.12)) { const id = r.int(0, 3); near(`frog:${id}`, 0.6, 6, 20, 0); } }
    if ((this.drip -= dt) <= 0) { this.drip = r.range(2, 9); if (s.open < 0.2 && !s.submerged && home <= Biome.Marsh) near(`drip:${r.int(0, 3)}`, 0.7, 4, 16, 2); }
    this.music!.update(dt, { night: s.night, under: realmOf(s.x) ? 1 : 1 - s.open, other: this.discs.size > 0 });
  }
}
type Loop = { gain: GainNode; tone: BiquadFilterNode };
/** What a note on a record is called on the bench. */
const tone = (n: Note) => `record:${n.voice}:${n.note}`;
/** A record that is being played: which one, when it began by the clock of the sound, and which note comes next. */
interface Disc { which: number; out: GainNode; at: PannerNode; from: number; next: number; kept: boolean }
