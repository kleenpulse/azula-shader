# Picking, and moving the camera by hand

## What is under the mouse

```ts
import { Raycaster, Vector2 } from "azula.shader";

const raycaster = new Raycaster();
const mouse = new Vector2();
const canvas = renderer.domElement;

canvas.addEventListener("pointermove", (e) => {
  const { left, top, width, height } = canvas.getBoundingClientRect();
  mouse.set(((e.clientX - left) / width) * 2 - 1, 1 - ((e.clientY - top) / height) * 2);
  raycaster.setFromCamera(mouse, camera);
  const [nearest] = raycaster.intersectObjects(scene.children);
  canvas.style.cursor = nearest ? "pointer" : "";
});
```

A ray finds meshes, copies in an `InstancedMesh`, things in a `BatchedMesh`, skins in the pose they are in, shapes that are growing into others, lines, points and sprites. Each hit says how far away it is (`distance`), where (`point`), on what (`object`), and more where there is more to say: `face`, `faceIndex`, `uv`, `normal`, `barycoord`, `instanceId`, `batchId`, `index`. The nearest comes first.

|                                                        |                                                                                                                |
| ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `raycaster.near`, `raycaster.far`                      | only what lies between these distances                                                                         |
| `raycaster.layers`                                     | only what shares a layer with it                                                                               |
| `raycaster.params.Line.threshold`, `.Points.threshold` | lines and points have no width, so they are hit when the ray passes by them closer than this. It is 1 at first |
| `raycaster.firstHitOnly = true`                        | each mesh only says where it is met first, which takes less time                                               |
| `object.raycast`                                       | put your own function there. If it returns `false`, nothing below that object is asked                         |

A ray goes by where things were when they were last drawn. After moving something, draw a picture or call `scene.updateMatrixWorld()` first.

### Large meshes

The first ray that comes near a mesh builds a tree over its triangles, and from then on a ray only tries a few dozen of them. After the points have changed it is made anew. If they change all the time, no tree would be worth it, and every triangle is tried. `computeBoundsTree(geometry)` makes the tree ahead of time, so that the first ray does not have to wait.

### Many things

A list of 64 things or more remembers the ball around each mesh in it, as numbers that lie side by side. A ray goes through these numbers, and only to the few meshes that it comes near. That is so for a list that you hand to `intersectObjects`, and for the `children` of anything. The first ray takes longer, because it looks at every thing once.

What is remembered belongs to the list itself, so hand over the same array each time. One that is made anew for every ray, with `filter` for example, is looked at from the start.

A mesh is still asked by every ray when it has other things inside it, when somebody has asked for its `matrixWorld`, or when it has a `raycast` of its own. So is everything that is not a plain mesh.

### How fast it is

On an i7-9850H, both engines in the same run and with the same hits. The times for small meshes are the middle of many rays, in Node 24:

|                                                                | Azula.shader  | three.js r188   |
| -------------------------------------------------------------- | ------------- | --------------- |
| a ray through one mesh with 1,000,000 triangles                | 18 to 49 µs   | 196 to 281 ms   |
| the first such ray, which builds the tree                      | 421 to 780 ms | 196 to 281 ms   |
| a ray through 20,000 small meshes of 5 shapes that stand still | 1.0 ms        | 8.4 to 10.3 ms  |
| the same while all of them move                                | 2.5 ms        | 8.8 to 9.4 ms   |
| the first ray through them                                     | 35 to 96 ms   | 39 to 116 ms    |
| a ray through a new list of 20,000 small meshes                | 8.8 to 9.7 ms | 8.3 to 9.8 ms   |
| a ray through 5,000 small meshes, no two of the same shape     | 1.4 to 1.6 ms | 1.4 to 2.1 ms   |
| a ray through 1,000 small meshes of 5 shapes                   | 0.03 ms       | 0.12 to 0.14 ms |

If the mouse is followed all the time and only some things can be picked, keep those in a list of their own and ask only that.

### Different from three.js

96,000 random rays with 726,029 hits gave the same on both, except for what is different on purpose:

- A hit whose distance is not a number is left out.
- A group of a geometry for which there is no material is passed over.
- With `firstHitOnly`, all copies in an `InstancedMesh` count as one mesh.
- The things in a `BatchedMesh` are found where they are now, without a new `computeBoundingSphere()`.

## Moving the camera by hand

```ts
import { OrbitControls } from "azula.shader";

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1, 0);
controls.enableDamping = true;

renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});
```

The left button or one finger turns, the right one or two fingers pan, and the wheel, the middle button or a pinch zooms. With Control, Command or Shift held down, left and right change places.

|                                                                                     |                                                                                              |
| ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `target`                                                                            | what the camera looks at and goes round                                                      |
| `minDistance`, `maxDistance`, `minZoom`, `maxZoom`                                  | how close and how far. The last two are for an `OrthographicCamera`                          |
| `minPolarAngle`, `maxPolarAngle`, `minAzimuthAngle`, `maxAzimuthAngle`              | how high, how low, and how far to the sides, in radians                                      |
| `minTargetRadius`, `maxTargetRadius`, `cursor`                                      | how far the target may be moved away from a point                                            |
| `enableDamping`, `dampingFactor`                                                    | lets every movement run out softly. Call `update()` for each picture                         |
| `autoRotate`, `autoRotateSpeed`                                                     | goes round by itself. With 2, once round takes 30 seconds                                    |
| `enableRotate`, `enablePan`, `enableZoom`, `rotateSpeed`, `panSpeed`, `zoomSpeed`   | what the hand can do, and how fast                                                           |
| `screenSpacePanning`, `zoomToCursor`                                                | pans in the picture or, with `false`, over the ground; zooms towards what is under the mouse |
| `mouseButtons`, `touches`, `keys`, `listenToKeyEvents(window)`                      | who does what. The keys only work after the last one                                         |
| `cursorStyle = "grab"`                                                              | makes the mouse a hand                                                                       |
| `saveState()`, `reset()`, `getPolarAngle()`, `getAzimuthalAngle()`, `getDistance()` | where it is, and back to where it was                                                        |

It says `change` when the camera has moved, `start` when a hand begins and `end` when it lets go. `dispose()` lets go of the element.

1.95 million steps were made with both engines at once. They were the same except for 760, in which three.js goes beyond its own limits.

`Controls` is the base for ways of moving of your own. More of them, such as `MapControls` and `TransformControls`, come with the [add-ons](addons.md).
