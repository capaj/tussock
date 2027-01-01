import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hands } from '../src/game/controls.ts';
import { noInput } from '../src/game/player.ts';
import { loadSettings, type VrAction } from '../src/game/settings.ts';
import { Arm } from '../src/headset/hands.ts';
import { Pace, STEPS } from '../src/headset/pace.ts';
import { Panel, type Target } from '../src/headset/panel.ts';
import { Pulse } from '../src/headset/pulse.ts';
import { hints } from '../src/headset/headset.ts';
import { Swing } from '../src/headset/swing.ts';
import { Rig } from '../src/headset/rig.ts';
import { Touches, report, type Within } from '../src/headset/touches.ts';
import { Vegetation } from '../src/render/detail.ts';
import { buildPlants } from '../src/render/plants.ts';
import { SHEET } from '../src/ui/h.ts';
import * as B from '../src/world/blocks.ts';
import { openCanvas } from './canvas.ts';
import { Play } from './workshop.ts';

const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const held = (yaw: number, pitch = 0) => new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));

describe('the pace of a headset', () => {
  /** So many seconds at 72 pictures each, of which every so many-th comes too late. Returns the steps it went to. */
  const run = (p: Pace, seconds: number, every = Infinity, rate = 72, busy = false, work = 5) => {
    const went: number[] = [], due = 1000 / 72;
    for (let t = 0, n = 1; t < seconds * 1000; n++) { const ms = n % every ? due : 2 * due; t += ms; if (p.tick(ms, rate, busy, ms > due ? work : 5)) went.push(p.at); }
    return went;
  };
  it('stays as it is while nearly all pictures come in time, and tries more when it goes well for longer', () => {
    const p = new Pace(1);
    expect(run(p, 8)).toEqual([]);
    expect(run(p, 5)).toEqual([0]);
    expect(run(p, 60)).toEqual([]); // there is no more than that
    const q = new Pace(1);
    expect(run(q, 60, 16)).toEqual([]); // good enough, but no reason to ask for more
  });
  it('gives something up when too many come late, one step after the other', () => {
    const p = new Pace(0);
    expect(run(p, 60, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(p.step).toEqual(STEPS.at(-1));
    expect(run(p, 20, 5)).toEqual([]);
    for (const [i, s] of STEPS.entries()) if (i) expect([s.fine <= STEPS[i - 1]!.fine, s.blunt >= STEPS[i - 1]!.blunt, s.plenty < STEPS[i - 1]!.plenty]).toEqual([true, true, true]);
  });
  it('does not go back and forth: whatever was too much is tried less and less often', () => {
    const p = new Pace(0);
    expect(run(p, 4, 5)).toEqual([1]);
    expect(run(p, 20)).toEqual([]);
    expect(run(p, 8)).toEqual([0]);
    expect(run(p, 2.9, 5)).toEqual([1]);
    expect(run(p, 50)).toEqual([]);
    expect(run(p, 15)).toEqual([0]);
  });
  it('puts up with more while the world is being built, for that passes', () => {
    expect(run(new Pace(1), 20, 4, 72, true)).toEqual([]);
    expect(run(new Pace(1), 4, 4)).toEqual([2]);
    expect(run(new Pace(1), 4, 2, 72, true)).toEqual([2]);
  });
  it('recognises sustained slow frames even when no individual frame takes 1.5 refresh intervals', () => {
    for (const fps of [50, 60, 68]) {
      const p = new Pace(1);
      for (let i = 0; i < fps * 4; i++) p.tick(1000 / fps, 72, false, 7);
      expect(p.step).toEqual(STEPS[2]);
    }
    const cpu = new Pace(1);
    for (let i = 0; i < 240; i++) cpu.tick(1000 / 60, 72, false, 14);
    expect(cpu.step).toEqual({ ...STEPS[1]!, plenty: STEPS[2]!.plenty });
  });
  it('balances timing jitter and only increases quality when the average keeps up', () => {
    const p = new Pace(2);
    for (let i = 0; i < 1200; i++) p.tick(1000 / 70, 72, false, 6);
    expect(p.at).toBe(2);
    for (let i = 0; i < 840; i++) p.tick(1000 / 72 + (i % 2 ? 2 : -2), 72, false, 6);
    expect(p.at).toBe(1);
    const loading = new Pace(1);
    for (let i = 0; i < 1200; i++) loading.tick(1000 / 60, 72, true, 6);
    expect(loading.at).toBe(1);
  });
  it('finds out for itself how many pictures there should be when the headset does not tell', () => {
    expect(run(new Pace(1), 8, Infinity, 0)).toEqual([]);
    const p = new Pace(1);
    run(p, 3, Infinity, 0);
    expect(run(p, 4, 4, 0)).toEqual([2]);
  });
  it('keeps the picture sharp when it is the processor that is too slow, and only has less in it', () => {
    const p = new Pace(1), { fine, blunt } = STEPS[1]!;
    expect(run(p, 60, 5, 72, false, 16)).toEqual([2, 3, 4, 5]);
    expect(p.step).toEqual({ fine, blunt, plenty: STEPS.at(-1)!.plenty });
    // now the graphics chip cannot keep up either
    run(p, 60, 5);
    expect(p.step).toEqual(STEPS.at(-1));
    // and when all is well again both of them come back
    const q = new Pace(0);
    run(q, 4, 5, 72, false, 16); expect(q.step).toEqual({ ...STEPS[0]!, plenty: STEPS[1]!.plenty });
    run(q, 60); expect(q.step).toEqual(STEPS[0]);
  });
  it('tells afterwards how it went, unless it was over in a moment', () => {
    const p = new Pace(1);
    run(p, 8);
    expect(p.told).toBeNull();
    run(p, 12, 16);
    expect(p.told).toBe('70 pictures a second, 4 % of them late, 5.0 ms of work for each, 100 % of the full size');
  });
  it('does not mind that it lay on the table', () => {
    const p = new Pace(1);
    for (let i = 0; i < 200; i++) expect(p.tick(1500, 72, false)).toBe(false);
  });
});

describe('the pulse of a page behind a headset', () => {
  let asked: Map<number, FrameRequestCallback>, now: number, ran: number[];
  const browser = () => { const all = [...asked.values()]; asked.clear(); for (const f of all) f(now); }, tell = (t: number) => { ran.push(t); };
  beforeEach(() => {
    let n = 0;
    asked = new Map(); now = 1000; ran = [];
    vi.stubGlobal('performance', { now: () => now });
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => { asked.set(++n, f); return n; });
    vi.stubGlobal('cancelAnimationFrame', (i: number) => { asked.delete(i); });
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

  it('leaves it to the browser as long as that says when a picture is due', () => {
    const p = new Pulse();
    requestAnimationFrame(tell);
    now += 100; p.beat(5);
    expect(ran).toEqual([]);
    browser();
    expect(ran).toEqual([1100]);
  });
  it('speaks in its place when it falls silent, and nobody is told twice', () => {
    const p = new Pulse(), step = (t: number) => { ran.push(t); requestAnimationFrame(step); };
    requestAnimationFrame(step);
    now += 300;
    p.beat(1); p.beat(2); p.beat(3);
    expect(ran).toEqual([1, 2, 3]);
    expect(asked.size).toBe(1);
    browser(); // it is back
    expect(ran).toEqual([1, 2, 3, 1300]);
    p.beat(4);
    expect(ran).toHaveLength(4);
  });
  it('knows who does not want to be told any more', () => {
    const early = requestAnimationFrame(tell), p = new Pulse(), a = requestAnimationFrame(tell);
    let b = 0;
    requestAnimationFrame(() => cancelAnimationFrame(b));
    b = requestAnimationFrame(tell);
    cancelAnimationFrame(early); cancelAnimationFrame(a);
    now += 300; p.beat(1); browser();
    expect(ran).toEqual([]);
    expect(asked.size).toBe(0);
  });
  it('is not stopped by one that breaks', () => {
    const wrong = vi.spyOn(console, 'error').mockImplementation(() => {}), p = new Pulse();
    requestAnimationFrame(() => { throw new Error('broken'); });
    requestAnimationFrame(tell);
    now += 300; p.beat(9);
    expect(ran).toEqual([9]);
    expect(wrong).toHaveBeenCalledOnce();
  });
});

describe('an arm', () => {
  it('lies behind the hand, towards whoever it belongs to, and a little lower', () => {
    const arm = new Arm(false), elbow = at(0, 1, 0), aim = held(Math.PI / 2, 0.4);
    arm.seen(at(0.2, 1.3, -0.4), held(0), at(0.2, 1.3, -0.45), aim, 0.014);
    elbow.applyQuaternion(arm.fore);
    const back = arm.way(at(0, 0, 0)).negate();
    expect(elbow.angleTo(back)).toBeCloseTo(0.2);
    expect(elbow.y).toBeLessThan(back.y);
  });
  it('holds the line still that points at windows, but does not make it slow', () => {
    const arm = new Arm(false), see = (yaw: number) => arm.seen(at(0, 0, 0), held(yaw), at(0, 0, 0), held(yaw), 0.014), off = (yaw: number) => arm.calm.angleTo(held(yaw));
    see(0.3); expect(off(0.3)).toBeLessThan(1e-6);
    let most = 0;
    for (let i = 0; i < 100; i++) { see(0.3 + (i % 2 ? 0.002 : -0.002)); most = Math.max(most, off(0.3)); }
    expect(most).toBeLessThan(0.0016); // trembling is held back
    see(0.9); expect(off(0.9)).toBeLessThan(0.02); // and a real turn is followed at once
  });
  it('is no trouble without anything in it that could tremble', () => {
    const arm = new Arm(true);
    expect(() => arm.feel(1, 10)).not.toThrow();
    const pulse = vi.fn(() => Promise.reject(new Error('busy')));
    arm.pad = { hapticActuators: [{ pulse }] } as unknown as Gamepad;
    arm.feel(0.5, 20);
    expect(pulse).toHaveBeenCalledWith(0.5, 20);
  });
});

/** The controller of a headset: trigger, grip, nothing, stick, lower and upper button. */
const TRIGGER = 0, GRIP = 1, STICK = 3, LOWER = 4, UPPER = 5;
const pad = () => ({ buttons: Array.from({ length: 6 }, () => ({ value: 0 })), axes: [0, 0, 0, 0] });

describe('both controllers of a headset', () => {
  let w: Play, rig: Rig, main: Arm, other: Arm, right: ReturnType<typeof pad> | null, left: ReturnType<typeof pad>, touches: Touches, target: Target, keys: Target, all: Target[], ring: Panel, ui: { playing: boolean; strolling: boolean; surface: string; back: () => void }, now: number;
  const o = { satchel: vi.fn(), swap: vi.fn(), leap: vi.fn(), fan: vi.fn(), press: vi.fn(), point: vi.fn(), scroll: vi.fn(), type: vi.fn(), aims: vi.fn(), close: vi.fn(), lean: vi.fn(), choose: vi.fn() }, settings = { smooth: true, vrAction: 'buttons' as VrAction | null, stick: 1 };
  const step = (n = 1) => { for (let i = 0; i < n; i++) { now += 14; touches.sense(now, right as unknown as Gamepad, left as unknown as Gamepad); } };
  const tap = (p: ReturnType<typeof pad>, i: number) => { p.buttons[i]!.value = 1; step(); p.buttons[i]!.value = 0; step(); };
  /** Points an arm at the window, or down at the floor. */
  const aim = (arm: Arm, over: boolean) => { const p = at(arm.left ? -0.2 : 0.2, 1.4, -0.3), a = held(0, over ? 0 : -1.4); for (let i = 0; i < 60; i++) arm.seen(p, a, p, a, 0.014); };
  beforeEach(() => {
    openCanvas();
    for (const f of Object.values(o)) f.mockClear();
    Object.assign(settings, { smooth: true, vrAction: 'buttons' as VrAction | null, stick: 1 });
    w = new Play(); rig = new Rig(); main = new Arm(false); other = new Arm(true); right = pad(); left = pad(); now = 1e6;
    rig.sense(at(0, 1.6, 0), held(0), now); rig.settle(0.014, 0.5, 11, 0.5, 1.62, at(0, 0, 0));
    const panel = new Panel(1180, 860, 1.8);
    panel.shown = true; panel.at.set(0, 1.5, -1.25);
    target = { panel, point: o.point, press: o.press, scroll: o.scroll };
    ui = { playing: true, strolling: false, surface: 'bag', back: vi.fn() };
    all = [target];
    ring = new Panel(768, 768, 0.42);
    const desk = new Panel(1200, 600, 0.8);
    desk.shown = true; desk.at.set(0, 1.5, -0.8);
    keys = { panel: desk, two: true, point: o.aims, press: o.type, scroll: () => {} };
    const wheel = { panel: ring, close: () => { ring.shown = false; o.close(); }, lean: o.lean, choose: () => { ring.shown = false; return o.choose() as boolean; } };
    touches = new Touches({ game: Object.assign(w, { satchel: o.satchel, swapHands: o.swap }), ui, controls: { leap: o.leap }, settings, rig, wheel, arms: () => [main, other], targets: () => all, fan: o.fan, feel: () => {} } as unknown as Within);
    step();
  });
  afterEach(() => { vi.unstubAllGlobals(); });
  /** Whose line ends on something. */
  const who = () => (touches.on(0) ? (touches.on(1) ? 'both' : 'right') : touches.on(1) ? 'left' : 'nobody');

  it('stand for one with everything in its usual place', () => {
    right!.buttons[TRIGGER]!.value = 0.8; left.buttons[GRIP]!.value = 0.6; left.buttons[UPPER]!.value = 1; right!.axes = [0, 0, 0.3, -1];
    const r = report(right as unknown as Gamepad, left as unknown as Gamepad), v = (i: number) => r.buttons[i]!.value;
    expect([v(7), v(4), v(3), v(0), v(8)]).toEqual([0.8, 0.6, 1, 0, 0]);
    expect(r.axes).toEqual([0, 0, 0.3, -1]);
    // a round pad has nothing before it, and somebody may have only one of the two
    expect(report({ buttons: [], axes: [0.5, 0.25] } as unknown as Gamepad, null).axes).toEqual([0, 0, 0.5, 0.25]);
  });
  it('dig, build, leap, change what is in the hands and open the satchel', () => {
    right!.buttons[TRIGGER]!.value = 1; step(); expect([w.use.digHeld, w.use.digPressed]).toEqual([true, true]);
    right!.buttons[TRIGGER]!.value = 0; step(); expect(w.use.digHeld).toBe(false);
    left.buttons[TRIGGER]!.value = 1; step(); expect([w.use.useHeld, w.use.usePressed]).toEqual([true, true]); left.buttons[TRIGGER]!.value = 0; step();
    tap(right!, LOWER); expect(o.leap).toHaveBeenCalledOnce();
    tap(right!, GRIP); expect(w.player.inv.selected).toBe(1);
    tap(left, GRIP); tap(left, GRIP); expect(w.player.inv.selected).toBe(8);
    right!.buttons[GRIP]!.value = 1; step(200); right!.buttons[GRIP]!.value = 0; step(); expect(w.player.inv.selected).toBe(0); // however long somebody holds on to what they have there
    tap(left, LOWER); expect(o.swap).toHaveBeenCalledOnce();
    tap(right!, UPPER); expect(o.fan).toHaveBeenCalledOnce();
    tap(left, UPPER); expect(o.satchel).toHaveBeenCalledOnce();
  });
  it('sneak from one press of the stick to the next, and as long as it is held where that leads down', () => {
    const sneaks = () => { const i = noInput(); touches.lead(i, 0.014, 0); return i.sneak; };
    tap(right!, STICK); step(5); expect(sneaks()).toBe(true);
    tap(right!, STICK); step(5); expect(sneaks()).toBe(false);
    w.player.flying = true;
    right!.buttons[STICK]!.value = 1; step(5); expect(sneaks()).toBe(true);
    right!.buttons[STICK]!.value = 0; step(5); expect(sneaks()).toBe(false);
  });
  it('walk where the player looks, or where a hand points, and run with the stick pushed all the way', () => {
    const lead = (toward = 0) => { const i = noInput(); touches.lead(i, 0.014, toward); return i; };
    left.axes = [0, 0, 0, -0.6]; step(); let i = lead();
    expect(i.forward).toBeGreaterThan(0.4); expect([i.strafe, i.sprint].map(Math.abs as (v: unknown) => number)).toEqual([0, 0]);
    i = lead(Math.PI / 2); // the hand points to the left
    expect(i.forward).toBeCloseTo(0); expect(i.strafe).toBeLessThan(-0.4);
    left.axes = [0, 0, 0, -1]; step(); expect(lead().sprint).toBe(true);
    left.axes = [0, 0, 0, -0.9]; step(); expect(lead().sprint).toBe(true); // a little less is still meant that way
    left.axes = [0, 0, 0, -0.6]; step(); expect(lead().sprint).toBe(false);
  });
  it('turn for as long as the stick is pushed, or by an eighth with every push', () => {
    const turn = (x: number, n: number) => { const was = rig.turn; right!.axes = [0, 0, x, 0]; for (let k = 0; k < n; k++) { step(); touches.lead(noInput(), 0.014, 0); } return rig.turn - was; };
    // it begins gently, goes on evenly, and does not end with a jolt either
    const first = turn(1, 1); expect([first < 0, first > -0.01]).toEqual([true, true]);
    turn(1, 60); expect(turn(1, 50)).toBeCloseTo(-1.9 * 0.7, 2);
    const last = turn(0, 1); expect([last < -0.01, last > -0.027]).toEqual([true, true]);
    expect(Math.abs(turn(0, 40))).toBeLessThan(0.1); expect(turn(0, 5)).toBe(0);
    turn(0.3, 60); expect(Math.abs(turn(0.3, 50))).toBeLessThan(0.2);
    settings.stick = 2; turn(-1, 60); expect(turn(-1, 50)).toBeCloseTo(2 * 1.9 * 0.7, 2); settings.stick = 1;
    turn(0, 60); settings.smooth = false;
    expect(turn(1, 30)).toBeCloseTo(-Math.PI / 4);
    expect(turn(0.5, 5)).toBeCloseTo(0); // not back yet
    expect(turn(1, 5)).toBeCloseTo(0);
    turn(0, 2);
    expect(turn(-1, 30)).toBeCloseTo(Math.PI / 4);
  });

  it('point at a window with the hand that digs, and press what that is over', () => {
    aim(main, true); aim(other, false); ui.playing = false; step();
    expect(who()).toBe('right');
    expect(o.point).toHaveBeenLastCalledWith(expect.objectContaining({ x: expect.closeTo(590 + (0.2 / 1.8) * 1180, 0) as number }), 0);
    right!.buttons[TRIGGER]!.value = 1; step(); expect(o.press).toHaveBeenLastCalledWith('left', true, false, 0);
    aim(main, false); step(); // and let go somewhere else
    right!.buttons[TRIGGER]!.value = 0; step(); expect(o.press).toHaveBeenLastCalledWith('left', false, false, 0);
    aim(main, true); step();
    left.buttons[GRIP]!.value = 1; step(); tap(right!, LOWER); // as with Shift on a keyboard, and the other mouse button
    expect(o.press.mock.calls.slice(-2)).toEqual([['right', true, true, 0], ['right', false, false, 0]]);
    expect([w.use.digHeld, w.use.digPressed]).toEqual([false, false]);
    tap(right!, UPPER); expect(ui.back).toHaveBeenCalledOnce();
  });
  it('do so with the other hand while the first one hangs down, and give it back', () => {
    aim(main, false); aim(other, true); ui.playing = false; step();
    expect(who()).toBe('left');
    // it holds its grip, for Shift, and now the right hand comes to click
    left.buttons[GRIP]!.value = 1; step(); expect(o.press).toHaveBeenLastCalledWith('middle', true, false, 1);
    aim(main, true); step();
    right!.buttons[TRIGGER]!.value = 1; step();
    expect(who()).toBe('right');
    expect(o.press.mock.calls.slice(-2)).toEqual([['middle', false, false, 1], ['left', true, true, 0]]);
  });
  it('do not change hands while something is held down, nor by accident', () => {
    aim(main, true); aim(other, true); ui.playing = false; step();
    right!.buttons[TRIGGER]!.value = 1; step();
    left.buttons[TRIGGER]!.value = 1; step(); expect(who()).toBe('right'); left.buttons[TRIGGER]!.value = 0; right!.buttons[TRIGGER]!.value = 0; step();
    left.buttons[TRIGGER]!.value = 1; step(); expect(who()).toBe('left'); left.buttons[TRIGGER]!.value = 0; step();
    // whatever opens next begins with the hand that digs
    ui.surface = 'crate'; step();
    expect(who()).toBe('right');
  });
  it('write with both hands at once, each with a pointer of its own', () => {
    all = [target, keys]; aim(main, true); aim(other, true); ui.playing = false; step();
    expect([who(), o.point.mock.calls.length]).toEqual(['both', 0]); // the window behind the keys is not meant
    expect(new Set(o.aims.mock.calls.map(([p, hand]) => [Math.round((p as { x: number }).x), hand as number].join()))).toEqual(new Set(['900,0', '300,1']));
    right!.buttons[TRIGGER]!.value = 1; step(); left.buttons[TRIGGER]!.value = 1; step(); right!.buttons[TRIGGER]!.value = 0; step(); left.buttons[TRIGGER]!.value = 0; step();
    expect(o.type.mock.calls).toEqual([['left', true, false, 0], ['left', true, false, 1], ['left', false, false, 0], ['left', false, false, 1]]);
    o.type.mockClear(); left.buttons[GRIP]!.value = 1; step(); tap(right!, TRIGGER); // the grip of one hand is Shift for the other
    expect(o.type.mock.calls).toEqual([['left', true, true, 0], ['left', false, false, 0]]);
  });
  it('press what is in the window with one hand while the other one lies on the keys', () => {
    keys.panel.at.set(0.5, 1.5, -0.8); all = [target, keys];
    aim(main, true); aim(other, true); ui.playing = false; step(3);
    expect([who(), o.aims.mock.lastCall![1]]).toEqual(['right', 0]); // it may only be passing by
    tap(left, TRIGGER); expect(who()).toBe('both'); expect(o.press.mock.calls).toEqual([['left', true, false, 1], ['left', false, false, 1]]);
    tap(right!, TRIGGER); expect(o.type.mock.calls).toEqual([['left', true, false, 0], ['left', false, false, 0]]);
    left.axes = [0, 0, 0, 1]; step(); touches.lead(noInput(), 0.1, 0); expect(o.scroll).toHaveBeenCalledWith(expect.closeTo(150));
  });

  describe('with the ring open', () => {
    /** Holds the key for it and points past its middle by so many metres. */
    const lean = (x: number) => { const p = at(0.2, 1.4, -0.3), a = held(Math.atan2(-x, 0.5)); for (let i = 0; i < 60; i++) main.seen(p, a, p, a, 0.014); step(); };
    const open = () => { o.fan.mockImplementation(() => { ring.shown = true; ring.at.set(0.2, 1.4, -0.8); }); lean(0); right!.buttons[UPPER]!.value = 1; step(2); o.lean.mockClear(); };
    const leans = () => (o.lean.mock.lastCall as [number, number]).map((v) => Math.round(v * 100) / 100);
    it('choose where the hand leans, once the key comes up', () => {
      open(); lean(0.1); expect(leans()).toEqual([0.48, 0]);
      expect(o.choose).not.toHaveBeenCalled();
      right!.buttons[UPPER]!.value = 0; step(); expect(o.choose).toHaveBeenCalledOnce();
    });
    it('take either stick, and what it has chosen stays until the hand is meant again', () => {
      open(); right!.axes = [0, 0, -1, 0]; step(); expect(leans()).toEqual([-1, 0]);
      o.lean.mockClear(); right!.axes = [0, 0, 0, 0]; step(9); lean(0.02); expect(o.lean).not.toHaveBeenCalled(); // back in its middle, and hands never hold still
      lean(0.15); expect(leans()).toEqual([0.71, 0]);
      left.axes = [0, 0, 0, -1]; step(); expect(leans()).toEqual([0, 1]);
      const i = noInput(); touches.lead(i, 0.014, 0); expect([i.forward, i.strafe]).toEqual([0, 0]); // and nobody walks away with that
    });
    it('keep walking for whoever walked already, and do not walk off with the stick that has just chosen something', () => {
      const walks = () => { const i = noInput(); touches.lead(i, 0.014, 0); return i.forward > 0.5; };
      left.axes = [0, 0, 0, -1]; step(2); open(); step(); expect([walks(), leans()[1]]).toEqual([true, 0]);
      left.axes = [0, 0, 0, 0]; step(); left.axes = [0, 0, 0, -1]; step(); expect([walks(), leans()]).toEqual([false, [0, 1]]);
      right!.buttons[UPPER]!.value = 0; step(3); expect(walks()).toBe(false);
      left.axes = [0, 0, 0, 0]; step(); left.axes = [0, 0, 0, -1]; step(); expect(walks()).toBe(true);
    });
    it('do not go on turning with the stick that has just chosen something', () => {
      const turns = (x: number) => { const was = rig.turn; right!.axes = [0, 0, x, 0]; for (let i = 0; i < 30; i++) { step(); touches.lead(noInput(), 0.014, 0); } return Math.abs(rig.turn - was); };
      open(); turns(1); right!.buttons[UPPER]!.value = 0; step();
      expect([o.choose.mock.calls.length, turns(1)]).toEqual([1, 0]);
      turns(0); expect(turns(1)).toBeGreaterThan(0.3);
    });
    it('choose nothing when the controller goes to sleep meanwhile', () => {
      open(); lean(0.1); const was = right; right = null; main.there = false; step();
      expect([ring.shown, o.choose.mock.calls.length, o.close.mock.calls.length > 0]).toEqual([false, 0, true]);
      right = was; right!.buttons[UPPER]!.value = 0; step(3); expect(o.choose).not.toHaveBeenCalled();
    });
  });
  it('forget what was held when something opens or closes', () => {
    right!.buttons[TRIGGER]!.value = 1; step(); expect(w.use.digHeld).toBe(true);
    ui.playing = false; aim(main, true); step(3);
    expect([w.use.digHeld, o.press.mock.calls.length]).toEqual([false, 0]);
    ui.playing = true; step(3);
    expect(w.use.digHeld).toBe(false); // until it is pressed again
  });

  it('lets the trigger build but never mine or attack in swing mode or before choosing', () => {
    for (const mode of ['swings', null] as const) {
      settings.vrAction = mode;
      right!.buttons[TRIGGER]!.value = 1; step(20);
      expect([w.use.digHeld, w.use.digPressed]).toEqual([false, false]);
      right!.buttons[TRIGGER]!.value = 0; step();
    }
    settings.vrAction = 'swings';
    left.buttons[TRIGGER]!.value = 1; step();
    expect([w.use.useHeld, w.use.usePressed]).toEqual([true, true]);
  });
});

describe('the interface in a headset', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const stored = (o: object) => { vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(o), setItem: () => {} }); return loadSettings(); };
  it('requires an explicit choice, including for old settings, and remembers either mode', () => {
    for (const old of [{}, { swings: true }, { swings: false }, { vrAction: 'bad' }]) expect(stored(old).vrAction).toBeNull();
    for (const vrAction of ['buttons', 'swings']) expect(stored({ vrAction }).vrAction).toBe(vrAction);
    expect(hints(true, 'swings')[1]).toContain('Swing your left hand');
    expect(new Map(hands(true, 'swings')).get('Mining and fighting')).toContain('Swing your left hand');
    expect(new Map(hands(false, 'swings')).get('Right trigger')).not.toContain('mine');
  });
  it('is larger than usual, also for whoever has been here before there was a size of its own', () => {
    expect(stored({ look: [1], scale: 1 })).toMatchObject({ scale: 1, large: 1.2 });
    expect(stored({ look: [1], scale: 0.8 })).toMatchObject({ scale: 0.8, large: 1.2 }); // that was for the screen
    expect(stored({ look: [1], large: 0.9 })).toMatchObject({ scale: 1, large: 0.9 });
  });
  it('is laid out on a sheet as large as the panel it is printed on', () => {
    expect(readFileSync('src/ui/style.css', 'utf8')).toContain(`.worn #ui { right: auto; bottom: auto; width: ${SHEET.w}px; height: ${SHEET.h}px; }`);
  });
});

describe('what is told to somebody who has just put it on', () => {
  it('names the buttons as they are for those who dig with their left hand', () => {
    const all = new Map(hands(true)), usual = new Map(hands(false));
    expect(all.size).toBe(usual.size);
    expect([all.get('Right stick'), all.get('Left trigger'), all.get('Y')]).toEqual([usual.get('Left stick'), usual.get('Right trigger'), usual.get('B')]);
    expect(all.get('A')).toBe('Swap your hands. In the right one a torch gives light, a shield guards');
    expect(all.get('In a window')).toMatch(/^Point with the left hand. The trigger clicks and draws like the left mouse button, X like the right mouse button. Hold the right grip .* Y closes$/);
  });
  it('is true for both hands', () => {
    const [right, left] = [hints(false), hints(true)];
    expect(right[1]).toBe('The right trigger digs and strikes, the left one builds and uses');
    expect(left).toEqual(['The right stick walks, the left one turns', 'The left trigger digs and strikes, the right one builds and uses', 'Hold Y for a ring of other things. B opens your satchel', 'Look at the back of your right wrist: it shows what you carry and how you are']);
  });
});

describe('a swing of the arm', () => {
  // Use the real rendered hand and tool, with a grip pointing along -z. Positions are in metres.
  function setup(key = 'iron_pick') {
    const w = new Play(), game = w as unknown as Within['game'], arm = new Arm(false), rig = new Rig(), swing = new Swing(), lash = vi.spyOn(w.use, 'lash');
    rig.head.set(0.5, 12.62, 1);
    rig.near.makeTranslation(-0.5, -12.62, -1);
    w.hands(key ? { key, n: 1 } : null, null);
    w.player.body.onGround = true;
    w.use.tick(); w.use.rest = 100;
    let now = 0;
    const frame = (z: number, x = 0.5, y = 12.5, rotation = held(0), dt = 0.03) => {
      now += dt;
      const p = at(x, y, z), render = { hold: () => {} }, state = { item: w.player.inv.main?.key ?? null, swing: w.use.swing, draw: -1, eat: -1 };
      arm.seen(p, rotation, p, rotation, dt);
      type Draw = Parameters<Arm['draw']>;
      arm.draw(state as Draw[0], rig.near, render as unknown as Draw[2], render as unknown as Draw[3], false, false, now, true);
      return swing.begin(game, rig, arm, now);
    };
    const finish = () => swing.finish(game);
    const move = (...args: Parameters<typeof frame>) => { frame(...args); finish(); };
    return { w, lash, frame, finish, move, swing, rig };
  }
  it('chips only at the pick head, with one increment per impact, and keeps the cracks on that block between blows', () => {
    const { w, move, lash } = setup();
    w.put(0, 12, -1, B.STONE);
    move(0.84); move(0.61); // aimed straight at the stone but still short
    expect(lash).not.toHaveBeenCalled();
    move(0.49); w.use.tick();
    expect(lash).toHaveBeenCalledWith(expect.objectContaining({ x: 0, y: 12, z: -1, face: 4, fz: 1 }));
    const first = w.use.share;
    expect(first).toBeGreaterThan(0);
    move(0.3); move(0.3);
    for (let i = 0; i < 12; i++) { move(0.3); w.use.tick(); }
    expect(w.use.share).toBe(first);
    move(0.68); move(0.68); w.use.tick();
    expect(lash).toHaveBeenCalledOnce();
    move(0.52); w.use.tick();
    expect(lash).toHaveBeenCalledTimes(2);
    expect(w.id(0, 12, -1)).toBe(B.AIR);
  });
  it('misses the space above a slab and beside a block, including where the controller points', () => {
    const { w, move, lash } = setup();
    w.put(0, 12, -1, B.SLABS[0]!);
    move(0.7, 0.5, 12.94); move(0.45, 0.5, 12.94);
    expect(lash).not.toHaveBeenCalled();
    move(0.45, 0.5, 12.72); // only the pick's lower tooth touches
    expect(lash).toHaveBeenCalledOnce();
    const other = setup();
    other.w.put(0, 12, -1, B.STONE);
    other.move(0.7, 1.09); other.move(0.45, 1.09);
    expect(other.lash).not.toHaveBeenCalled();
  });
  it('touches the actual stalks of a crop, above which the pick passes freely', () => {
    const { w, move, lash } = setup();
    const vegetation = Object.assign(Object.create(Vegetation.prototype), { models: buildPlants() });
    Object.assign(w, { engine: { origin: at(0, 0, 0), vegetation } });
    w.put(0, 12, -1, B.WHEAT, 0);
    move(0.13, 0.5, 12.98); move(0.13, 0.5, 12.7);
    expect(lash).not.toHaveBeenCalled();
    move(0.13, 0.5, 12.4);
    expect(lash).toHaveBeenCalledWith(expect.objectContaining({ v: B.WHEAT }));
  });
  it('requires the bare fist to reach the surface', () => {
    const { w, move, lash } = setup('');
    w.put(0, 12, -1, B.STONE);
    move(0.3); move(0.12);
    expect(lash).not.toHaveBeenCalled();
    move(-0.02);
    expect(lash).toHaveBeenCalledOnce();
  });
  it('ignores a slow hand, turning the world, lost tracking and a change of tool', () => {
    const { w, move, lash, rig, swing } = setup();
    w.put(0, 12, -1, B.STONE);
    for (let i = 0; i < 20; i++) move(0.73 - i * 0.012);
    rig.turnBy(0.45); move(0.51);
    swing.reset(); move(0.7);
    w.hands({ key: 'iron_blade', n: 1 }, null); move(0.48);
    expect(lash).not.toHaveBeenCalled();
  });
  it('expires cracks and discards a pending impact if the block, held tool or menu changed', () => {
    for (const change of ['wait', 'block', 'item', 'menu']) {
      const { w, move } = setup();
      w.put(0, 12, -1, B.STONE); move(0.7); move(0.49);
      if (change === 'block') w.put(0, 12, -1, B.DIRT);
      if (change === 'item') w.hands(null, null);
      if (change === 'menu') w.use.restArm();
      if (change === 'wait') for (let i = 0; i < 40; i++) w.use.tick();
      w.use.tick();
      expect(w.use.share).toBe(0);
      expect(w.id(0, 12, -1)).toBe(change === 'block' ? B.DIRT : B.STONE);
    }
  });

  const limb = { half: [0.04, 0.12, 0.04] as [number, number, number], round: 0.01 };
  const place = (x: number, z = -0.4) => new THREE.Matrix4().makeTranslation(x, 12.5, z);
  it('meets only the first posed body part along the stroke, even between frames, without sweep damage', () => {
    const { w, frame, finish, move, swing, lash } = setup('iron_blade');
    const m = w.mobs.add('zombie', 0.5, 11, -0.4), far = w.mobs.add('zombie', 0.7, 11, -0.4);
    m.hp = m.full; far.hp = far.full;
    move(0.33, 0.32); expect(frame(0.33, 0.82, 12.5, held(0), 0.05)).toBe(true);
    swing.body(far, place(0.7), limb); swing.body(m, place(0.5), limb); finish();
    expect(lash.mock.calls[0]?.[0]).toBe(m);
    expect(m.hp).toBe(m.full);
    w.use.tick();
    expect(m.hp).toBeLessThan(m.full); expect(far.hp).toBe(far.full);
    const { hp } = m;
    for (let i = 0; i < 30; i++) w.use.tick();
    expect(m.hp).toBe(hp);
  });
  it('can hit with a turn of the wrist and no translation of the controller', () => {
    const { w, frame, finish, move, swing, lash } = setup('iron_blade'), m = w.mobs.add('zombie', 0.5, 11, -0.4);
    move(0.33, 0.5, 12.5, held(0.3)); frame(0.33, 0.5, 12.5, held(-0.3), 0.05);
    swing.body(m, place(0.5), limb); finish();
    expect(lash.mock.calls[0]?.[0]).toBe(m);
  });
  it('misses between limbs, beyond the sword tip, on the handle and on a friendly animal', () => {
    const { w, frame, finish, move, swing, lash } = setup('iron_blade');
    const m = w.mobs.add('zombie', 0.5, 11, -0.4), wolf = w.mobs.add('wolf', 0.5, 11, -0.4);
    wolf.owner = 'fern';
    move(0.6); frame(0.33);
    swing.body(m, place(0.4), limb); swing.body(m, place(0.6), limb);
    swing.body(m, place(0.5, -0.52), limb); swing.body(m, place(0.5, 0.53), limb);
    swing.body(wolf, place(0.5), limb); finish();
    expect(lash).not.toHaveBeenCalled();
  });
  it('does not attack through a wall even with the hand on the other side', () => {
    const { w, frame, finish, move, swing, lash } = setup('iron_blade'), m = w.mobs.add('zombie', 0.5, 11, -1.9);
    w.put(0, 12, -1, B.GLASS);
    move(-1.1); frame(-1.32);
    swing.body(m, place(0.5, -2.04), limb); finish();
    expect(lash).not.toHaveBeenCalled();
  });
});
