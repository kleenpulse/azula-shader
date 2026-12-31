import type { Object3D } from "./object3d.ts";

type Hook = Object3D["onBeforeRender"];
const nobody = (): void => {};

/** Whether something wants to know when it is drawn. */
export const isCalled = ({ onBeforeRender, onAfterRender }: Object3D): boolean => onBeforeRender !== nobody || onAfterRender !== nobody;

/** To put something in the place of a hook changes how the thing is drawn, so that has to be heard as well. */
export function hookUp(prototype: Object3D): void {
  // Hardly anything has these two, so only what has them carries them.
  Object.assign(prototype, { static: false, customDistanceMaterial: undefined });
  for (const name of ["onBeforeRender", "onAfterRender"] as const)
    Object.defineProperty(prototype, name, {
      configurable: true,
      get(this: Object3D): Hook {
        return this._hooks?.[name] ?? nobody;
      },
      set(this: Object3D, hook: Hook) {
        (this._hooks ??= {})[name] = hook;
        this._stir();
      },
    });
}
