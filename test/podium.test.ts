import sharp from 'sharp';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clamp, Rng } from '../src/core/math.ts';
import { MATERIALS } from '../src/data/materials.ts';
import { dressed } from '../src/entity/clothes.ts';
import { AVATARS, EXTRAS, WEARS, surprise } from '../src/entity/look.ts';
import { Sitter, type Part } from '../src/entity/sitter.ts';
import type { Scene, Studio } from '../src/render/studio.ts';
import { CLOTH } from '../src/render/swatches.ts';
import { Podium } from '../src/site/podium.ts';

/** Windows, and what the rules of wardrobe.css leave of them: where the part begins into which people have to fit, its size, and how much further down the picture goes. */
const desk = (w: number, h: number) => { const em = clamp(Math.min(0.01744 * h, 0.01271 * w), 11, 33); return { w, h, left: 33.7 * em, high: h - 2.6 * em, rim: 2.6 * em }; };
const hand = (w: number, h: number) => { const em = clamp(Math.min(0.03375 * h, 0.016875 * w), 11, 21.5); return { w, h, left: 39.6 * em, high: h - 1.6 * em, rim: 1.6 * em }; };
const held = (w: number, h: number) => { const em = clamp(0.041 * w, 14, 24); return { w, h, left: 0, high: 0.46 * h - 1.8 * em, rim: 3 * em }; };
const WINDOWS = { laptop: desk(1440, 900), wide: desk(3440, 1440), wider: desk(5120, 1440), half: desk(860, 1000), large: desk(6016, 3384), phone: hand(844, 390), 'small phone': hand(667, 375), upright: held(390, 844), 'upright and small': held(360, 640), tablet: held(820, 1180) };

/** Lets somebody stand there for a while. What the lens then sees, and where the photograph lies. */
function stand(at: (typeof WINDOWS)['laptop'], part: Part = 'whole', fps = 60) {
  let next: (at: number) => void = () => {}, seen = {} as Scene, size: [number, number] = [0, 0], now = 0;
  vi.stubGlobal('requestAnimationFrame', (f: typeof next) => { next = f; return 1; });
  vi.stubGlobal('devicePixelRatio', 1);
  vi.stubGlobal('innerWidth', at.w);
  const canvas = { width: 0, height: 0, clientWidth: at.w - at.left, clientHeight: at.high + at.rim, parentElement: { clientHeight: at.high, offsetLeft: at.left } }, stage = { offsetWidth: 1600, style: { transform: '' } };
  const studio = { fit: (w: number, h: number) => { canvas.width = w; canvas.height = h; }, film: (_: unknown, s: Scene, w: number, h: number) => { seen = s; size = [w, h]; } };
  const p = new Podium(studio as unknown as Studio, canvas as unknown as HTMLCanvasElement, stage as unknown as HTMLElement);
  p.begin(true);
  p.show(part);
  for (let i = 0; i < fps * 3; i++) next((now += 1000 / fps));
  const [x, y, k] = stage.style.transform.match(/-?[\d.]+/g)!.map(Number) as [number, number, number], eye = seen.y + seen.over;
  /** Where something is in the window: so high, so far to the side and so much closer to the camera than the middle of them. */
  const spot = (up: number, side = 0, near = 0) => { const t = seen.far / (seen.far - near), px = canvas.clientHeight / (2 * seen.up); return [at.left + canvas.clientWidth / 2 + side * t * px, (seen.y + seen.up - eye - (up - eye) * t) * px] as const; };
  return { seen, size, spot, photo: { x, y, wide: 1600 * k } };
}
afterEach(() => { vi.unstubAllGlobals(); });

describe('the stage of the page with the public servers', () => {
  it('shows all of somebody in every window, and their head from close up', () => {
    for (const [name, at] of Object.entries(WINDOWS)) {
      const { spot } = stand(at), close = stand(at, 'head');
      for (const near of [-0.25, 0.25]) {
        expect(spot(2, 0, near)[1], name).toBeGreaterThan(0);
        expect(spot(0, 0, near)[1], name).toBeLessThan(at.high);
        for (const side of [-0.5, 0.5]) { const x = spot(1, side, near)[0]; expect(x, name).toBeGreaterThan(at.left); expect(x, name).toBeLessThan(at.w); }
      }
      expect(close.spot(2)[1], name).toBeGreaterThan(0);
      expect(close.spot(1.45)[1], name).toBeLessThan(at.high);
      expect(close.spot(1.45)[1] - close.spot(2)[1], name).toBeGreaterThan((spot(1.45)[1] - spot(2)[1]) * 1.4);
    }
  });
  it('has a photograph behind it that covers the whole window', async () => {
    const m = await sharp('src/site/stage.avif').metadata();
    for (const [name, at] of Object.entries(WINDOWS)) for (const part of ['whole', 'head'] as const) {
      const { photo } = stand(at, part);
      expect(photo.x, name).toBeLessThanOrEqual(0.1);
      expect(photo.x + photo.wide, name).toBeGreaterThanOrEqual(at.w - 0.1);
      expect(photo.y, name).toBeLessThanOrEqual(0);
      expect(photo.y + (photo.wide * m.height) / m.width, name).toBeGreaterThanOrEqual(at.high + at.rim);
    }
  });
  it('and they stand on the planks in it', () => {
    let fits = 0;
    for (const [name, at] of Object.entries(WINDOWS)) {
      const { seen, spot, photo } = stand(at), metre = photo.wide / 1.85; // for each metre of distance, see tools/stage.mjs
      if (photo.x > -1 || photo.x + photo.wide < at.w + 1) continue; // stretched, because the window is so wide
      fits++;
      expect(seen.y + seen.over, name).toBeCloseTo(1.25, 2);
      expect(Math.abs(photo.y + metre * (0.29 + 1.25 / seen.far) - spot(0)[1]), name).toBeLessThan(2);
      expect(Math.abs(photo.x + photo.wide / 2 - spot(0)[0]), name).toBeLessThan(1);
    }
    expect(fits).toBeGreaterThan(6);
  });
  it('takes smaller pictures where they take too long, but never tiny ones', () => {
    const quick = stand(WINDOWS.laptop).size, slow = stand(WINDOWS.laptop, 'whole', 20).size;
    expect(quick[1]).toBe(1600);
    expect(slow[1]).toBeLessThan(quick[1] * 0.85);
    expect(slow[1]).toBeGreaterThan(quick[1] * 0.3);
    expect(slow[0] / slow[1]).toBeCloseTo(quick[0] / quick[1], 1);
  });
  it('has the stuff that every piece of clothing is made of', () => {
    const rng = new Rng(8), dice = () => rng.next(), all = (1 << EXTRAS.length) - 1, looks = [...AVATARS.map((a) => a.look), ...Array.from({ length: 1500 }, () => surprise(dice)), ...WEARS.map((_, wear) => ({ ...AVATARS[0]!.look, wear, more: all }))], used = new Set<string>();
    for (const l of looks) for (const p of dressed([null, null, null, null], l).pieces) if (p.skin.layer >= 0) used.add(MATERIALS[p.skin.layer]!.name);
    expect([...used].sort()).toEqual([...CLOTH].sort());
  });
});

describe('somebody who stands for their picture', () => {
  class Someone extends Sitter {
    private t = 0;
    wear() {}
    clear() {}
    begin() {}
    /** Goes on for so many seconds. */
    wait(s: number) { let o = this.stand(0, 0, 0, 0, 0, 0); for (let i = 0; i < s * 60; i++) { this.move((this.t += 1 / 60), 1 / 60); o = this.stand(0, 0, 0, 0, 0, 1 / 60); } return o; }
    get side() { return this.away; }
  }
  const FRONT = -0.36;
  it('shows their back for a moment, and then their face again', () => {
    const s = new Someone();
    s.wait(1);
    expect(s.side).toBeCloseTo(FRONT, 2);
    s.glance(); s.wait(1.5);
    expect(s.side).toBeGreaterThan(2);
    s.wait(3);
    expect(s.side).toBeCloseTo(FRONT, 1);
  });
  it('can be turned, keeps going for a while, and stays like that until something else is looked at', () => {
    const s = new Someone();
    s.wait(0.2);
    s.hold(true);
    for (let i = 0; i < 20; i++) { s.turn(0.15, 1 / 60); s.wait(1 / 60); }
    const there = s.side;
    expect(there).toBeCloseTo(FRONT + 3, 1);
    s.hold(false); s.wait(4);
    const rest = s.side;
    expect(rest).toBeGreaterThan(there + 0.5);
    s.wait(5);
    expect(s.side).toBeCloseTo(rest, 2);
    s.show('head'); s.wait(3); // the short way round
    expect(Math.cos(s.side - FRONT)).toBeCloseTo(1, 2);
    expect(Math.abs(s.side - rest)).toBeLessThan(Math.PI + 0.1);
  });
  it('stays in the hand of whoever turns them while they show their back', () => {
    const s = new Someone();
    s.wait(0.2); s.glance(); s.wait(1.5);
    const there = s.side;
    s.hold(true); s.wait(5);
    expect(s.side).toBeCloseTo(there, 5);
  });
  it('waves once', () => {
    const s = new Someone();
    s.wait(1);
    s.greet();
    expect(s.wait(1).greet).toBeGreaterThan(0.9);
    expect(s.wait(2).greet).toBe(0);
  });
});
