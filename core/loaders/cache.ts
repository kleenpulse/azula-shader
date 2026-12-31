/** A blob has an address only for a while, and later the same one can mean something else. */
const PASSING = /^[^:]*:blob:/;

/**
 * Files that were fetched before, for whoever asks for one again. It keeps nothing until `enabled` is true, and then everything until
 * `clear`. The keys are "file:" and "image:", followed by the address.
 */
export const Cache = {
  enabled: false,
  files: {} as Record<string, unknown>,

  add(key: string, file: unknown): void {
    if (Cache.enabled && !PASSING.test(key)) Cache.files[key] = file;
  },

  /** What is there under this key. Nothing at all while the cache is off. */
  get(key: string): unknown {
    return Cache.enabled ? Cache.files[key] : undefined;
  },

  remove(key: string): void {
    delete Cache.files[key];
  },

  clear(): void {
    Cache.files = {};
  },
};
