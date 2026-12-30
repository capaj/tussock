import './style.css';
import { searched, searching, type Entry, type Listing, type Sort } from '../cloud/api.ts';
import { loadSettings } from '../game/settings.ts';
import { NEWS, book, someName } from '../net/join.ts';
import { forget, keep, mine, own } from '../net/keys.ts';
import { ago, button, choice, h, hide } from '../ui/h.ts';
import { logo } from '../ui/logo.ts';
import { ask, handed, linkTo, viewOf } from './desk.ts';
import { openFeedback } from './feedback.ts';
import { measure, nearest, pingOf } from './ping.ts';
import { copier, create, field, introduce, manage } from './sheets.ts';
import { HELIX_PHOTO, Window } from './window.ts';
import { call, hang, named, resume, self, settings } from './you.ts';

// The page with the public servers: all that are open, those of whoever looks at it, and a way to a new one. /s/name is the same page, opened at one of them.

/** Between two looks at the list, in ms. */
const PACE = 15000;
const invited = /^\/s\/([a-z0-9-]+)\/?$/.exec(location.pathname)?.[1] ?? '';
const HOW = (e: Entry) => `${e.mode === 'creative' ? 'Creative' : e.peaceful ? 'Peaceful survival' : 'Survival'}${e.helix ? ", Helix's Town" : e.flat ? ', flat' : ''}, day ${e.days + 1}${e.duel ? ', players can hurt each other' : ''}${e.locked ? ', password needed' : ''}${e.listed ? '' : ', hidden'}`;
const HERE = (e: Entry) => (e.players ? `${e.players} of ${e.most} here` : e.seen ? `Nobody here, last visit ${ago(e.seen)}` : 'Nobody has been here yet');
const PLAYED = (ms: number) => { const m = Math.round(ms / 60000), hours = m / 60; return m < 1 ? '' : m < 90 ? `${m} ${m === 1 ? 'minute' : 'minutes'} played` : `${hours.toLocaleString('en', { maximumFractionDigits: hours < 10 ? 1 : 0 })} hours played`; };
const FACTS = (e: Entry) => { const ms = pingOf(e); return [ms === null ? '' : `Ping ${ms} ms`, PLAYED(e.played)].filter(Boolean).join(', '); };
const full = (e: Entry) => e.players >= e.most;

// ------------------------------------------------------------------ into the game

/** The game reads the ticket as soon as it has loaded, see net/join.ts. */
function enter(e: { id: string }, password = '') {
  book({ host: `${location.host}/s/${e.id}`, name: settings.name, password, home: '/' });
  location.assign('/play/');
}
function join(e: Entry) {
  const locked = e.locked && !own(e.id);
  if (settings.name && !locked) enter(e);
  else { const who = named(settings.name || someName()); introduce(e, self('Your name', who), who, locked, (name, password) => { call(name); enter(e, password); }); }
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
  private readonly facts = h('p', 'facts');
  private readonly go = button('Join', 'btn main', () => join(this.e));
  private e: Entry;
  /** null = nobody has come close enough yet to see it. */
  private view: string | null = null;
  constructor(e: Entry) {
    this.e = e;
    this.name.href = `/s/${e.id}`;
    this.el.append(this.pane.el, h('div', 'words', h('h3', '', this.name), this.how, this.here, this.facts), h('div', 'do', ...(own(e.id) ? [button('Settings', 'btn dark', () => change(this.e)), copier('Copy link', 'btn dark', () => linkTo(this.e.id))] : []), this.go));
    eyes.observe(this.el);
    faces.set(this.el, this);
    this.show(e);
  }
  show(e: Entry) {
    this.e = e;
    const put = (n: HTMLElement, text: string) => { if (n.textContent !== text) n.textContent = text; };
    put(this.name, e.name); put(this.how, HOW(e)); put(this.here, HERE(e)); put(this.facts, FACTS(e)); this.here.classList.toggle('busy', e.players > 0); put(this.go, full(e) ? 'Full' : 'Join');
    this.go.disabled = full(e);
    this.go.setAttribute('aria-label', `${this.go.textContent} ${e.name}`);
    if (e.helix) this.pane.showPhoto(HELIX_PHOTO);
    else if (this.view !== null) this.pane.show(this.view, e.clock, e.players);
  }
  /** It has become known how far away it is. */
  again() { this.show(this.e); }
  /** Somebody scrolls towards it. */
  look() {
    if (this.e.helix || this.view) return;
    this.view = '';
    this.show(this.e);
    void viewOf(this.e.id).then((v) => { this.view = v || null; this.show(this.e); });
  }
}
const faces = new WeakMap<Element, Place>(), places = new Map<string, Place>();
const eyes = new IntersectionObserver((l) => { for (const i of l) if (i.isIntersecting) faces.get(i.target)?.look(); }, { rootMargin: '400px' });
/** `fresh`: somebody has asked for another order or another page. */
function lay(box: HTMLElement, entries: Entry[], fresh = false) {
  // what somebody points at stays where it is
  if (!fresh && box.matches(':hover')) { const at = new Map([...box.children].map((c, i) => [c, i])), was = (e: Entry) => at.get(places.get(e.id)?.el as Element) ?? 999; entries = [...entries].sort((a, b) => was(a) - was(b)); }
  const now = entries.map((e) => { let p = places.get(e.id); if (p) p.show(e); else places.set(e.id, (p = new Place(e))); return p.el; });
  if (now.length !== box.childElementCount || now.some((el, i) => box.children[i] !== el)) box.replaceChildren(...now);
}

// ------------------------------------------------------------------ the page

const found = () => create(({ id, name }, go) => { if (go) join({ id, name, locked: false } as Entry); else void renew(); });

/** The first thing one sees: people around a fire. */
function welcome(): HTMLElement {
  const photo = h('img', 'photo'), title = h('h1'), alone = h('a', 'btn main', 'Play now');
  photo.src = '/together.webp'; photo.alt = 'Seven players stand around a campfire at dusk'; photo.width = 1600; photo.height = 900;
  title.style.margin = '0'; title.setAttribute('aria-label', 'Tussock'); title.append(logo());
  alone.href = '/play/';
  return h('header', 'top', photo, h('div', 'wide', h('div', 'words', title, h('p', 'tag', 'Wild country, block by block'),
    h('p', 'lead', 'Start a world of your own right away, or create a server and send your friends the link. It all runs in the browser, there is nothing to install.'), h('div', 'acts', alone, button('Create a server', 'btn dark', found)),
    h('p', 'aside', 'Have an idea or ran into trouble? ', button('Send feedback', 'link', openFeedback), '.'))));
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
    if (e.helix) this.pane.showPhoto(HELIX_PHOTO);
    else this.pane.show(this.view, e.clock, e.players);
  }
  private open(e: Entry) {
    const name = named(settings.name || someName()), password = field('', 64, 'Whoever invited you knows it'), news = sessionStorage.getItem(NEWS), mineToo = own(e.id), form = h('form');
    sessionStorage.removeItem(NEWS);
    password.type = 'password';
    if (news) form.append(h('p', 'warnbox', /[.!?]$/.test(news) ? news : `${news}.`));
    form.append(self('Your name', name));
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
// ------------------------------------------------------------------ the order of the list, and its pages

/** What the address of this page asks for. */
const wanted = () => ({ ...searched(new URLSearchParams(location.search)), near: [], not: [] });
/** What somebody wants to see now, and whether they have only just said so: then the order may change under their pointer, and a new page is read from its top. */
let search = wanted(), fresh = false, leaf = false;
function turn(sort: Sort, page = 1) {
  if (sort === search.sort && page === search.page) return;
  leaf = sort === search.sort;
  search = { ...search, sort, page }; fresh = true;
  history.pushState(null, '', `${location.pathname}${searching(search)}`);
  void renew();
}
const sorts = h('div', 'sorts'), pager = h('nav', 'pager');
pager.setAttribute('aria-label', 'Pages of the list');
function sortable() {
  const c = choice<Sort>([['players', 'Players online'], ['ping', 'Ping'], ['played', 'Hours played']], search.sort, (s) => turn(s));
  c.setAttribute('aria-label', 'Sort by');
  sorts.replaceChildren(h('span', '', 'Sort by'), c);
}
sortable();
/** The first and the last page, and those around this one. */
function paged({ page, pages }: Listing) {
  hide(pager, pages < 2);
  if (pager.dataset.at === `${page}/${pages}`) return;
  pager.dataset.at = `${page}/${pages}`;
  const to = (text: string, n: number, name: string) => { const b = button(text, 'btn dark', () => turn(search.sort, n)); b.setAttribute('aria-label', name); b.disabled = n < 1 || n > pages; return b; };
  const some = Array.from({ length: pages }, (_, i) => i + 1).filter((n) => n === 1 || n === pages || Math.abs(n - page) < 2 || (Math.abs(n - page) === 2 && (n === 2 || n === pages - 1)));
  pager.replaceChildren(to('Previous', page - 1, 'Previous page'), h('div', 'leaves', ...some.flatMap((n, i) => { const b = to(String(n), n, `Page ${n}`); if (n === page) { b.classList.add('on'); b.setAttribute('aria-current', 'page'); } return [i && n - some[i - 1]! > 1 ? h('span', '', '…') : null, b]; })), to('Next', page + 1, 'Next page'));
}
addEventListener('popstate', () => { search = wanted(); fresh = true; sortable(); void renew(); });

const yours = h('div', 'places'), yourPart = h('section', 'part', h('header', '', h('h2', '', 'Your servers')), yours), lost = h('div', 'blank'), open = h('div', 'places'), count = h('span', 'count'), title = h('h2', '', invited ? 'Other open servers' : 'Open servers'), blank = h('div', 'blank', h('p', '', 'Looking for open servers'));
const invitation = invited ? new Invitation() : null, me = self('You play as');
yourPart.hidden = lost.hidden = sorts.hidden = pager.hidden = true;
title.tabIndex = -1;
document.body.prepend(invitation?.el ?? welcome(), h('main', 'wide', yourPart, lost, h('section', 'part', h('header', '', title, count, invited ? null : me), sorts, blank, open, pager)),
  h('footer', 'end', h('div', 'wide', h('p', '', 'A server sleeps while nobody is on it, and its world waits. One that nobody visits for a month leaves this list, but its link still works.'), h('p', '', 'Surface scans by Poly Haven (CC0). ', button('Send feedback', 'link', openFeedback), ' · ', Object.assign(h('a', 'link', 'Privacy policy and help'), { href: '/privacy' })))));
if (location.hash === '#feedback') { history.replaceState(null, '', `${location.pathname}${location.search}`); openFeedback(); }

let timer = 0, busy = false, missed = false, last = 0;
/** The places of servers, the nearest first, as far as anybody knows. */
let near: string[] = [];
async function renew() {
  clearTimeout(timer);
  if (busy) { missed = true; return; }
  busy = true; missed = false;
  const now = search, had = mine(), not = [...(invited ? [invited] : []), ...had.map((m) => m.id)], get = (id: string) => ask<Entry>(`/${id}`);
  const look = async (near: string[] = []) => { const l = await ask<Listing>(searching({ ...now, near, not })); return 'error' in l ? null : l; };
  let all = await look(near);
  if (all && now.sort === 'ping') {
    // only this computer can tell which of them are near. Whoever takes too long is sorted in the next time
    await Promise.race([measure(all.places), new Promise((ok) => setTimeout(ok, 1500))]);
    const found = nearest(all.places);
    if (found.join() !== near.join()) all = await look((near = found));
  }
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
    if (now === search) {
      lay(open, others, fresh);
      paged(all);
      search = { ...search, page: all.page };
      if (fresh && leaf) { title.focus({ preventScroll: true }); title.scrollIntoView(); }
      fresh = leaf = false;
    }
    hide(sorts, all.open < 2);
    void measure([...here, ...others]).then((news) => { if (news) for (const p of [...yours.children, ...open.children]) faces.get(p)?.again(); });
    count.textContent = all.playing ? `${all.playing} ${all.playing === 1 ? 'person is' : 'people are'} playing right now` : '';
    blank.hidden = others.length > 0;
    if (!others.length) blank.replaceChildren(h('p', '', here.length ? 'Nobody else has an open server at the moment.' : 'There is no open server at the moment. Yours would be the first.'), ...(here.length ? [] : [button('Create a server', 'btn main', found)]));
  } else if (!open.childElementCount) blank.replaceChildren(h('p', '', 'The list did not arrive. This page asks again by itself.'));
  if (invitation) { const e = await get(invited); if (!('error' in e)) invitation.show(e); else if (e.status === 404) invitation.none('Nobody answers at this address. Its owner may have deleted it, or nobody had looked in for two days after it was created.'); }
  busy = false; last = Date.now();
  if (missed) { void renew(); return; }
  if (!document.hidden) timer = window.setTimeout(() => void renew(), all ? PACE : 4000);
}
void renew();
resume();
// the servers come first, and the picture of whoever looks at them when there is time for it
('requestIdleCallback' in window ? requestIdleCallback : (f: () => void) => setTimeout(f, 400))(hang);
const back = () => { if (document.hidden) clearTimeout(timer); else if (Date.now() - last > 3000) void renew(); };
document.addEventListener('visibilitychange', back);
addEventListener('online', back);
// coming back from the game, the browser may show the page as it was left
window.addEventListener('pageshow', (e) => { if (e.persisted) { for (const d of document.querySelectorAll('dialog')) d.close(); Object.assign(settings, loadSettings()); call(settings.name); hang(); last = 0; back(); } });
