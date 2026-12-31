/** A stopwatch, in seconds. Several who ask it for `getDelta` take the time away from each other: then a `Timer` is the better choice. */
export class Clock {
  /** Whether it starts by itself when it is asked for the first time. */
  autoStart: boolean;
  running = false;
  /** When it was started and when it was asked last, on the clock of the page, in milliseconds. */
  startTime = 0;
  oldTime = 0;
  elapsedTime = 0;

  constructor(autoStart = true) {
    this.autoStart = autoStart;
  }

  /** Begins again at 0. */
  start(): void {
    this.running = true;
    this.elapsedTime = 0;
    this.startTime = this.oldTime = performance.now();
  }

  /** From now on only `start` makes it run again. */
  stop(): void {
    this.getDelta();
    this.running = this.autoStart = false;
  }

  /** How long it has been running. */
  getElapsedTime(): number {
    this.getDelta();
    return this.elapsedTime;
  }

  /** How long ago it was asked the last time. */
  getDelta(): number {
    if (!this.running) {
      if (this.autoStart) this.start();
      return 0;
    }
    const now = performance.now();
    const delta = (now - this.oldTime) / 1000;
    this.oldTime = now;
    this.elapsedTime += delta;
    return delta;
  }
}

/**
 * The time in a scene. `update` moves it on, once for every picture, and until the next one everybody who asks is told the same. It can run
 * faster or slower than time does. After `connect(document)` it stands still while nobody sees the page, instead of making up for it all at once.
 */
export class Timer {
  private last = performance.now();
  private delta = 0;
  private elapsed = 0;
  private timescale = 1;
  private page: Document | null = null;
  private readonly seen = () => {
    if (!this.page?.hidden) this.reset();
  };

  connect(page: Document): void {
    this.disconnect();
    this.page = page;
    page.addEventListener("visibilitychange", this.seen);
  }
  disconnect(): void {
    this.page?.removeEventListener("visibilitychange", this.seen);
    this.page = null;
  }

  /** Seconds between the last two pictures. */
  getDelta(): number {
    return this.delta / 1000;
  }
  /** Seconds since the beginning. */
  getElapsed(): number {
    return this.elapsed / 1000;
  }

  getTimescale(): number {
    return this.timescale;
  }
  setTimescale(timescale: number): this {
    this.timescale = timescale;
    return this;
  }

  /** Forgets the time that has gone by since the last picture. */
  reset(): this {
    this.last = performance.now();
    return this;
  }

  /** `now` is what `requestAnimationFrame` says about the time of a picture. */
  update(now = performance.now()): this {
    if (this.page?.hidden) this.delta = 0;
    else {
      this.delta = (now - this.last) * this.timescale;
      this.last = now;
      this.elapsed += this.delta;
    }
    return this;
  }

  dispose(): this {
    this.disconnect();
    return this;
  }
}
