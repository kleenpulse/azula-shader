/** Of more than these it is quicker to say that everything has changed. */
const MOST = 2048;

/**
 * Where in the world something has changed that throws a shadow: balls, each with its middle and its radius. Whoever moves is in it twice,
 * with the ball around the place it has left and the one around where it is now. A lamp that reaches none of them need not look again.
 */
export class Stirs {
  private balls = new Float64Array(256);
  private count = 0;
  /** So much has changed that nobody has written down where. */
  everywhere = true;

  /** A ball as crowds keep them: the fourth number is the radius below zero. */
  add(from: ArrayLike<number>, at: number): void {
    if (this.everywhere) return;
    if (this.count === MOST) {
      this.everywhere = true;
      return;
    }
    if (this.count * 4 === this.balls.length) {
      const more = new Float64Array(this.balls.length * 2);
      more.set(this.balls);
      this.balls = more;
    }
    const { balls } = this;
    const to = this.count++ * 4;
    balls[to] = from[at]!;
    balls[to + 1] = from[at + 1]!;
    balls[to + 2] = from[at + 2]!;
    balls[to + 3] = -from[at + 3]!;
  }

  /** Whether any of them lies within reach of a point. */
  near(x: number, y: number, z: number, reach: number): boolean {
    if (this.everywhere) return true;
    const { balls, count } = this;
    for (let i = 0; i < count * 4; i += 4) {
      const dx = balls[i]! - x;
      const dy = balls[i + 1]! - y;
      const dz = balls[i + 2]! - z;
      const far = balls[i + 3]! + reach;
      if (dx * dx + dy * dy + dz * dz <= far * far) return true;
    }
    return false;
  }

  empty(): void {
    this.count = 0;
    this.everywhere = false;
  }
}
