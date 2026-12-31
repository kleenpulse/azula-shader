import {
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Object3D,
  PerspectiveCamera,
  Plane,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from "../core/index.ts";

/**
 * A flat mirror: wet streets, still water, polished stone. Call `render` from a scene's `before`, then read
 * `texture` in the surface's shader with the projected position:
 *
 *   varying vec4 vMirror;   // vertex:   vMirror = uMirror * modelMatrix * vec4(position, 1.0);
 *   vec3 r = textureLod(tMirror, vMirror.xy / vMirror.w + normal.xz * 0.04, blur).rgb;
 *
 * `matrix` is `uMirror`. Higher `blur` levels give a rougher surface.
 */
export interface Mirror {
  texture: Texture;
  matrix: Matrix4;
  render(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): void;
  /** Things that must not be seen in the mirror (the mirror itself, always). */
  hide: Object3D[];
}

export function createMirror(o: { height?: number; size?: number; normal?: [number, number, number]; aspect?: number } = {}): Mirror {
  const size = o.size ?? 540;
  const rt = new WebGLRenderTarget(Math.round(size * (o.aspect ?? 16 / 9)), size, { type: HalfFloatType, samples: 0, generateMipmaps: true });
  rt.texture.minFilter = LinearMipmapLinearFilter;
  rt.texture.magFilter = LinearFilter;
  const eye = new PerspectiveCamera();
  const normal = new Vector3(...(o.normal ?? [0, 1, 0])).normalize();
  const point = normal.clone().multiplyScalar(o.height ?? 0);
  const matrix = new Matrix4();
  const plane = new Plane();
  const clip = new Vector4();
  const q = new Vector4();
  const pos = new Vector3();
  const look = new Vector3();
  const up = new Vector3();
  const hide: Object3D[] = [];
  const flip = (v: Vector3) => v.addScaledVector(normal, -2 * (v.dot(normal) - point.dot(normal)));

  return {
    texture: rt.texture,
    matrix,
    hide,
    render(renderer, scene, camera) {
      camera.updateMatrixWorld();
      pos.setFromMatrixPosition(camera.matrixWorld);
      if (pos.dot(normal) <= point.dot(normal)) return;
      look.set(0, 0, -1).applyMatrix4(camera.matrixWorld);
      up.set(0, 1, 0).transformDirection(camera.matrixWorld).add(pos);
      flip(pos);
      flip(look);
      flip(up).sub(pos);
      eye.position.copy(pos);
      eye.up.copy(up);
      eye.lookAt(look);
      eye.far = camera.far;
      eye.near = camera.near;
      eye.updateMatrixWorld();
      eye.projectionMatrix.copy(camera.projectionMatrix);
      matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
      matrix.multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
      // Lean the near plane onto the mirror, so that nothing below the surface shows up in it.
      plane.setFromNormalAndCoplanarPoint(normal, point).applyMatrix4(eye.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const p = eye.projectionMatrix;
      const e = p.elements;
      q.set((Math.sign(clip.x) + e[8]!) / e[0]!, (Math.sign(clip.y) + e[9]!) / e[5]!, -1, (1 + e[10]!) / e[14]!);
      clip.multiplyScalar(2 / clip.dot(q));
      e[2] = clip.x;
      e[6] = clip.y;
      e[10] = clip.z + 1 - 0.0005;
      e[14] = clip.w;
      eye.projectionMatrixInverse.copy(p).invert();
      const was = hide.map((h) => h.visible);
      for (const h of hide) h.visible = false;
      const target = renderer.getRenderTarget();
      const auto = renderer.shadowMap.autoUpdate;
      renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(rt);
      renderer.clear();
      renderer.render(scene, eye);
      renderer.setRenderTarget(target);
      renderer.shadowMap.autoUpdate = auto;
      hide.forEach((h, i) => {
        h.visible = was[i]!;
      });
    },
  };
}
