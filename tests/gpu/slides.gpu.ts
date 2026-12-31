/** Lamps that throw a picture, like a projector for slides. */
import {
  BasicShadowMap,
  BoxGeometry,
  CanvasTexture,
  Group,
  LinearSRGBColorSpace,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NearestFilter,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  SpotLight,
  WebGLRenderer,
  type Texture,
} from "../../index.ts";
import { near, pixel, type Checks } from "./frame.ts";

/** Red and green above, blue and white below. */
function squares(): Texture {
  const paper = Object.assign(document.createElement("canvas"), { width: 2, height: 2 });
  const pen = paper.getContext("2d")!;
  for (const [i, colour] of ["#f00", "#0f0", "#00f", "#fff"].entries()) {
    pen.fillStyle = colour;
    pen.fillRect(i % 2, i >> 1, 1, 1);
  }
  return Object.assign(new CanvasTexture(paper), { magFilter: NearestFilter, minFilter: NearestFilter, generateMipmaps: false });
}

/** A wall two wide in front of a lamp, whose picture is one and a half wide there. */
function room(canvas: HTMLCanvasElement) {
  const renderer = new WebGLRenderer({ canvas });
  renderer.outputColorSpace = LinearSRGBColorSpace;
  renderer.shadowMap.type = BasicShadowMap;
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
  camera.position.z = 5;
  const wall = new Mesh(new PlaneGeometry(2, 2), new MeshLambertMaterial());
  wall.receiveShadow = true;
  const angle = Math.atan(0.75 / 4);
  // So strong that the wall is white where it meets it.
  const lamp = new SpotLight(0xffffff, Math.PI * 0.8, 0, angle, 0, 0);
  lamp.position.set(0, 0, 4);
  const scene = new Scene().add(wall, lamp);
  const look = (x: number, y: number): number[] => {
    renderer.render(scene, camera);
    return pixel(renderer.getContext(), x, y).slice(0, 3);
  };
  return { renderer, scene, camera, wall, lamp, look };
}

export default {
  "a lamp throws its picture upright into the cone, and nothing beside it": ({ canvas }) => {
    const { lamp, look } = room(canvas);
    const bare = look(24, 40)[0]!;
    if (bare < 190) throw new Error(`The wall is too dark: ${bare}`);
    lamp.map = squares();
    near(look(24, 40), [bare, 0, 0], 2, "Above on the left");
    near(look(40, 40), [0, bare, 0], 2, "Above on the right");
    near(look(24, 24), [0, 0, bare], 2, "Below on the left");
    near(look(40, 24), [bare, bare, bare], 2, "Below on the right");
    near(look(4, 60), [0, 0, 0], 0, "Beside the cone");
    lamp.map = null;
    near(look(24, 40), [bare, bare, bare], 1, "Without the picture again");
  },

  "it throws a shadow as well, and keeps its picture when shadows are off": ({ canvas }) => {
    const { renderer, scene, lamp, look } = room(canvas);
    const bare = look(24, 40)[0]!;
    // It hangs in the upper right quarter of the cone, and is not seen itself.
    const block = new Mesh(new BoxGeometry(0.5, 0.5, 0.1), new MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    block.position.set(0.3, 0.3, 0.5);
    block.castShadow = true;
    scene.add(block);
    lamp.map = squares();
    lamp.castShadow = true;
    renderer.shadowMap.enabled = false;
    near(look(40, 40), [0, bare, 0], 2, "While shadows are off");
    renderer.shadowMap.enabled = true;
    near(look(40, 40), [0, 0, 0], 0, "In the shadow");
    near(look(24, 40), [bare, 0, 0], 2, "Beside it");
  },

  "each of several lamps has its own, whether it throws a shadow or not, and many things get them at once": ({ canvas }) => {
    const { renderer, scene, wall, lamp, look } = room(canvas);
    // The wall in four pieces, which are drawn in one go.
    wall.visible = false;
    const pieces = new Group();
    for (const [x, y] of [
      [-0.5, 0.5],
      [0.5, 0.5],
      [-0.5, -0.5],
      [0.5, -0.5],
    ]) {
      const piece = new Mesh(new PlaneGeometry(1, 1), wall.material);
      piece.position.set(x!, y!, 0);
      piece.receiveShadow = true;
      pieces.add(piece);
    }
    scene.add(pieces);
    const bare = look(24, 40)[0]!;
    lamp.intensity /= 2;
    const more = [0, 1, 2].map((k) => {
      const other = lamp.clone();
      other.castShadow = k > 0;
      scene.add(other);
      return other;
    });
    more[0]!.map = squares();
    more[1]!.map = squares();
    // Now a plain lamp and one with a shadow shine on all four quarters, and two more through a picture.
    near(look(24, 40), [Math.min(255, bare * 2), bare, bare], 3, "Above on the left");
    more[2]!.visible = lamp.visible = false;
    near(look(40, 40), [0, bare, 0], 3, "Only through the pictures");
    near([renderer.info.render.calls], [1], 0, "Orders for the four pieces");
  },
} satisfies Checks;
