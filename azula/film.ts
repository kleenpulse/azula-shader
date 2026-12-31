import { crop } from "./h264.ts";
import { mp4, type Piece, type Reel } from "./mp4.ts";
import { createShow } from "./show.ts";
import type { Show, ShowOptions } from "./showtypes.ts";
import { smooth } from "./ease.ts";
import type { Beat } from "./types.ts";

export interface FilmOptions extends Omit<ShowOptions, "into" | "still" | "sound" | "controls" | "at"> {
  /** Size of the picture in points, 1920 by 1080 if nobody says otherwise. Both have to be even. */
  width?: number;
  height?: number;
  /** Pictures per second, 60 if nobody says otherwise. */
  fps?: number;
  /** Seconds for which the story stands at a beat: for all of them, or for each. The default is 2.6, and 4.5 for the last one. */
  wait?: number | ((beat: Beat, last: boolean) => number);
  /** Bits per second. The default suits the size. */
  bitrate?: number;
  /** Hears from time to time how much of it is done, 0…1. */
  onProgress?(share: number): void;
  /** Ends it early. The promise is broken then. */
  signal?: AbortSignal;
}

/** Seconds in which the film comes out of the dark, and goes back into it. */
const OPENS = 0.8;
const CLOSES = 1.1;
/** After so many seconds there is a picture that does not need the ones before it, so that a player can jump there. */
const JUMP = 2;
/** So many pictures may wait for the encoder. */
const QUEUE = 6;
/** Pictures are packed in blocks of so many points, across and down. */
const BLOCK = 16;
/** Some graphics cards take so many rows for 1,080, whatever they are told, and leave the last eight empty. */
const CURSED = 1088;
/** Bits for each point of a picture. For 1080p with 60 pictures per second that makes 15 million per second. */
const BITS = 0.12;

/** The numbers that ITU-T H.273 has for what the browser calls by name. */
const PRIMARIES: Record<string, number> = { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9, smpte432: 12 };
const TRANSFER: Record<string, number> = { bt709: 1, smpte170m: 6, linear: 8, "iec61966-2-1": 13, pq: 16, hlg: 18 };
const MATRIX: Record<string, number> = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6, "bt2020-ncl": 9 };

/**
 * Takes a picture of the words over a show. They are part of the page, and no page lets itself be photographed. But a drawing may have a
 * piece of a page in it, and a drawing can be painted. Typefaces have to be on the computer: a drawing does not load any.
 */
function photographer(show: Show, width: number, height: number): () => Promise<HTMLImageElement | null> {
  const { root } = show;
  const host = root.querySelector(".type")!;
  const rules = [...document.styleSheets].flatMap((sheet) => {
    try {
      return [...sheet.cssRules].map((rule) => rule.cssText);
    } catch {
      // A sheet from elsewhere does not let anybody read it.
      return [];
    }
  });
  // The parser knows what an element inside a drawing is, and whoever writes it down again says so.
  const sheet = document.createElement("template");
  const { clientWidth: w, clientHeight: h } = root;
  sheet.innerHTML = `<svg width="${width}" height="${height}" viewBox="0 0 ${w} ${h}"><foreignObject width="${w}" height="${h}"></foreignObject></svg>`;
  const drawing = sheet.content.firstElementChild!;
  const frame = root.cloneNode() as HTMLElement;
  frame.style.background = "none";
  const words = host.cloneNode() as HTMLElement;
  frame.append(Object.assign(document.createElement("style"), { textContent: rules.join("\n") }), words);
  drawing.firstElementChild!.append(frame);
  const writer = new XMLSerializer();
  let last = "";
  let image: HTMLImageElement | null = null;
  return async () => {
    const seen = [...host.children].filter((it) => (it as HTMLElement).style.visibility === "visible");
    const now = seen.map((it) => it.outerHTML).join("");
    if (now === last) return image;
    last = now;
    image = null;
    if (now) {
      words.replaceChildren(...seen.map((it) => it.cloneNode(true)));
      image = new Image();
      image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(writer.serializeToString(drawing))}`;
      await image.decode();
    }
    return image;
  };
}

/** The first of these ways to pack pictures that the browser knows for this size. */
async function encoding(width: number, height: number, framerate: number, bitrate: number): Promise<VideoEncoderConfig> {
  if (typeof VideoEncoder === "undefined") throw new Error("This browser cannot make films: it has no VideoEncoder.");
  // High, main and plain profile, each for sizes up to 4K, 1080p and less.
  for (const profile of ["6400", "4d00", "42e0"])
    for (const level of ["34", "33", "2a", "28", "1f"]) {
      const config: VideoEncoderConfig = {
        codec: `avc1.${profile}${level}`,
        width,
        height,
        framerate,
        bitrate,
        latencyMode: "quality",
        avc: { format: "avc" },
      };
      const { supported } = await VideoEncoder.isConfigSupported(config).catch(() => ({ supported: false }));
      if (supported) return config;
    }
  throw new Error(`This browser cannot make a film of ${width} by ${height} points in H.264.`);
}

/**
 * Plays a show once from its first beat to its last, and gives it back as a film (MP4). Every picture is drawn for its own moment,
 * however long that takes: none is missing, on any computer, at any size. The words are in it, sounds are not.
 *
 *   const blob = await film({ beats, scenes, width: 1920, height: 1080, fps: 60 });
 */
export async function film(o: FilmOptions): Promise<Blob> {
  const { width = 1920, height = 1080, fps = 60, onProgress = () => {}, signal } = o;
  if (width % 2 || height % 2) throw new Error("The width and the height of a film have to be even numbers.");
  const wide = Math.ceil(width / BLOCK) * BLOCK;
  let high = Math.ceil(height / BLOCK) * BLOCK;
  if (high === CURSED) high += BLOCK;
  const config = await encoding(wide, high, fps, o.bitrate ?? Math.round(width * height * fps * BITS));
  // It is as large as the film, beside the page where nobody sees it.
  const place = document.body.appendChild(document.createElement("div"));
  const finer = Math.min(devicePixelRatio || 1, 2);
  place.style.cssText = `position: fixed; left: 200vw; top: 0; width: ${width / finer}px; height: ${height / finer}px; contain: strict`;
  const show = createShow({ ...o, into: place, still: true, sound: false, controls: false });
  const pieces: Piece[] = [];
  let known: Omit<Reel, "pieces"> | null = null;
  let failed: unknown = null;
  const encoder = new VideoEncoder({
    output(chunk, about) {
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      pieces.push({ data, whole: chunk.type === "key", turn: Math.round((chunk.timestamp * fps) / 1e6) });
      const { description, colorSpace } = about?.decoderConfig ?? {};
      if (!description) return;
      const { primaries, transfer, matrix, fullRange } = colorSpace ?? {};
      const colour = {
        primaries: PRIMARIES[primaries ?? ""] ?? 1,
        transfer: TRANSFER[transfer ?? ""] ?? 1,
        matrix: MATRIX[matrix ?? ""] ?? 1,
        full: !!fullRange,
      };
      const bytes = ArrayBuffer.isView(description)
        ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength)
        : new Uint8Array(description);
      known = { width, height, fps, description: crop(bytes, wide - width, high - height), colour };
    },
    error(e) {
      failed = e;
    },
  });
  try {
    await show.ready;
    encoder.configure(config);
    const { director, timeline, stage, type, pointer } = show;
    const photograph = photographer(show, width, height);
    const paper = new OffscreenCanvas(wide, high);
    const brush = paper.getContext("2d", { alpha: false })!;
    brush.imageSmoothingQuality = "high";
    const stays = (i: number) => (typeof o.wait === "function" ? o.wait(timeline.beats[i]!, i === director.end) : (o.wait ?? (i === director.end ? 4.5 : 2.6)));
    let whole = 0;
    for (let i = 0; i <= director.end; i++) whole += timeline.beats[i]!.move + stays(i);
    // Every move takes a little longer than it says, because it sets off and comes to rest gently.
    const guess = whole + director.end * 0.35;
    director.seek(0, 0);
    director.hold = Infinity;
    for (const scene of stage.scenes.values()) scene.reset?.();
    stage.post.still();
    let closing = Infinity;
    for (let i = 0; closing > 0; i++) {
      signal?.throwIfAborted();
      if (failed) throw failed;
      const { waiting, stood, target, end } = director;
      if (waiting && target === end) closing = stays(end) - stood.secs;
      else if (waiting && stood.secs >= stays(target)) director.next(true);
      const dark = 1 - smooth(Math.min(1, i / fps / OPENS)) * smooth(Math.min(1, Math.max(0, closing / CLOSES)));
      stage.draw(stage.frame(director.T, director.life, i ? 1 / fps : 0, director.rate, pointer), Math.max(dark, director.fade));
      // At once, because the canvas is empty as soon as the page has had a moment to itself.
      const { canvas } = show;
      brush.drawImage(canvas, 0, 0, width, height);
      // What the last blocks have too much goes on like the edge, so that nothing else can shine through there.
      if (high > height) brush.drawImage(canvas, 0, canvas.height - 1, canvas.width, 1, 0, height, width, high - height);
      if (wide > width) brush.drawImage(canvas, canvas.width - 1, 0, 1, canvas.height, width, 0, wide - width, height);
      type.update(director.T, (id) => stage.scenes.get(id), 1 - Math.max(dark, director.fade), director.stood);
      const words = await photograph();
      if (words) brush.drawImage(words, 0, 0, width, height);
      const picture = new VideoFrame(paper, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
      encoder.encode(picture, { keyFrame: i % Math.round(JUMP * fps) === 0 });
      picture.close();
      while (encoder.encodeQueueSize > QUEUE && !failed) await new Promise((go) => encoder.addEventListener("dequeue", go, { once: true }));
      if (i % 10 === 0) onProgress(Math.min(0.99, i / fps / guess));
      director.tick(1 / fps);
    }
    await encoder.flush();
    if (failed || !known) throw failed ?? new Error("The browser has not said how its film can be read.");
    onProgress(1);
    return mp4({ ...(known as Omit<Reel, "pieces">), pieces });
  } finally {
    if (encoder.state !== "closed") encoder.close();
    show.dispose();
    place.remove();
  }
}
