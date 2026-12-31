# The add-ons of three.js

three.js comes with a folder of add-ons, `three/addons/`: effects for the finished picture, controls, loaders, shapes, water, skies. Each of them asks for its engine by a bare name: `import { Mesh } from "three"`. If you say that this name stands for Azula.shader, they run here, word for word as they are.

The add-ons are not part of this engine. You take them from the package `three`. Its own renderer is not loaded.

## In a page without a build step

An import map says what a bare name stands for. It has to come before the first module on the page.

```html
<script type="importmap">
  {
    "imports": {
      "three": "./azula.shader.min.js",
      "three/addons/": "./node_modules/three/examples/jsm/"
    }
  }
</script>
<script type="module">
  import { PerspectiveCamera, Scene, Vector2, WebGLRenderer } from "three";
  import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
  import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
  import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

  const renderer = new WebGLRenderer();
  const scene = new Scene();
  const camera = new PerspectiveCamera();
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new Vector2(innerWidth, innerHeight), 0.7, 0.5, 0.8));
  renderer.setAnimationLoop(() => composer.render());
</script>
```

`azula.shader.min.js` is made by `bun run build`: see the [README](../README.md#in-another-project).

## With Bun

Both packages have to be installed. Then one line in `tsconfig.json` is enough:

```json
{
  "compilerOptions": {
    "paths": { "three": ["./node_modules/azula.shader/index.ts"] }
  }
}
```

It counts for the files in `node_modules` as well, for `bun run`, for `bun build` and for the types. `three/addons/…` is still found in the package `three`, because only the bare name has been given away. The types of the add-ons in `@types/three` fit this engine: `bun check` reads them against its classes.

## With Vite

```js
// vite.config.js
export default {
  resolve: { alias: [{ find: /^three$/, replacement: "azula.shader" }] },
};
```

The pattern has to end after `three`. Written as a plain name, it would catch `three/addons/…` too, and the build would fail. This was tried with Vite 8.4.

## How close the pictures are

A page draws the same small scene with the same unchanged add-on on both engines, 640 × 360 points, twelve pictures long, and compares what comes out. There are 59 scenes with about 150 add-ons in them. The page has 15 more that need no add-on, for what the two engines can do by themselves.

- In 55 of them the pictures are apart by less than 0.0002 of 255 on average, and no point is visibly different (by more than 12 of 255).
- `CSM`, shadows in several steps for large landscapes: 0.019 on average. The soft shadows here are made in another way. This engine can do the same [without an add-on](core.md#shadows-up-to-the-horizon).
- `SunLight`, a sun that brings such shadows along: 0.052, and 330 of 230,400 points, all of them on the soft edges of the shadows.
- The helpers that show normals and tangents: 0.0019, 2 points.
- Copies of figures: 0.017, 8 of 230,400 points, all on edges.

|                      | What was compared                                                                                                                                                                                                                                                                                                                                  |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Effects              | `EffectComposer` with `UnrealBloomPass` `BloomPass` `BokehPass` `OutlinePass` `AfterimagePass` `HalftonePass` `DotScreenPass` `FilmPass` `GlitchPass` `RenderPixelatedPass` `SMAAPass` `FXAAPass` `SSAARenderPass` `LUTPass` `MaskPass` `ClearPass` `TexturePass` `CubeTexturePass` `RenderTransitionPass` `OutputPass`, and a dozen small shaders |
| Other ways to look   | `AnaglyphEffect` `StereoEffect` `ParallaxBarrierEffect` `OutlineEffect`                                                                                                                                                                                                                                                                            |
| Things               | `Reflector` `Water` `Sky` `Lensflare` `GroundedSkybox` `MarchingCubes` `ShadowMesh` `RollerCoaster` `Line2` `LineSegments2` `Wireframe`                                                                                                                                                                                                            |
| Shapes               | text, decals, teapot, parametric, convex, rounded box, loft, and what makes them simpler, finer, sharper or bends them along a curve                                                                                                                                                                                                               |
| Files                | `STL` `PLY` `OBJ` `glTF` and `EXR`, written and read; `SVG`, fonts and `BVH`, read                                                                                                                                                                                                                                                                 |
| Tools                | `GPUComputationRenderer` `CSM` `SunLight` `MeshSurfaceSampler` `Octree` `Capsule` `OBB` noise, colour tables, `VolumeShader` `MorphBlendMesh` `Gyroscope`                                                                                                                                                                                          |
| Controls             | `OrbitControls` `TransformControls` `ViewHelper`                                                                                                                                                                                                                                                                                                   |
| Rooms to be mirrored | `RoomEnvironment` `DebugEnvironment` `ColorEnvironment`                                                                                                                                                                                                                                                                                            |

See it for yourself. The server only reads the folder of three.js:

```bash
bun run dev --against ../my-app/node_modules/three
```

Then open `/_versus/addons.html` on that server, or `/_versus/addons.html?only=bloom,mirror` for some of the scenes. Their names are in `tests/versus/borrowed-*.ts`.

## Why it works

An add-on leans on more than the names of classes. It takes shaders apart that three.js has put together, sets blending and stencil behind the back of the renderer, and counts on the order in which things are drawn. All of that is the same here: the pieces of the shaders (`ShaderChunk`, `ShaderLib`, `UniformsLib`), `renderer.state`, what a render target does, and when `onBeforeRender` is called.

## What does not work

- **What is made for WebGPU**: everything that asks for `three/webgpu` or `three/tsl`. It needs another renderer.
- **WebXR**: buttons and hands can be loaded, but there is never a headset.

All 213 add-ons for a `WebGLRenderer` find every name that they ask for. Of those that are not in the table above, nobody has compared the pictures yet.

Two things look different. A geometry without colours under a material with `vertexColors: true` keeps the colour of the material here, and in three.js it is black. And large flat ground with `flatShading` has black points along its horizon in three.js, and none here.
