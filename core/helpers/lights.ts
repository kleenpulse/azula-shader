import { WireframeGeometry } from "../geometry/edges.ts";
import type { BufferGeometry } from "../geometry/geometry.ts";
import { SphereGeometry } from "../geometry/round.ts";
import { OctahedronGeometry } from "../geometry/solid.ts";
import type { LineBasicMaterial } from "../materials/kinds.ts";
import type { ColorRepresentation } from "../math/color.ts";
import { Vector3 } from "../math/vector3.ts";
import type { DirectionalLight, HemisphereLight, Light, PointLight, SpotLight } from "../objects/lights.ts";
import { Line, LineSegments } from "../objects/line.ts";
import { Object3D } from "../objects/object3d.ts";
import { worldOf } from "../objects/place.ts";
import { ink, shape, Strokes } from "./strokes.ts";

/** Fog does not hide a lamp from whoever is looking for it. */
const lampInk = (vertexColors = false): LineBasicMaterial => ink({ fog: false, vertexColors });

/** What the helpers have in common that are made of several lines. Call `update` when the light has been moved, turned or changed. */
abstract class Lamp<TLight extends Light> extends Object3D {
  readonly light: TLight;
  /** The colour of the lines. Without one they have that of the light. */
  color: ColorRepresentation | undefined;

  constructor(light: TLight, color?: ColorRepresentation) {
    super();
    this.light = light;
    this.color = color;
    this.matrixAutoUpdate = false;
  }

  abstract update(): void;
  /** What it was made of. */
  protected abstract again(): this;

  override clone(): this {
    return this.again().copy(this, false);
  }

  override dispose(): void {
    super.dispose();
    for (const child of this.children)
      if (child instanceof Line) {
        child.geometry.dispose();
        child.material.dispose();
      }
  }
}

/** Where the light stands, as a square, and a line to what it shines at. */
export class DirectionalLightHelper extends Lamp<DirectionalLight> {
  override readonly type: string = "DirectionalLightHelper";
  readonly lightPlane: Line<BufferGeometry, LineBasicMaterial>;
  readonly targetLine: Line<BufferGeometry, LineBasicMaterial>;
  private readonly size: number;

  constructor(light: DirectionalLight, size = 1, color?: ColorRepresentation) {
    super(light, color);
    this.size = size;
    this.matrix = light.matrixWorld;
    const material = lampInk();
    this.lightPlane = new Line(shape([-size, size, 0, size, size, 0, size, -size, 0, -size, -size, 0, -size, size, 0]), material);
    this.targetLine = new Line(shape([0, 0, 0, 0, 0, 1]), material);
    this.add(this.lightPlane, this.targetLine);
    this.update();
  }
  protected again(): this {
    return new (this.constructor as new (...args: unknown[]) => this)(this.light, this.size, this.color);
  }

  update(): void {
    const { light, lightPlane, targetLine } = this;
    light.getWorldPosition(from);
    light.target.getWorldPosition(to);
    // Somebody has moved the light since this was drawn, and what is turned here is turned as seen from there.
    this.updateWorldMatrix(true, false, true);
    lightPlane.lookAt(to);
    targetLine.lookAt(to);
    targetLine.scale.z = from.distanceTo(to);
    lightPlane.material.color.set(this.color ?? light.color);
  }
}

/** Two halves of a crystal with the colours of the sky and the ground. Its axis goes from the light through the middle of the world. */
export class HemisphereLightHelper extends Lamp<HemisphereLight> {
  override readonly type: string = "HemisphereLightHelper";
  readonly material: LineBasicMaterial;
  private readonly crystal: LineSegments<BufferGeometry, LineBasicMaterial>;
  private readonly size: number;

  constructor(light: HemisphereLight, size = 1, color?: ColorRepresentation) {
    super(light, color);
    this.size = size;
    this.matrix = light.matrixWorld;
    this.material = lampInk(color === undefined);
    const lines = new WireframeGeometry(new OctahedronGeometry(size).rotateY(Math.PI / 2));
    lines.setAttribute("color", lines.getAttribute("position").clone());
    this.crystal = new LineSegments(lines, this.material);
    this.add(this.crystal);
    this.update();
  }
  protected again(): this {
    return new (this.constructor as new (...args: unknown[]) => this)(this.light, this.size, this.color);
  }

  update(): void {
    const { light, crystal, color } = this;
    if (color !== undefined) this.material.color.set(color);
    else {
      const { position, color: colours } = crystal.geometry.attributes as Record<"position" | "color", ReturnType<BufferGeometry["getAttribute"]>>;
      for (let i = 0; i < position.count; i += 2) {
        // Its +z points to the ground. The edges between the two halves belong to that one.
        const { r, g, b } = position.getZ(i) + position.getZ(i + 1) < -1e-6 * this.size ? light.color : light.groundColor;
        colours.setXYZ(i, r, g, b).setXYZ(i + 1, r, g, b);
      }
      colours.needsUpdate = true;
    }
    light.getWorldPosition(to).negate();
    this.updateWorldMatrix(true, false, true);
    crystal.lookAt(to);
  }
}

/** A small crystal where the light is. It goes where the light goes. Call `update` when the light has another colour. */
export class PointLightHelper extends Strokes {
  override readonly type: string = "PointLightHelper";
  readonly light: PointLight;
  color: ColorRepresentation | undefined;
  private readonly size: number;

  constructor(light: PointLight, sphereSize = 1, color?: ColorRepresentation) {
    super(new WireframeGeometry(new SphereGeometry(sphereSize, 4, 2)), lampInk());
    this.light = light;
    this.size = sphereSize;
    this.color = color;
    this.matrix = light.matrixWorld;
    this.matrixAutoUpdate = false;
    this.update();
  }

  update(): void {
    this.light.updateWorldMatrix(true, false);
    this.material.color.set(this.color ?? this.light.color);
  }

  override clone(recursive?: boolean): this {
    return new (this.constructor as new (...args: unknown[]) => this)(this.light, this.size, this.color).copy(this, recursive);
  }
}

/** The cone of a spotlight, as far as its light goes. Where that has no end, 1000 long. */
export class SpotLightHelper extends Lamp<SpotLight> {
  override readonly type: string = "SpotLightHelper";
  readonly cone: LineSegments<BufferGeometry, LineBasicMaterial>;

  constructor(light: SpotLight, color?: ColorRepresentation) {
    super(light, color);
    const points = [0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0, -1, 0, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, -1, 1];
    for (let i = 0; i < 32; i++) for (const turn of [i / 32, (i + 1) / 32]) points.push(Math.cos(turn * Math.PI * 2), Math.sin(turn * Math.PI * 2), 1);
    this.cone = new LineSegments(shape(points), lampInk());
    this.add(this.cone);
    this.update();
  }
  protected again(): this {
    return new (this.constructor as new (...args: unknown[]) => this)(this.light, this.color);
  }

  update(): void {
    const { light, cone, parent } = this;
    light.target.getWorldPosition(to);
    light.updateWorldMatrix(true, false);
    if (parent) {
      parent.updateWorldMatrix(true, false);
      this.matrix.copy(worldOf(parent)).invert().multiply(worldOf(light));
    } else this.matrix.copy(worldOf(light));
    this.updateWorldMatrix(false, false, true);
    const length = light.distance || 1000;
    const width = length * Math.tan(light.angle);
    cone.scale.set(width, width, length);
    cone.lookAt(to);
    cone.material.color.set(this.color ?? light.color);
  }
}

const from = new Vector3();
const to = new Vector3();
