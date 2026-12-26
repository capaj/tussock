// The smallest building blocks of every page. Nothing in here may need the game.

/** How large the interface is, in pixels, while it is shown in a headset. That has no window whose size it could take. As in the stylesheet. */
export const SHEET = { w: 1400, h: 860 } as const;
/** So much larger than usual it can be made on there, at most: then the list of everything there is still fits beside the satchel. Whoever wants more of it gets a larger sheet. */
export const LARGEST = 1.2;
/** Is the interface shown in a headset? */
export const headset = () => document.documentElement.classList.contains('worn');
/** How much room there is for the interface: the window of the page, or in a headset a sheet of its own. */
export const bounds = (): { readonly w: number; readonly h: number } => (headset() ? SHEET : { w: innerWidth, h: innerHeight });

/** Laying out a list of hundreds of things takes longer than a picture for a headset may take. There it begins with so many, and gets a few more whenever somebody comes close to its end. */
export const SOME = 40, MORE = 15;
export const ending = (list: HTMLElement) => headset() && list.scrollTop + 2 * list.clientHeight > list.scrollHeight;

type Child = Node | string | null | undefined | false;
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (tag === 'input' && headset()) (e as HTMLInputElement).inputMode = 'none'; // the keyboard of the system must not come up in there
  for (const k of kids) if (k) e.append(k);
  return e;
}
/** Hides something, or shows it again. The page is laid out anew even if it is told to hide what is hidden, so it is told only once. */
export const hide = (e: HTMLElement, off: boolean) => { if (e.hidden !== off) e.hidden = off; };
export const button = (text: string, cls: string, act: () => void): HTMLButtonElement => { const b = h('button', cls, text); b.type = 'button'; b.addEventListener('click', act); return b; };
export function svg(view: string, inner: string, cls = ''): SVGSVGElement { const t = document.createElement('template'); t.innerHTML = `<svg viewBox="${view}" class="${cls}" aria-hidden="true">${inner}</svg>`; return t.content.firstChild as SVGSVGElement; }

export function choice<T extends string>(options: [T, string][], now: T, act: (v: T) => void): HTMLElement {
  const w = h('div', 'pick');
  w.setAttribute('role', 'radiogroup');
  const mark = (v: T) => { for (const b of w.children) { const on = (b as HTMLElement).dataset.v === v; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); } };
  for (const [v, name] of options) { const b = button(name, '', () => { mark(v); act(v); }); b.dataset.v = v; b.setAttribute('role', 'radio'); w.append(b); }
  mark(now);
  return w;
}

export const ago = (t: number) => { const m = (Date.now() - t) / 60000; return m < 2 ? 'just now' : m < 90 ? `${Math.round(m)} minutes ago` : m < 36 * 60 ? `${Math.round(m / 60)} hours ago` : `${Math.round(m / 1440)} days ago`; };

const A = ['Fern', 'Lark', 'Moss', 'Heron', 'Bracken', 'Amber', 'Thistle', 'Rowan', 'Silver', 'Otter', 'Mallow', 'Sorrel', 'Curlew', 'Juniper'], Z = ['hollow', 'moor', 'water', 'fell', 'reach', 'holt', 'combe', 'garth', 'meadow', 'stead', 'ridge', 'mere'];
export const pick = (l: string[]) => l[Math.floor(Math.random() * l.length)]!;
/** A name for a world nobody has named yet. */
export const someLand = () => pick(A) + pick(Z);
