/** The passes that every scene goes through by itself. What they do, and in which order, is said in `post.ts`. */

const DEPTH = /* glsl */ `
uniform highp sampler2D tDepth;
uniform vec2 uNearFar;
uniform vec2 uInvProj;
float viewDist(vec2 uv) {
  float z = textureLod(tDepth, uv, 0.0).x * 2.0 - 1.0;
  return 2.0 * uNearFar.x * uNearFar.y / (uNearFar.y + uNearFar.x - z * (uNearFar.y - uNearFar.x));
}
vec3 viewPos(vec2 uv) { float d = viewDist(uv); return vec3((uv * 2.0 - 1.0) * uInvProj * d, -d); }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;

// Ground-truth ambient occlusion: for each pixel, how high the horizon stands in a few directions.
export const AO_FRAG = /* glsl */ `
${DEPTH}
uniform vec2 uTexel;
uniform float uRadius;
varying vec2 vUv;
const float PI = 3.14159265;
void main() {
  float dist = viewDist(vUv);
  if (dist > uNearFar.y * 0.95) { gl_FragColor = vec4(1.0, dist, 0.0, 1.0); return; }
  vec3 p = viewPos(vUv);
  vec3 px = viewPos(vUv + vec2(uTexel.x, 0.0)) - p, mx = p - viewPos(vUv - vec2(uTexel.x, 0.0));
  vec3 py = viewPos(vUv + vec2(0.0, uTexel.y)) - p, my = p - viewPos(vUv - vec2(0.0, uTexel.y));
  vec3 n = normalize(cross(abs(px.z) < abs(mx.z) ? px : mx, abs(py.z) < abs(my.z) ? py : my));
  vec3 v = normalize(-p);
  float reach = clamp(uRadius / dist / uInvProj.y * 0.5, uTexel.y * 3.0, 0.16);
  float aspect = uInvProj.x / uInvProj.y;
  float n1 = ign(gl_FragCoord.xy), n2 = ign(gl_FragCoord.yx + 17.3);
  float vis = 0.0;
  const int SLICES = 3, STEPS = 4;
  for (int s = 0; s < SLICES; s++) {
    float phi = (float(s) + n1) * PI / float(SLICES);
    vec2 om = vec2(cos(phi), sin(phi));
    vec3 dir = vec3(om, 0.0);
    vec3 ortho = dir - dot(dir, v) * v;
    vec3 axis = normalize(cross(dir, v));
    vec3 pn = n - axis * dot(n, axis);
    float pl = length(pn) + 1e-5;
    float cosN = clamp(dot(pn, v) / pl, 0.0, 1.0);
    float ang = sign(dot(ortho, pn)) * acos(cosN);
    float h[2];
    for (int side = 0; side < 2; side++) {
      float sg = side == 0 ? -1.0 : 1.0;
      float low = cos(ang + sg * PI * 0.5);
      float best = low;
      for (int i = 0; i < STEPS; i++) {
        float t = (float(i) + n2) / float(STEPS);
        t = t * t + 0.02;
        vec2 uv = vUv + sg * om * vec2(1.0 / aspect, 1.0) * reach * t;
        vec3 d = viewPos(uv) - p;
        float len = length(d);
        float fall = clamp(1.0 - (len - uRadius * 0.35) / (uRadius * 0.65), 0.0, 1.0);
        best = max(best, mix(low, dot(d / max(len, 1e-5), v), fall));
      }
      h[side] = ang + clamp(sg * acos(clamp(best, -1.0, 1.0)) - ang, -PI * 0.5, PI * 0.5);
    }
    float arc = 0.0;
    for (int side = 0; side < 2; side++) arc += (cosN + 2.0 * h[side] * sin(ang) - cos(2.0 * h[side] - ang)) * 0.25;
    vis += pl * arc;
  }
  vis = clamp(vis / float(SLICES), 0.03, 1.0);
  gl_FragColor = vec4(vis, dist, 0.0, 1.0);
}
`;

// The first pass over every scene. It repairs broken pixels, then folds the shading in: bright, coloured surfaces throw
// light back into their own corners, so the shade takes their tint. Then comes the light that hangs in the air. Both are half as
// large as the picture, and only what is as far away as the pixel has a say in it.
export const LIT_FRAG = /* glsl */ `
${DEPTH}
uniform sampler2D tScene;
uniform sampler2D tAO;
uniform sampler2D tMist;
uniform vec2 uTexel;
uniform float uAO;
uniform float uMist;
varying vec2 vUv;
// A single NaN from a scene's shader would be spread by the blurs into a black or coloured blot. Its neighbours fill it in.
// It is read from the bits, because the Direct3D compiler throws isnan() away.
bool broken(vec3 c) { return any(greaterThan(floatBitsToUint(c) & uvec3(0x7fffffffu), uvec3(0x7f800000u))); }
vec3 whole(ivec2 p) {
  vec3 c = texelFetch(tScene, p, 0).rgb;
  if (!broken(c)) return c;
  vec3 sum = vec3(0.0);
  float n = 0.0;
  ivec2 last = textureSize(tScene, 0) - 1;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 s = texelFetch(tScene, clamp(p + ivec2(x, y), ivec2(0), last), 0).rgb;
    if (!broken(s)) { sum += s; n += 1.0; }
  }
  return sum / max(n, 1.0);
}
void main() {
  vec3 c = whole(ivec2(gl_FragCoord.xy));
  if (uAO > 0.001) {
    float centre = viewDist(vUv);
    float sum = 0.0, wsum = 0.0;
    for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) {
      vec2 s = texture2D(tAO, vUv + (vec2(float(x), float(y)) - 0.5) * uTexel).rg;
      float w = 1.0 / (0.02 + abs(s.g - centre) / max(centre, 0.05) * 40.0);
      sum += s.r * w; wsum += w;
    }
    float ao = mix(1.0, sum / wsum, uAO);
    vec3 alb = clamp(c / (1.0 + dot(c, vec3(0.333))), 0.0, 0.9);
    vec3 a = 2.0404 * alb - 0.3324, b = -4.7951 * alb + 0.6417, d = 2.7552 * alb + 0.6903;
    vec3 multi = max(vec3(ao), ((ao * a + b) * ao + d) * ao);
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c *= mix(multi, vec3(1.0), smoothstep(1.2, 5.0, l));
  }
  if (uMist > 0.0) {
    float centre = viewDist(vUv);
    vec4 sum = vec4(0.0);
    for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) {
      vec2 at = vUv + (vec2(float(x), float(y)) - 0.5) * uTexel;
      float w = 1.0 / (0.02 + abs(viewDist(at) - centre) / max(centre, 0.05) * 10.0);
      sum += vec4(textureLod(tMist, at, 0.0).rgb, 1.0) * w;
    }
    c += sum.rgb / sum.w;
  }
  gl_FragColor = vec4(clamp(c, 0.0, 6e4), 1.0);
}
`;

const COC = /* glsl */ `
uniform float uFocus;
uniform float uAperture;
uniform float uMaxBlur;
// Signed size of the blur in pixels: negative in front of the plane in focus.
float coc(float dist) { return clamp((dist - uFocus) / max(dist, 1e-3) * uAperture, -uMaxBlur, uMaxBlur); }
`;

export const DOF_DOWN = /* glsl */ `
${DEPTH}
${COC}
uniform sampler2D tScene;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec3 sum = vec3(0.0); float w = 0.0; float lo = 1e5, hi = -1e5;
  for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) {
    vec2 uv = vUv + (vec2(float(x), float(y)) - 0.5) * uTexel;
    vec3 c = min(texture2D(tScene, uv).rgb, vec3(60.0));
    float k = coc(viewDist(uv));
    lo = min(lo, k); hi = max(hi, k);
    float ww = (0.08 + abs(k)) / (1.0 + max(c.r, max(c.g, c.b)) * 0.25);
    sum += c * ww; w += ww;
  }
  float k = abs(lo) > abs(hi) ? lo : hi;
  gl_FragColor = vec4(sum / w, k);
}
`;

export const DOF_GATHER = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uMaxBlur;
uniform float uTaps;
varying vec2 vUv;
void main() {
  vec4 c0 = texture2D(tSrc, vUv);
  vec4 bg = vec4(0.0), fg = vec4(0.0);
  float R = uMaxBlur;
  float n = 0.0;
  // Concentric rings, so every highlight opens into a clean disc.
  for (int ring = 0; ring < 6; ring++) {
    if (float(ring) >= uTaps) break;
    float count = ring == 0 ? 1.0 : float(ring) * 7.0;
    float rad = float(ring) / max(uTaps - 1.0, 1.0);
    for (int i = 0; i < 35; i++) {
      if (float(i) >= count) break;
      float a = (float(i) + 0.5 * mod(float(ring), 2.0)) / count * 6.2831853;
      vec2 off = vec2(cos(a), sin(a)) * rad * R;
      vec4 s = textureLod(tSrc, vUv + off * uTexel, 0.0);
      float d = rad * R;
      float far = max(min(c0.a, s.a), 0.0);
      float wb = clamp(far - d + 1.0, 0.0, 1.0);
      float wf = clamp(-s.a - d + 1.0, 0.0, 1.0) * step(0.6, -s.a);
      bg += vec4(s.rgb, 1.0) * wb;
      fg += vec4(s.rgb, 1.0) * wf;
      n += 1.0;
    }
  }
  bg.rgb /= max(bg.a, 1e-4);
  fg.rgb /= max(fg.a, 1e-4);
  float fa = clamp(fg.a * 3.14159265 / n, 0.0, 1.0);
  vec3 rgb = mix(bg.a > 0.0 ? bg.rgb : c0.rgb, fg.rgb, fa);
  gl_FragColor = vec4(rgb, fa);
}
`;

export const DOF_FILL = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec4 s = vec4(0.0);
  s += texture2D(tSrc, vUv + uTexel * vec2(-0.75, -0.75));
  s += texture2D(tSrc, vUv + uTexel * vec2(0.75, -0.75));
  s += texture2D(tSrc, vUv + uTexel * vec2(-0.75, 0.75));
  s += texture2D(tSrc, vUv + uTexel * vec2(0.75, 0.75));
  gl_FragColor = s * 0.25;
}
`;

export const DOF_MIX = /* glsl */ `
${DEPTH}
${COC}
uniform sampler2D tScene;
uniform sampler2D tBlur;
uniform vec2 uTexel;
varying vec2 vUv;
// Depth knows only one distance per pixel. Asking the neighbours too keeps the outline of a sharp thing smooth where
// the blur behind it begins. What lies in front of the focus and what lies behind it are added up: where the two meet,
// nothing is sharp.
vec2 soft(vec2 o) { float k = coc(viewDist(vUv + o * uTexel)); return smoothstep(0.7, 2.4, vec2(k, -k)); }
void main() {
  vec3 c = texture2D(tScene, vUv).rgb;
  vec4 b = texture2D(tBlur, vUv);
  vec2 k = (soft(vec2(0.0)) * 2.0 + soft(vec2(1.0, 0.0)) + soft(vec2(-1.0, 0.0)) + soft(vec2(0.0, 1.0)) + soft(vec2(0.0, -1.0))) / 6.0;
  gl_FragColor = vec4(mix(c, b.rgb, max(k.x + k.y, b.a)), 1.0);
}
`;

export const MOTION = /* glsl */ `
${DEPTH}
uniform sampler2D tScene;
uniform mat4 uNow;
uniform mat4 uBefore;
uniform float uShutter;
varying vec2 vUv;
void main() {
  float z = textureLod(tDepth, vUv, 0.0).x;
  vec4 w = uNow * vec4(vec3(vUv, z) * 2.0 - 1.0, 1.0);
  vec4 q = uBefore * vec4(w.xyz / w.w, 1.0);
  vec2 vel = (vUv - (q.xy / q.w * 0.5 + 0.5)) * uShutter;
  float len = length(vel);
  vel *= min(1.0, 0.045 / max(len, 1e-5));
  if (len < 0.0006 || q.w <= 0.0) { gl_FragColor = vec4(textureLod(tScene, vUv, 0.0).rgb, 1.0); return; }
  vec3 sum = vec3(0.0);
  float j = ign(gl_FragCoord.xy);
  for (int i = 0; i < 12; i++) sum += min(textureLod(tScene, vUv - vel * ((float(i) + j) / 12.0 - 0.5), 0.0).rgb, vec3(80.0));
  gl_FragColor = vec4(sum / 12.0, 1.0);
}
`;
