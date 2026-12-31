import { Quaternion } from "../math/quaternion.ts";

/** What it reads from and writes to. A `PropertyBinding` is one. */
export interface Bound {
  getValue(target: ArrayLike<unknown>, offset: number): void;
  setValue(source: ArrayLike<unknown>, offset: number): void;
}

const ORIGINAL = 3;
const ADDED = 4;
const WORK = 5;

/**
 * Mixes what several actions say about one property. Write a value into the first `valueSize` places of `buffer` and say with `accumulate`
 * how much it counts, once for each action, and then `apply` writes the result. An `AnimationMixer` does the same for all properties at
 * once and has no need of this one. It is here for code that mixes something by itself.
 *
 * The buffer has room for so many values, one behind the other: what comes in, two results of which `accuIndex` picks one, what was there
 * at first, what is added on top, and for turns one to work in.
 */
export class PropertyMixer {
  binding: Bound;
  valueSize: number;
  // biome-ignore lint/suspicious/noExplicitAny: numbers for most properties, and words or a yes and no for some
  buffer: Float64Array | any[];
  cumulativeWeight = 0;
  cumulativeWeightAdditive = 0;
  /** For whoever counts who uses it. */
  useCount = 0;
  referenceCount = 0;
  private readonly turns: boolean;
  private readonly switches: boolean;

  /** `typeName` is the `ValueTypeName` of a track. */
  constructor(binding: Bound, typeName: string, valueSize: number) {
    this.binding = binding;
    this.valueSize = valueSize;
    this.turns = typeName === "quaternion";
    this.switches = typeName === "string" || typeName === "bool";
    this.buffer = this.switches ? new Array(valueSize * WORK) : new Float64Array(valueSize * (this.turns ? WORK + 1 : WORK));
  }

  /** What has come in counts so much, next to what came before. */
  accumulate(accuIndex: number, weight: number): void {
    const { buffer, valueSize } = this;
    const at = (accuIndex + 1) * valueSize;
    const before = this.cumulativeWeight;
    this.cumulativeWeight = before + weight;
    if (before === 0) for (let i = 0; i < valueSize; i++) buffer[at + i] = buffer[i];
    else this.mix(at, 0, weight / this.cumulativeWeight);
  }
  /** What has come in is added on top, so much of it. */
  accumulateAdditive(weight: number): void {
    if (this.cumulativeWeightAdditive === 0) this.clear();
    this.put(ADDED * this.valueSize, 0, weight);
    this.cumulativeWeightAdditive += weight;
  }

  /** Writes the result, if it is another one than the last. What is missing of the weight has what was there at first. */
  apply(accuIndex: number): void {
    const { buffer, valueSize, cumulativeWeight: weight, cumulativeWeightAdditive: added } = this;
    const at = (accuIndex + 1) * valueSize;
    this.cumulativeWeight = this.cumulativeWeightAdditive = 0;
    if (weight < 1) this.mix(at, ORIGINAL * valueSize, 1 - weight);
    if (added > 0) this.put(at, ADDED * valueSize, 1);
    for (let i = valueSize; i < 2 * valueSize; i++) if (buffer[i] !== buffer[i + valueSize]) return this.binding.setValue(buffer, at);
  }

  /** Remembers what the property is now. */
  saveOriginalState(): void {
    const { buffer, valueSize } = this;
    const from = ORIGINAL * valueSize;
    this.binding.getValue(buffer, from);
    for (let i = valueSize; i < from; i++) buffer[i] = buffer[from + (i % valueSize)];
    this.clear();
    this.cumulativeWeight = this.cumulativeWeightAdditive = 0;
  }
  restoreOriginalState(): void {
    this.binding.setValue(this.buffer, ORIGINAL * this.valueSize);
  }

  /** Nothing is added yet. */
  private clear(): void {
    const { buffer, valueSize, turns, switches } = this;
    const at = ADDED * valueSize;
    for (let i = 0; i < valueSize; i++) buffer[at + i] = switches ? buffer[ORIGINAL * valueSize + i] : 0;
    if (turns) buffer[at + 3] = 1;
  }
  private mix(to: number, from: number, share: number): void {
    const { buffer, valueSize } = this;
    if (this.turns) Quaternion.slerpFlat(buffer, to, buffer, to, buffer, from, share);
    else if (this.switches) this.pick(to, from, share);
    else for (let i = 0; i < valueSize; i++) buffer[to + i] = buffer[to + i] * (1 - share) + buffer[from + i] * share;
  }
  private put(to: number, from: number, share: number): void {
    const { buffer, valueSize } = this;
    const work = WORK * valueSize;
    if (this.switches) this.pick(to, from, share);
    else if (this.turns) {
      Quaternion.multiplyQuaternionsFlat(buffer, work, buffer, to, buffer, from);
      Quaternion.slerpFlat(buffer, to, buffer, to, buffer, work, share);
    } else for (let i = 0; i < valueSize; i++) buffer[to + i] += buffer[from + i] * share;
  }
  /** There is nothing between two words. Whoever has at least half of the weight decides. */
  private pick(to: number, from: number, share: number): void {
    if (share >= 0.5) for (let i = 0; i < this.valueSize; i++) this.buffer[to + i] = this.buffer[from + i];
  }
}
