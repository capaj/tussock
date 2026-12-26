import type { Wave } from './synth.ts';

/** Somebody who waits for a sound, and until when it is of any use to them, in ms. */
interface Wait { readonly until: number; readonly f: (b: AudioBuffer) => void }
/** Whoever makes sounds: gets a name and answers with the sound, or with null if there is none of that name. */
interface Maker { postMessage(name: string): void }
/** For so many ms a sound may keep somebody waiting. Later it would be out of place. */
const PATIENCE = 250;

/**
 * Where sounds are made. Many take longer than a picture may, on a phone or in a headset several times as long, so that is done on the side, one after the other, and what is needed
 * right now comes first. Each is made once and kept.
 */
export class Bench {
  /** null: there is no such sound. */
  private readonly done = new Map<string, AudioBuffer | null>();
  private readonly asked = new Map<string, Wait[]>();
  /** What will probably be needed. */
  private readonly later = new Set<string>();
  private maker: Maker | null = null;
  private busy: string | null = null;
  private ctx: Pick<BaseAudioContext, 'createBuffer'> | null = null;
  private readonly rate: (name: string) => number;

  /** `rate`: how many points a second a sound has. */
  constructor(rate: (name: string) => number) {
    this.rate = rate;
    try {
      const w = new Worker(new URL('./maker.ts', import.meta.url), { type: 'module' });
      w.onmessage = ({ data }: MessageEvent<Wave | null>) => this.take(data);
      w.onerror = (e) => { e.preventDefault(); console.warn('Sounds are made between the pictures:', e.message); w.terminate(); this.alone(); };
      this.maker = w;
    } catch { this.alone(); }
  }
  /** Nobody helps, so it has to be done between two pictures after all. */
  private alone() {
    this.maker = null;
    void import('./making.ts').then(({ made }) => {
      this.maker = { postMessage: (name) => { setTimeout(() => this.take(made(name)), this.asked.has(name) ? 0 : 120); } };
      if (this.busy !== null) this.maker.postMessage(this.busy); else this.next();
    });
  }
  /** Sound can be heard from now on. */
  open(ctx: Pick<BaseAudioContext, 'createBuffer'>) { this.ctx = ctx; this.next(); }

  get(name: string): AudioBuffer | null { return this.done.get(name) ?? null; }
  /** `f` gets it: at once if it is there already, otherwise as soon as it is, but only within so many ms. */
  ask(name: string, f: (b: AudioBuffer) => void, patience = PATIENCE) {
    const b = this.done.get(name);
    if (b) f(b);
    if (b !== undefined) return;
    const wait = { until: performance.now() + patience, f }, all = this.asked.get(name);
    if (all) all.push(wait); else this.asked.set(name, [wait]);
    this.next();
  }
  /** It will be needed before long. */
  soon(name: string) { if (this.done.has(name) || this.busy === name || this.later.has(name)) return; this.later.add(name); this.next(); }

  private next() {
    if (this.busy !== null || !this.ctx || !this.maker) return;
    const now = performance.now();
    let first: string | undefined, soonest = Infinity;
    for (const [name, all] of this.asked) {
      const until = Math.max(...all.map((w) => w.until));
      if (until < now) { this.asked.delete(name); this.later.add(name); } // too late for this time, but somebody will ask again
      else if (first === undefined || until < soonest) { first = name; soonest = until; }
    }
    first ??= this.later.values().next().value;
    if (first === undefined) return;
    this.later.delete(first);
    this.busy = first;
    this.maker.postMessage(first);
  }
  private take(w: Wave | null) {
    const name = this.busy!, all = this.asked.get(name) ?? [], now = performance.now();
    this.busy = null;
    this.asked.delete(name);
    let b: AudioBuffer | null = null;
    if (w) { b = this.ctx!.createBuffer(1, w.length, this.rate(name)); b.copyToChannel(w, 0); } else console.warn(`no sound called ${name}`);
    this.done.set(name, b);
    this.next();
    if (b) for (const { until, f } of all) if (now <= until) f(b);
  }
}
