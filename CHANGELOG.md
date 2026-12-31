# Changes

## Not released yet

- **The licence is MIT**, the same as that of three.js.
- CI runs the checks on the graphics card in a Chrome that draws in software. `bun run gpu` does it on your computer.

## 0.1.0

The first public version.

- **A renderer of its own on plain WebGL2 with the names of three.js r188.** All 443 names that `three` gives out are here, so a scene moves over by changing one import. The add-ons of three.js run on it unchanged.
- **One `Mesh` for each thing is fast.** The renderer gathers single meshes by itself, also when each has a shape, a material and a pose of its own.
- **Any number of point lamps**, all of them with shadows if you like, and shadows of a sun that reach up to the horizon.
- **Figures** with bones, clips and shapes that grow into others, 500 of them in one draw call.
- **Files**: glTF, HDR skies and packed meshes.
- **Shows**: a story clock, a film pipeline and films saved as MP4.

What is missing: WebXR, WebGPU and [a few smaller things](https://github.com/kleenpulse/azula-shader/blob/main/docs/core.md#not-there). It has been tried in Chrome, Firefox and WebKit on Windows, and not yet on a Mac or a phone.

`azula.shader-0.1.0.tgz` is the finished library with its types, for every package manager:

```bash
bun add https://github.com/kleenpulse/azula-shader/releases/download/v0.1.0/azula.shader-0.1.0.tgz
```

`azula.shader.min.js` is the same in one small file, for a page without any build step.
