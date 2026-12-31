import type { BufferGeometry } from "../geometry/geometry.ts";
import { versionOf } from "../geometry/twins.ts";
import type { State } from "./state.ts";
import { LINE, Sheet } from "./table.ts";

/** So many shapes can have a say at once. Of more than these, the weakest are left out. */
export const VOICES = 64;

interface Morph {
  sheet: Sheet<Float32Array>;
  points: number;
  versions: number[];
}
interface Settings {
  morphTargetInfluences?: number[];
  geometry: BufferGeometry;
}

/** Whether its shapes also say which way the points look. */
export const hasNormals = ({ morphAttributes }: BufferGeometry): boolean => (morphAttributes.normal?.length ?? 0) > 0;
export const isMorphed = ({ geometry, morphTargetInfluences }: Settings): boolean =>
  (morphTargetInfluences?.length ?? 0) > 0 && (geometry.morphAttributes.position?.length ?? 0) > 0;

/**
 * The other shapes that a geometry can take on, on the card: for every shape how far each point goes, and how its normal changes. A
 * shader only reads those that have a say at the moment, so that a face may have as many as it likes.
 */
export class Morphs {
  /** What the shaders are told about the mesh that is drawn next. */
  readonly values = {
    /** The number of a shape and how much of it is wanted, one pair after the other, and how many there are. */
    morphs: { value: new Float32Array(VOICES * 2) },
    morphCount: { value: 0 },
    morphPoints: { value: 0 },
  };
  /** The table of that mesh. */
  texture: WebGLTexture | null = null;
  private readonly all = new WeakMap<BufferGeometry, Morph>();

  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly state: State,
  ) {}

  /** Makes everything ready for one mesh. */
  take({ geometry, morphTargetInfluences: influences = [] }: Settings): void {
    const { sheet, points } = this.of(geometry);
    const { morphs, morphCount, morphPoints } = this.values;
    const most = Math.min(influences.length, geometry.morphAttributes.position!.length);
    let voices: number[] = [];
    for (let i = 0; i < most; i++) if (influences[i]) voices.push(i);
    if (voices.length > VOICES) voices = voices.sort((a, b) => Math.abs(influences[b]!) - Math.abs(influences[a]!)).slice(0, VOICES);
    voices.forEach((shape, i) => {
      morphs.value[i * 2] = shape;
      morphs.value[i * 2 + 1] = influences[shape]!;
    });
    morphCount.value = voices.length;
    morphPoints.value = points;
    this.texture = sheet.texture;
  }

  private of(geometry: BufferGeometry): Morph {
    const { morphAttributes, attributes, morphTargetsRelative: relative } = geometry;
    const shapes = [morphAttributes.position!, morphAttributes.normal ?? []];
    const homes = [attributes.position, attributes.normal];
    const versions = [Number(relative), ...[...homes, ...shapes.flat()].map((a) => (a ? versionOf(a) : -1))];
    const known = this.all.get(geometry);
    if (known && known.versions.length === versions.length && known.versions.every((v, i) => v === versions[i])) return known;
    const points = attributes.position!.count;
    const lines = Math.ceil((shapes[0]!.length * 2 * points) / LINE);
    const numbers = new Float32Array(lines * LINE * 4);
    shapes.forEach((list, kind) =>
      list.forEach((shape, i) => {
        // A shape that says where the points are, and not how far they go, is taken as the way from here to there.
        const home = relative ? undefined : homes[kind];
        for (let k = 0; k < Math.min(shape.count, points); k++) {
          const at = ((i * 2 + kind) * points + k) * 4;
          numbers[at] = shape.getX(k) - (home?.getX(k) ?? 0);
          numbers[at + 1] = shape.getY(k) - (home?.getY(k) ?? 0);
          numbers[at + 2] = shape.getZ(k) - (home?.getZ(k) ?? 0);
        }
      }),
    );
    const sheet = known?.sheet ?? new Sheet<Float32Array>(this.gl, this.state, "Float32Array", 4);
    if (sheet.lines !== lines) sheet.open(lines);
    sheet.write(numbers, 0, lines);
    if (!known) geometry.addEventListener("dispose", this.forget);
    const morph = { sheet, points, versions };
    this.all.set(geometry, morph);
    return morph;
  }

  private readonly forget = ({ target }: { target: unknown }): void => {
    const geometry = target as BufferGeometry;
    geometry.removeEventListener("dispose", this.forget);
    this.all.get(geometry)?.sheet.dispose();
    this.all.delete(geometry);
  };
}
