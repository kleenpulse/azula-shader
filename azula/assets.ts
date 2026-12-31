import {
  EquirectangularReflectionMapping,
  GLTFLoader,
  HDRLoader,
  LinearFilter,
  LinearMipmapLinearFilter,
  Loader,
  MeshoptDecoder,
  NoColorSpace,
  PMREMGenerator,
  RepeatWrapping,
  SRGBColorSpace,
  Texture,
  type Group,
  type Material,
  type Mesh,
  type WebGLRenderer,
} from "../core/index.ts";

export interface AssetsOptions {
  /** Folder of models, surfaces, skies and pictures. Left out, `assets/` beside the page. */
  root?: string;
  /**
   * Folder that keeps what `baked` has worked out. A page that is opened with `?bake` works everything out again and sends it
   * back there. Left out, the files are read from `baked/` in `root`, and with `?bake` what has no file is sent to `bake/<name>`.
   */
  baked?: string;
}

export interface TextureOptions {
  /** Colour pictures are sRGB; normal maps, roughness and masks are plain numbers (the default). */
  srgb?: boolean;
  /** How many times it repeats across the surface. */
  repeat?: number | [number, number];
  /** Keep the edges instead of wrapping round. */
  clamp?: boolean;
  flipY?: boolean;
}

export interface SurfaceMaps {
  map: Texture;
  normalMap: Texture;
  /** Occlusion in red, roughness in green, metalness in blue, as the materials expect. */
  aoMap: Texture;
  roughnessMap: Texture;
  metalnessMap: Texture;
}

export type Numbers = Float32Array | Uint32Array | Uint16Array | Uint8Array | Int32Array | Int16Array | Int8Array | Uint8ClampedArray;
const KINDS = { Float32Array, Uint32Array, Uint16Array, Uint8Array, Int32Array, Int16Array, Int8Array, Uint8ClampedArray };

/** Lists of numbers as one file: how long the heading is, the heading, and then every list, each on a multiple of eight. */
export function pack(lists: Record<string, Numbers>): Uint8Array<ArrayBuffer> {
  const names = Object.keys(lists);
  const heading = new TextEncoder().encode(JSON.stringify(names.map((n) => [n, lists[n]!.constructor.name, lists[n]!.length])));
  const up = (n: number) => Math.ceil(n / 8) * 8;
  let size = up(4 + heading.length);
  const at = names.map((n) => {
    const from = size;
    size = up(size + lists[n]!.byteLength);
    return from;
  });
  const out = new Uint8Array(size);
  new DataView(out.buffer).setUint32(0, heading.length, true);
  out.set(heading, 4);
  names.forEach((n, i) => out.set(new Uint8Array(lists[n]!.buffer, lists[n]!.byteOffset, lists[n]!.byteLength), at[i]!));
  return out;
}

export function unpack(bytes: ArrayBuffer): Record<string, Numbers> {
  const long = new DataView(bytes).getUint32(0, true);
  const heading = JSON.parse(new TextDecoder().decode(new Uint8Array(bytes, 4, long))) as [string, keyof typeof KINDS, number][];
  const out: Record<string, Numbers> = {};
  let at = Math.ceil((4 + long) / 8) * 8;
  for (const [name, kind, length] of heading) {
    const list = new KINDS[kind](bytes, at, length);
    out[name] = list;
    at = Math.ceil((at + list.byteLength) / 8) * 8;
  }
  return out;
}

export interface Assets {
  texture(path: string, opts?: TextureOptions): Promise<Texture>;
  /** A photographed surface from `textures/<name>`: colour, normal, and occlusion/roughness/metalness. */
  surface(name: string, repeat?: number | [number, number]): Promise<SurfaceMaps>;
  /** A light map from `hdri/<name>.hdr`. `env` lights things; `sky` is the picture itself. */
  hdri(name: string): Promise<{ env: Texture; sky: Texture }>;
  /** A model from `models/<name>.glb`. Each call gives a fresh copy that shares its geometry and textures. */
  model(name: string): Promise<Group>;
  json<T>(path: string): Promise<T>;
  /** Any other file, as it is. */
  bytes(path: string): Promise<ArrayBuffer>;
  /**
   * Numbers that take long to work out and are the same every time: a baked light, a grown tree, a table of waves.
   * They are read from their file when `fresh.json`, the list beside it, says that it is good. Otherwise `make` runs here:
   * slower, and with the same result. Name them after the module that makes them, with a part if there are several:
   * "vortex/sheets", "vortex/sheets#foam".
   */
  baked<T extends Record<string, Numbers>>(name: string, make: () => T | Promise<T>): Promise<T>;
  /** Every name `baked` has been asked for. */
  names(): string[];
  /** Files asked for so far and files done. */
  progress(): { asked: number; done: number };
}

/** The file is not there, so there is no point in asking again. */
class Missing extends Error {}

/**
 * Asks again when a file does not come through. While many scenes are being built the page can be too busy to read
 * for some seconds, and a server may give up on it. That must never stop the show from starting.
 */
export const again = async <T>(ask: () => Promise<T>, tries = 5): Promise<T> => {
  for (let i = 1; ; i++) {
    try {
      return await ask();
    } catch (e) {
      if (e instanceof Missing || i >= tries) throw e;
      await new Promise((r) => setTimeout(r, 200 * i * i));
    }
  }
};

const read = (address: string) =>
  again(async () => {
    const r = await fetch(address);
    if (r.status === 404) throw new Missing(`Missing file: ${address}`);
    if (!r.ok) throw new Error(`${address} answered ${r.status}`);
    return { type: r.headers.get("content-type") ?? "", bytes: await r.arrayBuffer() };
  });

const fileOf = (name: string) => `${name.replace(/[/#]/g, "-")}.bin`;
const through = (bytes: ArrayBuffer | Uint8Array<ArrayBuffer>, packer: CompressionStream | DecompressionStream) =>
  new Response(new Blob([bytes]).stream().pipeThrough(packer)).arrayBuffer();

/** Sends numbers to the folder they will be read from, one after the other, each with the list of all that are there by then. */
function sender(folder: string): (name: string, lists: Uint8Array<ArrayBuffer>) => Promise<void> {
  const there: string[] = [];
  let line = Promise.resolve();
  const send = async (file: string, body: BodyInit) => {
    const r = await fetch(folder + file, { method: "POST", body });
    if (!r.ok) throw new Error(`${folder}${file} was not taken: ${r.status}`);
  };
  return (name, lists) =>
    (line = line.then(async () => {
      try {
        await send(fileOf(name), await through(lists, new CompressionStream("gzip")));
        there.push(name);
        await send("fresh.json", JSON.stringify(there));
      } catch (e) {
        // The page has its numbers. Only the next one will have to work them out, too.
        console.warn(`${name} is not kept: ${String(e)}`);
      }
    }));
}

export function createAssets(renderer: WebGLRenderer, { root = "assets/", baked }: AssetsOptions = {}): Assets {
  const pmrem = new PMREMGenerator(renderer);
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const images = new Map<string, Promise<ImageBitmap>>();
  const hdris = new Map<string, Promise<{ env: Texture; sky: Texture }>>();
  const models = new Map<string, Promise<Group>>();
  const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const hdr = new HDRLoader();
  let asked = 0;
  let done = 0;
  const track = <T>(p: Promise<T>): Promise<T> => {
    asked++;
    return p.finally(() => {
      done++;
    });
  };
  Loader.DEFAULT_MATERIAL_NAME = "surface";

  const baking = new URLSearchParams(location.search).has("bake");
  const shelf = baked ?? `${root}baked/`;
  const sendBack = baking && baked !== undefined ? sender(baked) : null;
  const names = new Set<string>();
  let usable: Promise<Set<string>> | undefined;
  const fresh = () =>
    (usable ??= sendBack
      ? Promise.resolve(new Set<string>())
      : read(`${shelf}fresh.json`).then(
          ({ bytes }) => new Set(JSON.parse(new TextDecoder().decode(bytes)) as string[]),
          () => new Set<string>(),
        ));

  const image = (path: string, flipY: boolean) => {
    const key = `${path}|${flipY}`;
    let p = images.get(key);
    if (!p) {
      p = track(
        read(root + path).then(({ bytes, type }) =>
          createImageBitmap(new Blob([bytes], { type }), {
            imageOrientation: flipY ? "flipY" : "none",
            premultiplyAlpha: "none",
            colorSpaceConversion: "none",
          }),
        ),
      );
      images.set(key, p);
    }
    return p;
  };

  const assets: Assets = {
    async texture(path, o = {}) {
      const t = new Texture(await image(path, o.flipY ?? true));
      t.flipY = false;
      t.colorSpace = o.srgb ? SRGBColorSpace : NoColorSpace;
      if (!o.clamp) t.wrapS = t.wrapT = RepeatWrapping;
      const [rx, ry] = Array.isArray(o.repeat) ? o.repeat : [o.repeat ?? 1, o.repeat ?? 1];
      t.repeat.set(rx, ry);
      t.minFilter = LinearMipmapLinearFilter;
      t.magFilter = LinearFilter;
      t.generateMipmaps = true;
      t.anisotropy = maxAniso;
      t.needsUpdate = true;
      return t;
    },
    async surface(name, repeat = 1) {
      const dir = `textures/${name}/`;
      const [map, normalMap, arm] = await Promise.all([
        assets.texture(`${dir}color.webp`, { srgb: true, repeat }),
        assets.texture(`${dir}normal.webp`, { repeat }),
        assets.texture(`${dir}arm.webp`, { repeat }),
      ]);
      return { map, normalMap, aoMap: arm, roughnessMap: arm, metalnessMap: arm };
    },
    hdri(name) {
      let p = hdris.get(name);
      if (!p) {
        p = track(
          again(() => hdr.loadAsync(`${root}hdri/${name}.hdr`)).then((sky) => {
            sky.mapping = EquirectangularReflectionMapping;
            const env = pmrem.fromEquirectangular(sky).texture;
            // Smaller copies, so that a shader can read the sky softly with textureLod.
            sky.generateMipmaps = true;
            sky.minFilter = LinearMipmapLinearFilter;
            sky.wrapS = RepeatWrapping;
            sky.needsUpdate = true;
            return { env, sky };
          }),
        );
        hdris.set(name, p);
      }
      return p;
    },
    async model(name) {
      let p = models.get(name);
      if (!p) {
        p = track(
          again(() => gltf.loadAsync(`${root}models/${name}.glb`)).then((g) => {
            g.scene.traverse((o) => {
              const mesh = o as Mesh;
              if (!mesh.isMesh) return;
              mesh.castShadow = mesh.receiveShadow = true;
              for (const m of ([] as Material[]).concat(mesh.material)) {
                for (const v of Object.values(m)) if (v instanceof Texture) v.anisotropy = maxAniso;
              }
            });
            return g.scene;
          }),
        );
        models.set(name, p);
      }
      return (await p).clone(true);
    },
    bytes: async (path) => (await track(read(root + path))).bytes,
    json: async <T>(path: string) => JSON.parse(new TextDecoder().decode((await track(read(root + path))).bytes)) as T,
    async baked<T extends Record<string, Numbers>>(name: string, make: () => T | Promise<T>): Promise<T> {
      names.add(name);
      if ((await fresh()).has(name)) {
        try {
          const { bytes } = await track(read(shelf + fileOf(name)));
          return unpack(await through(bytes, new DecompressionStream("gzip"))) as T;
        } catch (e) {
          console.info(`${name} is worked out again: ${String(e)}`);
        }
      }
      const made = await make();
      if (sendBack) await sendBack(name, pack(made));
      else if (baking) await fetch(`bake/${encodeURIComponent(name)}`, { method: "POST", body: pack(made) });
      return made;
    },
    names: () => [...names],
    progress: () => ({ asked, done }),
  };
  return assets;
}
