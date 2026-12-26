import { RECORDS } from '../audio/records.ts';
import { PICTURES } from '../data/pictures.ts';
import { DYES, FINISHES } from '../data/palette.ts';
import * as B from '../world/blocks.ts';
import { COVERS, UNDER, coverKey, coverOf, type Cover } from '../world/covers.ts';
import { PIECE, itemOf, read, write, type Look, type Piece, type PieceKey } from '../world/furniture.ts';
import { WORLD_H } from '../world/gen/terrain.ts';
import { BOUQUETS, KEYS } from '../world/pieces/decor.ts';
import { way } from '../world/pieces/piece.ts';
import { alike, coverable, covers, otherHalf, plan, seatAt, sheetKey, surface, together, type Cell } from './furnish.ts';
import type { Game } from './game.ts';
import { count, take, type Stack } from './inventory.ts';
import { item } from './items.ts';
import { FACES, type Hit } from './physics.ts';
import { heading, pos } from './places.ts';
import type { BoxKind } from './sim.ts';
import type { Use } from './use.ts';

/** Pieces on which one puts something small without having to sneak: whatever has a top and does nothing that would be in the way. */
const TOPS = new Set<string>(['table', 'round_table', 'coffee_table', 'desk', 'nightstand', 'cabinet', 'drawers', 'wardrobe', 'bookcase', 'counter', 'stove', 'icebox', 'piano', 'fireplace', 'column', 'joiners_bench'] satisfies PieceKey[]);
/** What slides open instead of swinging. */
const SLIDES = new Set<string>(['desk', 'nightstand', 'drawers'] satisfies PieceKey[]);
/** So many sides of blocks are papered at once at most. */
const WALL = 80;
const HOURS = ['twelve', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven'], PAST = ['', 'five', 'ten', 'a quarter', 'twenty', 'twenty-five'];

/** The time of day as one says it, to five minutes. The clock starts at sunrise. */
export function spoken(clock: number): string {
  const t = Math.round((clock / 1000 + 6) * 12) % 288, h = Math.floor(t / 12), m = t % 12, name = (k: number) => HOURS[k % 12]!;
  if (!m && h % 12 === 0) return h ? 'noon' : 'midnight';
  return `${!m ? `${name(h)} o'clock` : m === 6 ? `half past ${name(h)}` : m < 6 ? `${PAST[m]} past ${name(h)}` : `${PAST[12 - m]} to ${name(h + 1)}`} ${h < 5 || h > 21 ? 'at night' : h < 12 ? 'in the morning' : h < 18 ? 'in the afternoon' : 'in the evening'}`;
}

/** What hands do about the house: they put furniture down, sit on it, switch it on, fill it, paint it, and paper the walls. */
export class Housework {
  private readonly game: Game;
  private readonly use: Use;
  constructor(game: Game, use: Use) { this.game = game; this.use = use; }

  private noise(name: string, [x, y, z]: Cell, vol = 0.6) { this.game.audio.play(name, x + 0.5, y + 0.5, z + 0.5, vol); }
  private thud(v: number, [x, y, z]: Cell) { this.game.audio.place(B.BLOCKS[v & 255]!.sound, x + 0.5, y + 0.5, z + 0.5); }
  /** Something of the piece there is different from now on. */
  private alter(at: Cell, look: Partial<Look>) { const g = this.game, v = g.get(...at), id = v & 255; g.world.set(...at, B.voxel(id, write(PIECE[id]!, look, v >> 8))); }
  /** One of what is in the hand goes into it, and what was there before comes back. */
  private trade(back: string | null) { const { player: p } = this.game; if (back) this.use.exchange(back); else if (!p.creative) p.inv.spend(); }
  /** Something comes out of it. */
  private receive(key: string, n = 1) { const g = this.game, p = g.player; if (p.creative && p.inv.slots.some((s) => s?.key === key)) return; const s = { key, n: p.creative ? 1 : n }, left = p.inv.add(s); if (left) g.toss({ ...s, n: left }); }

  // ------------------------------------------------------------ putting it down

  /** Puts a piece of furniture where the player points, or says why it cannot go there. */
  place(h: Hit, voxel: number): boolean {
    const g = this.game, p = g.player, id = voxel & 255, piece = PIECE[id]!, look = g.wearer?.way ?? p.look(), at: Cell = [h.x, h.y, h.z];
    if (piece.key === 'candles' && (h.v & 255) === id) { // one more on the same plate
      const was = read(piece, h.v >> 8);
      if (was.more < 3 && was.colour === read(piece, voxel >> 8).colour) { this.alter(at, { more: was.more + 1 }); this.use.done(...at, id); return true; }
    }
    if (B.RUGS.has(id) && this.spread(h, voxel)) return true;
    const puts = plan({ get: g.get, hit: h, voxel, toward: (heading(look[0], look[2]) + 2) & 3 });
    if (!puts) return false;
    if (typeof puts === 'string') { g.ui.say(puts); return false; }
    if (puts.some(({ at: [, y] }) => y >= WORLD_H)) { g.ui.say('The sky is the limit here'); return false; }
    if (puts.some(({ at: [x, y, z], v }) => y < 1 || !g.world.loaded(x, z) || this.use.blocked(x, y, z, v))) return false;
    for (const { at, v, rug } of puts) { g.world.set(...at, v); if (rug) g.world.cover(...at, UNDER, rug); }
    this.use.done(...puts[0]!.at, id);
    return true;
  }
  /** Lays a rug or a carpet under furniture that stands there already. */
  spread(h: Hit, voxel: number): boolean {
    const g = this.game, f = FACES[h.face]!, up = B.TALL.has(h.v & 255) && (h.v >> 8) & 8 ? 1 : 0, at: Cell = covers(h.v) ? [h.x, h.y - up, h.z] : [h.x + f[0], h.y + f[1], h.z + f[2]], v = g.get(...at), id = v & 255;
    // it has to lie on a floor, not on the table under a vase
    if (!covers(v) || !B.OPAQUE[g.get(at[0], at[1] - 1, at[2]) & 255]) return false;
    const was = g.world.laidAt(...at, UNDER), facing = PIECE[voxel & 255] ? { facing: read(PIECE[id]!, v >> 8).facing } : null, rug = facing ? B.voxel(voxel & 255, write(PIECE[voxel & 255]!, facing, voxel >> 8)) : voxel;
    if (was === rug) return false;
    g.lay(at, UNDER, rug, true);
    this.thud(rug, at);
    this.trade(sheetKey(UNDER, was));
    return true;
  }

  // ------------------------------------------------------------ using it

  /** Uses a piece of furniture. Unless `fresh`, it only tells whether that would do something: whoever keeps the button down does not build against it. */
  touch(h: Hit, fresh: boolean): boolean {
    const { held } = this.game.player.inv, v = (held && item(held.key).voxel) ?? -1, id = h.v & 255, piece = PIECE[id]!;
    // whoever holds one more of the same goes on putting them up, and small things are meant for the top of it
    if (v >= 0 && (v & 255) === id && !B.BEDS.has(id)) return false;
    if (v >= 0 && h.face === 2 && B.petty(v) && TOPS.has(piece.key) && h.fy > (piece.top ?? 16) / 16 - 0.04) return false;
    const act = this.deed(h, piece, read(piece, h.v >> 8));
    if (act && fresh) act();
    return act !== null;
  }

  /** What would happen, or null when nothing does. */
  private deed(h: Hit, piece: Piece, look: Look): (() => void) | null {
    const g = this.game, p = g.player, { held } = p.inv, key = held?.key, at: Cell = [h.x, h.y, h.z], id = h.v & 255;
    if (p.sneaking && !p.inv.main && !p.inv.off) { const act = this.arrange(at, piece, look); if (act) return act; }
    if (piece.show) return this.exhibit(h, piece, look);
    if (piece.room || id === B.STOVE) return () => { const y = look.up ? h.y - 1 : h.y; this.noise(id === B.STOVE ? 'crateOpen' : SLIDES.has(piece.key) || (piece.key === 'counter' && look.on) ? 'drawer' : 'cupboard', at); g.openBox(piece.key as BoxKind, [h.x, y, h.z]); };
    switch (piece.key as PieceKey) {
      case 'joiners_bench': return () => { g.ui.open('joiner', [h.x, h.y, h.z]); };
      case 'table': case 'round_table': {
        const dye = key?.startsWith('carpet_') ? DYES.findIndex(([d]) => key === `carpet_${d}`) + 1 : 0, was = look.more;
        return !dye || dye === was ? null : () => { this.alter(at, { more: dye }); this.trade(was ? `carpet_${DYES[was - 1]![0]}` : null); this.noise('cloth', at); };
      }
      case 'bookcase': return this.shelve(at, look, 7);
      case 'book_stack': return this.shelve(at, look, 3);
      case 'tub': if (look.up && !this.wets(key, look.on)) return () => p.sit(at); return this.fill(at, look, look.on) ?? (() => this.flip(at));
      case 'sink': case 'washbasin': return this.fill(at, look, true) ?? (() => this.flip(at));
      case 'table_lamp': case 'floor_lamp': case 'wall_lamp': case 'pendant': case 'chandelier': case 'candles': case 'paper_lantern': case 'fairy_lights': case 'curtain': case 'fireplace': case 'aquarium': case 'gramophone': case 'screen': return () => this.flip(at);
      case 'bed_foot': case 'bed_head': return () => g.lieDown(h.x, h.y, h.z, ((look.facing + 2) & 3) | (id === B.BED_HEAD ? 4 : 0));
      case 'picture': return () => this.turnPicture(at, look, 1);
      case 'vase': {
        const now = key ? (BOUQUETS as readonly string[]).indexOf(key) : -1, was = BOUQUETS[look.more] || null;
        if (now > 0 && now !== look.more) return () => { this.alter(at, { more: now }); this.trade(was); this.rustle(at); };
        return key || !was ? null : () => { this.alter(at, { more: 0 }); this.receive(was); this.rustle(at); };
      }
      case 'wall_clock': case 'grandfather_clock': return () => { const t = spoken(g.clock); g.ui.say(`It is ${t}`); this.noise('tick', at, 0.5); };
      case 'piano': return () => this.strike(h, look);
      case 'globe': return () => { this.alter(at, { facing: (look.facing + 1) & 3 }); this.noise('spin', at, 0.4); };
      default: return piece.seat ? () => p.sit(at) : null;
    }
  }
  private rustle([x, y, z]: Cell) { this.game.audio.dig('grass', x + 0.5, y + 0.5, z + 0.5); }

  /** What somebody does who sneaks up on a piece with empty hands: they rearrange it. */
  private arrange(at: Cell, piece: Piece, look: Look): (() => void) | null {
    const g = this.game;
    switch (piece.key as PieceKey) {
      case 'counter': return () => { this.alter(at, { on: !look.on }); this.noise('drawer', at); };
      case 'vase': return () => { this.alter(at, { on: !look.on }); this.thud(g.get(...at), at); };
      case 'picture': return () => this.turnPicture(at, look, -1);
      case 'gramophone': return () => { const more = (look.more + 1) % RECORDS.length; this.alter(at, { more, on: true }); this.noise('needle', at, 0.5); g.ui.say(RECORDS[more]!); };
      case 'table': case 'round_table': if (look.more) return () => { this.alter(at, { more: 0 }); this.receive(`carpet_${DYES[look.more - 1]![0]}`); this.noise('cloth', at); };
    }
    const v = g.get(...at), twin = otherHalf(v);
    if (piece.put !== 'floor' || piece.bits.facing === undefined || B.BEDS.has(v & 255) || piece.twin || (piece.show && g.sim.shown.has(pos(...at)))) return null;
    return () => { // a quarter turn, with both halves of it
      const facing = (look.facing + 1) & 3;
      this.alter(at, { facing });
      if (twin) this.alter([at[0] + twin.at[0], at[1] + twin.at[1], at[2] + twin.at[2]], { facing });
      this.thud(v, at);
    };
  }

  /** Puts a book in, or takes one out. */
  private shelve(at: Cell, look: Look, most: number): (() => void) | null {
    const { held } = this.game.player.inv, turn = (n: number) => { this.alter(at, { more: look.more + n }); this.noise('page', at, 0.7); };
    if (held?.key === 'book' && !held.lore) return look.more < most ? () => { turn(1); this.trade(null); } : null;
    return held || !look.more ? null : () => { turn(-1); this.receive('book'); };
  }
  /** Is this something that water goes into or comes out of? */
  private wets(key: string | undefined, full: boolean) { return full ? key === 'bucket' || key === 'vial' || key === 'water_bucket' : key === 'water_bucket'; }
  /** Fills a bucket or a vial, or empties a bucket of water into it. */
  private fill(at: Cell, look: Look, full: boolean): (() => void) | null {
    const key = this.game.player.inv.held?.key, tub = PIECE[this.game.get(...at) & 255]!.key === 'tub';
    if (!this.wets(key, full)) return null;
    if (key === 'water_bucket') return () => { this.use.exchange('bucket'); this.noise('pour', at, 0.8); if (tub && !look.on) this.flip(at, true); };
    return () => { this.use.exchange(key === 'bucket' ? 'water_bucket' : 'water_vial'); this.noise('scoop', at, 0.7); };
  }

  /** Switches it on or off, and everything that belongs to it. */
  private flip(at: Cell, quiet = false) {
    const g = this.game, v = g.get(...at), id = v & 255, piece = PIECE[id]!, on = !read(piece, v >> 8).on, all = together(g.get, at).filter((c) => PIECE[g.get(...c) & 255]);
    for (const c of all) this.alter(c, { on });
    if (quiet) return;
    switch (piece.key as PieceKey) {
      case 'curtain': this.noise('curtain', at, 0.7); break;
      case 'screen': this.noise('fold', at, 0.7); break;
      case 'sink': case 'washbasin': case 'tub': this.noise('tap', at, 0.5); if (piece.key === 'tub') this.noise(on ? 'fill' : 'drain', at, 0.6); break;
      case 'candles': case 'chandelier': case 'fireplace': if (on) { this.noise('strikeSteel', at, piece.key === 'fireplace' ? 0.7 : 0.35); if (piece.key === 'fireplace') g.fx.sparkle(at[0] + 0.5, at[1] + 0.4, at[2] + 0.5, 6, [1.8, 1.0, 0.3]); } else { this.noise('hiss', at, 0.25); g.fx.smoke(at[0] + 0.5, at[1] + 0.7, at[2] + 0.5, 2, 0.6); } break;
      case 'gramophone': this.noise(on ? 'needle' : 'switchOff', at, 0.5); if (on) g.ui.say(RECORDS[read(piece, v >> 8).more]!); break;
      default: this.noise(on ? 'switchOn' : 'switchOff', at, 0.4);
    }
  }
  private turnPicture(at: Cell, look: Look, by: number) {
    const g = this.game, more = (look.more + by + PICTURES.length) % PICTURES.length;
    for (const c of together(g.get, at)) this.alter(c, { more });
    this.noise('page', at, 0.5);
    g.ui.say(PICTURES[more]!);
  }
  /** The key somebody points at. Pianos side by side go on with the next octave. */
  private strike(h: Hit, look: Look) {
    const g = this.game, id = h.v & 255, [x, z] = way((4 - look.facing) & 3, h.fx * 16 - 8, h.fz * 16 - 8).map((k) => k + 8) as [number, number], [dx, dz] = way(look.facing, 1, 0);
    const run = (s: number) => { let n = 0; while (n < 8) { const q = g.get(h.x + dx * s * (n + 1), h.y, h.z + dz * s * (n + 1)); if ((q & 255) !== id || read(PIECE[id]!, q >> 8).facing !== look.facing) break; n++; } return n; };
    const left = run(-1), right = run(1), a = left ? 0 : 1.6, w = ((right ? 16 : 14.4) - a) / 7, u = (x - a) / w, black = z < 10.6 ? KEYS.findIndex((k) => k.black && Math.abs(u - k.at) < 0.3) : -1, i = black >= 0 ? black : KEYS.findIndex((k) => !k.black && k.at === Math.min(6, Math.max(0, Math.floor(u))));
    const note = Math.min(96, Math.max(24, 60 + 12 * (left - Math.floor((left + right) / 2)) + i));
    g.audio.play(`piano_${note}`, h.x + h.fx, h.y + 0.6, h.z + h.fz, 1);
    g.hark(h.x + 0.5, h.y + 0.5, h.z + 0.5);
  }

  // ------------------------------------------------------------ things on show

  /** Puts what is in the hand on the plate, the shelf or the wall, or takes something off again. */
  private exhibit(h: Hit, piece: Piece, look: Look): (() => void) | null {
    const g = this.game, { held } = g.player.inv, { places } = piece.show!, shown = g.sim.shown.get(pos(h.x, h.y, h.z)) ?? [];
    const far = ([px, py, pz]: readonly [number, number, number]) => { const [dx, dz] = way(look.facing, px / 16 - 0.5, pz / 16 - 0.5); return Math.hypot(dx + 0.5 - h.fx, py / 16 - h.fy, dz + 0.5 - h.fz); };
    const order = places.map((_, i) => i).sort((a, b) => far(places[a]!) - far(places[b]!)), i = held ? order.find((k) => !shown[k]) ?? order[0]! : order.find((k) => shown[k]);
    if (i === undefined) return null;
    return () => { const s: Stack | null = held && { ...held, n: 1 }; if (g.exhibit(h.x, h.y, h.z, i, s)) this.noise(s ? 'shelve' : 'equip', [h.x, h.y, h.z], 0.5); };
  }

  // ------------------------------------------------------------ paint and paper

  /** A brush gives everything the next colour, and in the hand of somebody who sneaks the next kind of wood. */
  paint(h: Hit): boolean {
    const g = this.game, at: Cell = [h.x, h.y, h.z], id = h.v & 255, wood = g.player.sneaking, piece = PIECE[id], done = (n: string) => { this.noise('brush', at, 0.6); g.ui.say(n); return true; };
    const sheet = COVERS[g.world.laidAt(...at, h.face)];
    if (sheet) { // the whole wall at once for whoever sneaks
      const next = nextCover(sheet), all = wood ? surface(g.get, (x, y, z, s) => g.world.laidAt(x, y, z, s), at, h.face, WALL) : [at];
      if (next === sheet) return false;
      for (const c of all) g.lay(c, h.face, coverOf(next.key), false);
      return done(next.name);
    }
    if (id === B.WOOL || id === B.CARPET) { const to = ((h.v >> 8) + 1) & 7; g.world.set(...at, B.voxel(id, to)); return done(DYES[to]![1]); }
    if (!piece) return false;
    const look = read(piece, h.v >> 8), { finish, colour } = piece.bits, what = (wood && finish !== undefined) || colour === undefined ? finish === undefined ? null : 'finish' as const : 'colour' as const;
    if (!what) return false;
    const to = (look[what] + 1) % (what === 'finish' ? FINISHES : DYES).length;
    for (const c of alike(g.get, at)) this.alter(c, { [what]: to });
    return done((what === 'finish' ? FINISHES : DYES)[to]![1]);
  }

  /** Papers, paints or tiles the side of a block the player points at, and the whole wall for whoever sneaks. */
  cover(h: Hit, n: number, fresh: boolean): boolean {
    const g = this.game, p = g.player, { inv } = p, held = inv.held!, at: Cell = [h.x, h.y, h.z], now = COVERS[n]!, laid = (x: number, y: number, z: number, s: number) => g.world.laidAt(x, y, z, s);
    if (!coverable(h.v)) { if (fresh) g.ui.say(PIECE[h.v & 255] || B.KIND[h.v & 255] === 3 ? `${now.name.split(',')[0]} goes on walls and floors` : 'It does not hold on that'); return false; }
    if (laid(...at, h.face) === n) return false;
    const same = (key: string) => key === held.key, off = inv.off && inv.off !== held && same(inv.off.key) ? inv.off.n : 0, supply = p.creative ? WALL : count(inv.slots, same) + (inv.lefty ? held.n : off);
    const all = p.sneaking ? surface(g.get, laid, at, h.face, Math.min(WALL, supply)) : [at], back = new Map<string, number>();
    for (const c of all) { const was = coverKey(laid(...c, h.face)); if (was) back.set(was, (back.get(was) ?? 0) + 1); g.lay(c, h.face, n, true); }
    if (!p.creative) {
      const first = Math.min(held.n, all.length);
      inv.spend(first);
      take(inv.slots, same, all.length - first);
      for (const [key, k] of back) this.receive(key, k);
    }
    this.sheets(all, h, now);
    g.stats.placed += all.length;
    return true;
  }
  /** Shears take it off again, and pull a rug out from under furniture. Returns false when there is nothing of that kind. */
  strip(h: Hit): boolean {
    const g = this.game, p = g.player, at: Cell = [h.x, h.y, h.z], laid = (x: number, y: number, z: number, s: number) => g.world.laidAt(x, y, z, s), was = COVERS[laid(...at, h.face)];
    if (was) {
      const all = p.sneaking ? surface(g.get, laid, at, h.face, WALL) : [at];
      for (const c of all) g.lay(c, h.face, 0, true);
      if (!p.creative) this.receive(was.key, all.length);
      this.sheets(all, h, was);
      return true;
    }
    if (!covers(h.v)) return false;
    const foot: Cell = B.TALL.has(h.v & 255) && (h.v >> 8) & 8 ? [h.x, h.y - 1, h.z] : at, rug = laid(...foot, UNDER);
    if (!rug) return false;
    g.lay(foot, UNDER, 0, true);
    this.receive(sheetKey(UNDER, rug)!);
    this.thud(rug, foot);
    return true;
  }
  private sheets(all: readonly Cell[], h: Hit, c: Cover) {
    const g = this.game, f = FACES[h.face]!;
    g.audio.place(c.sound, h.x + h.fx, h.y + h.fy, h.z + h.fz);
    for (const [x, y, z] of all.slice(0, 12)) g.fx.peck(x + 0.5 + f[0] * 0.52, y + 0.5 + f[1] * 0.52, z + 0.5 + f[2] * 0.52, f[0], f[1], f[2], c.sound === 'cloth' ? B.voxel(B.WOOL, c.colour) : c.sound === 'wood' ? B.OAK_PLANKS : B.STONE, 3);
  }

  // ------------------------------------------------------------ choosing it

  /** The item that what one points at was made from, or null when it is none of ours. */
  itemOf(h: Hit): string | null {
    const g = this.game, c = coverKey(g.world.laidAt(h.x, h.y, h.z, h.face)), id = h.v & 255, piece = PIECE[id];
    if (c && c !== g.player.inv.held?.key) return c;
    if (!piece) return null;
    return itemOf(id === B.BED_HEAD ? PIECE[B.BED_FOOT]! : piece, read(piece, h.v >> 8));
  }
  /** Where somebody would sit there, whether there is somebody already or not. */
  seat(at: Cell) { return seatAt(this.game.get, ...at); }
}

/** The same paper in the next colour, the same panels in the next wood. */
function nextCover(c: Cover): Cover {
  const row = COVERS.filter((q): q is Cover => !!q && q.kind === c.kind && (q.kind === 'marble' || q.style === c.style));
  return row[(row.indexOf(c) + 1) % row.length]!;
}
