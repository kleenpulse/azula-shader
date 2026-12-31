# Azula.shader

[![CI](https://github.com/kleenpulse/azula-shader/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/kleenpulse/azula-shader/actions/workflows/ci.yml) [![Release](https://img.shields.io/github/v/release/kleenpulse/azula-shader)](https://github.com/kleenpulse/azula-shader/releases/latest)

A real-time 3D engine for the browser, for people who know three.js. It has the same names, so a scene moves over by changing one import. Behind the names is a renderer of its own on plain WebGL2, which stays fast when a scene is made of thousands of single things and hundreds of lamps. It has no dependencies: no packages, nothing to install.

**[See the examples run](https://kleenpulse.github.io/azula-shader/)** · [Start](#start) · [Manual](docs/core.md) · [Against three.js](docs/speed.md)

[![Hundreds of paper lanterns rise over a mountain lake in the evening, each of them a lamp](docs/lanterns.gif)](https://kleenpulse.github.io/azula-shader/lanterns/)

_The example [`lanterns`](examples/lanterns): about 400 lamps that throw shadows and 2,900 things, drawn with 42 orders to the graphics card. Nothing in the scene says how to do that. A click on the picture opens it live._

## Why not three.js?

three.js is older, larger and known to everybody, and often it is the right choice. These are the reasons for this one:

- **You can write one `Mesh` for each thing.** three.js gives the graphics card an order for each of them, and ten thousand orders take too long. Here the renderer gathers them by itself, also when each has a shape, a colour and a pose of its own.
- **There can be as many point lamps as you like**, and all of them can throw shadows.
- **A film pipeline and a story clock are part of it**, and a show can be saved as an MP4.

![The same wood on both engines, side by side: three.js shows 32 pictures a second with 9,846 draw calls, Azula.shader 60 with one](docs/duel.jpg)

_3,000 trees in a low sun with shadows up to the horizon, drawn by both engines from the same code. On the left three.js r188 shows 32 pictures a second, and each keeps the page busy for 30.3 ms. On the right Azula.shader shows 60, the most that this screen can show, and each takes 0.8 ms. [How this was measured](docs/speed.md#side-by-side)._

| The same scene on both, 1920 × 1080                   | Azula.shader     | three.js r188           |
| ----------------------------------------------------- | ---------------- | ----------------------- |
| 10,000 moving things, each with a material of its own | 6.7 ms, 1 call   | 57.8 ms, 9,671 calls    |
| 10,000 things that stand still                        | 2.8 ms, 1 call   | 33.3 ms, 9,644 calls    |
| 3,000 trees with shadows up to the horizon            | 3.3 ms, 1 call   | 65.6 ms, 13,836 calls   |
| 500 dancing figures                                   | 7.5 ms, 1 call   | 26.8 ms, 500 calls      |
| 8 moving lamps that throw the shadows of 2,000 things | 3.0 ms, 2 calls  | 39.9 ms, 6,260 calls    |
| 200 such lamps                                        | 11.3 ms, 2 calls | its shader is too large |

This is the time for a whole picture, on an i7-9850H with a Quadro RTX 3000, in Chrome 159 on Windows 11. [docs/speed.md](docs/speed.md) has all sixteen scenes, says why it is so and how to repeat it on your own computer. With a few hundred things nobody will notice a difference. One page of the dev server, `/_versus/duel.html`, draws the same scene with both engines [side by side](docs/speed.md#side-by-side).

**The add-ons of three.js run here unchanged**: effects, controls, loaders, water, skies. An import map is all it takes. [docs/addons.md](docs/addons.md) says how, and how close the pictures are.

All 443 names that `three` gives out are here. What is missing: WebXR, WebGPU, and a few smaller things. [The whole list](docs/core.md#not-there) is short. Read it before you move.

## Examples

They run in your browser when you click on them. Each is one folder in [examples/](examples).

|                                                                                                                                                                                                                                                                                                                                                                              |                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [![Ten thousand hexagonal cells rise and fall in coloured waves](docs/honeycomb.gif)](https://kleenpulse.github.io/azula-shader/honeycomb/) **[Honeycomb](https://kleenpulse.github.io/azula-shader/honeycomb/)**: 10,000 cells, each a mesh with a material of its own. All of them move and change their colour in every picture. 2 draw calls. [Code](examples/honeycomb) | [![Cars with bright lamps drive through a dark city, and the shadows of the houses turn with them](docs/city.gif)](https://kleenpulse.github.io/azula-shader/city/) **[City at night](https://kleenpulse.github.io/azula-shader/city/)**: 200 cars drive through 1,600 houses, and each is a lamp that throws shadows to all sides. 3 draw calls. [Code](examples/city)          |
| [![Five hundred figures in all colours of the rainbow dance in a wide circle](docs/dance.gif)](https://kleenpulse.github.io/azula-shader/dance/) **[Five hundred dancers](https://kleenpulse.github.io/azula-shader/dance/)**: 500 figures with 12 bones each and a colour for each of them. 3 draw calls. [Code](examples/dance)                                            | [![Orange fires in a dark round hall turn blue, mirrored in a floor of black stone](docs/blue-fire.gif)](https://kleenpulse.github.io/azula-shader/blue-fire/) **[Blue fire](https://kleenpulse.github.io/azula-shader/blue-fire/)**: a show in five beats. Nothing is loaded for it: every stone, flame and spark is worked out while the page runs. [Code](examples/blue-fire) |

The smallest one is [`first-thing`](examples/first-thing/main.ts): a knot in the sun, in 50 lines.

## Start

Save this as `index.html` and open it in a browser. It needs nothing else.

```html
<!doctype html>
<meta charset="utf-8" />
<title>10,000 things</title>
<body style="margin: 0; overflow: hidden">
  <script type="module">
    import * as THREE from "https://kleenpulse.github.io/azula-shader/library/azula.shader.min.js";

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(innerWidth, innerHeight);
    document.body.append(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 1, 500);
    const sun = new THREE.DirectionalLight(0xffffff, 3);
    sun.position.set(1, 2, 3);
    scene.add(sun, new THREE.AmbientLight(0x8899ff, 1));

    // One mesh for each thing, with a shape, a colour and a place of its own.
    const things = Array.from({ length: 10_000 }, (_, i) => {
      const shape = new THREE.BoxGeometry(1, 1 + Math.random() * 3, 1);
      const surface = new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(i / 10_000, 0.8, 0.5) });
      const thing = new THREE.Mesh(shape, surface);
      thing.position.randomDirection().multiplyScalar(60 + (i % 40));
      scene.add(thing);
      return thing;
    });

    renderer.setAnimationLoop((time) => {
      things.forEach((thing, i) => thing.rotation.set(time / 1000 + i, time / 1500, 0));
      camera.position.set(Math.sin(time / 5000), 0.3, Math.cos(time / 5000)).multiplyScalar(170);
      camera.lookAt(0, 0, 0);
      renderer.render(scene, camera);
      document.title = `Draw calls: ${renderer.info.render.calls}`;
    });
  </script>
</body>
```

The title of the page says how many draw calls a picture takes. Nothing in the script is special to this engine: put the address of three.js into the import, and it runs there as well.

That address always has the newest state of this project. For a page that lasts, take the file from the [latest release](https://github.com/kleenpulse/azula-shader/releases/latest) and put it beside your page.

## The two halves

- **The renderer** (`core/`): physically based surfaces, light from surroundings, soft shadows that are sharp where a thing touches the ground and can reach up to the horizon, figures with bones and clips, picking, controls, sprites, render targets, your own shaders, and loaders for glTF, HDR skies and packed meshes. [docs/core.md](docs/core.md) is its manual.
- **The show** (`azula/`): a film pipeline (contact shading, mist, depth of field, motion blur, bloom, a film curve, grading, grain) and a story clock. A show is a list of beats. It moves to a beat, waits there for as long as you like, stays alive while it waits, runs backwards, and goes on after the graphics card has given up. [docs/shows.md](docs/shows.md) is its manual, and says how to make a film out of one.

## In another project

With a bundler that reads TypeScript (Bun, Vite, esbuild), take the sources. It then leaves out what you do not use: a page with one box in the sun loads [129 kB](docs/speed.md#how-much-a-page-has-to-load).

```bash
bun add github:kleenpulse/azula-shader
```

For everything else there is the finished library with its types. npm, pnpm and yarn take the same address.

```bash
bun add https://github.com/kleenpulse/azula-shader/releases/download/v0.1.0/azula.shader-0.1.0.tgz
```

Then change the import. If you use add-ons of three.js as well, give the old name to this engine instead, as [docs/addons.md](docs/addons.md) says, and leave your files as they are.

```ts
import * as THREE from "azula.shader"; // it said "three" before
```

The small file for a page without a build step is 762 kB, 250 kB as gzip, and has everything in it.

## Working on it

You need [Bun](https://bun.sh) 1.5 or later. There is nothing to install.

```bash
git clone https://github.com/kleenpulse/azula-shader.git
cd azula-shader
bun run dev          # the examples on http://127.0.0.1:4300. The page reloads itself after a change
```

|                                           |                                                                                                                              |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `bun run dev`                             | the examples. `--dist` runs them on the finished file, `--dist --min` on the small one, `PORT=…` chooses the port            |
| `bun run test`                            | more than 2,100 tests, without a browser                                                                                     |
| `/_gpu/` on the dev server                | about 160 checks on the graphics card itself. They need a browser and a card, so CI leaves them out                          |
| `bun run dev --against <folder of three>` | `/_versus/` races the two engines, `/_versus/duel.html` shows them side by side, `/_versus/addons.html` compares the add-ons |
| `bun run check`                           | the types                                                                                                                    |
| `bun run format`                          | the layout of the code                                                                                                       |
| `bun run build`                           | the library in `dist/`                                                                                                       |
| `bun run site`                            | all examples in `site/`, as pages that any web server can hand out                                                           |

## Where things are

| Folder      |                                                                                                                                                                             |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.ts`  | the one door: everything public comes out of here                                                                                                                           |
| `core/`     | the renderer: `math`, `geometry`, `objects`, `materials`, `textures`, `animation`, `controls`, `helpers`, `audio`, `loaders`, `shaders`, and `gl`, which talks to the card  |
| `azula/`    | the show: clock, camera moves, film pipeline, words, sound, assets, controls, films                                                                                         |
| `docs/`     | the manual: [the renderer](docs/core.md), [speed](docs/speed.md), [figures](docs/figures.md), [picking](docs/picking.md), [add-ons](docs/addons.md), [shows](docs/shows.md) |
| `examples/` | one folder each, with an `index.html`                                                                                                                                       |
| `tools/`    | the dev server, the build and the site with the examples                                                                                                                    |
| `tests/`    | `*.test.ts` run in Bun, `gpu/*.gpu.ts` in a browser, `versus/` holds the races and the add-ons                                                                              |
| `types/`    | the few declarations of Bun and Node that the tools and tests need                                                                                                          |

`tests/alone.test.ts` holds the promise in the first paragraph: it fails when any file imports something from outside, asks for an address on the internet, or when `package.json` names a dependency.

## Is it right?

The renderer was held against three.js r188, number by number and picture by picture:

- mathematics, scene graph and shapes: hundreds of millions of values, the same to the last bit
- [figures and clips](docs/figures.md#is-it-right), [rays](docs/picking.md#different-from-threejs) and [controls](docs/picking.md#moving-the-camera-by-hand): the same, up to a few faults of three.js that are put right here
- 34 test scenes, from blending modes to nested pictures: 28 the same in every pixel, the others within one step of a 16-bit float
- skies behind a scene: at most 1 of 255 apart, and up to 18 along the edges of blurred ones. All seven curves of tone mapping: the same
- 74 small scenes, 59 of them with [add-ons](docs/addons.md#how-close-the-pictures-are)
- a finished presentation of 36 slides, run on both at the same speed by an earlier version of this engine: the pictures differed as little as two runs on three.js do, because of their film grain. Only a line of small type on two slides was different: it now stands at its full strength. 62 moments of that show were then held against the present version. In 61 of them the pictures are within 0.04 of 255 on average. In the last one two floors lie at exactly the same height, which flickers in every version

The checks in `tests/gpu/` do not need three.js. They ask questions that have an answer: a white thing in a world of one brightness must be invisible, a lamp at twice the distance must give a quarter of the light.

They pass in Chrome on Windows. Firefox 155 and WebKit 27.2, the engine of Safari, have been tried there too. Nobody has tried a Mac or a phone yet. If you do, please [say how it went](https://github.com/kleenpulse/azula-shader/issues).

## Licence

None has been chosen yet, so for now all rights are reserved. You can read the code and try it. Before you use it in a work of your own, please [ask](https://github.com/kleenpulse/azula-shader/issues). [NOTICE.md](NOTICE.md) names the work of others that this one stands on.
