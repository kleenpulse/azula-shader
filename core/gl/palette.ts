import { BackSide } from "../constants.ts";
import { BUMPS, COLOUR, FILM, GLOW, METAL, RELIEF, SHEEN, SHINE, type Stored } from "../materials/settings.ts";
import { places } from "../objects/places.ts";
import type { State } from "./state.ts";
import { Atlas, LINE, type Shared } from "./table.ts";

/** So many numbers stand in the table for each material: eight places of four. The shaders know where which one is. */
const COAT = 32;
/** So many stand in one line of it. */
const WIDE = LINE * 4;
/** There will never be so many materials. */
const MOST = 2 ** 24;

/** What stands there for a colour or for bumps that somebody has taken away. */
const none = { r: 0, g: 0, b: 0, x: 0, y: 0 };

/** Everything in which materials of one kind may differ, for all of them in one table. */
export class Palette implements Shared {
  readonly table: Atlas;
  numbers = new Float32Array(WIDE);
  /** When each line of the table was written. */
  rows = new Float64Array(1);
  /** What is written down now is newer than everything that has been sent. */
  private now = places.look();
  /** How many places for materials have ever been given away. */
  count = 0;
  /** For each of them the kind of whoever has it (see `Coat.kind`), or -1 for nobody, and how many have had it before. */
  readonly kinds: number[] = [];
  private readonly turns: number[] = [];
  private readonly free: number[] = [];
  /** The place of a material that is gone is given to another one, unless that has been done already. */
  private readonly gone = new FinalizationRegistry<number>((ticket) => {
    const row = ticket % MOST;
    if (this.turns[row] === (ticket - row) / MOST) this.give(row);
  });

  constructor(gl: WebGL2RenderingContext, state: State) {
    this.table = new Atlas(gl, state, this, WIDE / COAT);
  }

  /** Brings to the card what has been written since the last time. */
  send(): void {
    this.table.send();
    this.now = places.look();
  }

  take(coat: WeakKey): number {
    const row = this.free.pop() ?? this.count++;
    const turn = (this.turns[row] ??= 0);
    this.gone.register(coat, turn * MOST + row);
    const { numbers, rows } = this;
    if (this.count * COAT > numbers.length) {
      this.numbers = new Float32Array(numbers.length * 2);
      this.numbers.set(numbers);
      this.rows = new Float64Array(rows.length * 2);
      this.rows.set(rows);
    }
    return row;
  }
  give(row: number): void {
    this.turns[row]!++;
    this.kinds[row] = -1;
    this.free.push(row);
  }

  /** With `rare`, it has something that few have. */
  write(row: number, m: Stored, rare: boolean): void {
    this.put(row, COLOUR, m);
    this.put(row, METAL, m);
    if (rare || m._dashSize !== undefined) this.put(row, RELIEF, m);
    // Only what looks some way has bumps, and only what is lit has the rest.
    if (m._normalScale === undefined) return;
    this.put(row, BUMPS, m);
    if (m._emissiveIntensity === undefined) return;
    this.put(row, GLOW, m);
    if (m._specularColor || m._specular) this.put(row, SHINE, m);
    if (!rare || m._sheen === undefined) return;
    this.put(row, SHEEN, m);
    this.put(row, FILM, m);
  }
  /** Four numbers that stand together. The shaders know each of them by its place: see `crowd.ts` there. */
  put(row: number, group: number, m: Stored): void {
    const at = row * COAT + group * 4;
    if (group === COLOUR) {
      const { r, g, b } = m._color ?? none;
      this.set(at, r, g, b, m._opacity);
    } else if (group === GLOW) {
      const { r, g, b } = m._emissive ?? none;
      const strength = m._emissiveIntensity!;
      this.set(at, r * strength, g * strength, b * strength, m._roughness ?? 0);
    } else if (group === METAL) {
      // What is lit is never turned.
      this.set(at, m._metalness ?? m._rotation ?? 0, m._alphaTest, m._aoMapIntensity ?? 0, m._clearcoat ?? 0);
    } else if (group === BUMPS) {
      const { x, y } = m._normalScale ?? none;
      // Seen from behind, bumps are hollows.
      const turned = m._side === BackSide ? -1 : 1;
      this.set(at, x * turned, y * turned, m._clearcoatRoughness ?? 0, m._ior ?? 0);
    } else if (group === SHINE) {
      const { r, g, b } = m._specularColor ?? m._specular ?? none;
      this.set(at, r, g, b, m._specularIntensity ?? Math.max(m._shininess!, 1e-4));
    } else if (group === SHEEN) {
      const { r, g, b } = m._sheenColor ?? none;
      const much = m._sheen!;
      this.set(at, r * much, g * much, b * much, m._sheenRoughness!);
    } else if (group === FILM) {
      if (m._iridescence! > 0) return this.set(at, m._iridescence!, m._iridescenceIOR!, m._iridescenceThicknessMinimum!, m._iridescenceThicknessMaximum!);
      const { x, y } = m._clearcoatNormalScale ?? none;
      const turned = m._side === BackSide ? -1 : 1;
      const [strong, way] = [m._anisotropy!, m._anisotropyRotation!];
      if (strong > 0) this.set(at, strong * Math.cos(way), strong * Math.sin(way), x * turned, y * turned);
      else this.set(at, m._diffuseRoughness!, m._retroreflectivity!, x * turned, y * turned);
    } else if (m._dashSize !== undefined) this.set(at, m._scale!, m._dashSize, m._dashSize + m._gapSize!, 0);
    else {
      const bumps = m._bumpScale ?? 0;
      this.set(at, m._lightMapIntensity ?? 0, m._displacementScale ?? 0, m._displacementBias ?? 0, m._side === BackSide ? 0 - bumps : bumps);
    }
  }
  private set(at: number, a: number, b: number, c: number, d: number): void {
    const { numbers } = this;
    // The table is less exact than what is written into it.
    if (numbers[at] === Math.fround(a) && numbers[at + 1] === Math.fround(b) && numbers[at + 2] === Math.fround(c) && numbers[at + 3] === Math.fround(d))
      return;
    numbers[at] = a;
    numbers[at + 1] = b;
    numbers[at + 2] = c;
    numbers[at + 3] = d;
    this.rows[(at / WIDE) | 0] = this.now;
  }
}
