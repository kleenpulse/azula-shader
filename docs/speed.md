# Speed

The first scene that everybody writes has one `Mesh` for each thing in it. Such a scene is fast here, just as it stands. This page says why, how fast it is, and where that ends.

## Why such a scene is slow elsewhere

A graphics card draws millions of triangles in the time of one picture. What takes long is telling it what to draw. Each order to draw something (a _draw call_) is checked by the browser, handed to another process and translated for the driver. Ten thousand of them take tens of milliseconds, and at 60 pictures a second there are 16.7 for everything.

If you build websites, you know this from databases: ten thousand small questions take far longer than a large one, although the answer is the same.

three.js gives at least one order for each mesh. To give fewer, you build the scene in another way: an `InstancedMesh` for copies of one shape, a `BatchedMesh` for several shapes, or shapes that are merged for good. After that a thing is no longer an object with a `position` of its own. It is a number in a list, and you keep the list. People ask about it again and again: [too many meshes](https://discourse.threejs.org/t/bad-performance-when-loading-more-than-3500-meshes-into-the-scene/63960/4), [the same with the renderer for WebGPU](https://discourse.threejs.org/t/webgpurenderer-2x-slower-cpu-and-5-10x-slower-first-frame-than-webglrenderer-on-many-mesh-scenes-r183-same-on-both-backends/91904), [a busy processor with `BatchedMesh`](https://discourse.threejs.org/t/significant-performance-drop-and-high-cpu-usage-with-batchedmesh/67324), [a page that freezes when a lamp is added](https://discourse.threejs.org/t/scene-freezes-when-adding-dynamically-pointlight/28281).

Here you go on writing one `Mesh` for each thing, and the renderer gathers them by itself. How much there is to win shows in plain WebGL2, without any engine:

| 5,000 shapes of 60 triangles                          | Script | Whole picture |
| ----------------------------------------------------- | ------ | ------------- |
| each shape in arrays of its own, one order for each   | 4.1 ms | 29.1 ms       |
| all shapes in the same arrays, one order for each     | 1.2 ms | 4.8 ms        |
| all shapes in the same arrays, one order for them all | 0.0 ms | 3.7 ms        |

## What happens behind `render`

- **Numbers stand in tables.** The places of all things, the values of their materials, the bones of figures and the lamps lie in tables on the card. To draw a thing, the card only has to know in which lines it stands.
- **Shapes lie in a few long arrays**, one behind the other. A single order then draws any number of them. If the same shape has been made a thousand times, number for number, it is kept once.
- **Things tell, nobody asks.** A `position`, a `rotation` or a `color` says by itself when it has changed. What has said nothing is not looked at, not worked out and not sent again. So a scene that stands still costs next to nothing.
- **The order is kept.** Solid things are drawn from the nearest to the farthest. What one can see through is drawn exactly from back to front, whatever it is made of.
- **Nobody waits for it.** While the browser is still building the shader for many things at once, they are drawn one by one.

## The race

The scenes are written once and run on both engines. There is nothing in them that was made for either: one `Mesh`, `Sprite` or lamp for each thing. There are two exceptions. `batch` puts everything into one `BatchedMesh`, which is how three.js gets by with one call. And `wood` has shadows up to the horizon, for which each engine takes what it has: `sun.shadow.cascades = 4` here, the add-on `CSM` in three.js. The numbers come from an i7-9850H with a Quadro RTX 3000, on Windows 11 in Chrome 159, in 1920 × 1080 with antialiasing, against three.js r188 in the same browser and the same run.

_Script_ is how long `render` keeps the page busy. _Whole_ is the time until the picture is finished on the card. Both are in milliseconds, and what stands here is the middle of all pictures of some seconds. Moving the things is not part of it: that is the work of the page.

| Race     | What is in it                                                                              | Script / whole | Calls | three.js: script / whole | Calls  |
| -------- | ------------------------------------------------------------------------------------------ | -------------- | ----- | ------------------------ | ------ |
| `same`   | 10,000 moving things, one shape, one material                                              | 3.4 / 5.6      | 1     | 25.2 / 28.2              | 9,652  |
| `mixed`  | 10,000 moving things, 5 shapes, 20 materials                                               | 3.4 / 6.9      | 1     | 28.2 / 30.5              | 9,644  |
| `batch`  | 10,000 moving things in one `BatchedMesh`, 5 shapes, a colour for each                     | 3.2 / 5.6      | 1     | 4.3 / 8.4                | 1      |
| `own`    | the same as `mixed`, with a new material for each thing                                    | 3.3 / 6.7      | 1     | 53.6 / 57.8              | 9,671  |
| `twins`  | the same with a new geometry for each thing as well, though only 5 are different           | 3.6 / 7.1      | 1     | 97.6 / 99.8              | 9,682  |
| `parts`  | 5,000 things that stand still, no two of the same shape, 20 materials                      | 1.1 / 4.9      | 1     | 39.9 / 43.1              | 4,812  |
| `still`  | 10,000 things that stand still, 5 shapes, 20 materials                                     | 0.6 / 2.8      | 1     | 31.0 / 33.3              | 9,644  |
| `shade`  | 4,000 moving things in the shadows of a sun                                                | 1.8 / 4.0      | 2     | 32.3 / 33.8              | 7,844  |
| `wood`   | 3,000 trees of two meshes each in a low sun, with shadows up to 200 away on 4 maps of 1024 | 0.7 / 3.3      | 1     | 61.8 / 65.6              | 13,836 |
| `few`    | a hall of 200 pillars with 32 moving lamps                                                 | 0.5 / 2.5      | 1     | 0.8 / 4.1                | 177    |
| `lamps`  | the same hall with 1,000 moving lamps                                                      | 2.4 / 6.4      | 1     | does not compile         |        |
| `dusk`   | 8 moving lamps that throw the shadows of 2,000 things                                      | 1.0 / 3.0      | 2     | 33.4 / 39.9              | 6,260  |
| `night`  | 200 moving lamps that throw the shadows of 2,000 things                                    | 3.6 / 11.3     | 2     | does not compile         |        |
| `dance`  | 500 dancing figures with 21 bones each                                                     | 3.1 / 7.5      | 1     | 11.2 / 26.8              | 500    |
| `smoke`  | 10,000 rising sprites, 20 materials                                                        | 2.9 / 4.7      | 1     | 29.6 / 32.3              | 9,736  |
| `passes` | 40 small pictures one after the other, each made of the one before, as effects do it       | 0.3 / 1.3      | 41    | 0.3 / 1.4                | 41     |

- Things that are out of sight are left out by both engines. That is why three.js needs fewer calls than there are things.
- In three.js every lamp takes room in the shader, and for `lamps` and `night` there is not enough of it on this card.
- `few` is the scene in which there is next to nothing to win. With a few hundred things nobody will notice which engine draws them. Only its first picture differs: it took 254 ms here and 1,655 ms with three.js, whose shader knows each of the 32 lamps. When the browser has kept that shader from an earlier visit, three.js needs about 340 ms.
- The single meshes of `mixed` cost less here than the `BatchedMesh` of `batch` costs in three.js. Moving everything in a `batch` is faster there: 2.3 ms against 3.2.
- `passes` is a draw. Effects call `render` many times for one picture, each time for a single thing, so there is nothing to gather. What counts is what one `render` costs by itself. To see that, this race was run three times with 400 passes as well: each pass took 7 to 9 µs of script here and 6 to 9 µs in three.js. It came to this page an hour after the others and was run by itself.
- In `wood` only the camera moves, so most of the time none of the four maps has to be drawn again here. three.js draws all of them for every picture.
- The first picture of most races comes about as soon on both, with up to 40 ms between them. In `mixed`, `batch`, `shade`, `wood` and `smoke` three.js had it first. It comes much sooner here when each thing has a material or a shape of its own: after 112 ms instead of 532 in `own`, 224 instead of 1,243 in `twins`, and 350 instead of 858 in `parts`.

Figures have their own numbers in [figures.md](figures.md#how-fast-it-is), and rays in [picking.md](picking.md#how-fast-it-is).

### Run it yourself

It needs a copy of three.js somewhere on your disk. It is only read.

```bash
bun run dev --against ../my-app/node_modules/three
```

Then open `/_versus/` on that server.

|                   |                                                                                  |
| ----------------- | -------------------------------------------------------------------------------- |
| `?only=same,dusk` | only these races                                                                 |
| `?n=2000`         | so many things. In `few`, `lamps`, `dusk` and `night` it is the lamps            |
| `?ms=9000`        | how long each engine is watched in each race                                     |
| `?profile`        | says as well in which functions the time went. Only in Chrome, and it costs time |

The scenes are in `tests/versus/scenes.ts`. Close whatever else works hard on the computer first: both engines suffer from it, but not to the same degree.

### Side by side

![The same wood on both engines, next to each other. On the left three.js: 32 pictures a second, each keeps the page busy for 30.3 ms, 9,846 draw calls. On the right Azula.shader: 60 pictures a second, 0.8 ms, 1 draw call](duel.jpg)

_3,000 trees in a low sun, with shadows to the horizon. On the left three.js 0.188.0 shows 32 pictures a second. Each of them keeps the page busy for 30.3 ms, and the last one took 9,846 draw calls. On the right Azula.shader shows 60, as many as the screen can show, with 0.8 ms for each and 1 draw call for the last one._

`/_versus/duel.html` on the same server shows the same scene on both engines, next to each other. They take turns of four seconds, so that neither slows the other down. That is why the right side of this picture has gone a little further into the wood. Below each of them stands how many pictures a second arrive on the screen, how long each picture keeps the page busy, and how many calls the last one took. A strip shows the last pictures: the higher a line, the longer that one took to arrive. A screen shows only so many pictures a second. Where both sides reach that number, look at how long the page is busy.

There are buttons for all 16 races and a slider for how many things there are. A click on one side keeps it running, and another click lets them take turns again. `?race=night&n=200` opens one of them, here with 200 lamps.

When an engine draws nothing, the page says so. With point lamps that throw shadows this happens to three.js after a few dozen, because every lamp takes room in its shader.

### The film in the README

It shows `wood` with 10,000 trees, which are 20,000 meshes. Each engine had a canvas of 800 × 540 to itself. They ran in turns, seven times each, for four seconds at a time. What was written down is when each picture arrived on the screen, and which moment it showed. Later the same moments were drawn once more and put into a film of 50 pictures a second. There each of them stands from when it had arrived until the next one came.

Other programs were at work on the computer as well, so the best run of each engine is the one in the film.

|               | Pictures a second                     | Script | Calls  |
| ------------- | ------------------------------------- | ------ | ------ |
| three.js r188 | 8.6, and 6.4 to 8.1 in the other runs | 113 ms | 39,662 |
| Azula.shader  | 60 in every run                       | 1.4 ms | 1      |

## How much a page has to load

A bundler leaves out what a page does not use. This is what stays of a page with one box in the sun, made small by `bun build`:

|              | The script | As gzip |
| ------------ | ---------- | ------- |
| Azula.shader | 414 kB     | 129 kB  |
| three.js     | 552 kB     | 137 kB  |

Some parts come along only with the class that needs them: the shadows of lamps with `PointLight`, bones with `SkinnedMesh`, picking with `Raycaster`, the light of a rectangle with `RectAreaLight`, shared values with `UniformsGroup`. A page without lamps does not load their shadows. Such a class may also arrive later, with an `import()`, when the renderer has long been drawing.

This works when the bundler takes the engine from its sources, as in [In another project](../README.md#in-another-project). The finished file in `dist/` always has everything in it.

## What goes together

Things share a call when all of these are the same:

- the class of the material, and which maps it has. The maps have to be the same `Texture` objects: a clone counts as another one
- the settings that need another shader or can only be changed between two calls: `side`, `transparent`, `blending`, `premultipliedAlpha`, `colorWrite`, the depth settings, `vertexColors`, `fog`, `flatShading`, `wireframe`, `alphaHash`, `alphaToCoverage`, `dithering`, `toneMapped`, and whether there is an `alphaTest`, a `clearcoat`, a `sheen`, an `iridescence`, an `anisotropy`, a `diffuseRoughness` or a `retroreflectivity` at all
- `renderOrder`, `receiveShadow` and `frustumCulled`
- the attributes of the geometry (but not what is in them), and whether it is made of triangles, lines or points
- whether they have bones, and whether they are mirrored by a negative `scale`

They may differ in everything else: in place, in shape, in pose, and in all colours and numbers of the material, such as `color`, `opacity`, `emissive`, `roughness`, `metalness`, `normalScale`, `clearcoat` or `sheenColor`. The things in a `BatchedMesh` count like single meshes.

See-through things are drawn from back to front, so only neighbours in that order can share a call. If two kinds of them stand mixed up, there are more calls.

### What goes together only with its like

These need a call for each **material object**. A thousand things that share the object still share the call.

- materials with an `onBeforeCompile` or with `defines` of their own, and every `ShaderMaterial`
- materials with an `envMap` or `clippingPlanes` of their own, `transmission`, `polygonOffset`, `stencilWrite` or `CustomBlending`
- `PointsMaterial`
- two of these three at once: a film (`iridescence`), brushed metal (`anisotropy`), and `diffuseRoughness` or `retroreflectivity`. And a film with a `clearcoatNormalMap`. That is more than fits into a line of the table

These share a call only when they share the **geometry object**:

- shapes with more than 65,536 points or 262,144 corners
- shapes that change: with another `usage` than `StaticDrawUsage`, or changed once after the first picture

### What stands alone

|                                                                                                                                                    | Why                                                                                                                   |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| an `onBeforeRender` or `onAfterRender` of its own, or an `onBeforeRender` of its material                                                          | it has to be called between two things                                                                                |
| `InstancedMesh`, `InstancedBufferGeometry`                                                                                                         | it is a crowd already: one call for all its copies                                                                    |
| things with morph targets                                                                                                                          | the shapes that such a thing can grow into lie in a texture of their own                                              |
| `RawShaderMaterial`                                                                                                                                | nothing is put in front of its text, so it could not find its line                                                    |
| a `ShaderMaterial` that asks for `gl_InstanceID` or `gl_DrawID`, declares `modelMatrix` itself, or does not compile with the tables in front of it | in a crowd these would mean something else                                                                            |
| see-through things with `DoubleSide`, unless they are flat                                                                                         | first the far side is drawn, then the near one. `material.forceSinglePass = true` draws both at once and gathers them |
| an `intersectsFrustum` of its own                                                                                                                  | it has to be asked whether it is in sight                                                                             |
| a matrix that squeezes a thing towards a point, as a `ShadowMesh` has it                                                                           | only a whole matrix can say that, and the table has no room for one                                                   |
| a `customDepthMaterial`                                                                                                                            | only in the shadows                                                                                                   |

## Lamps and their shadows

The picture is cut into small cells, in depth too, and each cell knows which lamps reach it. A point of a surface asks only those. So what counts is not how many lamps there are, but how many shine on the same spot.

- Give each lamp a `distance`. A lamp without one reaches everything, and every point has to ask it.
- At most 1,023 lamps count in one cell.
- Point lamps, and spot lamps with neither a shadow nor a picture, may come and go while the scene runs, and the page does not freeze. Only the first one, and the first one with a shadow, needs new shaders.
- The number of suns, of hemisphere lights, of `RectAreaLight`s and of spot lamps **with a shadow or a picture** is part of the shader. Another one of these means new shaders, and each sun or spot lamp with a shadow takes a map of its own. The maps of a sun with [`cascades`](core.md#shadows-up-to-the-horizon) lie side by side in one. To switch one off, set its `intensity` to 0 and leave it in the scene.
- The shadows of all point lamps lie in one map. A lamp gets a large piece of it when its light is large in the picture and a small one when it is far away. With hundreds of lamps in sight the pieces get smaller, and the shadows coarser.
- The shadow of a sun or a spot lamp is drawn again only when something in it has moved. With `cascades` a map is also drawn again when the camera has moved or turned so far that what it sees has moved on by a sixteenth of the map's width.
- The shadow of a point lamp is drawn again only when something near it has moved. `castShadow` things that move and have `frustumCulled = false` count as near every lamp.

## What to do, and what not

| Do                                                                           | Rather than                                                                                                         |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| write one `Mesh` for each thing                                              | merge shapes or keep lists of copies by hand. For more copies than you want as objects, `InstancedMesh` stays right |
| use one `Texture` for many things, and choose the part of it with the uv     | give each thing a small texture of its own                                                                          |
| make one material with an `onBeforeCompile`, and give it to everything       | make a new one for each thing                                                                                       |
| hand over what differs from thing to thing as `color`, `roughness` and so on | write it in an `onBeforeRender`                                                                                     |
| move, turn and stretch things                                                | write new numbers into their geometry. If you have to, say `setUsage(DynamicDrawUsage)` first                       |
| `await renderer.compileAsync(scene, camera)` before the first picture        | let the visitor wait in the middle of a movement                                                                    |

`renderer.info.render` says how well it went: `things` is how many were drawn, `calls` with how many orders. When `calls` is higher than you expected, look for what stands alone in the lists above.

## Where noticing ends

Whatever goes through the usual setters and methods is noticed at once. A few things have no way to say anything:

- Numbers written straight into `mesh.matrixWorld.elements` are found late: each picture looks at 256 things, so after as many pictures as there are things, divided by 256. Set `matrixAutoUpdate = false` and change `matrix` instead.
- Numbers written into the array of an attribute need `needsUpdate = true`, as in three.js.
- A thing with a `pivot` is worked out again for every picture.
- An `updateMatrixWorld` that is put on a single object after its first picture is not called. Put it into a class, or there before the first picture.
- `{ ...mesh.position }` gives fields that begin with a dash, because `x`, `y` and `z` are setters. Use `mesh.position.clone()` or `toArray()`.
