import { same } from '../entity/look.ts';
import { loadSettings, lookOf, storeSettings, wear } from '../game/settings.ts';
import { button, h } from '../ui/h.ts';
import { field, sheet } from './sheets.ts';

// Whoever looks at this page: what they are called and what they look like in the game. Both are kept where the game looks for them as well.

export const settings = loadSettings();

/** What they are called from now on. */
export function call(name: string) {
  settings.name = name.trim().slice(0, 20);
  storeSettings(settings);
  for (const i of document.querySelectorAll<HTMLInputElement>('.name')) if (i !== document.activeElement) i.value = settings.name;
}
/** A field for that, which may begin with a suggestion. */
export function named(name = settings.name): HTMLInputElement {
  const i = field(name, 20, 'Your name');
  i.classList.add('name');
  if (settings.name) i.dataset.known = '';
  i.addEventListener('change', () => call(i.value));
  return i;
}

// ------------------------------------------------------------------ what they look like

/** The last picture of them. Most visits do without a renderer thanks to it. */
const KEPT = 'tussock.face';
/** They were on their way to the wardrobe when the page had to be loaded again. */
const AGAIN = 'tussock.wardrobe';
const root = document.documentElement;
root.classList.toggle('touch', matchMedia('(pointer: coarse)').matches); // the wardrobe is made for fingers as well
let last: { of: string; url: string } | null = null, busy = false;
try { last = JSON.parse(localStorage.getItem(KEPT) ?? 'null') as typeof last; } catch { /* then a new one is taken */ }

/** Shows what they look like wherever the page has a place for it. */
export function hang() {
  const of = settings.look.join();
  if (last?.of === of) { root.style.setProperty('--face', `url(${last.url})`); root.classList.add('faced'); return; }
  if (busy) return;
  busy = true;
  void import('./wardrobe.ts').then(({ sketch }) => sketch(lookOf(settings))).then((c) => {
    last = { of, url: c.toDataURL('image/webp', 0.9) };
    try { localStorage.setItem(KEPT, JSON.stringify(last)); } catch { /* private windows may refuse */ }
    busy = false;
    hang();
  }, () => { busy = false; }); // without a picture there is still a place to press
}

/** Lets them choose. */
async function change() {
  root.classList.add('waits');
  try {
    const { wardrobe } = await import('./wardrobe.ts');
    // whoever has looked at themselves and left it at that has chosen, too
    wardrobe(lookOf(settings), (look) => { if (!settings.since || !same(look, lookOf(settings))) wear(settings, look); hang(); });
  } catch (e) {
    console.error(e);
    const blind = /webgl/i.test(String(e)), close = button('Close', 'btn', () => d.close());
    // its files are gone when Tussock was updated after this page was opened. Asking for them once more is no use: Chrome remembers for as long as the page lives that they were missing
    const d = sheet('Your look', h('p', '', blind ? 'This browser cannot draw you, and the game needs the same from it: WebGL 2. Try a current one with hardware acceleration turned on.' : 'The wardrobe did not arrive. Load this page again, then it should.'),
      h('div', 'acts', close, blind ? null : button('Load again', 'btn main', () => { sessionStorage.setItem(AGAIN, '1'); location.reload(); })));
  }
  root.classList.remove('waits');
}
/** Whoever has loaded the page again for the wardrobe does not have to press once more. */
export function resume() {
  if (!sessionStorage.getItem(AGAIN)) return;
  sessionStorage.removeItem(AGAIN);
  void change();
}
/** Both together: a small picture of them, which opens the wardrobe when it is pressed, and next to it their name. */
export function self(label: string, name = named()): HTMLElement {
  const b = button('', 'face', () => void change());
  b.append(h('span', '', 'Change'));
  b.setAttribute('aria-label', 'Change your look');
  return h('div', 'self', b, h('label', '', h('span', '', label), name));
}
