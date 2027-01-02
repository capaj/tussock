import { MATERIALS, mat } from '../data/materials.ts';
const ODD: ReadonlySet<number> = new Set([...MATERIALS.flatMap((m, i) => (m.metal ? [i] : [])), ...['crystal', 'glowstone', 'sculk', 'thrum', 'thrum_ore', 'aurorite_ore', 'wallpaper', 'rug_oriental', 'rug_kilim'].map(mat)]);

// The land for the chip of a headset.
//
// One shader knows everything that a block can be: lava and lamps, rugs and armchairs, pictures on the wall, cracks. A big graphics card does not mind. The chip of a headset pays for all
// of that at every point, whatever lies there, and the ground took more than half of its time. But nearly all that one sees of the land is plain: earth, rock, wood, grass from above, leaves.
// That gets a shader of its own here, which does no more than it has to. The light is reckoned at the corners of a block, by the rules of deferred.ts, and what is left for a point is what
// makes it look like something: two pictures of the material, the bevel along the edges, one look into the map of the shadows and the glint of the sun. Whatever is not plain is left out,
// and drawn by the shader that knows everything.

const WORDS = Math.ceil(MATERIALS.length / 32);
/** For both shaders: which squares belong to the one that knows everything. Those of the block that somebody is breaking do as well, for the cracks. */
export const ODDITY = /* glsl */ `
uniform vec4 uAt; const uint ODD[${WORDS}] = uint[${WORDS}](${Array.from({ length: WORDS }, (_, i) => `${[...ODD].filter((l) => l >> 5 === i).reduce((m, l) => (m | (1 << (l & 31))) >>> 0, 0)}u`).join(', ')});
bool odd(vec3 w) {
  int layer = int(aFace & 255u), dir = int((aFace >> 24) & 7u); if (aPos.w > 1023.5 || (aFace >> 30) != 0u || aExtra.b > 0.0 || ((ODD[layer >> 5] >> uint(layer & 31)) & 1u) != 0u) return true;
#ifndef LOD
  if (uAt.w > 0.01) { int packed = int(aPos.w + 0.5); vec2 to = vec2(((aFace >> 16) & 15u) + 1u, ((aFace >> 20) & 15u) + 1u) / 32.0 - vec2(packed & 31, (packed >> 5) & 31) / 16.0; vec3 l = w + TNG[dir] * to.x + BTG[dir] * to.y - NRM[dir] * 0.02 - uAt.xyz; return all(greaterThan(l, vec3(0.0))) && all(lessThan(l, vec3(1.0))); }
#endif
  return false; }
`;
/** Puts a corner where nobody sees it. */
export const AWAY = '{ gl_Position = vec4(0.0, 0.0, 2.0, 1.0); return; }';

/** For the corners: everything that changes slowly. */
export const GROUND_LIGHT = /* glsl */ `
uniform mat4 uShadowMat[4]; uniform vec4 uShadowInfo[4]; uniform float uEyeGain, uPix; uniform sampler2D uEyeMeter; uniform vec2 uDetailEnd;
out vec4 vPlace;  // where in the picture of the material, and another place for the rim of grass and for leaves
out vec3 vShade;  // where to look into the map of the shadows
out vec3 vRim;    // how far it is to two of the edges, and how close the water is
out vec4 vHue;    // what the material is dyed with, and how much of the sky is to be seen
out vec4 vAll;    // light from all around, and by how much it changes with the tilt of the surface
out vec4 vSun;    // light of the sun, and how it shines through leaves from behind
out vec4 vView;   // the way to the eye, and how much a surface mirrors under this angle
out vec3 vSky;    // what it mirrors of the sky
out vec3 vAir;    // the haze
out vec3 vFlame;  // the way to the torch in the hand
out vec3 vBounce; // light thrown back by the sunny ground around, as its square root
flat out vec4 vWhat; // which material, whether it is grass from above, 4 = leaves and 1 to 3 = what hangs over the rim, whether every block shows a part of its own
flat out vec4 vTo;   // the way to the sun in the frame of the picture, and how far light reaches around
flat out vec4 vUp;   // the way up in that frame, how wide the pupils are
flat out vec4 vFar;  // how long the two edges are; of leaves how lumpy they look far away, of anything else the tone
#ifdef LOD
out vec3 vWide;   // the same as vShade in the widest of the maps
out vec4 vCell;   // which block of this big square it is, how different they are, how light it is where no map reaches
#else
flat out vec4 vEnds; // for each of the edges 1 if the block ends there, -1 if another one rises
// Turns what is known about the four edges into the frame of the picture, which may be turned and mirrored
vec4 along(vec4 e, bool turned, bool flip) { if (turned) e = e.wzxy; return flip ? e.yxzw : e; }
#endif
#ifdef WET
out vec4 vWeather; // how white and how wet it is, chance for the patches, how well snow lies on leaves
out vec4 vLand;    // where in the world, chance for the puddles, how well one sees rings in them
#endif
#ifdef DIVE
out vec4 vSea;     // where its light came through the waves, how deep it lies, whether it does at all
#endif
vec3 seen(vec3 at, int i, vec2 corner) { vec3 s = (uShadowMat[i] * vec4(at, 1.0)).xyz * 0.5 + 0.5; return vec3(corner + s.xy * 0.5, s.z - uShadowInfo[i].y * 0.7 / uShadowInfo[i].x); }
void lighten(vec3 w) {
  int layer = int(aFace & 255u), dir = int((aFace >> 24) & 7u), fringe = int((aFace >> 27) & 3u); bool turned = ((aFace >> 29) & 1u) != 0u, grass = layer == L_GRASS, leafy = layer >= L_LEAF0 && layer <= L_NEST, snow = layer == L_SNOW;
  vec3 N = NRM[dir], T = TNG[dir], B = BTG[dir], X = turned ? -B : T, Y = turned ? T : B, wp = w + uOrigin; vec4 info = uLayer[layer]; bool cropped = info.y > 0.5; vec2 st = vec2(dot(wp, T), dot(wp, B)), uv = vec2(st.x, -st.y); if (turned) uv = vec2(-uv.y, uv.x); uv *= info.x;
#ifdef LOD
  // somewhere in the block at this corner
  int k = gl_VertexID & 3; vec3 mid = T * (k == 1 || k == 2 ? -0.5 : 0.5) + B * (k > 1 ? -0.5 : 0.5); bool sea = wp.y >= 60.0; vec2 cells = st; vPlace = vec4(uv, 0.0, 0.0);
#else
  vec2 size = vec2(((aFace >> 16) & 15u) + 1u, ((aFace >> 20) & 15u) + 1u) / 16.0, e0 = vEdge / 16.0; vec3 mid = T * (size.x * 0.5 - e0.x) + B * (size.y * 0.5 - e0.y), cell = floor(wp + mid - N * 0.02); bool sea = cell.y >= 60.0; vec2 cells = vec2(dot(wp + mid, T), dot(wp + mid, B)), um = vec2(cells.x, -cells.y); if (turned) um = vec2(-um.y, um.x); um *= info.x;
  vec4 h = hashCell(cell); bool flip = cropped && h.z > 0.5; if (cropped) { uv += h.xy * 7.0; um += h.xy * 7.0; } if (flip) { uv.x = -uv.x; um.x = -um.x; X = -X; } vPlace = vec4(uv - floor(um), 0.0, 0.0);
  uvec4 bits = uvec4(1u, 2u, 4u, 8u); vec4 ends = vec4(notEqual(uvec4((aFace >> 8) & 15u) & bits, uvec4(0u))), rises = vec4(notEqual(uvec4((aFace >> 12) & 15u) & bits, uvec4(0u))), edge = along(vec4(e0.x, size.x - e0.x, e0.y, size.y - e0.y), turned, flip); vEnds = along(ends - rises * (1.0 - ends), turned, flip);
#endif
  vec3 P = uEyeF * gl_Position.w + uEyeR * gl_Position.x + uEyeU * gl_Position.y, L = uLightDir; float dist = max(length(P), 1e-5), sky = aLight.r, clim = aExtra.a; vec3 ray = P / dist, V = -ray, R = reflect(ray, N), hv = L + V, H = dot(hv, hv) > 1e-8 ? normalize(hv) : N; float nl = dot(N, L), vh = sat(dot(V, H));

  // tone varies per block and across the landscape
  float tone = 0.90 + 0.2 * vnoise(wp.xz * 0.043 + wp.y * 0.05); cells += floor(dot(wp, N) + 0.5) * vec2(17.0, 31.0);
#ifdef LOD
  vCell = vec4(cells, (cropped ? 0.26 : 0.10) + (grass ? 0.08 : 0.0), smoothstep(0.05, 0.4, sky));
#else
  tone *= 1.0 + (texelFetch(uNoise, ivec2(floor(cells)) & 255, 0).r - 0.5) * (cropped ? 0.26 : 0.10);
#endif
  vec3 hue = vec3(tone); vec2 lumps = vec2(tone);
  if (grass || fringe == 1) hue *= turfTint(clim, turfPatch(wp.xz));
  if (grass) hue *= mix(0.42, 1.0, smoothstep(uDetailEnd.x * 0.3, uDetailEnd.x, dist));
  if (leafy) { float away = smoothstep(uDetailEnd.y * 0.3, uDetailEnd.y, dist), px = dist * uPix; hue *= (0.80 + 0.35 * vnoise(wp.xz * 0.11 + wp.y * 0.07)) * mix(0.45, 1.0, away); lumps = away * sat(1.6 - px * vec2(2.4, 6.0)); vPlace.zw = (st + N.xz * 7.3 + N.y * 3.1) * (1.9 / 256.0); }
  else if (fringe > 0) vPlace.zw = vec2(st.x, -st.y) * 0.5;

  vec3 up = texelFetch(uAmbient, ivec2(0, 0), 0).rgb, side = texelFetch(uAmbient, ivec2(1, 0), 0).rgb,
  all = indirect(N, sky, vec3(0.0), aExtra.r, aExtra.g),
  sun = uLightColor * cloudShadow(w) / PI;
  float tilt = luma((up - side) * 0.5 * sky + uDeep * 0.30) / max(luma(all), 1e-4);
  if (uFlash.w > 0.0) all += uFlash.w * vec3(0.60, 0.72, 1.0) * (0.25 + 0.75 * sat(dot(N, uFlash.xyz) * 0.6 + 0.4)) * smoothstep(0.05, 0.6, sky);
  if (uOwl > 0.0) all += uOwl * vec3(0.30, 0.36, 0.42) * (0.75 + 0.25 * N.y) * (1.0 - 0.75 * sat(luma(hue * 0.15 * (all + sun * sat(nl))) * 1.6));
  for (int i = 0; i < uLamps; i++) { vec3 l = uLampAt[i].xyz - P; float ld = length(l), r = uLampAt[i].w; if (ld > r) continue; l /= ld; all += uLampHue[i] * (sq(sat(1.0 - sq(sq(ld / r)))) / (0.9 + ld * ld * 0.55) * sat(leafy ? dot(N, l) * 0.5 + 0.5 : dot(N, l))); }
  vec3 torch = uTorchAt - P; vFlame = vec3(dot(torch, X), dot(torch, Y), dot(torch, N));

  vec3 off = N * (1.2 + 2.2 * (1.0 - sat(nl))) + L * 0.6;
#ifdef LOD
  // these squares can be as large as they like, so each point chooses between the two wide maps
  vShade = seen(w + off * uShadowInfo[2].y, 2, vec2(0.0, 0.5)); vWide = seen(w + off * uShadowInfo[3].y, 3, vec2(0.5));
#else
  // the whole square looks into the same map, the finest one that holds it
  vShade = vec3(0.5, 0.5, 0.0);
  for (int i = 0; i < 4; i++) { vec3 m = (uShadowMat[i] * vec4(w + mid + off * uShadowInfo[i].y, 1.0)).xyz; if (max(abs(m.x), abs(m.y)) > 0.97 - 0.75 / uShadowInfo[i].z || abs(m.z) > 1.0) continue; vShade = seen(w + off * uShadowInfo[i].y, i, vec2(i & 1, i >> 1) * 0.5); break; }
#endif
  vec3 through = airTransmittance(w, ray, dist), air = airLight(ray) * (1.0 - through), from = normalize(vec3(R.x, max(R.y, 0.02), R.z)), env = layer == L_ICE ? skyColor(from) : skyLight(from);
#ifdef WET
  float open = airy(wp + mid + N * 0.08, sky, dist); vec2 clime = climeAt(wp); open *= clime.y; float wet = uGround.x * open * (snow ? 0.15 : 1.0);
  vWeather = vec4(uGround.y * clime.x * open, wet, vnoise(wp.xz * 0.8 + 3.0), leafy ? mix(0.40, 1.04, mix(smoothstep(-0.7, 0.75, wp.y - roofOver((wp + mid).xz - N.xz * 0.3).x), 0.62, smoothstep(uGround.w - 26.0, uGround.w, dist))) : 0.0); // on trees it hangs over the edges
  vLand = vec4(wp.xz, N.y > 0.9 && !leafy && !snow ? vnoise(wp.xz * 0.27 + 11.0) * 0.62 - 0.05 : -9.0, uGround.z > 0.0 ? smoothstep(26.0, 6.0, dist) : 0.0);
  env = mix(env, skyColor(from), sat(wet * 2.0));
#endif
#ifdef DIVE
  vSea = vec4(0.0);
  if (wp.y < uWaterTop) { float under = uWaterTop - wp.y; vec3 clear = exp(-dist * SEA_VIEW); through = clear * exp(-under * SEA_DOWN); air = seaLight(ray) * (1.0 - clear); vSea = vec4(waves(wp), under, 1.0); }
#endif
  vAir = air; vAll = vec4(all * through, tilt); vBounce = aLight.gba * sqrt(bounceLight() / 1.6 * through); vSun = vec4(sun * through, leafy ? 5.2 * pow(sat(dot(ray, L) * 0.5 + 0.5), 3.0) : 0.0); vHue = vec4(hue, sky);
  vView = vec4(dot(V, X), dot(V, Y), dot(V, N), F_Schlick(vec3(leafy ? 0.028 : 0.04), vh).x * (leafy ? 0.55 : 1.0));
  vSky = env * through;

  vWhat = vec4(float(layer), grass ? 1.0 : 0.0, leafy ? 4.0 : float(fringe), cropped ? 1.0 : 0.0); vTo = vec4(dot(L, X), dot(L, Y), nl, leafy ? 0.45 : snow ? 0.10 : 0.0); vUp = vec4(X.y, Y.y, N.y, texelFetch(uEyeMeter, ivec2(0), 0).r * uEyeGain);
  float damp = sea && sky > 0.05 ? (64.75 - wp.y) / 0.85 : -9.0;
#ifdef LOD
  vRim = vec3(k > 1 ? 0.0 : 1.0, 0.0, damp); vFar = vec4(0.0, 0.0, lumps);
#else
  vRim = vec3(edge.x, edge.z, damp); vFar = vec4(turned ? size.yx : size, lumps);
#endif
}
`;

/** How wide the pupils are, for `graded` in eyes.ts. */
export const GROUND_METER = 'vUp.w', GROUND_IN = /* glsl */ `
in vec4 vPlace; in vec3 vShade;
in mediump vec4 vHue, vAll, vSun, vView; in mediump vec3 vSky, vAir, vRim, vFlame, vBounce; flat in mediump vec4 vWhat, vTo, vUp, vFar;
#ifdef LOD
in vec3 vWide; in vec4 vCell;
#else
flat in mediump vec4 vEnds;
#endif
#ifdef WET
in mediump vec4 vWeather; in vec4 vLand;
#endif
#ifdef DIVE
in vec4 vSea;
#endif
`;

const mean = (name: string) => `vec3(${MATERIALS[mat(name)]!.mean.map((m) => m.toFixed(4)).join(', ')})`;
/** A point of it: compare TERRAIN_FS in terrain.ts for the surface, `shade` and `weathered` in deferred.ts for the light and the weather. */
export const GROUND_FS = /* glsl */ `
uniform mediump sampler2DArray uMatA, uMatN; uniform highp sampler2DShadow uShadow; uniform float uShadowTexel;
layout(location = 0) out vec4 o;
void main() {
  mediump vec4 A = texture(uMatA, vec3(vPlace.xy, vWhat.x)), M = texture(uMatN, vec3(vPlace.xy, vWhat.x)); mediump vec3 alb = A.rgb, hue = vHue.rgb; mediump float hgt = A.a, rough = M.b, ao = M.a; mediump vec2 nt = M.rg * 2.0 - 1.0;
  // grass from above, seen between the blades
#ifdef LOD
  alb = mix(alb, vec3(0.6624 + 0.46 * hgt), vWhat.y); alb *= 1.0 + (texture(uNoise, (floor(vCell.xy) + 0.5) / 256.0).r - 0.5) * vCell.z;
#else
  alb = mix(alb, vec3((0.35 + 0.9 * hgt) * (0.5 + 4.1667 * dot(alb, vec3(0.2126, 0.7152, 0.0722)))), vWhat.y);
#endif
  rough = mix(rough, 0.85, vWhat.y);
  if (vWhat.x == float(L_ICE)) rough *= 0.6;
#ifndef LOD
  mediump vec4 e = vec4(vRim.x, vFar.x - vRim.x, vRim.y, vFar.y - vRim.y);
#endif
  if (vWhat.z > 0.0) {
    if (vWhat.z > 3.5) { // leaves: clumps that catch the light and dark gaps between them, where it is too far for single ones
      if (vFar.z > 0.0) { mediump vec2 k = vec2(texture(uNoise, vPlace.zw).r, texture(uNoise, vPlace.zw * 2.47 + 0.02).r) - 0.5; mediump float lump = k.x * 0.9 * vFar.z + k.y * 1.1 * vFar.w; alb *= max(1.0 + lump, 0.25); ao *= sat(1.0 + lump * 0.8); nt = nt * 0.5 + k * (1.7 * vFar.z); }
    } else { // ground cover spilling over the rim of a block
#ifdef LOD
      mediump float k = smoothstep(0.06, -0.06, vRim.x - (vWhat.z == 2.0 ? 0.255 : 0.16)); alb = mix(alb * vFar.z, (vWhat.z < 1.5 ? vec3(0.6) : vWhat.z < 2.5 ? ${mean('snow')} : ${mean('forest_floor')}) * hue, k); hue = vec3(1.0);
#else
      mediump float d = e.w, wob = texture(uNoise, vec2(vPlace.z * (18.0 / 256.0), 0.3)).r * 0.10 + texture(uNoise, vec2(vPlace.z * (62.0 / 256.0), 0.7)).r * 0.07, edge = (vWhat.z == 2.0 ? 0.17 : 0.075) + wob + (hgt - 0.5) * 0.06, cover = vWhat.z < 1.5 ? float(L_GRASS) : vWhat.z < 2.5 ? float(L_SNOW) : float(L_LITTER);
      mediump vec4 C = texture(uMatA, vec3(vPlace.zw, cover)), D = texture(uMatN, vec3(vPlace.zw, cover));
      if (d < edge) { alb = vWhat.z < 1.5 ? vec3((0.35 + 0.9 * C.a) * mix(1.0, 0.55, d / edge)) : C.rgb; rough = D.b; ao = D.a; nt = (D.rg * 2.0 - 1.0) * 0.8; mediump float lip = smoothstep(edge * 0.45, edge, d); nt.y += 0.5 * (1.0 - lip) - 0.35 * lip; }
      else { ao *= mix(0.45, 1.0, smoothstep(edge, edge + 0.10, d)); hue = vFar.zzz; }
#endif
    }
  }
  alb *= hue;
#ifndef LOD
  { // the bevel: where the block ends the surface bends outwards, and where another one rises it is darker
    mediump float soft = min(1.0, 0.035 / max(fwidth(vRim.x) + fwidth(vRim.y), 1e-3)); mediump vec4 k = clamp(1.0 - e / (0.075 * (0.65 + 0.7 * hgt)), 0.0, 1.0) * max(vEnds, 0.0), c = clamp(1.0 - e / 0.14, 0.0, 1.0) * max(-vEnds, 0.0), g = clamp(1.0 - e / 0.022, 0.0, 1.0) * (1.0 - abs(vEnds)) * (soft * vWhat.w), b = k * k * 1.15 + g * 0.45;
    nt += (b.yw - b.xz) * mix(0.45, 1.0, soft); c = (1.0 - 0.5 * c * c) * (1.0 - 0.42 * g); ao *= c.x * c.y * c.z * c.w; alb *= 1.0 + 0.12 * max(max(k.x, k.y), max(k.z, k.w));
  }
#endif
  { mediump float wet = smoothstep(0.0, 1.0, vRim.z - (hgt - 0.5) * 0.41); alb *= 1.0 - 0.48 * wet; rough = mix(rough, 0.28, wet * 0.85); } // damp ground at the waterline
  mediump vec3 n = normalize(vec3(nt, max(sqrt(max(0.0, 1.0 - dot(nt, nt))), 0.25)));
#ifdef WET
  { bool leafy = vWhat.z > 3.5; mediump float wet = vWeather.y, ny = dot(n, vUp.xyz);
    if (vWeather.x > 0.0) { // it begins in patches, and in the end only what is steep looks out
      mediump float t = mix(1.20, leafy ? 0.62 : 0.42, vWeather.x), k = smoothstep(t, t + 0.20, (leafy ? max(0.55 + 0.45 * ny, vWeather.w) : ny) + (vWeather.z * 0.6 + hgt * 0.4 - 0.5) * 0.45);
      alb = mix(alb, vec3(0.80, 0.85, 0.91), k * (leafy ? 0.86 : 0.96)); rough = mix(rough, 0.85, k); wet *= 1.0 - k; if (!leafy) n = normalize(mix(n, vUp.xyz, 0.5 * k));
    }
    alb *= 1.0 - wet * (leafy ? 0.14 : vUp.z > 0.5 ? 0.40 : 0.24); rough = mix(rough, min(rough, leafy ? 0.42 : vUp.z > 0.5 ? 0.24 : 0.36), wet * 0.9); // water fills the pores
    mediump float pool = vLand.z < -8.0 ? 0.0 : smoothstep(0.60, 0.70, vLand.z + texture(uNoise, vLand.xy * (0.83 / 256.0) + 0.02).r * 0.38 + 0.16 * wet * wet) * smoothstep(0.35, 0.9, wet);
    if (pool > 0.01) { mediump vec2 r = vLand.w > 0.0 ? rings(vLand.xy, uGround.z) * (vLand.w * 0.30) : vec2(0.0); alb *= 1.0 - 0.38 * pool; rough = mix(rough, 0.05, pool); n = normalize(mix(n, vec3(-r.x, r.y, 1.0), pool)); }
  }
#endif
#ifdef LOD
  highp vec2 in_ = abs(vShade.xy * 4.0 - vec2(1.0, 3.0)); highp vec3 at = max(in_.x, in_.y) < 0.95 ? vShade : vWide; in_ = abs(vWide.xy * 4.0 - 3.0); mediump float sure = smoothstep(0.95, 0.8, max(in_.x, in_.y));
#else
  highp vec3 at = vShade;
#endif
  highp vec2 f = fract(at.xy / uShadowTexel - 0.5); mediump float sh = textureLod(uShadow, vec3(at.xy + (smoothstep(0.0, 1.0, f) - f) * uShadowTexel, at.z), 0.0), nl = dot(n, vTo.xyz), occ = vHue.a * ao;
#ifdef LOD
  sh = mix(vCell.w, sh, sure);
#endif
#ifdef DIVE
  if (vSea.w > 0.5) sh *= 0.40 + gathered(vSea.xy, vSea.z);
#endif
  sh *= smoothstep(0.0, 0.10, occ); // no sky, no sun: the shadow maps do not reach deep caves
  mediump vec3 sun = vSun.rgb * sh, col = alb * (
    vBounce * vBounce * ao +
    vAll.rgb * (ao * (1.0 + vAll.a * (dot(n, vUp.xyz) - vUp.z))) + sun * sat((nl + vTo.w) / (1.0 + vTo.w)));
  if (vSun.a > 0.0) col += sun * alb * vec3(1.25, 1.18, 0.55) * ((0.35 + dot(alb, vec3(0.2126, 0.7152, 0.0722))) * sat(0.4 - nl * 0.6) * vSun.a); // light that shines through leaves
  mediump vec3 v = normalize(vView.xyz), h = normalize(v + vTo.xyz); mediump float nv = max(dot(n, v), 1e-3);
  { // the glint of the sun
    mediump vec3 c = cross(n, h); mediump float a = max(rough * rough, 0.02), q = a * 0.5, nh = dot(n, h), s = sat(nl), D = a / (a * a * nh * nh + dot(c, c) + 1e-4);
    col += sun * min(D * D * vView.w * s * 0.25 / ((nv * (1.0 - q) + q) * (s * (1.0 - q) + q) + 1e-3), 30.0);
  }
  { mediump vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
    mediump float k = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y; col += vSky.rgb * ((0.9984 * k + 0.04 * r.z + r.w) * sat(occ * 1.7) * smoothstep(-0.25, 0.2, 2.0 * nv * dot(n, vUp.xyz) - dot(v, vUp.xyz))); }
  if (uTorch.w > 0.0) { mediump float d2 = dot(vFlame, vFlame); col += uTorch.rgb * alb * (sq(sat(1.0 - sq(d2 / (uTorch.w * uTorch.w)))) / (0.9 + d2 * 0.55) * sat((dot(n, vFlame) * inversesqrt(d2) + vTo.w) / (1.0 + vTo.w))); }
  o = vec4(shown(col + vAir.rgb), 1.0);
}`;
