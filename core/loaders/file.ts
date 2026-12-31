import { Loader } from "./loader.ts";
import { count, read, type OnErrorCallback, type OnProgressCallback } from "./read.ts";

/** What becomes of a file, by the name that `responseType` has for it. */
interface Kinds {
  "": string;
  text: string;
  arraybuffer: ArrayBuffer;
  blob: Blob;
  document: Document;
  json: unknown;
}
export type FileKind = keyof Kinds;

/** Any file, as text if nothing else is said. Two who ask for the same one at the same time get it from one request. */
export class FileLoader<TData = string | ArrayBuffer> extends Loader<TData> {
  /** What the file is, such as "image/svg+xml" for a document. With "charset=" in it, text is read in these letters. */
  mimeType = "";
  responseType: FileKind = "";

  setMimeType(type: string): this {
    this.mimeType = type;
    return this;
  }

  setResponseType<K extends FileKind>(kind: K): FileLoader<Kinds[K]> & this {
    this.responseType = kind;
    return this as FileLoader<Kinds[K]> & this;
  }

  load(url: string, onLoad?: (data: TData) => void, onProgress?: OnProgressCallback, onError?: OnErrorCallback): void {
    const { manager, mimeType, responseType } = this;
    const address = manager.resolveURL(this.path + url);
    const how = this._request();
    const letters = responseType === "" && /charset="?([^;"\s]+)/i.exec(mimeType)?.[1];
    const take = async (): Promise<unknown> => {
      if (responseType === "blob") return read(address, "blob", how, onProgress);
      if (responseType === "arraybuffer") return read(address, "arrayBuffer", how, onProgress);
      if (letters) return new TextDecoder(letters).decode(await read(address, "arrayBuffer", how, onProgress));
      const text = await read(address, "text", how, onProgress);
      if (responseType === "json") return JSON.parse(text);
      if (responseType === "document") return new DOMParser().parseFromString(text, (mimeType || "text/html") as DOMParserSupportedType);
      return text;
    };
    take().then(...count(manager, address, onLoad as ((data: unknown) => void) | undefined, onError));
  }
}
