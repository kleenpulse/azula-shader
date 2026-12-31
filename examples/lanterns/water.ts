import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NOISE,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  wander,
  type IUniform,
  type Matrix4,
  type Texture,
} from "../../index.ts";

/** A lake at night: it mirrors everything, and what light falls on it makes it glow a little. */
export function water(tNoise: Texture, mirror: { texture: Texture; matrix: Matrix4 }, uLife: IUniform<number>): Mesh {
  const material = new MeshLambertMaterial({ color: 0x0e2c33 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { tNoise: { value: tNoise }, tMirror: { value: mirror.texture }, uMirror: { value: mirror.matrix }, uLife });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform mat4 uMirror;\nvarying vec4 vMirror;\nvarying vec3 vWorld;")
      .replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nvWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvMirror = uMirror * vec4(vWorld, 1.0);",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
        uniform highp sampler3D tNoise;
        uniform sampler2D tMirror;
        uniform float uLife;
        varying vec4 vMirror;
        varying vec3 vWorld;
        vec2 slope(vec3 p) {
          const vec2 e = vec2(1.0 / 64.0, 0.0);
          float h = texture(tNoise, p).a;
          return vec2(texture(tNoise, p + e.xyy).a - h, texture(tNoise, p + e.yyx).a - h) / e.x;
        }`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        /* glsl */ `
        // Small waves of three sizes that run into each other. Far away they are finer than a point of the picture and only blur it.
        float distant = length(vViewPosition);
        vec2 tilt = slope(vec3(vWorld.x * 0.045 + uLife * 0.006, uLife * 0.021, vWorld.z * 0.07)) * 0.011
          + slope(vec3(vWorld.x * 0.17 - uLife * 0.011, uLife * 0.034, vWorld.z * 0.23 + uLife * 0.013)) * 0.0085 * exp(-distant * 0.012)
          + slope(vec3(vWorld.z * 0.61, uLife * 0.055, vWorld.x * 0.61 + uLife * 0.03)) * 0.0045 * exp(-distant * 0.05);
        normal = normalize((viewMatrix * vec4(-tilt.x, 1.0, -tilt.y, 0.0)).xyz);`,
      )
      .replace(
        "#include <opaque_fragment>",
        /* glsl */ `
        {
          vec3 eye = normalize(vViewPosition);
          float facing = clamp(dot(normal, eye), 0.0, 1.0);
          // A wave that leans throws the picture a long way up or down, and hardly to the side.
          vec2 lean = (viewMatrix * vec4(-tilt.x, 0.0, -tilt.y, 0.0)).xz;
          vec2 seen = vMirror.xy / vMirror.w + lean * vec2(0.9, 2.3) * vec2(0.5625, 1.0);
          float blur = 0.6 + 1.8 * smoothstep(5.0, 70.0, distant);
          vec3 there = textureLod(tMirror, seen, blur).rgb * 0.75 + textureLod(tMirror, seen + lean * vec2(0.2, 1.3), blur + 1.5).rgb * 0.25;
          outgoingLight += there * (0.03 + 0.97 * pow(1.0 - facing, 4.0));
        }
        #include <opaque_fragment>`,
      );
  };
  material.customProgramCacheKey = () => "lake";
  const lake = new Mesh(new PlaneGeometry(700, 500).rotateX(-Math.PI / 2).translate(0, 0, -170), material);
  lake.receiveShadow = true;
  return lake;
}

/** The hour after sunset: still blue, with a last light over the mountains, and all the stars. */
export function sky(uLife: IUniform<number>): Mesh {
  const dome = new Mesh(
    new SphereGeometry(440, 48, 32),
    new ShaderMaterial({
      uniforms: { uLife },
      side: BackSide,
      depthWrite: false,
      vertexShader: "varying vec3 vWay; void main() { vWay = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: /* glsl */ `
        varying vec3 vWay;
        uniform float uLife;
        ${NOISE}
        void main() {
          vec3 way = normalize(vWay);
          float high = max(way.y, 0.0);
          vec3 colour = mix(vec3(0.030, 0.062, 0.115), vec3(0.0045, 0.0085, 0.024), 1.0 - exp(-high * 3.4));
          float west = 0.5 + 0.5 * dot(normalize(way.xz + 1e-5), normalize(vec2(0.32, -1.0)));
          colour += vec3(0.105, 0.052, 0.050) * exp(-high * 11.0) * west * west * west;
          // A band of far stars, with dark clouds of dust in it.
          vec3 band = normalize(vec3(0.62, 0.42, 0.66));
          float across = dot(way, band);
          float milk = exp(-across * across * 26.0) * smoothstep(0.32, 0.75, fbm(way * 4.0 + 3.0, 5));
          colour += vec3(0.011, 0.013, 0.021) * milk * smoothstep(0.05, 0.4, high);
          for (int i = 0; i < 2; i++) {
            float fine = i == 0 ? 90.0 : 190.0;
            vec3 p = way * fine, cell = floor(p), at = h33(cell + float(i) * 17.0);
            float bright = pow(h13(cell + 5.0), i == 0 ? 26.0 : 13.0);
            float away = length(fract(p) - 0.2 - at * 0.6);
            float twinkle = 0.75 + 0.25 * sin(uLife * (2.0 + at.x * 4.0) + at.y * 40.0);
            colour += mix(vec3(0.7, 0.82, 1.0), vec3(1.0, 0.86, 0.7), at.z) * bright * twinkle * smoothstep(0.16, 0.0, away) * smoothstep(0.02, 0.25, high) * (0.7 + 0.8 * milk);
          }
          gl_FragColor = vec4(colour, 1.0);
        }`,
    }),
  );
  dome.renderOrder = -1;
  return dome;
}

/** Mountains, one behind the other. The further away, the more of the night lies in front of them. */
export function mountains(): Mesh[] {
  const near = new Color(0x04070c);
  const far = new Color(0.021, 0.041, 0.075);
  return [0, 1, 2, 3].map((row) => {
    const steps = 420;
    const z = -118 - row * 62;
    const wide = 560 + row * 160;
    const points = new Float32Array((steps + 1) * 6);
    const index: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const x = (i / steps - 0.5) * wide;
      // Where it is high it is rough as well, and the valleys are smooth: Musgrave, "Procedural Fractal Terrains" (1994).
      let ridge = 0;
      for (let k = 0, size = 0.009, high = 1, last = 1; k < 7; k++, size *= 2.13, high *= 0.52) {
        last = Math.min(1, (1 - Math.abs(wander(x * size + row * 31, 40 + k + row * 9))) ** 1.6 * last * 1.5);
        ridge += last * high;
      }
      // The valley lies behind the gate.
      const open = 1 - 0.62 * Math.exp(-(((x - 22) / (60 + row * 34)) ** 2));
      const y = Math.max(0, (ridge - 0.35) * (13 + row * 15) * open);
      points.set([x, -1, z, x, y, z], i * 6);
      if (i) index.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1);
    }
    const shape = new BufferGeometry().setAttribute("position", new BufferAttribute(points, 3)).setIndex(index);
    shape.computeVertexNormals();
    return new Mesh(shape, new MeshBasicMaterial({ color: near.clone().lerp(far, ((row + 1) / 4) ** 1.3), fog: false, side: 2 }));
  });
}
