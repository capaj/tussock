import './style.css';
import type { Entry, Listing } from '../cloud/api.ts';
import { loadSettings, storeSettings } from '../game/settings.ts';
import { NEWS, book, someName } from '../net/join.ts';
import { forget, keep, mine, own } from '../net/keys.ts';
import { ago, button, h } from '../ui/h.ts';
import { logo } from '../ui/logo.ts';
import { ask, handed, linkTo, viewOf } from './desk.ts';
import { copier, create, field, introduce, manage } from './sheets.ts';
import { Window } from './window.ts';

// The page with the public servers: all that are open, those of whoever looks at it, and a way to a new one. /s/name is the same page, opened at one of them.

/** Between two looks at the list, in ms. */
const PACE = 15000;
const settings = loadSettings(), invited = /^\/s\/([a-z0-9-]+)\/?$/.exec(location.pathname)?.[1] ?? '';
const HOW = (e: Entry) => `${e.mode === 'creative' ? 'Creative' : e.peaceful ? 'Peaceful survival' : 'Survival'}, day ${e.days + 1}${e.duel ? ', players can hurt each other' : ''}${e.locked ? ', password needed' : ''}`;
const HERE = (e: Entry) => (e.players ? `${e.players} of ${e.most} here` : e.seen ? `Nobody here, last visit ${ago(e.seen)}` : 'Nobody has been here yet');
const full = (e: Entry) => e.players >= e.most;

// ------------------------------------------------------------------ into the game

/** The game reads the ticket as soon as it has loaded, see net/join.ts. */
function enter(e: { id: string }, password = '') {
  book({ host: `${location.host}/s/${e.id}`, name: settings.name, password, home: '/' });
  location.assign('/play/');
}
const call = (name: string) => { settings.name = name.trim().slice(0, 20); storeSettings(settings); for (const i of document.querySelectorAll<HTMLInputElement>('.name')) if (i !== document.activeElement) i.value = settings.name; };
function join(e: Entry) {
  const locked = e.locked && !own(e.id);
  if (settings.name && !locked) enter(e);
  else introduce(e, settings.name, locked, (name, password) => { call(name); enter(e, password); });
}
const change = (e: Entry) => { const m = own(e.id); if (m) manage(e, m, (now) => { if (!now && e.id === invited) location.assign('/'); else void renew(); }); };

// ------------------------------------------------------------------ one of them

/** A server in the list: the view into its world, and what there is to know before one goes in. */
class Place {
  readonly el = h('article', 'place');
  private readonly pane = new Window();
  private readonly name = h('a');
  private readonly how = h('p');
  private readonly here = h('p', 'here');
  private readonly go = button('Join', 'btn main', () => join(this.e));
  private e: Entry;
  /** null = nobody has come close enough yet to see it. */
  private view: string | null = null;
  constructor(e: Entry) {
    this.e = e;
    this.name.href = `/s/${e.id}`;
    this.el.append(this.pane.el, h('div', 'words', h('h3', '', this.name), this.how, this.here), h('div', 'do', ...(own(e.id) ? [button('Settings', 'btn dark', () => change(this.e)), copier('Copy link', 'btn dark', () => linkTo(this.e.id))] : []), this.go));
    eyes.observe(this.el);
    faces.set(this.el, this);
    this.show(e);
  }
  show(e: Entry) {
    this.e = e;
    const put = (n: HTMLElement, text: string) => { if (n.textContent !== text) n.textContent = text; };
    put(this.name, e.name); put(this.how, HOW(e)); put(this.here, HERE(e)); this.here.classList.toggle('busy', e.players > 0); put(this.go, full(e) ? 'Full' : 'Join');
    this.go.disabled = full(e);
    this.go.setAttribute('aria-label', `${this.go.textContent} ${e.name}`);
    if (this.view !== null) this.pane.show(this.view, e.clock, e.players);
  }
  /** Somebody scrolls towards it. */
  look() {
    if (this.view) return;
    this.view = '';
    this.show(this.e);
    void viewOf(this.e.id).then((v) => { this.view = v || null; this.show(this.e); });
  }
}
const faces = new WeakMap<Element, Place>(), places = new Map<string, Place>();
const eyes = new IntersectionObserver((l) => { for (const i of l) if (i.isIntersecting) faces.get(i.target)?.look(); }, { rootMargin: '400px' });
function lay(box: HTMLElement, entries: Entry[]) {
  // what somebody points at stays where it is
  if (box.matches(':hover')) { const at = new Map([...box.children].map((c, i) => [c, i])), was = (e: Entry) => at.get(places.get(e.id)?.el as Element) ?? 999; entries = [...entries].sort((a, b) => was(a) - was(b)); }
  const now = entries.map((e) => { let p = places.get(e.id); if (p) p.show(e); else places.set(e.id, (p = new Place(e))); return p.el; });
  if (now.length !== box.childElementCount || now.some((el, i) => box.children[i] !== el)) box.replaceChildren(...now);
}

// ------------------------------------------------------------------ the page

const found = () => create((id, go) => { if (go) join({ id, locked: false } as Entry); else void renew(); });
const you = (name = settings.name) => { const i = field(name, 20, 'Your name'); i.classList.add('name'); i.addEventListener('change', () => call(i.value)); return i; };

/** The first thing one sees: people around a fire. */
function welcome(): HTMLElement {
  const photo = h('img', 'photo'), title = h('h1'), alone = h('a', 'btn dark', 'Play alone');
  photo.src = '/together.webp'; photo.alt = 'Seven players stand around a campfire at dusk'; photo.width = 1600; photo.height = 900;
  title.style.margin = '0'; title.setAttribute('aria-label', 'Tussock'); title.append(logo());
  alone.href = '/play/';
  return h('header', 'top', photo, h('div', 'wide', h('div', 'words', title, h('p', 'tag', 'Wild country, block by block'),
    h('p', 'lead', 'Create a server and send your friends the link, or join one that is open. It all runs in the browser, there is nothing to install.'), h('div', 'acts', button('Create a server', 'btn main', found), alone))));
}

/** The world somebody was invited to. */
class Invitation {
  readonly el: HTMLElement;
  private readonly pane = new Window();
  private readonly words = h('div', 'words');
  private readonly lead = h('p', 'lead');
  private readonly title = h('h1');
  private readonly go = h('button', 'btn main', 'Join');
  private e: Entry | null = null;
  private view = '';
  constructor() {
    const home = h('a', 'homeward');
    home.href = '/'; home.setAttribute('aria-label', 'All public servers'); home.append(logo());
    this.words.append(home, this.title, this.lead);
    this.go.type = 'submit';
    this.el = h('header', 'top one', this.pane.el, h('div', 'wide', this.words));
    void viewOf(invited).then((v) => { this.view = v; if (this.e) this.show(this.e); });
  }
  show(e: Entry) {
    if (!this.e) this.open(e);
    this.e = e;
    this.title.textContent = e.name;
    this.lead.replaceChildren(HOW(e), h('span', e.players ? 'busy' : '', HERE(e)));
    this.go.disabled = full(e);
    this.go.textContent = full(e) ? 'Full' : 'Join';
    this.pane.show(this.view, e.clock, e.players);
  }
  private open(e: Entry) {
    const name = you(settings.name || someName()), password = field('', 64, 'Whoever invited you knows it'), news = sessionStorage.getItem(NEWS), mineToo = own(e.id), form = h('form');
    sessionStorage.removeItem(NEWS);
    password.type = 'password';
    if (news) form.append(h('p', 'warnbox', /[.!?]$/.test(news) ? news : `${news}.`));
    form.append(h('label', 'field', h('span', '', 'Your name'), name));
    if (e.locked && !mineToo) form.append(h('label', 'field', h('span', '', 'Password'), password));
    form.append(h('div', 'acts', this.go, mineToo ? button('Settings', 'btn dark', () => change(this.e!)) : null, copier('Copy link', 'btn dark', () => linkTo(e.id))));
    form.addEventListener('submit', (ev) => { ev.preventDefault(); call(name.value); if (!settings.name) { name.focus(); return; } enter(e, password.value); });
    this.words.append(form);
    if (matchMedia('(pointer: fine)').matches) { const at = settings.name ? (e.locked && !mineToo ? password : this.go) : name; at.focus({ preventScroll: true }); if (at === name) name.select(); }
  }
  none(why: string) {
    if (this.e) return;
    const home = h('a', 'btn dark', 'All open servers');
    home.href = '/';
    this.title.textContent = 'This server is gone';
    this.lead.textContent = why;
    this.words.append(h('div', 'acts', button('Create a server', 'btn main', found), home));
    this.el.classList.add('gone');
  }
}

if (invited && handed(invited)) { /* they were given the key as well */ }
const yours = h('div', 'places'), yourPart = h('section', 'part', h('header', '', h('h2', '', 'Your servers')), yours), lost = h('div', 'blank'), open = h('div', 'places'), count = h('span', 'count'), blank = h('div', 'blank', h('p', '', 'Looking for open servers'));
const invitation = invited ? new Invitation() : null, me = h('label', 'me', 'You play as', you());
yourPart.hidden = lost.hidden = true;
document.body.prepend(invitation?.el ?? welcome(), h('main', 'wide', yourPart, lost, h('section', 'part', h('header', '', h('h2', '', invited ? 'Other open servers' : 'Open servers'), count, invited ? null : me), blank, open)),
  h('footer', 'end', h('div', 'wide', h('p', '', 'A server sleeps while nobody is on it, and its world waits. One that nobody visits for a month leaves this list, but its link still works.'), h('p', '', 'Surface scans by Poly Haven (CC0).'))));

let timer = 0, busy = false, last = 0;
async function renew() {
  clearTimeout(timer);
  if (busy) return;
  busy = true;
  const l = await ask<Listing>(''), all = 'error' in l ? null : l, had = mine(), get = async (id: string) => all?.servers.find((e) => e.id === id) ?? (await ask<Entry>(`/${id}`));
  if (all) {
    const owned = await Promise.all(had.map((m) => get(m.id))), here: Entry[] = [];
    owned.forEach((e, i) => {
      const m = had[i]!;
      if (!('error' in e)) { here.push(e); if (e.name !== m.name) keep({ ...m, name: e.name }); return; }
      if (e.status !== 404) return;
      forget(m.id);
      lost.hidden = false;
      lost.append(h('p', '', `${m.name || m.id} is gone. Either it was deleted, or nobody had looked in for two days after it was created.`));
    });
    here.sort((a, b) => Math.max(b.seen, b.made) - Math.max(a.seen, a.made));
    yourPart.hidden = !here.length;
    lay(yours, here.filter((e) => e.id !== invited));
    if (here.every((e) => e.id === invited)) yourPart.hidden = true;
    const others = all.servers.filter((e) => e.id !== invited && !own(e.id));
    lay(open, others);
    count.textContent = all.playing ? `${all.playing} ${all.playing === 1 ? 'person is' : 'people are'} playing right now` : '';
    blank.hidden = others.length > 0;
    if (!others.length) blank.replaceChildren(h('p', '', here.length ? 'Nobody else has an open server at the moment.' : 'There is no open server at the moment. Yours would be the first.'), ...(here.length ? [] : [button('Create a server', 'btn main', found)]));
  } else if (!open.childElementCount) blank.replaceChildren(h('p', '', 'The list did not arrive. This page asks again by itself.'));
  if (invitation) { const e = await get(invited); if (!('error' in e)) invitation.show(e); else if (e.status === 404) invitation.none('Nobody answers at this address. Its owner may have deleted it, or nobody had looked in for two days after it was created.'); }
  busy = false; last = Date.now();
  if (!document.hidden) timer = window.setTimeout(() => void renew(), all ? PACE : 4000);
}
void renew();
const back = () => { if (document.hidden) clearTimeout(timer); else if (Date.now() - last > 3000) void renew(); };
document.addEventListener('visibilitychange', back);
addEventListener('online', back);
// coming back from the game, the browser may show the page as it was left
window.addEventListener('pageshow', (e) => { if (e.persisted) { for (const d of document.querySelectorAll('dialog')) d.close(); Object.assign(settings, loadSettings()); call(settings.name); last = 0; back(); } });
