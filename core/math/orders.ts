/** Which axis is turned about first, second and third. "XYZ" turns about the object's own x, then about its y as it lies by then, then about its z. */
export type EulerOrder = "XYZ" | "YXZ" | "ZXY" | "ZYX" | "YZX" | "XZY";

/**
 * The same as numbers: the first, second and third axis (0 is x), and 1 where they follow each other as x, y, z do, −1 where they run
 * the other way round. With them one formula serves all six orders.
 */
export const ORDERS: Record<EulerOrder, { readonly i: number; readonly j: number; readonly k: number; readonly sign: number }> = {
  XYZ: { i: 0, j: 1, k: 2, sign: 1 },
  YZX: { i: 1, j: 2, k: 0, sign: 1 },
  ZXY: { i: 2, j: 0, k: 1, sign: 1 },
  XZY: { i: 0, j: 2, k: 1, sign: -1 },
  YXZ: { i: 1, j: 0, k: 2, sign: -1 },
  ZYX: { i: 2, j: 1, k: 0, sign: -1 },
};
