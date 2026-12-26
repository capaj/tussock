import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stranger } from '../src/entity/look.ts';
import type { Game } from '../src/game/game.ts';
import { FULL_AIR } from '../src/game/player.ts';
import { EFFECT, type EffectKey } from '../src/game/potions.ts';
import { even, short, wrap, type Canvas as Brush } from '../src/headset/brush.ts';
import { Ebb, Glance, Reports, lettersAt, lingers } from '../src/headset/glance.ts';
import { Peers, type Peer } from '../src/net/peers.ts';
import type { PersonState } from '../src/net/wire.ts';
import { useCamera } from '../src/ui/dom.ts';
import type { Ui } from '../src/ui/ui.ts';
import type { VoiceChat } from '../src/voicechat/voicechat.ts';
import * as B from '../src/world/blocks.ts';
import { Canvas, openCanvas, watch } from './canvas.ts';
import { Play } from './workshop.ts';

describe('what is reported', () => {
  const at = (now: number) => { const r = new Reports(); r.pass(now); return r; };
  it('adds up while more of the same keeps coming', () => {
    const r = at(100), gained = (now: number, n: number) => { r.pass(now); r.gained('oak_planks', n); r.pass(now); };
    r.gained('rubble', 1); gained(100, 4);
    gained(102.5, 3); // 2.5 s later
    gained(105, 1); // and again
    expect(r.got.map((g) => [g.key, g.n])).toEqual([['oak_planks', 8]]); // the other one has gone meanwhile
    gained(107.7, 2); // it can still be seen, but this is something new
    expect(r.got.map((g) => [g.key, g.n])).toEqual([['oak_planks', 8], ['oak_planks', 2]]);
    r.pass(108.3); expect(r.got.map((g) => g.n)).toEqual([2]);
    r.pass(111); expect(r.got).toEqual([]);
  });
  it('is not said twice while it can still be read', () => {
    const r = at(10);
    r.say('It is raining'); r.pass(10); r.pass(12); r.say('It is raining');
    expect(r.said).toHaveLength(1);
    r.pass(14.3); expect(r.said).toEqual([]);
    r.say('It is raining'); expect(r.said).toHaveLength(1);
  });
  it('makes room for what is new, and each thing has its time', () => {
    const r = new Reports(), many = Array.from({ length: 9 }, (_, i) => `${i}`);
    for (const k of many) { r.say(k); r.gained(k, 1); r.chat(k === '8' ? null : 'Heron', k); }
    expect([r.said.map((s) => s.text), r.got.map((g) => g.key), r.talk.map((t) => t.text)].map((l) => l.join(''))).toEqual(['5678', '345678', '45678']);
    const left = (now: number) => { r.pass(now); return [r.said, r.got, r.talk].map((l) => l.length); };
    expect([0, 3.1, 3.3, 4.1, 4.3, 9.7, 9.9].map(left)).toEqual([[4, 6, 5], [4, 6, 5], [4, 0, 5], [4, 0, 5], [0, 0, 5], [0, 0, 5], [0, 0, 0]]);
  });
  it('does not go by while nobody looks', () => {
    const r = at(100), count = () => [r.said, r.got, r.talk].map((l) => l.length);
    r.say('Your bed is gone'); r.gained('rubble', 1); r.pass(101); // then the headset is taken off, and put on again much later
    r.say('Welcome'); r.gained('torch', 2); r.chat(null, 'Fern has arrived');
    r.pass(5000); expect(count()).toEqual([1, 1, 1]);
    expect([r.said[0]!.text, r.got[0]!.key, r.got[0]!.first]).toEqual(['Welcome', 'torch', 5000]);
    r.pass(5004); expect(count()).toEqual([1, 0, 1]);
  });
  it('waits with what has been gained until somebody can see it, and with nothing else', () => {
    const r = at(100), count = () => [r.said, r.got, r.talk].map((l) => l.length);
    r.gained('torch', 1); r.pass(100); r.pass(101); // it has been seen for a second
    r.chat('Heron', 'Come over'); r.say('Something is missing');
    for (let t = 101; t <= 115; t += 0.1) r.pass(t, true);
    expect(count()).toEqual([0, 1, 0]);
    r.pass(117); expect(count()).toEqual([0, 1, 0]); r.pass(117.4); expect(count()).toEqual([0, 0, 0]);
  });
  it('comes quickly and goes slowly', () => {
    expect([0, 0.125, 0.25, 2, 3.4, 3.8, 4.2, 9].map((age) => lingers(age, 4.2, 0.8))).toEqual([0, 0.5, 1, 1, expect.closeTo(1), expect.closeTo(0.5), 0, 0]);
    expect(lingers(0, 3.2, 0.6, 2)).toBe(1); // more of the same does not come in once more
  });
  it('stays white for a moment where something was lost', () => {
    const e = new Ebb();
    expect(e.step(0.8, 0.1)).toBe(0.8);
    expect([0.1, 0.1].map((dt) => e.step(0.5, dt))).toEqual([0.8, 0.8]);
    const run = Array.from({ length: 6 }, () => e.step(0.5, 0.1));
    expect(run).toEqual([0.71, 0.62, 0.53, 0.5, 0.5, 0.5].map((v) => expect.closeTo(v)));
    expect(e.step(0.9, 0.1)).toBe(0.9); // what comes back is there at once
  });
});

describe('lines of text', () => {
  const wide = (t: string) => t.length;
  it('break between words, and in the middle of those that are too long', () => {
    expect(wrap('come over to the lake', 10, 0, wide)).toEqual(['come over', 'to the', 'lake']);
    expect(wrap('come over', 10, 6, wide)).toEqual(['come', 'over']); // behind a name
    expect(wrap('everybody', 10, 6, wide)).toEqual(['', 'everybody']); // below it
    expect(wrap('aaaaaaaaaaaaaaa b', 6, 0, wide)).toEqual(['aaaaaa', 'aaaaaa', 'aaa b']);
    expect(wrap('  ', 6, 0, wide)).toEqual(['']);
  });
  it('are about as long as each other in the middle of something, and as few as there can be', () => {
    const px = (t: string) => t.length * 12, hint = 'The right trigger digs and strikes, the left one builds and uses';
    expect(even('Pick the block in view', 200, px)).toEqual(['Pick the', 'block in view']);
    expect(even('Satchel', 200, px)).toEqual(['Satchel']);
    expect(even('Incomprehensibilities', 200, px)).toBeNull();
    expect(wrap(hint, 700, 0, px)).toEqual(['The right trigger digs and strikes, the left one builds', 'and uses']);
    expect(even(hint, 700, px)).toEqual(['The right trigger digs and strikes,', 'the left one builds and uses']);
  });
  it('end where there is no more room', () => {
    const g = { measureText: (t: string) => ({ width: t.length }) } as unknown as Brush;
    expect([short(g, 'Heron', 5), short(g, 'Bracken Vale', 9), short(g, 'Bracken Vale', 7)]).toEqual(['Heron', 'Bracken…', 'Bracke…']);
  });
});

describe('what the page shows around its edges', () => {
  beforeEach(openCanvas);
  afterEach(() => { vi.unstubAllGlobals(); });
  /** Somebody in a small world who wears a headset. */
  const setup = (company: Partial<PersonState>[] = [], voice: Partial<VoiceChat> | null = null) => {
    const g = new Play(), peers = new Peers(), head = new THREE.Vector3(0.5, 12.6, 0.5), cam = { pos: head, yaw: 0 };
    company.forEach((_, i) => peers.greet(i + 2, `P${i + 2}`, stranger(i)));
    const report = () => { peers.follow(company.map((s, i): PersonState => ({ id: i + 2, x: 0.5, y: 11, z: 0.5, vy: 0, yaw: 0, pitch: 0, eye: 1.62, walked: 0, pace: 0, dead: false, sneaking: false, flying: false, sprinting: false, asleep: false, item: null, aside: null, gear: [], grounded: true, sits: false, ride: 0, raft: 0, gliding: false, prone: false, surging: false, swimming: false, ...s }) as PersonState), 1); for (const p of peers.all.values()) Object.assign(p.at, { x: p.body.x, y: p.body.y, z: p.body.z }); };
    report();
    Object.assign(g, { engine: { cam } }, company.length ? { link: { id: 1, peers } } : {});
    const ui = { bare: false, talking: false }, glance = new Glance(g as unknown as Game, ui as Ui, voice as VoiceChat | null), state = { now: 100 };
    const pass = (s = 0.4) => { for (let i = 0; i < s * 50; i++) glance.update(0.02, (state.now += 0.02), head); };
    return { g, p: g.player, inv: g.player.inv, glance, ui, cam, head, pass, peers, company, report, names: () => glance.tags.filter((t) => t.shown).map((t) => (t.canvas as unknown as { wrote: string[] }).wrote.at(-1)) };
  };

  describe('on the wrist', () => {
    it('is painted as soon as somebody looks at it, and not before', () => {
      const { p, inv, glance, pass } = setup(), look = watch(glance.wrist);
      inv.slots[2] = { key: 'oak_planks', n: 64 }; p.level = 12;
      pass(1); expect(look().n).toBe(0);
      glance.wrist.shown = true; pass(0.02);
      expect(look()).toEqual({ n: 1, text: '64 12' }); // the compass was there before
      glance.wrist.shown = false; inv.slots[2]!.n = 63; pass(1); expect(look().n).toBe(0);
      glance.wrist.shown = true; pass(0.02); expect(look()).toEqual({ n: 1, text: '63' });
    });
    it('does not make anybody wait who looks away and back again', () => {
      const { inv, glance, pass } = setup(), look = watch(glance.wrist);
      glance.wrist.shown = true; pass(0.02); look();
      glance.wrist.shown = false; inv.slots[2] = { key: 'oak_planks', n: 64 }; pass(0.02);
      glance.wrist.shown = true; pass(0.02); expect(look()).toEqual({ n: 1, text: '64' });
    });
    it('has pictures taken of all furniture on the belt, of each piece once, and waits for nothing', () => {
      const { inv, glance, pass } = setup(), look = watch(glance.wrist), shots: string[][] = [];
      useCamera(() => [], (keys) => { let n = 3; shots.push(keys); return () => (--n ? null : keys.map(() => new Canvas() as unknown as HTMLCanvasElement)); });
      inv.slots[1] = { key: 'chair_oak_rose', n: 1 }; inv.slots[4] = { key: 'chair_oak_moss', n: 12 }; inv.slots[7] = { key: 'chair_oak_moss', n: 13 }; inv.slots[20] = { key: 'chair_oak_teal', n: 1 }; inv.off = { key: 'chair_oak_white', n: 1 };
      pass(1); expect(shots.flat().join()).not.toMatch(/chair/); shots.length = 0; // not before somebody looks
      glance.wrist.shown = true; pass(0.02); expect(look()).toEqual({ n: 1, text: '12 13' }); // without them for now
      expect(shots).toEqual([]); pass(0.02); // that is for pictures in which nothing is painted
      expect(shots).toEqual([['chair_oak_rose'], ['chair_oak_moss'], ['chair_oak_white']]);
      pass(1); expect(look()).toEqual({ n: 1, text: '12 13' }); // and there they are
      inv.slots[4].n = 11; pass(1); expect(look().text).toBe('11'); expect(shots).toHaveLength(3);
      useCamera(() => [], () => () => []);
    });
    it('is left alone as long as nothing changes, and then only that piece of it is painted', () => {
      const { p, inv, glance, pass, cam } = setup(), look = watch(glance.wrist);
      inv.slots[2] = { key: 'oak_planks', n: 64 }; p.level = 3;
      glance.wrist.shown = true; pass(2); look();
      pass(2); expect(look()).toEqual({ n: 0, text: '' });
      inv.slots[2]!.n = 63; pass(); expect(look()).toEqual({ n: 1, text: '63' });
      inv.selected = 2; pass(); expect(look()).toEqual({ n: 1, text: '63' }); // and the slot that was chosen before, which is empty
      p.level = 4; pass(); expect(look()).toEqual({ n: 1, text: '4' });
      cam.yaw = -Math.PI / 2; pass(); expect(look()).toEqual({ n: 1, text: 'E Height 11' });
    });
    it('is painted anew once the browser has taken the canvas away', () => {
      const { p, inv, glance, pass } = setup([{ x: 3.5 }]), look = watch(glance.wrist), names = watch(glance.tags[0]!);
      inv.slots[2] = { key: 'oak_planks', n: 64 }; p.level = 3; glance.wrist.shown = true; pass(2); look(); names();
      pass(2); expect([look().n, names().n]).toEqual([0, 0]);
      for (const panel of [glance.wrist, glance.tags[0]!]) (panel.canvas as unknown as Canvas).lose();
      pass(); expect(look().text).toBe('64 3 N Height 11'); expect(names().text).toBe('P2');
    });
    it('is painted no more than ten times in a second, whatever goes on', () => {
      const { glance, pass, cam } = setup(), look = watch(glance.wrist);
      glance.wrist.shown = true; pass(); look();
      for (let i = 0; i < 100; i++) { cam.yaw += 0.03; pass(0.02); } // two seconds
      const { n } = look();
      expect(n).toBeGreaterThan(14); expect(n).toBeLessThanOrEqual(20);
    });
    it('tells how deep one is, what is in the blood, and what time it is as long as there is a clock in the hand', () => {
      const { g, p, inv, glance, pass } = setup(), look = watch(glance.wrist);
      glance.wrist.shown = true; pass(); look();
      p.body.y = 14; g.clock = 6000; g.days = 2; inv.slots[0] = { key: 'clock', n: 1 }; p.effects.set('swift', { level: 2, left: 1200 }); pass();
      const { text } = look();
      for (const t of ['Height 14', 'Day 3, 12:00', 'II', '1:00']) expect(text).toContain(t);
      inv.selected = 1; pass(); expect(look().text).not.toContain('Day 3');
    });
    it('says of everything in the blood how much longer it lasts, however much there is and with a clock beside it', () => {
      const { p, inv, glance, pass } = setup(), look = watch(glance.wrist), all = Object.keys(EFFECT) as EffectKey[];
      glance.wrist.shown = true;
      for (const clock of [false, true]) for (const n of [1, 2, 3, 4, 6, 9]) for (let from = 0; from < all.length; from++) {
        inv.slots[0] = clock ? { key: 'clock', n: 1 } : null; p.effects.clear();
        for (let i = 0; i < n; i++) p.effects.set(all[(from + i * 4) % all.length]!, { level: 2, left: (61 + i) * 20 });
        pass(0.12);
        const { text } = look();
        for (let i = 0; i < Math.min(n, p.effects.size); i++) expect(text, `${clock} ${n} ${from}`).toContain(`1:0${i + 1}`);
      }
    });
    it('has neither hunger nor levels for whoever needs none', () => {
      const { p, glance, pass } = setup(), look = watch(glance.wrist);
      p.level = 12; glance.wrist.shown = true; pass(); expect(look().text).toBe('12');
      p.mode = 'creative'; pass(); expect(look().text).toBe('N Height 11');
    });
  });

  describe('in passing', () => {
    it('is only there while there is something to say', () => {
      const { glance, pass } = setup(), look = watch(glance.news);
      pass(); expect([glance.news.shown, look().n]).toEqual([false, 0]);
      glance.say('Your bed is gone'); glance.gained('oak_planks', 4);
      pass();
      expect([glance.news.shown, new Set(look().text.split(/(?<=gone|Planks) /))]).toEqual([true, new Set(['Your bed is gone', '4 Oak Planks'])]);
      pass(1.5); expect(look().n).toBe(0); // nothing moves
      pass(3); expect(glance.news.shown).toBe(false);
    });
    it('is there for longer when somebody has said it, and never while the player writes', () => {
      const { ui, glance, pass } = setup(), look = watch(glance.talk);
      pass(); expect([glance.talk.shown, look().n]).toEqual([false, 0]);
      glance.chat('Heron', 'Come over'); pass();
      expect([glance.talk.shown, glance.news.shown, look().text]).toEqual([true, false, expect.stringContaining('Come over Heron')]);
      ui.talking = true; pass(0.02); expect(glance.talk.shown).toBe(false); // it stands above the line one writes in
      ui.talking = false; pass(8); expect(glance.talk.shown).toBe(true);
      pass(2); expect([glance.talk.shown, look().n > 0]).toEqual([false, true]);
    });
    it('has room for what was said last, and for as much as possible of what was said before', () => {
      const { glance, pass } = setup(), look = watch(glance.talk), say = (c: string) => Array.from({ length: 20 }, (_, i) => `${c}${i}`.padEnd(9, c)).join(' ');
      glance.chat('Heron', say('a')); pass(1); look(); glance.chat('Moss', say('b')); pass();
      const { text } = look();
      for (let i = 0; i < 20; i++) expect(text).toContain(`b${i}`);
      expect(text).not.toContain('Heron'); // of whose message only the end is left
      expect([text.includes('… a'), text.includes('a19'), text.includes('a0a')]).toEqual([true, true, false]);
      expect(glance.deep).toBeGreaterThan(0.3); expect(glance.deep).toBeLessThanOrEqual(glance.talk.tall);
    });
    it('hangs around an open window without what does not belong there, and nothing of that is lost', () => {
      const { inv, glance, pass, g } = setup(), look = watch(glance.news), talk = watch(glance.talk);
      const m = g.mobs.add('barrow_king', 8, 11, 0); m.hp = m.full * 0.6;
      inv.slots[1] = { key: 'torch', n: 3 }; inv.selected = 1; glance.gained('oak_planks', 4); pass(); expect(look().text).toContain('4 Oak Planks');
      glance.waits = true; pass(0.02); expect([glance.news.shown, look().n]).toEqual([false, 1]); // at once
      glance.say('Something is missing'); glance.chat('Heron', 'Come over'); pass();
      expect([glance.news.shown, new Set(look().text.split(/(?<=missing) /)), glance.talk.shown, talk().text]).toEqual([true, new Set(['Something is missing']), true, expect.stringContaining('Come over')]);
      pass(12); expect([glance.news.shown, glance.talk.shown]).toEqual([false, false]); look();
      glance.waits = false; pass(); const { text } = look();
      for (const t of ['4 Oak Planks', 'Torch', m.spec.name]) expect(text).toContain(t);
    });
    it('names in full what has been gained, and gives the newest the most room', () => {
      const { glance, pass } = setup(), look = watch(glance.news), long = ['potion_fireproof_long', 'potion_swift_long', 'potion_renew_long', 'potion_gills_long', 'potion_might_long'];
      glance.gained(long[0]!, 12); pass(); expect(look().text).toMatch(/12 Potion of( Long)? (Long )?Fireproofing/);
      for (const k of long.slice(1)) glance.gained(k, 12);
      pass(); const lines = look().text.split(' 12 ').at(-1)!;
      expect(lines).toMatch(/…$/); // painted from the newest to the oldest
    });
    it('names what one takes up', () => {
      const { inv, glance, pass } = setup(), look = watch(glance.news);
      inv.slots[1] = { key: 'torch', n: 3 }; inv.slots[2] = { key: 'torch', n: 5 };
      inv.selected = 1; pass(); expect(look().text).toContain('Torch');
      inv.selected = 2; pass(); expect(look().text).not.toContain('Torch'); // more of the same
      pass(2.5); expect(glance.news.shown).toBe(false);
    });
    it('shows the belt to whoever chooses from it, also when they come to an empty place', () => {
      const { inv, glance, pass } = setup(), look = watch(glance.news);
      inv.slots[1] = { key: 'torch', n: 3 }; inv.slots[2] = { key: 'oak_planks', n: 12 };
      pass(); expect(glance.news.shown).toBe(false);
      inv.selected = 5; pass(); expect([glance.news.shown, look().text]).toEqual([true, '3 12']);
      pass(2.5); expect(glance.news.shown).toBe(false);
    });
    it('shows the air as long as somebody is under water, and hunger when it gets worse', () => {
      const { p, glance, pass } = setup(), look = watch(glance.news);
      p.food = 7; pass(); look(); p.air = FULL_AIR / 2; pass(); expect([glance.news.shown, look().n > 0]).toEqual([true, true]);
      pass(8); expect(glance.news.shown).toBe(true);
      p.air = FULL_AIR; pass(); expect(glance.news.shown).toBe(false);
      p.food = 6; pass(); expect(glance.news.shown).toBe(true);
      pass(5); expect(glance.news.shown).toBe(false);
      p.food = 9; pass(); expect(glance.news.shown).toBe(false); // that was a meal
      p.mode = 'creative'; p.air = 10; p.food = 2; pass(); expect(glance.news.shown).toBe(false);
    });
    it('shows how much is left of a giant', () => {
      const { g, glance, pass } = setup(), look = watch(glance.news), m = g.mobs.add('barrow_king', 8, 11, 0);
      pass(); expect(glance.news.shown).toBe(false); // it has not noticed anybody
      m.hp = m.full * 0.6; pass(1); expect(look().text).toContain(m.spec.name);
      g.mobs.remove([m]); pass(1); expect(glance.news.shown).toBe(false);
    });
    it('is gone together with the rest of the interface', () => {
      const { ui, glance, pass } = setup();
      glance.say('Hello'); pass(); expect(glance.news.shown).toBe(true);
      ui.bare = true; pass(0.02); expect(glance.news.shown).toBe(false);
    });
    it('never holds up the same picture as the wrist, or as what somebody has said', () => {
      const { glance, cam, pass } = setup(), arm = watch(glance.wrist), board = watch(glance.news), lines = watch(glance.talk);
      let a = 0, b = 0, c = 0;
      glance.wrist.shown = true;
      for (let i = 0; i < 100; i++) { cam.yaw += 0.1; glance.say(`${i}`); glance.chat(null, `${i}`); pass(0.02); const [n, m, l] = [arm().n, board().n, lines().n]; expect(n + m + l).toBeLessThan(2); a += n; b += m; c += l; }
      expect([a, b, c].map((n) => n > 12)).toEqual([true, true, true]); // and none of them is kept waiting
    });
  });

  describe('names above the others', () => {
    it('are there only when there are others', () => { expect(setup().glance.tags).toEqual([]); expect(setup([{ x: 5.5 }]).glance.tags).toHaveLength(12); });
    it('go to the twelve who are nearest', () => {
      const { pass, names } = setup(Array.from({ length: 15 }, (_, i) => ({ x: 40.5 - i * 2, z: 3.5 + i })));
      pass(1.5);
      expect(names().sort()).toEqual(Array.from({ length: 12 }, (_, i) => `P${i + 5}`).sort());
    });
    it('are not shown through a hill', () => {
      const { g, pass, names } = setup([{ x: 9.5 }, { z: 9.5 }]);
      for (let y = 11; y < 16; y++) for (let z = -3; z <= 3; z++) g.put(5, y, z, B.STONE);
      pass(); expect(names()).toEqual(['P3']);
      for (let y = 11; y < 16; y++) for (let z = -3; z <= 3; z++) g.world.set(5, y, z, 0);
      pass(); expect(names().sort()).toEqual(['P2', 'P3']);
    });
    it('give nobody away who sneaks, sleeps or is far off', () => {
      const { company, report, pass, names, ui } = setup([{ x: 12.5 }, { x: 5.5, z: 3.5 }, { z: 20.5 }, { x: -70.5 }]);
      pass(1); expect(names().sort()).toEqual(['P2', 'P3', 'P4']);
      company[0]!.sneaking = company[1]!.sneaking = company[2]!.asleep = true; report(); pass(0.02);
      expect(names()).toEqual(['P3']); // close enough to see all the same
      company[1]!.dead = true; report(); pass(0.02); expect(names()).toEqual([]);
      Object.assign(company[0]!, { sneaking: false }); report(); pass(); expect(names()).toEqual(['P2']);
      ui.bare = true; pass(0.02); expect(names()).toEqual([]);
    });
    it('stand above the head, look at whoever reads them, and are large enough from afar', () => {
      const { glance, pass, head, peers } = setup([{ x: 4.5 }, { x: 45.5, y: 11, z: -8.5 }]);
      pass(1);
      const [near, far] = glance.tags.filter((t) => t.shown).sort((a, b) => a.wide - b.wide), who = [...peers.all.values()] as [Peer, Peer];
      for (const [t, p] of [[near!, who[0]], [far!, who[1]]] as const) {
        expect([t.at.x, t.at.z]).toEqual([p.at.x, p.at.z]);
        expect(t.at.y - t.tall / 2).toBeGreaterThan(p.at.y + 1.9);
        expect(new THREE.Vector3(0, 0, 1).applyQuaternion(t.turn).dot(head.clone().sub(t.at).normalize())).toBeCloseTo(1, 5);
      }
      expect([4, 15, 40, 64].map(lettersAt)).toEqual([0.1, 0.28, 0.5, 0.8].map((v) => expect.closeTo(v))); // half as large as the moon, at least
    });
    it('are there for the nearest twelve in a crowd as well, even when pictures come slowly', () => {
      const { glance, head, names } = setup(Array.from({ length: 31 }, (_, i) => ({ x: 40.5 - i, z: 3.5 + (i % 5) })));
      for (let i = 0, now = 200; i < 40; i++) glance.update(1 / 30, (now += 1 / 30), head);
      expect(names().sort()).toEqual(Array.from({ length: 12 }, (_, i) => `P${i + 21}`).sort());
    });
    it('do not vanish for a moment when several of them begin to talk at once', () => {
      const loud = new Set<number>(), voice = { on: true, open: true, live: 0, speaks: (id: number) => (loud.has(id) ? 1 : 0), ways: () => ({ mute: false }) } as unknown as Partial<VoiceChat>;
      const { pass, names } = setup([{ x: 4.5 }, { x: 5.5 }, { x: 6.5, z: 2.5 }], voice);
      pass(1); expect(names()).toHaveLength(3);
      for (const id of [2, 3, 4]) loud.add(id);
      for (let i = 0; i < 5; i++) { pass(0.02); expect(names()).toHaveLength(3); }
    });
    it('are painted once, and one after the other', () => {
      const { glance, pass } = setup([{ x: 4.5 }, { x: 5.5 }, { x: 6.5, z: 2.5 }]), all = glance.tags.map(watch), count = () => all.map((f) => f().n).reduce((a, b) => a + b);
      let n = 0;
      for (let i = 0; i < 50; i++) { pass(0.02); const k = count(); expect(k).toBeLessThan(2); n += k; }
      expect(n).toBe(3);
      pass(2); expect(count()).toBe(0);
    });
    it('pass on to somebody else when their owner leaves', () => {
      const { company, report, pass, names, peers } = setup([{ x: 4.5 }]);
      pass(); expect(names()).toEqual(['P2']);
      company.push({ x: 6.5 }); peers.greet(3, 'Moss', stranger(4)); report(); peers.all.delete(2); pass();
      expect(names()).toEqual(['Moss']);
    });
  });
});
