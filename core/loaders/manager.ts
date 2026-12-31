import type { Loader } from "./loader.ts";

type Count = (url: string, loaded: number, total: number) => void;

/**
 * Counts the files that are asked for and those that are done, for a bar that fills while a page loads. Every loader tells it about its
 * files. Something else that takes its time can be counted, too: with `itemStart`, and `itemEnd` when it is done.
 */
export class LoadingManager {
  /** Called with the first file after a pause. The numbers say how many files are done and how many were asked for, ever since the beginning. */
  onStart: Count | undefined;
  /** Called when nothing is missing any more. This can be more than once, if something is asked for later. */
  onLoad: (() => void) | undefined;
  /** Called with every file that is done, even if it could not be loaded. */
  onProgress: Count | undefined;
  onError: ((url: string) => void) | undefined;

  private loaded = 0;
  private total = 0;
  private busy = false;
  private modify: ((url: string) => string) | null | undefined;
  private readonly handlers: { files: RegExp; loader: Loader }[] = [];
  private stopper: AbortController | undefined;

  constructor(onLoad?: () => void, onProgress?: Count, onError?: (url: string) => void) {
    this.onLoad = onLoad;
    this.onProgress = onProgress;
    this.onError = onError;
  }

  itemStart(url: string): void {
    this.total++;
    if (this.busy) return;
    this.busy = true;
    this.onStart?.(url, this.loaded, this.total);
  }

  itemEnd(url: string): void {
    this.loaded++;
    this.onProgress?.(url, this.loaded, this.total);
    if (this.loaded !== this.total) return;
    this.busy = false;
    this.onLoad?.();
  }

  /** An item that failed has to be ended all the same. */
  itemError(url: string): void {
    this.onError?.(url);
  }

  /** Where a file is really fetched from. Letters that can be written in two ways are written in one, as an address needs them. */
  resolveURL(url: string): string {
    const plain = url.normalize("NFC");
    return this.modify ? this.modify(plain) : plain;
  }

  /** For files that are somewhere else than their address says: in an archive, or dropped onto the page. Null takes it away again. */
  setURLModifier(modify?: ((url: string) => string) | null): this {
    this.modify = modify;
    return this;
  }

  /** Has another loader read the pictures of a model whose names look like this. */
  addHandler(files: RegExp, loader: Loader): this {
    this.handlers.push({ files, loader });
    return this;
  }

  removeHandler(files: RegExp): this {
    const at = this.handlers.findIndex((handler) => handler.files === files);
    if (at >= 0) this.handlers.splice(at, 1);
    return this;
  }

  getHandler(file: string): Loader | null {
    // Unlike `test`, `search` begins at the front every time, whatever the expression has found before.
    return this.handlers.find(({ files }) => file.search(files) >= 0)?.loader ?? null;
  }

  /** What every loader listens to that has this manager. */
  get abortController(): AbortController {
    return (this.stopper ??= new AbortController());
  }

  /** Gives up on all files that are on their way. */
  abort(): this {
    this.stopper?.abort();
    this.stopper = undefined;
    return this;
  }
}

/** The manager of every loader that was not given one. */
export const DefaultLoadingManager = new LoadingManager();
