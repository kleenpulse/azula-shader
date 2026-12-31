import {
  HalfFloatType,
  LinearFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  RGBAFormat,
  ShaderMaterial,
  Vector2,
  Vector4,
  WebGLRenderTarget,
  type Texture,
  type WebGLRenderer,
} from "../core/index.ts";

/**
 * Water that answers the hand. A small height field in which waves spread, bounce off the edges and die away.
 * It is live: in a still, or after a jump, it is flat. Rings that belong to the story should come from RINGS below.
 *
 * `texture`: r = height, g = speed, b/a = slope along u and v. Read it with the surface's own 0…1 coordinates.
 */
export interface Ripples {
  readonly texture: Texture;
  /** Touch the water at u, v (0…1). `radius` in the same units, `strength` about 0.02…0.3. */
  drop(u: number, v: number, radius?: number, strength?: number): void;
  step(renderer: WebGLRenderer, dt: number): void;
  reset(): void;
}

export function createRipples(o: { size?: number; aspect?: number; damping?: number; speed?: number } = {}): Ripples {
  const n = o.size ?? 384;
  const aspect = o.aspect ?? 1;
  const w = Math.round(n * aspect);
  const make = () => {
    const rt = new WebGLRenderTarget(w, n, { type: HalfFloatType, format: RGBAFormat, depthBuffer: false });
    rt.texture.minFilter = rt.texture.magFilter = LinearFilter;
    return rt;
  };
  let a = make();
  let b = make();
  const MAX = 8;
  const drops = Array.from({ length: MAX }, () => new Vector4());
  const mat = new ShaderMaterial({
    uniforms: {
      tWas: { value: null },
      uTexel: { value: new Vector2(1 / w, 1 / n) },
      uDrops: { value: drops },
      uAspect: { value: aspect },
      uDamp: { value: o.damping ?? 0.992 },
      uSpeed: { value: o.speed ?? 0.42 },
      uClear: { value: 1 },
    },
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: /* glsl */ `
      uniform sampler2D tWas; uniform vec2 uTexel; uniform vec4 uDrops[${MAX}]; uniform float uAspect, uDamp, uSpeed, uClear;
      varying vec2 vUv;
      void main() {
        if (uClear > 0.5) { gl_FragColor = vec4(0.0); return; }
        vec4 c = textureLod(tWas, vUv, 0.0);
        float l = textureLod(tWas, vUv - vec2(uTexel.x, 0.0), 0.0).r, r = textureLod(tWas, vUv + vec2(uTexel.x, 0.0), 0.0).r;
        float d = textureLod(tWas, vUv - vec2(0.0, uTexel.y), 0.0).r, u = textureLod(tWas, vUv + vec2(0.0, uTexel.y), 0.0).r;
        float speed = (c.g + ((l + r + d + u) * 0.25 - c.r) * uSpeed * 2.0) * uDamp;
        float h = (c.r + speed) * 0.9994;
        for (int i = 0; i < ${MAX}; i++) {
          vec4 k = uDrops[i];
          if (k.z <= 0.0) continue;
          float q = length((vUv - k.xy) * vec2(uAspect, 1.0)) / k.z;
          h -= k.w * exp(-q * q * 2.0);
        }
        gl_FragColor = vec4(h, speed, (r - l) * 0.5, (u - d) * 0.5);
      }`,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  let next = 0;
  let clear = true;
  let owed = 0;
  let calm = 0;
  return {
    get texture() {
      return a.texture;
    },
    drop(u, v, radius = 0.02, strength = 0.08) {
      drops[next % MAX]!.set(u, v, radius, strength);
      next++;
      calm = 0;
    },
    step(renderer, dt) {
      calm += dt;
      if (!clear && calm > 14) return;
      const target = renderer.getRenderTarget();
      owed = Math.min(owed + dt * 60, 3);
      const steps = clear ? 1 : Math.floor(owed);
      owed -= steps;
      for (let i = 0; i < steps; i++) {
        mat.uniforms.tWas!.value = a.texture;
        mat.uniforms.uClear!.value = clear ? 1 : 0;
        renderer.setRenderTarget(b);
        renderer.render(quad, cam);
        [a, b] = [b, a];
        clear = false;
        for (const d of drops) d.set(0, 0, 0, 0);
      }
      renderer.setRenderTarget(target);
    },
    reset() {
      clear = true;
      owed = 0;
      for (const d of drops) d.set(0, 0, 0, 0);
    },
  };
}

/**
 * Rings from a drop, worked out from its age alone, so they are the same in every still and run backwards cleanly.
 * `ring` returns height in x and slope in yz; add up as many as are needed. `size` is how far the ring has spread per second.
 * `rain` scatters small rings for ever: `density` is cells per unit, `t` is time.
 */
export const RINGS = /* glsl */ `
vec3 ring(vec2 p, vec2 at, float age, float size, float strength) {
  if (age <= 0.0) return vec3(0.0);
  vec2 d = p - at; float r = length(d) + 1e-5;
  float front = size * age, wave = size * 0.16 * (1.0 + age * 0.35);
  float x = (r - front) / wave;
  float env = exp(-x * x * 0.35) * smoothstep(0.0, 0.08, age) * exp(-age * 1.1) * strength / (1.0 + front * 1.5 / max(size, 1e-4));
  float h = env * cos(x * 3.2);
  float slope = -env * (3.2 * sin(x * 3.2) + 0.7 * x * cos(x * 3.2)) / wave;
  return vec3(h, d / r * slope);
}
vec3 rain(vec2 p, float density, float t, float size, float strength) {
  vec3 s = vec3(0.0); vec2 c = floor(p * density);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = c + vec2(float(x), float(y));
    float seed = fract(sin(dot(mod(g, 289.0), vec2(12.9898, 78.233))) * 4375.5453);
    float life = t * (0.7 + 0.5 * seed) + seed * 17.0; float n = floor(life);
    vec2 at = (g + 0.15 + 0.7 * vec2(fract(sin(n * 1.7 + seed * 91.0) * 437.58), fract(sin(n * 2.3 + seed * 57.0) * 918.21))) / density;
    s += ring(p, at, (life - n) * 1.1, size, strength * (0.4 + 0.6 * fract(seed * 7.3 + n * 0.37)));
  }
  return s;
}
`;
