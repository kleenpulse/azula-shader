import { FloatType, RedIntegerFormat, RGBAFormat, UnsignedIntType } from "../constants.ts";
import type { Plain, Stock } from "../stock.ts";
import { DataTexture } from "../textures/kinds.ts";
import type { BatchedMesh } from "./batchedmesh.ts";
import { SEEN } from "./batchhall.ts";
import { tints } from "./tints.ts";

/** What only a batch has, in the words of three.js. There the places and colours of all things are pictures, and the shapes stand in one long geometry. */
export function writeBatch(batch: BatchedMesh, json: Plain, stock: Stock): void {
  const { _shapes: shapes, _hall: hall, _members: members, _free: free, maxInstanceCount: most, boundingBox, boundingSphere } = batch;
  const side = Math.max(Math.ceil(Math.sqrt(most * 4) / 4) * 4, 4);
  const small = Math.ceil(Math.sqrt(most));
  const matrices = new Float32Array(side * side * 4);
  matrices.set(hall.matrices);
  Object.assign(json, {
    perObjectFrustumCulled: batch.perObjectFrustumCulled,
    sortObjects: batch.sortObjects,
    geometryInfo: shapes.list.map(({ range, active, geometry }) => ({
      ...range,
      active,
      boundingBox: geometry.boundingBox?.toJSON(),
      boundingSphere: geometry.boundingSphere?.toJSON(),
    })),
    instanceInfo: members.map((_, id) => ({ visible: (hall.facts[id]! & SEEN) !== 0, active: hall.isThere(id), geometryIndex: hall.shapes[id]! })),
    availableInstanceIds: free.slice().sort((a, b) => a - b),
    availableGeometryIds: shapes.list.flatMap(({ active }, id) => (active ? [] : [id])),
    nextIndexStart: shapes.nextIndex,
    nextVertexStart: shapes.nextVertex,
    geometryCount: shapes.list.length,
    maxInstanceCount: most,
    maxVertexCount: shapes.maxVertices,
    maxIndexCount: shapes.maxIndices,
    geometryInitialized: shapes.first !== null,
    matricesTexture: new DataTexture(matrices, side, side, RGBAFormat, FloatType).toJSON(stock),
    // Nobody reads what is in this one, but three.js wants to find it.
    indirectTexture: new DataTexture(new Uint32Array(small * small), small, small, RedIntegerFormat, UnsignedIntType).toJSON(stock),
  });
  if (batch._tinted) {
    const colours = new Float32Array(small * small * 4).fill(1);
    members.forEach((_, id) => colours.set(tints.numbers.subarray(hall.lines[id]! * 4, hall.lines[id]! * 4 + 4), id * 4));
    json.colorsTexture = new DataTexture(colours, small, small, RGBAFormat, FloatType).toJSON(stock);
  }
  if (boundingBox) json.boundingBox = boundingBox.toJSON();
  if (boundingSphere) json.boundingSphere = boundingSphere.toJSON();
}
