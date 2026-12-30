import { afterEach, expect, it, vi } from 'vitest';
import { Controls } from '../src/game/controls.ts';
import type { Game } from '../src/game/game.ts';
import type { Settings } from '../src/game/settings.ts';
import type { Ui } from '../src/ui/ui.ts';

vi.mock('../src/ui/touch.ts', () => ({ Pad: class { bar() {} reset() {} } }));
afterEach(() => { vi.unstubAllGlobals(); });

function setup() {
  const canvas = { requestPointerLock() {} } as HTMLCanvasElement;
  const doc = Object.assign(new EventTarget(), {
    pointerLockElement: null as Element | null, fullscreenElement: null as Element | null,
    documentElement: { classList: { add() {} } },
  });
  const lock = vi.fn(async (_keys: string[]) => {});
  vi.stubGlobal('navigator', { keyboard: { lock } });
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', doc);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const game = { use: { touch: false }, input: {}, wearer: null } as Game;
  const ui = { playing: true, mount() {}, pause() {}, key: () => false } as unknown as Ui;
  const controls = new Controls(canvas, game, ui, {} as Settings, false);
  controls.capture();
  function pointer(on: boolean) {
    doc.pointerLockElement = on ? canvas : null;
    doc.dispatchEvent(new Event('pointerlockchange'));
  }
  return { doc, canvas, lock, pointer, controls, game };
}

const prevented = (type: string, init: KeyboardEventInit = {}) => !window.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), init));

it('catches Command+W only while the canvas actually holds the pointer', () => {
  const { pointer, controls, game } = setup();
  const cmdW = { code: 'KeyW', metaKey: true };
  expect(prevented('keydown', cmdW)).toBe(false);
  prevented('keyup', cmdW);
  pointer(true);
  expect(prevented('keydown', cmdW)).toBe(true);
  expect(prevented('keydown', { ...cmdW, repeat: true })).toBe(true);
  expect(prevented('keydown', { code: 'KeyZ', key: 'w', metaKey: true })).toBe(true);
  controls.poll();
  expect(game.input.forward).toBe(0);
  prevented('keydown', { code: 'ControlLeft', ctrlKey: true });
  prevented('keydown', { code: 'KeyW', ctrlKey: true });
  controls.poll();
  expect(game.input).toMatchObject({ forward: 1, sprint: true });
  pointer(false);
  expect(prevented('keydown', cmdW)).toBe(false);
});

it.each(['MetaLeft', 'MetaRight'])('asks before closing even when the browser only sends %s', (code) => {
  const { pointer } = setup();
  pointer(true);
  expect(prevented('beforeunload')).toBe(false);
  prevented('keydown', { code, metaKey: true });
  expect(prevented('beforeunload')).toBe(true);
  prevented('keyup', { code });
  expect(prevented('beforeunload')).toBe(false);
  pointer(false);
  prevented('keydown', { code, metaKey: true });
  expect(prevented('beforeunload')).toBe(false);
});

it('includes W in the full-screen keyboard lock only while the pointer is locked', () => {
  const { pointer, doc, canvas, lock } = setup();
  doc.fullscreenElement = canvas;
  doc.dispatchEvent(new Event('fullscreenchange'));
  expect(lock.mock.lastCall?.[0]).not.toContain('KeyW');
  pointer(true);
  expect(lock.mock.lastCall?.[0]).toContain('KeyW');
  pointer(false);
  expect(lock.mock.lastCall?.[0]).not.toContain('KeyW');
  expect(lock.mock.lastCall?.[0]).toContain('Escape');
});
