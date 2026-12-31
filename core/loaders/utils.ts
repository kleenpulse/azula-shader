export const LoaderUtils = {
  /** The folder that a file is in, with the "/" at its end. */
  extractUrlBase(url: string): string {
    const end = url.lastIndexOf("/") + 1;
    return end ? url.slice(0, end) : "./";
  },

  /** Where a file is that another one names, if that one is in the folder `path`. Empty for what is no name. */
  resolveURL(url: string, path: string): string {
    if (typeof url !== "string" || !url) return "";
    if (/^(?:https?:)?\/\/|^blob:|^data:.*,/i.test(url)) return url;
    // From the root of the server, if the folder is on one.
    const server = url.startsWith("/") ? /^https?:\/\/[^/]+/i.exec(path)?.[0] : undefined;
    return (server ?? path) + url;
  },
};
