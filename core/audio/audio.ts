import { Object3D } from "../objects/object3d.ts";
import { warn } from "../tell.ts";
import type { AudioListener } from "./listener.ts";

/** Where a sound comes from. */
export type AudioSourceType = "empty" | "buffer" | "audioNode" | "mediaNode" | "mediaStreamNode";

/** A sound that is the same everywhere, such as music. Give it what an `AudioLoader` has read with `setBuffer`, and then call `play`. */
export class Audio extends Object3D {
  override readonly type: string = "Audio";
  readonly listener: AudioListener;
  readonly context: globalThis.AudioContext;
  /** How loud it is. */
  readonly gain: GainNode;
  /** Whether it begins as soon as it has a buffer. */
  autoplay = false;
  buffer: AudioBuffer | null = null;
  /** How much higher it is, in hundredths of a half tone. */
  detune = 0;
  /** Whether it goes round and round, and between which seconds. Two zeros are the whole of it. */
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  /** At which second of the buffer it begins, and how many seconds of it there are to hear. */
  offset = 0;
  duration: number | undefined = undefined;
  playbackRate = 1;
  isPlaying = false;
  /** False for whatever decides by itself when it sounds: a video, a microphone, or nodes of your own. */
  hasPlaybackControl = true;
  source: AudioNode | null = null;
  sourceType: AudioSourceType = "empty";
  /** What it goes through one after the other. */
  filters: AudioNode[] = [];
  /** How many seconds of the buffer have been heard, up to when. */
  private heard = 0;
  private heardAt = 0;
  private plugged = false;

  constructor(listener: AudioListener) {
    super();
    this.listener = listener;
    this.context = listener.context;
    this.gain = this.context.createGain();
    this.gain.connect(listener.getInput());
  }

  /** Where the sound comes out. */
  getOutput(): AudioNode {
    return this.gain;
  }

  /** For sounds that your own nodes make. */
  setNodeSource(node: AudioNode): this {
    return this.follow("audioNode", node);
  }
  /** For the sound of an `<audio>` or a `<video>`. */
  setMediaElementSource(element: HTMLMediaElement): this {
    return this.follow("mediaNode", this.context.createMediaElementSource(element));
  }
  /** For a microphone or a call. */
  setMediaStreamSource(stream: MediaStream): this {
    return this.follow("mediaStreamNode", this.context.createMediaStreamSource(stream));
  }
  private follow(kind: AudioSourceType, node: AudioNode): this {
    this.hasPlaybackControl = false;
    this.sourceType = kind;
    this.source = node;
    return this.connect();
  }
  setBuffer(buffer: AudioBuffer): this {
    this.buffer = buffer;
    this.sourceType = "buffer";
    if (this.autoplay) this.play();
    return this;
  }

  /** Begins in so many seconds, or goes on from where it was paused. */
  play(delay = 0): this {
    if (this.isPlaying) warn("this sound is playing already.");
    if (this.isPlaying || !this.controls()) return this;
    const { context, buffer, loop, loopStart, loopEnd, duration } = this;
    const source = context.createBufferSource();
    source.buffer = buffer;
    Object.assign(source, { loop, loopStart, loopEnd });
    source.onended = () => this.onEnded();
    this.heardAt = context.currentTime + delay;
    source.start(this.heardAt, this.place(), duration === undefined ? undefined : Math.max(duration - this.heard, 0));
    this.source = source;
    this.isPlaying = true;
    this.setDetune(this.detune);
    this.setPlaybackRate(this.playbackRate);
    return this.connect();
  }
  /** `play` goes on from here. */
  pause(): this {
    if (!this.controls() || !this.isPlaying) return this;
    this.listen();
    this.silence();
    return this;
  }
  /** `play` begins anew. */
  stop(delay = 0): this {
    if (!this.controls()) return this;
    this.heard = 0;
    if (this.source) this.silence(this.context.currentTime + delay);
    return this;
  }
  /** Called when it has come to its end by itself. */
  onEnded(): void {
    this.isPlaying = false;
    this.heard = 0;
  }

  private controls(): boolean {
    if (!this.hasPlaybackControl) warn("something else decides when this sound plays, how fast, and how often.");
    return this.hasPlaybackControl;
  }
  private silence(when?: number): void {
    const source = this.source as AudioBufferSourceNode;
    source.stop(when);
    source.onended = null;
    this.isPlaying = false;
  }
  /** Counts what was heard since the last time. Whoever changes how fast it plays has to do so before. */
  private listen(): void {
    const { currentTime } = this.context;
    if (!this.isPlaying || currentTime <= this.heardAt) return;
    this.heard += (currentTime - this.heardAt) * this.playbackRate * 2 ** (this.detune / 1200);
    this.heardAt = currentTime;
  }
  /** At which second of the buffer it is. */
  private place(): number {
    const place = this.offset + this.heard;
    const length = this.buffer?.duration;
    if (!this.loop || !length) return place;
    const part = this.loopStart >= 0 && this.loopEnd > this.loopStart;
    const start = part ? this.loopStart : 0;
    const end = part ? Math.min(this.loopEnd, length) : length;
    return place < end ? place : start + ((place - start) % (end - start));
  }

  /** Lets the source flow through the filters to the output. */
  connect(): this {
    return this.plug("connect");
  }
  disconnect(): this {
    return this.plugged ? this.plug("disconnect") : this;
  }
  private plug(how: "connect" | "disconnect"): this {
    const way = [this.source!, ...this.filters, this.getOutput()];
    for (let i = 1; i < way.length; i++) way[i - 1]![how](way[i]!);
    this.plugged = how === "connect";
    return this;
  }

  getFilters(): AudioNode[] {
    return this.filters;
  }
  setFilters(filters: readonly AudioNode[] | null | undefined): this {
    const { plugged } = this;
    if (plugged) this.disconnect();
    this.filters = [...(filters ?? [])];
    return plugged ? this.connect() : this;
  }
  getFilter(): AudioNode | undefined {
    return this.filters[0];
  }
  setFilter(filter?: AudioNode | null): this {
    return this.setFilters(filter ? [filter] : []);
  }

  getDetune(): number {
    return this.detune;
  }
  setDetune(cents: number): this {
    this.listen();
    this.detune = cents;
    // Not all browsers have it.
    const { detune } = (this.source ?? {}) as Partial<AudioBufferSourceNode>;
    if (this.isPlaying) detune?.setTargetAtTime(cents, this.context.currentTime, 0.01);
    return this;
  }
  /** Twice as fast is an octave higher, too. */
  getPlaybackRate(): number {
    return this.playbackRate;
  }
  setPlaybackRate(rate: number): this {
    if (!this.controls()) return this;
    this.listen();
    this.playbackRate = rate;
    if (this.isPlaying) (this.source as AudioBufferSourceNode).playbackRate.setTargetAtTime(rate, this.context.currentTime, 0.01);
    return this;
  }

  getLoop(): boolean {
    return this.controls() && this.loop;
  }
  setLoop(loop: boolean): this {
    if (!this.controls()) return this;
    this.loop = loop;
    if (this.isPlaying) (this.source as AudioBufferSourceNode).loop = loop;
    return this;
  }
  setLoopStart(second: number): this {
    this.loopStart = second;
    return this;
  }
  setLoopEnd(second: number): this {
    this.loopEnd = second;
    return this;
  }

  /** From 0 to 1, and louder than that if you like. */
  getVolume(): number {
    return this.gain.gain.value;
  }
  setVolume(volume: number): this {
    this.gain.gain.setTargetAtTime(volume, this.context.currentTime, 0.01);
    return this;
  }

  /** The same sound with the same settings, how loud it is among them, which three.js forgets. Only a buffer can sound twice. */
  override copy(source: Audio, recursive?: boolean): this {
    super.copy(source, recursive);
    const { autoplay, detune, loop, loopStart, loopEnd, offset, duration, playbackRate } = source;
    Object.assign(this, { autoplay, detune, loop, loopStart, loopEnd, offset, duration, playbackRate });
    this.filters = [...source.filters];
    this.gain.gain.value = source.gain.gain.value;
    if (source.hasPlaybackControl) {
      this.buffer = source.buffer;
      this.sourceType = source.sourceType;
    } else warn("only a sound that comes from a buffer can be copied. This copy stays silent.");
    return this;
  }
  override clone(recursive?: boolean): this {
    return new (this.constructor as new (listener: AudioListener) => this)(this.listener).copy(this, recursive);
  }
}
