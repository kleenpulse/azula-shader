import { AudioContext } from "../audio/context.ts";
import { Loader, type OnErrorCallback, type OnProgressCallback } from "./loader.ts";
import { count, make } from "./read.ts";

/** Sounds, in every form that the browser knows. Hand what comes to `setBuffer` of an `Audio`. A file counts as loaded when it can be played. */
export class AudioLoader extends Loader<AudioBuffer> {
  load(url: string, onLoad?: (buffer: AudioBuffer) => void, onProgress?: OnProgressCallback, onError?: OnErrorCallback): void {
    const address = this.manager.resolveURL(this.path + url);
    // The browser takes away what it is given, and the file may be kept for somebody else.
    const decode = (file: ArrayBuffer) => AudioContext.getContext().decodeAudioData(file.slice(0));
    make(address, decode, onProgress, this._request()).then(...count(this.manager, address, onLoad, onError));
  }
}
