/** The browser's audio for tests: nothing sounds, and everything remembers what it was told. */

/** A value that glides in a browser and jumps here. */
export class Value {
  until = 0;
  constructor(public value = 0) {}
  setTargetAtTime(value: number): this {
    this.value = value;
    return this;
  }
  linearRampToValueAtTime(value: number, until: number): this {
    Object.assign(this, { value, until });
    return this;
  }
}

/** Something that sound flows through. As in a browser, only what is connected can be taken apart. */
export class Station {
  readonly to = new Set<Station>();
  constructor(readonly name = "") {}
  connect(next: Station): Station {
    this.to.add(next);
    return next;
  }
  disconnect(next: Station): void {
    if (!this.to.delete(next)) throw new Error(`${this.name} is not connected to ${next.name}.`);
  }
}
export class Gain extends Station {
  gain = new Value(1);
}
export class Player extends Station {
  buffer: unknown = null;
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  detune = new Value();
  playbackRate = new Value(1);
  onended: (() => void) | null = null;
  /** When it was told to begin, at which second of the buffer, and for how long. */
  started: (number | undefined)[] = [];
  stopped: number | undefined | null = null;
  start(...how: (number | undefined)[]): void {
    this.started = how;
  }
  stop(when?: number): void {
    this.stopped = when;
  }
}
const place = (...names: string[]) => Object.fromEntries(names.map((name) => [name, new Value()])) as Record<string, Value>;
export class Panner extends Station {
  panningModel = "equalpower";
  distanceModel = "inverse";
  refDistance = 1;
  maxDistance = 10000;
  rolloffFactor = 1;
  coneInnerAngle = 360;
  coneOuterAngle = 360;
  coneOuterGain = 0;
  readonly at = Object.assign(this, place("positionX", "positionY", "positionZ", "orientationX", "orientationY", "orientationZ"));
}
export class Analyser extends Station {
  fftSize = 0;
  get frequencyBinCount(): number {
    return this.fftSize / 2;
  }
  getByteFrequencyData(to: Uint8Array): void {
    to.forEach((_, i) => (to[i] = i * 10));
  }
}

export class Sounds {
  currentTime = 0;
  readonly destination = new Station("speakers");
  readonly listener = place("positionX", "positionY", "positionZ", "forwardX", "forwardY", "forwardZ", "upX", "upY", "upZ");
  readonly players: Player[] = [];
  createGain = () => new Gain("gain");
  createPanner = () => new Panner("panner");
  createAnalyser = () => new Analyser("analyser");
  createMediaElementSource = (element: { name: string }) => new Station(element.name);
  createMediaStreamSource = (stream: { name: string }) => new Station(stream.name);
  createBufferSource(): Player {
    const player = new Player("player");
    this.players.push(player);
    return player;
  }
  /** The buffer is as many seconds long as the file has bytes. */
  decodeAudioData = async (file: ArrayBuffer) => ({ duration: file.byteLength });
  /** The one that sounds now, or did so last. */
  get last(): Player {
    return this.players.at(-1)!;
  }
}
/** The ways that sound can take from here, by the names of the stations. */
export function ways(at: Station, before = ""): string[] {
  const here = before + at.name;
  return at.to.size ? [...at.to].flatMap((next) => ways(next, `${here} > `)) : [here];
}
