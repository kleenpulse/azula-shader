import { Vector3, type PerspectiveCamera } from "../core/index.ts";
import { in2, out3, outBack, range, smooth } from "./ease.ts";
import type { Timeline } from "./timeline.ts";
import type { Label, StageScene } from "./types.ts";
import { proper } from "./typography.ts";

/** How long the second word of a mark stands before it fades, in seconds. */
export const STAY = 1.2;
/** The least time, in seconds, in which a clause can come in without hurrying. */
const COMING = 0.85;
/** How long one needs to leave, its punctuation last. */
const GOING = 0.95;
/** How far a mark goes along with its object once the key has been pressed, in % of the picture height. */
const LEAD = 6;

/**
 * The words over the picture, a clause at a time. Each word slides in and nudges the
 * next one along, and the punctuation falls into place last. Where every word stands is worked out from
 * story time alone, so stepping back un-says it.
 */

interface Clause {
  root: HTMLElement;
  words: HTMLElement[];
  stop: HTMLElement | null;
  sub: HTMLElement | null;
  shown: boolean;
}
interface Point {
  x: number;
  y: number;
}
interface Mark {
  root: HTMLElement;
  first: HTMLElement;
  second: HTMLElement;
  shown: boolean;
  /** Where it stood when the key was pressed, and where it is now, in pixels. */
  rest: Point | null;
  at: Point;
}
interface Pin {
  root: HTMLElement;
  label: Label;
  shown: boolean;
}
interface Late {
  root: HTMLElement;
  end: HTMLElement;
  after: number;
  shown: boolean;
}

export interface TypeLayerOptions {
  /** The two words of a mark: the one it shows, and the one it turns into when the story goes on. That one is the class of its element, too. */
  marks?: [string, string];
}

export interface TypeLayer {
  /** `stood` says at which beat the story last came to rest, and how long it has waited there. */
  update(T: number, scene: (id: string) => StageScene | undefined, dim: number, stood?: { beat: number; secs: number }): void;
  /** Changes the words of one beat while the site runs (for things that are measured live). */
  rewrite(beat: string, text: string): void;
}

const el = (tag: string, cls: string, parent?: HTMLElement) => {
  const e = document.createElement(tag);
  e.className = cls;
  parent?.append(e);
  return e;
};

export function createTypeLayer(host: HTMLElement, timeline: Timeline, options: TypeLayerOptions = {}): TypeLayer {
  const [before, after] = options.marks ?? ["effect", "cause"];
  const clauses: (Clause | null)[] = [];
  const marks: (Mark | null)[] = [];
  const pins: Pin[][] = [];
  const lates: (Late | null)[] = [];

  const fill = (c: Clause, text: string) => {
    c.words = [];
    c.stop = null;
    const p = c.root.querySelector("p")!;
    p.replaceChildren();
    const end = /[.,?!]$/.test(text) ? text.slice(-1) : "";
    const body = proper(end ? text.slice(0, -1) : text);
    let italic = false;
    const lines = body.split("\n");
    lines.forEach((line, li) => {
      const row = el("span", "line", p);
      const parts = line.split(" ").filter(Boolean);
      parts.forEach((raw, wi) => {
        let word = raw;
        if (word.startsWith("*")) {
          italic = true;
          word = word.slice(1);
        }
        const closes = word.endsWith("*");
        if (closes) word = word.slice(0, -1);
        const last = li === lines.length - 1 && wi === parts.length - 1;
        const w = el("span", italic ? "w i" : "w", last ? el("span", "tail", row) : row);
        w.textContent = word;
        if (closes) italic = false;
        c.words.push(w);
        if (last && end) {
          const s = el("span", "stop", w.parentElement!);
          s.textContent = end;
          c.stop = s;
        }
        if (!last) row.append(" ");
      });
    });
  };

  timeline.beats.forEach((b) => {
    if (b.inWorld || !b.text) clauses.push(null);
    else {
      const root = el("div", `clause ${b.place} ${b.ink ?? "light"}`, host);
      root.style.setProperty("--size", String(b.size ?? 7.6));
      el("p", "", root);
      const c: Clause = { root, words: [], stop: null, sub: null, shown: false };
      fill(c, b.text);
      if (b.sub) {
        c.sub = el("small", "", root);
        c.sub.textContent = proper(b.sub);
      }
      clauses.push(c);
    }
    if (b.tag) {
      const root = el("div", `mark ${b.tag.side ?? "right"} ${b.tag.ink ?? b.ink ?? "light"}`, host);
      root.style.setProperty("--reach", String(b.tag.reach ?? 7));
      if (b.tag.size) root.style.setProperty("--size", String(b.tag.size));
      if (b.tag.dusk !== undefined) root.style.setProperty("--dusk", String(b.tag.dusk));
      el("i", "ring", root);
      el("i", "wire", root);
      const word = el("span", "word", root);
      const first = el("b", "", word);
      first.textContent = before;
      const second = el("b", after, word);
      second.textContent = after;
      marks.push({ root, first, second, shown: false, rest: null, at: { x: 0, y: 0 } });
    } else marks.push(null);
    pins.push(
      (b.labels ?? []).map((label) => {
        const root = el("div", `pin ${label.side ?? "right"} ${label.ink ?? b.ink ?? "light"}`, host);
        root.style.setProperty("--reach", String(label.reach ?? 5));
        el("i", "ring", root);
        el("i", "wire", root);
        const word = el("span", "word", root);
        const t = el("b", "", word);
        t.textContent = proper(label.text);
        if (label.sub) el("em", "", word).textContent = proper(label.sub);
        return { root, label, shown: false };
      }),
    );
    if (b.late) {
      const root = el("div", `late ${b.late.place ?? "lower-left"} ${b.ink ?? "light"}`, host);
      el("i", "", root).textContent = "(";
      root.append(proper(b.late.text));
      const end = el("i", "", root);
      end.textContent = ")";
      lates.push({ root, end, after: b.late.after, shown: false });
    } else lates.push(null);
  });

  const show = (o: { root: HTMLElement; shown: boolean }, on: boolean) => {
    if (o.shown === on) return;
    o.shown = on;
    o.root.style.visibility = on ? "visible" : "hidden";
  };
  const v = new Vector3();
  /** Where a point of the world is on the screen, in pixels, or null when it is behind the camera. */
  const spot = (at: Vector3, camera: PerspectiveCamera): Point | null => {
    v.copy(at).project(camera);
    return v.z > 1 ? null : { x: ((v.x + 1) / 2) * host.clientWidth, y: ((1 - v.y) / 2) * host.clientHeight };
  };
  const put = (root: HTMLElement, { x, y }: Point): boolean => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (x < -0.15 * w || x > 1.15 * w || y < -0.15 * h || y > 1.15 * h) return false;
    root.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0)`;
    return true;
  };
  /**
   * A mark is fastened to its object. When the picture sets off, it goes along a little way and then lets go, so that the
   * word that has just turned can be read. Returns how far its object has run away from it, in % of the picture height.
   */
  const follow = (m: Mark, live: Point | null, gone: number): number => {
    const [w, h] = [host.clientWidth, host.clientHeight];
    // As shares of the window, which may be moved to another screen meanwhile.
    if (gone <= 0 && live) m.rest = { x: live.x / w, y: live.y / h };
    if (!m.rest) {
      if (live) m.at = live;
      return 0;
    }
    if (!live) return LEAD;
    const lead = (LEAD * h) / 100;
    const rest = { x: m.rest.x * w, y: m.rest.y * h };
    const dx = live.x - rest.x;
    const dy = live.y - rest.y;
    const far = Math.hypot(dx, dy) / lead;
    const part = far < 1e-6 ? 1 : Math.tanh(far) / far;
    m.at = { x: rest.x + dx * part, y: rest.y + dy * part };
    return far * (1 - part) * LEAD;
  };

  return {
    rewrite(beat, text) {
      const i = timeline.index[beat];
      const c = i === undefined ? null : clauses[i];
      if (!c || c.root.dataset.text === text) return;
      c.root.dataset.text = text;
      fill(c, text);
    },
    update(T, scene, dim, stood) {
      timeline.beats.forEach((b, i) => {
        const start = timeline.start[i]!;
        const stop = timeline.stop[i]!;
        const near = T > start - 0.01 && T < stop + 2.2;
        /** Seconds since the story went on from here. What takes so many to leave hurries when the next stop comes sooner. */
        const next = timeline.beats[i + 1]?.move ?? Infinity;
        const left = (secs: number) => (T - stop) * Math.max(1, secs / next);

        const c = clauses[i];
        if (c) {
          // They need a moment to come in, but never begin before the move does. In a very short one they hurry, and at the start
          // of the story, without a move, they are simply there.
          const latest = Math.min(start + b.move * (b.textAt ?? 0.55), stop - COMING);
          const from = i ? Math.max(start, latest) : latest;
          const pace = Math.max(1, COMING / Math.max(stop - from, 0.01));
          const t = (T - from) * pace;
          const gone = left(GOING);
          const on = near && t > 0 && gone < GOING - 1e-6;
          show(c, on);
          if (on) {
            // The whole line must be standing by the time the beat waits, however short the move.
            const room = Math.max(0.5, b.move * (1 - (b.textAt ?? 0.55)) - 0.12);
            const step = Math.min(0.075, (room - 0.45) / Math.max(1, c.words.length + 1));
            const out = smooth(range(gone, 0.02, 0.5));
            c.words.forEach((w, k) => {
              const q = out3(range(t, k * step, k * step + 0.5));
              const nudge = Math.sin(range(t, (k + 1) * step, (k + 1) * step + 0.3) * Math.PI) * 0.018;
              w.style.transform = `translate3d(${((q - 1) * 0.42 + nudge + out * 0.12).toFixed(4)}em,0,0)`;
              w.style.opacity = (smooth(q) * (1 - out) * dim).toFixed(3);
            });
            if (c.stop) {
              const k = c.words.length * step + 0.12;
              const q = range(t, k, k + 0.42);
              const drop = in2(range(gone, 0.12, 0.85));
              c.stop.style.transform = `translate3d(${(drop * 0.1).toFixed(3)}em,${((outBack(q, 2.1) - 1) * 0.55 + drop * 3.2).toFixed(4)}em,0) rotate(${(drop * 70).toFixed(1)}deg)`;
              c.stop.style.opacity = (range(q, 0, 0.25) * (1 - range(gone, 0.5, 0.85)) * dim).toFixed(3);
            }
            if (c.sub) {
              const end = Math.min(c.words.length * step + 0.8, (stop - from) * pace);
              c.sub.style.opacity = (smooth(range(t, end - 0.6, end)) * (1 - out) * dim).toFixed(3);
            }
          }
        }

        const m = marks[i];
        if (m && b.tag) {
          const s = scene(b.scene);
          const at = s?.anchors?.[b.tag.on];
          const inn = smooth(range(T, i ? Math.max(start, stop - 0.45) : stop - 0.45, stop - 0.02));
          const turns = b.tag.turns !== false;
          const stay = b.tag.stay ?? (turns ? STAY : 0.1);
          // Whoever says how long it stays may want it to be there still at the next stop.
          const gone = b.tag.stay === undefined ? left(stay + 0.4) : T - stop;
          const out = smooth(range(gone, stay, stay + 0.4));
          const seen = !!s && !!at && inn > 0 && out < 1;
          const apart = seen ? follow(m, spot(at, s.camera), gone) : 0;
          const on = seen && put(m.root, m.at);
          show(m, on);
          if (on) {
            const flip = turns ? range(gone, 0.02, 0.34) : 0;
            const [goes, comes] = b.tag.back ? [m.second, m.first] : [m.first, m.second];
            m.root.style.opacity = (inn * (1 - out) * dim).toFixed(3);
            m.root.style.setProperty("--in", inn.toFixed(3));
            // The ring and the line belong to the object. They go when it is gone.
            m.root.style.setProperty("--held", (1 - smooth(range(apart, 1, 5))).toFixed(3));
            m.root.style.setProperty("--flip", (b.tag.back ? 1 - smooth(flip) : smooth(flip)).toFixed(3));
            goes.style.transform = `translateY(${(-smooth(flip) * 0.9).toFixed(3)}em) rotateX(${(smooth(flip) * 88).toFixed(1)}deg)`;
            goes.style.opacity = (1 - range(flip, 0.2, 0.7)).toFixed(3);
            comes.style.transform = `translateY(${((1 - outBack(flip, 1.8)) * 0.9).toFixed(3)}em) rotateX(${((1 - smooth(flip)) * -88).toFixed(1)}deg)`;
            comes.style.opacity = range(flip, 0.3, 0.8).toFixed(3);
          }
        }

        const l = lates[i];
        if (l) {
          // Late, a little out of breath: it hurries in from the side and closes its bracket behind it.
          const t = stood && stood.beat === i ? stood.secs - l.after : -1;
          const out = smooth(range(left(0.5), 0.02, 0.5));
          const on = t > 0 && T >= stop - 0.01 && out < 1;
          show(l, on);
          if (on) {
            const q = outBack(range(t, 0, 1.1), 0.9);
            l.root.style.transform = `translate3d(${((q - 1) * 16 + out * 0.4).toFixed(3)}em,0,0)`;
            l.root.style.opacity = (smooth(range(t, 0, 0.5)) * (1 - out) * dim).toFixed(3);
            const shut = range(t, 1.15, 1.6);
            l.end.style.transform = `translate3d(0,${((outBack(shut, 2.1) - 1) * 0.5).toFixed(3)}em,0)`;
            l.end.style.opacity = range(shut, 0, 0.3).toFixed(3);
          }
        }

        for (const pin of pins[i]!) {
          const s = scene(b.scene);
          const at = s?.anchors?.[pin.label.on];
          const q = smooth(range(T, start + pin.label.after, start + pin.label.after + 0.6));
          const out = smooth(range(left(0.4), 0, 0.4));
          const point = s && at && near && q > 0 && out < 1 ? spot(at, s.camera) : null;
          const on = !!point && put(pin.root, point);
          show(pin, on);
          if (on) {
            pin.root.style.opacity = (q * (1 - out) * dim).toFixed(3);
            pin.root.style.setProperty("--in", q.toFixed(3));
          }
        }
      });
    },
  };
}
