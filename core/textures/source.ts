import { generateUUID } from "../math/mathutils.ts";
import type { Vector3 } from "../math/vector3.ts";
import { isAlone, type Meta, type Plain } from "../stock.ts";
import { writePicture } from "./json.ts";
import type { TextureImage } from "./texture.ts";

let count = 0;

/** A picture by itself, for handing it from one texture to another. Textures that show the same picture have the same one of these. */
export class TextureSource<TData = TextureImage> {
  readonly isTextureSource = true;
  readonly id = count++;
  uuid = generateUUID();
  /** To show another picture, change the `image` of the texture, not this. */
  data: TData;
  /** Only kept, like the next one: a picture is sent when the `needsUpdate` of its texture says so. */
  dataReady = true;
  version = 0;

  constructor(data: TData = null as TData) {
    this.data = data;
  }

  set needsUpdate(yes: boolean) {
    if (yes) this.version++;
  }

  /** Writes how wide, high and deep it is into a vector. All three are 0 as long as nobody knows. */
  getSize(target: Vector3): Vector3 {
    const { videoWidth, videoHeight, displayWidth, displayHeight, width, height, depth } = (this.data ?? {}) as Plain;
    return target.set(videoWidth ?? displayWidth ?? width ?? 0, videoHeight ?? displayHeight ?? height ?? 0, depth ?? 0);
  }

  toJSON(meta?: Meta): Plain {
    if (!isAlone(meta) && meta.images[this.uuid]) return meta.images[this.uuid]!;
    const data = this.data as TextureImage;
    const json = { uuid: this.uuid, url: data ? (Array.isArray(data) ? data.map((side) => writePicture(side)) : writePicture(data)) : "" };
    if (!isAlone(meta)) meta.images[this.uuid] = json;
    return json;
  }
}

/** The name that it had before. */
export class Source<TData = TextureImage> extends TextureSource<TData> {
  readonly isSource = true;
}

const known = new WeakMap<object, TextureSource>();

/** The source of a texture: that of its picture, or one of its own as long as it has none. */
export function sourceOf(texture: { image: TextureImage }): TextureSource {
  const { image } = texture;
  const holder = image && typeof image === "object" ? image : texture;
  let source = known.get(holder);
  if (!source || (holder === texture && source.data)) known.set(holder, (source = new TextureSource(image)));
  return source;
}
/** The texture shows what is in the source from now on, and has no other source. */
export function follow(texture: { image: TextureImage }, source: TextureSource): void {
  const image = (texture.image = source.data);
  known.set(image && typeof image === "object" ? image : texture, source);
}
