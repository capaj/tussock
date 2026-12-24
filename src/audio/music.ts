import { Rng } from '../core/math.ts';
import { RATE, key, room, type Wave } from './synth.ts';

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
/** Chords as semitones over the root, and the notes a melody may use above them. */
const MODES = {
  dawn: { scale: [0, 2, 4, 7, 9, 11, 14, 16], chords: [[0, 7, 16], [-3, 4, 12], [-7, 0, 9], [-5, 2, 11], [-10, 4, 7], [-7, 5, 9]] },
  dusk: { scale: [0, 2, 3, 7, 9, 10, 14, 15], chords: [[0, 7, 15], [-4, 3, 12], [-7, 5, 8], [-2, 5, 14], [-5, 3, 10], [-9, 0, 7]] },
  deep: { scale: [0, 1, 5, 7, 8, 12, 13], chords: [[0, 7, 13], [-4, 1, 8], [-2, 5, 12], [-7, 0, 5]] },
};

/** Plays a short piece now and then: slow broken chords and a wandering melody, never the same twice. */
export class Music {
  private readonly ctx: AudioContext;
  private readonly out: GainNode;
  private readonly wet: GainNode;
  private readonly keys = new Map<number, AudioBuffer>();
  private readonly rng = new Rng((Math.random() * 1e9) >>> 0);
  private rest = 14;
  private queue: { at: number; note: number; vel: number }[] = [];
  /** Notes of this piece that have yet to be worked out, in the order in which they are needed, and the one that is under way. */
  private todo: number[] = [];
  private making: { note: number; steps: Generator<undefined, Wave> } | null = null;

  constructor(ctx: AudioContext, to: AudioNode) {
    this.ctx = ctx;
    this.out = ctx.createGain();
    this.wet = ctx.createGain();
    const hall = ctx.createConvolver(), [l, r] = room(4.2, 0.7, 40), ir = ctx.createBuffer(2, l.length, RATE);
    ir.copyToChannel(l, 0); ir.copyToChannel(r, 1);
    hall.buffer = ir;
    this.wet.gain.value = 0.55;
    this.out.connect(to);
    this.out.connect(this.wet).connect(hall).connect(to);
  }
  level(v: number) { this.out.gain.value = v * 0.6; }

  /** `other`: somebody plays a record, and two kinds of music at once are none. */
  update(dt: number, s: { night: number; under: number; other?: boolean }) {
    const now = this.ctx.currentTime;
    if (s.other) { this.queue = []; this.todo = []; this.rest = Math.max(this.rest, 30); return; }
    if (this.todo.length) this.work(this.todo[0]!);
    if (this.queue.length) {
      while (this.queue.length && this.queue[0]!.at < now + 0.25) { const n = this.queue.shift()!; this.strike(n.at, n.note, n.vel); }
      if (!this.queue.length) this.rest = this.rng.range(80, 210);
      return;
    }
    if ((this.rest -= dt) <= 0) this.compose(now + 2, s.under > 0.7 ? MODES.deep : s.night > 0.5 ? MODES.dusk : MODES.dawn);
  }
  /** One small step on the way to a note. A whole one between two pictures would make itself felt. */
  private work(note: number) {
    if (this.making?.note !== note) this.making = { note, steps: key(midi(note), new Rng(note)) };
    const { done, value: w } = this.making.steps.next();
    if (!done) return;
    const b = this.ctx.createBuffer(1, w.length, RATE);
    b.copyToChannel(w, 0);
    this.keys.set(note, b);
    this.making = null;
    this.todo = this.todo.filter((n) => n !== note);
  }
  private strike(at: number, note: number, vel: number) {
    while (!this.keys.has(note)) this.work(note); // there was no time for it
    const b = this.keys.get(note)!, s = this.ctx.createBufferSource(), g = this.ctx.createGain(), p = this.ctx.createStereoPanner(), f = this.ctx.createBiquadFilter();
    s.buffer = b;
    g.gain.value = vel;
    p.pan.value = Math.max(-0.5, Math.min(0.5, (note - 62) / 40));
    f.type = 'lowpass';
    f.frequency.value = 900 + 5200 * vel;
    s.connect(f).connect(g).connect(p).connect(this.out);
    s.start(Math.max(at, this.ctx.currentTime));
  }
  private compose(start: number, mode: (typeof MODES)['dawn']) {
    const r = this.rng, root = 48 + r.int(0, 7), beat = r.range(0.62, 0.86), q: { at: number; note: number; vel: number }[] = [], bars = r.int(4, 6) * 4;
    const pattern = Array.from({ length: 4 }, () => r.int(0, mode.chords.length - 1));
    let deg = r.int(3, 5), prior = 0;
    for (let bar = 0; bar < bars; bar++) {
      const t = start + bar * 4 * beat, last = bar >= bars - 1, c = last ? mode.chords[0]! : mode.chords[pattern[bar % 4]!]!, fade = Math.min(1, (bar + 1) / 3) * (bar > bars - 4 ? 0.75 : 1), hum = () => r.range(-0.02, 0.03);
      q.push({ at: t + hum(), note: root - 12 + c[0]!, vel: 0.34 * fade });
      const order = r.chance(0.5) ? [0, 1, 2, 1] : [0, 2, 1, 2];
      order.forEach((k, i) => { if (i && r.chance(last ? 0.3 : 0.82)) q.push({ at: t + (i * beat) + hum(), note: root + c[k]!, vel: r.range(0.16, 0.26) * fade }); });
      if (bar < 2 || last) continue;
      // melody: small steps, long breaths
      for (let i = 0; i < 4; i++) {
        if (r.chance(bar % 4 === 3 ? 0.75 : 0.5)) continue;
        deg = Math.max(0, Math.min(mode.scale.length - 1, deg + r.pick([-2, -1, -1, 1, 1, 2])));
        if (deg === prior) deg = Math.max(0, deg - 1);
        prior = deg;
        q.push({ at: t + (i + (r.chance(0.3) ? 0.5 : 0)) * beat + hum(), note: root + 12 + mode.scale[deg]!, vel: r.range(0.26, 0.42) * fade });
      }
    }
    q.push({ at: start + bars * 4 * beat, note: root - 12, vel: 0.3 }, { at: start + bars * 4 * beat + 0.12, note: root + 7, vel: 0.2 }, { at: start + bars * 4 * beat + 0.26, note: root + 16, vel: 0.22 });
    this.queue = q.sort((a, b) => a.at - b.at);
    this.todo = [...new Set(this.queue.map((n) => n.note))].filter((n) => !this.keys.has(n));
  }
}
