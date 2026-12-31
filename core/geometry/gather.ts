import { BufferAttribute, InterleavedBufferAttribute, type TypedArray } from "./attribute.ts";

/** The items at the places in `order`, one after the other, in an attribute of their own. */
export function gather(from: BufferAttribute | InterleavedBufferAttribute, order: ArrayLike<number>): BufferAttribute {
  const { array, itemSize } = from;
  const interleaved = from instanceof InterleavedBufferAttribute;
  const stride = interleaved ? from.data.stride : itemSize;
  const offset = interleaved ? from.offset : 0;
  const out = new (array.constructor as new (length: number) => TypedArray)(order.length * itemSize);
  for (let i = 0, k = 0; i < order.length; i++) {
    const at = order[i]! * stride + offset;
    for (let j = 0; j < itemSize; j++) out[k++] = array[at + j]!;
  }
  const attribute = new BufferAttribute(out, itemSize, from.normalized);
  attribute.name = from.name;
  if (!interleaved) attribute.gpuType = from.gpuType;
  return attribute;
}
