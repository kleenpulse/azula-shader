import { EventDispatcher } from "../events.ts";
import type { Material } from "../materials/material.ts";
import { Layers } from "./layers.ts";
import type { Object3D } from "./object3d.ts";
import { places, QUEUED, STALE, STALE_WORLD } from "./places.ts";
import type { Watch } from "./watch.ts";

/** Everything about a thing that decides whether and how it is drawn. The names with a dash in front are for the engine itself. */
export abstract class Watched extends EventDispatcher {
  /** Who has to hear of changes. Nobody, as long as it has not been drawn. */
  _watch: Watch | null = null;
  /** Its line in the list of all places. Below zero as long as nobody has asked where it is. */
  _line = -1;
  private _visible = true;
  private _castShadow = false;
  private _receiveShadow = false;
  private _frustumCulled = true;
  private _renderOrder = 0;
  private _matrixAutoUpdate = true;
  private _matrixWorldAutoUpdate = true;
  private _layers = new Layers()._tell(this);
  private _customDepthMaterial: Material | undefined = undefined;

  /** It is to be drawn in another way from now on. */
  _stir(): void {
    if (this._watch !== null) this._watch.tell(this as unknown as Object3D);
  }
  _relayered(): void {
    this._stir();
  }
  /** It is somewhere else, or turned, or has another size. */
  _touch(): void {
    this._flag(STALE);
  }
  /** Something about its place is not up to date. */
  _flag(what: number): void {
    const { _line: line, _watch } = this;
    const flags = places.flags[line]!;
    if ((flags & what) === 0) places.flags[line] = flags | what;
    if (_watch !== null && (flags & QUEUED) === 0) _watch.move(this as unknown as Object3D);
  }
  get _queued(): boolean {
    return this._line >= 0 && (places.flags[this._line]! & QUEUED) !== 0;
  }

  /** Something hidden hides all that is in it. */
  get visible(): boolean {
    return this._visible;
  }
  set visible(yes: boolean) {
    if (yes === this._visible) return;
    this._visible = yes;
    this._stir();
  }

  get castShadow(): boolean {
    return this._castShadow;
  }
  set castShadow(yes: boolean) {
    if (yes === this._castShadow) return;
    this._castShadow = yes;
    this._stir();
  }

  get receiveShadow(): boolean {
    return this._receiveShadow;
  }
  set receiveShadow(yes: boolean) {
    if (yes === this._receiveShadow) return;
    this._receiveShadow = yes;
    this._stir();
  }

  /** Whether it is left out while the camera looks past it. Switch it off when a shader moves its points far from where they are. */
  get frustumCulled(): boolean {
    return this._frustumCulled;
  }
  set frustumCulled(yes: boolean) {
    if (yes === this._frustumCulled) return;
    this._frustumCulled = yes;
    this._stir();
  }

  /** Lower numbers are drawn first, whatever the distance. That of a `Group` comes before those of the things in it. */
  get renderOrder(): number {
    return this._renderOrder;
  }
  set renderOrder(order: number) {
    if (order === this._renderOrder) return;
    this._renderOrder = order;
    this._stir();
  }

  get layers(): Layers {
    return this._layers;
  }
  set layers(layers: Layers) {
    this._layers = layers._tell(this);
    this._relayered();
  }

  /** Draws its shadow. Needed when its own shader moves points, because the shadow has to move with them. */
  get customDepthMaterial(): Material | undefined {
    return this._customDepthMaterial;
  }
  set customDepthMaterial(material: Material | undefined) {
    this._customDepthMaterial = material;
    this._stir();
  }

  /** Whether `matrix` follows position, rotation and scale by itself. If not, call `updateMatrix` after a change, or fill it yourself. */
  get matrixAutoUpdate(): boolean {
    return this._matrixAutoUpdate;
  }
  set matrixAutoUpdate(yes: boolean) {
    if (yes === this._matrixAutoUpdate) return;
    this._keep();
    this._matrixAutoUpdate = yes;
    // Whoever has filled it need not say what was in it before.
    this._flag(STALE);
  }

  /** Whether `matrixWorld` follows `matrix` and the parent by itself. If not, fill it yourself. */
  get matrixWorldAutoUpdate(): boolean {
    return this._matrixWorldAutoUpdate;
  }
  set matrixWorldAutoUpdate(yes: boolean) {
    if (yes === this._matrixWorldAutoUpdate) return;
    this._keep();
    this._matrixWorldAutoUpdate = yes;
    this._flag(yes ? STALE_WORLD : 0);
  }

  /** Set it when you have changed `matrix` by hand. */
  get matrixWorldNeedsUpdate(): boolean {
    return this._line >= 0 && (places.flags[this._line]! & STALE_WORLD) !== 0;
  }
  set matrixWorldNeedsUpdate(yes: boolean) {
    if (yes) {
      places.of(this as unknown as Object3D);
      this._flag(STALE_WORLD);
    } else if (this._line >= 0) places.flags[this._line]! &= ~STALE_WORLD;
  }

  /** Somebody else has a hand in its matrices from now on, so they have to be there, and it needs a line of its own. */
  protected abstract _keep(): void;
}
