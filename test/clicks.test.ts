import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Rng } from '../src/core/math.ts';
import type { Game } from '../src/game/game.ts';
import { mark, type Slot, type Stack } from '../src/game/inventory.ts';
import { RECIPES, fits, item } from '../src/game/items.ts';
import { Ui } from '../src/ui/ui.ts';
import { Window, type Kind } from '../src/ui/windows.ts';
import * as B from '../src/world/blocks.ts';
import { openPage, page, type El } from './page.ts';
import { Play } from './workshop.ts';

type Cell = { el: El; list: () => Slot[]; i: number; role: string };
const one = (key: string, n = 1, more: Partial<Stack> = {}): Stack => ({ key, n, ...more });
let now = 0;

/** Somebody at a window with slots, and their mouse. */
class Hands {
  readonly w = new Play();
  readonly win: Window;
  shut = false;
  private buttons = 0;
  constructor(kind: Kind, own: Record<number, Stack> = {}, box: Record<number, Stack> = {}) {
    const { w } = this, at: [number, number, number] | null = kind === 'bag' || kind === 'catalog' ? null : [2, 11, 0];
    if (at) w.put(...at, { crate: B.CRATE, kiln: B.KILN, bench: B.WORKBENCH, dispenser: B.DISPENSER, anvil: B.ANVIL }[kind as string] ?? B.CRATE);
    for (const [i, s] of Object.entries(own)) this.own[Number(i)] = { ...s };
    this.win = new Window(w as unknown as Game, kind, at, () => { this.shut = true; });
    page.body.append(this.el);
    for (const [i, s] of Object.entries(box)) this.far[Number(i)] = { ...s };
    this.win.refresh();
  }
  get el() { return this.win.el as unknown as El; }
  get own() { return this.w.player.inv.slots; }
  /** The slots on the other side. */
  get far() { return this.cells.find((c) => c.role === 'box' || c.role === 'input')!.list(); }
  get cells() { return (this.win as unknown as { cells: Cell[] }).cells; }
  get carry() { return (this.win as unknown as { carry: Slot }).carry; }
  /** The first nine lie on the belt, the others above it. */
  mine(i: number) { return this.cells.find((c) => (c.role === 'hot' || c.role === 'store') && c.i === i)!; }
  yours(i: number) { return this.cells.find((c) => (c.role === 'box' || c.role === 'input' || c.role === 'fuel' || c.role === 'done') && c.i === i)!; }
  role(role: string, i = 0) { return this.cells.find((c) => c.role === role && c.i === i)!; }
  down(c: Cell, button = 0, more: object = {}) { this.buttons |= button === 2 ? 2 : 1; c.el.meet('mousedown', { button, buttons: this.buttons, ...more }); this.win.refresh(); }
  over(c: Cell, more: object = {}) { c.el.meet('mouseenter', { buttons: this.buttons, ...more }, false); this.win.refresh(); }
  up(button = 0) { this.buttons &= button === 2 ? ~2 : ~1; page.window.meet('mouseup', { button, buttons: this.buttons }); this.win.refresh(); }
  click(c: Cell, button = 0, more: object = {}) { now += 1000; this.down(c, button, more); this.up(button); }
  /** Goes over them one after the other with a button held down. */
  draw(l: Cell[], button = 0, more: object = {}) { now += 1000; this.down(l[0]!, button, more); for (const c of l.slice(1)) this.over(c, more); this.up(button); }
  wheel(c: Cell, deltaY: number, more: object = {}) { const e = c.el.meet('wheel', { deltaY, deltaMode: 0, ...more }); this.win.refresh(); return e; }
}
const kept = (l: readonly Slot[], ...at: number[]) => at.map((i) => (l[i] ? `${l[i]!.key} ${l[i]!.n}` : null));

beforeEach(() => { openPage(); now = 1000; vi.spyOn(performance, 'now').mockImplementation(() => now); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('quicker clicks', () => {
  it('lay down one at once with the right button, and one more in every slot it comes over, as often as it does', () => {
    const q = new Hands('crate', { 9: one('stick', 12) });
    q.click(q.mine(9));
    now += 1000; q.down(q.yours(0), 2);
    expect([kept(q.far, 0), q.carry]).toEqual([['stick 1'], one('stick', 11)]); // before the button is let go
    for (const c of [q.yours(1), q.yours(2), q.yours(1)]) q.over(c);
    q.up(2);
    expect([kept(q.far, 0, 1, 2, 3), q.carry!.n]).toEqual([['stick 1', 'stick 2', 'stick 1', null], 8]);
    q.over(q.yours(3));
    expect(q.far[3]).toBeNull();
  });
  it('share out what is in hand with the left button', () => {
    const q = new Hands('crate', { 9: one('stick', 11) }, { 2: one('coal', 3) });
    q.click(q.mine(9));
    q.draw([q.yours(0), q.yours(1), q.yours(2), q.yours(3)]); // the coal is in the way
    expect([kept(q.far, 0, 1, 2, 3), q.carry]).toEqual([['stick 3', 'stick 3', 'coal 3', 'stick 3'], one('stick', 2)]);
    q.click(q.yours(2));
    expect([kept(q.far, 2), q.carry]).toEqual([['stick 2'], one('coal', 3)]); // two things change places
  });
  it('collect more of the same with the left button, up to a full stack', () => {
    const q = new Hands('crate', { 9: one('stick', 30), 10: one('stick', 20), 11: one('coal', 5), 12: one('stick', 20), 13: one('stick', 14), 14: one('stick', 3) });
    q.draw([q.mine(9), q.mine(10), q.mine(11), q.mine(12), q.mine(13)]);
    expect([kept(q.own, 9, 10, 11, 12, 13), q.carry]).toEqual([[null, null, 'coal 5', 'stick 20', null], one('stick', 64)]);
    q.over(q.mine(12)); // the button is up again
    expect(kept(q.own, 12)).toEqual(['stick 20']);
    q.click(q.mine(9));
    now += 1000; q.down(q.mine(12)); q.over(q.mine(14), { buttons: 0 }); // let go somewhere outside of the page
    q.over(q.mine(14));
    expect([kept(q.own, 9, 14), q.carry!.n]).toEqual([['stick 64', 'stick 3'], 20]);
  });
  it('give back what somebody else was quicker to take, out of the hand first and then out of the satchel', () => {
    const q = new Hands('crate', { 9: one('coal', 3), 10: one('coal', 4) }), owe = (n: number) => Ui.prototype.owe.call({ game: q.w, window: q.win } as unknown as Ui, one('coal', n));
    q.click(q.mine(9));
    expect([owe(2), q.carry, kept(q.own, 10)]).toEqual([0, one('coal'), ['coal 4']]);
    expect([owe(3), q.carry, kept(q.own, 10)]).toEqual([0, null, ['coal 2']]);
    expect([owe(3), q.carry, kept(q.own, 10)]).toEqual([1, null, [null]]);
  });
  it('send across whatever they come over with Shift held', () => {
    const q = new Hands('crate', { 0: one('stick', 5), 1: one('coal', 6), 2: one('bone', 7), 3: one('stick', 8) });
    q.draw([q.mine(0), q.mine(1), q.mine(3)], 0, { shiftKey: true });
    expect([kept(q.own, 0, 1, 2, 3), kept(q.far, 0, 1, 2)]).toEqual([[null, null, 'bone 7', null], ['stick 13', 'coal 6', null]]);
    q.over(q.mine(2), { shiftKey: true });
    expect(kept(q.own, 2)).toEqual(['bone 7']);
    q.draw([q.yours(5), q.yours(0), q.yours(1)], 0, { shiftKey: true }); // it may begin in an empty slot
    expect([kept(q.far, 0, 1), kept(q.own, 9, 10)]).toEqual([[null, null], ['stick 13', 'coal 6']]);
  });
  it('move one thing for every notch of the wheel: down sends it across, up fetches one', () => {
    const q = new Hands('crate', { 9: one('stick', 3) }, { 4: one('stick', 2), 6: one('stick', 9) });
    expect(q.wheel(q.mine(9), 100).defaultPrevented).toBe(true);
    expect([kept(q.own, 9), kept(q.far, 4, 6)]).toEqual([['stick 2'], ['stick 3', 'stick 9']]);
    q.wheel(q.mine(9), 240); // two at once
    expect([kept(q.own, 9), kept(q.far, 4)]).toEqual([[null], ['stick 5']]);
    q.wheel(q.mine(9), 100); q.wheel(q.mine(9), -100); // nothing is there that one could want more of
    expect(kept(q.own, 9)).toEqual([null]);
    q.wheel(q.yours(4), 100); q.wheel(q.mine(9), -100); q.wheel(q.mine(9), -100);
    expect([kept(q.own, 9), kept(q.far, 4, 6)]).toEqual([['stick 3'], ['stick 4', 'stick 7']]); // from the last of them first
    for (const e of [q.wheel(q.mine(9), 100, { ctrlKey: true })]) expect(e.defaultPrevented).toBe(false); // that one makes the page larger
    expect(kept(q.own, 9)).toEqual(['stick 3']);
  });
  it('count the small steps of a touch pad together, and the lines of other browsers for what they are', () => {
    const q = new Hands('crate', { 9: one('stick', 30) });
    for (let i = 0; i < 9; i++) { now += 16; q.wheel(q.mine(9), 11); }
    expect(kept(q.own, 9)).toEqual(['stick 29']);
    now += 900; q.wheel(q.mine(9), 11); // the finger was away in between
    expect(kept(q.own, 9)).toEqual(['stick 29']);
    q.wheel(q.mine(9), 3, { deltaMode: 1 });
    expect(kept(q.own, 9)).toEqual(['stick 28']);
  });
  it('go between belt and satchel where there is nothing else', () => {
    const q = new Hands('bag', { 0: one('bone', 4), 20: one('bone', 9) });
    q.wheel(q.mine(0), 100);
    expect(kept(q.own, 0, 20)).toEqual(['bone 3', 'bone 10']);
    q.wheel(q.mine(20), -100);
    expect(kept(q.own, 0, 20)).toEqual(['bone 2', 'bone 11']);
  });
  it('make one batch after the other when the wheel turns over what comes out', () => {
    const q = new Hands('bag', { 9: one('oak_log', 3) }), made = q.role('made');
    q.click(q.mine(9)); q.click(q.role('craft'));
    q.wheel(made, 100);
    expect([q.own.filter((s) => s?.key === 'oak_planks').map((s) => s!.n), q.role('craft').list()[0]]).toEqual([[4], one('oak_log', 2)]);
    q.wheel(made, 100); q.wheel(made, 100); q.wheel(made, 100);
    expect([q.own.filter((s) => s?.key === 'oak_planks').map((s) => s!.n), q.role('craft').list()[0], q.w.stats.crafted]).toEqual([[12], null, 12]);
  });
  it('leave the lists to scroll and stay out of slots that take nothing of the kind', () => {
    const q = new Hands('kiln', { 9: one('raw_iron', 5), 10: one('coal', 3), 11: one('bone', 2) }, { 2: one('iron_ingot', 4) });
    expect(new Hands('bag').el.querySelector('.book')!.children[0]!.meet('wheel', { deltaY: 100, deltaMode: 0 }).defaultPrevented).toBe(false);
    for (const i of [9, 10]) q.wheel(q.mine(i), 100);
    expect([kept(q.own, 9, 10), kept(q.far, 0, 1)]).toEqual([['raw_iron 4', 'coal 2'], ['raw_iron 1', 'coal 1']]);
    q.click(q.mine(11));
    q.draw([q.yours(0), q.yours(1), q.yours(2)], 2);
    expect([kept(q.far, 0, 1, 2), q.carry]).toEqual([['raw_iron 1', 'coal 1', 'iron_ingot 4'], one('bone', 2)]);
    q.click(q.mine(11)); q.wheel(q.yours(2), 100);
    expect([kept(q.far, 2), q.own.filter((s) => s?.key === 'iron_ingot').map((s) => s!.n)]).toEqual([['iron_ingot 3'], [1]]);
    q.wheel(q.yours(2), -100); // nobody puts anything back in there
    expect(kept(q.far, 2)).toEqual(['iron_ingot 3']);
  });
});

describe('whatever somebody does with a mouse', () => {
  /** Things of which nothing can be made, whichever of them lie together. */
  const things = [one('raw_iron'), one('pufferfish'), one('flicker_pearl'), one('stew'), one('penny', 1, { lore: '{"name":"Lucky"}' }), one('coal')];
  const some = (kind: Kind) => (kind === 'bag' || kind === 'bench' ? things.filter((s) => s.key !== 'coal') : things);

  it('has things to try it with that are good for nothing', () => { for (const kind of ['bag', 'crate'] as const) if (kind === 'bag') expect(RECIPES.filter((r) => r.cells.every((c) => !c || some(kind).some((s) => fits(c, s.key)))).map((r) => r.out)).toEqual([]); });
  it.each((['crate', 'bag', 'bench', 'kiln', 'dispenser'] as const).flatMap((kind) => [1, 2, 3].map((seed) => [kind, seed] as const)))('neither loses nor makes anything in a %s (%i)', (kind, seed) => {
    const r = new Rng(seed), own: Record<number, Stack> = {}, box: Record<number, Stack> = {}, l = some(kind), draw = () => { const s = r.pick(l); return { ...s, n: r.int(1, item(s.key).stack) }; };
    for (let i = 0; i < 36; i++) if (r.chance(0.5)) own[i] = draw();
    if (kind === 'crate' || kind === 'dispenser') for (let i = 0; i < 9; i++) if (r.chance(0.5)) box[i] = draw();
    const q = new Hands(kind, own, box), { inv } = q.w.player;
    const sum = () => {
      const n = new Map<string, number>(), far = q.cells.some((c) => c.role === 'box' || c.role === 'input') ? q.far : [], grid = q.cells.find((c) => c.role === 'craft')?.list() ?? [];
      for (const s of [...inv.slots, ...inv.left, ...inv.armor, ...grid, ...far, q.carry, ...q.w.tossed]) if (s) { expect(s.n).toBeGreaterThan(0); expect(s.n).toBeLessThanOrEqual(item(s.key).stack); const k = mark({ ...s, n: 1 }); n.set(k, (n.get(k) ?? 0) + s.n); }
      return [...n].sort(([a], [b]) => (a < b ? -1 : 1));
    }, had = sum(), cells = q.cells.filter((c) => c.role !== 'made');
    let shift = false, held = -1;
    for (let i = 0; i < 2500; i++) {
      now += r.pick([5, 60, 400]);
      const c = r.pick(cells), more = { shiftKey: shift }, act = r.int(0, 11);
      if (act < 3 && held < 0) { held = r.pick([0, 0, 2]); q.down(c, held, more); } else if (act < 7) q.over(c, more);
      else if (act < 9) { if (held >= 0) q.up(held); held = -1; } else if (act === 9) q.wheel(c, r.pick([100, -100, 100, -100, 300, -30]));
      else if (act === 10) shift = !shift; else { q.over(c, more); (q.win as unknown as { key(e: object): boolean }).key({ code: r.pick(['Digit1', 'Digit4', 'KeyF', 'KeyQ']), ctrlKey: r.chance(0.3) }); }
      if (i % 50 === 0) expect([seed, i, sum()]).toEqual([seed, i, had]);
    }
    q.win.close();
    expect([seed, q.carry, sum()]).toEqual([seed, null, had]);
  });
});

describe('what the game says', () => {
  it('lies in front of an open window, because on a phone that covers all of the screen', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const root = page.body, ui = new Ui(root as unknown as HTMLElement), css = readFileSync('src/ui/style.css', 'utf8');
    ui.say('Fernham lies 340 m to the north-east of here');
    const says = root.querySelector('.says')!, layer = (what: string) => Number(new RegExp(`\\n\\${what} \\{[^}]*z-index: (\\d+)`).exec(css)?.[1] ?? 0);
    expect([says.textContent, says.closest('.hud'), says.parent === root]).toEqual(['Fernham lies 340 m to the north-east of here', null, true]); // whatever is in there lies behind every window
    expect([layer('.says') > layer('.veil'), layer('.says') > layer('.lookup'), layer('.says') < layer('.tip')]).toEqual([true, true, true]);
    for (const rule of [':is(.hud.off, .hud[hidden]) ~ .says { display: none; }', '.says:has(~ .menu) { z-index: auto; }']) expect(css).toContain(rule);
    expect(root.children.indexOf(says)).toBeGreaterThan(root.children.findIndex((k) => k.matches('.hud')));
  });
});
