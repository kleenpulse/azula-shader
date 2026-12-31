/** Things that code written for three.js asks for now and then: several cameras at once, values that shaders share, and an order of one's own. */
import * as Azula from "../../index.ts";
import { near, pixel, type Checks } from "./frame.ts";

const flat = (): Azula.OrthographicCamera => {
  const camera = new Azula.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  camera.position.z = 5;
  return camera;
};
const paint = (red: number, green: number, blue: number): Azula.MeshBasicMaterial => new Azula.MeshBasicMaterial({ color: new Azula.Color(red, green, blue) });
const plain = (canvas: HTMLCanvasElement): Azula.WebGLRenderer => {
  const renderer = new Azula.WebGLRenderer({ canvas, antialias: false });
  renderer.outputColorSpace = Azula.LinearSRGBColorSpace;
  return renderer;
};

const VERTEX = "void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }";

export default {
  "several cameras in one each draw their own part, and what is between them gets the colour behind everything": ({ canvas, gl }) => {
    const renderer = plain(canvas);
    const scene = new Azula.Scene();
    scene.background = new Azula.Color(0, 0, 1);
    const wall = new Azula.Mesh(new Azula.PlaneGeometry(100, 100), paint(1, 0, 0));
    const other = new Azula.Mesh(new Azula.PlaneGeometry(100, 100), paint(0, 1, 0));
    wall.position.z = -10;
    other.position.z = 10;
    scene.add(wall, other);
    const eyes = [0, Math.PI].map((turn, i) => {
      const eye = new Azula.PerspectiveCamera(50, 1, 0.1, 100) as Azula.PartCamera;
      eye.viewport = new Azula.Vector4(i * 40, 8, 24, 48);
      eye.rotation.y = turn;
      eye.updateMatrixWorld();
      return eye;
    });
    (other.material as Azula.MeshBasicMaterial).side = Azula.DoubleSide;
    renderer.render(scene, new Azula.ArrayCamera(eyes));
    const seen = [[12, 32], [52, 32], [32, 32], [12, 4], [52, 60]] as const; // prettier-ignore
    near(
      seen.flatMap(([x, y]) => [...pixel(gl, x, y).slice(0, 3)]),
      [255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 255, 0, 0, 255],
      0,
      "Left, right and around them",
    );
    // Afterwards the whole picture belongs to everybody again.
    renderer.render(scene, eyes[0]!);
    near(pixel(gl, 62, 62).slice(0, 3), [255, 0, 0], 0, "The next picture");
  },

  "values that several shaders share arrive in each of them, whatever they are": ({ canvas, gl }) => {
    const renderer = plain(canvas);
    const group = new Azula.UniformsGroup().setName("Shared");
    const [light, wide] = [new Azula.Uniform(0.25), new Azula.Uniform(new Azula.Vector3(0.1, 0.2, 0.3))];
    const turn = new Azula.Uniform(new Azula.Matrix3().set(1, 2, 3, 4, 5, 6, 7, 8, 9));
    const list = [1, 2, 3].map((n) => new Azula.Uniform(n / 10));
    group.add(light).add(wide).add(new Azula.Uniform(3)).add(turn).add(list).add(new Azula.Uniform(new Float32Array([0.5, 0.6, 0.7, 0.8]))).add(new Azula.Uniform(new Azula.Color(1, 0.5, 0))); // prettier-ignore
    const shader = (what: string): Azula.ShaderMaterial =>
      new Azula.ShaderMaterial({
        uniformsGroups: [new Azula.UniformsGroup().setName("NobodyAsksForThis"), group],
        vertexShader: VERTEX,
        fragmentShader: `layout( std140 ) uniform Shared { float light; vec3 wide; int whole; mat3 turn; float list[ 3 ]; vec2 pairs[ 2 ]; vec3 colour; };
          void main() { gl_FragColor = vec4( ${what}, 1.0 ); }`,
      });
    const scene = new Azula.Scene();
    const mesh = new Azula.Mesh(new Azula.PlaneGeometry(2, 2));
    mesh.frustumCulled = false;
    scene.add(mesh);
    const words = ["light, float( whole ) / 10.0, list[ 2 ]", "wide", "turn[ 2 ] / 10.0", "pairs[ 0 ], pairs[ 1 ].y", "colour"].map(shader);
    const look = (): number[] =>
      words.flatMap((material) => {
        mesh.material = material;
        renderer.render(scene, flat());
        return [...pixel(gl, 32, 32).slice(0, 3)];
      });
    const byte = (numbers: number[]): number[] => numbers.map((n) => n * 255);
    near(look(), byte([0.25, 0.3, 0.3, 0.1, 0.2, 0.3, 0.3, 0.6, 0.9, 0.5, 0.6, 0.8, 1, 0.5, 0]), 1, "All of them");
    light.value = 0.75;
    wide.value.set(0.9, 0.8, 0.7);
    near(look().slice(0, 6), byte([0.75, 0.3, 0.3, 0.9, 0.8, 0.7]), 1, "After two have changed");
    if (gl.getError()) throw new Error("The card complains.");
  },

  "whoever wants to can say in which order sheer things are drawn": ({ canvas, gl }) => {
    const renderer = plain(canvas);
    const scene = new Azula.Scene();
    [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ].forEach(([r, g, b], i) => {
      const pane = new Azula.Mesh(new Azula.PlaneGeometry(2, 2), Object.assign(paint(r!, g!, b!), { transparent: true, depthWrite: false }));
      pane.position.z = i;
      scene.add(pane);
    });
    const last = (): number[] => {
      renderer.render(scene, flat());
      return [...pixel(gl, 32, 32).slice(0, 3)];
    };
    near(last(), [0, 0, 255], 0, "The nearest comes last");
    renderer.setOpaqueSort((a, b) => a.z - b.z);
    renderer.setTransparentSort((a, b) => a.z - b.z || a.id - b.id);
    near(last(), [255, 0, 0], 0, "The farthest comes last");
    renderer.setTransparentSort((a, b) => Number((a.material as Azula.MeshBasicMaterial).color.g) - Number((b.material as Azula.MeshBasicMaterial).color.g));
    near(last(), [0, 255, 0], 0, "The green one comes last");
    renderer.setTransparentSort(null);
    near(last(), [0, 0, 255], 0, "As it was");
    renderer.renderLists.dispose();
  },

  "a round picture gets onto the sides of a cube, each direction to its own": ({ canvas, gl }) => {
    const renderer = plain(canvas);
    // Every point of the picture says in which direction it lies.
    const [wide, high] = [256, 128];
    const data = new Float32Array(wide * high * 4);
    for (let y = 0; y < high; y++)
      for (let x = 0; x < wide; x++) {
        const [round, up] = [((x + 0.5) / wide - 0.5) * 2 * Math.PI, ((y + 0.5) / high - 0.5) * Math.PI];
        data.set([(Math.cos(up) * Math.cos(round) + 1) / 2, (Math.sin(up) + 1) / 2, (Math.cos(up) * Math.sin(round) + 1) / 2, 1], (y * wide + x) * 4);
      }
    const picture = new Azula.DataTexture(data, wide, high, Azula.RGBAFormat, Azula.FloatType);
    picture.minFilter = picture.magFilter = Azula.LinearFilter;
    picture.needsUpdate = true;
    const cube = new Azula.WebGLCubeRenderTarget(64).fromEquirectangularTexture(renderer, picture);
    const scene = new Azula.Scene();
    const ball = new Azula.Mesh(
      new Azula.PlaneGeometry(2, 2),
      new Azula.ShaderMaterial({
        uniforms: { cube: { value: cube.texture }, way: { value: new Azula.Vector3() } },
        vertexShader: VERTEX,
        fragmentShader: "uniform samplerCube cube; uniform vec3 way; void main() { gl_FragColor = vec4( textureCube( cube, way ).rgb, 1.0 ); }",
      }),
    );
    scene.add(ball);
    for (const way of [
      [1, 0.2, 0.1],
      [-1, 0.3, 0.4],
      [0.2, 1, -0.3],
      [0.1, -1, 0.5],
      [0.4, -0.2, 1],
      [-0.3, 0.6, -1],
    ] as const) {
      // prettier-ignore
      const { x, y, z } = (ball.material as Azula.ShaderMaterial).uniforms.way!.value.set(...way).normalize();
      renderer.render(scene, flat());
      near(pixel(gl, 32, 32).slice(0, 3), [((x + 1) / 2) * 255, ((y + 1) / 2) * 255, ((z + 1) / 2) * 255], 4, `Towards ${way}`);
    }
  },
} satisfies Checks;
