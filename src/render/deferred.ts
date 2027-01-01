import * as THREE from 'three';
import { LAMPS } from './globals.ts';
import { SKY_LOOKUP, SKY_VIEW, type Atmosphere } from './atmosphere.ts';
import { hdrTarget, Pass, target } from './gfx.ts';
import { BRDF, DIVE, WEATHERED } from './glsl.ts';
import { SHADOW_GLSL, type Shadows } from './shadows.ts';

/** Depth to position helpers. */
export const DEPTH = /* glsl */ `
uniform vec3 uRayF, uRayR, uRayU; uniform vec2 uJitter; uniform vec4 uNF;
float viewZ(float d) { return 1.0 / mix(uNF.z, uNF.w, d); }
vec3 rayAt(vec2 uv) { vec2 n = uv * 2.0 - 1.0 - uJitter; return uRayF + uRayR * n.x + uRayU * n.y; }
`;

const HALF_FS = DEPTH + /* glsl */ `
out vec4 o; uniform sampler2D uDepth;
void main() { ivec2 p = ivec2(gl_FragCoord.xy) * 2, m = textureSize(uDepth, 0) - 1;
  // alternate between nearest and farthest so thin blades survive the downsample without fattening
  float a = texelFetch(uDepth, min(p, m), 0).r, b = texelFetch(uDepth, min(p + ivec2(1, 0), m), 0).r, c = texelFetch(uDepth, min(p + ivec2(0, 1), m), 0).r, d = texelFetch(uDepth, min(p + 1, m), 0).r;
  bool ck = ((p.x ^ p.y) & 2) == 0; o = vec4(viewZ(ck ? min(min(a, b), min(c, d)) : max(max(a, b), max(c, d))), 0.0, 0.0, 1.0); }`;

const AO_FS = DEPTH + /* glsl */ `
in vec2 vUv; out vec4 o; uniform sampler2D uHalf, uNormal; uniform vec2 uProj; uniform float uAoSteps;
vec3 posAt(vec2 uv) { return rayAt(uv) * textureLod(uHalf, uv, 0.0).r; }
void main() {
  float z = texelFetch(uHalf, ivec2(gl_FragCoord.xy), 0).r; if (z > 180.0 || z < 0.22) { o = vec4(1.0); return; }
  vec3 P = rayAt(vUv) * z, V = normalize(-P), N; float r; int c; unpackNR(texelFetch(uNormal, ivec2(gl_FragCoord.xy) * 2, 0), N, r, c);
  float R = 0.75 + z * 0.012; vec2 sr = min(uProj * R / z * 0.5, vec2(0.12)); vec4 bn = blueNoise(ivec2(gl_FragCoord.xy)); float vis = 0.0; int S = int(uAoSteps);
  for (int s = 0; s < 2; s++) {
    float a = (float(s) + bn.x) * PI * 0.5; vec2 d2 = vec2(cos(a), sin(a)); vec3 D = normalize(uRayR * uProj.x * d2.x + uRayU * uProj.y * d2.y), O = D - dot(D, V) * V, Ax = normalize(cross(O, V)), pn = N - Ax * dot(N, Ax);
    float pl = length(pn), cn = sat(dot(pn, V) / max(pl, 1e-4)), n = sign(dot(O, pn)) * acos(cn); vec2 hc = vec2(-1.0);
    for (int side = 0; side < 2; side++) { float sg = side == 0 ? 1.0 : -1.0; for (int i = 0; i < S; i++) { float f = (float(i) + bn.y * 0.9 + 0.12) / float(S); vec3 q = posAt(vUv + sg * d2 * sr * f * f) - P; float l2 = dot(q, q), l = sqrt(l2); float fall = sat(1.0 - l2 / (R * R)); hc[side] = max(hc[side], mix(-1.0, dot(q, V) / max(l, 1e-4), fall)); } }
    float h1 = n + clamp(acos(hc.x) - n, -0.5 * PI, 0.5 * PI), h0 = n + clamp(-acos(hc.y) - n, -0.5 * PI, 0.5 * PI);
    vis += pl * 0.25 * ((cn + 2.0 * h1 * sin(n) - cos(2.0 * h1 - n)) + (cn + 2.0 * h0 * sin(n) - cos(2.0 * h0 - n)));
  }
  o = vec4(pow(sat(vis * 0.5), 1.25), 0.0, 0.0, 1.0);
}`;

const BLUR_FS = /* glsl */ `
in vec2 vUv; out vec4 o; uniform sampler2D uTex, uHalf;
void main() { ivec2 p = ivec2(gl_FragCoord.xy), m = textureSize(uTex, 0) - 1; float z = texelFetch(uHalf, p, 0).r, s = 0.0, w = 0.0;
  for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) { ivec2 q = clamp(p + ivec2(x, y), ivec2(0), m); float k = exp(-abs(texelFetch(uHalf, q, 0).r - z) * 7.0 / (0.15 + z * 0.03)); s += texelFetch(uTex, q, 0).r * k; w += k; } o = vec4(s / max(w, 1e-4), 0.0, 0.0, 1.0); }`;

/** What the weather does to a surface. For fragment shaders, after WEATHERED. */
export const WEATHERING = /* glsl */ `
// what rain and snow make of a surface: dark and shining with puddles, or white
void weathered(inout vec3 alb, inout vec3 N, inout float rough, inout int cls, vec3 w, float occ, float d) {
  float n = vnoise(w.xz * 2.3), open = airy(w + N * 0.08 + vec3((n - 0.5) * 0.7, 0.0, (vnoise(w.zx * 2.1 + 7.0) - 0.5) * 0.7) * step(0.5, N.y), occ, d); if (open < 0.01) return;
  vec2 c = climeAt(w); open *= c.y; float white = uGround.y * c.x * open, wet = uGround.x * open * (cls == C_SNOW ? 0.15 : 1.0), up = N.y; bool leafy = cls == C_FOLIAGE, coat = cls == C_FUR;
  if (white > 0.0 && !coat) {
    // it begins in patches, and in the end only what is steep looks out
    float t = mix(1.20, leafy ? 0.62 : 0.42, white), lies = up; if (leafy) { vec2 in2 = w.xz - N.xz * 0.3; lies = max(mix(up, 1.0, 0.55), mix(0.40, 1.04, mix(smoothstep(-0.7, 0.75, w.y - roofOver(in2).x), 0.62, smoothstep(uGround.w - 26.0, uGround.w, d)))); } // on trees it hangs over the edges
    float k = smoothstep(t, t + 0.20, lies + (vnoise(w.xz * 0.8 + 3.0) * 0.6 + (leafy ? vnoise(vec2(w.x + w.z, w.y) * 3.1) : n) * 0.4 - 0.5) * 0.45);
    alb = mix(alb, vec3(0.80, 0.85, 0.91), k * (leafy ? 0.86 : 0.96)); rough = mix(rough, 0.85, k); wet *= 1.0 - k; if (k > 0.5 && cls != C_FOLIAGE) { cls = C_SNOW; N = normalize(mix(N, vec3(0.0, 1.0, 0.0), 0.5 * k)); }
  }
  if (wet < 0.01) return; if (coat) { alb *= mix(1.0, 0.72, wet); return; }
  if (cls != C_METAL) alb *= mix(1.0, leafy ? 0.86 : up > 0.5 ? 0.60 : 0.76, wet); // water fills the pores
  rough = mix(rough, min(rough, leafy ? 0.42 : up > 0.5 ? 0.24 : 0.36), wet * 0.9);
  if (up > 0.9 && !leafy && cls != C_SNOW) {
    float pool = smoothstep(0.60, 0.70, vnoise(w.xz * 0.27 + 11.0) * 0.62 + vnoise(w.xz * 0.83 + 5.0) * 0.38 + 0.16 * wet * wet - 0.05) * smoothstep(0.35, 0.9, wet); if (pool < 0.01) return;
    vec2 r = uGround.z > 0.0 ? rings(w.xz, uGround.z) * smoothstep(26.0, 6.0, d) : vec2(0.0);
    alb *= mix(1.0, 0.62, pool); rough = mix(rough, 0.05, pool); N = normalize(mix(N, vec3(-r.x * 0.30, 1.0, -r.y * 0.30), pool));
  }
}
`;

/** The parts of the light that a picture for two eyes has to do without or in another way, see eyes.ts: pieces of a shader. */
interface Means { /** Direct lighting in the headset, with linear albedo and a stable shadow filter. */ forward?: boolean; /** How much of the light from all around gets there. */ ao: string; /** Shadows too small for the maps. */ contact: string; /** The light that is there already. */ first: string; /** What shining things mirror instead of the bare sky. */ clouds: string; /** Glittering snow. */ sparks: string; /** The colour of something held in front of the eye. */ shown: string; /** The air on the way to the eye. */ air?: string }
/**
 * The light on a surface. It has to be known already: its place P seen from the eye and how far away that is, dist and z; the way there, dir, and back, V;
 * its colour A as in the G-buffer, N, rough and cls; and px, the pixel. Afterwards col is what reaches the eye.
 */
export const shade = (w: Means) => /* glsl */ `vec3 alb = ${w.forward ? 'A.rgb' : 'A.rgb * A.rgb'}, own = alb; float occ = A.a; bool view = IS_VIEW(cls); if (cls == C_VIEWMETAL) cls = C_METAL;
  bool furry = cls == C_FUR || cls == C_VIEWFUR; float sunk = 0.0; if (furry) { sunk = rough * SUNK; rough = 0.6; }
  if (uGround.x + uGround.y > 0.004 && !view && !(uSubmerged > 0.5 && P.y + uCam.y < uWaterTop)) weathered(alb, N, rough, cls, P + uCam + uOrigin, occ, dist);
  bool changed = alb != own;
  vec4 bn = ${w.forward ? 'vec4(0.0)' : 'blueNoise(px)'}; float ao = ${w.ao};
  vec3 L = uLightDir, hv = L + V, H = dot(hv, hv) > 1e-8 ? normalize(hv) : N; float nl = dot(N, L), nv = max(dot(N, V), 1e-3), nh = sat(dot(N, H)), vh = sat(dot(V, H)), fade;
  float soft = cls == C_FOLIAGE ? 1.6 : 1.0, sh = 1.0; bool thin = cls == C_FOLIAGE || furry;
  if ((nl > -0.02 || thin) && occ > 0.0 && uLightColor.x + uLightColor.z > 0.0) { sh = shadowAt(view ? P * 0.3 + uCam + L * 0.8 : P + uCam + normalize(N + L * 1.2) * sunk * 1.5, N, bn.xy, soft, fade); // the hand must not end up in the shadow of its own head, nor a coat in its own
    sh = mix(smoothstep(0.05, 0.4, occ), sh, fade);${w.contact} }
  sh *= smoothstep(0.0, 0.10, occ); // no sky, no sun: the shadow maps do not reach deep caves
  float cs = cloudShadow(P + uCam); vec3 sun = uLightColor * sh * cs, wp = P + uCam + uOrigin; bool wet = uSubmerged > 0.5 && (view || wp.y < uWaterTop); float under = wet ? max(uWaterTop - wp.y, 0.0) : 0.0; if (wet) sun *= 0.40 + ripples(wp);
  vec3 col = ${w.first}; if (changed) col = min(col * alb / max(own, vec3(0.004)), max(col, alb * (skyLight(N) * occ + 4.0))); // it has been lit in its own colour
  col *= mix(ao, 1.0, 0.12); float a2 = max(rough * rough, 0.02); vec3 f0 = cls == C_METAL ? alb : vec3(0.04), diff = cls == C_METAL ? vec3(0.0) : alb;
  if (cls == C_FOLIAGE) {
    // leaves and blades: light wraps around and shines through, warmer and more saturated on the far side
    float wrap = sat((nl + 0.45) / 1.45), back = sat(-nl * 0.6 + 0.4) * pow(sat(dot(dir, L) * 0.5 + 0.5), 3.0); vec3 through = alb * vec3(1.25, 1.18, 0.55) * (0.35 + luma(alb));
    col += sun / PI * (diff * wrap + through * back * 5.2) * mix(0.55, 1.0, ao); f0 = vec3(0.028);
  } else if (furry) {
    float wrap = sat((nl + 0.35) / 1.35), rim = pow(1.0 - nv, 3.0) * pow(sat(dot(dir, L) * 0.5 + 0.5), 2.0); sun *= mix(0.42, 1.0, smoothstep(0.22, 0.82, occ)); /* gaps between the locks */ col += sun / PI * (diff * wrap * wrap * 1.2 + mix(alb, vec3(luma(alb)), 0.35) * rim * 5.0) * mix(0.6, 1.0, ao); f0 = vec3(0.03);
  } else if (cls == C_SNOW) { float wrap = sat((nl + 0.18) / 1.18); col += sun / PI * diff * mix(vec3(wrap) * vec3(0.86, 0.95, 1.0), vec3(sat(nl)), 0.55); }
  else col += sun / PI * diff * sat(nl);
  if (nl > 0.0) { vec3 sp = sun * D_GGX(nh, a2) * V_Smith(nv, nl, a2) * F_Schlick(f0, vh) * nl; col += min(sp, vec3(60.0)) * (thin ? 0.55 : 1.0) * smoothstep(0.0, 0.3, A.a + 0.2); }
${w.sparks}  // what the surface mirrors of the sky, hidden where the sky itself is hidden
  vec3 R = reflect(dir, N); float so = sat(occ * 1.7) * ao; vec3 env = ${w.clouds}skyColor(normalize(vec3(R.x, max(R.y, 0.02), R.z)));
  if (cls == C_METAL) env = mix(env, vec3(luma(env)), 0.55); env = mix(bounceLight() * 0.12, env, smoothstep(-0.25, 0.2, R.y)); col += env * envBRDF(f0, max(rough, 0.05), nv) * so * (cls == C_METAL ? 1.35 : 1.0);
  if (uFlash.w > 0.0) col += uFlash.w * alb * vec3(0.60, 0.72, 1.0) * (0.25 + 0.75 * sat(dot(N, uFlash.xyz) * 0.6 + 0.4)) * smoothstep(0.05, 0.6, occ) * mix(0.4, 1.0, ao);
  if (uOwl > 0.0) { float d = 0.75 + 0.25 * N.y; col += uOwl * alb * vec3(0.30, 0.36, 0.42) * d * mix(0.4, 1.0, ao) * (1.0 - 0.75 * sat(luma(col) * 1.6)); } // whoever sees in the dark needs no light
  if (uTorch.w > 0.0) { vec3 l = uTorchAt - P; float ld = length(l); l /= ld; float at = sq(sat(1.0 - sq(sq(ld / uTorch.w)))) / (0.9 + ld * ld * 0.55); if (view) at *= 0.15; /* the hand that holds it would burn out */ col += uTorch.rgb * at * (alb * (thin ? sat(dot(N, l) * 0.5 + 0.5) : sat(dot(N, l))) + f0 * 0.6 * pow(sat(dot(N, normalize(l + V))), 24.0)) * mix(0.5, 1.0, ao); }
  for (int i = 0; i < uLamps; i++) { vec3 l = uLampAt[i].xyz - P; float ld = length(l), r = uLampAt[i].w; if (ld > r) continue; l /= ld; float at = sq(sat(1.0 - sq(sq(ld / r)))) / (0.9 + ld * ld * 0.55); if (view) at *= 0.3; col += uLampHue[i] * at * alb * (thin ? sat(dot(N, l) * 0.5 + 0.5) : sat(dot(N, l))) * mix(0.5, 1.0, ao); }
  if (wet) col *= exp(-under * SEA_DOWN); if (view) { o = ${w.shown}; return; }
  if (wet) { vec3 T = exp(-dist * SEA_VIEW); col = col * T + seaLight(dir) * (1.0 - T);
  } else ${w.air ?? 'col = applyAir(col, P + uCam, dir, dist);'}
`;

const LIGHT_FS = SKY_LOOKUP + SKY_VIEW + BRDF + SHADOW_GLSL + DEPTH + DIVE + WEATHERED + /* glsl */ `
in vec2 vUv; out vec4 o;
uniform sampler2D uDepth, uAlbedo, uNormal, uIndirect, uAo, uHalf; uniform vec4 uTorch; uniform vec3 uTorchAt; uniform float uContact, uOwl; uniform int uLamps; uniform vec4 uLampAt[${LAMPS}]; uniform vec3 uLampHue[${LAMPS}];
float aoAt(vec2 uv, float z) { // depth aware upsample of the half resolution AO
  vec2 hs = vec2(textureSize(uAo, 0)), q = uv * hs - 0.5; ivec2 b = ivec2(floor(q)), m = ivec2(hs) - 1; vec2 f = fract(q); float s = 0.0, w = 0.0;
  for (int i = 0; i < 4; i++) { ivec2 k = ivec2(i & 1, i >> 1), c = clamp(b + k, ivec2(0), m); vec2 g = mix(1.0 - f, f, vec2(k)); float t = (g.x * g.y + 0.02) / (0.02 + abs(texelFetch(uHalf, c, 0).r - z) / z); s += texelFetch(uAo, c, 0).r * t; w += t; } return s / w; }
float contact(vec3 P, vec3 N, float z, float jit, int cls) {
  float len = (cls == C_FOLIAGE ? 0.55 : 0.30) * (0.6 + z * 0.06); int n = int(uContact); vec3 a = P + N * (0.006 + z * 0.0012); float sh = 1.0;
  for (int i = 0; i < n; i++) { float t = (float(i) + jit) / float(n); vec3 q = a + uLightDir * len * t * t; vec4 c = uViewProj * vec4(q + uCam, 1.0); vec2 uv = c.xy / c.w * 0.5 + 0.5; if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) break;
    float sz = viewZ(textureLod(uDepth, uv, 0.0).r), d = c.w - sz; if (d > 0.004 + z * 0.0015 && d < 0.10 + len * 0.45) { sh = mix(0.0, 1.0, t * t * 0.7); break; } }
  return mix(sh, 1.0, smoothstep(40.0, 70.0, z)); }` + WEATHERING + /* glsl */ `void main() {
  ivec2 px = ivec2(gl_FragCoord.xy); float d = texelFetch(uDepth, px, 0).r; vec3 ray = rayAt(vUv), dir = normalize(ray);
  if (d >= 1.0) { o = vec4(uSubmerged > 0.5 && dir.y < 0.0 ? seaLight(dir) : skyView(dir, true), 1.0); return; }
  float z = viewZ(d); vec3 P = ray * z, V = -dir; float dist = length(P);
  vec4 A = texelFetch(uAlbedo, px, 0); vec3 N; float rough; int cls; unpackNR(texelFetch(uNormal, px, 0), N, rough, cls); ` + shade({
  ao: 'view ? 1.0 : aoAt(vUv, z)', contact: ' if (!view && sh > 0.01 && uContact > 0.5 && z < 70.0) sh *= contact(P, N, z, bn.z, cls);', first: 'texelFetch(uIndirect, px, 0).rgb', shown: 'vec4(col, 1.0)',
  clouds: 'rough < 0.3 && cls != C_FOLIAGE ? skyView(normalize(vec3(R.x, abs(R.y) + 0.01, R.z)), false) : ',
  sparks: `  if (cls == C_SNOW) { vec4 g = hash4(hashU(uvec3(ivec3(floor((P + uCam + uOrigin) * 90.0)) + 400000))); vec3 gn = normalize(N + (g.xyz - 0.5) * 1.1); col += sun * pow(sat(dot(gn, H)), 420.0) * 0.55 * step(0.6, g.w) * smoothstep(34.0, 4.0, z); }
`,
}) + /* glsl */ `  o = vec4(col, 1.0);
}`;

const VOL_FS = SKY_LOOKUP + SHADOW_GLSL + DEPTH + DIVE + /* glsl */ `
in vec2 vUv; out vec4 o; uniform sampler2D uHalf; uniform float uVolSteps;
float hg(float c, float g) { return (1.0 - g * g) / (4.0 * PI * pow(1.0 + g * g - 2.0 * g * c, 1.5)); }
void main() {
  float z = texelFetch(uHalf, ivec2(gl_FragCoord.xy), 0).r; vec3 ray = rayAt(vUv), dir = normalize(ray); float far = min(z * length(ray), uSubmerged > 0.5 ? 34.0 : 150.0); int n = int(uVolSteps); float jit = blueNoise(ivec2(gl_FragCoord.xy)).w, s = 0.0, t0 = 0.0;
  if (uSubmerged > 0.5) { // sunbeams under water
    if (dir.y > 0.0) far = min(far, (uWaterTop - uCam.y) / max(dir.y, 1e-3)); n = n * 3 / 2; vec3 c = vec3(0.0);
    for (int i = 0; i < n; i++) { float f = (float(i) + 1.0) / float(n), t1 = far * f * f, t = mix(t0, t1, jit); vec3 p = uCam + dir * t; c += shadowHard(p) * shafts(p + uOrigin) * (t1 - t0) * exp(-t * SEA_VIEW * 1.3 - max(uWaterTop - p.y, 0.0) * SEA_DOWN); t0 = t1; }
    o = vec4(uLightColor * vec3(0.30, 0.85, 0.80) * c * (mix(hg(dot(dir, uLightDir), 0.62), 0.08, 0.45)) * 0.052, 1.0); return; }
  for (int i = 0; i < n; i++) { float f = (float(i) + 1.0) / float(n), t1 = far * f * f, t = mix(t0, t1, jit); vec3 p = uCam + dir * t; s += shadowHard(p) * (t1 - t0) * exp(-max(p.y - uAir.z, 0.0) * 0.03) * exp(-t * 0.006); t0 = t1; }
  float ph = mix(hg(dot(dir, uLightDir), 0.72), 0.08, 0.35), dens = 0.00042 + uAir.y * 0.8; o = vec4(uLightColor * ph * s * dens * uAir.w, 1.0);
}`;

const COMPOSE_FS = /* glsl */ `
in vec2 vUv; out vec4 o; uniform sampler2D uLit, uVol; uniform float uVolOn;
void main() { vec3 c = texelFetch(uLit, ivec2(gl_FragCoord.xy), 0).rgb; if (uVolOn > 0.5) c += textureLod(uVol, vUv, 0.0).rgb; o = vec4(c, 1.0); }`;

/** Everything between the G-buffer and the forward pass. */
export class Deferred {
  gbuffer!: THREE.WebGLRenderTarget;
  half!: THREE.WebGLRenderTarget;
  private aoRaw!: THREE.WebGLRenderTarget;
  private ao!: THREE.WebGLRenderTarget;
  /** Lit opaque scene, also the source of refraction and reflections. */
  lit!: THREE.WebGLRenderTarget;
  vol!: THREE.WebGLRenderTarget;
  /** Final colour of the frame before temporal resolve; owns the depth of transparent surfaces. */
  scene!: THREE.WebGLRenderTarget;
  private readonly halfPass: Pass;
  private readonly aoPass: Pass;
  private readonly blurPass: Pass;
  readonly lightPass: Pass;
  private readonly volPass: Pass;
  private readonly composePass: Pass;
  readonly q = { ao: { value: 3 }, contact: { value: 10 }, taps: { value: 14 }, vol: { value: 12 } };
  readonly proj = new THREE.Vector2(1, 1);
  w = 0;
  h = 0;

  constructor(sky: Atmosphere, sh: Shadows, wave: THREE.Texture) {
    const t = (): THREE.IUniform => ({ value: null });
    this.halfPass = new Pass('half depth', HALF_FS, { uDepth: t() });
    this.aoPass = new Pass('gtao', AO_FS, { uHalf: t(), uNormal: t(), uProj: { value: this.proj }, uAoSteps: this.q.ao });
    this.blurPass = new Pass('ao blur', BLUR_FS, { uTex: t(), uHalf: t() });
    this.lightPass = new Pass('lighting', LIGHT_FS, { ...sky.u, ...sh.u, uShadowTaps: this.q.taps, uDepth: t(), uAlbedo: t(), uNormal: t(), uIndirect: t(), uAo: t(), uHalf: t(), uContact: this.q.contact, uWave: { value: wave } });
    this.volPass = new Pass('volumetrics', VOL_FS, { ...sky.u, ...sh.u, uShadowTaps: this.q.taps, uHalf: t(), uVolSteps: this.q.vol, uWave: { value: wave } });
    this.composePass = new Pass('compose', COMPOSE_FS, { uLit: t(), uVol: t(), uVolOn: { value: 1 } });
  }

  get passes(): Pass[] { return [this.halfPass, this.aoPass, this.blurPass, this.lightPass, ...(this.q.vol.value > 0 ? [this.volPass] : []), this.composePass]; }

  resize(w: number, h: number) {
    if (w === this.w && h === this.h) return;
    for (const r of [this.gbuffer, this.half, this.aoRaw, this.ao, this.lit, this.vol, this.scene]) { r?.depthTexture?.dispose(); r?.dispose(); }
    this.w = w;
    this.h = h;
    const depth = () => { const d = new THREE.DepthTexture(w, h, THREE.FloatType); d.minFilter = d.magFilter = THREE.NearestFilter; return d; };
    this.gbuffer = new THREE.WebGLRenderTarget(w, h, { count: 4, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthTexture: depth(), generateMipmaps: false });
    const [a, n, l, part] = this.gbuffer.textures as [THREE.Texture, THREE.Texture, THREE.Texture, THREE.Texture];
    for (const x of [a, n]) { x.type = THREE.UnsignedByteType; x.format = THREE.RGBAFormat; }
    l.type = THREE.UnsignedInt101111Type;
    l.format = THREE.RGBFormat;
    part.type = THREE.UnsignedByteType; // which moving thing it is, see movers.ts
    part.format = THREE.RedFormat;
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2);
    this.half = target(hw, hh, { type: THREE.FloatType, format: THREE.RedFormat, linear: false });
    this.aoRaw = target(hw, hh, { type: THREE.UnsignedByteType, format: THREE.RedFormat, linear: false });
    this.ao = target(hw, hh, { type: THREE.UnsignedByteType, format: THREE.RedFormat, linear: false });
    this.lit = hdrTarget(w, h);
    this.vol = hdrTarget(hw, hh);
    this.scene = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthTexture: depth(), generateMipmaps: false });
    const set = (p: Pass, o: Record<string, THREE.Texture>) => { for (const k in o) p.u[k]!.value = o[k]; };
    const dt = this.gbuffer.depthTexture!;
    set(this.halfPass, { uDepth: dt });
    set(this.aoPass, { uHalf: this.half.texture, uNormal: n });
    set(this.blurPass, { uTex: this.aoRaw.texture, uHalf: this.half.texture });
    set(this.lightPass, { uDepth: dt, uAlbedo: a, uNormal: n, uIndirect: l, uAo: this.ao.texture, uHalf: this.half.texture });
    set(this.volPass, { uHalf: this.half.texture });
    set(this.composePass, { uLit: this.lit.texture, uVol: this.vol.texture });
  }

  prepare(r: THREE.WebGLRenderer) {
    this.halfPass.render(r, this.half);
    this.aoPass.render(r, this.aoRaw);
    this.blurPass.render(r, this.ao);
  }
  light(r: THREE.WebGLRenderer) {
    this.lightPass.render(r, this.lit);
  }
  volumetrics(r: THREE.WebGLRenderer) {
    const on = this.q.vol.value > 0;
    if (on) this.volPass.render(r, this.vol);
    this.composePass.u.uVolOn!.value = on ? 1 : 0;
    this.composePass.render(r, this.scene);
  }
}
