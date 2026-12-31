/** What the add-ons of another engine lay over a picture, and other ways to show one. */
import type { Play } from "./addons.ts";
import { over, size, table } from "./table.ts";

export const films: Record<string, Play> = {
  bloom: over("postprocessing/UnrealBloomPass.js", ({ UnrealBloomPass }, stage) => new UnrealBloomPass(size(stage), 0.7, 0.5, 0.8)),
  "bloom, the older one": over("postprocessing/BloomPass.js", ({ BloomPass }) => new BloomPass(1.2)),
  "depth of field": over(
    "postprocessing/BokehPass.js",
    ({ BokehPass }, { scene, camera }) => new BokehPass(scene, camera, { focus: 11, aperture: 0.002, maxblur: 0.01 }),
  ),
  "outline of what is chosen": over("postprocessing/OutlinePass.js", ({ OutlinePass }, stage, [box, , knot]) => {
    const pass = new OutlinePass(size(stage), stage.scene, stage.camera, [box, knot]);
    Object.assign(pass, { edgeStrength: 4, edgeGlow: 0.5, edgeThickness: 2 });
    return pass;
  }),
  "trails that fade": over("postprocessing/AfterimagePass.js", ({ AfterimagePass }) => new AfterimagePass(0.8)),
  "dots of a printed page": over("postprocessing/HalftonePass.js", ({ HalftonePass }) => new HalftonePass({ radius: 4, scatter: 0, shape: 1, blending: 1 })),
  "dots on a screen": over("postprocessing/DotScreenPass.js", ({ DotScreenPass }, { T }) => new DotScreenPass(new T.Vector2(0, 0), 0.5, 0.8)),
  "a film with grain": over("postprocessing/FilmPass.js", ({ FilmPass }) => new FilmPass(0.6, false)),
  "a glitch": over("postprocessing/GlitchPass.js", ({ GlitchPass }) => new GlitchPass()),
  "large pixels": over("postprocessing/RenderPixelatedPass.js", ({ RenderPixelatedPass }, { scene, camera }) => new RenderPixelatedPass(5, scene, camera)),
  "smooth edges: SMAA": over("postprocessing/SMAAPass.js", ({ SMAAPass }) => new SMAAPass()),
  "smooth edges: FXAA": over("postprocessing/FXAAPass.js", ({ FXAAPass }) => new FXAAPass()),
  "smooth edges: many samples": over("postprocessing/SSAARenderPass.js", ({ SSAARenderPass }, { scene, camera }) =>
    Object.assign(new SSAARenderPass(scene, camera), { sampleLevel: 2 }),
  ),
  "colours looked up in a table": over("postprocessing/LUTPass.js", ({ LUTPass }, { T }) => {
    const n = 16;
    const data = new Float32Array(n ** 3 * 4);
    for (let i = 0; i < n ** 3; i++)
      data.set([Math.sqrt((i % n) / (n - 1)), (Math.floor(i / n) % n) / (n - 1), (Math.floor(i / n / n) / (n - 1)) ** 2, 1], i * 4);
    const lut = new T.Data3DTexture(data, n, n, n);
    Object.assign(lut, { format: T.RGBAFormat, type: T.FloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, needsUpdate: true });
    return new LUTPass({ lut, intensity: 0.8 });
  }),
  "ten small effects, one over the other": over("postprocessing/ShaderPass.js", async ({ ShaderPass }, { get }) => {
    const names = [
      "BrightnessContrast",
      "HueSaturation",
      "ColorCorrection",
      "Colorify",
      "RGBShift",
      "BleachBypass",
      "Technicolor",
      "Focus",
      "HorizontalTiltShift",
      "Vignette",
    ];
    const passes = [];
    for (const name of names) passes.push(new ShaderPass((await get(`shaders/${name}Shader.js`))[`${name}Shader`]));
    passes[0].uniforms.contrast.value = 0.2;
    passes[1].uniforms.hue.value = 0.1;
    passes[3].uniforms.color.value.set(0xffeedd);
    passes[9].uniforms.offset.value = 1.1;
    return passes;
  }),
  "edges, as a machine sees them": over("postprocessing/ShaderPass.js", async ({ ShaderPass }, { get }) => {
    const [{ LuminosityShader }, { SobelOperatorShader }] = [await get("shaders/LuminosityShader.js"), await get("shaders/SobelOperatorShader.js")];
    const edges = new ShaderPass(SobelOperatorShader);
    edges.uniforms.resolution.value.set(640, 360);
    return [new ShaderPass(LuminosityShader), edges];
  }),
  "a picture, a sky of six pictures, and one world that becomes another": async (stage) => {
    const { T, renderer, scene, camera, get } = stage;
    table(stage);
    const { EffectComposer } = await get("postprocessing/EffectComposer.js");
    const { ClearPass } = await get("postprocessing/ClearPass.js");
    const { CubeTexturePass } = await get("postprocessing/CubeTexturePass.js");
    const { TexturePass } = await get("postprocessing/TexturePass.js");
    const { RenderTransitionPass } = await get("postprocessing/RenderTransitionPass.js");
    const { OutputPass } = await get("postprocessing/OutputPass.js");
    const face = (k: number) => {
      const canvas = Object.assign(document.createElement("canvas"), { width: 64, height: 64 });
      const pen = canvas.getContext("2d")!;
      pen.fillStyle = `hsl(${k * 60} 60% 50%)`;
      pen.fillRect(0, 0, 64, 64);
      pen.fillStyle = "white";
      pen.fillRect(8 + k * 4, 12, 16, 30);
      return canvas;
    };
    const six = new T.CubeTexture([0, 1, 2, 3, 4, 5].map(face));
    Object.assign(six, { colorSpace: T.SRGBColorSpace, needsUpdate: true });
    const one = new T.CanvasTexture(face(3));
    one.colorSpace = T.SRGBColorSpace;
    const other = new T.Scene();
    other.background = new T.Color(0x663322);
    other.add(new T.Mesh(new T.TorusGeometry(2, 0.7, 14, 40), new T.MeshBasicMaterial({ color: 0x88ddaa })));
    const change = new RenderTransitionPass(scene, camera, other, camera);
    change.setTransition(0.45);
    change.setTexture(one);
    change.useTexture(true);
    const composer = new EffectComposer(renderer);
    const half = Object.assign(new TexturePass(one, 0.3), { needsSwap: false });
    for (const pass of [new ClearPass(0x112233, 1), change, new CubeTexturePass(camera, six, 0.35), half, new OutputPass()]) composer.addPass(pass);
    return () => composer.render(1 / 60);
  },
  "stripes for a screen with two pictures": async (stage) => {
    table(stage);
    const { ParallaxBarrierEffect } = await stage.get("effects/ParallaxBarrierEffect.js");
    const effect = new ParallaxBarrierEffect(stage.renderer);
    return () => effect.render(stage.scene, stage.camera);
  },
  "a mask": async (stage) => {
    const { T, renderer, camera, get } = stage;
    table(stage);
    const { EffectComposer } = await get("postprocessing/EffectComposer.js");
    const { RenderPass } = await get("postprocessing/RenderPass.js");
    const { ShaderPass } = await get("postprocessing/ShaderPass.js");
    const { MaskPass, ClearMaskPass } = await get("postprocessing/MaskPass.js");
    const { SepiaShader } = await get("shaders/SepiaShader.js");
    const { OutputPass } = await get("postprocessing/OutputPass.js");
    const hole = new T.Scene();
    const disc = new T.Mesh(new T.TorusGeometry(2.4, 0.9, 12, 40), new T.MeshBasicMaterial());
    disc.position.y = 1;
    hole.add(disc);
    const target = new T.WebGLRenderTarget(640, 360, { stencilBuffer: true, type: T.HalfFloatType });
    const composer = new EffectComposer(renderer, target);
    for (const pass of [new RenderPass(stage.scene, camera), new MaskPass(hole, camera), new ShaderPass(SepiaShader), new ClearMaskPass(), new OutputPass()])
      composer.addPass(pass);
    return () => composer.render(1 / 60);
  },
  "red and blue glasses": async (stage) => {
    table(stage);
    const { AnaglyphEffect } = await stage.get("effects/AnaglyphEffect.js");
    const effect = new AnaglyphEffect(stage.renderer, 640, 360);
    return () => effect.render(stage.scene, stage.camera);
  },
  "two eyes": async (stage) => {
    table(stage);
    const { StereoEffect } = await stage.get("effects/StereoEffect.js");
    const effect = new StereoEffect(stage.renderer);
    effect.setSize(640, 360);
    return () => effect.render(stage.scene, stage.camera);
  },
  "outlines as in a comic": async (stage) => {
    table(stage);
    const { OutlineEffect } = await stage.get("effects/OutlineEffect.js");
    const effect = new OutlineEffect(stage.renderer, { defaultThickness: 0.006 });
    return () => effect.render(stage.scene, stage.camera);
  },
};
