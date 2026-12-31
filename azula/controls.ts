import { createClick } from "./click.ts";
import { clamp } from "./ease.ts";
import type { Show } from "./showtypes.ts";

export interface ControlsOptions {
  /** The show is only a part of its page: keys count while it has the focus, the wheel scrolls the page, and the screen may go to sleep. */
  embedded?: boolean;
}

/** Seconds without a movement after which the arrow of the mouse is hidden. */
const IDLE = 2.2;

/**
 * Keyboard, clicker and hand. The left button and the usual keys go on, the right button touches the picture, and F fills
 * the screen. Returns a function that takes everything off again.
 */
export function startControls(show: Show, { embedded = false }: ControlsOptions = {}): () => void {
  const { director, pointer, root, sound } = show;
  const ground: EventTarget = embedded ? root : window;
  const off = new AbortController();
  const { signal } = off;
  const on = <K extends keyof WindowEventMap>(type: K, hear: (e: WindowEventMap[K]) => void, options?: AddEventListenerOptions) =>
    ground.addEventListener(type, hear as EventListener, { ...options, signal });
  /** Something on the page that has clicks and keys of its own. All there is besides the picture and the empty ground round it. */
  const theirs = (at: EventTarget | null): at is Element =>
    at instanceof Element && at !== show.canvas && at !== root && at !== document.body && at !== document.documentElement;

  const fullscreen = () => void (embedded ? root : document.documentElement).requestFullscreen({ navigationUI: "hide" }).catch(() => {});
  const act: Record<string, () => void> = {
    ArrowRight: show.next,
    ArrowDown: show.next,
    PageDown: show.next,
    Enter: show.next,
    " ": show.next,
    ArrowLeft: show.back,
    ArrowUp: show.back,
    PageUp: show.back,
    Backspace: show.back,
    Home: () => director.goto(0),
    End: () => director.goto(director.end),
    f: () => void (document.fullscreenElement ? document.exitFullscreen() : fullscreen()),
    // Clickers send F5 to start a show. It must never reload the page in front of an audience.
    F5: () => void (document.fullscreenElement ?? fullscreen()),
  };
  on("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // A button is pressed with two of these keys, and a field is filled with nearly all of them.
    if (theirs(e.target) && (e.key === "Enter" || e.key === " " || (e.key !== "F5" && e.target.closest("input, select, textarea, [contenteditable]")))) return;
    const run = act[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!run) return;
    e.preventDefault();
    // Holding a key down must not race through the story.
    if (e.repeat) return;
    sound.wake();
    run();
  });
  on(
    "wheel",
    (e) => {
      // Two fingers on a trackpad would magnify the page like a photograph, and it would stay like that.
      if (e.ctrlKey || (!embedded && !theirs(e.target))) e.preventDefault();
    },
    { passive: false },
  );
  on("contextmenu", (e) => {
    if (!theirs(e.target)) e.preventDefault();
  });

  let idle: ReturnType<typeof setTimeout> | undefined;
  const stir = () => {
    root.style.cursor = "";
    clearTimeout(idle);
    idle = setTimeout(() => (root.style.cursor = "none"), IDLE * 1000);
  };
  // The picture can be narrower than the page, and beside it the hand stays at its edge.
  const place = (e: PointerEvent) => {
    const box = show.canvas.getBoundingClientRect();
    return { x: clamp(((e.clientX - box.left) / box.width) * 2 - 1, -1, 1), y: clamp(1 - ((e.clientY - box.top) / box.height) * 2, -1, 1) };
  };
  // The left button is "next". Held down it pulls, where there is something to pull. The right one touches the picture.
  const click = createClick();
  let last = { x: 0, y: 0, t: 0 };
  on("pointermove", (e) => {
    stir();
    const q = place(e);
    const dt = Math.max(0.004, (e.timeStamp - last.t) / 1000);
    pointer.down = click.move(e.clientX, e.clientY);
    if (last.t) {
      pointer.vx = pointer.vx * 0.6 + ((q.x - last.x) / 2 / dt) * 0.4;
      pointer.vy = pointer.vy * 0.6 + ((q.y - last.y) / 2 / dt) * 0.4;
      if (pointer.down) {
        pointer.dragX += q.x - last.x;
        pointer.dragY += q.y - last.y;
      }
    }
    pointer.x = q.x;
    pointer.y = q.y;
    pointer.presence = 1;
    last = { ...q, t: e.timeStamp };
  });
  on("pointerdown", (e) => {
    sound.wake();
    if (theirs(e.target)) return click.spent(e.timeStamp);
    show.canvas.setPointerCapture(e.pointerId);
    const q = place(e);
    Object.assign(pointer, { x: q.x, y: q.y, presence: 1 });
    last = { ...q, t: e.timeStamp };
    if (e.button === 0) click.down(e.clientX, e.clientY, e.timeStamp);
    if (e.button !== 2 || e.target !== show.canvas) return;
    const { stage } = show;
    const { a, b, p } = stage.cast(director.T);
    stage.scenes.get(b && p > 0.5 ? b : a)?.touch?.(q, stage.frame(director.T, director.life, 0, director.rate, pointer));
  });
  on("pointerup", (e) => {
    pointer.down = false;
    if (click.up(e.clientX, e.clientY, e.timeStamp)) show.next();
  });
  on("pointercancel", () => {
    pointer.down = false;
    click.drop();
  });

  // Somebody can talk for minutes without touching anything. The screen must not go to sleep meanwhile.
  let lock: WakeLockSentinel | undefined;
  const stayAwake = () => {
    if (embedded || document.visibilityState !== "visible") return;
    navigator.wakeLock?.request("screen").then(
      (given) => {
        lock = given;
        if (signal.aborted) void given.release();
      },
      () => {},
    );
  };
  document.addEventListener("visibilitychange", stayAwake, { signal });
  stayAwake();
  stir();
  if (embedded) root.tabIndex = 0;

  return () => {
    off.abort();
    clearTimeout(idle);
    root.style.cursor = "";
    if (embedded) root.removeAttribute("tabindex");
    void lock?.release();
  };
}
