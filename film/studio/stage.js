// The film camera inside the page: steps the game picture by picture, puts the camera where a shot wants it, gathers several
// moments into one exposure and hands the finished pictures to the machine outside. Shots are in scenes/*.js.
import * as B from '/src/world/blocks.ts';
import { G } from '/src/render/globals.ts';
import { Rng } from '/src/core/math.ts';
import { AVATARS } from '/src/entity/look.ts';
import { Arm } from '/src/headset/hands.ts';
import { VIEW_PROJ } from '/src/render/boxes.ts';
import { Figure } from '/src/entity/figure.ts';
import { carry } from '/src/entity/grip.ts';
import { lightOn } from '/src/entity/body.ts';
import { travel } from '/src/game/physics.ts';
import { perchOf } from '/src/entity/rides.ts';
import { Around } from '/src/headset/around.ts';
import { Rig } from '/src/headset/rig.ts';

const film = window.film, t = window.__t, { game, engine, world, pool, controls, governor, audio } = t, { clock, real } = film, p = game.player;
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, k) => a + (b - a) * k, smooth = (a, b, v) => { const k = clamp((v - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

// ------------------------------------------------------------ nobody else touches anything

controls.sense = () => {};
controls.poll = () => {};
governor.resting = true;
document.getElementById('ui').style.display = 'none';
p.safe = Infinity;

/** What is heard, and when: the sound is made afterwards from this list. */
const heard = [];
let start = 0, nested = false;
for (const a of new Set([game.audio, game.sound, audio])) for (const what of ['play', 'step', 'hoof', 'dig', 'shatter', 'place', 'voice']) {
  const was = a[what].bind(a);
  a[what] = (...args) => {
    if (film.rolling && !nested) { const c = engine.cam; heard.push([+(film.now * 1000).toFixed(2), what, args.map((v) => (typeof v === 'number' ? +v.toFixed(3) : v)), [+c.pos.x.toFixed(2), +c.pos.y.toFixed(2), +c.pos.z.toFixed(2), +c.yaw.toFixed(3)]]); }
    const n = nested;
    nested = true;
    try { return was(...args); } finally { nested = n; }
  };
}

/** Places that have a light of their own for a while: where a block has just gone, the world takes its time. */
const lightsUp = new Map(), litBefore = world.lightAt.bind(world);
world.lightAt = (x, y, z) => lightsUp.get(`${x},${y},${z}`) ?? litBefore(x, y, z);
film.lit = (x, y, z, sky = 15, warm = 6, cool = 0) => { lightsUp.set(`${x},${y},${z}`, { sky, block: Math.max(warm, cool), warm, cool }); };

// ------------------------------------------------------------ fire

const fires = [];
/** A ball of fire, made of the flames of the game, that lights up what is around it: so many metres wide after a moment. */
film.fireball = (x, y, z, size = 4, { life = 0.75, light = 5, n = 26, glow = 0.9 } = {}) => {
  const r = game.rng, parts = Array.from({ length: n }, () => { const a = r.next() * TAU, e = Math.asin(r.range(-0.35, 1)), k = 0.35 + 0.65 * Math.sqrt(r.next()); return { dx: Math.cos(a) * Math.cos(e) * k, dy: Math.sin(e) * k, dz: Math.sin(a) * Math.cos(e) * k, wait: r.next() * 0.18, wide: r.range(0.32, 0.6), seed: r.next() }; });
  fires.push({ x, y, z, size, life, parts, glow, from: null });
  const { bursts } = game.fx;
  if (light) bursts.flares.push({ x, y: y + size * 0.4, z, at: bursts.clock, long: 16, hue: [1, 0.5, 0.17], power: light, flash: true });
};
game.fx.more.push((f) => {
  for (const o of fires) {
    o.from ??= f.now;
    const t = (f.now - o.from) / o.life;
    if (t > 1.2) { o.gone = true; continue; }
    for (const q of o.parts) {
      const k = (t - q.wait) / (1 - q.wait);
      if (k <= 0 || k >= 1) continue;
      const out = o.size * 0.5 * (1 - (1 - k) ** 3), w = o.size * q.wide * Math.sin(Math.min(1, k * 2.4 + 0.12) * Math.PI * 0.5) * (1 - k * 0.45);
      game.fx.flame(f, o.x + q.dx * out, o.y + q.dy * out - w * 0.45 + k * k * o.size * 0.35, o.z + q.dz * out, w, q.seed, (1 - k) ** 0.8);
    }
    if (t < 0.5) game.fx.halo(f, o.x, o.y + o.size * 0.2, o.z, o.size * (1.1 + t), [1, 0.42, 0.12], o.glow * (1 - t * 2));
  }
  for (let i = fires.length - 1; i >= 0; i--) if (fires[i].gone) fires.splice(i, 1);
});

// ------------------------------------------------------------ the camera

/** What a shot sets: { pos: [x, y, z], at: [x, y, z] or yaw/pitch, roll, fov }. null = through the eyes of the player. */
film.cam = null; film.now = 0;
const viewed = game.view.bind(game);
game.view = (dt, now) => {
  const c = film.cam;
  game.angle = c && c.figure !== false && !film.nobody ? 1 : 0;
  viewed(dt, now);
  move(dt, now);
  if (!c) { if (film.lens) engine.cam.fov = film.lens; return; }
  const { cam, lamp } = engine;
  cam.pos.set(...c.pos);
  if (c.at) { const dx = c.at[0] - c.pos[0], dy = c.at[1] - c.pos[1], dz = c.at[2] - c.pos[2]; cam.yaw = Math.atan2(-dx, -dz); cam.pitch = Math.atan2(dy, Math.hypot(dx, dz)); } else { cam.yaw = c.yaw; cam.pitch = c.pitch; }
  if (c.dyaw) cam.yaw += c.dyaw;
  if (c.dpitch) cam.pitch += c.dpitch;
  cam.pitch = clamp(cam.pitch, -1.5707, 1.5707);
  cam.roll = c.roll ?? 0; cam.fov = c.fov ?? 60; cam.shift = 0;
  G.uTorchAt.value.set(lamp.x, lamp.y, lamp.z).sub(cam.pos);
  G.uBare.value = c.bare ?? 0;
  const x = Math.floor(c.pos[0]), y = Math.floor(c.pos[1]), z = Math.floor(c.pos[2]), under = B.WET[world.get(x, y, z) & 255] === 1 && B.WET[world.get(x, y + 1, z) & 255] === 1;
  G.uSubmerged.value = under ? 1 : 0;
  if (under) { let top = y; while (top < y + 60 && B.WET[world.get(x, top + 1, z) & 255]) top++; G.uWaterTop.value = Math.max(top + 0.88, c.pos[1] + 0.05); }
  if (c.cave !== undefined) G.uCave.value = c.cave;
};

// ------------------------------------------------------------ the hands of somebody with a headset on

const arms = [new Arm(false), new Arm(true)], V3 = engine.cam.pos.constructor, Quat = arms[0].turn.constructor, M4 = game.figure.wanderer.bones[0].constructor, UP = new V3(0, 1, 0), SIDE = new V3(1, 0, 0), DEEP = new V3(0, 0, 1);
/** Where they are is told from the eyes: x to the right, y up, -z ahead, in metres; which way the arm points; and how far a handle in the fist leans up from that. */
class Hands {
  names = { jump: '', sneak: '', strike: '' }; from = new V3(); way = [0, 0, -1]; head = new V3(); tip = new V3(); fists = [new V3(), new V3()]; near = new M4(); at = new V3(); aim = new Quat(); turn = new Quat(); q = new Quat();
  sense() {} lead() {} feel() {}
  look(dt, now, x, y, z, eye) {
    const { cam } = engine, e = film.eye ?? {};
    cam.pos.set(x + (e.x ?? 0), y + eye + (e.y ?? 0), z + (e.z ?? 0)); cam.yaw = p.yaw + (e.dyaw ?? 0); cam.pitch = clamp(p.pitch + (e.dpitch ?? 0), -1.57, 1.57); cam.roll = e.roll ?? 0;
    this.head.copy(cam.pos); this.from.copy(cam.pos); this.way = p.look();
    const cp = Math.cos(cam.pitch), F = [-Math.sin(cam.yaw) * cp, Math.sin(cam.pitch), -Math.cos(cam.yaw) * cp], R = [Math.cos(cam.yaw), 0, -Math.sin(cam.yaw)], U = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]];
    if (around) this.room(x, y, z);
    arms.forEach((a, i) => {
      let h = film.hands?.[i];
      if (!h) { a.there = false; this.fists[i].copy(cam.pos); this.fists[i].y -= 0.6; return; }
      this.at.set(h.x, h.y, h.z);
      if (around && !i && film.aimAt) { const d = this.spot(film.aimAt, this.head2).sub(rig.head).applyQuaternion(this.back).sub(this.at).normalize(); h = { ...h, yaw: Math.atan2(-d.x, -d.z), pitch: Math.asin(d.y) }; }
      this.aim.setFromAxisAngle(UP, h.yaw ?? 0).multiply(this.q.setFromAxisAngle(SIDE, h.pitch ?? 0)).multiply(this.q.setFromAxisAngle(DEEP, h.roll ?? 0));
      this.turn.copy(this.aim).multiply(this.q.setFromAxisAngle(SIDE, h.tilt ?? 0.95));
      if (around) { this.at.applyQuaternion(rig.gaze).add(rig.head); this.aim.premultiply(rig.gaze); this.turn.premultiply(rig.gaze); }
      a.seen(this.at, this.turn, this.at, this.aim, dt);
      a.struck(now);
      this.fists[i].set(...cam.pos.toArray().map((c, k) => c + R[k] * h.x + U[k] * h.y - F[k] * h.z));
    });
    if (around) { around.update(dt, now, this.head, rig, arms[1]); if (film.window) { const { page } = around, { head: h } = rig, w = film.window; page.panel.face(h0.x - Math.sin(w.yaw) * w.far, h0.y - w.low, h0.z - Math.cos(w.yaw) * w.far, h0); page.stand(page.panel.at, page.panel.turn); } around.load(engine.renderer); }
  }
  back = new Quat(); head2 = new V3(); from3 = new V3();
  /** The room in which somebody with a headset stands: its floor is under their feet, and it is turned as they stood when the windows were made. */
  room(x, y, z) {
    const { cam } = engine, inv = this.q;
    rig.turn = base; rig.spin.setFromAxisAngle(UP, base);
    this.aim.setFromAxisAngle(UP, cam.yaw).multiply(this.turn.setFromAxisAngle(SIDE, cam.pitch)).multiply(this.turn.setFromAxisAngle(DEEP, -cam.roll));
    inv.copy(rig.spin).invert(); rig.gaze.copy(inv).multiply(this.aim); this.back.copy(rig.gaze).invert();
    rig.head.copy(cam.pos).sub(this.from3.set(x, y, z)).applyQuaternion(inv); h0 ??= rig.head.clone();
    rig.near.makeRotationY(base).multiply(new M4().makeTranslation(-rig.head.x, -rig.head.y, -rig.head.z));
    this.near.makeRotationFromQuaternion(this.back).multiply(new M4().makeTranslation(-rig.head.x, -rig.head.y, -rig.head.z));
  }
  /** Where a place on the open window is in the room: told in pixels of the page. */
  spot([x, y], to) { const { panel } = around.page, k = panel.wide / 1400; return to.set((x - 700) * k, (430 - y) * k, 0).applyQuaternion(panel.turn).add(panel.at); }
  fist(left) { return this.fists[left ? 1 : 0]; }
  draw(f, hands) {
    const t = 1 / Math.tan((engine.cam.fov * Math.PI) / 360);
    VIEW_PROJ.value.set(t / (engine.outW / engine.outH), t);
    const F = G.uRayF.value, R = G.uRayR.value.clone().normalize(), U = G.uRayU.value.clone().normalize();
    arms.forEach((a, i) => {
      a.wear(game.look);
      a.draw(hands[i], this.near, engine.boxes, engine.fur, film.hands?.[i]?.bare ?? false, false, f.now);
      const { flame: l } = a;
      if (l.w > 0) game.fx.brand[i].set(f.eye.x + R.x * l.x + U.x * l.y - F.x * l.z, f.eye.y + R.y * l.x + U.y * l.y - F.y * l.z, f.eye.z + R.z * l.x + U.z * l.y - F.z * l.z, l.w);
    });
    if (around) {
      around.marks.hide();
      if (film.aimAt && around.page?.panel.shown) around.marks.point(0, this.from3.copy(arms[0].tip).applyMatrix4(rig.near), this.spot(film.aimAt, this.head2).applyMatrix4(rig.near), !!film.pressed, heldAt);
      around.place(rig, f.eye, heldAt);
    }
  }
}
/** Both hands: [right, left], each { x, y, z, yaw, pitch, roll, tilt } or null. Set by a shot in every picture, together with `film.eye`, what the head does. */
film.hands = null;
const worn = new Hands(), heldAt = { value: new V3() };
let around = null, rig = null, base = 0, h0 = null;
/** The windows and the display on the wrist, as the game itself hangs them up around whoever wears a headset. `film.window` { yaw, far, low } puts an open one somewhere, and `film.aimAt` [x, y] is where on it the right hand points, in pixels of the page. */
film.windows = async () => {
  document.getElementById('ui').style.display = '';
  await document.fonts.ready;
  base = p.yaw; rig = new Rig(); around = film.around = new Around(game, t.ui, t.settings, null);
  t.ui.wear(around.glance); around.open();
  film.over = () => { const { renderer: r } = engine, was = r.autoClear; r.autoClear = false; r.setRenderTarget(null); r.setViewport(0, 0, engine.outW, engine.outH); heldAt.value.copy(G.uCam.value); const vp = G.uViewProj.value, shaky = vp.clone(); vp.copy(G.uClearViewProj.value); r.render(around.scene, engine.camera); vp.copy(shaky); r.autoClear = was; };
};
film.window = film.aimAt = null; film.pressed = false;
/** The middle of a slot of the open window: which kind, and which of them. */
film.cell = (role, i) => { const { x, y, width, height } = t.ui.window.cells.filter((c) => c.role === role)[i].el.getBoundingClientRect(); return [x + width / 2, y + height / 2]; };
/** A finger on the trigger, for a moment. */
film.click = (which = 'left') => { const { page } = around; page.point({ x: film.aimAt[0] * 1.25, y: film.aimAt[1] * 1.25 }, 0); page.press(which, true, false, 0); film.pressed = true; film.when(film.now + 0.07, () => { page.press(which, false, false, 0); film.pressed = false; }); };
film.headset = (on = true) => { game.wearer = on ? worn : null; };
const EASE = { lin: (k) => k, io: (k) => k * k * (3 - 2 * k), in: (k) => k * k * k, out: (k) => 1 - (1 - k) ** 3, snap: (k) => k ** 5, back: (k) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2 };
/** Between poses: [{ t, x, y, z, ..., ease }, ...], where `ease` is how it gets to that pose. */
film.pose = (keys, s) => {
  if (s <= keys[0].t) return keys[0];
  const last = keys.at(-1);
  if (s >= last.t) return last;
  let i = 0;
  while (keys[i + 1].t < s) i++;
  const a = keys[i], b = keys[i + 1], k = EASE[b.ease ?? 'io']((s - a.t) / (b.t - a.t)), o = {};
  for (const n of ['x', 'y', 'z', 'yaw', 'pitch', 'roll', 'tilt', 'bare', 'fov']) { const va = a[n] ?? (n === 'tilt' ? 0.95 : 0), vb = b[n] ?? (n === 'tilt' ? 0.95 : 0); o[n] = n === 'bare' ? va : lerp(va, vb, k); }
  return o;
};

// ------------------------------------------------------------ friends

/** Others who play along. They do what a shot tells them: where they are, where they look, what they hold. */
const friends = [];
film.friend = (who, x, y, z, more = {}) => { const o = { figure: new Figure(typeof who === 'string' ? AVATARS.find((a) => a.name === who).look : who), x, y, z, lx: x, ly: y, lz: z, yaw: 0, pitch: 0, walked: 0, pace: 0, swing: 0, draw: -1, greet: 0, gear: [null, null, null, null], item: null, aside: null, grounded: true, gliding: false, boosting: false, light: { sky: 1, warm: 0, cool: 0, r: 0, g: 0, b: 0 }, ...more }; friends.push(o); return o; };
const gathered = engine.fur.collect;
engine.fur.collect = (f) => { gathered(f); for (const o of friends) { lightOn(world, o.x, o.y + 1, o.z, o.light); o.figure.wanderer.draw(engine.fur, o.gear, o.light, o.hurt ?? 0, false); } };
engine.boxes.collect.push(() => { for (const o of friends) carry(o.figure.wanderer, engine.boxes, engine.fur, o.light, false); });
const move = (dt, now) => { for (const o of friends) {
  const on = o.rides, perch = on ? perchOf(on, game.acc, now) : null;
  if (on) { const b = on.body, k = game.acc, [up, fore] = on.spec.back, a = on.yawPrev + Math.atan2(Math.sin(on.yaw - on.yawPrev), Math.cos(on.yaw - on.yawPrev)) * k; o.x = b.px + (b.x - b.px) * k + Math.sin(a) * fore; o.y = b.py + (b.y - b.py) * k + up - 0.75 - (on.saddled ? 0 : 0.07); o.z = b.pz + (b.z - b.pz) * k + Math.cos(a) * fore; o.yaw = a - Math.PI + (o.turned ?? 0); }
  const k = dt > 0 ? 1 / (dt * 20) : 0, dx = (o.x - o.lx) * k, dz = (o.z - o.lz) * k, vy = (o.y - o.ly) * k, far = Math.hypot(o.x - o.lx, o.z - o.lz);
  o.walked += far; o.pace += ((o.grounded ? Math.min(1, Math.hypot(dx, dz) / 0.22) : 0) - o.pace) * Math.min(1, dt * 10); o.lx = o.x; o.ly = o.y; o.lz = o.z;
  o.figure.update(dt, now, { x: o.x, y: o.y, z: o.z, dx, dz, vy, yaw: o.yaw, pitch: o.pitch, walked: o.walked, pace: o.pace, eye: o.eye ?? 1.62, swimming: false, sitting: !!on || (o.sitting ?? false), astride: !!on, perch, row: 0, flying: false, climbing: false, grounded: o.grounded, swing: o.swing, draw: o.draw, eat: -1, item: o.item, aside: o.aside, dead: false, fall: 0, greet: o.greet, gliding: o.gliding, boosting: o.boosting, pets: false });
} };

// ------------------------------------------------------------ one exposure out of several moments

const VERT = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const GATHER = `#version 300 es
precision highp float; uniform sampler2D src; uniform vec2 size, ratio; uniform float share; out vec4 o;
float mitchell(float x) { x = abs(x); return x < 1.0 ? (7.0 * x * x * x - 12.0 * x * x + 5.333333) / 6.0 : x < 2.0 ? (-2.333333 * x * x * x + 12.0 * x * x - 20.0 * x + 10.666667) / 6.0 : 0.0; }
vec3 linear(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
void main() {
  if (ratio.x < 1.01) { o = vec4(linear(texelFetch(src, ivec2(gl_FragCoord.xy), 0).rgb) * share, 1.0); return; }
  vec2 at = gl_FragCoord.xy * ratio - 0.5; ivec2 lo = ivec2(ceil(at - 2.0 * ratio)), hi = ivec2(floor(at + 2.0 * ratio)), top = ivec2(size) - 1; vec3 sum = vec3(0.0); float all = 0.0;
  for (int y = lo.y; y <= hi.y; y++) { float wy = mitchell((float(y) - at.y) / ratio.y); for (int x = lo.x; x <= hi.x; x++) { float w = wy * mitchell((float(x) - at.x) / ratio.x); sum += w * linear(texelFetch(src, clamp(ivec2(x, y), ivec2(0), top), 0).rgb); all += w; } }
  o = vec4(max(sum / all, 0.0) * share, 1.0);
}`;
const DEVELOP = `#version 300 es
precision highp float; uniform sampler2D src; uniform float seed; out vec4 o;
float hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
void main() { vec3 c = texelFetch(src, ivec2(gl_FragCoord.xy), 0).rgb; c = mix(c * 12.92, 1.055 * pow(max(c, 1e-6), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  vec3 n = vec3(hash(vec3(gl_FragCoord.xy, seed)) + hash(vec3(gl_FragCoord.yx, seed + 7.0)), hash(vec3(gl_FragCoord.xy, seed + 3.0)) + hash(vec3(gl_FragCoord.yx, seed + 11.0)), hash(vec3(gl_FragCoord.xy, seed + 5.0)) + hash(vec3(gl_FragCoord.yx, seed + 13.0))) - 1.0;
  o = vec4(clamp(c + n / 255.0, 0.0, 1.0), 1.0); }`;
class Exposure {
  constructor(gl, W, H, w, h) {
    Object.assign(this, { gl, W, H, w, h, n: 0, k: 0 });
    gl.getExtension('EXT_color_buffer_float');
    const tex = (f, a, b) => { const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.texStorage2D(gl.TEXTURE_2D, 1, f, a, b); for (const [q, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, q, v); return x; };
    const fbo = (x) => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, x, 0); const s = gl.checkFramebufferStatus(gl.FRAMEBUFFER); if (s !== gl.FRAMEBUFFER_COMPLETE) throw new Error(`framebuffer ${s}`); return f; };
    const prog = (src) => { const g = gl.createProgram(); for (const [k, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, src]]) { const x = gl.createShader(k); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(g, x); } gl.linkProgram(g); return g; };
    this.src = tex(gl.RGB8, W, H); this.sum = tex(gl.RGBA16F, w, h); this.sumF = fbo(this.sum); this.out = tex(gl.RGBA8, w, h); this.outF = fbo(this.out);
    this.gather = prog(GATHER); this.develop = prog(DEVELOP); this.vao = gl.createVertexArray();
    engine.renderer.resetState();
  }
  base() { const { gl } = this; for (const c of [gl.DEPTH_TEST, gl.CULL_FACE, gl.SCISSOR_TEST, gl.STENCIL_TEST, gl.BLEND]) gl.disable(c); gl.colorMask(true, true, true, true); gl.viewport(0, 0, this.w, this.h); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null); gl.activeTexture(gl.TEXTURE0); gl.bindSampler(0, null); }
  add(share) {
    const { gl } = this;
    this.base();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, this.src);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, this.W, this.H);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sumF);
    if (!this.n++) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
    gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(this.gather);
    const u = (n) => gl.getUniformLocation(this.gather, n);
    gl.uniform1i(u('src'), 0); gl.uniform2f(u('size'), this.W, this.H); gl.uniform2f(u('ratio'), this.W / this.w, this.H / this.h); gl.uniform1f(u('share'), share);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    const one = new Float32Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, one); // waits for the card, so that never more than one picture is on its way
    engine.renderer.resetState();
  }
  take(into) {
    const { gl } = this;
    this.base(); this.n = 0;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.outF); gl.bindTexture(gl.TEXTURE_2D, this.sum);
    gl.useProgram(this.develop); gl.uniform1i(gl.getUniformLocation(this.develop, 'src'), 0); gl.uniform1f(gl.getUniformLocation(this.develop, 'seed'), (this.k++ % 97) * 1.7);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.pixelStorei(gl.PACK_ALIGNMENT, 4);
    gl.readPixels(0, 0, this.w, this.h, gl.RGBA, gl.UNSIGNED_BYTE, into);
    engine.renderer.resetState();
  }
}

// ------------------------------------------------------------ time

const breathe = () => new Promise((ok) => { const { port1, port2 } = new MessageChannel(); port1.onmessage = () => { port1.close(); ok(); }; port2.postMessage(0); });
const nap = (ms) => new Promise((ok) => setTimeout(ok, ms));
const run = (ms) => { clock.t += ms; const q = clock.queue; clock.queue = []; for (const f of q) f(clock.t); };
const calm = () => engine.view.missing === 0 && pool.pending === 0 && engine.view.arrivals === 0 && engine.view.active.length > 4;
/** Lets the land come in, without any time passing in the world. `draw`: with pictures in between, which also gives furs and the like the time to be made. */
async function settle(ms = 25000, still = 3, draw = true) {
  const from = real.now();
  let ok = 0, n = 0;
  while (real.now() - from < ms) {
    if (calm()) { if (++ok >= still) return n; } else ok = 0;
    if (draw) run(0); else { pool.pump(24); engine.view.update(engine.cam.pos, clock.t / 1000, 1e6); }
    n++;
    await (calm() ? breathe() : nap(2));
  }
  console.warn(`not settled after ${ms} ms: ${engine.view.missing} missing, ${pool.pending} jobs, ${engine.view.arrivals} arrivals`);
  return -1;
}
const ticks = (n) => { for (let i = 0; i < n; i++) run(50); };

// ------------------------------------------------------------ what shots are made with

const cues = [];
let due = null;
const id = (name) => { const v = B[name]; if (v === undefined) throw new Error(`no block ${name}`); return v; };
Object.assign(film, {
  B, G, Rng, AVATARS, game, engine, world, pool, player: p, t, heard, TAU, clamp, lerp, smooth, settle, ticks, run, calm, nap,
  /** Puts a block there: by its name, and the state it is in. */
  put: (x, y, z, what, state = 0) => world.set(x, y, z, typeof what === 'string' ? B.voxel(id(what), state) : what),
  box: (x0, y0, z0, x1, y1, z1, what, state = 0) => { const v = typeof what === 'string' ? B.voxel(id(what), state) : what; for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) world.set(x, y, z, v); },
  top: (x, z, trees = false) => world.topSolid(Math.floor(x), Math.floor(z), trees),
  mob: (kind, x, y, z, { yaw = 0, coat, young = false, seed = 0.37, foe = null, stays = false } = {}) => { const m = game.mobs.add(kind, x, y, z, young, coat, seed); if (!m) throw new Error(`no ${kind}`); m.yaw = yaw; if ('yawPrev' in m) m.yawPrev = yaw; if (foe) m.foe = foe; if (stays) m.wit.stays = true; return m; },
  hold: (key, off = null, n = 1) => { p.inv.selected = 0; p.inv.slots[0] = key && { key, n }; p.inv.off = off && { key: off, n: 1 }; },
  wear: (...keys) => keys.forEach((k, i) => { p.inv.armor[i] = k && { key: k, n: 1 }; }),
  stand: (x, y, z, yaw = 0, pitch = 0) => { p.body.put(x, y, z); p.yaw = yaw; p.pitch = pitch; p.body.vx = p.body.vy = p.body.vz = 0; },
  /** Something happens at that second of the shot. */
  when: (s, what) => { if (!due) { cues.push([s, what]); return; } let i = 0; while (i < due.length && due[i][0] <= s) i++; due.splice(i, 0, [s, what]); },
  /** One blow of a pick against a side of a block, 0..1 of the way through it. */
  peck: (x, y, z, [nx, ny, nz], share, bits = 12) => { const v = world.get(x, y, z); game.fx.crack(x, y, z, share); game.fx.peck(x + 0.5 + nx * 0.51, y + 0.5 + ny * 0.51, z + 0.5 + nz * 0.51, nx, ny, nz, v, bits); game.audio.dig(B.dugAs(v).sound, x + 0.5, y + 0.5, z + 0.5); },
  smash: (x, y, z, drops = true) => { game.fx.crack(0, 0, 0, 0); game.breakBlock(x, y, z, { drops }); },
  yawTo: (x0, z0, x1, z1) => Math.atan2(-(x1 - x0), -(z1 - z0)),
  /** A smooth way through places: [[time, x, y, z], ...]. */
  along: (keys, s) => {
    if (s <= keys[0][0]) return keys[0].slice(1);
    const last = keys.at(-1);
    if (s >= last[0]) return last.slice(1);
    let i = 0;
    while (keys[i + 1][0] < s) i++;
    const a = keys[i], b = keys[i + 1], z = keys[i - 1] ?? null, c = keys[i + 2] ?? null, h = b[0] - a[0], k = (s - a[0]) / h, k2 = k * k, k3 = k2 * k;
    return a.slice(1).map((_, j) => { const n = j + 1, m0 = z ? (b[n] - z[n]) / (b[0] - z[0]) : (b[n] - a[n]) / h, m1 = c ? (c[n] - a[n]) / (c[0] - a[0]) : (b[n] - a[n]) / h; return (2 * k3 - 3 * k2 + 1) * a[n] + (k3 - 2 * k2 + k) * h * m0 + (-2 * k3 + 3 * k2) * b[n] + (k3 - k2) * h * m1; });
  },
  /** Somebody who does exactly what the shot says. The player's own body is somewhere else then, see `away`. */
  hero: (x, y, z, more = {}) => film.friend('Rowan', x, y, z, { gear: [null, 'iron_coat', 'iron_leggings', 'iron_boots'], item: 'aurorite_blade', ...more }),
  /** The player's body is put away, and nothing is held in front of the camera. */
  away: (x, y, z) => { game.ui.bare = true; film.nobody = true; p.mode = 'creative'; p.flying = true; p.body.put(x, y, z); p.body.vx = p.body.vy = p.body.vz = 0; p.inv.slots.fill(null); p.inv.off = null; p.inv.armor.fill(null); },
  /** Place, direction and turn on a way through places at a moment: { at, dir, yaw, pitch, speed, bend }. */
  course: (keys, s) => { const e = 0.02, a = film.along(keys, s - e), b = film.along(keys, s + e), c = film.along(keys, s), d = b.map((v, i) => (v - a[i]) / (2 * e)), l = Math.hypot(d[0], d[1], d[2]) || 1, d2 = film.along(keys, s + 0.25).map((v, i) => (v - film.along(keys, s + 0.21)[i]) / 0.04), yaw = Math.atan2(-d[0], -d[2]); let bend = Math.atan2(-d2[0], -d2[2]) - yaw; bend = Math.atan2(Math.sin(bend), Math.cos(bend)); return { at: c, dir: [d[0] / l, d[1] / l, d[2] / l], yaw, pitch: Math.asin(d[1] / l), speed: l, bend }; },
  /** A creature goes where the shot says: `way(s)` gives { at: [x, y, z], yaw, ground } for a second of the shot (yaw like that of people; null = leave it). Legs, wings and blows stay its own. */
  steer: (m, way) => {
    if (!way) return m;
    const b = m.body, go = () => {
      if (m.loose || m.dead) return false;
      const w = way(film.now + 0.05, m), [x, y, z] = w.at;
      b.px = b.x; b.py = b.y; b.pz = b.z; b.x = x; b.y = y; b.z = z; b.vx = x - b.px; b.vy = y - b.py; b.vz = z - b.pz; b.fallen = b.landed = b.wet = b.hot = 0; b.onGround = w.ground ?? !m.spec.flies;
      if (w.yaw !== undefined && w.yaw !== null) m.yaw += Math.atan2(Math.sin(w.yaw + Math.PI - m.yaw), Math.cos(w.yaw + Math.PI - m.yaw));
      return true;
    };
    if (m.wit) m.wit.move = go; else m.roam = go;
    return m;
  },
  /** Somebody is struck from [x, z], and flies: so hard, and so high. */
  blow: (m, from, push = 0.6, { harm = 200, up = 0, still = false } = {}) => {
    m.loose = true; m.hurtTime = 0;
    m.hurt(harm, p, from, push);
    if (up) m.body.vy = up;
    const was = m.tick.bind(m); // a dead one falls to the ground instead of hanging in the air
    m.tick = () => { was(); if (m.dead && m.gone >= 6 && !m.spec.dying) travel(game.get, m.body, { wx: 0, wz: 0, speed: 0.1, air: 0.02, jump: false, sneak: false, step: 0.6 }); };
    if (!still) { const b = m.body; game.audio.play(harm > 10 ? 'smack' : 'hit', b.x, b.y + b.h * 0.6, b.z, 0.9); game.fx.sparkle(b.x, b.y + b.h * 0.65, b.z, 10, [2.4, 1.9, 1.2]); }
  },
  /** Whole blocks fly through the air from a place. */
  debris: (x, y, z, n, kinds, { out = 0.5, up = 0.7, way = [0, 0, 0] } = {}) => { for (let i = 0; i < n; i++) { const r = game.rng, a = r.next() * TAU, k = out * (0.35 + r.next()), w = kinds[i % kinds.length]; game.things.fall(x + r.range(-1.5, 1.5) - 0.5, y + r.range(0, 1.5), z + r.range(-1.5, 1.5) - 0.5, typeof w === 'string' ? B.voxel(id(w)) : w); const m = game.things.falling.at(-1).m; m.vx = Math.sin(a) * k + way[0]; m.vz = Math.cos(a) * k + way[2]; m.vy = up * (0.5 + r.next() * 0.8) + way[1]; } },
  /** The unrest of a camera in somebody's hands. */
  hand: (s, amount = 1, pace = 1) => { const w = (a, b, c) => Math.sin(s * pace * a + b) * 0.6 + Math.sin(s * pace * a * 2.31 + c) * 0.4; return { dyaw: w(1.7, 0.3, 2.1) * 0.006 * amount, dpitch: w(1.4, 1.9, 0.4) * 0.005 * amount, roll: w(1.1, 4.2, 1.3) * 0.006 * amount }; },
});

/** Plays a shot. `want`: which pictures are to be kept (null = all). Every picture is an exposure of `sub` moments over `open` of its time. */
film.shoot = async (name, { w, h, W, H, sub = 1, open = 0.5, want = null, post, seed = 1 }) => {
  const shot = (await import(`${post}/scenes/${name}.js?${Date.now()}`)).default, fps = 60, lead = shot.still ? 0 : shot.lead ?? 12, frames = shot.frames + lead, gl = engine.renderer.getContext(), world = (s) => (shot.time && s > 0 ? shot.time(s) : s) * 1000;
  if (engine.outW !== W || engine.outH !== H) engine.resize(W, H);
  clock.t = real.now(); clock.on = true;
  await nap(60); // whatever is still on its way by the clock of the browser
  film.reseed(seed); game.rng = new Rng(seed * 7919 + 1);
  game.input = { forward: 0, strafe: 0, jump: false, sneak: false, sprint: false };
  run(0);
  const facts = await shot.setup?.(film) ?? {};
  engine.post.cut();
  await settle();
  if (shot.warm) for (let i = 0; i < shot.warm; i++) { film.now = (i - shot.warm - lead) / fps; shot.frame?.(film, film.now, i - shot.warm - lead, 0); run(1000 / fps); if (!calm()) await settle(4000, 1, false); }
  engine.post.cut();
  for (let i = 0; i < 40; i++) run(0);
  const ex = new Exposure(gl, W, H, w, h), px = new Uint8Array(w * h * 4), keep = want && new Set(want), sent = [], took = real.now(), marks = [], spent = { game: 0, gather: 0, read: 0, send: 0, land: 0 }, timed = (what, f) => { const a = real.now(), r = f(); spent[what] += real.now() - a; return r; };
  film.rolling = true; heard.length = 0; start = clock.t - world(-lead / fps);
  due = [...cues].sort((a, b) => a[0] - b[0]);
  film.mark = (what) => marks.push([+(film.now * 1000).toFixed(1), what]);
  for (let i = 0; i < frames; i++) {
    if (shot.still) { shot.frame(film, i / fps, i, 0); film.now = i / fps; run(0); await settle(20000); for (let k = 0; k < 24; k++) run(0); } // every picture is another place
    const kept = !keep || keep.has(i), n = kept ? sub : 1;
    for (let k = 0; k < n; k++) { // the shutter is open around the time of the picture
      const s = (i - lead + (n > 1 ? ((k + 0.5) / n) * open : 0)) / fps;
      film.now = s;
      while (due.length && due[0][0] <= s + 1e-6) due.shift()[1](s);
      shot.frame?.(film, s, i - lead, k);
      timed('game', () => { run(Math.max(0, start + world(s) - clock.t)); film.over?.(); });
      if (kept) timed('gather', () => ex.add(1 / n));
    }
    if (kept) {
      timed('read', () => ex.take(px));
      const a = real.now(); while (sent.length >= 3) await sent.shift(); spent.send += real.now() - a;
      if (i % 16 === 15) window.gc?.(); // or the pictures that have been sent stay in the browser until it runs out of room
      sent.push(fetch(`${post}/frame?i=${i}`, { method: 'POST', body: new Blob([px]) }).then((r) => { if (!r.ok) throw new Error(`frame ${i} refused`); }));
    }
    const b = real.now(); if (!calm()) await settle(4000, 1, false); else if (i % 8 === 7) await breathe(); spent.land += real.now() - b;
  }
  film.rolling = false; due = null;
  await Promise.all(sent);
  await shot.done?.(film);
  for (const k in spent) spent[k] = Math.round(spent[k]);
  return { name, frames, lead, spent, ms: Math.round(real.now() - took), marks, heard: heard.slice(), facts, gpu: engine.gpuName, inner: `${engine.deferred.w}x${engine.deferred.h}`, out: `${engine.outW}x${engine.outH}` };
};
film.up = true;
