import * as kinds from "../materials/kinds.ts";
import { Material } from "../materials/material.ts";
import { RawShaderMaterial, ShaderMaterial } from "../materials/shader.ts";
import type { Plain } from "../stock.ts";
import { warnOnce } from "../tell.ts";
import type { Texture } from "../textures/texture.ts";
import { Loader, type OnErrorCallback, type OnProgressCallback } from "./loader.ts";
import { readJSON } from "./readjson.ts";

type MaterialClass = new () => Material;
const known: Record<string, unknown> = { ...kinds, Material, RawShaderMaterial, ShaderMaterial };

/** Reads materials. Their pictures are handed over with `setTextures`, by their uuids. */
export class MaterialLoader extends Loader<Material> {
  textures: Record<string, Texture> = {};

  /** Has files name a class of your own, too. */
  static registerMaterial(type: string, materialClass: MaterialClass): void {
    known[type] = materialClass;
  }
  static createMaterialFromType(type: string): Material {
    const Kind = known[type] as MaterialClass | undefined;
    if (!Kind) warnOnce(`nobody knows a material called "${type}", so there is a plain one in its place. MaterialLoader.registerMaterial makes it known.`);
    return new (Kind ?? Material)();
  }
  createMaterialFromType(type: string): Material {
    return MaterialLoader.createMaterialFromType(type);
  }

  setTextures(textures: Record<string, Texture>): this {
    this.textures = textures;
    return this;
  }

  load(url: string, onLoad?: (material: Material) => void, onProgress?: OnProgressCallback, onError?: OnErrorCallback): void {
    readJSON(this, url, (json: Plain) => this.parse(json), onLoad, onProgress, onError);
  }
  parse(json: Plain): Material {
    return this.createMaterialFromType(json.type).fromJSON(json, this.textures);
  }
}
