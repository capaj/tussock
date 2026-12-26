import type { WebGLRenderer } from 'three';
import type { Ticket } from '../net/join.ts';

/** Is this the browser of a headset? There the page hangs in front of the player like a screen, until they ask for more. */
export const inHeadset = () => typeof navigator !== 'undefined' && /OculusBrowser|PicoBrowser|Wolvic|Quest \d/i.test(navigator.userAgent);
/** What the browser is asked for: a room whose floor is known, and to draw straight into the pictures of the headset. */
export const ASKS: XRSessionInit = { requiredFeatures: ['local-floor'], optionalFeatures: ['layers'] };

/** Where somebody waits who wears the headset already while the world is still being made. */
export interface Room {
  /** Draws there, and in the world after that. */
  readonly renderer: WebGLRenderer;
  /** How far everything is, 0..1, and what is being done. */
  tell(share: number, text: string): void;
  /** Nothing will come of it. The room says why, and leads back to the choice. */
  fail(why: string): void;
  /** Gives the headset away to the world. Null when they have taken it off. */
  hand(): XRSession | null;
}
/** The way in through the store of Meta. There the page is an app: it has no window, begins with the headset on, and has a room of its own between the worlds, see headset/lobby.ts. */
export const launch: { app: boolean; room: Room | null } = { app: false, room: null };
/** Raising the world takes this much of the wait. The rest is getting everything ready for two eyes. */
export const RAISED = 0.6;

const KEY = 'tussock.app';
/** Does this page run as that app? It says so in the address it begins with, and pages after that remember it. */
export function isApp(): boolean {
  const asked = new URLSearchParams(location.search).has('app');
  let kept = false;
  try { if (asked) sessionStorage.setItem(KEY, '1'); kept = sessionStorage.getItem(KEY) !== null; } catch { /* then only the address knows */ }
  return (launch.app = inHeadset() && !!navigator.xr && (asked || kept));
}
/** The room between the worlds. Whoever leaves one goes there. */
export const between = () => `${location.pathname}?app`;
/** Where those go who leave a server or did not get in. The page with all public servers can ask for whatever was missing, but that is nothing for the app. */
export const homeOf = (t: Ticket) => (launch.app ? between() : t.home && t.host.slice(t.host.indexOf('/')));

/** They were in VR when the page before this one led here, as they are after leaving a world. Some headsets then let them go on without a click. */
export const granted = { yes: false };
if (inHeadset()) navigator.xr?.addEventListener('sessiongranted', () => { granted.yes = true; });
/** Opening the app counts as a click, but not for long. */
export const askNow = () => navigator.xr!.requestSession('immersive-vr', ASKS).catch((e: unknown) => { console.warn('no headset yet:', e); return null; });
