import { AnimationClip, type AnimationClipJSON } from "../animation/clip.ts";
import { Loader, type OnErrorCallback, type OnProgressCallback } from "./loader.ts";
import { readJSON } from "./readjson.ts";

/** Reads clips from a file: a list of what `AnimationClip.toJSON` writes. */
export class AnimationLoader extends Loader<AnimationClip[]> {
  load(url: string, onLoad?: (clips: AnimationClip[]) => void, onProgress?: OnProgressCallback, onError?: OnErrorCallback): void {
    readJSON(this, url, (json: AnimationClipJSON[]) => this.parse(json), onLoad, onProgress, onError);
  }
  parse(json: readonly AnimationClipJSON[]): AnimationClip[] {
    return json.map((clip) => AnimationClip.parse(clip));
  }
}
