import { startControls } from "./controls.ts";
import { Director } from "./director.ts";
import { clamp, damp } from "./ease.ts";
import { createGovernor } from "./governor.ts";
import { createMemory, forget } from "./memory.ts";
import type { Show, ShowOptions } from "./showtypes.ts";
import { createSound, silence } from "./sound.ts";
import { createStage, newPointer, type Stage } from "./stage.ts";
import { createTimeline } from "./timeline.ts";
import { createTypeLayer, STAY } from "./type.ts";
import { TYPE_STYLE } from "./typestyle.ts";
import type { Beat } from "./types.ts";
import { setTypeface, typeface } from "./words.ts";

const NO_CARD =
  "This page cannot draw, because the browser does not lend it the graphics card. Close other programs, and switch on graphics acceleration in the settings of the browser.";
const LOST_CARD = "The graphics card has given up, and the browser does not give it back. Open the page again.";

const wait = (ms: number) => new Promise((go) => setTimeout(go, ms));

/** A promise that is kept, or broken, from outside. */
function promise() {
  let keep!: () => void;
  let fail!: (why: unknown) => void;
  const kept = new Promise<void>((yes, no) => {
    keep = yes;
    fail = no;
  });
  // Nobody has to listen.
  kept.catch(() => {});
  return { kept, keep, fail };
}

const make = (tag: string, cls: string) => Object.assign(document.createElement(tag), { className: cls });

/** Everything that a page needs beyond its scenes: clock, picture, words, sound and controls, and what happens when something goes wrong. */
export function createShow(o: ShowOptions): Show {
  const { into = document.body, assets = "assets/", still = false } = o;
  const beats = o.beats ?? [{ id: "scene", scene: "scene", move: 0, text: "", place: "centre" }];
  const factories = { ...o.scenes, ...(o.scene && { scene: o.scene }) };
  const timeline = createTimeline(beats);
  const memory = createMemory();
  memory.ready = 0;
  const director = new Director(timeline, memory, o.loop ?? false);
  const governor = createGovernor();
  const pointer = newPointer();
  const loud = beats.some((b) => b.bed || b.cues || b.late?.play);
  const sound = still || o.sound === false || (!o.sound && !loud) ? silence() : createSound({ folder: o.sound || `${assets}sound/` });
  if (o.font) setTypeface(o.font);

  const style = document.createElement("style");
  // A layer before all others: what the page says wins, whether it uses layers or not.
  style.textContent = `@layer azula {${TYPE_STYLE}}`;
  const root = make("div", "azula");
  root.style.setProperty("--font", typeface());
  const host = make("div", "type");
  host.ariaLive = "polite";
  let canvas = document.createElement("canvas");
  root.append(canvas, host);

  const tell = (e: unknown) => {
    console.error(e);
    o.onProblem?.(e instanceof Error ? e.message : String(e));
  };
  const go = (beat: string) => {
    const i = timeline.index[beat];
    if (i === undefined) throw new Error(`No beat called "${beat}"`);
    sound.wake();
    director.goto(i);
  };

  /** A stage belongs to one life of the graphics card. Whatever still works for an earlier one stops by itself. */
  let life = 0;
  const build = () => {
    const mine = life;
    const stage = createStage(canvas, {
      timeline,
      memory,
      factories,
      play: (name, how) => sound.play(name, how),
      go,
      assets: { root: assets, baked: "baked/" },
    });
    canvas.addEventListener("webglcontextlost", () => mine === life && void rebuild(), { once: true });
    return stage;
  };
  let stage: Stage;
  try {
    stage = build();
  } catch (e) {
    sound.dispose();
    o.onProblem?.(NO_CARD);
    throw new Error(NO_CARD, { cause: e });
  }
  document.head.prepend(style);
  into.append(root);
  const type = createTypeLayer(host, timeline, { marks: o.marks });

  const bedOf = (i: number) => beats[i]?.bed;
  const near = (i: number) => sound.ready([i - 1, i, i + 1, i + 2].map(bedOf));
  director.onArrive = (i) => {
    sound.bed(bedOf(i));
    near(i);
    o.onBeat?.(beats[i]!.id);
  };
  director.onLeave = (from, to) => {
    // A story begins at its first beat. When it has gone round, that is still the end of it, but after a minute somebody else is there.
    if (!from && (!director.rounds || director.stood.secs > 60)) forget(memory);
    if (!beats[to]!.bedAt) sound.bed(bedOf(to));
    const { tag } = beats[from]!;
    if (tag && tag.turns !== false) sound.play("mark");
  };
  director.onCue = (cue) => sound.play(cue.play, cue);
  director.onBed = (i) => {
    if (i === director.target) sound.bed(bedOf(i));
  };
  director.onJump = () => {
    for (const s of stage.scenes.values()) s.reset?.();
    stage.post.still();
  };

  const at = beats.findIndex((b) => b.id === o.at);
  if (still || (at > 0 && at <= director.end)) director.seek(timeline.stop[Math.min(Math.max(0, at), director.end)]!);
  // No key moves it before there is something to see.
  director.hold = director.T;
  sound.bed(bedOf(director.target));
  near(director.target);

  /** Whether there is something to draw with. Without it the words and the sound go on, but nothing hangs on things that cannot be seen. */
  let seen = false;
  const words = () => type.update(director.T, (id) => (seen ? stage.scenes.get(id) : undefined), 1 - director.fade, director.stood);
  let grown = true;
  const fit = () => {
    if (grown) stage.resize();
    grown = false;
  };
  fit();

  const seek = (T: number, life = T) => {
    fit();
    stage.post.still();
    // A mark remembers where it stood when the story went on, so it has to see that moment first.
    const left = timeline.stop.findLastIndex((s) => s < T);
    const rest = timeline.stop[left] ?? 0;
    const tag = beats[left]?.tag;
    if (tag && T - rest < (tag.stay ?? STAY) + 0.5) {
      stage.scenes.get(beats[left]!.scene)?.update(stage.frame(rest, life, 0, 0, pointer));
      type.update(rest, (id) => stage.scenes.get(id), 1);
    }
    director.seek(T, life);
    stage.draw(stage.frame(director.T, director.life, 0, 0, pointer), 0);
    words();
  };

  let frame = 0;
  let before = 0;
  let failed = 0;
  const falls: number[] = [];
  const often = () => falls.filter((t) => t > performance.now() - 60_000).length;
  const loop = (now: number) => {
    // First of all, so that one bad picture can never be the last one.
    frame = requestAnimationFrame(loop);
    const secs = (now - before) / 1000;
    before = now;
    const dt = clamp(secs, 0, 0.1);
    fit();
    governor.watch(secs, !director.waiting);
    director.tick(dt);
    pointer.sx = damp(pointer.sx, pointer.x, 3.2, dt);
    pointer.sy = damp(pointer.sy, pointer.y, 3.2, dt);
    if (seen) {
      try {
        stage.show(stage.frame(director.T, director.life, dt, director.rate, pointer), director.fade);
        failed = 0;
      } catch (e) {
        if (!failed++) console.error(e);
        // A card in a bad way may do better when it is asked anew. A scene with a mistake in it never does.
        if (failed === 30 && often() < 3) void rebuild();
      }
    }
    words();
    pointer.dragX = pointer.dragY = 0;
    pointer.vx = damp(pointer.vx, 0, 10, dt);
    pointer.vy = damp(pointer.vy, 0, 10, dt);
    pointer.presence = damp(pointer.presence, 0, 0.7, dt);
  };

  const shown = promise();
  const ready = promise();
  const faces = Promise.allSettled(["", "italic "].map((slope) => document.fonts.load(`${slope}16px ${typeface()}`)));
  let quiet: Promise<void> | undefined;

  /** There is something to draw with, and the clock runs from here on. */
  const reveal = () => {
    seen = true;
    canvas.style.opacity = "";
    if (still) return seek(director.T, director.life);
    canvas.animate({ opacity: [0, 1] }, 600);
    if (frame) return;
    director.hold = Infinity;
    before = performance.now();
    frame = requestAnimationFrame(loop);
    quiet = sound.load();
    if (director.waiting) o.onBeat?.(beats[director.target]!.id);
  };

  /** Builds the scene that is on, shows it, and then the others behind it, the nearest first. */
  const bring = async (mine: number) => {
    const { ids } = stage;
    const built = new Set<string>();
    const missing = (b?: Beat) => !!b && !built.has(b.scene);
    const load = async (scenes: string[], moves: boolean) => {
      const share = (x: number) => (memory.ready = Math.max(memory.ready, (built.size + x * scenes.length) / ids.length));
      await stage.load(scenes, share, moves);
      if (mine === life) for (const id of scenes) built.add(id);
    };
    director.can = (i) => built.has(beats[i]!.scene);
    // Some scenes paint words on things.
    await faces;
    if (mine !== life) return;
    // Any moment can be asked of a still, so it needs them all.
    await load(still ? ids : [beats[director.target]!.scene], false);
    if (mine !== life) return;
    reveal();
    shown.keep();
    director.opened();
    for (;;) {
      const here = director.target;
      const next = [beats[here], beats[here + 1], beats[here - 1]].find(missing);
      const other = next ?? [...beats.slice(here), ...beats.slice(0, here).reverse()].find(missing);
      if (!other) break;
      // To build a scene holds everything up for a moment. Those that are not needed yet wait until the picture stands still.
      if (next || (director.waiting && director.stood.secs > 2)) await load([other.scene], true);
      if (mine !== life) return;
      director.opened();
      // Let the picture on screen draw a breath in between.
      await wait(120);
      if (mine !== life) return;
    }
    director.can = () => true;
    memory.ready = 1;
    // A card that has given up is asked for less.
    if (!still) governor.steer(stage, often() > 1 ? 0.66 : 1);
    await quiet;
    ready.keep();
  };
  const raise = async () => {
    const mine = life;
    canvas.style.opacity = "0";
    try {
      await bring(mine);
    } catch (e) {
      // Whatever goes wrong on a card that is gone is no news.
      if (mine !== life || stage.renderer.getContext().isContextLost()) return;
      shown.fail(e);
      ready.fail(e);
      tell(e);
    }
  };

  /** Cards give up now and then, above all when a projector is plugged in. The picture is built again on a new canvas, and everything else goes on. */
  const rebuild = async () => {
    const mine = ++life;
    const { scale } = stage;
    seen = false;
    failed = 0;
    falls.push(performance.now());
    governor.steer(null);
    stage.dispose();
    // It needs a moment to come to itself, and a longer one every time.
    await wait(250 * often());
    for (let tries = 1; mine === life; tries++) {
      const fresh = document.createElement("canvas");
      canvas.replaceWith(fresh);
      canvas = fresh;
      try {
        stage = build();
      } catch {
        // A browser can lock a page out when its card has crashed. Only a hand opens that lock.
        if (tries === 5) tell(LOST_CARD);
        await wait(2000);
        continue;
      }
      stage.resize();
      stage.setScale(scale);
      return raise();
    }
  };

  const off = new AbortController();
  /** The loop takes a new size in just before it draws, because it empties the canvas. */
  const resized = () => {
    grown = true;
    if (still && seen) seek(director.T, director.life);
  };
  const size = new ResizeObserver(resized);
  size.observe(root);
  // Another screen may have finer pixels while the page keeps its size.
  const finer = () => {
    const hear = () => {
      resized();
      finer();
    };
    matchMedia(`(resolution: ${devicePixelRatio}dppx)`).addEventListener("change", hear, { once: true, signal: off.signal });
  };
  finer();

  const show: Show = {
    root,
    get canvas() {
      return canvas;
    },
    get stage() {
      return stage;
    },
    director,
    timeline,
    memory,
    pointer,
    sound,
    type,
    governor,
    shown: shown.kept,
    ready: ready.kept,
    next() {
      sound.wake();
      director.next();
    },
    back() {
      sound.wake();
      director.prev();
    },
    go,
    seek,
    dispose() {
      life++;
      cancelAnimationFrame(frame);
      off.abort();
      size.disconnect();
      release?.();
      sound.dispose();
      stage.dispose();
      root.remove();
      style.remove();
    },
  };
  const release = o.controls === false || still ? undefined : startControls(show, { embedded: into !== document.body });
  void raise();
  return show;
}
