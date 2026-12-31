/** Kinds of films (`profile_idc`) that say more about their colours before they come to their size. */
const MORE = [100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134, 135];

/** What a decoder has to know about all pictures (`SPS`), as a row of zeros and ones. */
class Bits {
  all: number[] = [];
  at = 0;

  constructor(bytes: Uint8Array) {
    // A 3 after two zeros is only there so that nobody takes them for the beginning of something new.
    bytes.forEach((byte, i) => {
      if (!(byte === 3 && i > 1 && !bytes[i - 1] && !bytes[i - 2])) for (let bit = 7; bit >= 0; bit--) this.all.push((byte >> bit) & 1);
    });
  }
  take(many = 1): number {
    let n = 0;
    while (many--) n = n * 2 + this.all[this.at++]!;
    return n;
  }
  /** A number of any size: after as many zeros as it has digits behind its first one (Exp-Golomb). */
  number(): number {
    let digits = 0;
    while (this.all[this.at] === 0) (this.at++, digits++);
    return this.take(digits + 1) - 1;
  }
  signed(): number {
    const n = this.number();
    return n % 2 ? (n + 1) / 2 : -n / 2;
  }
  bytes(): number[] {
    // The last one says where it ends. After it there is nothing but zeros up to the next whole byte.
    const bits = this.all.slice(0, this.all.lastIndexOf(1) + 1);
    const out: number[] = [];
    for (let i = 0; i < bits.length; i += 8) {
      let byte = 0;
      for (let k = 0; k < 8; k++) byte = byte * 2 + (bits[i + k] ?? 0);
      if (byte <= 3 && out.length > 1 && !out.at(-1) && !out.at(-2)) out.push(3);
      out.push(byte);
    }
    return out;
  }
}
const written = (n: number): number[] => {
  const digits = [...(n + 1).toString(2)].map(Number);
  return [...Array<number>(digits.length - 1).fill(0), ...digits];
};

/**
 * Says in the head of a film (`avcC`) how much of every picture is not to be seen, at its right and at its lower edge, in points.
 *
 * H.264 packs pictures in blocks of 16 by 16 points, and 1,080 rows are not a whole number of blocks. An encoder that gets them fills up
 * the rest by itself, and some leave it empty: then a green line shines through at the edge. So the film gets whole blocks from us, and
 * what we have added is cut off by the player (ITU-T H.264, 7.3.2.1.1).
 */
export function crop(description: Uint8Array, right: number, bottom: number): Uint8Array<ArrayBuffer> {
  if (!right && !bottom) return description.slice();
  const long = description[6]! * 256 + description[7]!;
  const bits = new Bits(description.subarray(8, 8 + long));
  bits.take(8);
  const kind = bits.take(8);
  bits.take(16);
  bits.number();
  let colours = 1;
  if (MORE.includes(kind)) {
    colours = bits.number();
    if (colours === 3) bits.take();
    bits.number();
    bits.number();
    bits.take();
    if (bits.take())
      for (let i = 0; i < (colours === 3 ? 12 : 8); i++) {
        if (!bits.take()) continue;
        for (let k = 0, before = 8, now = 8; k < (i < 6 ? 16 : 64) && now; k++) {
          now = (before + bits.signed() + 256) % 256;
          before = now || before;
        }
      }
  }
  bits.number();
  const order = bits.number();
  if (order === 0) bits.number();
  if (order === 1) {
    bits.take();
    bits.signed();
    bits.signed();
    for (let i = bits.number(); i > 0; i--) bits.signed();
  }
  bits.number();
  bits.take();
  bits.number();
  bits.number();
  // Pictures made of two half ones are counted in pairs of rows.
  const halves = bits.take() ? 1 : 2;
  if (halves === 2) bits.take();
  bits.take();
  const from = bits.at;
  const sides = bits.take() ? [bits.number(), bits.number(), bits.number(), bits.number()] : [0, 0, 0, 0];
  sides[1]! += right / (colours === 1 || colours === 2 ? 2 : 1);
  sides[3]! += bottom / ((colours === 1 ? 2 : 1) * halves);
  if (sides.some((n) => !Number.isInteger(n))) throw new Error("Only an even number of points can be cut off.");
  bits.all.splice(from, bits.at - from, 1, ...sides.flatMap(written));
  const fresh = bits.bytes();
  return new Uint8Array([...description.subarray(0, 6), fresh.length >> 8, fresh.length & 255, ...fresh, ...description.subarray(8 + long)]);
}
