import type * as THREE from 'three';
import { clamp } from '../core/math.ts';
import { Steed } from '../entity/rides.ts';
import type { Game } from '../game/game.ts';
import { HOTBAR, mark } from '../game/inventory.ts';
import { GLOW } from '../game/items.ts';
import { clear } from '../game/physics.ts';
import { FULL_AIR } from '../game/player.ts';
import { EFFECT, badge, lasting, strength } from '../game/potions.ts';
import { titled } from '../game/runes.ts';
import type { Peer } from '../net/peers.ts';
import { hour, spun } from '../ui/dial.ts';
import { GLYPH, nameOf } from '../ui/dom.ts';
import { HALF, HOUSE, STONE, THERE, across, depth, seen } from '../ui/heading.ts';
import type { Crier, Ui } from '../ui/ui.ts';
import { northOf, sizeAt, wayTo } from '../ui/way.ts';
import type { VoiceChat } from '../voicechat/voicechat.ts';
import { BONE, COPPER, DIM, EDGE, ILL, LINE, PILL, bar, box, develop, even, font, known, part, ready, short, sign, spot, stack, thing, title, words, wrap } from './brush.ts';
import { Panel } from './panel.ts';

/** Things are looked at this often, in seconds, and painted if they look different. */
const BEAT = 0.1;

/** One of the things that are painted again and again: when somebody looks at it next, and how long ago that was. It tells whether there was anything to paint. */
interface Part { due: number; past: number; update(dt: number, now: number, waits: boolean): boolean }

/** How visible something is that has been there for `age` seconds, stays for `stay` and takes the last `out` of them to vanish. */
export const lingers = (age: number, stay: number, out: number, since = age) => clamp(Math.min(since / 0.25, (stay - age) / out), 0, 1);
/** Nobody sees more than so many steps of that. */
const steps = (glow: number) => Math.round(glow * 8) / 8;

/** What was lost of something stays white for a moment and then runs out. */
export class Ebb {
  at = 0;
  private rest = 0;
  step(share: number, dt: number): number {
    if (share >= this.at) { this.at = share; this.rest = 0.25; } else if ((this.rest -= dt) < 0) this.at = Math.max(share, this.at - dt * 0.9);
    return this.at;
  }
}

// ------------------------------------------------------------------ on the wrist

/** The canvas for the wrist. At the bottom stands what is always there, right above it whatever there is only now and then. */
const W = 720, H = 412, PAD = 16, IN = W - 2 * PAD, SLOT = 62, GAP = 6;
/** Heights of the slots, the way to the next level, the bars above it, and the compass, which lies lower where there are no bars. They are painted at different times, so none of them reaches into what belongs to another one. */
const SLOTS = H - 20 - SLOT, TRACK = SLOTS - 22, BARS = TRACK - 68, STRIP = 38, compassAt = (free: boolean) => (free ? SLOTS - 27 : BARS - 29) - STRIP;
/** Where the slots begin. The left hand has its own at the far left. */
const slotAt = (i: number) => PAD + (i < 0 ? 0 : SLOT + 20 + i * (SLOT + GAP));

interface Bar { what: 'health' | 'food' | 'armor' | 'air'; glyph: string; ink: string; fill: string; share: number; gold?: number; weak?: boolean }

/** What somebody sees who looks at the back of their wrist as if at a watch: what they carry, how they are and which way they look. */
class Wrist implements Part {
  readonly panel = new Panel(W, H, 0.17, 2);
  due = 0;
  past = 0;
  private readonly game: Game;
  private readonly voice: VoiceChat | null;
  private readonly was = new Map<string, string>();
  private readonly ebbs = { health: new Ebb(), food: new Ebb(), armor: new Ebb(), air: new Ebb() };
  private touched = false;
  /** How far the clock has turned, in degrees, and since when there has been no line for voices. */
  private spin = NaN;
  private cut = 0;
  constructor(game: Game, voice: VoiceChat | null) {
    this.game = game; this.voice = voice;
    this.panel.lost = () => { this.was.clear(); this.spin = NaN; };
    // the first look at a wrist must not hold up the game: by then there are letters, and photographs of whatever is on the belt
    this.update(0);
    ready(this.panel.g, [font(27, 500), font(27, 600), font(31, 500, true)]);
  }

  /** Has this part to be painted, now that it looks like that? */
  private fresh(what: string, now: string) { if (this.was.get(what) === now) return false; this.was.set(what, now); return (this.touched = true); }

  update(dt: number) {
    const { game: { player: p }, panel } = this, { inv } = p, { main, off } = inv;
    this.touched = false;
    if (this.fresh('face', String(p.creative))) { const all = this.was.get('face')!; this.was.clear(); this.was.set('face', all); part(panel.g, 0, 0, W, H, () => this.face()); }
    for (let i = 0; i < HOTBAR; i++) this.slot(i, inv.slots[i] ?? null, i === inv.selected);
    this.slot(-1, off, false, !off && !!main && (main.key in GLOW || main.key === 'shield'));
    if (!p.creative) this.bars(dt);
    this.compass();
    this.above(dt);
    if (this.touched) panel.changed();
    return this.touched;
  }

  /** What everything lies on. */
  private face() {
    const { g } = this.panel, top = compassAt(this.game.player.creative) - 18, fill = g.createLinearGradient(0, top, 0, H);
    fill.addColorStop(0, 'rgba(38, 43, 32, .93)'); fill.addColorStop(1, 'rgba(25, 29, 21, .93)');
    box(g, 1, top, W - 2, H - top - 1, 26, fill, LINE);
  }

  private slot(i: number, s: Parameters<typeof mark>[0], on: boolean, wants = false) {
    const { g } = this.panel, x = slotAt(i);
    if (!this.fresh(`slot${i}`, `${mark(s)}|${on}|${wants}|${!s || known(s.key)}`)) return;
    part(g, x - 3, SLOTS - 11, SLOT + 6, SLOT + 24, () => {
      this.face();
      const grown = on ? 5 : 0, size = SLOT + grown, at = x - grown / 2, y = SLOTS - (on ? 5 + grown / 2 : 0);
      box(g, at, y, size, size, 9, on ? 'rgba(62, 68, 50, .95)' : 'rgba(10, 12, 8, .5)', on ? 'rgba(236, 229, 211, .62)' : 'rgba(236, 229, 211, .15)');
      if (on) box(g, x + SLOT * 0.24, SLOTS + SLOT + 4, SLOT * 0.52, 5, 2.5, COPPER);
      if (s) stack(g, s, at, y, size); else if (i < 0) sign(g, GLYPH.left, x + SLOT / 2, y + SLOT / 2, SLOT * 0.56, wants ? 'rgba(236, 229, 211, .6)' : 'rgba(236, 229, 211, .24)');
    });
  }

  private bars(dt: number) {
    const { game: { player: p }, panel: { g }, ebbs } = this, mob = p.ride instanceof Steed ? p.ride.mob : null, armor = p.inv.protection / 20, air = p.air / FULL_AIR;
    const health: Bar = { what: 'health', glyph: GLYPH.health, ink: '#ef7a68', fill: p.has('venom') ? '#8aa03a' : '#c84a3a', share: Math.ceil(p.health) / 20, gold: Math.ceil(p.extra) / 20, weak: p.health <= 5 };
    const food: Bar = mob ? { what: 'food', glyph: GLYPH.health, ink: '#e2a27a', fill: '#b5683f', share: mob.hp / mob.full, weak: mob.hp <= mob.full / 4 } : { what: 'food', glyph: GLYPH.food, ink: '#ecbd66', fill: '#d8a043', share: p.food / 20, weak: p.food <= 5 };
    // two of them share the height that one alone has for itself
    const left: Bar[] = [...(armor ? [{ what: 'armor', glyph: GLYPH.armor, ink: '#a9b9c0', fill: '#93a6ae', share: armor } as const] : []), health], right: Bar[] = [...(air < 1 ? [{ what: 'air', glyph: GLYPH.air, ink: '#7fbccb', fill: '#7fbccb', share: air, weak: air < 0.25 } as const] : []), food];
    const look = (b: Bar) => [b.fill, Math.round(b.share * 200), b.gold, b.weak, Math.round(ebbs[b.what].step(b.share, dt) * 100)].join();
    if (this.fresh('bars', `${left.map(look).join(';')}|${right.map(look).join(';')}|${p.level}`)) part(g, PAD - 12, BARS - 13, IN + 24, 78, () => {
      this.face();
      const column = (l: Bar[], back: boolean) => l.forEach((b, i) => {
        const alone = l.length === 1, y = BARS + (alone ? 28 : 12 + i * 30), size = alone ? 40 : 29, tall = alone ? 25 : 17, x = back ? W - PAD : PAD, w = 260;
        if (b.weak) { const at = x + (back ? -21 : 21), glow = g.createRadialGradient(at, y, size * 0.2, at, y, size * 0.8); glow.addColorStop(0, 'rgba(255, 80, 50, .75)'); glow.addColorStop(1, 'rgba(255, 80, 50, 0)'); g.fillStyle = glow; g.fillRect(at - size, y - size, size * 2, size * 2); }
        sign(g, b.glyph, x + (back ? -21 : 21), y, size, b.ink, ['not'], 3);
        bar(g, back ? x - 48 - w : x + 48, y - tall / 2, w, tall, b.share, b.fill, { back, gold: b.gold, trail: ebbs[b.what].at });
      });
      column(left, false); column(right, true);
      if (p.level) { g.font = font(p.level > 99 ? 32 : 38, 700); g.textAlign = 'center'; g.textBaseline = 'middle'; words(g, String(p.level), W / 2, BARS + 30, '#dcee86', 7); }
    });
    const share = Math.floor(p.bar * IN);
    if (this.fresh('track', String(share))) part(g, PAD - 4, TRACK - 3, IN + 8, 14, () => {
      this.face();
      box(g, PAD - 1.5, TRACK - 1.5, IN + 3, 11, 5, 'rgba(12, 14, 10, .7)');
      if (share < 1) return;
      const fill = g.createLinearGradient(0, TRACK, 0, TRACK + 8);
      fill.addColorStop(0, '#dff08a'); fill.addColorStop(1, '#a9c24a');
      box(g, PAD, TRACK, Math.max(8, share), 8, 4, fill);
    });
  }

  /** The strip of compass: a house where the player wakes up, and a dot for everybody else. */
  private compass() {
    const { game, voice, panel: { g } } = this, p = game.player, { pos, yaw } = game.engine.cam, peers = game.link?.peers ?? null, from = { x: pos.x, y: pos.y - 1.6, z: pos.z }, north = Math.round(northOf(yaw) * 2) / 2;
    const target = p.bearing, stone = target && wayTo(from, yaw, target);
    const home = wayTo(from, yaw, p.home ? { x: p.home[0] + 0.5, y: p.home[1], z: p.home[2] + 0.5 } : { x: p.spawn[0], y: p.spawn[1], z: p.spawn[2] });
    const deep = depth(p.body.y, p.body.x), leap = p.ride instanceof Steed && p.ride.mob.kind === 'horse' && p.ride.mob.guided ? p.charge : 0, y = compassAt(p.creative);
    // the nearest on top
    const all = [...(peers?.all.values() ?? [])].filter(seen).map((q) => { const { off, away, rise } = wayTo(from, yaw, q.at); return { badge: peers!.badge(q.id), off, away, rise, speaks: !!voice?.speaks(q.id) }; }).filter((q) => q.away < Infinity).sort((a, b) => b.away - a.away);
    const now = [north, stone && stone.away >= 2 && stone.away < Infinity ? Math.round(stone.off * 2) : '', leap.toFixed(2), deep?.text, home.away < THERE || home.away === Infinity, Math.round(home.off * 2), ...all.map((q) => [q.badge, Math.round(q.off * 2), Math.round(sizeAt(q.away) * 16), q.rise, q.speaks])].join();
    if (!this.fresh('compass', now)) return;
    part(g, PAD - 8, y - 17, IN + 16, STRIP + 33, () => {
      this.face();
      g.font = font(28, 700); g.textBaseline = 'middle';
      const w = deep ? IN - g.measureText(deep.text).width - 16 : IN, mid = PAD + w / 2, down = y + STRIP / 2, at = (off: number) => PAD + across(off) * w;
      g.save();
      box(g, PAD, y, w, STRIP, 14, 'rgba(10, 12, 8, .55)'); g.beginPath(); g.roundRect(PAD, y, w, STRIP, 14); g.clip();
      if (leap) { const fill = g.createLinearGradient(0, y, 0, y + STRIP); fill.addColorStop(0, '#d99556'); fill.addColorStop(1, '#a8642f'); g.fillStyle = fill; g.fillRect(PAD, y, w * leap, STRIP); }
      g.textAlign = 'center';
      for (let d = Math.ceil((north - HALF - 3) / 15) * 15; d < north + HALF + 3; d += 15) {
        const x = mid + ((d - north) / (2 * HALF)) * w, long = d % 45 === 0;
        if (d % 90 === 0) { words(g, 'NESW'[(((d / 90) % 4) + 4) % 4]!, x, down + 1, BONE, 4); continue; }
        g.fillStyle = long ? 'rgba(236, 229, 211, .8)' : 'rgba(236, 229, 211, .46)'; g.fillRect(x - 1.5, y + STRIP * (long ? 0.24 : 0.36), 3, STRIP * (long ? 0.52 : 0.28));
      }
      g.restore();
      box(g, PAD, y, w, STRIP, 14, 'rgba(0, 0, 0, 0)', LINE);
      if (deep) { g.textAlign = 'right'; words(g, deep.text, W - PAD, down + 1, deep.rich ? '#8fe9f2' : BONE); }
      if (home.away >= THERE && home.away < Infinity) { // on a ground of its own, or it would run into a letter behind it
        const x = at(home.off);
        g.beginPath(); g.arc(x, down, STRIP / 2 - 1, 0, Math.PI * 2); g.fillStyle = '#14180f'; g.fill();
        sign(g, HOUSE, x, down, STRIP * 0.84, Math.abs(home.off) > HALF ? '#85816f' : BONE, [], 0, 16);
      }
      if (stone && stone.away >= 2 && stone.away < Infinity) sign(g, STONE, at(stone.off), down, STRIP * 0.84, '#65f5df', [], 0, 16);
      for (const q of all) this.mate(at(q.off), down, q);
      g.beginPath(); g.moveTo(mid - 11, y - 6); g.lineTo(mid + 11, y - 6); g.lineTo(mid, y + 7); g.closePath(); g.lineWidth = 4; g.strokeStyle = EDGE; g.stroke(); g.fillStyle = COPPER; g.fill();
    });
  }
  /** Somebody on the compass. Whoever is out of view stays at the edge as a tip that points there, and a small one tells who is far above or below. */
  private mate(x: number, y: number, { badge: who, off, away, rise, speaks }: { badge: [string, boolean]; off: number; away: number; rise: number; speaks: boolean }) {
    const { g } = this.panel, size = sizeAt(away), tip = (...at: [number, number][]) => { g.beginPath(); for (const [a, b] of at) g.lineTo(x + a, y + b); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 5; g.strokeStyle = EDGE; g.stroke(); g.fillStyle = who[0]; g.fill(); };
    if (Math.abs(off) > HALF) { const s = Math.sign(off), r = 17 * (0.4 + size * 0.36); tip([s * r, 0], [-s * r * 0.8, -r], [-s * r * 0.8, r]); return; }
    if (speaks) { g.beginPath(); g.arc(x, y, 18 * size + 4, 0, Math.PI * 2); g.fillStyle = 'rgba(255, 217, 174, .92)'; g.fill(); }
    spot(g, who, x, y, 13 * size);
    if (rise) { const edge = -rise * (STRIP / 2 + 3); tip([-8, edge], [8, edge], [0, edge - rise * 10]); }
  }

  /** Over all that, when there is any of it: the clock in a hand, what is in the blood and for how much longer, and the microphone while it is not as usual. */
  private above(dt: number) {
    const { game, voice, panel: { g } } = this, p = game.player, { main, off } = p.inv, clock = main?.key === 'clock' || off?.key === 'clock', end = compassAt(p.creative) - 28;
    const want = spun(game.day);
    this.spin = !clock || Number.isNaN(this.spin) ? want : this.spin + ((((want - this.spin + 180) % 360) + 360) % 360 - 180) * Math.min(1, dt * 7);
    this.cut = !voice?.on || voice.open ? 0 : this.cut + dt;
    const all = [...p.effects].map(([e, s]) => ({ e, name: `${EFFECT[e].name}${strength(s.level)}`, left: lasting(s.left + 19), ends: s.left < 200, bad: !!EFFECT[e].bad })), text = clock ? hour(game) : '';
    const mouth = !voice?.on ? '' : this.cut > 2.5 ? 'cut' : voice.live === 2 ? 'hushed' : voice.live ? 'live' : voice.ill || (!voice.push && voice.muted) ? 'muted' : '';
    if (!this.fresh('above', [text, clock && Math.round(this.spin), mouth, ...all.flatMap((q) => [q.name, q.left])].join())) return;
    part(g, 0, 0, W, end + 8, () => {
      if (clock) this.dial(56, end - 52, text);
      const low = end - 42, at = W - 50, right = W - 4;
      if (mouth) { const on = mouth === 'live' || mouth === 'hushed'; box(g, at, low - 2, 46, 46, 23, mouth === 'live' ? 'rgba(207, 138, 80, .86)' : mouth === 'hushed' ? 'rgba(74, 128, 146, .9)' : PILL); sign(g, GLYPH.mic, at + 23, low + 21, 32, on ? '#fff3df' : '#e58671', on ? ['not'] : []); }
      /** Lays out what is so wide from the right, one row above the other. The clock takes the left end of the lower ones, and beside the next one there is only its upper edge. Null: there is no room for all of it. */
      const lay = (all: readonly number[]) => {
        const spots: [number, number][] = [];
        let x = mouth ? at - 8 : right, y = low;
        for (const w of all) {
          while (x - w < (!clock || y <= end - 145 ? 4 : y <= end - 119 ? 112 : 392)) { x = right; y -= 48; if (y < 0) return null; }
          spots.push([x -= w, y]); x -= 6;
        }
        return spots;
      };
      // with their names as long as there is room for those, otherwise only with how much longer they last, and in the worst case as nothing but pictures
      const wide = (t: string, weight: number) => { g.font = font(27, weight); return g.measureText(t).width; }, sizes = all.map((q) => { const time = wide(q.left, 600) + 58; return [44, time, time + wide(q.name, 500) + 12]; });
      let much = all.length > (clock ? 3 : 6) ? 1 : 2, spots = lay(sizes.map((s) => s[much]!));
      while (!spots && much) { much--; spots = lay(sizes.map((s) => s[much]!)); }
      g.textBaseline = 'middle';
      spots?.forEach(([x, y], i) => {
        const q = all[i]!, w = sizes[i]![much]!;
        box(g, x, y, w, 42, 10, q.bad ? ILL : PILL);
        thing(g, badge(q.e), x + 4, y + 3, 36);
        if (much > 1) { g.font = font(27, 500); g.textAlign = 'left'; words(g, q.name, x + 44, y + 22, BONE); }
        if (much) { g.font = font(27, 600); g.textAlign = 'right'; words(g, q.left, x + w - 14, y + 22, q.ends ? '#f3b06a' : DIM); }
      });
    });
  }
  private dial(x: number, y: number, text: string) {
    const { g } = this.panel, round = (cx: number, cy: number, r: number, fill: string) => { g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fillStyle = fill; g.fill(); };
    g.font = font(31, 500, true); g.textAlign = 'left'; g.textBaseline = 'middle';
    box(g, x, y - 25, g.measureText(text).width + 78, 50, 25, PILL); words(g, text, x + 60, y + 1, BONE);
    g.save(); g.translate(x, y);
    round(0, 0, 51, '#5d3315'); round(0, 0, 49, '#b06d3a');
    g.beginPath(); g.arc(0, 0, 42, 0, Math.PI * 2); g.clip(); g.save(); g.rotate((this.spin * Math.PI) / 180);
    g.fillStyle = '#6fa8cf'; g.fillRect(-50, -50, 100, 50); g.fillStyle = '#141a33'; g.fillRect(-50, 0, 100, 50); g.fillStyle = '#d8874a'; g.fillRect(-50, -3, 100, 6);
    round(0, -25, 10, '#ffd15c'); round(0, 25, 9.5, '#dfe4ee'); round(6, 22, 8, '#141a33');
    for (const [a, b, r] of [[-21, 17, 1.6], [23, 13, 1.4], [19, 32, 1.8], [-15, 33, 1.3]] as const) round(a, b, r, '#dfe4ee');
    g.restore(); g.restore();
    g.beginPath(); g.moveTo(x - 7, y - 49); g.lineTo(x + 7, y - 49); g.lineTo(x, y - 35); g.closePath(); g.lineWidth = 3; g.strokeStyle = '#5d3315'; g.stroke(); g.fillStyle = BONE; g.fill();
  }
}

// ------------------------------------------------------------------ in passing

/** Of each kind of news: how many there are at once, how long each stays, in seconds, and how long it takes to vanish at the end. */
const SAID = { most: 4, stay: 4.2, out: 0.8 }, GOT = { most: 6, stay: 3.2, out: 0.6, joins: 2.6 }, TALK = { most: 5, stay: 9.8, out: 0.8 };
/** When something came that nobody has seen yet. And when nobody has asked for longer than so many seconds, the headset lay on the table. */
const NEW = Infinity, PAUSE = 0.5;

/** What has been reported and can still be seen. Whoever reports it does not know what time it is, so it counts from the next time anybody looks. */
export class Reports implements Crier {
  readonly said: { text: string; since: number }[] = [];
  /** `since`: when there was more of it for the last time. */
  readonly got: { key: string; n: number; first: number; since: number }[] = [];
  readonly talk: { name: string | null; text: string; since: number }[] = [];
  private now = 0;
  say(text: string) { if (!this.said.some((s) => s.text === text)) this.add(this.said, { text, since: NEW }, SAID.most); }
  gained(key: string, n: number) {
    const old = this.got.find((g) => g.key === key && this.now - g.since < GOT.joins);
    if (old) { old.n += n; old.since = NEW; } else this.add(this.got, { key, n, first: NEW, since: NEW }, GOT.most);
  }
  chat(name: string | null, text: string) { this.add(this.talk, { name, text, since: NEW }, TALK.most); }
  private add<T>(l: T[], one: T, most: number) { l.push(one); if (l.length > most) l.shift(); }
  /** Time goes on: what is new has just come, and whatever has been there for long enough goes. `waits`: nobody can see right now what has been gained, so for that it stands still. */
  pass(now: number, waits = false) {
    const still = waits ? Math.min(now - this.now, PAUSE) : 0;
    this.now = now;
    for (const q of this.got) { q.first += still; q.since += still; if (!waits) q.first = Math.min(q.first, now); }
    this.age(this.said, SAID.stay); this.age(this.talk, TALK.stay);
    if (!waits) this.age(this.got, GOT.stay);
  }
  private age(l: { since: number }[], stay: number) { for (let i = l.length - 1; i >= 0; i--) { const q = l[i]!; q.since = Math.min(q.since, this.now); if (this.now - q.since >= stay) l.splice(i, 1); } }
}

/** The canvas for news: a giant at the very top, and far below that the messages, so that there is nothing where the player looks unless there are many of them. What is in the hand now comes under those, below that the belt while somebody chooses from it and what is running out, and in the lower right corner what has been gained. */
const NW = 900, NH = 960, HIGH = 100, ROW = 292, FOOT = NH - ROW - 72, GAINS = 500, PLACE = 54;
/** For how long the belt and somebody's hunger are shown, and from how much food on. */
const CHOSEN = 1.6, WARNED = 4, HUNGRY = 6;

/** A sign, its colour, that of the bar beside it, how much there still is, and how visible that is. */
type Lack = readonly [glyph: string, ink: string, fill: string, share: number, glow: number];

class News implements Part {
  readonly panel = new Panel(NW, NH, 1, 1);
  due = 0;
  past = 0;
  private readonly game: Game;
  private readonly reports: Reports;
  private readonly was = new Map<string, string>();
  /** What was taken up last, and for how long it is still named. */
  private held: string;
  private name = '';
  private left = 0;
  /** The same for the belt, and for food that has become less. */
  private chosen: number;
  private chooses = 0;
  private food: number;
  private hungers = 0;
  /** The giant that was seen last, how visible its bar is, and what of it has just been lost. */
  private giant = { name: '', colour: '', share: 0, there: 0 };
  private ebb = new Ebb();
  constructor(game: Game, reports: Reports) {
    this.game = game; this.reports = reports; this.held = this.main; this.chosen = game.player.inv.selected; this.food = game.player.food;
    this.panel.lost = () => { this.was.clear(); };
    // one of everything, so that the first real one comes without a hitch
    const text = 'Ab 0', glow = 1;
    this.name = this.giant.name = text;
    this.rival(1); this.middle(1, [{ text, glow }]); this.things([{ key: 'torch', n: 1, glow }]); this.belt(1); this.lacks([[GLYPH.air, '#7fbccb', '#7fbccb', 0.5, 1]]);
    this.panel.g.globalAlpha = 1; this.panel.g.clearRect(0, 0, NW, NH);
  }
  private get main() { const { main } = this.game.player.inv; return main ? `${main.key}/${main.lore ?? ''}` : ''; }

  /** `waits`: only the messages are shown, see Glance. For the rest of it the time stands still. */
  update(dt: number, now: number, waits: boolean) {
    const { reports: { said, got }, panel: { g }, game, giant } = this;
    let touched = false;
    const show = (what: string, look: string, x: number, y: number, w: number, h: number, paint: () => void) => { if ((this.was.get(what) ?? '') === look) return; this.was.set(what, look); touched = true; part(g, x, y, w, h, paint); };

    const foe = waits ? null : game.mobs.rival(game.engine.cam.pos);
    if (foe) { const share = Math.max(0, foe.hp) / foe.full; if (giant.name !== foe.spec.name) this.ebb = new Ebb(); Object.assign(giant, { name: foe.spec.name, colour: foe.spec.boss, share }); }
    giant.there = waits ? 0 : clamp(giant.there + (foe ? dt : -dt) * 2.5, 0, 1);
    const trail = this.ebb.step(giant.share, dt);
    show('giant', giant.there ? [giant.name, Math.round(giant.share * 560), Math.round(trail * 200), steps(giant.there)].join() : '', 0, 0, NW, 92, () => { if (giant.there) this.rival(trail); });

    const { main } = this;
    if (main !== this.held) { this.held = main; this.left = main ? 2.15 : 0; if (main) this.name = titled(game.player.inv.main!); }
    if (!waits) this.left -= dt;
    const held = waits ? 0 : steps(clamp(this.left / 0.35, 0, 1)), seen = said.map((s) => ({ ...s, glow: steps(lingers(now - s.since, SAID.stay, SAID.out)) }));
    show('said', held || seen.length ? [held && this.name, held, ...seen.flatMap((s) => [s.text, s.glow])].join('\n') : '', 0, HIGH, NW, NH - ROW - HIGH, () => this.middle(held, seen));

    const things = (waits ? [] : got).map((q) => ({ ...q, glow: steps(lingers(now - q.since, GOT.stay, GOT.out, now - q.first)) }));
    const p = game.player, { selected, slots } = p.inv, food = Math.ceil(p.food);
    if (selected !== this.chosen) { this.chosen = selected; this.chooses = CHOSEN; }
    if (food !== this.food) { if (food < this.food && food <= HUNGRY) this.hungers = WARNED; this.food = food; }
    if (!waits) { this.chooses -= dt; this.hungers -= dt; }
    const belt = waits ? 0 : steps(clamp(this.chooses / 0.35, 0, 1)), hunger = waits || p.creative ? 0 : steps(clamp(this.hungers / 0.35, 0, 1)), air = p.air / FULL_AIR;
    // nobody looks at their wrist while they dive, or before they know that they should
    const lacks: Lack[] = [...(air < 1 && !waits && !p.creative ? [[GLYPH.air, '#7fbccb', '#7fbccb', air, 1] as const] : []), ...(hunger ? [[GLYPH.food, '#ecbd66', '#d8a043', p.food / 20, hunger] as const] : [])];
    const below = [things.map((q) => `${q.key}${q.n}${q.glow}${known(q.key)}`).join(), belt && [belt, selected, ...slots.slice(0, HOTBAR).map((s) => `${mark(s)}${!s || known(s.key)}`)].join('|'), lacks.map(([, , , share, glow]) => `${Math.round(share * 100)}/${glow}`).join()];
    show('got', below.some(Boolean) ? below.join(';') : '', 0, NH - ROW, NW, ROW, () => { this.things(things); if (belt) this.belt(belt); if (lacks.length) this.lacks(lacks); });

    if (touched) this.panel.changed();
    this.panel.shown = [...this.was.values()].some(Boolean);
    return touched;
  }

  private rival(trail: number) {
    const { giant: { name, colour, share, there }, panel: { g } } = this, w = 560, x = (NW - w) / 2;
    g.globalAlpha = there; g.font = font(37, 500, true); g.textAlign = 'center'; g.textBaseline = 'middle';
    title(g, name, NW / 2, 28);
    bar(g, x, 58, w, 19, share, colour, { trail, cuts: 1 });
  }
  private middle(held: number, said: readonly { text: string; glow: number }[]) {
    const { g } = this.panel, end = NH - ROW;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    if (held) { g.globalAlpha = held; g.font = font(40, 500, true); title(g, short(g, this.name, NW - 40), NW / 2, end - 34); }
    let y = FOOT;
    const wide = (t: string) => g.measureText(t).width;
    g.font = font(33, 400, true);
    for (const s of [...said].reverse()) {
      const rows = even(s.text, 760, wide) ?? wrap(s.text, 760, 0, wide), w = Math.max(...rows.map(wide)) + 52, h = rows.length * 42 + 16;
      y -= h;
      if (y < HIGH) break;
      g.globalAlpha = s.glow; box(g, (NW - w) / 2, y, w, h, Math.min(29, h / 2), PILL);
      rows.forEach((r, i) => words(g, r, NW / 2, y + 30 + i * 42, BONE));
      y -= 8;
    }
  }
  /** What hangs on the belt, and what of that is in the hand. */
  private belt(glow: number) {
    const { game: { player: { inv } }, panel: { g } } = this, step = PLACE + 6, y = NH - ROW + 8;
    g.globalAlpha = glow;
    for (let i = 0; i < HOTBAR; i++) {
      const on = i === inv.selected, s = inv.slots[i], x = (NW - HOTBAR * step + 6) / 2 + i * step, more = on ? 5 : 0;
      box(g, x - more / 2, y - more / 2, PLACE + more, PLACE + more, 8, on ? 'rgba(62, 68, 50, .92)' : PILL, on ? COPPER : LINE, on ? 3 : 2);
      if (s) stack(g, s, x - more / 2, y - more / 2, PLACE + more);
    }
  }
  /** What is running out. */
  private lacks(all: readonly Lack[]) {
    const { g } = this.panel, w = 230;
    all.forEach(([glyph, ink, fill, share, glow], i) => {
      const x = (NW - w) / 2 + 20, y = NH - ROW + PLACE + 44 + i * 44;
      g.globalAlpha = glow; box(g, x - 52, y - 20, w + 68, 40, 20, share < 0.26 ? ILL : PILL);
      sign(g, glyph, x - 26, y, 30, ink); bar(g, x, y - 9, w, 18, share, fill);
    });
  }
  private things(all: readonly { key: string; n: number; glow: number }[]) {
    const { g } = this.panel, room = NW - GAINS - 70, wide = (t: string) => g.measureText(t).width, tall = (l: readonly string[]) => l.length * 32 + 11;
    g.font = font(27, 500); g.textAlign = 'left'; g.textBaseline = 'middle';
    const names = all.map((q) => { const t = `${q.n} ${nameOf(q.key)}`; return even(t, room, wide) ?? [short(g, t, room)]; });
    // long names take two lines, and when that gets too much the oldest have to do with one
    let much = names.reduce((sum, l) => sum + tall(l) + 5, -5), y = NH - 4;
    names.forEach((l, i) => { if (much > ROW - 4) { names[i] = [short(g, l.join(' '), room)]; much -= tall(l) - tall(names[i]); } });
    for (let i = all.length - 1; i >= 0; i--) {
      const q = all[i]!, l = names[i]!, h = tall(l), w = Math.max(...l.map(wide)) + 62, x = NW - 4 - w;
      y -= h;
      g.globalAlpha = q.glow; box(g, x, y, w, h, 9, PILL);
      thing(g, q.key, x + 3, y + h / 2 - 19.5, 39); l.forEach((t, k) => words(g, t, x + 48, y + 22.5 + k * 32, BONE));
      y -= 5;
    }
  }
}

/** The canvas for what the others say: the newest at the very bottom, and above it as much of the rest as fits. */
const CW = 680, CH = 328;

class Talk implements Part {
  readonly panel = new Panel(CW, CH, CW / NW, 1);
  due = 0;
  past = 0;
  /** How far up from its bottom something is written on it, as a share of how wide it is. */
  deep = 0;
  private readonly reports: Reports;
  private was = '';
  constructor(reports: Reports) {
    this.reports = reports;
    this.panel.lost = () => { this.was = ''; };
    this.paint([{ name: null, text: 'Ab 0', glow: 1 }, { name: 'Ab 0', text: 'Ab 0', glow: 1 }]); this.paint([]); // see News
  }
  update(_: number, now: number) {
    const all = this.reports.talk.map((t) => ({ ...t, glow: steps(lingers(now - t.since, TALK.stay, TALK.out)) })), look = all.map((t) => `${t.name}\n${t.text}\n${t.glow}`).join('\n');
    this.panel.shown = look !== '';
    if (look === this.was) return false;
    this.was = look;
    this.paint(all);
    this.panel.changed();
    return true;
  }
  private paint(all: readonly { name: string | null; text: string; glow: number }[]) {
    const { panel: { g } } = this, bold = font(28, 600), plain = font(28), news = font(28, 400, true, true), most = CW - 56, end = CH - 4, wide = (t: string) => g.measureText(t).width;
    let y = end, top = CH;
    g.globalAlpha = 1; g.clearRect(0, 0, CW, CH);
    g.textAlign = 'left'; g.textBaseline = 'middle';
    for (const t of [...all].reverse()) {
      const fit = Math.floor((y - 10) / 36);
      if (fit < 1) break;
      g.font = bold;
      const who = t.name ? short(g, t.name, 260) : '', lead = who ? wide(who) + 13 : 0;
      g.font = who ? plain : news;
      let rows = wrap(t.text, most, lead, wide);
      // the newest one loses its end if it is too long for all of this, and the ones before go out at the top, line by line
      const gone = rows.length - fit, first = gone < 1 || y === end ? lead : 0;
      if (gone > 0) rows = y === end ? [...rows.slice(0, fit - 1), short(g, rows.slice(fit - 1).join(' '), most)] : rows.slice(gone).map((r, i) => (i ? r : `… ${r}`));
      const w = Math.max(...rows.map((r, i) => (i ? 0 : first) + wide(r))) + 28, h = rows.length * 36 + 10;
      y -= h; top = y;
      g.globalAlpha = t.glow; box(g, 4, y, w, h, 9, PILL);
      rows.forEach((r, i) => words(g, r, 18 + (i ? 0 : first), y + 24 + i * 36, who ? BONE : DIM));
      if (first) { g.font = bold; words(g, who, 18, y + 24, '#e0a877'); }
      y -= 5;
    }
    this.deep = (CH - top) / CW;
  }
}

// ------------------------------------------------------------------ above the heads of the others

/** The canvas for a name, and how large its letters are on it. */
const TW = 640, TH = 92, LETTERS = 50;
/** So many names at once, looked for so often, in seconds, with so many looks through the world in one picture. */
const NAMES = 12, LOOK = 0.2, LOOKS = 3;
/** How tall letters are in the world, in metres, so that they can be read from so far away. Beyond some fifteen metres they get smaller, as everything does, but only as long as they can still be read. */
export const lettersAt = (away: number) => Math.max(clamp(away * 0.02, 0.1, 0.28), away * 0.0125);

class Tags {
  readonly panels: readonly Panel[];
  size = 1;
  private readonly game: Game;
  private readonly voice: VoiceChat | null;
  /** Who has which panel, what is painted on it, and whom that shows. */
  private readonly whose: (Peer | null)[];
  private readonly was: string[];
  private readonly shows: (Peer | null)[];
  /** Is there nothing between the player and them, and when was that last looked at? */
  private readonly views = new Map<Peer, { clear: boolean; at: number }>();
  private next = 0;
  constructor(game: Game, voice: VoiceChat | null) {
    this.game = game; this.voice = voice;
    this.panels = Array.from({ length: game.link ? NAMES : 0 }, () => new Panel(TW, TH, 1, 0, true));
    this.whose = this.panels.map(() => null); this.shows = this.panels.map(() => null); this.was = this.panels.map(() => '');
    this.panels.forEach((p, i) => { p.lost = () => { this.was[i] = ''; }; });
    if (this.panels[0]) this.paint(this.panels[0], 'Ab 0', ['#000', true], 1); // see News
  }
  private reach(p: Peer) { return p.sneaking ? 8 : 64; }

  update(now: number, head: THREE.Vector3, bare: boolean) {
    const { game: { link, world }, panels, whose, views } = this;
    if (!link) return;
    const away = (p: Peer) => Math.hypot(p.at.x - head.x, p.at.y + 1.6 - head.y, p.at.z - head.z), here = (p: Peer) => !bare && link.peers.all.get(p.id) === p && !p.dead && !p.now.asleep && away(p) < this.reach(p);
    // first those whom nobody has looked at for longest, or in a crowd there would never be time for some
    const since = (p: Peer) => views.get(p)?.at ?? -1e9;
    for (const p of [...link.peers.all.values()].filter((p) => now - since(p) >= LOOK && here(p)).sort((a, b) => since(a) - since(b)).slice(0, LOOKS))
      views.set(p, { at: now, clear: clear((x, y, z) => world.get(x, y, z), head.x, head.y, head.z, p.at.x, p.at.y + p.body.h - 0.1, p.at.z) });
    if (now >= this.next) {
      this.next = now + LOOK;
      for (const p of views.keys()) if (link.peers.all.get(p.id) !== p) views.delete(p);
      const best = [...views].filter(([p, v]) => v.clear && here(p)).map(([p]) => p).sort((a, b) => away(a) - away(b)).slice(0, NAMES);
      whose.forEach((p, i) => { if (p && !best.includes(p)) whose[i] = null; });
      best.forEach((p, rank) => { let i = whose.indexOf(p); if (i < 0) whose[i = whose.indexOf(null)] = p; panels[i]!.mesh.renderOrder = -rank / NAMES; }); // the nearest is drawn last
    }
    let painted = false; // one a picture
    panels.forEach((panel, i) => {
      const p = whose[i] ?? null, on = !!p && here(p) && !!views.get(p)?.clear;
      panel.shown = false;
      if (!on) return;
      const [colour, again] = link.peers.badge(p.id), speaks = this.voice?.on ? this.voice.speaks(p.id) : 0, mute = !!this.voice?.on && this.voice.ways(p.id).mute, look = [p.name, colour, again, mute ? 'mute' : speaks].join();
      if (look !== this.was[i]) {
        if (!painted) { painted = true; this.was[i] = look; this.shows[i] = p; this.paint(panel, p.name, [colour, again], mute ? 'mute' : speaks); } else if (this.shows[i] !== p) return; // until it is its turn the old picture will do, if that was theirs
      }
      const far = away(p), reach = this.reach(p), tall = p.body.h < 1 ? 1.15 : p.sneaking ? 1.8 : 2.08;
      panel.wide = (TW / LETTERS) * lettersAt(far) * this.size;
      const { x, z } = p.at, y = p.at.y + tall + panel.tall / 2;
      panel.face(x, y, z, head, Math.atan2(head.y - y, Math.hypot(head.x - x, head.z - z)));
      panel.alpha = clamp((reach - far) / (reach * 0.25), 0, 1);
      panel.shown = true;
    });
  }

  private paint(panel: Panel, name: string, badge: [string, boolean], voice: number | 'mute') {
    const { g } = panel, loud = voice ? 62 : 0;
    g.clearRect(0, 0, TW, TH);
    let size = LETTERS;
    g.font = font(size, 500, true);
    const most = TW - 72 - loud - 26, full = g.measureText(name).width;
    if (full > most) g.font = font((size = Math.max(36, Math.floor((size * most) / full))), 500, true);
    const text = short(g, name, most), w = 72 + g.measureText(text).width + loud + 24, x = (TW - w) / 2, mid = TH / 2;
    box(g, x, 10, w, TH - 20, 20, 'rgba(14, 17, 12, .66)');
    spot(g, badge, x + 41, mid, 16);
    g.textAlign = 'left'; g.textBaseline = 'middle'; words(g, text, x + 72, mid + 2, BONE);
    if (loud) sign(g, GLYPH.voice, x + w - 54, mid, 54, voice === 'mute' ? '#e58671' : voice === 2 ? '#a9dbe8' : '#ffd9ae', voice === 'mute' ? ['near', 'far'] : voice === 2 ? ['not', 'far'] : ['not']);
    panel.changed();
  }
}

// ------------------------------------------------------------------ all of it

/** What the page shows around the edges of the picture while somebody plays, for whoever wears a headset and has no edges: on the wrist, in passing, and above the heads of the others. */
export class Glance implements Crier {
  /** On the back of the left wrist. It is only painted while it is shown, which whoever places it decides. */
  readonly wrist: Panel;
  /** Hangs in front of the player, and so does what the others say. Both are only shown while there is something on them. */
  readonly news: Panel;
  readonly talk: Panel;
  /** Places in the world, unlike the others. */
  readonly tags: readonly Panel[];
  private readonly ui: Ui;
  private readonly reports = new Reports();
  private readonly arm: Wrist;
  private readonly board: News;
  private readonly lines: Talk;
  private readonly names: Tags;
  /** Whether somebody looked at the wrist in the picture before, and whether a window was open. */
  private looked = false;
  private waited = false;
  /** A window is open. The news hang above it then, and only those that answer what somebody does in there: the rest comes when they are done. What the others say goes on, below it. */
  waits = false;
  /** Where on their panel the answers end: from its top, as a share of how tall it is. */
  readonly foot = FOOT / NH;
  /** How far up from the bottom of its panel there is talk, in metres. */
  get deep() { return this.lines.deep * this.talk.wide; }
  /** So much larger than usual the names above the heads are. */
  set size(n: number) { this.names.size = n; }

  constructor(game: Game, ui: Ui, voice: VoiceChat | null) {
    this.ui = ui;
    this.arm = new Wrist(game, voice); this.board = new News(game, this.reports); this.lines = new Talk(this.reports); this.names = new Tags(game, voice);
    this.wrist = this.arm.panel; this.news = this.board.panel; this.talk = this.lines.panel; this.tags = this.names.panels;
  }
  say(text: string) { this.reports.say(text); }
  gained(key: string, n: number) { this.reports.gained(key, n); }
  chat(name: string | null, text: string) { this.reports.chat(name, text); }

  /** Every picture. `dt` and `now` are in seconds, as the game counts them, and `head` is where the head is in the world. True: there are pictures of things now that were missing. */
  update(dt: number, now: number, head: THREE.Vector3): boolean {
    const { arm, board, lines, wrist, news, talk, waits, ui: { bare, talking } } = this;
    this.reports.pass(now, waits);
    this.names.update(now, head, bare);
    // never two of them in one picture. First comes who has waited for longest, but whoever turns their wrist sees at once how it is now, and nothing old hangs above a window that has just opened
    let next: Part | null = null, painted = false;
    for (const p of [arm, board, lines]) { p.past += dt; if (now >= p.due && (p !== arm || wrist.shown) && (!next || p.due < next.due)) next = p; }
    if (waits !== this.waited) next = board; else if (wrist.shown && !this.looked) next = arm;
    if (next) { painted = next.update(next.past, now, waits); next.due = now + BEAT; next.past = 0; }
    this.looked = wrist.shown; this.waited = waits;
    if (bare) news.shown = false;
    if (bare || talking) talk.shown = false; // whoever is writing has it all in front of them
    return !painted && develop();
  }
}
