/** What is known about pictures besides their settings: their sources, how they lie on a surface, how large they are, and the rarer kinds. */
import { afterAll, beforeEach, expect, spyOn, test } from "bun:test";
import * as A from "../index.ts";

const warned = spyOn(console, "warn");
beforeEach(() => void warned.mockClear().mockImplementation(() => {}));
afterAll(() => warned.mockRestore());

const picture = (width: number, height: number) => ({ width, height });

test("textures that show the same picture have the same source", () => {
  const image = picture(4, 2);
  const [a, b] = [new A.Texture(image), new A.Texture(image)];
  expect(a.source).toBe(b.source as never);
  expect(a.clone().source).toBe(a.source);
  expect([a.width, a.height, a.depth]).toEqual([4, 2, 0]);
  expect(new A.Texture().source).not.toBe(new A.Texture().source);
  expect(new A.Texture().width).toBe(0);
  const other = new A.TextureSource(picture(8, 8));
  a.source = other as never;
  expect([a.image, a.source, b.width]).toEqual([other.data, other as never, 4]);
});

test("a source by itself has a name, a version and a size, whatever its picture is", () => {
  const source = new A.Source({ videoWidth: 640, videoHeight: 480, width: 1, height: 1 });
  expect(source).toBeInstanceOf(A.TextureSource);
  expect(source.getSize(new A.Vector3()).toArray()).toEqual([640, 480, 0]);
  expect(new A.Source({ displayWidth: 8, displayHeight: 6 }).getSize(new A.Vector3()).toArray()).toEqual([8, 6, 0]);
  source.needsUpdate = true;
  expect([source.version, source.isSource, source.uuid.length]).toEqual([1, true, 36]);
});

test("a picture is laid on a surface as a whole, over all of it, or stretched", () => {
  const wide = new A.Texture(picture(200, 100));
  const { TextureUtils } = A;
  const lies = ({ repeat, offset }: A.Texture) => [...repeat.toArray(), ...offset.toArray()];
  expect(lies(TextureUtils.contain(wide, 1))).toEqual([1, 2, 0, -0.5]);
  expect(lies(TextureUtils.cover(wide, 1))).toEqual([0.5, 1, 0.25, 0]);
  expect(lies(TextureUtils.fill(wide))).toEqual([1, 1, 0, 0]);
});

test("everybody can work out how many bytes a picture takes", () => {
  const { getByteLength } = A.TextureUtils;
  expect(getByteLength(4, 4, A.RGBAFormat, A.UnsignedByteType)).toBe(64);
  expect(getByteLength(4, 4, A.RGFormat, A.HalfFloatType)).toBe(64);
  expect(getByteLength(4, 4, A.RGBFormat, A.UnsignedInt5999Type)).toBe(64);
  expect(getByteLength(4, 4, A.AlphaFormat, A.FloatType)).toBe(64);
  expect(getByteLength(4, 4, A.DepthStencilFormat, A.UnsignedInt248Type)).toBe(64);
  // Packed ones are made of blocks, and there is no half of one.
  expect(getByteLength(5, 5, A.RGBA_ASTC_4x4_Format)).toBe(64);
  expect(getByteLength(1, 1, A.RGBA_PVRTC_4BPPV1_Format)).toBe(32);
  expect(() => getByteLength(4, 4, 1, A.UnsignedByteType)).toThrow("how many bytes");
});

test("a place in a picture can be asked for, beyond its edges too", () => {
  const texture = Object.assign(new A.Texture(), { flipY: false });
  const at = (x: number, wrapS: A.Wrapping) => Object.assign(texture, { wrapS }).transformUv(new A.Vector2(x, 0)).x;
  expect([-0.25, 0.25, 1, 1.25].map((x) => at(x, A.RepeatWrapping))).toEqual([0.75, 0.25, 1, 0.25]);
  expect([-0.25, 0.25, 1, 1.25].map((x) => at(x, A.ClampToEdgeWrapping))).toEqual([0, 0.25, 1, 1]);
  // There and back again. The far edge is met at every odd number.
  expect([-1.25, -1, -0.25, 1, 1.25, 2, 3, 3.25].map((x) => at(x, A.MirroredRepeatWrapping))).toEqual([0.75, 1, 0.25, 1, 0.75, 0, 1, 0.75]);
  texture.repeat.set(2, 1);
  texture.updateMatrix();
  expect(at(0.25, A.RepeatWrapping)).toBe(0.5);
  expect(Object.assign(texture, { flipY: true }).transformUv(new A.Vector2(0, 0.25)).y).toBe(0.75);
  expect(Object.assign(texture, { mapping: A.CubeReflectionMapping }).transformUv(new A.Vector2(5, 5)).x).toBe(5);
});

test("settings can be handed over as a list, and one that is not known is told", () => {
  const texture = new A.Texture();
  const { repeat } = texture;
  texture.setValues({ name: "wall", repeat: new A.Vector2(2, 3), anisotropy: undefined, colour: 1 } as never);
  expect(texture).toMatchObject({ name: "wall", anisotropy: 1 });
  expect(texture.repeat).toBe(repeat);
  expect(repeat.toArray()).toEqual([2, 3]);
  expect(warned.mock.calls.flat().join("\n")).toMatch(/nothing for "anisotropy"[^]*no "colour"/);
});

test("what a texture has by itself can be changed for all of them", () => {
  A.Texture.DEFAULT_ANISOTROPY = 8;
  try {
    expect([new A.Texture().anisotropy, new A.DataTexture().anisotropy, new A.Texture().mapping]).toEqual([8, 8, A.UVMapping]);
  } finally {
    A.Texture.DEFAULT_ANISOTROPY = 1;
  }
  expect(new A.Texture().anisotropy).toBe(1);
});

test("only the changes since the last picture are remembered", () => {
  const texture = new A.DataTexture(new Uint8Array(16), 2, 2);
  texture.addUpdateRange(0, 4);
  texture.addUpdateRange(8, 4);
  expect(texture.updateRanges).toEqual([{ start: 0, count: 4 }, { start: 8, count: 4 }]); // prettier-ignore
  texture.needsUpdate = true;
  texture.addUpdateRange(4, 4);
  expect(texture.updateRanges).toEqual([{ start: 4, count: 4 }]);
  const layers = new A.DataArrayTexture(new Uint8Array(32), 2, 2, 2);
  layers.addLayerUpdate(1);
  layers.addLayerUpdate(1);
  expect([...layers.layerUpdates]).toEqual([1]);
  layers.clearLayerUpdates();
  expect(layers.layerUpdates.size).toBe(0);
});

test("what is mirrored of a picture that is drawn into can be made again", () => {
  const { texture } = new A.WebGLCubeRenderTarget(4);
  texture.needsPMREMUpdate = true;
  expect([texture.pmremVersion, texture.version]).toEqual([1, 1]);
  // Any other picture says so with `needsUpdate`.
  const plain = new A.Texture();
  plain.needsPMREMUpdate = true;
  expect([plain.pmremVersion, plain.version]).toEqual([1, 0]);
});

test("the pictures of a film can be handed over one by one", () => {
  const film = new A.VideoFrameTexture();
  const frame = { displayWidth: 8, displayHeight: 6 } as VideoFrame;
  film.setFrame(frame);
  expect(film).toMatchObject({ isVideoTexture: true, isVideoFrameTexture: true, version: 1, image: frame });
  film.update();
  expect(film.version).toBe(1);
  expect(film.clone().image as unknown).toBe(frame);
});

test("a texture that somebody else has made is only pointed at", () => {
  const theirs = {} as WebGLTexture;
  const texture = new A.ExternalTexture(theirs);
  expect(texture.clone()).toMatchObject({ isExternalTexture: true, sourceTexture: theirs });
});

test("a piece of a page is sent again whenever its canvas has painted", () => {
  const canvas = { requestPaint: () => void canvas.asked++, onpaint: null as (() => void) | null, asked: 0 };
  const texture = new A.HTMLTexture({ parentNode: canvas } as unknown as HTMLElement);
  expect([canvas.asked, texture.version]).toEqual([1, 1]);
  canvas.onpaint!();
  expect(texture.version).toBe(2);
  texture.dispose();
  expect(canvas.onpaint).toBeNull();
});

test("a depth can be kept for all six directions", () => {
  const depths = new A.CubeDepthTexture(64, A.FloatType);
  expect(depths).toMatchObject({ isDepthTexture: true, isCubeTexture: true, isCubeDepthTexture: true, type: A.FloatType });
  expect(depths.images).toHaveLength(6);
  expect(depths.clone().images[5]).toEqual({ width: 64, height: 64, depth: 1 });
});

test("targets with a third direction have pictures that go with it", () => {
  const block = new A.RenderTarget3D(4, 4, 4);
  const stack = new A.WebGLArrayRenderTarget(4, 4, 6, { wrapR: A.RepeatWrapping });
  expect(block.texture).toMatchObject({ isData3DTexture: true, image: { width: 4, height: 4, depth: 4 } });
  expect(stack.texture).toMatchObject({ isDataArrayTexture: true, wrapR: A.RepeatWrapping, image: { width: 4, height: 4, depth: 6 } });
  block.setSize(8, 8, 2);
  stack.setSize(8, 8, 2);
  for (const { texture } of [block, stack]) expect(texture.image).toMatchObject({ width: 8, height: 8, depth: 2 });
});

test("all six sides of a sky can be emptied, and the renderer goes on where it was", () => {
  const sky = new A.WebGLCubeRenderTarget(4);
  const done: unknown[] = [];
  const renderer = {
    getRenderTarget: () => null,
    getActiveCubeFace: () => 0,
    getActiveMipmapLevel: () => 0,
    setRenderTarget: (target: unknown, side: number) => done.push([target === sky, side]),
    clear: (...what: boolean[]) => done.push(what),
  };
  sky.clear(renderer as never, true, false);
  expect(done).toHaveLength(13);
  expect(done.slice(-3)).toEqual([[true, 5], [true, false, true], [false, 0]]); // prettier-ignore
});

test("the constants of WebGL are found for those of the engine", () => {
  const gl = { RGBA: 6408, UNSIGNED_BYTE: 5121, HALF_FLOAT: 5131, RGB_INTEGER: 36248 } as unknown as WebGL2RenderingContext;
  const asked: string[] = [];
  const has = (...names: string[]) => ({ get: (name: string) => (asked.push(name), names.includes(name) ? {} : null) });
  const all = new A.WebGLUtils(gl, has("WEBGL_compressed_texture_s3tc", "WEBGL_compressed_texture_s3tc_srgb", "WEBGL_compressed_texture_astc"));
  expect([A.RGBAFormat, A.UnsignedByteType, A.HalfFloatType, A.RGBIntegerFormat].map((constant) => all.convert(constant))).toEqual([6408, 5121, 5131, 36248]);
  expect(all.convert(A.RGBA_S3TC_DXT5_Format)).toBe(0x83f3);
  expect(all.convert(A.RGBA_S3TC_DXT5_Format, A.SRGBColorSpace)).toBe(0x8c4f);
  expect(all.convert(A.RGBA_ASTC_8x8_Format, A.SRGBColorSpace)).toBe(0x93d7);
  expect(all.convert(A.RGBA_BPTC_Format)).toBeNull();
  expect(asked.at(-1)).toBe("EXT_texture_compression_bptc");
});

test("a canvas for the page leaves no gap below it", () => {
  Object.assign(globalThis, { document: { createElement: (name: string) => ({ name, style: {} }) } });
  try {
    expect(A.createCanvasElement() as unknown).toEqual({ name: "canvas", style: { display: "block" } });
  } finally {
    Reflect.deleteProperty(globalThis, "document");
  }
});
