import { BufferAttribute } from "../geometry/attribute.ts";
import { BufferGeometry } from "../geometry/geometry.ts";
import type { Material } from "../materials/material.ts";
import { Box3 } from "../math/box3.ts";
import { Matrix4 } from "../math/matrix4.ts";
import { Sphere } from "../math/sphere.ts";
import { BatchedMesh } from "../objects/batchedmesh.ts";
import { SEEN, THERE } from "../objects/batchhall.ts";
import type { BatchedGeometryRange } from "../objects/batchshapes.ts";
import type { Plain } from "../stock.ts";
import type { Texture } from "../textures/texture.ts";

/** One shape out of the long arrays in which a file has all of them. */
function cut(whole: BufferGeometry, { vertexStart, vertexCount, indexStart, indexCount }: BatchedGeometryRange): BufferGeometry {
  const geometry = new BufferGeometry();
  for (const [name, { array, itemSize, normalized }] of Object.entries(whole.attributes))
    geometry.setAttribute(name, new BufferAttribute(array.slice(vertexStart * itemSize, (vertexStart + vertexCount) * itemSize), itemSize, normalized));
  if (whole.index)
    geometry.setIndex(
      new BufferAttribute(
        whole.index.array.slice(indexStart, indexStart + indexCount).map((i) => i - vertexStart),
        1,
      ),
    );
  return geometry;
}

/** A `BatchedMesh` as it was written into a file, here or by three.js. */
export function batchFrom(json: Plain, whole: BufferGeometry | undefined, material: Material | undefined, textures: Record<string, Texture>): BatchedMesh {
  const made = new BatchedMesh(json.maxInstanceCount, json.maxVertexCount, json.maxIndexCount, material);
  const { _shapes: shapes } = made;
  for (const { boundingBox, boundingSphere, active, ...range } of json.geometryInfo) {
    const geometry = whole ? cut(whole, range) : new BufferGeometry();
    if (boundingBox) geometry.boundingBox = new Box3().fromJSON(boundingBox);
    if (boundingSphere) geometry.boundingSphere = new Sphere().fromJSON(boundingSphere);
    shapes.list.push({ range, geometry, active });
    shapes.first ??= geometry;
  }
  shapes.nextVertex = json.nextVertexStart;
  shapes.nextIndex = Math.max(json.nextIndexStart, 0);
  const numbers = (name: string): ArrayLike<number> | null => textures[json[name]?.uuid]?.image?.data ?? null;
  const matrices = numbers("matricesTexture");
  const colours = numbers("colorsTexture");
  json.instanceInfo.forEach(({ visible, active, geometryIndex }: Plain, i: number) => {
    const matrix = matrices ? new Matrix4().fromArray(matrices, i * 16) : new Matrix4();
    made._welcome(geometryIndex, (active ? THERE : 0) | (visible ? SEEN : 0), matrix, colours, i * 4);
  });
  made._free = [...json.availableInstanceIds];
  made.perObjectFrustumCulled = json.perObjectFrustumCulled;
  made.sortObjects = json.sortObjects;
  if (json.boundingBox) made.boundingBox = new Box3().fromJSON(json.boundingBox);
  if (json.boundingSphere) made.boundingSphere = new Sphere().fromJSON(json.boundingSphere);
  return made;
}
