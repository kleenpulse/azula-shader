import {
  AlwaysStencilFunc,
  Color,
  DataTexture,
  EqualStencilFunc,
  FloatType,
  FramebufferTexture,
  LineBasicMaterial,
  LineSegments,
  BufferGeometry,
  Mesh,
  MeshBasicMaterial,
  NearestFilter,
  OrthographicCamera,
  PlaneGeometry,
  ReplaceStencilOp,
  RGBAFormat,
  Scene,
  Vector2,
  Vector3,
  Vector4,
  Box2,
  WebGLRenderTarget,
  WebGLRenderer,
  type Material,
} from "../../index.ts";
import { near, pixel, type Checks, type Place } from "./frame.ts";

const RED = [255, 0, 0, 255];
const GREEN = [0, 255, 0, 255];
const BLUE = [0, 0, 255, 255];
const BLACK = [0, 0, 0, 255];

/** The whole canvas is two units wide and high. */
const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 10);
const shape = new PlaneGeometry(1, 1);
/** A sheet of one colour: how wide and high, where its middle is, and how near it is. */
function sheet(material: Material, width = 2, height = 2, x = 0, y = 0, z = -5): Mesh {
  const mesh = new Mesh(shape, material);
  mesh.scale.set(width, height, 1);
  mesh.position.set(x, y, z);
  return mesh;
}
const paint = (color: number, more: object = {}): MeshBasicMaterial => new MeshBasicMaterial({ color, ...more });

function bench({ canvas }: Place, stencil = false) {
  const renderer = new WebGLRenderer({ canvas, stencil, antialias: false });
  renderer.setClearColor(0x000000, 1);
  const gl = renderer.getContext() as WebGL2RenderingContext;
  return { renderer, gl, left: () => pixel(gl, 16, 32), right: () => pixel(gl, 48, 32) };
}

/** Four squares, each of its own colour. */
function squares(size = 8): DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) data.set([(i % size) * 30, Math.floor(i / size) * 30, 90, 255], i * 4);
  const map = new DataTexture(data, size, size);
  map.needsUpdate = true;
  return map;
}

export default {
  "a mark that one thing leaves decides where the next one is drawn": (place) => {
    const { renderer, left, right } = bench(place, true);
    const mark = paint(0x000000, {
      colorWrite: false,
      depthWrite: false,
      stencilWrite: true,
      stencilRef: 1,
      stencilFunc: AlwaysStencilFunc,
      stencilZPass: ReplaceStencilOp,
    });
    const inside = paint(0x00ff00, { stencilWrite: true, stencilRef: 1, stencilFunc: EqualStencilFunc });
    const [hole, all] = [sheet(mark, 1, 2, -0.5), sheet(inside)];
    all.renderOrder = 1;
    const scene = new Scene().add(hole, all);
    for (let i = 0; i < 2; i++) {
      renderer.render(scene, camera);
      near(left(), GREEN, 0, "Where the mark is");
      near(right(), BLACK, 0, "Where it is not");
    }
  },

  "while a buffer is locked, no material writes into it": (place) => {
    const { renderer, gl, left, right } = bench(place, true);
    const { color, depth, stencil } = renderer.state.buffers;
    renderer.autoClear = false;
    renderer.clear();
    // The way in which effects draw a mask: only the marks, whatever the materials say.
    color.setMask(false);
    depth.setMask(false);
    color.setLocked(true);
    depth.setLocked(true);
    stencil.setTest(true);
    stencil.setOp(gl.REPLACE, gl.REPLACE, gl.REPLACE);
    stencil.setFunc(gl.ALWAYS, 1, 0xffffffff);
    stencil.setLocked(true);
    renderer.render(new Scene().add(sheet(paint(0xff0000), 1, 2, 0.5)), camera);
    near(right(), BLACK, 0, "While the colours are locked");
    color.setLocked(false);
    depth.setLocked(false);
    stencil.setLocked(false);
    stencil.setFunc(gl.EQUAL, 1, 0xffffffff);
    stencil.setOp(gl.KEEP, gl.KEEP, gl.KEEP);
    stencil.setLocked(true);
    renderer.render(new Scene().add(sheet(paint(0x0000ff))), camera);
    near(right(), BLUE, 0, "Inside the mask");
    near(left(), BLACK, 0, "Outside");
    stencil.setLocked(false);
    renderer.render(new Scene().add(sheet(paint(0x00ff00), 2, 2, 0, 0, -4)), camera);
    near(left(), GREEN, 0, "Without a mask again");
  },

  "what has been drawn becomes a picture for a shader": (place) => {
    const { renderer, left, right } = bench(place);
    const copy = new FramebufferTexture(32, 64);
    copy.minFilter = copy.magFilter = NearestFilter;
    renderer.render(new Scene().add(sheet(paint(0xff0000), 1, 2, -0.5), sheet(paint(0x0000ff), 1, 2, 0.5)), camera);
    renderer.copyFramebufferToTexture(copy, new Vector2(32, 0));
    renderer.render(new Scene().add(sheet(paint(0xffffff, { map: copy }), 1, 2, -0.5)), camera);
    near(left(), BLUE, 0, "The right half, on the left");
    near(right(), BLACK, 0, "Nothing on the right");
    // The same with a target, and with several samples for each point.
    const target = new WebGLRenderTarget(32, 64, { samples: 4 });
    renderer.setRenderTarget(target);
    renderer.render(new Scene().add(sheet(paint(0x00ff00))), camera);
    renderer.copyFramebufferToTexture(copy);
    renderer.setRenderTarget(null);
    renderer.render(new Scene().add(sheet(paint(0xffffff, { map: copy }))), camera);
    near(left(), GREEN, 0, "Out of a target");
  },

  "a part of one texture goes to a place in another": (place) => {
    const { renderer } = bench(place);
    const target = new WebGLRenderTarget(8, 8);
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x0000ff, 1);
    renderer.clear();
    renderer.copyTextureToTexture(squares(), target.texture, new Box2(new Vector2(2, 1), new Vector2(5, 3)), new Vector2(4, 5));
    const all = new Uint8Array(8 * 8 * 4);
    renderer.readRenderTargetPixels(target, 0, 0, 8, 8, all);
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        const inside = x >= 4 && x < 7 && y >= 5 && y < 7;
        near(all.subarray((y * 8 + x) * 4, (y * 8 + x) * 4 + 4), inside ? [(x - 2) * 30, (y - 4) * 30, 90, 255] : BLUE, 0, `The point ${x}, ${y}`);
      }
  },

  "pixels come back without anybody waiting for them": async (place) => {
    const { renderer } = bench(place);
    const target = new WebGLRenderTarget(16, 16, { type: FloatType, format: RGBAFormat });
    renderer.setRenderTarget(target);
    renderer.render(new Scene().add(sheet(new MeshBasicMaterial({ color: new Color(3.5, 0.25, 0) }), 1, 2, 0.5)), camera);
    const [now, later] = [new Float32Array(4 * 2 * 4), new Float32Array(4 * 2 * 4)];
    renderer.readRenderTargetPixels(target, 6, 3, 4, 2, now);
    const same = await renderer.readRenderTargetPixelsAsync(target, 6, 3, 4, 2, later);
    if (same !== later) throw new Error("It gives back another array than the one it was given.");
    near(later, now, 0, "Read later");
    near(later.subarray(8, 12), [3.5, 0.25, 0, 1], 1e-6, "The third point");
  },

  "somebody else may draw with the same context": (place) => {
    const { renderer, gl, left, right } = bench(place);
    const scene = new Scene().add(sheet(paint(0x00ff00), 1, 2, -0.5));
    renderer.render(scene, camera);
    // They leave everything in disorder.
    gl.bindVertexArray(null);
    gl.useProgram(null);
    gl.enable(gl.SCISSOR_TEST);
    gl.scissor(0, 0, 1, 1);
    gl.viewport(0, 0, 5, 5);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ZERO, gl.ONE);
    gl.colorMask(false, true, false, true);
    gl.depthFunc(gl.NEVER);
    gl.depthMask(false);
    gl.clearColor(1, 0, 1, 1);
    gl.frontFace(gl.CW);
    gl.enable(gl.CULL_FACE);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
    renderer.resetState();
    renderer.render(scene, camera);
    near(left(), GREEN, 0, "The thing");
    near(right(), BLACK, 0, "The background");
    if (gl.getParameter(gl.FRAMEBUFFER_BINDING) !== null) throw new Error("It still draws into somebody else's target.");
  },

  "a shape is drawn at once when somebody asks for it in the middle of a picture": (place) => {
    const { renderer, left, right } = bench(place);
    const [thing, other] = [sheet(paint(0xff0000), 1, 2, -0.5), sheet(paint(0x00ff00), 1, 2, 0.5)];
    const blue = paint(0x0000ff);
    let asked = 0;
    thing.onBeforeRender = (r, scene, seen) => {
      asked++;
      other.updateMatrixWorld();
      r.renderBufferDirect(seen, scene, shape, blue, other, null);
    };
    const scene = new Scene().add(thing);
    for (let i = 1; i < 4; i++) {
      renderer.render(scene, camera);
      near(left(), RED, 0, "What is in the scene");
      near(right(), BLUE, 0, "What is not");
      if (asked !== i) throw new Error(`It was asked ${asked} times in ${i} pictures.`);
    }
  },

  "without sorting, glass is drawn in the order in which it was made": (place) => {
    const { renderer, left } = bench(place);
    const glass = (color: number, z: number): Mesh => sheet(paint(color, { transparent: true, opacity: 0.999, depthWrite: false }), 2, 2, 0, 0, z);
    const scene = new Scene().add(glass(0x00ff00, -2), glass(0xff0000, -7));
    renderer.render(scene, camera);
    near(left(), GREEN, 1, "Sorted, the nearer one is last");
    renderer.sortObjects = false;
    renderer.render(scene, camera);
    near(left(), RED, 1, "As they were made, the farther one is");
  },

  "a clear leaves what it is told to leave": (place) => {
    const { renderer, left, right } = bench(place);
    renderer.render(new Scene().add(sheet(paint(0xff0000), 1, 2, -0.5, 0, -2)), camera);
    renderer.autoClearColor = false;
    renderer.autoClearDepth = false;
    renderer.render(new Scene().add(sheet(paint(0x00ff00), 2, 2, 0, 0, -5)), camera);
    near(left(), RED, 0, "Behind what is still there");
    near(right(), GREEN, 0, "Beside it");
    renderer.autoClearDepth = true;
    renderer.render(new Scene().add(sheet(paint(0x0000ff), 2, 1, 0, 0, -6)), camera);
    near(left(), BLUE, 0, "Once the distances are gone");
    const size = renderer.getCurrentViewport(new Vector4()).toArray();
    near(size, [0, 0, 64, 64], 0, "Where it draws");
  },

  "a thing whose matrix is made by hand is there from the first picture": (place) => {
    const { renderer, left, right } = bench(place);
    const still = new Mesh(new PlaneGeometry(1, 2).translate(-0.5, 0, -3), paint(0x00ff00));
    still.matrixAutoUpdate = false;
    const line = new LineSegments(
      new BufferGeometry().setFromPoints([new Vector3(0, 0.02, -3), new Vector3(1, 0.02, -3)]),
      new LineBasicMaterial({ color: 0xff0000 }),
    );
    line.matrixAutoUpdate = false;
    renderer.render(new Scene().add(still, line), camera);
    near(left(), GREEN, 0, "The sheet");
    near(right(), RED, 0, "The line");
  },
} satisfies Checks;
