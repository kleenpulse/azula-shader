import {
  ClampToEdgeWrapping,
  DoubleSide,
  FrontSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  LinearMipmapNearestFilter,
  MirroredRepeatWrapping,
  NearestFilter,
  NearestMipmapLinearFilter,
  NearestMipmapNearestFilter,
  NoColorSpace,
  RepeatWrapping,
  SRGBColorSpace,
  type ColorSpace,
  type MinificationTextureFilter,
  type Wrapping,
} from "../constants.ts";
import {
  LineBasicMaterial,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PointsMaterial,
  type MeshBasicMaterialParameters,
  type MeshStandardMaterialParameters,
} from "../materials/kinds.ts";
import type { Material } from "../materials/material.ts";
import { Color } from "../math/color.ts";
import { Vector2 } from "../math/vector2.ts";
import { NAME } from "../name.ts";
import { Texture } from "../textures/texture.ts";
import { once, type Data, type Outside } from "./gltfdata.ts";
import { readExtras } from "./gltfextras.ts";
import { note, pick, type Json, type MapJson, type MaterialJson, type TextureJson } from "./gltfjson.ts";
import { readKTX2 } from "./gltfpacked.ts";

const FILTERS: Record<number, MinificationTextureFilter> = {
  9728: NearestFilter,
  9729: LinearFilter,
  9984: NearestMipmapNearestFilter,
  9985: LinearMipmapNearestFilter,
  9986: NearestMipmapLinearFilter,
  9987: LinearMipmapLinearFilter,
};
const WRAPS: Record<number, Wrapping> = { 10497: RepeatWrapping, 33071: ClampToEdgeWrapping, 33648: MirroredRepeatWrapping };

/** What a material has to know about the thing it is for. */
export interface MaterialUse {
  drawnAs: "points" | "lines" | "surface";
  /** The names of its attributes in the file. */
  attributes: Record<string, number>;
}

/** Makes the materials of a file, and the textures in them. Without a number it is the plain one that glTF asks for. */
export function createMaterials(
  json: Json,
  data: Data,
  outside: Outside,
  skipped: Set<string>,
): (index: number | undefined, use: MaterialUse) => Promise<Material> {
  /** The unpacked picture and its kind, or null: a thing without its picture is still better than nothing at all. */
  const picture = once(async (index: number, packed: boolean) => {
    const { uri, bufferView, mimeType } = pick(json.images, index, "image");
    try {
      if (packed) {
        const image = await readKTX2(outside.ktx2!, bufferView === undefined ? outside.address(uri!) : await data.view(bufferView));
        return { image, mimeType: mimeType ?? "image/ktx2" };
      }
      const file = bufferView === undefined ? await outside.picture(uri!) : new Blob([await data.view(bufferView)], { type: mimeType });
      if (!(file instanceof Blob)) return { image: file, mimeType };
      return { image: await createImageBitmap(file, { premultiplyAlpha: "none", colorSpaceConversion: "none" }), mimeType: mimeType ?? file.type };
    } catch (error) {
      console.error(`${NAME}: a glTF file is shown without its picture ${uri?.slice(0, 80) ?? index}.`, error);
      return null;
    }
  });

  /** Which picture a texture shows, and whether it is one in a KTX2 file. The same may be there in several forms. */
  const sourceOf = ({ source, extensions = {} }: TextureJson): { source: number | undefined; packed: boolean } => {
    const { KHR_texture_basisu: basis, EXT_texture_webp: webp, EXT_texture_avif: avif } = extensions;
    if (basis && outside.ktx2) return { source: basis.source, packed: true };
    const plain = (webp ?? avif)?.source ?? source;
    if (basis && plain === undefined) skipped.add("KHR_texture_basisu");
    return { source: plain, packed: false };
  };

  const texture = once(
    async (index: number, colorSpace: ColorSpace): Promise<Texture | null> => {
      const def = pick(json.textures, index, "texture");
      const { source, packed } = sourceOf(def);
      const found = source === undefined ? null : await picture(source, packed);
      if (!found) return null;
      const { name = "", uri = "", extras } = json.images![source!]!;
      const { magFilter, minFilter, wrapS, wrapT } = json.samplers?.[def.sampler ?? -1] ?? {};
      const made: Texture = "isTexture" in found.image ? found.image.clone() : new Texture(found.image);
      made.wrapS = WRAPS[wrapS ?? 0] ?? RepeatWrapping;
      made.wrapT = WRAPS[wrapT ?? 0] ?? RepeatWrapping;
      made.magFilter = magFilter === 9728 ? NearestFilter : LinearFilter;
      made.minFilter = FILTERS[minFilter ?? 0] ?? LinearMipmapLinearFilter;
      made.name = def.name || name || (uri.startsWith("data:") ? "" : uri);
      made.colorSpace = colorSpace;
      made.generateMipmaps = made.minFilter !== NearestFilter && made.minFilter !== LinearFilter && !("isCompressedTexture" in made);
      // In glTF the texture coordinates begin at the top of a picture.
      made.flipY = false;
      made.needsUpdate = true;
      note(made, { extras });
      made.userData.mimeType = found.mimeType;
      return made;
    },
    (index, colorSpace) => {
      const def = pick(json.textures, index, "texture");
      const { uri, bufferView } = json.images?.[sourceOf(def).source ?? -1] ?? {};
      return [uri ?? bufferView, def.sampler, colorSpace].join();
    },
  );

  /** A texture as one material reads it: with a set of coordinates of its own, or with these moved, turned and scaled. */
  const map = async (def: MapJson | undefined, colorSpace: ColorSpace = NoColorSpace): Promise<Texture | null> => {
    const shared = def ? await texture(def.index, colorSpace) : null;
    if (!def || !shared) return null;
    const { offset, rotation, scale, texCoord = def.texCoord ?? 0 } = def.extensions?.KHR_texture_transform ?? {};
    if (!texCoord && !offset && rotation === undefined && !scale) return shared;
    const own = shared.clone();
    own.channel = texCoord;
    if (offset) own.offset.fromArray(offset);
    if (scale) own.repeat.fromArray(scale);
    if (rotation !== undefined) {
      own.rotation = rotation;
      // glTF scales first and then turns, which a texture does the other way round. So it gets the finished matrix.
      const c = Math.cos(rotation);
      const s = Math.sin(rotation);
      own.matrix.set(own.repeat.x * c, own.repeat.y * s, own.offset.x, -own.repeat.x * s, own.repeat.y * c, own.offset.y, 0, 0, 1);
      own.matrixAutoUpdate = false;
    }
    return own;
  };

  /** Everything a material says, with its textures. */
  const read = once(async (index: number | undefined) => {
    const def: MaterialJson = index === undefined ? {} : pick(json.materials, index, "material");
    const { alphaMode, extensions = {}, pbrMetallicRoughness: pbr = {} } = def;
    const lit = !extensions.KHR_materials_unlit;
    const { normalTexture, occlusionTexture, emissiveTexture }: MaterialJson = lit ? def : {};
    const [color, metal, normal, occlusion, emission, extras] = await Promise.all([
      map(pbr.baseColorTexture, SRGBColorSpace),
      map(lit ? pbr.metallicRoughnessTexture : undefined),
      map(normalTexture),
      map(occlusionTexture),
      map(emissiveTexture, SRGBColorSpace),
      lit ? readExtras(def, map, skipped) : null,
    ]);

    const [r, g, b, opacity] = pbr.baseColorFactor ?? [1, 1, 1, 1];
    const plain: MeshBasicMaterialParameters = {
      name: def.name,
      color: new Color(r, g, b),
      map: color,
      opacity,
      side: def.doubleSided ? DoubleSide : FrontSide,
      transparent: alphaMode === "BLEND",
      // Something to be seen through would hide what is drawn behind it later.
      depthWrite: alphaMode !== "BLEND",
      alphaTest: alphaMode === "MASK" ? (def.alphaCutoff ?? 0.5) : 0,
    };
    const standard: MeshStandardMaterialParameters = {
      metalness: pbr.metallicFactor ?? 1,
      roughness: pbr.roughnessFactor ?? 1,
      metalnessMap: metal,
      roughnessMap: metal,
      normalMap: normal,
      aoMap: occlusion,
      aoMapIntensity: occlusionTexture?.strength,
      emissive: new Color(...(def.emissiveFactor ?? [0, 0, 0])),
      emissiveMap: emission,
      emissiveIntensity: extensions.KHR_materials_emissive_strength?.emissiveStrength as number | undefined,
    };
    const coat = extensions.KHR_materials_clearcoat?.clearcoatNormalTexture as { scale?: number } | undefined;
    return { def, lit, plain, standard, extras, scale: normalTexture?.scale ?? 1, coatScale: coat?.scale ?? 1 };
  });

  return once(
    async (index, { drawnAs, attributes }) => {
      const { def, lit, plain, standard, extras, scale, coatScale } = await read(index);
      const own = { ...plain, vertexColors: "COLOR_0" in attributes };
      // Without tangents in the file, the shader works them out from the texture coordinates, and in glTF these run downwards.
      const bumps = (deep: number) => new Vector2(deep, "TANGENT" in attributes ? deep : -deep);
      const all = { ...own, ...standard, normalScale: bumps(scale), flatShading: !("NORMAL" in attributes) };
      let made: Material;
      if (drawnAs === "points") made = new PointsMaterial({ ...own, sizeAttenuation: false });
      else if (drawnAs === "lines") made = new LineBasicMaterial(own);
      else if (!lit) made = new MeshBasicMaterial(own);
      else if (extras) made = new MeshPhysicalMaterial({ ...all, clearcoatNormalScale: bumps(coatScale), ...extras });
      else made = new MeshStandardMaterial(all);
      note(made, def);
      return made;
    },
    (index, { drawnAs, attributes }) => [index, drawnAs, "COLOR_0" in attributes, "TANGENT" in attributes, "NORMAL" in attributes].join(),
  );
}
