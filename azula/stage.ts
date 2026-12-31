import {
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  LinearSRGBColorSpace,
  UnsignedByteType,
  WebGLRenderer,
  WebGLRenderTarget,
} from "../core/index.ts";
import { createAssets, type Assets, type AssetsOptions } from "./assets.ts";
import { createCardClock } from "./cardclock.ts";
import { clamp, range } from "./ease.ts";
import { visible } from "./finish.ts";
import type { Memory } from "./memory.ts";
import { createPost, mixLook, type Post } from "./post.ts";
import type { Timeline } from "./timeline.ts";
import { defaultLook, type Frame, type Pointer, type SceneContext, type SceneFactory, type StageScene } from "./types.ts";

/** One picture's time for the page to live in. A window that is minimised draws none, and must not wait for one. */
const breath = () =>
  new Promise<void>((go) => {
    requestAnimationFrame(() => go());
    setTimeout(go, 120);
  });

export const newPointer = (): Pointer => ({ x: 0, y: 0, sx: 0, sy: 0, vx: 0, vy: 0, down: false, dragX: 0, dragY: 0, presence: 0 });

export interface Stage {
  renderer: WebGLRenderer;
  assets: Assets;
  post: Post;
  scenes: Map<string, StageScene>;
  /**
   * Builds scenes, compiles their shaders and draws each of their stops once, so that nothing is seen for the first
   * time in front of the audience. Can be called again for more scenes while the first ones are already on screen.
   * With `moves`, moments between the stops are drawn once as well, for things that are only seen on the way.
   */
  load(ids: string[], progress?: (share: number) => void, moves?: boolean): Promise<void>;
  /** Every scene the beats use, in order. */
  readonly ids: string[];
  /** What one picture costs at full size, in ms, measured while loading: the dearest few stops count. */
  readonly cost: number;
  /** What the graphics card needed for one of the last pictures, in ms, or null when the browser does not tell. */
  readonly card: number | null;
  /** What it needs now for the beat on show, as a share of what it needed for the same beat while loading. Null when nobody knows. */
  readonly strain: number | null;
  /** What the graphics card is called. */
  readonly name: string;
  resize(): void;
  setScale(s: number): void;
  scale: number;
  frame(T: number, life: number, dt: number, rate: number, pointer: Pointer): Frame;
  /** Draws one moment. `last` is called when all that is left to do is to put it where it belongs. */
  draw(f: Frame, fade: number, target?: WebGLRenderTarget | null, last?: () => void): void;
  /** The same on the screen, and now and then with a look at the clock of the graphics card. */
  show(f: Frame, fade: number): void;
  /** The scenes on screen at a story time: the one leaving, the one arriving, and how far along. */
  cast(T: number): { a: string; b: string | null; p: number };
  /** Lets go of the graphics card for good. Whatever is still being loaded is left where it is. */
  dispose(): void;
}

export interface StageOptions {
  timeline: Timeline;
  memory: Memory;
  factories: Record<string, SceneFactory>;
  play: SceneContext["play"];
  go?: SceneContext["go"];
  /** Only these scenes are built (for working on one at a time). */
  only?: string[];
  /** Where the files come from. */
  assets?: AssetsOptions;
}

/** Tallest picture drawn inside. The canvas itself can be larger. */
const TALLEST = 1080;

export function createStage(canvas: HTMLCanvasElement, o: StageOptions): Stage {
  const { timeline, memory } = o;
  const renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, stencil: false, depth: false, powerPreference: "high-performance" });
  renderer.outputColorSpace = LinearSRGBColorSpace;
  renderer.info.autoReset = false;
  renderer.setPixelRatio(1);
  const gl = renderer.getContext();
  const clock = createCardClock(gl);
  const who = gl.getExtension("WEBGL_debug_renderer_info");
  // "ANGLE (NVIDIA, NVIDIA Quadro RTX 3000 (0x00001F36) Direct3D11 vs_5_0 ps_5_0, D3D11)" is more than anyone wants to read.
  const name = String(who ? gl.getParameter(who.UNMASKED_RENDERER_WEBGL) : "")
    .replace(/^ANGLE \([^,]*, /, "")
    .replace(/ (\(0x|Direct3D|OpenGL|Metal|Vulkan).*$/, "");
  const assets = createAssets(renderer, o.assets);
  const post = createPost(renderer);
  const scenes = new Map<string, StageScene>();
  const shots = new Map<string, WebGLRenderTarget>();
  const drawn = new Set<string>();
  const costs = new Map<string, number>();
  const look = defaultLook();
  let W = 1920;
  let H = 1080;
  let scale = 1;
  let card: number | null = null;
  const strains: number[] = [];
  let drawnLive = 0;
  let over = false;

  const ctx: SceneContext = {
    renderer,
    assets,
    timeline,
    memory,
    play: o.play,
    go: o.go ?? (() => {}),
    snapshot(beat, height = 576) {
      let rt = shots.get(beat);
      if (!rt) {
        rt = new WebGLRenderTarget(Math.round((height * 16) / 9), height, { type: UnsignedByteType, depthBuffer: false, generateMipmaps: true });
        rt.texture.minFilter = LinearMipmapLinearFilter;
        rt.texture.magFilter = LinearFilter;
        shots.set(beat, rt);
      }
      return rt.texture;
    },
  };

  const cast = (T: number) => {
    let i = timeline.stop.findIndex((s) => T <= s + 1e-6);
    if (i < 0) i = timeline.beats.length - 1;
    const b = timeline.beats[i]!;
    const prev = timeline.beats[i - 1];
    if (!prev || prev.scene === b.scene) return { a: b.scene, b: null, p: 0 };
    const h = b.handover ?? { at: 0.4, secs: 0.8, how: "dissolve" as const };
    const from = timeline.start[i]! + b.move * h.at;
    if (T < from) return { a: prev.scene, b: null, p: 0 };
    if (h.how === "cut" || T >= from + h.secs) return { a: b.scene, b: null, p: 0 };
    return { a: prev.scene, b: b.scene, p: clamp((T - from) / h.secs) };
  };

  const handover = (T: number) => {
    let i = timeline.stop.findIndex((s) => T <= s + 1e-6);
    if (i < 0) i = timeline.beats.length - 1;
    return timeline.beats[i]!.handover;
  };

  const internal = () => {
    const h = Math.min(H, TALLEST) * scale;
    return [Math.max(2, Math.round((h * W) / H)), Math.max(2, Math.round(h))] as const;
  };

  const stage: Stage = {
    renderer,
    assets,
    post,
    scenes,
    get scale() {
      return scale;
    },
    get card() {
      return card;
    },
    get strain() {
      return strains.length < 9 ? null : [...strains].sort((x, y) => x - y)[4]!;
    },
    name,
    cast,
    frame(T, life, dt, rate, pointer) {
      return {
        T,
        life,
        dt,
        rate,
        s: (id) => timeline.s(T, id),
        p: (id) => timeline.p(T, id),
        since: (id) => timeline.since(T, id),
        pointer,
        w: W,
        h: H,
        aspect: W / H,
      };
    },
    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      // The style sheet of the page says how large the picture is.
      W = Math.max(2, Math.round((canvas.clientWidth || window.innerWidth) * dpr));
      H = Math.max(2, Math.round((canvas.clientHeight || window.innerHeight) * dpr));
      // Beyond 1440 lines the eye gains nothing from the grade, and the graphics card loses a lot.
      const cap = Math.min(1, 1440 / H);
      renderer.setSize(Math.round(W * cap), Math.round(H * cap), false);
      const [w, h] = internal();
      post.setSize(w, h, Math.round(W * cap), Math.round(H * cap));
      for (const s of scenes.values()) s.resize?.(w, h);
    },
    setScale(s) {
      if (Math.abs(s - scale) < 0.01) return;
      scale = s;
      post.setQuality(s);
      stage.resize();
    },
    ids: [...new Set(timeline.beats.map((b) => b.scene))].filter((id) => !o.only || o.only.includes(id)),
    get cost() {
      const all = [...costs.values()].sort((x, y) => y - x);
      return all.length ? all[Math.min(all.length - 1, Math.floor(all.length * 0.12))]! : 0;
    },
    async load(ids, progress = () => {}, moves = false) {
      const wanted = ids.filter((id) => !scenes.has(id));
      const from = assets.progress();
      let built = 0;
      const tell = () => {
        const { asked, done } = assets.progress();
        const files = asked - from.asked;
        progress(0.7 * (0.4 * (built / Math.max(1, wanted.length)) + 0.6 * (files ? (done - from.done) / files : 1)));
      };
      const beat = setInterval(tell, 80);
      const fresh: [string, StageScene][] = [];
      try {
        await Promise.all(
          wanted.map(async (id) => {
            const make = o.factories[id];
            if (!make) throw new Error(`No scene called "${id}"`);
            fresh.push([id, await make(ctx)]);
            built++;
          }),
        );
      } finally {
        clearInterval(beat);
      }
      if (over) return;
      const [w, h] = internal();
      for (const [, s] of fresh) s.resize?.(w, h);
      let compiled = 0;
      await Promise.all(
        fresh.map(async ([, s]) => {
          await renderer.compileAsync(s.scene, s.camera).catch(() => {});
          progress(0.7 + 0.1 * (++compiled / fresh.length));
        }),
      );
      if (over) return;
      for (const [id, s] of fresh) scenes.set(id, s);
      // The size may have changed while the card was busy, and these were not on the list yet.
      const [wide, high] = internal();
      if (wide !== w || high !== h) for (const [, s] of fresh) s.resize?.(wide, high);
      const stops = timeline.beats
        .map((b, i) => ({ b, T: timeline.stop[i]! }))
        .filter(({ b }) => fresh.some(([id]) => id === b.scene) || (shots.has(b.id) && !drawn.has(b.id) && scenes.has(b.scene)));
      const tiny = new WebGLRenderTarget(64, 36, { type: HalfFloatType, depthBuffer: false });
      const still = newPointer();
      const px = new Uint8Array(4);
      for (const [i, { b, T }] of stops.entries()) {
        const rt = shots.get(b.id);
        post.still();
        stage.draw(stage.frame(T, T, 0, 0, still), 0, tiny);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        const t0 = performance.now();
        const size = scale * scale;
        clock.time(
          () => stage.draw(stage.frame(T, T, 0, 0, still), 0, rt ?? tiny),
          (ms) => costs.set(b.id, ms / size),
        );
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        if (!clock.works) costs.set(b.id, (performance.now() - t0) / size);
        if (rt) drawn.add(b.id);
        // Let the page breathe: what is already on screen goes on living.
        await breath();
        if (over) return;
        clock.read();
        progress(0.8 + (moves ? 0.12 : 0.2) * ((i + 1) / stops.length));
      }
      if (moves) {
        for (const [i, b] of timeline.beats.entries()) {
          const before = timeline.beats[i - 1]?.scene;
          if (!scenes.has(b.scene) || !fresh.some(([id]) => id === b.scene || id === before)) continue;
          for (const share of [0.08, 0.3, 0.5, 0.7, 0.9]) {
            const T = timeline.start[i]! + b.move * share;
            stage.draw(stage.frame(T, T, 0, 0, still), 0, tiny);
          }
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          await breath();
          if (over) return;
          progress(0.92 + 0.08 * ((i + 1) / timeline.beats.length));
        }
      }
      tiny.dispose();
      for (const [, s] of fresh) s.reset?.();
      post.still();
    },
    show(f, fade) {
      clock.read();
      // Now and then is enough to know how the card is doing.
      if (++drawnLive % 6) return stage.draw(f, fade);
      const size = scale * scale;
      const slide = f.rate || fade ? undefined : timeline.beats[timeline.stop.indexOf(f.T)];
      const then = slide && costs.get(slide.id);
      clock.time(
        (stop) => stage.draw(f, fade, null, stop),
        (ms) => {
          card = ms;
          if (then) strains.push(ms / size / then);
          if (strains.length > 9) strains.shift();
        },
      );
    },
    draw(f, fade, target = null, last) {
      renderer.info.reset();
      const { a, b, p } = cast(f.T);
      const A = scenes.get(a) ?? (b ? scenes.get(b) : undefined);
      const B = b ? scenes.get(b) : undefined;
      if (!A) return;
      const one = (slot: 0 | 1, s: StageScene, seen = true) => {
        s.update(f);
        if (!seen) return;
        s.before?.(f, renderer);
        post.develop(slot, s.scene, s.camera, s.look, f.dt, f.life);
      };
      const h = handover(f.T);
      const how = h?.how ?? "dissolve";
      const [first, second] = B && B !== A ? visible(how, p) : [true, false];
      one(0, A, first);
      if (B && B !== A) {
        one(1, B, second);
        const k = how === "dark" || how === "white" ? range(p, 0.45, 0.55) : p;
        mixLook(A.look, B.look, k, look);
        look.fade = Math.max(look.fade, fade);
        post.finish(look, f.life, { p, how, centre: h?.centre ?? [0, 0] }, target, last);
      } else {
        mixLook(A.look, A.look, 0, look);
        look.fade = Math.max(look.fade, fade);
        post.finish(look, f.life, null, target, last);
      }
    },
    dispose() {
      over = true;
      renderer.dispose();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
  return stage;
}
