/** Files written and read by the add-ons of another engine, its handles and helpers, and what it works out without a picture. */
import type * as Azula from "../../index.ts";
import type { Play, Stage } from "./addons.ts";
import { shapes, table, type Any } from "./table.ts";

const knotted = ({ T }: Stage) => {
  const mesh = new T.Mesh(new T.TorusKnotGeometry(0.7, 0.25, 60, 10), new T.MeshStandardMaterial({ color: 0xffffff }));
  mesh.updateMatrixWorld();
  return mesh;
};

/** A typeface with two letters, drawn by hand. */
const LETTERS = {
  familyName: "By hand",
  resolution: 1000,
  boundingBox: { xMin: 0, yMin: 0, xMax: 700, yMax: 800 },
  underlineThickness: 50,
  underlinePosition: -100,
  glyphs: {
    A: { ha: 720, x_min: 0, x_max: 700, o: "m 0 0 l 270 800 l 430 800 l 700 0 l 540 0 l 480 190 l 220 190 l 160 0 m 262 320 l 438 320 l 350 610" },
    O: {
      ha: 760,
      x_min: 0,
      x_max: 700,
      o: "m 350 0 q 0 400 0 0 q 350 800 0 800 q 700 400 700 800 q 350 0 700 0 m 350 160 q 540 400 540 160 q 350 640 540 640 q 160 400 160 640 q 350 160 160 160",
    },
  },
};

const DRAWING = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 120">
  <path fill="#e0592a" d="M10 100 C 40 10, 65 10, 95 80 S 150 150, 180 80 L 180 110 L 10 110 Z"/>
  <circle cx="60" cy="50" r="22" fill="#3aa0ff" stroke="#fff" stroke-width="3"/>
  <rect x="110" y="15" width="50" height="34" rx="8" fill="none" stroke="#7bd88f" stroke-width="5"/>
  <polygon points="20,20 40,8 44,34" fill="#ffd166"/>
  <g transform="translate(150 70) rotate(20)"><ellipse rx="26" ry="10" fill="#c678dd"/></g>
</svg>`;

const DANCER = `HIERARCHY
ROOT Hips
{
  OFFSET 0 0 0
  CHANNELS 6 Xposition Yposition Zposition Zrotation Xrotation Yrotation
  JOINT Chest
  {
    OFFSET 0 2 0
    CHANNELS 3 Zrotation Xrotation Yrotation
    JOINT Arm
    {
      OFFSET 1.5 0.5 0
      CHANNELS 3 Zrotation Xrotation Yrotation
      End Site
      {
        OFFSET 1.5 0 0
      }
    }
  }
}
MOTION
Frames: 3
Frame Time: 0.1
0 0 0 0 0 0 10 0 0 20 0 0
1 0.5 0 5 0 10 30 10 0 60 0 20
2 0 0 -10 0 20 -20 0 10 -40 0 0
`;

export const files: Record<string, Play> = {
  "files: STL and PLY, written and read": shapes(async (stage) => {
    const { get } = stage;
    const { STLExporter } = await get("exporters/STLExporter.js");
    const { STLLoader } = await get("loaders/STLLoader.js");
    const { PLYExporter } = await get("exporters/PLYExporter.js");
    const { PLYLoader } = await get("loaders/PLYLoader.js");
    const knot = knotted(stage);
    return [
      new STLLoader().parse(new STLExporter().parse(knot, { binary: true }).buffer),
      new STLLoader().parse(new STLExporter().parse(knot)),
      new PLYLoader().parse(new PLYExporter().parse(knot, undefined, { binary: true })),
      new PLYLoader().parse(new PLYExporter().parse(knot)),
    ];
  }),
  "files: a scene as OBJ, written and read": async (stage) => {
    const { T, scene, get } = stage;
    const all = table(stage);
    const { OBJExporter } = await get("exporters/OBJExporter.js");
    const { OBJLoader } = await get("loaders/OBJLoader.js");
    scene.updateMatrixWorld(true);
    const group = new T.Group().add(...all);
    const again = new OBJLoader().parse(new OBJExporter().parse(group));
    group.removeFromParent();
    again.traverse((o: Azula.Mesh) => o.isMesh && (o.material = new T.MeshStandardMaterial({ color: 0x88aaff, roughness: 0.4 })));
    scene.add(again);
  },
  "files: a scene as glTF, written and read": async (stage) => {
    const { T, scene, get } = stage;
    const all = table(stage);
    const { GLTFExporter } = await get("exporters/GLTFExporter.js");
    const { GLTFLoader } = await get("loaders/GLTFLoader.js");
    const group = new T.Group().add(...all);
    const file = await new GLTFExporter().parseAsync(group, { binary: true });
    const { scene: again } = await new GLTFLoader().parseAsync(file, "");
    scene.add(again);
  },
  "files: a drawing as SVG": async (stage) => {
    const { T, scene, get } = stage;
    const { SVGLoader } = await get("loaders/SVGLoader.js");
    const group = new T.Group();
    const { paths } = new SVGLoader().parse(DRAWING);
    let layer = 0;
    for (const path of paths) {
      const { style } = path.userData;
      const paint = (color: string) => new T.MeshBasicMaterial({ color: new T.Color().setStyle(color), side: T.DoubleSide, depthWrite: false });
      const add = (shape: Azula.BufferGeometry, color: string) => {
        const mesh = new T.Mesh(shape, paint(color));
        mesh.renderOrder = layer++;
        group.add(mesh);
      };
      if (style.fill !== undefined && style.fill !== "none") for (const shape of SVGLoader.createShapes(path)) add(new T.ShapeGeometry(shape), style.fill);
      if (style.stroke !== undefined && style.stroke !== "none")
        for (const line of path.subPaths) {
          const shape = SVGLoader.pointsToStroke(line.getPoints(), style);
          if (shape) add(shape, style.stroke);
        }
    }
    group.scale.set(0.06, -0.06, 0.06);
    group.position.set(-6, 4, 0);
    scene.add(group);
  },
  "files: letters with thickness": shapes(async ({ get }) => {
    const { Font } = await get("loaders/FontLoader.js");
    const { TextGeometry } = await get("geometries/TextGeometry.js");
    return [
      new TextGeometry("AO\nOA", {
        font: new Font(LETTERS),
        size: 2,
        depth: 0.5,
        curveSegments: 6,
        bevelEnabled: true,
        bevelThickness: 0.08,
        bevelSize: 0.04,
        bevelSegments: 3,
      }).center(),
    ];
  }),
  "files: a dance as BVH": async (stage) => {
    const { T, scene, get, renderer, camera } = stage;
    table(stage).forEach((mesh) => mesh.removeFromParent());
    const { BVHLoader } = await get("loaders/BVHLoader.js");
    const { skeleton, clip } = new BVHLoader().parse(DANCER);
    scene.add(skeleton.bones[0], new T.SkeletonHelper(skeleton.bones[0]));
    skeleton.bones.forEach((bone: Azula.Bone) => bone.add(new T.Mesh(new T.BoxGeometry(0.4, 0.4, 0.4), new T.MeshStandardMaterial({ color: 0xffaa33 }))));
    const mixer = new T.AnimationMixer(skeleton.bones[0]);
    mixer.clipAction(clip).play();
    return () => {
      mixer.update(1 / 60);
      renderer.render(scene, camera);
    };
  },
  "files: light in 32 bits as EXR": async (stage) => {
    const { T, scene, renderer, camera, get } = stage;
    table(stage);
    const { EXRExporter } = await get("exporters/EXRExporter.js");
    const { EXRLoader } = await get("loaders/EXRLoader.js");
    const target = new T.WebGLRenderTarget(320, 180, { type: T.FloatType });
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    const file = await new EXRExporter().parse(renderer, target, { type: T.FloatType });
    const { data, width, height } = new EXRLoader().setDataType(T.FloatType).parse(file.buffer);
    const map = new T.DataTexture(data, width, height, T.RGBAFormat, T.FloatType);
    Object.assign(map, { magFilter: T.LinearFilter, minFilter: T.LinearFilter, needsUpdate: true });
    scene.clear();
    const board = new T.Mesh(new T.PlaneGeometry(12, 6.75), new T.MeshBasicMaterial({ map }));
    board.rotation.y = 0.3;
    scene.add(board);
  },
  "handles to move, turn and stretch a thing": async (stage) => {
    const { scene, camera, renderer, get } = stage;
    const all = table(stage);
    const { TransformControls } = await get("controls/TransformControls.js");
    ["translate", "rotate", "scale"].forEach((mode, i) => {
      const handles = new TransformControls(camera, renderer.domElement);
      handles.setMode(mode);
      handles.setSize(0.7);
      handles.attach(all[i]!);
      scene.add(handles.getHelper());
    });
  },
  "turned about with the mouse": async (stage) => {
    const { scene, camera, renderer, get } = stage;
    table(stage);
    const { OrbitControls } = await get("controls/OrbitControls.js");
    const canvas = renderer.domElement;
    const controls = new OrbitControls(camera, canvas);
    Object.assign(canvas, { setPointerCapture() {}, releasePointerCapture() {} });
    const point = (type: string, clientX: number, clientY: number, button = 0) =>
      canvas.dispatchEvent(new PointerEvent(type, { clientX, clientY, button, pointerId: 1, pointerType: "mouse", bubbles: true }));
    for (const [x, y, button] of [
      [90, 40, 0],
      [-30, 25, 2],
      [40, -60, 0],
    ] as const) {
      point("pointerdown", 300, 200, button);
      point("pointermove", 300 + x / 2, 200 + y / 2, button);
      point("pointermove", 300 + x, 200 + y, button);
      point("pointerup", 300 + x, 200 + y, button);
    }
    canvas.dispatchEvent(new WheelEvent("wheel", { deltaY: -240, bubbles: true }));
    return () => {
      controls.update();
      renderer.render(scene, camera);
    };
  },
  "normals shown, and which way is up": async (stage) => {
    const { T, scene, camera, renderer, get } = stage;
    const [, ball, knot] = table(stage);
    const { VertexNormalsHelper } = await get("helpers/VertexNormalsHelper.js");
    const { VertexTangentsHelper } = await get("helpers/VertexTangentsHelper.js");
    const { ViewHelper } = await get("helpers/ViewHelper.js");
    scene.updateMatrixWorld(true);
    knot!.geometry.computeTangents();
    scene.add(
      new VertexNormalsHelper(ball, 0.3, 0xffff00),
      new VertexTangentsHelper(knot, 0.3, 0x00ffff),
      new T.BoxHelper(ball!, 0xff00ff),
      new T.GridHelper(12, 12),
      new T.AxesHelper(3),
    );
    const view = new ViewHelper(camera, renderer.domElement);
    renderer.autoClear = false;
    return () => {
      renderer.clear();
      renderer.render(scene, camera);
      view.render(renderer);
    };
  },
  "hills of noise in colours by height": async (stage) => {
    const { T, scene, get } = stage;
    table(stage, false).forEach((mesh) => mesh.removeFromParent());
    const { SimplexNoise } = await get("math/SimplexNoise.js");
    const { ImprovedNoise } = await get("math/ImprovedNoise.js");
    const { Lut } = await get("math/Lut.js");
    const [rough, fine, colours] = [new SimplexNoise(), new ImprovedNoise(), new Lut("rainbow", 256)];
    colours.setMin(-1.2);
    colours.setMax(1.4);
    const land = new T.PlaneGeometry(16, 16, 120, 120).rotateX(-Math.PI / 2);
    const at = land.attributes.position!;
    const paint = new Float32Array(at.count * 3);
    for (let i = 0; i < at.count; i++) {
      const y = rough.noise(at.getX(i) * 0.3, at.getZ(i) * 0.3) + 0.4 * fine.noise(at.getX(i), 0.5, at.getZ(i));
      at.setY(i, y);
      colours.getColor(y).toArray(paint, i * 3);
    }
    land.setAttribute("color", new T.BufferAttribute(paint, 3));
    land.computeVertexNormals();
    scene.add(new T.Mesh(land, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 })));
  },
  "what a ball meets on its way": async (stage) => {
    const { T, scene, get } = stage;
    const all = table(stage);
    const { Octree } = await get("math/Octree.js");
    const { Capsule } = await get("math/Capsule.js");
    const { OBB } = await get("math/OBB.js");
    const tree = new Octree().fromGraphNode(scene);
    const pin = new T.MeshBasicMaterial({ color: 0xff00ff });
    const mark = (at: Azula.Vector3, size = 0.12) => {
      const dot = new T.Mesh(new T.SphereGeometry(size, 10, 8), pin);
      dot.position.copy(at);
      scene.add(dot);
    };
    for (let i = 0; i < 24; i++) {
      const x = i * 0.42 - 5;
      const met = tree.capsuleIntersect(new Capsule(new T.Vector3(x, 0.5, 0), new T.Vector3(x, 1.8, 0.4), 0.3));
      if (met) mark(new T.Vector3(x, 1, 0).addScaledVector(met.normal, met.depth * 4 + 0.4));
      const ray = tree.rayIntersect(new T.Ray(new T.Vector3(x, 6, 1), new T.Vector3(0, -1, -0.15).normalize()));
      if (ray) mark(ray.position, 0.08);
    }
    all[0]!.geometry.computeBoundingBox();
    const box = new OBB().fromBox3(all[0]!.geometry.boundingBox).applyMatrix4(all[0]!.matrixWorld);
    mark(box.clampPoint(new T.Vector3(0, 3, 6), new T.Vector3()), 0.2);
  },
  "a thing broken to pieces": async (stage) => {
    const { T, scene, get } = stage;
    table(stage).forEach((mesh) => mesh.removeFromParent());
    const { ConvexObjectBreaker } = await get("misc/ConvexObjectBreaker.js");
    const breaker = new ConvexObjectBreaker();
    const stone = new T.Mesh(new T.BoxGeometry(4, 3, 3), new T.MeshStandardMaterial({ color: 0xccaa77, flatShading: true }));
    stone.position.y = 1.4;
    stone.updateMatrixWorld();
    breaker.prepareBreakableObject(stone, 100, new T.Vector3(), new T.Vector3(), true);
    const pieces: Azula.Mesh[] = breaker.subdivideByImpact(stone, new T.Vector3(0.4, 1.6, 1.5), new T.Vector3(0, 0, 1), 2, 1);
    pieces.forEach((piece) => {
      piece.position.sub(stone.position).multiplyScalar(1.35).add(stone.position);
      scene.add(piece);
    });
  },
  "many meshes out of one, and copies of a figure": async (stage) => {
    const { T, scene, get } = stage;
    table(stage).forEach((mesh) => mesh.removeFromParent());
    const { createMeshesFromInstancedMesh } = await get("utils/SceneUtils.js");
    const { clone } = await get("utils/SkeletonUtils.js");
    const { mergeGeometries, toCreasedNormals } = await get("utils/BufferGeometryUtils.js");
    const many = new T.InstancedMesh(toCreasedNormals(new T.CylinderGeometry(0.4, 0.4, 0.8, 7), 0.5), new T.MeshStandardMaterial({ color: 0x44ccaa }), 6);
    for (let i = 0; i < 6; i++) many.setMatrixAt(i, new T.Matrix4().makeRotationX(i * 0.4).setPosition(i * 1.6 - 4, 0.4, 2));
    scene.add(createMeshesFromInstancedMesh(many));
    const tall = mergeGeometries([
      new T.CylinderGeometry(0.35, 0.45, 3, 12, 12).translate(0, 1.5, 0),
      new T.CylinderGeometry(0.6, 0.6, 0.2, 12, 1).translate(0, 3, 0),
    ]);
    const at = tall.attributes.position;
    const [who, much]: [number[], number[]] = [[], []];
    for (let i = 0; i < at.count; i++) {
      const up = Math.min(1.999, Math.max(0, at.getY(i) / 1.5));
      who.push(Math.floor(up), Math.floor(up) + 1, 0, 0);
      much.push(1 - (up % 1), up % 1, 0, 0);
    }
    tall.setAttribute("skinIndex", new T.Uint16BufferAttribute(who, 4));
    tall.setAttribute("skinWeight", new T.Float32BufferAttribute(much, 4));
    const bones = [0, 1, 2].map((i) => Object.assign(new T.Bone(), { name: `bone${i}` }));
    bones[0]!.add(bones[1]!);
    bones[1]!.add(bones[2]!);
    bones[1]!.position.y = bones[2]!.position.y = 1.5;
    const figure = new T.SkinnedMesh(tall, new T.MeshStandardMaterial({ color: 0xdd6699 }));
    figure.add(bones[0]!);
    figure.bind(new T.Skeleton(bones));
    for (let i = 0; i < 4; i++) {
      const copy: Any = clone(figure);
      copy.position.set(i * 2.4 - 3.6, 0, -1);
      copy.getObjectByName("bone1").rotation.z = i * 0.4 - 0.5;
      scene.add(copy);
    }
  },
};
