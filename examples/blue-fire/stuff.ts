import { MeshStandardMaterial, NOISE, type IUniform, type Matrix4, type Texture } from "../../index.ts";

/**
 * Gives a material its grain. `finish` is a piece of shader that may change `diffuseColor`, `roughnessFactor`, `metalnessFactor`,
 * `totalEmissiveRadiance` and `normal`; `light` one that may add to `outgoingLight`. Both know where in the world they are (`vWorld`) and
 * have the block of noise (`tNoise`). So nothing here needs texture coordinates, and no two columns are alike.
 */
function worked(material: MeshStandardMaterial, name: string, uniforms: Record<string, IUniform>, finish: string, light = ""): MeshStandardMaterial {
  const declared = Object.keys(uniforms).map(
    (u) => ({ uMirror: "", tMirror: "uniform sampler2D tMirror;", tNoise: "uniform highp sampler3D tNoise;" })[u] ?? `uniform float ${u};`,
  );
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vWorld;\n${light ? "uniform mat4 uMirror;\nvarying vec4 vMirror;" : ""}`)
      .replace(
        "#include <project_vertex>",
        /* glsl */ `#include <project_vertex>
        vec4 inWorld = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          inWorld = instanceMatrix * inWorld;
        #endif
        inWorld = modelMatrix * inWorld;
        vWorld = inWorld.xyz;
        ${light ? "vMirror = uMirror * inWorld;" : ""}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        /* glsl */ `#include <common>
        ${declared.join("\n")}
        varying vec3 vWorld;
        ${light ? "varying vec4 vMirror;" : ""}
        ${NOISE}
        /** How the ground rises and falls at a place, for tilting the normal. From one point of the block to the next, or it would have steps. */
        vec3 slope(vec3 p, float size) {
          const vec2 e = vec2(1.0 / 64.0, 0.0);
          p *= size;
          float h = texture(tNoise, p).a;
          return vec3(texture(tNoise, p + e.xyy).a - h, texture(tNoise, p + e.yxy).a - h, texture(tNoise, p + e.yyx).a - h) / e.x;
        }
        /** A joint of some width, from the distance to it. Where it is finer than a point of the picture it grows faint, or it would break into dots. */
        float seam(float away, float width) {
          float point = max(length(dFdx(vWorld)), length(dFdy(vWorld)));
          return (1.0 - smoothstep(0.5 * width - 0.5 * point, 0.5 * width + 0.5 * point, away)) * min(1.0, width / point);
        }
        /** Distance to the nearest joint between blocks (x) and a number for each block (y). u runs along a course, v across them. */
        vec2 blocks(float u, float v, float count, float length) {
          float course = floor(v), n = floor(count), cell = floor(u * n + 0.5 * mod(course, 2.0));
          vec2 q = abs(fract(vec2(u * n + 0.5 * mod(course, 2.0), v)) - 0.5);
          return vec2(min((0.5 - q.x) * length / n, 0.5 - q.y), h12(vec2(mod(cell, n), course) + 3.7));
        }`,
      )
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>\n${finish}`)
      // A floor that mirrors the hall itself needs no picture of it.
      .replace("#include <lights_fragment_maps>", light ? "" : "#include <lights_fragment_maps>")
      .replace("#include <opaque_fragment>", `${light}\n#include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => name;
  return material;
}

/** Pale stone, a little worn. The columns are one piece. */
export const column = (tNoise: Texture) =>
  worked(
    new MeshStandardMaterial({ color: 0x8d8578, roughness: 0.82 }),
    "column",
    { tNoise: { value: tNoise } },
    /* glsl */ `
    float wear = texture(tNoise, vWorld * 0.21).a, dust = texture(tNoise, vWorld * vec3(0.5, 0.09, 0.5)).g;
    diffuseColor.rgb *= mix(0.55, 1.15, wear) * mix(vec3(1.0, 0.93, 0.82), vec3(0.86, 0.95, 1.05), dust);
    roughnessFactor *= mix(1.1, 0.8, wear);
    normal = normalize(normal - (viewMatrix * vec4(slope(vWorld, 0.45) * 0.035 + slope(vWorld, 1.7) * 0.012, 0.0)).xyz);`,
  );

/** The wall round the hall, in courses of large blocks. */
export const wall = (tNoise: Texture) =>
  worked(
    new MeshStandardMaterial({ color: 0x6f6a63, roughness: 0.9 }),
    "wall",
    { tNoise: { value: tNoise } },
    /* glsl */ `
    vec2 block = blocks(atan(vWorld.z, vWorld.x) / 6.2831853, vWorld.y / 0.95, 34.0, 69.0);
    float worn = texture(tNoise, vWorld * 0.19).a, joint = seam(block.x + (worn - 0.5) * 0.02, 0.042);
    diffuseColor.rgb *= mix(0.6, 1.1, worn) * mix(0.75, 1.1, block.y) * (1.0 - joint * 0.8);
    normal = normalize(normal - (viewMatrix * vec4(slope(vWorld, 0.4) * 0.06, 0.0)).xyz);`,
  );

/** A floor of black slabs laid in rings, polished so well that everything stands on its head in it. */
export const floor = (tNoise: Texture, mirror: { texture: Texture; matrix: Matrix4 }) =>
  worked(
    new MeshStandardMaterial({ color: 0x16171b, roughness: 0.34 }),
    "floor",
    { tNoise: { value: tNoise }, tMirror: { value: mirror.texture }, uMirror: { value: mirror.matrix } },
    /* glsl */ `
    float away = length(vWorld.xz), ring = away / 1.18;
    vec2 slab = blocks(atan(vWorld.z, vWorld.x) / 6.2831853, ring, 5.0 + 5.0 * floor(ring), 5.32 * away);
    float joint = seam(slab.x, 0.015);
    float vein = 1.0 - smoothstep(0.0, 0.035, abs(texture(tNoise, vec3(vWorld.xz * 0.11, slab.y)).r - 0.5));
    float worn = texture(tNoise, vec3(vWorld.xz * 0.16, slab.y * 3.0)).a;
    diffuseColor.rgb = diffuseColor.rgb * mix(0.55, 1.7, slab.y) * mix(0.8, 1.2, worn) + vec3(0.05, 0.052, 0.06) * vein * smoothstep(0.35, 0.8, slab.y);
    diffuseColor.rgb *= 1.0 - 0.85 * joint;
    roughnessFactor = clamp(mix(0.16, 0.5, smoothstep(0.38, 0.72, worn)) + joint * 0.5 + (slab.y - 0.5) * 0.1, 0.1, 1.0);
    // No slab lies perfectly level, and the light tells.
    vec2 tilt = (h22(vec2(slab.y * 91.0, floor(ring))) - 0.5) * 0.018 + slope(vec3(vWorld.x, 0.3, vWorld.z), 0.3).xz * 0.0022;
    normal = normalize(normal + (viewMatrix * vec4(tilt.x, 0.0, tilt.y, 0.0)).xyz);`,
    /* glsl */ `
    {
      vec2 seen = vMirror.xy / vMirror.w + tilt * vec2(1.1, 2.6);
      float facing = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
      float blur = roughnessFactor * 7.0;
      vec3 there = textureLod(tMirror, seen, blur).rgb * 0.7 + textureLod(tMirror, seen, blur + 1.6).rgb * 0.3;
      outgoingLight += there * (0.055 + 0.945 * pow(1.0 - facing, 5.0)) * (1.0 - roughnessFactor * 0.8) * (1.0 - joint * 0.7);
    }`,
  );

/** Old bronze: bright where hands have been, dull and a little green elsewhere. */
export const bronze = (tNoise: Texture) =>
  worked(
    new MeshStandardMaterial({ color: 0xb8713a, metalness: 1, roughness: 0.3 }),
    "bronze",
    { tNoise: { value: tNoise } },
    /* glsl */ `
    float old = smoothstep(0.42, 0.7, texture(tNoise, vWorld * 0.55).a * 0.7 + texture(tNoise, vWorld * 1.9).a * 0.35);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.13, 0.085), old * 0.75);
    metalnessFactor = 1.0 - old * 0.35;
    roughnessFactor = mix(0.24, 0.62, old);
    normal = normalize(normal - (viewMatrix * vec4(slope(vWorld, 1.3) * 0.012, 0.0)).xyz);`,
  );

/** Charcoal. `uGlow` is how far the embers have eaten their way from the middle, in metres. */
export const coal = (tNoise: Texture, uGlow: IUniform<number>, uLife: IUniform<number>) =>
  worked(
    new MeshStandardMaterial({ color: 0x17140f, roughness: 0.95 }),
    "coal",
    { tNoise: { value: tNoise }, uGlow, uLife },
    /* glsl */ `
    float crack = texture(tNoise, vWorld * 0.9).a * 0.6 + texture(tNoise, vWorld * 2.6 + vec3(0.0, uLife * 0.02, 0.0)).a * 0.55;
    float upward = (vec4(normal, 0.0) * viewMatrix).y;
    float breath = 0.75 + 0.5 * texture(tNoise, vec3(vWorld.xz * 0.6, uLife * 0.11)).g;
    float ember = smoothstep(0.47, 0.8, crack + 0.2 * (0.35 - upward)) * smoothstep(1.0, 0.45, length(vWorld.xz) / max(uGlow, 0.001) + (crack - 0.55) * 0.9);
    totalEmissiveRadiance += mix(vec3(1.0, 0.10, 0.008), vec3(1.0, 0.46, 0.12), ember * ember) * ember * breath * 7.0;
    diffuseColor.rgb += vec3(0.1) * smoothstep(0.55, 0.75, texture(tNoise, vWorld * 1.3).g) * max(upward, 0.0);
    normal = normalize(normal - (viewMatrix * vec4(slope(vWorld, 2.2) * 0.05, 0.0)).xyz);`,
  );
