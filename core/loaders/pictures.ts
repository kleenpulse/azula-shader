import type { DataImage } from "../textures/kinds.ts";
import { CubeTexture, Data3DTexture, DataArrayTexture, DataTexture } from "../textures/kinds.ts";
import type { Plain } from "../stock.ts";
import { TextureSource } from "../textures/source.ts";
import { Texture, type TextureImage } from "../textures/texture.ts";
import * as constants from "../constants.ts";
import { warn } from "../tell.ts";
import { arrayFrom, remember } from "./geometry.ts";

/** How a picture is fetched that a file only has the address of. */
export type Fetcher = (address: string) => TextureImage;

/** The pictures of a file by their uuids: those that are written as numbers right away, and those with an address as `find` gets them. */
export function sourcesFrom(images: Plain[] = [], find: Fetcher): Record<string, TextureSource> {
  const picture = (from: string | Plain): TextureImage => {
    if (typeof from === "string") return from ? find(from) : null;
    if (!from?.data) return null;
    const { data, type, width, height, depth } = from;
    return { data: arrayFrom(type, data), width, height, ...(depth !== undefined && { depth }) };
  };
  return Object.fromEntries(
    images.map(({ uuid, url }) => {
      const source = new TextureSource(Array.isArray(url) ? url.map(picture).filter(Boolean) : picture(url));
      source.uuid = uuid;
      return [uuid, source];
    }),
  );
}

/** Older files have the name of a constant in the place of its number. */
const numberOf = (value: number | string): number => (typeof value === "number" ? value : (constants as unknown as Record<string, number>)[value]!);

const VECTORS = ["offset", "repeat", "center"];
const NUMBERS = ["mapping", "minFilter", "magFilter"];
// prettier-ignore
const PLAIN = [
  "channel", "rotation", "format", "internalFormat", "type", "normalized", "colorSpace", "anisotropy", "flipY", "generateMipmaps", "mipmapsAutoUpdate",
  "premultiplyAlpha", "unpackAlignment", "compareFunction",
];

function blank(kind: string | undefined, image: TextureImage): Texture {
  if (Array.isArray(image)) return new CubeTexture();
  if (kind === "Data3DTexture") return new Data3DTexture() as unknown as Texture;
  if (kind === "DataArrayTexture") return new DataArrayTexture() as unknown as Texture;
  return image?.data ? (new DataTexture() as unknown as Texture) : new Texture();
}

export function texturesFrom(textures: Plain[] = [], sources: Record<string, TextureSource>): Record<string, Texture> {
  return Object.fromEntries(textures.map((json) => [json.uuid, textureFrom(json, sources)]));
}

function textureFrom(json: Plain, sources: Record<string, TextureSource>): Texture {
  const source = sources[json.image];
  if (!source) warn(`the picture ${json.image} of a texture is not in the file.`);
  const image = source?.data as DataImage | unknown[] | null | undefined;
  const texture = blank(json.kind, image);
  const mine = texture as unknown as Plain;
  if (source) texture.source = source;
  for (const name of VECTORS) if (json[name]) mine[name].fromArray(json[name]);
  for (const name of NUMBERS) if (json[name] !== undefined) mine[name] = numberOf(json[name]);
  for (const name of PLAIN) if (json[name] !== undefined) mine[name] = json[name];
  if (json.wrap) {
    const [s, t, r] = json.wrap.map(numberOf);
    Object.assign(texture, { wrapS: s, wrapT: t }, r !== undefined && { wrapR: r });
  }
  // A sky of fewer than six sides has lost some of them.
  if (Array.isArray(image) ? image.length === 6 : image) texture.needsUpdate = true;
  return remember(texture, json);
}
