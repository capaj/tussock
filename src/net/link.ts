import { pack, unpack, type Look } from '../entity/look.ts';
import { Mob, type Deed, type Extra } from '../entity/mobs.ts';
import { Ride, Steed } from '../entity/rides.ts';
import { Post, type Knot } from '../entity/tethers.ts';
import type { Game } from '../game/game.ts';
import type { HelixEventOp } from '../game/helix_events.ts';
import { bundle, clean, same, used, type KilnState, type Slot, type Stack } from '../game/inventory.ts';
import { item } from '../game/items.ts';
import { LYING } from '../game/physics.ts';
import type { Player } from '../game/player.ts';
import { runic } from '../game/runes.ts';
import { BOXES, pos, type BoxKind } from '../game/sim.ts';
import type { Breaking, Fx, Noises } from '../game/stage.ts';
import * as B from '../world/blocks.ts';
import { EchoFlock, EchoMobs, EchoRides, EchoTethers, EchoThings } from './echo.ts';
import { built, lineTo, me } from './join.ts';
import { Peers, type Peer } from './peers.ts';
import { Reserve } from './reserve.ts';
import { AUDIO, DIALECT, EDITS, Eye, FLOCK, FX, Pen, SNAPSHOT, STATE, getEdits, getFlock, getSnapshot, howOf, putPerson, signs, type FromClient, type FromServer, type PersonState, type Shift, type Snapshot, type Welcome } from './wire.ts';

/** Why somebody did not get in: nobody answered, the page is not the right version, or the server would not have them. */
export class Refusal extends Error {
  readonly kind: 'away' | 'version' | 'no';
  constructor(text: string, kind: Refusal['kind']) { super(text); this.kind = kind; }
}

/** The line to a server. Knows what the player did that the server has not confirmed yet. */
export class Link {
  readonly welcome: Welcome;
  /** Changes made to the world before we came. */
  readonly edits: Map<number, Map<number, number>>;
  readonly peers = new Peers();
  /** Whether this player owns the server, and who they do not let in. */
  readonly owner: boolean;
  barred: string[];
  /** Set once the connection is gone, with the reason. */
  lost: string | null = null;
  /** The server ended it on purpose, for instance by showing the player the door. */
  shown = false;
  onLost: (reason: string) => void = () => {};
  /** A word for the second line, and who has voice chat on, null = nobody can. See voicechat.ts. */
  onVoice: (word: string) => void = () => {};
  onVoices: (who: number[] | null) => void = () => {};
  private readonly ws: WebSocket;
  private game: Game | null = null;
  /** Messages that came in while the world was still being set up. */
  private early: FromServer[] = [];
  private readonly reserve = new Reserve<Snapshot>();
  private seq = 0;
  /** Own changes the server has not answered yet: place -> number of the change. */
  private readonly mine = new Map<number, number>();
  private box: { slots: Slot[]; shadow: Slot[]; seq: number; opened: () => void; at: [number, number, number]; kind: BoxKind; ready: boolean } | null = null;
  private kept = '';
  private heard = 0;
  /** Something went out of the satchel or into it; the server has to know what is left before anything else happens. */
  private owing = false;
  /** What still has to go back as soon as they have some of it again. `fresh`: they have only just heard of it. */
  private debts: (Stack & { fresh?: true })[] = [];
  private readonly pen = new Pen();
  sleepers: [number, number] = [0, 1];
  /** How long everybody's line takes there and back, in ms, -1 = not known yet. */
  readonly pings = new Map<number, number>();

  private constructor(ws: WebSocket, welcome: Welcome, edits: Link['edits']) {
    this.ws = ws; this.welcome = welcome; this.edits = edits;
    this.owner = welcome.owner === true;
    this.barred = [...(welcome.barred ?? [])];
    for (const [id, name, look] of welcome.people) this.peers.greet(id, name, unpack(look));
    ws.onmessage = (e: MessageEvent<string | ArrayBuffer>) => { try { this.receive(e.data); } catch (err) { console.error('message from the server:', err); } };
    ws.onclose = (e) => { this.shown = e.code === 4000; this.drop(e.reason || 'The connection to the server was lost'); };
  }

  /** Fails with a `Refusal`. */
  static open(host: string, name: string, password: string, like: { look: Look; since: number }, step: (text: string) => void, key = ''): Promise<Link> {
    return new Promise((ok, bad) => {
      let ws: WebSocket;
      try { ws = new WebSocket(lineTo(host)); } catch { bad(new Refusal(`${host} is not an address`, 'no')); return; }
      ws.binaryType = 'arraybuffer';
      let welcome: Welcome | null = null;
      const fail = (text: string, kind: Refusal['kind'] = 'away') => { clearTimeout(late); ws.onclose = null; ws.close(); bad(new Refusal(text, kind)); }, late = setTimeout(() => fail(`${host} does not answer`), 8000);
      ws.onopen = () => { step('Knocking at the door'); ws.send(JSON.stringify(['hello', { dialect: DIALECT, name, password, me: me(), built: built(), look: pack(like.look), since: like.since, ...(key ? { key } : {}) }] satisfies FromClient)); };
      ws.onclose = (e) => fail(e.reason || `No server answers at ${host}`);
      ws.onmessage = (e: MessageEvent<string | ArrayBuffer>) => {
        if (typeof e.data === 'string') {
          const m = JSON.parse(e.data) as FromServer;
          // servers from before the third word was added only have this sentence
          if (m[0] === 'no') fail(m[1], m[2] ?? (m[1].startsWith('This server runs another version') ? 'version' : 'no')); else if (m[0] === 'welcome') { welcome = m[1]; step('Hearing what changed'); }
          return;
        }
        const eye = new Eye(e.data);
        if (eye.u8() !== EDITS || !welcome) return;
        const edits: Link['edits'] = new Map();
        getEdits(eye, edits);
        clearTimeout(late);
        ok(new Link(ws, welcome, edits));
      };
    });
  }

  get id() { return this.welcome.id; }
  get player(): Player | null { return this.game?.player ?? null; }
  /** Seen and heard by the player alone. */
  get raw(): { fx: Fx; audio: Noises } { const g = this.game!; return { fx: g.engine.fx, audio: g.sound }; }
  /** What the player looks like here. */
  get look(): Look { return this.peers.looks.get(this.id)!; }
  /** The player has changed their looks. */
  dress(look: Look, since: number) { this.peers.dress(this.id, look); this.send(['look', pack(look), since]); }
  /** How many are in the world. */
  get crowd() { return this.peers.names.size; }
  kick(id: number) { if (this.owner) this.send(['kick', id]); }
  ban(id: number) { if (this.owner) this.send(['ban', id]); }
  pardon(name: string) { if (this.owner) this.send(['pardon', name]); }
  helixEvent(op: HelixEventOp, arg?: string) { this.send(arg === undefined ? ['helixEvent', op] : ['helixEvent', op, arg]); }

  send(m: FromClient) { if (m[0] === 'drop' || m[0] === 'shoot' || m[0] === 'lob' || m[0] === 'rocket' || m[0] === 'set' || m[0] === 'shift' || m[0] === 'lay' || m[0] === 'show' || m[0] === 'take' || m[0] === 'pluck') this.owing = true; if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m)); }
  private drop(reason: string) { if (this.lost !== null) return; this.lost = reason; this.onLost(reason); }
  /** Says goodbye and hands over the belongings. */
  close() { this.keep(true); this.lost ??= ''; this.ws.close(1000); }

  /** The world is built: catch up on everything that happened meanwhile. */
  attach(game: Game) { this.game = game; if (this.welcome.helixEvent) game.events?.follow(this.welcome.helixEvent); for (const [k, t] of this.welcome.signs) game.sim.signs.set(k, t); for (const [k, name, mine] of this.welcome.stones) game.sim.stones.hear(game.player, k, name, mine); for (const [k, l] of this.welcome.fires) this.hang(k, l); for (const [k, l] of this.welcome.shown) this.exhibit(k, l); game.world.layOut(this.welcome.laid); const e = this.early; this.early = []; for (const m of e) this.handle(m); }
  /** The world is on screen; from here on the player is part of it. */
  arrive() {
    this.send(['here']);
    // reports come twenty times a second. A long silence means that the line is dead, even if nobody hung up
    let ears = performance.now();
    this.heard = ears;
    const watch = setInterval(() => {
      const now = performance.now(), slept = now - ears > 6000; // this computer itself was asleep; give the line a moment
      ears = now;
      if (this.lost !== null) clearInterval(watch); else if (slept) this.heard = Math.max(this.heard, now - 5000); else if (now - this.heard > 9000) { this.drop('The server has gone silent'); this.ws.close(); }
    }, 1000);
  }

  private hang(k: number, keys: string[]) { const { fires } = this.game!.sim; if (keys.length) fires.set(k, keys.map((key) => ({ key, left: Infinity }))); else fires.delete(k); }

  private exhibit(k: number, slots: Slot[]) { const { shown } = this.game!.sim; if (slots.some(Boolean)) shown.set(k, clean(slots)); else shown.delete(k); }

  // ------------------------------------------------------------ hearing

  private receive(data: string | ArrayBuffer) {
    this.heard = performance.now();
    if (typeof data === 'string') { const m = JSON.parse(data) as FromServer; if (m[0] === 'ping') this.send(['pong', m[1]]); else if (this.game) this.handle(m); else this.early.push(m); return; }
    const e = new Eye(data), what = e.u8();
    if (what === FLOCK && this.game) { (this.game.flock as EchoFlock).hear(getFlock(e)); return; }
    if (what !== SNAPSHOT) return;
    this.reserve.put(getSnapshot(e));
  }

  private handle(m: FromServer) {
    const g = this.game!, p = g.player, raw = g.engine;
    switch (m[0]) {
      case 'sets': {
        const [, ack, l] = m;
        for (let i = 0; i < l.length; i += 4) {
          const x = l[i]!, y = l[i + 1]!, z = l[i + 2]!, k = pos(x, y, z), own = this.mine.get(k);
          if (own !== undefined) { if (own > ack) continue; this.mine.delete(k); }
          const before = g.get(x, y, z);
          g.world.apply(x, y, z, l[i + 3]!);
          if (g.world.loaded(x, z)) g.sim.posts.changed(x, y, z, l[i + 3]!, before);
        }
        raw.touchShadows();
        break;
      }
      case 'fx': if (m[1] in FX) { (raw.fx as unknown as Record<string, (...a: unknown[]) => void>)[m[1]]!(...m.slice(2)); if (m[1] === 'blast') g.shake(m[2] as number, m[4] as number); } break;
      case 'audio': if (m[1] in AUDIO) (g.sound as unknown as Record<string, (...a: unknown[]) => void>)[m[1]]!(...m.slice(2)); break;
      case 'give': {
        const s = bundle(m[1], m[2], m[3], m[5]), left = this.gets(s, m[4]);
        if (left) g.toss({ ...s, n: left });
        this.owing = true;
        break;
      }
      case 'owe': this.owe(bundle(m[1], m[2], m[3], m[4])); break;
      case 'took': { const over = (g.things as EchoThings).took(m[1], m[2], m[3]); if (over) this.owe(over); break; }
      case 'lies': (g.things as EchoThings).lies(m[1], m[2], m[3]); break;
      case 'hurt': p.hurt(m[1], m[2], m[3]); break;
      case 'learn': p.learn(m[1]); this.owing = true; break;
      case 'dose': p.dose({ effect: m[1], level: m[2], ticks: m[3] }, m[4], m[5]); break;
      case 'shove': {
        const on = m[4] ? g.steered(p) : null; // a gust carries off what they steer, and that moves nowhere but here
        if (on instanceof Ride) g.rides.shove(on, m[1], m[2], m[3]); else if (on) { const { body: b } = on; b.vx += m[1]; b.vy += m[2]; b.vz += m[3]; b.loft(); } else p.shove(m[1], m[2], m[3], m[4]);
        break;
      }
      case 'box': this.fill(m); break;
      case 'slide': g.things.slide(m[1], m[2], m[3], m[4], m[5]); break;
      case 'sign': g.sim.signs.set(pos(m[1], m[2], m[3]), m[4]); break;
      case 'fire': this.hang(pos(m[1], m[2], m[3]), m[4]); break;
      case 'stone': { const k = pos(m[1], m[2], m[3]); g.sim.stones.hear(p, k, m[4], m[5]); g.marked(k); break; }
      case 'warp': g.granted(pos(m[1], m[2], m[3])); break;
      case 'laid': if (g.world.cover(m[1], m[2], m[3], m[4], m[5])) raw.touchShadows(); break;
      case 'shown': this.exhibit(pos(m[1], m[2], m[3]), m[4]); break;
      case 'join': this.peers.greet(m[1], m[2], unpack(m[3])); if (m[1] !== this.id) g.ui.chat(null, `${m[2]} joined`); break;
      case 'look': this.peers.dress(m[1], unpack(m[2])); break;
      case 'leave': { const n = this.peers.names.get(m[1]); this.peers.names.delete(m[1]); this.peers.looks.delete(m[1]); if (n) g.ui.chat(null, `${n} left`); break; }
      case 'say': g.ui.chat(m[1], m[2]); break;
      case 'note': g.ui.say(m[1]); break;
      case 'voice': this.onVoice(m[1]); break;
      case 'voices': this.onVoices(m[1]); break;
      case 'barred': this.barred = m[1]; break;
      case 'whisk': if (m[6]) g.whisk([m[1], m[2], m[3]], m[4], m[5], m[6], null, m[7]); else p.whisk(m[1], m[2], m[3]); break;
      case 'home': g.homeward(); break;
      case 'pings': this.pings.clear(); for (let i = 0; i + 1 < m[1].length; i += 2) this.pings.set(m[1][i]!, m[1][i + 1]!); break;
      case 'sleep': this.sleepers = [m[1], m[2]]; if (g.asleep) g.ui.say(`${m[1]} of ${m[2]} asleep. Press ${g.use.names.jump} to get up`); break;
      case 'morning': g.follow(60, m[1], [0, 0]); g.wake(); break;
      case 'helixEvent': g.events?.follow(m[1]); break;
    }
  }

  /** Something has to go back. Of whatever comes in stacks it does so at once: as long as they have more of it, nothing that they have thrown to somebody comes flying back. */
  private owe(s: Stack) { const n = item(s.key).stack > 1 ? this.game!.ui.owe(s) : s.n; if (n > 0) this.debts.push({ ...s, n, fresh: true }); }
  /** By now everything they have thrown away is on its way back. For the rest they pay with what they still have, if need be out of the crate that was open when they heard of it, or with what they wear. What is nowhere they owe, however long it takes until they have some again: otherwise it would be in the world twice. */
  private settle() {
    for (const { fresh, ...s } of this.debts.splice(0)) {
      const n = this.game!.ui.owe(s, fresh && this.box?.slots);
      if (n > 0) this.debts.push({ ...s, n });
    }
  }
  /** How many of those they owe. */
  owed(s: Stack): number { return this.debts.reduce((n, d) => n + (used(s, d) ? d.n : 0), 0); }
  /** They get something. What they owe of it goes on at once, needs no room and is not shown as theirs. Returns how much does not fit. */
  gets(s: Stack, shown = true): number {
    const p = this.game!.player;
    let { n } = s;
    for (const d of this.debts) if (used(s, d)) { const k = Math.min(d.n, n); d.n -= k; n -= k; }
    this.debts = this.debts.filter((d) => d.n > 0);
    return n && (shown ? p.grab({ ...s, n }) : p.inv.add({ ...s, n }));
  }

  // ------------------------------------------------------------ twenty times a second

  /** Before anything happens in a tick. `held`: the last picture took so long that more may have come than this page has heard. */
  step(held = false) {
    const g = this.game!, s = this.reserve.take(held);
    if (s) {
      g.follow(s.clock, s.days, s.sky);
      this.peers.follow(s.people, this.id);
      const who = (id: number) => (id === this.id ? g.player : this.peers.all.get(id) ?? null);
      (g.mobs as EchoMobs).follow(s.mobs, who, (id) => this.peers.names.get(id) ?? null);
      (g.things as EchoThings).follow(s.drops, s.falling, s.shots, s.orbs, who, s.tick);
      (g.rides as EchoRides).hear(s.rides, who);
      (g.tethers as EchoTethers).follow(s.tethers, who);
      (g.flock as EchoFlock).follow(s.tick);
    } else { // too late
      this.peers.rest(); (g.mobs as EchoMobs).rest(); (g.things as EchoThings).rest();
    }
    g.mobs.tick();
    g.things.tick();
    this.settle();
  }
  /** Reports what the player has done in this tick, as soon as it is over: each moment that waits here makes them later on everybody else's screen. */
  tell() {
    const g = this.game!;
    this.sync();
    if (this.ws.readyState === WebSocket.OPEN) { this.pen.at = 0; this.pen.u8(STATE); putPerson(this.pen, this.state()); this.ws.send(this.pen.done()); }
    if (this.owing || g.tick % 5 === 0) this.keep();
  }
  private state(): PersonState {
    const g = this.game!, p = g.player, b = p.body, u = g.use, steed = p.ride instanceof Steed ? p.ride.mob : null;
    return {
      id: this.id, x: b.x, y: b.y - (steed?.sag ?? 0), z: b.z, vy: b.vy, yaw: p.yaw, pitch: p.pitch, walked: p.walked % 65536, pace: p.pace, eye: p.eye,
      swing: u.swing, draw: u.guarding ? 1 : u.drawing ? Math.min(1, u.drawing / 20) : -1, eat: u.eating ? u.eating / 32 : u.calling ? 0 : -1, health: p.health, item: p.inv.main?.key ?? null, aside: p.inv.off?.key ?? null, gear: p.inv.armor.map((s) => s?.key ?? null),
      ...signs(p), sneaking: p.sneaking, flying: p.flying, grounded: steed ? steed.body.onGround : b.onGround, climbing: b.ladder && !b.onGround, swimming: b.wet > 0.7 && !b.onGround && !p.flying, dead: p.dead, asleep: g.asleep > 0, hurt: p.hurtTime > 0, sprinting: p.sprinting, burning: p.burning > 0 && !p.creative, runed: runic(p.inv.main), runedLeft: runic(p.inv.off), swingsLeft: u.swingsLeft, usesLeft: u.left, sits: !!p.seat, pets: u.petting > 0, gliding: p.gliding, boosting: p.gliding && p.boosts.length > 0, prone: !p.gliding && !p.surging && b.h === LYING, surging: p.surging > 0,
      ride: p.ride?.id ?? 0, turn: p.ride?.yaw ?? 0, push: p.steer?.forward ?? 0, side: p.steer?.strafe ?? 0,
      raft: p.raft?.m.id ?? 0, rx: p.raft ? b.x - p.raft.x : 0, rz: p.raft ? b.z - p.raft.z : 0,
    };
  }
  /** Lets the server look after the belongings, a quarter of a second after they changed at the latest: this computer may be gone the next moment. */
  keep(now = false) {
    const g = this.game;
    if (!g?.settled) return;
    this.owing = false;
    const s = g.player.save(g.ui.holding()), what = JSON.stringify([s.slots, s.armor, s.off, s.ender, s.lodestone, s.home, Math.ceil(s.health), s.food, s.level, s.seed, Math.round(s.bar! * 40), s.effects!.map((e) => `${e[0]}${e[1]}`)]);
    if (!now && what === this.kept && g.tick % 400) return;
    this.kept = what;
    this.send(['keep', s]);
  }

  // ------------------------------------------------------------ doing

  /** A block was changed here; the server has to follow. */
  changed(x: number, y: number, z: number, v: number, before: number) { this.mine.set(pos(x, y, z), ++this.seq); this.send(['set', this.seq, x, y, z, v, before]); }
  /** The player has broken what was there. `dice`: what comes out of it is rolled with these. Returns the number of the deed. */
  broke(x: number, y: number, z: number, v: number, o: Breaking, dice?: number): number { const no = this.deed(); this.mine.set(pos(x, y, z), no); const m: FromClient = ['break', no, x, y, z, v, howOf(o)]; if (dice !== undefined) m[7] = dice; this.send(m); return no; }
  /** Everything the player does gets a number. */
  deed(): number { return ++this.seq; }
  hit(who: Mob | Peer, amount: number, push: number, { fire = 0, spoils = 0, slow = 0 }: Extra) {
    const mob = 'kind' in who;
    this.send(['hit', mob ? 'mob' : 'person', who.id, amount, push, fire, spoils, slow]);
  }
  offer(m: Mob, key: string, what: Deed) { this.send(['offer', m.id, key, what]); }
  /** Has paid for one of their offers and taken what it brings. Whatever they do not agree to comes back. */
  trade(m: Mob, i: number, n: number) { this.send(['trade', m.id, i, n]); }
  hitch(e: Mob | Ride | Post, what: Knot, key: string | null) {
    const paid = what === 'lead' || what === 'start';
    if (paid) this.owing = true;
    this.send(e instanceof Post ? ['hitch', 'post', e.x, e.y, e.z, key ?? '', paid] : ['hitch', e instanceof Mob ? 'mob' : 'ride', e.id, 0, 0, key ?? '', paid]);
  }

  /** Lets the others hear and see what the player does. */
  relay<T extends object>(what: 'fx' | 'audio', o: T): T {
    const names = what === 'fx' ? FX : AUDIO, made = new Map<PropertyKey, unknown>();
    return new Proxy(o, {
      get: (t, k) => {
        const v = Reflect.get(t, k) as unknown;
        if (typeof v !== 'function') return v;
        let f = made.get(k);
        if (!f) made.set(k, (f = typeof k === 'string' && k in names ? (...a: unknown[]) => { (v as (...a: unknown[]) => void).apply(t, a); this.send([what, k, ...a]); } : v.bind(t)));
        return f;
      },
      set: (t, k, v) => Reflect.set(t, k, v),
    });
  }

  // ------------------------------------------------------------ crates and kilns

  open(kind: BoxKind, at: [number, number, number], opened: () => void) {
    this.box = { slots: [], shadow: [], seq: 0, opened, at, kind, ready: false };
    this.send(['open', kind, ...at]);
  }
  shut() { this.sync(); if (this.box) this.send(['shut']); this.box = null; }
  /** Tells the server what the player moved since the last time. */
  private sync() {
    const b = this.box, moves: Shift[] = [];
    if (!b?.ready) return;
    b.slots.forEach((s, i) => {
      const w = b.shadow[i] ?? null;
      if (same(s, w)) { if (s!.n !== w!.n) moves.push([i, s!.key, s!.wear ?? 0, s!.n - w!.n, s!.lore ?? '']); return; }
      if (w) moves.push([i, w.key, w.wear ?? 0, -w.n, w.lore ?? '']);
      if (s) moves.push([i, s.key, s.wear ?? 0, s.n, s.lore ?? '']);
    });
    if (!moves.length) return;
    b.seq = ++this.seq;
    b.shadow = clean(b.slots);
    this.send(['shift', b.seq, moves]);
  }
  private fill([, ack, slots, burn, burnMax, cook]: Extract<FromServer, ['box', ...unknown[]]>) {
    const b = this.box, sim = this.game!.sim;
    if (!b) return;
    const hearth = B.HEARTHS.has(BOXES[b.kind]);
    if (!b.ready) {
      if (BOXES[b.kind] < 0) { const r = this.game!.rides.bearer(b.at[0]); if (!r) { this.shut(); return; } r.slots = b.slots = clean(slots); }
      else if (!hearth) sim.crates.set(pos(...b.at), (b.slots = clean(slots))); else { const id = BOXES[b.kind], k: KilnState = { slots: clean(slots), burn, burnMax, cook, ...(id === B.KILN ? {} : { id }) }; sim.kilns.set(pos(...b.at), k); b.slots = k.slots; }
      b.shadow = clean(slots);
      b.ready = true;
      b.opened();
      return;
    }
    if (hearth) Object.assign(sim.kiln(...b.at), { burn, burnMax, cook });
    this.sync();
    if (b.seq > ack) return; // an answer to our last move is still on its way
    clean(slots).forEach((s, i) => { b.slots[i] = s; });
    b.shadow = clean(slots);
  }
}
