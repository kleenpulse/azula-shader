import {
  GLTFLoader,
  HDRLoader,
  ImageBitmapLoader,
  LinearSRGBColorSpace,
  Mesh,
  MeshBasicMaterial,
  NearestFilter,
  OrthographicCamera,
  PlaneGeometry,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  WebGLRenderer,
} from "../../index.ts";
import { near, pixel, type Checks } from "./frame.ts";

const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
/** The address of a small picture: red above, blue below. */
async function picture(type: string): Promise<string> {
  const paper = Object.assign(document.createElement("canvas"), { width: 8, height: 8 });
  const pen = paper.getContext("2d")!;
  pen.fillStyle = "#f00";
  pen.fillRect(0, 0, 8, 4);
  pen.fillStyle = "#00f";
  pen.fillRect(0, 4, 8, 4);
  return URL.createObjectURL((await new Promise<Blob | null>((give) => paper.toBlob(give, type, 1)))!);
}
const wall = (map: Texture) => new Mesh(new PlaneGeometry(2, 2), new MeshBasicMaterial({ map }));
const above = (gl: WebGL2RenderingContext) => [...pixel(gl, 32, 48).slice(0, 3), ...pixel(gl, 32, 16).slice(0, 3)];

export default {
  "a picture from a file stands upright": async ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const map = await new TextureLoader().loadAsync(await picture("image/png"));
    map.colorSpace = SRGBColorSpace;
    map.magFilter = NearestFilter;
    renderer.render(wall(map), flat);
    near(above(renderer.getContext()), [255, 0, 0, 0, 0, 255], 0, "Above and below");
  },

  "a picture that is decoded beside the page stands as it was decoded": async ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const map = new Texture(await new ImageBitmapLoader().loadAsync(await picture("image/webp")));
    map.colorSpace = SRGBColorSpace;
    map.needsUpdate = true;
    renderer.render(wall(map), flat);
    // WebP blurs the colours a little.
    near(above(renderer.getContext()), [0, 0, 255, 255, 0, 0], 6, "Above and below");
  },

  "a sky from an .hdr file is brighter than white": async ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    renderer.outputColorSpace = LinearSRGBColorSpace;
    // Two points: 2^(131 - 136) times 128, 64 and 0, which is 4, 2 and 0, and then nothing at all.
    const head = new TextEncoder().encode("#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 1 +X 2\n");
    const file = new Blob([head, new Uint8Array([128, 64, 0, 131, 0, 0, 0, 0])]);
    const map = await new HDRLoader().loadAsync(URL.createObjectURL(file));
    map.magFilter = NearestFilter;
    const material = new MeshBasicMaterial({ map });
    material.color.setScalar(1 / 8);
    renderer.render(new Mesh(new PlaneGeometry(2, 2), material), flat);
    const gl = renderer.getContext();
    near([...pixel(gl, 16, 32), ...pixel(gl, 48, 32)], [128, 64, 0, 255, 0, 0, 0, 255], 1, "An eighth of it");
  },

  "a model from a file is drawn where it says and in its colour": async ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const corners = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]);
    const order = new Uint16Array([0, 1, 2, 2, 1, 3]);
    const bytes = new Uint8Array(corners.byteLength + order.byteLength);
    bytes.set(new Uint8Array(corners.buffer));
    bytes.set(new Uint8Array(order.buffer), corners.byteLength);
    const model = {
      asset: { version: "2.0" },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ name: "tile", mesh: 0, translation: [-1, 0, -0.5] }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
      materials: [{ extensions: { KHR_materials_unlit: {} }, pbrMetallicRoughness: { baseColorFactor: [1, 0.5, 0, 1] } }],
      extensionsUsed: ["KHR_materials_unlit"],
      buffers: [{ byteLength: bytes.length, uri: `data:application/octet-stream;base64,${btoa(String.fromCharCode(...bytes))}` }],
      bufferViews: [
        { buffer: 0, byteLength: 48 },
        { buffer: 0, byteOffset: 48, byteLength: 12 },
      ],
      accessors: [
        { bufferView: 0, componentType: 5126, count: 4, type: "VEC3", min: [0, 0, 0], max: [1, 1, 0] },
        { bufferView: 1, componentType: 5123, count: 6, type: "SCALAR" },
      ],
    };
    const { scene } = await new GLTFLoader().parseAsync(JSON.stringify(model));
    renderer.outputColorSpace = LinearSRGBColorSpace;
    renderer.render(scene, flat);
    const gl = renderer.getContext();
    near(
      [...pixel(gl, 16, 48), ...pixel(gl, 48, 48), ...pixel(gl, 16, 16)],
      [255, 128, 0, 255, 0, 0, 0, 255, 0, 0, 0, 255],
      1,
      "Upper left, upper right, lower left",
    );
  },
} satisfies Checks;
