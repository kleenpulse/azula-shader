import { again } from "./assets.ts";
import { clamp } from "./ease.ts";

/** All files are recorded at this rate. */
const RATE = 48000;
/** How loud it is until somebody changes that. */
const USUAL = 0.85;
/** Loudness and silence outlive a reload in the middle of a show. */
const KEPT = "loudness";

export interface SoundOptions {
  /**
   * Folder of the sounds. Its `list.json` names them: `{ "rain": { "file": "rain.ogg", "kind": "bed" }, "step": { "file": … } }`.
   * Left out, `assets/sound/` beside the page.
   */
  folder?: string;
}

/**
 * Sound: one quiet bed per scene that crossfades into the next, and single sounds for the things that happen.
 * Browsers stay silent until the first key press, so playing waits for `wake()`. Nothing else does: the first sound is
 * due a tenth of a second after that key, and it takes a browser up to a second to start its sound engine.
 */
export interface Sound {
  /** Call it for every key and click. */
  wake(): void;
  load(): Promise<void>;
  bed(name: string | undefined): void;
  /** Beds that will be needed soon. Others are let go, because a decoded bed takes a lot of memory. */
  ready(names: (string | undefined)[]): void;
  play(name: string, opts?: { gain?: number; rate?: number; pan?: number }): void;
  /** Turns everything up or down. Returns the new level, 0…1. */
  level(change: number): number;
  mute(): boolean;
  /** Off by choice, waiting for the first key, playing, or without any files to play. */
  readonly state: "off" | "waiting" | "on" | "missing";
  /** Ends every sound and lets go of the sound engine. Nothing wakes it again. */
  dispose(): void;
}

/** One line of `list.json`: a bed goes round for ever, a hit is heard once. */
interface Entry {
  file: string;
  kind: "bed" | "hit";
  gain?: number;
  /** Beds: seconds by which the end of one pass overlaps the start of the next. */
  overlap?: number;
}

/** For a show without sounds. */
export const silence = (): Sound => ({
  state: "off",
  wake() {},
  async load() {},
  bed() {},
  ready() {},
  play() {},
  level: () => 0,
  mute: () => true,
  dispose() {},
});

export function createSound({ folder = "assets/sound/" }: SoundOptions = {}): Sound {
  let ctx: AudioContext | null = null;
  let master: GainNode;
  let bedBus: GainNode;
  let hitBus: GainNode;
  let list: Record<string, Entry> = {};
  const raw = new Map<string, ArrayBuffer>();
  const buffers = new Map<string, AudioBuffer>();
  const kept = JSON.parse(sessionStorage.getItem(KEPT) ?? "null") as { volume: number; muted: boolean } | null;
  let volume = kept?.volume ?? USUAL;
  let muted = kept?.muted ?? false;
  let awake = false;
  let over = false;
  let missing = false;
  let wanted: string | undefined;
  let soon = new Set<string>();
  const busy = new Set<string>();
  let playing: { name: string; gain: GainNode; timer: number; nodes: Set<AudioBufferSourceNode> } | null = null;
  /** Never plays anything. It only decodes, which a browser allows at any time. */
  const bench = new OfflineAudioContext(2, 1, RATE);

  const setMaster = () => {
    sessionStorage.setItem(KEPT, JSON.stringify({ volume, muted }));
    if (ctx) master.gain.setTargetAtTime(muted ? 0 : volume, ctx.currentTime, 0.06);
  };

  /** Starts the sound engine of the browser. It says nothing before `wake`. */
  const make = () => {
    if (ctx || over) return;
    ctx = new AudioContext({ latencyHint: "interactive", sampleRate: RATE });
    master = ctx.createGain();
    master.gain.value = muted ? 0 : volume;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.25;
    bedBus = ctx.createGain();
    hitBus = ctx.createGain();
    bedBus.connect(master);
    hitBus.connect(master);
    master.connect(limiter).connect(ctx.destination);
  };

  const decode = (name: string) => {
    const data = raw.get(name);
    if (!data || buffers.has(name) || busy.has(name)) return;
    busy.add(name);
    return bench
      .decodeAudioData(data.slice(0))
      .then((b) => {
        buffers.set(name, b);
        if (wanted === name && playing?.name !== name) startBed(name);
      })
      .catch(() => {})
      .finally(() => busy.delete(name));
  };

  const startBed = (name: string) => {
    const buf = buffers.get(name);
    if (!ctx || !awake || !buf) return;
    const entry = list[name]!;
    const overlap = Math.min(entry.overlap ?? 3, buf.duration / 3);
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(entry.gain ?? 1, ctx.currentTime, 1.1);
    gain.connect(bedBus);
    const me = { name, gain, timer: 0, nodes: new Set<AudioBufferSourceNode>() };
    // Each pass fades in over the tail of the one before, so the loop has no seam.
    const pass = (at: number, first: boolean) => {
      if (!ctx) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const g = ctx.createGain();
      const end = at + buf.duration;
      g.gain.setValueAtTime(first ? 1 : 0, at);
      if (!first) g.gain.linearRampToValueAtTime(1, at + overlap);
      g.gain.setValueAtTime(1, end - overlap);
      g.gain.linearRampToValueAtTime(0, end);
      src.connect(g).connect(gain);
      src.start(at);
      src.onended = () => me.nodes.delete(src);
      me.nodes.add(src);
      me.timer = window.setTimeout(() => pass(end - overlap, false), Math.max(0, (end - overlap - ctx.currentTime - 0.6) * 1000));
    };
    pass(ctx.currentTime + 0.02, true);
    playing = me;
  };

  const stopBed = () => {
    if (!playing || !ctx) return;
    const old = playing;
    playing = null;
    clearTimeout(old.timer);
    old.gain.gain.cancelScheduledValues(ctx.currentTime);
    old.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.9);
    setTimeout(() => {
      for (const n of old.nodes) n.stop();
      old.gain.disconnect();
    }, 5200);
  };

  const sound: Sound = {
    get state() {
      return missing ? "missing" : muted || volume <= 0 ? "off" : awake && ctx?.state === "running" ? "on" : "waiting";
    },
    ready(names) {
      soon = new Set(names.filter((n): n is string => !!n));
      if (wanted) soon.add(wanted);
      for (const n of soon) void decode(n);
      for (const n of buffers.keys()) if (list[n]?.kind === "bed" && !soon.has(n) && playing?.name !== n) buffers.delete(n);
    },
    async load() {
      try {
        make();
        list = await again(async () => {
          const r = await fetch(`${folder}list.json`);
          if (!r.ok) throw new Error(`list.json answered ${r.status}`);
          return r.json();
        });
        await Promise.all(
          Object.entries(list).map(async ([name, e]) => {
            const f = await again(async () => {
              const r = await fetch(folder + e.file);
              return r.ok ? r.arrayBuffer() : null;
            });
            if (!f) return;
            raw.set(name, f);
            // Single sounds are small and stay ready from now on. Beds are decoded shortly before they are needed.
            if (e.kind === "bed" && !soon.has(name)) return;
            await decode(name);
            if (e.kind !== "bed") raw.delete(name);
          }),
        );
      } catch (e) {
        // A silent show is still a show, but somebody should know.
        missing = true;
        console.warn("There will be no sound:", e);
      }
    },
    wake() {
      try {
        make();
      } catch {
        // Without a sound engine the key must still do what it is there for.
        missing = true;
        return;
      }
      if (ctx?.state === "suspended") void ctx.resume();
      if (awake || over) return;
      awake = true;
      if (!wanted) return;
      if (buffers.has(wanted)) startBed(wanted);
      else void decode(wanted);
    },
    bed(name) {
      if (name === wanted) return;
      wanted = name;
      if (!awake) return;
      stopBed();
      if (!name) return;
      if (buffers.has(name)) startBed(name);
      else void decode(name);
    },
    play(name, o = {}) {
      const buf = buffers.get(name);
      if (!ctx || !awake || !buf) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = o.rate ?? 1;
      const g = ctx.createGain();
      g.gain.value = (o.gain ?? 1) * (list[name]?.gain ?? 1);
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(o.pan ?? 0, -1, 1);
      src.connect(g).connect(p).connect(hitBus);
      src.start();
    },
    level(change) {
      // Rounded, so that turning it down for long enough really ends at nothing.
      volume = clamp(Math.round((volume + change) * 100) / 100);
      // Louder is a wish to hear something. Quieter is not.
      if (change > 0) muted = false;
      setMaster();
      return volume;
    },
    mute() {
      if (volume <= 0) {
        volume = USUAL;
        muted = false;
      } else muted = !muted;
      setMaster();
      return muted;
    },
    dispose() {
      over = true;
      awake = false;
      clearTimeout(playing?.timer);
      playing = null;
      void ctx?.close();
      ctx = null;
    },
  };
  return sound;
}
