import * as THREE from 'three';
import { angleDelta, clamp, smoothstep } from '../core/math.ts';
import type { Game } from '../game/game.ts';
import type { Settings } from '../game/settings.ts';
import type { Ui } from '../ui/ui.ts';
import type { VoiceChat } from '../voicechat/voicechat.ts';
import { Glance } from './glance.ts';
import type { Arm } from './hands.ts';
import { Keyboard } from './keyboard.ts';
import { Marks } from './marks.ts';
import { Page } from './page.ts';
import type { Panel, Target } from './panel.ts';
import { facing, type Rig } from './rig.ts';
import { Wheel, type Spoke } from './wheel.ts';

/** Where a window opens: so many metres in front of the head, and its middle so far below the eyes. */
const PAGE = { far: 1.25, low: 0.08 } as const;
/** In front of a mirror it opens so far beside whoever stands there, on their left unless somebody looks that far past them on the other side, and never further than that from where they look. In radians. */
const BESIDE = { by: 0.54, past: 0.3, most: 0.8 } as const;
/** The keyboard lies closer and further down, and leans back like one on a desk. */
const KEYS = { far: 0.74, low: 0.64, lean: 0.72 } as const;
/** Whoever turns that far away from a window, for so many seconds, has turned around: it comes along. */
const LOST = 1.35, GONE = 1.2;
/** News hang in front of the face, but follow only when it turns by more than that, to the side and up or down. So the head can turn to read them. */
const NEWS = { far: 1.35, side: 0.2, up: 0.13, ease: 5 } as const;
/** What the others say hangs to the left of them and further down: there, as seen from their middle, in metres, when nothing is larger than usual. */
const TALK = new THREE.Vector3(-0.3, -0.356, 0.083);
/** While a window is open the news hang above it and the talk below, so close to it, but nobody has to throw their head back for that or look at their feet. In metres. */
const APART = { gap: 0.02, most: 0.62, near: 0.02 } as const;
/** How far in front of the hand the ring opens. */
const RING = 0.5;
/** Where the display on the wrist lies: so far away from the middle of the forearm, with its edge so far behind the fist, and turned from the back of the hand towards the thumb, in radians. It shows itself to whoever looks at it, and to nobody else. */
const WRIST = { out: 0.112, back: 0.04, turn: 0.6 } as const, SEEN = [0.35, 0.6] as const;
/** Held like a watch: whoever lifts their forearm across the chest reads from the elbow to the hand on the left one, and the other way round on the right one. */
const worn = (side: 1 | -1) => { const out = new THREE.Vector3(side * Math.cos(WRIST.turn), 0, -Math.sin(WRIST.turn)), along = new THREE.Vector3(0, side); return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, new THREE.Vector3().crossVectors(out, along), out)); };
const WATCH = { left: worn(-1), right: worn(1) } as const;

const v = new THREE.Vector3(), w = new THREE.Vector3(), far = new THREE.Matrix4();

/** Everything that hangs in the air around whoever wears a headset: what is open, what is on their wrist, the news, the ring, and the marks where their hands point. */
export class Around {
  readonly scene = new THREE.Scene();
  readonly glance: Glance;
  readonly wheel = new Wheel();
  readonly keyboard = new Keyboard();
  readonly marks = new Marks();
  private page: Page | null = null;
  private readonly game: Game;
  private readonly ui: Ui;
  private readonly settings: Settings;
  /** How wide everything is that grows with the interface, when that is as large as usual, and how large it is now. */
  private readonly usual: readonly (readonly [Panel, number])[];
  private size = 0;
  /** The open window has its place, and how long somebody has been looking somewhere else. */
  private stands = false;
  private away = 0;
  /** Which way the news hang, in the room. */
  private yaw = 0;
  private pitch = 0;

  constructor(game: Game, ui: Ui, settings: Settings, voice: VoiceChat | null) {
    this.game = game; this.ui = ui; this.settings = settings;
    this.glance = new Glance(game, ui, voice);
    this.scene.matrixWorldAutoUpdate = false;
    // what is nearer is drawn later: windows, then the keyboard, then what is on the wrist and in the hand
    this.keyboard.panel.mesh.renderOrder = 14; this.wheel.panel.mesh.renderOrder = 16; this.glance.wrist.mesh.renderOrder = 18;
    const { marks, glance: { wrist, news, talk, tags } } = this;
    this.scene.add(...marks.all, ...[wrist, news, talk, ...tags, this.keyboard.panel, this.wheel.panel].map((p) => p.mesh));
    this.usual = [wrist, news, talk, this.wheel.panel].map((p) => [p, p.wide]);
    this.marks.hide();
  }

  /** Somebody has put the headset on. */
  open() { this.page ??= new Page(this.ui); this.size = 0; this.scene.add(...[this.page.panel, ...this.page.extra].map((p) => p.mesh)); this.again(); }
  close() { this.keyboard.write(null); this.wheel.close(); this.marks.hide(); this.page?.dispose(); this.page = null; }
  /** Everything comes to where they look now. */
  again() { this.stands = false; this.yaw = NaN; }

  /** What there is to be pointed at. */
  get targets(): readonly Target[] { return this.page ? [this.page, this.keyboard] : []; }
  private get panels(): Panel[] { const { glance: { wrist, news, talk, tags }, page } = this; return [...tags, news, talk, ...(page ? [page.panel, ...page.extra] : []), this.keyboard.panel, this.wheel.panel, wrist]; }

  /** The ring opens in front of a hand, with these in it. */
  fan(all: readonly Spoke[], arm: Arm, { head: h, gaze }: Rig) {
    const { panel } = this.wheel;
    if (arm.there) arm.way(v, true).multiplyScalar(RING).add(arm.tip); else v.set(0, -0.1, -RING).applyQuaternion(gaze).add(h);
    this.towards(panel, h);
    this.wheel.open(all);
  }
  /** Turns a panel at `v` to the eyes. */
  private towards(p: Panel, eyes: THREE.Vector3) { p.face(v.x, v.y, v.z, eyes, Math.atan2(eyes.y - v.y, Math.hypot(eyes.x - v.x, eyes.z - v.z))); }

  /** Everything becomes as large as somebody wants it. The keyboard has large letters anyway. */
  private fit() {
    const { size, settings: { large }, page } = this;
    if (large === size || page?.pulls) return;
    this.size = this.glance.size = large;
    for (const [p, wide] of this.usual) p.wide = wide * large;
    page?.grow(large);
  }
  /** Once a picture, before it is drawn. `now` in seconds, `head`: where that is in the world, `watch`: the arm that wears the display. */
  update(dt: number, now: number, head: THREE.Vector3, rig: Rig, watch: Arm) {
    const { page, keyboard, glance } = this;
    this.fit();
    if (page) {
      page.update(now * 1000);
      if (!page.open) this.stands = false; else this.stand(page, rig, head, dt);
    }
    keyboard.write(page?.writes ?? null);
    keyboard.update(now);
    glance.waits = !!page?.panel.shown;
    this.strap(watch, rig);
    if (glance.update(dt, now, head) && this.wheel.panel.shown) this.wheel.paint();
    if (!glance.waits) this.hang(rig, dt); else this.frame(page!); // where they belong depends on what is on them
  }
  /** A window stays where it has opened, so that one can look around and come closer. */
  private stand(page: Page, rig: Rig, head: THREE.Vector3, dt: number) {
    const { head: h, gaze } = rig, { yaw } = facing(gaze), { panel } = page;
    if (this.stands) {
      const off = Math.abs(angleDelta(yaw, Math.atan2(h.x - panel.at.x, h.z - panel.at.z)));
      this.away = off > LOST ? this.away + dt : 0;
      if (this.away < GONE) return;
    }
    this.stands = true; this.away = 0;
    const a = this.beside(yaw, rig, head), sin = Math.sin(a), cos = Math.cos(a), y = Math.max(0.9, h.y - PAGE.low);
    panel.face(h.x - sin * PAGE.far, y, h.z - cos * PAGE.far, h);
    page.stand(panel.at, panel.turn);
    this.keyboard.panel.face(h.x - sin * KEYS.far, y - KEYS.low + PAGE.low, h.z - cos * KEYS.far, h, KEYS.lean);
  }
  private hang({ head: h, gaze }: Rig, dt: number) {
    const now = facing(gaze), k = 1 - Math.exp(-dt * NEWS.ease), ease = (off: number, free: number) => Math.sign(off) * Math.max(0, Math.abs(off) - free) * k, { news, talk } = this.glance;
    if (Number.isNaN(this.yaw)) { this.yaw = now.yaw; this.pitch = 0; }
    this.yaw += ease(angleDelta(this.yaw, now.yaw), NEWS.side);
    this.pitch += ease(clamp(now.pitch, -0.7, 0.6) - this.pitch, NEWS.up);
    const flat = Math.cos(this.pitch) * NEWS.far;
    v.set(h.x - Math.sin(this.yaw) * flat, h.y + Math.sin(this.pitch) * NEWS.far, h.z - Math.cos(this.yaw) * flat);
    this.towards(news, h);
    v.copy(TALK).multiplyScalar(this.size).applyQuaternion(news.turn).add(news.at);
    this.towards(talk, h);
    this.rank(1);
  }
  /** While somebody plays, news and talk are read through whatever is in their hands: a shield held up would hide them. In front of a window it is the nearer one that is seen. */
  private rank(order: number) { for (const { mesh } of [this.glance.news, this.glance.talk]) { mesh.renderOrder = order; mesh.material.depthTest = order > 1; } }
  /** Which way a window opens for somebody who looks that way in the room. */
  private beside(yaw: number, { turn }: Rig, head: THREE.Vector3): number {
    const who = this.ui.windowKind === 'mirror' ? this.game.model?.spot : null;
    if (!who) return yaw;
    const there = Math.atan2(head.x - who.x, head.z - who.z) - turn, a = there + (angleDelta(there, yaw) < -BESIDE.past ? -BESIDE.by : BESIDE.by);
    return Math.abs(angleDelta(yaw, a)) > BESIDE.most ? yaw : a;
  }
  /** Whoever does something in a window reads above it what came of that, and below it what the others say. */
  private frame({ panel: { at, turn }, top, low }: Page) {
    const { news, talk, foot, deep } = this.glance, put = (p: Panel, y: number) => { p.turn.copy(turn); p.at.set(0, y, APART.near).applyQuaternion(turn).add(at); };
    put(news, Math.min(top + APART.gap, APART.most) + (foot - 0.5) * news.tall);
    put(talk, talk.tall / 2 - deep - Math.min(low + APART.gap, APART.most));
    this.rank(13);
  }
  /** They are looking at their wrist. */
  get reads() { const { wrist: { shown, alpha } } = this.glance; return shown && alpha > 0.5; }
  private strap(arm: Arm, { head }: Rig) {
    const { wrist: p } = this.glance;
    p.turn.copy(arm.fore).multiply(arm.left ? WATCH.left : WATCH.right);
    v.set(0, 0, 1).applyQuaternion(p.turn);
    p.at.set(0, WRIST.back + p.wide / 2, 0).applyQuaternion(arm.fore).addScaledVector(v, WRIST.out).add(arm.at);
    p.alpha = smoothstep(SEEN[0], SEEN[1], v.dot(w.subVectors(head, p.at).normalize()));
    p.shown = arm.there && p.alpha > 0;
  }

  /** Hands all pictures that have changed to the graphics chip. */
  load(r: THREE.WebGLRenderer) { for (const p of this.panels) p.load(r); }
  /** Puts it all where it belongs in the next picture. `head`: in the world. */
  place(rig: Rig, head: THREE.Vector3, heldAt: THREE.IUniform) { far.makeTranslation(-head.x, -head.y, -head.z); for (const p of this.panels) p.place(p.afield ? far : rig.near, heldAt); }
}
