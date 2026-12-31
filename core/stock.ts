// Things as plain data, in the form that three.js writes them in, so that either of the two can read the files of the other.

/** What is written into a file, or comes out of one. */
// biome-ignore lint/suspicious/noExplicitAny: what comes out of a file can be anything
export type Plain = Record<string, any>;

/** What the things in a scene have in common: each of them is written once, and found by its uuid. */
export interface Stock {
  geometries: Record<string, Plain>;
  materials: Record<string, Plain>;
  textures: Record<string, Plain>;
  images: Record<string, Plain>;
  shapes: Record<string, Plain>;
  skeletons: Record<string, Plain>;
  animations: Record<string, Plain>;
  nodes: Record<string, Plain>;
}
export const openStock = (): Stock => ({ geometries: {}, materials: {}, textures: {}, images: {}, shapes: {}, skeletons: {}, animations: {}, nodes: {} });

/** What `toJSON` is given: the stock of a scene, or nothing if a thing is written by itself. `JSON.stringify` hands over a name instead. */
export type Meta = Stock | string | undefined;
export const isAlone = (meta: Meta): meta is string | undefined => typeof meta !== "object";

/** Stands at the top of a file and says what is in it. */
export const about = (type: string, by = type): Plain => ({ version: 4.7, type, generator: `${by}.toJSON` });

/** Writes something down unless that has been done already, and says under which name. */
export function once(shelf: Record<string, Plain>, thing: { readonly uuid: string }, write: () => Plain): string {
  const { uuid } = thing;
  if (!shelf[uuid]) {
    const { metadata: _, ...json } = write();
    shelf[uuid] = json;
  }
  return uuid;
}

/** All that has come together, as lists. What is empty is left out. */
export function lists(stock: Partial<Stock>): Plain {
  return Object.fromEntries(
    Object.entries(stock)
      .map(([name, shelf]) => [name, Object.values(shelf)] as const)
      .filter(([, things]) => things.length > 0),
  );
}

/** What somebody wants to remember about a thing, if there is anything. */
export const remembered = (userData: Record<string, unknown>): Plain => (Object.keys(userData).length ? { userData } : {});
