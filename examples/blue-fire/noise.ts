import {
  LinearFilter,
  Mesh,
  NOISE,
  OrthographicCamera,
  PlaneGeometry,
  RepeatWrapping,
  ShaderMaterial,
  WebGL3DRenderTarget,
  type Texture,
  type WebGLRenderer,
} from "../../index.ts";

/**
 * Noise as a block that repeats in every direction, painted on the graphics card slice by slice. To read it costs next to
 * nothing, so flames, stone and bronze can all be made of it. rgb are three fields that know nothing of each other, for pushing
 * things about; a is a finer one.
 */
export function noiseBlock(renderer: WebGLRenderer, size = 64): Texture {
  const round = { wrapS: RepeatWrapping, wrapT: RepeatWrapping, wrapR: RepeatWrapping } as const;
  const block = new WebGL3DRenderTarget(size, size, size, { depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter, ...round });
  const uZ = { value: 0 };
  const paint = new ShaderMaterial({
    uniforms: { uZ },
    depthTest: false,
    vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uZ;
      ${NOISE}
      vec3 lean(vec3 cell, float period, float seed) { return h33(mod(cell, period) + seed) * 2.0 - 1.0; }
      float field(vec3 p, float period, float seed) {
        p *= period;
        vec3 i = floor(p), f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
        #define AT(o) dot(lean(i + o, period, seed), f - o)
        return mix(mix(mix(AT(vec3(0, 0, 0)), AT(vec3(1, 0, 0)), u.x), mix(AT(vec3(0, 1, 0)), AT(vec3(1, 1, 0)), u.x), u.y),
                   mix(mix(AT(vec3(0, 0, 1)), AT(vec3(1, 0, 1)), u.x), mix(AT(vec3(0, 1, 1)), AT(vec3(1, 1, 1)), u.x), u.y), u.z);
      }
      float layers(vec3 p, float period, float seed) {
        return 0.5 + 0.62 * (field(p, period, seed) + 0.5 * field(p, period * 2.0, seed + 7.0) + 0.25 * field(p, period * 4.0, seed + 19.0));
      }
      void main() {
        vec3 p = vec3(vUv, uZ);
        gl_FragColor = vec4(layers(p, 4.0, 11.0), layers(p, 4.0, 41.0), layers(p, 4.0, 83.0), layers(p, 8.0, 131.0));
      }`,
  });
  const sheet = new Mesh(new PlaneGeometry(2, 2), paint);
  const eye = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const before = renderer.getRenderTarget();
  for (let z = 0; z < size; z++) {
    uZ.value = (z + 0.5) / size;
    renderer.setRenderTarget(block, z);
    renderer.render(sheet, eye);
  }
  renderer.setRenderTarget(before);
  sheet.geometry.dispose();
  paint.dispose();
  return block.texture;
}
