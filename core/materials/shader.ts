import type { GLSLVersion } from "../constants.ts";
import type { UniformsGroup } from "../uniform.ts";
import type { IUniform } from "./material.ts";
import { tells } from "./settings.ts";
import { Wired, type WiredParameters } from "./wired.ts";

export interface ShaderMaterialParameters extends WiredParameters {
  uniforms?: Record<string, IUniform>;
  uniformsGroups?: UniformsGroup[];
  extensions?: Record<string, boolean>;
  defines?: Record<string, unknown>;
  vertexShader?: string;
  fragmentShader?: string;
  glslVersion?: GLSLVersion | null;
  lights?: boolean;
  clipping?: boolean;
  linewidth?: number;
  fog?: boolean;
}

/**
 * A shader of your own. The usual names are there without declaring them: `position`, `normal`, `uv`, `modelMatrix`,
 * `modelViewMatrix`, `projectionMatrix`, `viewMatrix`, `normalMatrix`, `cameraPosition`, and `instanceMatrix` on an
 * `InstancedMesh`. `#include <name>` takes in a piece of the engine's own shaders.
 */
export class ShaderMaterial extends Wired {
  static {
    tells(this, "fog");
    Object.assign(this.prototype, { linewidth: 1 });
  }

  readonly isShaderMaterial = true;
  override readonly type: string = "ShaderMaterial";
  override defines: Record<string, unknown> = {};
  uniforms: Record<string, IUniform> = {};
  /** Values that it shares with other shaders. */
  uniformsGroups: UniformsGroup[] = [];
  /** Without effect: whatever the card can do is switched on already. Older shaders ask for `derivatives` and the like here. */
  extensions: Record<string, boolean> = {};
  vertexShader = "void main() {\n  gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );\n}";
  fragmentShader = "void main() {\n  gl_FragColor = vec4( 1.0, 0.0, 0.0, 1.0 );\n}";
  glslVersion: GLSLVersion | null = null;
  /** Without effect: a graphics card draws lines one pixel wide. */
  declare linewidth: number;
  /** Fills in the values of the lights. The shader must have their uniforms (`UniformsLib.lights`). */
  lights = false;
  /** Whether planes may cut it. The shader must take in the pieces for that (`clipping_planes_fragment` and its like). */
  clipping = false;
  declare fog: boolean;
  protected _fog = false;
  protected override _forceSinglePass = true;

  constructor(parameters?: ShaderMaterialParameters) {
    super();
    this.setValues(parameters);
  }

  override copy(from: this): this {
    super.copy(from);
    this.uniforms = cloneUniforms(from.uniforms);
    this.uniformsGroups = from.uniformsGroups.map((group) => group.clone());
    return this;
  }
}

/** The same with nothing added in front: every attribute, every uniform and the version are up to you. */
export class RawShaderMaterial extends ShaderMaterial {
  static {
    tells(this);
  }

  readonly isRawShaderMaterial = true;
  override readonly type = "RawShaderMaterial";
}

const cloneValue = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(cloneValue);
  // Pictures are shared: a copy of a shader looks at the same ones.
  if (value && typeof value === "object" && !("isTexture" in value) && "clone" in value) return (value.clone as () => unknown)();
  return value;
};

/** Values of its own for a second shader of the same kind. Textures are shared. */
export function cloneUniforms(from: Record<string, IUniform>): Record<string, IUniform> {
  return Object.fromEntries(Object.entries(from).map(([name, { value }]) => [name, { value: cloneValue(value) }]));
}
