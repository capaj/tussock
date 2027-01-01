// Coats of fur for the chip of a headset.
//
// A coat consists of layers, and each of them decides point by point where there is a strand. A big graphics card finds out soon enough which points nobody will see. The chip of a
// headset does not: it works all of them out, ten or more for every point of the picture, and up close that took nearly half of its time. So as little as possible is done here for a point:
// the light is reckoned at the corners of the layers, by the rules of deferred.ts, chance comes out of a texture, and whatever is not a place is a number of half the size, with which such a
// chip is twice as quick. Only the strand itself, its shade and its tilt are left. Nobody finds the difference who does not hold both pictures side by side.

/** For the corners of the layers: the light as far as it does not depend on the single strand. */
export const COAT_LIGHT = /* glsl */ `
uniform mat4 uShadowMat[4]; uniform vec4 uShadowInfo[4]; uniform float uShadowTexel, uEyeGain; uniform sampler2D uEyeMeter;
out vec4 vPlace;  // where on the face of the part; strands in a metre, and in a point of the picture
out vec4 vAll;    // light from all around, and by how much it changes with the tilt of a strand
out vec4 vSun;    // light of the sun, and how much of it shines through from behind
out vec4 vLamp;   // light of lamps and the glow of the coat itself, and how the sun glints on it
out vec4 vMirror; // what the coat mirrors of the sky, and how far up it looks
out vec4 vShade;  // where to look into the map of the shadows, and how far one can rely on it
out vec3 vAir, vBack; // the haze, and the way to the eye
flat out vec4 vHue, vOther; // both colours at this height; the height, the pattern
flat out vec4 vLock;  // locks: how far the strands lean towards their middle here, how far at all, and how wide they are; and how much light gets down to this height
flat out vec4 vCurl;  // how curly it is, how much of the sky is to be seen, how wide the pupils are, chance
flat out ivec4 vDice; // where in the texture chance begins for the locks and for the strands
void lighten(vec3 P, vec3 N, float h, float sunk) {
  float dist = max(length(P), 1e-5), sky = aAmb.x; vec3 dir = P / dist, V = -dir, L = uLightDir, at = P + uCam, wp = at + uOrigin, R = reflect(dir, N), hv = L + V, H = dot(hv, hv) > 1e-8 ? normalize(hv) : N;
  float nl = dot(N, L), nv = max(dot(N, V), 1e-3), dry = 1.0, near = 1.0;
#ifdef VIEW // in the hand
  near = 0.3; bool wet = uSubmerged > 0.5;
#else
  bool wet = uSubmerged > 0.5 && wp.y < uWaterTop;
  if (uGround.x > 0.004 && !wet) dry = mix(1.0, 0.72, uGround.x * airy(wp + N * 0.08, sky, dist) * climeAt(wp).y);
#endif
  vec3 up = texelFetch(uAmbient, ivec2(0, 0), 0).rgb, side = texelFetch(uAmbient, ivec2(1, 0), 0).rgb, all = indirect(N, sky, aBounce.rgb, aAmb.y, aAmb.z), lamp = aBounce.a * (0.35 + 0.65 * h) * vec3(1.0);
  vec3 sun = uLightColor * cloudShadow(at) * (1.2 / PI), env = mix(bounceLight() * 0.12, skyLight(vec3(R.x, max(R.y, 0.02), R.z)), smoothstep(-0.25, 0.2, R.y)) * envBRDF(vec3(0.03), 0.6, nv);
  if (uFlash.w > 0.0) lamp += uFlash.w * vec3(0.60, 0.72, 1.0) * (0.25 + 0.75 * sat(dot(N, uFlash.xyz) * 0.6 + 0.4)) * smoothstep(0.05, 0.6, sky);
  if (uOwl > 0.0) lamp += uOwl * vec3(0.30, 0.36, 0.42) * (0.75 + 0.25 * N.y) * (1.0 - 0.75 * sat(luma(mix(aRoot.rgb, aTip.rgb, 0.5) * (all * 0.7 + sun * sat(nl))) * 1.6));
  if (uTorch.w > 0.0) { vec3 l = uTorchAt - P; float ld = length(l); l /= ld; lamp += uTorch.rgb * (sq(sat(1.0 - sq(sq(ld / uTorch.w)))) / (0.9 + ld * ld * 0.55) * sat(dot(N, l) * 0.5 + 0.5) * (near < 1.0 ? 0.15 : 1.0)); }
  for (int i = 0; i < uLamps; i++) { vec3 l = uLampAt[i].xyz - P; float ld = length(l), r = uLampAt[i].w; if (ld > r) continue; l /= ld; lamp += uLampHue[i] * (sq(sat(1.0 - sq(sq(ld / r)))) / (0.9 + ld * ld * 0.55) * sat(dot(N, l) * 0.5 + 0.5) * near); }
  // all of a part looks into the same map of the shadows, the finest one that holds it
#ifdef VIEW
  vec3 mid = uCam, from = P * 0.3 + uCam + L * 0.8; float wide = 1.5;
#else
  vec3 mid = vec3(aR0.w, aR1.w, aR2.w), from = at + normalize(N + L * 1.2) * sunk * 1.5; float wide = length(aHalf.xyz) + aFur.x * 1.5;
#endif
  vShade = vec4(0.5, 0.5, 0.0, 0.0);
  for (int i = 0; i < 4; i++) {
    float tx = uShadowInfo[i].y; vec3 m = (uShadowMat[i] * vec4(mid, 1.0)).xyz; float edge = max(abs(m.x), abs(m.y)) + wide * 4.0 * uShadowTexel / tx; if (edge > 0.97 || abs(m.z) > 1.0) continue;
    vec3 s = (uShadowMat[i] * vec4(from + N * tx * (1.2 + 2.2 * (1.0 - sat(nl))) + L * tx * 0.6, 1.0)).xyz * 0.5 + 0.5; vShade = vec4(vec2(i & 1, i >> 1) * 0.5 + s.xy * 0.5, s.z - tx * 0.7 / uShadowInfo[i].x, i == 3 ? smoothstep(0.97, 0.8, edge) : 1.0); break; }
  vec3 through = airTransmittance(at, dir, dist); vAir = airLight(dir) * (1.0 - through);
  if (wet) { vec3 T = exp(-dist * SEA_VIEW); through = T * exp(-max(uWaterTop - wp.y, 0.0) * SEA_DOWN); vAir = seaLight(dir) * (1.0 - T); sun *= 0.40 + ripples(wp); }
#ifdef VIEW
  through = wet ? exp(-max(uWaterTop - wp.y, 0.0) * SEA_DOWN) : vec3(1.0); vAir = vec3(0.0);
#endif
  vAll = vec4(all * through, luma((up - side) * 0.5 * sky + uDeep * 0.30) / max(luma(all), 1e-4)); vSun = vec4(sun * through, sq(sat(dot(dir, L) * 0.5 + 0.5)) * (5.0 / 1.2)); vMirror = vec4(env * through, N.y); vBack = V;
  vLamp = vec4(lamp * through, nl > 0.0 ? D_GGX(sat(dot(N, H)), 0.36) * V_Smith(nv, nl, 0.36) * F_Schlick(vec3(0.03), sat(dot(V, H))).x * nl * (0.55 * PI / 1.2) : 0.0);
  vec3 hue = mix(aRoot.rgb, aTip.rgb, smoothstep(0.0, 0.9, h)), other = aSecond.rgb * mix(0.55, 1.0, h), red = vec3(0.75, 0.05, 0.03); float hurt = aAmb.w * 0.6;
  vHue = vec4(mix(hue, red, hurt) * dry, h); vOther = vec4(mix(other, red, hurt) * dry, PATTERN); vLock = vec4(aFur.w * h * h * 0.55, aFur.w, mix(5.0, 9.0, aFur.z), mix(0.26, 1.0, pow(h, 0.85)));
  vCurl = vec4(aFur.z, sky, texelFetch(uEyeMeter, ivec2(0), 0).r * uEyeGain, aTip.a);
}
`;
/** The last thing that the corners of a layer do. */
export const COAT_LIT = /* glsl */ `
  lighten(uEyeF * gl_Position.w + uEyeR * gl_Position.x + uEyeU * gl_Position.y, normalize(vN), h, vSunk);
  vPlace = vec4(dot(p, TNG[f]), dot(p, BTG[f]), aFur.y, aFur.y * vDist * uPix); vDice = ivec4(f * 23 + 7, f * 11 + 5, f * 13 + 17, f * 29 + 3);
`;

/** How wide the pupils are, for `graded` in eyes.ts. */
export const COAT_METER = 'vCurl.z', COAT_IN = /* glsl */ `
in vec4 vPlace, vShade; in vec3 vLoc; flat in vec4 vHalf; flat in ivec4 vDice;
in mediump vec4 vAll, vSun, vLamp, vMirror; in mediump vec3 vAir, vBack, vN; flat in mediump vec4 vHue, vOther, vLock, vCurl;
`;
/** A point of a layer: compare SHELL_FS in fur.ts for the strand and `shade` in deferred.ts for the light. */
export const COAT_FS = /* glsl */ `
uniform highp sampler2DShadow uShadow; uniform float uShadowTexel, uSkin;
layout(location = 0) out vec4 o;
// chance for a lock or a strand. Neighbours look far apart: side by side the numbers of this texture are as different as they can be, and the coat would look woven
mediump vec4 dice(vec2 c, ivec2 from) { return texelFetch(uBlue, (ivec2(c * 27.0 + c.yx * 14.0) + from) & 63, 0); }
void main() {
  mediump float k = exp2(max(0.0, ceil(log2(max(vPlace.w * 1.05, 1e-3))))), wide = k / vPlace.w, alike = 0.75 * smoothstep(8.0, 3.0, wide), h = vHue.a, wool = vCurl.x, lump = 1.0, body = 1.0, there = 1.0; vec2 g = vPlace.xy * (vPlace.z / k);
  vec2 cell = floor(g / vLock.z); mediump vec4 ch = dice(cell, vDice.xy); g = mix(g, (cell + 0.25 + ch.xy * 0.5) * vLock.z, vLock.x);
  mediump vec2 slope = vec2(0.0);
#ifndef PLAIN
  if (wool > 0.0) { vec2 q = vPlace.xy * 15.0; mediump float a = vnoise(g * 0.33 + h * 2.5) * 9.4245, l = vnoise(q); g += vec2(cos(a), sin(a)) * (wool * h * 1.9); lump = mix(1.0, 0.45 + 0.62 * l + 0.18 * ch.z, wool); slope = (vec2(vnoise(q + vec2(0.3, 0.0)), vnoise(q + vec2(0.0, 0.3))) - l) * wool * 2.2; }
#endif
  vec2 c = floor(g); mediump vec4 r = dice(c, vDice.zw);
  mediump float t = h / (mix(0.52, 1.0, r.z) * lump * mix(1.0, 0.72 + 0.4 * ch.w, vLock.y)), thick = mix(0.66, 0.10, t), inside = sat(0.5 + (thick - length(g - c - 0.5 - (r.xy - 0.5) * 0.45)) * wide);
  if (h > uSkin + 0.001) { there = t > 1.0 ? 0.0 : inside * min(1.0, 2.0 * thick * wide); if (there < 0.12) discard; } else body = mix(1.0 - 2.1 * uSkin, 1.0, inside); // between the strands it is as dark as further down
  mediump vec3 col = vHue.rgb;
#ifndef PLAIN
  if (vOther.a > 0.5) col = mix(col, vOther.rgb, marks(int(vOther.a + 0.5), vLoc, vHalf.xyz, vCurl.w));
#endif
  col *= mix(0.76 + 0.48 * r.w, 1.0, alike);
  mediump vec3 n = normalize(vN), T = normalize(cross(n, vec3(0.31, 0.2, 0.93))), B = cross(n, T); mediump vec2 tilt = ((r.xy - 0.5) * 0.75 + (ch.xy - 0.5) * 0.7 * vLock.y - slope) * (1.0 - alike); n = normalize(n + T * tilt.x + B * tilt.y);
  mediump float ao = vLock.w;
#ifndef PLAIN
  if (wool > 0.0) ao = mix(0.26, 1.0, pow(sat(h / mix(1.0, lump, 0.7)), 0.85)) * mix(1.0, 0.72 + 0.4 * lump, wool);
#endif
  ao = mix(ao * body, 0.5, alike);
  mediump float l = dot(col, vec3(0.2126, 0.7152, 0.0722)); ao = max(ao, ((ao * (2.0404 * l - 0.3324) + 0.6417 - 4.7951 * l) * ao + 2.7552 * l + 0.6903) * ao);
  mediump float sky = sat(vCurl.y * ao), wrap = sat((dot(n, uLightDir) + 0.35) / 1.35), rim = 1.0 - max(dot(n, vBack), 1e-3);
  // the edge of a shadow runs a little differently over every strand
  mediump float sun = mix(smoothstep(0.05, 0.4, sky), textureLod(uShadow, vec3(vShade.xy + tilt * (uShadowTexel * 4.0), vShade.z), 0.0), vShade.w) * smoothstep(0.0, 0.10, sky) * mix(0.42, 1.0, smoothstep(0.22, 0.82, sky));
  o = vec4(shown(col * (vAll.rgb * ((1.0 + vAll.a * (n.y - vMirror.a)) * ao) + vLamp.rgb) + vSun.rgb * sun * (col * wrap * wrap + mix(col, vec3(l), 0.35) * (rim * rim * rim * vSun.a) + vLamp.a * smoothstep(0.0, 0.3, sky + 0.2)) + vMirror.rgb * sat(sky * 1.7) + vAir), there);
}`;
