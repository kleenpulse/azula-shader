import { Timer } from "../clock.ts";
import { Quaternion } from "../math/quaternion.ts";
import { Vector3 } from "../math/vector3.ts";
import { Object3D } from "../objects/object3d.ts";
import { worldOf } from "../objects/place.ts";
import { AudioContext } from "./context.ts";

const position = new Vector3();
const turn = new Quaternion();
const size = new Vector3();
const way = new Vector3();
const up = new Vector3();

/** The ears of the scene. Add it to the camera, and hand it to everything that sounds. */
export class AudioListener extends Object3D {
  override readonly type: string = "AudioListener";
  readonly context = AudioContext.getContext();
  /** How loud everything is together. */
  readonly gain = this.context.createGain();
  filter: AudioNode | null = null;
  /** How many seconds have passed between the last two pictures. Whatever moves glides on for so long, so that nothing crackles. */
  timeDelta = 0;
  private readonly timer = new Timer();

  constructor() {
    super();
    this.gain.connect(this.context.destination);
  }

  /** Where the sounds go in. */
  getInput(): GainNode {
    return this.gain;
  }

  /** Something that changes all sounds, such as a `BiquadFilterNode`. */
  getFilter(): AudioNode | null {
    return this.filter;
  }
  setFilter(filter: AudioNode): this {
    this.unplug();
    this.filter = filter;
    this.gain.connect(filter);
    filter.connect(this.context.destination);
    return this;
  }
  removeFilter(): this {
    if (!this.filter) return this;
    this.unplug();
    this.filter = null;
    this.gain.connect(this.context.destination);
    return this;
  }
  private unplug(): void {
    const { gain, filter, context } = this;
    gain.disconnect(filter ?? context.destination);
    filter?.disconnect(context.destination);
  }

  /** From 0 to 1, and louder than that if you like. */
  getMasterVolume(): number {
    return this.gain.gain.value;
  }
  setMasterVolume(volume: number): this {
    this.gain.gain.setTargetAtTime(volume, this.context.currentTime, 0.01);
    return this;
  }

  /** Tells the browser where the ears are, too. */
  override updateMatrixWorld(force?: boolean): void {
    super.updateMatrixWorld(force);
    this.timer.update();
    this.timeDelta = this.timer.getDelta();
    const { listener, currentTime } = this.context;
    worldOf(this).decompose(position, turn, size);
    way.set(0, 0, -1).applyQuaternion(turn);
    up.set(0, 1, 0).applyQuaternion(turn);
    if (!listener.positionX) {
      listener.setPosition(position.x, position.y, position.z);
      listener.setOrientation(way.x, way.y, way.z, up.x, up.y, up.z);
      return;
    }
    const until = currentTime + this.timeDelta;
    glide(listener.positionX, listener.positionY, listener.positionZ, position, until);
    glide(listener.forwardX, listener.forwardY, listener.forwardZ, way, until);
    glide(listener.upX, listener.upY, listener.upZ, up, until);
  }
}

/** Takes three values of the browser to where they shall be at that time. */
export function glide(x: AudioParam, y: AudioParam, z: AudioParam, to: Vector3, until: number): void {
  x.linearRampToValueAtTime(to.x, until);
  y.linearRampToValueAtTime(to.y, until);
  z.linearRampToValueAtTime(to.z, until);
}
