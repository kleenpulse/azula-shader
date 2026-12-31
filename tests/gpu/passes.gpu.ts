/** Chains of effects: many small pictures, each of one single thing that fills it, one after the other. */
import {
  BoxGeometry,
  Mesh,
  MeshBasicMaterial,
  NearestFilter,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  WebGLRenderer,
  WebGLRenderTarget,
  type Texture,
} from "../../index.ts";
import { pixel, type Checks } from "./frame.ts";

const PASSES = 6;
/** Whatever carries lists of numbers or pictures to the card. */
const LOADS = ["texSubImage2D", "texImage2D", "texStorage2D", "bufferData", "bufferSubData", "createTexture", "createBuffer", "createVertexArray"] as const;

/** Each pass adds its own number to what the one before it has left. */
class Chain {
  readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly targets = [0, 1].map(() => new WebGLRenderTarget(4, 4, { depthBuffer: false, minFilter: NearestFilter, magFilter: NearestFilter }));
  private readonly coats = Array.from(
    { length: PASSES },
    (_, i) =>
      new ShaderMaterial({
        uniforms: { before: { value: null as Texture | null }, amount: { value: 0 } },
        vertexShader: "void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }",
        fragmentShader: `uniform sampler2D before; uniform float amount;
          void main() { gl_FragColor = vec4( texelFetch( before, ivec2( 0 ), 0 ).rgb * ${i ? "1.0" : "0.0"} + amount / 255.0, 1.0 ); }`,
        depthTest: false,
      }),
  );
  private readonly quads: Mesh[];

  constructor(
    private readonly renderer: WebGLRenderer,
    /** One quad that gets another material for every pass, or one for each of them. */
    single: boolean,
  ) {
    const shape = new PlaneGeometry(2, 2);
    const one = new Mesh(shape, this.coats[0]);
    this.quads = this.coats.map((coat) => (single ? one : new Mesh(shape, coat)));
  }

  /** The answer is what has to be on the screen in the end. */
  run(first: number): number {
    const { renderer, targets, coats, quads, camera } = this;
    let sum = 0;
    coats.forEach((coat, i) => {
      quads[i]!.material = coat;
      coat.uniforms.before!.value = targets[(i + 1) % 2]!.texture;
      sum += coat.uniforms.amount!.value = first + i;
      renderer.setRenderTarget(i < PASSES - 1 ? targets[i % 2]! : null);
      renderer.render(quads[i]!, camera);
    });
    return sum;
  }
}

const check = (canvas: HTMLCanvasElement, single: boolean): void => {
  const renderer = new WebGLRenderer({ canvas });
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const chain = new Chain(renderer, single);
  // Two boxes side by side, which are drawn in one go from the lists on the card.
  const boxes = [0xff0000, 0x00ff00].map((color, i) => new Mesh(new BoxGeometry(1, 2, 0.1), new MeshBasicMaterial({ color })).translateX(i - 0.5));
  const scene = new Scene().add(...boxes);
  chain.camera.position.z = 0.5;
  for (let round = 0; round < 6; round++) {
    if (round % 2) boxes.reverse().forEach((box, i) => (box.position.x = i - 0.5));
    renderer.render(scene, chain.camera);
    const [left, right] = [pixel(gl, 16, 32), pixel(gl, 48, 32)];
    const red = boxes[0]!.material.color.r === 1 ? left : right;
    const green = red === left ? right : left;
    if (red[0] !== 255 || red[1] !== 0 || green[1] !== 255 || green[0] !== 0) throw new Error(`Round ${round}: the boxes are ${left} and ${right}.`);
    const sum = chain.run(round * 3);
    const got = pixel(gl, 32, 32)[0]!;
    if (got !== sum) throw new Error(`Round ${round}: the passes come to ${got} instead of ${sum}.`);
  }
  let loads = 0;
  const loud = gl as unknown as Record<string, unknown>;
  for (const name of LOADS)
    loud[name] = (...values: unknown[]) => {
      loads++;
      return (WebGL2RenderingContext.prototype[name] as (...values: unknown[]) => unknown).apply(gl, values);
    };
  for (let i = 0; i < 5; i++) chain.run(i);
  for (const name of LOADS) delete loud[name];
  if (loads) throw new Error(`${loads} times something was carried to the card that no pass needs.`);
};

export default {
  "a chain with a thing for every pass adds up, and carries nothing to the card but its values": ({ canvas }) => check(canvas, false),
  "a chain with one thing that gets another material for every pass does as well": ({ canvas }) => check(canvas, true),
} satisfies Checks;
