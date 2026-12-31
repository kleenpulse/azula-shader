import {
  BoxGeometry,
  DataTexture,
  DepthTexture,
  DirectionalLight,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  WebGLRenderer,
  WebGLRenderTarget,
} from "../../index.ts";
import { near, pixel, type Checks } from "./frame.ts";

const wait = (ms: number) => new Promise((go) => setTimeout(go, ms));
const eye = () => {
  const camera = new PerspectiveCamera(40, 1, 0.1, 20);
  camera.position.set(0, 0, 4);
  return camera;
};
/** A few lit things with a shadow and a picture. */
function room() {
  const map = new DataTexture(
    new Uint8Array(4 * 4 * 4).map((_, i) => (i * 37) % 256),
    4,
    4,
  );
  map.needsUpdate = true;
  const sun = new DirectionalLight(0xffffff, 3);
  sun.position.set(1, 2, 3);
  sun.castShadow = true;
  const ball = new Mesh(new SphereGeometry(0.6), new MeshStandardMaterial({ map }));
  const boxes = new InstancedMesh(new BoxGeometry(0.3, 0.3, 0.3), new MeshStandardMaterial({ color: 0xff8844 }), 3);
  for (let i = 0; i < 3; i++) boxes.setMatrixAt(i, new Matrix4().makeTranslation(i - 1, -0.9, 0));
  for (const thing of [ball, boxes]) thing.castShadow = thing.receiveShadow = true;
  return { scene: new Scene().add(sun, ball, boxes), sun, ball, boxes, map };
}
function whole(renderer: WebGLRenderer): Uint8Array {
  const gl = renderer.getContext();
  const all = new Uint8Array(64 * 64 * 4);
  gl.readPixels(0, 0, 64, 64, gl.RGBA, gl.UNSIGNED_BYTE, all);
  return all;
}

export default {
  "after a scene has been made ready, the first picture builds nothing more": async ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const { scene } = room();
    const camera = eye();
    await renderer.compileAsync(scene, camera);
    const ready = renderer.info.programs.length;
    renderer.render(scene, camera);
    near([renderer.info.programs.length], [ready], 0, "Shaders in use");
    if (!ready) throw new Error("Nothing was built beforehand.");
  },

  "whatever is thrown away is given back": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const { info } = renderer;
    const count = () => [info.memory.geometries, info.memory.textures, info.programs.length];
    const { scene, sun, ball, boxes, map } = room();
    // Another check may have a ball that is just like it, and as long as somebody has that one, the card keeps both.
    ball.geometry = new SphereGeometry(0.617);
    renderer.render(scene, eye());
    const target = new WebGLRenderTarget(8, 8, { depthTexture: new DepthTexture(8, 8) });
    renderer.setRenderTarget(target);
    renderer.render(scene, eye());
    renderer.setRenderTarget(null);
    const full = count();
    target.dispose();
    for (const thing of [ball, boxes]) {
      thing.geometry.dispose();
      thing.material.dispose();
    }
    boxes.dispose();
    map.dispose();
    sun.dispose();
    // What stays belongs to the engine itself: the table of mirroring, and the shaders of shadows, one of them for copies.
    near(count(), [0, 1, 2], 0, `Of ${full.join(", ")} geometries, textures and shaders`);
    renderer.render(scene, eye());
    near(count(), [full[0]!, full[1]! - 2, full[2]! - 2], 0, "Used again, all of it is there again, except for the target");
  },

  "a graphics card that gives up and comes back shows the same picture": async ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const { scene } = room();
    const camera = eye();
    renderer.render(scene, camera);
    const before = whole(renderer);
    const gl = renderer.getContext();
    const card = gl.getExtension("WEBGL_lose_context")!;
    card.loseContext();
    await wait(30);
    // Nothing of this may fail while there is nothing to draw with.
    renderer.render(scene, camera);
    renderer.clear();
    card.restoreContext();
    for (let i = 0; i < 100 && gl.isContextLost(); i++) await wait(20);
    await wait(30);
    renderer.render(scene, camera);
    near(whole(renderer), before, 0, "The picture");
  },

  "a shader with a mistake in it is named, and everything else is drawn": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 2);
    const broken = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({ name: "torn", fragmentShader: "void main() {\n  gl_FragColor = vec4( mistake );\n}" }),
    );
    const { error } = console;
    const said: string[] = [];
    console.error = (...words) => said.push(words.join(" "));
    try {
      for (let i = 0; i < 3; i++) renderer.render(new Group().add(broken, new Mesh(new PlaneGeometry(2, 2), new MeshBasicMaterial({ color: 0x00ff00 }))), flat);
    } finally {
      console.error = error;
    }
    near(pixel(renderer.getContext(), 32, 32), [0, 255, 0, 255], 0, "The other wall");
    if (said.length !== 1 || !/"torn"/.test(said[0]!) || !/mistake/.test(said[0]!)) throw new Error(`It was said ${said.length} times: ${said.join("\n")}`);
  },

  "a picture can be drawn in the middle of another one": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 2);
    const inner = new Mesh(new PlaneGeometry(2, 2), new MeshBasicMaterial({ color: 0x3366cc }));
    const target = new WebGLRenderTarget(4, 4);
    const screen = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: target.texture }));
    screen.onBeforeRender = () => {
      renderer.setRenderTarget(target);
      renderer.render(inner, flat);
      renderer.setRenderTarget(null);
    };
    const late = new Mesh(new PlaneGeometry(0.5, 0.5).translate(0.75, 0.75, 0), new MeshBasicMaterial({ color: 0xff0000 }));
    late.renderOrder = 1;
    renderer.render(new Scene().add(screen, late), flat);
    const gl = renderer.getContext();
    near(
      [...pixel(gl, 32, 32), ...pixel(gl, 60, 60), ...pixel(gl, 4, 4)],
      [0x33, 0x66, 0xcc, 255, 255, 0, 0, 255, 0, 0, 0, 255],
      1,
      "The inner one, what came after it, and the rest",
    );
  },

  "a thing may change its material just before it is drawn, and another one something else": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 2);
    const shared = new MeshBasicMaterial();
    const amount = { value: 0 };
    const own = new ShaderMaterial({
      uniforms: { amount },
      fragmentShader: "uniform float amount; void main() { gl_FragColor = vec4( vec3( amount ), 1.0 ); }",
    });
    const tiles = [0, 1, 2, 3].map((i) => {
      const tile = new Mesh(new PlaneGeometry(1, 1).translate(i % 2 ? 0.5 : -0.5, i < 2 ? 0.5 : -0.5, 0), i < 2 ? shared : own);
      tile.onBeforeRender = () => {
        shared.color.setRGB(i, 0, 1 - i);
        amount.value = i - 2;
      };
      return tile;
    });
    renderer.render(new Scene().add(...tiles), flat);
    const gl = renderer.getContext();
    const seen = [pixel(gl, 16, 48), pixel(gl, 48, 48), pixel(gl, 16, 16), pixel(gl, 48, 16)].map((p) => p.slice(0, 3));
    near(seen.flat(), [0, 0, 255, 255, 0, 0, 0, 0, 0, 255, 255, 255], 0, "Blue and red above, black and white below");
  },

  "a change of a few numbers arrives": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const flat = new OrthographicCamera(-1, 1, 1, -1, 0, 2);
    const wall = new Mesh(new PlaneGeometry(2, 2), new MeshBasicMaterial());
    renderer.render(wall, flat);
    const at = wall.geometry.attributes.position!;
    // The two corners on the right move to the middle.
    at.setX(1, 0).setX(3, 0);
    at.needsUpdate = true;
    renderer.render(wall, flat);
    const gl = renderer.getContext();
    near([pixel(gl, 16, 32)[0]!, pixel(gl, 48, 32)[0]!], [255, 0], 0, "Left and right");
  },
} satisfies Checks;
