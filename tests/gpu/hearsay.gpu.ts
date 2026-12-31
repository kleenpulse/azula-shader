/** A lamp draws its shadow again only when something has changed in its reach. Here everything changes that says nothing about it by moving. */
import {
  BoxGeometry,
  DataTexture,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  OrthographicCamera,
  PlaneGeometry,
  PointLight,
  Scene,
  ShaderMaterial,
  WebGLRenderer,
  type Object3D,
} from "../../index.ts";
import { pixel, type Checks } from "./frame.ts";

/** A lamp in front of a wall. Whatever hangs between them throws a shadow that is twice as large as itself. */
function wall(canvas: HTMLCanvasElement, ...things: Object3D[]): (what: string, left: boolean, right: boolean) => void {
  const renderer = new WebGLRenderer({ canvas });
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const lamp = new PointLight(0xffffff, 200, 0, 2);
  lamp.position.set(0, 0, 6);
  lamp.castShadow = true;
  const ground = new Mesh(new PlaneGeometry(8, 8), new MeshLambertMaterial());
  ground.receiveShadow = true;
  const scene = new Scene().add(lamp, ground, ...things);
  // From behind the things, so that nothing hides the wall.
  const camera = new OrthographicCamera(-2, 2, 2, -2, 0.1, 2.5);
  camera.position.z = 2;
  return (what, left, right) => {
    for (let i = 0; i < 2; i++) renderer.render(scene, camera);
    const [a, b] = [pixel(gl, 16, 32)[0]!, pixel(gl, 48, 32)[0]!];
    if (a < 20 !== left || b < 20 !== right) throw new Error(`${what}: ${a} on the left and ${b} on the right.`);
  };
}
const hung = <T extends Mesh>(mesh: T): T => {
  mesh.position.z = 3;
  mesh.castShadow = true;
  return mesh;
};

export default {
  "copies move, all together or one by one": ({ canvas }) => {
    const copies = hung(new InstancedMesh(new BoxGeometry(0.4, 0.4, 0.1), new MeshBasicMaterial(), 2));
    const put = (i: number, x: number, y = 0): void => void copies.setMatrixAt(i, new Matrix4().makeTranslation(x, y, 0));
    put(0, -0.5);
    put(1, 0, 9);
    const look = wall(canvas, copies);
    look("One copy on the left", true, false);
    put(0, 0.5);
    copies.instanceMatrix.needsUpdate = true;
    look("It has gone to the right", false, true);
    put(1, -0.5);
    copies.instanceMatrix.needsUpdate = true;
    look("Both are there", true, true);
    copies.count = 1;
    look("Only the first counts", false, true);
    copies.position.x = -1;
    look("All of them moved", true, false);
    copies.visible = false;
    look("They are hidden", false, false);
  },

  "a picture says where there are holes, and becomes another one": ({ canvas }) => {
    const picture = (left: number, right: number): DataTexture => {
      const map = new DataTexture(new Uint8Array([0, left, 0, 255, 0, right, 0, 255]), 2, 1);
      map.needsUpdate = true;
      return map;
    };
    const alphaMap = picture(255, 0);
    const board = hung(new Mesh(new PlaneGeometry(2, 1), new MeshBasicMaterial({ alphaMap, alphaTest: 0.5, side: 2 })));
    const look = wall(canvas, board);
    look("A hole on the right", true, false);
    (alphaMap.image.data as Uint8Array).set([0, 0, 0, 255, 0, 255, 0, 255]);
    alphaMap.needsUpdate = true;
    look("Now it is on the left", false, true);
    board.material.alphaMap = picture(255, 255);
    look("No hole", true, true);
    board.material.alphaTest = 0;
    board.material.alphaMap = picture(0, 0);
    look("Holes that nobody asks for", true, true);
  },

  "of a shape something else is drawn, or its points are moved by hand": ({ canvas }) => {
    const shape = new BoxGeometry(0.4, 0.4, 0.1);
    const board = hung(new Mesh(shape, new MeshBasicMaterial()));
    board.position.x = -0.5;
    const look = wall(canvas, board);
    look("On the left", true, false);
    shape.setDrawRange(0, 0);
    look("Nothing of it", false, false);
    shape.setDrawRange(0, Infinity);
    look("All of it", true, false);
    shape.translate(1, 0, 0);
    look("Its points have gone to the right", false, true);
  },

  "a shader of one's own moves the points of a shadow": ({ canvas }) => {
    const shift = { value: 0 };
    const vertexShader =
      "uniform float shift;\nvoid main() {\n  gl_Position = projectionMatrix * modelViewMatrix * vec4( position + vec3( shift, 0.0, 0.0 ), 1.0 );\n}";
    const board = hung(new Mesh(new BoxGeometry(0.4, 0.4, 0.1), new MeshBasicMaterial()));
    board.frustumCulled = false;
    board.position.x = -0.5;
    board.customDepthMaterial = new ShaderMaterial({ uniforms: { shift }, vertexShader });
    const look = wall(canvas, board);
    look("On the left", true, false);
    shift.value = 1;
    look("On the right", false, true);
  },
} satisfies Checks;
