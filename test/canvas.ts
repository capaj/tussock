import { vi } from 'vitest';
import type { Panel } from '../src/headset/panel.ts';

/** A canvas on which nothing is drawn. It knows what has been written on it, and how often it was painted on. */
export class Canvas {
  width = 0; height = 0;
  wrote: string[] = [];
  private readonly g: object;
  constructor() {
    const kept: Record<string, unknown> = {}, shades = () => ({ addColorStop: () => {} });
    const does: Record<string, unknown> = {
      canvas: this,
      measureText: (t: string) => ({ width: t.length * Number(/(\d+)px/.exec(String(kept.font))?.[1] ?? 16) * 0.5 }), // every letter is half as wide as it is tall
      fillText: (t: string) => { this.wrote.push(t); }, createLinearGradient: shades, createRadialGradient: shades,
    };
    this.g = new Proxy(kept, { get: (t, k) => does[String(k)] ?? t[String(k)] ?? (() => {}) });
  }
  private back = () => {};
  addEventListener(what: string, f: () => void) { if (what === 'contextrestored') this.back = f; }
  /** The browser has taken away what was on it. */
  lose() { this.back(); }
  getContext() { return this.g; }
}
/** Puts canvases where panels look for them. Everything is taken away again by `vi.unstubAllGlobals`. */
export function openCanvas() {
  vi.stubGlobal('document', { createElement: () => new Canvas(), documentElement: {} });
  vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '' }));
  vi.stubGlobal('Path2D', class { ellipse() {} });
}
/** What has been written on a panel since this was last asked, and how often it has been painted on. */
export function watch(p: Panel) {
  const paints = vi.spyOn(p, 'changed'), c = p.canvas as unknown as Canvas;
  c.wrote = [];
  return () => { const l = c.wrote, n = paints.mock.calls.length; c.wrote = []; paints.mockClear(); return { n, text: l.join(' ') }; };
}
