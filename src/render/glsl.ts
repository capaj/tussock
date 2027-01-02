/** GLSL shared by every shader of the renderer. */
export const HEAD = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler3D;
precision highp sampler2DArray;
#define PI 3.14159265359
#define sat(x) clamp(x, 0.0, 1.0)
`;

export const COMMON = /* glsl */ `
uniform float uTime;
uniform int uFrame;
uniform vec3 uCam;        // camera position in render space (world minus floating origin)
uniform vec3 uOrigin;     // floating origin, wrapped to 4096 so world aligned patterns stay precise
uniform mat4 uViewProj;   // jittered
uniform mat4 uInvViewProj;
uniform vec2 uRes;
uniform vec4 uWind;       // xy direction, z strength, w gust phase
uniform float uGlass;     // 1 while the picture in a mirror is drawn
uniform vec3 uLightDir;   // towards the sun, or the moon at night
uniform vec3 uLightColor;
uniform sampler2D uAmbient; // 0 sky up, 1 sky horizon, 2 ground bounce, 3 average
uniform sampler2D uBlue;
uniform sampler2D uNoise;
uniform vec4 uWeather;    // how far the sky has closed, how much comes down, how black it is, how rough the water is
uniform vec4 uFlash;      // lightning: from where, and how bright
uniform vec3 uDeep;       // light that is everywhere

float sq(float x) { return x * x; }
vec3 sq3(vec3 x) { return x * x; }
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

uint hashU(uvec3 p) {
  uint h = p.x * 0x27d4eb2du ^ p.y * 0x165667b1u ^ p.z * 0x9e3779b1u;
  h = (h ^ (h >> 15)) * 0x2c1b3c6du;
  h = (h ^ (h >> 12)) * 0x297a2d39u;
  return h ^ (h >> 15);
}
vec4 hash4(uint h) { return vec4(h & 255u, (h >> 8) & 255u, (h >> 16) & 255u, h >> 24) / 255.0; }
vec4 hashCell(vec3 c) { return hash4(hashU(uvec3(ivec3(c) + 65536))); }

// smooth value noise; the lattice lives in a texture, so the filter hardware does the interpolation
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); return textureLod(uNoise, (i + f * f * (3.0 - 2.0 * f) + 0.5) / 256.0, 0.0).r; }

vec4 blueNoise(ivec2 p) {
  vec4 b = texelFetch(uBlue, p & 63, 0);
  return fract(b + float(uFrame & 63) * vec4(0.61803398875, 0.7548776662, 0.5698402910, 0.8191725134));
}

vec2 octEnc(vec3 n) {
  n /= abs(n.x) + abs(n.y) + abs(n.z);
  vec2 e = n.z >= 0.0 ? n.xy : (1.0 - abs(n.yx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.y >= 0.0 ? 1.0 : -1.0);
  return e * 0.5 + 0.5;
}
vec3 octDec(vec2 e) {
  e = e * 2.0 - 1.0;
  vec3 n = vec3(e, 1.0 - abs(e.x) - abs(e.y));
  float t = max(-n.z, 0.0);
  n.xy += vec2(n.x >= 0.0 ? -t : t, n.y >= 0.0 ? -t : t);
  return normalize(n);
}

// surface classes understood by the lighting pass
#define C_SOLID 0
#define C_FOLIAGE 1
#define C_FUR 2
#define C_METAL 3
#define C_VIEW 4
#define C_SNOW 5
#define C_VIEWFUR 6
#define C_VIEWMETAL 7
#define SUNK 0.31 // fur has one roughness; its slot holds how many metres a strand sits below the surface that casts the shadow of the coat
#define IS_VIEW(c) ((c) == C_VIEW || (c) == C_VIEWFUR || (c) == C_VIEWMETAL)

// normal as 2 x 12 bit octahedral, roughness 5 bit, class 3 bit
vec4 packNR(vec3 n, float rough, int cls) {
  uvec2 e = uvec2(octEnc(n) * 4095.0 + 0.5);
  uint r = uint(sat(rough) * 31.0 + 0.5);
  return vec4(e.x >> 4, ((e.x & 15u) << 4) | (e.y >> 8), e.y & 255u, (r << 3) | uint(cls)) / 255.0;
}
void unpackNR(vec4 t, out vec3 n, out float rough, out int cls) {
  uvec4 b = uvec4(t * 255.0 + 0.5);
  n = octDec(vec2((b.x << 4) | (b.y >> 4), ((b.y & 15u) << 8) | b.z) / 4095.0);
  rough = float(b.w >> 3) / 31.0;
  cls = int(b.w & 7u);
}

// light arriving indirectly at a surface: sky, one bounce of coloured light, fire and crystal light
vec3 skyLight(vec3 n) {
  vec3 up = texelFetch(uAmbient, ivec2(0, 0), 0).rgb, side = texelFetch(uAmbient, ivec2(1, 0), 0).rgb;
  return mix(side, up, sat(n.y * 0.5 + 0.5));
}
vec3 bounceLight() { return texelFetch(uAmbient, ivec2(2, 0), 0).rgb; }
const vec3 FIRE = vec3(1.0, 0.46, 0.15);
uniform vec3 uCool; // the colour of crystal light
vec3 indirect(vec3 n, float sky, vec3 bounceEnc, float warm, float cool) {
  vec3 bounce = bounceEnc * bounceEnc / 1.6;
  float flick = 0.94 + 0.06 * sin(uTime * 9.0 + sin(uTime * 13.7) * 1.4);
  return skyLight(n) * sky + bounceLight() * bounce + FIRE * (warm * warm * (0.25 + 0.75 * warm * warm) * 3.4 * flick) + uCool * (cool * cool * 1.5) + uDeep * (1.0 + 0.30 * n.y + 0.12 * n.x);
}
// Metal has no colour of its own but mirrors what is around it. Under the open sky that is the sky, see deferred.ts; in a house or a cave it is a room
// somewhat darker at the floor, uneven all over, with a lamp here and there. v: towards the eye
vec3 gleam(vec3 n, vec3 v, float rough, float sky, vec3 bounceEnc, float warm, float cool) {
  vec3 r = reflect(-v, n); float roof = 1.0 - sat(sky * 1.7), sharp = mix(70.0, 5.0, sat(rough * 1.6));
  vec3 l = indirect(r, sky * 0.10, bounceEnc * mix(0.32, 1.0, roof), warm * mix(0.6, 1.0, roof), cool); l = mix(l, vec3(luma(l)), 0.14);
  float room = mix(0.16, 1.08, smoothstep(-0.80, 0.50, r.y)) * mix(0.30 + 1.40 * vnoise(r.xz * 2.7 + r.y * 1.9 + 5.0), 1.0, sat(rough * 1.1));
  return l * (room + (pow(sat(dot(r, vec3(0.48, 0.68, 0.55))), sharp) * 3.2 + pow(sat(dot(r, vec3(-0.66, 0.42, -0.62))), sharp) * 2.0) * mix(1.0, 0.45, sat(rough * 1.6)));
}

// wind: large rolling gusts plus flutter, evaluated in world space
vec3 windAt(vec2 p) {
  vec2 q = p * 0.045 - uWind.xy * uWind.w * 0.22;
  float g = vnoise(q) * 0.65 + vnoise(q * 2.7 + 9.0) * 0.35;
  g = smoothstep(0.18, 0.95, g);
  return vec3(uWind.xy * (0.18 + g * 0.95) * uWind.z, g);
}
`;

/** What the weather leaves on the land. */
export const WEATHERED = /* glsl */ `
uniform sampler2D uLand; uniform vec4 uGround; // the maps of the land, see weather.ts; wet, white, rings, how far the roofs are known
vec2 roofOver(vec2 w) { return texelFetch(uLand, ivec2(floor(w)) & 255, 0).rg * vec2(255.0, 1.0); } // the highest block that keeps rain off, and how much of it is filled
// 1 where nothing keeps rain and snow off a point; far away only the light of the sky tells. w: place in the world, d: how far away
float airy(vec3 w, float occ, float d) { float near = step(roofOver(w.xz).x + 0.35, w.y), far = smoothstep(uGround.w - 26.0, uGround.w, d); return mix(near, smoothstep(0.72, 0.92, occ), far); }
// x: 0 rain .. 1 snow, y: 0 where nothing ever comes down
vec2 climeAt(vec3 w) { vec2 c = textureLod(uLand, w.xz / 4096.0, 0.0).ba; return vec2(smoothstep(-2.5, 2.5, w.y - c.x * 255.0 + (vnoise(w.xz * 0.11 + 5.0) - 0.5) * 7.0), c.y); }
// rings where drops hit, as a slope
vec2 rings(vec2 p, float much) {
  vec2 s = vec2(0.0);
  for (int i = 0; i < 2; i++) {
    vec2 q = p * (i == 0 ? 1.9 : 3.1) + float(i) * 7.3, c = floor(q), f = fract(q); vec4 h = hash4(hashU(uvec3(ivec3(ivec2(c), i * 57) + 40000))); float t = uTime * (1.3 + 0.8 * h.z) + h.w; vec4 g = hash4(hashU(uvec3(ivec3(ivec2(c), int(floor(t)) * 3 + i) + 90000)));
    if (g.z > much) continue; vec2 d = f - 0.32 - 0.36 * g.xy; float l = length(d), age = fract(t), x = (l - age * 0.30) * 17.0; s += d / max(l, 1e-3) * sin(x * 2.2) * exp(-x * x) * sq(1.0 - age);
  }
  return s; }
`;

/** Looking around below the surface of a lake. Needs the wave texture. */
export const DIVE = /* glsl */ `
uniform sampler2D uWave; uniform float uSubmerged, uWaterTop;
const vec3 SEA_VIEW = vec3(0.27, 0.058, 0.046), SEA_DOWN = vec3(0.17, 0.034, 0.028); // absorption per metre along the view and on the way down
// where the sunlight that reaches a point came through the surface
vec2 seaEntry(vec3 w) { vec2 h = uLightDir.xz / 1.333; return w.xz + h / sqrt(max(1.0 - dot(h, h), 0.05)) * max(uWaterTop - w.y, 0.0); }
// light gathered by the waves overhead; the tilt keeps steep walls from showing bare stripes
vec2 waves(vec3 w) { return (seaEntry(w) + vec2(0.62, 0.41) * max(uWaterTop - w.y, 0.0)) * 0.155; }
float gathered(vec2 p, float d) {
  float a = texture(uWave, p + uTime * vec2(0.021, 0.013)).b, b = texture(uWave, p * 1.37 - uTime * vec2(0.017, 0.022)).b, c = texture(uWave, p * 2.9 + uTime * vec2(0.03, -0.02)).b;
  return pow(sat(1.0 - abs(a - b) * 4.6), mix(6.5, 3.0, sat(d / 16.0))) * (0.6 + 0.9 * c) * 2.3 * exp(-d * 0.05); }
float ripples(vec3 w) { return gathered(waves(w), max(uWaterTop - w.y, 0.0)); }
// beams between the waves
float shafts(vec3 w) { vec2 p = seaEntry(w) * 0.05; float a = texture(uWave, p + uTime * vec2(0.0042, 0.0028)).b, b = texture(uWave, p * 1.83 - uTime * vec2(0.0035, 0.005)).b; return 0.10 + 2.6 * smoothstep(0.50, 0.78, a * 0.55 + b * 0.45); }
// colour of open water in a direction
vec3 seaLight(vec3 v) {
  float d = max(uWaterTop - uCam.y, 0.0), up = sat(v.y * 0.5 + 0.5), day = luma(uLightColor) * (0.35 + 0.65 * sat(uLightDir.y)) * 0.34 + luma(texelFetch(uAmbient, ivec2(0, 0), 0).rgb) * 0.55;
  vec3 c = mix(vec3(0.0035, 0.021, 0.030), vec3(0.018, 0.112, 0.118), up * up); return c * (1.0 + 1.4 * pow(sat(dot(v, uLightDir) * 0.5 + 0.5), 7.0)) * (day + 0.02) * exp(-d * SEA_DOWN * 1.1); }
`;

/** Cook-Torrance pieces used by the lighting, water and fur code. */
export const BRDF = /* glsl */ `
float D_GGX(float nh, float a) { float a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (PI * d * d + 1e-6); }
float V_Smith(float nv, float nl, float a) { float k = a * 0.5; return 0.25 / ((nv * (1.0 - k) + k) * (nl * (1.0 - k) + k) + 1e-5); }
vec3 F_Schlick(vec3 f0, float c) { float f = pow(1.0 - c, 5.0); return f0 + (1.0 - f0) * f; }
vec3 envBRDF(vec3 f0, float rough, float nv) {
  vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a004 = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  vec2 ab = vec2(-1.04, 1.04) * a004 + r.zw;
  return f0 * ab.x + ab.y;
}
`;

export const FULLSCREEN_VS = /* glsl */ `
precision highp float;
out vec2 vUv;
void main() {
  vUv = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(vUv * 2.0 - 1.0, 0.0, 1.0);
}`;
