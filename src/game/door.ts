import type { Headset, Lent } from '../headset/headset.ts';
import { look } from '../net/join.ts';

/** Is this the browser of a headset? There the page hangs in front of the player like a screen, until they ask for more. */
export const inHeadset = () => typeof navigator !== 'undefined' && /OculusBrowser|PicoBrowser|Wolvic|Quest \d/i.test(navigator.userAgent);
/** The public servers, for whoever needs a page with https. */
const PUBLIC = 'tussock.capaj.workers.dev';
/** They were in VR when the page before this one led here, as it does after a server has started over. Some headsets then let them go on without a click. */
let granted = false;
if (inHeadset()) navigator.xr?.addEventListener('sessiongranted', () => { granted = true; });

/**
 * The way into the world with a headset on. Hardly anybody has one, so everything behind this door is only loaded where there is a chance that somebody wants to go through it.
 */
export class Door {
  /** 'shut': there is no headset, or no way to it. 'warm': everything is being prepared. 'open': a click is enough. 'on': somebody wears it. */
  state: 'shut' | 'warm' | 'open' | 'on' = 'shut';
  /** What stands in the way, as a sentence. Only told on a headset: nobody else wonders. */
  no: string | null = null;
  /** How far the preparations are, 0..1. */
  share = 0;
  /** This page runs on a headset. */
  readonly here = inHeadset();
  /** The page came in a way that browsers show no VR in, but whoever sent it has it in the right one as well. */
  aside = false;
  /** Called whenever any of that has changed. */
  onChange: () => void = () => {};
  private head: Headset | null = null;
  private asked = false;
  private readonly o: Omit<Lent, 'here' | 'changed'>;
  private readonly say: (text: string) => void;

  constructor(o: Door['o']) {
    this.o = o; this.say = (text) => o.ui.say(text);
    if (this.here && !navigator.xr) this.no = isSecureContext ? 'This browser cannot show the world in VR. It may need an update' : `Browsers only show VR on pages with https, and this one came without. The public servers have it, at ${PUBLIC}`;
    if (this.here && !isSecureContext) void look().then((l) => { if (!l?.safe) return; this.aside = true; this.no = 'Browsers only show VR on pages with https. This server has one too, but yours has never heard of the server and will warn you: choose Advanced, then Proceed'; this.onChange(); });
    navigator.xr?.addEventListener('devicechange', () => { if (this.state === 'shut') void this.look(); });
  }
  private set(state: Door['state'], share = this.share) { this.state = state; this.share = share; this.onChange(); }

  /** Looks whether there is a headset, and prepares everything for it. The world has to be on screen by then. */
  async look() {
    if (this.asked || this.state !== 'shut' || !navigator.xr) return;
    this.asked = true;
    try {
      // a headset that lies in the dark says that it cannot do it, and is asked again when somebody presses the button
      // phones say yes as well, for viewers made of cardboard, and those have no hands to play with
      if (!this.here && (/Mobile/.test(navigator.userAgent) || !(await navigator.xr.isSessionSupported('immersive-vr')))) return;
      const { Headset } = await import('../headset/headset.ts');
      this.head ??= new Headset({ ...this.o, here: this.here, changed: () => { this.set(this.head!.on ? 'on' : 'open'); if (!this.head!.on) this.offer(); } });
      // on a headset that takes a while, and while somebody waits for a picture is no time for it
      if (this.here) { this.set('warm', 0); await this.head.prepare((k) => this.set('warm', k)); }
      this.set('open', 1);
      if (granted && !(await this.head.enter())) return;
      this.offer();
    } catch (e) { console.error('headset:', e); this.set('shut'); } finally { this.asked = false; }
  }
  /** Some browsers have a button of their own for this, beside the address. */
  private offer() {
    const xr = navigator.xr as (XRSystem & { offerSession?(mode: XRSessionMode, o?: XRSessionInit): Promise<XRSession> }) | undefined;
    if (!xr?.offerSession) return;
    void import('../headset/headset.ts').then(({ ASKS }) => xr.offerSession!('immersive-vr', ASKS)).then((s) => this.enter(s), () => { /* somebody has pressed our button instead */ });
  }

  /** Straight out of a click. */
  async enter(offered?: XRSession) {
    const { head } = this;
    if (!head || head.busy) return;
    const why = await head.enter(offered);
    if (why) { this.say(why); this.offer(); }
    this.onChange();
  }
  /** Takes the headset off, for whatever a page can only do without one. */
  async leave() { await this.head?.leave(); }
  /** The headset says when a picture is due. */
  get on() { return !!this.head?.on; }
  /** How it went the last time, for whoever wonders. */
  get last() { return this.head?.last ?? ''; }
  /** Somebody wears it or is just putting it on, and so the browser believes that nobody looks at this page. */
  get busy() { return !!this.head?.busy; }
}
