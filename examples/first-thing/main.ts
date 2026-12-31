/** The smallest page: a knot in the sun, on a floor that catches its shadow. No show and no film, only the renderer. */
import {
  AmbientLight,
  Color,
  DirectionalLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  TorusKnotGeometry,
  WebGLRenderer,
} from "../../index.ts";

const renderer = new WebGLRenderer({ antialias: true });
document.body.append(renderer.domElement);

const scene = new Scene();
scene.background = new Color(0xc9d6e6);
const camera = new PerspectiveCamera(35, 1, 0.1, 50);
camera.position.set(0, 2.2, 7);
camera.lookAt(0, 1, 0);

const knot = new Mesh(new TorusKnotGeometry(0.8, 0.26, 200, 24), new MeshStandardMaterial({ color: 0x1f5cff, roughness: 0.3 }));
knot.position.y = 1.35;
knot.castShadow = knot.receiveShadow = true;

const floor = new Mesh(new PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: 0xb9c7d9 }));
floor.receiveShadow = true;

const sun = new DirectionalLight(0xffeedd, 3);
sun.position.set(3, 6, 4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
// How soft a shadow gets is measured against the depth of its room, so that should be no deeper than it has to be.
sun.shadow.camera.far = 14;
sun.shadow.radius = 3;
scene.add(knot, floor, sun, new AmbientLight(0xbfd4ff, 1));

const fit = () => {
  renderer.setPixelRatio(devicePixelRatio);
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
};
addEventListener("resize", fit);
fit();

renderer.setAnimationLoop((time) => {
  knot.rotation.set(time / 4000, time / 2500, 0);
  renderer.render(scene, camera);
});
