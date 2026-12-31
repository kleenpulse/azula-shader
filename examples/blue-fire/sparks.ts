import {
  AdditiveBlending,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  rng,
  ShaderMaterial,
  Vector3,
  type IUniform,
} from "../../index.ts";

export interface Sparks {
  mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  uniforms: { uLife: IUniform<number>; uMany: IUniform<number>; uFrom: IUniform<Vector3>; uTo: IUniform<Vector3>; uFlight: IUniform<number> };
}

/**
 * Sparks, each drawn as the streak that an eye sees of it. Most of them rise from the coals for ever, and where each one is follows from
 * the time alone. The last forty belong together: they are the one that flies from a fire to the next, with its tail.
 */
export function createSparks(at: Vector3, count = 220): Sparks {
  const TAIL = 40;
  const random = rng(11);
  const shape = new InstancedBufferGeometry();
  const quad = new PlaneGeometry(1, 1);
  shape.index = quad.index;
  shape.setAttribute("position", quad.attributes.position!);
  shape.setAttribute("aSeed", new InstancedBufferAttribute(Float32Array.from({ length: (count + TAIL) * 4 }, random), 4));
  shape.setAttribute(
    "aTail",
    new InstancedBufferAttribute(
      Float32Array.from({ length: count + TAIL }, (_, i) => (i < count ? -1 : (i - count) / TAIL)),
      1,
    ),
  );
  shape.instanceCount = count + TAIL;
  const uniforms = {
    uHome: { value: at },
    uLife: { value: 0 },
    uMany: { value: 0 },
    uFrom: { value: new Vector3() },
    uTo: { value: new Vector3() },
    uFlight: { value: -1 },
  };
  const mesh = new Mesh(
    shape,
    new ShaderMaterial({
      uniforms,
      transparent: true,
      blending: AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec4 aSeed;
        attribute float aTail;
        uniform vec3 uHome, uFrom, uTo;
        uniform float uLife, uMany, uFlight;
        varying vec3 vLight;
        varying vec2 vAt;
        vec3 rise(float age) {
          float a = aSeed.x * 6.2831853, r = sqrt(aSeed.y) * 0.42;
          float speed = mix(1.3, 3.8, aSeed.z), slow = mix(0.7, 1.5, aSeed.w);
          vec3 p = uHome + vec3(cos(a) * r, 0.0, sin(a) * r);
          p.y += speed * (1.0 - exp(-age * slow)) / slow;
          float swing = 1.0 - exp(-age * 0.8);
          p.x += (sin(age * mix(1.5, 4.0, aSeed.w) + a) * 0.22 + sin(age * 7.0 + a * 3.0) * 0.045) * swing + cos(a) * age * 0.16;
          p.z += (cos(age * mix(1.7, 3.6, aSeed.y) + a * 2.0) * 0.22 + cos(age * 6.1 + a) * 0.045) * swing + sin(a) * age * 0.16;
          return p;
        }
        vec3 fly(float t) {
          vec3 p = mix(uFrom, uTo, t);
          p.y += 4.0 * t * (1.0 - t) * (0.55 + 0.12 * length(uTo - uFrom));
          return p;
        }
        void main() {
          vec3 now, then;
          float size, bright;
          if (aTail < 0.0) {
            float span = mix(1.1, 3.2, aSeed.x * 0.5 + aSeed.w * 0.5);
            float turn = uLife / span + aSeed.z * 7.0, age = fract(turn) * span;
            now = rise(age);
            then = rise(max(0.0, age - 0.022));
            size = mix(0.0025, 0.007, aSeed.y * aSeed.y);
            bright = smoothstep(0.0, 0.04, age) * exp(-age * 1.5) * smoothstep(span, span * 0.6, age) * step(aSeed.w, uMany) * 46.0;
          } else {
            float t = uFlight - aTail * 0.34;
            now = fly(clamp(t, 0.0, 1.0));
            then = fly(clamp(t - 0.03, 0.0, 1.0));
            // What falls off the tail sinks and drifts.
            now += (aSeed.xyz - 0.5) * vec3(0.2, 0.14, 0.2) * aTail - vec3(0.0, aTail * aTail * 0.35, 0.0);
            then += (aSeed.xyz - 0.5) * vec3(0.2, 0.14, 0.2) * aTail - vec3(0.0, aTail * aTail * 0.35, 0.0);
            size = mix(0.022, 0.004, sqrt(aTail));
            bright = step(0.0, t) * step(uFlight, 1.3) * step(t, 1.0) * mix(60.0, 7.0, sqrt(aTail));
          }
          vec4 a = viewMatrix * vec4(now, 1.0), b = viewMatrix * vec4(then, 1.0);
          vec2 way = a.xy - b.xy;
          float long_ = length(way);
          way = long_ > 1e-5 ? way / long_ : vec2(0.0, 1.0);
          // Never thinner than a pixel or so. What is smaller is fainter instead.
          float least = -a.z * 0.0009, wide = max(size, least);
          vec4 mid = mix(a, b, 0.5);
          mid.xy += way * position.x * (long_ + wide) + vec2(-way.y, way.x) * position.y * wide;
          vAt = position.xy * 2.0;
          vLight = mix(vec3(1.0, 0.21, 0.025), vec3(1.0, 0.62, 0.24), clamp(bright / 30.0, 0.0, 1.0)) * bright * (size / wide);
          gl_Position = bright > 0.001 ? projectionMatrix * mid : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vLight;
        varying vec2 vAt;
        void main() {
          float soft = smoothstep(1.0, 0.3, abs(vAt.y)) * smoothstep(1.0, 0.6, abs(vAt.x));
          // The lens takes them for a part of the wall behind, unless they say how near they are.
          if (soft < 0.2) discard;
          gl_FragColor = vec4(vLight * soft, 1.0);
        }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return { mesh, uniforms };
}
