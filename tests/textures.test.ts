/** Pictures for the graphics card, and what is drawn into instead of the screen. */
import { describe, expect, test } from "bun:test";
import {
  CanvasTexture,
  CubeTexture,
  Data3DTexture,
  DataArrayTexture,
  DataTexture,
  DepthTexture,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  NearestFilter,
  RepeatWrapping,
  RGFormat,
  SRGBColorSpace,
  Texture,
  UnsignedShortType,
  Vector2,
  WebGL3DRenderTarget,
  WebGLCubeRenderTarget,
  WebGLRenderTarget,
} from "../core/index.ts";

describe("a texture", () => {
  test("is only sent when somebody says that it is ready", () => {
    const texture = new Texture({ width: 2, height: 2 });
    expect(texture.version).toBe(0);
    texture.needsUpdate = true;
    expect(texture.version).toBe(1);
    // Whatever is painted on a canvas is there already.
    expect(new CanvasTexture({ width: 1, height: 1 } as HTMLCanvasElement).version).toBe(1);
  });

  test("shares its picture with its copies, and nothing else", () => {
    const from = new Texture({ width: 4, height: 2 });
    from.wrapS = RepeatWrapping;
    from.repeat.set(3, 2);
    from.colorSpace = SRGBColorSpace;
    from.anisotropy = 8;
    from.channel = 1;
    const copy = from.clone();
    expect(copy.image).toBe(from.image);
    expect([copy.wrapS, copy.colorSpace, copy.anisotropy, copy.channel]).toEqual([RepeatWrapping, SRGBColorSpace, 8, 1]);
    copy.repeat.set(1, 1);
    expect(from.repeat.toArray()).toEqual([3, 2]);
    expect(copy.version).toBe(1);
    expect(copy.id).not.toBe(from.id);
  });

  test("can hand its picture to another one", () => {
    const [from, to] = [new Texture({ width: 4, height: 2 }), new Texture()];
    to.source = from.source;
    expect(to.image).toBe(from.image);
  });

  test("is repeated, turned and moved by a matrix, in this order", () => {
    const texture = new Texture();
    texture.repeat.set(2, 4);
    texture.offset.set(0.25, 0.5);
    texture.updateMatrix();
    expect(new Vector2(0.5, 0.5).applyMatrix3(texture.matrix).toArray()).toEqual([1.25, 2.5]);
    texture.repeat.set(1, 1);
    texture.offset.set(0, 0);
    texture.center.set(0.5, 0.5);
    texture.rotation = Math.PI / 2;
    texture.updateMatrix();
    // The middle stays where it is, and the lower right corner is read at the lower left one.
    expect(new Vector2(0.5, 0.5).applyMatrix3(texture.matrix).toArray()).toEqual([expect.closeTo(0.5), expect.closeTo(0.5)]);
    expect(new Vector2(1, 0).applyMatrix3(texture.matrix).toArray()).toEqual([expect.closeTo(0), expect.closeTo(0)]);
  });

  test.each([
    ["DataTexture", new DataTexture(new Uint8Array(4), 1, 1)],
    ["Data3DTexture", new Data3DTexture(new Uint8Array(4), 1, 1, 1)],
    ["DataArrayTexture", new DataArrayTexture(new Uint8Array(4), 1, 1, 1)],
  ] as const)("a %s of bare numbers is not smoothed, turned over or padded unless one asks for it", (_, texture) => {
    expect([texture.magFilter, texture.minFilter, texture.generateMipmaps, texture.flipY, texture.unpackAlignment]).toEqual([
      NearestFilter,
      NearestFilter,
      false,
      false,
      1,
    ]);
  });
  test("a photograph is smoothed and turned over", () => {
    const texture = new Texture();
    expect([texture.magFilter, texture.minFilter, texture.generateMipmaps, texture.flipY]).toEqual([LinearFilter, LinearMipmapLinearFilter, true, true]);
  });
  test("copies of the kinds with more to them take that along", () => {
    const block = new Data3DTexture(null, 1, 2, 3);
    block.wrapR = RepeatWrapping;
    expect(block.clone().wrapR).toBe(RepeatWrapping);
    const depth = new DepthTexture(4, 4, UnsignedShortType);
    const copy = depth.clone();
    copy.image.width = 9;
    expect([depth.image.width, copy.type]).toEqual([4, UnsignedShortType]);
    const cube = new CubeTexture([{ data: null, width: 1, height: 1 }]);
    expect(cube.images).toBe(cube.image);
    expect(cube.flipY).toBe(false);
  });
});

describe("a target", () => {
  test("has one picture, or as many as are asked for, all alike", () => {
    expect(new WebGLRenderTarget(8, 4).textures.length).toBe(1);
    const target = new WebGLRenderTarget(8, 4, { count: 3, type: HalfFloatType, format: RGFormat, magFilter: NearestFilter });
    expect(target.textures.map(({ type, format, magFilter, image }) => [type, format, magFilter, image.width, image.height])).toEqual(
      Array.from({ length: 3 }, () => [HalfFloatType, RGFormat, NearestFilter, 8, 4]),
    );
    expect(target.texture).toBe(target.textures[0]!);
    expect(new Set(target.textures.map(({ id }) => id)).size).toBe(3);
    expect(target.texture.renderTarget).toBe(target as never);
  });
  test("has depth, but no smaller copies and no stencil, unless told otherwise", () => {
    const { depthBuffer, stencilBuffer, samples, texture } = new WebGLRenderTarget(1, 1);
    expect([depthBuffer, stencilBuffer, samples, texture.generateMipmaps, texture.minFilter]).toEqual([true, false, 0, false, LinearFilter]);
  });
  test("lets go of what it holds when it gets another size, and only then", () => {
    const target = new WebGLRenderTarget(8, 4, { count: 2 });
    let gone = 0;
    target.addEventListener("dispose", () => gone++);
    target.viewport.set(1, 1, 2, 2);
    target.setSize(8, 4);
    expect(gone).toBe(0);
    expect(target.viewport.toArray()).toEqual([0, 0, 8, 4]);
    target.setSize(16, 2);
    expect(gone).toBe(1);
    expect(target.textures.map(({ image }) => [image.width, image.height])).toEqual([
      [16, 2],
      [16, 2],
    ]);
    expect(target.scissor.toArray()).toEqual([0, 0, 16, 2]);
  });
  test("knows its picture of the depth, which knows the target", () => {
    const [first, second] = [new DepthTexture(1, 1), new DepthTexture(1, 1)];
    const target = new WebGLRenderTarget(8, 4, { depthTexture: first });
    expect(first.renderTarget).toBe(target as never);
    target.depthTexture = second;
    expect(first.renderTarget).toBeNull();
    expect(second.renderTarget).toBe(target as never);
  });
  test("a block has slices, and a cube six sides", () => {
    const block = new WebGL3DRenderTarget(8, 4, 2, { wrapR: RepeatWrapping });
    expect([block.texture.image.depth, block.texture.wrapR]).toEqual([2, RepeatWrapping]);
    block.setSize(8, 4, 5);
    expect(block.texture.image.depth).toBe(5);
    const cube = new WebGLCubeRenderTarget(16);
    cube.setSize(32, 32);
    expect(cube.texture.images.map((side) => (side as { width: number }).width)).toEqual([32, 32, 32, 32, 32, 32]);
  });
});
