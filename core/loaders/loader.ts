import { DefaultLoadingManager, type LoadingManager } from "./manager.ts";
import type { OnErrorCallback, OnProgressCallback } from "./read.ts";

export type { OnErrorCallback, OnProgressCallback } from "./read.ts";

/** Fetches a file and makes something of it. */
export abstract class Loader<TData = unknown, TUrl = string> {
  /** What a surface is called where a format wants a name and the file has none. glTF does not want one. */
  static DEFAULT_MATERIAL_NAME = "__DEFAULT";

  /** Counts the files. With one of its own, a loader is counted apart from all the others. */
  manager: LoadingManager;
  /** Stands in front of every address. */
  path = "";
  /** The folder of the files that a file names. Left empty, it is the one that the file itself is in. */
  resourcePath = "";
  /** How a picture is asked for that is on another server: "anonymous", or "use-credentials" for one that wants to know who is asking. */
  crossOrigin: string | undefined = "anonymous";
  /** Whether another server gets the cookies that it has set. */
  withCredentials = false;
  /** Lines that are added to every request, by their names. */
  requestHeader: Record<string, string> = {};
  /** What the browser shall fetch first when there is a lot to fetch. */
  priority: RequestPriority = "auto";
  /** Whether the browser may take a file from its own store. */
  cache: RequestCache = "default";
  private _stopper = new AbortController();

  constructor(manager: LoadingManager = DefaultLoadingManager) {
    this.manager = manager;
  }

  /** Without `onError`, what goes wrong is written on the console. */
  abstract load(url: TUrl, onLoad?: (data: TData) => void, onProgress?: OnProgressCallback, onError?: OnErrorCallback): unknown;

  loadAsync(url: TUrl, onProgress?: OnProgressCallback): Promise<TData> {
    return new Promise((done, fail) => this.load(url, done, onProgress, fail));
  }

  setPath(path: string): this {
    this.path = path;
    return this;
  }
  setResourcePath(path: string): this {
    this.resourcePath = path;
    return this;
  }
  setCrossOrigin(crossOrigin: string | undefined): this {
    this.crossOrigin = crossOrigin;
    return this;
  }
  setWithCredentials(yes: boolean): this {
    this.withCredentials = yes;
    return this;
  }
  setRequestHeader(lines: Record<string, string>): this {
    this.requestHeader = lines;
    return this;
  }
  setPriority(priority: RequestPriority): this {
    this.priority = priority;
    return this;
  }
  setCache(cache: RequestCache): this {
    this.cache = cache;
    return this;
  }

  /** Gives up on all files that it is fetching. Whoever waits for one gets an `AbortError`. A picture in an `<img>` cannot be stopped. */
  abort(): this {
    this._stopper.abort();
    this._stopper = new AbortController();
    return this;
  }

  /** All that it was told about asking for files, in the words of `fetch`. */
  _request(): RequestInit {
    const { priority, cache, manager, _stopper } = this;
    const known = this.withCredentials || this.crossOrigin === "use-credentials";
    return {
      headers: this.requestHeader,
      credentials: known ? "include" : "same-origin",
      priority,
      cache,
      // Browsers of before 2024 may not know how to listen to two of them.
      signal: AbortSignal.any ? AbortSignal.any([_stopper.signal, manager.abortController.signal]) : _stopper.signal,
    };
  }

  /** Has another loader do a part of the work, in the same way. */
  _instruct<L extends Loader<unknown, never>>(helper: L): L {
    const { path, resourcePath, crossOrigin, withCredentials, requestHeader, priority, cache, _stopper } = this;
    return Object.assign(helper, { path, resourcePath, crossOrigin, withCredentials, requestHeader, priority, cache, _stopper });
  }
}
