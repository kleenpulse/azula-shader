import { DoubleSide, NoBlending, NoToneMapping, SRGBColorSpace, type ColorSpace, type ToneMapping } from "../constants.ts";
import { MeshBasicMaterial } from "../materials/kinds.ts";
import { Matrix3 } from "../math/matrix3.ts";
import { Matrix4 } from "../math/matrix4.ts";
import type { Camera, OrthographicCamera } from "../objects/camera.ts";
import type { Scene } from "../objects/scene.ts";
import { SKIES, SKY_VERTEX, skyFragment } from "../shaders/sky.ts";
import type { CubeTexture } from "../textures/kinds.ts";
import type { WebGLCubeRenderTarget } from "../textures/rendertarget.ts";
import type { Texture } from "../textures/texture.ts";
import type { Program, Programs } from "./programs.ts";
import type { State } from "./state.ts";
import { Surroundings } from "./surroundings.ts";
import type { Textures } from "./textures.ts";

/** It lies behind everything, and nothing has been drawn before it. */
const behind = Object.assign(new MeshBasicMaterial(), { depthTest: false, depthWrite: false, blending: NoBlending });
const turned = new Matrix4();
const turn = new Matrix3();

/** A picture that is out of focus, and what it was made of. */
interface Soft {
  picture: Texture;
  version: number;
  blurriness: number;
  target: WebGLCubeRenderTarget;
}
type Kind = keyof typeof SKIES;
/** The picture behind everything as it can be read, and how. */
export interface Sky {
  picture: Texture;
  kind: Kind;
}

/** What is seen where nothing is, when that is a picture: one that fills the view, or one of the whole world round. */
export class Backdrop {
  private readonly made = new Map<string, Program>();
  private readonly soft = new WeakMap<Scene, Soft>();
  private wiring: WebGLVertexArrayObject | null = null;
  private readonly values = {
    picture: { value: null as Texture | null },
    intensity: { value: 1 },
    /** From a place on the screen, −1…1 and 1, to a place in the picture, or to a direction in the world. */
    way: { value: new Matrix3() },
    toneMappingExposure: { value: 1 },
    /** Which of the smaller copies is looked at. As with a rough surface, see `getIBLRadiance`. */
    copy: { value: 0 },
  };
  private drawn = 0;

  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly state: State,
    private readonly programs: Programs,
    private readonly textures: Textures,
    private readonly surroundings: Surroundings,
  ) {}

  /** The picture as it can be read, and how. Null as long as it has not arrived. Asked for before drawing begins: it may have to be blurred first. */
  ready(scene: Scene): Sky | null {
    const picture = scene.background as Texture | null;
    if (!picture?.isTexture || !(picture.version || picture.isRenderTargetTexture)) return null;
    if (picture.isPMREMTexture) return { picture, kind: "ready" };
    if (!Surroundings.isRound(picture)) return { picture, kind: "flat" };
    if (scene.backgroundBlurriness > 0) return { picture: this.soften(scene, picture), kind: "cube" };
    return { picture, kind: (picture as unknown as CubeTexture).isCubeTexture ? "cube" : "round" };
  }

  /** It is blurred once, and again when the picture is another one or the blurriness has changed. */
  private soften(scene: Scene, picture: Texture): Texture {
    const { version } = picture;
    const { backgroundBlurriness: blurriness } = scene;
    const before = this.soft.get(scene);
    if (before?.picture === picture && before.version === version && before.blurriness === blurriness) return before.target.texture as unknown as Texture;
    // The width of the blur doubles with every ninth: the first one is a sigma of not quite a degree.
    const steps = blurriness * 9 - 1;
    const sigma = (steps < 0 ? steps + 1 : 2 ** steps) / 64;
    const target = this.surroundings.soften(picture, sigma, before?.target ?? null);
    this.soft.set(scene, { picture, version, blurriness, target });
    if (before?.picture !== picture) {
      const forget = (): void => {
        picture.removeEventListener("dispose", forget);
        const now = this.soft.get(scene);
        if (now?.picture !== picture) return;
        now.target.dispose();
        this.soft.delete(scene);
      };
      picture.addEventListener("dispose", forget);
    }
    return target.texture as unknown as Texture;
  }

  /** The program for it, so that it can be built early. Pictures that were made for a screen keep their numbers: no curve bends them. */
  program({ colorSpace }: Texture, kind: Kind, space: ColorSpace, tone: ToneMapping): Program {
    const curve = colorSpace === SRGBColorSpace ? NoToneMapping : tone;
    const key = `${kind}|${space}|${curve}`;
    let program = this.made.get(key);
    if (!program) this.made.set(key, (program = this.programs.get("the background", SKY_VERTEX, skyFragment(kind, space, curve))));
    return program;
  }

  draw(scene: Scene, camera: Camera, { picture, kind }: Sky, space: ColorSpace, tone: ToneMapping, exposure: number): void {
    const { gl, state, values, textures } = this;
    const program = this.program(scene.background as Texture, kind, space, tone);
    if (!program.works) return;
    values.picture.value = picture;
    values.intensity.value = scene.backgroundIntensity;
    values.toneMappingExposure.value = exposure;
    if (kind === "ready") values.copy.value = (picture.mipmaps.length - 1) * scene.backgroundBlurriness * (2 - scene.backgroundBlurriness);
    const way = values.way.value;
    if (kind === "flat") {
      if (picture.matrixAutoUpdate) picture.updateMatrix();
      // The screen goes from −1 to 1, a picture from 0 to 1.
      way.copy(picture.matrix).multiply(turn.set(0.5, 0, 0.5, 0, 0.5, 0.5, 0, 0, 1));
    } else {
      way.setFromMatrix4(turned.makeRotationFromEuler(scene.backgroundRotation)).transpose();
      // The six pictures of a sky are taken by somebody who looks at the cube from outside. Those that the card has drawn are not.
      if (kind === "cube" && !picture.isRenderTargetTexture) way.premultiply(turn.set(-1, 0, 0, 0, 1, 0, 0, 0, 1));
      way.multiply(turn.setFromMatrix4(camera.matrixWorld));
      const p = camera.projectionMatrix.elements;
      if ((camera as OrthographicCamera).isOrthographicCamera) way.multiply(turn.set(0, 0, 0, 0, 0, 0, 0, 0, -1));
      else way.multiply(turn.set(1 / p[0]!, 0, p[8]! / p[0]!, 0, 1 / p[5]!, p[9]! / p[5]!, 0, 0, -1));
    }
    state.use(program.gl);
    program.uniforms.dress(values, null, textures);
    program.uniforms.place(values, --this.drawn);
    state.arrays((this.wiring ??= gl.createVertexArray()));
    state.material(behind, DoubleSide, false);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
