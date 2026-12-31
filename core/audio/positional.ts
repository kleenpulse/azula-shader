import { Quaternion } from "../math/quaternion.ts";
import { Vector3 } from "../math/vector3.ts";
import { worldOf } from "../objects/place.ts";
import { Audio } from "./audio.ts";
import { glide, type AudioListener } from "./listener.ts";

const position = new Vector3();
const turn = new Quaternion();
const size = new Vector3();
const way = new Vector3();

const SETTINGS = ["panningModel", "distanceModel", "refDistance", "maxDistance", "rolloffFactor", "coneInnerAngle", "coneOuterAngle", "coneOuterGain"] as const;

/** A sound that comes from somewhere. Add it to what makes it: it is heard from there, and grows fainter with the distance. */
export class PositionalAudio extends Audio {
  readonly panner: PannerNode;

  constructor(listener: AudioListener) {
    super(listener);
    this.panner = this.context.createPanner();
    this.panner.panningModel = "HRTF";
    this.panner.connect(this.gain);
  }

  override getOutput(): AudioNode {
    return this.panner;
  }

  /** Up to which distance it is as loud as it can be. */
  getRefDistance(): number {
    return this.panner.refDistance;
  }
  setRefDistance(distance: number): this {
    this.panner.refDistance = distance;
    return this;
  }
  /** How fast it grows fainter beyond that. */
  getRolloffFactor(): number {
    return this.panner.rolloffFactor;
  }
  setRolloffFactor(factor: number): this {
    this.panner.rolloffFactor = factor;
    return this;
  }
  /** By which rule: "inverse" as in nature, "exponential", or "linear", which is silent from `maxDistance` on. */
  getDistanceModel(): DistanceModelType {
    return this.panner.distanceModel;
  }
  setDistanceModel(model: DistanceModelType): this {
    this.panner.distanceModel = model;
    return this;
  }
  getMaxDistance(): number {
    return this.panner.maxDistance;
  }
  setMaxDistance(distance: number): this {
    this.panner.maxDistance = distance;
    return this;
  }
  /** Lets it sound along its +z more than elsewhere: full within the first angle, and only `outerGain` of it outside the second. In degrees. */
  setDirectionalCone(innerAngle: number, outerAngle: number, outerGain: number): this {
    Object.assign(this.panner, { coneInnerAngle: innerAngle, coneOuterAngle: outerAngle, coneOuterGain: outerGain });
    return this;
  }

  /** Tells the browser where it is, too. */
  override updateMatrixWorld(force?: boolean): void {
    super.updateMatrixWorld(force);
    if (this.hasPlaybackControl && !this.isPlaying) return;
    const { panner } = this;
    worldOf(this).decompose(position, turn, size);
    way.set(0, 0, 1).applyQuaternion(turn);
    if (!panner.positionX) {
      panner.setPosition(position.x, position.y, position.z);
      panner.setOrientation(way.x, way.y, way.z);
      return;
    }
    const until = this.context.currentTime + this.listener.timeDelta;
    glide(panner.positionX, panner.positionY, panner.positionZ, position, until);
    glide(panner.orientationX, panner.orientationY, panner.orientationZ, way, until);
  }

  override copy(source: PositionalAudio, recursive?: boolean): this {
    super.copy(source, recursive);
    for (const name of SETTINGS) (this.panner as unknown as Record<string, unknown>)[name] = source.panner[name];
    return this;
  }
}
