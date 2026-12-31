import { Float32BufferAttribute } from "./attribute.ts";
import type { BufferGeometry } from "./geometry.ts";

/** The type of `parameters`, for the many that are only numbers. */
export type Sizes<Name extends string> = { readonly [name in Name]: number };

/** Hands the finished lists to a geometry. */
export function fill(geometry: BufferGeometry, index: number[], positions: number[], normals: number[], uvs: number[]): void {
  geometry
    .setIndex(index)
    .setAttribute("position", new Float32BufferAttribute(positions, 3))
    .setAttribute("normal", new Float32BufferAttribute(normals, 3))
    .setAttribute("uv", new Float32BufferAttribute(uvs, 2));
}

/** Adds two triangles for every field of a grid whose points lie in rows of `columns + 1`. `first` is the number of its first point. */
export function fields(rows: number, columns: number, first = 0, index: number[] = []): number[] {
  for (let row = 0; row < rows; row++)
    for (let column = 0; column < columns; column++) {
      const a = first + row * (columns + 1) + column;
      const b = a + columns + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  return index;
}
