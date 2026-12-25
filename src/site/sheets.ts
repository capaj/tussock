import { LONGEST_NAME, LONGEST_WORD, SEATS, type Change, type Entry, type Founded, type Wish } from '../cloud/api.ts';
import { seedFromText } from '../core/math.ts';
import { forget, keep, type Mine } from '../net/keys.ts';
import { button, choice, h, someLand } from '../ui/h.ts';
import { ask, know, linkTo, ownerLink } from './desk.ts';
import { Window } from './window.ts';

const touch = matchMedia('(pointer: coarse)').matches;
/** Morning, as it is in every new world. */
const DAWN = 1000;

export function sheet(title: string, ...kids: Node[]): HTMLDialogElement {
  const head = h('h2', '', title), d = h('dialog', 'panel sheet', head, ...kids);
  head.tabIndex = -1; head.autofocus = true; // on a phone the keyboard would cover half of it at once
  d.setAttribute('aria-label', title);
  d.addEventListener('close', () => d.remove());
  document.body.append(d);
  d.showModal();
  return d;
}
const row = (label: string, ...kids: Node[]) => h('label', 'row', h('span', '', label), ...kids);
/** The same for several buttons: a click on the words must not press the first of them. */
const group = (label: string, kid: HTMLElement) => { kid.setAttribute('aria-label', label); return h('div', 'row', h('span', '', label), kid); };
export function field(value: string, most: number, hint = ''): HTMLInputElement {
  const i = h('input', 'text');
  i.value = value; i.maxLength = most; i.placeholder = hint; i.autocomplete = 'off'; i.spellcheck = false;
  return i;
}
const secret = (hint: string) => { const i = field('', LONGEST_WORD, hint); i.type = 'password'; i.autocomplete = 'new-password'; return i; };
const say = (note: HTMLElement, text: string, bad = false) => { note.textContent = text; note.classList.toggle('bad', bad); };
/** A button that is busy until it knows. `act` answers with what went wrong. */
function submit(form: HTMLFormElement, b: HTMLButtonElement, note: HTMLElement, meanwhile: string, act: () => Promise<string>) {
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (b.disabled) return;
    const text = b.textContent;
    b.disabled = true; b.textContent = meanwhile;
    say(note, '');
    void act().then((no) => { b.disabled = false; b.textContent = text; if (no) say(note, no, true); });
  });
}
const go = (text: string) => { const b = h('button', 'btn main', text); b.type = 'submit'; return b; };
const seats = (now: number, act: (n: number) => void) => choice(SEATS.map((n) => [String(n), `${n} players`]), String(now), (v) => act(Number(v)));
const voices = (on: boolean, act: (on: boolean) => void) => choice([['on', 'People can talk'], ['off', 'Off']], on ? 'on' : 'off', (v) => act(v === 'on'));
const finding = (listed: boolean, act: (listed: boolean) => void) => choice([['all', 'Everybody'], ['link', 'Only with the link']], listed ? 'all' : 'link', (v) => act(v === 'all'));

/** A button that puts something on the clipboard and says so. */
export function copier(text: string, cls: string, what: () => string): HTMLButtonElement {
  const b = button(text, cls, () => {
    const done = (ok: boolean) => { b.textContent = ok ? 'Copied' : 'Copying does not work here'; setTimeout(() => { b.textContent = text; }, 1800); };
    try { navigator.clipboard.writeText(what()).then(() => done(true), () => done(false)); } catch { done(false); }
  });
  return b;
}
/** What one sends to those who should come along. */
function invitation(id: string, name: string): HTMLElement {
  const link = field(linkTo(id), 200), pair = h('div', 'pair', link);
  link.readOnly = true; link.classList.add('address');
  link.addEventListener('focus', () => link.select());
  if (touch && 'share' in navigator) pair.append(button('Send', 'btn', () => { navigator.share({ title: `${name} on Tussock`, url: linkTo(id) }).catch(() => {}); }));
  pair.append(copier('Copy', 'btn', () => linkTo(id)));
  return h('div', 'row', h('span', '', 'Invitation'), pair);
}

/** Everything a new server needs. Its hills can be seen before there is one. `done`: into the list, or straight into the world. */
export function create(done: (id: string, enter: boolean) => void) {
  const w: Omit<Wish, 'name' | 'password' | 'seed'> = { mode: 'survival', peaceful: false, duel: false, most: 8, listed: true, voice: true };
  const name = field(someLand(), LONGEST_NAME, 'What it is called'), seed = field('', LONGEST_WORD), password = secret('None, everybody may come in'), note = h('p', 'note'), pane = new Window(), view = h('div', 'view', pane.el), make = go('Create');
  let seen = '', shown = '', timer = 0;
  const look = async () => {
    const text = seed.value.trim(), { start } = await import('../cloud/hills.ts').catch(() => ({ start: null }));
    if (!start || text !== seed.value.trim()) return;
    seen = start(seedFromText(text)).view; shown = text;
    pane.show(seen, DAWN);
  };
  const roll = () => { seed.value = String(crypto.getRandomValues(new Uint32Array(1))[0]); void look(); };
  seed.addEventListener('input', () => { clearTimeout(timer); timer = window.setTimeout(() => void look(), 180); });
  seed.addEventListener('change', () => { if (!seed.value.trim()) roll(); });
  const nights = group('Nights', choice([['wild', 'Dangerous'], ['calm', 'Peaceful']], 'wild', (v) => { w.peaceful = v === 'calm'; }));
  const form = h('form', '', view,
    row('Name', name), group('World', choice([['survival', 'Survival'], ['creative', 'Creative']], w.mode, (v) => { w.mode = v; nights.hidden = v === 'creative'; })), nights,
    group('Fighting', choice([['no', 'Only creatures'], ['yes', 'Each other too']], 'no', (v) => { w.duel = v === 'yes'; })), group('Room for', seats(w.most, (n) => { w.most = n; })), group('Who finds it', finding(w.listed, (l) => { w.listed = l; })), group('Voice chat', voices(w.voice, (v) => { w.voice = v; })),
    row('Password', password), row('Seed', h('div', 'pair', seed, button('Other hills', 'btn', roll))), note, h('div', 'acts', button('Not now', 'btn', () => d.close()), make));
  const d = sheet('Create a server', form);
  submit(form, make, note, 'Creating', async () => {
    const wish: Wish = { ...w, name: name.value.trim(), password: password.value, seed: seed.value.trim() }, a = await ask<Founded>('', 'POST', wish);
    if ('error' in a) { if (!wish.name) name.focus(); return a.error; }
    if (shown === wish.seed) know(a.id, seen);
    const kept = keep({ ...a, name: wish.name });
    d.close();
    ready({ ...a, name: wish.name }, seen, kept, done);
    return '';
  });
  roll();
  if (!touch) name.select();
}
function ready(m: Mine, view: string, kept: boolean, done: (id: string, enter: boolean) => void) {
  const pane = new Window(), form = h('form', '', h('div', 'view', pane.el), h('p', '', 'Send this link to whoever should come along. It leads straight to your server.'), invitation(m.id, m.name),
    h('p', 'note', kept ? 'This browser is its owner now, and you find it under "Your servers". Look in within two days: a server nobody has ever been to is taken down again.' : 'This browser does not let the page remember that you are the owner. Private windows often do that.'),
    h('div', 'acts', button('Later', 'btn', () => d.close()), go('Go in')));
  pane.show(view, DAWN);
  let enter = false;
  form.addEventListener('submit', (e) => { e.preventDefault(); enter = true; d.close(); });
  const d = sheet(`${m.name} is ready`, form);
  d.addEventListener('close', () => done(m.id, enter));
}

/** For its owner. `done` is told what it is like now, null = it is gone. */
export function manage(e: Entry, m: Mine, done: (e: Entry | null) => void) {
  const c: Change = {}, name = field(e.name, LONGEST_NAME), password = secret(e.locked ? 'Stays as it is' : 'None, everybody may come in'), note = h('p', 'note'), save = go('Save'), word = h('div', 'pair', password);
  if (e.locked) { const off = button('Remove', 'btn', () => { password.value = ''; password.placeholder = 'None, everybody may come in'; c.password = ''; off.remove(); }); word.append(off); }
  let sure = 0;
  const bin = button('Delete this server', 'link bad', () => {
    if (!sure) { bin.textContent = 'Really delete? Its world is gone for good'; sure = window.setTimeout(() => { sure = 0; bin.textContent = 'Delete this server'; }, 4000); return; }
    clearTimeout(sure);
    bin.disabled = true; bin.textContent = 'Deleting';
    void ask(`/${e.id}`, 'DELETE', undefined, m.key).then((a) => { if ('error' in a && a.status !== 404) { sure = 0; bin.disabled = false; bin.textContent = 'Delete this server'; say(note, a.error, true); return; } forget(e.id); d.close(); done(null); });
  });
  const form = h('form', '', invitation(e.id, e.name), row('Name', name), group('Room for', seats(e.most, (n) => { c.most = n; })), group('Who finds it', finding(e.listed, (l) => { c.listed = l; })), group('Voice chat', voices(e.voice !== false, (v) => { c.voice = v; })), row('Password', word), note, h('div', 'acts', button('Close', 'btn', () => d.close()), save),
    h('hr'), h('p', 'note', 'In the game, /kick and a name in the chat sends somebody away, and /ban keeps them out.'), h('p', 'last', copier('Copy the link for owners', 'link', () => ownerLink(m)), bin));
  const d = sheet(e.name, form);
  submit(form, save, note, 'Saving', async () => {
    if (name.value.trim() !== e.name) c.name = name.value;
    if (password.value) c.password = password.value;
    if (!Object.keys(c).length) { d.close(); return ''; }
    const a = await ask<Entry>(`/${e.id}`, 'PATCH', c, m.key);
    if ('error' in a) return a.error;
    keep({ ...m, name: a.name });
    d.close();
    done(a);
    return '';
  });
}

/** What still has to be known before somebody can go in. `you`: what they look like and are called, see you.ts, and the field for the latter. */
export function introduce(e: Entry, you: HTMLElement, who: HTMLInputElement, locked: boolean, enter: (name: string, password: string) => void) {
  const password = secret('Whoever invited you knows it'), form = h('form', '', you, h('p', 'note'), h('div', 'acts', button('Not now', 'btn', () => d.close()), go('Join')));
  password.autocomplete = 'off';
  if (locked) you.after(h('label', 'field', h('span', '', 'Password'), password));
  form.addEventListener('submit', (ev) => { ev.preventDefault(); const n = who.value.trim(); if (!n) { say(form.querySelector('.note')!, 'The others need a name to call you by.', true); who.focus(); return; } enter(n, password.value); });
  const d = sheet(`Join ${e.name}`, form);
  if (!touch) (locked && 'known' in who.dataset ? password : who).focus();
}
