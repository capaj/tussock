import * as THREE from 'three';
import { angleDelta, clamp, damp } from '../core/math.ts';
import { lightOn } from '../entity/body.ts';
import type { Controls } from '../game/controls.ts';
import type { Game } from '../game/game.ts';
import type { Governor } from '../game/governor.ts';
import { ASKS } from '../game/launch.ts';
import { rayBox, raycast, solids } from '../game/physics.ts';
import type { Input } from '../game/player.ts';
import type { Settings, VrAction } from '../game/settings.ts';
import { WARM } from '../game/waystones.ts';
import type { Names, Wearer } from '../game/wearer.ts';
import { WIRED, WORN, type Engine, type FrameInfo } from '../render/engine.ts';
import { Eyes } from '../render/eyes.ts';
import type { PartLight } from '../render/fur.ts';
import type { HandState } from '../render/hand.ts';
import type { Ui } from '../ui/ui.ts';
import type { VoiceChat } from '../voicechat/voicechat.ts';
import type { WorkerPool } from '../world/pool.ts';
import { Around } from './around.ts';
import { Display, multiviewExtension } from './display.ts';
import { Arm } from './hands.ts';
import { Pace } from './pace.ts';
import { Pulse } from './pulse.ts';
import { Rig, facing } from './rig.ts';
import { Swing } from './swing.ts';
import { Touches } from './touches.ts';
import { SIGNS, type Spoke } from './wheel.ts';

/** Pictures a second for a headset with the chip of a phone. It would like more, but there is a whole world to be drawn. */
const RATE = 72;
/** How far away the mark hangs while the hand points at nothing, and while it draws a bow, in metres. */
const NOTHING = 4.5, SHOT = 12;
/** For so many ms a hop on real feet counts as a held key: long enough for the game to notice. */
const HOP = 90;
/** If so many pictures in a row go wrong, that is the end. */
const ENOUGH = 60;
/** In so many directions the eyes look for the light on the walls around, and so many metres far. */
const WAYS = 8, AROUND = 4;
/** Whoever has been without controllers for so many seconds is told. */
const BARE = 4;
/** After so many pictures it has settled in. */
const SETTLED = 72;
/** Whoever walks about for so many seconds as low as somebody who sneaks may just have sat down. */
const SITS = 12;
/** What is new to everybody who puts it on for the first time. For those who play with the left hand the two controllers have changed places. */
export function hints(lefty: boolean, action: VrAction = 'buttons'): readonly string[] {
  const [main, other, ring, satchel] = lefty ? ['left', 'right', 'Y', 'B'] : ['right', 'left', 'B', 'Y'];
  return [`The ${other} stick walks, the ${main} one turns`, action === 'swings' ? `Swing your ${main} hand to hit. The ${other} trigger builds and uses` : `The ${main} trigger digs and strikes, the ${other} one builds and uses`, `Hold ${ring} for a ring of other things. ${satchel} opens your satchel`, `Look at the back of your ${other} wrist: it shows what you carry and how you are`];
}

/** What it needs from the rest of the program. */
export interface Lent {
  readonly engine: Engine; readonly game: Game; readonly ui: Ui; readonly controls: Controls; readonly settings: Settings; readonly governor: Governor; readonly voice: VoiceChat | null; readonly pool: WorkerPool;
  /** The page itself runs on the headset. */
  readonly here: boolean;
  /** Everything that happens in a picture, which begins at so many ms. */
  beat(at: number): void;
  /** The page has its window back, and has to fill it. */
  fit(): void;
  save(): void;
  /** Somebody has put it on, or taken it off. */
  changed(): void;
}

const v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion(), p = new THREE.Vector3(), a = new THREE.Quaternion(), light = {} as PartLight, there = {} as PartLight, NONE: readonly XRView[] = [];
const sum = (m: number, n: number) => m + n;
const vec = (o: THREE.Vector3, { x, y, z }: DOMPointReadOnly) => o.set(x, y, z), quat = (o: THREE.Quaternion, { x, y, z, w: r }: DOMPointReadOnly) => o.set(x, y, z, r);

/**
 * The game for somebody who wears a headset. As long as they do, the headset says when a picture is due, and the game asks here where their head and their hands are. Everything else
 * stays as it is: the same world, the same rules and the same windows, which hang in the air.
 */
export class Headset implements Wearer {
  readonly from = new THREE.Vector3();
  readonly way: [number, number, number] = [0, 0, -1];
  readonly head = new THREE.Vector3();
  readonly tip = new THREE.Vector3();
  private readonly o: Lent;
  private readonly rig = new Rig();
  private readonly left = new Arm(true);
  private readonly right = new Arm(false);
  private readonly fists = [new THREE.Vector3(), new THREE.Vector3()] as const;
  private readonly eyes: Eyes;
  private readonly around: Around;
  private readonly swing = new Swing();
  private readonly touches: Touches;
  private readonly pulse = new Pulse();
  private readonly pace: Pace;
  private session: XRSession | null = null;
  private space: XRReferenceSpace | null = null;
  private display: Display | null = null;
  /** What the headset wants to see in this picture. */
  private views: readonly XRView[] = NONE;
  private before = 0;
  private dt = 0;
  /** For how long they have been walking about so low, and whether they have been asked about it. */
  private sits = 0;
  private asked = false;
  /** For so many ms the last picture has kept the program busy. */
  private work = 0;
  /** It is being put on right now. */
  private enters = false;
  private warm = false;
  private readonly multiview: boolean;
  /** They stand somewhere else in the room now, or have told the headset that this is the middle. */
  private fresh = true;
  /** Which way the game thinks they look. */
  private yaw = 0;
  /** How the room was turned in the last picture. */
  private faced = 0;
  /** A menu of the headset lies over the game, and goes away again. */
  private brief = false;
  private jumps = 0;
  private hurt = 0;
  /** The light of lamps where the look ends, in each direction, and the one that was asked for last. */
  private readonly fires = new Float32Array(WAYS);
  private readonly glows = new Float32Array(WAYS);
  private toward = 0;
  private drawn = 0;
  private bare = 0;
  /** Which of the hints are still to come. */
  private hints = [0, 1, 2, 3];
  private hintAt = 0;
  private failed = 0;
  /** What this graphics chip cannot draw, and how it went the last time, or why it ended. */
  private bad = '';
  private went = '';

  constructor(o: Lent) {
    this.o = o;
    const { game, ui, controls, settings, voice, engine } = o;
    this.eyes = new Eyes(engine);
    // On Quest 3 this saves CPU work but can cost frame rate when the GPU is full.
    this.multiview = new URLSearchParams(location.search).get('multiview') === '1';
    this.around = new Around(game, ui, settings, voice);
    this.eyes.last.push(this.around.scene);
    this.eyes.gaze = () => this.gaze();
    this.pace = new Pace(o.here ? 1 : 0);
    this.touches = new Touches({ game, ui, controls, settings, rig: this.rig, wheel: this.around.wheel, arms: () => this.arms, targets: () => this.around.targets, fan: () => this.around.fan(this.spokes(), this.arms[0], this.rig), feel: (left, strength, ms) => this.feel(left, strength, ms) });
  }

  /** Both of them, for the menu: nobody who wears a headset gets to see the console of the browser. */
  get last(): string { return [this.bad, this.went].filter(Boolean).join('. '); }
  /** Somebody wears it, or is about to. The browser then thinks that nobody looks at the page. */
  get busy() { return this.enters || this.session !== null; }
  /** It says when a picture is due. */
  get on() { return this.session !== null; }

  // ------------------------------------------------------------ putting it on, taking it off

  /** Makes whatever takes long. `step` hears how far that is, 0..1. */
  async prepare(step: (share: number) => void = () => {}) {
    if (this.warm) return;
    await this.eyes.ready(step, this.multiview && !!multiviewExtension(this.o.engine.gl));
    this.warm = true;
    const bad = this.o.engine.renderer.info.programs?.filter((p) => (p as { diagnostics?: { runnable: boolean } }).diagnostics?.runnable === false).map((p) => p.name) ?? [];
    if (bad.length) this.bad = `This graphics chip cannot draw ${bad.join(', ')}`;
  }

  /** Browsers only allow this in the middle of a click. `offered`: the browser itself has a button for it, and somebody has pressed that. Returns why it did not work, if it did not. */
  async enter(offered?: XRSession): Promise<string | null> {
    if (this.busy) return null;
    this.enters = true;
    let session: XRSession | null = null;
    try {
      session = offered ?? await navigator.xr!.requestSession('immersive-vr', ASKS);
      await this.begin(session);
      return null;
    } catch (e) {
      console.error('headset:', e);
      void session?.end().catch(() => {});
      if (!this.session) this.rest();
      const { name, message } = e as Error, why = name === 'NotAllowedError' ? 'The browser was not allowed to start VR' : name === 'NotSupportedError' ? 'The browser does not find a headset. Is it awake?' : 'The headset did not start. Put it on and try again';
      this.went = `${why} (${message})`; // on the button, where it stays: nobody with a headset sees the console
      return why;
    } finally { this.enters = false; }
  }
  private async begin(session: XRSession) {
    const { engine, game, ui, voice, governor, here } = this.o;
    let gone = false;
    session.addEventListener('end', () => { gone = true; this.off(); });
    session.addEventListener('visibilitychange', () => this.covered());
    await engine.gl.makeXRCompatible();
    governor.resting = true;
    if (!engine.quality.worn) engine.setQuality(here || governor.tier === 'lowest' || governor.tier === 'low' ? WORN : WIRED);
    engine.dynamicScale = 1;
    await this.prepare();
    const space = await session.requestReferenceSpace('local-floor');
    if (gone) throw new Error('it was over before it began');
    space.addEventListener('reset', () => { this.fresh = true; });
    if (here && session.supportedFrameRates?.includes(RATE)) void session.updateTargetFrameRate(RATE).catch(() => {});
    this.display = new Display(engine.renderer, session, this.multiview && this.eyes.canMultiview);
    this.space = space; this.session = session;
    this.fresh = true; this.yaw = game.player.yaw; this.brief = false; this.bare = this.hurt = 0;
    game.wearer = this;
    engine.eyes = this.eyes;
    this.eyes.cut = true; this.eyes.shut.value = 1;
    this.give();
    ui.wear(this.around.glance);
    this.around.open();
    if (voice) { voice.worn = true; voice.change({}); }
    if (session.visibilityState === 'visible') this.first(); else { ui.pause(); this.brief = this.unseen = true; }
    this.shown = 0;
    this.hintAt = performance.now() + 1500;
    this.before = performance.now();
    session.requestAnimationFrame(this.frame);
    this.o.changed();
  }
  /** The picture is that of the page again. */
  private rest() { const { governor, here, fit } = this.o; governor.resting = here; governor.apply(); fit(); }
  /** They see the game, for the first time or again. Whoever has died meanwhile or lost the line keeps the menu that says so. */
  private goOn() { const { ui, game } = this.o; if (game.paused && ui.inWorld && !game.player.dead) ui.resume(); }
  private unseen = false;
  /** So many pictures they have really seen. The headset is still settling in during the first ones: it says that it is hidden, blurred and visible, one after the other. */
  private shown = 0;
  private first() { const { player } = this.o.game; this.unseen = false; this.goOn(); player.safe = Math.max(Math.min(player.safe, 100), 60); } // they have to find their feet first
  /** Back to the page. */
  async leave() { await this.session?.end().catch(() => {}); this.off(); }
  private off() {
    const { engine, game, ui, voice } = this.o, { eyes } = this;
    if (!this.session) return;
    this.session = this.space = null;
    this.views = NONE;
    const report = this.pace.told;
    this.went = report ? `${report}, ${this.display?.multiview ? 'multiview' : 'separate eyes'}` : '';
    this.touches.drop(); this.swing.reset();
    game.wearer = null;
    eyes.undress(); eyes.each.length = 0; eyes.target = null;
    engine.eyes = null;
    this.display?.dispose(); this.display = null;
    this.around.close();
    ui.wear(null);
    if (voice) { voice.worn = false; voice.change({}); }
    this.rest();
    engine.post.cut();
    if (ui.playing) ui.pause();
    this.o.changed();
  }
  /** Something of the headset lies over the game, or it lies on the table. */
  private covered() {
    const { ui } = this.o, seen = this.session?.visibilityState;
    if (!seen) return;
    if (seen === 'visible') { if (this.unseen) this.first(); else if (this.brief) this.goOn(); this.brief = false; this.before = performance.now(); return; }
    this.touches.drop(); this.swing.reset();
    this.brief = (seen === 'visible-blurred' || this.shown < SETTLED) && (this.brief || ui.playing);
    ui.pause();
    if (seen === 'hidden') { this.fresh = true; this.o.save(); }
  }

  // ------------------------------------------------------------ every picture

  private readonly frame = (at: number, f: XRFrame) => {
    const { session, space } = this;
    if (!session || !space) return;
    session.requestAnimationFrame(this.frame);
    try { this.picture(session, space, at, f); this.failed = 0; } catch (e) { this.stumble(e as Error); }
  };
  /** One picture that does not come about is over before anybody notices. But nobody should have to stand in the dark and wonder why. */
  private stumble(e: Error) {
    if (!this.failed++) console.error('headset:', e);
    if (this.failed < ENOUGH) return;
    this.failed = 0;
    void this.leave().then(() => { this.went = `It broke down: ${e.message}`; this.o.changed(); });
  }
  private picture(session: XRSession, space: XRReferenceSpace, at: number, f: XRFrame) {
    const start = performance.now(), { rig, o, work } = this, ms = at - this.before, dt = clamp(ms / 1000, 0, 0.1), pose = f.getViewerPose(space);
    this.before = at; this.dt = dt;
    this.views = pose?.views ?? NONE;
    if (!pose || this.fresh) this.swing.reset();
    if (pose) {
      if (rig.sense(vec(v, pose.transform.position), quat(q, pose.transform.orientation), at)) this.eyes.shut.value = 1; // they have got up from a chair
      // as long as the headset still asks where the walls are, nobody stands where they want to play
      if (this.fresh) { this.fresh = session.visibilityState !== 'visible'; rig.begin(); rig.face(this.yaw); this.around.again(); this.eyes.shut.value = 1; }
    }
    this.reach(f, space, dt);
    this.pulse.beat(at);
    o.beat(at);
    this.swing.finish(o.game);
    this.views = NONE;
    if (pose && session.visibilityState === 'visible') this.shown++;
    this.display?.end();
    if (this.display?.multiview && !this.eyes.canMultiview) this.display.fallback();
    if (session.visibilityState === 'visible' && this.pace.tick(ms, session.frameRate ?? 0, o.pool.pending > 24, work)) this.give();
    this.work = performance.now() - start;
  }
  /** What the headset can do is spent on this. */
  private give() { const { step } = this.pace; this.eyes.plenty = step.plenty; if (this.display) this.display.blunt = step.blunt; }

  /** Finds the hands. */
  private reach(f: XRFrame, space: XRReferenceSpace, dt: number) {
    for (const arm of [this.left, this.right]) {
      let s: XRInputSource | null = null;
      for (const i of this.session!.inputSources) if (i.gamepad && i.gripSpace && (i.handedness === (arm.left ? 'left' : 'right') || (i.handedness === 'none' && !arm.left))) s = i;
      const grip = s && f.getPose(s.gripSpace!, space), aim = s && f.getPose(s.targetRaySpace, space);
      arm.pad = s?.gamepad ?? null;
      if (grip && aim) arm.seen(vec(v, grip.transform.position), quat(q, grip.transform.orientation), vec(p, aim.transform.position), quat(a, aim.transform.orientation), dt); else arm.there = false;
    }
    if (this.left.there || this.right.there || this.session!.visibilityState !== 'visible') { this.bare = 0; return; }
    const was = this.bare;
    this.bare += dt;
    if (was < BARE && this.bare >= BARE) this.o.ui.say('Take the controllers into your hands');
  }

  /** The hand that digs, and the other one. */
  private get arms(): readonly [Arm, Arm] { return this.o.settings.lefty ? [this.left, this.right] : [this.right, this.left]; }

  /** Tells the renderer where the eyes are, and in which light. */
  private gaze() {
    const { rig, eyes, display, o: { engine: e, game } } = this, { cam: { pos } } = e, { views } = this;
    eyes.each.length = 0;
    if (!display || !views.length) return;
    display.begin(views, this.pace.step.fine);
    if (!display.each.length) return;
    eyes.multiview = display.multiview;
    q.multiplyQuaternions(rig.spin, rig.gaze);
    e.look.set(0, 0, -1).applyQuaternion(q); e.right.set(1, 0, 0).applyQuaternion(q); e.up.set(0, 1, 0).applyQuaternion(q);
    views.forEach(({ transform: t }, i) => {
      const eye = display.each[i]!, { sight: s } = eye;
      quat(q, t.orientation).premultiply(rig.spin);
      s.front.set(0, 0, -1).applyQuaternion(q); s.right.set(1, 0, 0).applyQuaternion(q); s.up.set(0, 1, 0).applyQuaternion(q);
      rig.out(vec(v, t.position), s.eye);
      eyes.each.push(eye);
    });
    eyes.target = display.target;
    lightOn(game.world, pos.x, pos.y, pos.z, light);
    this.regard(game, eyes.cut ? WAYS : 1);
    eyes.place.set(light.sky, this.fires.reduce(sum) / WAYS, this.glows.reduce(sum) / WAYS, (light.r * light.r * 0.2126 + light.g * light.g * 0.7152 + light.b * light.b * 0.0722) / 1.6);
  }

  /** The pupils follow what the eyes look at. For lamps that is the light on the walls around and not the one at the head: in the middle of a room it is dark, and still nobody is dazzled by a torch on its wall. */
  private regard({ world, get }: Game, ways: number) {
    const { pos: { x, y, z } } = this.o.engine.cam;
    while (ways--) {
      const i = this.toward = (this.toward + 1) % WAYS, a = ((i + 0.25) / WAYS) * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a), far = Math.max(0, (raycast(solids(get), x, y, z, dx, 0, dz, AROUND)?.t ?? AROUND) - 0.2);
      lightOn(world, x + dx * far, y, z + dz * far, there);
      this.fires[i] = there.warm; this.glows[i] = there.cool;
    }
  }

  // ------------------------------------------------------------ what the game asks

  /** For those who play with the left hand the two controllers change places. */
  get names(): Names { const { lefty } = this.o.settings, side = lefty ? 'left' : 'right'; return { aside: lefty ? 'X' : 'A', jump: lefty ? 'the X button' : 'the A button', sneak: `the ${side} stick`, strike: `The ${side} trigger` }; }

  sense(now: number) {
    const { ui, settings } = this.o, [main, other] = this.arms;
    if (ui.playing && !settings.vrAction) ui.chooseVrAction();
    this.touches.sense(now, main.pad, other.pad);
  }

  /** Boats and carts turn whoever sits in them, and whoever wakes up or comes through a gate looks where the game wants them to. */
  private turned() {
    const { player } = this.o.game, by = angleDelta(this.yaw, player.yaw);
    if (Math.abs(by) > 1e-7) this.rig.turnBy(by);
    this.yaw = player.yaw = this.rig.yaw;
  }

  /** `dt`, by the clock of the moment, is no good for turning: the world would move by uneven steps. What counts is the time between the pictures. */
  lead(i: Input, _dt: number, now: number) {
    const { rig, touches, o: { game, ui, settings } } = this, { player } = game, [, other] = this.arms;
    this.turned();
    touches.lead(i, this.dt, settings.points && other.there ? angleDelta(rig.yaw, facing(q.multiplyQuaternions(rig.spin, other.aim)).yaw) : 0);
    if (!rig.low) this.sits = 0; else if (ui.playing && (i.forward || i.strafe) && this.sits < SITS && (this.sits += this.dt) >= SITS && !this.asked) { this.asked = true; ui.say('Are you sitting now? Hold the Meta button to go on from there'); }
    if (rig.hopped && ui.playing && !player.flying && !player.ride && !player.seat) this.jumps = now + HOP;
    if (now < this.jumps) i.jump = true;
    const rests = game.asleep > 0 || player.dead || game.travelling || !game.settled;
    rig.follow(game.get, player.body, rests || !!player.ride || !!player.seat, i.sneak);
    this.yaw = player.yaw = rig.yaw; player.pitch = rig.pitch;
  }

  look(dt: number, now: number, x: number, y: number, z: number, eye: number) {
    const { rig, eyes, from, way, head, fists, o: { engine: { cam }, engine, game, settings } } = this, { use, player } = game, both = this.arms;
    this.turned();
    const { x: x0, z: z0 } = rig.origin, turned = this.faced !== rig.turn;
    this.faced = rig.turn;
    rig.settle(dt, x, y, z, eye, cam.pos);
    cam.yaw = rig.yaw; cam.pitch = rig.pitch; cam.roll = 0;
    if (cam.pos.distanceTo(head) > 24) eyes.cut = true;
    head.copy(cam.pos);
    // the hand that does something. A bow is aimed with the one that holds it
    const arm = both[use.left && use.drawing ? 1 : 0];
    if (arm.there) { rig.out(arm.tip, from); arm.way(v); } else { from.copy(head); v.set(0, 0, -1).applyQuaternion(rig.gaze); }
    v.applyQuaternion(rig.spin);
    way[0] = v.x; way[1] = v.y; way[2] = v.z;
    both.forEach((b, i) => { if (b.there) rig.out(b.at, fists[i]!); else fists[i]!.copy(head).y -= 0.6; });
    eyes.shut.value = damp(eyes.shut.value, 0, 9, dt);
    // whoever is carried along, or turned, without moving their feet
    const carried = settings.blinkers && dt > 0 && (turned ? Math.abs(this.touches.spins) > 0.3 : Math.hypot(rig.origin.x - x0, rig.origin.z - z0) / dt > 0.8);
    eyes.narrow.value = damp(eyes.narrow.value, carried ? 1 : 0, carried ? 7 : 4, dt);
    this.pulses(player.hurtTime, dt);
    this.hint();
    this.around.update(dt, now, head, rig, both[1]);
    this.around.load(engine.renderer);
  }
  /** What the hands feel besides what they do. */
  private pulses(hurt: number, dt: number) {
    const { use } = this.o.game;
    if (hurt > this.hurt) for (const left of [false, true]) this.feel(left, 0.7, 120);
    this.hurt = hurt;
    // a bow trembles the more the further it is drawn
    this.drawn = use.drawing ? this.drawn + dt : 0;
    if (this.drawn > 0.12) { this.drawn = 0.001; const k = Math.min(1, use.drawing / 20); for (const left of [false, true]) this.feel(left, 0.06 + 0.3 * k * k, 16); }
  }
  private hint() {
    const { ui, settings } = this.o, now = performance.now();
    if (!settings.vrAction || !this.hints.length || now < this.hintAt || !ui.playing) return;
    this.hintAt = now + 4600;
    ui.say(hints(settings.lefty, settings.vrAction)[this.hints.shift()!]!);
  }

  fist(left: boolean) { return this.fists[left ? 1 : 0]; }

  draw(f: FrameInfo, hands: readonly HandState[]) {
    const { rig, eyes: { heldAt }, around, tip, o: { engine: { boxes, fur }, game, ui } } = this, { use: { cast }, player } = game, bare = player.dead || game.asleep > 0 || !ui.playing; // nothing in a hand is in the way of a window, or of what is on the wrist
    const physical = this.o.settings.vrAction === 'swings', [main] = this.arms;
    this.arms.forEach((arm, i) => {
      const { flame, end } = arm;
      arm.wear(game.look);
      arm.draw(hands[i]!, rig.near, boxes, fur, bare || (i === 1 && around.reads), cast.out && cast.left === (i === 1), f.now, physical && i === 0);
      if (flame.w > 0) game.fx.brand[i]!.set(flame.x + f.eye.x, flame.y + f.eye.y, flame.z + f.eye.z, flame.w);
      if (cast.left === (i === 1)) tip.addVectors(end, f.eye);
    });
    if (!physical || bare || !main.there || !this.views.length || around.wheel.panel.shown || game.travelling || !game.settled || game.use.petting || (game.use.busy && !game.use.left)) this.swing.reset();
    else if (this.swing.begin(game, rig, main, f.now)) f.contact = this.swing;
    this.point(f.eye, heldAt);
    around.place(rig, f.eye, heldAt);
  }
  /** Shows what the hands are pointed at: in the world, or on a window. */
  private point(eye: THREE.Vector3, heldAt: THREE.IUniform) {
    const { from, way, rig, touches, around: { marks, wheel }, o: { game: { use: u }, ui } } = this, [main] = this.arms, { hit, mob } = u;
    marks.hide();
    if (ui.playing) {
      if (!main.there || wheel.panel.shown) return;
      const b = mob ? ('m' in mob ? mob.m : mob.body) : null, r = b ? b.w / 2 : 0, at = hit ? hit.t : b ? rayBox(from.x, from.y, from.z, ...way, b.x - r, b.y, b.z - r, b.x + r, b.y + b.h, b.z + r) : Infinity, far = u.drawing ? SHOT : Number.isFinite(at) ? at : mob ? 2 : NOTHING;
      marks.aim(v.set(...way).multiplyScalar(far).add(from).sub(eye), hit || mob || u.drawing ? 1 : 0.35, u.calling ? u.calling / WARM : u.busy ? 1 : u.ready, heldAt);
      return;
    }
    for (const i of [0, 1] as const) {
      const arm = this.arms[i], on = touches.on(i);
      if (!on && (i || !arm.there || touches.on(1))) continue; // as long as neither of them points at anything one sees at least which way the first one does
      v.copy(arm.tip).applyMatrix4(rig.near);
      if (on) w.copy(touches.spots[i]); else arm.way(w, true).add(arm.tip);
      marks.point(i, v, w.applyMatrix4(rig.near), on ? touches.presses(i) : null, heldAt);
    }
  }

  feel(left: boolean, strength: number, ms: number) { this.arms[left ? 1 : 0].feel(strength, ms); }

  // ------------------------------------------------------------ the ring

  /** Whatever has no button of its own. */
  private spokes(): Spoke[] {
    const { game, ui, voice } = this.o, { link, player: { inv, creative }, use: { hit } } = game, all: Spoke[] = [{ name: 'Menu', glyph: SIGNS.menu, act: () => ui.pause() }], held = inv.main;
    if (link) all.push({ name: 'Who is here', glyph: SIGNS.people, act: () => ui.list(true) });
    if (link || creative) all.push({ name: link ? 'Write to everybody' : 'Ask for other weather', glyph: SIGNS.write, act: () => ui.speak() });
    if (voice && !voice.no) all.push(voice.on ? { name: voice.muted ? 'Let the others hear you' : 'Mute yourself', glyph: voice.muted ? SIGNS.talk : SIGNS.mute, act: () => voice.mute() } : { name: 'Voice chat', glyph: SIGNS.talk, act: () => ui.parley() });
    all.push(
      { name: 'Turn around', glyph: SIGNS.around, act: () => this.rig.turnBy(Math.PI) },
      { name: 'Pick what you point at', glyph: SIGNS.pick, off: !hit, act: () => game.use.pick(hit) }, // the one from when the ring opened: to get here the hand has to lean away from it
      { name: 'Drop all of them', glyph: SIGNS.heap, off: !held || held.n < 2, act: () => game.letGo(true) },
      { name: 'Drop one', ...(held ? { item: held.key } : { glyph: SIGNS.drop }), off: !held, act: () => game.letGo(false) },
    );
    return all;
  }
}
