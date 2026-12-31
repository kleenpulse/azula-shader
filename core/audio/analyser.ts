import type { Audio } from "./audio.ts";

/** Says how much there is of every pitch in a sound, for pictures that move with it. */
export class AudioAnalyser {
  readonly analyser: AnalyserNode;
  /** What `getFrequencyData` has written, from the lowest pitch to the highest, 0 to 255 each. */
  readonly data: Uint8Array<ArrayBuffer>;

  /** There are half as many pitches as `fftSize`, which is a power of two. */
  constructor(audio: Audio, fftSize = 2048) {
    this.analyser = audio.context.createAnalyser();
    this.analyser.fftSize = fftSize;
    this.data = new Uint8Array(this.analyser.frequencyBinCount);
    audio.getOutput().connect(this.analyser);
  }

  /** The same list every time, with what is to be heard right now. */
  getFrequencyData(): Uint8Array<ArrayBuffer> {
    this.analyser.getByteFrequencyData(this.data);
    return this.data;
  }
  getAverageFrequency(): number {
    return this.getFrequencyData().reduce((sum, value) => sum + value, 0) / this.data.length;
  }
}
