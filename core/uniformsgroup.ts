import { brought } from "./brought.ts";
import { StaticDrawUsage, type Usage } from "./constants.ts";
import { EventDispatcher } from "./events.ts";
import { Groups } from "./gl/groups.ts";
import type { Uniform } from "./uniform.ts";

let groups = 0;
/**
 * Values that several shaders share, for `uniformsGroups` of a `ShaderMaterial`. Each finds them in the block that is called `name`, in the order in
 * which they have been added: `uniform Name { vec4 first; mat4 second; };`
 */
export class UniformsGroup extends EventDispatcher<{ dispose: object }> {
  readonly isUniformsGroup = true;
  readonly id = groups++;
  name = "";
  usage: Usage = StaticDrawUsage;
  /** Each a value, or a list of them for an array. */
  uniforms: (Uniform | Uniform[])[] = [];

  add(uniform: Uniform | Uniform[]): this {
    this.uniforms.push(uniform);
    return this;
  }
  remove(uniform: Uniform | Uniform[]): this {
    this.uniforms = this.uniforms.filter((other) => other !== uniform);
    return this;
  }
  setName(name: string): this {
    this.name = name;
    return this;
  }
  setUsage(usage: Usage): this {
    this.usage = usage;
    return this;
  }
  dispose(): void {
    this.dispatchEvent({ type: "dispose" });
  }
  copy(from: UniformsGroup): this {
    this.name = from.name;
    this.usage = from.usage;
    this.uniforms = from.uniforms.map((uniform) => (Array.isArray(uniform) ? uniform.map((one) => one.clone()) : uniform.clone()));
    return this;
  }
  clone(): this {
    return new (this.constructor as new () => this)().copy(this);
  }
}

brought.Groups = Groups;
