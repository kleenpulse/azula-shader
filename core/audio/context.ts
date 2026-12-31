import { NAME } from "../name.ts";

let shared: globalThis.AudioContext | undefined;

/** Everything on a page that sounds shares one context of the browser. It is made when somebody asks for it for the first time. */
export class AudioContext {
  /** It stays silent until the visitor has clicked or typed. Call `resume` on it when that happens. */
  static getContext(): globalThis.AudioContext {
    if (shared) return shared;
    const { AudioContext: Native, webkitAudioContext: Older } = globalThis as { AudioContext?: Maker; webkitAudioContext?: Maker };
    const Known = Native ?? Older;
    if (!Known) throw new Error(`${NAME}: there is no sound here, because this is not a browser, or one without an AudioContext.`);
    return (shared = new Known());
  }
  /** Has all that is made from now on use another one. */
  static setContext(context: globalThis.AudioContext | undefined): void {
    shared = context;
  }
}

type Maker = new () => globalThis.AudioContext;
