import { BackSide, DoubleSide, HalfFloatType, LinearMipmapLinearFilter } from "../constants.ts";
import type { Camera } from "../objects/camera.ts";
import { WebGLRenderTarget } from "../textures/rendertarget.ts";
import type { Texture } from "../textures/texture.ts";
import type { Around } from "./around.ts";
import type { Crowd } from "./crowd.ts";
import type { Stroke } from "./ledger.ts";
import type { Painter } from "./painter.ts";
import type { Queue } from "./queue.ts";
import type { WebGLRenderer } from "./renderer.ts";
import type { Targets } from "./targets.ts";

/** Whether the near sides of this glass show its far sides. */
export const isTwoSided = ({ crowd }: Stroke): boolean => crowd.material.side === DoubleSide;

/** What glass looks through: for each camera a picture of everything solid, with smaller and smaller copies of it, which are what rough glass shows. */
export class Panes {
  private readonly all = new WeakMap<Camera, { target: WebGLRenderTarget; ready: WeakSet<Crowd> }>();

  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly targets: Targets,
    private readonly painter: Painter,
  ) {}

  /** Draws it, `width` by `height` points large. `ground` paints what is behind everything. Afterwards the renderer draws on what it drew on before. */
  draw(around: Around, { solid, glass }: Queue, width: number, height: number, ground: () => void): Texture {
    const { renderer, targets, painter } = this;
    const before = [renderer.getRenderTarget(), renderer.getActiveCubeFace(), renderer.getActiveMipmapLevel()] as const;
    let pane = this.all.get(around.camera);
    if (!pane) {
      const stencilBuffer = renderer.getContextAttributes()?.stencil === true;
      // With several samples it is drawn in another place than where it is read. Without, the far sides of glass could not look through it.
      const target = new WebGLRenderTarget(1, 1, {
        type: HalfFloatType,
        generateMipmaps: true,
        minFilter: LinearMipmapLinearFilter,
        samples: 4,
        stencilBuffer,
      });
      this.all.set(around.camera, (pane = { target, ready: new WeakSet() }));
    }
    const { target, ready } = pane;
    target.setSize(Math.max(1, Math.floor(width)), Math.max(1, Math.floor(height)));
    renderer.setRenderTarget(target);
    ground();
    // Here colours are plain amounts of light, for which shaders of their own are needed. The card builds them side by side if all are begun at once.
    for (const { crowd } of solid) {
      if (ready.has(crowd)) continue;
      ready.add(crowd);
      for (const _ of painter.need(around, crowd));
    }
    for (const stroke of solid) painter.stroke(around, stroke);
    targets.finish(target);
    const far = glass.filter(isTwoSided);
    if (far.length && targets.isFine(target)) {
      around.behind = target.texture;
      for (const stroke of far) painter.stroke(around, stroke, BackSide);
      targets.finish(target);
    }
    renderer.setRenderTarget(...before);
    return target.texture;
  }
}
