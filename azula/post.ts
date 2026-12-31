import {
  BufferAttribute,
  BufferGeometry,
  DepthTexture,
  FloatType,
  HalfFloatType,
  LinearFilter,
  Matrix4,
  Mesh,
  NearestFilter,
  OrthographicCamera,
  RGBAFormat,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type IUniform,
  type PerspectiveCamera,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from "../core/index.ts";
import { AO_FRAG, DOF_DOWN, DOF_FILL, DOF_GATHER, DOF_MIX, LIT_FRAG, MOTION } from "./develop.ts";
import { lerp } from "./ease.ts";
import { BLOOM_DOWN, BLOOM_UP, EDGE_FRAG, GRADE_FRAG, HANDOVER, KIND, visible } from "./finish.ts";
import { createMist } from "./mist.ts";
import type { Handover, Look } from "./types.ts";

/**
 * The picture, after a scene is drawn. Each scene is drawn in HDR with its depth, then:
 *   repair            a pixel that a shader broke (NaN) is filled from its neighbours
 *   contact shading   horizon-based, half size, folded back in with the light it blocks
 *   mist              what the air sends to the eye of the light of every lamp, half size, with their shadows in it
 *   depth of field    round bokeh, near and far kept apart
 *   motion blur       from the camera's own movement
 * Two scenes can be developed in one frame and handed over from one to the other. Then, once:
 *   bloom, halation, a film curve, the grade, vignette
 *   edges             the stairs that are left once the film curve is on, smoothed along each edge; then grain and dither
 */

const VERT = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const LEVELS = 7;

export interface Post {
  setSize(w: number, h: number, outW: number, outH: number): void;
  setQuality(q: number): void;
  /** Draws a scene and develops it into slot 0 or 1. `life` are seconds that never stop, for whatever drifts. */
  develop(slot: 0 | 1, scene: Scene, camera: PerspectiveCamera, look: Look, dt: number, life?: number): void;
  /** Puts slot 0 (or a handover from 0 to 1) on the screen, or into `target`. */
  finish(
    look: Look,
    time: number,
    mix?: { p: number; how: Handover["how"]; centre: [number, number] } | null,
    target?: WebGLRenderTarget | null,
    last?: () => void,
  ): void;
  /** Forget the camera's last position, so a jump does not smear. */
  still(): void;
  readonly size: Vector2;
}

export function createPost(renderer: WebGLRenderer): Post {
  const tri = new BufferGeometry();
  tri.setAttribute("position", new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  tri.setAttribute("uv", new BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
  /** One for each pass. A single one that changes its material twenty times a picture would have to be looked at anew every time. */
  const quads = new Map<ShaderMaterial, Mesh>();
  const quadOf = (m: ShaderMaterial): Mesh => {
    const quad = quads.get(m) ?? Object.assign(new Mesh(tri, m), { frustumCulled: false });
    quads.set(m, quad);
    return quad;
  };
  const quadCam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const hdr = (depth = false, samples = 0) => {
    const rt = new WebGLRenderTarget(4, 4, { type: HalfFloatType, format: RGBAFormat, samples, depthBuffer: depth });
    rt.texture.minFilter = rt.texture.magFilter = LinearFilter;
    rt.texture.generateMipmaps = false;
    if (depth) {
      rt.depthTexture = new DepthTexture(4, 4, FloatType);
      rt.depthTexture.minFilter = rt.depthTexture.magFilter = NearestFilter;
    }
    return rt;
  };
  const sceneRT = hdr(true, 4);
  const aoRT = hdr();
  aoRT.texture.minFilter = aoRT.texture.magFilter = NearestFilter;
  const mistRT = hdr();
  mistRT.texture.minFilter = mistRT.texture.magFilter = NearestFilter;
  const swap = [hdr(), hdr()] as const;
  const out = [hdr(), hdr()] as const;
  const half = [hdr(), hdr()] as const;
  const mixRT = hdr();
  const picture = hdr();
  const down = Array.from({ length: LEVELS }, () => hdr());
  const up = Array.from({ length: LEVELS - 1 }, () => hdr());

  const depthU = { tDepth: { value: sceneRT.depthTexture as Texture }, uNearFar: { value: new Vector2() }, uInvProj: { value: new Vector2() } };
  const cocU = { uFocus: { value: 10 }, uAperture: { value: 0 }, uMaxBlur: { value: 12 } };
  const mat = (fragmentShader: string, uniforms: Record<string, IUniform>) =>
    new ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });

  const aoMat = mat(AO_FRAG, { ...depthU, uTexel: { value: new Vector2() }, uRadius: { value: 0.5 } });
  const litMat = mat(LIT_FRAG, {
    ...depthU,
    tScene: { value: null },
    tAO: { value: aoRT.texture },
    tMist: { value: mistRT.texture },
    uTexel: { value: new Vector2() },
    uAO: { value: 1 },
    uMist: { value: 0 },
  });
  const mist = createMist(renderer, depthU);
  const dofDown = mat(DOF_DOWN, { ...depthU, ...cocU, tScene: { value: null }, uTexel: { value: new Vector2() } });
  const dofGather = mat(DOF_GATHER, { tSrc: { value: null }, uTexel: { value: new Vector2() }, uMaxBlur: { value: 8 }, uTaps: { value: 5 } });
  const dofFill = mat(DOF_FILL, { tSrc: { value: null }, uTexel: { value: new Vector2() } });
  const dofMix = mat(DOF_MIX, { ...depthU, ...cocU, tScene: { value: null }, tBlur: { value: null }, uTexel: { value: new Vector2() } });
  const motionMat = mat(MOTION, {
    ...depthU,
    tScene: { value: null },
    uNow: { value: new Matrix4() },
    uBefore: { value: new Matrix4() },
    uShutter: { value: 0.5 },
  });
  const handMat = mat(HANDOVER, {
    tA: { value: null },
    tB: { value: null },
    uP: { value: 0 },
    uKind: { value: 0 },
    uCentre: { value: new Vector2() },
    uAspect: { value: 1.78 },
  });
  const downMat = mat(BLOOM_DOWN, { tSrc: { value: null }, uTexel: { value: new Vector2() }, uThreshold: { value: 0 }, uFirst: { value: 0 } });
  const upMat = mat(BLOOM_UP, { tSrc: { value: null }, tBase: { value: null }, uTexel: { value: new Vector2() }, uSpread: { value: 0.62 } });
  const gradeMat = mat(GRADE_FRAG, {
    tScene: { value: null },
    tBloom: { value: null },
    uBloom: { value: 0 },
    uThreshold: { value: 0 },
    uHalation: { value: 0 },
    uExposure: { value: 1 },
    uContrast: { value: 1 },
    uSaturation: { value: 1 },
    uVignette: { value: 0 },
    uFringe: { value: 0 },
    uFade: { value: 0 },
    uAspect: { value: 1.78 },
    uLift: { value: new Vector3() },
    uGain: { value: new Vector3(1, 1, 1) },
    uFadeTo: { value: new Vector3() },
  });
  const edgeMat = mat(EDGE_FRAG, {
    tPicture: { value: picture.texture },
    uTexel: { value: new Vector2() },
    uOut: { value: new Vector2(1920, 1080) },
    uGrain: { value: 0 },
    uFade: { value: 0 },
    uTime: { value: 0 },
  });

  const size = new Vector2(4, 4);
  const outSize = new Vector2(4, 4);
  let quality = 1;
  const before = new WeakMap<PerspectiveCamera, Matrix4>();
  let forget = true;
  const now = new Matrix4();

  const draw = (m: ShaderMaterial, target: WebGLRenderTarget | null) => {
    renderer.setRenderTarget(target);
    renderer.render(quadOf(m), quadCam);
  };
  const v2 = (m: ShaderMaterial, name: string, x: number, y: number) => (m.uniforms[name]!.value as Vector2).set(x, y);

  return {
    size,
    setSize(w, h, outW, outH) {
      size.set(w, h);
      outSize.set(outW, outH);
      for (const rt of [sceneRT, ...swap, ...out, mixRT, picture]) rt.setSize(w, h);
      const hw = Math.ceil(w / 2);
      const hh = Math.ceil(h / 2);
      for (const rt of [aoRT, mistRT, ...half]) rt.setSize(hw, hh);
      let bw = w;
      let bh = h;
      for (let i = 0; i < LEVELS; i++) {
        bw = Math.max(2, Math.ceil(bw / 2));
        bh = Math.max(2, Math.ceil(bh / 2));
        down[i]!.setSize(bw, bh);
        if (i < LEVELS - 1) up[i]!.setSize(bw, bh);
      }
      forget = true;
    },
    setQuality(q) {
      quality = q;
    },
    still() {
      forget = true;
    },
    develop(slot, scene, camera, look, dt, life = 0) {
      const auto = renderer.autoClear;
      renderer.autoClear = true;
      renderer.setRenderTarget(sceneRT);
      renderer.render(scene, camera);
      const { x: w, y: h } = size;
      const proj = camera.projectionMatrix.elements;
      depthU.uNearFar.value.set(camera.near, camera.far);
      depthU.uInvProj.value.set(1 / proj[0]!, 1 / proj[5]!);
      litMat.uniforms.uMist!.value = mist.draw(camera, mistRT, look, life, quality) ? 1 : 0;
      const scale = h / 1080;

      now.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      const last = before.get(camera);
      const shaded = look.ao > 0.01;
      const blurred = look.aperture > 0.05;
      const moved = !!last && !forget && dt > 0 && look.shutter > 0.01 && quality > 0.6;

      let current = sceneRT.texture;
      let next = 0;
      const pass = (m: ShaderMaterial, final: boolean) => {
        const target = final ? out[slot] : swap[next++ % 2]!;
        draw(m, target);
        current = target.texture;
      };

      if (shaded) {
        v2(aoMat, "uTexel", 1 / w, 1 / h);
        aoMat.uniforms.uRadius!.value = look.aoRadius;
        draw(aoMat, aoRT);
      }
      litMat.uniforms.tScene!.value = current;
      v2(litMat, "uTexel", 1 / aoRT.width, 1 / aoRT.height);
      litMat.uniforms.uAO!.value = shaded ? look.ao : 0;
      pass(litMat, !blurred && !moved);

      if (blurred) {
        cocU.uFocus.value = look.focus;
        cocU.uAperture.value = look.aperture * scale;
        cocU.uMaxBlur.value = look.maxBlur * scale;
        dofDown.uniforms.tScene!.value = current;
        v2(dofDown, "uTexel", 1 / w, 1 / h);
        draw(dofDown, half[0]);
        dofGather.uniforms.tSrc!.value = half[0].texture;
        // The blur is measured in full-size pixels and gathered at half size.
        v2(dofGather, "uTexel", 1 / w, 1 / h);
        dofGather.uniforms.uMaxBlur!.value = look.maxBlur * scale;
        dofGather.uniforms.uTaps!.value = quality > 0.8 ? (look.maxBlur > 14 ? 6 : 5) : 4;
        draw(dofGather, half[1]);
        dofFill.uniforms.tSrc!.value = half[1].texture;
        v2(dofFill, "uTexel", 1 / half[1].width, 1 / half[1].height);
        draw(dofFill, half[0]);
        dofMix.uniforms.tScene!.value = current;
        dofMix.uniforms.tBlur!.value = half[0].texture;
        v2(dofMix, "uTexel", 1 / w, 1 / h);
        pass(dofMix, !moved);
      }

      if (moved) {
        (motionMat.uniforms.uNow!.value as Matrix4).copy(now).invert();
        (motionMat.uniforms.uBefore!.value as Matrix4).copy(last);
        motionMat.uniforms.uShutter!.value = look.shutter * Math.min(1.5, 1 / 60 / dt);
        motionMat.uniforms.tScene!.value = current;
        pass(motionMat, true);
      }
      if (last) last.copy(now);
      else before.set(camera, now.clone());
      renderer.autoClear = auto;
    },
    finish(look, time, mix = null, target = null, last = () => {}) {
      forget = false;
      const auto = renderer.autoClear;
      renderer.autoClear = true;
      const { x: w, y: h } = size;
      let current: Texture = out[0].texture;
      if (mix) {
        // What was not drawn holds an old picture, and must not even be multiplied by nothing.
        const [a, b] = visible(mix.how, mix.p);
        handMat.uniforms.tA!.value = out[a ? 0 : 1].texture;
        handMat.uniforms.tB!.value = out[b ? 1 : 0].texture;
        handMat.uniforms.uP!.value = mix.p;
        handMat.uniforms.uKind!.value = KIND[mix.how];
        handMat.uniforms.uAspect!.value = w / h;
        v2(handMat, "uCentre", mix.centre[0], mix.centre[1]);
        draw(handMat, mixRT);
        current = mixRT.texture;
      }
      let src = current;
      let sw = w;
      let sh = h;
      for (let i = 0; i < LEVELS; i++) {
        downMat.uniforms.tSrc!.value = src;
        v2(downMat, "uTexel", 1 / sw, 1 / sh);
        downMat.uniforms.uThreshold!.value = look.threshold;
        downMat.uniforms.uFirst!.value = i === 0 ? 1 : 0;
        draw(downMat, down[i]!);
        src = down[i]!.texture;
        sw = down[i]!.width;
        sh = down[i]!.height;
      }
      let glow: Texture = down[LEVELS - 1]!.texture;
      for (let i = LEVELS - 2; i >= 0; i--) {
        const from = i === LEVELS - 2 ? down[LEVELS - 1]! : up[i + 1]!;
        upMat.uniforms.tSrc!.value = glow;
        upMat.uniforms.tBase!.value = down[i]!.texture;
        v2(upMat, "uTexel", 1 / from.width, 1 / from.height);
        draw(upMat, up[i]!);
        glow = up[i]!.texture;
      }
      const g = gradeMat.uniforms;
      g.tScene!.value = current;
      g.tBloom!.value = glow;
      g.uBloom!.value = look.bloom;
      g.uThreshold!.value = look.threshold;
      g.uHalation!.value = look.halation;
      g.uExposure!.value = look.exposure;
      g.uContrast!.value = look.contrast;
      g.uSaturation!.value = look.saturation;
      g.uVignette!.value = look.vignette;
      g.uFringe!.value = look.fringe;
      g.uFade!.value = look.fade;
      g.uAspect!.value = w / h;
      (g.uLift!.value as Vector3).fromArray(look.lift);
      (g.uGain!.value as Vector3).fromArray(look.gain);
      (g.uFadeTo!.value as Vector3).fromArray(look.fadeTo);
      draw(gradeMat, picture);
      const e = edgeMat.uniforms;
      v2(edgeMat, "uTexel", 1 / w, 1 / h);
      v2(edgeMat, "uOut", target?.width ?? outSize.x, target?.height ?? outSize.y);
      e.uGrain!.value = look.grain;
      e.uFade!.value = look.fade;
      e.uTime!.value = time;
      last();
      draw(edgeMat, target);
      renderer.setRenderTarget(null);
      renderer.autoClear = auto;
    },
  };
}

/** Blends two looks, for a handover. */
export function mixLook(a: Look, b: Look, t: number, into: Look): Look {
  for (const key of Object.keys(a) as (keyof Look)[]) {
    const x = a[key];
    const y = b[key];
    if (typeof x === "number") (into[key] as number) = lerp(x, y as number, t);
    else for (let i = 0; i < 3; i++) (into[key] as number[])[i] = lerp(x[i]!, (y as number[])[i]!, t);
  }
  return into;
}
