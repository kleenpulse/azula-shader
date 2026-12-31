import type { IUniform } from "./materials/material.ts";
import { cloneUniforms } from "./materials/shader.ts";
export { UniformsGroup } from "./uniformsgroup.ts";

type Uniforms = Record<string, IUniform>;

/** A value that a shader reads. A plain `{ value }` does the same, only without `clone`. */
export class Uniform<T = unknown> {
  value: T;

  constructor(value: T) {
    this.value = value;
  }

  /** A vector, a colour or a matrix is copied. A texture is shared. */
  clone(): Uniform<T> {
    return new Uniform(cloneUniforms({ own: this }).own!.value as T);
  }
}

/**
 * Several lists of values as one, and none of them shared with the lists. Of two with one name, the later one counts. A list that is not
 * there is passed over.
 */
export function mergeUniforms(lists: readonly (Uniforms | undefined)[]): Uniforms {
  return Object.assign({}, ...lists.map((list) => cloneUniforms(list ?? {}))) as Uniforms;
}

export const UniformsUtils = { clone: cloneUniforms, merge: mergeUniforms };
