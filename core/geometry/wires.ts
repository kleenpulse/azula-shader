import { BufferAttribute } from "./attribute.ts";
import { BufferGeometry } from "./geometry.ts";
import { listen } from "./twins.ts";

/** The edges of all triangles of a shape. The points are its own, only the list of corners is another one: every triangle has three lines. */
export class Wires extends BufferGeometry {
  /** The list of corners that these lines were made of, how often that had changed by then, and how many corners there were. */
  private of: BufferAttribute | null = null;
  private version = -1;
  private corners = -1;

  constructor(private readonly shape: BufferGeometry) {
    super();
  }

  /** Brings it up to date with the shape. */
  follow(): this {
    const { shape } = this;
    const { index, attributes, drawRange, groups } = shape;
    const corners = index?.count ?? attributes.position?.count ?? 0;
    this.attributes = attributes;
    this.morphAttributes = shape.morphAttributes;
    this.morphTargetsRelative = shape.morphTargetsRelative;
    if (this.of !== index || this.corners !== corners || (index !== null && this.version !== index.version)) {
      this.of = index;
      this.corners = corners;
      this.version = index?.version ?? 0;
      if (index) listen(index);
      this.draw();
    }
    this.drawRange.start = drawRange.start * 2;
    this.drawRange.count = drawRange.count * 2;
    this.groups.length = groups.length;
    for (let i = 0; i < groups.length; i++) {
      const { start, count, materialIndex } = groups[i]!;
      const group = (this.groups[i] ??= { start: 0, count: 0 });
      group.start = start * 2;
      group.count = count * 2;
      group.materialIndex = materialIndex;
    }
    if (shape.boundingSphere === null) shape.computeBoundingSphere();
    this.boundingSphere = shape.boundingSphere;
    return this;
  }

  /** Edges that two triangles share are drawn twice. To find them would take longer than to draw them. */
  private draw(): void {
    const { of, corners } = this;
    const whole = corners - (corners % 3);
    const lines = new ((this.attributes.position?.count ?? 0) > 65535 ? Uint32Array : Uint16Array)(whole * 2);
    for (let i = 0, k = 0; i < whole; i += 3) {
      const a = of ? of.getX(i) : i;
      const b = of ? of.getX(i + 1) : i + 1;
      const c = of ? of.getX(i + 2) : i + 2;
      lines[k++] = a;
      lines[k++] = b;
      lines[k++] = b;
      lines[k++] = c;
      lines[k++] = c;
      lines[k++] = a;
    }
    this.index = new BufferAttribute(lines, 1);
  }
}

/** The edges of all triangles of a shape. It is always the same one, brought up to date. */
export const wiresOf = (shape: BufferGeometry): BufferGeometry => (shape._wires ??= new Wires(shape)).follow();
