import * as THREE from 'three';
import { SKY_LOOKUP, SKY_VIEW } from './atmosphere.ts';
import { shade, WEATHERING } from './deferred.ts';
import { CRACKED, CRACKS } from './effects.ts';
import type { Engine } from './engine.ts';
import { Pass, shader, target } from './gfx.ts';
import { BRDF, COMMON, DIVE, HEAD, WEATHERED } from './glsl.ts';
import { MARKS } from './fur.ts';
import { G, LAMPS } from './globals.ts';
import { COAT_FS, COAT_IN, COAT_LIGHT, COAT_LIT, COAT_METER } from './leanfur.ts';
import { AWAY, GROUND_FS, GROUND_IN, GROUND_LIGHT, GROUND_METER, ODDITY } from './leanground.ts';
import { Multiview } from './multiview.ts';
import { AGX } from './post.ts';
import { Rehearsal, acts } from './rehearsal.ts';
import { CLOUD_SHADOW } from './shadows.ts';
import { sight, type Sight } from './sight.ts';
import { LAND, SURFACE } from './terrain.ts';
import { LEAN_WATER } from './water.ts';

/** The picture for one eye, and where it begins in the common one, from the lower left corner. */
export interface Eye { sight: Sight; x: number; y: number }

// ------------------------------------------------------------------ shaders
//
// For the window the world is drawn into several pictures that are put together and smoothed over time, see engine.ts. That does not do for a headset: two
// pictures as large as a big screen, 72 times a second, by a chip as small as that of a phone. Such chips draw a picture tile by tile, and are quick as long
// as nobody wants to read what they have just drawn. So here every surface is lit in the moment it is drawn, by the same rules, and is done.
// Each material gets a twin for that, whose shader is made from its own.

/** Replaces a piece of a shader. If it is not there any more, somebody has changed the shader and has to look here as well. */
function swap(source: string, from: string, to: string): string {
  if (!source.includes(from)) throw new Error(`The headset does not find in a shader: ${from.slice(0, 90)}`);
  return source.replaceAll(from, to);
}

/** Names of its own, because some shaders know uRayF and the others already and some do not. */
const EYE = /* glsl */ `
uniform vec3 uEyeF, uEyeR, uEyeU; // straight ahead, half the picture to the right, half the picture up
uniform vec2 uEyeAt;              // where in the common picture that of this eye begins
vec3 gN = vec3(0.0, 1.0, 0.0); float gRough = 1.0, gThere = 1.0; int gCls = 0; // the surface, and how much of it there is
`;

/** Light, from none to a lot, on the way from 0 to 1. The steps are finest in the dark. */
const STEPS = 32, EVEN = 'c = sqrt(c / (c + 0.18));', BACK = 'c *= c; c = 0.18 * c / max(1.0 - c, 1e-4);';
/** What post.ts does to a whole picture in the end, once for all colours there are. To look the result up takes a chip like that a third of the time. */
const GRADE_FS = AGX + /* glsl */ `
out vec4 o; uniform float uZ; void main() { vec3 c = vec3(floor(gl_FragCoord.xy), uZ) / ${STEPS - 1}.0; ${BACK}
  c = agx(c); c = mix(c, c * vec3(1.03, 1.0, 0.955), 0.8); o = vec4(sat(mix(c, c * mix(vec3(0.94, 0.985, 1.07), vec3(1.0), smoothstep(0.0, 0.42, luma(c))), 0.7)), 1.0); }`;
/** The same for a single point. `meter`: how wide the pupils are. */
const shownBy = (meter: string, half = '') => /* glsl */ `
uniform sampler2D uEyeMeter; uniform sampler3D uEyeGrade; uniform float uEyeGain, uEyeNight, uEyeCave;
${half}vec3 graded(${half}vec3 c) {
  if (uEyeNight > 0.0) c = mix(c, dot(c, vec3(0.05, 0.62, 0.33)) * vec3(0.62, 0.96, 1.60), uEyeNight * (1.0 - uEyeCave) * 0.45 * smoothstep(0.16, 0.01, luma(c)));
  c = max(c, 0.0) * ${meter}; ${EVEN} return textureLod(uEyeGrade, c * ${(1 - 1 / STEPS).toFixed(5)} + ${(0.5 / STEPS).toFixed(6)}, 0.0).rgb; }
// in the dark one can tell the few steps of a screen apart; a little unevenness hides them
${half}vec3 shown(${half}vec3 c) { return graded(c) + (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 200.0; }
// what light adds to a surface that is there already and neither bright nor dark
vec3 glowing(vec3 c) { vec3 b = vec3(0.05 / max(${meter}, 1e-3)); return graded(b + c) - graded(b); }
`;
const SHOWN = shownBy('texelFetch(uEyeMeter, ivec2(0), 0).r * uEyeGain');

/** One filtered comparison does all four depth tests. Remap the fraction within a texel to keep the smooth shadow edges. */
const SHADE = /* glsl */ `
uniform highp sampler2DShadow uShadow; uniform mat4 uShadowMat[4]; uniform vec4 uShadowInfo[4]; uniform float uShadowTexel;
#ifdef GRASS
in vec3 vGrassRest;
#endif
float shadowAt(vec3 p, vec3 n, vec2 rnd, float soft, out float fade) {
#ifdef GRASS
  // Let the shadow move with the sun and its caster, independently of the wind and the eye-facing ribbon.
  p = vGrassRest;
  n = vec3(0.0, 1.0, 0.0);
#endif
  fade = 1.0; int c = -1; vec3 q = vec3(0.0); float lean = 1.2 + 2.2 * (1.0 - sat(dot(n, uLightDir)));
  for (int i = 0; i < 4; i++) {
    float tx = uShadowInfo[i].y; vec4 s = uShadowMat[i] * vec4(p + n * tx * lean + uLightDir * tx * 0.6, 1.0); q = s.xyz * 0.5 + 0.5;
    float m = max(abs(s.x), abs(s.y)); if (m < 0.95 && q.z < 1.0 && q.z > 0.0) { c = i; if (i == 3) fade = smoothstep(0.95, 0.8, m); break; }
  }
  if (c < 0) { fade = 0.0; return 1.0; }
  // The cascade test above leaves 2.5% clear around each tile, more than the filter needs.
  vec2 uv = vec2(c & 1, c >> 1) * 0.5 + q.xy * 0.5, f = fract(uv / uShadowTexel - 0.5);
  uv += (smoothstep(0.0, 1.0, f) - f) * uShadowTexel;
  return textureLod(uShadow, vec3(uv, q.z - uShadowInfo[c].y * 0.7 / uShadowInfo[c].x), 0.0);
}
` + CLOUD_SHADOW;

const LIGHTS = /* glsl */ `uniform vec4 uTorch; uniform vec3 uTorchAt; uniform float uOwl; uniform int uLamps; uniform vec4 uLampAt[${LAMPS}]; uniform vec3 uLampHue[${LAMPS}];`;

/** Perspective interpolation of the unnormalised eye ray gives the surface position relative to the eye.
 * Using clip x, y and w also works for held objects, whose clip z is compressed to bring them to the front. */
const haze = (vs: string) => vs.slice(0, vs.lastIndexOf('}')) + /* glsl */ `
  { vWay = uEyeF * gl_Position.w + uEyeR * gl_Position.x + uEyeU * gl_Position.y;
    float far = max(length(vWay), 1e-3); vThrough = airTransmittance(vWay + uCam, vWay / far, far); vHaze = airLight(vWay / far) * (1.0 - vThrough); } }`;
/** Lights the surface that the shader before it has described. */
const LIT = 'in vec3 vWay, vThrough, vHaze;' + SKY_LOOKUP + BRDF + SHADE + DIVE + WEATHERED + LIGHTS + WEATHERING + SHOWN + /* glsl */ `
void main() {
  surface();
  vec3 P = vWay; float dist = max(length(P), 1e-5); vec3 dir = P / dist, V = -dir; vec4 A = oAlbedo; vec3 N = gN; float rough = gRough; int cls = gCls; ` + shade({ forward: true, ao: '1.0', contact: '', first: 'oLight', clouds: 'rough > 0.45 ? skyLight(vec3(R.x, max(R.y, 0.02), R.z)) : ', sparks: '', shown: 'vec4(shown(col), gThere)', air: 'col = col * vThrough + vHaze;' }) + /* glsl */ `  o = vec4(shown(col), gThere);
}`;

/** For a coat whose chip has to work out every layer, see leanfur.ts. */
const THIN = HEAD + COMMON + MARKS + COAT_IN + shownBy(COAT_METER, 'mediump ') + COAT_FS;
const thinly = (vs: string) => { const s = swap(swap(vs, COMMON, COMMON + SKY_LOOKUP + BRDF + CLOUD_SHADOW + DIVE + WEATHERED + LIGHTS + 'uniform vec3 uEyeF, uEyeR, uEyeU;\n'), 'void main() {', COAT_LIGHT + 'void main() {'); return s.slice(0, s.lastIndexOf('}')) + COAT_LIT + '}'; };

/** The same for the land, see leanground.ts. */
const GROUND = HEAD + COMMON + DIVE + WEATHERED + LIGHTS + LAND + GROUND_IN + shownBy(GROUND_METER, 'mediump ') + GROUND_FS, MAIN = 'void main() {', PLACED = 'gl_Position = uViewProj * w;';
const plainly = (vs: string) => { const s = swap(swap(swap(vs, COMMON, COMMON + SKY_LOOKUP + BRDF + CLOUD_SHADOW + DIVE + WEATHERED + LIGHTS + 'uniform vec3 uEyeF, uEyeR, uEyeU;\n' + LAND), MAIN, ODDITY + GROUND_LIGHT + MAIN), PLACED, `${PLACED} if (odd(w.xyz)) ${AWAY}`); return s.slice(0, s.lastIndexOf('}')) + 'lighten(w.xyz); }'; };
/** Of the shader that knows everything about it, one that draws only what the lean one leaves out. */
const leftover = (vs: string) => swap(swap(swap(vs, COMMON, COMMON + LAND), MAIN, ODDITY + MAIN), PLACED, `${PLACED} if (!odd(w.xyz)) ${AWAY}`);
/**
 * A weak chip pays for everything that a shader can do, whether it does or not. So the land has several of them there: for fair weather, for rain and snow, for whoever looks at it from
 * below the water, and for what is left over.
 */
type Outfit = 'FAIR' | 'WET' | 'DIVE' | 'REST';
const OUTFITS: readonly Outfit[] = ['FAIR', 'WET', 'DIVE', 'REST'];

/** A blade is only a few pixels wide. Light its vertices with the same foliage rules,
 * including the shadow at the resting root, then grade the interpolated light. */
const BLADE_LIGHT = SKY_LOOKUP + BRDF + swap(SHADE, 'in vec3 vGrassRest;', '') + DIVE + WEATHERED + LIGHTS + WEATHERING + /* glsl */ `
uniform vec3 uEyeF, uEyeR, uEyeU;
out vec4 vLit;
void lightBlade() {
  vec3 P = uEyeF * gl_Position.w + uEyeR * gl_Position.x + uEyeU * gl_Position.y;
  float dist = max(length(P), 1e-5); vec3 dir = P / dist, V = -dir, N = vN;
  vec4 A = vec4(sat(vCol.rgb), sat(vAmb.x * vCol.a)); float rough = 0.55; int cls = C_FOLIAGE;
  vec4 o;
` + shade({ forward: true, ao: '1.0', contact: '', first: 'indirect(N, vAmb.x, vBounce, vAmb.y, vAmb.z) * vCol.rgb * vCol.a', clouds: 'rough > 0.45 ? skyLight(vec3(R.x, max(R.y, 0.02), R.z)) : ', sparks: '', shown: 'vec4(col, 1.0)', air: '{ vec3 tr = airTransmittance(P + uCam, dir, dist); col = col * tr + airLight(dir) * (1.0 - tr); }' }) + `
  vLit = vec4(col, 1.0);
}`;
const BLADE_FS = HEAD + COMMON + SHOWN + `in vec4 vLit; out vec4 o; void main() { o = vec4(shown(vLit.rgb), 1.0); }`;

const TARGETS = 'layout(location = 0) out vec4 oAlbedo; layout(location = 1) out vec4 oNormal; layout(location = 2) out vec3 oLight; layout(location = 3) out float oPart;';
const PACK = /vec4 packNR\(vec3 n, float rough, int cls\) \{[^]*?\n\}/;
const DEPTH_THERE = 'texelFetch(uSceneDepth, ivec2(gl_FragCoord.xy), 0).r';

/** For every shader: it draws into a part of a picture, and there is no noise that changes from one picture to the next. */
const alike = (source: string) => swap(swap(source, HEAD, HEAD + EYE), 'fract(b + float(uFrame & 63) * vec4(0.61803398875, 0.7548776662, 0.5698402910, 0.8191725134))', 'b').replaceAll('gl_FragCoord.xy', '(gl_FragCoord.xy - uEyeAt)');

/** Of a shader that describes a surface for the G-buffer, one that lights it. */
function lit(fs: string) {
  // The colour goes straight to the lighting calculation. No need to encode it for an eight-bit G-buffer.
  const linear = swap(fs, 'oAlbedo = vec4(sqrt(sat(', 'oAlbedo = vec4((sat(');
  return swap(swap(alike(linear).replace(PACK, 'vec4 packNR(vec3 n, float rough, int cls) { gN = n; gRough = rough; gCls = cls; return vec4(0.0); }'), TARGETS, 'layout(location = 0) out vec4 o; vec4 oAlbedo, oNormal; vec3 oLight; float oPart;'), 'void main() {', 'void surface() {') + LIT;
}

/** Of one that draws blocks, one that shows the cracks in them as well. Only the surface itself knows where it is: a fence, a door and a waystone are all smaller than their block. */
const cracked = (fs: string) => swap(fs, 'void main() {\n  surface();', 'void whole() {\n  surface();') + 'uniform vec4 uAt;' + CRACKS + /* glsl */ `void main() {
  whole(); if (uAt.w <= 0.01 || IS_VIEW(gCls) || gCls == C_FOLIAGE) return;
  vec3 l = uCam + vWay - uAt.xyz, n = gN; if (any(lessThan(l, vec3(-0.012))) || any(greaterThan(l, vec3(1.012)))) return;
  ` + swap(CRACKED, 'o = vec4(vec3(1.0 - 0.9 * line + rim * 0.22), 1.0);', 'o.rgb *= 1.0 - 0.9 * line + rim * 0.22;');
const BLOCKS: ReadonlySet<string> = new Set(['terrain', 'loose boxes']);
/** The land, near and far. */
const GROUNDS: ReadonlySet<string> = new Set(['terrain', 'distant terrain']);
/** What does not always cover the whole of a point, see gThere. */
const SOFT: ReadonlySet<string> = new Set(['creature boxes', 'fur shells', 'held fur']);

/** Jelly. In the window a part of its points is left out, and many pictures put together make that look clear. Here every point has four samples, and only some of them are left out. */
const CLEAR = 'vClear * (1.0 - pow(1.0 - abs(dot(normalize(vTo), normalize(vN))), 2.0))', jelly = (fs: string) => swap(fs, `if (vClear > 0.0 && blueNoise(ivec2(gl_FragCoord.xy)).a < ${CLEAR}) discard;`, `if (vClear > 0.0) gThere = 1.0 - ${CLEAR};`);

/**
 * Two things about the sprites. The flame of a torch in the hand is as close as the hand, see CLOSE. And the shine around a light, which fades in the window where it meets a
 * wall, would end there in a straight line: it is brought closer, but by less than half a block, so that it does not come through to the other side.
 */
const NEARER = /* glsl */ `vZ = gl_Position.w;
  if ((int(a2.x + 0.5) & 32) != 0) gl_Position.z = 0.05 * (gl_Position.z + vZ) - vZ;
  else if (kind == 6) { float q = max(vZ - min(a0.w, 0.45), uNF.x * 1.01); gl_Position.z = (2.0 * (1.0 / q - uNF.z) / (uNF.w - uNF.z) - 1.0) * vZ; }`;

/** Of a shader that draws over the lit picture, one that finds out by the depth of what it draws whether that is hidden. `end` makes a colour for the screen out of light in o. */
const over = (fs: string, end: string) => swap(alike(swap(fs, DEPTH_THERE, '1.0')), 'void main() {', 'void picture() {') + SHOWN + `void main() { picture(); ${end} }`;

/**
 * For whatever is at hand: a place, told in the directions of the world but from the middle between the eyes, in the picture. It takes up the foremost twentieth of the depth. So
 * a hand never vanishes in a wall, a window that is open never stands behind a bush, and between hand and window it is still the nearer one that is seen.
 */
export const CLOSE = /* glsl */ `uniform vec3 uHeldAt; vec4 close(vec3 c) { vec4 p = uViewProj * vec4(c + uHeldAt, 1.0); p.z = 0.05 * (p.z + p.w) - p.w; return p; }`;
/** What is held is placed in front of the head for the window. Here it is in a hand, somewhere in the world. */
const inHand = (vs: string) => vs.includes('vec4 projectView(vec3 c)')
  ? swap(swap(vs, 'vec4 projectView(vec3 c) { return vec4(c.xy * uViewProjScale - uJitter * c.z, 0.1 * c.z - 0.045, -c.z); }', CLOSE + ' vec4 projectView(vec3 c) { return close(c); }'), 'vec3 viewToWorld(vec3 d) { return normalize(uRayR) * d.x + normalize(uRayU) * d.y - uRayF * d.z; }', 'vec3 viewToWorld(vec3 d) { return d; }')
  : vs;

const ALL_OVER_VS = /* glsl */ `void main() { gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 1.0, 1.0); }`;
const RAY = /* glsl */ `vec2 at = (gl_FragCoord.xy - uEyeAt) / uRes * 2.0 - 1.0; vec3 dir = normalize(uEyeF + uEyeR * at.x + uEyeU * at.y);`;

/** The sky, behind everything else. */
const DOME_FS = EYE + SKY_LOOKUP + SKY_VIEW + DIVE + SHOWN + /* glsl */ `
out vec4 o; void main() { ${RAY} o = vec4(shown(uSubmerged > 0.5 && dir.y < 0.0 ? seaLight(dir) : skyView(dir, true)), 1.0); }`;

/** What happens to the whole view, and how much of the picture is left. Pain, the dark between two places, and the blinkers that some like while they are being moved without moving. */
const VEIL_FS = EYE + /* glsl */ `
out vec4 o; uniform vec3 uFront; uniform float uFade, uHurt, uNarrow, uShut; uniform vec2 uDaze;
void main() { ${RAY} float c = acos(clamp(dot(dir, uFront), -1.0, 1.0)), h = smoothstep(0.35, 0.85, c) * uHurt, z = smoothstep(0.9 - 0.7 * uDaze.x, 1.3 - 0.5 * uDaze.x, c) * uDaze.x * 0.8, v = 1.0 - (1.0 - h) * (1.0 - z), dark = max(max(1.0 - uFade, uShut), smoothstep(0.0, 0.16, c - mix(1.4, 0.45, uNarrow)) * smoothstep(0.0, 0.1, uNarrow)); o = vec4((vec3(0.45, 0.02, 0.01) * h * (1.0 - z) + vec3(0.33, 0.12, 0.55) * z) * (1.0 - dark), (1.0 - v) * (1.0 - dark)); }`;

/**
 * How bright things are around here, and so how wide the pupils: post.ts measures it in the picture. Here it is reckoned from the light that falls on this place. That is
 * cheaper, and calmer as well: a room should not grow darker because somebody turns their head towards the window. The shares are those that come closest to what post.ts
 * found in a dozen places from morning till night.
 */
const METER_FS = SKY_LOOKUP + SKY_VIEW + SHADE + DIVE + /* glsl */ `
out vec4 o; uniform sampler2D uPrev; uniform vec4 uPlace; uniform float uDt, uReset, uCave;
void main() {
  float sun = luma(uLightColor) * max(uLightDir.y, 0.05) / PI, lit = 0.0, sky = 0.0, f;
  for (int i = 0; i < 24; i++) { float a = float(i) * 2.39996; vec3 d = vec3(cos(a), 0.0, sin(a)); lit += shadowAt(uCam + d * (1.0 + 0.375 * float(i)) - vec3(0.0, 0.8, 0.0), vec3(0.0, 1.0, 0.0), vec2(0.0), 1.0, f) / 24.0; sky += luma(skyView(normalize(d + vec3(0.0, 0.12, 0.0)), false)) / 24.0; }
  vec3 lamps = indirect(vec3(0.0, 1.0, 0.0), 0.0, vec3(0.0), uPlace.y, uPlace.z); float open = smoothstep(0.5, 0.8, uPlace.x + 0.3 * smoothstep(0.2, 0.6, lit) * smoothstep(0.35, 0.5, uPlace.x)); // under a single tree one still looks out into the sun
  float avg = (0.062 * sun * lit + 0.135 * sky) * open + 0.145 * luma(skyLight(vec3(0.0, 1.0, 0.0))) * sq(uPlace.x) + 0.143 * sun * uPlace.w + 0.134 * luma(lamps) + 0.0013; if (uSubmerged > 0.5) avg = 1.1 * luma(seaLight(vec3(1.0, 0.0, 0.0)));
  float e = clamp(0.205 / pow(clamp(avg, 0.0025, 14.0), 0.72), 0.085, mix(mix(1.6, 2.6, uNight), 2.2, uCave)), p = texelFetch(uPrev, ivec2(0), 0).r; o = vec4(uReset > 0.5 || !(p > 0.0) ? e : mix(p, e, 1.0 - exp(-uDt * (e < p ? 2.6 : 1.1))), avg, 0.0, 1.0); }`;

// ------------------------------------------------------------------ drawing

const tri = new THREE.BufferGeometry();
tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
const alone = (geo: THREE.BufferGeometry, mat: THREE.Material) => { const s = new THREE.Scene(), m = new THREE.Mesh(geo, mat); m.frustumCulled = m.matrixAutoUpdate = s.matrixWorldAutoUpdate = false; s.add(m); return s; };
const OVER = { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
const v = new THREE.Vector3(), lights = new THREE.Vector3();
/** Lets everybody else do something. A page that nobody looks at gets no pictures, and its clocks run slowly, but messages arrive. */
const breath = () => new Promise<void>((ok) => { if (document.hidden) { const { port1, port2 } = new MessageChannel(); port1.onmessage = () => { port1.close(); ok(); }; port2.postMessage(0); } else requestAnimationFrame(() => ok()); });

/** Draws the world for both eyes of somebody who wears a headset, straight into the picture of the headset. */
export class Eyes {
  private readonly engine: Engine;
  /** One for each eye. Whoever knows where they are sets them, see `gaze`. */
  readonly each: Eye[] = [];
  /** Called when a picture is due. engine.cam has the middle between the eyes, and engine.look, right and up have to say how the head is turned. */
  gaze: () => void = () => {};
  /** The picture of the headset; both eyes share it. */
  target: THREE.WebGLRenderTarget | null = null;
  /** True only when the current target has two array slices. */
  multiview = false;
  private readonly stereo = new Multiview();
  private shaderFailed = false;
  get canMultiview() { return !this.shaderFailed; }
  /** Whatever is drawn last, over everything else: hands, panels. In the colours of the screen, not as light. */
  readonly last: THREE.Scene[] = [];
  /** Light at the place of the head, 0..1 each: sky, fire, crystal, and what the ground around it throws back. */
  readonly place = new THREE.Vector4(1, 0, 0, 0.12);
  /** Whether the world has just become another one, so that the eyes need not get used to it. */
  cut = true;
  /** 0..1, how much of the world at the sides is left out while the player is carried along. */
  readonly narrow = { value: 0 };
  /** 0..1, the same for all of it: the eyes are shut while the picture jumps. */
  readonly shut = { value: 0 };
  /** What both eyes see together. */
  readonly both = sight();
  private readonly twins = new Map<THREE.Material, Map<Outfit | undefined, THREE.RawShaderMaterial>>();
  private readonly plain = new Map<THREE.Material, THREE.Material>();
  private readonly camera = new THREE.Camera();
  /** All that is drawn in a picture. */
  private readonly stage = new THREE.Scene();
  private readonly part = new THREE.Vector4();
  private readonly at = { value: new THREE.Vector2() };
  /** The middle between the eyes, for shaders with CLOSE in them. */
  readonly heldAt = { value: new THREE.Vector3() };
  private readonly front = { value: new THREE.Vector3(0, 0, -1) };
  private readonly thick = { value: 2.4 };
  private readonly gain = { value: 1 };
  private readonly meter = [target(1, 1, { linear: false }), target(1, 1, { linear: false })] as const;
  private readonly grade = new THREE.WebGL3DRenderTarget(STEPS, STEPS, STEPS, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  private readonly measured: { value: THREE.Texture };
  private flip = 0;
  private readonly meterPass: Pass;
  private readonly own: Record<string, THREE.IUniform>;
  private readonly light: Record<string, THREE.IUniform>;
  private readonly dome: THREE.Scene;
  private readonly veil: THREE.Scene;
  private readonly crackAt = { value: new THREE.Vector4() };

  constructor(engine: Engine) {
    this.engine = engine;
    this.stage.matrixWorldAutoUpdate = false;
    const { sky, shadows, wave } = engine, f = engine.post.final.u;
    this.measured = { value: this.meter[0].texture };
    this.own = { uEyeF: G.uRayF, uEyeR: G.uRayR, uEyeU: G.uRayU, uEyeAt: this.at, uEyeMeter: this.measured, uEyeGain: this.gain, uEyeNight: G.uNight, uEyeCave: G.uCave, uEyeGrade: { value: this.grade.texture }, uHeldAt: this.heldAt };
    this.light = { ...this.own, ...sky.u, ...shadows.u, uShadow: shadows.compared, uWave: { value: wave } };
    this.meterPass = new Pass('light around the head', METER_FS, { ...this.light, uPrev: { value: null }, uPlace: { value: this.place }, uDt: { value: 0 }, uReset: { value: 1 } });
    const z = { value: 0 }, all = new Pass('colours for the eyes', GRADE_FS, { uZ: z });
    for (; z.value < STEPS; z.value++) all.render(engine.renderer, this.grade as unknown as THREE.WebGLRenderTarget, z.value);
    this.dome = alone(tri, shader('dome', ALL_OVER_VS, DOME_FS, this.light, { depthWrite: false }));
    this.veil = alone(tri, shader('veil', ALL_OVER_VS, VEIL_FS, { ...this.own, uFront: this.front, uFade: f.uFade!, uHurt: f.uHurt!, uDaze: f.uDaze!, uNarrow: this.narrow, uShut: this.shut }, { ...OVER, blendDst: THREE.SrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor, depthTest: false }));
  }

  // ------------------------------------------------------------ twins

  /** The material that shows in the headset what another one shows in the window. */
  private twin(m: THREE.RawShaderMaterial, outfit = this.outfit(m)): THREE.RawShaderMaterial {
    let all = this.twins.get(m);
    if (!all) { this.twins.set(m, (all = new Map())); m.addEventListener('dispose', () => { for (const t of this.twins.get(m)?.values() ?? []) { this.plain.delete(t); t.dispose(); } this.twins.delete(m); }); }
    const old = all.get(outfit);
    if (old) return old;
    const { name } = m;
    let vs = m.vertexShader, fs = m.fragmentShader, more = this.own;
    const o: Partial<THREE.ShaderMaterialParameters> = {};
    if (m.defines?.FRUGAL) { vs = thinly(inHand(vs)); fs = THIN; more = this.light; o.alphaToCoverage = true; }
    else if (name === 'grass' && this.engine.quality.frugal) {
      vs = swap(swap(vs, MAIN, BLADE_LIGHT + MAIN), 'gl_Position = project(p);', 'gl_Position = project(p); lightBlade();');
      fs = BLADE_FS; more = this.light;
    }
    else if (outfit && outfit !== 'REST') { vs = plainly(vs); fs = GROUND; more = { ...this.light, uAt: this.crackAt }; }
    else if (fs.includes(TARGETS)) { vs = haze(swap(inHand(vs), COMMON, COMMON + SKY_LOOKUP + 'uniform vec3 uEyeF, uEyeR, uEyeU; out vec3 vWay, vThrough, vHaze;\n')); fs = lit(name === 'creature boxes' ? jelly(fs) : fs); more = this.light; if (SOFT.has(name)) o.alphaToCoverage = true; if (outfit) vs = leftover(vs); if (BLOCKS.has(name)) fs = cracked(fs); if (outfit || BLOCKS.has(name)) more = { ...this.light, uAt: this.crackAt }; }
    else if (name === 'water') { fs = alike(HEAD + COMMON + SURFACE + SKY_LOOKUP + SKY_VIEW + BRDF + SHADE + DIVE + WEATHERED) + SHOWN + LEAN_WATER; more = this.light; }
    else if (name === 'sprites') { fs = swap(over(fs, ''), 'o = vec4(c * a + add, a); }', 'o = vec4(shown(c) * a + glowing(add), a); }'); fs = swap(fs, 'out vec4 o; uniform sampler2D uSceneDepth;', 'out vec4 o; vec3 shown(vec3 c); vec3 glowing(vec3 c); uniform sampler2D uSceneDepth;'); vs = swap(vs, 'vZ = gl_Position.w;', NEARER); }
    else if (name === 'fireworks') fs = over(fs, 'o.rgb = glowing(o.rgb);');
    else if (name === 'clear wings') fs = over(fs, 'float k = max(o.a, 0.1); o.rgb = shown(o.rgb / k) * k;');
    else if (name === 'outline') { // a little closer than the block it is drawn around
      fs = over(fs, ''); more = { ...this.own, uThick: this.thick }; o.depthTest = true;
      vs = swap(vs, 'vZ = p.w;', 'vZ = p.w; float q = max(p.w * 0.996 - 0.005, uNF.x * 1.01); p.z = (2.0 * (1.0 / q - uNF.z) / (uNF.w - uNF.z) - 1.0) * p.w;');
    } else if (name === 'cracks') vs = swap(vs, 'gl_Position.z = 0.0;', 'gl_Position = vec4(0.0, 0.0, 2.0, 1.0);'); // the blocks do that themselves
    else if (name === 'rain' || name === 'snow' || name === 'splashes' || name === 'lightning') { // these know themselves how a screen shows light
      const far = (s: string) => swap(alike(s), 'vec2 uv = at / uOut; return viewZ(min(textureLod(uSceneDepth, uv, 0.0).r, textureLod(uFluidDepth, uv, 0.0).r));', 'return uNF.y;');
      vs = far(vs); fs = far(fs); more = { ...this.own, uMeter: this.measured, uExposure: this.gain, uFade: { value: 1 } }; o.depthTest = true;
    } else throw new Error(`There is no way to show "${name}" in a headset yet`);
    const t = new THREE.RawShaderMaterial({ name: `${name} for two eyes`, glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: fs, uniforms: { ...m.uniforms, ...more }, side: m.side, transparent: m.transparent, depthTest: m.depthTest, depthWrite: m.depthWrite, blending: m.blending, blendSrc: m.blendSrc, blendDst: m.blendDst, ...o });
    t.defines = { ...m.defines };
    delete t.defines.PARALLAX; // twice, and at this size, it costs more than it gives
    t.defines.LEAN = 1;
    if (outfit) t.defines[outfit] = 1;
    all.set(outfit, t);
    this.plain.set(t, m);
    return t;
  }
  /** Which of its shaders something needs at this moment, if it has several. */
  private outfit(m: THREE.Material): Outfit | undefined {
    // Wet distant terrain needs 19 varying vectors. Some WebGL2 devices only offer 15.
    if (!this.engine.quality.frugal || !GROUNDS.has(m.name) || this.engine.renderer.capabilities.maxVaryings < 19) return undefined;
    const { x: wet, y: white } = G.uGround.value;
    return G.uSubmerged.value > 0.5 ? 'DIVE' : wet + white > 0.004 ? 'WET' : 'FAIR';
  }
  /** All that it will ever need. */
  private wardrobe(m: THREE.RawShaderMaterial): THREE.RawShaderMaterial[] { return this.outfit(m) ? OUTFITS.map((k) => this.twin(m, k)) : [this.twin(m)]; }
  /** Share the tile's buffers, draw range and floating origin with its second pass. */
  private readonly leftovers = new WeakMap<THREE.Mesh, THREE.Mesh>();
  private leftover(o: THREE.Mesh, m: THREE.RawShaderMaterial): THREE.Mesh {
    let other = this.leftovers.get(o);
    if (!other) {
      other = new THREE.Mesh(o.geometry, this.twin(m, 'REST'));
      other.matrixWorld = o.matrixWorld;
      other.frustumCulled = other.matrixAutoUpdate = other.matrixWorldAutoUpdate = false;
      this.leftovers.set(o, other);
    }
    other.renderOrder = o.renderOrder + 1e5; // batch the second pass to avoid switching shaders for every tile
    return other;
  }
  /** Every scene of the world, in the order in which they are drawn. */
  private scenes(): THREE.Scene[] {
    const { view, layers, downpour } = this.engine;
    return [view.solidScene, ...layers.flatMap((l) => (l.gbuffer ? [l.gbuffer] : [])), view.fluidScene, ...layers.flatMap((l) => (l.forward ? [l.forward] : [])), ...downpour.scenes];
  }
  /** Adds what there is to be seen of a scene to the picture, after everything that is in it already. */
  private take(scene: THREE.Scene, own = false) {
    const all = this.stage.children as THREE.Mesh[], from = all.length;
    for (const o of scene.children as THREE.Mesh[]) {
      if (!o.visible) continue;
      if (!own) {
        const m = (this.plain.get(o.material as THREE.Material) ?? o.material) as THREE.RawShaderMaterial, outfit = this.outfit(m), t = this.twin(m, outfit);
        if (o.material !== t) o.material = t;
        if (outfit) all.push(this.leftover(o, m));
      }
      all.push(o);
    }
    // the nearest first, so that whatever it hides need not be lit
    if (all.length > from + 1) all.push(...all.splice(from).sort((a, b) => a.renderOrder - b.renderOrder || ((a.material as THREE.Material).transparent ? 0 : (a.material as THREE.Material).id - (b.material as THREE.Material).id)));
  }
  /** 0..1: how much there is of what is small, and how far one sees. Unlike the quality it can change at any time without a pause. */
  set plenty(k: number) {
    const { vegetation, fur, view, quality, fx } = this.engine;
    vegetation.plenty(k); fur.plenty = 0.45 + 0.55 * k; view.near = quality.near * (0.75 + 0.25 * k); view.far = quality.far * (0.6 + 0.4 * k); fx.amount = 0.25 + 0.25 * k;
  }
  /** Gives everything the material back that it has in the window. */
  undress() {
    this.engine.shadows.compare(false);
    this.stage.children.length = 0;
    for (const s of this.scenes()) for (const o of s.children as THREE.Mesh[]) o.material = this.plain.get(o.material as THREE.Material) ?? o.material;
  }
  /**
   * Draws a little of everything once that will be needed. Only then have the shaders really been made, and that takes a while: nobody should have to wait for it in the dark.
   * `step` hears how far it is, 0..1.
   */
  async ready(step: (share: number) => void = () => {}, multiview = false): Promise<void> {
    const like = new THREE.WebGLRenderTarget(8, 8, { samples: 4, type: THREE.UnsignedByteType }), into = () => like;
    // nothing in the window changes meanwhile: the things of the world keep their materials until somebody puts the headset on
    const r = this.engine.renderer, what = [...acts(this.scenes(), into, (m) => this.plain.get(m) ?? m).flatMap(({ mesh, look }) => this.wardrobe(look as THREE.RawShaderMaterial).map((t) => ({ mesh, look: t, into }))), ...acts([this.engine.fur.bodies, this.dome, this.veil, ...this.last], into)];
    // Rehearsal draws into ordinary textures. Multiview programs may only draw into a multiview framebuffer.
    if (multiview) try {
      const looks = [...what.map((a) => a.look), this.engine.fur.edge.mat];
      await this.stereo.compile(r, this.camera, tri, looks, async (share) => { step(share); await breath(); });
      step(1);
      return;
    } catch (error) {
      console.warn('Multiview shader unavailable, using separate eyes', error);
      this.shaderFailed = true;
    }
    const all = new Rehearsal(r, what);
    for (let done = 0; done < 1; await breath()) step((done = all.go(4)));
  }

  // ------------------------------------------------------------ every picture

  /** One view that holds whatever one of the eyes sees. */
  private enclose() {
    const { cam: { pos }, look: f, right: r, up: u } = this.engine, { both: b, each } = this;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, off = 0;
    for (const { sight: s } of each) {
      for (let i = 0; i < 4; i++) {
        v.copy(s.front).addScaledVector(s.right, s.mid.x + (i & 1 ? s.half.x : -s.half.x)).addScaledVector(s.up, s.mid.y + (i & 2 ? s.half.y : -s.half.y));
        const z = Math.max(0.1, v.dot(f)), x = v.dot(r) / z, y = v.dot(u) / z;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
      v.subVectors(s.eye, pos);
      off = Math.max(off, Math.abs(v.dot(r)), Math.abs(v.dot(u)), Math.abs(v.dot(f)));
    }
    b.front.copy(f); b.right.copy(r); b.up.copy(u);
    b.mid.set((x0 + x1) / 2, (y0 + y1) / 2);
    b.half.set((x1 - x0) / 2 + 0.01, (y1 - y0) / 2 + 0.01);
    b.eye.copy(pos).addScaledVector(f, -off * (1 + 1 / Math.max(0.2, Math.min(-x0, x1, -y0, y1))));
    b.near = 0.02;
    b.w = each[0]!.sight.w; b.h = each[0]!.sight.h;
  }

  /** The light that is there. */
  private look(dt: number) {
    const now = this.meter[this.flip]!, was = this.meter[this.flip ^ 1]!, u = this.meterPass.u;
    u.uPrev!.value = was.texture; u.uDt!.value = dt; u.uReset!.value = this.cut ? 1 : 0;
    this.meterPass.render(this.engine.renderer, now);
    this.measured.value = now.texture;
    this.gain.value = this.engine.downpour.gloom;
    this.flip ^= 1;
    this.cut = false;
  }

  /** Damped values approach zero indefinitely. Stop blending once the effect falls below a screen colour step. */
  private needsVeil() {
    const f = this.engine.post.final.u, epsilon = 1 / 4096;
    return this.shut.value > epsilon || this.narrow.value > epsilon || f.uHurt!.value > epsilon || f.uDaze!.value.x > epsilon || f.uFade!.value < 1 - epsilon;
  }

  render(dt: number, now: number) {
    this.gaze();
    const { engine: e, target: rt, each } = this, r = e.renderer, T = e.timer;
    if (!rt || !each.length) return;
    e.settle();
    this.enclose();
    e.aim(this.both, 1);
    e.shadows.compare(true);
    const info = e.prepare(dt, now, this.both), { pos } = e.cam, o = e.origin;
    this.look(dt);
    this.heldAt.value.subVectors(pos, o);
    this.front.value.copy(e.look);
    this.thick.value = Math.max(1.6, each[0]!.sight.h / 760);
    const { cracks: c } = e.fx;
    this.crackAt.value.set(c.x - info.origin.x, c.y, c.z - info.origin.z, c.share);
    // Everything goes into one scene. three.js draws what is transparent after the rest and otherwise keeps to the order.
    this.stage.children.length = 0;
    this.take(e.fur.bodies, true);
    this.take(e.view.solidScene);
    for (const l of e.layers) if (l.gbuffer) this.take(l.gbuffer);
    this.take(this.dome, true);
    this.take(e.view.fluidScene);
    for (const l of e.layers) if (l.forward) this.take(l.forward);
    for (const s of e.downpour.show(o)) this.take(s);
    if (this.needsVeil()) this.take(this.veil, true);
    for (const s of this.last) this.take(s, true);
    // WebGL forbids even clearing a multiview framebuffer while a GPU timer query is active.
    if (this.multiview) T.end(); else T.begin('eyes');
    rt.scissorTest = false;
    rt.viewport.set(each[0]!.x, each[0]!.y, each[0]!.sight.w, each[0]!.sight.h);
    r.sortObjects = false;
    r.autoClear = true; // both halves at once, and only when everything that is new has been handed over
    if (this.multiview) {
      this.at.value.set(each[0]!.x, each[0]!.y);
      // Some materials first appear during play, after the initial shaders were compiled.
      const previous = r.debug.onShaderError;
      r.debug.onShaderError = (gl, program, vs, fs) => {
        this.shaderFailed = true;
        console.warn('Multiview shader failed, using separate eyes', gl.getProgramInfoLog(program), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs));
        previous?.(gl, program, vs, fs);
      };
      try { this.stereo.render(e, each, this.stage, this.camera, rt); }
      finally { r.debug.onShaderError = previous; r.sortObjects = true; r.autoClear = false; }
      return;
    }
    r.setRenderTarget(rt);
    each.forEach(({ sight: s, x, y }, i) => {
      e.aim(s, 1);
      this.at.value.set(x, y);
      // lights are told relative to the eye
      lights.subVectors(pos, s.eye);
      G.uTorchAt.value.add(lights);
      for (const l of G.uLampAt.value) { l.x += lights.x; l.y += lights.y; l.z += lights.z; }
      if (i) r.state.viewport(this.part.set(x, y, s.w, s.h));
      rt.storeMultisampledDepthBuffer = i < each.length - 1; // the depth is of no use to anybody afterwards
      r.render(this.stage, this.camera);
      r.autoClear = false;
      rt.viewport.set(x, y, s.w, s.h);
      e.fur.outline(r, this.camera, rt);
      G.uTorchAt.value.sub(lights);
      for (const l of G.uLampAt.value) { l.x -= lights.x; l.y -= lights.y; l.z -= lights.z; }
    });
    r.sortObjects = true;
    T.end();
  }

  dispose() { this.undress(); for (const all of this.twins.values()) for (const t of all.values()) t.dispose(); this.stereo.dispose(); this.twins.clear(); this.plain.clear(); for (const m of [...this.meter, this.grade]) m.dispose(); }
}
