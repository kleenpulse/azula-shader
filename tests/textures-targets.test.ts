/** Copies of what is drawn into instead of the screen. */
import { describe, expect, mock, test } from "bun:test";
import { DepthTexture, WebGL3DRenderTarget, WebGLCubeRenderTarget, WebGLRenderTarget } from "../core/textures/index.ts";
import { HalfFloatType, NearestFilter } from "../core/constants.ts";

describe("a copy of a target", () => {
  const target = () => {
    const from = new WebGLRenderTarget(64, 32, { count: 2, samples: 4, stencilBuffer: true, type: HalfFloatType, minFilter: NearestFilter });
    from.texture.name = "light";
    from.scissorTest = true;
    from.viewport.set(1, 2, 3, 4);
    from.scissor.set(5, 6, 7, 8);
    return from;
  };
  test("has the same size and the same settings", () => {
    const from = target();
    const copy = from.clone();
    expect(copy).toBeInstanceOf(WebGLRenderTarget);
    expect([copy.width, copy.height, copy.depth, copy.samples, copy.depthBuffer, copy.stencilBuffer, copy.scissorTest]).toEqual([
      64,
      32,
      1,
      4,
      true,
      true,
      true,
    ]);
    expect([copy.viewport.toArray(), copy.scissor.toArray()]).toEqual([
      [1, 2, 3, 4],
      [5, 6, 7, 8],
    ]);
    expect(copy.viewport).not.toBe(from.viewport);
    expect(copy.textures.map(({ name, type, minFilter, generateMipmaps, flipY }) => [name, type, minFilter, generateMipmaps, flipY])).toEqual([
      ["light", HalfFloatType, NearestFilter, false, false],
      ["", HalfFloatType, NearestFilter, false, false],
    ]);
  });
  test("has pictures of its own, so that another size changes only one of the two", () => {
    const from = target();
    const copy = from.clone();
    copy.textures.forEach((texture, i) => {
      expect(texture).not.toBe(from.textures[i]!);
      expect(texture.renderTarget).toBe(copy);
      expect(texture.isRenderTargetTexture).toBe(true);
    });
    copy.setSize(8, 8);
    expect([from.texture.image.width, copy.texture.image.width]).toEqual([64, 8]);
    expect(from.texture.renderTarget).toBe(from);
  });
  test("has a depth picture of its own, but shares one that belongs to somebody else", () => {
    const from = target();
    from.depthTexture = new DepthTexture(64, 32);
    const copy = from.clone();
    expect(copy.depthTexture).not.toBe(from.depthTexture);
    expect([copy.depthTexture!.renderTarget, from.depthTexture.renderTarget]).toEqual([copy, from]);
    copy.depthTexture = null;
    const borrower = new WebGLRenderTarget(64, 32, { depthTexture: from.depthTexture });
    expect(borrower.clone().depthTexture).toBe(from.depthTexture);
  });
  test("can be made into a target that has been used, which then lets go of what it had", () => {
    const used = new WebGLRenderTarget(4, 4);
    const before = used.texture;
    const dispose = mock(() => expect(used.texture).toBe(before));
    used.addEventListener("dispose", dispose);
    expect(used.copy(target())).toBe(used);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect([used.width, used.textures.length]).toEqual([64, 2]);
  });
  test("also of a sky has six sides, and of a block all its slices", () => {
    const sky = new WebGLCubeRenderTarget(16).clone();
    expect(sky.texture.images).toHaveLength(6);
    expect(sky.texture.images.every((side) => (side as { width: number }).width === 16)).toBe(true);
    const block = new WebGL3DRenderTarget(4, 5, 6).clone();
    expect([block.depth, block.texture.image.depth, block.texture.isData3DTexture]).toEqual([6, 6, true]);
  });
});
