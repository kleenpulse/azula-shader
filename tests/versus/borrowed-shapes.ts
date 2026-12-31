/** Shapes and lines from the add-ons of another engine, and what is strewn over them, bent and changed. */
import type { Play } from "./addons.ts";
import { shapes, table, type Any } from "./table.ts";

export const shaped: Record<string, Play> = {
  "shapes: rounded box, teapot, parametric, convex": shapes(async ({ T, get }) => {
    const { RoundedBoxGeometry } = await get("geometries/RoundedBoxGeometry.js");
    const { TeapotGeometry } = await get("geometries/TeapotGeometry.js");
    const { ParametricGeometry } = await get("geometries/ParametricGeometry.js");
    const { klein } = await get("geometries/ParametricFunctions.js").then((m: Any) => m.ParametricFunctions ?? m);
    const { ConvexGeometry } = await get("geometries/ConvexGeometry.js");
    const points = Array.from({ length: 30 }, () => new T.Vector3().set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(2.4));
    return [
      new RoundedBoxGeometry(1.7, 1.7, 1.7, 5, 0.3),
      new TeapotGeometry(0.9, 8),
      new ParametricGeometry(klein, 24, 24).scale(0.13, 0.13, 0.13),
      new ConvexGeometry(points),
    ];
  }),
  "shapes: made simpler, finer, and with sharp edges": shapes(async ({ T, get }) => {
    const { SimplifyModifier } = await get("modifiers/SimplifyModifier.js");
    const { TessellateModifier } = await get("modifiers/TessellateModifier.js");
    const { EdgeSplitModifier } = await get("modifiers/EdgeSplitModifier.js");
    const { mergeVertices } = await get("utils/BufferGeometryUtils.js");
    const ball = mergeVertices(new T.SphereGeometry(1.1, 24, 16).deleteAttribute("uv"));
    const simple = await new SimplifyModifier().modify(ball, 180);
    simple.computeVertexNormals();
    return [
      simple,
      new TessellateModifier(0.3, 5).modify(new T.TorusGeometry(0.8, 0.3, 6, 10)),
      new EdgeSplitModifier().modify(new T.CylinderGeometry(0.8, 0.8, 1.6, 9), 0.5, false),
    ];
  }),
  "points strewn over a surface": async (stage) => {
    const { T, scene, get } = stage;
    const [, ball, knot] = table(stage);
    const { MeshSurfaceSampler } = await get("math/MeshSurfaceSampler.js");
    const many = new T.InstancedMesh(new T.ConeGeometry(0.05, 0.3, 6), new T.MeshStandardMaterial({ color: 0xffffff }), 600);
    const [at, normal, dummy] = [new T.Vector3(), new T.Vector3(), new T.Object3D()];
    [ball!, knot!].forEach((mesh, k) => {
      const sampler = new MeshSurfaceSampler(mesh).build();
      for (let i = 0; i < 300; i++) {
        sampler.sample(at, normal);
        dummy.position.copy(at);
        dummy.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), normal);
        dummy.updateMatrix();
        many.setMatrixAt(k * 300 + i, dummy.matrix.premultiply(mesh.matrix.compose(mesh.position, mesh.quaternion, mesh.scale)));
      }
    });
    scene.add(many);
  },
  "a decal": async (stage) => {
    const { T, scene, get } = stage;
    const [box, ball] = table(stage);
    const { DecalGeometry } = await get("geometries/DecalGeometry.js");
    for (const mesh of [box!, ball!]) {
      mesh.updateMatrixWorld();
      const decal = new DecalGeometry(mesh, mesh.position.clone().add(new T.Vector3(0, 0.3, 0.8)), new T.Euler(0.2, 0, 0.3), new T.Vector3(1.1, 0.5, 1));
      scene.add(
        new T.Mesh(decal, new T.MeshStandardMaterial({ color: 0xffffff, polygonOffset: true, polygonOffsetFactor: -4, transparent: true, opacity: 0.8 })),
      );
    }
  },
  "marching cubes": async (stage) => {
    const { T, scene, get } = stage;
    table(stage).forEach((mesh) => mesh.removeFromParent());
    const { MarchingCubes } = await get("objects/MarchingCubes.js");
    const drops = new MarchingCubes(36, new T.MeshStandardMaterial({ color: 0x66bbff, roughness: 0.2 }), true, true, 40000);
    drops.position.y = 1.5;
    drops.scale.setScalar(2.6);
    scene.add(drops);
    return (time) => {
      drops.reset();
      for (let i = 0; i < 9; i++) drops.addBall(0.5 + 0.27 * Math.sin(i * 2.1 + time), 0.5 + 0.2 * Math.cos(i * 1.7), 0.5 + 0.25 * Math.sin(i * 3.3), 0.5, 12);
      drops.update();
      stage.renderer.render(scene, stage.camera);
    };
  },
  "thick lines": async (stage) => {
    const { T, scene, get } = stage;
    table(stage);
    const { Line2 } = await get("lines/Line2.js");
    const { LineGeometry } = await get("lines/LineGeometry.js");
    const { LineMaterial } = await get("lines/LineMaterial.js");
    const shape = new LineGeometry();
    const [at, colours]: [number[], number[]] = [[], []];
    for (let i = 0; i < 200; i++) {
      at.push(Math.sin(i / 14) * 4, 1.4 + Math.sin(i / 5), Math.cos(i / 14) * 2);
      colours.push(...new T.Color().setHSL(i / 200, 0.9, 0.5).toArray());
    }
    shape.setPositions(at);
    shape.setColors(colours);
    const material = new LineMaterial({ color: 0xffffff, linewidth: 7, vertexColors: true });
    material.resolution.set(640, 360);
    scene.add(new Line2(shape, material));
  },
  "along a curve": async (stage) => {
    const { T, scene, get } = stage;
    table(stage).forEach((mesh) => mesh.removeFromParent());
    const { Flow } = await get("modifiers/CurveModifier.js");
    const curve = new T.CatmullRomCurve3(
      [
        [-4, 0, 1],
        [-1.5, 3, -1],
        [1.5, 0, 1],
        [4, 2.5, -1],
      ].map(([x, y, z]) => new T.Vector3(x, y, z)),
      true,
    );
    const flow = new Flow(new T.Mesh(new T.BoxGeometry(5, 0.5, 0.9, 80, 2, 2), new T.MeshStandardMaterial({ color: 0xff8844, roughness: 0.5 })));
    flow.updateCurve(0, curve);
    flow.moveAlongCurve(0.3);
    scene.add(flow.object3D);
  },
  "shapes: skinned over sections, along knots and hearts": shapes(async ({ T, get }) => {
    const { LoftGeometry } = await get("geometries/LoftGeometry.js");
    const { DecoratedTorusKnot4a, HeartCurve } = await get("curves/CurveExtras.js");
    const { NURBSCurve } = await get("curves/NURBSCurve.js");
    const rings = Array.from({ length: 11 }, (_, i) =>
      Array.from(
        { length: 24 },
        (_, j) =>
          new T.Vector3(
            Math.sin((j / 24) * Math.PI * 2) * (0.7 + 0.3 * Math.sin(i * 0.8)),
            i * 0.22 - 1.1,
            Math.cos((j / 24) * Math.PI * 2) * (0.7 + 0.3 * Math.sin(i * 0.8)),
          ),
      ),
    );
    const points = Array.from({ length: 9 }, (_, i) => new T.Vector4(Math.sin(i * 1.7), i * 0.3 - 1.2, Math.cos(i * 2.3), 1 + (i % 3)));
    const knots = Array.from({ length: 13 }, (_, i) => Math.min(1, Math.max(0, (i - 3) / 6)));
    return [
      new LoftGeometry(rings, { capStart: true, capEnd: true }),
      new T.TubeGeometry(new DecoratedTorusKnot4a(0.026), 160, 0.09, 8, true),
      new T.TubeGeometry(new HeartCurve(0.055), 90, 0.12, 8, true),
      new T.TubeGeometry(new NURBSCurve(3, knots, points), 80, 0.1, 8),
    ];
  }),
  "thick edges, dashed, and as wide as things in the world": async (stage) => {
    const { T, scene, get } = stage;
    table(stage).forEach((mesh) => mesh.removeFromParent());
    const { Wireframe } = await get("lines/Wireframe.js");
    const { WireframeGeometry2 } = await get("lines/WireframeGeometry2.js");
    const { LineSegments2 } = await get("lines/LineSegments2.js");
    const { LineSegmentsGeometry } = await get("lines/LineSegmentsGeometry.js");
    const { LineMaterial } = await get("lines/LineMaterial.js");
    const { BoxLineGeometry } = await get("geometries/BoxLineGeometry.js");
    const paint = (more: object) => Object.assign(new LineMaterial(more), { resolution: new T.Vector2(640, 360) });
    const ball = new Wireframe(new WireframeGeometry2(new T.IcosahedronGeometry(1.6, 1)), paint({ color: 0xffcc33, linewidth: 4 }));
    const box = new LineSegments2(
      new LineSegmentsGeometry().fromEdgesGeometry(new T.EdgesGeometry(new T.BoxGeometry(2.4, 2.4, 2.4))),
      paint({ color: 0x33ccff, linewidth: 6, dashed: true, dashSize: 0.3, gapSize: 0.15 }),
    );
    const cone = new LineSegments2(
      new LineSegmentsGeometry().fromEdgesGeometry(new T.EdgesGeometry(new T.ConeGeometry(1.2, 2.6, 7))),
      paint({ color: 0xff5577, linewidth: 0.14, worldUnits: true }),
    );
    const cage = new T.LineSegments(new BoxLineGeometry(12, 5, 5, 12, 5, 5), new T.LineBasicMaterial({ color: 0x556677 }));
    [ball, box, cone, cage].forEach((lines, i) => {
      lines.computeLineDistances();
      lines.position.set(i === 3 ? 0 : i * 3.8 - 3.8, 1.8, 0);
      if (i < 3) lines.rotation.set(0.4, 0.6, 0);
      scene.add(lines);
    });
  },
  "a roller coaster": async (stage) => {
    const { T, scene, get } = stage;
    table(stage).forEach((mesh) => mesh.removeFromParent());
    const { RollerCoasterGeometry, RollerCoasterLiftersGeometry, RollerCoasterShadowGeometry, SkyGeometry, TreesGeometry } = await get("misc/RollerCoaster.js");
    const track = {
      getPointAt: (t: number, at = new T.Vector3()) =>
        at.set(Math.sin(t * Math.PI * 6) * 30, Math.sin(t * Math.PI * 10) * 8 + 12, Math.sin(t * Math.PI * 4) * 30),
      getTangentAt: (t: number, at = new T.Vector3()) =>
        track
          .getPointAt(Math.min(1, t + 0.0001), at)
          .sub(track.getPointAt(Math.max(0, t - 0.0001), new T.Vector3()))
          .normalize(),
    };
    const land = new T.Mesh(new T.PlaneGeometry(500, 500, 15, 15).rotateX(-Math.PI / 2), new T.MeshLambertMaterial({ color: 0x407000 }));
    const paint = new T.MeshLambertMaterial({ vertexColors: true });
    const park = new T.Group().add(
      land,
      new T.Mesh(new TreesGeometry(land), new T.MeshBasicMaterial({ side: T.DoubleSide, vertexColors: true })),
      new T.Mesh(new RollerCoasterGeometry(track, 600), paint),
      // These have no colours of their own. Over there that makes them black, here it leaves them as they are.
      new T.Mesh(new RollerCoasterLiftersGeometry(track, 60), new T.MeshLambertMaterial({ color: 0x777777 })).translateY(0.1),
      new T.Mesh(new RollerCoasterShadowGeometry(track, 300), new T.MeshBasicMaterial({ color: 0x305000, depthWrite: false, transparent: true })).translateY(
        0.1,
      ),
      new T.Mesh(new SkyGeometry(), new T.MeshBasicMaterial({ color: 0xffffff })),
    );
    park.scale.setScalar(0.12);
    park.position.set(0, -0.15, -3);
    scene.add(park);
  },
  "a rider who keeps level, and a face that changes": async (stage) => {
    const { T, scene, get } = stage;
    const [box] = table(stage);
    const { Gyroscope } = await get("misc/Gyroscope.js");
    const { MorphBlendMesh } = await get("misc/MorphBlendMesh.js");
    const level = new Gyroscope();
    level.position.set(0, 1.6, 0);
    level.add(new T.Mesh(new T.BoxGeometry(2, 0.15, 0.6), new T.MeshStandardMaterial({ color: 0xffffff })));
    box!.add(level);
    const shape = new T.BoxGeometry(1.4, 1.4, 1.4, 6, 6, 6);
    const at = shape.attributes.position!;
    const bent = (k: number) => {
      const other = at.clone();
      for (let i = 0; i < at.count; i++) other.setX(i, at.getX(i) + Math.sin(at.getY(i) * 3 + k) * 0.4 * (k + 1));
      return Object.assign(other, { name: `bend_${k}` });
    };
    shape.morphAttributes.position = [0, 1, 2, 3].map(bent);
    const face = new MorphBlendMesh(shape, new T.MeshStandardMaterial({ color: 0xffbb55 }));
    face.createAnimation("sway", 0, 3, 8);
    face.playAnimation("sway");
    face.setAnimationWeight("sway", 1);
    face.position.set(1.2, 2.6, 2);
    scene.add(face);
    return () => {
      face.update(1 / 60);
      stage.renderer.render(scene, stage.camera);
    };
  },
};
