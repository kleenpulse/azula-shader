import { about, isAlone, remembered, type Meta, type Plain } from "../stock.ts";
import { warn } from "../tell.ts";
import { ImageUtils } from "./imageutils.ts";
import type { DepthTexture, VolumeImage } from "./kinds.ts";
import type { Texture, TextureImage } from "./texture.ts";

const isA = (picture: unknown, name: "HTMLImageElement" | "HTMLCanvasElement" | "ImageBitmap" | "OffscreenCanvas"): boolean => {
  const Kind = (globalThis as Plain)[name];
  return typeof Kind === "function" && picture instanceof Kind;
};

/** The address of a picture, with the whole picture in it where there is a canvas to paint it on. */
function addressOf(picture: TextureImage): string {
  if (typeof HTMLCanvasElement === "undefined") return picture.src ?? "";
  try {
    return ImageUtils.getDataURL(picture);
  } catch (error) {
    // A picture of another server that has not said that it may be read.
    if (typeof picture.src !== "string") throw error;
    warn(`the picture ${picture.src} cannot be read, so only its address is written.`);
    return picture.src;
  }
}

/** One picture as an address, or as a list of numbers if that is what it is made of. */
export function writePicture(from: TextureImage): string | Plain {
  const picture = from?.isDataTexture ? from.image : from;
  if (!picture) return {};
  if (isA(picture, "HTMLImageElement") || isA(picture, "HTMLCanvasElement") || isA(picture, "ImageBitmap")) return addressOf(picture);
  if (picture.data) {
    const { data, width, height, depth } = picture as VolumeImage & { data: ArrayLike<number> };
    return { data: Array.from(data), width, height, type: data.constructor.name, ...(depth !== undefined && { depth }) };
  }
  // Something that has an address, where there are no pictures.
  if (typeof picture.src === "string") return picture.src;
  warn("a texture whose picture is a film, packed, or was drawn by the graphics card can't be written down. It will come back without one.");
  return {};
}

export function writeTexture(texture: Texture, meta: Meta): Plain {
  const { uuid, name, mapping, channel, repeat, offset, center, rotation, format, internalFormat, type, colorSpace, userData } = texture;
  if (!isAlone(meta) && meta.textures[uuid]) return meta.textures[uuid]!;
  const { minFilter, magFilter, anisotropy, flipY, generateMipmaps, mipmapsAutoUpdate, premultiplyAlpha, unpackAlignment, normalized } = texture;
  const { wrapR } = texture as Texture & { wrapR?: number };
  const json: Plain = {
    uuid,
    name,
    image: texture.source.toJSON(meta).uuid,
    mapping,
    channel,
    repeat: [repeat.x, repeat.y],
    offset: [offset.x, offset.y],
    center: [center.x, center.y],
    rotation,
    wrap: [texture.wrapS, texture.wrapT],
    ...{ format, internalFormat, type, normalized, colorSpace, minFilter, magFilter, anisotropy, flipY, generateMipmaps, mipmapsAutoUpdate },
    premultiplyAlpha,
    unpackAlignment,
    ...remembered(userData),
  };
  if ("isDepthTexture" in texture) json.compareFunction = (texture as unknown as DepthTexture).compareFunction;
  // Three.js reads those as flat pictures, and has no word for the third direction.
  if ("isData3DTexture" in texture || "isDataArrayTexture" in texture) {
    json.kind = "isData3DTexture" in texture ? "Data3DTexture" : "DataArrayTexture";
    json.wrap.push(wrapR);
  }
  if (isAlone(meta)) return { metadata: about("Texture"), ...json };
  meta.textures[uuid] = json;
  return json;
}
