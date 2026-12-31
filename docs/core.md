# The renderer

What `core/` offers, where it differs from three.js, and what it leaves out. The names, their defaults and the numbers behind them are those of three.js r188, so its documentation helps here too.

| Page                     |                                                                         |
| ------------------------ | ----------------------------------------------------------------------- |
| [speed.md](speed.md)     | why many single things are fast here, what goes together, and the race  |
| [figures.md](figures.md) | skins, bones, clips, and shapes that grow into others                   |
| [picking.md](picking.md) | what is under the mouse, and a camera that is moved by hand             |
| [addons.md](addons.md)   | the add-ons of three.js on this engine                                  |
| [shows.md](shows.md)     | the other half: the film pipeline, the story clock, films out of a page |

## What there is

|                         |                                                                                                                                                                                                                                                                                                                               |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Drawing                 | `WebGLRenderer` `PMREMGenerator`                                                                                                                                                                                                                                                                                              |
| Things                  | `Object3D` `Group` `Scene` `Mesh` `SkinnedMesh` `InstancedMesh` `BatchedMesh` `Sprite` `LOD` `Points` `Line` `LineSegments` `LineLoop` `Fog` `FogExp2` `Layers`                                                                                                                                                               |
| Cameras                 | `PerspectiveCamera` `OrthographicCamera` `ArrayCamera` `CubeCamera` `StereoCamera` `Camera`                                                                                                                                                                                                                                   |
| Lamps                   | `AmbientLight` `HemisphereLight` `DirectionalLight` `SpotLight` `PointLight` `RectAreaLight` `LightProbe`                                                                                                                                                                                                                     |
| Surfaces                | `MeshBasicMaterial` `MeshLambertMaterial` `MeshPhongMaterial` `MeshToonMaterial` `MeshStandardMaterial` `MeshPhysicalMaterial` `MeshMatcapMaterial` `MeshNormalMaterial` `MeshDepthMaterial` `ShadowMaterial`                                                                                                                 |
| Lines, points, sprites  | `LineBasicMaterial` `LineDashedMaterial` `PointsMaterial` `SpriteMaterial`                                                                                                                                                                                                                                                    |
| Your own shaders        | `ShaderMaterial` `RawShaderMaterial` `ShaderChunk` `ShaderLib` `UniformsLib` `UniformsUtils` `Uniform` `UniformsGroup`                                                                                                                                                                                                        |
| Shapes                  | `Plane` `Box` `RoundedBox` `Sphere` `Cylinder` `Cone` `Capsule` `Torus` `TorusKnot` `Ring` `Circle` `Lathe` `Tube` `Shape` `Extrude` `Edges` `Wireframe` and the regular solids, each with `Geometry` behind it                                                                                                               |
| Curves                  | `CatmullRomCurve3`, Bézier curves, `LineCurve`, `EllipseCurve`, `SplineCurve`, `Path`, `Shape`, `ShapePath`, `CurvePath`                                                                                                                                                                                                      |
| Your own shapes         | `BufferGeometry` `InstancedBufferGeometry`, attributes of every kind, `InterleavedBuffer`, `mergeGeometries` `mergeVertices` `mergeAttributes` `toCreasedNormals`                                                                                                                                                             |
| Figures                 | `Skeleton` `Bone` `cloneSkinned` `AnimationMixer` `AnimationAction` `AnimationClip` `AnimationObjectGroup` `AnimationUtils`, and tracks for numbers, vectors, turns, colours, words and yes or no                                                                                                                             |
| Picking, moving by hand | `Raycaster` `computeBoundsTree` `OrbitControls` `Controls`                                                                                                                                                                                                                                                                    |
| Pictures                | `Texture` `CanvasTexture` `VideoTexture` `VideoFrameTexture` `DataTexture` `CubeTexture` `CompressedTexture` `CompressedArrayTexture` `CompressedCubeTexture` `Data3DTexture` `DataArrayTexture` `DepthTexture` `FramebufferTexture`                                                                                          |
| Targets                 | `WebGLRenderTarget` `WebGL3DRenderTarget` `WebGLCubeRenderTarget`                                                                                                                                                                                                                                                             |
| Files                   | `GLTFLoader` `HDRLoader` `ObjectLoader` `MaterialLoader` `BufferGeometryLoader` `AnimationLoader` `TextureLoader` `CubeTextureLoader` `ImageLoader` `ImageBitmapLoader` `AudioLoader` `FileLoader` `MeshoptDecoder` `LoadingManager` `Cache`, and `Loader` `DataTextureLoader` `CompressedTextureLoader` to build your own on |
| Sound                   | `AudioListener` `Audio` `PositionalAudio` `AudioAnalyser`                                                                                                                                                                                                                                                                     |
| Helpers                 | `AxesHelper` `GridHelper` `PolarGridHelper` `ArrowHelper` `BoxHelper` `Box3Helper` `PlaneHelper` `CameraHelper` `SkeletonHelper` `DirectionalLightHelper` `HemisphereLightHelper` `PointLightHelper` `SpotLightHelper`                                                                                                        |
| Time                    | `Timer` `Clock`                                                                                                                                                                                                                                                                                                               |
| Mathematics             | `Vector2` `Vector3` `Vector4` `Matrix2` `Matrix3` `Matrix4` `Quaternion` `Euler` `Color` `ColorManagement` `Box2` `Box3` `Sphere` `Plane` `Ray` `Line3` `Triangle` `Frustum` `Spherical` `Cylindrical` `SphericalHarmonics3` `MathUtils` `DataUtils`                                                                          |

Some of these are add-ons in three.js and part of the engine here: `GLTFLoader`, `HDRLoader`, `MeshoptDecoder`, `OrbitControls`, `RoundedBoxGeometry`, `cloneSkinned` (`SkeletonUtils.clone` there), `mergeGeometries` and its kin, `toCreasedNormals`. You import them from the same place as everything else.

## The renderer itself

`new WebGLRenderer({ … })` can be told these things, which mean what they mean in three.js: `canvas` or `context`, `antialias`, `alpha`, `depth`, `stencil`, `premultipliedAlpha`, `preserveDrawingBuffer`, `powerPreference`, `failIfMajorPerformanceCaveat` and `logarithmicDepthBuffer`. The last one is for a scene that is very small and very large at once, a screw and a planet, so that surfaces far away do not flicker through each other. It costs time, because every point has to write its own depth.

## Light

Colours written as `0x336699` or `"#369"` are screen colours; inside, everything is an amount of light. On the canvas the renderer writes screen colours (`outputColorSpace = SRGBColorSpace`), in a render target always plain light.

`scene.environment` lights a scene from all sides. It takes a round-the-world picture (from an `HDRLoader`, with `mapping = EquirectangularReflectionMapping`) and makes it ready by itself. `environmentIntensity` and `environmentRotation` set how bright it is and how it is turned. With `PMREMGenerator` you make it ready yourself: `fromEquirectangular(texture)`, `fromCubemap(cube)`, or `fromScene(scene, sigma)`, where a few bright walls take the place of a photograph.

### Lamps

There can be as many `PointLight`s as you like, with or without shadows, and as many `SpotLight`s that have neither a shadow nor a picture. They stand in a table, and each point of a surface asks only those that reach it, so give each lamp a `distance`. A sun or a spot lamp with a shadow takes a map of its own, the picture of a spot lamp takes a place as well, and a shader has room for only a few of those. More about it is in [speed.md](speed.md#lamps-and-their-shadows).

A `SpotLight` can throw a picture, like a projector for slides: `light.map`. It stands upright in the square around the cone, whether the lamp throws a shadow or not. If the picture is not square, `light.shadow.aspect` says how many times as wide as high it is, on top of what `shadow.mapSize` says. `light.shadow.focus` says how much of the cone the shadow and the picture take up: with less than 1 the shadow is finer, but both are only in the middle. Where the picture does not reach, the light is plain.

A `RectAreaLight` is a rectangle that glows, such as a window or a screen. `width` and `height` are its size in the world, whatever its `scale`, and `lookAt` aims it, because it shines to one side only. It lights standard and physical materials, and they mirror it as a rectangle, but it throws no shadow and cannot be seen by itself. A `LightProbe` is the light that arrives in one place from all around, kept as nine colours. The add-on `LightProbeGenerator` makes one from a sky of six pictures.

### Shadows

They are on. `light.castShadow`, `mesh.castShadow` and `mesh.receiveShadow` decide who takes part, for `DirectionalLight`, `SpotLight` and `PointLight`.

The shadow of a sun or a spot lamp is sharp where a thing touches the ground and softer farther off. `light.shadow.radius` is the size of the light: 1 is a hard sun, 6 is a window. The softness is measured against the depth of the shadow camera, so set `shadow.camera.near` and `far` no wider than they have to be.

The shadow of a point lamp is equally soft everywhere. A larger `radius` makes it coarser, and so softer. `shadow.mapSize` is the most that a lamp gets. How much it really gets goes by how large its light is in the picture.

`renderer.shadowMap.type = BasicShadowMap` gives hard shadows, which are cheaper. With `renderer.shadowMap.autoUpdate = false` all of them stay as they are until `needsUpdate` is set.

A `customDepthMaterial` is needed when a shader moves the points of a mesh, so that its shadow moves along. Do not share one between things whose maps or `alphaTest` differ: all of them would throw the shadow of the last one.

### Shadows up to the horizon

A sun throws its shadows within a box, and it is for you to say how large that is: `left`, `right`, `top` and `bottom` of `sun.shadow.camera`. For a whole landscape the one map in it is far too coarse. With `cascades` there are up to four maps, and they go where the camera goes:

```ts
const sun = new DirectionalLight(0xffeedd, 3);
sun.position.set(-6, 5, -3);
sun.castShadow = true;
sun.shadow.cascades = 4; // so many maps, from 1 to 4
sun.shadow.distance = 200; // so far from the camera they reach. It is 100 at first
sun.shadow.mapSize.set(1024, 1024); // for each of them
```

The first map is fine and holds what is near. Each of the others holds more and is coarser. So a shadow is sharp at one's feet, and soft but still there at the horizon. There is nothing else to set: no box, no `bias`, no `update()`, and nothing for the materials. At first `cascades` is 0. Then there is only the box, as in three.js.

- `distance` counts from the camera, and the smaller it is, the finer the maps are. With an `OrthographicCamera` or a view from high above it has to be more than the way down to the ground.
- `sun.shadow.camera.far` says how far towards the sun something still throws a shadow. It has no say in how soft that shadow is.
- A map is only drawn again when something in it moves, or when what the camera sees has moved on by a sixteenth of the map's width. That happens when the camera moves, and also when it turns.
- `sun.shadow.matrix` counts from the camera then. That matters only to a shader of your own that reads it.

In three.js this is the work of the add-on `CSM`. It wants `setupMaterial(material)` for every material, `update()` for every picture and `updateFrustums()` when the camera changes. It runs here as well, and so does the add-on `SunLight`.

### Tone mapping

`renderer.toneMapping` brings bright light into what a screen can show: `LinearToneMapping`, `ReinhardToneMapping`, `CineonToneMapping`, `ACESFilmicToneMapping`, `AgXToneMapping`, `NeutralToneMapping`, or `CustomToneMapping` for a curve of your own. `toneMappingExposure` is the exposure in front of it. It is off at first (`NoToneMapping`), it works on the canvas and not in targets, and a material with `toneMapped = false` stays as it is. A show has a film curve of its own, so leave it off there.

### What is behind everything

`scene.background` takes a colour, a flat picture, a round-the-world picture, a `CubeTexture`, the texture of a cube target, or what a `PMREMGenerator` has made. `backgroundBlurriness`, `backgroundIntensity` and `backgroundRotation` change how it looks. A flat picture can be neither blurred nor turned.

## Surfaces

|                                           |                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `MeshStandardMaterial`                    | almost everything in the world: `roughness`, `metalness`                                                                                                                                                                                                                                                                                                     |
| `MeshPhysicalMaterial`                    | the same with whatever else a surface can have: lacquer (`clearcoat`), the fuzz of velvet (`sheen`), a film as on a soap bubble (`iridescence`), brushed metal (`anisotropy`), rough paint (`diffuseRoughness`), the shine of road signs (`retroreflectivity`), light that goes through it (`transmission`), and `ior`, `specularIntensity`, `specularColor` |
| `MeshLambertMaterial`                     | something dull: cloth, leaves, plaster. The cheapest that takes light                                                                                                                                                                                                                                                                                        |
| `MeshPhongMaterial`                       | the same with a highlight, as it was drawn before anybody asked how rough things are                                                                                                                                                                                                                                                                         |
| `MeshToonMaterial`                        | lit in a few steps, as in a drawn film. The steps are in `gradientMap`                                                                                                                                                                                                                                                                                       |
| `MeshBasicMaterial`                       | takes no light. Its colour is what one sees                                                                                                                                                                                                                                                                                                                  |
| `MeshMatcapMaterial`                      | light and surface in one picture of a painted ball                                                                                                                                                                                                                                                                                                           |
| `MeshNormalMaterial`, `MeshDepthMaterial` | which way a surface looks, and how far away it is                                                                                                                                                                                                                                                                                                            |
| `ShadowMaterial`                          | nothing but the shadows that fall on it                                                                                                                                                                                                                                                                                                                      |

Pictures can say the same things place by place: `map`, `alphaMap`, `aoMap`, `lightMap`, `emissiveMap`, `normalMap`, `bumpMap`, `displacementMap`, `roughnessMap`, `metalnessMap`, `specularMap`, `envMap`, and on a physical material more of them for its coats and films, such as `clearcoatNormalMap`, `sheenColorMap` or `diffuseRoughnessMap`, which is read in red. As in three.js, not every material has every one of them. `texture.channel` chooses which of `uv`, `uv1`, `uv2` and `uv3` a picture is laid on with.

`roughness` is about what a surface mirrors, and `diffuseRoughness` about its paint. Clay, plaster, dust and the moon have rough paint: lit from where one stands, they look flat, and as bright at the edge as in the middle. With `retroreflectivity` a part of what a surface would mirror goes back to where it came from, as with road signs and the strips on a jacket. Both go from 0 to 1.

|                                                     |                                                                                                                                                                                                                               |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `transparent`, `opacity`, `blending`                | what one can see through, and how it is laid over what is behind it. It is sorted from back to front                                                                                                                          |
| `blendSrc`, `blendDst`, `blendEquation`             | with `blending = CustomBlending`, how much counts of what is in front and of what is behind it. `ConstantColorFactor` and its kin take that from `blendColor` and `blendAlpha` of the material                                |
| `alphaTest`, `alphaHash`, `alphaToCoverage`         | three ways to do without sorting: a hard edge, chance point by point, and the samples of antialiasing                                                                                                                         |
| `clippingPlanes`, `clipIntersection`, `clipShadows` | cuts off what lies behind a plane, or with `clipIntersection` only what lies behind all of them, once `renderer.localClippingEnabled` is true. `renderer.clippingPlanes` needs no such switch and cuts everything but shadows |
| `stencilWrite` and the seven others                 | marks in the stencil. The canvas has one only with `new WebGLRenderer({ stencil: true })`, and a target with `stencilBuffer: true`                                                                                            |
| `wireframe`                                         | only the edges of the triangles, one pixel wide                                                                                                                                                                               |
| `dithering`                                         | hides the steps in a soft gradient                                                                                                                                                                                            |

`scene.overrideMaterial` draws everything in one material. What has `material.allowOverride = false` keeps its own.

### Glass

With `transmission` light goes through a `MeshPhysicalMaterial`. Unlike something with a low `opacity`, it still shines and mirrors.

|                                           |                                                                                                               |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `transmission`                            | how much of the light goes through, from 0 to 1                                                               |
| `ior`, `roughness`                        | how strongly it bends what is behind it, and how much it blurs that                                           |
| `thickness`                               | how far the light goes inside it, in the measures of the thing. With 0 it is a thin pane, which bends nothing |
| `attenuationColor`, `attenuationDistance` | the colour that white light has after so long a way in it                                                     |
| `dispersion`                              | draws the colours apart, as a prism does                                                                      |

Through it one sees whatever is solid, and the far sides of glass with `DoubleSide`, but nothing else that is see-through. For that, everything solid is drawn once more, however much glass there is. `renderer.transmissionResolutionScale = 0.5` makes this second picture smaller.

## Things

- A `Sprite` always faces the camera. `center` is the point by which it hangs and about which `material.rotation` turns it. With `material.sizeAttenuation = false` it is equally large at any distance. It throws no shadow.
- An `LOD` shows another level from another distance: `lod.addLevel(object, distance, hysteresis)`. The renderer chooses one before every picture, by how far away the camera is. `hysteresis` is a share of the distance: the camera has to come nearer by so much before a level is left again, so that nothing flickers at the border. With `lod.transition = true` it says instead how long before the border both levels are shown, for a shader that mixes them by `lod.getTransitionProgress()`.
- `object.pivot` is the point about which a thing turns and stretches, given as its own points are: the hinge of a door.
- Lines are one pixel wide. For wide ones take `Line2` from the [add-ons](addons.md). Dashed ones need `line.computeLineDistances()` first.
- Helpers draw with lines, too. `BoxHelper` and those for cameras and lamps need an `update()` after a change, as in three.js.
- An `ArrayCamera` is several cameras in one, for split screens and walls of pictures: `renderer.render(scene, new ArrayCamera([left, right]))`. Each of them draws the scene into a part of the picture of its own, which stands in its `viewport`: a `Vector4` with x, y, width and height, in the pixels of what is drawn on.

### BatchedMesh

It is there for code that already uses it. Single meshes are drawn in one go by themselves, so nobody needs it here, and [the race](speed.md#the-race) has both. It is filled and changed as in three.js, with `addGeometry`, `addInstance`, `setMatrixAt`, `setColorAt` and so on. This is different:

|                                         |                                                                                   |
| --------------------------------------- | --------------------------------------------------------------------------------- |
| `sortObjects`, `setCustomSort`          | are only kept. What is in it is sorted together with everything else in the scene |
| `batch.children`                        | has one entry, which holds what is drawn                                          |
| `batch.geometry`                        | is put together when somebody asks for it, and cannot be set                      |
| rays                                    | find its things where they are now, and do not go by the ball around all of them  |
| `batch.onBeforeRender`                  | is not called                                                                     |
| `batchingMatrix`, `getBatchingMatrix()` | do not exist in shaders. `modelMatrix` is right there                             |
| `batch.addGeometry()`                   | changes nothing when there is no room                                             |

## Pictures

What a `DataTexture` holds goes by its `format` and its `type`. `RedFormat`, `RGFormat`, `RGBFormat` and `RGBAFormat` have one to four numbers for each point, as bytes, `HalfFloatType` or `FloatType`. There is more:

|                                                  |                                                                                                                                           |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `RedIntegerFormat` to `RGBAIntegerFormat`        | whole numbers of 8, 16 or 32 bits, with a sign or without, for a shader that counts with them                                             |
| `texture.normalized = true`                      | 16 bits, `UnsignedShortType` or `ShortType`, that a shader reads as shares of one. Not every card can do that, and then there is an error |
| `UnsignedShort4444Type`, `UnsignedShort5551Type` | two bytes for a whole point, with `RGBAFormat`: four bits for each colour, or five and one for alpha                                      |
| `UnsignedInt5999Type`, `UnsignedInt101111Type`   | bright light in four bytes, with `RGBFormat`                                                                                              |
| `AlphaFormat`                                    | nothing but alpha, in bytes                                                                                                               |

- **Packed pictures** stay packed on the card, where they take a quarter of the room or less. The smaller copies have to be in `mipmaps`, and nothing turns them over (`flipY`). A `CompressedTexture` can be packed as S3TC, BPTC, RGTC, ETC, ASTC or PVRTC, but not every card reads every one of these. What it cannot read is left out, and the console says so once. For KTX2 files there is the add-on `KTX2Loader`.
- **Films**: a `VideoTexture` shows what a `<video>` shows. If you take a film apart yourself, with a `VideoDecoder` for example, hand each `VideoFrame` to a `VideoFrameTexture` with `setFrame(frame)`, and close it when it was drawn.
- **Six sides**: a `CubeTexture` can be made of `DataTexture`s, too. Smaller copies of your own go into `cube.mipmaps`, each as `{ image: [six pictures] }`.

## Files

Every loader has `load(url, onLoad, onProgress, onError)`, `loadAsync(url)`, `setPath(path)` and `abort()`, and tells a `LoadingManager` what it does. `Cache.enabled = true` keeps files for the next time somebody asks.

`GLTFLoader` gives `scene`, `scenes`, `cameras`, `animations` and `asset`. It reads these extensions of glTF:

|                                   |                                                                                                                                                                                                                                                                                                                                                   |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| surfaces                          | `KHR_materials_anisotropy` `KHR_materials_clearcoat` `KHR_materials_diffuse_roughness` `KHR_materials_dispersion` `KHR_materials_emissive_strength` `KHR_materials_ior` `KHR_materials_iridescence` `KHR_materials_sheen` `KHR_materials_specular` `KHR_materials_transmission` `KHR_materials_unlit` `KHR_materials_volume` `EXT_materials_bump` |
| pictures                          | `EXT_texture_avif` `EXT_texture_webp` `KHR_texture_transform`                                                                                                                                                                                                                                                                                     |
| lamps, copies                     | `KHR_lights_punctual` `EXT_mesh_gpu_instancing`                                                                                                                                                                                                                                                                                                   |
| packed shapes                     | `EXT_meshopt_compression` `KHR_meshopt_compression` `KHR_mesh_quantization`                                                                                                                                                                                                                                                                       |
| packed with the help of an add-on | `KHR_draco_mesh_compression` after `setDRACOLoader(…)`, `KHR_texture_basisu` after `setKTX2Loader(…)`. Both take the loader of that name from the [add-ons of three.js](addons.md)                                                                                                                                                                |

Whatever else a file uses is named once on the console. If a file says that it cannot do without it, that is an error.

`scene.toJSON()` writes a scene down as plain JSON, and an `ObjectLoader` reads it back. A single material or shape can do the same, for a `MaterialLoader` or a `BufferGeometryLoader`, and an `AnimationLoader` reads a list of clips. A `BoxGeometry` and its kin only write down what they were made with, and that is for the `ObjectLoader`. The form is that of three.js, and either engine can read what the other has written.

`new ObjectLoader().parse(json, onLoad)` gives the scene at once and calls `onLoad` when its pictures are there, and `parseAsync(json)` waits for them. Classes of your own have to be made known first, with `ObjectLoader.registerGeometry(type, class)` and `MaterialLoader.registerMaterial(type, class)`. What the card has drawn itself, such as surroundings from a `PMREMGenerator`, is not written down.

## Sound

```ts
import { AudioListener, AudioLoader, PositionalAudio } from "azula.shader";

const ears = new AudioListener();
camera.add(ears);

const hum = new PositionalAudio(ears);
hum.setBuffer(await new AudioLoader().loadAsync("hum.ogg"));
hum.setLoop(true).setRefDistance(2);
engine.add(hum);

// A browser stays silent until the visitor has clicked or typed.
addEventListener("pointerdown", () => ears.context.resume().then(() => hum.play()), { once: true });
```

A `PositionalAudio` is heard from where it is in the scene and grows fainter with the distance. An `Audio` is the same everywhere, such as music. Instead of a buffer both can play an `<audio>` element (`setMediaElementSource`) or a microphone (`setMediaStreamSource`), and `setFilters([…])` sends the sound through nodes of your own. `AudioAnalyser` says how much there is of every pitch, for pictures that move with a sound. A show has [sounds of its own](shows.md#sound), which follow the story.

## Shaders of your own

```ts
const material = new MeshStandardMaterial({ color: 0x6699cc });
material.onBeforeCompile = (shader) => {
  shader.uniforms.amount = amount;
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nuniform float amount;")
    .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = amount;");
};
material.customProgramCacheKey = () => "amount";
```

The pieces (`ShaderChunk`) have the names they have in three.js. After `<normal_fragment_maps>` the colour, the roughness, the metalness and the normal of a point are all known and can still be changed; before `<opaque_fragment>` its light is (`outgoingLight`).

In a `ShaderMaterial` the usual names are there without declaring them: `position`, `normal`, `uv`, `modelMatrix`, `modelViewMatrix`, `projectionMatrix`, `viewMatrix`, `normalMatrix`, `cameraPosition`, and `instanceMatrix` on an `InstancedMesh`. `RawShaderMaterial` has nothing in front. Samplers are `highp`.

Things that share such a material are drawn together like all others. For that, `modelMatrix` and its kin come out of a table instead of being uniforms. A shader hardly ever notices. Those that do are named in [speed.md](speed.md#what-stands-alone).

Values that several shaders share can stand in a `UniformsGroup`:

```ts
const shared = new UniformsGroup()
  .setName("Shared")
  .add(new Uniform(0.5))
  .add(new Uniform(new Vector3(0, 1, 0)));
const material = new ShaderMaterial({
  uniformsGroups: [shared],
  fragmentShader: `
    layout( std140 ) uniform Shared { float amount; vec3 way; };
    void main() { gl_FragColor = vec4( way * amount, 1.0 ); }`,
});
```

The values come in the order in which they stand in the block of that name. The card is asked where in it each of them lies, so nobody has to count bytes. It gets them once for all shaders, and again only when one of them has changed.

A shader that loops over `pointLights` or `spotLights` gets every lamp by its number, as in three.js, but without the shadows of point lamps. It is built for exactly so many lamps.

A shader that does not compile is named on the console with the lines around the mistake, once. What it should have drawn is left out, and everything else goes on. `renderer.debug.onShaderError` can be told of it instead.

## Targets

```ts
const target = new WebGLRenderTarget(1920, 1080, { type: HalfFloatType, samples: 4, count: 2, depthTexture: new DepthTexture(1920, 1080) });
renderer.setRenderTarget(target);
renderer.render(scene, camera);
renderer.setRenderTarget(null);
```

`setRenderTarget(target, side, level)` draws into a slice of a block, a face of a cube, or one of its smaller copies. A shader that draws into a target with `count: 2` must fill both pictures. A picture may be drawn inside another one's `onBeforeRender`. `new WebGLCubeRenderTarget(512).fromEquirectangularTexture(renderer, picture)` draws a round-the-world picture onto the six sides of a cube.

### For effects, and for those who draw themselves

|                                                                                    |                                                                                                                                                             |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `renderer.state.buffers`                                                           | `color`, `depth` and `stencil`, each with `setMask`, `setClear` and `setLocked`, the last two with `setTest` and `setFunc` as well                          |
| `renderBufferDirect(camera, scene, geometry, material, object, group)`             | draws one thing at once                                                                                                                                     |
| `copyFramebufferToTexture(texture, position, level)`                               | what has been drawn so far, as a picture for a shader                                                                                                       |
| `copyTextureToTexture(from, to, region, position, fromLevel, toLevel)`             | one texture into another, or a part of it                                                                                                                   |
| `readRenderTargetPixels(…)`, `readRenderTargetPixelsAsync(…)`                      | brings pixels back. The second one does not hold up the page                                                                                                |
| `initTexture(texture)`, `initRenderTarget(target)`                                 | makes them ready on the card before they are needed                                                                                                         |
| `autoClear`, `autoClearColor`, `autoClearDepth`, `autoClearStencil`, `sortObjects` | what `render` empties first, and whether it sorts                                                                                                           |
| `setTransparentSort(order)`                                                        | in which order things are drawn that one can see through, instead of from back to front. `renderOrder` still comes before that, which is not so in three.js |
| `resetState()`                                                                     | after somebody else has drawn with the same context                                                                                                         |
| `extensions`, `capabilities`, `properties`, `getContextAttributes()`               | what the card can do, and room for notes about anything                                                                                                     |
| `forceContextLoss()`, `forceContextRestore()`                                      | to try out what happens then                                                                                                                                |
| `renderLists.dispose()`, `coordinateSystem`                                        | are there for code that asks for them. There are no lists to dispose of                                                                                     |

`renderer.xr` is there so that code which asks for it goes on. It always says that there is no headset.

## Getting ready

`await renderer.compileAsync(scene, camera)` builds every shader that a scene needs, those of its shadows too, without holding up the page. The first picture after it builds nothing more.

`renderer.info` counts what has been drawn (`render.calls`, `render.things`, `render.triangles`, `render.lamps`) and what is held (`memory.geometries`, `memory.textures`, `programs`). `dispose()` on geometries, materials, textures, targets, skeletons, instanced meshes and lamps gives it back.

## When the graphics card gives up

After a lost context the renderer waits and builds everything again as soon as the browser gives it back: shapes, pictures and shaders. What had been **drawn** into a target is gone, though, and that includes surroundings made with `PMREMGenerator`. Listen for `webglcontextrestored` on the canvas and draw them again. A show does all this by itself.

## Different from three.js

|                                                  |                                                                                                                                                                                                                         |
| ------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `material.needsUpdate`                           | only needed after changing `defines`, the text of a shader or a hook. Maps, lamps, fog, `transparent` and the like are noticed                                                                                          |
| values changed in `onBeforeRender`               | arrive, also when the next thing has the same material                                                                                                                                                                  |
| `shadowMap.enabled`, `shadowMap.type`            | shadows are on from the start, and every type except `BasicShadowMap` stands for the soft ones described above                                                                                                          |
| `sun.shadow.cascades`, `sun.shadow.distance`     | are not in three.js. They make [shadows up to the horizon](#shadows-up-to-the-horizon)                                                                                                                                  |
| `customDistanceMaterial`, `MeshDistanceMaterial` | are only there so that code runs: the shadows of point lamps are drawn with the `customDepthMaterial` too                                                                                                               |
| `RectAreaLight`                                  | needs no `RectAreaLightUniformsLib.init()`, and `diffuseRoughness` and `retroreflectivity` count in its light as well                                                                                                   |
| `BatchedMesh`                                    | has a [list of its own](#batchedmesh)                                                                                                                                                                                   |
| `pointLight.shadow.map`                          | stays empty, because all point lamps share one map                                                                                                                                                                      |
| `renderer.setOpaqueSort`                         | has no effect. Solid things hide what is behind them whichever comes first, so they are drawn in the order that is quickest                                                                                             |
| `material.extensions`                            | has no effect: whatever the card can do is switched on already                                                                                                                                                          |
| large flat ground with `flatShading`             | has no black points along its horizon. In three.js 200 random views of one wall had 2,892 of them, in 49 of the views                                                                                                   |
| `matrixAutoUpdate = false` right after a move    | the thing may already stand at its new place, where three.js waits for `updateMatrix()`. With that call both do the same                                                                                                |
| `object.children` changed by hand                | is noticed, in a scene with more than a few hundred things perhaps some pictures later. If something goes and something else that was there before comes back in the same moment, it may not be: use `add` and `remove` |
| `vertexColors` without colours                   | a geometry that has none keeps the colour of the material. In three.js it is black                                                                                                                                      |
| `renderer.info`                                  | `render` also has `things` and `lamps`, and `memory.geometries` counts shapes that are alike once                                                                                                                       |
| a cloned texture                                 | shares its place on the card when the picture is an `ImageBitmap`                                                                                                                                                       |
| `mergeGeometries` and its kin                    | throw an error that says what does not fit                                                                                                                                                                              |
| `LoadingManager`                                 | hears of the end of a file a moment after `onLoad`, so files that are loaded one after another count as one loading. Without an `onError`, mistakes are told on the console                                             |
| a `CubeTexture` that is being loaded             | gets its `images` when all six are there                                                                                                                                                                                |

What is different about figures is in [figures.md](figures.md#different-from-threejs), and about picking in [picking.md](picking.md#different-from-threejs).

## Not there

All 443 names that `three` gives out are here. What is not there:

- **Surfaces**: `precision` is kept, but every shader counts with `highp`.
- **Shadows**: `onBeforeShadow` and `onAfterShadow` are not called.
- **Figures**: `setMorphAt` and `getMorphAt` of an `InstancedMesh`, and a few more things that [figures.md](figures.md#not-there) names.
- **Files**: readers of its own for Basis (KTX2) and Draco. `GLTFLoader` takes those of three.js.
- **By name only**: `ExternalTexture`, `HTMLTexture`, `CubeDepthTexture`, `GLBufferAttribute` and `WebGLArrayRenderTarget` can be made, but the renderer does not draw with them yet.
- **The renderer**: `setEffects`, and the reversed depth buffer (`reversedDepthBuffer`).
- **Headsets and WebGPU**: `renderer.xr` and `WebXRController` are there by name only.
