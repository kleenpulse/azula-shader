/** Scenes that need no add-on: what the two engines can do by themselves. */
import type * as Azula from "../../index.ts";
import type { Play } from "./addons.ts";
import { another } from "./another.ts";
import { table } from "./table.ts";

export const plain: Record<string, Play> = {
  "only the edges: lit, thrown as shadows, many at once": async (stage) => {
    const { T, renderer, scene, camera } = stage;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.BasicShadowMap;
    const things = table(stage);
    const sun = scene.children.find((child) => (child as Azula.DirectionalLight).isDirectionalLight) as Azula.DirectionalLight;
    Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 });
    sun.shadow.mapSize.set(1024, 1024);
    sun.castShadow = true;
    for (const mesh of things) {
      (mesh.material as Azula.MeshStandardMaterial).wireframe = true;
      mesh.castShadow = true;
    }
    (scene.children.at(-1) as Azula.Mesh).receiveShadow = true;
    // Many small ones of three kinds, and copies of one.
    const shapes = [new T.IcosahedronGeometry(0.16, 1), new T.BoxGeometry(0.25, 0.25, 0.25, 2, 2, 2), new T.TorusGeometry(0.13, 0.05, 6, 10)];
    for (let i = 0; i < 60; i++) {
      const mesh = new T.Mesh(shapes[i % 3]!, new T.MeshBasicMaterial({ color: new T.Color().setHSL(i / 60, 0.8, 0.6), wireframe: true }));
      mesh.position.set((i % 20) * 0.5 - 4.8, 3.6 + Math.floor(i / 20) * 0.45, -2);
      mesh.rotation.set(i, i * 0.7, 0);
      scene.add(mesh);
    }
    const copies = new T.InstancedMesh(shapes[0]!, new T.MeshLambertMaterial({ color: 0xffffff, wireframe: true }), 12);
    for (let i = 0; i < 12; i++) copies.setMatrixAt(i, new T.Matrix4().makeTranslation(i * 0.5 - 2.8, 0, 3));
    scene.add(copies);
    return (time) => {
      things.forEach((mesh, i) => (mesh.rotation.y = i + time * 3));
      renderer.render(scene, camera);
    };
  },
  "only the edges: seen through, in parts, without an index": async ({ T, scene }) => {
    const add = (shape: Azula.BufferGeometry, x: number, materials: Azula.Material | Azula.Material[]) => {
      const mesh = new T.Mesh(shape, materials);
      mesh.position.set(x, 1, 0);
      mesh.rotation.set(0.5, 0.6, 0);
      scene.add(mesh);
      return mesh;
    };
    const thin = (color: number, more = {}) => new T.MeshBasicMaterial({ color, wireframe: true, transparent: true, opacity: 0.5, ...more });
    scene.background = new T.Color(0x202830);
    add(new T.SphereGeometry(1, 16, 10), -4.5, thin(0xffcc66, { side: T.DoubleSide }));
    add(new T.PlaneGeometry(2, 2, 3, 3), -2, thin(0x66ccff, { side: T.DoubleSide, vertexColors: false }));
    // A side of the box for each of these, and one of them is filled.
    add(new T.BoxGeometry(1.6, 1.6, 1.6, 3, 3, 3), 0.6, [
      thin(0xff0000),
      thin(0x00ff00),
      new T.MeshBasicMaterial({ color: 0x334455 }),
      thin(0xffffff),
      thin(0xff00ff),
      thin(0x00ffff),
    ]);
    add(new T.IcosahedronGeometry(1, 2), 3, thin(0xffffff, { depthWrite: false }));
    const part = new T.TorusKnotGeometry(0.7, 0.2, 80, 10);
    part.setDrawRange(900, 2100);
    add(part, 5.4, new T.MeshNormalMaterial({ wireframe: true }));
  },
  "cut by planes: everything, single things, together, and their shadows": async (stage) => {
    const { T, renderer, scene, camera } = stage;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.BasicShadowMap;
    const things = table(stage);
    const sun = scene.children.find((child) => (child as Azula.DirectionalLight).isDirectionalLight) as Azula.DirectionalLight;
    Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 });
    sun.shadow.mapSize.set(1024, 1024);
    sun.castShadow = true;
    (scene.children.at(-1) as Azula.Mesh).receiveShadow = true;
    const everything = new T.Plane(new T.Vector3(1, 0.2, 0).normalize(), 5);
    renderer.clippingPlanes = [everything];
    renderer.localClippingEnabled = true;
    const slope = new T.Plane(new T.Vector3(0, -1, 0.3).normalize(), 1.3);
    const back = new T.Plane(new T.Vector3(-0.3, 0, 1).normalize(), 0.2);
    const wall = new T.Plane(new T.Vector3(-1, 0, 0), 2);
    things.forEach((mesh, i) => {
      mesh.castShadow = true;
      const material = mesh.material as Azula.Material;
      material.side = T.DoubleSide;
      material.clippingPlanes = i % 3 === 0 ? [slope] : i % 3 === 1 ? [slope, back, wall] : null;
      material.clipIntersection = i % 2 === 1;
      material.clipShadows = i % 4 < 3;
    });
    // Whatever is no mesh is cut as well, and shaders of one's own if they want to be.
    const cloud = new T.Points(new T.TorusKnotGeometry(0.8, 0.3, 60, 12), new T.PointsMaterial({ color: 0xffee88, size: 0.06, clippingPlanes: [wall, slope] }));
    cloud.position.set(-3, 3.2, 0);
    const rings = new T.LineSegments(
      new T.EdgesGeometry(new T.IcosahedronGeometry(1, 1), 1),
      new T.LineBasicMaterial({ color: 0x88ffcc, clippingPlanes: [back] }),
    );
    rings.position.set(0, 3.2, 0);
    const own = new T.Mesh(
      new T.SphereGeometry(0.8, 24, 16),
      new T.ShaderMaterial({
        clipping: true,
        side: T.DoubleSide,
        clippingPlanes: [back],
        vertexShader:
          "#include <common>\n#include <clipping_planes_pars_vertex>\nvarying vec3 at;\nvoid main() {\n  at = position;\n  #include <begin_vertex>\n  #include <project_vertex>\n  #include <clipping_planes_vertex>\n}",
        fragmentShader:
          "#include <common>\n#include <clipping_planes_pars_fragment>\nvarying vec3 at;\nvoid main() {\n  vec4 diffuseColor = vec4( at * 0.5 + 0.5, 1.0 );\n  #include <clipping_planes_fragment>\n  gl_FragColor = diffuseColor;\n}",
      }),
    );
    own.position.set(3, 3.2, 0);
    scene.add(cloud, rings, own);
    return (time) => {
      everything.constant = 4.5 + time * 3;
      slope.constant = 1.3 - time;
      things.forEach((mesh, i) => (mesh.rotation.y = i + time * 2));
      renderer.render(scene, camera);
    };
  },
  "cut by planes with smooth edges": async (stage) => {
    const { T, scene, camera } = stage;
    const { own, show } = another(stage, { antialias: true });
    own.localClippingEnabled = true;
    const things = table(stage);
    const planes = [new T.Plane(new T.Vector3(0.4, -1, 0).normalize(), 0.9), new T.Plane(new T.Vector3(0, 0.2, 1).normalize(), 0.3)];
    things.forEach((mesh, i) => {
      const material = mesh.material as Azula.Material;
      Object.assign(material, { side: T.DoubleSide, clippingPlanes: planes, clipIntersection: i % 2 === 0, alphaToCoverage: true });
    });
    return () => show(() => own.render(scene, camera));
  },
  "half there by chance, and colours that are shaken": async (stage) => {
    const { T, renderer, scene, camera } = stage;
    const things = table(stage);
    things.forEach((mesh, i) => {
      const material = mesh.material as Azula.Material;
      if (i % 2) material.dithering = true;
      else Object.assign(material, { alphaHash: true, opacity: 0.25 + i * 0.07 });
    });
    const add = (thing: Azula.Object3D, x: number) => {
      thing.position.set(x, 3.4, 0);
      scene.add(thing);
    };
    const round = new T.SphereGeometry(0.8, 24, 16);
    add(new T.Mesh(round, new T.MeshBasicMaterial({ color: 0xff8855, alphaHash: true, opacity: 0.4 })), -4);
    add(new T.Mesh(round, new T.MeshMatcapMaterial({ color: 0x88aaff, alphaHash: true, opacity: 0.7, dithering: true })), -2);
    add(new T.Mesh(round, new T.MeshPhongMaterial({ color: 0x223344, dithering: true, shininess: 4 })), 0);
    add(new T.Mesh(round, new T.MeshToonMaterial({ color: 0x66ff99, alphaHash: true, opacity: 0.5 })), 2);
    add(new T.Points(round, new T.PointsMaterial({ size: 0.2, color: 0xffffff, alphaHash: true, opacity: 0.5 })), 4);
    return () => renderer.render(scene, camera);
  },
  "glowing rectangles: on rough and smooth, on metal and lacquer": async (stage) => {
    const { T, scene, renderer, camera, get } = stage;
    // Without this add-on the other engine draws them black.
    const { RectAreaLightUniformsLib } = await get("lights/RectAreaLightUniformsLib.js");
    RectAreaLightUniformsLib.init();
    camera.position.set(0, 3.2, 9);
    camera.lookAt(0, 1, 0);
    const floor = new T.Mesh(new T.PlaneGeometry(24, 16), new T.MeshStandardMaterial({ color: 0x8899aa, roughness: 0.25, metalness: 0.2 }));
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    const lights = [
      [0xff4422, -3.2, 1.5, 2.4],
      [0x44ff66, 0, 0.8, 3],
      [0x4466ff, 3.2, 2.4, 1.2],
    ].map(([color, x, width, height]) => {
      const light = new T.RectAreaLight(color, 6, width, height);
      light.position.set(x!, 1.9, -2.5);
      light.lookAt(x! * 0.4, 0.4, 2);
      scene.add(light);
      return light;
    });
    const ball = new T.SphereGeometry(0.62, 48, 32);
    for (let i = 0; i < 5; i++)
      for (const [k, more] of [{ metalness: 1 }, { metalness: 0 }, { metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.15 }].entries()) {
        const mesh = new T.Mesh(ball, new T.MeshPhysicalMaterial({ color: 0xddccbb, roughness: 0.08 + i * 0.2, ...more }));
        mesh.position.set(i * 1.6 - 3.2, 0.62, k * 1.5 - 1.2);
        scene.add(mesh);
      }
    return (time) => {
      lights.forEach((light, i) => light.lookAt(light.position.x * 0.4, 0.4 + time * i, 2));
      renderer.render(scene, camera);
    };
  },
  "a batch: painted, moved, seen through, and a few that are gone": async (stage) => {
    const { T, renderer, scene, camera } = stage;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.BasicShadowMap;
    table(stage).forEach((mesh) => mesh.removeFromParent());
    const sun = scene.children.find((child) => (child as Azula.DirectionalLight).isDirectionalLight) as Azula.DirectionalLight;
    Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 });
    sun.shadow.mapSize.set(1024, 1024);
    sun.castShadow = true;
    (scene.children.at(-1) as Azula.Mesh).receiveShadow = true;
    const shapes = [
      new T.IcosahedronGeometry(0.3, 2),
      new T.BoxGeometry(0.4, 0.4, 0.4).toNonIndexed(),
      new T.TorusKnotGeometry(0.2, 0.07, 40, 8).toNonIndexed(),
    ];
    const place = new T.Object3D();
    const batches = [new T.MeshStandardMaterial({ roughness: 0.4 }), new T.MeshPhongMaterial({ color: 0xffeecc, transparent: true, opacity: 0.6 })].map(
      (material, k) => {
        const batch = new T.BatchedMesh(60, 6000, 0, material);
        const forms = shapes.map((shape) => batch.addGeometry(shape));
        for (let i = 0; i < 60; i++) {
          batch.addInstance(forms[i % 3]!);
          place.position.set((i % 12) * 0.8 - 4.4, 0.2 + Math.floor(i / 12) * 0.75, k * 2.4 - 1);
          place.rotation.set(i, i * 0.7, k);
          place.scale.setScalar(0.7 + (i % 5) * 0.15);
          place.updateMatrix();
          batch.setMatrixAt(i, place.matrix);
          batch.setColorAt(i, new T.Color().setHSL(i / 60, 0.8, 0.5));
        }
        batch.castShadow = batch.receiveShadow = k === 0;
        for (const i of [3, 17, 40]) batch.deleteInstance(i);
        for (const i of [5, 6]) batch.setVisibleAt(i, false);
        scene.add(batch);
        return batch;
      },
    );
    return (time) => {
      batches.forEach((batch, k) => {
        batch.rotation.y = time * (k ? 0.1 : -0.1);
        batch.setColorAt(20, new T.Color(time % 1, 0.5, 1));
        batch.setGeometryIdAt(21, 1);
      });
      renderer.render(scene, camera);
    };
  },
  "lamps that throw a picture: with a shadow, without one, and beside a plain one": async (stage) => {
    const { T, renderer, scene, camera } = stage;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.BasicShadowMap;
    const things = table(stage);
    const sun = scene.children.find((child) => (child as Azula.DirectionalLight).isDirectionalLight) as Azula.DirectionalLight;
    sun.intensity = 0.2;
    (scene.children.at(-1) as Azula.Mesh).receiveShadow = true;
    for (const mesh of things) mesh.castShadow = mesh.receiveShadow = true;
    /** A window with panes of many colours. */
    const slide = (columns: number, rows: number, width: number): Azula.Texture => {
      const paper = Object.assign(document.createElement("canvas"), { width, height: 128 });
      const pen = paper.getContext("2d")!;
      for (let i = 0; i < columns * rows; i++) {
        pen.fillStyle = `hsl(${i * 47} 90% 55%)`;
        pen.fillRect(((i % columns) * width) / columns + 3, (Math.floor(i / columns) * 128) / rows + 3, width / columns - 6, 128 / rows - 6);
      }
      return Object.assign(new T.CanvasTexture(paper), { colorSpace: T.SRGBColorSpace });
    };
    const lamp = (x: number, more: Partial<Azula.SpotLight>): Azula.SpotLight => {
      const light = Object.assign(new T.SpotLight(0xffffff, 160, 0, 0.5, 0.2), more);
      light.position.set(x, 7, 4);
      light.target.position.set(x * 0.4, 0, 0);
      light.shadow.mapSize.set(512, 512);
      scene.add(light, light.target);
      return light;
    };
    lamp(0, { angle: 0.25, intensity: 60 });
    const wide = lamp(-5, { map: slide(6, 3, 256) });
    wide.shadow.aspect = 2;
    const both = lamp(5, { map: slide(4, 4, 128), castShadow: true });
    lamp(1, { castShadow: true, intensity: 40 });
    return (time) => {
      wide.target.position.x = -2 + time;
      both.target.position.z = time * 2;
      renderer.render(scene, camera);
    };
  },
  "rough paint and cat's eyes: under lamps, a sky and in a room": async (stage) => {
    const { T, renderer, scene, camera } = stage;
    camera.position.set(0, 0, 9);
    camera.lookAt(0, 0, 0);
    const paper = (color: string): HTMLCanvasElement => {
      const canvas = Object.assign(document.createElement("canvas"), { width: 64, height: 64 });
      const pen = canvas.getContext("2d")!;
      for (const [fill, x, y, width, height] of [
        [color, 0, 0, 64, 64],
        ["#fff", 8, 8, 20, 14],
        ["#111", 36, 30, 20, 30],
      ] as const) {
        pen.fillStyle = fill;
        pen.fillRect(x, y, width, height);
      }
      return canvas;
    };
    const walls = new T.CubeTexture(
      ["#a33", "#3a3", "#33a", "#aa3", "#3aa", "#a3a"].map(paper) as unknown as ConstructorParameters<typeof Azula.CubeTexture>[0],
    );
    Object.assign(walls, { colorSpace: T.SRGBColorSpace, needsUpdate: true });
    scene.environment = walls;
    const spots = new T.CanvasTexture(paper("#777"));
    const ball = new T.SphereGeometry(0.62, 48, 32);
    const rows: Azula.MeshPhysicalMaterialParameters[][] = [
      [0, 0.25, 0.5, 1, 1].map((diffuseRoughness, i) => ({ diffuseRoughness, roughness: 1, diffuseRoughnessMap: i === 4 ? spots : null })),
      [0, 0.3, 0.7, 1, 1].map((retroreflectivity, i) => ({ retroreflectivity, roughness: 0.1 + i * 0.15, metalness: i % 2 })),
      [
        { diffuseRoughness: 0.8, retroreflectivity: 0.5, roughness: 0.5 },
        { diffuseRoughness: 1, metalness: 0.5, roughness: 0.3 },
        { anisotropy: 0.8, retroreflectivity: 0.7, roughness: 0.4, metalness: 1 },
        { iridescence: 1, retroreflectivity: 0.5, diffuseRoughness: 0.5, roughness: 0.2 },
        { clearcoat: 1, sheen: 1, sheenColor: new T.Color(0x4466ff), diffuseRoughness: 1, retroreflectivity: 1, roughness: 0.3 },
      ],
    ];
    rows.forEach((row, y) =>
      row.forEach((settings, x) => {
        const mesh = new T.Mesh(ball, new T.MeshPhysicalMaterial({ color: 0xd98a5b, ...settings }));
        mesh.position.set((x - 2) * 1.5, (1 - y) * 1.6, 0);
        scene.add(mesh);
      }),
    );
    const sun = new T.DirectionalLight(0xffffff, 1.5);
    const lamp = new T.PointLight(0xaaccff, 40);
    lamp.position.set(-4, 3, 4);
    scene.add(sun, lamp, new T.HemisphereLight(0x8899bb, 0x443322, 1), new T.AmbientLight(0xffffff, 0.2));
    return (time) => {
      // From the side at first, and then from where one stands.
      sun.position.set(6 - time * 6, 2 - time * 2, 6);
      renderer.render(scene, camera);
    };
  },
  "very small and very large at once": async (stage) => {
    const { T, scene } = stage;
    const { own, show } = another(stage, { logarithmicDepthBuffer: true });
    const camera = new T.PerspectiveCamera(45, 640 / 360, 1e-4, 1e9);
    camera.position.set(0, 0.4, 2);
    camera.lookAt(0, 0.2, 0);
    scene.background = new T.Color(0x101418);
    const sun = new T.DirectionalLight(0xffffff, 3);
    sun.position.set(1, 2, 3);
    scene.add(sun, new T.AmbientLight(0xffffff, 0.4));
    // Balls that stick in each other by a little, each ten times as far away and as large as the one before.
    for (let i = 0; i < 9; i++) {
      const size = 10 ** (i - 1);
      for (const [shift, color] of [
        [0, 0xff7744],
        [0.02, 0x4488ff],
      ] as const) {
        const ball = new T.Mesh(new T.SphereGeometry(size * 0.3, 32, 20), i % 2 ? new T.MeshStandardMaterial({ color }) : new T.MeshLambertMaterial({ color }));
        ball.position.set((i % 3) * size * 0.7 - size * 0.7 + shift * size, (Math.floor(i / 3) - 1) * size * 0.45, -size * 1.5);
        scene.add(ball);
      }
    }
    const line = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(0.5, 0.5, 0.5)), new T.LineBasicMaterial({ color: 0xffffff }));
    const dots = new T.Points(new T.SphereGeometry(4e4, 12, 8), new T.PointsMaterial({ color: 0x99ff99, size: 3, sizeAttenuation: false }));
    dots.position.z = -9e4;
    scene.add(line, dots);
    return () => show(() => own.render(scene, camera));
  },
};
