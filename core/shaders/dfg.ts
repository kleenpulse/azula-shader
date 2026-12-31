import { HalfFloatType, LinearFilter, RGFormat } from "../constants.ts";
import { fromHalfFloat, toHalfFloat } from "../math/datautils.ts";
import { DataTexture } from "../textures/kinds.ts";

const SIZE = 16;
/** So many facets are thrown for each number. three.js throws the very same ones, so the same numbers come out. */
const TRIES = 4096;

/**
 * What share of the light from everywhere a surface of GGX facets sends towards the eye, taken apart as in Karis, "Real Shading
 * in Unreal Engine 4" (2013): F0 times the first number plus F90 times the second. `NH` holds the cosine between each facet and
 * the normal, `VX` how far the facet leans towards the eye, and `NV` is the cosine between the normal and the eye.
 */
function share(NH: Float64Array, VX: Float64Array, a2: number, NV: number): [f0: number, f90: number] {
  const sinNV = Math.sqrt(1 - NV * NV);
  const gv = Math.sqrt(a2 + (1 - a2) * NV * NV);
  let all = 0;
  let grazing = 0;
  for (let i = 0; i < TRIES; i++) {
    const nh = NH[i]!;
    const vh = sinNV * VX[i]! + NV * nh;
    const nl = 2 * vh * nh - NV;
    if (nl <= 0) continue;
    // What is left of the BRDF, with the masking that the shaders use, after dividing it by how often such a facet comes up.
    const seen = (2 * nl * vh) / (nh * (nl * gv + NV * Math.sqrt(a2 + (1 - a2) * nl * nl)));
    const miss = 1 - vh;
    const miss2 = miss * miss;
    all += seen;
    grazing += seen * miss2 * miss2 * miss;
  }
  return [(all - grazing) / TRIES, grazing / TRIES];
}

/** The nearest number that fits into 16 bits. */
function half(value: number): number {
  const below = toHalfFloat(value);
  return value - fromHalfFloat(below) < fromHalfFloat(below + 1) - value ? below : below + 1;
}

/** Roughness runs along a row, the cosine between normal and eye from row to row. */
function integrate(): Uint16Array {
  const table = new Uint16Array(2 * SIZE * SIZE);
  // Hammersley points fill a square evenly: a number, and the same number with its bits the other way round.
  const turned = new Float64Array(TRIES);
  for (let i = 1; i < TRIES; i++) turned[i] = (turned[i >> 1]! + (i & 1)) / 2;
  const sine = turned.map((turn) => Math.sin(2 * Math.PI * turn));
  const NH = new Float64Array(TRIES);
  const VX = new Float64Array(TRIES);
  for (let column = 0; column < SIZE; column++) {
    const a2 = ((column + 0.5) / SIZE) ** 4;
    for (let i = 0; i < TRIES; i++) {
      const x = i / TRIES;
      const nh2 = (1 - x) / (1 + (a2 - 1) * x);
      NH[i] = Math.sqrt(nh2);
      VX[i] = Math.sqrt(1 - nh2) * sine[i]!;
    }
    for (let row = 0; row < SIZE; row++) table.set(share(NH, VX, a2, (row + 0.5) / SIZE).map(half), 2 * (row * SIZE + column));
  }
  return table;
}

let table: DataTexture | undefined;

/** The table that the shaders of rough and of shiny materials read as `dfgLUT`. It is worked out once, when it is first needed. */
export function dfgTable(): DataTexture {
  if (!table) {
    table = new DataTexture(integrate(), SIZE, SIZE, RGFormat, HalfFloatType);
    table.name = "DFG_LUT";
    table.minFilter = table.magFilter = LinearFilter;
    table.needsUpdate = true;
  }
  return table;
}
