// Unpacks the coding of meshoptimizer, as the glTF extensions EXT_meshopt_compression and KHR_meshopt_compression write
// it down (https://github.com/KhronosGroup/glTF/tree/main/extensions/2.0/Vendor/EXT_meshopt_compression).
// Points that follow each other are alike, so only differences are kept: first every first byte, then every second one.
// Triangles that follow each other share edges and corners, so most of them say no more than which edge they are on.

/** How bytes and shapes are unpacked. The decoder that comes with meshoptimizer fits here too. */
export interface MeshoptCoding {
  ready: Promise<void>;
  supported: boolean;
  /** Points: `count` of them, `size` bytes each. */
  decodeVertexBuffer(target: Uint8Array, count: number, size: number, source: Uint8Array, filter?: string): void;
  /** Triangles: `count` corners, 2 or 4 bytes each. */
  decodeIndexBuffer(target: Uint8Array, count: number, size: number, source: Uint8Array): void;
  /** Any list of whole numbers that are near each other. */
  decodeIndexSequence(target: Uint8Array, count: number, size: number, source: Uint8Array): void;
  /** One of the three by the name that glTF has for it. */
  decodeGltfBuffer(target: Uint8Array, count: number, size: number, source: Uint8Array, mode: string, filter?: string): void;
}

const broken = (what: string) => new Error(`Packed ${what} cannot be read: the data is damaged or of a kind that is not known.`);

/** Small negative numbers are stored as small odd ones. */
const signed = (n: number) => (n >>> 1) ^ -(n & 1);

/**
 * Sixteen numbers of `bits` bits each. The greatest number of that width means that the real one follows behind the
 * group, as a whole byte. Returns where the next group starts.
 */
function readGroup(from: Uint8Array, at: number, bits: number, to: Uint8Array, put: number): number {
  if (bits === 0) {
    to.fill(0, put, put + 16);
    return at;
  }
  if (bits === 8) {
    for (let i = 0; i < 16; i++) to[put + i] = from[at + i]!;
    return at + 16;
  }
  const most = (1 << bits) - 1;
  let behind = at + bits * 2;
  for (let i = 0; i < 16; i++) {
    const bit = (i * bits) & 7;
    // Single bits are laid from the low end of a byte, wider numbers from the high end.
    const n = (from[at + ((i * bits) >> 3)]! >> (bits === 1 ? bit : 8 - bits - bit)) & most;
    to[put + i] = n === most ? from[behind++]! : n;
  }
  return behind;
}

/** What the two bits in front of a group say about its width: in version 0, and in the two manners of version 1. */
const WIDTHS = [
  [0, 1, 2, 4],
  [1, 2, 4, 8],
  [0, 2, 4, 8],
] as const;
/** Two more manners of version 1: every difference is 0, or all of them are written out. */
const NOTHING = 2;
const PLAIN = 3;

function decodeVertexBuffer(target: Uint8Array, count: number, size: number, source: Uint8Array, filter = "NONE"): void {
  const version = source[0]! - 0xa0;
  if (version !== 0 && version !== 1) throw broken("points");
  const quads = size / 4;
  // At the very end stand the point before the first one and, in version 1, how each four bytes were compared.
  const tail = size + (version ? quads : 0);
  const kinds = source.length - quads;
  const last = source.slice(source.length - tail, source.length - tail + size);
  const planes = new Uint8Array(4 * 256);
  const block = Math.min(256, (8192 / size) & ~15);
  let at = 1;
  for (let first = 0; first < count; first += block) {
    const n = Math.min(block, count - first);
    const manners = at;
    if (version) at += quads;
    for (let q = 0; q < quads; q++) {
      for (let j = 0; j < 4; j++) {
        const manner = version ? (source[manners + q]! >> (j * 2)) & 3 : 0;
        const plane = j << 8;
        if (manner === NOTHING) planes.fill(0, plane, plane + n);
        else if (manner === PLAIN) {
          for (let i = 0; i < n; i++) planes[plane + i] = source[at + i]!;
          at += n;
        } else {
          const widths = WIDTHS[version ? manner : 2]!;
          const heads = at;
          at += (n + 63) >> 6;
          for (let g = 0; g << 4 < n; g++) at = readGroup(source, at, widths[(source[heads + (g >> 2)]! >> ((g & 3) * 2)) & 3]!, planes, plane + (g << 4));
        }
      }
      const kind = version ? source[kinds + q]! : 0;
      if ((kind & 3) === 3) throw broken("points");
      addUp(target, first * size + q * 4, n, size, planes, last, q * 4, 1 << (kind & 3), kind >> 4);
    }
  }
  if (at !== source.length - Math.max(tail, version ? 24 : 32)) throw broken("points");
  if (filter !== "NONE") {
    const undo = FILTERS[filter];
    if (!undo) throw new Error(`Points packed with the filter "${filter}" cannot be read.`);
    undo(target, count, size);
  }
}

/**
 * From differences back to values, for four neighbouring bytes of `n` points. They are four numbers, or two of 16 bits,
 * or one of 32 bits, which was compared bit by bit (as fractions are) and turned round by `turn` bits.
 */
function addUp(target: Uint8Array, put: number, n: number, size: number, planes: Uint8Array, last: Uint8Array, k: number, wide: number, turn: number): void {
  for (let j = 0; j < 4; j += wide) {
    let value = 0;
    for (let b = 0; b < wide; b++) value |= last[k + j + b]! << (b * 8);
    for (let i = 0, to = put + j; i < n; i++, to += size) {
      let d = planes[(j << 8) + i]!;
      for (let b = 1; b < wide; b++) d |= planes[((j + b) << 8) + i]! << (b * 8);
      value = wide === 4 ? value ^ ((d >>> turn) | (d << (32 - turn))) : value + signed(d);
      target[to] = value;
      for (let b = 1; b < wide; b++) target[to + b] = value >> (b * 8);
    }
    for (let b = 0; b < wide; b++) last[k + j + b] = value >> (b * 8);
  }
}

const { fround, sqrt, abs } = Math;
/** Added to a 32-bit fraction, this pushes everything behind the point out of it: halves go to the even side. */
const SNAP = 3 << 22;
const whole = (x: number) => fround(fround(x) + SNAP) - SNAP;

/**
 * What the points went through before they were packed, undone. It is worked out in 32-bit fractions, step by step as the
 * decoder of meshoptimizer does it, so that the same bytes come out.
 */
const FILTERS: Record<string, (target: Uint8Array, count: number, size: number) => void> = {
  /** Directions folded onto the eight sides of an octahedron: x, y, the number that stands for 1, and one that is left alone. */
  OCTAHEDRAL(target, count, size) {
    const n = size === 4 ? new Int8Array(target.buffer, target.byteOffset, count * 4) : new Int16Array(target.buffer, target.byteOffset, count * 4);
    const most = size === 4 ? 127 : 32767;
    for (let i = 0; i < n.length; i += 4) {
      let x = n[i]!;
      let y = n[i + 1]!;
      const z = n[i + 2]! - abs(x) - abs(y);
      const under = z < 0 ? z : 0;
      x += x < 0 ? -under : under;
      y += y < 0 ? -under : under;
      const scale = fround(most / fround(sqrt(fround(fround(x * x) + fround(fround(y * y) + fround(z * z))))));
      n[i] = whole(x * scale);
      n[i + 1] = whole(y * scale);
      n[i + 2] = whole(z * scale);
    }
  },
  /** Turns, of which the greatest of the four numbers was left out. The last one says which, and what stands for 1. */
  QUATERNION(target, count) {
    const n = new Int16Array(target.buffer, target.byteOffset, count * 4);
    const half = fround(32767 / fround(sqrt(2)));
    for (let i = 0; i < n.length; i += 4) {
      const x = n[i]!;
      const y = n[i + 1]!;
      const z = n[i + 2]!;
      const last = n[i + 3]!;
      const one = last | 3;
      const scale = fround(half / one);
      const rest = fround(fround(2 * one * one) - fround(fround(x * x) + fround(fround(y * y) + fround(z * z))));
      n[i + ((last + 1) & 3)] = whole(x * scale);
      n[i + ((last + 2) & 3)] = whole(y * scale);
      n[i + ((last + 3) & 3)] = whole(z * scale);
      n[i + (last & 3)] = whole(fround(sqrt(rest > 0 ? rest : 0)) * scale);
    }
  },
  /** Fractions as a whole number of 24 bits times a power of two of 8 bits. */
  EXPONENTIAL(target, count, size) {
    const bits = new Int32Array(target.buffer, target.byteOffset, (count * size) / 4);
    const numbers = new Float32Array(bits.buffer, bits.byteOffset, bits.length);
    for (let i = 0; i < bits.length; i++) {
      const v = bits[i]!;
      bits[i] = ((v >> 24) + 127) << 23;
      numbers[i]! *= (v << 8) >> 8;
    }
  },
  /** Colours as brightness and two differences. The highest bit of the fourth number says how many bits were kept. */
  COLOR(target, count, size) {
    const [n, s] =
      size === 4
        ? [new Uint8Array(target.buffer, target.byteOffset, count * 4), new Int8Array(target.buffer, target.byteOffset, count * 4)]
        : [new Uint16Array(target.buffer, target.byteOffset, count * 4), new Int16Array(target.buffer, target.byteOffset, count * 4)];
    for (let i = 0; i < n.length; i += 4) {
      const y = n[i]!;
      const orange = s[i + 1]!;
      const green = s[i + 2]!;
      const a = n[i + 3]!;
      const one = (2 << (31 - Math.clz32(a))) - 1;
      const scale = fround((size === 4 ? 255 : 65535) / one);
      n[i] = whole((y + orange - green) * scale);
      n[i + 1] = whole((y + green) * scale);
      n[i + 2] = whole((y - orange - green) * scale);
      n[i + 3] = whole((((a << 1) & one) | (a & 1)) * scale);
    }
  },
};

/** Whole numbers written with seven bits to a byte, the low ones first; the eighth bit says that more follow. */
class Numbers {
  constructor(
    private readonly from: Uint8Array,
    public at: number,
  ) {}
  byte(): number {
    return this.from[this.at++]!;
  }
  next(): number {
    let n = 0;
    for (let shift = 0; shift < 35; shift += 7) {
      const b = this.byte();
      n |= (b & 127) << shift;
      if (!(b & 128)) break;
    }
    return n;
  }
}

/** Puts whole numbers of 2 or 4 bytes one after the other, wherever in memory the target lies. */
const writer = (target: Uint8Array, size: number) => {
  let at = 0;
  return (n: number) => {
    target[at++] = n;
    target[at++] = n >> 8;
    if (size === 4) {
      target[at++] = n >> 16;
      target[at++] = n >> 24;
    }
  };
};

function decodeIndexBuffer(target: Uint8Array, count: number, size: number, source: Uint8Array): void {
  const version = source[0]! - 0xe0;
  if (version !== 0 && version !== 1) throw broken("triangles");
  const write = writer(target, size);
  // The last sixteen edges and corners, round and round: `edge` and `corner` count what has been put there.
  const edges = new Int32Array(32).fill(-1);
  const corners = new Int32Array(16).fill(-1);
  let edge = 0;
  let corner = 0;
  const side = (a: number, b: number) => {
    edges[edge * 2] = a;
    edges[edge * 2 + 1] = b;
    edge = (edge + 1) & 15;
  };
  const keep = (n: number) => {
    corners[corner] = n;
    corner = (corner + 1) & 15;
    return n;
  };
  const recent = (back: number) => corners[(corner - back) & 15]!;

  const table = source.length - 16;
  const data = new Numbers(source, 1 + count / 3);
  // The lowest corner that has not been used yet, and the last one that was written out as a difference.
  let fresh = 0;
  let last = 0;
  const far = () => (last = (last + signed(data.next())) | 0);

  for (let i = 0; i < count / 3; i++) {
    const code = source[1 + i]!;
    const how = code & 15;
    let a: number, b: number, c: number;
    if (code < 0xf0) {
      // On an edge that is known: only the third corner is told.
      const e = ((edge - 1 - (code >> 4)) & 15) * 2;
      a = edges[e]!;
      b = edges[e + 1]!;
      if (how === 0) c = keep(fresh++);
      else if (how < (version ? 13 : 15)) c = recent(how + 1);
      else c = keep(how === 15 ? far() : (last += how === 13 ? -1 : 1));
    } else {
      // Three corners, each of them fresh, recent or written out. Common combinations stand in a table at the end.
      const free = how >= 14;
      const pair = free ? data.byte() : source[table + how]!;
      if (free && pair === 0) fresh = 0;
      const second = pair >> 4;
      const third = pair & 15;
      a = how === 15 ? 0 : fresh++;
      b = second === 0 ? fresh++ : recent(second);
      c = third === 0 ? fresh++ : recent(third);
      if (how === 15) a = far();
      if (free && second === 15) b = far();
      if (free && third === 15) c = far();
      keep(a);
      if (second === 0 || (free && second === 15)) keep(b);
      if (third === 0 || (free && third === 15)) keep(c);
      side(b, a);
    }
    side(c, b);
    side(a, c);
    write(a);
    write(b);
    write(c);
  }
  if (data.at !== table) throw broken("triangles");
}

function decodeIndexSequence(target: Uint8Array, count: number, size: number, source: Uint8Array): void {
  if (source[0] !== 0xd0 && source[0] !== 0xd1) throw broken("lists");
  const write = writer(target, size);
  const data = new Numbers(source, 1);
  // Each number is told as its difference from one of two that came before.
  const last = [0, 0] as [number, number];
  for (let i = 0; i < count; i++) {
    const n = data.next();
    const which = (n & 1) as 0 | 1;
    write((last[which] = (last[which] + signed(n >>> 1)) | 0));
  }
  if (data.at !== source.length - 4) throw broken("lists");
}

/** The decoder that comes with the engine. It needs no preparation: `ready` is there because others do. */
export const MeshoptDecoder: MeshoptCoding = {
  ready: Promise.resolve(),
  supported: true,
  decodeVertexBuffer,
  decodeIndexBuffer,
  decodeIndexSequence,
  decodeGltfBuffer(target, count, size, source, mode, filter) {
    if (mode === "ATTRIBUTES") decodeVertexBuffer(target, count, size, source, filter);
    else if (mode === "TRIANGLES") decodeIndexBuffer(target, count, size, source);
    else if (mode === "INDICES") decodeIndexSequence(target, count, size, source);
    else throw new Error(`Data packed as "${mode}" cannot be read.`);
  },
};
