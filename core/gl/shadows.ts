import { Vector4 } from "../math/vector4.ts";
import type { Camera } from "../objects/camera.ts";
import type { DirectionalLight, DirectionalLightShadow, LightShadow, SpotLight } from "../objects/lights.ts";
import { places } from "../objects/places.ts";
import { DepthTexture } from "../textures/kinds.ts";
import { WebGLRenderTarget } from "../textures/rendertarget.ts";
import { Cascades, cascadesOf } from "./cascades.ts";
import type { Coats } from "./coats.ts";
import { same } from "./facts.ts";
import type { Stroke } from "./ledger.ts";
import { Queue } from "./queue.ts";
import type { Roster } from "./roster.ts";
import type { State } from "./state.ts";
import { Table } from "./table.ts";

type Shadow = (DirectionalLight | SpotLight)["shadow"];

/** What is known about the shadow of one light, or about one of its maps. */
interface Shade {
  queue: Queue;
  list: Table<Uint32Array>;
  /** Whose shadows they were, and until when it knows of everything that has moved. */
  roster: Roster | null;
  turn: number;
  until: number;
  /** Everything else that decided how its map looks the last time it was drawn, and now. */
  then: number[];
  now: number[];
}

const part = new Vector4();
/** How many maps lie side by side in the picture of a shadow, across and up. */
const wide = ({ cascades = 0 }: Partial<DirectionalLightShadow>): number => (cascades > 1 ? 2 : 1);
const high = ({ cascades = 0 }: Partial<DirectionalLightShadow>): number => (cascades > 2 ? 2 : 1);

/** Draws what each light sees, as nothing but distances. A shadow in which nothing has moved is not drawn again. */
export class Shadows {
  /** One for each map. Only a sun that follows the camera has more than one. */
  private readonly shades = new WeakMap<LightShadow, Shade[]>();

  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly state: State,
    private readonly coats: Coats,
    /** Empties the map, or a part of it, and has everything drawn there from then on, as the camera sees it. */
    private readonly open: (map: WebGLRenderTarget, part: Vector4, camera: Camera, list: Table<Uint32Array>) => void,
    private readonly paint: (stroke: Stroke) => void,
    private readonly largest: number,
  ) {}

  draw(lights: readonly (DirectionalLight | SpotLight)[], roster: Roster, camera: Camera): void {
    for (const light of lights) {
      const { shadow } = light;
      if (!shadow.autoUpdate && !shadow.needsUpdate) continue;
      const wanted = this.map(shadow) || shadow.needsUpdate;
      shadow.needsUpdate = false;
      shadow.updateMatrices(light);
      // A light sees what the picture sees, unless its camera has been given layers of its own.
      const { mask } = shadow.camera.layers.mask & ~1 ? shadow.camera.layers : camera.layers;
      if (!("cascades" in shadow) || shadow.cascades <= 0) {
        this.one(shadow.map!, shadow.map!.viewport, this.shade(shadow, 0), shadow.camera, roster, mask, wanted);
        continue;
      }
      const maps = cascadesOf(shadow);
      maps.fit(shadow, camera, Math.min(shadow.mapSize.x, shadow.mapSize.y));
      maps.cameras.forEach((own, i) => this.one(shadow.map!, Cascades.tile(i, shadow.mapSize, part), this.shade(shadow, i), own, roster, mask, wanted));
    }
  }

  /** Draws one map, unless it would look as it does already. */
  private one(map: WebGLRenderTarget, part: Vector4, shade: Shade, camera: Camera, roster: Roster, mask: number, wanted: boolean): void {
    const { queue, list, until } = shade;
    const known = this.known(shade, roster, camera, mask);
    if (known && !wanted && !moving(roster, until)) return;
    queue.look(camera);
    queue.gather(roster.casters, list, mask, true);
    // Something may have moved that this light does not see.
    const other = list.send(queue.total * 2);
    if (other || !known || wanted || this.moved(queue, list, until)) {
      this.coats.send();
      this.open(map, part, camera, list);
      for (const stroke of queue.solid) this.paint(stroke);
    }
    queue.empty();
  }

  private shade(shadow: LightShadow, i: number): Shade {
    let shades = this.shades.get(shadow);
    if (!shades) this.shades.set(shadow, (shades = []));
    const list = shades[i]?.list ?? new Table(this.gl, this.state, Uint32Array, 2);
    return (shades[i] ??= { queue: new Queue(), list, roster: null, turn: 0, until: 0, then: [], now: [] });
  }

  /** Sees to it that there is a map of the right size. Says whether it is a new one. */
  private map(shadow: Shadow): boolean {
    const size = shadow.mapSize;
    const [across, up] = [wide(shadow as Partial<DirectionalLightShadow>), high(shadow as Partial<DirectionalLightShadow>)];
    size.set(Math.min(size.x, this.largest / across), Math.min(size.y, this.largest / up));
    const [width, height] = [size.x * across, size.y * up];
    const { map } = shadow;
    if (map?.width === width && map.height === height) return false;
    if (map) {
      map.setSize(width, height);
      return true;
    }
    // No colours, because nobody would look at them.
    shadow.map = new WebGLRenderTarget(width, height, { count: 0, depthTexture: new DepthTexture(width, height) });
    shadow.map.addEventListener("dispose", () => this.shades.get(shadow)?.forEach((shade) => (shade.then.length = 0)));
    shadow.camera.updateProjectionMatrix();
    return true;
  }

  /** Whether everything but where things are is as it was when the map was drawn: who throws shadows, and what they look like. */
  private known(shade: Shade, roster: Roster, camera: Camera, mask: number): boolean {
    const { then, now, until } = shade;
    now.length = 0;
    now.push(mask, ...camera.projectionMatrix.elements, ...camera.matrixWorld.elements);
    let known = shade.roster === roster && shade.turn === roster.turn && same(then, now);
    for (const { changed } of roster.casters) if (changed > until) known = false;
    shade.then = now;
    shade.now = then;
    shade.roster = roster;
    shade.turn = roster.turn;
    shade.until = places.look();
    return known;
  }

  /** Whether any of those that the light sees has moved. */
  private moved({ solid }: Queue, { numbers }: Table<Uint32Array>, until: number): boolean {
    const { moved } = places;
    for (const { first, count } of solid) for (let i = first; i < first + count; i++) if (moved[numbers[i * 2]!]! > until) return true;
    return false;
  }
}

const moving = ({ casters }: Roster, until: number): boolean => {
  if (places.newest <= until) return false;
  for (const { stirred } of casters) if (stirred > until) return true;
  return false;
};
