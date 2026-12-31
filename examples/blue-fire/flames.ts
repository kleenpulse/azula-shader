import {
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  NOISE,
  ShaderMaterial,
  Vector2,
  type IUniform,
  type Texture,
  type Vector3,
} from "../../index.ts";

/** Where a fire burns, and how wide its bowl is. */
export interface Hearth {
  at: Vector3;
  radius: number;
}

export interface Flames {
  mesh: InstancedMesh;
  uniforms: { uTime: IUniform<number>; uHeat: IUniform<number>; uWind: IUniform<Vector2> };
  /** How high a fire burns: 0 is out, 1 is a good fire, more is a flare. */
  feed(fire: number, lit: number): void;
}

/** The space that a fire may fill, measured in the radius of its bowl. */
const TOP = 5;
const WIDE = 2.1;
/** Narrow where it stands in the bowl, so that the rim can hide its foot, and wide where it sways. */
const SPACE: [number, number][] = [
  [0, 0],
  [0.95, 0],
  [1.06, 0.07],
  [1.6, 0.3],
  [WIDE, 0.9],
  [WIDE, TOP],
  [0, TOP],
];

/**
 * Fire as a glowing gas. For every pixel the shader walks through the space over the bowl and adds up what burns there. Flames
 * are thin sheets, where the gas meets the air; the light comes from there, and from the soot inside, which grows less with more air.
 */
export function createFlames(noise: Texture, hearths: Hearth[]): Flames {
  const space = new LatheGeometry(
    SPACE.map(([r, y]) => new Vector2(r, y)),
    24,
  );
  const state = new InstancedBufferAttribute(new Float32Array(hearths.length * 2), 2).setUsage(DynamicDrawUsage);
  space.setAttribute("aFire", state);
  const uniforms = { tNoise: { value: noise }, uTime: { value: 0 }, uHeat: { value: 0 }, uWind: { value: new Vector2() } };
  const material = new ShaderMaterial({
    uniforms,
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    defines: { STEPS: 60, TOP: TOP.toFixed(1), WIDE: WIDE.toFixed(1) },
    vertexShader: /* glsl */ `
      attribute vec2 aFire;
      varying vec3 vAt, vFrom;
      varying vec2 vFire;
      void main() {
        mat4 place = modelMatrix * instanceMatrix;
        vAt = position;
        vFrom = (inverse(place) * vec4(cameraPosition, 1.0)).xyz;
        vFire = aFire;
        gl_Position = projectionMatrix * viewMatrix * place * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      precision highp sampler3D;
      uniform sampler3D tNoise;
      uniform float uTime, uHeat;
      uniform vec2 uWind;
      varying vec3 vAt, vFrom;
      varying vec2 vFire;
      ${NOISE}

      /** How much fuel there is at a place: above 0 it burns, and at 0 it meets the air. "torn" is how it is inside. */
      float fuel(vec3 p, out float high, out float torn) {
        float seed = vFire.x, lit = vFire.y, t = uTime + seed * 31.0;
        high = p.y / (3.4 * lit + 0.001);
        // Whatever rises is bent slowly and curled quickly, and more so the higher it gets.
        float loose = smoothstep(0.0, 0.55, high);
        p.xz -= uWind * p.y * p.y * 0.12;
        vec3 bend = texture(tNoise, vec3(p.x, p.y * 0.5 - t * 1.15, p.z) * 0.13 + seed).rgb - 0.5;
        p.xz += bend.xz * loose * 2.0;
        vec3 curl = texture(tNoise, vec3(p.x, p.y * 0.55 - t * 1.9, p.z) * 0.31 + bend * 0.1).rgb - 0.5;
        p += curl * vec3(1.15, 0.8, 1.15) * loose;
        float fine = texture(tNoise, vec3(p.x, p.y * 0.42 - t * 2.3, p.z) * 0.36 + seed * 0.7).a - 0.5;
        torn = curl.y - fine;
        // It is drawn in by what rises in the middle, and torn into tongues on the way up.
        float wide = 0.98 * (1.0 - 0.68 * smoothstep(0.0, 0.85, high));
        return 1.0 - length(p.xz) / wide - fine * (0.5 + 3.0 * high) - high * high * 0.8;
      }

      void main() {
        float lit = vFire.y, top = min(TOP, 4.2 * lit);
        vec3 way = normalize(vAt - vFrom);
        if (lit < 0.01 || (vAt.y > top && way.y > -1e-5)) discard;
        // As far as the other side of an upright drum round the whole space.
        float a = dot(way.xz, way.xz), b = dot(vAt.xz, way.xz), c = dot(vAt.xz, vAt.xz) - WIDE * WIDE;
        float far = a > 1e-5 ? (-b + sqrt(max(0.0, b * b - a * c))) / a : 9.0;
        if (way.y > 1e-5) far = min(far, (top - vAt.y) / way.y);
        else if (way.y < -1e-5) far = min(far, -vAt.y / way.y);
        float stride = far / float(STEPS), at = stride * h12(gl_FragCoord.xy + fract(uTime) * 61.0);
        float thin = mix(0.105, 0.08, uHeat), high, torn;
        float before = fuel(vAt + way * at, high, torn);
        vec3 light = vec3(0.0);
        float clear = 1.0;
        for (int i = 1; i < STEPS; i++) {
          at += stride;
          float now = fuel(vAt + way * at, high, torn), z = 0.5 * (before + now), change = now - before;
          // A sheet is thinner than a step, and to look at single points would hit it only by chance. What lies between two of them
          // can be told exactly: the brightness across a sheet is the slope of a tanh.
          vec2 ends = tanh(clamp(vec2(before, now) / thin, -9.0, 9.0));
          float sheet = abs(change) > 0.002 ? thin * (ends.y - ends.x) / change : 1.0 - ends.x * ends.y;
          before = now;
          if (z < -0.35 && sheet < 0.003) continue;
          float soot = smoothstep(0.0, 0.45, z) * smoothstep(-0.05, 0.3, high) * mix(0.3, 1.5, smoothstep(-0.25, 0.25, torn));
          float foot = 1.0 - smoothstep(0.0, 0.35, high);
          // With little air it is the soot that glows, as hot as it is; with much of it the gas itself, which is blue.
          vec3 poor = vec3(1.0, 0.24, 0.025) * sheet * (4.4 - 3.7 * foot) + vec3(0.02, 0.07, 0.7) * sheet * foot * 0.1
                    + mix(vec3(1.0, 0.15, 0.01), vec3(1.0, 0.42, 0.085), smoothstep(0.05, 0.7, z)) * soot * 3.4;
          vec3 rich = vec3(0.035, 0.21, 1.0) * sheet * 5.0
                    + mix(vec3(0.02, 0.16, 1.0), vec3(0.42, 0.8, 1.0), smoothstep(0.15, 0.75, z) * (0.12 + 0.88 * foot)) * soot * (2.4 + 5.0 * foot);
          light += mix(poor, rich, uHeat) * clear * stride;
          clear *= exp(-soot * stride * mix(1.5, 0.35, uHeat));
        }
        float young = min(lit * 3.0, 1.0);
        gl_FragColor = vec4(light * young, (1.0 - clear) * young);
      }`,
  });
  const mesh = new InstancedMesh(space, material, hearths.length);
  const place = new Matrix4();
  hearths.forEach(({ at, radius }, i) => {
    mesh.setMatrixAt(i, place.makeScale(radius, radius, radius).setPosition(at));
    state.setXY(i, i * 0.37, 0);
  });
  mesh.renderOrder = 2;
  return {
    mesh,
    uniforms,
    feed(fire, lit) {
      state.setY(fire, lit);
      state.needsUpdate = true;
    },
  };
}
