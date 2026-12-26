/** Numbers the browser never gets to by itself, so that nobody takes one of ours for one of its own. */
const FAR = 2 ** 40;
/** So many ms the browser may stay silent before the headset speaks in its place. */
const PATIENCE = 250;

/**
 * The browser says when a picture is due, and whatever moves on the page waits for that. But it believes that nobody sees a page behind which somebody wears a headset, and
 * falls silent. Then the headset says it. A headset on the cable of a computer leaves the page visible, and there the browser goes on by itself.
 */
export class Pulse {
  private readonly own = { ask: requestAnimationFrame, drop: cancelAnimationFrame };
  private readonly all = new Map<number, { readonly f: FrameRequestCallback; readonly id: number }>();
  private last = FAR;
  private heard = performance.now();

  /** From here on it hears of everybody who waits, because those who wait when the browser falls silent would never be told. */
  constructor() {
    const { own, all } = this;
    globalThis.requestAnimationFrame = (f) => {
      const n = ++this.last;
      all.set(n, { f, id: own.ask.call(globalThis, (now) => { this.heard = performance.now(); if (all.delete(n)) f(now); }) });
      return n;
    };
    globalThis.cancelAnimationFrame = (n) => { own.drop.call(globalThis, all.get(n)?.id ?? n); all.delete(n); };
  }
  /** The headset shows a picture. Whoever asks for the next one in there gets the next one. */
  beat(now: number) {
    if (performance.now() - this.heard < PATIENCE) return;
    for (const [n, { f, id }] of [...this.all]) {
      if (!this.all.delete(n)) continue; // somebody before it no longer wants it
      this.own.drop.call(globalThis, id);
      try { f(now); } catch (e) { console.error(e); }
    }
  }
}
