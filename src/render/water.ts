import * as THREE from 'three';
import { SKY_LOOKUP, SKY_VIEW, type Atmosphere } from './atmosphere.ts';
import { DEPTH, type Deferred } from './deferred.ts';
import { shader } from './gfx.ts';
import { BRDF, DIVE, WEATHERED } from './glsl.ts';
import { SHADOW_GLSL, type Shadows } from './shadows.ts';
import { GRID } from '../world/mesher.ts';
import { SURFACE } from './terrain.ts';
import { DYED, MAGENTA } from '../data/palette.ts';

const VS = /* glsl */ `
in vec4 aPos; in uint aFace; in vec4 aLight; in vec4 aExtra;
uniform mat4 modelMatrix; uniform float uScale;
out vec3 vPos; out vec2 vEdge; out vec4 vLight; out vec4 vExtra; flat out uint vFace;
void main() {
  vec4 w = modelMatrix * vec4(aPos.xyz * uScale, 1.0); int packed = int(aPos.w + 0.5); uint dir = (aFace >> 24) & 7u;
  // a slow swell on open water; the amplitude fades out before the coarse distant tiles begin
  if ((aFace & 255u) == 0u && fract(w.y) > 0.05 && aExtra.z < 0.999) { vec2 q = w.xz + uOrigin.xz; float far = smoothstep(90.0, 30.0, distance(w.xz, uCam.xz)); w.y += (sin(q.x * 0.71 + uTime * 1.05) * 0.5 + sin(q.y * 0.93 - uTime * 0.82 + q.x * 0.31) * 0.5) * 0.028 * far; }
  vEdge = vec2(packed & 31, (packed >> 5) & 31) / 16.0; vPos = w.xyz; vLight = aLight; vExtra = aExtra; vFace = aFace; gl_Position = uViewProj * w;
}`;

/** Coloured glass: the colour it shows itself, and how much of the light behind it comes through. */
const STAINED = /* glsl */ `
vec3 stained(int i, out vec3 dye) { dye = tone(i > 8 ? ${MAGENTA} : ${DYED - 1} + i).rgb; float m = max(dye.r, max(dye.g, dye.b)); return mix(vec3(1.0), dye / max(m, 0.25), 0.88) * mix(0.4, 0.95, smoothstep(0.02, 0.6, m)); }`;

const FS = SURFACE + SKY_LOOKUP + SKY_VIEW + BRDF + SHADOW_GLSL + DEPTH + DIVE + WEATHERED + STAINED + /* glsl */ `
in vec3 vPos; in vec2 vEdge; in vec4 vLight; in vec4 vExtra; flat in uint vFace; out vec4 o;
uniform sampler2D uSceneDepth, uSceneNormal, uLit, uVol; uniform float uSteps, uVolOn; uniform vec4 uTorch; uniform vec3 uTorchAt;
vec2 slope(vec2 p, float dist) { // three scrolling layers of measured looking wave slopes
  vec2 a = texture(uWave, p * 0.055 + uTime * vec2(0.0065, 0.0048)).rg * 2.0 - 1.0, b = texture(uWave, vec2(p.y, -p.x) * 0.145 + uTime * vec2(-0.013, 0.010)).rg * 2.0 - 1.0, c = texture(uWave, p * 0.43 + uTime * vec2(0.031, -0.024)).rg * 2.0 - 1.0;
  return a * 0.42 + vec2(-b.y, b.x) * 0.36 + c * 0.24 * smoothstep(60.0, 8.0, dist); }
float caustics(vec3 w) { vec2 p = w.xz * 0.21; float a = texture(uWave, p + uTime * vec2(0.021, 0.013)).b, b = texture(uWave, p * 1.37 - uTime * vec2(0.017, 0.022)).b; return pow(sat(1.0 - abs(a - b) * 5.0), 6.0); }
// A ray that leaves the picture sees about what stands at the edge of it, as long as that is above and behind the place it comes from.
vec4 beside(vec3 P, vec4 a, vec4 v) {
  if (v.w < 1e-3) return vec4(0.0); vec2 q = v.xy / v.w * 0.5 + 0.5, uv = clamp(q, vec2(0.002), vec2(0.998)), off = abs(q - uv); if (off.x + off.y < 1e-4) return vec4(0.0);
  float d = textureLod(uSceneDepth, uv, 0.0).r, z = viewZ(d); if (d >= 1.0 || z < a.w || uCam.y + rayAt(uv).y * z < P.y + 0.05) return vec4(0.0);
  return vec4(textureLod(uLit, uv, 0.0).rgb, smoothstep(0.32, 0.0, off.x) * smoothstep(0.22, 0.0, off.y)); }
// Screen space reflection; alpha tells how much to trust it. The ray is cut to the visible part of the picture and walked in even steps across it.
vec4 trace(vec3 P, vec3 R, float jit) {
  vec4 a = uViewProj * vec4(P, 1.0), v = uViewProj * vec4(R, 0.0); vec2 hi = (a.w - a.xy) / max(v.xy - v.w, vec2(1e-5)), lo = (a.w + a.xy) / max(-v.xy - v.w, vec2(1e-5));
  float T = min(420.0, min(min(hi.x, hi.y), min(lo.x, lo.y))); if (v.w < 0.0) T = min(T, (0.1 - a.w) / v.w); if (T <= 0.02) return beside(P, a, v);
  vec4 b = a + v * T; vec2 uv0 = a.xy / a.w * 0.5 + 0.5, duv = b.xy / b.w * 0.5 + 0.5 - uv0; float k0 = 1.0 / a.w, dk = 1.0 / b.w - k0, s0 = 0.0, w0 = a.w, z0 = 1e6; int n = int(uSteps); // 1 / w is linear on screen
#define DEPTH_AT(s) viewZ(textureLod(uSceneDepth, uv0 + duv * (s), 0.0).r)
#define RAY_AT(s) (1.0 / (k0 + dk * (s)))
  for (int i = 0; i <= n; i++) {
    float s = min((float(i) + jit) / float(n), 1.0); s *= mix(0.55, 1.0, s); float w = RAY_AT(s), z = DEPTH_AT(s), e = s; bool hit = w > z && min(w0, w) < z * 1.05 + 0.8;
    if (!hit && z > z0 * 1.3 && w0 <= z0) { // walked off the edge of something: had the ray already slipped behind it?
      float x = s0, y = s; for (int k = 0; k < 4; k++) { float m = (x + y) * 0.5; if (DEPTH_AT(m) > z0 * 1.3) y = m; else x = m; } if (RAY_AT(x) > DEPTH_AT(x)) { hit = true; e = x; } }
    if (hit) { for (int k = 0; k < 6; k++) { float m = (s0 + e) * 0.5; if (RAY_AT(m) > DEPTH_AT(m)) e = m; else s0 = m; }
      return vec4(textureLod(uLit, clamp(uv0 + duv * e, vec2(0.001), vec2(0.999)), 0.0).rgb, 1.0); }
    s0 = s; w0 = w; z0 = z;
  } return beside(P, a, v); }
void main() {
  ivec2 px = ivec2(gl_FragCoord.xy); float dz = texelFetch(uSceneDepth, px, 0).r; if (gl_FragCoord.z > dz) discard;
  vec3 eye = vPos - uCam; float dist = max(length(eye), 1e-5); vec3 dir = eye / dist, wp = vPos + uOrigin; int fd = int((vFace >> 24) & 7u); vec3 N = NRM[fd]; vec4 bn = blueNoise(px); vec2 uv = gl_FragCoord.xy / uRes; float fade, sky = vLight.r;
  vec3 up = skyLight(vec3(0.0, 1.0, 0.0)) * sky;
  if ((vFace & 255u) == 2u) { // the veil of light in a nether portal: violet currents that turn in and out of each other. From within there is nothing to see of it
    if (dot(dir, N) > 0.0) discard;
    vec2 q = vec2(dot(wp, TNG[fd]), dot(wp, BTG[fd])); if (fd == 1 || fd == 5) q.x = -q.x; float t = uTime * 0.16;
    vec2 w = vec2(vnoise(q * 1.3 + vec2(t, -t * 0.8)), vnoise(q * 1.3 + vec2(23.0 - t * 0.9, t))) - 0.5, p = q + w * 1.5; vec2 u = vec2(vnoise(p * 2.7 - t * 1.4), vnoise(p * 2.7 + vec2(41.0, 7.0) + t * 1.7)) - 0.5; p += u * 0.55;
    float a = vnoise(p * 3.1 + t), b = vnoise(p * 6.3 - t * 2.0), thread = pow(sat(1.0 - abs(a - b) * 2.6), 9.0), deep = smoothstep(0.25, 0.85, a * 0.7 + b * 0.3), facing = abs(dot(dir, N)), by = 0.55 + 3.0 * (luma(up) + 0.12 * luma(uLightColor) * sky);
    vec3 c = mix(vec3(0.075, 0.006, 0.22), vec3(0.34, 0.045, 0.92), deep) + vec3(0.95, 0.42, 1.75) * thread * (0.25 + 0.75 * deep); float cover = mix(0.94, 0.62 + 0.26 * deep, facing);
    vec2 off = w * 0.05 / max(dist * 0.35, 1.0); vec3 behind = textureLod(uLit, clamp(uv + off, vec2(0.001), vec2(0.999)), 0.0).rgb, air = airTransmittance(vPos, dir, dist); // the world beyond it swims
    o = vec4(((c * by * cover) + behind * (1.0 - cover) * vec3(0.72, 0.42, 1.0)) * air + airLight(dir) * (1.0 - air), 1.0); return;
  }
  if ((vFace & 255u) == 1u) { // window glass: streaked, slightly green, bright rims
    float edge = 0.0; uint cvx = (vFace >> 8) & 15u; vec4 e = vec4(vEdge.x, 1.0 - vEdge.x, vEdge.y, 1.0 - vEdge.y); for (int i = 0; i < 4; i++) if ((cvx & (1u << uint(i))) != 0u) edge = max(edge, smoothstep(0.045, 0.028, e[i]));
    vec2 q = vec2(dot(wp, TNG[fd]), dot(wp, BTG[fd])); vec3 n = normalize(N + TNG[fd] * (vnoise(q * 3.0) - 0.5) * 0.035 + BTG[fd] * (vnoise(q * 3.0 + 9.0) - 0.5) * 0.035); if (dot(n, dir) > 0.0) n = -n;
    float nv = sat(-dot(n, dir)), F = 0.04 + 0.96 * pow(1.0 - nv, 5.0); vec3 R = reflect(dir, n), refl = skyView(normalize(vec3(R.x, abs(R.y) + 0.02, R.z)), false) * sky * 0.9 + up * 0.03; vec4 s = trace(vPos + n * 0.02, R, bn.x); refl = mix(refl, s.rgb, s.a);
    float sh = shadowAt(vPos, n, bn.yz, 1.0, fade); vec3 hv = uLightDir - dir, H = dot(hv, hv) > 1e-8 ? normalize(hv) : n, sp = uLightColor * sh * D_GGX(sat(dot(n, H)), 0.012) * 0.02; vec3 rim = up * 0.35 + uLightColor * sh * 0.05 + indirect(n, sky, vLight.gba, vExtra.r, vExtra.g) * 0.3; float a = mix(F * 0.9 + 0.05, 0.55, edge);
    int dyed = int(vExtra.b * 255.0 + 0.5); // stained: what is behind it takes on its colour
    if (dyed > 0) { vec3 dye, through = stained(dyed, dye); o = vec4(textureLod(uLit, uv, 0.0).rgb * through * (1.0 - F) * (1.0 - 0.6 * edge) + refl * F + min(sp, vec3(20.0)) + dye * (up * 0.10 + uLightColor * sh * 0.012 + rim * (0.10 + 0.5 * edge)), 1.0); return; }
    o = vec4(refl * F + min(sp, vec3(20.0)) + rim * edge * 0.5 + vec3(0.6, 0.9, 0.8) * up * 0.012, a); return;
  }
  uint fl = uint(vExtra.b * 255.0 + 0.5); bool still = fl == 255u, falling = !still && (((vFace >> 27) & 3u) != 0u || fd != 2); if (still) fl = 119u; // still: in a tub or behind glass
  vec2 flow = vec2(float(fl & 15u), float(fl >> 4)) / 7.0 - 1.0; if (abs(flow.x) + abs(flow.y) < 0.08) flow = vec2(0.0);
  vec3 n; float foam = 0.0; bool below = uSubmerged > 0.5;
  if (falling && fd != 2) {
    vec2 q = vec2(dot(wp, TNG[fd]), wp.y); vec4 a = texture(uWave, vec2(q.x * 0.55, q.y * 0.11 + uTime * 0.52)), b = texture(uWave, vec2(q.x * 1.3 + 0.4, q.y * 0.23 + uTime * 0.83)); n = normalize(N + TNG[fd] * (a.r + b.r - 1.0) * 0.9 + vec3(0.0, 1.0, 0.0) * (a.g + b.g - 1.0) * 0.35); foam = smoothstep(0.52, 0.86, a.b * 0.55 + b.b * 0.55) * 0.75;
  } else if (still && fd != 2) n = normalize(N + (TNG[fd] * (vnoise(wp.xy * 2.0 + uTime * 0.2) - 0.5) + BTG[fd] * (vnoise(wp.zy * 2.0 - uTime * 0.17) - 0.5)) * 0.05);
  else {
    vec2 s = slope(wp.xz, dist);
    if (flow != vec2(0.0)) { // two phases of a pattern dragged along the current
      float p0 = fract(uTime * 0.55), p1 = fract(uTime * 0.55 + 0.5); vec2 f = flow * 1.5; vec4 a = texture(uWave, wp.xz * 0.35 - f * p0 * 0.35), b = texture(uWave, wp.xz * 0.35 + 0.37 - f * p1 * 0.35); vec4 m = mix(a, b, abs(p0 * 2.0 - 1.0)); s += (m.rg * 2.0 - 1.0) * 0.7 * length(flow); foam = smoothstep(0.62, 0.95, m.b + length(flow) * 0.12) * 0.55; }
    float calm = (below ? 0.42 : mix(0.25, 0.035, smoothstep(2.0, 150.0, dist))) * (1.0 + uWeather.w); s *= calm;
    if (uGround.z > 0.0 && !still && dist < 46.0) { vec2 c = climeAt(wp); s -= rings(wp.xz, uGround.z) * airy(wp + vec3(0.0, 0.4, 0.0), sky, dist) * c.y * (1.0 - c.x) * 0.34 * smoothstep(46.0, 10.0, dist); }
    n = normalize(vec3(-s.x, 1.0, -s.y)); }
  if (below) n = -n; if (dot(n, dir) > -0.02) n = normalize(n - dir * (dot(n, dir) + 0.02)); float nv = sat(-dot(n, dir));
  float sh = shadowAt(vPos, N, bn.yz, 1.0, fade); sh = mix(1.0, sh, fade) * cloudShadow(vPos) * smoothstep(0.02, 0.3, sky); vec3 L = uLightDir;
  if (below && fd != 2) { // a wall of water seen from inside: the room behind it, wavering
    vec2 b = vec2(dot(n + N, normalize(uRayR)), dot(n + N, normalize(uRayU))) * 0.035 / max(dist * 0.4, 1.0); float F = 0.02 + 0.98 * pow(1.0 - nv, 4.0); vec3 col = mix(textureLod(uLit, clamp(uv + b, vec2(0.001), vec2(0.999)), 0.0).rgb, seaLight(reflect(dir, n)), 0.12 + 0.75 * F); if (uVolOn > 0.5) col += textureLod(uVol, uv, 0.0).rgb; o = vec4(col, 1.0); return; }
  if (below) { // looking up through the surface: the world squeezed into Snell's window, a mirror of the deep around it
    float c = -dot(dir, n), k = 1.0 - 1.777 * (1.0 - c * c); vec3 R = reflect(dir, n); R.y = min(R.y, -0.02); vec4 m = trace(vPos + n * 0.05, normalize(R), bn.x); vec3 col = mix(seaLight(normalize(R)) * 1.15, m.rgb, m.a * 0.85);
    if (k > 0.0) { vec3 T = normalize(1.333 * dir + (1.333 * c - sqrt(k)) * n); T.y = max(T.y, 0.02); T = normalize(T); vec4 s = trace(vPos + T * 0.1, T, bn.x); float F = 0.02 + 0.98 * pow(1.0 - sqrt(k), 5.0); vec3 sun = uLightColor * sh * pow(sat(dot(T, L)), 260.0) * 2.2; col = mix(mix(skyView(T, true) * smoothstep(0.0, 0.5, sky), s.rgb, s.a) * vec3(0.86, 0.97, 0.95) + min(sun, vec3(60.0)), col, sat(F)); }
    vec3 T = exp(-dist * SEA_VIEW); col = col * T + seaLight(dir) * (1.0 - T); if (uVolOn > 0.5) col += textureLod(uVol, uv, 0.0).rgb; o = vec4(col, 1.0); return; }
  // what lies beneath, bent by the waves and swallowed by depth
  float z0 = viewZ(gl_FragCoord.z), zs = viewZ(dz), thick0 = (zs - z0) * dist / z0; vec2 bend = vec2(dot(n - N, normalize(uRayR)), dot(n - N, normalize(uRayU))) * min(thick0, 3.0) * 0.22 / max(z0, 1.0), ruv = clamp(uv + bend, vec2(0.001), vec2(0.999)); float rd = textureLod(uSceneDepth, ruv, 0.0).r; if (viewZ(rd) < z0 + 0.02 || (fd == 2 && uCam.y + rayAt(ruv).y * viewZ(rd) > vPos.y)) { ruv = uv; rd = dz; } // nothing that stands out of the water is seen through it
  float zr = viewZ(rd); vec3 S = uCam + rayAt(ruv) * zr; float thick = rd >= 1.0 ? 60.0 : distance(S, vPos), deep = max(vPos.y - S.y, 0.0); vec3 refr = textureLod(uLit, ruv, 0.0).rgb; const vec3 SIG = vec3(0.42, 0.088, 0.070);
  vec3 sn; float sr; int sc; unpackNR(textureLod(uSceneNormal, ruv, 0.0), sn, sr, sc); refr *= 1.0 + (caustics(S + uOrigin) * 2.6 - 0.30) * smoothstep(0.35, 0.8, sn.y) * sh * exp(-deep * 0.30) * smoothstep(0.0, 0.35, deep) * smoothstep(70.0, 20.0, dist); vec3 Tr = exp(-SIG * (thick + deep * 0.8)), glow = vec3(0.012, 0.074, 0.080) * (uLightColor * sh * (0.10 + 0.18 * L.y) + up * 0.95); vec3 body = refr * Tr + glow * (1.0 - Tr);
  // mirrored world
  float F = 0.02 + 0.98 * pow(1.0 - nv, 5.0); vec3 R = reflect(dir, n); if (R.y < 0.01 && fd == 2) R = normalize(vec3(R.x, 0.01, R.z)); vec3 refl = skyView(R, false) * smoothstep(0.0, 0.45, sky) + up * 0.02; vec4 s = trace(vPos + n * 0.03, R, bn.x); refl = mix(refl, s.rgb, s.a);
  vec3 col = mix(body, refl, F); float rough = mix(0.055, 0.16, smoothstep(10.0, 300.0, dist)); vec3 hv = L - dir, H = dot(hv, hv) > 1e-8 ? normalize(hv) : n; float nl = sat(dot(n, L)); vec3 sp = uLightColor * sh * D_GGX(sat(dot(n, H)), rough * rough + 0.0012) * V_Smith(max(nv, 0.05), nl, rough) * F_Schlick(vec3(0.02), sat(dot(H, -dir))).x * nl; col += min(sp, vec3(90.0));
  // foam gathers where the water thins out against the shore
  float rim = smoothstep(0.42, 0.02, deep) * smoothstep(1.5, 0.15, thick); if (sc == C_FUR) rim *= 0.5 * smoothstep(0.05, 0.0, deep); else if (sc == C_FOLIAGE) rim *= 0.15 * smoothstep(0.08, 0.0, deep); vec4 fw = texture(uWave, wp.xz * 0.38 + uTime * vec2(0.013, 0.009)); if (fd == 2) foam = max(foam, smoothstep(0.66, 1.02, fw.b * 0.75 + rim * 0.42 + 0.05 * sin(uTime * 1.3 + wp.x + wp.z)) * rim); foam *= smoothstep(120.0, 40.0, dist);
  vec3 white = (uLightColor * sh * (0.3 + 0.7 * max(dot(N, L), 0.0)) / PI + indirect(N, sky, vLight.gba, vExtra.r, vExtra.g)) * 0.78; if (still) foam = 0.0; col = mix(col, white, sat(foam) * 0.82); col += FIRE * sq(vExtra.r) * vExtra.r * 0.35;
  if (uTorch.w > 0.0) { vec3 l = uTorchAt - eye; float ld = length(l); col += uTorch.rgb * sq(sat(1.0 - ld / uTorch.w)) * (0.02 + 0.6 * pow(sat(dot(n, normalize(l / ld - dir))), 60.0)); }
  col = applyAir(col, vPos, dir, dist); if (uVolOn > 0.5) col += textureLod(uVol, uv, 0.0).rgb; o = vec4(col, 1.0);
}`;

/**
 * The same for a headset, see eyes.ts. There is no picture of what lies beneath that could be bent, so the surface is laid over it, the thicker the deeper the water is
 * there (which only this shader wants to know), and what stands on the shore is not mirrored, only the sky.
 */
export const LEAN_WATER = STAINED + /* glsl */ `
in vec3 vPos; in vec2 vEdge; in vec4 vLight; in vec4 vExtra; flat in uint vFace; out vec4 o; uniform vec4 uTorch; uniform vec3 uTorchAt;
vec2 slope(vec2 p, float dist) {
  vec2 a = texture(uWave, p * 0.055 + uTime * vec2(0.0065, 0.0048)).rg * 2.0 - 1.0, b = texture(uWave, vec2(p.y, -p.x) * 0.145 + uTime * vec2(-0.013, 0.010)).rg * 2.0 - 1.0, c = texture(uWave, p * 0.43 + uTime * vec2(0.031, -0.024)).rg * 2.0 - 1.0;
  return a * 0.42 + vec2(-b.y, b.x) * 0.36 + c * 0.24 * smoothstep(60.0, 8.0, dist); }
// c: light, times how much of the surface it covers
void lay(vec3 c, float a) { float k = clamp(a, 0.08, 1.0); o = vec4(shown(c / k) * k, a); }
void main() {
  vec3 eye = vPos - uCam; float dist = max(length(eye), 1e-5); vec3 dir = eye / dist, wp = vPos + uOrigin; int fd = int((vFace >> 24) & 7u); vec3 N = NRM[fd], L = uLightDir; float fade, sky = vLight.r; vec3 up = skyLight(vec3(0.0, 1.0, 0.0)) * sky;
  if ((vFace & 255u) == 2u) { // the veil of light in a nether portal: violet currents that turn in and out of each other. From within there is nothing to see of it
    if (dot(dir, N) > 0.0) discard;
    vec2 q = vec2(dot(wp, TNG[fd]), dot(wp, BTG[fd])); if (fd == 1 || fd == 5) q.x = -q.x; float t = uTime * 0.16;
    vec2 w = vec2(vnoise(q * 1.3 + vec2(t, -t * 0.8)), vnoise(q * 1.3 + vec2(23.0 - t * 0.9, t))) - 0.5, p = q + w * 1.5; vec2 u = vec2(vnoise(p * 2.7 - t * 1.4), vnoise(p * 2.7 + vec2(41.0, 7.0) + t * 1.7)) - 0.5; p += u * 0.55;
    float a = vnoise(p * 3.1 + t), b = vnoise(p * 6.3 - t * 2.0), thread = pow(sat(1.0 - abs(a - b) * 2.6), 9.0), deep = smoothstep(0.25, 0.85, a * 0.7 + b * 0.3), facing = abs(dot(dir, N)), by = 0.55 + 3.0 * (luma(up) + 0.12 * luma(uLightColor) * sky);
    vec3 c = mix(vec3(0.075, 0.006, 0.22), vec3(0.34, 0.045, 0.92), deep) + vec3(0.95, 0.42, 1.75) * thread * (0.25 + 0.75 * deep); float cover = mix(0.94, 0.62 + 0.26 * deep, facing);
    lay(c * by * cover, cover); return;
  }
  if ((vFace & 255u) == 1u) { // window glass: streaked, slightly green, bright rims
    float edge = 0.0; uint cvx = (vFace >> 8) & 15u; vec4 e = vec4(vEdge.x, 1.0 - vEdge.x, vEdge.y, 1.0 - vEdge.y); for (int i = 0; i < 4; i++) if ((cvx & (1u << uint(i))) != 0u) edge = max(edge, smoothstep(0.045, 0.028, e[i]));
    vec2 q = vec2(dot(wp, TNG[fd]), dot(wp, BTG[fd])); vec3 n = normalize(N + TNG[fd] * (vnoise(q * 3.0) - 0.5) * 0.035 + BTG[fd] * (vnoise(q * 3.0 + 9.0) - 0.5) * 0.035); if (dot(n, dir) > 0.0) n = -n;
    float nv = sat(-dot(n, dir)), F = 0.04 + 0.96 * pow(1.0 - nv, 5.0), sh = shadowAt(vPos, n, vec2(0.0), 1.0, fade), a = mix(F * 0.9 + 0.05, 0.55, edge); vec3 R = reflect(dir, n), hv = L - dir, H = dot(hv, hv) > 1e-8 ? normalize(hv) : n, sp = uLightColor * sh * D_GGX(sat(dot(n, H)), 0.012) * 0.02, rim = up * 0.35 + uLightColor * sh * 0.05 + indirect(n, sky, vLight.gba, vExtra.r, vExtra.g) * 0.3;
    int dyed = int(vExtra.b * 255.0 + 0.5); vec3 body = vec3(0.6, 0.9, 0.8) * up * 0.012; if (dyed > 0) { vec3 dye; stained(dyed, dye); body = dye * (up * 0.30 + uLightColor * sh * 0.03 + rim * 0.15); a = max(a, 0.62); }
    lay((skyView(normalize(vec3(R.x, abs(R.y) + 0.02, R.z)), false) * sky * 0.9 + up * 0.03) * F + min(sp, vec3(20.0)) + rim * edge * 0.5 + body, a); return;
  }
  uint fl = uint(vExtra.b * 255.0 + 0.5); bool still = fl == 255u, falling = !still && (((vFace >> 27) & 3u) != 0u || fd != 2), below = uSubmerged > 0.5; if (still) fl = 119u;
  vec2 flow = vec2(float(fl & 15u), float(fl >> 4)) / 7.0 - 1.0; if (abs(flow.x) + abs(flow.y) < 0.08) flow = vec2(0.0); vec3 n; float foam = 0.0, deep = still ? 0.5 : fd == 2 ? vExtra.a * 15.0 : 0.7;
  if (falling && fd != 2) {
    vec2 q = vec2(dot(wp, TNG[fd]), wp.y); vec4 a = texture(uWave, vec2(q.x * 0.55, q.y * 0.11 + uTime * 0.52)), b = texture(uWave, vec2(q.x * 1.3 + 0.4, q.y * 0.23 + uTime * 0.83)); n = normalize(N + TNG[fd] * (a.r + b.r - 1.0) * 0.9 + vec3(0.0, 1.0, 0.0) * (a.g + b.g - 1.0) * 0.35); foam = smoothstep(0.52, 0.86, a.b * 0.55 + b.b * 0.55) * 0.75;
  } else if (still && fd != 2) n = N;
  else {
    vec2 s = slope(wp.xz, dist);
    if (flow != vec2(0.0)) { float p0 = fract(uTime * 0.55), p1 = fract(uTime * 0.55 + 0.5); vec2 f = flow * 1.5; vec4 a = texture(uWave, wp.xz * 0.35 - f * p0 * 0.35), b = texture(uWave, wp.xz * 0.35 + 0.37 - f * p1 * 0.35), m = mix(a, b, abs(p0 * 2.0 - 1.0)); s += (m.rg * 2.0 - 1.0) * 0.7 * length(flow); foam = smoothstep(0.62, 0.95, m.b + length(flow) * 0.12) * 0.55; }
    s *= (below ? 0.42 : mix(0.25, 0.035, smoothstep(2.0, 150.0, dist))) * (1.0 + uWeather.w);
    if (uGround.z > 0.0 && !still && dist < 30.0) { vec2 c = climeAt(wp); s -= rings(wp.xz, uGround.z) * airy(wp + vec3(0.0, 0.4, 0.0), sky, dist) * c.y * (1.0 - c.x) * 0.34 * smoothstep(30.0, 8.0, dist); }
    n = normalize(vec3(-s.x, 1.0, -s.y)); }
  if (below) n = -n; if (dot(n, dir) > -0.02) n = normalize(n - dir * (dot(n, dir) + 0.02)); float nv = sat(-dot(n, dir));
  float sh = shadowAt(vPos, N, vec2(0.0), 1.0, fade); sh = mix(1.0, sh, fade) * cloudShadow(vPos) * smoothstep(0.02, 0.3, sky);
  if (below && fd != 2) { float F = 0.02 + 0.98 * pow(1.0 - nv, 4.0); lay(seaLight(reflect(dir, n)) * (0.12 + 0.75 * F), 0.12 + 0.75 * F); return; } // a wall of water seen from inside
  if (below) { // looking up through the surface: the world squeezed into Snell's window, a mirror of the deep around it
    float c = -dot(dir, n), k = 1.0 - 1.777 * (1.0 - c * c), a = 1.0; vec3 R = reflect(dir, n); R.y = min(R.y, -0.02); vec3 col = seaLight(normalize(R)) * 1.15, T = exp(-dist * SEA_VIEW);
    if (k > 0.0) { vec3 t = normalize(1.333 * dir + (1.333 * c - sqrt(k)) * n); t.y = max(t.y, 0.02); t = normalize(t); float F = sat(0.02 + 0.98 * pow(1.0 - sqrt(k), 5.0)); col = mix(skyView(t, true) * smoothstep(0.0, 0.5, sky) * vec3(0.86, 0.97, 0.95) + min(uLightColor * sh * pow(sat(dot(t, L)), 260.0) * 2.2, vec3(60.0)), col, F); a = mix(0.55, 1.0, F); }
    lay((col * T + seaLight(dir) * (1.0 - T)) * a, a); return; }
  // how much of the light from the ground gets through to the eye, and what the water adds
  const vec3 SIG = vec3(0.42, 0.088, 0.070); float bent = sqrt(1.0 - (1.0 - nv * nv) / 1.777), F = 0.02 + 0.98 * pow(1.0 - nv, 5.0); vec3 Tr = exp(-SIG * deep * (1.0 / bent + 0.8)), glow = vec3(0.012, 0.074, 0.080) * (uLightColor * sh * (0.10 + 0.18 * L.y) + up * 0.95);
  float through = dot(Tr, vec3(0.30, 0.45, 0.25)) * (1.0 - F); vec3 R = reflect(dir, n); if (R.y < 0.01 && fd == 2) R = normalize(vec3(R.x, 0.01, R.z)); vec3 shore = vec3(0.030, 0.042, 0.022) * (up + uLightColor * 0.22), // nobody looks what stands on the other side, but where a ray leaves so flat something mostly does
    col = glow * (1.0 - Tr) * (1.0 - F) + (mix(skyView(R, false), shore, 0.7 * smoothstep(0.36, 0.05, R.y)) * smoothstep(0.0, 0.45, sky) + up * 0.02) * F;
  float rough = mix(0.075, 0.16, smoothstep(10.0, 300.0, dist)); vec3 hv = L - dir, H = dot(hv, hv) > 1e-8 ? normalize(hv) : n; float nl = sat(dot(n, L)); vec3 sp = uLightColor * sh * D_GGX(sat(dot(n, H)), rough * rough + 0.0012) * V_Smith(max(nv, 0.05), nl, rough) * F_Schlick(vec3(0.02), sat(dot(H, -dir))).x * nl; col += min(sp, vec3(90.0));
  vec4 fw = texture(uWave, wp.xz * 0.38 + uTime * vec2(0.013, 0.009)); float rim = smoothstep(1.1, 0.25, deep); if (fd == 2 && !still) foam = max(foam, smoothstep(0.66, 1.02, fw.b * 0.75 + rim * 0.36 + 0.05 * sin(uTime * 1.3 + wp.x + wp.z)) * rim); foam = sat(foam * smoothstep(120.0, 40.0, dist)) * (still ? 0.0 : 0.82);
  col = mix(col, (uLightColor * sh * (0.3 + 0.7 * max(dot(N, L), 0.0)) / PI + indirect(N, sky, vLight.gba, vExtra.r, vExtra.g)) * 0.78, foam) + FIRE * sq(vExtra.r) * vExtra.r * 0.35; float a = 1.0 - through * (1.0 - foam);
  if (uTorch.w > 0.0) { vec3 l = uTorchAt - eye; float ld = length(l); col += uTorch.rgb * sq(sat(1.0 - ld / uTorch.w)) * (0.02 + 0.6 * pow(sat(dot(n, normalize(l / ld - dir))), 60.0)); }
  vec3 air = airTransmittance(vPos, dir, dist); lay(col * air + airLight(dir) * (1.0 - air) * a, a);
}`;

/** Water and glass, drawn over the lit opaque scene. */
export function fluidMaterial(sky: Atmosphere, shadows: Shadows, wave: THREE.Texture, taps: THREE.IUniform): THREE.RawShaderMaterial {
  const t = (): THREE.IUniform => ({ value: null });
  return shader('water', VS, FS, { ...sky.u, ...shadows.u, uShadowTaps: taps, uScale: { value: 1 / GRID }, uSceneDepth: t(), uSceneNormal: t(), uLit: t(), uVol: t(), uVolOn: { value: 1 }, uWave: { value: wave }, uSteps: { value: 28 } }, {
    side: THREE.DoubleSide, depthWrite: true, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}

export function bindFluid(m: THREE.RawShaderMaterial, d: Deferred) {
  m.uniforms.uSceneDepth!.value = d.gbuffer.depthTexture;
  m.uniforms.uSceneNormal!.value = d.gbuffer.textures[1];
  m.uniforms.uLit!.value = d.lit.texture;
  m.uniforms.uVol!.value = d.vol.texture;
  m.uniforms.uVolOn!.value = d.q.vol.value > 0 ? 1 : 0;
}
