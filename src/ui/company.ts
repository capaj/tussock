import type { Mob } from '../entity/mobs.ts';
import { CITIZEN_BADGE, CITIZEN_TITLE, WARDEN_BADGE, WARDEN_TITLE, isSchoolWarden } from '../game/citizen_trades.ts';
import type { Peer, Peers } from '../net/peers.ts';
import type { Engine } from '../render/engine.ts';
import type { VoiceChat } from '../voicechat/voicechat.ts';
import type { World } from '../world/world.ts';
import { SQUARE, abroad, address, framed, lastHost, look, move, someName } from '../net/join.ts';
import { keyTo } from '../net/keys.ts';
import { DIALECT, PORT, type Found } from '../net/wire.ts';
import { clear } from '../game/physics.ts';
import { button, glyph, h } from './dom.ts';
import { dot } from './heading.ts';
import { portrait } from './looks.ts';
import type { Host } from './menus.ts';
import { hears } from './parley.ts';

const at = (f: Found) => (f.port ? `${f.host}:${f.port}` : f.host), same = (f: Found) => !f.dialect || f.dialect === DIALECT;
const square = (text: string, to: string) => { const a = h('a', 'square', text); a.href = to; if (framed()) { a.target = '_blank'; a.rel = 'noopener'; } return a; };
/** Its owner needs no password. */
const shut = (f: Found) => f.locked && !keyTo(at(f));
const about = (s: Found) => `${s.mode === 'creative' ? 'Creative' : 'Survival'}, ${s.players} of ${s.max} here${s.locked ? ', password needed' : ''}`;

/** Servers nearby, renewed while the sheet is open, and a field for all others. `change` puts the wardrobe in its place, and `after` that the sheet back again. */
export function togetherSheet(host: Host, back: () => void, to: Found | undefined, change: (sheet: HTMLElement, after: () => void) => void): HTMLElement {
  const s = host.settings, name = h('input', 'text'), other = h('input', 'text'), secret = h('input', 'text'), list = h('div', 'worlds nearby'), note = h('p', 'note', '');
  name.value = s.name || someName(); name.maxLength = 20; name.placeholder = 'Your name';
  other.value = to ? at(to) : lastHost(); other.placeholder = `192.168.1.20:${PORT}`; other.spellcheck = false;
  secret.type = 'password'; secret.placeholder = 'Only if the server asks for one';
  name.addEventListener('change', () => { s.name = name.value.trim(); host.changed(); });
  /** `other`: they run another version, so in through their own page. */
  const go = (to: string, other = false) => {
    s.name = name.value.trim().slice(0, 20);
    if (!s.name) { note.textContent = 'The others need a name to call you by.'; name.focus(); return; }
    host.changed();
    (other || abroad(to) ? move : host.join)({ host: to, name: s.name, password: secret.value });
  };
  const typed = () => { const a = address(other.value, PORT); if (a) go(a); else { note.textContent = 'Type the address the server shows when it starts.'; other.focus(); } };
  for (const i of [other, secret]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter') typed(); });
  const line = (f: Found) => {
    const place = at(f), b = button('', 'what', () => {
      if (shut(f) && !secret.value) { other.value = place; note.textContent = `${f.name} asks for a password.`; secret.focus(); return; }
      go(place, !same(f));
    });
    b.append(h('b', '', f.name), h('small', '', same(f) ? about(f) : `${about(f)}. Other version of the game, opens its own page`), ...(f.port ? [h('small', '', place)] : []));
    return h('div', 'world', b);
  };
  let seen = '', timer = 0;
  const mine = h('div', 'mine'), picture = () => mine.replaceChildren(portrait(host), button('Change', 'btn', () => { clearTimeout(timer); change(sheet, () => { picture(); void renew(); }); }));
  const where = h('h3', '', 'In your network'), all = square('Public servers', SQUARE);
  const sheet = h('div', 'panel sheet', h('h2', '', 'Play together'), h('label', 'row', h('span', '', 'Your name'), name), h('div', 'row', h('span', '', 'Your look'), mine), where, list, all,
    h('h3', '', 'Somewhere else'), h('label', 'row', h('span', '', 'Address'), other), h('label', 'row', h('span', '', 'Password'), secret), note,
    h('div', 'acts', button('Back', 'btn', back), button('Join', 'btn main', typed)));
  const renew = async () => {
    const l = await look(), key = JSON.stringify(l);
    if (key !== seen) {
      seen = key;
      if (l?.home) { where.textContent = 'Public servers'; all.textContent = 'All public servers, and a new one of your own'; all.href = l.home; }
      if (!l) list.replaceChildren(h('p', 'note', 'This page cannot look around the network. Type the address below.'));
      else if (!l.servers.length) list.replaceChildren(h('p', 'note', l.home ? 'There is none yet.' : 'No server yet. Start one with "npm run server" and it appears here.'));
      else list.replaceChildren(...l.servers.map(line));
    }
    clearTimeout(timer);
    timer = window.setTimeout(() => { if (sheet.isConnected) void renew(); }, l?.home ? 15000 : 1500);
  };
  picture();
  list.append(h('p', 'note', 'Looking around'));
  setTimeout(() => { void renew(); if (to) (shut(to) ? secret : name).focus(); }, 0);
  return sheet;
}
/** Under the title: servers that are calling out right now. One click joins, unless something has to be asked first. */
export function nearby(host: Host, ask: (f: Found) => void): HTMLElement {
  const list = h('div', 'list close');
  let seen = '[]';
  const renew = async () => {
    const l = await look(), all = l?.servers.slice(0, l.home ? 3 : 4) ?? [], key = JSON.stringify([all, l?.home]);
    if (key !== seen) {
      seen = key;
      list.replaceChildren(...(all.length ? [h('h3', '', l?.home ? 'Public servers' : 'In your network')] : []), ...all.map((f) => {
        const b = button(`Join ${f.name}`, 'btn', () => { if (shut(f) || !host.settings.name) ask(f); else (same(f) ? host.join : move)({ host: at(f), name: host.settings.name, password: '' }); });
        b.append(h('small', '', about(f)));
        return b;
      }), l?.home ? square('All public servers', l.home) : '');
    }
    setTimeout(() => { if (list.isConnected) void renew(); }, l?.home ? 15000 : 2500);
  };
  setTimeout(() => void renew(), 0);
  return list;
}

/** Names floating above the others (and above Helix's Town NPCs). They hide behind hills and fade with distance. */
export class Tags {
  readonly el = h('div', 'tags');
  private readonly all = new Map<Peer, { el: HTMLElement; badge: string; clear: boolean; at: number }>();
  private readonly npcs = new Map<Mob, { el: HTMLElement; coat: number; clear: boolean; at: number }>();
  update(peers: Peers | null, engine: Engine, world: World, now: number, voice: VoiceChat | null = null, mobs: readonly Mob[] | null = null) {
    const cam = engine.cam, { clientWidth: w, clientHeight: ht } = engine.renderer.domElement, t = 1 / Math.tan((cam.fov * Math.PI) / 360);
    const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw), sp = Math.sin(cam.pitch), cp = Math.cos(cam.pitch);
    if (peers) {
      for (const p of peers.all.values()) {
        let g = this.all.get(p);
        if (!g) { this.all.set(p, (g = { el: h('div'), badge: '', clear: false, at: -1 })); this.el.append(g.el); }
        const badge = peers.badge(p.id);
        if (badge.join() !== g.badge) { g.badge = badge.join(); g.el.replaceChildren(dot(badge), p.name, glyph('voice')); }
        const x = p.at.x - cam.pos.x, y = p.at.y + (p.body.h < 1 ? 1.15 : p.sneaking ? 1.8 : 2.08) - cam.pos.y, z = p.at.z - cam.pos.z, away = Math.hypot(x, y, z), far = p.sneaking ? 8 : 64;
        const right = x * cy - z * sy, flat = -x * sy - z * cy, front = flat * cp + y * sp, up = y * cp - flat * sp;
        if (now - g.at > 0.2) { g.at = now; g.clear = away < far && clear((a, b, c) => world.get(a, b, c), cam.pos.x, cam.pos.y, cam.pos.z, p.at.x, p.at.y + p.body.h - 0.1, p.at.z); }
        const on = g.clear && front > 0.3 && !p.dead && !p.now.asleep;
        g.el.hidden = !on;
        if (!on) continue;
        if (voice?.on) hears(g.el, voice, p.id); else if (g.el.className) g.el.className = '';
        const k = Math.min(1, Math.max(0.62, 1.25 - away / 40));
        g.el.style.opacity = String(Math.min(1, (far - away) / (far * 0.25)));
        g.el.style.transform = `translate(${((right / front) * t * ht * 0.5 + w / 2).toFixed(1)}px,${((-up / front) * t * ht * 0.5 + ht / 2).toFixed(1)}px) translate(-50%,-100%) scale(${k.toFixed(3)})`;
      }
      for (const [p, g] of this.all) if (peers.all.get(p.id) !== p) { g.el.remove(); this.all.delete(p); }
    } else if (this.all.size) {
      for (const g of this.all.values()) g.el.remove();
      this.all.clear();
    }

    // Floating role badges above nearby Helix's Town citizen NPCs (zero cost on Normal & Flat worlds)
    if (mobs && world.terrain?.helix) {
      const seen = new Set<Mob>();
      const far = 22;
      for (const m of mobs) {
        if (m.kind !== 'citizen' || m.dead || m.lost) continue;
        const b = m.body;
        const x = b.x - cam.pos.x, y = b.y + 2.12 - cam.pos.y, z = b.z - cam.pos.z;
        const away = Math.hypot(x, y, z);
        if (away > far) continue;
        seen.add(m);
        let g = this.npcs.get(m);
        if (!g) { this.npcs.set(m, (g = { el: h('div'), coat: -1, clear: false, at: -1 })); this.el.append(g.el); }
        const warden = isSchoolWarden(m);
        const tagKey = warden ? 16 : (m.coat & 15);
        if (tagKey !== g.coat) {
          g.coat = tagKey;
          g.el.replaceChildren(dot([warden ? WARDEN_BADGE : CITIZEN_BADGE[tagKey]!, false]), warden ? WARDEN_TITLE : CITIZEN_TITLE[tagKey]!);
        }
        const right = x * cy - z * sy, flat = -x * sy - z * cy, front = flat * cp + y * sp, up = y * cp - flat * sp;
        if (now - g.at > 0.22) { g.at = now; g.clear = clear((a, c, d) => world.get(a, c, d), cam.pos.x, cam.pos.y, cam.pos.z, b.x, b.y + b.h - 0.1, b.z); }
        const on = g.clear && front > 0.4;
        g.el.hidden = !on;
        if (!on) continue;
        const k = Math.min(0.95, Math.max(0.64, 1.15 - away / 24));
        g.el.style.opacity = String(Math.min(1, (far - away) / (far * 0.3)));
        g.el.style.transform = `translate(${((right / front) * t * ht * 0.5 + w / 2).toFixed(1)}px,${((-up / front) * t * ht * 0.5 + ht / 2).toFixed(1)}px) translate(-50%,-100%) scale(${k.toFixed(3)})`;
      }
      for (const [m, g] of this.npcs) if (!seen.has(m)) { g.el.remove(); this.npcs.delete(m); }
    } else if (this.npcs.size) {
      for (const g of this.npcs.values()) g.el.remove();
      this.npcs.clear();
    }
  }
}

/** What people say to each other, and a line to answer. */
export class Chat {
  readonly el: HTMLElement;
  private readonly lines = h('div', 'lines');
  private readonly field = h('input', 'text');
  private done: ((text: string) => void) | null = null;
  constructor() {
    this.field.maxLength = 200; this.field.enterKeyHint = 'send'; this.field.autocomplete = 'off'; this.field.hidden = true;
    this.field.addEventListener('blur', () => this.close(''));
    this.el = h('div', 'chat', this.lines, this.field);
  }
  get open() { return this.done !== null; }
  ask(done: (text: string) => void) { this.done = done; this.el.classList.add('open'); this.field.hidden = false; this.field.value = ''; this.field.focus(); this.lines.scrollTop = 1e6; }
  key(e: KeyboardEvent) { if (e.code === 'Escape' || e.key === 'Enter') { e.preventDefault(); this.close(e.key === 'Enter' ? this.field.value.trim() : ''); } }
  cancel() { this.close(''); }
  private close(text: string) { const { done } = this; if (!done) return; this.done = null; this.field.hidden = true; this.el.classList.remove('open'); done(text); }
  add(name: string | null, text: string) {
    const d = h('div', name ? '' : 'news', name && h('b', '', name), h('span', '', text));
    this.lines.append(d);
    while (this.lines.children.length > 60) this.lines.firstChild!.remove();
    setTimeout(() => d.classList.add('old'), 9000);
    this.lines.scrollTop = 1e6;
  }
}
