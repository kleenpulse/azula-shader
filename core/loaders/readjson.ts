import type { Loader, OnErrorCallback, OnProgressCallback } from "./loader.ts";
import { count, make } from "./read.ts";

/** Fetches a file for one of the loaders below, reads it as JSON and has something made of it. */
export function readJSON<J, T>(
  loader: Loader<T>,
  url: string,
  of: (json: J, address: string) => T | Promise<T>,
  onLoad?: (made: T) => void,
  onProgress?: OnProgressCallback,
  onError?: OnErrorCallback,
): void {
  const { manager } = loader;
  const address = manager.resolveURL(loader.path + url);
  const read = (file: ArrayBuffer) => of(JSON.parse(new TextDecoder().decode(file)), address);
  make(address, read, onProgress, loader._request()).then(...count(manager, address, onLoad, onError));
}
