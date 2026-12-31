/** Suns whose shadow follows whoever looks: where their maps lie. That they show the right shadows is proven on the card, in `gpu/cascades.gpu.ts`. */
import { describe, expect, test } from "bun:test";
import { cascadesOf, type Cascades } from "../core/gl/cascades.ts";
import { DirectionalLight, ObjectLoader, OrthographicCamera, PerspectiveCamera, Vector3, type Camera } from "../core/index.ts";
import { dice } from "./versus/scenes.ts";

const POINTS = 1024;
/** A sun that has worked out its maps for this camera. */
function shine(camera: Camera, from: Vector3, cascades = 4, distance = 120): { sun: DirectionalLight; maps: Cascades } {
  const sun = new DirectionalLight();
  sun.position.copy(from);
  Object.assign(sun.shadow, { cascades, distance });
  sun.updateMatrixWorld();
  sun.shadow.updateMatrices(sun);
  expect(sun.shadow.camera.getWorldDirection(new Vector3()).angleTo(from.clone().negate())).toBeLessThan(2e-4);
  camera.updateMatrixWorld();
  const maps = cascadesOf(sun.shadow);
  maps.fit(sun.shadow, camera, POINTS);
  return { sun, maps };
}
/** Where a place in the world lies on one of the maps, from 0 to 1, and how far from the sun. */
function onMap({ sun, maps }: ReturnType<typeof shine>, i: number, place: Vector3): Vector3 {
  const at = place.clone().applyMatrix4(sun.shadow.matrix);
  const [x, y, scale, z] = maps.places.subarray(i * 4);
  return at.set(at.x * scale! + x!, at.y * scale! + y!, at.z + z!);
}
/** From 0 in the middle to 1 where nobody looks any more. */
const rim = ({ maps }: { maps: Cascades }, { x, y }: Vector3): number => (Math.max(Math.abs(x - 0.5), Math.abs(y - 0.5)) * 2) / maps.sizes.w;
const roll = dice(3);
const somewhere = (size: number): Vector3 => new Vector3(roll() - 0.5, roll() - 0.5, roll() - 0.5).multiplyScalar(size);
/** Any camera at all, and a sun that shines down from anywhere. */
function world(): { camera: PerspectiveCamera; from: Vector3 } {
  const camera = new PerspectiveCamera(20 + roll() * 70, 0.5 + roll() * 2, 0.05 + roll(), 100 + roll() * 900);
  camera.position.copy(somewhere(500));
  camera.lookAt(somewhere(500));
  const from = somewhere(2);
  from.y = 0.1 + Math.abs(from.y);
  return { camera, from };
}

describe("the maps of a sun that follows the camera", () => {
  test("hold everything that is seen, and what is near is on one of the finer ones", () => {
    for (let i = 0; i < 200; i++) {
      const { camera, from } = world();
      const count = 1 + (i % 4);
      const lit = shine(camera, from, count);
      const used = new Array<number>(count).fill(0);
      for (let k = 0; k < 50; k++) {
        const far = camera.near + (120 - camera.near) * roll() ** 2;
        // A place in sight that is so far in front of the camera.
        const place = new Vector3(roll() * 2 - 1, roll() * 2 - 1, 0.5).applyMatrix4(camera.projectionMatrixInverse);
        place.multiplyScalar(-Math.min(far, camera.far) / place.z).applyMatrix4(camera.matrixWorld);
        const which = Array.from({ length: count }, (_, n) => rim(lit, onMap(lit, n, place))).findIndex((r) => r <= 1.0001);
        expect(which).toBeGreaterThanOrEqual(0);
        used[which]!++;
        const { z } = onMap(lit, which, place);
        expect(z > 0 && z < 1).toBe(true);
      }
      if (count === 4) expect(used[0]! > 0 && used[2]! + used[3]! > 0).toBe(true);
    }
  });

  test("say the same as the cameras with which they are drawn", () => {
    for (let i = 0; i < 100; i++) {
      const { camera, from } = world();
      const lit = shine(camera, from);
      const place = somewhere(300).add(camera.position);
      lit.maps.cameras.forEach((own, n) => {
        const drawn = place.clone().applyMatrix4(own.matrixWorldInverse).applyMatrix4(own.projectionMatrix);
        const read = onMap(lit, n, place);
        expect(read.x).toBeCloseTo(drawn.x / 2 + 0.5, 6);
        expect(read.y).toBeCloseTo(drawn.y / 2 + 0.5, 6);
        expect(read.z).toBeCloseTo(drawn.z / 2 + 0.5, 6);
      });
    }
  });

  test("keep their size when somebody turns round, and only move by whole points, so no edge crawls", () => {
    const camera = new PerspectiveCamera(50, 1.6, 0.1, 1000);
    const from = new Vector3(3, 5, 2);
    const first = shine(camera, from).maps;
    const widths = first.cameras.map(({ right }) => right);
    const starts = first.cameras.map(({ position, matrixWorld }) => position.clone().applyMatrix4(matrixWorld.clone().setPosition(0, 0, 0).transpose()));
    let still = 0;
    for (let i = 0; i < 300; i++) {
      camera.position.add(somewhere(0.3));
      camera.rotation.set(roll() - 0.5, roll() * 6, 0, "YXZ");
      const { maps } = shine(camera, from);
      expect(maps.cameras.map(({ right }) => right)).toEqual(widths);
      maps.cameras.forEach(({ position, matrixWorld, right }, n) => {
        const now = position.clone().applyMatrix4(matrixWorld.clone().setPosition(0, 0, 0).transpose());
        for (const axis of ["x", "y"] as const) {
          const points = ((now[axis] - starts[n]![axis]) * POINTS) / (2 * right);
          expect(Math.abs(points - Math.round(points))).toBeLessThan(1e-6);
          if (points === 0) still++;
        }
      });
    }
    expect(still).toBeGreaterThan(0);
  });

  test("stay where they are for most small steps, so that they need not be drawn again", () => {
    const camera = new PerspectiveCamera(50, 1.6, 0.1, 1000);
    const from = new Vector3(3, 5, 2);
    const last: string[] = [];
    const moves = [0, 0, 0, 0];
    for (let i = 0; i < 400; i++) {
      // A walk of 20 metres, 5 centimetres at a time.
      camera.position.set(0, 1.7, -i * 0.05);
      shine(camera, from).maps.cameras.forEach(({ matrixWorld }, n) => {
        const now = matrixWorld.elements.join();
        if (last[n] !== undefined && last[n] !== now) moves[n]!++;
        last[n] = now;
      });
    }
    expect(moves[0]! < 60 && moves[3]! < 12).toBe(true);
  });

  test("know of what stands far away towards the sun, as far as the camera of the light says", () => {
    const camera = new PerspectiveCamera(50, 1.6, 0.1, 1000);
    const from = new Vector3(0, 1, 0);
    const lit = shine(camera, from);
    expect(onMap(lit, 0, new Vector3(0, 480, -3)).z).toBeGreaterThan(0);
    lit.sun.shadow.camera.far = 50;
    lit.maps.fit(lit.sun.shadow, camera, POINTS);
    expect(onMap(lit, 0, new Vector3(0, 480, -3)).z).toBeLessThan(0);
  });

  test("work for a camera without perspective, and for more or fewer of them than there can be", () => {
    const camera = new OrthographicCamera(-20, 20, 10, -10, 0, 100);
    camera.position.set(0, 50, 0);
    camera.lookAt(0, 0, 0);
    for (const [wanted, there] of [
      [9, 4],
      [2.5, 3],
      [0.5, 1],
    ] as const) {
      const lit = shine(camera, new Vector3(1, 2, 1), wanted);
      expect([lit.maps.cameras.length, lit.maps.sizes.x]).toEqual([there, there]);
      expect(rim(lit, onMap(lit, there - 1, new Vector3(19, 0, 9)))).toBeLessThan(1);
    }
  });

  test("are kept in a copy of the light and in a file", () => {
    const sun = new DirectionalLight();
    Object.assign(sun.shadow, { cascades: 3, distance: 77 });
    for (const other of [sun.clone(), new ObjectLoader().parse(sun.toJSON()) as DirectionalLight])
      expect(other.shadow).toMatchObject({ cascades: 3, distance: 77 });
    // A sun without them says nothing about them, as three.js does.
    expect(Object.keys(new DirectionalLight().shadow.toJSON())).not.toContain("cascades");
  });
});
