/**
 * Numbers that lie on the graphics card already, because some code of yours has put them there. It knows where they are and what they
 * mean. The renderer does not draw with it yet.
 */
export class GLBufferAttribute {
  readonly isGLBufferAttribute = true;
  name = "";
  buffer: WebGLBuffer;
  /** The type of the numbers as WebGL has it, `gl.FLOAT` for example, and how many bytes one takes. */
  type: number;
  elementSize: number;
  /** How many numbers there are to a point. */
  itemSize: number;
  /** How many points there are. */
  count: number;
  normalized: boolean;
  version = 0;

  constructor(buffer: WebGLBuffer, type: number, itemSize: number, elementSize: number, count: number, normalized = false) {
    this.buffer = buffer;
    this.type = type;
    this.itemSize = itemSize;
    this.elementSize = elementSize;
    this.count = count;
    this.normalized = normalized;
  }

  set needsUpdate(yes: boolean) {
    if (yes) this.version++;
  }

  setBuffer(buffer: WebGLBuffer): this {
    this.buffer = buffer;
    return this;
  }
  setType(type: number, elementSize: number): this {
    this.type = type;
    this.elementSize = elementSize;
    return this;
  }
  setItemSize(itemSize: number): this {
    this.itemSize = itemSize;
    return this;
  }
  setCount(count: number): this {
    this.count = count;
    return this;
  }
}
