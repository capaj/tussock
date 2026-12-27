import '../ui/base.css';
import * as THREE from 'three';
import { Pulse } from './pulse.ts';
import { Display } from './display.ts';
import { painter } from '../render/painter.ts';
import { askNow, between, granted, launch, type Room } from '../game/launch.ts';
import { createWorld, listWorlds, type WorldInfo } from '../game/save.ts';
import { loadSettings, storeSettings } from '../game/settings.ts';
import { NEWS, book, look, someName, tear, ticket } from '../net/join.ts';
import type { Lan } from '../net/wire.ts';
import { someLand } from '../ui/h.ts';
import type { Keyboard } from './keyboard.ts';

// The room between the worlds, for whoever has opened the game as an app on a headset. It is there within a moment, long before the first world is, and lets them choose one.
// It is loaded before the game and must not need it.

const START = 'tussock.start';
/** The board in pixels, how wide it is in metres, and how far away it stands. */
const W = 1100, H = 1180, WIDE = 1.5, AWAY = 1.75;
const PAD = 56, ROW = 104, GAP = 14, HEAD = 62;
/** So many servers are on one page. */
const MANY = 4;
/** The list is asked for again after so many ms. */
const AGAIN = 12000;
const INK = '#1c1208', BONE = '#ece5d3', DIM = 'rgba(236, 229, 211, .66)', COPPER = '#cf8a50', LINE = 'rgba(236, 229, 211, .16)';

// ------------------------------------------------------------------ what stands on the board

export interface Row { text: string; about?: string; kind?: 'main' | 'head' | 'note'; act?: () => void }
/** Where each of them is on the board, from top to bottom. */
export function laid(rows: readonly Row[], from: number): { row: Row; y: number; h: number }[] {
  let y = from;
  return rows.map((row) => { const h = row.kind === 'head' ? HEAD : row.kind === 'note' ? 74 : ROW, at = { row, y, h }; y += h + GAP; return at; });
}
export type Server = Lan['servers'][number];
/** Those that somebody can go to right away. A password is nothing for a first page, and full is full. */
export const open = (all: readonly Server[]) => all.filter((s) => !s.locked && s.players < s.max);
export const about = (s: Server) => `${s.mode === 'creative' ? 'Creative' : 'Survival'}, ${s.players ? `${s.players} of ${s.max} here` : 'nobody here right now'}`;
const days = (w: WorldInfo) => `${w.mode === 'creative' ? 'Creative' : w.peaceful ? 'Peaceful survival' : 'Survival'}${w.helix ? ", Helix's Town" : w.flat ? ', flat' : ''}, day ${w.days + 1}`;

/** Where they want to go. */
export type Way = { host: string } | { world: string };

// ------------------------------------------------------------------ the room itself

const sky = /* glsl */ `
vec3 sky(vec3 d) { float h = clamp(d.y, 0.0, 1.0), s = max(dot(d, normalize(vec3(-0.55, 0.16, -1.0))), 0.0);
  vec3 c = mix(vec3(0.93, 0.72, 0.52), vec3(0.42, 0.56, 0.70), pow(h, 0.42)); c = mix(c, vec3(0.16, 0.27, 0.45), smoothstep(0.25, 1.0, h));
  return c + vec3(1.0, 0.62, 0.30) * (0.40 * pow(s, 9.0) + 0.5 * pow(s, 260.0)); }`;
const paint = (vs: string, fs: string, u: Record<string, THREE.IUniform> = {}, more: Partial<THREE.ShaderMaterialParameters> = {}) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: u, vertexShader: `precision highp float; uniform mat4 projectionMatrix, viewMatrix, modelMatrix; ${vs}`, fragmentShader: `precision highp float; out vec4 o; ${sky} ${fs}`, ...more });
/** One draw for everything that stands around: ground and hills of blocks, which fade into the evening with distance. */
function land(): THREE.Mesh {
  const at: number[] = [], hue: number[] = [];
  const face = (p: readonly number[][], c: readonly number[], k: number) => { for (const i of [0, 1, 2, 0, 2, 3]) { at.push(...p[i]!); hue.push(c[0]! * k, c[1]! * k, c[2]! * k); } };
  const block = (x: number, z: number, w: number, y: number, h: number, c: readonly number[]) => {
    const [a, b, d, e, t] = [x - w / 2, x + w / 2, z - w / 2, z + w / 2, y + h];
    face([[a, t, e], [b, t, e], [b, t, d], [a, t, d]], c, 1);
    face([[a, y, e], [b, y, e], [b, t, e], [a, t, e]], c, 0.62); face([[b, y, d], [a, y, d], [a, t, d], [b, t, d]], c, 0.7);
    face([[b, y, e], [b, y, d], [b, t, d], [b, t, e]], c, 0.54); face([[a, y, d], [a, y, e], [a, t, e], [a, t, d]], c, 0.86);
  };
  let n = 7;
  const chance = () => (n = (n * 16807) % 2147483647) / 2147483647, TURF = [0.36, 0.43, 0.20], LEAF = [0.52, 0.55, 0.20], BARK = [0.72, 0.68, 0.60];
  for (let z = -15; z <= 15; z++) for (let x = -15; x <= 15; x++) {
    const r = Math.hypot(x, z), k = 0.86 + chance() * 0.2, up = r < 4 ? 0 : Math.max(0, Math.round(Math.sin(x * 0.5 + 1) * 1.1 + Math.cos(z * 0.43 + x * 0.12) * 1.3 + (r - 9) * 0.32));
    block(x, z, 1, -1, 1 + up, TURF.map((c) => c * k));
    if (r > 6 && chance() < 0.045) { const tall = 3 + Math.floor(chance() * 2); block(x, z, 0.4, up, tall, BARK); block(x, z, 2.6, up + tall - 1, 2, LEAF.map((c) => c * k)); block(x, z, 1.5, up + tall + 1, 1, LEAF); }
  }
  for (let i = 0; i < 70; i++) { const a = (i / 70) * Math.PI * 2, r = 34 + chance() * 26, w = 7 + chance() * 9; block(Math.cos(a) * r, Math.sin(a) * r, w, -2, 4 + chance() * 11, TURF); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('hue', new THREE.Float32BufferAttribute(hue, 3));
  const m = new THREE.Mesh(g, paint('in vec3 position, hue; out vec3 vHue, vAt; void main() { vHue = hue; vAt = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
    'in vec3 vHue, vAt; void main() { float far = 1.0 - exp(-max(length(vAt.xz) - 6.0, 0.0) * 0.034); vec3 d = normalize(vec3(vAt.x, max(vAt.y * 0.4, 0.4), vAt.z)); o = vec4(mix(vHue * vec3(1.12, 0.98, 0.80), sky(d), far), 1.0); }'));
  m.frustumCulled = false;
  return m;
}
function dome(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 20), paint('in vec3 position; out vec3 vAt; void main() { vAt = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }', 'in vec3 vAt; void main() { o = vec4(sky(normalize(vAt)), 1.0); }', {}, { side: THREE.BackSide, depthWrite: false }));
  m.renderOrder = -1; m.frustumCulled = false;
  return m;
}
/** A canvas in the air. */
class Sign {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.RawShaderMaterial>;
  readonly map: THREE.CanvasTexture;
  readonly canvas: HTMLCanvasElement;
  /** `lit`: places on it that shine, as x, y, width and height in its pixels. */
  constructor(canvas: HTMLCanvasElement, wide: number, lit: readonly [THREE.Vector4, THREE.Vector4] = [new THREE.Vector4(), new THREE.Vector4()]) {
    this.canvas = canvas;
    this.map = new THREE.CanvasTexture(canvas); this.map.colorSpace = THREE.NoColorSpace; this.map.premultiplyAlpha = true; this.map.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide, (wide * canvas.height) / canvas.width), paint('in vec3 position; in vec2 uv; out vec2 vAt; void main() { vAt = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }',
      'in vec2 vAt; uniform sampler2D uMap; uniform vec4 uLit[2]; uniform vec2 uSize; void main() { o = texture(uMap, vAt); vec2 p = vec2(vAt.x, 1.0 - vAt.y) * uSize; for (int i = 0; i < 2; i++) { vec2 q = p - uLit[i].xy; if (all(greaterThan(q, vec2(0.0))) && all(lessThan(q, uLit[i].zw))) o.rgb += 0.13 * o.a; } }', { uMap: { value: this.map }, uLit: { value: lit }, uSize: { value: new THREE.Vector2(canvas.width, canvas.height) } }, { transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor }));
  }
  /** Stands there and faces somebody. */
  face(x: number, y: number, z: number, to: THREE.Vector3, tip = 0) { this.mesh.position.set(x, y, z); this.mesh.rotation.set(-tip, Math.atan2(to.x - x, to.z - z), 0, 'YXZ'); this.mesh.updateMatrixWorld(true); }
}
/** One of the two hands, as a line that ends where it points. */
interface Hand { readonly line: THREE.Mesh<THREE.BufferGeometry, THREE.RawShaderMaterial>; readonly from: THREE.Vector3; readonly way: THREE.Vector3; there: boolean; pad: Gamepad | null; at: { sign: 'board' | 'keys'; x: number; y: number } | null }

export class Lobby implements Room {
  readonly renderer = painter(document.getElementById('view') as HTMLCanvasElement);
  private readonly scene = new THREE.Scene();
  private readonly eye = new THREE.PerspectiveCamera();
  private readonly board: Sign;
  private readonly g: CanvasRenderingContext2D;
  private readonly hands: readonly [Hand, Hand];
  private readonly pulse = new Pulse();
  private readonly settings = loadSettings();
  private readonly ray = new THREE.Raycaster();
  private session: XRSession | null;
  private space!: XRReferenceSpace;
  private display!: Display;
  /** Where they stand and look has not been measured yet. */
  private fresh = true;
  private rows: ReturnType<typeof laid> = [];
  private over = -1;
  private news = '';
  private view: 'home' | 'new' | 'worlds' | 'busy' | 'stuck' = 'home';
  private page = 0;
  private worlds: WorldInfo[] = [];
  private servers: Server[] | null = null;
  /** Nobody answers when asked for servers. */
  private alone = false;
  private asked = -Infinity;
  private share = 0;
  private doing = '';
  private keys: { board: Keyboard; sign: Sign; field: HTMLInputElement } | null = null;
  private go: (way: Way) => void = () => {};
  /** They have taken it off, or left the app. */
  onEnd: () => void = () => {};

  constructor(session: XRSession, news = '') {
    this.session = session; this.news = news;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    this.board = new Sign(c, WIDE); this.g = c.getContext('2d')!;
    const thin = new THREE.BoxGeometry(0.004, 0.004, 1).translate(0, 0, -0.5), hand = (): Hand => { const line = new THREE.Mesh(thin, paint('in vec3 position; out float vFar; void main() { vFar = -position.z; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }', 'in float vFar; void main() { o = vec4(vec3(0.93, 0.90, 0.83) * (1.0 - 0.6 * vFar), 1.0 - 0.6 * vFar); }', {}, { transparent: true, depthTest: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })); line.visible = false; line.renderOrder = 3; return { line, from: new THREE.Vector3(), way: new THREE.Vector3(), there: false, pad: null, at: null }; };
    this.hands = [hand(), hand()];
    this.scene.add(dome(), land(), this.board.mesh, ...this.hands.map((h) => h.line));
    this.scene.matrixWorldAutoUpdate = false; this.eye.matrixAutoUpdate = this.eye.matrixWorldAutoUpdate = false;
    this.settings.name ||= someName(); storeSettings(this.settings);
    session.addEventListener('end', () => { if (!this.session) return; this.close(); this.onEnd(); });
    session.addEventListener('selectstart', (e) => this.press(e.inputSource, true));
    session.addEventListener('selectend', (e) => this.press(e.inputSource, false));
    this.draw();
  }
  async begin() {
    const { session, renderer } = this;
    if (!session) return;
    await (renderer.getContext() as WebGL2RenderingContext).makeXRCompatible();
    this.space = await session.requestReferenceSpace('local-floor');
    this.space.addEventListener('reset', () => { this.fresh = true; });
    this.display = new Display(renderer, session);
    session.requestAnimationFrame(this.frame);
  }

  // ------------------------------------------------------------ for whoever makes the world

  /** Shows the board and waits until they have chosen. */
  choose(): Promise<Way> {
    void listWorlds().then((all) => { this.worlds = all; this.draw(); }, () => { /* this browser keeps no worlds, but servers do */ });
    return new Promise((ok) => { this.go = (way) => { this.go = () => {}; this.tell(0, 'Lighting the lamp'); ok(way); }; });
  }
  tell(share: number, text: string) {
    if (this.view === 'stuck') return;
    const all = Math.round(share * 100);
    if (this.view === 'busy' && all === Math.round(this.share * 100) && text === this.doing) return;
    this.view = 'busy'; this.share = share; this.doing = text;
    this.draw();
  }
  fail(why: string) { this.news = why; this.show('stuck'); }
  hand(): XRSession | null { const { session } = this; this.close(); return session; }
  private close() {
    this.session = null;
    this.keys?.field.remove();
    // the headset goes on showing the last picture until the world has its first one
    setTimeout(() => { this.display?.dispose(); this.scene.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }); for (const s of [this.board, this.keys?.sign]) s?.map.dispose(); }, 3000);
  }

  // ------------------------------------------------------------ the board

  private list(): Row[] {
    const { worlds, servers, settings, page } = this, [last] = worlds;
    if (this.view === 'stuck') return [{ text: 'That did not work', kind: 'head' }, { text: this.news, kind: 'note' }, { text: 'Choose again', kind: 'main', act: () => { tear(); location.replace(between()); } }];
    if (this.view === 'new') {
      const make = (mode: WorldInfo['mode'], peaceful: boolean, kind: 'normal' | 'flat' | 'helix' = 'normal') => () => { void createWorld({ name: kind === 'helix' ? "Helix's Town" : someLand(), seed: (Math.random() * 4294967296) >>> 0, mode, peaceful, ...(kind === 'flat' ? { flat: true } : {}), ...(kind === 'helix' ? { helix: true } : {}) }).then((w) => this.go({ world: w.id }), () => { this.news = 'This headset does not let the game store worlds'; this.show('home'); }); };
      return [{ text: 'A new world', kind: 'head' }, { text: 'Survival', about: 'Gather, craft, eat, and get through the night', act: make('survival', false) }, { text: 'Peaceful survival', about: 'The same without anybody who means you harm', act: make('survival', true) }, { text: 'Creative', about: 'Fly, build with everything, and take no harm', act: make('creative', false) }, { text: 'Flat creative', about: 'Open grass plain all the way to the horizon', act: make('creative', false, 'flat') }, { text: "Helix's Town", about: "Helix's colourful town with villa, pool, IKEA, Mario, castle and pirate ship", act: make('creative', false, 'helix') }, { text: 'Back', act: () => this.show('home') }];
    }
    if (this.view === 'worlds') return [{ text: 'Your worlds', kind: 'head' }, ...worlds.slice(page * 6, page * 6 + 6).map((w): Row => ({ text: w.name, about: days(w), act: () => this.go({ world: w.id }) })), ...(worlds.length > 6 ? [{ text: 'More of them', act: () => this.turn(worlds.length, 6) }] : []), { text: 'Back', act: () => this.show('home') }];
    const some = servers && open(servers), out: Row[] = [];
    if (this.news) out.push({ text: this.news, kind: 'note' });
    if (last) out.push({ text: `Continue in ${last.name}`, about: days(last), kind: 'main', act: () => this.go({ world: last.id }) });
    out.push({ text: 'New world', ...(last ? {} : { kind: 'main', about: 'On your own' }), act: () => this.show('new') });
    if (worlds.length > 1) out.push({ text: 'Your worlds', act: () => this.show('worlds') });
    out.push({ text: 'Play together', kind: 'head' });
    if (!some?.length) out.push({ text: this.alone ? 'The servers do not answer. Is there a connection?' : servers ? 'No open server right now' : 'Looking for servers', kind: 'note' });
    else for (const s of some.slice(page * MANY, page * MANY + MANY)) out.push({ text: s.name, about: about(s), act: () => this.go({ host: s.host }) });
    if (some && some.length > MANY) out.push({ text: 'More servers', act: () => this.turn(some.length, MANY) });
    out.push({ text: `Your name: ${settings.name}`, act: () => void this.rename() });
    return out;
  }
  private show(view: Lobby['view']) { this.view = view; this.page = 0; this.draw(); }
  private turn(all: number, by: number) { this.page = (this.page + 1) % Math.ceil(all / by); this.draw(); }

  private draw() {
    const { g } = this, font = (size: number, weight = 400, serif = false, italic = false) => { const s = getComputedStyle(document.documentElement).getPropertyValue(serif ? '--serif' : '--sans') || 'sans-serif'; g.font = `${italic ? 'italic ' : ''}${weight} ${size}px ${s}`; };
    const box = (x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient, line = '') => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill(); if (line) { g.strokeStyle = line; g.lineWidth = 2; g.stroke(); } };
    const words = (text: string, x: number, y: number, fill: string, w = W - 2 * PAD - 56) => { let t = text; while (t.length > 1 && g.measureText(t).width > w) t = `${t.slice(0, -2).trimEnd()}…`; g.fillStyle = fill; g.fillText(t, x, y); };
    g.clearRect(0, 0, W, H); g.textBaseline = 'middle'; g.textAlign = 'left';
    const back = g.createLinearGradient(0, 0, 0, H);
    back.addColorStop(0, 'rgba(38, 43, 32, .96)'); back.addColorStop(1, 'rgba(24, 28, 20, .96)');
    if (this.view === 'busy') {
      box(1, 300, W - 2, 420, 36, back, LINE);
      font(112, 500, true); g.textAlign = 'center'; words('Tussock', W / 2, 420, BONE);
      font(38, 400, true, true); words(this.doing, W / 2, 530, DIM);
      box(PAD * 2, 610, W - 4 * PAD, 16, 8, 'rgba(10, 12, 8, .6)'); box(PAD * 2, 610, Math.max(16, (W - 4 * PAD) * this.share), 16, 8, COPPER);
      this.rows = [];
    } else {
      this.rows = laid(this.list(), 196);
      const end = this.rows.at(-1)!;
      box(1, 1, W - 2, Math.min(H - 2, end.y + end.h + PAD - 14), 36, back, LINE);
      font(88, 500, true); words('Tussock', PAD, 88, BONE);
      font(34, 400, true, true); words('Wild country, block by block', PAD + 4, 154, DIM);
      this.rows.forEach(({ row, y, h }, i) => {
        if (row.kind === 'head') { font(32, 600); words(row.text, PAD + 4, y + h - 20, DIM); return; }
        if (row.kind === 'note') { font(32); words(row.text, PAD + 4, y + h / 2, '#f0b985'); return; }
        const main = row.kind === 'main', lit = i === this.over;
        box(PAD, y, W - 2 * PAD, h, 18, main ? (lit ? '#e2a066' : COPPER) : lit ? 'rgba(236, 229, 211, .2)' : 'rgba(236, 229, 211, .085)', main ? '' : LINE);
        font(40, main ? 600 : 500); words(row.text, PAD + 28, y + (row.about ? 38 : h / 2 + 2), main ? INK : BONE);
        if (row.about) { font(28); words(row.about, PAD + 28, y + 76, main ? 'rgba(28, 18, 8, .78)' : DIM); }
      });
    }
    this.board.map.needsUpdate = true;
  }

  // ------------------------------------------------------------ a name of their own

  private async rename() {
    if (!this.keys) {
      const { Keyboard } = await import('./keyboard.ts'), board = new Keyboard(), field = document.createElement('input'), sign = new Sign(board.panel.canvas, 0.86, [board.panel.lit, board.panel.also]);
      field.maxLength = 20; field.placeholder = 'Your name'; field.enterKeyHint = 'done'; field.style.cssText = 'position:fixed;left:0;top:0;opacity:0';
      document.body.append(field);
      board.panel.changed = () => { sign.map.needsUpdate = true; };
      field.addEventListener('keydown', (e) => { if (e.key === 'Enter') board.write(null); });
      sign.mesh.renderOrder = 2; this.scene.add(sign.mesh);
      this.keys = { board, sign, field };
    }
    const { board, field, sign } = this.keys;
    field.value = this.settings.name; field.select();
    board.write(field); this.writing = true; this.stand();
    sign.map.needsUpdate = true;
  }
  /** They are done writing: whatever stands there counts. */
  private writing = false;
  private named() { this.writing = false; const { settings, keys } = this, name = keys!.field.value.trim(); if (name && name !== settings.name) { settings.name = name; storeSettings(settings); } keys!.sign.mesh.visible = false; this.draw(); }

  // ------------------------------------------------------------ hands

  private press(s: XRInputSource, down: boolean) {
    const i = s.handedness === 'left' ? 1 : 0, h = this.hands[i];
    if (this.keys?.board.panel.shown) { if (h.at?.sign !== 'board') this.keys.board.press('left', down, false, i); if (h.at?.sign === 'keys' || !down) return; }
    if (!down || h.at?.sign !== 'board') return;
    const hit = this.rows.find((r) => h.at!.y >= r.y && h.at!.y < r.y + r.h)?.row;
    if (!hit?.act) return;
    void h.pad?.hapticActuators?.[0]?.pulse(0.4, 18)?.catch?.(() => {});
    if (this.writing) { this.keys!.board.write(null); this.named(); }
    this.news = '';
    hit.act();
    if (this.view !== 'busy') this.draw();
  }
  private reach(f: XRFrame) {
    for (const h of this.hands) h.there = false;
    for (const s of this.session!.inputSources) {
      const h = this.hands[s.handedness === 'left' ? 1 : 0], p = f.getPose(s.targetRaySpace, this.space);
      if (!p || s.targetRayMode !== 'tracked-pointer') continue;
      const { position: a, orientation: b } = p.transform;
      h.there = true; h.pad = s.gamepad ?? null;
      h.from.set(a.x, a.y, a.z); h.line.quaternion.set(b.x, b.y, b.z, b.w); h.way.set(0, 0, -1).applyQuaternion(h.line.quaternion); h.line.position.copy(h.from);
    }
    let over = -1;
    const writes = this.keys?.board.panel.shown;
    this.hands.forEach((h, i) => {
      h.at = null; h.line.visible = h.there;
      let far = 0.6;
      if (h.there) {
        this.ray.set(h.from, h.way);
        for (const [name, s] of [...(writes ? [['keys', this.keys!.sign] as const] : []), ['board', this.board] as const]) {
          const hit = this.ray.intersectObject(s.mesh, false)[0];
          if (!hit?.uv) continue;
          far = hit.distance; h.at = { sign: name, x: hit.uv.x * s.canvas.width, y: (1 - hit.uv.y) * s.canvas.height };
          break;
        }
        const on = h.at;
        if (on?.sign === 'board') { const k = this.rows.findIndex(({ row, y, h: tall }) => row.act && on.y >= y && on.y < y + tall); if (k >= 0) over = k; }
      }
      if (writes) this.keys!.board.point(h.at?.sign === 'keys' ? h.at : null, i as 0 | 1);
      h.line.scale.z = far; h.line.updateMatrixWorld(true);
    });
    if (over !== this.over) { this.over = over; if (this.view !== 'busy') this.draw(); }
  }
  /** Everything stands in front of them, wherever they have sat down. */
  private readonly head = new THREE.Vector3();
  private readonly ahead = new THREE.Vector3(0, 0, -1);
  private stand() {
    const { head: h, ahead: a, keys } = this, y = Math.max(h.y, 0.9);
    this.board.face(h.x + a.x * AWAY, y - 0.02, h.z + a.z * AWAY, h);
    keys?.sign.face(h.x + a.x * 0.95, y - 0.62, h.z + a.z * 0.95, h, 0.7);
  }

  // ------------------------------------------------------------ every picture

  private readonly frame = (at: number, f: XRFrame) => {
    const { session, space, display, renderer, eye, keys } = this;
    if (!session) return;
    session.requestAnimationFrame(this.frame);
    this.pulse.beat(at);
    if (!this.session) return; // the world was ready just now
    const pose = f.getViewerPose(space);
    if (!pose) return;
    if (at - this.asked > AGAIN && this.view === 'home') { this.asked = at; void look().then((l) => { this.servers = l?.servers ?? []; this.alone = !l; if (this.view === 'home') this.draw(); }); }
    if (this.fresh && session.visibilityState !== 'hidden') {
      const { position: p, orientation: q } = pose.transform;
      this.head.set(p.x, p.y, p.z); this.ahead.set(0, 0, -1).applyQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w)).setY(0);
      if (this.ahead.lengthSq() > 0.02) { this.ahead.normalize(); this.stand(); this.fresh = false; }
    }
    if (session.visibilityState === 'visible') this.reach(f); else for (const h of this.hands) { h.at = null; h.line.visible = false; }
    if (this.writing) { keys!.board.update(at / 1000); keys!.sign.mesh.visible = keys!.board.panel.shown; if (!keys!.board.panel.shown) this.named(); }
    display.begin(pose.views, 1);
    const { target } = display;
    if (target) {
      renderer.setRenderTarget(target); renderer.clear();
      pose.views.forEach((v, i) => {
        const { x, y, sight: { w, h } } = display.each[i]!;
        target.viewport.set(x, y, w, h); target.scissor.set(x, y, w, h); target.scissorTest = true;
        renderer.setRenderTarget(target);
        eye.projectionMatrix.fromArray(v.projectionMatrix); eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
        eye.matrixWorld.fromArray(v.transform.matrix); eye.matrixWorldInverse.fromArray(v.transform.inverse.matrix);
        renderer.render(this.scene, eye);
      });
    }
    display.end();
  };
}

// ------------------------------------------------------------------ coming in

/** The headset wants a click first, so there has to be something to click on. */
function gate(): { el: HTMLElement; ask: () => Promise<void> } {
  const b = document.createElement('button'), el = document.createElement('div');
  b.className = 'btn main'; b.textContent = 'Go in'; b.style.cssText = 'font-size:1.6rem;text-align:center';
  el.style.cssText = 'position:fixed;inset:0;display:grid;place-items:center;background:#10130d;font-family:var(--sans)';
  el.append(b); document.body.append(el);
  return { el, ask: () => new Promise((ok) => { b.onclick = () => ok(); navigator.xr!.addEventListener('sessiongranted', () => ok(), { once: true }); }) };
}

/** Lets them in and asks where to go. After that the game finds its way as always, and takes the headset over from here. `first`: it has been asked for already. */
export async function welcome(first: Promise<XRSession | null>) {
  void navigator.serviceWorker?.register('./sw.js').catch((e: unknown) => console.warn('nothing is kept for later:', e));
  let session = await first;
  if (!session && granted.yes) session = await askNow();
  if (!session) { const g = gate(); while (!session) { await g.ask(); session = await askNow(); } g.el.remove(); }
  const news = sessionStorage.getItem(NEWS) ?? '';
  sessionStorage.removeItem(NEWS);
  const lobby = new Lobby(session, news);
  launch.room = lobby;
  lobby.onEnd = () => { if (launch.room === lobby) { launch.room = null; location.replace(between()); } };
  await lobby.begin();
  // on the way somewhere already, because the page had to start over
  if (ticket(new URLSearchParams(location.search)) || sessionStorage.getItem(START)) { lobby.tell(0, 'Finding the way back'); return; }
  const way = await lobby.choose();
  if ('world' in way) sessionStorage.setItem(START, way.world); else book({ host: way.host, name: loadSettings().name, password: '', home: between() });
}
