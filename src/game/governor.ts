import { PRESETS, type Engine } from '../render/engine.ts';
import type { Settings, Tier } from './settings.ts';

const ORDER: Tier[] = ['lowest', 'low', 'medium', 'high', 'ultra'];

/** First guess from the name of the graphics device, with a word of advice when it is a slow one. */
export function judge(name: string, phone = false): { tier: Tier; warning: string | null } {
  const n = name.toLowerCase();
  // better to start plain and stay smooth: phones do not tell how busy their graphics chip is
  if (phone) return { tier: /apple|adreno.* [78]\d\d|immortalis|mali-g(7[1-9]|6[1-9]\d|[79]\d\d)|xclipse/.test(n) ? 'low' : 'lowest', warning: null };
  if (/swiftshader|llvmpipe|software|basic render/.test(n)) return { tier: 'low', warning: 'Your browser draws without the graphics card, so this will be slow. Look for "hardware acceleration" in the browser settings.' };
  if (/radeon rx|geforce|rtx|gtx|quadro|radeon pro|arc\(tm\)|arc a|arc b|apple m/.test(n)) return { tier: 'high', warning: null };
  if (/radeon(\(tm\))? graphics|raphael|renoir|cezanne|phoenix|mendocino|intel|iris|uhd|adreno|mali|powervr/.test(n)) return { tier: 'low', warning: 'Your browser uses the small graphics chip inside the processor. If this computer also has a graphics card, let the browser use that one for a far better picture.' };
  return { tier: 'medium', warning: null };
}

/**
 * Watches the frame rate. A short dip is no reason to touch the picture, a lasting one is. Resolution bends first
 * because nobody notices a few percent; if that is not enough, or if there is plenty of room, automatic mode moves
 * to another quality tier.
 */
export class Governor {
  tier: Tier;
  /** Smoothed frames per second. */
  fps = 60;
  private readonly engine: Engine;
  private readonly settings: Settings;
  private readonly changed: () => void;
  private sum = 0;
  private n = 0;
  private slow = 0;
  private easy = 0;
  private hold = 4;
  /** Tier that turned out too heavy; not tried again during this visit. */
  private ceiling = ORDER.length;
  /** Frames per second to stay above; play is meant to run at 40 or more. */
  readonly least = 47;
  /** Somebody wears a headset, which looks after its own picture. */
  resting = false;

  constructor(engine: Engine, settings: Settings, start: Tier, changed: () => void) {
    this.engine = engine; this.settings = settings; this.changed = changed;
    this.tier = settings.quality === 'auto' ? settings.auto ?? start : settings.quality;
  }
  private get automatic() { return this.settings.quality === 'auto'; }

  /** Applies a changed setting. */
  apply() {
    const want = this.automatic ? this.tier : (this.settings.quality as Tier);
    if (this.resting) return;
    if (want !== this.tier || this.engine.quality.near !== PRESETS[want].near) this.use(want);
  }
  private use(t: Tier) {
    this.tier = t;
    this.engine.dynamicScale = 1;
    this.engine.setQuality(PRESETS[t]);
    this.hold = 3;
    this.slow = this.easy = 0;
    if (this.automatic) { this.settings.auto = t; this.changed(); }
  }

  /** ms: duration of the last frame. */
  tick(ms: number, busy: boolean) {
    if (ms > 400) return; // hidden tab, breakpoint
    this.fps += (1000 / Math.max(ms, 0.5) - this.fps) * 0.04;
    if (this.resting) return;
    this.sum += ms;
    this.n++;
    if (this.sum < 500) return;
    const avg = this.sum / this.n, e = this.engine, gpu = e.timer.total;
    this.sum = this.n = 0;
    if (this.hold > 0 || busy) { this.hold -= 0.5; return; }
    const rate = 1000 / avg, min = this.automatic ? 0.72 : 0.6, i = ORDER.indexOf(this.tier);
    if (rate < this.least) {
      this.easy = 0;
      if (++this.slow < 2 && rate > 30) return;
      const bound = gpu === 0 || gpu > avg * 0.6; // fewer pixels only help a busy graphics card
      if (bound && e.dynamicScale > min + 0.01) { e.dynamicScale = Math.max(min, Math.round((e.dynamicScale - (rate < 42 ? 0.12 : 0.06)) * 50) / 50); this.hold = 0.5; }
      else if (this.automatic && this.slow >= 4 && i > 0) { this.ceiling = i; this.use(ORDER[i - 1]!); }
      return;
    }
    this.slow = 0;
    const room = gpu > 0 ? gpu < 9 : rate > 100;
    if (!room) { this.easy = 0; return; }
    this.easy++;
    if (e.dynamicScale < 1) { if (this.easy >= 6) { e.dynamicScale = Math.min(1, Math.round((e.dynamicScale + 0.06) * 50) / 50); this.easy = 3; } }
    else if (this.automatic && this.easy >= 16 && i < ORDER.indexOf('high') && i + 1 < this.ceiling && gpu > 0 && gpu < 5) this.use(ORDER[i + 1]!);
  }
}
