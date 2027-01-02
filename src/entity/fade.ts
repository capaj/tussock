import type { Act } from './acts.ts';

/* Something that is now this and now that, while the picture goes over from one to the next without a jump, however often it changes. */

/** One of the things it was: 0..1 how far the picture had gone over to it, and for how many seconds it has been that. */
export interface Phase<T> { it: T; into: number; since: number; rate?: number }
/** Something people do. What matters for how it looks stays the same as long as the phase lasts: what they have in their hands for it, whether they sit, and roughly how many metres away it is. And how high the water is there. */
export interface Deed extends Phase<Act> { thing: string | null; sits: boolean; far: number; level: number }

/** What is to be seen of something that changes. Whatever came last lies on top, and what was before it beneath, for as long as it still shows through. */
export class Fade<T, P extends Phase<T> = Phase<T>> {
  /** The latest comes last. Nothing at all while there is nothing to be seen, which is most of the time. */
  protected readonly all: P[] = [];
  protected readonly nothing: T;
  /** How much of a change is seen per tick. */
  private readonly rate: number;
  constructor(nothing: T, rate: number) { this.nothing = nothing; this.rate = rate; }

  protected get last(): P | undefined { return this.all[this.all.length - 1]; }
  get top(): T { const { last } = this; return last ? last.it : this.nothing; }
  get some() { return this.all.length > 0; }
  /** From now on it is that. */
  protected begin(p: P) { const { all } = this; all.push(p); if (all.length > MOST) all.shift(); }
  /** One tick goes by. */
  protected age() {
    const { all, rate } = this, n = all.length;
    for (const p of all) { const r = p.rate ?? rate; p.into = Math.min(p.into + r, 1 + r); p.since += 0.05; }
    if (n) { const top = all[n - 1]!, r = top.rate ?? rate; if (top.into - r >= 1) { if (top.it === this.nothing) all.length = 0; else if (n > 1) all.splice(0, n - 1); } }
  }
  /** All of that between two ticks, the oldest first, or nothing if there is nothing. */
  at(alpha: number): P[] | undefined {
    if (!this.all.length) return undefined;
    const ago = 1 - alpha;
    return this.all.map((p) => ({ ...p, into: Math.max(0, Math.min(1, p.into - (p.rate ?? this.rate) * ago)), since: p.since - 0.05 * ago }));
  }
}
/** More than that one does not see of it. */
const MOST = 5;

/** What they have in their hands. */
export class Grips extends Fade<string | null> {
  constructor() { super(null, 0.16); }
  turn(it: string | null) { if (it !== this.top) this.begin({ it, into: 0, since: 0 }); this.age(); }
}
/** What they do. */
export class Deeds extends Fade<Act, Deed & { was: number }> {
  constructor() { super('none', 0.11); }
  /** One tick of it. Returns whether they have just begun. Who only takes something else into their hands for it, or sits down, goes on with it. */
  turn(it: Act, thing: string | null, sits: boolean, far: number): boolean {
    const { last } = this, fresh = it !== this.top;
    if (fresh || (last && it !== 'none' && (last.thing !== thing || last.sits !== sits || Math.abs(last.far - far) > LEAP))) this.begin({ it, into: 0, since: fresh ? 0 : last!.since, ...(last?.it === 'hop' && it !== 'hop' ? { rate: 0.05 } : {}), thing, sits, far, was: far, level: fresh ? 0 : last!.level });
    else if (last) { last.was = last.far; last.far = far; }
    this.age();
    return fresh;
  }
  /** How high the water is for what they do now. */
  set level(v: number) { const { last } = this; if (last) last.level = v; }
  override at(alpha: number) { const all = super.at(alpha); if (all) { const p = all[all.length - 1]!; p.far = p.was + (p.far - p.was) * alpha; } return all; }
}
/** 0..1 how much of what came last there is to be seen, no matter how often they have taken something else into their hands for it. */
export function latest(all: readonly Phase<unknown>[] | undefined): number {
  let rest = 1;
  if (all) for (let i = all.length - 1; i >= 0 && all[i]!.it === all[all.length - 1]!.it; i--) rest *= 1 - all[i]!.into;
  return all ? 1 - rest : 1;
}
/** Nothing moves as many metres in a tick without being somewhere else altogether. */
const LEAP = 0.5;
/** 0..1 how much of anything there is to be seen in all. */
export function shows<T>(all: readonly Phase<T>[] | undefined, nothing: T, ease: (k: number) => number): number {
  let k = 0;
  if (all) for (const p of all) k += ((p.it === nothing ? 0 : 1) - k) * ease(p.into);
  return k;
}
