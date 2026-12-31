/** Things from the add-ons of another engine: light and shadow, skies, water, mirrors and clouds. */
import type * as Azula from "../../index.ts";
import type { Play } from "./addons.ts";
import { sky, table } from "./table.ts";

export const things: Record<string, Play> = {
  "a room to be mirrored": async (stage) => {
    const { T, renderer, scene, get } = stage;
    const { RoomEnvironment } = await get("environments/RoomEnvironment.js");
    const maker = new T.PMREMGenerator(renderer);
    scene.environment = maker.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.background = new T.Color(0x99aabb);
    for (let i = 0; i < 5; i++) {
      const ball = new T.Mesh(new T.SphereGeometry(0.95, 48, 32), new T.MeshStandardMaterial({ color: 0xffffff, metalness: i < 3 ? 1 : 0, roughness: i / 5 }));
      ball.position.set(i * 2.1 - 4.2, 0.8, 0);
      scene.add(ball);
    }
  },
  "a sky with a ground": async (stage) => {
    const { T, scene, get } = stage;
    const map = sky(stage);
    table(stage, false);
    const { GroundedSkybox } = await get("objects/GroundedSkybox.js");
    const box = new GroundedSkybox(map, 5, 60);
    box.position.y = 4.8;
    scene.add(box);
    scene.environment = map;
    scene.background = new T.Color(0x000000);
  },
  "shadows in cascades": async (stage) => {
    const { T, renderer, scene, camera, get } = stage;
    const things = table(stage);
    scene.children.filter((o) => (o as Azula.DirectionalLight).isDirectionalLight).forEach((sun) => sun.removeFromParent());
    const { CSM } = await get("csm/CSM.js");
    renderer.shadowMap.enabled = true;
    const csm = new CSM({
      maxFar: 60,
      cascades: 3,
      mode: "practical",
      parent: scene,
      shadowMapSize: 1024,
      lightDirection: new T.Vector3(-1, -1.4, -0.8).normalize(),
      camera,
      lightIntensity: 3,
    });
    scene.traverse((o) => {
      const mesh = o as Azula.Mesh<Azula.BufferGeometry, Azula.Material>;
      if (!mesh.isMesh) return;
      mesh.castShadow = things.includes(mesh);
      mesh.receiveShadow = true;
      csm.setupMaterial(mesh.material);
    });
    return () => {
      csm.update();
      renderer.render(scene, camera);
    };
  },
  "a sun whose shadow follows the camera": async (stage) => {
    const { T, renderer, scene, get } = stage;
    const things = table(stage);
    scene.children.filter((o) => (o as Azula.DirectionalLight).isDirectionalLight).forEach((sun) => sun.removeFromParent());
    const { SunLight } = await get("lights/SunLight.js");
    renderer.shadowMap.enabled = true;
    scene.traverse((o) => void Object.assign(o, { castShadow: things.includes(o as Azula.Mesh), receiveShadow: true }));
    const sun = new SunLight(0xffffff, 3);
    sun.position.set(1, 1.4, 0.8);
    sun.castShadow = true;
    sun.shadow.camera.far = 60;
    scene.add(new T.Group().add(sun));
  },
  "a mirror": async (stage) => {
    const { T, scene, get } = stage;
    table(stage);
    const { Reflector } = await get("objects/Reflector.js");
    const mirror = new Reflector(new T.PlaneGeometry(12, 5), { clipBias: 0.003, textureWidth: 640, textureHeight: 360, color: 0xb5b5b5 });
    mirror.position.set(0, 2, -3);
    scene.add(mirror);
  },
  water: async (stage) => {
    const { T, scene, get, renderer, camera } = stage;
    table(stage, false);
    const { Water } = await get("objects/Water.js");
    const waves = new T.DataTexture(
      Uint8Array.from({ length: 64 * 64 * 4 }, (_, i) => (i % 4 === 2 ? 230 : i % 4 === 3 ? 255 : 128 + 60 * Math.sin(((i >> 2) % 64) * 0.4 + (i >> 8) * 0.3))),
      64,
      64,
    );
    Object.assign(waves, { wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, magFilter: T.LinearFilter, minFilter: T.LinearFilter, needsUpdate: true });
    const water = new Water(new T.PlaneGeometry(60, 60), {
      textureWidth: 512,
      textureHeight: 512,
      waterNormals: waves,
      sunDirection: new T.Vector3(0.5, 0.7, 0.4).normalize(),
      sunColor: 0xffffff,
      waterColor: 0x103040,
      distortionScale: 2.5,
      fog: false,
    });
    water.rotation.x = -Math.PI / 2;
    water.position.y = -0.4;
    scene.add(water);
    return (time) => {
      water.material.uniforms.time.value = time;
      renderer.render(scene, camera);
    };
  },
  "sky and sun": async (stage) => {
    const { T, scene, get, renderer } = stage;
    table(stage);
    const { Sky } = await get("objects/Sky.js");
    const dome = new Sky();
    dome.scale.setScalar(150);
    dome.material.uniforms.sunPosition.value.set(0.4, 0.12, -1);
    scene.background = null;
    scene.add(dome);
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.5;
  },
  "a flare in the lens": async (stage) => {
    const { T, scene, get } = stage;
    table(stage);
    const { Lensflare, LensflareElement } = await get("objects/Lensflare.js");
    const data = Uint8Array.from({ length: 32 * 32 * 4 }, (_, i) => 255 * Math.max(0, 1 - Math.hypot(((i >> 2) % 32) - 15.5, (i >> 7) - 15.5) / 16));
    const map = new T.DataTexture(data, 32, 32);
    Object.assign(map, { magFilter: T.LinearFilter, minFilter: T.LinearFilter, needsUpdate: true });
    const flare = new Lensflare();
    flare.addElement(new LensflareElement(map, 200, 0, new T.Color(0xffddaa)));
    for (let i = 1; i < 5; i++) flare.addElement(new LensflareElement(map, 40 + i * 14, i * 0.25, new T.Color().setHSL(i / 5, 0.7, 0.5)));
    flare.position.set(-2.4, 3.4, 0);
    scene.add(flare);
  },
  "numbers worked out on the card": async (stage) => {
    const { T, renderer, scene, camera, get } = stage;
    const { GPUComputationRenderer } = await get("misc/GPUComputationRenderer.js");
    const worker = new GPUComputationRenderer(64, 64, renderer);
    const seed = worker.createTexture();
    seed.image.data.forEach((_: number, i: number) => (seed.image.data[i] = Math.random()));
    const field = worker.addVariable(
      "field",
      "void main() { vec2 uv = gl_FragCoord.xy / resolution.xy; vec4 sum = vec4( 0.0 ); for ( int i = -1; i <= 1; i ++ ) for ( int k = -1; k <= 1; k ++ ) sum += texture2D( field, uv + vec2( i, k ) / resolution.xy ); gl_FragColor = sum / 9.0; }",
      seed,
    );
    worker.setVariableDependencies(field, [field]);
    const wrong = worker.init();
    if (wrong) throw new Error(wrong);
    const board = new T.Mesh(new T.PlaneGeometry(8, 8), new T.MeshBasicMaterial());
    scene.add(board);
    return () => {
      worker.compute();
      board.material.map = worker.getCurrentRenderTarget(field).texture;
      renderer.render(scene, camera);
    };
  },
  "flat shadows without a shadow map": async (stage) => {
    const { T, scene, get } = stage;
    const all = table(stage);
    const { ShadowMesh } = await get("objects/ShadowMesh.js");
    scene.updateMatrixWorld(true);
    const flat = all.map((mesh) => new ShadowMesh(mesh));
    flat.forEach((shadow) => scene.add(shadow));
    const ground = new T.Plane(new T.Vector3(0, 1, 0), 0.19);
    return () => {
      flat.forEach((shadow) => shadow.update(ground, new T.Vector4(6, 9, 5, 0.01)));
      stage.renderer.render(scene, stage.camera);
    };
  },
  "a cloud in a box, and a picture with depth looked at": async (stage) => {
    const { T, scene, get } = stage;
    table(stage).forEach((mesh) => mesh.removeFromParent());
    const { VolumeRenderShader1 } = await get("shaders/VolumeShader.js");
    const { TextureHelper } = await get("helpers/TextureHelper.js");
    const n = 32;
    const cloud = new Float32Array(n ** 3).map((_, i) => {
      const [x, y, z] = [(i % n) / n - 0.5, (Math.floor(i / n) % n) / n - 0.5, Math.floor(i / n / n) / n - 0.5];
      return Math.max(0, 0.5 - Math.hypot(x, y, z)) * 2 + 0.25 * Math.sin(x * 20) * Math.sin(y * 18) * Math.sin(z * 22);
    });
    const map = new T.Data3DTexture(cloud, n, n, n);
    Object.assign(map, { format: T.RedFormat, type: T.FloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, unpackAlignment: 1, needsUpdate: true });
    const scale = new T.DataTexture(
      Uint8Array.from({ length: 256 * 4 }, (_, i) => [i >> 2, 255 - (i >> 2), 128 + 100 * Math.sin((i >> 2) / 30), 255][i % 4]!),
      256,
      1,
    );
    Object.assign(scale, { minFilter: T.LinearFilter, magFilter: T.LinearFilter, needsUpdate: true });
    const uniforms = T.UniformsUtils.clone(VolumeRenderShader1.uniforms);
    uniforms.u_data!.value = map;
    uniforms.u_cmdata!.value = scale;
    (uniforms.u_size!.value as Azula.Vector3).set(n, n, n);
    (uniforms.u_clim!.value as Azula.Vector2).set(0, 1);
    uniforms.u_renderstyle!.value = 0;
    uniforms.u_renderthreshold!.value = 0.35;
    const box = new T.Mesh(
      new T.BoxGeometry(n, n, n).translate(n / 2 - 0.5, n / 2 - 0.5, n / 2 - 0.5),
      new T.ShaderMaterial({ uniforms, vertexShader: VolumeRenderShader1.vertexShader, fragmentShader: VolumeRenderShader1.fragmentShader, side: T.BackSide }),
    );
    box.scale.setScalar(0.11);
    box.position.set(-4.6, -0.2, -1);
    scene.add(box);
    const looked = new TextureHelper(map, 3, 3, 3);
    looked.position.set(2.6, 1.5, 0);
    looked.rotation.set(0.3, -0.6, 0);
    scene.add(looked);
  },
  "worlds to be mirrored, made to find mistakes": async (stage) => {
    const { T, renderer, scene, get } = stage;
    const { DebugEnvironment } = await get("environments/DebugEnvironment.js");
    const { ColorEnvironment } = await get("environments/ColorEnvironment.js");
    const maker = new T.PMREMGenerator(renderer);
    const [debug, plain] = [new DebugEnvironment(), new ColorEnvironment(0x8899ff)].map((world) => maker.fromScene(world).texture);
    scene.background = debug!;
    scene.backgroundBlurriness = 0.4;
    scene.environment = plain!;
    for (let i = 0; i < 6; i++) {
      const ball = new T.Mesh(
        new T.SphereGeometry(0.8, 40, 28),
        new T.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: (i % 3) * 0.35, envMap: i < 3 ? debug! : null }),
      );
      ball.position.set((i % 3) * 2.4 - 2.4, i < 3 ? 2 : -0.2, 0);
      scene.add(ball);
    }
  },
};
