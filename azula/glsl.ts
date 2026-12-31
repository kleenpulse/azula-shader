/** Shader snippets shared by the scenes. All noise is built without sin(), so it never sparkles. */
export const NOISE = /* glsl */ `
float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float h13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec2 h21(float p) { vec3 q = fract(vec3(p) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
vec2 h22(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
vec3 h33(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h12(i), h12(i + vec2(1, 0)), f.x), mix(h12(i + vec2(0, 1)), h12(i + vec2(1, 1)), f.x), f.y); }
float vnoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h13(i), h13(i + vec3(1, 0, 0)), f.x), mix(h13(i + vec3(0, 1, 0)), h13(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h13(i + vec3(0, 0, 1)), h13(i + vec3(1, 0, 1)), f.x), mix(h13(i + vec3(0, 1, 1)), h13(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
float gnoise(vec3 p) { vec3 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  #define GN(o) dot(h33(i + o) * 2.0 - 1.0, f - o)
  return mix(mix(mix(GN(vec3(0, 0, 0)), GN(vec3(1, 0, 0)), u.x), mix(GN(vec3(0, 1, 0)), GN(vec3(1, 1, 0)), u.x), u.y),
             mix(mix(GN(vec3(0, 0, 1)), GN(vec3(1, 0, 1)), u.x), mix(GN(vec3(0, 1, 1)), GN(vec3(1, 1, 1)), u.x), u.y), u.z); }
const mat2 ROT2 = mat2(0.80, 0.60, -0.60, 0.80);
const mat3 ROT3 = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
float fbm(vec2 p, int oct) { float a = 0.5, s = 0.0, n = 0.0; for (int i = 0; i < 9; i++) { if (i >= oct) break; s += a * vnoise(p); n += a; a *= 0.5; p = ROT2 * p * 2.03; } return s / n; }
float fbm(vec3 p, int oct) { float a = 0.5, s = 0.0, n = 0.0; for (int i = 0; i < 9; i++) { if (i >= oct) break; s += a * vnoise(p); n += a; a *= 0.5; p = ROT3 * p * 2.02; } return s / n; }
vec2 worley(vec3 p) { vec3 i = floor(p), f = fract(p); vec2 d = vec2(8.0);
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec3 g = vec3(float(x), float(y), float(z)); vec3 r = g + h33(i + g) - f; float k = dot(r, r);
    if (k < d.x) { d.y = d.x; d.x = k; } else if (k < d.y) d.y = k; }
  return sqrt(d); }
`;

export const COMMON = /* glsl */ `
#define PI 3.14159265359
#define TAU 6.28318530718
#define sat(x) clamp(x, 0.0, 1.0)
float luma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
mat2 rot(float a) { float s = sin(a), c = cos(a); return mat2(c, -s, s, c); }
vec3 srgb(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
float remap01(float x, float a, float b) { return clamp((x - a) / (b - a), 0.0, 1.0); }
`;

/** A full-screen triangle's vertex shader, for skies and backdrops drawn in clip space at the far plane. */
export const FULLSCREEN = /* glsl */ `
varying vec2 vUv;
varying vec3 vRay;
void main() {
  vUv = uv;
  vec4 far = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0);
  vRay = (inverse(viewMatrix) * vec4(far.xyz / far.w, 0.0)).xyz;
  gl_Position = vec4(position.xy, 0.99999, 1.0);
}
`;
