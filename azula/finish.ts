import type { Handover } from "./types.ts";

/** The passes that every picture goes through once, when its scenes are developed. What they do, and in which order, is said in `post.ts`. */

// How one scene gives way to the next. p runs 0…1; a is the scene that leaves, b the one that arrives.
export const HANDOVER = /* glsl */ `
uniform sampler2D tA;
uniform sampler2D tB;
uniform float uP;
uniform int uKind;
uniform vec2 uCentre;
uniform float uAspect;
varying vec2 vUv;
float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h12(i), h12(i + vec2(1, 0)), f.x), mix(h12(i + vec2(0, 1)), h12(i + vec2(1, 1)), f.x), f.y); }
void main() {
  vec3 a = texture2D(tA, vUv).rgb, b = texture2D(tB, vUv).rgb;
  vec2 d = (vUv * 2.0 - 1.0 - uCentre) * vec2(uAspect, 1.0);
  float r = length(d), k = uP;
  float far = length(vec2(uAspect, 1.0)) + length(uCentre * vec2(uAspect, 1.0));
  if (uKind == 1) k = 1.0 - smoothstep(uP * far * 1.15 - 0.16, uP * far * 1.15, r);
  else if (uKind == 2) k = smoothstep((1.0 - uP) * far * 1.15 - 0.16, (1.0 - uP) * far * 1.15, r);
  else if (uKind == 3) { float l = dot(b, vec3(0.3, 0.6, 0.1)); l = l / (1.0 + l); k = smoothstep(0.0, 0.45, uP * 1.45 - (1.0 - l) + n2(vUv * vec2(uAspect, 1.0) * 5.0) * 0.12 - 0.06); }
  if (uKind == 4) { gl_FragColor = vec4(uP < 0.5 ? a * (1.0 - uP * 2.0) : b * (uP * 2.0 - 1.0), 1.0); return; }
  if (uKind == 5) { float w = sin(uP * 3.14159265); vec3 m = mix(a, b, smoothstep(0.35, 0.65, uP)); gl_FragColor = vec4(m * (1.0 + w * 6.0) + w * w * 2.2, 1.0); return; }
  gl_FragColor = vec4(mix(a, b, clamp(k, 0.0, 1.0)), 1.0);
}
`;
export const KIND: Record<Handover["how"], number> = { cut: 0, dissolve: 0, "iris-open": 1, "iris-close": 2, luma: 3, dark: 4, white: 5 };

/**
 * Which of the two scenes anything can be seen of, at a moment of a handover. The other one need not be drawn, and two at once are what
 * costs the most in a whole show. The numbers are those of `HANDOVER`.
 */
export const visible = (how: Handover["how"], p: number): readonly [boolean, boolean] =>
  how === "dark" ? [p < 0.5, p >= 0.5] : how === "white" ? [p < 0.65, p > 0.35] : [true, true];

export const BLOOM_DOWN = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uThreshold;
uniform float uFirst;
varying vec2 vUv;
vec3 s(vec2 o) { return min(texture2D(tSrc, vUv + o * uTexel).rgb, vec3(120.0)); }
vec3 keep(vec3 c) {
  if (uFirst < 0.5) return c;
  float l = max(c.r, max(c.g, c.b));
  float soft = clamp(l - uThreshold * 0.5, 0.0, uThreshold);
  c *= max(l - uThreshold, soft * soft / (2.0 * uThreshold + 1e-4)) / max(l, 1e-4);
  // A lone hot pixel is tamed so that it cannot flicker.
  return c / (1.0 + dot(c, vec3(0.2126, 0.7152, 0.0722)) * 0.08);
}
void main() {
  vec3 a = keep(s(vec2(-2.0, 2.0))), b = keep(s(vec2(0.0, 2.0))), c = keep(s(vec2(2.0, 2.0)));
  vec3 d = keep(s(vec2(-2.0, 0.0))), e = keep(s(vec2(0.0, 0.0))), f = keep(s(vec2(2.0, 0.0)));
  vec3 g = keep(s(vec2(-2.0, -2.0))), h = keep(s(vec2(0.0, -2.0))), i = keep(s(vec2(2.0, -2.0)));
  vec3 j = keep(s(vec2(-1.0, 1.0))), k = keep(s(vec2(1.0, 1.0))), l = keep(s(vec2(-1.0, -1.0))), m = keep(s(vec2(1.0, -1.0)));
  gl_FragColor = vec4(e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125, 1.0);
}
`;
export const BLOOM_UP = /* glsl */ `
uniform sampler2D tSrc;
uniform sampler2D tBase;
uniform vec2 uTexel;
uniform float uSpread;
varying vec2 vUv;
void main() {
  vec2 d = uTexel;
  vec3 c = texture2D(tSrc, vUv).rgb * 4.0;
  c += (texture2D(tSrc, vUv + vec2(d.x, 0.0)).rgb + texture2D(tSrc, vUv - vec2(d.x, 0.0)).rgb + texture2D(tSrc, vUv + vec2(0.0, d.y)).rgb + texture2D(tSrc, vUv - vec2(0.0, d.y)).rgb) * 2.0;
  c += texture2D(tSrc, vUv + d).rgb + texture2D(tSrc, vUv - d).rgb + texture2D(tSrc, vUv + vec2(d.x, -d.y)).rgb + texture2D(tSrc, vUv + vec2(-d.x, d.y)).rgb;
  gl_FragColor = vec4(mix(texture2D(tBase, vUv).rgb, c / 16.0, uSpread), 1.0);
}
`;

export const GRADE_FRAG = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tBloom;
uniform float uBloom, uThreshold, uHalation, uExposure, uContrast, uSaturation, uVignette, uFringe, uFade, uAspect;
uniform vec3 uLift, uGain, uFadeTo;
varying vec2 vUv;
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// The film curve. Each channel has a soft toe and a long shoulder; a little of every colour leaks into the others
// first, so very bright colours burn toward white while an ordinary red stays red.
vec3 curve(vec3 x) {
  const float m = 0.2, c = 1.22, s0 = 0.424, k = 1.736;
  x = mix(x, 1.0 + log(max(x, 1.0)), step(1.0, x));
  vec3 toe = m * pow(max(x, 0.0) / m, vec3(c));
  vec3 shoulder = 1.0 - (1.0 - s0) * exp(-k * (x - s0));
  return mix(mix(toe, x, smoothstep(0.0, m, x)), shoulder, step(s0, x));
}
vec3 film(vec3 c) {
  c = mix(c, vec3(dot(c, vec3(0.3, 0.45, 0.25))), 0.045);
  c = clamp(curve(c), 0.0, 1.0);
  return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
void main() {
  vec2 d = vUv - 0.5;
  vec2 k = d * dot(d, d) * uFringe * 4.0;
  vec3 c = vec3(texture2D(tScene, vUv - k).r, texture2D(tScene, vUv).g, texture2D(tScene, vUv + k).b);
  vec3 glow = texture2D(tBloom, vUv).rgb;
  c = uThreshold > 0.0 ? c + glow * uBloom : mix(c, glow, uBloom);
  c += vec3(1.0, 0.22, 0.05) * max(luma(glow) - 0.6, 0.0) * uHalation * 0.2;
  c = film(max(c, 0.0) * uExposure);
  c = (c - 0.42) * uContrast + 0.42;
  c = mix(vec3(luma(c)), c, uSaturation);
  c = clamp(c, 0.0, 1.0);
  c = c * uGain + uLift * (1.0 - c) * (1.0 - c);
  c *= 1.0 - uVignette * smoothstep(0.35, 1.15, length(d * vec2(uAspect, 1.0) * 1.12));
  c = mix(max(c, 0.0), uFadeTo, uFade);
  gl_FragColor = vec4(c, luma(c));
}
`;

// Four samples per pixel are averaged as light, before the film curve, so where something very bright meets something
// dark the bright one wins the whole pixel and the stairs come back. This looks at the finished picture (its brightness
// is kept in alpha), walks along each edge to both of its ends, and leans a pixel toward the other side by as much as a
// true line would cover. The idea is FXAA's. Grain and dither come after it, so they are never mistaken for edges.
export const EDGE_FRAG = /* glsl */ `
uniform sampler2D tPicture;
uniform vec2 uTexel, uOut;
uniform float uGrain, uFade, uTime;
varying vec2 vUv;
float h13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float at(vec2 uv) { return textureLod(tPicture, uv, 0.0).a; }
vec4 smoothed() {
  vec2 t = uTexel;
  vec4 c = textureLod(tPicture, vUv, 0.0);
  float n = at(vUv + vec2(0.0, t.y)), s = at(vUv - vec2(0.0, t.y)), e = at(vUv + vec2(t.x, 0.0)), w = at(vUv - vec2(t.x, 0.0));
  float hi = max(c.a, max(max(n, s), max(e, w))), lo = min(c.a, min(min(n, s), min(e, w)));
  float span = hi - lo;
  if (span < max(0.045, hi * 0.125)) return c;
  float ne = at(vUv + t), sw = at(vUv - t), nw = at(vUv + vec2(-t.x, t.y)), se = at(vUv + vec2(t.x, -t.y));
  float lies = abs(nw + sw - 2.0 * w) + 2.0 * abs(n + s - 2.0 * c.a) + abs(ne + se - 2.0 * e);
  float stands = abs(nw + ne - 2.0 * n) + 2.0 * abs(w + e - 2.0 * c.a) + abs(sw + se - 2.0 * s);
  bool level = lies >= stands;
  float up = level ? n : e, down = level ? s : w;
  float gu = abs(up - c.a), gd = abs(down - c.a);
  vec2 across = (level ? vec2(0.0, t.y) : vec2(t.x, 0.0)) * (gu >= gd ? 1.0 : -1.0);
  vec2 along = level ? vec2(t.x, 0.0) : vec2(0.0, t.y);
  float middle = 0.5 * (c.a + (gu >= gd ? up : down));
  float steep = max(gu, gd) * 0.25;
  // Two walkers on the line between the two pixels, one each way, until the edge ends.
  vec2 p = vUv + across * 0.5 - along, q = vUv + across * 0.5 + along;
  float a = at(p) - middle, b = at(q) - middle;
  for (int i = 0; i < 9; i++) {
    bool pa = abs(a) < steep, qb = abs(b) < steep;
    if (!pa && !qb) break;
    float stride = i < 3 ? 1.0 : i < 6 ? 2.0 : 4.0;
    if (pa) { p -= along * stride; a = at(p) - middle; }
    if (qb) { q += along * stride; b = at(q) - middle; }
  }
  float da = level ? vUv.x - p.x : vUv.y - p.y, db = level ? q.x - vUv.x : q.y - vUv.y;
  bool turns = ((da < db ? a : b) < 0.0) != (c.a < middle);
  float lean = turns ? 0.5 - min(da, db) / (da + db) : 0.0;
  // A lone dot, or a line thinner than a pixel, gives a little to its neighbours.
  float mean = (2.0 * (n + s + e + w) + ne + nw + se + sw) / 12.0;
  float lone = smoothstep(0.0, 1.0, clamp(abs(mean - c.a) / span, 0.0, 1.0));
  return textureLod(tPicture, vUv + across * max(lean, lone * lone * 0.5), 0.0);
}
void main() {
  vec4 p = smoothed();
  vec3 c = p.rgb;
  float m = p.a;
  vec2 g = floor(gl_FragCoord.xy * 1080.0 / uOut.y);
  float n = h13(vec3(g, floor(uTime * 24.0))) + h13(vec3(g + 71.7, floor(uTime * 24.0))) - 1.0;
  c += n * uGrain * (0.35 + 0.65 * smoothstep(0.0, 0.25, m)) * (1.0 - 0.7 * smoothstep(0.5, 1.0, m)) * (1.0 - uFade);
  c += (h13(vec3(gl_FragCoord.xy, 3.0)) + h13(vec3(gl_FragCoord.yx, 9.0)) - 1.0) / 255.0;
  gl_FragColor = vec4(c, 1.0);
}
`;
