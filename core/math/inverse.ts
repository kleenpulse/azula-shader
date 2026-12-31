import type { Matrix4Tuple } from "./matrix4.ts";

/** Changes the numbers of a `Matrix4` into those of the way back. All zeros where there is none, because everything has been squashed flat. */
export function invert(e: Matrix4Tuple): void {
  // prettier-ignore
  const n11 = e[0], n12 = e[4], n13 = e[8], n14 = e[12],
    n21 = e[1], n22 = e[5], n23 = e[9], n24 = e[13],
    n31 = e[2], n32 = e[6], n33 = e[10], n34 = e[14],
    n41 = e[3], n42 = e[7], n43 = e[11], n44 = e[15];
  // The 2×2 determinants of the left and the right half (David Eberly, "The Laplace Expansion Theorem").
  // prettier-ignore
  const l1 = n11 * n22 - n21 * n12, l2 = n11 * n32 - n31 * n12, l3 = n11 * n42 - n41 * n12,
    l4 = n21 * n32 - n31 * n22, l5 = n21 * n42 - n41 * n22, l6 = n31 * n42 - n41 * n32,
    r1 = n13 * n24 - n23 * n14, r2 = n13 * n34 - n33 * n14, r3 = n13 * n44 - n43 * n14,
    r4 = n23 * n34 - n33 * n24, r5 = n23 * n44 - n43 * n24, r6 = n33 * n44 - n43 * n34;
  const determinant = l1 * r6 - l2 * r5 + l3 * r4 + l4 * r3 - l5 * r2 + l6 * r1;
  if (determinant === 0) {
    e.fill(0);
    return;
  }
  const s = 1 / determinant;
  e[0] = (n22 * r6 - n32 * r5 + n42 * r4) * s;
  e[1] = (n31 * r5 - n21 * r6 - n41 * r4) * s;
  e[2] = (n24 * l6 - n34 * l5 + n44 * l4) * s;
  e[3] = (n33 * l5 - n23 * l6 - n43 * l4) * s;
  e[4] = (n32 * r3 - n12 * r6 - n42 * r2) * s;
  e[5] = (n11 * r6 - n31 * r3 + n41 * r2) * s;
  e[6] = (n34 * l3 - n14 * l6 - n44 * l2) * s;
  e[7] = (n13 * l6 - n33 * l3 + n43 * l2) * s;
  e[8] = (n12 * r5 - n22 * r3 + n42 * r1) * s;
  e[9] = (n21 * r3 - n11 * r5 - n41 * r1) * s;
  e[10] = (n14 * l5 - n24 * l3 + n44 * l1) * s;
  e[11] = (n23 * l3 - n13 * l5 - n43 * l1) * s;
  e[12] = (n22 * r2 - n12 * r4 - n32 * r1) * s;
  e[13] = (n11 * r4 - n21 * r2 + n31 * r1) * s;
  e[14] = (n24 * l2 - n14 * l4 - n34 * l1) * s;
  e[15] = (n13 * l4 - n23 * l2 + n33 * l1) * s;
}
