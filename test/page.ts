import { vi } from 'vitest';

/*
 * As much of a browser's page as the windows of the game need to be tried without one: elements in a tree that can be looked up and hear of
 * what happens to them. Nothing is measured, laid out or drawn.
 */

export class Happening {
  readonly type: string;
  target: El | null = null;
  defaultPrevented = false;
  stopped = false;
  readonly isTrusted = true;
  readonly detail: number = 1;
  constructor(type: string, more: object = {}) { this.type = type; Object.assign(this, more); }
  preventDefault() { this.defaultPrevented = true; }
  stopPropagation() { this.stopped = true; }
}
type Hear = (e: Happening) => void;
type Kid = El | string;

/** `tag`, `.class`, `[data-x]` and `[data-x=y]`, any of them together, several with commas between, `:scope >` for children only. */
const fits = (e: El, one: string) => [...one.matchAll(/([a-z0-9-]+)|\.([\w-]+)|\[data-([\w-]+)(?:=([^\]]+))?\]|:not\(\.([\w-]+)\)|(:[\w-]+)/gi)].every(([, tag, cls, data, is, not, odd]) => (tag ? e.tagName === tag.toUpperCase() : cls ? e.classList.contains(cls) : data ? data in e.dataset && (is === undefined || e.dataset[data] === is) : not ? !e.classList.contains(not) : !odd));

export class El {
  readonly tagName: string;
  className = '';
  parent: El | null = null;
  kids: Kid[] = [];
  readonly dataset: Record<string, string> = {};
  readonly attributes = new Map<string, string>();
  readonly style = new Proxy({ setProperty: () => {}, removeProperty: () => {} } as Record<string, unknown>, { get: (t, k) => t[k as string] ?? '' });
  hidden = false; disabled = false; value = ''; title = ''; type = ''; placeholder = ''; maxLength = 0; scrollTop = 0;
  readonly scrollHeight = 0; readonly clientHeight = 0; readonly clientWidth = 1440; readonly offsetWidth = 600; readonly offsetHeight = 400;
  private readonly ears = new Map<string, { hear: Hear; first: boolean }[]>();
  constructor(tag: string) { this.tagName = tag.toUpperCase(); }

  get classList() {
    const all = () => this.className.split(/\s+/).filter(Boolean), put = (l: string[]) => { this.className = l.join(' '); };
    return { contains: (c: string) => all().includes(c), add: (...c: string[]) => put([...new Set([...all(), ...c])]), remove: (...c: string[]) => put(all().filter((q) => !c.includes(q))), toggle: (c: string, on = !all().includes(c)) => { put([...all().filter((q) => q !== c), ...(on ? [c] : [])]); return on; } };
  }
  get children() { return this.kids.filter((k): k is El => k instanceof El); }
  get firstElementChild() { return this.children[0] ?? null; }
  get firstChild() { return this.kids[0] ?? null; }
  get isConnected(): boolean { return this === page.body || !!this.parent?.isConnected; }
  get textContent(): string { return this.kids.map((k) => (typeof k === 'string' ? k : k.textContent)).join(''); }
  set textContent(t: string) { this.replaceChildren(...(t ? [t] : [])); }
  setAttribute(k: string, v: string) { this.attributes.set(k, v); }
  getAttribute(k: string) { return this.attributes.get(k) ?? null; }

  private adopt(l: Kid[]) { for (const k of l) if (k instanceof El) { k.remove(); k.parent = this; } return l; }
  append(...l: Kid[]) { this.kids.push(...this.adopt(l)); }
  prepend(...l: Kid[]) { this.kids.unshift(...this.adopt(l)); }
  after(...l: El[]) { for (const e of l.reverse()) this.parent?.insertBefore(e, this.parent.children[this.parent.children.indexOf(this) + 1] ?? null); }
  insertBefore(e: El, at: El | null) { this.adopt([e]); const i = at ? this.kids.indexOf(at) : -1; this.kids.splice(i < 0 ? this.kids.length : i, 0, e); return e; }
  replaceChildren(...l: Kid[]) { for (const k of this.children) k.parent = null; this.kids = []; this.append(...l); }
  remove() { if (this.parent) this.parent.kids = this.parent.kids.filter((k) => k !== this); this.parent = null; }
  contains(e: El | null): boolean { for (let q = e; q; q = q.parent) if (q === this) return true; return false; }
  matches(what: string) { return what.split(',').some((one) => fits(this, one.trim())); }
  closest(what: string): El | null { for (let q: El | null = this; q; q = q.parent) if (q.matches(what)) return q; return null; }
  querySelectorAll(what: string): El[] {
    const near = /^:scope\s*>\s*(.+)$/.exec(what);
    if (near) return this.children.filter((k) => k.matches(near[1]!));
    return this.children.flatMap((k) => [...(k.matches(what) ? [k] : []), ...k.querySelectorAll(what)]);
  }
  querySelector(what: string) { return this.querySelectorAll(what)[0] ?? null; }

  addEventListener(type: string, hear: Hear, how?: boolean | { capture?: boolean }) { const l = this.ears.get(type) ?? []; l.push({ hear, first: how === true || (typeof how === 'object' && !!how.capture) }); this.ears.set(type, l); }
  removeEventListener(type: string, hear: Hear) { this.ears.set(type, (this.ears.get(type) ?? []).filter((e) => e.hear !== hear)); }
  /** Something happens to it, and to all that it lies in. */
  meet(type: string, more: object = {}, rises = true): Happening {
    const e = new Happening(type, { shiftKey: false, ctrlKey: false, button: 0, buttons: 0, clientX: 0, clientY: 0, ...more });
    e.target = this;
    const path: El[] = [];
    for (let q: El | null = this; q; q = q.parent) path.push(q);
    path.push(page.window);
    const tell = (l: El[], first: boolean) => { for (const q of l) { for (const { hear, first: f } of [...(q.ears.get(type) ?? [])]) if (f === first) hear(e); if (e.stopped) return; } };
    tell([...path].reverse(), true);
    if (!e.stopped) tell(rises ? path : [this], false);
    return e;
  }
  dispatchEvent(e: Happening) { this.meet(e.type, e); return !e.defaultPrevented; }
  click() { this.meet('click', { isTrusted: false }); }
  focus() { page.activeElement = this; }
  blur() { if (page.activeElement === this) page.activeElement = null; }
  select() {}
  scrollIntoView() {}
  getBoundingClientRect() { return { x: 0, y: 0, left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
}
class Button extends El {}
class Input extends El {}
/** Drawings come as text, of which only the outermost element matters. */
class Template extends El {
  content = { firstChild: null as El | null };
  set innerHTML(t: string) { const [, tag = 'svg'] = /<([a-z]+)/.exec(t) ?? [], e = new El(tag); e.className = /class="([^"]*)"/.exec(t)?.[1] ?? ''; this.content.firstChild = e; }
}

const make = (tag: string): El => (tag === 'button' ? new Button(tag) : tag === 'input' ? new Input(tag) : tag === 'template' ? new Template(tag) : new El(tag));
export const page = { window: new El('window'), body: new El('body'), documentElement: new El('html'), activeElement: null as El | null, createElement: make, elementFromPoint: () => null, querySelector: () => null, addEventListener: (_type: string, _hear: unknown) => {} };

/** Puts the page where the windows look for one. Everything is taken away again by `vi.unstubAllGlobals`. */
export function openPage() {
  const store = new Map<string, string>(), { window } = page;
  page.body = new El('body'); page.activeElement = null;
  const all = {
    document: page, HTMLElement: El, HTMLInputElement: Input, HTMLButtonElement: Button, Element: El, innerWidth: 1440, innerHeight: 900,
    addEventListener: (t: string, f: Hear) => window.addEventListener(t, f), removeEventListener: (t: string, f: Hear) => window.removeEventListener(t, f),
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); } }, getComputedStyle: () => ({ fontSize: '16px' }),
    IntersectionObserver: class { observe() {} }, requestAnimationFrame: () => 0,
  };
  for (const [k, v] of Object.entries(all)) vi.stubGlobal(k, v);
  vi.stubGlobal('window', { ...all, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), dispatchEvent: () => true });
  return page;
}
