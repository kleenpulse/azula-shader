/** For checks that draw the same world in two ways and compare the pictures. */
import { WebGLRenderTarget, type Camera, type Scene, type WebGLRenderer } from "../../index.ts";

const SIZE = 256;

/** The same numbers in the same order on every run. */
export function dice(seed: number): () => number {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0;
    return ((s >>> 8) & 0xffffff) / 0x1000000;
  };
}

/** Draws a world once everything is built for it. */
export async function draw(renderer: WebGLRenderer, { scene, camera }: { scene: Scene; camera: Camera }): Promise<Uint8Array> {
  const target = new WebGLRenderTarget(SIZE, SIZE);
  renderer.setRenderTarget(target);
  await renderer.compileAsync(scene, camera);
  renderer.render(scene, camera);
  const all = new Uint8Array(SIZE * SIZE * 4);
  renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, all);
  renderer.setRenderTarget(null);
  target.dispose();
  return all;
}

/** How many of a thousand pixels are clearly not the same. The edges of things may fall on another one now and then. */
function apart(a: Uint8Array, b: Uint8Array): number {
  let count = 0;
  for (let i = 0; i < a.length; i += 4) if (Math.max(...[0, 1, 2, 3].map((k) => Math.abs(a[i + k]! - b[i + k]!))) > 10) count++;
  return (count / (a.length / 4)) * 1000;
}

/** Throws unless two pictures are the same. An empty one says nothing, so at least `painted` of it has to be covered. */
export function alike(a: Uint8Array, b: Uint8Array, what: string, painted = 0.3): void {
  const covered = a.reduce((sum, n, i) => sum + (i % 4 === 3 && n > 0 ? 1 : 0), 0) / (a.length / 4);
  if (covered < painted) throw new Error(`${what}: only ${(covered * 100).toFixed(0)} % of the picture are painted.`);
  const wrong = apart(a, b);
  if (wrong > 3) throw new Error(`${what}: ${wrong.toFixed(1)} of a thousand pixels are not the same.`);
}
