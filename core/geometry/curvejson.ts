import { Vector2 } from "../math/vector2.ts";
import { Vector3 } from "../math/vector3.ts";
import { about, type Plain } from "../stock.ts";
import type { Curve, CurvePoint } from "./curve.ts";

/** All that the curves of the engine are made of: single points, and numbers, words or yes and no. */
const POINTS = ["v0", "v1", "v2", "v3", "currentPoint"];
const PLAIN = ["autoClose", "closed", "curveType", "tension", "aX", "aY", "xRadius", "yRadius", "aStartAngle", "aEndAngle", "aClockwise", "aRotation", "uuid"];
/** Whatever consists of other curves. */
const PARTS = ["curves", "holes"];

export function writeCurve(curve: Curve<CurvePoint>): Plain {
  const mine = curve as unknown as Plain;
  const json: Plain = { metadata: about("Curve"), arcLengthDivisions: curve.arcLengthDivisions, type: curve.type };
  for (const name of POINTS) if (name in mine) json[name] = mine[name].toArray();
  for (const name of PLAIN) if (name in mine) json[name] = mine[name];
  if ("points" in mine) json.points = mine.points.map((point: Vector2) => point.toArray());
  for (const name of PARTS) if (name in mine) json[name] = mine[name].map((part: Curve<CurvePoint>) => part.toJSON());
  return json;
}

/** Takes over everything but the curves that it consists of. */
export function readCurve(curve: Curve<CurvePoint>, json: Plain): void {
  const mine = curve as unknown as Plain;
  curve.arcLengthDivisions = json.arcLengthDivisions;
  curve.cacheArcLengths = null;
  for (const name of POINTS) if (name in mine && json[name]) mine[name].fromArray(json[name]);
  for (const name of PLAIN) if (name in mine && json[name] !== undefined) mine[name] = json[name];
  if ("points" in mine) mine.points = json.points.map((point: number[]) => (point.length > 2 ? new Vector3() : new Vector2()).fromArray(point));
}
