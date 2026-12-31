import { BufferAttribute, BufferGeometry, CanvasTexture, LinearFilter, LinearMipmapLinearFilter, Vector3 } from "../core/index.ts";

let face = "Castoro, Georgia, serif";
/** The typeface of all words in the picture that do not name one of their own, as CSS writes it. Set it before the first scene is built. */
export const setTypeface = (name: string): void => {
  face = name;
};
export const typeface = (): string => face;

/** Words drawn into a picture, for type that belongs to the world: on paper, on water, in the air. */
export interface WordsPicture {
  texture: CanvasTexture;
  /** Size in em (the height of the font). */
  width: number;
  height: number;
  /** Baseline, in em from the top. */
  baseline: number;
  /** Left edge of the first letter, in em from the left. */
  left: number;
}

export interface WordsOptions {
  /** Pixels per em. */
  px?: number;
  italic?: boolean;
  color?: string;
  /** A second colour for commas and full stops. */
  accent?: string;
  /** Empty space round the words, in em. */
  pad?: number;
  /** Letter spacing in em. */
  spacing?: number;
  /** Line height in em, for text with line breaks. */
  leading?: number;
  align?: "left" | "center" | "right";
  /** Typeface, as CSS writes it. Left out, the one set with `setTypeface`. */
  font?: string;
}

/** Draws white words on nothing (use the alpha, or multiply by a colour). Their typeface has to be loaded by then. */
export function words(text: string, o: WordsOptions = {}): WordsPicture {
  const px = o.px ?? 256;
  const pad = o.pad ?? 0.2;
  const lines = text.split("\n");
  const c = document.createElement("canvas");
  const g = c.getContext("2d")!;
  const set = () => {
    g.font = `${o.italic ? "italic " : ""}${px}px ${o.font ?? face}`;
    g.letterSpacing = `${(o.spacing ?? -0.012) * px}px`;
    g.textBaseline = "alphabetic";
  };
  set();
  const wide = lines.map((l) => g.measureText(l).width / px);
  const w = Math.max(...wide);
  const leading = o.leading ?? 1.1;
  const width = w + pad * 2;
  const height = 1.1 + leading * (lines.length - 1) + pad * 2;
  c.width = Math.ceil(width * px);
  c.height = Math.ceil(height * px);
  set();
  const baseline = pad + 0.82;
  lines.forEach((l, i) => {
    let x = o.align === "center" ? (width - wide[i]!) / 2 : o.align === "right" ? width - pad - wide[i]! : pad;
    const y = (baseline + i * leading) * px;
    const parts = o.accent ? l.split(/([,.]+)/).filter(Boolean) : [l];
    for (const part of parts) {
      g.fillStyle = o.accent && /^[,.]+$/.test(part) ? o.accent : (o.color ?? "#fff");
      g.fillText(part, x * px, y);
      x += g.measureText(part).width / px;
    }
  });
  const texture = new CanvasTexture(c);
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = 8;
  return { texture, width, height, baseline, left: pad };
}

/**
 * A strip that carries a line of words along any path: round a circle, down a spiral, along a wire.
 * `path(s, at, up)` fills in where the baseline is, `s` em along it, and which way the letters stand there.
 * Use it with the texture from `words()`; the strip is as long as the picture is wide.
 */
export function ribbon(
  pic: WordsPicture,
  size: number,
  path: (s: number, at: Vector3, up: Vector3) => void,
  segments = Math.ceil(pic.width * 6),
): BufferGeometry {
  const pos = new Float32Array((segments + 1) * 2 * 3);
  const uv = new Float32Array((segments + 1) * 2 * 2);
  const index: number[] = [];
  const at = new Vector3();
  const up = new Vector3();
  for (let i = 0; i <= segments; i++) {
    const s = (i / segments) * pic.width;
    path(s, at, up);
    up.normalize();
    const above = pic.baseline * size;
    const below = (pic.height - pic.baseline) * size;
    pos.set([at.x + up.x * above, at.y + up.y * above, at.z + up.z * above, at.x - up.x * below, at.y - up.y * below, at.z - up.z * below], i * 6);
    uv.set([i / segments, 1, i / segments, 0], i * 4);
    if (i < segments) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setAttribute("uv", new BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Where a piece of text puts its next letter, and the exact round shape of the full stop, in em. */
export function measure(text: string, italic = false, font = face): { width: number; dot: { x: number; y: number; r: number } } {
  const g = document.createElement("canvas").getContext("2d")!;
  g.font = `${italic ? "italic " : ""}400px ${font}`;
  g.letterSpacing = "-4.8px";
  const width = g.measureText(text).width / 400;
  const d = g.measureText(".");
  const left = -d.actualBoundingBoxLeft / 400;
  const right = d.actualBoundingBoxRight / 400;
  const top = d.actualBoundingBoxAscent / 400;
  const bottom = -d.actualBoundingBoxDescent / 400;
  return { width, dot: { x: width + (left + right) / 2, y: (top + bottom) / 2, r: (right - left + top - bottom) / 4 } };
}
