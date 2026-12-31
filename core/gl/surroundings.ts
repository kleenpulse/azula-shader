import { EquirectangularReflectionMapping } from "../constants.ts";
import type { Happening } from "../events.ts";
import type { RenderTarget, WebGLCubeRenderTarget } from "../textures/rendertarget.ts";
import type { CubeTexture } from "../textures/kinds.ts";
import type { Texture } from "../textures/texture.ts";
import { PMREMGenerator } from "./pmrem.ts";
import type { WebGLRenderer } from "./renderer.ts";

/** Makes a picture of the whole world round ready to be mirrored, for those who hand a scene the bare picture. */
export class Surroundings {
  private readonly made = new WeakMap<Texture, { target: RenderTarget; version: number }>();
  private generator: PMREMGenerator | null = null;

  constructor(private readonly renderer: WebGLRenderer) {}

  /** Whether a picture shows the whole world round, and has arrived. */
  static isRound(texture: Texture): boolean {
    const six = texture as unknown as CubeTexture;
    if (six.isCubeTexture) return six.images.length === 6 && ((six.images[0] as { width: number } | undefined)?.width ?? 0) > 0;
    return texture.mapping === EquirectangularReflectionMapping && texture.image?.width > 0;
  }

  /** What is ready is handed back as it is. Null as long as the picture has not arrived. */
  get(texture: Texture | null): Texture | null {
    if (!texture || texture.isPMREMTexture) return texture;
    const before = this.made.get(texture);
    if (before?.version === texture.version) return before.target.texture;
    if (!Surroundings.isRound(texture)) return null;
    this.generator ??= new PMREMGenerator(this.renderer);
    before?.target.dispose();
    const target = this.generator.fromEquirectangular(texture);
    this.made.set(texture, { target, version: texture.version });
    if (!before) texture.addEventListener("dispose", this.forget);
    return target.texture;
  }

  /** The same picture out of focus. See `PMREMGenerator.soften`. */
  soften(texture: Texture, sigma: number, target: WebGLCubeRenderTarget | null): WebGLCubeRenderTarget {
    return (this.generator ??= new PMREMGenerator(this.renderer)).soften(texture, sigma, target);
  }

  dispose(): void {
    this.generator?.dispose();
    this.generator = null;
  }

  private readonly forget = ({ target }: Happening<unknown>): void => {
    const texture = target as Texture;
    texture.removeEventListener("dispose", this.forget);
    this.made.get(texture)?.target.dispose();
    this.made.delete(texture);
  };
}
