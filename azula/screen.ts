import {
  BufferAttribute,
  BufferGeometry,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  OrthographicCamera,
  RepeatWrapping,
  RGBAFormat,
  ShaderMaterial,
  WebGLRenderTarget,
  type IUniform,
  type Texture,
  type WebGLRenderer,
} from "../core/index.ts";
import { COMMON, FULLSCREEN, NOISE } from "./glsl.ts";

const triangle = () => {
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  g.setAttribute("uv", new BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
  return g;
};

/** Turns a direction into the place to read in a round-the-world picture (an `hdri().sky`, or what `defocus` returns). */
export const EQUIRECT = /* glsl */ `
vec2 equirect(vec3 d) { d = normalize(d); return vec2(atan(d.z, d.x) / 6.28318530718 + 0.5, asin(clamp(d.y, -1.0, 1.0)) / 3.14159265359 + 0.5); }
`;

/**
 * A backdrop that fills the picture behind everything: skies, voids, painted light.
 * The fragment shader gets `vUv` (0…1) and `vRay` (the direction it looks along, in the world), and writes `gl_FragColor`.
 */
export function backdrop(fragment: string, uniforms: Record<string, IUniform> = {}): Mesh<BufferGeometry, ShaderMaterial> {
  const m = new ShaderMaterial({
    vertexShader: FULLSCREEN,
    fragmentShader: `varying vec2 vUv;\nvarying vec3 vRay;\n${COMMON}\n${NOISE}\n${EQUIRECT}\n${fragment}`,
    uniforms,
    depthWrite: false,
    depthTest: true,
    toneMapped: false,
  });
  const mesh = new Mesh(triangle(), m);
  mesh.frustumCulled = false;
  mesh.renderOrder = -1000;
  return mesh;
}

/**
 * Draws one picture on the graphics card and keeps it: for anything that is costly to work out and never changes
 * (a blurred sky, a painted wall, wood grain). The fragment shader gets `vUv` and writes `gl_FragColor`.
 */
export function bake(
  renderer: WebGLRenderer,
  w: number,
  h: number,
  fragment: string,
  uniforms: Record<string, IUniform> = {},
  o: { mips?: boolean; repeat?: boolean; type?: number } = {},
): Texture {
  const rt = new WebGLRenderTarget(w, h, { type: (o.type as typeof HalfFloatType) ?? HalfFloatType, format: RGBAFormat, depthBuffer: false });
  rt.texture.generateMipmaps = o.mips ?? true;
  rt.texture.minFilter = o.mips === false ? LinearFilter : LinearMipmapLinearFilter;
  rt.texture.magFilter = LinearFilter;
  rt.texture.anisotropy = 8;
  if (o.repeat !== false) rt.texture.wrapS = rt.texture.wrapT = RepeatWrapping;
  const m = new ShaderMaterial({
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: `varying vec2 vUv;\n${COMMON}\n${NOISE}\n${EQUIRECT}\n${fragment}`,
    uniforms,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  const mesh = new Mesh(triangle(), m);
  mesh.frustumCulled = false;
  const before = renderer.getRenderTarget();
  renderer.setRenderTarget(rt);
  renderer.render(mesh, new OrthographicCamera(-1, 1, 1, -1, 0, 1));
  renderer.setRenderTarget(before);
  mesh.geometry.dispose();
  m.dispose();
  return rt.texture;
}

/**
 * A round-the-world picture as a lens sees it when it is focused on something close: every lamp opens into a disc.
 * Worked out once. `angle` is the radius of the discs in radians, `most` caps the brightest lamps.
 */
export function defocus(renderer: WebGLRenderer, sky: Texture, o: { angle?: number; most?: number; w?: number } = {}): Texture {
  const w = o.w ?? 2048;
  const t = bake(
    renderer,
    w,
    w / 2,
    /* glsl */ `
    uniform sampler2D tSky;
    uniform float uAngle, uMost;
    void main() {
      float a = (vUv.x - 0.5) * TAU, e = (vUv.y - 0.5) * PI;
      vec3 d = vec3(cos(a) * cos(e), sin(e), sin(a) * cos(e));
      vec3 x = vec3(-sin(a), 0.0, cos(a)), y = cross(x, d);
      vec3 s = vec3(0.0); float n = 0.0;
      float turn = h12(gl_FragCoord.xy) * 0.35;
      for (int i = 0; i < 220; i++) {
        float r = sqrt((float(i) + 0.5) / 220.0), k = float(i) * 2.399963 + turn;
        vec3 q = d + (x * cos(k) + y * sin(k)) * r * uAngle;
        // Real lenses leave a slightly brighter edge on the disc.
        float g = 0.85 + 0.5 * smoothstep(0.72, 0.97, r);
        s += min(textureLod(tSky, equirect(q), 1.0).rgb, vec3(uMost)) * g; n += g;
      }
      gl_FragColor = vec4(s / n, 1.0);
    }`,
    { tSky: { value: sky }, uAngle: { value: o.angle ?? 0.035 }, uMost: { value: o.most ?? 60 } },
  );
  return t;
}
