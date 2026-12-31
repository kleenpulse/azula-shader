import { BoxGeometry, LOD, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, WebGLRenderer } from "../../index.ts";
import { near, pixel, type Checks } from "./frame.ts";

const RED = [255, 0, 0, 255];
const GREEN = [0, 255, 0, 255];
const BLACK = [0, 0, 0, 255];
const box = (color: number, size: number): Mesh => new Mesh(new BoxGeometry(size, size, size), new MeshBasicMaterial({ color }));

export default {
  "from afar something else is shown than near by, for each camera by itself": ({ canvas }) => {
    const renderer = new WebGLRenderer({ canvas });
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const lod = new LOD().addLevel(box(0xff0000, 2)).addLevel(box(0x00ff00, 20), 30);
    const scene = new Scene().add(lod);
    const [close, far] = [10, 60].map((z) => {
      const camera = new PerspectiveCamera(40, 1, 0.1, 200);
      camera.position.z = z;
      return camera;
    }) as [PerspectiveCamera, PerspectiveCamera];
    for (let i = 0; i < 3; i++) {
      renderer.render(scene, close);
      near(pixel(gl, 32, 32), RED, 0, "Near by");
      near(pixel(gl, 4, 4), BLACK, 0, "Beside the small one");
      renderer.render(scene, far);
      near(pixel(gl, 32, 32), GREEN, 0, "From afar");
    }
    // Neither of the two sees anything of a level that is gone.
    lod.removeLevel(30);
    renderer.render(scene, far);
    near(pixel(gl, 32, 32), RED, 0, "With one level");
    scene.remove(lod);
    renderer.render(scene, far);
    near(pixel(gl, 32, 32), BLACK, 0, "Without it");
  },
} satisfies Checks;
