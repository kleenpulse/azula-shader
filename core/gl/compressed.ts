import { SRGBColorSpace } from "../constants.ts";
import { NAME } from "../name.ts";
import type { CompressedArrayTexture, CompressedTexture } from "../textures/compressed.ts";
import type { MipLevel, Texture } from "../textures/texture.ts";

type GL = WebGL2RenderingContext;

/**
 * Pictures that stay packed on the card. A format has the number that WebGL has for it. For each run of numbers: what a card has to be
 * able to do, and how much higher the number is by which the same format holds screen colours. 0 if it cannot do that.
 */
const PACKED: readonly [first: number, last: number, needs: string, screen: number][] = [
  [0x83f0, 0x83f3, "WEBGL_compressed_texture_s3tc", 0x85c],
  [0x8c00, 0x8c03, "WEBGL_compressed_texture_pvrtc", 0],
  [0x9270, 0x9273, "WEBGL_compressed_texture_etc", 0],
  [0x9274, 0x9279, "WEBGL_compressed_texture_etc", 1],
  [0x93b0, 0x93bd, "WEBGL_compressed_texture_astc", 0x20],
  [0x8e8c, 0x8e8d, "EXT_texture_compression_bptc", 1],
  [0x8e8e, 0x8e8f, "EXT_texture_compression_bptc", 0],
  [0x8dbb, 0x8dbe, "EXT_texture_compression_rgtc", 0],
];
/** Whatever can read the second of these can read the first, which is older. */
const ETC1 = 0x8d64;
const ETC2 = 0x9274;
const told = new Set<number>();

export const isPacked = (texture: Texture): texture is CompressedTexture => (texture as CompressedTexture).isCompressedTexture === true;

/** How the card calls the format of such a picture. Undefined if it is not packed at all, and null if this card cannot read it. */
export function packedLayout(gl: GL, { format, colorSpace }: Texture): number | null | undefined {
  const number: number = (format as number) === ETC1 ? ETC2 : format;
  const run = PACKED.find(([first, last]) => number >= first && number <= last);
  if (!run) return undefined;
  const [, , needs, more] = run;
  const screen = colorSpace === SRGBColorSpace && more > 0;
  if (gl.getExtension(screen && number < 0x8c00 ? `${needs}_srgb` : needs)) return screen ? number + more : number;
  if (!told.has(number)) console.warn(`${NAME}: this graphics card cannot read pictures that are packed as format ${number} (${needs}).`);
  told.add(number);
  return null;
}

/** The sizes of such a picture, the largest first, for each of its sides. Null as long as something is missing. */
export function packedSides(texture: CompressedTexture): MipLevel[][] | null {
  const { isCubeTexture: cube, images } = texture;
  const sides = cube ? images.map(({ mipmaps }) => mipmaps) : [texture.mipmaps as MipLevel[]];
  return (cube && sides.length !== 6) || sides.some((levels) => !levels?.[0]?.data) ? null : sides;
}

/** Hands all of it over. There has to be room for it, and it has to be the texture that is in hand. */
export function sendPacked(gl: GL, kind: number, texture: CompressedTexture, sides: MipLevel[][], internal: number): void {
  sides.forEach((levels, side) =>
    levels.forEach(({ data, width, height }, level) => {
      const from = data as unknown as ArrayBufferView<ArrayBuffer>;
      if (kind === gl.TEXTURE_2D_ARRAY) {
        const { depth } = (texture as CompressedArrayTexture).image;
        gl.compressedTexSubImage3D(kind, level, 0, 0, 0, width, height, depth, internal, from);
      } else
        gl.compressedTexSubImage2D(kind === gl.TEXTURE_CUBE_MAP ? gl.TEXTURE_CUBE_MAP_POSITIVE_X + side : kind, level, 0, 0, width, height, internal, from);
    }),
  );
}
