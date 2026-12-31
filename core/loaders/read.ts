// Fetching files, for the loaders of this folder.
import { Cache } from "./cache.ts";
import type { LoadingManager } from "./manager.ts";

export type OnProgressCallback = (event: ProgressEvent) => void;
export type OnErrorCallback = (error: unknown) => void;

/** What the server has to say. Anything but the file itself is an error, and `response` in it is the answer that came instead. */
async function request(url: string, how?: RequestInit): Promise<Response> {
  const response = await fetch(url, how);
  if (response.ok) return response;
  throw Object.assign(new Error(`${url} cannot be loaded: the server answered ${response.status}.`), { response });
}

/** The same answer, and whoever listens hears about every piece of it. */
function counted(response: Response, listeners: readonly OnProgressCallback[]): Response {
  const { body, headers } = response;
  if (!listeners.length || !body) return response;
  // A server that packs its files leaves their size out, and can say it here.
  const total = Number(headers.get("X-File-Size") ?? headers.get("Content-Length"));
  let loaded = 0;
  const pieces = new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
    transform(piece, on) {
      loaded += piece.byteLength;
      const event = new ProgressEvent("progress", { lengthComputable: total > 0, loaded, total });
      for (const listener of listeners) listener(event);
      on.enqueue(piece);
    },
  });
  return new Response(body.pipeThrough(pieces), { headers });
}

/** What a file can be taken as. */
export interface Forms {
  text: string;
  arrayBuffer: ArrayBuffer;
  blob: Blob;
}
const IS: Record<keyof Forms, (file: unknown) => boolean> = {
  text: (file) => typeof file === "string",
  arrayBuffer: (file) => file instanceof ArrayBuffer,
  blob: (file) => file instanceof Blob,
};

interface Delivery {
  file: Promise<unknown>;
  listeners: OnProgressCallback[];
  signal: AbortSignal | null | undefined;
}
/** The files that are on their way, by their form and address. Whoever asks for one of them waits for the same delivery. */
const underway = new Map<string, Delivery>();

export function read<F extends keyof Forms>(url: string, form: F, how?: RequestInit, onProgress?: OnProgressCallback): Promise<Forms[F]> {
  const key = `file:${url}`;
  const kept = Cache.get(key);
  if (IS[form](kept)) return Promise.resolve(kept as Forms[F]);
  const name = `${form} ${url}`;
  let delivery = underway.get(name);
  if (!delivery || delivery.signal?.aborted) {
    const listeners: OnProgressCallback[] = [];
    const fetched = async () => {
      try {
        const file = await counted(await request(url, how), listeners)[form]();
        Cache.add(key, file);
        return file;
      } finally {
        if (underway.get(name)?.listeners === listeners) underway.delete(name);
      }
    };
    delivery = { file: fetched(), listeners, signal: how?.signal };
    underway.set(name, delivery);
  }
  if (onProgress) delivery.listeners.push(onProgress);
  return delivery.file as Promise<Forms[F]>;
}

/** Fetches a file and makes something of it. What goes wrong with it is told together with its address. */
export async function make<T>(url: string, of: (data: ArrayBuffer) => T | Promise<T>, onProgress?: OnProgressCallback, how?: RequestInit): Promise<T> {
  const data = await read(url, "arrayBuffer", how, onProgress);
  try {
    return await of(data);
  } catch (error) {
    throw new Error(`${url}: ${error instanceof Error ? error.message : error}`, { cause: error });
  }
}

/**
 * Has a manager count a file, from now on. Call the first function with what has come of it, or the second one with what went wrong. It
 * counts as done a moment after that: whoever has waited for it may ask for the next one right away, and between the two nothing is ready.
 */
export function count<T>(
  manager: LoadingManager,
  url: string,
  onLoad: ((data: T) => void) | undefined,
  onError: OnErrorCallback = console.error,
): [done: (data: T) => void, failed: (error: unknown) => void] {
  manager.itemStart(url);
  const end = () => setTimeout(() => manager.itemEnd(url));
  return [
    (data) => {
      end();
      try {
        onLoad?.(data);
      } catch (error) {
        manager.itemError(url);
        throw error;
      }
    },
    (error) => {
      end();
      onError(error);
      manager.itemError(url);
    },
  ];
}

const COMPLETE = /^[a-z][a-z\d+.-]*:/i;

/** Where a file is that another one names: in the same folder, unless the name says more than that. */
export function beside(folder: string, name: string): string {
  if (COMPLETE.test(name)) return name;
  if (COMPLETE.test(folder)) return new URL(name, folder).href;
  return name.startsWith("/") ? name : folder + name;
}
